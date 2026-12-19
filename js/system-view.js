// System Stack — descend from a data center hall to one transistor (Part 01),
// then follow one calculation down to electrons (Part 02, js/compute-steps.js).
// Each level is its own small Three.js scene built from boxes and pipes:
// schematic, and not to scale between levels (the scale tag says the order of magnitude).
(function () {
  'use strict';

  const STACK = window.SYSTEM_STACK || {};
  let APP = 'ai';
  const C = {
    slate: 0x2b323b, slate2: 0x3a434e, grey: 0x9aa3ab, light: 0xd6d3cc, floor: 0xeceae4,
    steel: 0xc7c3ba, copper: 0xb87333, blue: 0x3d7fa6, ret: 0xb5543c, gold: 0xc9a227,
    pcb: 0x4f6b58, sub: 0x3e5a46, si: 0xa7aeb5, dram: 0x5e6b7a, dram2: 0x6c7988, teal: 0x2f5a6b,
    red: 0xe30613
  };

  let levels = [];
  let level = 0;
  let built = false, running = false;
  let renderer, scene, camera, controls, raycaster, pointer;
  let cur = null;            // { group, labels, pick, hbm, tick }
  let labelEls = [];
  let hoverPick = false;
  let gateOn = true;
  let transitioning = false;
  let root;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ------------------------------------------------------------ page */
  function appList() { return (window.SYSTEM_STACK_ORDER || Object.keys(STACK)).filter(k => STACK[k]); }
  // applications open to visitors; the others are shown as "to be continued" until they are redone in the AI style
  const LIVE = ['ai'];
  const isLive = k => LIVE.indexOf(k) !== -1;

  function render() {
    root = document.getElementById('system-root');
    if (!root) return;
    levels = STACK[APP] ? STACK[APP].levels : [];

    root.innerHTML = `
      <header class="sy-head">
        <div class="ov-kicker sy-kicker"></div>
        <h1 class="sy-title">From the system down to <em>one electron</em>.</h1>
        <p class="sy-lede">An application decides the whole stack. Pick one, descend from the system to a single transistor, then follow one calculation all the way down to the electrons that carry it.</p>
        <div class="sy-apps" role="tablist" aria-label="Application">
          ${appList().map(k => isLive(k) ? `<button class="sy-app" role="tab" data-app="${k}">${esc(STACK[k].name)}</button>` : `<span class="sy-app is-next" title="To be continued">${esc(STACK[k].name)} <small>to be continued</small></span>`).join('')}
        </div>
      </header>

      <section class="ov-section">
        <header class="ov-head"><span class="ov-head-n">01</span><h2>Descend the system</h2><span class="ov-head-note">Schematic, not to scale between levels</span></header>
        <div class="sy-card">
        <nav class="sy-crumbs" aria-label="Levels"></nav>
        <div class="sy-descent">
          <div class="sy-stage">
            <div class="sy-2d"></div>
            <canvas class="sy-canvas" aria-label="3D view of the current level"></canvas>
            <div class="sy-labels"></div>
            <div class="sy-scale"></div>
            <div class="sy-stage-ctl">
              <button class="sy-up" aria-label="Up one level">↑ Up</button>
              <button class="sy-down" aria-label="Down one level">Down ↓</button>
            </div>
            <button class="sy-gate" hidden></button>
            <div class="sy-tip" hidden>Zoom in</div>
            <div class="sy-fade"></div>
          </div>
          <aside class="sy-info"></aside>
          <aside class="sy-steps" aria-label="Steps of this level"></aside>
        </div>
        </div>
      </section>

      <section class="ov-section" id="sy-follow">
        <header class="ov-head"><span class="ov-head-n">02</span><h2>Follow one calculation</h2><span class="ov-head-note sy-follow-note"></span></header>
        <div id="compute-steps-root"></div>
      </section>

      <section class="sy-sources">
        <h3>Sources</h3>
        <ol></ol>
        <p>Drawings are simplified teaching sketches. Numbers in the animations are computed live from the small examples shown.</p>
      </section>
    `;

    root.querySelectorAll('.sy-app[data-app]').forEach(b => b.addEventListener('click', () => setApp(b.dataset.app)));
    root.querySelector('.sy-up').addEventListener('click', () => go(level - 1));
    root.querySelector('.sy-down').addEventListener('click', () => go(level + 1));
    root.querySelector('.sy-gate').addEventListener('click', () => { gateOn = !gateOn; updateGateBtn(); });
    renderApp();
  }

  // Everything that changes with the application (the 3D canvas stays).
  function renderApp() {
    const app = STACK[APP];
    levels = app.levels;
    root.querySelector('.sy-kicker').textContent = `System Stack · ${app.name}`;
    root.querySelectorAll('.sy-app[data-app]').forEach(b => { const on = b.dataset.app === APP; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); });
    root.querySelector('.sy-follow-note').textContent = app.follow || '';
    root.querySelector('.sy-crumbs').innerHTML = levels.map((l, i) => `<button class="sy-crumb" data-i="${i}"><b>${i + 1}</b><span>${esc(l.short || l.name)}</span></button>`).join('');
    root.querySelectorAll('.sy-crumb').forEach(b => b.addEventListener('click', () => go(+b.dataset.i)));
    root.querySelector('.sy-sources ol').innerHTML = (app.sources || []).map(s => `<li><a href="${esc(s[1])}" target="_blank" rel="noopener">${esc(s[0])}</a></li>`).join('');
    renderInfo();
  }

  function setApp(id, silent) {
    if (!isLive(id)) id = LIVE[0];
    if (!STACK[id] || (id === APP && levels.length)) return;
    APP = id; level = 0;
    if (window.ComputeSteps) window.ComputeSteps.setApp(id);   // first, so the level panel finds this app's stages
    renderApp();
    if (built) loadLevel(0);
    if (!silent) sync();
  }

  function renderInfo() {
    if (!root) return;
    const L = levels[level];
    if (!L) return;
    root.querySelectorAll('.sy-crumb').forEach((b, i) => {
      b.classList.toggle('is-active', i === level);
      b.classList.toggle('is-past', i < level);
    });
    const bar = root.querySelector('.sy-crumbs'), act = bar && bar.querySelector('.is-active');
    if (bar && act && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, act.offsetLeft - bar.offsetLeft - 16);
    root.querySelector('.sy-up').disabled = level === 0;
    root.querySelector('.sy-down').disabled = level === levels.length - 1;
    root.querySelector('.sy-scale').innerHTML = `<span>Scale</span>${esc(L.scale)}`;
    const gate = root.querySelector('.sy-gate');
    gate.hidden = !L.gate;
    updateGateBtn();

    const CSx = window.ComputeSteps;
    const si = CSx && CSx.stageFor ? CSx.stageFor(L.id) : -1;
    const stName = si >= 0 ? CSx.names[si] : '';
    root.querySelector('.sy-info').innerHTML = `
      <p class="sy-info-lede">${esc(L.lede)}</p>
      ${L.points.length ? `<dl class="sy-points">${L.points.map(p => `<dt>${esc(p[0])}</dt><dd>${esc(p[1])}</dd>`).join('')}</dl>` : ''}
      <p class="sy-next">${esc(L.next)}</p>
      ${L.mode === '2d' ? '<div class="sy-2d-info"></div>' : ''}
      <div class="sy-actions">
        ${si >= 0 ? `<button class="sy-act sy-to-step" data-step="${si + 1}"><b>Journey stage ${si + 1}</b>${esc(stName)} ↓</button>` : ''}
        ${L.explorer ? `<a class="sy-act" href="#/explorer/${esc(L.explorer)}" data-pkg="${esc(L.explorer)}">Open the package in the 3D Explorer →</a>` : ''}
      </div>`;
    root.querySelectorAll('.sy-to-step').forEach(b => b.addEventListener('click', () => toStep(+b.dataset.step)));
    const stepsBox = root.querySelector('.sy-steps');
    stepsBox.innerHTML = '';
    root.querySelector('.sy-descent').classList.toggle('has-steps', L.mode === '2d');
    if (L.mode === '2d' && window.System2D) window.System2D.attachInfo(root.querySelector('.sy-2d-info'), stepsBox);
    root.querySelectorAll('.sy-info [data-pkg]').forEach(a => a.addEventListener('click', e => {
      e.preventDefault(); if (window.AppNav) window.AppNav.goToPackage(a.dataset.pkg);
    }));
  }

  function updateGateBtn() {
    const b = root && root.querySelector('.sy-gate');
    if (!b) return;
    b.innerHTML = `Gate <b>${gateOn ? 'ON' : 'OFF'}</b>`;
    b.classList.toggle('is-on', gateOn);
  }

  function toStep(n) {
    if (typeof n === 'string' && window.ComputeSteps) n = window.ComputeSteps.indexOf(n) + 1;
    if (window.ComputeSteps && n > 0) window.ComputeSteps.show(n);
    const el = document.getElementById('sy-follow');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    sync();
  }

  /* ------------------------------------------------------------ 3D */
  function init3D() {
    if (built || !window.THREE) return;
    built = true;
    const canvas = root.querySelector('.sy-canvas');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0xfbfaf7, 1);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(32, 1, 0.05, 400);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xcfcac0, 0.95));
    const key = new THREE.DirectionalLight(0xffffff, 0.7); key.position.set(6, 12, 8); scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 0.25); rim.position.set(-8, 5, -6); scene.add(rim);
    if (THREE.OrbitControls) {
      controls = new THREE.OrbitControls(camera, canvas);
      controls.enableDamping = true; controls.dampingFactor = 0.08;
      controls.enablePan = false; controls.minPolarAngle = 0.15; controls.maxPolarAngle = 1.45;
    }
    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('click', onClick);
    window.addEventListener('resize', resize);
    loadLevel(level, true);
  }

  function resize() {
    if (!renderer) return;
    const canvas = renderer.domElement;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function loadLevel(i, instant) {
    const L = levels[i];
    const stage = root.querySelector('.sy-stage');
    const is2d = L.mode === '2d' && !!window.System2D;
    stage.classList.toggle('is-2d', is2d);
    stage.classList.toggle('is-adv', is2d && L.view2d === 'adventure');
    stage.classList.toggle('is-wide', is2d && !!L.wide);
    resize();
    loadScene(L.build || L.id);
    if (is2d) {
      labelEls = []; root.querySelector('.sy-labels').innerHTML = '';
      window.System2D.mount(L.view2d, { host: root.querySelector('.sy-2d'), go: d => go(level + d), setRef: name => { if (name !== curRef) loadScene(name, true); } });
    } else if (window.System2D) window.System2D.unmount();
  }

  // the 3D scene (full stage, or the small reference view for 2D levels)
  let curRef = null;
  function loadScene(name, refOnly) {
    if (cur) { scene.remove(cur.group); disposeGroup(cur.group); }
    curRef = name;
    const L = levels[level];
    const b = BUILD[name];
    cur = b();
    if (L && L.mode === '2d') cur.pick = [];
    scene.add(cur.group);
    const v = cur.view;
    const narrow = renderer.domElement.clientWidth < 560;
    const k = narrow ? 1.22 : 1;
    camera.position.set(v.pos[0] * k, v.pos[1] * k, v.pos[2] * k);
    if (controls) {
      controls.target.set(v.target[0], v.target[1], v.target[2]);
      const d = camera.position.distanceTo(controls.target);
      controls.minDistance = d * 0.45; controls.maxDistance = d * 1.6;
      controls.update();
    } else camera.lookAt(v.target[0], v.target[1], v.target[2]);
    if (L && L.mode === '2d') { labelEls = []; return; }
    buildLabels();
    void refOnly;
  }

  function disposeGroup(g) {
    g.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
    });
  }

  function buildLabels() {
    const box = root.querySelector('.sy-labels');
    box.innerHTML = '';
    labelEls = cur.labels.map(l => {
      const d = document.createElement('div');
      d.className = 'sy-label' + (l.side === 'left' ? ' is-left' : '') + (l.go ? ' is-go' : '');
      d.innerHTML = `<i></i><span>${esc(l.text)}</span>`;
      box.appendChild(d);
      return { el: d, left: l.side === 'left', pos: new THREE.Vector3(l.pos[0], l.pos[1], l.pos[2]) };
    });
  }

  function placeLabels() {
    const canvas = renderer.domElement;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const v = new THREE.Vector3();
    labelEls.forEach(l => {
      v.copy(l.pos).project(camera);
      const off = v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1;
      l.el.style.display = off ? 'none' : '';
      l.el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v.y) / 2 * h).toFixed(1)}px)` + (l.left ? ' translateX(-100%)' : '');
    });
  }

  function pickAt(e) {
    if (!cur || !cur.pick.length) return null;
    const r = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(cur.pick.concat(cur.hbm || []), true);
    return hits.length ? hits[0].object : null;
  }

  function onMove(e) {
    const o = pickAt(e);
    const tip = root.querySelector('.sy-tip');
    hoverPick = !!o;
    renderer.domElement.style.cursor = o ? 'pointer' : '';
    if (o) {
      const r = renderer.domElement.getBoundingClientRect();
      tip.hidden = false;
      tip.textContent = o.userData.step ? 'Follow the data ↓' : 'Zoom in';
      tip.style.transform = `translate(${e.clientX - r.left + 14}px, ${e.clientY - r.top + 12}px)`;
    } else tip.hidden = true;
  }

  function onClick(e) {
    const o = pickAt(e);
    if (!o) return;
    if (o.userData.step) { toStep(o.userData.step); return; }
    go(level + 1, o);
  }

  // Fly toward the clicked part, fade, swap the scene.
  let queued = -1;   // a level asked for during a transition (e.g. quick clicks in the journey)
  function landed() {
    fadeOff();
    transitioning = false;
    if (queued >= 0) { const q = queued; queued = -1; if (q !== level) go(q); }
  }
  function fadeOff() { const f = root && root.querySelector('.sy-fade'); if (f) f.classList.remove('is-on'); }
  function go(i, fromObj) {
    if (i < 0 || i >= levels.length) return;
    if (transitioning) { queued = i; return; }
    if (i === level) return;
    if (!built) { level = i; renderInfo(); sync(); return; }
    transitioning = true;
    const fade = root.querySelector('.sy-fade');
    if (levels[i].mode === '2d' || levels[level].mode === '2d') {
      fade.classList.add('is-on');
      setTimeout(() => { level = i; loadLevel(level); renderInfo(); sync(); setTimeout(landed, 60); }, 260);
      return;
    }
    const start = camera.position.clone();
    const t0 = controls ? controls.target.clone() : new THREE.Vector3();
    let aim = t0.clone();
    if (fromObj && i > level) {
      const bb = new THREE.Box3().setFromObject(fromObj.userData.root || fromObj);
      bb.getCenter(aim);
    }
    const end = i > level ? aim.clone().add(start.clone().sub(aim).multiplyScalar(0.32))
                          : start.clone().sub(t0).multiplyScalar(1.5).add(t0);
    const T = 520, s = performance.now();
    fade.classList.add('is-on');
    (function step(now) {
      const k = Math.min(1, (now - s) / T), e = k * k * (3 - 2 * k);
      camera.position.lerpVectors(start, end, e);
      if (controls) { controls.target.lerpVectors(t0, aim, e); }
      camera.lookAt(controls ? controls.target : aim);
      if (k < 1) requestAnimationFrame(step);
      else {
        level = i;
        loadLevel(level);
        renderInfo();
        sync();
        setTimeout(landed, 60);
      }
    })(s);
  }

  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    if (!renderer) return;
    const canvas = renderer.domElement;
    if (!canvas.clientWidth || !canvas.clientHeight) return;   // 3D hidden (e.g. the adventure view)
    if (canvas.width !== Math.floor(canvas.clientWidth * renderer.getPixelRatio()) || canvas.height !== Math.floor(canvas.clientHeight * renderer.getPixelRatio())) resize();
    if (controls) controls.update();
    const t = now / 1000;
    if (cur) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
      cur.pick.forEach(m => { if (m.material && m.material.emissive) m.material.emissive.setRGB(0.32 * pulse, 0.02 * pulse, 0.03 * pulse); });
      if (cur.tick) cur.tick(t);
    }
    renderer.render(scene, camera);
    placeLabels();
  }

  /* ------------------------------------------------------------ geometry helpers */
  // light "drawing" palette for the AI data center and rack (matches the 2D levels)
  const P = { floor: 0xeceae4, rack: 0x4f5d6e, door: 0x6c7d91, dark: 0xd6dde5, cdu: 0x9fb8c6, bus: 0xc9a227, post: 0x2b323b, power: 0xc9b98a, powerF: 0xb3a46f, comp: 0x6f8fb0, compF: 0x5b7a99, sw: 0x2f5a6b, swF: 0x24485a };
  // thin dark outlines on every box, so light shapes read like a technical drawing
  function outlineAll(g) {
    const lm = new THREE.LineBasicMaterial({ color: 0x1d2228, transparent: true, opacity: 0.35 });
    g.traverse(o => {
      if (o.isMesh && o.geometry && o.geometry.type === 'BoxGeometry' && !o.children.some(c => c.isLineSegments)) {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 25), lm); e.raycast = () => {}; o.add(e);
      }
    });
  }
  function mat(color, o) {
    o = o || {};
    return new THREE.MeshStandardMaterial({
      color, roughness: o.rough != null ? o.rough : 0.72, metalness: o.metal || 0.04,
      transparent: o.opacity != null && o.opacity < 1, opacity: o.opacity != null ? o.opacity : 1,
      depthWrite: !(o.opacity != null && o.opacity < 0.6)
    });
  }
  function box(g, w, h, d, color, x, y, z, o) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, o));
    m.position.set(x, y, z);
    g.add(m);
    return m;
  }
  function pipe(g, r, a, b, color, o) {
    const A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]);
    const len = A.distanceTo(B);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 14), mat(color, Object.assign({ rough: 0.45, metal: 0.15 }, o)));
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    g.add(m);
    return m;
  }
  function ball(g, r, color, x, y, z) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat(color, { rough: 0.35, metal: 0.3 }));
    m.position.set(x, y, z); g.add(m); return m;
  }
  // Red outline + pulse: this part leads to the next level.
  function target(mesh, rootObj) {
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 25), new THREE.LineBasicMaterial({ color: C.red }));
    e.raycast = () => {};
    mesh.add(e);
    mesh.material = mesh.material.clone();
    mesh.userData.root = rootObj || mesh;
    return mesh;
  }
  function level0() { return { group: new THREE.Group(), labels: [], pick: [], hbm: [] }; }

  /* ------------------------------------------------------------ levels */
  const BUILD = {
    datacenter() {
      const L = level0(), g = L.group;
      box(g, 26, 0.1, 19, P.floor, 0, -0.05, 0);
      const rows = [-5.6, -1.9, 1.9, 5.6], n = 10, pitch = 1.36, x0 = -((n - 1) * pitch) / 2 - 1.2;
      let tgt = null;
      rows.forEach((z, ri) => {
        const face = ri % 2 ? -1 : 1;
        for (let i = 0; i < n; i++) {
          const x = x0 + i * pitch;
          const r = box(g, 1.2, 2.6, 1.4, P.rack, x, 1.3, z);
          box(g, 1.02, 2.3, 0.04, P.door, x, 1.3, z + face * 0.72);
          box(g, 0.6, 0.05, 0.05, P.dark, x, 2.35, z + face * 0.74);
          if (ri === 2 && i === 4) tgt = r;
        }
        const xe = x0 + (n - 1) * pitch;
        box(g, 1.3, 2.3, 1.4, P.cdu, xe + 2.0, 1.15, z);           // CDU
        pipe(g, 0.09, [x0 - 0.6, 3.35, z - 0.42], [xe + 2.0, 3.35, z - 0.42], C.blue);
        pipe(g, 0.09, [x0 - 0.6, 3.55, z + 0.42], [xe + 2.0, 3.55, z + 0.42], C.ret);
        pipe(g, 0.09, [xe + 2.0, 3.35, z - 0.42], [xe + 2.0, 2.3, z - 0.42], C.blue);
        pipe(g, 0.09, [xe + 2.0, 3.55, z + 0.42], [xe + 2.0, 2.3, z + 0.42], C.ret);
        for (let i = 0; i < n; i++) pipe(g, 0.035, [x0 + i * pitch, 3.35, z - 0.42], [x0 + i * pitch, 2.6, z - 0.42], C.blue);
        box(g, (n - 1) * pitch + 1.6, 0.16, 0.22, P.bus, x0 + ((n - 1) * pitch) / 2, 3.0, z);
      });
      L.pick.push(target(tgt));
      const tp = tgt.position;
      L.labels = [
        { text: 'This rack', pos: [tp.x, 2.75, tp.z], go: true },
        { text: 'Rack rows', pos: [x0, 2.6, 5.6], side: 'left' },
        { text: 'Coolant loop', pos: [x0 - 0.6, 3.45, -5.6], side: 'left' },
        { text: 'Power busway', pos: [x0 + 2.5, 3.08, -1.9], side: 'left' },
        { text: 'Coolant distribution units', pos: [x0 + (n - 1) * pitch + 2.0, 2.3, 5.6] }
      ];
      L.view = { pos: [15, 13.5, 19], target: [-0.6, 1, 0] };
      outlineAll(g);
      return L;
    },

    rack() {
      const L = level0(), g = L.group;
      const W = 2.2, D = 3.0, H = 6.8;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => box(g, 0.08, H, 0.08, P.post, sx * W / 2, H / 2, sz * D / 2));
      box(g, W + 0.1, 0.1, D + 0.1, P.post, 0, 0.05, 0);
      box(g, W + 0.1, 0.1, D + 0.1, P.post, 0, H, 0);
      const plan = ['power', 'c', 'c', 'c', 'c', 's', 's', 's', 'c', 'c', 'c', 'c', 'power'];
      let y = 0.25, tgt = null, ci = 0, firstSwitch = null, firstPower = null, firstCompute = null;
      const hoseY = [];
      plan.forEach(kind => {
        const h = kind === 'c' ? 0.38 : kind === 's' ? 0.3 : 0.3;
        const col = kind === 'c' ? P.comp : kind === 's' ? P.sw : P.power;
        let z = 0;
        if (kind === 'c') { ci++; if (ci === 6) z = 1.25; }
        const m = box(g, W - 0.2, h, D - 0.3, col, 0, y + h / 2, z);
        box(g, W - 0.24, h - 0.08, 0.03, kind === 'power' ? P.powerF : kind === 's' ? P.swF : P.compF, 0, y + h / 2, z + (D - 0.3) / 2 + 0.01);
        if (kind === 's') for (let p = 0; p < 8; p++) box(g, 0.12, 0.08, 0.02, P.dark, -0.8 + p * 0.23, y + h / 2, (D - 0.3) / 2 + 0.03);
        if (kind === 'c') { hoseY.push(y + h / 2); if (!firstCompute) firstCompute = m; }
        if (kind === 's' && !firstSwitch) firstSwitch = m;
        if (kind === 'power' && !firstPower) firstPower = m;
        if (kind === 'c' && ci === 6) tgt = m;
        y += h + 0.06;
      });
      pipe(g, 0.07, [-0.55, 0.3, -D / 2 + 0.05], [-0.55, H - 0.2, -D / 2 + 0.05], C.blue);
      pipe(g, 0.07, [0.55, 0.3, -D / 2 + 0.05], [0.55, H - 0.2, -D / 2 + 0.05], C.ret);
      hoseY.forEach(hy => {
        pipe(g, 0.025, [-0.55, hy, -D / 2 + 0.05], [-0.35, hy, -D / 2 + 0.18], C.blue);
        pipe(g, 0.025, [0.55, hy, -D / 2 + 0.05], [0.35, hy, -D / 2 + 0.18], C.ret);
      });
      L.pick.push(target(tgt));
      L.labels = [
        { text: 'This compute tray', pos: [W / 2 - 0.1, tgt.position.y, tgt.position.z + 1.2], go: true },
        { text: 'Compute trays', pos: [-W / 2 + 0.1, firstCompute.position.y, D / 2 - 0.1], side: 'left' },
        { text: 'Switch trays', pos: [-W / 2 + 0.1, firstSwitch.position.y + 0.35, D / 2 - 0.1], side: 'left' },
        { text: 'Power shelf', pos: [W / 2 - 0.1, firstPower.position.y, D / 2 - 0.1] },
        { text: 'Coolant manifold', pos: [-0.55, H - 0.4, -D / 2 + 0.05], side: 'left' }
      ];
      L.view = { pos: [8.5, 6.4, 11.5], target: [0, 3.1, 0.2] };
      outlineAll(g);
      return L;
    },

    tray() {
      const L = level0(), g = L.group;
      box(g, 8.2, 0.14, 5.4, C.steel, 0, -0.07, 0);
      box(g, 8.2, 0.5, 0.06, C.steel, 0, 0.2, -2.7);
      box(g, 0.06, 0.5, 5.4, C.steel, -4.1, 0.2, 0);
      box(g, 0.06, 0.5, 5.4, C.steel, 4.1, 0.2, 0);
      box(g, 7.8, 0.06, 5.0, C.pcb, 0, 0.03, -0.05);
      const gpus = [[-2.7, -1.15], [-0.75, -1.15], [-2.7, 1.15], [-0.75, 1.15]];
      let tgtGroup = null, tgtMesh = null;
      gpus.forEach(([x, z], i) => {
        const pk = new THREE.Group(); g.add(pk);
        const sub = box(pk, 1.55, 0.08, 1.55, C.sub, x, 0.1, z);
        box(pk, 1.05, 0.05, 0.95, C.si, x, 0.165, z);
        box(pk, 0.46, 0.06, 0.62, C.slate, x, 0.215, z);
        [-0.36, 0.36].forEach(dx => [-0.3, 0, 0.3].forEach(dz => box(pk, 0.18, 0.08, 0.22, C.dram2, x + dx, 0.225, z + dz)));
        const lifted = i === 3;
        const cy = lifted ? 1.55 : 0.42;
        box(g, 1.6, 0.26, 1.6, C.copper, x, cy, z, lifted ? { opacity: 0.28, rough: 0.4, metal: 0.4 } : { rough: 0.4, metal: 0.4 });
        if (lifted) { tgtGroup = pk; tgtMesh = sub; }
        pipe(g, 0.05, [x - 0.35, cy + 0.13, z], [x - 0.35, cy + 0.42, z], C.blue);
        pipe(g, 0.05, [x + 0.35, cy + 0.13, z], [x + 0.35, cy + 0.42, z], C.ret);
      });
      // loop tubes linking the plates
      pipe(g, 0.05, [-3.05, 0.84, -1.15], [3.6, 0.84, -1.15], C.blue);
      pipe(g, 0.05, [-2.35, 0.84, 1.15], [-1.1, 0.84, 1.15], C.ret);
      const cpus = [[1.65, -1.15], [1.65, 1.15]];
      cpus.forEach(([x, z]) => {
        box(g, 1.1, 0.08, 1.1, C.sub, x, 0.1, z);
        box(g, 1.0, 0.22, 1.0, C.copper, x, 0.3, z, { rough: 0.4, metal: 0.4 });
        for (let k = 0; k < 6; k++) box(g, 0.06, 0.32, 1.1, 0x1d2228, x + 0.8 + k * 0.14, 0.2, z);
      });
      for (let k = 0; k < 8; k++) box(g, 0.62, 0.3, 0.42, C.grey, -3.45 + k * 0.98, 0.2, 2.45, { metal: 0.3, rough: 0.5 });
      tgtMesh = target(tgtMesh, tgtGroup);
      // whole uncovered package is clickable
      tgtGroup.children.forEach(m => { if (m !== tgtMesh) { m.userData.root = tgtGroup; } });
      L.pick.push(...tgtGroup.children.filter(m => m.isMesh));
      L.pick.forEach(m => { if (m !== tgtMesh) m.material = m.material.clone(); });
      L.labels = [
        { text: 'This GPU package', pos: [-0.75 + 0.8, 0.25, 1.15 + 0.6], go: true },
        { text: 'GPUs under cold plates', pos: [-2.7, 0.55, -1.15], side: 'left' },
        { text: 'Lifted cold plate', pos: [-0.75 + 0.8, 1.6, 1.15] },
        { text: 'CPUs and memory', pos: [1.65, 0.45, -1.15] },
        { text: 'Network ports', pos: [3.4, 0.35, 2.45] }
      ];
      L.view = { pos: [6.2, 7.4, 8.6], target: [-0.2, 0.2, 0.3] };
      return L;
    },

    package() {
      const L = level0(), g = L.group;
      const sub = box(g, 7, 0.42, 6, C.sub, 0, 0.21, 0);
      for (let i = 0; i < 13; i++) for (let j = 0; j < 11; j++) ball(g, 0.13, 0xb9bcc0, -3 + i * 0.5, -0.11, -2.5 + j * 0.5);
      box(g, 5.4, 0.18, 4.2, C.si, 0, 0.51, 0);
      const die = box(g, 2.3, 0.34, 3.1, C.slate, 0, 0.77, 0, { rough: 0.45 });
      const stacks = [];
      [-1, 1].forEach(sx => [-1.2, 0, 1.2].forEach(z => {
        const st = new THREE.Group(); g.add(st);
        const x = sx * 1.95;
        box(st, 0.95, 0.09, 1.0, 0x7d8794, x, 0.645, z);
        for (let k = 0; k < 8; k++) box(st, 0.95, 0.06, 1.0, k % 2 ? C.dram : C.dram2, x, 0.72 + k * 0.068, z);
        st.children.forEach(m => { m.userData.step = 'hbm'; });
        stacks.push(st);
      }));
      L.pick.push(target(die));
      L.hbm = [].concat(...stacks.map(s => s.children));
      L.labels = [
        { text: 'Compute die', pos: [0, 0.95, 0], go: true },
        { text: 'HBM stack (8 DRAM dies + base die)', pos: [-1.95, 1.3, -1.2], side: 'left' },
        { text: 'Silicon interposer', pos: [2.7, 0.55, 1.9] },
        { text: 'Package substrate', pos: [3.5, 0.2, -2.2] },
        { text: 'Solder balls', pos: [-3.0, -0.12, 2.5], side: 'left' }
      ];
      L.view = { pos: [6.6, 6.2, 8.4], target: [0, 0.5, 0] };
      return L;
    },

    die() {
      const L = level0(), g = L.group;
      box(g, 8, 0.3, 10, 0x3a3f47, 0, 0.15, 0, { rough: 0.5 });
      [-1, 1].forEach(s => box(g, 0.5, 0.06, 8.8, C.gold, s * 3.62, 0.33, 0, { metal: 0.35, rough: 0.45 }));
      [-1, 1].forEach(s => box(g, 6.5, 0.06, 0.42, C.dram2, 0, 0.33, s * 4.68));
      box(g, 6.5, 0.09, 1.0, 0x8f9aa6, 0, 0.345, 0);
      let tgt = null;
      const cols = 6, tw = 0.96, td = 0.8;
      for (let r = 0; r < 8; r++) for (let c = 0; c < cols; c++) {
        const z = r < 4 ? -4.05 + r * 0.92 : 1.29 + (r - 4) * 0.92;
        const x = -2.7 + c * 1.08;
        const m = box(g, tw, 0.1, td, 0x4a5a6e, x, 0.35, z);
        box(g, tw * 0.4, 0.02, td * 0.4, 0x5f7187, x - tw * 0.2, 0.41, z - td * 0.18);
        if (r === 6 && c === 2) tgt = m;
      }
      L.pick.push(target(tgt));
      L.labels = [
        { text: 'This compute unit', pos: [tgt.position.x, 0.45, tgt.position.z + 0.3], go: true },
        { text: 'Compute units (repeated)', pos: [-2.7, 0.42, -4.05], side: 'left' },
        { text: 'Shared L2 cache', pos: [2.9, 0.4, 0] },
        { text: 'HBM interface (PHY)', pos: [-3.62, 0.36, 2.6], side: 'left' },
        { text: 'I/O', pos: [2.9, 0.36, 4.68] }
      ];
      L.view = { pos: [8.5, 11, 12], target: [0, 0, 0.6] };
      return L;
    },

    unit() {
      const L = level0(), g = L.group;
      box(g, 8.2, 0.25, 6.4, 0x3a3f47, 0, 0.125, 0, { rough: 0.5 });
      let tgt = null, first = {};
      for (let q = 0; q < 4; q++) {
        const x = -3.05 + q * 2.03;
        const s = box(g, 1.8, 0.12, 0.45, 0x8f9aa6, x, 0.31, -2.75);
        const rf = box(g, 1.8, 0.28, 1.0, C.dram2, x, 0.39, -1.95);
        const tc = box(g, 1.8, 0.34, 0.95, C.teal, x, 0.42, -0.85, { rough: 0.5 });
        const alu = [];
        for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) alu.push(box(g, 0.24, 0.16, 0.3, 0x55606b, x - 0.68 + i * 0.27, 0.33, 0.05 + j * 0.36));
        if (q === 0) first = { s, rf, tc, alu: alu[0] };
        if (q === 2) tgt = tc;
      }
      const l1 = box(g, 7.9, 0.2, 1.55, C.si, 0, 0.35, 2.15);
      L.pick.push(target(tgt));
      L.labels = [
        { text: 'This tensor core', pos: [tgt.position.x, 0.62, tgt.position.z], go: true },
        { text: 'Tensor cores', pos: [first.tc.position.x - 0.7, 0.6, first.tc.position.z], side: 'left' },
        { text: 'Register file', pos: [first.rf.position.x - 0.7, 0.55, first.rf.position.z], side: 'left' },
        { text: 'Schedulers', pos: [3.05 + 0.7, 0.4, -2.75] },
        { text: 'Vector units', pos: [first.alu.position.x - 0.1, 0.42, 0.25], side: 'left' },
        { text: 'L1 cache / shared memory', pos: [3.2, 0.46, 2.15] }
      ];
      L.view = { pos: [6.4, 8.2, 9.4], target: [0, 0, 0] };
      return L;
    },

    transistor() {
      const L = level0(), g = L.group;
      box(g, 6.2, 1.0, 3.0, 0xb4bcc4, 0, -0.5, 0);
      const sd = [-1.95, 1.95].map(x => box(g, 1.4, 1.75, 1.7, 0xd9cfb8, x, 0.875, 0));
      const sheetsY = [0.42, 0.88, 1.34];
      sheetsY.forEach(y => box(g, 2.6, 0.17, 1.05, 0x8a96a2, 0, y, 0, { rough: 0.45 }));
      [-0.62, 0.62].forEach(x => box(g, 0.16, 1.85, 1.62, 0xe9e7e1, x, 0.95, 0, { opacity: 0.55 }));
      const gate = box(g, 1.08, 1.95, 1.55, C.slate, 0, 0.98, 0, { opacity: 0.3, rough: 0.4 });
      box(g, 1.08, 0.32, 1.55, C.slate, 0, 2.11, 0);
      // contacts and first metal layers
      const cs = box(g, 0.55, 0.95, 0.6, C.copper, -1.95, 2.22, 0, { metal: 0.5, rough: 0.35 });
      box(g, 0.55, 0.95, 0.6, C.copper, 1.95, 2.22, 0, { metal: 0.5, rough: 0.35 });
      box(g, 0.4, 0.5, 0.4, C.copper, 0, 2.52, 0, { metal: 0.5, rough: 0.35 });
      [-0.55, 0.55].forEach(z => box(g, 5.2, 0.14, 0.24, C.copper, 0, 2.8, z, { metal: 0.5, rough: 0.35 }));
      [-1.95, 1.95].forEach(x => { box(g, 0.24, 0.14, 2.2, C.copper, x, 3.25, 0, { metal: 0.5, rough: 0.35 }); box(g, 0.16, 0.32, 0.16, C.copper, x, 3.02, 0.55, { metal: 0.5, rough: 0.35 }); });
      // electrons: drift source -> drain through the sheets when the gate is on
      const eMat = new THREE.MeshStandardMaterial({ color: 0x2f8fd8, emissive: 0x1f6fb0, roughness: 0.3 });
      const eGeo = new THREE.SphereGeometry(0.085, 12, 9);
      const es = [];
      for (let i = 0; i < 42; i++) {
        const m = new THREE.Mesh(eGeo, eMat);
        m.userData = { y: sheetsY[i % 3] + (Math.random() - 0.5) * 0.06, z: 0.6 + Math.random() * 0.06, ph: Math.random(), sp: 0.16 + Math.random() * 0.08 };
        g.add(m); es.push(m);
      }
      L.tick = t => {
        gate.material.emissive.setRGB(gateOn ? 0.22 : 0, gateOn ? 0.02 : 0, gateOn ? 0.03 : 0);
        es.forEach((m, i) => {
          const u = m.userData;
          if (gateOn) {
            const p = (u.ph + t * u.sp) % 1;
            // in the S/D blocks they ride on the front face so they stay visible
            const x = -2.45 + p * 4.9;
            m.position.set(x, u.y, Math.abs(x) > 1.25 ? 0.9 : u.z);
          } else {
            // parked in source and drain, jiggling
            const side = i % 2 ? -1 : 1;
            m.position.set(side * (1.95 + (u.ph - 0.5) * 0.9) + Math.sin(t * 2 + i) * 0.03, u.y, 0.9);
          }
        });
      };
      L.labels = [
        { text: 'Gate (wraps all around)', pos: [0, 2.3, 0.78] },
        { text: 'Nanosheet channels', pos: [0.15, 0.42, 0.55] },
        { text: 'Source', pos: [-1.95, 0.4, 0.85], side: 'left' },
        { text: 'Drain', pos: [1.95, 0.4, 0.85] },
        { text: 'Contacts & first metal', pos: [-1.95, 3.32, -1.1], side: 'left' }
      ];
      L.view = { pos: [6.4, 3.9, 10.2], target: [0, 1.3, 0] };
      void sd; void cs;
      return L;
    }
  };

  /* ------------------------------------------------------------ routing + lifecycle */
  function sync() { if (window.AppNav && window.AppNav.syncHash) window.AppNav.syncHash(); }

  function subpath() {
    const L = levels[level];
    const step = window.ComputeSteps ? window.ComputeSteps.current() : 0;
    return APP + '/' + (L ? L.id : '') + (step ? '/step-' + step : '');
  }

  // route: #/system/<app>/<level>[/step-<n>]
  function route(appId, levelId, step) {
    if (!root) render();
    if (appId && !isLive(appId)) appId = LIVE[0];
    if (appId && appId !== APP && STACK[appId]) setApp(appId, true);
    const i = levels.findIndex(l => l.id === levelId);
    if (i >= 0 && i !== level) {
      if (built) { level = i; loadLevel(i); } else level = i;
      renderInfo();
    }
    const n = step ? parseInt(String(step).replace('step-', ''), 10) : 0;
    if (n && window.ComputeSteps) window.ComputeSteps.show(n, true);
    else if (!n && window.ComputeSteps) window.ComputeSteps.reset();
  }

  function show() {
    if (!root) render();
    init3D();
    if (!running) { running = true; requestAnimationFrame(loop); }
    requestAnimationFrame(resize);
  }
  function hide() { running = false; }

  // jump to a level by id and, for 2D levels, to a step/chapter (used by the linked journey)
  function goTo(id, sub) {
    const i = levels.findIndex(l => l.id === id);
    if (i < 0) return;
    const L = levels[i];
    if (L.mode === '2d' && window.System2D && sub != null) window.System2D.select(L.view2d, sub);
    if (transitioning) queued = i; else if (i !== level) go(i);
  }
  window.SystemView = { show, hide, route, subpath, go, goTo, toStep, setApp, app: () => APP, levels: () => levels, levelId: () => levels[level] && levels[level].id };
  // geometry kit for the other applications' levels (js/system-builders-more.js)
  window.StackKit = { C, mat, box, pipe, ball, target, level0, BUILD, gate: () => gateOn };

  // the router may already have shown this view (and built the page) before this runs
  const boot = () => { if (!root) render(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
