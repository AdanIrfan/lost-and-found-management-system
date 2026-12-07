import { api, qs } from '../api.js';
import { loadMeta } from '../app.js';
import { html, ic, mount, $, $$, itemCard, skeletonCards, emptyState } from '../ui.js';

const DEFAULTS = { q: '', type: '', category: '', location: '', status: 'active', sort: 'newest', from: '', page: '1' };
const STATUS_OPTIONS = [['active', 'Open & in progress'], ['open', 'Open only'], ['resolved', 'Returned to owner'], ['all', 'All public reports']];

export async function render(app, { query }) {
  const meta = await loadMeta();
  const f = { ...DEFAULTS, ...query };
  let reqId = 0;
  let debounce;

  mount(app, html`
  <section class="page container">
    <div class="page-hero reveal in">
      <span class="eyebrow">Browse</span>
      <h1>Find what's missing</h1>
      <p>Search every verified lost and found report from across the LGU campus.</p>
    </div>
    <div class="browse-layout">
      <aside class="card filters" id="filters" aria-label="Filters">
        <h3>Filters <button type="button" id="reset">Reset all</button></h3>
        <div class="field">
          <span class="label">Type</span>
          <div class="seg" id="type-seg" role="radiogroup" aria-label="Item type">
            <span class="thumb"></span>
            ${[['', 'All'], ['lost', 'Lost'], ['found', 'Found']].map(([v, l]) => html`<button type="button" role="radio" data-v="${v}">${l}</button>`)}
          </div>
        </div>
        <div class="field"><label for="f-category">Category</label>
          <select class="input" id="f-category" name="category"><option value="">All categories</option>${meta.categories.map((c) => html`<option>${c}</option>`)}</select></div>
        <div class="field"><label for="f-location">Location on campus</label>
          <select class="input" id="f-location" name="location"><option value="">Anywhere on campus</option>${meta.locations.map((c) => html`<option>${c}</option>`)}</select></div>
        <div class="field"><label for="f-status">Status</label>
          <select class="input" id="f-status" name="status">${STATUS_OPTIONS.map(([v, l]) => html`<option value="${v}">${l}</option>`)}</select></div>
        <div class="field"><label for="f-from">Since date</label>
          <input class="input" type="date" id="f-from" name="from" max="${new Date(Date.now() + 86400000).toISOString().slice(0, 10)}"></div>
        <button class="btn btn-primary btn-block filters-toggle" type="button" id="apply-close">Show results</button>
      </aside>
      <div>
        <form class="search-bar" id="search-form" role="search">
          <div class="input-icon">${ic('search')}<label class="sr-only" for="q">Search</label>
            <input class="input" id="q" name="q" type="search" placeholder="Search by name, description or place…" autocomplete="off"></div>
          <label class="sr-only" for="sort">Sort</label>
          <select class="input" id="sort" name="sort" style="width:auto;border-radius:999px">
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="date">By date lost/found</option>
          </select>
          <button type="button" class="btn btn-ghost filters-toggle" id="open-filters">${ic('filter')}Filters</button>
        </form>
        <div class="results-meta"><span id="count" aria-live="polite">Loading…</span><div class="active-filters" id="chips"></div></div>
        <div class="grid-items" id="results">${skeletonCards(6)}</div>
        <nav class="pagination" id="pager" aria-label="Pagination"></nav>
      </div>
    </div>
    <div class="scrim" id="scrim"></div>
  </section>`);

  const form = { q: $('#q'), category: $('#f-category'), location: $('#f-location'), status: $('#f-status'), from: $('#f-from'), sort: $('#sort') };

  function syncControls() {
    for (const [k, el] of Object.entries(form)) el.value = f[k];
    const buttons = $$('#type-seg button');
    buttons.forEach((b, i) => {
      const on = b.dataset.v === f.type;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
      if (on) $('#type-seg .thumb').style.transform = `translateX(${i * 100}%)`;
    });
  }

  function update(patch, { resetPage = true } = {}) {
    Object.assign(f, patch);
    if (resetPage) f.page = '1';
    const params = Object.fromEntries(Object.entries(f).filter(([k, v]) => v && v !== DEFAULTS[k]));
    history.replaceState({}, '', `/browse${qs(params)}`);
    syncControls();
    load();
  }

  async function load() {
    const id = ++reqId;
    mount($('#results'), skeletonCards(6));
    $('#count').textContent = 'Searching…';
    renderChips();
    try {
      const data = await api.get(`/items${qs({ ...f, limit: 12 })}`);
      if (id !== reqId) return;
      $('#count').textContent = `${data.total} item${data.total === 1 ? '' : 's'} found`;
      mount($('#results'), data.items.length ? html`${data.items.map(itemCard)}` : emptyState({
        title: 'No matching items',
        text: 'Try a different keyword or clear some filters. If you lost something, report it so finders can reach you.',
        iconName: 'search',
        action: html`<div class="flex" style="justify-content:center"><button class="btn btn-ghost" id="clear-empty">Clear filters</button><a class="btn btn-primary" href="/report?type=lost">Report a lost item</a></div>`,
      }));
      $('#clear-empty')?.addEventListener('click', () => update({ ...DEFAULTS }));
      renderPager(data.page, data.pages);
    } catch (err) {
      if (id !== reqId) return;
      $('#count').textContent = '';
      mount($('#results'), emptyState({ title: 'Something went wrong', text: err.message, iconName: 'alert' }));
      mount($('#pager'), '');
    }
  }

  function renderChips() {
    const labels = {
      type: (v) => (v === 'lost' ? 'Lost' : 'Found'), category: (v) => v, location: (v) => v,
      status: (v) => STATUS_OPTIONS.find(([k]) => k === v)?.[1], from: (v) => `Since ${v}`, q: (v) => `“${v}”`,
    };
    const active = Object.keys(labels).filter((k) => f[k] && f[k] !== DEFAULTS[k]);
    mount($('#chips'), html`${active.map((k) => html`<button type="button" data-k="${k}" aria-label="Remove filter ${labels[k](f[k])}">${labels[k](f[k])}${ic('x')}</button>`)}`);
    $$('#chips button').forEach((b) => b.addEventListener('click', () => update({ [b.dataset.k]: DEFAULTS[b.dataset.k] })));
  }

  function renderPager(page, pages) {
    const pager = $('#pager');
    if (pages <= 1) { mount(pager, ''); return; }
    const nums = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
    const parts = [];
    nums.forEach((n, i) => {
      if (i && n - nums[i - 1] > 1) parts.push(html`<button disabled aria-hidden="true">…</button>`);
      parts.push(html`<button data-p="${n}" class="${n === page ? 'on' : ''}" ${n === page ? html`aria-current="page"` : ''}>${n}</button>`);
    });
    mount(pager, html`
      <button data-p="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="Previous page">${ic('chevronLeft')}</button>
      ${parts}
      <button data-p="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="Next page">${ic('chevron')}</button>`);
    $$('button[data-p]', pager).forEach((b) => b.addEventListener('click', () => {
      update({ page: b.dataset.p }, { resetPage: false });
      $('#search-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
  }

  // events
  $('#search-form').addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(debounce); update({ q: form.q.value.trim() }); });
  form.q.addEventListener('input', () => { clearTimeout(debounce); debounce = setTimeout(() => update({ q: form.q.value.trim() }), 350); });
  for (const k of ['category', 'location', 'status', 'from', 'sort']) form[k].addEventListener('change', () => update({ [k]: form[k].value }));
  $$('#type-seg button').forEach((b) => b.addEventListener('click', () => update({ type: b.dataset.v })));
  $('#reset').addEventListener('click', () => update({ ...DEFAULTS }));

  const drawer = (open) => { $('#filters').classList.toggle('open', open); $('#scrim').classList.toggle('show', open); };
  $('#open-filters').addEventListener('click', () => drawer(true));
  $('#apply-close').addEventListener('click', () => drawer(false));
  $('#scrim').addEventListener('click', () => drawer(false));

  syncControls();
  load();
  return () => clearTimeout(debounce);
}
