import { api } from '../api.js';
import { loadMeta, navigate, state } from '../app.js';
import { html, ic, mount, $, $$, toast, setLoading, showFormError, clearFormError, confetti, emptyState } from '../ui.js';

const TIPS = [
  ['image', 'Add a clear photo', 'Reports with photos are matched far more often.'],
  ['pin', 'Be specific about the place', 'Room numbers and landmarks such as “near the fountain” help a lot.'],
  ['lock', 'Keep a secret detail', 'For found items, note something only the owner would know. It stays private.'],
  ['shield', 'Verified before publishing', 'The Lost & Found office reviews every report to keep the board trustworthy.'],
];

export async function render(app, { params, query }) {
  const meta = await loadMeta();
  const editing = Boolean(params.id);
  let item = null;
  if (editing) {
    try {
      ({ item } = await api.get(`/items/${params.id}`));
      if (!item.is_owner && state.user?.role !== 'admin') throw new Error('Only the person who reported this item can edit it.');
    } catch (err) {
      mount(app, html`<section class="page container">${emptyState({ title: 'Cannot edit this report', text: err.message, iconName: 'alert', action: html`<a class="btn btn-primary" href="/dashboard">Go to dashboard</a>` })}</section>`);
      return;
    }
  }
  const type = item?.type || (query.type === 'found' ? 'found' : 'lost');
  const today = localDate();
  const v = (k) => item?.[k] ?? '';

  mount(app, html`
  <section class="page container">
    <div class="page-hero">
      <span class="eyebrow">${editing ? 'Edit report' : 'New report'}</span>
      <h1>${editing ? 'Update your report' : 'Report an item'}</h1>
      <p>${editing ? 'Keep the details accurate so the right person can find it.' : 'It takes about a minute. We will notify you when there is news.'}</p>
    </div>
    <div class="report-layout">
      <form class="card card-pad" id="report-form" novalidate>
        <div class="form-error" role="alert"></div>
        ${editing ? '' : html`
        <h2 class="form-section-title"><span class="n">1</span>What happened?</h2>
        <div class="type-picker" role="radiogroup" aria-label="Report type">
          <label class="type-option lost"><input type="radio" name="type" value="lost" ${type === 'lost' ? 'checked' : ''}>
            <span class="tile"><span class="ti" style="background:var(--grad-lost)">${ic('search')}</span><span><strong>I lost something</strong><span>Ask the community for help</span></span></span></label>
          <label class="type-option found"><input type="radio" name="type" value="found" ${type === 'found' ? 'checked' : ''}>
            <span class="tile"><span class="ti" style="background:var(--grad-found)">${ic('heart')}</span><span><strong>I found something</strong><span>Help return it to its owner</span></span></span></label>
        </div>`}

        <h2 class="form-section-title"><span class="n">${editing ? 1 : 2}</span>Describe the item</h2>
        <div class="field"><label for="title">Item name</label>
          <input class="input" id="title" name="title" required minlength="3" maxlength="90" value="${v('title')}" placeholder="e.g. Black HP laptop charger">
          <span class="error-text"></span></div>
        <div class="field"><label for="category">Category</label>
          <select class="input" id="category" name="category" required>
            <option value="">Choose a category</option>${meta.categories.map((c) => html`<option ${c === item?.category ? 'selected' : ''}>${c}</option>`)}
          </select><span class="error-text"></span></div>
        <div class="field"><label for="description">Description</label>
          <textarea class="input" id="description" name="description" required minlength="10" maxlength="1500" placeholder="Colour, brand, size, distinguishing marks…">${v('description')}</textarea>
          <span class="hint"><span id="desc-count">${v('description').length}</span>/1500 characters</span><span class="error-text"></span></div>

        <h2 class="form-section-title"><span class="n">${editing ? 2 : 3}</span>Where and when?</h2>
        <div class="row-2">
          <div class="field"><label for="location">Location on campus</label>
            <select class="input" id="location" name="location" required>
              <option value="">Choose a location</option>${meta.locations.map((c) => html`<option ${c === item?.location ? 'selected' : ''}>${c}</option>`)}
            </select><span class="error-text"></span></div>
          <div class="field"><label for="date_occurred" id="date-label">${type === 'lost' ? 'Date lost' : 'Date found'}</label>
            <input class="input" type="date" id="date_occurred" name="date_occurred" required max="${today}" value="${v('date_occurred') || today}">
            <span class="error-text"></span></div>
        </div>
        <div class="field"><label for="location_note">More location details <span class="muted">(optional)</span></label>
          <input class="input" id="location_note" name="location_note" maxlength="140" value="${v('location_note')}" placeholder="e.g. Lab 3, back row"></div>

        <h2 class="form-section-title"><span class="n">${editing ? 3 : 4}</span>Photo &amp; verification</h2>
        <div class="field">
          <span class="label">Photo <span class="muted">(optional, max 5 MB)</span></span>
          <div class="dz-preview ${item?.image ? 'show' : ''}" id="preview">
            <img id="preview-img" src="${item?.image || ''}" alt="Selected photo preview">
            <button type="button" class="btn btn-soft btn-sm" id="remove-img">${ic('x')}Remove</button>
          </div>
          <label class="dropzone" id="dropzone" ${item?.image ? 'hidden' : ''}>
            <input type="file" name="image" id="image" accept="image/jpeg,image/png,image/webp,image/gif">
            <div class="dz-icon">${ic('upload')}</div>
            <strong>Drop a photo here or click to upload</strong>
            <span>JPG, PNG, WEBP or GIF. Location data is removed automatically.</span>
          </label>
        </div>
        <div class="field" id="hidden-field">
          <label for="hidden_details">Private verification detail <span class="muted">(recommended)</span></label>
          <textarea class="input" id="hidden_details" name="hidden_details" rows="2" maxlength="500" placeholder="Something only the real owner would know. This is never shown publicly.">${v('hidden_details')}</textarea>
          <span class="hint">Only you and the Lost & Found office can see this. It is used to verify claims.</span>
        </div>

        <div class="divider"></div>
        <div class="flex between">
          <span class="small muted">${ic('shield')} Reports are reviewed before they are published.</span>
          <div class="flex">
            ${editing ? html`<a class="btn btn-ghost" href="/items/${item.id}">Cancel</a>` : ''}
            <button class="btn btn-primary btn-lg" type="submit">${editing ? 'Save changes' : 'Submit report'} ${ic('arrow', 'arrow')}</button>
          </div>
        </div>
      </form>
      <aside class="report-aside">
        ${TIPS.map(([i, t, d]) => html`<div class="tip reveal"><div class="ti">${ic(i)}</div><div><strong>${t}</strong><p>${d}</p></div></div>`)}
      </aside>
    </div>
  </section>`);

  const form = $('#report-form');
  let removeImage = false;

  const syncType = () => {
    const t = form.type ? form.type.value : type;
    $('#date-label').textContent = t === 'lost' ? 'Date lost' : 'Date found';
    $('#hidden-field').hidden = t === 'lost' && !item?.hidden_details;
  };
  $$('input[name=type]', form).forEach((r) => r.addEventListener('change', syncType));
  syncType();

  form.description.addEventListener('input', () => { $('#desc-count').textContent = form.description.value.length; });

  const fileInput = $('#image');
  const showPreview = (file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast('That image is larger than 5 MB.', 'error'); fileInput.value = ''; return; }
    $('#preview-img').src = URL.createObjectURL(file);
    $('#preview').classList.add('show');
    $('#dropzone').hidden = true;
    removeImage = false;
  };
  fileInput.addEventListener('change', () => showPreview(fileInput.files[0]));
  const dz = $('#dropzone');
  ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, () => dz.classList.remove('drag')));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) { const dt = new DataTransfer(); dt.items.add(file); fileInput.files = dt.files; showPreview(file); }
  });
  $('#remove-img').addEventListener('click', () => {
    fileInput.value = '';
    $('#preview').classList.remove('show');
    $('#dropzone').hidden = false;
    removeImage = Boolean(item?.image);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormError(form);
    // Client-side check mirrors the server rules for quicker feedback.
    for (const el of form.querySelectorAll('[required]')) {
      if (!el.value.trim() || (el.minLength > 0 && el.value.trim().length < el.minLength)) {
        const label = form.querySelector(`label[for="${el.id}"]`)?.textContent.trim() || 'This field';
        showFormError(form, { field: el.name, message: el.minLength > 0 && el.value.trim() ? `${label} must be at least ${el.minLength} characters` : `${label} is required` });
        return;
      }
    }
    const fd = new FormData(form);
    if (!fileInput.files.length) fd.delete('image');
    if (removeImage) fd.set('remove_image', 'true');
    const btn = form.querySelector('[type=submit]');
    setLoading(btn, true);
    try {
      const res = editing
        ? await api.patch(`/items/${item.id}`, fd)
        : await api.post('/items', fd);
      if (editing) {
        toast(item.status === 'rejected' ? 'Report resubmitted for review.' : 'Changes saved.');
        navigate(`/items/${item.id}`);
      } else {
        success(app, res.item);
      }
    } catch (err) {
      showFormError(form, err);
      form.querySelector('.form-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } finally { setLoading(btn, false); }
  });
}

function success(app, item) {
  mount(app, html`
  <section class="page container">
    <div class="success-wrap card card-pad">
      <div class="success-check"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></div>
      <h1>Report submitted!</h1>
      <p class="muted">Thanks! <strong>${item.title}</strong> is now with the Lost & Found office for a quick review. We will notify you as soon as it is published${item.type === 'lost' ? ' and when someone finds a match' : ' and when someone claims it'}.</p>
      <div class="flex" style="justify-content:center;margin-top:1.5rem">
        <a class="btn btn-primary" href="/items/${item.id}">View report</a>
        <a class="btn btn-ghost" href="/browse?type=${item.type === 'lost' ? 'found' : 'lost'}">Browse ${item.type === 'lost' ? 'found' : 'lost'} items</a>
      </div>
    </div>
  </section>`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  confetti();
}

/** Today's date in the user's own timezone as YYYY-MM-DD (toISOString would give UTC). */
function localDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
