let allItems = [];
let currentSection = 'acervo';
let allWishlist = [];
let currentDestination = 'resenha';
let dismissedReminder = '';
let wishlistRequest = 0;
let currentItemId = null;
let pickedTmdb = null;

let itemRatingWidget, tmdbRatingWidget, manualRatingWidget;

function stripHtml(html) {
  const d = document.createElement('div');
  d.innerHTML = html || '';
  return d.textContent || '';
}
function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s || '';
  return d.innerHTML;
}
function escapeAttr(s) {
  return (s || '').replace(/"/g, '&quot;');
}
function formatDate(iso) {
  const [y, m, d] = (iso || '').split('-');
  if (!y || !m || !d) return iso || '';
  const date = new Date(Number(y), Number(m) - 1, Number(d));
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(langLocale());
}
function stoneFallback(title) {
  let hash = 0;
  for (let i = 0; i < title.length; i++) hash = title.charCodeAt(i) + ((hash << 5) - hash);
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 16%, 15%)`;
}
function bannerStyleFor(it) {
  const src = it.banner_path || it.cover_path;
  if (src) return { image: `url('${src}')`, color: '', noCover: false };
  return { image: 'none', color: stoneFallback(it.title), noCover: true };
}
function hasNote(item) {
  return !!((item.note_text && stripHtml(item.note_text).trim()) || item.note_file_path);
}

function withTransition(fn) {
  if (document.startViewTransition) {
    document.startViewTransition(fn);
  } else {
    fn();
  }
}

function setupMedallions(wrapId, initial, onChange) {
  const wrap = document.getElementById(wrapId);
  let value = initial || 0;
  function paint() {
    wrap.className = wrap.className.replace(/\bm[1-5]\b/g, '').trim();
    wrap.classList.add('medallions');
    if (wrap.dataset.size === 'small') wrap.classList.add('small');
    if (value > 0) wrap.classList.add('m' + value);
  }
  if (wrap.classList.contains('small')) wrap.dataset.size = 'small';
  paint();
  wrap.querySelectorAll('.medallion').forEach(m => {
    m.onclick = () => {
      const i = Number(m.dataset.i);
      value = (value === i) ? 0 : i;
      paint();
      if (onChange) onChange(value);
    };
  });
  return { get: () => value, set: (v) => { value = v || 0; paint(); } };
}

async function loadItems() {
  const r = await fetch('/api/items');
  allItems = await r.json();
  populateGenreFilter();
  render();
}

function populateGenreFilter() {
  const sel = document.getElementById('filterGenre');
  const current = sel.value;
  const genres = new Set();
  allItems.forEach(i => { if (i.genre) genres.add(i.genre); });
  sel.innerHTML = `<option value="any">${escapeHtml(t('lib.all'))}</option>` +
    [...genres].sort().map(g => `<option value="${escapeAttr(g)}">${escapeHtml(g)}</option>`).join('');
  if ([...genres].includes(current)) sel.value = current;
}

function render() {
  const q = document.getElementById('pesquisar').value.trim().toLowerCase();
  const minRating = Number(document.getElementById('filterRating').value);
  const lengthFilter = document.getElementById('filterLength').value;
  const genreFilter = document.getElementById('filterGenre').value;
  const sortBy = document.getElementById('sortBy').value;

  let base = currentSection === 'resenhas'
    ? allItems.filter(hasNote)
    : allItems.filter(i => i.type === 'filme');

  let list = base;
  if (q) list = list.filter(i => i.title.toLowerCase().includes(q) || (i.director || '').toLowerCase().includes(q));
  if (minRating > 0) list = list.filter(i => (i.rating || 0) >= minRating);
  if (genreFilter !== 'any') list = list.filter(i => i.genre === genreFilter);
  if (lengthFilter !== 'any') {
    list = list.filter(i => {
      const len = stripHtml(i.note_text).trim().length;
      if (lengthFilter === 'none') return len === 0;
      if (lengthFilter === 'short') return len > 0 && len <= 500;
      if (lengthFilter === 'long') return len > 500;
      return true;
    });
  }

  list = [...list];
  if (sortBy === 'rating') list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  else if (sortBy === 'title') list.sort((a, b) => a.title.localeCompare(b.title, langLocale()));
  else if (sortBy === 'reviewed_asc' || sortBy === 'reviewed_desc') {
    list.sort((a, b) => {
      if (!a.reviewed_at && !b.reviewed_at) return 0;
      if (!a.reviewed_at) return 1;
      if (!b.reviewed_at) return -1;
      return sortBy === 'reviewed_asc'
        ? a.reviewed_at.localeCompare(b.reviewed_at)
        : b.reviewed_at.localeCompare(a.reviewed_at);
    });
  }

  document.getElementById('countsLine').textContent = t('lib.count', { n: base.length, shown: list.length, total: base.length });
  document.getElementById('emptyState').classList.toggle('hidden', base.length !== 0);

  if (currentSection === 'resenhas') {
    document.getElementById('filmesGrid').classList.add('hidden');
    document.getElementById('reviewsGrid').classList.remove('hidden');
    document.getElementById('reviewsGrid').innerHTML = list.map(renderScrollEntry).join('');
  } else {
    document.getElementById('reviewsGrid').classList.add('hidden');
    document.getElementById('filmesGrid').classList.remove('hidden');
    document.getElementById('filmesGrid').innerHTML = list.map(renderTablet).join('');
  }
}

function ratingClass(rating) { return rating > 0 ? ' m' + rating : ''; }

function renderTablet(it) {
  const hasCover = !!it.cover_path;
  const style = hasCover ? `background-image:url('${escapeAttr(it.cover_path)}')` : `background-color:${stoneFallback(it.title)}`;
  return `
    <div class="tablet" data-id="${it.id}">
      <div class="tablet-face${hasCover ? '' : ' no-cover'}" style="${style}"></div>
      <div class="tablet-info">
        <div class="tablet-title">${escapeHtml(it.title)}</div>
        <div class="tablet-meta">
          <span class="tablet-year">${it.year || ''}</span>
          <div class="medallions small${ratingClass(it.rating || 0)}">
            <div class="medallion m1">I</div><div class="medallion m2">II</div><div class="medallion m3">III</div><div class="medallion m4">IV</div><div class="medallion m5">V</div>
          </div>
        </div>
      </div>
    </div>`;
}

function renderScrollEntry(it) {
  const snippet = stripHtml(it.note_text).trim().slice(0, 200);
  return `
    <div class="scroll-entry" data-id="${it.id}">
      <div class="scroll-entry-head">
        <span class="scroll-entry-title">${escapeHtml(it.title)}</span>
        <div class="medallions small${ratingClass(it.rating || 0)}">
          <div class="medallion m1">I</div><div class="medallion m2">II</div><div class="medallion m3">III</div><div class="medallion m4">IV</div><div class="medallion m5">V</div>
        </div>
      </div>
      <p class="scroll-entry-excerpt">${escapeHtml(snippet) || t('lib.fileAttached')}</p>
    </div>`;
}

document.getElementById('filmesGrid').addEventListener('click', (e) => {
  const el = e.target.closest('[data-id]');
  if (el) openItemView(Number(el.dataset.id));
});
document.getElementById('reviewsGrid').addEventListener('click', (e) => {
  const el = e.target.closest('[data-id]');
  if (el) openItemView(Number(el.dataset.id));
});

function hallTitleFor(name) {
  return name === 'resenhas' ? t('nav.reviews') : t('nav.library');
}

function showSection(name) {
  withTransition(() => {
    document.querySelectorAll('.stack-link[data-nav]').forEach(b => b.classList.toggle('active', b.dataset.nav === name));

    if (name === 'acervo' || name === 'resenhas') {
      currentSection = name;
      document.getElementById('hallTitle').textContent = hallTitleFor(name);
      setView('view-library');
      render();
    } else if (name === 'assistir') {
      currentSection = name;
      setView('view-wishlist');
      renderWishlist();
      refreshWishlist();
    } else if (name === 'novo') {
      currentSection = name;
      resetNewEntry();
      setView('view-new');
    }
  });
}
function setView(id) {
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('hidden', v.id !== id));
}

document.querySelectorAll('.stack-link[data-nav]').forEach(btn => {
  btn.addEventListener('click', () => showSection(btn.dataset.nav));
});

document.getElementById('toggleModoCor').addEventListener('click', () => {
  withTransition(() => document.body.classList.toggle('modo-claro'));
});

document.getElementById('pesquisar').addEventListener('input', render);
document.getElementById('filterRating').addEventListener('change', render);
document.getElementById('filterLength').addEventListener('change', render);
document.getElementById('filterGenre').addEventListener('change', render);
document.getElementById('sortBy').addEventListener('change', render);

document.getElementById('filtrosToggle').addEventListener('click', () => {
  const panel = document.getElementById('filtersPanel');
  const willOpen = panel.classList.contains('hidden');
  withTransition(() => {
    panel.classList.toggle('hidden', !willOpen);
    document.getElementById('filtrosToggle').classList.toggle('active', willOpen);
  });
});

function openItemView(id) {
  const it = allItems.find(i => i.id === id);
  if (!it) return;
  currentItemId = id;

  withTransition(() => {
    if (currentSection !== 'acervo' && currentSection !== 'resenhas') {
      currentSection = 'acervo';
      document.getElementById('hallTitle').textContent = hallTitleFor('acervo');
      document.querySelectorAll('.stack-link[data-nav]').forEach(b => b.classList.toggle('active', b.dataset.nav === 'acervo'));
    }
    const banner = bannerStyleFor(it);
    const bannerEl = document.getElementById('itemBanner');
    bannerEl.style.backgroundImage = banner.image;
    bannerEl.style.backgroundColor = banner.color;
    bannerEl.style.display = (banner.noCover && !it.cover_path) ? 'none' : 'block';

    document.getElementById('itemTitle').textContent = it.title;
    const metaParts = [it.year, it.genre, it.director ? t('item.dir', { name: it.director }) : null].filter(Boolean);
    document.getElementById('itemMeta').textContent = metaParts.join(' — ') + (it.reviewed_at ? ` · ${t('item.reviewOf', { date: formatDate(it.reviewed_at) })}` : '');

    itemRatingWidget.set(it.rating || 0);

    const note = stripHtml(it.note_text).trim();
    const body = document.getElementById('itemBody');
    if (it.note_format === 'html' && note) {
      body.innerHTML = it.note_text;
    } else {
      body.textContent = note || t('item.noReview');
    }

    document.getElementById('itemDisplay').classList.remove('hidden');
    document.getElementById('itemEditForm').classList.add('hidden');

    setView('view-item');
  });
}

document.getElementById('backToLibrary').addEventListener('click', () => {
  withTransition(() => { setView('view-library'); render(); });
});

document.getElementById('itemDeleteBtn').addEventListener('click', async () => {
  if (!currentItemId) return;
  if (!confirm(t('item.confirmDelete'))) return;
  await fetch('/api/items/' + currentItemId, { method: 'DELETE' });
  withTransition(() => setView('view-library'));
  await loadItems();
});

function startItemEdit() {
  const it = allItems.find(i => i.id === currentItemId);
  if (!it) return;
  let startHtml = '';
  if (it.note_text) {
    startHtml = it.note_format === 'html'
      ? it.note_text
      : it.note_text.split(/\n+/).filter(l => l.trim()).map(l => `<p>${escapeHtml(l)}</p>`).join('');
  }
  setEditorHtml('item', startHtml);
  document.getElementById('itemEditDate').value = it.reviewed_at || new Date().toISOString().slice(0, 10);

  withTransition(() => {
    document.getElementById('itemDisplay').classList.add('hidden');
    document.getElementById('itemEditForm').classList.remove('hidden');
  });
}
document.getElementById('itemEditBtn').addEventListener('click', startItemEdit);

document.getElementById('itemCancelBtn').addEventListener('click', () => {
  withTransition(() => {
    document.getElementById('itemEditForm').classList.add('hidden');
    document.getElementById('itemDisplay').classList.remove('hidden');
  });
});

document.getElementById('itemSaveBtn').addEventListener('click', async () => {
  if (!currentItemId) return;
  const fd = new FormData();
  fd.append('note_html', getEditorHtml('item'));
  fd.append('reviewed_at', document.getElementById('itemEditDate').value || '');
  const r = await fetch('/api/items/' + currentItemId, { method: 'PUT', body: fd });
  const updated = await r.json();
  const idx = allItems.findIndex(i => i.id === currentItemId);
  if (idx !== -1) allItems[idx] = updated;
  openItemView(currentItemId);
});

function localDateISO(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function daysUntil(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return null;
  const delta = (Date.parse(iso) - Date.parse(localDateISO())) / 86400000;
  return Number.isFinite(delta) ? delta : null;
}
function countdownFor(iso) {
  const n = daysUntil(iso);
  if (n === null) return { cls: 'none', text: t('wish.noDate') };
  if (n < 0) return { cls: 'urgent', text: t('wish.late', { n: -n }) };
  if (n === 0) return { cls: 'urgent', text: t('wish.today') };
  if (n === 1) return { cls: 'soon', text: t('wish.tomorrow') };
  return { cls: n <= 7 ? 'soon' : 'far', text: t('wish.inDays', { n }) };
}
async function wishlistApi(path = '', options) {
  const r = await fetch('/api/wishlist' + path, options);
  if (!r.ok) {
    let message = `Error ${r.status}`;
    try { message = (await r.json()).error || message; } catch (_) {}
    throw new Error(message);
  }
  return r.status === 204 ? null : r.json();
}
function renderWishlist() {
  const grid = document.getElementById('wishlistGrid');
  grid.innerHTML = allWishlist.map(it => {
    const cover = !!it.cover_path;
    const style = cover ? `background-image:url('${escapeAttr(it.cover_path)}')` : `background-color:${stoneFallback(it.title)}`;
    const countdown = countdownFor(it.planned_date);
    return `<div class="tablet" data-wishlist-id="${Number(it.id)}">
      <div class="tablet-face${cover ? '' : ' no-cover'}" style="${style}"></div>
      <div class="tablet-info">
        <div class="tablet-title" title="${escapeAttr(it.title)}">${escapeHtml(it.title)}</div>
        <div class="tablet-meta"><span class="tablet-year">${escapeHtml(String(it.year || ''))}</span><span class="countdown-badge ${countdown.cls}">${escapeHtml(countdown.text)}</span></div>
        <label class="wishlist-date-edit" title="${escapeAttr(t('wish.dateTitle'))}"><input type="date" aria-label="${escapeAttr(t('wish.dateTitle'))}" data-wishlist-date value="${escapeAttr(it.planned_date || '')}"></label>
        <div class="wishlist-actions"><button type="button" data-wishlist-action="watched">${escapeHtml(t('wish.watched'))}</button><button type="button" class="danger" data-wishlist-action="remove">${escapeHtml(t('wish.remove'))}</button></div>
      </div></div>`;
  }).join('');
  const empty = document.getElementById('wishlistEmpty');
  empty.textContent = t('wish.empty');
  empty.classList.toggle('hidden', allWishlist.length !== 0);
  const badge = document.getElementById('wishlistBadge');
  badge.textContent = String(allWishlist.length);
  badge.classList.toggle('hidden', !allWishlist.length);
  renderWishlistReminder();
}
function renderWishlistReminder() {
  const banner = document.getElementById('reminderBanner');
  const due = allWishlist.filter(it => { const d = daysUntil(it.planned_date); return d !== null && d <= 0; });
  const key = localDateISO() + ':' + due.map(it => `${it.id}:${it.planned_date}`).join(',');
  const visible = due.length > 0 && dismissedReminder !== key;
  banner.classList.toggle('hidden', !visible);
  if (!visible) return;
  const text = due.length === 1 ? t('wish.reminderOne', { title: due[0].title }) : t('wish.reminderMany', { n: due.length });
  banner.innerHTML = `<span>${escapeHtml(text)} <button type="button" data-reminder-open>${escapeHtml(t('wish.viewList'))}</button></span><button type="button" class="reminder-banner-close" aria-label="${escapeAttr(t('wish.closeReminder'))}">×</button>`;
  banner.querySelector('[data-reminder-open]').onclick = () => showSection('assistir');
  banner.querySelector('.reminder-banner-close').onclick = () => { dismissedReminder = key; banner.classList.add('hidden'); };
}
async function refreshWishlist() {
  const request = ++wishlistRequest;
  try {
    const list = await wishlistApi();
    if (request !== wishlistRequest) return;
    if (!Array.isArray(list)) throw new Error(t('wish.invalid'));
    allWishlist = list;
    renderWishlist();
  } catch (err) {
    if (request !== wishlistRequest) return;
    console.error('Failed to load watchlist:', err);
    if (currentSection === 'assistir') {
      const empty = document.getElementById('wishlistEmpty');
      empty.textContent = t('wish.loadError');
      empty.classList.remove('hidden');
    }
  }
}
const wishlistGrid = document.getElementById('wishlistGrid');
wishlistGrid.addEventListener('change', async e => {
  const input = e.target.closest('[data-wishlist-date]');
  if (!input) return;
  const id = input.closest('[data-wishlist-id]').dataset.wishlistId;
  input.disabled = true;
  try {
    await wishlistApi('/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planned_date: input.value || null }) });
  } catch (err) { alert(t('wish.errDate') + err.message); }
  finally { input.disabled = false; await refreshWishlist(); }
});
wishlistGrid.addEventListener('click', async e => {
  const button = e.target.closest('[data-wishlist-action]');
  if (!button || button.disabled) return;
  const card = button.closest('[data-wishlist-id]');
  const id = card.dataset.wishlistId;
  const watched = button.dataset.wishlistAction === 'watched';
  if (!watched && !confirm(t('wish.confirmRemove'))) return;
  card.querySelectorAll('button, input').forEach(el => el.disabled = true);
  try {
    if (watched) {
      const created = await wishlistApi('/' + id + '/watched', { method: 'POST' });
      await refreshWishlist();
      await loadItems();
      if (created && created.id) openItemView(created.id);
    } else {
      await wishlistApi('/' + id, { method: 'DELETE' });
      await refreshWishlist();
    }
  } catch (err) { alert(t('wish.errAction') + err.message); }
  finally { card.querySelectorAll('button, input').forEach(el => el.disabled = false); }
});
async function saveToWishlist(fd, button) {
  if (button.disabled) return;
  button.disabled = true;
  try {
    await wishlistApi('', { method: 'POST', body: fd });
    await refreshWishlist();
    showSection('assistir');
  } catch (err) { alert(t('wish.errSave') + err.message); }
  finally { button.disabled = false; }
}

document.getElementById('backFromNew').addEventListener('click', () => showSection('acervo'));

function resetNewEntry() {
  pickedTmdb = null;
  setDestination('resenha');
  document.getElementById('tmdbPlannedDate').value = '';
  document.getElementById('manualPlannedDate').value = '';
  document.querySelectorAll('.add-tabs button').forEach(b => b.classList.toggle('active', b.dataset.addtab === 'tmdb'));
  document.querySelectorAll('.add-panel').forEach(p => p.classList.toggle('hidden', p.dataset.addpanel !== 'tmdb'));

  document.getElementById('tmdbSearchInput').value = '';
  document.getElementById('tmdbResultsList').innerHTML = '';
  document.getElementById('tmdbPickedBlock').classList.add('hidden');

  document.getElementById('manualTitle').value = '';
  document.getElementById('manualYear').value = '';
  document.getElementById('manualDirector').value = '';
  document.getElementById('manualGenre').value = '';
  document.getElementById('manualCover').value = '';
  document.getElementById('manualBanner').value = '';
  document.getElementById('manualType').value = 'filme';
  document.getElementById('tmdbNoteFile').value = '';
  document.getElementById('manualNoteFile').value = '';

  const today = new Date().toISOString().slice(0, 10);
  document.getElementById('tmdbReviewedAt').value = today;
  document.getElementById('manualReviewedAt').value = today;

  tmdbRatingWidget.set(0);
  manualRatingWidget.set(0);
  setEditorHtml('tmdb', '');
  setEditorHtml('manual', '');

  ['tmdb', 'manual'].forEach(scope => {
    document.querySelectorAll(`.note-mode-tabs button[data-scope="${scope}"]`).forEach(b =>
      b.classList.toggle('active', b.dataset.notemode === 'editor'));
    document.querySelectorAll(`[data-notepanel][data-scope="${scope}"]`).forEach(p =>
      p.classList.toggle('hidden', p.dataset.notepanel !== 'editor'));
  });
}

function setDestination(dest) {
  currentDestination = dest === 'assistir' ? 'assistir' : 'resenha';
  const watching = currentDestination === 'assistir';
  document.querySelectorAll('[data-dest]').forEach(b => {
    const active = b.dataset.dest === currentDestination;
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-destfield]').forEach(el => {
    el.classList.toggle('hidden', el.dataset.destfield !== currentDestination);
  });
  const type = document.getElementById('manualType');
  if (watching) type.value = 'filme';
  type.disabled = watching;
  const bannerField = document.getElementById('manualBanner').closest('.field-row');
  bannerField.classList.toggle('hidden', watching);
  document.getElementById('saveTmdbItem').textContent = watching ? t('new.saveWatch') : t('new.saveTmdb');
  document.getElementById('saveManualItem').textContent = watching ? t('new.saveWatch') : t('new.saveManual');
}
document.querySelectorAll('[data-dest]').forEach(btn => {
  btn.addEventListener('click', () => setDestination(btn.dataset.dest));
});

document.querySelectorAll('.add-tabs button').forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll('.add-tabs button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll('.add-panel').forEach(p => p.classList.toggle('hidden', p.dataset.addpanel !== btn.dataset.addtab));
  };
});

document.querySelectorAll('.note-mode-tabs button').forEach(btn => {
  btn.onclick = () => {
    const scope = btn.dataset.scope;
    document.querySelectorAll(`.note-mode-tabs button[data-scope="${scope}"]`).forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    document.querySelectorAll(`[data-notepanel][data-scope="${scope}"]`).forEach(p =>
      p.classList.toggle('hidden', p.dataset.notepanel !== btn.dataset.notemode));
  };
});

let tmdbSearchTimer = null;
document.getElementById('tmdbSearchInput').addEventListener('input', (e) => {
  clearTimeout(tmdbSearchTimer);
  const q = e.target.value.trim();
  if (!q) { document.getElementById('tmdbResultsList').innerHTML = ''; return; }
  tmdbSearchTimer = setTimeout(() => searchTmdb(q), 350);
});

async function searchTmdb(q) {
  const box = document.getElementById('tmdbResultsList');
  box.innerHTML = `<div class="mono" style="padding:6px;">${escapeHtml(t('new.searching'))}</div>`;
  try {
    const r = await fetch('/api/tmdb/search?q=' + encodeURIComponent(q) + '&lang=' + encodeURIComponent(langTmdb()));
    const data = await r.json();
    if (data.error) {
      const known = { tmdb_not_configured: 'tmdb.notConfigured', tmdb_failed: 'tmdb.failed' };
      const message = known[data.code] ? t(known[data.code]) : data.error;
      box.innerHTML = `<div class="mono" style="padding:6px;">${escapeHtml(message)}</div>`;
      return;
    }
    if (!data.length) {
      box.innerHTML = `<div class="mono" style="padding:6px;">${escapeHtml(t('new.noResults'))}</div>`;
      return;
    }
    box.innerHTML = data.map(m => `
      <div class="tmdb-result-item" data-id="${m.tmdb_id}">
        <img src="${m.poster || ''}" onerror="this.style.visibility='hidden'">
        <div><div class="ti-title">${escapeHtml(m.title)}</div><div class="ti-year">${m.year || ''}</div></div>
      </div>`).join('');
    box.querySelectorAll('.tmdb-result-item').forEach(el => {
      el.onclick = () => pickTmdbMovie(Number(el.dataset.id));
    });
  } catch (err) {
    box.innerHTML = `<div class="mono" style="padding:6px;">${escapeHtml(t('new.searchFailed'))}</div>`;
  }
}

async function pickTmdbMovie(id) {
  const r = await fetch('/api/tmdb/movie/' + id + '?lang=' + encodeURIComponent(langTmdb()));
  const m = await r.json();
  pickedTmdb = m;
  document.getElementById('tmdbPickedPreview').innerHTML = `
    <img src="${m.poster || ''}">
    <div>
      <div style="font-size:1.1rem;">${escapeHtml(m.title)}</div>
      <div class="mono">${m.year || ''} · ${escapeHtml(m.genre || '')}</div>
      <div class="mono">${escapeHtml(t('item.dir', { name: m.director || '—' }))}</div>
    </div>`;
  document.getElementById('tmdbPickedBlock').classList.remove('hidden');
}

document.getElementById('saveTmdbItem').addEventListener('click', async (event) => {
  if (!pickedTmdb) return;
  const fd = new FormData();
  fd.append('type', 'filme');
  fd.append('title', pickedTmdb.title);
  fd.append('year', pickedTmdb.year || '');
  fd.append('director', pickedTmdb.director || '');
  fd.append('genre', pickedTmdb.genre || '');
  fd.append('tmdb_id', pickedTmdb.tmdb_id);
  if (pickedTmdb.poster) fd.append('tmdb_poster_url', pickedTmdb.poster);
  if (currentDestination === 'assistir') {
    fd.append('planned_date', document.getElementById('tmdbPlannedDate').value || '');
    await saveToWishlist(fd, event.currentTarget);
    return;
  }
  if (pickedTmdb.backdrop) fd.append('tmdb_backdrop_url', pickedTmdb.backdrop);
  fd.append('rating', tmdbRatingWidget.get());
  fd.append('reviewed_at', document.getElementById('tmdbReviewedAt').value || '');

  const fileMode = document.querySelector('.note-mode-tabs button[data-scope="tmdb"].active').dataset.notemode === 'file';
  if (fileMode) {
    const f = document.getElementById('tmdbNoteFile').files[0];
    if (f) fd.append('note', f);
  } else {
    fd.append('note_html', getEditorHtml('tmdb'));
  }

  const r = await fetch('/api/items', { method: 'POST', body: fd });
  const created = await r.json();
  await loadItems();
  showSection('acervo');
  if (created && created.id) openItemView(created.id);
});

document.getElementById('saveManualItem').addEventListener('click', async (event) => {
  const title = document.getElementById('manualTitle').value.trim();
  if (!title) { alert(t('new.needTitle')); return; }

  const fd = new FormData();
  fd.append('type', document.getElementById('manualType').value);
  fd.append('title', title);
  fd.append('year', document.getElementById('manualYear').value || '');
  fd.append('director', document.getElementById('manualDirector').value || '');
  fd.append('genre', document.getElementById('manualGenre').value || '');
  if (currentDestination === 'assistir') {
    fd.append('planned_date', document.getElementById('manualPlannedDate').value || '');
    const cover = document.getElementById('manualCover').files[0];
    if (cover) fd.append('cover', cover);
    await saveToWishlist(fd, event.currentTarget);
    return;
  }
  fd.append('rating', manualRatingWidget.get());
  fd.append('reviewed_at', document.getElementById('manualReviewedAt').value || '');
  const cover = document.getElementById('manualCover').files[0];
  if (cover) fd.append('cover', cover);
  const banner = document.getElementById('manualBanner').files[0];
  if (banner) fd.append('banner', banner);

  const fileMode = document.querySelector('.note-mode-tabs button[data-scope="manual"].active').dataset.notemode === 'file';
  if (fileMode) {
    const f = document.getElementById('manualNoteFile').files[0];
    if (f) fd.append('note', f);
  } else {
    fd.append('note_html', getEditorHtml('manual'));
  }

  const r = await fetch('/api/items', { method: 'POST', body: fd });
  const created = await r.json();
  await loadItems();
  showSection('acervo');
  if (created && created.id) openItemView(created.id);
});

const EDITOR_BUTTONS = [
  { cmd: 'bold', label: 'ed.boldKey', title: 'ed.bold' },
  { cmd: 'italic', label: 'ed.italicKey', title: 'ed.italic' },
  { cmd: 'underline', label: 'ed.underlineKey', title: 'ed.underline' },
  { cmd: 'formatBlock', value: 'H2', label: 'ed.h2Label', title: 'ed.h2' },
  { cmd: 'formatBlock', value: 'H3', label: 'ed.h3Label', title: 'ed.h3' },
  { cmd: 'insertUnorderedList', label: 'ed.ulLabel', title: 'ed.ul' },
  { cmd: 'insertOrderedList', text: '1,2,3', title: 'ed.ol' },
  { cmd: 'formatBlock', value: 'BLOCKQUOTE', label: 'ed.quoteLabel', title: 'ed.quote' },
  { cmd: 'removeFormat', label: 'ed.clearLabel', title: 'ed.clear' }
];

function initEditorToolbars() {
  document.querySelectorAll('[data-editor-toolbar]').forEach(toolbar => {
    const scope = toolbar.dataset.editorToolbar;
    const content = document.querySelector(`[data-editor-content="${scope}"]`);
    toolbar.innerHTML = EDITOR_BUTTONS.map(b => {
      const valueAttr = b.value ? ` data-value="${b.value}"` : '';
      const labelAttr = b.label ? ` data-i18n="${b.label}"` : '';
      return `<button type="button" data-cmd="${b.cmd}"${valueAttr} data-i18n-attr="title:${b.title}"${labelAttr}>${b.text || ''}</button>`;
    }).join('');
    toolbar.querySelectorAll('button[data-cmd]').forEach(btn => {
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', () => {
        content.focus();
        document.execCommand(btn.dataset.cmd, false, btn.dataset.value || null);
      });
    });
  });
}
function getEditorHtml(scope) {
  const el = document.querySelector(`[data-editor-content="${scope}"]`);
  const html = el ? el.innerHTML.trim() : '';
  return stripHtml(html).trim() ? html : '';
}
function setEditorHtml(scope, html) {
  const el = document.querySelector(`[data-editor-content="${scope}"]`);
  if (el) el.innerHTML = html || '';
}

initEditorToolbars();
itemRatingWidget = setupMedallions('itemRatingWrap', 0, async (value) => {
  if (!currentItemId) return;
  const fd = new FormData();
  fd.append('rating', value);
  await fetch('/api/items/' + currentItemId, { method: 'PUT', body: fd });
  const item = allItems.find(i => i.id === currentItemId);
  if (item) item.rating = value;
});
tmdbRatingWidget = setupMedallions('tmdbRatingWrap', 0);
manualRatingWidget = setupMedallions('manualRatingWrap', 0);

function refreshDynamicText() {
  document.querySelectorAll('#filterRating option[data-roman]').forEach(o => {
    o.textContent = t('lib.orMore', { r: o.dataset.roman });
  });
  const nav = document.querySelector('.stack-link.active[data-nav]');
  const section = nav ? nav.dataset.nav : currentSection;
  if (section === 'acervo' || section === 'resenhas') {
    document.getElementById('hallTitle').textContent = hallTitleFor(section);
  } else {
    document.getElementById('hallTitle').textContent = hallTitleFor('acervo');
  }
}

document.querySelectorAll('[data-lang]').forEach(btn => {
  btn.addEventListener('click', () => setLanguage(btn.dataset.lang));
});

document.addEventListener('languagechange', () => {
  refreshDynamicText();
  populateGenreFilter();
  render();
  renderWishlist();
  setDestination(currentDestination);
  if (!document.getElementById('view-item').classList.contains('hidden') && currentItemId) {
    const editing = !document.getElementById('itemEditForm').classList.contains('hidden');
    if (!editing) openItemView(currentItemId);
  }
});

applyI18n();
refreshDynamicText();
loadItems();
setDestination('resenha');
refreshWishlist();