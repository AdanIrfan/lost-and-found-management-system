// Test helpers: start a real server against a throwaway data directory, and a
// cookie-keeping HTTP client.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const ADMIN = { email: 'admin@lostfound.local', password: 'AdminPass123' };
export const today = () => new Date().toISOString().slice(0, 10);

export function makeDataDir() {
  return mkdtempSync(path.join(tmpdir(), 'lf-test-'));
}
export function removeDir(dir) {
  rmSync(dir, { recursive: true, force: true });
}

/** Starts server/index.js on a random port. Resolves to { base, stop }. */
export async function startServer(dir, env = {}) {
  const port = 3100 + Math.floor(Math.random() * 2000);
  const proc = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env, PORT: String(port), DATA_DIR: dir, UPLOAD_DIR: path.join(dir, 'uploads'),
      SEED_DEMO: 'false', ADMIN_PASSWORD: ADMIN.password, NODE_ENV: 'test', ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  proc.stderr.on('data', (d) => { stderr += d; });
  await new Promise((resolve, reject) => {
    proc.stdout.on('data', (d) => { if (String(d).includes('running at')) resolve(); });
    proc.on('exit', (code) => reject(new Error(`server exited with ${code}: ${stderr}`)));
  });
  return {
    base: `http://localhost:${port}`,
    stop: () => new Promise((resolve) => { proc.once('exit', resolve); proc.kill(); }),
  };
}

/** Minimal client that keeps the session cookie between calls. */
export function client(base) {
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const h = { cookie, ...headers };
    let payload;
    if (body instanceof FormData) payload = body;
    else if (typeof body === 'string') { h['content-type'] = 'application/json'; payload = body; }
    else if (body) { h['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(base + url, { method, headers: h, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, body: json, text, headers: res.headers };
  };
  call.cookie = () => cookie;
  call.setCookie = (c) => { cookie = c; };
  return call;
}

export function itemForm(fields = {}) {
  const f = new FormData();
  const base = {
    type: 'lost', title: 'Test item', description: 'A test item description long enough.',
    category: 'Electronics', location: 'Main Library', date_occurred: today(),
  };
  for (const [k, v] of Object.entries({ ...base, ...fields })) if (v != null) f.set(k, v);
  return f;
}

/** Registers (or signs in) a member and returns their client. */
export async function member(base, name, email, extra = {}) {
  const c = client(base);
  const r = await c('POST', '/api/auth/register', { name, email, password: 'password123', ...extra });
  if (r.status !== 201) throw new Error(`register failed: ${r.status} ${r.text}`);
  return c;
}

export async function adminClient(base) {
  const c = client(base);
  const r = await c('POST', '/api/auth/login', ADMIN);
  if (r.status !== 200) throw new Error(`admin login failed: ${r.status}`);
  return c;
}

/** Creates a report as `owner` and (optionally) approves it as `admin`. Returns the item id. */
export async function publishedItem(owner, admin, fields = {}) {
  const r = await owner('POST', '/api/items', itemForm(fields));
  if (r.status !== 201) throw new Error(`create failed: ${r.status} ${r.text}`);
  if (admin) await admin('POST', `/api/admin/items/${r.body.item.id}/review`, { action: 'approve' });
  return r.body.item.id;
}
