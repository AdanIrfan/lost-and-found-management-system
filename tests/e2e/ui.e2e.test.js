// Browser end-to-end tests (Playwright + Chromium) for guest, member and admin roles,
// at desktop, tablet and mobile sizes, plus axe-core accessibility checks.
// Run: npm run test:e2e   (needs `npx playwright install chromium` once)
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import sharp from 'sharp';
import { chromium } from 'playwright';
import { startServer, makeDataDir, removeDir, adminClient, client } from '../helpers.js';

const require = createRequire(import.meta.url);
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const SHOTS = path.resolve('test-results/screenshots');
mkdirSync(SHOTS, { recursive: true });

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, tablet: { width: 820, height: 1180 }, mobile: { width: 390, height: 844 } };
const DEMO = { email: 'zainab.demo@example.com', password: 'Demo@12345' };
const ADMIN = { email: 'admin@lostfound.local', password: 'AdminPass123' };

const dir = makeDataDir();
let srv; let B; let browser;
const pageErrors = [];
let fixturePhoto;

before(async () => {
  srv = await startServer(dir, { SEED_DEMO: 'true' });
  B = srv.base;
  browser = await chromium.launch();
  fixturePhoto = path.join(dir, 'fixture.jpg');
  await sharp({ create: { width: 900, height: 600, channels: 3, background: '#1e88e5' } }).jpeg().toFile(fixturePhoto);
});
after(async () => { await browser?.close(); await srv?.stop(); removeDir(dir); });

// `expectNetworkErrors` pages deliberately inject failing responses, so their resource errors are not app bugs.
async function newPage(viewport = VIEWPORTS.desktop, opts = {}, { expectNetworkErrors = false } = {}) {
  const ctx = await browser.newContext({ viewport, ...opts });
  // The site loads its web fonts from Google Fonts. Serve an empty stylesheet instead, so a slow or unreachable
  // external network cannot stall page loads during tests (the app falls back to system fonts; production is unchanged).
  await ctx.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${page.url()}: ${e.message}`));
  page.on('console', (m) => {
    // Expected 4xx responses from deliberately invalid actions are logged by the browser as resource errors.
    const expected = /Failed to load resource: the server responded with a status of 4\d\d/.test(m.text())
      || (expectNetworkErrors && /Failed to load resource/.test(m.text()));
    if (m.type() === 'error' && !expected) {
      pageErrors.push(`${page.url()}: ${m.text()}`);
    }
  });
  return page;
}
/** Opens a page and waits until the app has rendered the route and its data (no loading skeletons left). */
async function go(page, url) {
  await page.goto(B + url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#app').classList.contains('page-enter') && !document.querySelector('#app .skeleton'));
}
async function login(page, { email, password }) {
  await go(page, '/login');
  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('#auth-form button[type=submit]');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
const modalClosed = (page) => page.waitForFunction(() => !document.querySelector('#modal-root').classList.contains('show'));
/** Waits for a toast; on failure records what the page was showing instead. */
async function toast(page, text) {
  try {
    await page.locator('.toast', { hasText: text }).first().waitFor({ timeout: 5000 });
  } catch (err) {
    const name = `fail-toast-${Date.now()}.png`;
    await page.screenshot({ path: `${SHOTS}/${name}` }).catch(() => {});
    const seen = await page.evaluate(() => ({
      url: location.href,
      toasts: [...document.querySelectorAll('.toast')].map((t) => t.textContent),
      formErrors: [...document.querySelectorAll('.form-error.show')].map((e) => e.textContent),
      modalOpen: document.querySelector('#modal-root').classList.contains('show'),
    })).catch(() => ({}));
    throw new Error(`Toast "${text}" not shown. Page state: ${JSON.stringify(seen)} (screenshot ${name})`, { cause: err });
  }
}
async function confirm(page, note) {
  await page.locator('.modal #cd-ok').waitFor();
  if (note !== undefined) await page.fill('#cd-note', note);
  await page.click('.modal #cd-ok');
}
async function noHorizontalOverflow(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}
async function axe(page) {
  await page.addScriptTag({ content: AXE });
  // Ignore elements still mid fade-in so colour-contrast is measured on settled UI.
  // Fades (reveals 0.8 s plus a per-item stagger, page and list entrances) change opacity and so the measured contrast:
  // wait for every finite animation and transition to finish instead of sleeping a fixed time. Infinite loops are skipped.
  await page.evaluate(async () => {
    document.querySelectorAll('.reveal').forEach((el) => el.classList.add('in'));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const finite = (a) => a.effect?.getComputedTiming().endTime !== Infinity;
    await Promise.all(document.getAnimations().filter(finite).map((a) => a.finished.catch(() => {})));
  });
  const res = await page.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
  return res.violations.filter((v) => ['serious', 'critical'].includes(v.impact))
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

/* =================================== GUEST =================================== */
describe('guest', () => {
  test('homepage renders every section with real data and campus images', async () => {
    const page = await newPage();
    await go(page, '/');
    assert.equal(await page.locator('.hero h1').innerText().then((t) => t.includes('bring it back')), true);
    const hero = await page.$eval('#hero-img', (img) => ({ ok: img.complete && img.naturalWidth > 0, src: img.currentSrc }));
    assert.ok(hero.ok, 'hero image loaded'); assert.match(hero.src, /fountain-ground-\d+\.webp$/);
    for (const id of ['#how', '#lost-grid', '#found-grid', '#stats-grid', '.cta', 'footer']) assert.ok(await page.locator(id).count(), id);
    assert.equal(await page.locator('.steps .step').count(), 4);
    assert.ok(await page.locator('#lost-grid .item-card').count() >= 1);
    assert.ok(await page.locator('#found-grid .item-card').count() >= 1);
    await page.locator('#stats-grid').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => Number(document.querySelector('[data-stat="reports"]').textContent) > 0, null, { timeout: 4000 });
    const statsImg = await page.$eval('#stats-img', (img) => img.currentSrc);
    assert.match(statsImg, /campus-lawn-\d+\.webp$/);
    // Image credits present and pointing at the Commons sources.
    const credits = await page.$$eval('.footer-bottom a', (as) => as.map((a) => a.href));
    assert.ok(credits.some((h) => h.includes('Fountain_Ground_2020.jpg')));
    assert.ok(credits.some((h) => h.includes('File:LGU.jpg')));
    assert.match(await page.locator('.footer-bottom').innerText(), /not an official Lahore Garrison University website/);
    await page.screenshot({ path: `${SHOTS}/guest-home.png`, fullPage: true });
    await page.context().close();
  });

  test('hero search, popular chips and nav links route correctly', async () => {
    const page = await newPage();
    await go(page, '/');
    await page.fill('#hero-q', 'wallet');
    await page.selectOption('#hero-type', 'lost');
    await page.click('#hero-search button[type=submit]');
    await page.waitForURL(/\/browse\?q=wallet&type=lost/);
    await page.waitForFunction(() => /item/.test(document.querySelector('#count')?.textContent));
    assert.match(await page.locator('#count').innerText(), /^1 item/);
    await go(page, '/');
    await page.click('.hero-chips a:has-text("Keys")');
    await page.waitForURL(/category=Keys/);
    await page.click('#nav-links a[data-nav="/"]');
    await page.waitForURL(`${B}/`);
    await page.click('#nav-links a:has-text("How it works")');
    await page.waitForFunction(() => Math.abs(document.getElementById('how').getBoundingClientRect().top) < 200);
    await page.click('#nav-links a:has-text("Report an item")');
    await page.waitForURL(/\/login\?next=%2Freport/);
    await page.context().close();
  });

  test('browse: filters, chips, sorting, empty state, pagination and URL sync', async () => {
    // Add enough published reports to need a second page.
    const admin = await adminClient(B);
    for (let i = 0; i < 8; i++) {
      const f = new FormData();
      Object.entries({ type: 'found', title: `Paging item ${i}`, description: 'Extra item to test pagination.', category: 'Other', location: 'Admin Block', date_occurred: new Date().toISOString().slice(0, 10) }).forEach(([k, v]) => f.set(k, v));
      const { item } = (await admin('POST', '/api/items', f)).body;
      await admin('POST', `/api/admin/items/${item.id}/review`, { action: 'approve' });
    }
    const page = await newPage();
    await go(page, '/browse');
    const count = async () => { await page.waitForFunction(() => /found$/.test(document.querySelector('#count')?.textContent || '')); return Number((await page.locator('#count').innerText()).split(' ')[0]); };
    const all = await count();
    assert.ok(all > 12, `need >12 items, got ${all}`);
    assert.equal(await page.locator('#results .item-card').count(), 12);
    await page.click('#pager button[data-p="2"]');
    await page.waitForURL(/page=2/);
    await page.waitForFunction((n) => document.querySelectorAll('#results .item-card').length === n, all - 12);
    await page.click('#type-seg button[data-v="lost"]');
    await page.waitForURL(/type=lost/);
    const lost = await count();
    assert.ok(lost < all && lost > 0);
    assert.doesNotMatch(page.url(), /page=/, 'page resets on filter change');
    await page.selectOption('#f-category', 'Electronics');
    await page.waitForURL(/category=Electronics/);
    assert.equal(await count(), 1);
    assert.equal(await page.locator('#chips button').count(), 2);
    await page.click('#chips button[data-k="category"]');
    await page.waitForURL((u) => !u.search.includes('category'));
    assert.equal(await count(), lost);
    await page.selectOption('#sort', 'oldest');
    await page.waitForURL(/sort=oldest/);
    await page.fill('#q', 'zzzz-nothing-matches');
    await page.waitForSelector('.empty:has-text("No matching items")');
    await page.click('#clear-empty');
    await page.waitForURL(`${B}/browse`);
    assert.equal(await count(), all);
    // Reload keeps state from the URL.
    await go(page, '/browse?type=found&status=resolved');
    assert.equal(await page.inputValue('#f-status'), 'resolved');
    assert.equal(await count(), 2);
    await page.context().close();
  });

  test('item page asks guests to sign in and returns them after login', async () => {
    const page = await newPage();
    const g = client(B);
    const id = (await g('GET', '/api/items?q=Casio')).body.items[0].id;
    await go(page, `/items/${id}`);
    assert.equal(await page.locator('h1').innerText(), 'Casio scientific calculator');
    assert.equal(await page.locator('.timeline').count(), 0, 'activity log hidden from guests');
    await page.click('a:has-text("Sign in to continue")');
    await page.waitForURL(new RegExp(`/login\\?next=/items/${id}`));
    await page.fill('#email', DEMO.email); await page.fill('#password', DEMO.password);
    await page.click('#auth-form button[type=submit]');
    await page.waitForURL(`${B}/items/${id}`);
    await page.waitForSelector('#claim-btn'); // claim button now available
    await page.context().close();
  });

  test('protected pages redirect, unknown pages show 404, missing items show a message', async () => {
    const page = await newPage();
    for (const p of ['/dashboard', '/admin', '/report']) {
      await go(page, p);
      await page.waitForURL(/\/login\?next=/);
    }
    await go(page, '/this-does-not-exist');
    assert.match(await page.locator('h1').innerText(), /went missing/);
    await go(page, '/items/999999');
    await page.waitForSelector('.empty:has-text("Item not found")');
    await page.context().close();
  });

  test('login and registration show validation errors', async () => {
    const page = await newPage();
    await go(page, '/login');
    await page.click('#auth-form button[type=submit]');
    await page.waitForSelector('.field.invalid #email');
    await page.fill('#email', DEMO.email); await page.fill('#password', 'wrong-password1');
    await page.click('#auth-form button[type=submit]');
    await page.waitForSelector('.form-error.show:has-text("Incorrect email or password")');
    await page.click('.toggle-pw');
    assert.equal(await page.getAttribute('#password', 'type'), 'text', 'show-password toggle');
    await go(page, '/register');
    await page.fill('#name', 'Test Person'); await page.fill('#email', DEMO.email); await page.fill('#password', 'abc');
    assert.equal(await page.getAttribute('#pw-meter', 'data-score'), '1');
    await page.click('#auth-form button[type=submit]');
    await page.waitForSelector('.form-error.show:has-text("at least 8")');
    await page.fill('#password', 'StrongPass123!');
    assert.equal(await page.getAttribute('#pw-meter', 'data-score'), '4');
    await page.click('#auth-form button[type=submit]');
    await page.waitForSelector('.field.invalid #email');
    assert.match(await page.locator('.form-error').innerText(), /already exists/);
    await page.context().close();
  });

  test('server and network errors show friendly messages instead of breaking the page', async () => {
    const page = await newPage(VIEWPORTS.desktop, {}, { expectNetworkErrors: true });
    await page.route('**/api/items?*', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Something went wrong on our side. Please try again."}' }));
    await go(page, '/browse');
    await page.waitForSelector('.empty:has-text("Something went wrong")');
    await go(page, '/');
    await page.waitForSelector('#lost-grid .empty:has-text("Couldn\'t load items")');
    await page.unroute('**/api/items?*');
    await page.route('**/api/auth/login', (r) => r.abort('failed'));
    await go(page, '/login');
    await page.fill('#email', 'a@b.co'); await page.fill('#password', 'whatever1');
    await page.click('#auth-form button[type=submit]');
    await page.waitForSelector('.form-error.show:has-text("Network error")');
    await page.context().close();
  });
});

/* =================================== MEMBER =================================== */
describe('member (student / staff)', () => {
  let page; let reportId; let claimItemId;
  before(async () => { page = await newPage(); });
  after(async () => { await page.context().close(); });

  test('registers and sees empty dashboard states', async () => {
    await go(page, '/register');
    await page.fill('#name', 'Sara Ahmed'); await page.fill('#email', 'sara.e2e@example.com');
    await page.fill('#student_id', 'FA-2025-BSCS-999'); await page.fill('#phone', '0301 5556666');
    await page.fill('#password', 'SaraPass123');
    await page.click('#auth-form button[type=submit]');
    await page.waitForURL(/\/dashboard/);
    await toast(page, 'Account created');
    await page.waitForSelector('.empty:has-text("No reports yet")');
    await page.click('#tabs button[data-tab="claims"]');
    await page.waitForSelector('.empty:has-text("No claims yet")');
    assert.match(page.url(), /tab=claims/);
    assert.equal(await page.locator('#user-btn [aria-hidden]').innerText(), 'SA');
    assert.equal(await page.getByRole('button', { name: 'Account menu for Sara Ahmed' }).count(), 1);
  });

  test('reports a lost item with a photo (validation, preview, remove, success)', async () => {
    await go(page, '/report?type=lost');
    assert.ok(await page.isChecked('input[name=type][value=lost]'));
    assert.ok(await page.locator('#hidden-field').isHidden(), 'private detail hidden for lost reports');
    await page.click('.type-option.found');
    assert.ok(await page.locator('#hidden-field').isVisible());
    assert.equal(await page.locator('#date-label').innerText(), 'Date found');
    await page.click('.type-option.lost');
    await page.click('#report-form button[type=submit]');
    await page.waitForSelector('.field.invalid #title');
    await page.fill('#title', 'Silver Casio wristwatch');
    await page.selectOption('#category', 'Accessories');
    await page.fill('#description', 'short');
    await page.selectOption('#location', 'Sports Ground');
    await page.click('#report-form button[type=submit]');
    await page.waitForSelector('.form-error.show:has-text("at least 10")');
    await page.fill('#description', 'Silver Casio watch with a scratched glass, lost during the evening match.');
    await page.setInputFiles('#image', fixturePhoto);
    await page.waitForSelector('#preview.show');
    await page.click('#remove-img');
    assert.ok(await page.locator('#dropzone').isVisible());
    await page.setInputFiles('#image', fixturePhoto);
    await page.waitForSelector('#preview.show');
    await page.click('#report-form button[type=submit]');
    await page.waitForSelector('h1:has-text("Report submitted!")');
    await page.click('a:has-text("View report")');
    await page.waitForURL(/\/items\/\d+$/);
    reportId = Number(page.url().split('/').pop());
    assert.match(await page.locator('.detail-info .status').first().innerText(), /Under review/);
    const src = await page.$eval('#media img', (i) => i.naturalWidth > 0 && i.src);
    assert.match(src, /\/uploads\/.+\.webp$/);
    await page.click('#media img');
    await page.waitForSelector('.lightbox img');
    await page.keyboard.press('Escape');
    await modalClosed(page);
  });

  test('edits the pending report', async () => {
    await page.click('a:has-text("Edit")');
    await page.waitForURL(`${B}/items/${reportId}/edit`);
    assert.equal(await page.inputValue('#title'), 'Silver Casio wristwatch');
    await page.fill('#title', 'Silver Casio wristwatch (F-91W)');
    await page.click('#report-form button[type=submit]');
    await toast(page, 'Changes saved');
    await page.waitForSelector('h1:has-text("F-91W")');
  });

  test('claim dialog keeps typing in the field the user focused (no delayed focus steal)', async () => {
    const id = (await client(B)('GET', '/api/items?q=water%20bottle')).body.items[0].id;
    await go(page, `/items/${id}`);
    await page.click('#claim-btn');
    await page.waitForFunction(() => document.activeElement?.id === 'c-message'); // default autofocus still works
    await page.keyboard.press('Escape');
    await modalClosed(page);
    await page.click('#claim-btn');
    await page.focus('#c-proof'); // focus a field straight away, before the dialog's delayed autofocus runs
    await page.waitForTimeout(150);
    await page.keyboard.type('Engraved initials');
    assert.equal(await page.inputValue('#c-proof'), 'Engraved initials');
    assert.equal(await page.inputValue('#c-message'), '');
    await page.keyboard.press('Escape');
    await modalClosed(page);
  });

  test('a dialog reopened just as the previous one finishes closing stays usable', async () => {
    await go(page, `/items/${(await client(B)('GET', '/api/items?q=water%20bottle')).body.items[0].id}`);
    // closeModal clears the old markup 320 ms after closing; a dialog opened right before that must survive it.
    for (const delay of [0, 150, 300, 310, 315, 319]) {
      await page.evaluate(async (delay) => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        document.querySelector('#claim-btn').click();
        await wait(100);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await wait(delay);
        document.querySelector('#claim-btn').click();
        await wait(500);
      }, delay);
      assert.equal(await page.locator('#modal-root.show #claim-form').count(), 1, `dialog lost when reopened ${delay} ms after closing`);
      await page.keyboard.press('Escape');
      await modalClosed(page);
      await page.waitForFunction(() => !document.querySelector('#modal-root').childElementCount);
    }
  });

  test('a dialog closed in the same frame it was opened stays closed', async () => {
    await go(page, `/items/${(await client(B)('GET', '/api/items?q=water%20bottle')).body.items[0].id}`);
    const stillOpen = await page.evaluate(async () => {
      document.querySelector('#claim-btn').click();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); // before the first frame
      await new Promise((r) => setTimeout(r, 500));
      return document.querySelector('#modal-root').classList.contains('show');
    });
    assert.equal(stillOpen, false);
  });

  test('submits a claim (modal validation, Escape closes, pending state)', async () => {
    claimItemId = (await client(B)('GET', '/api/items?q=water%20bottle')).body.items[0].id;
    await go(page, `/items/${claimItemId}`);
    await page.click('#claim-btn');
    await page.waitForSelector('.modal #claim-form');
    await page.keyboard.press('Escape');
    await modalClosed(page);
    await page.click('#claim-btn');
    await page.fill('#c-message', 'too short');
    await page.fill('#c-proof', 'Engraved initials S.A. near the base');
    await page.click('#claim-form button[type=submit]');
    await page.waitForSelector('#claim-form .form-error.show');
    await page.fill('#c-message', 'This is my Milton bottle, I left it in the auditorium after the seminar.');
    await page.click('#claim-form button[type=submit]');
    await toast(page, 'Claim submitted');
    await page.waitForSelector('h3:has-text("Your claim is being reviewed")');
  });

  test('withdraws and re-submits a claim from the dashboard', async () => {
    await go(page, '/dashboard?tab=claims');
    await page.click('[data-withdraw]');
    await confirm(page);
    await toast(page, 'Claim withdrawn');
    await page.waitForSelector('.row-card .status.withdrawn');
    await go(page, `/items/${claimItemId}`);
    await page.click('#claim-btn');
    await page.fill('#c-message', 'This is my Milton bottle, I left it in the auditorium after the seminar.');
    await page.fill('#c-proof', 'Engraved initials S.A. near the base');
    await page.click('#claim-form button[type=submit]');
    await toast(page, 'Claim submitted');
  });

  test('cannot open the admin console', async () => {
    await go(page, '/admin');
    await toast(page, 'administrators only');
    await page.waitForURL(`${B}/`);
    assert.equal(await page.locator('#user-menu a[href="/admin"]').count(), 0);
  });

  test('updates profile and sees a wrong-password error', async () => {
    await go(page, '/dashboard?tab=profile');
    await page.fill('#p-phone', '0301 0000000');
    await page.click('#profile-form button[type=submit]');
    await toast(page, 'Profile updated');
    await page.fill('#cur', 'NotMyPassword1'); await page.fill('#np', 'NewSaraPass123');
    await page.click('#pw-form button[type=submit]');
    await page.waitForSelector('#pw-form .form-error.show:has-text("Current password is incorrect")');
  });

  /* ---- admin acts, then member sees the results ---- */
  test('admin: overview, chart, report approval/rejection, claim approval, users', async () => {
    const admin = await newPage();
    await login(admin, ADMIN);
    await admin.waitForURL(`${B}/admin`);
    await admin.waitForSelector('#chart svg .bar');
    await admin.waitForFunction(() => Number(document.querySelector('[data-kpi="pending_reports"]').textContent) >= 2);
    await admin.hover('#chart svg rect[data-tip]');
    await admin.waitForFunction(() => getComputedStyle(document.querySelector('.chart-tip')).opacity === '1');
    await admin.click('details summary:has-text("View as table")');
    assert.equal(await admin.locator('details table tbody tr').count(), 14);

    // Reports: reject (reason required), then approve the member's report.
    await admin.click('#tabs button[data-tab="reports"]');
    await admin.waitForSelector(`[data-approve="${reportId}"]`);
    const usb = (await (await adminClient(B))('GET', '/api/admin/items?status=pending&q=USB')).body.items[0].id;
    await admin.click(`[data-reject="${usb}"]`);
    await admin.click('.modal #cd-ok');
    await admin.waitForSelector('.modal .field.invalid');
    await admin.fill('#cd-note', 'Please add the drive colour.');
    await admin.click('.modal #cd-ok');
    await toast(admin, 'returned to the reporter');
    await admin.click(`[data-approve="${reportId}"]`);
    await toast(admin, 'approved and published');
    await admin.waitForSelector(`[data-approve="${reportId}"]`, { state: 'detached' });

    // Claims: approve Sara's claim (side-by-side evidence visible).
    await admin.click('#tabs button[data-tab="claims"]');
    const card = admin.locator('.card', { hasText: 'Steel water bottle' });
    await card.waitFor();
    assert.match(await card.locator('.compare .secret').innerText(), /Initials engraved/);
    assert.match(await card.innerText(), /Sara Ahmed/);
    await card.locator('[data-approve]').click();
    await confirm(admin, 'Collect from the Lost & Found desk');
    await toast(admin, 'Claim approved');

    // Users: find, suspend and reactivate.
    await admin.click('#tabs button[data-tab="users"]');
    await admin.fill('#uq input', 'usman');
    await admin.press('#uq input', 'Enter');
    await admin.waitForSelector('td:has-text("usman.demo@example.com")');
    await admin.click('[data-status][data-to="suspended"]');
    await confirm(admin);
    await toast(admin, 'Account suspended');
    const suspended = await newPage();
    await go(suspended, '/login');
    await suspended.fill('#email', 'usman.demo@example.com'); await suspended.fill('#password', 'Demo@12345');
    await suspended.click('#auth-form button[type=submit]');
    await suspended.waitForSelector('.form-error.show:has-text("suspended")');
    await admin.click('[data-status][data-to="active"]');
    await toast(admin, 'Account reactivated');
    await suspended.click('#auth-form button[type=submit]');
    await suspended.waitForURL(/\/dashboard/);
    await suspended.context().close();
    await admin.screenshot({ path: `${SHOTS}/admin-users.png` });
    await admin.context().close();
  });

  test('member gets notifications and sees verified contact details', async () => {
    await go(page, '/dashboard');
    await page.waitForSelector('#notif-btn .badge-dot');
    await page.click('#notif-btn');
    await page.waitForSelector('#notif-list .notif:has-text("Your report is now live")');
    await page.waitForSelector('#notif-list .notif:has-text("Your claim was approved")');
    await page.waitForSelector('#notif-btn .badge-dot', { state: 'detached' });
    await page.click('#tabs button[data-tab="claims"]');
    await page.waitForSelector('.note:has-text("Verified! Contact")');
    await go(page, `/items/${claimItemId}`);
    await page.waitForSelector('.contact-card a[href^="mailto:"]');
    await go(page, '/dashboard');
    await page.waitForSelector(`.row-card:has-text("F-91W") .status.open`);
  });

  test('reporter marks the found item returned (as admin) and member deletes own report', async () => {
    const admin = await newPage();
    await login(admin, ADMIN);
    await go(admin, `/items/${claimItemId}`);
    await admin.click('#resolve-btn');
    await confirm(admin, 'Handed over at the desk');
    await toast(admin, 'Marked as returned');
    await admin.waitForSelector('.action-box:has-text("Reunited!")');
    await admin.context().close();

    await go(page, `/items/${reportId}`);
    await page.click('#delete-btn');
    await confirm(page);
    await toast(page, 'Report deleted');
    await page.waitForURL(/\/dashboard/);
    await page.waitForSelector('.empty:has-text("No reports yet")');
  });

  test('rejected report shows feedback and can be fixed and resubmitted', async () => {
    const z = await newPage();
    await login(z, DEMO);
    await z.waitForSelector('.row-card:has-text("USB flash drive") .note.bad:has-text("drive colour")');
    await z.click('.row-card:has-text("USB flash drive") a:has-text("Fix & resubmit")');
    await z.fill('#description', 'SanDisk 32GB in a red plastic casing with my FYP files on it.');
    await z.click('#report-form button[type=submit]');
    await toast(z, 'resubmitted for review');
    await z.waitForSelector('.detail-info .status.pending');
    await z.context().close();
  });

  test('logs out', async () => {
    await page.click('#user-btn');
    await page.click('#logout-btn');
    await toast(page, 'signed out');
    await page.waitForSelector('#nav-actions a:has-text("Sign in")');
  });
});

/* =================================== RESPONSIVE =================================== */
describe('responsive layouts', () => {
  for (const [name, vp] of Object.entries(VIEWPORTS)) {
    test(`${name} (${vp.width}×${vp.height}): no horizontal overflow on any page`, async () => {
      const page = await newPage(vp);
      await login(page, ADMIN);
      const itemId = (await client(B)('GET', '/api/items?limit=1')).body.items[0].id;
      const routes = ['/', '/browse', `/items/${itemId}`, '/report', '/dashboard', '/dashboard?tab=profile', '/admin', '/admin?tab=claims', '/admin?tab=users'];
      for (const r of routes) {
        await go(page, r);
        await page.waitForTimeout(400);
        assert.ok(await noHorizontalOverflow(page), `${r} overflows at ${name}`);
      }
      await go(page, '/');
      await page.screenshot({ path: `${SHOTS}/${name}-home.png` });
      await go(page, '/browse');
      await page.screenshot({ path: `${SHOTS}/${name}-browse.png` });
      await page.context().close();
      const guest = await newPage(vp);
      for (const r of ['/login', '/register']) {
        await go(guest, r);
        assert.ok(await noHorizontalOverflow(guest), `${r} overflows at ${name}`);
      }
      await guest.context().close();
    });
  }

  test('mobile: hamburger menu and filter drawer work', async () => {
    const page = await newPage(VIEWPORTS.mobile);
    await go(page, '/');
    await page.click('#nav-toggle');
    assert.equal(await page.getAttribute('#nav-toggle', 'aria-expanded'), 'true');
    await page.click('#nav-links a:has-text("Browse items")');
    await page.waitForURL(/\/browse/);
    await page.waitForFunction(() => document.querySelector('#nav-toggle').getAttribute('aria-expanded') === 'false'); // menu closes after navigating
    assert.ok(!(await page.locator('#nav').getAttribute('class')).includes('menu-open'));
    await page.click('#open-filters');
    await page.waitForTimeout(500);
    const box = await page.locator('#filters').boundingBox();
    assert.ok(box && box.y < 844 && box.y + box.height <= 845, 'drawer is on screen');
    await page.click('#filters #type-seg button[data-v="found"]');
    await page.waitForURL(/type=found/);
    await page.click('#apply-close');
    await page.waitForTimeout(500);
    assert.ok((await page.locator('#filters').boundingBox()).y >= 844, 'drawer closed');
    await page.screenshot({ path: `${SHOTS}/mobile-browse-filtered.png` });
    await page.context().close();
  });

  test('reduced motion: content is visible without animations', async () => {
    const page = await newPage(VIEWPORTS.desktop, { reducedMotion: 'reduce' });
    await go(page, '/');
    const hidden = await page.$$eval('.reveal', (els) => els.filter((e) => getComputedStyle(e).opacity !== '1').length);
    assert.equal(hidden, 0);
    await page.context().close();
  });
});

/* =================================== ACCESSIBILITY =================================== */
describe('accessibility (axe-core, serious + critical)', () => {
  const pages = [['guest', '/'], ['guest', '/browse'], ['guest', '/login'], ['guest', '/register'], ['guest', '/items/2'],
    ['admin', '/report'], ['admin', '/dashboard'], ['admin', '/admin'], ['admin', '/admin?tab=claims'], ['admin', '/admin?tab=users']];
  test('no serious or critical violations on key pages', async () => {
    // bypassCSP only lets the test inject axe-core; the app's real CSP is checked in tests/security.test.js.
    const guest = await newPage(VIEWPORTS.desktop, { bypassCSP: true });
    const admin = await newPage(VIEWPORTS.desktop, { bypassCSP: true });
    await login(admin, ADMIN);
    const problems = [];
    for (const [who, url] of pages) {
      const p = who === 'admin' ? admin : guest;
      await go(p, url);
      const v = await axe(p);
      if (v.length) problems.push(`${url}: ${v.join('; ')}`);
    }
    await guest.context().close(); await admin.context().close();
    assert.deepEqual(problems, []);
  });
});

test('no uncaught JavaScript errors were logged during the whole run', () => {
  assert.deepEqual(pageErrors, []);
});
