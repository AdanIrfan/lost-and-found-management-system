import { api } from '../api.js';
import { state, navigate } from '../app.js';
import {
  html, ic, mount, $, itemArt, itemCard, typeBadge, statusPill, formatDate, timeAgo, tracker,
  openModal, closeModal, confirmDialog, toast, setLoading, showFormError, clearFormError, lightbox, emptyState, confetti,
} from '../ui.js';

const EVENT_LABEL = {
  reported: 'Report submitted', approved: 'Verified & published', rejected: 'Returned for changes', edited: 'Report updated',
  resubmitted: 'Resubmitted for review', claim_submitted: 'Claim submitted', claim_withdrawn: 'Claim withdrawn',
  claim_approved: 'Claim verified by the office', claim_rejected: 'Claim declined', resolved: 'Returned to owner',
};

export async function render(app, { params }) {
  mount(app, html`<section class="page container"><div class="detail-grid"><div class="skeleton" style="aspect-ratio:4/3;border-radius:26px"></div>
    <div class="stack"><div class="skeleton skel-line w40 h20"></div><div class="skeleton skel-line h20 w80" style="height:40px"></div><div class="skeleton skel-line"></div><div class="skeleton skel-line w80"></div><div class="skeleton" style="height:160px;border-radius:18px"></div></div></div></section>`);

  let data;
  try {
    data = await api.get(`/items/${params.id}`);
  } catch (err) {
    mount(app, html`<section class="page container">${emptyState({ title: err.status === 404 ? 'Item not found' : 'Could not load item', text: err.status === 404 ? 'This report may have been removed or is still awaiting review.' : err.message, iconName: 'search', action: html`<a href="/browse" class="btn btn-primary">Browse items</a>` })}</section>`);
    return;
  }
  const { item, timeline, matches } = data;
  const isAdmin = state.user?.role === 'admin';
  const canManage = item.is_owner || isAdmin;
  document.title = `${item.title} · LGU Lost & Found`;

  mount(app, html`
  <section class="page container">
    <nav class="breadcrumb" aria-label="Breadcrumb">
      <a href="/browse">Browse</a>${ic('chevron')}<a href="/browse?type=${item.type}">${item.type === 'lost' ? 'Lost items' : 'Found items'}</a>${ic('chevron')}<span aria-current="page">${item.title}</span>
    </nav>
    <div class="detail-grid">
      <div>
        <div class="detail-media" id="media">${itemArt(item, { eager: true })}</div>
        ${canManage ? html`<div class="card card-pad" style="margin-top:1.5rem">
          <h3 style="font-size:1.05rem">Activity</h3>
          <ol class="timeline">${timeline.map((e) => html`<li><strong>${EVENT_LABEL[e.event] || e.event}</strong><time>${formatDate(e.created_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>${e.note ? html`<p>${e.note}</p>` : ''}</li>`)}</ol>
        </div>` : ''}
      </div>
      <div class="detail-info">
        <div class="flex">${typeBadge(item.type)}${statusPill(item.status)}<span class="cat-pill">${item.category}</span></div>
        <h1>${item.title}</h1>
        <p class="desc">${item.description}</p>
        <div class="facts">
          <div class="fact"><div class="fi">${ic('pin')}</div><div><small>Location</small><strong>${item.location}</strong>${item.location_note ? html`<div class="small muted">${item.location_note}</div>` : ''}</div></div>
          <div class="fact"><div class="fi">${ic('calendar')}</div><div><small>${item.type === 'lost' ? 'Date lost' : 'Date found'}</small><strong>${formatDate(item.date_occurred)}</strong></div></div>
          <div class="fact"><div class="fi">${ic('user')}</div><div><small>Reported by</small><strong>${item.reporter.name}</strong></div></div>
          <div class="fact"><div class="fi">${ic('clock')}</div><div><small>Posted</small><strong>${timeAgo(item.created_at)}</strong></div></div>
        </div>
        ${tracker(item)}
        <div style="margin-top:1.5rem" id="actions">${actionPanel(item)}</div>
        ${canManage && item.hidden_details ? html`<div class="private-note">${ic('lock')}<div><strong>Private verification details</strong> (only you and the office can see this)<br>${item.hidden_details}</div></div>` : ''}
        ${canManage && item.admin_note && item.status === 'rejected' ? html`<div class="private-note" style="background:#fff1f2;border-color:#fecdd3;color:#9f1239">${ic('alert')}<div><strong>Feedback from the office</strong><br>${item.admin_note}</div></div>` : ''}
        ${canManage ? html`<div id="claims-box" style="margin-top:1.5rem"></div>` : ''}
      </div>
    </div>

    ${matches.length ? html`
      <div style="margin-top:4rem">
        <div class="section-row reveal"><div><span class="eyebrow">Possible matches</span><h2>${item.type === 'lost' ? 'Found items that could be this' : 'Lost reports that could match'}</h2></div></div>
        <div class="grid-items">${matches.map(itemCard)}</div>
      </div>` : ''}
  </section>`);

  $('#media img')?.addEventListener('click', () => lightbox(item.image, item.title));
  wireActions(item);
  if (canManage) loadClaims(item);
}

function actionPanel(item) {
  const u = state.user;
  const verb = item.type === 'found' ? 'This is mine' : 'I found this';

  if (item.status === 'resolved') {
    return html`<div class="action-box"><h3>${ic('check')} Reunited!</h3><p style="margin:0">This item was returned to its owner${item.resolved_at ? ` on ${formatDate(item.resolved_at)}` : ''}. Thanks to everyone who helped.</p></div>`;
  }
  if (item.is_owner || u?.role === 'admin') {
    return html`<div class="action-box">
      <h3>${item.is_owner ? 'Manage your report' : 'Administrator actions'}</h3>
      <p>${item.status === 'pending' ? 'Your report is waiting for the Lost & Found office to verify it. You can still edit it.'
        : item.status === 'claimed' ? 'A claim has been verified. Once the item has been handed over, mark it as returned.'
          : item.status === 'rejected' ? 'Update the report using the office feedback below to resubmit it.'
            : 'Your report is live. We will notify you when someone submits a claim.'}</p>
      <div class="action-row">
        ${['open', 'claimed'].includes(item.status) ? html`<button class="btn btn-success btn-sm" id="resolve-btn">${ic('check')}Mark as returned</button>` : ''}
        ${['pending', 'open', 'rejected'].includes(item.status) || u?.role === 'admin' ? html`<a class="btn btn-ghost btn-sm" href="/items/${item.id}/edit">${ic('edit')}Edit</a>` : ''}
        <button class="btn btn-ghost btn-sm" id="delete-btn" style="color:var(--danger)">${ic('trash')}Delete</button>
      </div>
    </div>`;
  }
  if (!u) {
    return html`<div class="action-box"><h3>${item.type === 'found' ? 'Is this yours?' : 'Have you seen this?'}</h3>
      <p>Sign in with your LGU community account to ${item.type === 'found' ? 'claim this item' : 'tell the owner you found it'}.</p>
      <a class="btn btn-primary" href="/login?next=/items/${item.id}">${ic('lock')}Sign in to continue</a></div>`;
  }
  const c = item.my_claim;
  if (c?.status === 'pending') {
    return html`<div class="action-box"><h3>Your claim is being reviewed</h3>
      <p>Submitted ${timeAgo(c.created_at)}. The Lost & Found office will compare your details with the report and get back to you.</p>
      <div class="action-row">${statusPill('pending', 'Awaiting verification')}<button class="btn btn-ghost btn-sm" id="withdraw-btn">Withdraw claim</button></div></div>`;
  }
  if (c?.status === 'approved') {
    return html`<div class="action-box"><h3>${ic('check')} Claim verified, so arrange the handover</h3>
      <p>Contact the reporter to arrange a safe handover on campus, ideally at the Lost & Found desk.</p>
      <div class="contact-card">
        <div>${ic('user')}<strong>${item.reporter.name}</strong></div>
        ${item.reporter.email ? html`<div>${ic('mail')}<a href="mailto:${item.reporter.email}">${item.reporter.email}</a></div>` : ''}
        ${item.reporter.phone ? html`<div>${ic('phone')}<a href="tel:${item.reporter.phone}">${item.reporter.phone}</a></div>` : ''}
      </div></div>`;
  }
  if (item.status !== 'open') {
    return html`<div class="action-box"><h3>Claim in progress</h3><p style="margin:0">A claim on this item has already been verified by the office.</p></div>`;
  }
  return html`<div class="action-box">
    <h3>${item.type === 'found' ? 'Is this yours?' : 'Have you seen this item?'}</h3>
    <p>${item.type === 'found' ? 'Submit a claim with details only the owner would know. The office verifies every claim before contact details are shared.' : 'Let the owner know. Your details are shared only after the office verifies the match.'}</p>
    ${c?.status === 'rejected' ? html`<p class="small" style="color:var(--danger)">Your previous claim was declined${c.admin_note ? `: ${c.admin_note}` : '.'}</p>` : ''}
    <button class="btn btn-primary" id="claim-btn">${ic('handshake')}${verb}</button>
  </div>`;
}

function wireActions(item) {
  $('#claim-btn')?.addEventListener('click', () => claimModal(item));
  $('#withdraw-btn')?.addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'Withdraw your claim?', text: 'You can submit a new claim later if the item is still open.', confirmLabel: 'Withdraw', danger: true }))) return;
    try { await api.post(`/claims/${item.my_claim.id}/withdraw`); toast('Claim withdrawn.'); navigate(location.pathname, { replace: true }); } catch (err) { toast(err.message, 'error'); }
  });
  $('#resolve-btn')?.addEventListener('click', async () => {
    const note = await confirmDialog({ title: 'Mark as returned?', text: 'This closes the report and any pending claims. Great work!', confirmLabel: 'Yes, it\'s returned', noteLabel: 'Optional note (e.g. where it was handed over)' });
    if (!note) return;
    try {
      await api.post(`/items/${item.id}/resolve`, { note: note === true ? '' : note });
      confetti(); toast('Marked as returned. Thank you for helping!');
      navigate(location.pathname, { replace: true });
    } catch (err) { toast(err.message, 'error'); }
  });
  $('#delete-btn')?.addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'Delete this report?', text: 'This permanently removes the report, its photo and any claims. This cannot be undone.', confirmLabel: 'Delete report', danger: true }))) return;
    try { await api.del(`/items/${item.id}`); toast('Report deleted.'); navigate('/dashboard'); } catch (err) { toast(err.message, 'error'); }
  });
}

function claimModal(item) {
  const found = item.type === 'found';
  const modal = openModal(html`
    <h2>${found ? 'Claim this item' : 'I found this item'}</h2>
    <p class="muted">${found
      ? 'Describe the item in detail. Mention things that are not in the public description, such as marks, contents or the lock-screen wallpaper.'
      : 'Tell the owner where and when you found it, and where it is now.'}</p>
    <form id="claim-form" novalidate>
      <div class="form-error" role="alert"></div>
      <div class="field"><label for="c-message">${found ? 'Why is this yours?' : 'Where and when did you find it?'}</label>
        <textarea class="input" id="c-message" name="message" required minlength="15" maxlength="1000" placeholder="${found ? 'I lost it on… near… It has…' : 'I found it on… at… It is now with…'}"></textarea>
        <span class="error-text"></span></div>
      <div class="field"><label for="c-proof">${found ? 'Proof of ownership' : 'Identifying details (optional)'}</label>
        <textarea class="input" id="c-proof" name="proof" ${found ? 'required' : ''} maxlength="1000" rows="3" placeholder="${found ? 'Unique marks, serial number, what is inside, a receipt…' : 'Anything that shows it matches the report'}"></textarea>
        <span class="hint">Only the Lost & Found office sees this.</span><span class="error-text"></span></div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Submit claim</button></div>
    </form>`, { label: 'Submit a claim' });

  $('#claim-form', modal).addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    clearFormError(form);
    const btn = form.querySelector('[type=submit]');
    setLoading(btn, true);
    try {
      await api.post(`/items/${item.id}/claims`, { message: form.message.value, proof: form.proof.value });
      closeModal();
      toast('Claim submitted. We will notify you once it is reviewed.');
      navigate(location.pathname, { replace: true });
    } catch (err) {
      showFormError(form, err);
    } finally { setLoading(btn, false); }
  });
}

async function loadClaims(item) {
  const box = $('#claims-box');
  if (!box) return;
  try {
    const { claims } = await api.get(`/items/${item.id}/claims`);
    if (!claims.length) return;
    mount(box, html`<div class="card card-pad">
      <div class="flex between"><h3 style="font-size:1.05rem;margin:0">Claims (${claims.length})</h3>${state.user?.role === 'admin' ? html`<a class="link-arrow small" href="/admin?tab=claims">Review in admin ${ic('arrow')}</a>` : ''}</div>
      <div class="list" style="margin-top:1rem">${claims.map((c) => html`
        <div style="padding:.85rem;border-radius:12px;background:var(--surface-2)">
          <div class="flex between"><strong>${c.claimant.name}</strong>${statusPill(c.status)}</div>
          <div class="small muted">${timeAgo(c.created_at)}</div>
          ${c.message ? html`<p class="small" style="margin:.5rem 0 0">${c.message}</p>` : ''}
          ${c.status === 'approved' ? html`<div class="contact-card">
            ${c.claimant.email ? html`<div>${ic('mail')}<a href="mailto:${c.claimant.email}">${c.claimant.email}</a></div>` : ''}
            ${c.claimant.phone ? html`<div>${ic('phone')}<a href="tel:${c.claimant.phone}">${c.claimant.phone}</a></div>` : ''}</div>` : ''}
          ${c.admin_note && c.status === 'rejected' ? html`<p class="small muted" style="margin:.4rem 0 0">Note: ${c.admin_note}</p>` : ''}
        </div>`)}</div></div>`);
  } catch { /* claims are a secondary panel; ignore failures */ }
}
