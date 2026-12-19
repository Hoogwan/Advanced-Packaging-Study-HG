// Main app: tabs, info panel, Supabase-backed papers/notes, owner-gated editing
(function(){
'use strict';

const LASTPKG_KEY = 'advPkg.lastPkg'; // UI-only state, still fine in localStorage
const PACKAGES = window.PACKAGES;

let activePkgIdx = 0;
let activeElementId = null;
let currentEl = null; // the element object currently shown in the info panel

// ============ UI-ONLY STATE (localStorage) ============
function loadLastPkg() {
  const v = parseInt(localStorage.getItem(LASTPKG_KEY), 10);
  return Number.isFinite(v) ? v : 0;
}
function saveLastPkg(idx) {
  localStorage.setItem(LASTPKG_KEY, String(idx));
}

// ============ TABS ============
function renderTabs() {
  const nav = document.getElementById('tabs');
  nav.innerHTML = '';
  PACKAGES.forEach((pkg, i) => {
    const btn = document.createElement('button');
    btn.className = 'tab' + (i === activePkgIdx ? ' active' : '');
    btn.innerHTML = `<span class="tab-num">${String.fromCharCode(97 + i)}</span><span>${pkg.short}</span>`;
    btn.addEventListener('click', () => switchTab(i));
    nav.appendChild(btn);
  });
}

function switchTab(i) {
  activePkgIdx = i;
  activeElementId = null;
  currentEl = null;
  saveLastPkg(i);
  renderTabs();
  const pkg = PACKAGES[i];
  setViewTitle(pkg, i);
  document.getElementById('view-subtitle').textContent = pkg.subtitle;
  window.PkgScene.loadPackage(pkg);
  renderLayerPanel(pkg);
  renderInfoEmpty();
  // Reset sliders
  document.getElementById('explode-slider').value = 0;
  document.getElementById('section-slider').value = 0;
  document.getElementById('explode-value').textContent = '0%';
  document.getElementById('section-value').textContent = 'OFF';
  window.PkgScene.setExplode(0);
  window.PkgScene.setSection(0);
  syncHash();
}

// ============ LAYER PANEL ============
function renderLayerPanel(pkg) {
  const panel = document.getElementById('layer-panel');
  panel.innerHTML = `<div class="layer-panel-title">Layers · ${pkg.elements.length}</div>`;
  pkg.elements.forEach(el => {
    const row = document.createElement('label');
    row.className = 'layer-item';
    row.innerHTML = `
      <input type="checkbox" checked data-eid="${el.id}">
      <span class="layer-swatch" style="background:${el.color}"></span>
      <span>${el.name}</span>
    `;
    row.querySelector('input').addEventListener('change', e => {
      window.PkgScene.setLayerVisible(el.id, e.target.checked);
    });
    // click on row (not checkbox) selects the element
    row.addEventListener('click', (e) => {
      if (e.target.tagName === 'INPUT') return;
      selectElement(el);
    });
    panel.appendChild(row);
  });
}

// ============ INFO PANEL ============
function renderInfoEmpty() {
  const panel = document.getElementById('info-panel');
  const pkg = PACKAGES[activePkgIdx];
  panel.classList.add('empty');
  if (activeView === 'explorer') syncHash();
  if (!pkg) { panel.innerHTML = ''; return; }
  const letter = String.fromCharCode(97 + activePkgIdx);
  panel.innerHTML = `
    <div class="info-header">
      <div class="eyebrow">Structure ${letter} · ${pkg.elements.length} components</div>
      <h2>${escapeHtml(pkg.name)}</h2>
    </div>
    <p class="overview-text info-lede">${escapeHtml(pkg.subtitle)}</p>
    <section class="info-section">
      <div class="section-title">Components</div>
      <ol class="info-index">
        ${pkg.elements.map(el => `
          <li><button data-eid="${el.id}"><span class="info-index-sw" style="background:${el.color}"></span><span class="info-index-name">${escapeHtml(el.name)}</span><span class="info-index-cat">${escapeHtml(el.category)}</span></button></li>
        `).join('')}
      </ol>
      <p class="info-hint">Select a component here or in the 3D view.</p>
    </section>
  `;
  panel.querySelectorAll('.info-index button').forEach(btn => {
    btn.addEventListener('click', () => {
      const el = pkg.elements.find(e => e.id === btn.dataset.eid);
      if (el) selectElement(el);
    });
    // pointing at a component in the list shows its label in the 3D view
    btn.addEventListener('pointerenter', () => window.PkgScene.hoverElement && window.PkgScene.hoverElement(btn.dataset.eid));
    btn.addEventListener('pointerleave', () => window.PkgScene.hoverElement && window.PkgScene.hoverElement(null));
  });
}

function selectElement(el) {
  activeElementId = el.id;
  currentEl = el;
  window.PkgScene.selectElement(el.id);
  renderInfoPanel(el);
  syncHash();
}

async function renderInfoPanel(el) {
  const pkg = PACKAGES[activePkgIdx];
  const c = el.content;
  const panel = document.getElementById('info-panel');
  panel.classList.remove('empty');

  // Show a lightweight loading state for the papers/notes section while fetching
  panel.innerHTML = renderStaticSections(pkg, el, c) + `
    <section class="info-section" id="papers-section">
      <div class="section-title">Related Papers</div>
      <div class="paper-list" id="paper-list"><div class="info-loading">Loading…</div></div>
    </section>
    <section class="info-section">
      <div class="section-title">My Notes</div>
      <div class="info-loading">Loading…</div>
    </section>
  `;
  panel.scrollTop = 0;
  const back = document.getElementById('info-back');
  if (back) back.addEventListener('click', () => {
    activeElementId = null; currentEl = null;
    window.PkgScene.selectElement(null);
    renderInfoEmpty();
  });

  const isOwner = window.auth && window.auth.isOwner();

  let userPapers = [];
  let notesBody = '';
  try {
    [userPapers, notesBody] = await Promise.all([
      window.dataStore.listPapers(storeKey(pkg, el), el.id),
      window.dataStore.getNotes(storeKey(pkg, el), el.id)
    ]);
  } catch (e) {
    console.error('[app] failed to load papers/notes', e);
  }

  // Guard against tab/selection switch while awaiting
  if (currentEl !== el) return;

  // Baseline papers from the original content are hidden until verified;
  // only papers the owner has added (stored in Supabase) are listed.
  const allPapers = userPapers.map(p => ({...p, _baseline:false}));

  const papersSection = document.getElementById('papers-section');
  if (papersSection && !allPapers.length && !isOwner) papersSection.remove();
  else if (papersSection) {
    papersSection.innerHTML = `
      <div class="section-title">Related Papers <span style="color:var(--ink-soft); font-weight:normal; margin-left:6px;">(${allPapers.length})</span></div>
      <div class="paper-list" id="paper-list">
        ${allPapers.map(p=>renderPaperCard(p, isOwner)).join('')}
      </div>
      ${isOwner ? '<button class="add-paper-toggle" id="add-paper-btn">+ Add paper</button><div id="paper-form-container"></div>' : ''}
    `;
    if (isOwner) {
      document.getElementById('add-paper-btn').addEventListener('click', () => togglePaperForm(el));
    }
    bindPaperDeleteHandlers(el);
  }

  // Notes section (last .info-section)
  const sections = panel.querySelectorAll('.info-section');
  const notesSection = sections[sections.length - 1];
  if (notesSection) {
    if (isOwner) {
      notesSection.innerHTML = `
        <div class="section-title">My Notes</div>
        <textarea class="notes-area" id="notes-area" placeholder="Write your notes, insights, or questions about ${escapeAttr(el.name)} here. Auto-saves as you type.">${escapeHtml(notesBody)}</textarea>
        <div class="notes-status" id="notes-status">${notesBody ? 'Saved' : 'Not saved yet'}</div>
      `;
      const notesEl = document.getElementById('notes-area');
      const statusEl = document.getElementById('notes-status');
      let saveTimer;
      notesEl.addEventListener('input', () => {
        statusEl.textContent = 'Saving...';
        clearTimeout(saveTimer);
        saveTimer = setTimeout(async () => {
          try {
            await window.dataStore.setNotes(storeKey(pkg, el), el.id, notesEl.value);
            const t = new Date();
            statusEl.textContent = `Saved · ${t.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}`;
          } catch (e) {
            statusEl.textContent = 'Save failed';
            console.error('[app] setNotes failed', e);
          }
        }, 400);
      });
    } else {
      if (!notesBody) notesSection.remove();
      else notesSection.innerHTML = `
        <div class="section-title">My Notes</div>
        <pre class="notes-readonly">${escapeHtml(notesBody)}</pre>
      `;
    }
  }
}

function renderStaticSections(pkg, el, c) {
  return `
    <button class="info-back" id="info-back">← ${escapeHtml(pkg.short)} · all components</button>
    <div class="info-header">
      <div class="eyebrow">${escapeHtml(pkg.name)} · ${escapeHtml(el.category)}</div>
      <h2>${escapeHtml(el.name)}</h2>
    </div>

    ${c.overview ? `
    <section class="info-section">
      <div class="section-title">Overview</div>
      <p class="overview-text">${c.overview}</p>
    </section>` : ''}

    ${c.keywords && c.keywords.length ? `
    <section class="info-section">
      <div class="section-title">Key Technology Keywords</div>
      <div class="chips">${c.keywords.map(k=>`<span class="chip">${escapeHtml(k)}</span>`).join('')}</div>
    </section>` : ''}

    ${c.materials && c.materials.length ? `
    <section class="info-section">
      <div class="section-title">Materials</div>
      <ul class="material-list">
        ${c.materials.map(m=>`<li><span class="mat-name">${escapeHtml(m.name)}</span><span class="mat-desc">${escapeHtml(m.desc)}</span></li>`).join('')}
      </ul>
    </section>` : ''}

    ${c.process && c.process.length ? `
    <section class="info-section">
      <div class="section-title">Process Flow</div>
      <ol class="process-flow">
        ${c.process.map(s=>`<li>${escapeHtml(s)}</li>`).join('')}
      </ol>
    </section>` : ''}

    ${c.challenges && c.challenges.length ? `
    <section class="info-section">
      <div class="section-title">Key Challenges</div>
      <ul class="challenge-list">
        ${c.challenges.map(ch=>`<li><strong>${escapeHtml(ch.name)}</strong><span>${escapeHtml(ch.desc)}</span></li>`).join('')}
      </ul>
    </section>` : ''}

    ${c.companies && c.companies.length ? `
    <section class="info-section">
      <div class="section-title">Companies · Foundries · Suppliers</div>
      <div class="company-grid">
        ${c.companies.map(co=>`<span class="company-badge">${escapeHtml(co)}</span>`).join('')}
      </div>
    </section>` : ''}
  `;
}

function renderPaperCard(p, isOwner) {
  const canDelete = !p._baseline && isOwner;
  return `
    <div class="paper ${p._baseline ? '' : 'user-added'}" data-id="${p.id != null ? p.id : ''}" data-baseline="${p._baseline ? 1 : 0}">
      <div class="paper-title">${escapeHtml(p.title || 'Untitled')}</div>
      ${p.url ? `<a class="paper-url" href="${escapeAttr(p.url)}" target="_blank" rel="noopener">${escapeHtml(p.url)}</a>` : ''}
      ${p.notes ? `<div class="paper-notes">${escapeHtml(p.notes)}</div>` : ''}
      <div class="paper-actions">
        ${canDelete ? '<button data-action="delete">Delete</button>' : ''}
      </div>
    </div>
  `;
}

function togglePaperForm(el) {
  const container = document.getElementById('paper-form-container');
  if (container.querySelector('form')) {
    container.innerHTML = '';
    return;
  }
  container.innerHTML = `
    <form class="paper-add-form">
      <input type="text" name="title" placeholder="Paper title (required)" required>
      <input type="text" name="url" placeholder="DOI or URL (optional)">
      <textarea name="notes" placeholder="Abstract / your notes (optional)"></textarea>
      <div class="form-actions">
        <button type="button" class="btn-secondary" id="cancel-paper">Cancel</button>
        <button type="submit" class="btn-primary">Add Paper</button>
      </div>
    </form>
  `;
  const form = container.querySelector('form');
  form.querySelector('#cancel-paper').addEventListener('click', () => container.innerHTML = '');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Adding...';
    const fd = new FormData(form);
    const pkg = PACKAGES[activePkgIdx];
    try {
      await window.dataStore.addPaper(storeKey(pkg, el), el.id, {
        title: fd.get('title').trim(),
        url: fd.get('url').trim(),
        notes: fd.get('notes').trim()
      });
      container.innerHTML = '';
      renderInfoPanel(el);
    } catch (err) {
      console.error('[app] addPaper failed', err);
      submitBtn.disabled = false;
      submitBtn.textContent = 'Add Paper';
      alert('Failed to add paper. Are you logged in as the owner?');
    }
  });
  form.querySelector('input[name="title"]').focus();
}

function bindPaperDeleteHandlers(el) {
  document.querySelectorAll('#paper-list .paper[data-baseline="0"] [data-action="delete"]').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const card = e.target.closest('.paper');
      const id = card.dataset.id;
      if (!id) return;
      btn.disabled = true;
      try {
        await window.dataStore.deletePaper(id);
        renderInfoPanel(el);
      } catch (err) {
        console.error('[app] deletePaper failed', err);
        btn.disabled = false;
        alert('Failed to delete paper. Are you logged in as the owner?');
      }
    });
  });
}

// ============ HELPERS ============
// Journal-style figure heading: bold panel letter + structure name.
function setViewTitle(pkg, i) {
  document.getElementById('view-title').innerHTML =
    `<span class="fig-letter">${String.fromCharCode(97 + i)}</span>${escapeHtml(pkg.name)}`;
}
// Papers/notes are stored under the package id a component was ORIGINALLY
// saved with. Components moved into a merged structure carry `legacyPkg`.
function storeKey(pkg, el) { return el.legacyPkg || pkg.id; }
function escapeHtml(s) {
  if (s == null) return '';
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
}
function escapeAttr(s) { return escapeHtml(s); }

// ============ CONTROLS BINDING ============
function bindControls() {
  const td = document.getElementById('to-details');
  if (td) td.addEventListener('click', () => {
    const v = document.getElementById('view-explorer'), below = v && v.querySelector('.explorer-below');
    if (below) v.scrollTo({ top: v.scrollTop + below.getBoundingClientRect().top - v.getBoundingClientRect().top - 8, behavior: 'smooth' });
  });
  const lt = document.getElementById('labels-toggle');
  if (lt) lt.addEventListener('click', () => {
    const on = lt.getAttribute('aria-pressed') !== 'true';
    lt.setAttribute('aria-pressed', on); lt.textContent = on ? 'Labels: all' : 'Labels: on hover';
    lt.classList.toggle('is-on', on);
    if (window.PkgScene.setLabelsAll) window.PkgScene.setLabelsAll(on);
  });
  const explodeSlider = document.getElementById('explode-slider');
  const explodeVal = document.getElementById('explode-value');
  explodeSlider.addEventListener('input', e => {
    const v = parseFloat(e.target.value);
    window.PkgScene.setExplode(v);
    explodeVal.textContent = Math.round(v*100) + '%';
  });

  const sectionSlider = document.getElementById('section-slider');
  const sectionVal = document.getElementById('section-value');
  sectionSlider.addEventListener('input', e => {
    const v = parseFloat(e.target.value);
    window.PkgScene.setSection(v);
    sectionVal.textContent = v > 0.01 ? Math.round(v*100) + '%' : 'OFF';
  });

  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      window.PkgScene.frameCamera(btn.dataset.preset);
    });
  });
}

// ============ TOP-LEVEL VIEW SWITCHING ============
const VIEWS = ['overview', 'explorer', 'system', 'applications', 'structure', 'ideas'];
const LASTVIEW_KEY = 'advPkg.lastView';
let activeView = 'overview';
let explorerScenePrimed = false; // Three.js scene is only init'd once, lazily, on first explorer visit

function switchView(viewName, opts) {
  opts = opts || {};
  if (VIEWS.indexOf(viewName) === -1) viewName = 'overview';
  activeView = viewName;
  try { localStorage.setItem(LASTVIEW_KEY, viewName); } catch (e) {}

  VIEWS.forEach(v => {
    const sec = document.getElementById('view-' + v);
    if (sec) sec.classList.toggle('active', v === viewName);
  });
  document.querySelectorAll('.view-nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  if (viewName === 'explorer') {
    ensureExplorerReady();
    // Canvas was possibly hidden (display:none) while resizing/measuring — fix size now.
    requestAnimationFrame(() => { if (window.PkgScene) window.PkgScene.resize(); });
  }
  if (window.SystemView) { if (viewName === 'system') window.SystemView.show(); else window.SystemView.hide(); }
  if (!opts.silent) window.scrollTo(0, 0);
  syncHash();
}

function ensureExplorerReady() {
  if (explorerScenePrimed) return;
  explorerScenePrimed = true;

  renderTabs();

  window.PkgScene.init(document.getElementById('three-canvas'), {
    labelsRoot: document.getElementById('label-overlay'),
    onSelect: (el) => {
      if (el) selectElement(el);
      else { activeElementId = null; currentEl = null; renderInfoEmpty(); }
    },
    onHover: (el, x, y) => {
      const tip = document.getElementById('hover-tip');
      if (el) {
        tip.textContent = el.name;
        tip.style.display = 'block';
        tip.style.left = (x + 12) + 'px';
        tip.style.top = (y + 12) + 'px';
      } else {
        tip.style.display = 'none';
      }
    }
  });

  bindControls();

  const pkg = PACKAGES[activePkgIdx];
  setViewTitle(pkg, activePkgIdx);
  document.getElementById('view-subtitle').textContent = pkg.subtitle;
  window.PkgScene.loadPackage(pkg);
  renderLayerPanel(pkg);
  renderInfoEmpty();

  // Re-render the info panel (to show/hide owner-only controls) whenever auth state changes
  if (window.auth) {
    window.auth.onAuthChange(() => {
      if (currentEl) renderInfoPanel(currentEl);
    });
  }

  // Hide loading
  const loading = document.getElementById('loading');
  if (loading) loading.style.display = 'none';
}

// Jump into the 3D Explorer at a specific package (and optionally a specific
// element within it), from the Applications or Structure Map views.
function goToPackage(packageId, elementId) {
  const aliases = window.PACKAGE_ALIASES || {};
  if (aliases[packageId]) packageId = aliases[packageId];
  const idx = PACKAGES.findIndex(p => p.id === packageId);
  if (idx === -1) { console.warn('[app] goToPackage: unknown packageId', packageId); return; }

  switchView('explorer');
  ensureExplorerReady();

  if (idx !== activePkgIdx) {
    switchTab(idx);
  }

  if (elementId) {
    // Wait a tick for loadPackage()/scene rebuild to finish before selecting.
    requestAnimationFrame(() => {
      const pkg = PACKAGES[idx];
      const el = pkg.elements.find(e => e.id === elementId);
      if (el) selectElement(el);
    });
  }
}

// ============ URL ROUTES (shareable links + back button) ============
// #/overview · #/applications · #/structure · #/ideas
// #/explorer/<structureId>[/<componentId>]   e.g. #/explorer/idea-pu/idea-hbm
let routeSuppress = false;
let routeTimer = null;
let lastRoutePush = 0;

function currentHash() {
  if (activeView === 'explorer') {
    const pkg = PACKAGES[activePkgIdx];
    return '#/explorer/' + (pkg ? pkg.id : '') + (activeElementId ? '/' + activeElementId : '');
  }
  if (activeView === 'system' && window.SystemView) return '#/system/' + window.SystemView.subpath();
  return '#/' + activeView;
}

function syncHash() {
  if (routeSuppress) return;
  clearTimeout(routeTimer);
  routeTimer = setTimeout(() => {
    try { if (/admin/.test(location.hash)) sessionStorage.setItem('showLogin', '1'); } catch (e) {}
    const h = currentHash();
    if (location.hash === h) return;
    const now = Date.now();
    // one click can change view, structure and component in quick succession — keep it one history step
    if (now - lastRoutePush < 600) history.replaceState(null, '', h);
    else history.pushState(null, '', h);
    lastRoutePush = now;
  }, 0);
}

function parseHash(hash) {
  const parts = String(hash || '').replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (!parts.length || VIEWS.indexOf(parts[0]) === -1) return null;
  return { view: parts[0], pkg: parts[1] || null, el: parts[2] || null, step: parts[3] || null };
}

function applyRoute(route) {
  if (!route) return false;
  routeSuppress = true;
  if (route.view === 'explorer' && route.pkg) {
    goToPackage(route.pkg, route.el || undefined);
    // back from a component to its structure: clear the selection
    if (!route.el && activeElementId && window.PkgScene) {
      activeElementId = null; currentEl = null;
      window.PkgScene.selectElement(null);
      renderInfoEmpty();
    }
  } else {
    switchView(route.view, { silent: true });
    if (route.view === 'system' && window.SystemView && route.pkg) window.SystemView.route(route.pkg, route.el, route.step);
  }
  // goToPackage selects the component on the next frame — release after it
  requestAnimationFrame(() => setTimeout(() => {
    routeSuppress = false;
    history.replaceState(null, '', currentHash());
  }, 0));
  return true;
}

window.addEventListener('popstate', () => applyRoute(parseHash(location.hash)));

window.AppNav = {
  switchView,
  syncHash,
  goToPackage,
  getActiveView: () => activeView,
  listPackages: () => PACKAGES.map(p => ({ id: p.id, name: p.name, short: p.short }))
};

// ============ INIT ============
function init() {
  // Restore last-viewed package (UI-only state, kept in localStorage)
  activePkgIdx = loadLastPkg();
  if (!(activePkgIdx >= 0 && activePkgIdx < PACKAGES.length)) activePkgIdx = 0;

  // Wordmark (logo + "Hoogwan's Lab Notebook") goes home to the Overview
  const brand = document.querySelector('.brand');
  if (brand) {
    brand.setAttribute('role', 'link');
    brand.setAttribute('tabindex', '0');
    brand.setAttribute('aria-label', 'Home — Overview');
    brand.addEventListener('click', () => switchView('overview'));
    brand.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchView('overview'); } });
  }

  // Top nav wiring
  document.querySelectorAll('.view-nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Restore last top-level view (defaults to Overview on first-ever visit)
  let startView = 'overview';
  try {
    const saved = localStorage.getItem(LASTVIEW_KEY);
    if (saved && VIEWS.indexOf(saved) !== -1) startView = saved;
  } catch (e) {}
  const route = parseHash(location.hash);
  if (route) startView = route.view;
  if (!applyRoute(route)) switchView(startView, { silent: true });

  // Loading overlay only matters for the 3D explorer; hide it immediately
  // if we're not landing there so the Overview isn't blocked.
  if (startView !== 'explorer') {
    const loading = document.getElementById('loading');
    if (loading) loading.style.display = 'none';
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
})();
