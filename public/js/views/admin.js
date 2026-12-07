import { api, qs } from '../api.js';
import { state } from '../app.js';
import {
  html, ic, mount, $, $$, itemArt, statusPill, typeBadge, formatDate, timeAgo, emptyState, toast,
  confirmDialog, countUp, escape, initials,
} from '../ui.js';

const TABS = [
  ['overview', 'Overview', 'dashboard'],
  ['reports', 'Reports', 'file'],
  ['claims', 'Claims', 'handshake'],
  ['users', 'Users', 'users'],
];
// Validated categorical pair (light surface): lost = orange, found = teal.
const SERIES = { lost: { label: 'Lost', color: '#ea580c' }, found: { label: 'Found', color: '#0d9488' } };

const EVENT_TEXT = {
  reported: 'reported', approved: 'approved', rejected: 'returned for changes', edited: 'edited', resubmitted: 'resubmitted',
  claim_submitted: 'claimed', claim_withdrawn: 'withdrew a claim on', claim_approved: 'verified a claim on',
  claim_rejected: 'declined a claim on', resolved: 'resolved',
};

export async function render(app, { query }) {
  let tab = TABS.some(([k]) => k === query.tab) ? query.tab : 'overview';
  mount(app, html`
  <section class="page container">
    <div class="page-hero">
      <span class="eyebrow">Admin console</span>
      <h1>Lost &amp; Found office</h1>
      <p>Verify reports, review ownership claims and manage community members.</p>
    </div>
    <div class="tabs" role="tablist" id="tabs">${TABS.map(([k, l, i]) => html`<button role="tab" data-tab="${k}">${ic(i)}${l}<span class="count" data-count="${k}" hidden></span></button>`)}</div>
    <div id="panel" role="tabpanel"></div>
  </section>`);

  const show = (k, sub = {}) => {
    tab = k;
    $$('#tabs button').forEach((b) => { const on = b.dataset.tab === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); });
    history.replaceState({}, '', k === 'overview' ? '/admin' : `/admin?tab=${k}`);
    ({ overview, reports, claims, users })[k]($('#panel'), sub, show);
  };
  $$('#tabs button').forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));
  show(tab);
  refreshCounts();
}

async function refreshCounts() {
  try {
    const { counts } = await api.get('/admin/overview');
    for (const [k, v] of [['reports', counts.pending_reports], ['claims', counts.pending_claims]]) {
      const el = $(`[data-count="${k}"]`);
      if (el) { el.hidden = !v; el.textContent = v; }
    }
    return counts;
  } catch { return null; }
}

/* ---------- overview ---------- */
async function overview(panel, _sub, show) {
  mount(panel, html`<div class="kpis">${Array.from({ length: 4 }, () => html`<div class="kpi"><div class="skeleton skel-line w60"></div><div class="skeleton" style="height:34px;width:50%;margin-top:.75rem"></div></div>`)}</div><div class="skeleton" style="height:320px;border-radius:18px"></div>`);
  let data;
  try { data = await api.get('/admin/overview'); } catch (err) { mount(panel, emptyState({ title: 'Could not load overview', text: err.message, iconName: 'alert' })); return; }
  const { counts, daily, byCategory, recent } = data;
  const kpis = [
    ['pending_reports', 'Reports to verify', 'file', '#fef3c7', '#b45309', 'Waiting for review', 'reports'],
    ['pending_claims', 'Claims to verify', 'handshake', '#ede9fe', '#6d28d9', 'Ownership checks', 'claims'],
    ['open_items', 'Open reports', 'search', '#e0f2fe', '#0369a1', `${counts.awaiting_handover} awaiting handover`],
    ['resolved', 'Items returned', 'check', '#d1fae5', '#047857', `${counts.users} members · ${counts.new_users} new this week`],
  ];
  mount(panel, html`
    <div class="kpis">${kpis.map(([k, label, i, bg, fg, sub, link]) => html`
      <div class="kpi ${link && counts[k] ? 'attention' : ''}" ${link ? html`role="button" tabindex="0" data-go="${link}" style="cursor:pointer"` : ''}>
        <div class="kh">${label}<span class="ki" style="background:${bg};color:${fg}">${ic(i)}</span></div>
        <div class="kv" data-kpi="${k}">0</div><div class="ks">${sub}</div>
      </div>`)}</div>
    <div class="admin-grid">
      <div class="card card-pad">
        <div class="flex between"><div><h3 style="margin:0">Reports per day</h3><p class="small muted" style="margin:0">Last 14 days, by report type</p></div>
          <div class="chart-legend">${Object.values(SERIES).map((s) => html`<span><i style="background:${s.color}"></i>${s.label}</span>`)}</div></div>
        <div id="chart" style="margin-top:1rem"></div>
        <details style="margin-top:.75rem"><summary class="small muted" style="cursor:pointer">View as table</summary>
          <div class="table-wrap" style="margin-top:.5rem"><table><thead><tr><th>Day</th><th>Lost</th><th>Found</th></tr></thead>
          <tbody>${daily.map((d) => html`<tr><td>${formatDate(d.day, { weekday: 'short', day: 'numeric', month: 'short' })}</td><td>${d.lost}</td><td>${d.found}</td></tr>`)}</tbody></table></div></details>
      </div>
      <div class="stack">
        <div class="card card-pad">
          <h3>Reports by category</h3>
          ${byCategory.length ? byCategory.slice(0, 7).map((c) => html`<div class="hbar"><span>${c.category}</span><div class="track"><div class="fill" style="width:${(c.n / byCategory[0].n) * 100}%"></div></div><span>${c.n}</span></div>`) : html`<p class="muted small">No reports yet.</p>`}
        </div>
        <div class="card card-pad">
          <h3>Recent activity</h3>
          <ul class="activity">${recent.length ? recent.map((e) => html`<li><span class="ai">${ic('activity')}</span><div><strong>${e.actor || 'Someone'}</strong> ${EVENT_TEXT[e.event] || e.event} <a href="/items/${e.item_id}" style="color:var(--emerald-600);font-weight:600">${e.title}</a><time>${timeAgo(e.created_at)}</time></div></li>`) : html`<li class="muted small">Nothing yet.</li>`}</ul>
        </div>
      </div>
    </div>`);
  for (const [k] of kpis) countUp($(`[data-kpi="${k}"]`), counts[k]);
  $$('[data-go]', panel).forEach((el) => {
    const go = () => show(el.dataset.go);
    el.addEventListener('click', go);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
  });
  drawChart($('#chart'), daily);
}

/** Grouped column chart (lost vs found per day) with per-bar hover tooltips. */
function drawChart(el, daily) {
  const W = 640; const H = 240; const pad = { l: 32, r: 8, t: 12, b: 28 };
  const max = Math.max(2, ...daily.flatMap((d) => [d.lost, d.found]));
  const ticks = niceTicks(max);
  const top = ticks.at(-1);
  const iw = W - pad.l - pad.r; const ih = H - pad.t - pad.b;
  const band = iw / daily.length;
  const bw = Math.min(12, (band - 8) / 2); // two bars per day, 2px gap between them
  const y = (v) => pad.t + ih - (v / top) * ih;
  const bar = (x, v, color, d, key) => {
    if (!v) return '';
    const h = ih * (v / top); const r = Math.min(4, h); const y0 = pad.t + ih;
    // Rounded data-end (top), square at the baseline.
    const p = `M${x},${y0}V${y0 - h + r}Q${x},${y0 - h} ${x + r},${y0 - h}H${x + bw - r}Q${x + bw},${y0 - h} ${x + bw},${y0 - h + r}V${y0}Z`;
    return `<path class="bar" d="${p}" fill="${color}"/><rect x="${x - 2}" y="${pad.t}" width="${bw + 4}" height="${ih}" fill="transparent" data-tip="${escape(`${formatDate(d.day, { weekday: 'short', day: 'numeric', month: 'short' })}: ${v} ${SERIES[key].label.toLowerCase()}`)}"/>`;
  };
  const svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Column chart of lost and found reports per day over the last 14 days">
    ${ticks.map((t) => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}" stroke="#e2e8f0" stroke-width="1"/><text x="${pad.l - 8}" y="${y(t) + 4}" text-anchor="end" font-size="11" fill="#64748b">${t}</text>`).join('')}
    ${daily.map((d, i) => {
      const cx = pad.l + band * i + band / 2;
      const label = i % 2 === 0 || daily.length <= 7 ? `<text x="${cx}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#64748b">${escape(formatDate(d.day, { day: 'numeric', month: 'short' }))}</text>` : '';
      return bar(cx - bw - 1, d.lost, SERIES.lost.color, d, 'lost') + bar(cx + 1, d.found, SERIES.found.color, d, 'found') + label;
    }).join('')}
    <line x1="${pad.l}" x2="${W - pad.r}" y1="${pad.t + ih}" y2="${pad.t + ih}" stroke="#cbd5e1" stroke-width="1"/>
  </svg>`;
  el.innerHTML = svg;
  let tip = $('.chart-tip');
  if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; document.body.append(tip); }
  el.addEventListener('pointermove', (e) => {
    const t = e.target.closest('[data-tip]');
    if (!t) { tip.style.opacity = 0; return; }
    tip.textContent = t.dataset.tip;
    tip.style.left = `${e.clientX + 12}px`; tip.style.top = `${e.clientY - 34}px`; tip.style.opacity = 1;
  });
  el.addEventListener('pointerleave', () => { tip.style.opacity = 0; });
}

function niceTicks(max) {
  const step = max <= 5 ? 1 : max <= 10 ? 2 : Math.ceil(max / 5 / 5) * 5;
  const out = [];
  for (let v = 0; v <= max + step - 1 && out.length < 8; v += step) out.push(v);
  if (out.at(-1) < max) out.push(out.at(-1) + step);
  return out;
}

/* ---------- reports ---------- */
async function reports(panel, sub = {}) {
  const status = sub.status || 'pending';
  const q = sub.q || '';
  mount(panel, html`
    <div class="toolbar">
      <div class="pills" id="status-pills">${['pending', 'open', 'claimed', 'resolved', 'rejected', 'all'].map((s) => html`<button class="${s === status ? 'on' : ''}" data-s="${s}">${s === 'all' ? 'All' : s[0].toUpperCase() + s.slice(1)}</button>`)}</div>
      <form class="input-icon" id="rq">${ic('search')}<input class="input" name="q" type="search" placeholder="Search title or reporter…" value="${q}" aria-label="Search reports"></form>
    </div>
    <div id="list"><div class="list">${Array.from({ length: 3 }, () => html`<div class="skeleton" style="height:110px;border-radius:18px"></div>`)}</div></div>`);
  $$('#status-pills button', panel).forEach((b) => b.addEventListener('click', () => reports(panel, { status: b.dataset.s, q })));
  $('#rq', panel).addEventListener('submit', (e) => { e.preventDefault(); reports(panel, { status, q: e.target.q.value.trim() }); });

  try {
    const { items } = await api.get(`/admin/items${qs({ status, q })}`);
    if (!items.length) {
      mount($('#list', panel), emptyState({ title: status === 'pending' ? 'All caught up!' : 'No reports here', text: status === 'pending' ? 'There are no reports waiting for verification.' : 'Try another status filter.', iconName: 'check' }));
      return;
    }
    mount($('#list', panel), html`<div class="list">${items.map((it) => html`
      <div class="row-card">
        <div class="row-thumb">${itemArt(it)}</div>
        <div class="row-main">
          <h3><a href="/items/${it.id}">${it.title}</a></h3>
          <div class="meta">${typeBadge(it.type)}${statusPill(it.status)}<span>${it.category}</span><span>${ic('pin')} ${it.location}</span><span>${formatDate(it.date_occurred)}</span></div>
          <p class="small" style="margin:.5rem 0 0;color:var(--text-2)">${it.description.length > 220 ? `${it.description.slice(0, 220)}…` : it.description}</p>
          <div class="meta" style="margin-top:.4rem"><span>By <strong>${it.reporter.name}</strong> (${it.reporter.email})</span><span>${timeAgo(it.created_at)}</span>${it.pending_claims ? html`<span style="color:var(--violet-500);font-weight:600">${it.pending_claims} pending claim(s)</span>` : ''}</div>
          ${it.hidden_details ? html`<div class="note">${ic('lock')} <strong>Private detail:</strong> ${it.hidden_details}</div>` : ''}
          ${it.admin_note && it.status === 'rejected' ? html`<div class="note bad"><strong>Your note:</strong> ${it.admin_note}</div>` : ''}
        </div>
        <div class="row-actions">
          ${['pending', 'rejected'].includes(it.status) ? html`<button class="btn btn-success btn-sm" data-approve="${it.id}">${ic('check')}Approve</button>` : ''}
          ${it.status === 'pending' ? html`<button class="btn btn-ghost btn-sm" data-reject="${it.id}">${ic('x')}Reject</button>` : ''}
          ${['open', 'claimed'].includes(it.status) ? html`<button class="btn btn-soft btn-sm" data-resolve="${it.id}">${ic('handshake')}Mark returned</button>` : ''}
          <button class="btn btn-ghost btn-sm" data-delete="${it.id}" style="color:var(--danger)">${ic('trash')}Delete</button>
        </div>
      </div>`)}</div>`);

    const reload = () => { reports(panel, { status, q }); refreshCounts(); };
    const act = async (fn, msg) => { try { await fn(); toast(msg); reload(); } catch (err) { toast(err.message, 'error'); } };
    $$('[data-approve]', panel).forEach((b) => b.addEventListener('click', () => act(() => api.post(`/admin/items/${b.dataset.approve}/review`, { action: 'approve' }), 'Report approved and published.')));
    $$('[data-reject]', panel).forEach((b) => b.addEventListener('click', async () => {
      const note = await confirmDialog({ title: 'Reject this report?', text: 'The reporter will see your reason and can fix and resubmit the report.', confirmLabel: 'Reject report', danger: true, noteLabel: 'Reason (shared with the reporter)', noteRequired: true });
      if (note) act(() => api.post(`/admin/items/${b.dataset.reject}/review`, { action: 'reject', note }), 'Report returned to the reporter.');
    }));
    $$('[data-resolve]', panel).forEach((b) => b.addEventListener('click', async () => {
      const note = await confirmDialog({ title: 'Mark as returned?', text: 'Closes the report and any pending claims.', confirmLabel: 'Mark returned', noteLabel: 'Optional note' });
      if (note) act(() => api.post(`/items/${b.dataset.resolve}/resolve`, { note: note === true ? '' : note }), 'Marked as returned.');
    }));
    $$('[data-delete]', panel).forEach((b) => b.addEventListener('click', async () => {
      if (await confirmDialog({ title: 'Delete this report?', text: 'This permanently removes the report, photo and claims.', confirmLabel: 'Delete', danger: true })) {
        act(() => api.del(`/items/${b.dataset.delete}`), 'Report deleted.');
      }
    }));
  } catch (err) { mount($('#list', panel), emptyState({ title: 'Could not load reports', text: err.message, iconName: 'alert' })); }
}

/* ---------- claims ---------- */
async function claims(panel, sub = {}) {
  const status = sub.status || 'pending';
  mount(panel, html`
    <div class="toolbar"><div class="pills" id="claim-pills">${['pending', 'approved', 'rejected', 'withdrawn', 'all'].map((s) => html`<button class="${s === status ? 'on' : ''}" data-s="${s}">${s[0].toUpperCase() + s.slice(1)}</button>`)}</div></div>
    <div id="list"><div class="list">${Array.from({ length: 2 }, () => html`<div class="skeleton" style="height:200px;border-radius:18px"></div>`)}</div></div>`);
  $$('#claim-pills button', panel).forEach((b) => b.addEventListener('click', () => claims(panel, { status: b.dataset.s })));

  try {
    const { claims: rows } = await api.get(`/admin/claims${qs({ status })}`);
    if (!rows.length) {
      mount($('#list', panel), emptyState({ title: status === 'pending' ? 'No claims to verify' : 'No claims here', text: status === 'pending' ? 'New ownership claims will appear here for verification.' : 'Try another filter.', iconName: 'handshake' }));
      return;
    }
    mount($('#list', panel), html`<div class="list">${rows.map((c) => html`
      <div class="card card-pad">
        <div class="flex between">
          <div class="flex"><div class="row-thumb" style="width:64px;height:64px">${itemArt(c.item)}</div>
            <div><h3 style="margin:0;font-size:1.05rem"><a href="/items/${c.item.id}">${c.item.title}</a></h3>
            <div class="flex small muted" style="gap:.5rem">${typeBadge(c.item.type)}<span>${c.item.location}</span><span>${formatDate(c.item.date_occurred)}</span><span>Reported by ${c.item.reporter.name}</span></div></div></div>
          ${statusPill(c.status)}
        </div>
        <div class="compare">
          <div class="secret"><h4>${ic('lock')} What the reporter knows</h4>
            <p><strong>Description:</strong> ${c.item.description}</p>
            <p style="margin:0"><strong>Private detail:</strong> ${c.item.hidden_details || html`<span class="muted">None provided</span>`}</p></div>
          <div><h4>${ic('user')} Claimant's evidence</h4>
            <p><strong>Message:</strong> ${c.message}</p>
            <p style="margin:0"><strong>Proof:</strong> ${c.proof || html`<span class="muted">None provided</span>`}</p></div>
        </div>
        <div class="flex between">
          <div class="small muted">${ic('user')} <strong style="color:var(--text)">${c.claimant.name}</strong> · ${c.claimant.email}${c.claimant.phone ? ` · ${c.claimant.phone}` : ''}${c.claimant.student_id ? ` · ${c.claimant.student_id}` : ''} · ${timeAgo(c.created_at)}</div>
          ${c.status === 'pending' ? html`<div class="flex">
            <button class="btn btn-ghost btn-sm" data-reject="${c.id}">${ic('x')}Decline</button>
            <button class="btn btn-success btn-sm" data-approve="${c.id}" ${c.item.status !== 'open' ? html`disabled title="Item is not open"` : ''}>${ic('check')}Verify &amp; approve</button></div>`
            : c.admin_note ? html`<span class="small muted">Note: ${c.admin_note}</span>` : ''}
        </div>
      </div>`)}</div>`);

    const reload = () => { claims(panel, { status }); refreshCounts(); };
    $$('[data-approve]', panel).forEach((b) => b.addEventListener('click', async () => {
      const note = await confirmDialog({ title: 'Approve this claim?', text: 'Both people will see each other\'s contact details so they can arrange the handover. Other pending claims on this item are declined automatically.', confirmLabel: 'Approve claim', noteLabel: 'Optional note (e.g. collect from the Lost & Found desk)' });
      if (!note) return;
      try { await api.post(`/admin/claims/${b.dataset.approve}/review`, { action: 'approve', note: note === true ? '' : note }); toast('Claim approved. Both parties have been notified.'); reload(); } catch (err) { toast(err.message, 'error'); }
    }));
    $$('[data-reject]', panel).forEach((b) => b.addEventListener('click', async () => {
      const note = await confirmDialog({ title: 'Decline this claim?', text: 'The claimant will see your reason.', confirmLabel: 'Decline claim', danger: true, noteLabel: 'Reason', noteRequired: true });
      if (!note) return;
      try { await api.post(`/admin/claims/${b.dataset.reject}/review`, { action: 'reject', note }); toast('Claim declined.'); reload(); } catch (err) { toast(err.message, 'error'); }
    }));
  } catch (err) { mount($('#list', panel), emptyState({ title: 'Could not load claims', text: err.message, iconName: 'alert' })); }
}

/* ---------- users ---------- */
async function users(panel, sub = {}) {
  const q = sub.q || '';
  mount(panel, html`
    <div class="toolbar"><form class="input-icon" id="uq">${ic('search')}<input class="input" name="q" type="search" placeholder="Search name, email or ID…" value="${q}" aria-label="Search users"></form></div>
    <div id="list"><div class="skeleton" style="height:300px;border-radius:18px"></div></div>`);
  $('#uq', panel).addEventListener('submit', (e) => { e.preventDefault(); users(panel, { q: e.target.q.value.trim() }); });
  try {
    const { users: rows } = await api.get(`/admin/users${qs({ q })}`);
    mount($('#list', panel), rows.length ? html`<div class="table-wrap"><table>
      <thead><tr><th>Member</th><th>Student / Employee ID</th><th>Role</th><th>Status</th><th>Activity</th><th>Joined</th><th><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${rows.map((u) => html`<tr>
        <td><div class="flex" style="flex-wrap:nowrap"><span class="avatar" style="width:36px;height:36px;font-size:.8rem;cursor:default">${initials(u.name)}</span><div><strong>${u.name}</strong><div class="small muted">${u.email}</div></div></div></td>
        <td>${u.student_id || html`<span class="muted">-</span>`}</td>
        <td>${u.role === 'admin' ? html`<span class="status claimed">Admin</span>` : html`<span class="status withdrawn">Member</span>`}</td>
        <td>${statusPill(u.status)}</td>
        <td class="small">${u.reports} reports · ${u.claims} claims</td>
        <td class="small muted">${formatDate(u.created_at)}</td>
        <td>${u.id === state.user.id ? html`<span class="small muted">You</span>` : html`<div class="flex" style="flex-wrap:nowrap">
          <button class="btn btn-ghost btn-sm" data-role="${u.id}" data-to="${u.role === 'admin' ? 'user' : 'admin'}">${u.role === 'admin' ? 'Remove admin' : 'Make admin'}</button>
          <button class="btn btn-sm ${u.status === 'active' ? 'btn-ghost' : 'btn-success'}" data-status="${u.id}" data-to="${u.status === 'active' ? 'suspended' : 'active'}" ${u.status === 'active' ? html`style="color:var(--danger)"` : ''}>${u.status === 'active' ? 'Suspend' : 'Reactivate'}</button></div>`}</td>
      </tr>`)}</tbody></table></div>` : emptyState({ title: 'No users found', text: 'Try a different search.', iconName: 'users' }));

    const update = async (id, body, msg, confirmOpts) => {
      if (confirmOpts && !(await confirmDialog(confirmOpts))) return;
      try { await api.patch(`/admin/users/${id}`, body); toast(msg); users(panel, { q }); } catch (err) { toast(err.message, 'error'); }
    };
    $$('[data-role]', panel).forEach((b) => b.addEventListener('click', () => update(b.dataset.role, { role: b.dataset.to }, 'Role updated.',
      b.dataset.to === 'admin' ? { title: 'Grant admin access?', text: 'Admins can approve reports, verify claims and manage users.', confirmLabel: 'Make admin' } : null)));
    $$('[data-status]', panel).forEach((b) => b.addEventListener('click', () => update(b.dataset.status, { status: b.dataset.to }, b.dataset.to === 'active' ? 'Account reactivated.' : 'Account suspended.',
      b.dataset.to === 'suspended' ? { title: 'Suspend this account?', text: 'The member will be signed out and unable to sign in until reactivated.', confirmLabel: 'Suspend', danger: true } : null)));
  } catch (err) { mount($('#list', panel), emptyState({ title: 'Could not load users', text: err.message, iconName: 'alert' })); }
}
