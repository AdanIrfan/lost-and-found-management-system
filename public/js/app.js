// App bootstrap: session state, client-side router, navigation bar.
import { api } from './api.js';
import { icon } from './icons.js';
import { html, ic, mount, $, $$, hydrate, ripple, toast, initials, timeAgo, skeletonCards } from './ui.js';

export const state = { user: null, unread: 0, meta: null };

const routes = [
  { path: /^\/$/, view: () => import('./views/home.js'), hero: true },
  { path: /^\/browse$/, view: () => import('./views/browse.js') },
  { path: /^\/items\/(\d+)$/, view: () => import('./views/item.js'), keys: ['id'] },
  { path: /^\/items\/(\d+)\/edit$/, view: () => import('./views/report.js'), keys: ['id'], auth: true },
  { path: /^\/report$/, view: () => import('./views/report.js'), auth: true },
  { path: /^\/login$/, view: () => import('./views/auth.js'), guest: true },
  { path: /^\/register$/, view: () => import('./views/auth.js'), guest: true },
  { path: /^\/dashboard$/, view: () => import('./views/dashboard.js'), auth: true },
  { path: /^\/admin$/, view: () => import('./views/admin.js'), admin: true },
];

const app = $('#app');
let cleanup = null;
let navToken = 0;

export async function loadMeta() {
  state.meta ||= await api.get('/meta');
  return state.meta;
}

export async function refreshUser() {
  try {
    const { user, unread } = await api.get('/auth/me');
    state.user = user;
    state.unread = unread;
  } catch { state.user = null; }
  renderNav();
}

export function navigate(url, { replace = false } = {}) {
  if (replace) history.replaceState({}, '', url);
  else history.pushState({}, '', url);
  route();
}

async function route() {
  const token = ++navToken;
  const url = new URL(location.href);
  const match = routes.map((r) => ({ r, m: url.pathname.match(r.path) })).find((x) => x.m);

  if (match?.r.auth && !state.user) return navigate(`/login?next=${encodeURIComponent(url.pathname + url.search)}`, { replace: true });
  if (match?.r.admin && state.user?.role !== 'admin') {
    if (!state.user) return navigate(`/login?next=${encodeURIComponent(url.pathname + url.search)}`, { replace: true });
    toast('That page is for administrators only.', 'error');
    return navigate('/', { replace: true });
  }
  if (match?.r.guest && state.user) return navigate('/dashboard', { replace: true });

  const params = {};
  match?.r.keys?.forEach((k, i) => { params[k] = match.m[i + 1]; });
  const ctx = { params, query: Object.fromEntries(url.searchParams), path: url.pathname, url };

  const swap = async () => {
    cleanup?.(); cleanup = null;
    document.body.classList.toggle('has-hero', Boolean(match?.r.hero));
    document.body.classList.toggle('auth-page', /^\/(login|register)$/.test(url.pathname));
    $('#nav').classList.remove('menu-open');
    toggle.innerHTML = icon('menu');
    toggle.setAttribute('aria-expanded', 'false');
    if (!match) {
      mount(app, notFound());
    } else {
      const mod = await match.r.view();
      if (token !== navToken) return;
      cleanup = (await mod.render(app, ctx)) || null;
    }
    app.classList.remove('page-enter'); void app.offsetWidth; app.classList.add('page-enter');
    updateActiveLinks(url);
    onScroll();
    if (url.hash) document.getElementById(url.hash.slice(1))?.scrollIntoView();
    else window.scrollTo({ top: 0, behavior: 'instant' });
  };

  // Show a lightweight skeleton while a view module loads for the first time.
  if (!app.childElementCount) mount(app, html`<div class="page container"><div class="grid-items">${skeletonCards(8)}</div></div>`);
  try {
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches && app.childElementCount) {
      await document.startViewTransition(swap).updateCallbackDone;
    } else {
      await swap();
    }
  } catch (err) {
    console.error(err);
    mount(app, html`<div class="page container"><div class="empty"><div class="em-icon">${ic('alert')}</div><h3>Couldn't load this page</h3><p>${err.message}</p><a href="/" class="btn btn-primary">Go home</a></div></div>`);
  }
}

function notFound() {
  return html`<section class="page container notfound">
    <div class="big gradient-text">404</div>
    <h1>This page went missing</h1>
    <p class="muted">Ironically, we couldn't find what you were looking for.</p>
    <div class="flex" style="justify-content:center"><a href="/" class="btn btn-primary">Back home</a><a href="/browse" class="btn btn-ghost">Browse items</a></div>
  </section>`;
}

function updateActiveLinks(url) {
  $$('[data-nav]').forEach((a) => {
    const target = a.dataset.nav;
    const on = target === '/' ? url.pathname === '/' && !url.hash : target.startsWith('/#') ? false : url.pathname.startsWith(target);
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

/* ---------- navigation bar ---------- */
function renderNav() {
  const u = state.user;
  const el = $('#nav-actions');
  if (!u) {
    mount(el, html`
      <a href="/login" class="btn btn-ghost btn-sm hide-mobile">Sign in</a>
      <a href="/register" class="btn btn-primary btn-sm">Get started</a>`);
    return;
  }
  mount(el, html`
    <a href="/report?type=lost" class="btn btn-primary btn-sm hide-mobile">${ic('plus')}Report</a>
    <div class="menu" id="notif-menu">
      <button class="icon-btn" id="notif-btn" aria-haspopup="true" aria-expanded="false">
        <span class="sr-only">Notifications${state.unread ? `, ${state.unread} unread` : ''}</span>${ic('bell')}${state.unread ? html`<span class="badge-dot" aria-hidden="true">${state.unread > 9 ? '9+' : state.unread}</span>` : ''}
      </button>
      <div class="menu-panel notif-panel" id="notif-panel"><div class="menu-head"><strong>Notifications</strong></div><div id="notif-list"><p class="muted small" style="padding:.75rem">Loading…</p></div></div>
    </div>
    <div class="menu" id="user-menu">
      <button class="avatar" id="user-btn" aria-haspopup="true" aria-expanded="false"><span aria-hidden="true">${initials(u.name)}</span><span class="sr-only">Account menu for ${u.name}</span></button>
      <div class="menu-panel">
        <div class="menu-head"><strong>${u.name}</strong><span>${u.email}</span></div>
        <a href="/dashboard">${ic('dashboard')}My dashboard</a>
        <a href="/dashboard?tab=claims">${ic('handshake')}My claims</a>
        <a href="/dashboard?tab=profile">${ic('user')}Profile & security</a>
        ${u.role === 'admin' ? html`<a href="/admin">${ic('shield')}Admin console</a>` : ''}
        <button id="logout-btn">${ic('logout')}Sign out</button>
      </div>
    </div>`);

  $('#user-btn').addEventListener('click', (e) => toggleMenu(e, '#user-menu'));
  $('#notif-btn').addEventListener('click', async (e) => {
    const opened = toggleMenu(e, '#notif-menu');
    if (!opened) return;
    try {
      const { notifications } = await api.get('/auth/me/notifications');
      mount($('#notif-list'), notifications.length
        ? html`${notifications.map((n) => html`<a class="notif ${n.read_at ? '' : 'unread'}" href="${n.link || '/dashboard'}"><strong>${n.title}</strong>${n.body ? html`<p>${n.body}</p>` : ''}<time>${timeAgo(n.created_at)}</time></a>`)}`
        : html`<p class="muted small" style="padding:.75rem">You're all caught up.</p>`);
      if (state.unread) {
        await api.post('/auth/me/notifications/read');
        state.unread = 0;
        $('#notif-btn .badge-dot')?.remove();
        $('#notif-btn .sr-only').textContent = 'Notifications';
      }
    } catch (err) { toast(err.message, 'error'); }
  });
  $('#logout-btn').addEventListener('click', async () => {
    await api.post('/auth/logout').catch(() => {});
    state.user = null;
    renderNav();
    toast('You have been signed out.');
    navigate('/');
  });
}

function toggleMenu(e, sel) {
  e.stopPropagation();
  const menu = $(sel);
  const willOpen = !menu.classList.contains('open');
  $$('.menu.open').forEach((m) => m.classList.remove('open'));
  menu.classList.toggle('open', willOpen);
  menu.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', String(willOpen));
  return willOpen;
}

function onScroll() {
  $('#nav').classList.toggle('solid', window.scrollY > 40);
}

/* ---------- global wiring ---------- */
document.addEventListener('click', (e) => {
  if (!e.target.closest('.menu-panel') || e.target.closest('a')) {
    $$('.menu.open').forEach((m) => { m.classList.remove('open'); m.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', 'false'); });
  }
  const a = e.target.closest('a[href]');
  if (a && a.origin === location.origin && !a.target && !a.hasAttribute('download') && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0) {
    if (a.pathname.startsWith('/api/') || a.pathname.startsWith('/uploads/')) return;
    e.preventDefault();
    if (a.pathname === location.pathname && a.search === location.search && a.hash) {
      document.getElementById(a.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
      history.replaceState({}, '', a.href);
      $('#nav').classList.remove('menu-open');
      return;
    }
    navigate(a.pathname + a.search + a.hash);
  }
});
document.addEventListener('pointerdown', ripple);
window.addEventListener('popstate', route);
window.addEventListener('scroll', onScroll, { passive: true });

const toggle = $('#nav-toggle');
toggle.innerHTML = icon('menu');
toggle.addEventListener('click', () => {
  const open = $('#nav').classList.toggle('menu-open');
  toggle.setAttribute('aria-expanded', String(open));
  toggle.innerHTML = icon(open ? 'x' : 'menu');
});

$('#year').textContent = new Date().getFullYear();
hydrate(document.querySelector('footer'));
await refreshUser();
route();
