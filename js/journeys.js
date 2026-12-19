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

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const journeys = () => window.JOURNEYS || {};

  function render() {
    root = document.getElementById('compute-steps-root');
    if (!root) return;
    J = journeys()[app];
    root.innerHTML = `
      <div class="jy-intro"></div>
      <div class="jy-box">
      <div class="jy-path" role="tablist" aria-label="Journey stages"></div>
      <div class="cs-body">
        <div class="cs-figure"><svg class="cs-svg" viewBox="0 0 760 400" role="img"></svg></div>
        <div class="cs-text">
          <div class="cs-where"></div>
          <h3 class="cs-title"></h3>
          <p class="cs-desc"></p>
          <p class="jy-num"></p>
          <p class="jy-where" aria-label="Where this happens"></p>
          <div class="jy-input"></div>
          <div class="cs-ctl">
            <button class="cs-prev" aria-label="Previous">←</button>
            <div class="cs-dots"></div>
            <button class="cs-next" aria-label="Next">→</button>
            <button class="cs-play"></button>
          </div>
        </div>
      </div>
      </div>`;
    root.querySelector('.cs-prev').addEventListener('click', () => { move(-1); userTouched(); });
    root.querySelector('.cs-next').addEventListener('click', () => { move(1); userTouched(); });
    root.querySelector('.cs-play').addEventListener('click', () => { playing = !playing; t0 = performance.now(); paintCtl(); if (playing) link(); });
    renderPath();
    open(0, -1, 0);
    // the system view may already be on a linked step (e.g. opened straight on the adventure)
    setTimeout(() => { const cur = window.System2D && window.System2D.current(); if (cur && window.SystemSync) window.SystemSync.onSub(cur.kind, cur.sub, false); }, 0);
  }

  function renderPath() {
    if (!J) return;
    root.querySelector('.jy-intro').innerHTML = `<b>Input:</b> ${esc(J.input)} <span>→</span> <b>Output:</b> ${esc(J.output)}`;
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
  function open(i, d, f) {
    si = i; deep = d; fi = f || 0;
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
    root.querySelector('.jy-num').textContent = inDeep ? '' : (st.num || '');
    renderLoc(fr.where || st.where || []);
    renderInput(inDeep ? null : st.input);

    const dots = root.querySelector('.cs-dots');
    const n = inDeep ? st.deep.frames.length : J.stages.length;
    const cur = inDeep ? fi : si;
    dots.innerHTML = Array.from({ length: n }, (_, k) => `<button class="cs-dot${k === cur ? ' is-active' : ''}" data-k="${k}" aria-label="${inDeep ? 'Frame' : 'Stage'} ${k + 1}"></button>`).join('');
    dots.querySelectorAll('.cs-dot').forEach(b => b.addEventListener('click', () => { inDeep ? open(si, 0, +b.dataset.k) : (open(+b.dataset.k, -1, 0), link()); userTouched(); }));

    const svg = root.querySelector('.cs-svg');
    svg.innerHTML = '';
    svg.setAttribute('aria-label', fr.title);
    tick = fr.draw(svg, window.JourneyState) || null;
    t0 = performance.now();
    paintCtl();
    if (!raf) raf = requestAnimationFrame(loop);
  }

  // where it happens, on one line: outermost › … › innermost (bold)
  function renderLoc(where) {
    root.querySelector('.jy-where').innerHTML = where.map((w, i) => i === where.length - 1 ? `<b>${esc(w)}</b>` : esc(w)).join(' <i>›</i> ');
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

  function paintCtl() {
    const b = root.querySelector('.cs-play');
    b.textContent = playing ? 'Pause' : 'Play journey';
    b.classList.toggle('is-on', playing);
  }

  function userTouched() { touched = true; sync(); }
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
  // Part 01 and Part 02 play independently: nothing here moves the system view, and the system view
  // never moves the journey. (Set LINKED = true to bring the two-way link back.)
  const LINKED = false;
  function link() {
    if (!LINKED) return;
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
    if (!LINKED) return false;
    const st = J && J.stages[si], cur = window.System2D && window.System2D.current();
    return !!(st && st.sys && st.sys.subs && cur && cur.playing && window.SystemView && window.SystemView.levelId() === st.sys.level);
  }
  window.SystemSync = {
    onSub(kind, sub, auto) {
      if (!LINKED) return;
      if (linking || !J || !window.SystemView || window.SystemView.app() !== app) return;
      const lv = window.SystemView.levelId();
      if (wantLevel) { if (wantLevel !== lv) return; wantLevel = null; }
      const j = J.stages.findIndex(x => x.sys && x.sys.level === lv && x.sys.subs && x.sys.subs.indexOf(sub) !== -1);
      if (playing && auto) {
        if (j === si) return;
        if (j > si) { open(j, -1, 0); return; }
        move(1);                       // the system view moved past this stage
        return;
      }
      if (j >= 0 && j !== si) open(j, -1, 0);
    }
  };

  function setApp(id) {
    if (!journeys()[id] || id === app) return;
    app = id; J = journeys()[id]; touched = false; playing = false;
    if (!root) return;
    renderPath();
    open(0, -1, 0);
  }

  window.ComputeSteps = {
    get names() { return J ? J.stages.map(s => s.short) : []; },
    setApp,
    reset() { touched = false; },
    show(n, silent) {
      if (!root) render();
      if (n >= 1 && n <= J.stages.length) { open(n - 1, -1, 0); touched = true; if (J.stages[n - 1].sys) link(); if (!silent) sync(); }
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
