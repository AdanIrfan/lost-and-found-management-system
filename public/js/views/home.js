import { api, qs } from '../api.js';
import { navigate, loadMeta } from '../app.js';
import { html, ic, mount, $, itemCard, skeletonCards, emptyState, countUp, hydrate, timeAgo } from '../ui.js';

const srcset = (name) => `/img/campus/${name}-640.webp 640w, /img/campus/${name}-1280.webp 1280w, /img/campus/${name}-1920.webp 1920w`;
// Tiny blurred previews shown while the full campus photo downloads.
const LQIP = 'data:image/webp;base64,UklGRpgAAABXRUJQVlA4IIwAAADQBACdASoYABIAPu1qrFEppaQiqAqpMB2JQAAFzo9Z6INyG7xYFXW1v0E+B6aqqAD331Cd2Xhjwp3vU5o1UCeghRqViF7XxeG6bzYH2BLxOzPK2WpLKC8Ufp5pYDoe4vKLv6BKwVIFndnhVLx+LXlo3BtNiDXOiL7OvMjHkxvFwUFNsPBbk5hzBccAAA==';

const STEPS = [
  { icon: 'file', color: 'linear-gradient(135deg,#f43f5e,#f97316)', title: 'Report it', text: 'Lost something, or found something? Post a report with a photo, location and date in under a minute.' },
  { icon: 'shield', color: 'linear-gradient(135deg,#8b5cf6,#6366f1)', title: 'We verify', text: 'The Lost & Found office reviews every report before it goes live, which keeps the board accurate and spam-free.' },
  { icon: 'search', color: 'linear-gradient(135deg,#0ea5e9,#14b8a6)', title: 'Search & claim', text: 'Browse by category or location. Spotted your item? Submit a claim with details only the owner would know.' },
  { icon: 'handshake', color: 'linear-gradient(135deg,#10b981,#22c55e)', title: 'Get it back', text: 'Once a claim is verified, both sides see each other\'s contact details and arrange a safe handover on campus.' },
];

export async function render(app) {
  const meta = await loadMeta();
  mount(app, html`
  <section class="hero" aria-labelledby="hero-title">
    <div class="hero-media" aria-hidden="true">
      <img id="hero-img" src="/img/campus/fountain-ground-1280.webp" srcset="${srcset('fountain-ground')}" sizes="100vw"
           alt="" fetchpriority="high" decoding="async">
      <img class="lqip" src="${LQIP}" alt="">
    </div>
    <div class="orb o1"></div><div class="orb o2"></div><div class="orb o3"></div>
    <div class="container hero-grid">
      <div>
        <span class="hero-badge"><span class="pulse"></span>For the Lahore Garrison University community</span>
        <h1 id="hero-title">
          <span class="line"><span>Lost something</span></span>
          <span class="line"><span>on campus?</span></span>
          <span class="line"><span class="shine">Let's bring it back.</span></span>
        </h1>
        <p class="hero-lead">From the Fountain Ground to the library, LGU Lost &amp; Found connects the people who lose things with the people who find them, and checks every claim along the way.</p>
        <form class="hero-search" id="hero-search" role="search">
          ${ic('search')}
          <label class="sr-only" for="hero-q">Search lost and found items</label>
          <input id="hero-q" name="q" type="search" placeholder="Try “wallet”, “ID card”, “charger”…" autocomplete="off">
          <label class="sr-only" for="hero-type">Item type</label>
          <select id="hero-type" name="type"><option value="">All items</option><option value="lost">Lost</option><option value="found">Found</option></select>
          <button class="btn btn-primary" type="submit">Search</button>
        </form>
        <div class="hero-chips"><span>Popular:</span>
          ${['ID & Cards', 'Electronics', 'Keys', 'Bags & Wallets'].filter((c) => meta.categories.includes(c)).map((c) => html`<a class="chip" href="/browse${qs({ category: c })}">${c}</a>`)}
        </div>
        <div class="hero-cta">
          <a href="/report?type=lost" class="btn btn-gold btn-lg">${ic('search')}I lost something</a>
          <a href="/report?type=found" class="btn btn-glass btn-lg">${ic('heart')}I found something</a>
        </div>
      </div>
      <div class="hero-visual" aria-hidden="true" id="hero-visual"></div>
    </div>
    <a href="#how" class="scroll-cue"><i></i>Scroll</a>
  </section>

  <section class="section" id="how" aria-labelledby="how-title">
    <div class="container">
      <div class="section-head reveal">
        <span class="eyebrow">How it works</span>
        <h2 id="how-title">From <span class="gradient-text">“oh no”</span> to “got it” in four steps</h2>
        <p>A simple, verified process that keeps belongings and personal details safe.</p>
      </div>
      <div class="steps">
        ${STEPS.map((s, i) => html`
          <div class="step reveal" style="--i:${i}">
            <div class="step-icon" style="background:${s.color}">${ic(s.icon)}<span class="step-num">${i + 1}</span></div>
            <h3>${s.title}</h3><p>${s.text}</p>
          </div>`)}
      </div>
    </div>
  </section>

  <section class="section bg-soft" aria-labelledby="lost-title" style="padding-top:0">
    <div class="container">
      <div class="section-row reveal">
        <div><span class="eyebrow">Recently lost</span><h2 id="lost-title">Help someone find these</h2><p>Seen any of these around campus? Let the owner know.</p></div>
        <a class="link-arrow" href="/browse?type=lost">View all lost items ${ic('arrow')}</a>
      </div>
      <div class="grid-items" id="lost-grid">${skeletonCards(4)}</div>
    </div>
  </section>

  <section class="section bg-soft" aria-labelledby="found-title" style="padding-top:2rem">
    <div class="container">
      <div class="section-row reveal">
        <div><span class="eyebrow">Recently found</span><h2 id="found-title">Is one of these yours?</h2><p>Items handed in by the LGU community, waiting for their owners.</p></div>
        <a class="link-arrow" href="/browse?type=found">View all found items ${ic('arrow')}</a>
      </div>
      <div class="grid-items" id="found-grid">${skeletonCards(4)}</div>
    </div>
  </section>

  <section class="section stats-section" aria-labelledby="stats-title">
    <div class="stats-bg" aria-hidden="true"><img src="/img/campus/campus-lawn-1280.webp" srcset="${srcset('campus-lawn')}" sizes="100vw" alt="" loading="lazy" decoding="async" id="stats-img"></div>
    <div class="container">
      <div class="section-head reveal">
        <span class="eyebrow">Live statistics</span>
        <h2 id="stats-title">A campus that looks out for each other</h2>
        <p>Every report, recovery and member counts toward a more helpful LGU.</p>
      </div>
      <div class="stats-grid" id="stats-grid">
        ${[
          ['reports', 'Items reported', 'file', 'rgb(14 165 233 / .2)', '#7dd3fc'],
          ['recovered', 'Items recovered', 'handshake', 'rgb(16 185 129 / .2)', '#6ee7b7'],
          ['users', 'Active members', 'users', 'rgb(251 191 36 / .2)', '#fde68a'],
          ['recovery_rate', 'Recovery rate', 'trending', 'rgb(244 63 94 / .2)', '#fda4af'],
        ].map(([k, label, ico, bg, fg], i) => html`
          <div class="stat-card reveal" style="--i:${i}">
            <div class="stat-icon" style="background:${bg};color:${fg}">${ic(ico)}</div>
            <div class="stat-value"><span data-stat="${k}">0</span>${k === 'recovery_rate' ? '%' : ''}</div>
            <div class="stat-label">${label}</div><span class="ring"></span>
          </div>`)}
      </div>
    </div>
  </section>

  <section class="section" aria-labelledby="cta-title">
    <div class="container">
      <div class="cta reveal">
        <div>
          <span class="eyebrow" style="color:#fde68a">Don't wait</span>
          <h2 id="cta-title">Missing something? The sooner you report it, the sooner it's back.</h2>
          <p>Most items turn up within the first 48 hours. Post a report now and we'll let you know when there's news.</p>
        </div>
        <div class="cta-actions">
          <a href="/report?type=lost" class="btn btn-gold btn-lg">Report a lost item ${ic('arrow', 'arrow')}</a>
          <a href="/browse" class="btn btn-glass btn-lg">Browse found items</a>
          <span class="cta-note">${ic('lock')}Your contact details stay private until a claim is verified.</span>
        </div>
      </div>
    </div>
  </section>`);

  const img = $('#hero-img');
  if (img.complete) img.classList.add('loaded');
  else img.addEventListener('load', () => img.classList.add('loaded'), { once: true });

  $('#hero-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    navigate(`/browse${qs({ q: f.get('q').trim(), type: f.get('type') })}`);
  });

  const parallax = setupParallax();
  loadContent();
  return () => parallax();
}

async function loadContent() {
  const [lost, found, stats] = await Promise.allSettled([
    api.get(`/items${qs({ type: 'lost', limit: 4 })}`),
    api.get(`/items${qs({ type: 'found', limit: 4 })}`),
    api.get('/stats'),
  ]);

  const fill = (sel, res, type) => {
    const el = $(sel);
    if (!el) return;
    if (res.status !== 'fulfilled') {
      mount(el, emptyState({ title: 'Couldn\'t load items', text: res.reason?.message || 'Please refresh the page.', iconName: 'alert' }));
      return;
    }
    const items = res.value.items;
    mount(el, items.length ? html`${items.map(itemCard)}` : emptyState({
      title: `No ${type} items right now`,
      text: type === 'lost' ? 'Good news: nobody is looking for anything at the moment.' : 'Nothing has been handed in yet. Found something? Report it.',
      iconName: type === 'lost' ? 'search' : 'heart',
      action: html`<a class="btn btn-primary" href="/report?type=${type}">Report a ${type} item</a>`,
    }));
  };
  fill('#lost-grid', lost, 'lost');
  fill('#found-grid', found, 'found');

  // Floating "live" cards in the hero use the latest real reports.
  const recent = [...(found.value?.items || []).slice(0, 2), ...(lost.value?.items || []).slice(0, 1)];
  const visual = $('#hero-visual');
  if (visual && recent.length) {
    mount(visual, html`${recent.map((it, i) => html`
      <div class="float-card c${i + 1}">
        <div class="fc-top">
          <div class="fc-icon" style="background:${it.type === 'lost' ? 'var(--grad-lost)' : 'var(--grad-found)'}">${ic(it.type === 'lost' ? 'search' : 'heart')}</div>
          <div><strong>${it.title}</strong><small>${it.type === 'lost' ? 'Lost' : 'Found'} · ${it.location}</small></div>
        </div>
        ${i === 0 ? html`<div class="fc-bar"><i></i></div><div class="fc-meta"><span>Verified report</span><span>${timeAgo(it.created_at)}</span></div>` : ''}
      </div>`)}`);
  }

  if (stats.status === 'fulfilled') {
    for (const [k, v] of Object.entries(stats.value)) {
      const el = document.querySelector(`[data-stat="${k}"]`);
      if (el) countUp(el, v);
    }
  }
  hydrate(document.querySelector('#app'));
}

/** Subtle parallax on the stats background; disabled for reduced motion. */
function setupParallax() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  let raf = 0;
  const onScroll = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const el = $('#stats-img');
      if (!el) return;
      const r = el.parentElement.parentElement.getBoundingClientRect();
      const p = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
      el.style.transform = `translateY(${p * -40}px) scale(1.08)`;
    });
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  return () => removeEventListener('scroll', onScroll);
}

