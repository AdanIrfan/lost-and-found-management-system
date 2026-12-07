// End-to-end API test of the main workflow: runs the real server against a throwaway database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeDataDir, removeDir, client as makeClient } from './helpers.js';

const dir = makeDataDir();
let srv;
let BASE;
// Clients are declared before the server's port is known, so create each one lazily.
const client = () => { let c; return (...args) => (c ||= makeClient(BASE))(...args); };

before(async () => { srv = await startServer(dir); BASE = srv.base; });
after(async () => { await srv?.stop(); removeDir(dir); });

const finder = client();
const owner = client();
const admin = client();
const anon = client();
let itemId;
let claimId;

test('registration validates input and creates a session', async () => {
  let r = await finder('POST', '/api/auth/register', { name: 'F', email: 'bad', password: 'x' });
  assert.equal(r.status, 400);
  r = await finder('POST', '/api/auth/register', { name: 'Finder Person', email: 'finder@test.dev', password: 'password1', phone: '0300 1111111' });
  assert.equal(r.status, 201);
  r = await finder('GET', '/api/auth/me');
  assert.equal(r.body.user.email, 'finder@test.dev');
  r = await owner('POST', '/api/auth/register', { name: 'Owner Person', email: 'owner@test.dev', password: 'password2' });
  assert.equal(r.status, 201);
  r = await anon('POST', '/api/auth/register', { name: 'Dup', email: 'FINDER@test.dev', password: 'password1' });
  assert.equal(r.status, 409);
});

test('login rejects wrong passwords and accepts the admin', async () => {
  assert.equal((await admin('POST', '/api/auth/login', { email: 'admin@lostfound.local', password: 'nope' })).status, 401);
  const r = await admin('POST', '/api/auth/login', { email: 'admin@lostfound.local', password: 'AdminPass123' });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.role, 'admin');
});

test('reporting a found item requires auth and starts pending', async () => {
  const fd = () => {
    const f = new FormData();
    for (const [k, v] of Object.entries({ type: 'found', title: 'Blue umbrella', description: 'Found a blue folding umbrella near the gate.', category: 'Accessories', location: 'Main Gate', date_occurred: new Date().toISOString().slice(0, 10), hidden_details: 'Has a yellow tag' })) f.set(k, v);
    return f;
  };
  assert.equal((await anon('POST', '/api/items', fd())).status, 401);
  const bad = fd(); bad.set('category', 'Spaceships');
  assert.equal((await finder('POST', '/api/items', bad)).status, 400);
  const r = await finder('POST', '/api/items', fd());
  assert.equal(r.status, 201);
  assert.equal(r.body.item.status, 'pending');
  itemId = r.body.item.id;
  // Pending reports are hidden from the public.
  assert.equal((await anon('GET', `/api/items/${itemId}`)).status, 404);
  assert.equal((await anon('GET', '/api/items')).body.total, 0);
});

test('non-admins cannot use the admin API', async () => {
  assert.equal((await finder('GET', '/api/admin/overview')).status, 403);
  assert.equal((await anon('GET', '/api/admin/overview')).status, 401);
});

test('admin approval publishes the report without leaking private details', async () => {
  const r = await admin('POST', `/api/admin/items/${itemId}/review`, { action: 'approve' });
  assert.equal(r.status, 200);
  const pub = await anon('GET', `/api/items/${itemId}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.body.item.status, 'open');
  assert.equal(pub.body.item.hidden_details, undefined);
  assert.equal(pub.body.item.reporter.email, undefined);
  assert.equal(pub.body.item.reporter.name, 'Finder');
  const list = await anon('GET', '/api/items?q=umbrella&type=found');
  assert.equal(list.body.total, 1);
});

test('claims: validation, no self-claims, no duplicates', async () => {
  assert.equal((await finder('POST', `/api/items/${itemId}/claims`, { message: 'This is my own report, testing.', proof: 'yes' })).status, 400);
  assert.equal((await owner('POST', `/api/items/${itemId}/claims`, { message: 'too short' })).status, 400);
  const r = await owner('POST', `/api/items/${itemId}/claims`, { message: 'I lost my blue umbrella at the gate on Monday.', proof: 'It has a yellow tag on the handle.' });
  assert.equal(r.status, 201);
  claimId = r.body.claim.id;
  assert.equal((await owner('POST', `/api/items/${itemId}/claims`, { message: 'I lost my blue umbrella at the gate on Monday.', proof: 'Yellow tag.' })).status, 409);
  // Reporter sees that a claim exists but not the claimant's identity or proof.
  const seen = await finder('GET', `/api/items/${itemId}/claims`);
  assert.equal(seen.body.claims[0].proof, undefined);
  assert.equal(seen.body.claims[0].claimant.email, undefined);
});

test('approving a claim reveals contacts to both parties', async () => {
  const r = await admin('POST', `/api/admin/claims/${claimId}/review`, { action: 'approve' });
  assert.equal(r.status, 200);
  const item = await owner('GET', `/api/items/${itemId}`);
  assert.equal(item.body.item.status, 'claimed');
  assert.equal(item.body.item.reporter.email, 'finder@test.dev');
  const claims = await finder('GET', `/api/items/${itemId}/claims`);
  assert.equal(claims.body.claims[0].claimant.email, 'owner@test.dev');
  const mine = await owner('GET', '/api/me/claims');
  assert.equal(mine.body.claims[0].contact.phone, '0300 1111111');
  const notes = await owner('GET', '/api/auth/me/notifications');
  assert.ok(notes.body.notifications.some((n) => n.title.includes('approved')));
});

test('reporter resolves the item and stats update', async () => {
  assert.equal((await owner('POST', `/api/items/${itemId}/resolve`)).status, 403);
  assert.equal((await finder('POST', `/api/items/${itemId}/resolve`, {})).status, 200);
  const stats = await anon('GET', '/api/stats');
  assert.equal(stats.body.recovered, 1);
  assert.equal(stats.body.recovery_rate, 100);
});

test('rejected reports can be fixed and resubmitted', async () => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ type: 'lost', title: 'Keys', description: 'Lost my keys somewhere on campus today.', category: 'Keys', location: 'Cafeteria', date_occurred: new Date().toISOString().slice(0, 10) })) f.set(k, v);
  const { body } = await owner('POST', '/api/items', f);
  assert.equal((await admin('POST', `/api/admin/items/${body.item.id}/review`, { action: 'reject' })).status, 400, 'reason required');
  await admin('POST', `/api/admin/items/${body.item.id}/review`, { action: 'reject', note: 'Please add more detail' });
  const upd = new FormData();
  upd.set('description', 'Lost a Honda key with a red keychain near the cafeteria counter.');
  const r = await owner('PATCH', `/api/items/${body.item.id}`, upd);
  assert.equal(r.status, 200);
  assert.equal(r.body.item.status, 'pending');
});

test('uploads reject non-images and future dates', async () => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ type: 'lost', title: 'Phone', description: 'Lost my phone near the library.', category: 'Electronics', location: 'Main Library', date_occurred: '2999-01-01' })) f.set(k, v);
  assert.equal((await owner('POST', '/api/items', f)).status, 400);
  f.set('date_occurred', new Date().toISOString().slice(0, 10));
  f.set('image', new Blob(['not an image'], { type: 'image/png' }), 'fake.png');
  const r = await owner('POST', '/api/items', f);
  assert.equal(r.status, 400);
  assert.match(r.body.error, /image/i);
});

test('cross-origin writes are blocked', async () => {
  const res = await fetch(`${BASE}/api/auth/logout`, { method: 'POST', headers: { origin: 'https://evil.example' } });
  assert.equal(res.status, 403);
});

test('SPA routes serve the app shell', async () => {
  const res = await fetch(`${BASE}/items/1`);
  assert.equal(res.status, 200);
  assert.match(await res.text(), /LGU Lost &amp; Found/);
  assert.equal((await fetch(`${BASE}/api/nope`)).status, 404);
});
