// Part 02 player: one input travels down the stack to the transistors and back up to an output.
// Each stage has a main animation, a "where" path and an optional deep dive (several frames).
// Journeys are defined in js/journey-frames.js as window.JOURNEYS[app].
(function () {
  'use strict';

  const AUTO = 7000;
  const DIR = { input: 'Input', down: 'Down the stack', bottom: 'Transistor level', up: 'Back up', output: 'Output' };
  const ARROW = { input: '●', down: '↓', bottom: '◆', up: '↑', output: '●' };

  let root, app = 'ai', J = null;
  let si = 0, deep = -1, tick = null, t0 = 0, raf = 0, playing = false, touched = false;
  // "merged" journeys (every stage linked to the system view) have no Part 02 section:
  // their text lives in the system view's side panel (a slot given by attach()).
  let slot = null;
  const merged = () => { if (!J) J = journeys()[app] || null; return !!(J && J.stages.every(s => s.sys)); };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const journeys = () => window.JOURNEYS || {};

  function showSection() { const sec = document.getElementById('sy-follow'); if (sec) sec.hidden = merged(); }

  function render() {
    root = document.getElementById('compute-steps-root');
    if (!root) return;
    J = journeys()[app];
    showSection();
    root.innerHTML = `
      <div class="jy-intro"></div>
      <div class="jy-path" role="tablist" aria-label="Journey stages"></div>
      <div class="cs-body">
        <div class="cs-figure"><svg class="cs-svg" viewBox="0 0 760 400" role="img"></svg></div>
        <div class="cs-text">
          <div class="cs-where"></div>
          <h3 class="cs-title"></h3>
          <p class="cs-desc"></p>
          <div class="jy-input"></div>
          <div class="jy-loc" aria-label="Where this happens"></div>
          <div class="cs-ctl">
            <button class="cs-prev" aria-label="Previous">←</button>
            <div class="cs-dots"></div>
            <button class="cs-next" aria-label="Next">→</button>
            <button class="cs-play"></button>
          </div>
          <div class="jy-actions"></div>
        </div>
      </div>`;
    root.querySelector('.cs-prev').addEventListener('click', () => { move(-1); userTouched(); });
    root.querySelector('.cs-next').addEventListener('click', () => { move(1); userTouched(); });
    root.querySelector('.cs-play').addEventListener('click', togglePlay);
    renderPath();
    open(0, -1, 0);
    if (merged() && slot && window.SystemView) attach(slot, window.SystemView.levelId());
    // the system view may already be on a linked step (e.g. opened straight on the adventure)
    setTimeout(() => { const cur = window.System2D && window.System2D.current(); if (cur && window.SystemSync) window.SystemSync.onSub(cur.kind, cur.sub, false); }, 0);
  }

  function renderPath() {
    if (!J) return;
    root.querySelector('.jy-intro').innerHTML = `<b>Input:</b> ${esc(J.input)} <span>→</span> <b>Output:</b> ${esc(J.output)}${J.stages.some(x => x.sys) ? '<em class="jy-linked">↕ linked with the system view above</em>' : ''}`;
    const path = root.querySelector('.jy-path');
    path.innerHTML = J.stages.map((st, i) => `
      ${i ? '<span class="jy-arrow" aria-hidden="true">›</span>' : ''}
      <button class="jy-stage is-${st.dir}" role="tab" data-i="${i}" title="${esc(DIR[st.dir])}">
        <i>${ARROW[st.dir]}</i><b>${i + 1}</b><span>${esc(st.short)}</span>
      </button>`).join('');
    path.querySelectorAll('.jy-stage').forEach(b => b.addEventListener('click', () => { open(+b.dataset.i, -1, 0); userTouched(); link(); }));
  }

  // stage i; d = -1 for the journey view, else the deep-dive frame index
  let fi = 0;
  function togglePlay() { playing = !playing; t0 = performance.now(); paintCtl(); if (playing) link(); }

  function open(i, d, f) {
    si = i; deep = d; fi = f || 0;
    if (merged()) { deep = -1; tick = null; t0 = performance.now(); renderSlot(); if (!raf) raf = requestAnimationFrame(loop); return; }
    const st = J.stages[si];
    const inDeep = deep >= 0;
    const fr = inDeep ? st.deep.frames[fi] : st;
    root.querySelectorAll('.jy-stage').forEach((b, k) => { b.classList.toggle('is-active', k === si); b.classList.toggle('is-past', k < si); });
    const act = root.querySelector('.jy-stage.is-active'), bar = root.querySelector('.jy-path');
    if (act && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, act.offsetLeft - bar.offsetLeft - 40);

    root.querySelector('.cs-where').innerHTML = inDeep
      ? `<b>Deep dive</b> · ${esc(st.deep.title)} · ${fi + 1} / ${st.deep.frames.length}`
      : `<b>Stage ${si + 1} of ${J.stages.length}</b> · ${esc(DIR[st.dir])}`;
    root.querySelector('.cs-title').textContent = fr.title;
    root.querySelector('.cs-desc').textContent = fr.text;
    renderLoc(fr.where || st.where || []);
    renderInput(inDeep ? null : st.input);

    const dots = root.querySelector('.cs-dots');
    const n = inDeep ? st.deep.frames.length : J.stages.length;
    const cur = inDeep ? fi : si;
    dots.innerHTML = Array.from({ length: n }, (_, k) => `<button class="cs-dot${k === cur ? ' is-active' : ''}" data-k="${k}" aria-label="${inDeep ? 'Frame' : 'Stage'} ${k + 1}"></button>`).join('');
    dots.querySelectorAll('.cs-dot').forEach(b => b.addEventListener('click', () => { inDeep ? open(si, 0, +b.dataset.k) : (open(+b.dataset.k, -1, 0), link()); userTouched(); }));

    const lv = (window.SYSTEM_STACK[app].levels || []).find(l => l.id === st.level);
    const acts = root.querySelector('.jy-actions');
    acts.innerHTML = `
      ${inDeep ? `<button class="sy-act jy-back">← Back to the journey</button>`
        : st.deep ? `<button class="sy-act jy-deep"><b>Deep dive</b>${esc(st.deep.title)} · ${st.deep.frames.length} frames ▸</button>` : ''}
      ${lv ? `<button class="cs-up">↑ See it in 3D: ${esc(lv.name)}</button>` : ''}`;
    const bd = acts.querySelector('.jy-deep'); if (bd) bd.addEventListener('click', () => { open(si, 0, 0); userTouched(); });
    const bb = acts.querySelector('.jy-back'); if (bb) bb.addEventListener('click', () => { open(si, -1, 0); userTouched(); });
    const up = acts.querySelector('.cs-up');
    if (up) up.addEventListener('click', () => {
      if (!window.SystemView) return;
      const list = window.SYSTEM_STACK[app].levels.map(l => l.id);
      window.SystemView.go(list.indexOf(st.level));
      const el = document.querySelector('.sy-descent'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    const svg = root.querySelector('.cs-svg');
    svg.innerHTML = '';
    svg.setAttribute('aria-label', fr.title);
    tick = fr.draw(svg, window.JourneyState) || null;
    t0 = performance.now();
    paintCtl();
    if (!raf) raf = requestAnimationFrame(loop);
  }

  // nested boxes: outermost system → innermost spot, innermost in red
  function renderLoc(where) {
    const box = root.querySelector('.jy-loc');
    if (!where.length) { box.innerHTML = ''; return; }
    let html = '';
    where.forEach((w, i) => { html += `<div class="jy-loc-box${i === where.length - 1 ? ' is-here' : ''}"><span>${esc(w)}</span>`; });
    html += '</div>'.repeat(where.length);
    box.innerHTML = `<div class="jy-loc-h">Where this happens</div>${html}`;
  }

  // the stage's own control, e.g. the accelerator pedal
  function renderInput(kind) {
    const box = root.querySelector('.jy-input');
    const S = window.JourneyState;
    const def = kind && window.JOURNEY_INPUTS && window.JOURNEY_INPUTS[kind];
    if (!def) { box.innerHTML = ''; return; }
    box.innerHTML = `<label class="jy-in"><span>${esc(def.label)}</span>${def.html(S)}</label>`;
    def.bind(box, S, () => { if (tick && tick.refresh) tick.refresh(); });
  }

  function move(d) {
    const st = J.stages[si];
    if (deep >= 0) {
      const n = st.deep.frames.length, f = fi + d;
      if (f >= 0 && f < n) open(si, 0, f);
      else open(si, -1, 0);
      return;
    }
    open((si + d + J.stages.length) % J.stages.length, -1, 0);
    link();
  }

  // the journey's text in the system view's side panel
  function renderSlot() {
    if (!slot || !slot.isConnected || !J) return;
    const st = J.stages[si];
    const w = st.where || [];
    slot.innerHTML = `
      <div class="jy-card">
        <div class="jy-card-h"><b>Follow one calculation</b><span>Step ${si + 1} of ${J.stages.length} · ${esc(DIR[st.dir])}</span></div>
        <h4 class="jy-card-t">${esc(st.title)}</h4>
        <p class="jy-card-x">${esc(st.text)}</p>
        ${st.num ? `<p class="jy-card-num">${esc(st.num)}</p>` : ''}
        ${w.length ? `<p class="jy-card-w">${w.map((x, k) => k === w.length - 1 ? `<b>${esc(x)}</b>` : esc(x)).join(' <i>›</i> ')}</p>` : ''}
        <div class="jy-card-ctl">
          <button class="jy-c-prev" aria-label="Previous step">←</button>
          <button class="jy-c-next" aria-label="Next step">→</button>
          <button class="jy-c-play"></button>
        </div>
      </div>`;
    slot.querySelector('.jy-c-prev').addEventListener('click', () => { move(-1); userTouched(); });
    slot.querySelector('.jy-c-next').addEventListener('click', () => { move(1); userTouched(); });
    slot.querySelector('.jy-c-play').addEventListener('click', togglePlay);
    paintCtl();
  }
  // called by the system view each time it rebuilds its side panel
  function attach(box, levelId) {
    slot = box;
    if (!box || !merged()) { if (box) box.innerHTML = ''; return; }
    const st = J.stages[si];
    if (wantLevel) { if (wantLevel === levelId) wantLevel = null; }   // the journey is driving: keep its stage
    else if (levelId && st && st.sys.level !== levelId && st.level !== levelId) {
      let j = J.stages.findIndex(x => x.sys.level === levelId);
      if (j < 0) j = J.stages.findIndex(x => x.level === levelId);
      if (j >= 0) { si = j; deep = -1; }
    }
    renderSlot();
  }

  function paintCtl() {
    const pb = slot && slot.isConnected && slot.querySelector('.jy-c-play');
    if (pb) { pb.textContent = playing ? 'Pause' : 'Play: question → answer'; pb.classList.toggle('is-on', playing); }
    if (!root) return;
    const b = root.querySelector('.cs-play');
    b.textContent = playing ? 'Pause' : 'Play journey';
    b.classList.toggle('is-on', playing);
  }

  function userTouched() {
    touched = true;
    // a level change is on its way: the system view writes the address itself once it lands
    const st = J && J.stages[si], SV = window.SystemView;
    if (merged() && st && st.sys && SV && SV.app() === app && SV.levelId() !== st.sys.level) return;
    sync();
  }
  function sync() { if (window.AppNav && window.AppNav.syncHash) window.AppNav.syncHash(); }

  function visible() {
    const v = document.getElementById('view-system');
    return v && v.classList.contains('active') && !document.hidden;
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!visible() || !root) return;
    const t = Math.max(0, (now - t0) / 1000);
    if (tick) tick(t);
    if (playing && now - t0 > AUTO && !drivenBySystem()) { if (deep >= 0) open(si, -1, 0); move(1); }
  }

  /* ---------- link with the system view (Part 01) ---------- */
  let linking = false;
  let wantLevel = null;   // level the journey asked the system view to go to (cleared on arrival)
  function link() {
    const st = J && J.stages[si];
    if (!st || !st.sys || !window.SystemView || window.SystemView.app() !== app) return;
    linking = true;
    wantLevel = window.SystemView.levelId() !== st.sys.level ? st.sys.level : null;
    window.SystemView.goTo(st.sys.level, st.sys.subs ? st.sys.subs[0] : null);
    if (window.System2D && st.sys.subs && playing) window.System2D.setPlaying(true);
    linking = false;
  }
  // while the journey plays, a stage with several system steps advances when the system view does
  function drivenBySystem() {
    const st = J && J.stages[si], cur = window.System2D && window.System2D.current();
    return !!(st && st.sys && st.sys.subs && cur && cur.playing && window.SystemView && window.SystemView.levelId() === st.sys.level);
  }
  window.SystemSync = {
    onSub(kind, sub, auto) {
      if (linking || !J || !window.SystemView || window.SystemView.app() !== app) return;
      const lv = window.SystemView.levelId();
      const j = J.stages.findIndex(x => x.sys && x.sys.level === lv && x.sys.subs && x.sys.subs.indexOf(sub) !== -1);
      if (playing && auto) {
        if (j === si) return;
        if (j > si) { open(j, -1, 0); return; }
        move(1);                       // the system view moved past this stage
        return;
      }
      const cs = J.stages[si];
      if (cs && cs.sys && cs.sys.level !== lv) return;   // the journey is ahead: the view is still on its way
      if (j >= 0 && j !== si) { open(j, -1, 0); if (touched) sync(); }
    }
  };

  function setApp(id) {
    if (!journeys()[id] || id === app) return;
    app = id; J = journeys()[id]; touched = false; playing = false; si = 0;
    if (!root) return;
    showSection();
    renderPath();
    open(0, -1, 0);
  }

  window.ComputeSteps = {
    get names() { return J ? J.stages.map(s => s.short) : []; },
    setApp,
    attach,
    get merged() { return merged(); },
    reset() { touched = false; },
    show(n, silent) {
      if (!root) render();
      if (n >= 1 && n <= J.stages.length) { open(n - 1, -1, 0); touched = true; if (merged()) link(); if (!silent) sync(); }
    },
    current() { return touched ? si + 1 : 0; },
    // first stage that happens at a 3D level (for the level panel's button)
    stageFor(levelId) { if (!J) return -1; return J.stages.findIndex(s => s.level === levelId); },
    indexOf(id) { return J ? J.stages.findIndex(s => s.id === id) : -1; }
  };

  function boot() { if (root) return; if (document.getElementById('compute-steps-root') && window.JOURNEYS) render(); else setTimeout(boot, 30); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
