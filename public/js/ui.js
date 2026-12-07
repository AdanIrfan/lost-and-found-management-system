// Rendering helpers and shared UI components.
import { icon, CATEGORY_ART } from './icons.js';

/* ---------- safe templating ---------- */
// html`...` escapes every interpolated value unless it is itself html`` output or raw().
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = (s) => new Safe(String(s ?? ''));
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
function renderVal(v) {
  if (v == null || v === false) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(renderVal).join('');
  return escape(v);
}
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s + (i < vals.length ? renderVal(vals[i]) : ''); });
  return new Safe(out);
}
export const ic = (name, cls) => raw(icon(name, cls));
export function mount(el, tpl) { el.innerHTML = String(tpl); hydrate(el); return el; }
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Replace <span data-icon="name"> placeholders and wire up reveal animations. */
export function hydrate(root = document) {
  $$('[data-icon]', root).forEach((el) => { el.outerHTML = icon(el.dataset.icon); });
  observeReveal(root);
}

/* ---------- formatting ---------- */
export const parseDate = (s) => (s ? new Date(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`) : null);
export function formatDate(s, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!s) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : parseDate(s);
  return d.toLocaleDateString('en-GB', opts);
}
export function timeAgo(s) {
  const d = parseDate(s);
  if (!d) return '';
  const sec = Math.round((Date.now() - d.getTime()) / 1000);
  if (sec < 60) return 'just now';
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [u, n] of units) {
    const v = Math.floor(sec / n);
    if (v >= 1) return `${v} ${u}${v > 1 ? 's' : ''} ago`;
  }
  return 'just now';
}
export const initials = (name = '') => name.split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';

export const STATUS_LABEL = {
  pending: 'Under review', open: 'Open', claimed: 'Claim verified', resolved: 'Returned', rejected: 'Needs changes',
  approved: 'Approved', withdrawn: 'Withdrawn', active: 'Active', suspended: 'Suspended',
};
export const statusPill = (s, label) => html`<span class="status ${s}">${label || STATUS_LABEL[s] || s}</span>`;
export const typeBadge = (t) => html`<span class="type-badge ${t}">${ic(t === 'lost' ? 'search' : 'heart')}${t}</span>`;

export function itemArt(item, { eager = false } = {}) {
  if (item.image) {
    return html`<img src="${item.image}" alt="Photo of ${item.title}" loading="${eager ? 'eager' : 'lazy'}" decoding="async">`;
  }
  const art = CATEGORY_ART[item.category] || CATEGORY_ART.Other;
  return html`<div class="placeholder-art" style="--art-bg:${art.bg}" role="img" aria-label="${item.category}">${ic(art.icon)}</div>`;
}

export function itemCard(item, i = 0) {
  return html`
  <article class="item-card ${item.type} reveal" style="--i:${i % 6}">
    <div class="item-media">
      ${itemArt(item)}
      <div class="item-tags">${typeBadge(item.type)}${item.status !== 'open' ? statusPill(item.status) : ''}</div>
    </div>
    <div class="item-body">
      <h3><a href="/items/${item.id}">${item.title}</a></h3>
      <div class="item-meta">
        <span>${ic('pin')}${item.location}${item.location_note ? html` · ${item.location_note}` : ''}</span>
        <span>${ic('calendar')}${item.type === 'lost' ? 'Lost' : 'Found'} ${formatDate(item.date_occurred)}</span>
      </div>
      <div class="item-foot"><span class="cat-pill">${item.category}</span><span>${timeAgo(item.created_at)}</span></div>
    </div>
  </article>`;
}

export function skeletonCards(n = 4) {
  return raw(Array.from({ length: n }, () => `
    <div class="skel-card" aria-hidden="true">
      <div class="skeleton media"></div>
      <div class="lines"><div class="skeleton skel-line h20 w80"></div><div class="skeleton skel-line w60"></div><div class="skeleton skel-line w40"></div></div>
    </div>`).join(''));
}

export function emptyState({ title, text, iconName = 'inbox', action = '' }) {
  return html`<div class="empty"><div class="em-icon">${ic(iconName)}</div><h3>${title}</h3><p>${text}</p>${action}</div>`;
}

/** Report progress tracker: Submitted → Verified → Claimed → Returned. */
export function tracker(item) {
  const order = ['pending', 'open', 'claimed', 'resolved'];
  const labels = ['Submitted', 'Verified', item.type === 'found' ? 'Owner found' : 'Match found', 'Returned'];
  if (item.status === 'rejected') {
    return html`<div class="tracker">
      <div class="tstep done"><div class="dot">${ic('check')}</div>Submitted</div>
      <div class="tstep fail"><div class="dot">${ic('x')}</div>Needs changes</div></div>`;
  }
  const idx = order.indexOf(item.status);
  return html`<div class="tracker" aria-label="Status: ${STATUS_LABEL[item.status]}">${labels.map((l, i) => {
    const cls = i < idx || (i === idx && item.status === 'resolved') ? 'done' : i === idx ? 'current done' : '';
    return html`<div class="tstep ${cls}"><div class="dot">${ic('check')}</div>${l}</div>`;
  })}</div>`;
}

/* ---------- scroll reveal ---------- */
const revealObserver = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('in'); revealObserver.unobserve(e.target); }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 })
  : null;
export function observeReveal(root = document) {
  $$('.reveal:not(.in)', root).forEach((el) => (revealObserver ? revealObserver.observe(el) : el.classList.add('in')));
}

/** Animate numbers from 0 when they scroll into view. */
export function countUp(el, target) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const run = () => {
    if (reduce) { el.textContent = target.toLocaleString(); return; }
    const start = performance.now();
    const dur = 1600;
    const step = (t) => {
      const p = Math.min((t - start) / dur, 1);
      el.textContent = Math.round(target * (1 - (1 - p) ** 4)).toLocaleString();
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); run(); } }, { threshold: 0.4 });
  io.observe(el);
}

/* ---------- toasts ---------- */
export function toast(message, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${icon(type === 'error' ? 'alert' : 'check')}<p>${escape(message)}</p>`;
  $('#toasts').append(el);
  setTimeout(() => { el.classList.add('leaving'); el.addEventListener('animationend', () => el.remove()); }, 4200);
}

/* ---------- modal ---------- */
let modalCleanup = null;
let modalClearTimer = null; // pending removal of a closed dialog's markup
let modalShowFrame = 0; // pending frame that starts the open animation
export function openModal(content, { wide = false, label = 'Dialog' } = {}) {
  closeModal(true);
  const root = $('#modal-root');
  const lastFocus = document.activeElement;
  root.innerHTML = `<div class="modal-backdrop" data-close></div>
    <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${escape(label)}">
      <button class="icon-btn modal-close" data-close aria-label="Close dialog">${icon('x')}</button>
      <div class="modal-body">${String(content)}</div>
    </div>`;
  hydrate(root);
  root.setAttribute('aria-hidden', 'false');
  modalShowFrame = requestAnimationFrame(() => root.classList.add('show'));
  document.body.style.overflow = 'hidden';
  const modal = $('.modal', root);
  const onKey = (e) => {
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab') { // keep focus inside the dialog
      const f = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', modal).filter((x) => !x.disabled);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    }
  };
  const onClick = (e) => { if (e.target.closest('[data-close]')) closeModal(); };
  document.addEventListener('keydown', onKey);
  root.addEventListener('click', onClick);
  // Move focus into the dialog once it is shown, unless the user has already focused a field in it:
  // stealing focus then would send their typing to the wrong field.
  setTimeout(() => {
    if (!modal.contains(document.activeElement)) ($('input, textarea, select', modal) || $('.modal-close', modal)).focus();
  }, 60);
  modalCleanup = () => {
    document.removeEventListener('keydown', onKey);
    root.removeEventListener('click', onClick);
    lastFocus?.focus?.();
  };
  return modal;
}
export function closeModal(immediate = false) {
  const root = $('#modal-root');
  // A dialog is open from openModal() on, even before its first frame adds `show`; closing it then must still work.
  if (!modalCleanup && !immediate) return;
  cancelAnimationFrame(modalShowFrame);
  modalCleanup?.(); modalCleanup = null;
  root.classList.remove('show');
  root.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  clearTimeout(modalClearTimer); // a dialog opened now must not be wiped by an earlier close
  if (immediate) root.innerHTML = '';
  else modalClearTimer = setTimeout(() => { if (!root.classList.contains('show')) root.innerHTML = ''; }, 320);
}

/** Promise-based confirmation, optionally asking for a note. Resolves to note string / true, or null. */
export function confirmDialog({ title, text, confirmLabel = 'Confirm', danger = false, noteLabel, noteRequired = false }) {
  return new Promise((resolve) => {
    const modal = openModal(html`
      <h2>${title}</h2>
      <p class="muted">${text}</p>
      ${noteLabel ? html`<div class="field"><label for="cd-note">${noteLabel}</label><textarea id="cd-note" class="input" maxlength="400" rows="3"></textarea><span class="error-text">Please add a short reason.</span></div>` : ''}
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close>Cancel</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="cd-ok">${confirmLabel}</button>
      </div>`, { label: title });
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    $('#cd-ok', modal).addEventListener('click', () => {
      const note = noteLabel ? $('#cd-note', modal).value.trim() : true;
      if (noteRequired && !note) { $('#cd-note', modal).closest('.field').classList.add('invalid'); return; }
      finish(note || true);
      closeModal();
    });
    $$('[data-close]', modal.parentElement).forEach((b) => b.addEventListener('click', () => finish(null)));
    document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { finish(null); document.removeEventListener('keydown', esc); } });
  });
}

/* ---------- forms ---------- */
export function setLoading(btn, on) {
  if (!btn) return;
  btn.classList.toggle('loading', on);
  btn.disabled = on;
}
export function showFormError(form, err) {
  $$('.field.invalid', form).forEach((f) => f.classList.remove('invalid'));
  const box = $('.form-error', form);
  if (err?.field) {
    const input = form.elements[err.field];
    const field = input?.closest?.('.field');
    if (field) {
      field.classList.add('invalid');
      const et = $('.error-text', field);
      if (et) et.textContent = err.message;
      input.focus();
    }
  }
  if (box) {
    box.innerHTML = `${icon('alert')}<span>${escape(err?.message || 'Something went wrong')}</span>`;
    box.classList.remove('show'); void box.offsetWidth; box.classList.add('show');
  } else {
    toast(err?.message || 'Something went wrong', 'error');
  }
}
export function clearFormError(form) {
  $('.form-error', form)?.classList.remove('show');
  $$('.field.invalid', form).forEach((f) => f.classList.remove('invalid'));
}

/* ---------- small effects ---------- */
export function ripple(e) {
  const btn = e.target.closest('.btn');
  if (!btn || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = btn.getBoundingClientRect();
  const size = Math.max(r.width, r.height);
  const span = document.createElement('span');
  span.className = 'ripple';
  Object.assign(span.style, { width: `${size}px`, height: `${size}px`, left: `${e.clientX - r.left - size / 2}px`, top: `${e.clientY - r.top - size / 2}px` });
  btn.append(span);
  span.addEventListener('animationend', () => span.remove());
}

export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#10b981', '#14b8a6', '#0ea5e9', '#fbbf24', '#f43f5e', '#8b5cf6'];
  for (let i = 0; i < 70; i++) {
    const c = document.createElement('i');
    c.className = 'confetti';
    Object.assign(c.style, {
      left: `${Math.random() * 100}vw`, background: colors[i % colors.length],
      animationDuration: `${2 + Math.random() * 2}s`, animationDelay: `${Math.random() * 0.4}s`,
      transform: `rotate(${Math.random() * 360}deg)`,
    });
    document.body.append(c);
    c.addEventListener('animationend', () => c.remove());
  }
}

export function pwScore(pw) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) s++;
  return pw ? Math.max(s, 1) : 0;
}

export function lightbox(src, alt) {
  openModal(html`<div class="lightbox"><img src="${src}" alt="${alt}"></div>`, { wide: true, label: alt });
}
