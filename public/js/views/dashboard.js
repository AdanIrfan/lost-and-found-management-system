import { api } from '../api.js';
import { state, refreshUser } from '../app.js';
import {
  html, ic, mount, $, $$, itemArt, statusPill, typeBadge, formatDate, timeAgo, tracker, initials,
  emptyState, toast, setLoading, showFormError, clearFormError, confirmDialog,
} from '../ui.js';

const TABS = [
  ['reports', 'My reports', 'file'],
  ['claims', 'My claims', 'handshake'],
  ['profile', 'Profile & security', 'user'],
];

export async function render(app, { query }) {
  const u = state.user;
  let tab = TABS.some(([k]) => k === query.tab) ? query.tab : 'reports';

  mount(app, html`
  <section class="page container">
    <div class="page-hero">
      <div class="dash-head">
        <div class="who">
          <span class="avatar lg">${initials(u.name)}</span>
          <div><span class="eyebrow" style="margin:0">My dashboard</span><h1 style="margin:0">Hi, ${u.name.split(' ')[0]}</h1>
          <p>Track your reports and claims, all in one place.</p></div>
        </div>
        <a href="/report?type=lost" class="btn btn-gold">${ic('plus')}New report</a>
      </div>
    </div>
    <div class="tabs" role="tablist" id="tabs">${TABS.map(([k, l, i]) => html`<button role="tab" data-tab="${k}">${ic(i)}${l}</button>`)}</div>
    <div id="panel" role="tabpanel"></div>
  </section>`);

  const show = (k) => {
    tab = k;
    $$('#tabs button').forEach((b) => { const on = b.dataset.tab === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    history.replaceState({}, '', k === 'reports' ? '/dashboard' : `/dashboard?tab=${k}`);
    ({ reports: renderReports, claims: renderClaims, profile: renderProfile })[k]($('#panel'));
  };
  $$('#tabs button').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
  show(tab);
}

const skeletonRows = (n = 3) => html`<div class="list">${Array.from({ length: n }, () => html`<div class="row-card"><div class="skeleton" style="width:88px;height:88px;border-radius:12px"></div><div class="stack" style="gap:.5rem"><div class="skeleton skel-line h20 w60"></div><div class="skeleton skel-line w40"></div></div><div></div></div>`)}</div>`;

async function renderReports(panel) {
  mount(panel, skeletonRows());
  try {
    const { items } = await api.get('/me/items');
    if (!items.length) {
      mount(panel, emptyState({ title: 'No reports yet', text: 'When you report a lost or found item, you can follow its progress here.', iconName: 'file', action: html`<a class="btn btn-primary" href="/report">Report an item</a>` }));
      return;
    }
    mount(panel, html`<div class="list">${items.map((it, i) => html`
      <div class="row-card reveal" style="--i:${i % 6}">
        <div class="row-thumb">${itemArt(it)}</div>
        <div class="row-main">
          <h3><a href="/items/${it.id}">${it.title}</a></h3>
          <div class="meta">${typeBadge(it.type)}${statusPill(it.status)}<span>${ic('pin', '')} ${it.location}</span><span>${formatDate(it.date_occurred)}</span>
            ${it.pending_claims ? html`<span style="color:var(--violet-500);font-weight:600">${it.pending_claims} claim${it.pending_claims > 1 ? 's' : ''} under review</span>` : ''}</div>
          ${tracker(it)}
          ${it.status === 'rejected' && it.admin_note ? html`<div class="note bad"><strong>Office feedback:</strong> ${it.admin_note}</div>` : ''}
        </div>
        <div class="row-actions">
          <a class="btn btn-soft btn-sm" href="/items/${it.id}">View</a>
          ${['pending', 'open', 'rejected'].includes(it.status) ? html`<a class="btn btn-ghost btn-sm" href="/items/${it.id}/edit">${it.status === 'rejected' ? 'Fix & resubmit' : 'Edit'}</a>` : ''}
        </div>
      </div>`)}</div>`);
  } catch (err) { mount(panel, emptyState({ title: 'Could not load reports', text: err.message, iconName: 'alert' })); }
}

async function renderClaims(panel) {
  mount(panel, skeletonRows());
  try {
    const { claims } = await api.get('/me/claims');
    if (!claims.length) {
      mount(panel, emptyState({ title: 'No claims yet', text: 'Spot your item in the found list? Open it and press “This is mine” to start a claim.', iconName: 'handshake', action: html`<a class="btn btn-primary" href="/browse?type=found">Browse found items</a>` }));
      return;
    }
    mount(panel, html`<div class="list">${claims.map((c, i) => html`
      <div class="row-card reveal" style="--i:${i % 6}">
        <div class="row-thumb">${itemArt(c.item)}</div>
        <div class="row-main">
          <h3><a href="/items/${c.item.id}">${c.item.title}</a></h3>
          <div class="meta">${statusPill(c.status, c.status === 'pending' ? 'Awaiting verification' : undefined)}<span>Submitted ${timeAgo(c.created_at)}</span>${c.reviewed_at ? html`<span>Reviewed ${timeAgo(c.reviewed_at)}</span>` : ''}</div>
          ${c.status === 'approved' && c.contact ? html`<div class="note" style="background:#ecfdf5;color:#065f46"><strong>Verified! Contact ${c.contact.name}</strong> to arrange the handover:
            ${c.contact.email ? html` <a href="mailto:${c.contact.email}" style="text-decoration:underline">${c.contact.email}</a>` : ''}${c.contact.phone ? html` · <a href="tel:${c.contact.phone}" style="text-decoration:underline">${c.contact.phone}</a>` : ''}</div>` : ''}
          ${c.status === 'rejected' && c.admin_note ? html`<div class="note bad"><strong>Reason:</strong> ${c.admin_note}</div>` : ''}
        </div>
        <div class="row-actions">
          <a class="btn btn-soft btn-sm" href="/items/${c.item.id}">View item</a>
          ${c.status === 'pending' ? html`<button class="btn btn-ghost btn-sm" data-withdraw="${c.id}">Withdraw</button>` : ''}
        </div>
      </div>`)}</div>`);
    $$('[data-withdraw]', panel).forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmDialog({ title: 'Withdraw this claim?', text: 'The Lost & Found office will stop reviewing it.', confirmLabel: 'Withdraw', danger: true }))) return;
      try { await api.post(`/claims/${b.dataset.withdraw}/withdraw`); toast('Claim withdrawn.'); renderClaims(panel); } catch (err) { toast(err.message, 'error'); }
    }));
  } catch (err) { mount(panel, emptyState({ title: 'Could not load claims', text: err.message, iconName: 'alert' })); }
}

function renderProfile(panel) {
  const u = state.user;
  mount(panel, html`
  <div class="row-2" style="align-items:start;gap:1.5rem">
    <form class="card card-pad" id="profile-form" novalidate>
      <h3>Profile</h3>
      <p class="muted small">Your contact details are only shared with the other person after a claim is verified.</p>
      <div class="form-error" role="alert"></div>
      <div class="field"><label for="p-name">Full name</label><input class="input" id="p-name" name="name" value="${u.name}" required maxlength="80"><span class="error-text"></span></div>
      <div class="field"><label for="p-email">Email</label><input class="input" id="p-email" value="${u.email}" disabled><span class="hint">Contact the office to change your email.</span></div>
      <div class="field"><label for="p-sid">Student / Employee ID</label><input class="input" id="p-sid" name="student_id" value="${u.student_id || ''}" maxlength="40"><span class="error-text"></span></div>
      <div class="field"><label for="p-phone">Phone</label><input class="input" id="p-phone" name="phone" type="tel" value="${u.phone || ''}" maxlength="20"><span class="error-text"></span></div>
      <button class="btn btn-primary" type="submit">Save profile</button>
    </form>
    <form class="card card-pad" id="pw-form" novalidate>
      <h3>Change password</h3>
      <p class="muted small">Use at least 8 characters with letters and numbers.</p>
      <div class="form-error" role="alert"></div>
      <div class="field"><label for="cur">Current password</label><input class="input" id="cur" name="current_password" type="password" autocomplete="current-password" required><span class="error-text"></span></div>
      <div class="field"><label for="np">New password</label><input class="input" id="np" name="new_password" type="password" autocomplete="new-password" required minlength="8"><span class="error-text"></span></div>
      <button class="btn btn-ghost" type="submit">Update password</button>
      <p class="small muted" style="margin-top:1rem">Member since ${formatDate(u.created_at)}</p>
    </form>
  </div>`);

  const submit = (form, build, done) => form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormError(form);
    const btn = form.querySelector('[type=submit]');
    setLoading(btn, true);
    try { await api.patch('/auth/me', build()); await refreshUser(); done(); } catch (err) {
      showFormError(form, err.field === 'password' ? { ...err, message: err.message, field: 'new_password' } : err);
    } finally { setLoading(btn, false); }
  });

  const pf = $('#profile-form');
  submit(pf, () => Object.fromEntries(new FormData(pf)), () => toast('Profile updated.'));
  const pwf = $('#pw-form');
  submit(pwf, () => ({ name: state.user.name, student_id: state.user.student_id, phone: state.user.phone, ...Object.fromEntries(new FormData(pwf)) }), () => { pwf.reset(); toast('Password updated.'); });
}
