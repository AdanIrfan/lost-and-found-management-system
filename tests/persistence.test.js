// Data and sessions survive a server restart; demo seeding runs only once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { startServer, makeDataDir, removeDir, client, member, adminClient, itemForm } from './helpers.js';

test('reports, claims, users, images and sessions persist across restarts', async () => {
  const dir = makeDataDir();
  let s = await startServer(dir);
  try {
    const admin = await adminClient(s.base);
    const u = await member(s.base, 'Persist User', 'persist@test.dev');
    const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#09f' } }).png().toBuffer();
    const f = itemForm({ type: 'found', title: 'Persistent umbrella' });
    f.set('image', new Blob([png], { type: 'image/png' }), 'u.png');
    const { item } = (await u('POST', '/api/items', f)).body;
    await admin('POST', `/api/admin/items/${item.id}/review`, { action: 'approve' });
    const other = await member(s.base, 'Other User', 'other@test.dev');
    await other('POST', `/api/items/${item.id}/claims`, { message: 'It is mine, lost it near the gate.', proof: 'Blue handle' });
    const savedCookie = u.cookie();

    await s.stop();
    assert.ok(existsSync(path.join(dir, 'lostfound.db')), 'database file on disk');
    s = await startServer(dir);

    const g = client(s.base);
    const r = await g('GET', `/api/items/${item.id}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.item.title, 'Persistent umbrella');
    assert.equal(r.body.item.status, 'open');
    assert.equal((await fetch(s.base + item.image)).status, 200, 'uploaded image persisted');

    // Existing session cookie is still valid (JWT secret persisted to the data dir).
    const again = client(s.base);
    again.setCookie(savedCookie);
    assert.equal((await again('GET', '/api/auth/me')).body.user.email, 'persist@test.dev');

    const admin2 = await adminClient(s.base);
    const claims = (await admin2('GET', '/api/admin/claims')).body.claims;
    assert.equal(claims.length, 1);
    assert.equal((await admin2('GET', '/api/admin/users')).body.users.length, 3);
  } finally { await s.stop(); removeDir(dir); }
});

test('demo data is seeded once, not duplicated on restart', async () => {
  const dir = makeDataDir();
  let s = await startServer(dir, { SEED_DEMO: 'true' });
  try {
    const first = (await client(s.base)('GET', '/api/stats')).body;
    assert.ok(first.reports > 0);
    await s.stop();
    s = await startServer(dir, { SEED_DEMO: 'true' });
    const second = (await client(s.base)('GET', '/api/stats')).body;
    assert.deepEqual(second, first);
  } finally { await s.stop(); removeDir(dir); }
});
