// Access control, privacy, validation and edge cases.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  startServer, makeDataDir, removeDir, client, member, adminClient, publishedItem, itemForm, today,
} from './helpers.js';

const dir = makeDataDir();
let srv; let B;
let admin; let alice; let bob; let anon;

before(async () => {
  srv = await startServer(dir);
  B = srv.base;
  admin = await adminClient(B);
  alice = await member(B, 'Alice Reporter', 'alice@test.dev', { phone: '0300 1234567', student_id: 'FA-1' });
  bob = await member(B, 'Bob Claimer', 'bob@test.dev', { phone: '0311 7654321' });
  anon = client(B);
});
after(async () => { await srv?.stop(); removeDir(dir); });

describe('role-based access control', () => {
  const adminRoutes = [
    ['GET', '/api/admin/overview'], ['GET', '/api/admin/items'], ['GET', '/api/admin/claims'],
    ['GET', '/api/admin/users'], ['POST', '/api/admin/items/1/review'], ['POST', '/api/admin/claims/1/review'],
    ['PATCH', '/api/admin/users/1'],
  ];
  test('guests get 401 on every admin endpoint', async () => {
    for (const [m, u] of adminRoutes) assert.equal((await anon(m, u, m === 'GET' ? undefined : {})).status, 401, `${m} ${u}`);
  });
  test('members get 403 on every admin endpoint', async () => {
    for (const [m, u] of adminRoutes) assert.equal((await alice(m, u, m === 'GET' ? undefined : {})).status, 403, `${m} ${u}`);
  });
  test('guests get 401 on member endpoints', async () => {
    for (const [m, u] of [['GET', '/api/me/items'], ['GET', '/api/me/claims'], ['POST', '/api/items/1/claims'], ['PATCH', '/api/auth/me'], ['GET', '/api/auth/me/notifications']]) {
      assert.equal((await anon(m, u, m === 'GET' ? undefined : {})).status, 401, `${m} ${u}`);
    }
  });
  test('a tampered session cookie is treated as signed out', async () => {
    const c = client(B);
    c.setCookie(`${alice.cookie().split('.').slice(0, 2).join('.')}.forgedsignature`);
    assert.equal((await c('GET', '/api/auth/me')).body.user, null);
    assert.equal((await c('GET', '/api/me/items')).status, 401);
  });
  test('an admin cannot change their own role or status', async () => {
    const me = (await admin('GET', '/api/auth/me')).body.user;
    assert.equal((await admin('PATCH', `/api/admin/users/${me.id}`, { role: 'user' })).status, 403);
  });
  test('promotion grants admin access, demotion removes it immediately', async () => {
    const carol = await member(B, 'Carol Temp', 'carol@test.dev');
    const id = (await carol('GET', '/api/auth/me')).body.user.id;
    assert.equal((await admin('PATCH', `/api/admin/users/${id}`, { role: 'admin' })).status, 200);
    assert.equal((await carol('GET', '/api/admin/overview')).status, 200);
    assert.equal((await admin('PATCH', `/api/admin/users/${id}`, { role: 'user' })).status, 200);
    assert.equal((await carol('GET', '/api/admin/overview')).status, 403);
    assert.equal((await admin('PATCH', `/api/admin/users/${id}`, { role: 'superuser' })).status, 400);
  });
  test('suspended accounts are signed out and cannot sign in until reactivated', async () => {
    const dave = await member(B, 'Dave Suspended', 'dave@test.dev');
    const id = (await dave('GET', '/api/auth/me')).body.user.id;
    await admin('PATCH', `/api/admin/users/${id}`, { status: 'suspended' });
    assert.equal((await dave('GET', '/api/me/items')).status, 401);
    const login = await client(B)('POST', '/api/auth/login', { email: 'dave@test.dev', password: 'password123' });
    assert.equal(login.status, 403);
    assert.match(login.body.error, /suspended/i);
    await admin('PATCH', `/api/admin/users/${id}`, { status: 'active' });
    assert.equal((await client(B)('POST', '/api/auth/login', { email: 'dave@test.dev', password: 'password123' })).status, 200);
  });
});

describe('privacy', () => {
  let itemId;
  before(async () => { itemId = await publishedItem(alice, admin, { type: 'found', hidden_details: 'SECRET-MARK' }); });

  test('public list and detail never expose private fields', async () => {
    for (const c of [anon, bob]) {
      const list = await c('GET', '/api/items?type=found');
      const detail = await c('GET', `/api/items/${itemId}`);
      for (const text of [list.text, detail.text]) {
        assert.ok(!text.includes('SECRET-MARK'), 'hidden detail leaked');
        assert.ok(!text.includes('alice@test.dev'), 'email leaked');
        assert.ok(!text.includes('0300 1234567'), 'phone leaked');
        assert.ok(!text.includes('password'), 'password field leaked');
      }
      assert.equal(detail.body.item.reporter.name, 'Alice');
    }
  });
  test('owners see their own private fields', async () => {
    const r = await alice('GET', `/api/items/${itemId}`);
    assert.equal(r.body.item.hidden_details, 'SECRET-MARK');
    assert.equal(r.body.item.is_owner, true);
  });
  test('only the reporter or an admin can list claims on an item', async () => {
    assert.equal((await bob('GET', `/api/items/${itemId}/claims`)).status, 403);
    assert.equal((await anon('GET', `/api/items/${itemId}/claims`)).status, 401);
    assert.equal((await alice('GET', `/api/items/${itemId}/claims`)).status, 200);
  });
  test('pending and rejected reports are hidden from other members', async () => {
    const pendingId = await publishedItem(alice, null);
    assert.equal((await bob('GET', `/api/items/${pendingId}`)).status, 404);
    assert.equal((await alice('GET', `/api/items/${pendingId}`)).status, 200);
    await admin('POST', `/api/admin/items/${pendingId}/review`, { action: 'reject', note: 'Blurry' });
    assert.equal((await bob('GET', `/api/items/${pendingId}`)).status, 404);
    assert.equal((await bob('POST', `/api/items/${pendingId}/claims`, { message: 'This is definitely mine, honestly.' })).status, 404);
  });
  test('API responses never include password hashes', async () => {
    for (const [c, u] of [[alice, '/api/auth/me'], [admin, '/api/admin/users'], [admin, '/api/admin/claims?status=all']]) {
      const r = await c('GET', u);
      assert.ok(!/password_hash|\$2[aby]\$/.test(r.text), `${u} leaked a hash`);
    }
  });
});

describe('ownership rules', () => {
  test('members cannot edit, resolve or delete other people’s reports', async () => {
    const id = await publishedItem(alice, admin);
    const f = new FormData(); f.set('title', 'Hijacked title');
    assert.equal((await bob('PATCH', `/api/items/${id}`, f)).status, 403);
    assert.equal((await bob('POST', `/api/items/${id}/resolve`, {})).status, 403);
    assert.equal((await bob('DELETE', `/api/items/${id}`)).status, 403);
    assert.equal((await anon('DELETE', `/api/items/${id}`)).status, 401);
  });
  test('claim lifecycle edge cases', async () => {
    const id = await publishedItem(alice, admin, { type: 'found' });
    const found = { message: 'I lost this exact item last week near here.', proof: 'Serial ends 1234' };
    assert.equal((await bob('POST', `/api/items/${id}/claims`, { message: found.message })).status, 400, 'proof required for found items');
    const claim = (await bob('POST', `/api/items/${id}/claims`, found)).body.claim;
    // another member cannot withdraw Bob's claim
    const eve = await member(B, 'Eve Other', 'eve@test.dev');
    assert.equal((await eve('POST', `/api/claims/${claim.id}/withdraw`)).status, 404);
    const eveClaim = (await eve('POST', `/api/items/${id}/claims`, { ...found, message: 'Mine too, I lost it near the library.' })).body.claim;
    assert.equal((await admin('POST', `/api/admin/claims/${claim.id}/review`, { action: 'reject' })).status, 400, 'reason required');
    assert.equal((await admin('POST', `/api/admin/claims/${claim.id}/review`, { action: 'maybe' })).status, 400);
    assert.equal((await admin('POST', `/api/admin/claims/${claim.id}/review`, { action: 'approve' })).status, 200);
    assert.equal((await admin('POST', `/api/admin/claims/${claim.id}/review`, { action: 'approve' })).status, 400, 'already reviewed');
    // the competing claim was declined automatically
    const eveClaims = (await eve('GET', '/api/me/claims')).body.claims;
    assert.equal(eveClaims.find((c) => c.id === eveClaim.id).status, 'rejected');
    assert.equal(eveClaims.find((c) => c.id === eveClaim.id).contact, null);
    assert.equal((await bob('POST', `/api/claims/${claim.id}/withdraw`)).status, 400, 'approved claims cannot be withdrawn');
    // item is now claimed: no new claims, owner cannot delete or edit
    const frank = await member(B, 'Frank Late', 'frank@test.dev');
    assert.equal((await frank('POST', `/api/items/${id}/claims`, found)).status, 400);
    assert.equal((await alice('DELETE', `/api/items/${id}`)).status, 400);
    const f = new FormData(); f.set('title', 'Changed');
    assert.equal((await alice('PATCH', `/api/items/${id}`, f)).status, 400);
    // resolve, then it cannot be resolved again
    assert.equal((await alice('POST', `/api/items/${id}/resolve`, {})).status, 200);
    assert.equal((await alice('POST', `/api/items/${id}/resolve`, {})).status, 400);
  });
  test('withdrawing a pending claim allows a new one', async () => {
    const id = await publishedItem(alice, admin, { type: 'lost' });
    const msg = { message: 'I found this in the cafeteria on Monday.' };
    const c1 = (await bob('POST', `/api/items/${id}/claims`, msg)).body.claim;
    assert.equal((await bob('POST', `/api/claims/${c1.id}/withdraw`)).status, 200);
    assert.equal((await bob('POST', `/api/items/${id}/claims`, msg)).status, 201);
  });
});

describe('input validation & robustness', () => {
  test('report fields are validated', async () => {
    const cases = [
      [{ type: 'stolen' }, /lost or found|type/i], [{ title: 'ab' }, /title/i], [{ title: 'x'.repeat(91) }, /title/i],
      [{ description: 'short' }, /description/i], [{ category: 'Spaceships' }, /category/i], [{ location: 'Mars' }, /location/i],
      [{ date_occurred: 'yesterday' }, /date/i], [{ date_occurred: '2999-01-01' }, /future/i], [{ title: null }, /title/i],
    ];
    for (const [fields, msg] of cases) {
      const r = await alice('POST', '/api/items', itemForm(fields));
      assert.equal(r.status, 400, JSON.stringify(fields));
      assert.match(r.body.error, msg);
    }
  });
  test('registration and login validation', async () => {
    const c = client(B);
    const cases = [
      { name: 'A', email: 'a@b.co', password: 'password1' },
      { name: 'Valid Name', email: 'not-an-email', password: 'password1' },
      { name: 'Valid Name', email: 'v@test.dev', password: 'short1' },
      { name: 'Valid Name', email: 'v@test.dev', password: 'lettersonly' },
      { name: 'Valid Name', email: 'v@test.dev', password: 'password1', phone: 'call me' },
    ];
    for (const body of cases) assert.equal((await c('POST', '/api/auth/register', body)).status, 400, JSON.stringify(body));
    assert.equal((await c('POST', '/api/auth/login', {})).status, 401);
    assert.equal((await c('POST', '/api/auth/login', { email: 'nobody@test.dev', password: 'password1' })).status, 401);
  });
  test('malformed JSON and oversized bodies are rejected cleanly', async () => {
    const r = await alice('POST', '/api/auth/login', '{"email": ');
    assert.equal(r.status, 400);
    const big = await alice('PATCH', '/api/auth/me', { name: 'x'.repeat(200 * 1024) });
    assert.equal(big.status, 413);
  });
  test('invalid ids and filters return 4xx, not 500', async () => {
    assert.equal((await anon('GET', '/api/items/abc')).status, 404);
    assert.equal((await anon('GET', '/api/items/999999')).status, 404);
    assert.equal((await anon('GET', '/api/items/-1')).status, 404);
    assert.equal((await anon('GET', '/api/items?type=stolen')).status, 400);
    assert.equal((await anon('GET', '/api/items?status=pending')).status, 400, 'cannot list pending items publicly');
    assert.equal((await anon('GET', '/api/items?category=Nope')).status, 400);
    assert.equal((await anon('GET', '/api/items?limit=99999&page=-4')).status, 200);
    assert.equal((await admin('GET', '/api/admin/items?status=bogus')).status, 400);
  });
  test('search treats SQL and LIKE wildcards as plain text', async () => {
    await publishedItem(alice, admin, { title: 'Percent 100% item' });
    const inj = await anon('GET', `/api/items?q=${encodeURIComponent("' OR 1=1 --")}`);
    assert.equal(inj.status, 200);
    assert.equal(inj.body.total, 0);
    assert.equal((await anon('GET', '/api/items?q=%25')).body.total, 1, '% matches literally');
    assert.equal((await anon('GET', '/api/items?q=_')).body.total, 0, '_ matches literally');
  });
  test('HTML in user input is stored as text (escaped by the client)', async () => {
    const id = await publishedItem(alice, admin, { title: '<img src=x onerror=alert(1)>' });
    const r = await anon('GET', `/api/items/${id}`);
    assert.equal(r.body.item.title, '<img src=x onerror=alert(1)>');
    assert.match(r.headers.get('content-type'), /application\/json/);
  });
  test('login is rate limited per account without locking out other accounts', async () => {
    const c = client(B);
    let last;
    for (let i = 0; i < 11; i++) last = await c('POST', '/api/auth/login', { email: 'target@test.dev', password: `wrong${i}` });
    assert.equal(last.status, 429);
    assert.equal((await c('POST', '/api/auth/login', { email: 'bob@test.dev', password: 'password123' })).status, 200);
  });
  test('successful sign-ins do not count towards the lockout', async () => {
    for (let i = 0; i < 15; i++) {
      assert.equal((await client(B)('POST', '/api/auth/login', { email: 'bob@test.dev', password: 'password123' })).status, 200, `login #${i + 1}`);
    }
  });
});

describe('images', () => {
  test('valid images are re-encoded to WebP with metadata stripped', async () => {
    const jpeg = await sharp({ create: { width: 2400, height: 1600, channels: 3, background: '#3a7' } })
      .withExif({ IFD0: { Make: 'TestCam' } }).jpeg().toBuffer();
    assert.ok((await sharp(jpeg).metadata()).exif, 'fixture has EXIF');
    const f = itemForm({ title: 'Photo item' });
    f.set('image', new Blob([jpeg], { type: 'image/jpeg' }), 'photo.jpg');
    const r = await alice('POST', '/api/items', f);
    assert.equal(r.status, 201);
    assert.match(r.body.item.image, /^\/uploads\/[\w-]+\.webp$/);
    const img = await fetch(B + r.body.item.image);
    assert.equal(img.status, 200);
    const meta = await sharp(Buffer.from(await img.arrayBuffer())).metadata();
    assert.equal(meta.format, 'webp');
    assert.ok(meta.width <= 1280);
    assert.equal(meta.exif, undefined);
  });
  test('oversized, wrong-type and fake images are rejected', async () => {
    const f1 = itemForm(); f1.set('image', new Blob([Buffer.alloc(6 * 1024 * 1024)], { type: 'image/png' }), 'big.png');
    assert.match((await alice('POST', '/api/items', f1)).body.error, /5 MB/);
    const f2 = itemForm(); f2.set('image', new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'doc.pdf');
    assert.equal((await alice('POST', '/api/items', f2)).status, 400);
    const f3 = itemForm(); f3.set('image', new Blob(['<svg onload=alert(1)>'], { type: 'image/svg+xml' }), 'x.svg');
    assert.equal((await alice('POST', '/api/items', f3)).status, 400);
  });
  test('replacing and removing an image works', async () => {
    const png = await sharp({ create: { width: 50, height: 50, channels: 3, background: '#f00' } }).png().toBuffer();
    const f = itemForm(); f.set('image', new Blob([png], { type: 'image/png' }), 'a.png');
    const { item } = (await alice('POST', '/api/items', f)).body;
    const rm = new FormData(); rm.set('remove_image', 'true');
    const r = await alice('PATCH', `/api/items/${item.id}`, rm);
    assert.equal(r.body.item.image, null);
    assert.equal((await fetch(B + item.image)).status, 404, 'old file deleted from disk');
  });
});

describe('browse, filters and stats', () => {
  test('filters, sorting and pagination', async () => {
    const d = makeDataDir();
    const s = await startServer(d);
    try {
      const a = await adminClient(s.base);
      const u = await member(s.base, 'Pager User', 'pager@test.dev');
      for (let i = 0; i < 15; i++) {
        await publishedItem(u, a, { title: `Item number ${i}`, type: i % 3 ? 'lost' : 'found', category: i % 2 ? 'Keys' : 'Electronics', location: i < 5 ? 'Cafeteria' : 'Main Library' });
      }
      const g = client(s.base);
      const p1 = (await g('GET', '/api/items?limit=12')).body;
      assert.equal(p1.total, 15); assert.equal(p1.pages, 2); assert.equal(p1.items.length, 12);
      assert.equal((await g('GET', '/api/items?limit=12&page=2')).body.items.length, 3);
      assert.equal((await g('GET', '/api/items?type=found')).body.total, 5);
      assert.equal((await g('GET', '/api/items?category=Keys')).body.total, 7);
      assert.equal((await g('GET', '/api/items?location=Cafeteria')).body.total, 5);
      assert.equal((await g('GET', '/api/items?q=number%2014')).body.total, 1);
      const oldest = (await g('GET', '/api/items?sort=oldest&limit=1')).body.items[0].title;
      assert.equal(oldest, 'Item number 0');
      assert.equal((await g('GET', `/api/items?from=${today()}`)).body.total, 15);
      assert.equal((await g('GET', '/api/items?status=resolved')).body.total, 0);
      const stats = (await g('GET', '/api/stats')).body;
      assert.deepEqual([stats.reports, stats.recovered, stats.users], [15, 0, 2]);
    } finally { await s.stop(); removeDir(d); }
  });
});

describe('account management', () => {
  test('profile update, password change and logout', async () => {
    const g = await member(B, 'Grace Profile', 'grace@test.dev');
    assert.equal((await g('PATCH', '/api/auth/me', { name: 'Grace Updated', phone: '0300 0000000' })).body.user.name, 'Grace Updated');
    assert.equal((await g('PATCH', '/api/auth/me', { name: 'Grace Updated', new_password: 'newpass123', current_password: 'wrong' })).status, 400);
    assert.equal((await g('PATCH', '/api/auth/me', { name: 'Grace Updated', new_password: 'newpass123', current_password: 'password123' })).status, 200);
    assert.equal((await client(B)('POST', '/api/auth/login', { email: 'grace@test.dev', password: 'password123' })).status, 401);
    assert.equal((await client(B)('POST', '/api/auth/login', { email: 'GRACE@test.dev', password: 'newpass123' })).status, 200, 'email is case-insensitive');
    await g('POST', '/api/auth/logout');
    assert.equal((await g('GET', '/api/auth/me')).body.user, null);
  });
  test('notifications are delivered and can be marked read', async () => {
    const id = await publishedItem(alice, null);
    await admin('POST', `/api/admin/items/${id}/review`, { action: 'approve' });
    assert.ok((await alice('GET', '/api/auth/me')).body.unread > 0);
    const { notifications } = (await alice('GET', '/api/auth/me/notifications')).body;
    assert.ok(notifications.some((n) => n.title === 'Your report is now live'));
    await alice('POST', '/api/auth/me/notifications/read');
    assert.equal((await alice('GET', '/api/auth/me')).body.unread, 0);
    const adminNotes = (await admin('GET', '/api/auth/me/notifications')).body.notifications;
    assert.ok(adminNotes.some((n) => /awaiting review/.test(n.title)), 'admins are told about new reports');
  });
});

describe('HTTP hardening', () => {
  test('security headers are set', async () => {
    const r = await fetch(`${B}/`);
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
    assert.equal(r.headers.get('x-powered-by'), null);
  });
  test('session cookie is httpOnly and SameSite', async () => {
    const r = await fetch(`${B}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'bob@test.dev', password: 'password123' }) });
    const c = r.headers.get('set-cookie');
    assert.match(c, /HttpOnly/i); assert.match(c, /SameSite=Lax/i);
  });
  test('missing files 404 instead of returning the app shell; private files are not served', async () => {
    for (const u of ['/img/nope.png', '/js/views/nope.js', '/data/lostfound.db', '/server/config.js', '/package.json', '/.env', '/uploads/../data/.jwt-secret']) {
      const r = await fetch(B + u);
      assert.notEqual(r.status, 200, u);
    }
    assert.equal((await fetch(`${B}/browse`)).status, 200);
    assert.equal((await fetch(`${B}/api/definitely-not-here`)).status, 404);
  });
  test('cross-site writes are refused even with a valid session', async () => {
    const r = await bob('POST', '/api/auth/logout', {}, { origin: 'https://evil.example' });
    assert.equal(r.status, 403);
    assert.notEqual((await bob('GET', '/api/auth/me')).body.user, null, 'still signed in');
  });
});
