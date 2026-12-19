// 2D levels of the System Stack (AI): compute tray (top / front), package (top + section A–A with a
// data-flow playback) and the electron's adventure (HBM cell → TSV → interposer → BEOL → transistor →
// back to HBM). The 3D view stays as a small reference in the corner (js/system-view.js).
(function () {
  'use strict';

  let K, el, tx, arrow, dot, at, ease, clamp;
  function kit() { if (!K) ({ K, el, tx, arrow, dot, at, ease, clamp } = window.ComputeKit); }

  const NS = 'http://www.w3.org/2000/svg';
  const VB = '0 0 900 560';
  const C = { pcb: '#4f6b58', sub: '#3e5a46', si: '#a7aeb5', die: '#2b323b', hbm: '#6c7988', hbm2: '#5e6b7a', cu: '#b87333', diel: '#efe6c8', lowk: '#e8efe9', blue: '#3d7fa6', ret: '#b5543c', teal: '#2f5a6b', e: '#2f8fd8', red: '#e30613', gold: '#c9a227', paper: '#f6f5f0', line: '#c8c5bc' };

  let st = null;   // { kind, ctx, svg, info, tick, t0, raf, sub, playing }

  /* ---------------- helpers ---------------- */
  const R = (p, x, y, w, h, fill, o) => el('rect', Object.assign({ x, y, width: w, height: h, fill: fill || '#fff', stroke: K.ink, 'stroke-width': 1.2 }, o || {}), p);
  const L = (p, x1, y1, x2, y2, col, w, o) => el('line', Object.assign({ x1, y1, x2, y2, stroke: col || K.ink, 'stroke-width': w || 1.4 }, o || {}), p);
  const P = (p, d, col, w, o) => el('path', Object.assign({ d, fill: 'none', stroke: col || K.ink, 'stroke-width': w || 1.4 }, o || {}), p);
  const T = (p, x, y, s, o) => tx(p, x, y, s, o);
  function label(p, x, y, lx, ly, text, o) {
    o = o || {};
    L(p, x, y, lx, ly, K.soft, 0.9);
    el('circle', { cx: x, cy: y, r: 2.6, fill: o.col || K.ink }, p);
    return T(p, lx + (lx >= x ? 4 : -4), ly + 4, text, { size: o.size || 11.5, anchor: lx >= x ? 'start' : 'end', fill: o.col || K.ink, weight: o.weight || 500 });
  }
  function pulse(node) { node.classList.add('s2-go'); return node; }
  function along(pts, u) {
    const segs = []; let tot = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); segs.push(d); tot += d; }
    let k = u * tot;
    for (let i = 0; i < segs.length; i++) { if (k <= segs[i] || i === segs.length - 1) { const f = segs[i] ? Math.min(1, k / segs[i]) : 0; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]; } k -= segs[i]; }
    return pts[pts.length - 1];
  }
  // the hero: a cute electron (round, big eyes, blush, a little '−' on the forehead, waving arms)
  function mascot(p, n) {
    if (window.__eDot) { const d = window.__eDot(p, 4); return { g: d.g, set: (x, y) => d.set(x, y) }; }
    const g = el('g', {}, p);
    const body = el('g', {}, g);
    el('circle', { r: 19, fill: '#4aa3e8', opacity: 0.18 }, body);
    const armL = el('path', { d: 'M-13,3 q-6,-1 -8,-7', stroke: '#2f86c9', 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round' }, body);
    const armR = el('path', { d: 'M13,3 q6,-1 8,-7', stroke: '#2f86c9', 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round' }, body);
    el('circle', { r: 14, fill: '#4aa3e8', stroke: '#1d5f8f', 'stroke-width': 1.4 }, body);
    el('ellipse', { cx: -5, cy: -8, rx: 5.5, ry: 3, fill: '#fff', opacity: 0.45 }, body);
    el('line', { x1: -3, y1: -10.5, x2: 3, y2: -10.5, stroke: '#fff', 'stroke-width': 1.8, 'stroke-linecap': 'round' }, body);
    [-5, 5].forEach(x => {
      el('ellipse', { cx: x, cy: -1, rx: 3.6, ry: 4.3, fill: '#fff' }, body);
      el('circle', { cx: x + 0.6, cy: -0.3, r: 2.1, fill: '#16191d' }, body);
      el('circle', { cx: x + 1.4, cy: -1.4, r: 0.8, fill: '#fff' }, body);
      el('ellipse', { cx: x * 1.85, cy: 5, rx: 2.7, ry: 1.6, fill: '#ff9db0', opacity: 0.9 }, body);
    });
    el('path', { d: 'M-3,5.5 Q0,8.5 3,5.5', stroke: '#16191d', 'stroke-width': 1.4, fill: 'none', 'stroke-linecap': 'round' }, body);
    T(g, 0, 30, n ? `e⁻ #${n}` : 'e⁻', { anchor: 'middle', size: 10.5, weight: 700, fill: '#1d5f8f' });
    let tt = 0;
    return { g, set: (x, y, sc) => {
      tt += 0.12;
      const bob = Math.sin(tt) * 1.5, w = Math.sin(tt * 1.7) * 8;
      armL.setAttribute('transform', `rotate(${w},-13,3)`); armR.setAttribute('transform', `rotate(${-w},13,3)`);
      g.setAttribute('transform', `translate(${x.toFixed(1)},${(y + bob).toFixed(1)}) scale(${((sc || 1) * 1.4).toFixed(2)})`);
    } };
  }
  // an EM wave packet travelling between a conductor and its return path, inside the dielectric
  function wave(p, o) {
    // o: { x0, x1, y (centre line) | vertical: true with y0, y1, x }, amp, speed, field: [y1,y2] for field lines
    const path = el('path', { fill: 'none', stroke: C.red, 'stroke-width': 2, opacity: 0.85 }, p);
    const fields = [];
    const n = 16;
    for (let i = 0; i < n; i++) fields.push(el('line', { stroke: C.red, 'stroke-width': 1.2, opacity: 0, 'marker-end': '' }, p));
    return t => {
      const span = o.vertical ? o.y1 - o.y0 : o.x1 - o.x0;
      const c = ((t * (o.speed || 0.35)) % 1.3 - 0.15) * span;
      const env = s => Math.exp(-(((s - c) / (span * 0.14)) ** 2));
      let d = '';
      for (let s = 0; s <= span; s += 3) {
        const w = (o.amp || 10) * env(s) * Math.sin(s / 7 - t * 10);
        const x = o.vertical ? o.x + w : o.x0 + s, y = o.vertical ? o.y0 + s : o.y + w;
        d += (s ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1);
      }
      path.setAttribute('d', d);
      fields.forEach((f, i) => {
        const s = (i + 0.5) / n * span, a = env(s);
        if (o.vertical) { f.setAttribute('x1', o.fx[0]); f.setAttribute('x2', o.fx[1]); f.setAttribute('y1', o.y0 + s); f.setAttribute('y2', o.y0 + s); }
        else { f.setAttribute('x1', o.x0 + s); f.setAttribute('x2', o.x0 + s); f.setAttribute('y1', o.field[0]); f.setAttribute('y2', o.field[1]); }
        f.setAttribute('opacity', (a * 0.8).toFixed(2));
      });
      return c / span;
    };
  }
  function packets(p, n, col, r) { const a = []; for (let i = 0; i < n; i++) a.push(el('circle', { r: r || 4, fill: col || C.red, cx: -99, cy: -99 }, p)); return a; }
  function runPackets(arr, pts, t, sp, spread) { arr.forEach((d, i) => { const u = (t * (sp || 0.4) + i / arr.length * (spread || 1)) % 1; const [x, y] = along(pts, u); d.setAttribute('cx', x); d.setAttribute('cy', y); }); }
  const hide = arr => arr.forEach(d => { d.setAttribute('cx', -99); d.setAttribute('cy', -99); });

  function fp16(x) {
    let e = Math.floor(Math.log2(x)), m = Math.round((x / 2 ** e - 1) * 1024);
    if (m === 1024) { m = 0; e++; }
    const w = ((e + 15) << 10) | m;
    return { bits: w.toString(2).padStart(16, '0'), hex: '0x' + w.toString(16).toUpperCase().padStart(4, '0') };
  }
  // physics shown in the adventure (computed here)
  const EPS_SIO2 = 3.9;
  const V_FRAC = 1 / Math.sqrt(EPS_SIO2);                 // wave speed / c in SiO2
  const J = 1e10, NCU = 8.5e28, QE = 1.602e-19;           // 1 MA/cm², copper electron density
  const VDRIFT = J / (NCU * QE);                          // m/s
  const RATIO = V_FRAC * 2.998e8 / VDRIFT;               // wave speed / drift speed

  /* ======================= COMPUTE TRAY ======================= */
  // light "drawing" palette shared with the die / SM / tensor core levels
  const N = { ink: '#16191d', mid: '#444a51', soft: '#7d838a', line: '#c8c5bc', faint: '#e2e0da', paper: '#fbfaf7', board: '#f6f4ee',
    panel: '#f3f4f6', steel: '#8d96a0', mem: '#dfe3e7', mem2: '#e9ecef', cache: '#f1ede3', cacheS: '#9c8f6e', cacheT: '#6b5f42',
    sub: '#efece4', subS: '#b3a98c', ip: '#f7f3ea', ipS: '#cdbf9b', cu: '#b87333', cuL: '#f3e3d3', blue: '#3d7fa6', red: '#e30613', redL: '#fdecec' };
  function shadowDefs(svg) {
    if (svg.querySelector('#n2sh')) return;
    const d = el('defs', {}, svg);
    const f = el('filter', { id: 'n2sh', x: '-10%', y: '-10%', width: '120%', height: '130%' }, d);
    el('feDropShadow', { dx: 0, dy: 1.5, stdDeviation: 2.2, 'flood-color': '#16191d', 'flood-opacity': 0.12 }, f);
  }
  const SH = { filter: 'url(#n2sh)' };
  function gpuPkg(g, gx, gy, sz) {
    const k = sz / 120;
    const pk = R(g, gx, gy, sz, sz, '#fff', Object.assign({ stroke: N.ink, 'stroke-width': 1.3, rx: 3 }, SH));
    R(g, gx + 30 * k, gy + 26 * k, 28 * k, 68 * k, N.panel, { stroke: N.steel, 'stroke-width': 0.9 });
    R(g, gx + 62 * k, gy + 26 * k, 28 * k, 68 * k, N.panel, { stroke: N.steel, 'stroke-width': 0.9 });
    for (let q = 0; q < 4; q++) { R(g, gx + 9 * k, gy + 20 * k + q * 21 * k, 17 * k, 16 * k, N.mem, { stroke: N.steel, 'stroke-width': 0.7 }); R(g, gx + 94 * k, gy + 20 * k + q * 21 * k, 17 * k, 16 * k, N.mem, { stroke: N.steel, 'stroke-width': 0.7 }); }
    return pk;
  }
  function trayTop(s) {
    shadowDefs(s);
    T(s, 450, 22, 'REAR — NVLink connectors to the switch trays, power, coolant', { anchor: 'middle', size: 10.5, fill: N.soft, weight: 700 });
    T(s, 450, 548, 'FRONT — network ports and storage (cold aisle)', { anchor: 'middle', size: 10.5, fill: N.soft, weight: 700 });
    R(s, 70, 32, 760, 496, N.paper, Object.assign({ stroke: N.ink, 'stroke-width': 1.6, rx: 4 }, SH));
    // rear strip
    R(s, 110, 40, 250, 24, N.panel, { stroke: N.steel }); T(s, 235, 56, 'NVLink connectors', { anchor: 'middle', size: 10.5, fill: N.mid });
    R(s, 540, 40, 250, 24, N.panel, { stroke: N.steel }); T(s, 665, 56, 'NVLink connectors', { anchor: 'middle', size: 10.5, fill: N.mid });
    R(s, 400, 40, 100, 24, N.cache, { stroke: N.cacheS }); T(s, 450, 56, 'power (busbar)', { anchor: 'middle', size: 10, fill: N.cacheT });
    el('circle', { cx: 380, cy: 52, r: 7, fill: '#fff', stroke: N.blue, 'stroke-width': 2 }, s); el('circle', { cx: 520, cy: 52, r: 7, fill: '#fff', stroke: '#b5543c', 'stroke-width': 2 }, s);
    let target = null;
    [[90, 'Superchip board 1'], [470, 'Superchip board 2']].forEach(([bx, name], b) => {
      R(s, bx, 92, 340, 300, N.board, { stroke: N.steel, rx: 3 });
      T(s, bx + 10, 108, name.toUpperCase(), { size: 9.5, fill: N.soft, weight: 700 });
      [bx + 28, bx + 192].forEach((gx, gi) => {
        const g = el('g', {}, s);
        const pk = gpuPkg(g, gx, 120, 120);
        T(g, gx + 60, 256, 'Blackwell GPU', { anchor: 'middle', size: 10.5, fill: N.mid, weight: 600 });
        if (b === 0 && gi === 1) { target = pulse(pk); g.setAttribute('data-go', '1'); g.style.cursor = 'pointer'; }
      });
      R(s, bx + 125, 285, 90, 80, '#eef1f3', Object.assign({ stroke: N.ink, 'stroke-width': 1.2, rx: 2 }, SH)); T(s, bx + 170, 330, 'Grace CPU', { anchor: 'middle', size: 10.5, fill: N.ink, weight: 600 });
      for (let k = 0; k < 3; k++) { R(s, bx + 85, 285 + k * 28, 30, 22, N.mem, { stroke: N.steel, 'stroke-width': 0.8 }); R(s, bx + 225, 285 + k * 28, 30, 22, N.mem, { stroke: N.steel, 'stroke-width': 0.8 }); }
      T(s, bx + 100, 380, 'LPDDR5X', { anchor: 'middle', size: 9, fill: N.soft }); T(s, bx + 240, 380, 'LPDDR5X', { anchor: 'middle', size: 9, fill: N.soft });
      P(s, `M${bx + 150},285 L${bx + 88},240`, N.blue, 1.6); P(s, `M${bx + 190},285 L${bx + 252},240`, N.blue, 1.6);
      P(s, `M${b ? 520 : 380},59 V80 H${bx + 88} V120 M${bx + 252},80 V120 M${bx + 170},80 V285`, b ? '#b5543c' : N.blue, 1.1, { 'stroke-dasharray': '4 4', opacity: 0.6 });
    });
    T(s, 262, 276, 'NVLink-C2C', { anchor: 'middle', size: 9.5, fill: N.blue, weight: 600 });
    // front strip
    for (let k = 0; k < 4; k++) { R(s, 100 + k * 78, 430, 66, 40, '#fff', { stroke: N.steel, rx: 2 }); T(s, 133 + k * 78, 454, 'NIC', { anchor: 'middle', size: 10, fill: N.mid }); }
    for (let k = 0; k < 2; k++) { R(s, 420 + k * 70, 430, 60, 40, N.panel, { stroke: N.steel, rx: 2 }); T(s, 450 + k * 70, 454, 'DPU', { anchor: 'middle', size: 10, fill: N.mid }); }
    for (let k = 0; k < 4; k++) R(s, 590 + k * 46, 412, 36, 92, '#fff', { stroke: N.steel, rx: 2 });
    T(s, 682, 426, 'E1.S NVMe', { anchor: 'middle', size: 9.5, fill: N.mid });
    R(s, 780, 440, 34, 20, '#fff', { stroke: N.steel }); T(s, 797, 475, 'M.2', { anchor: 'middle', size: 9.5, fill: N.mid });
    T(s, 255, 492, '4 × ConnectX NICs — GPU network', { anchor: 'middle', size: 10.5, fill: N.soft });
    T(s, 485, 492, '2 × BlueField-3', { anchor: 'middle', size: 10.5, fill: N.soft });
    return { target };
  }
  function trayFront(s) {
    shadowDefs(s);
    T(s, 60, 34, 'FRONT PANEL (1U = 44.45 MM TALL)', { size: 10.5, weight: 700, fill: N.soft });
    R(s, 60, 50, 780, 72, N.paper, Object.assign({ stroke: N.ink, 'stroke-width': 1.5, rx: 3 }, SH));
    for (let k = 0; k < 4; k++) R(s, 110 + k * 62, 66, 48, 34, N.mem, { stroke: N.steel });
    T(s, 233, 140, '4 × QSFP cages — ConnectX NICs', { anchor: 'middle', size: 11, fill: N.mid });
    for (let k = 0; k < 2; k++) R(s, 400 + k * 52, 70, 38, 26, N.panel, { stroke: N.steel });
    T(s, 445, 140, '2 × BlueField-3', { anchor: 'middle', size: 11, fill: N.mid });
    for (let k = 0; k < 4; k++) R(s, 590 + k * 46, 56, 36, 60, '#fff', { stroke: N.steel });
    T(s, 682, 140, '4 × E1.S NVMe bays', { anchor: 'middle', size: 11, fill: N.mid });
    R(s, 790, 74, 28, 22, N.mem, { stroke: N.steel }); T(s, 804, 140, 'mgmt', { anchor: 'middle', size: 11, fill: N.mid });
    T(s, 60, 196, 'SECTION THROUGH THE GPU ROW', { size: 10.5, weight: 700, fill: N.soft });
    R(s, 60, 212, 780, 8, N.panel, { stroke: N.steel }); R(s, 60, 360, 780, 8, N.panel, { stroke: N.steel });
    T(s, 848, 220, 'lid', { size: 10.5, fill: N.soft }); T(s, 848, 368, 'floor', { size: 10.5, fill: N.soft });
    R(s, 80, 330, 340, 12, N.board, { stroke: N.steel }); R(s, 480, 330, 340, 12, N.board, { stroke: N.steel });
    let target = null;
    [110, 270, 510, 670].forEach((x, i) => {
      const g = el('g', {}, s);
      R(g, x, 318, 120, 12, N.sub, { stroke: N.subS });
      R(g, x + 10, 306, 100, 12, N.ip, { stroke: N.ipS });
      R(g, x + 14, 290, 20, 16, N.mem, { stroke: N.steel, 'stroke-width': 0.8 }); R(g, x + 38, 290, 44, 16, N.panel, { stroke: N.ink, 'stroke-width': 0.9 }); R(g, x + 86, 290, 20, 16, N.mem, { stroke: N.steel, 'stroke-width': 0.8 });
      R(g, x + 4, 258, 112, 30, N.cuL, Object.assign({ stroke: N.cu, rx: 2 }, SH));
      L(g, x + 30, 258, x + 30, 228, N.blue, 3); L(g, x + 90, 258, x + 90, 228, '#b5543c', 3);
      if (i === 1) { target = pulse(g.children[5]); g.setAttribute('data-go', '1'); g.style.cursor = 'pointer'; }
    });
    label(s, 284, 272, 300, 250, 'cold plate', {});
    label(s, 310, 298, 330, 285, 'HBM + GPU dies', {});
    label(s, 340, 312, 350, 404, 'interposer on package substrate', {});
    label(s, 200, 336, 200, 404, 'board', {});
    L(s, 60, 228, 840, 228, N.blue, 2, { opacity: 0.3 });
    T(s, 450, 440, 'liquid goes in and out through the rear; cold plates sit directly on the CPUs and GPUs', { anchor: 'middle', size: 11.5, fill: N.mid });
    return { target };
  }

  /* ======================= PACKAGE ======================= */
  // geometry shared by the top view and the section (same x positions)
  const G = { hbmL: [262, 330], dieL: [342, 446], dieR: [454, 558], hbmR: [570, 638] };
  function pkgTop(s, bare) {
    shadowDefs(s);
    if (!bare) T(s, 20, 20, 'TOP VIEW', { size: 10.5, weight: 700, fill: N.soft });
    R(s, 220, 26, 460, 236, N.sub, Object.assign({ stroke: N.subS, 'stroke-width': 1.2, rx: 3 }, SH));
    R(s, 250, 42, 400, 204, N.ip, { stroke: N.ipS });
    T(s, 256, 238, 'interposer (CoWoS-L: RDL + silicon bridges)', { size: 9.5, fill: N.cacheT });
    const dl = R(s, G.dieL[0], 66, G.dieL[1] - G.dieL[0], 156, N.paper, Object.assign({ stroke: N.ink, 'stroke-width': 1.4 }, SH));
    const dr = R(s, G.dieR[0], 66, G.dieR[1] - G.dieR[0], 156, N.paper, Object.assign({ stroke: N.ink, 'stroke-width': 1.4 }, SH));
    [G.dieL, G.dieR].forEach(([a, b]) => { for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) R(s, a + 10 + c * 22, 78 + r * 22, 18, 16, N.panel, { stroke: '#c3c9cf', 'stroke-width': 0.6 }); });
    T(s, 394, 236 - 6, 'compute die 1', { anchor: 'middle', size: 10, fill: N.ink, weight: 600 }); T(s, 506, 236 - 6, 'compute die 2', { anchor: 'middle', size: 10, fill: N.ink, weight: 600 });
    const hbm = [];
    [G.hbmL, G.hbmR].forEach(([a, b]) => { for (let k = 0; k < 4; k++) hbm.push(R(s, a, 66 + k * 40, b - a, 34, N.mem, { stroke: N.steel })); });
    T(s, 296, 60, 'HBM ×4', { anchor: 'middle', size: 10, fill: N.mid, weight: 600 }); T(s, 604, 60, 'HBM ×4', { anchor: 'middle', size: 10, fill: N.mid, weight: 600 });
    [[444, 456], [328, 344], [556, 572]].forEach(([a, b]) => R(s, a - 4, 78, b - a + 8, 132, 'none', { stroke: '#c9a227', 'stroke-dasharray': '4 3', 'stroke-width': 1.3 }));
    L(s, 230, 125, 670, 125, N.red, 1, { 'stroke-dasharray': '8 4 2 4' });
    T(s, 226, 129, 'A', { anchor: 'end', size: 12, weight: 700, fill: N.red }); T(s, 674, 129, 'A', { size: 12, weight: 700, fill: N.red });
    return { dl, dr, hbm };
  }
  function pkgSection(s, bare) {
    shadowDefs(s);
    if (!bare) T(s, 20, 300, 'SECTION A–A (FRONT)', { size: 10.5, weight: 700, fill: N.soft });
    for (let x = 236; x <= 664; x += 18) el('circle', { cx: x, cy: 528, r: 7, fill: '#e6e9ec', stroke: N.steel }, s);
    R(s, 220, 478, 460, 42, N.sub, { stroke: N.subS }); for (let k = 0; k < 4; k++) L(s, 220, 486 + k * 8, 680, 486 + k * 8, '#d8d0b8', 0.8);
    for (let x = 258; x <= 642; x += 14) el('circle', { cx: x, cy: 472, r: 4.5, fill: '#e6e9ec', stroke: N.steel }, s);
    R(s, 250, 430, 400, 38, N.ip, { stroke: N.ipS }); for (let k = 0; k < 4; k++) L(s, 250, 436 + k * 7, 650, 436 + k * 7, '#e3d8bd', 0.7);
    [[440, 460], [326, 346], [554, 574]].forEach(([a, b]) => R(s, a - 10, 432, b - a + 20, 14, '#e6e9ec', { stroke: N.steel }));
    for (let x = 262; x <= 640; x += 26) L(s, x, 446, x, 468, N.cu, 1.4);
    for (let x = 264; x <= 636; x += 8) el('circle', { cx: x, cy: 426, r: 2.4, fill: '#c3c9cf' }, s);
    [G.dieL, G.dieR].forEach(([a, b]) => { R(s, a, 346, b - a, 62, N.panel, Object.assign({ stroke: N.ink, 'stroke-width': 1.2 }, SH)); R(s, a, 408, b - a, 14, N.cuL, { stroke: N.cu, 'stroke-width': 0.9 }); });
    [G.hbmL, G.hbmR].forEach(([a, b]) => {
      R(s, a, 408, b - a, 14, '#cfd5db', { stroke: N.steel });
      for (let k = 0; k < 8; k++) R(s, a, 336 + k * 9, b - a, 8, k % 2 ? N.mem : N.mem2, { stroke: N.steel, 'stroke-width': 0.6 });
      for (let x = a + 10; x < b; x += 16) L(s, x, 336, x, 420, N.cu, 1.2);
    });
    if (bare) return;
    label(s, 394, 360, 394, 316, 'compute die (silicon on top)', { size: 10.5 });
    label(s, 470, 415, 720, 398, 'BEOL faces down (flip-chip)', { size: 10.5 });
    label(s, 296, 350, 160, 330, 'HBM: 8 DRAM dies', { size: 10.5 });
    label(s, 296, 415, 160, 380, 'base (logic) die', { size: 10.5 });
    label(s, 284, 400, 160, 352, 'TSVs', { size: 10.5 });
    label(s, 300, 426, 160, 420, 'micro-bumps', { size: 10.5 });
    label(s, 336, 439, 160, 446, 'silicon bridge', { size: 10.5 });
    label(s, 620, 452, 720, 446, 'RDL interposer', { size: 10.5 });
    label(s, 610, 472, 720, 476, 'C4 bumps', { size: 10.5 });
    label(s, 640, 500, 720, 504, 'package substrate', { size: 10.5 });
    label(s, 664, 528, 720, 532, 'solder balls (BGA)', { size: 10.5 });
  }
  // data-flow steps over both views
  const FLOW = [
    { name: 'Input arrives', text: 'Tokens and activations arrive from the Grace CPU over NVLink-C2C: in through the solder balls, the substrate, a C4 bump and the interposer into compute die 1.',
      top: [[150, 150], [230, 150], [342, 150], [390, 150]], sec: [[400, 548], [400, 528], [400, 500], [400, 472], [400, 450], [400, 426], [400, 410]] },
    { name: 'Ask HBM for weights', text: 'Die 1 sends a read request to its HBM stacks through the silicon bridge at the die edge.',
      top: [[360, 150], [330, 150], [300, 150]], sec: [[360, 412], [352, 426], [336, 438], [320, 426], [300, 414]] },
    { name: 'Weights stream back', text: 'Inside HBM the data leaves a DRAM die, drops down the TSVs to the base die, and crosses the bridge back — 1,024 data bits per stack at once.',
      top: [[300, 150], [330, 150], [360, 150]], sec: [[290, 344], [290, 380], [290, 414], [310, 426], [336, 438], [352, 426], [366, 412]], many: true },
    { name: 'Compute (and die-to-die)', text: 'The tensor cores multiply and add. The two compute dies share work over the 10 TB/s NV-HBI link through the bridge between them.',
      top: [[420, 150], [450, 150], [480, 150]], sec: [[430, 412], [446, 426], [450, 438], [454, 426], [470, 412]], compute: true },
    { name: 'Write results to HBM', text: 'Intermediate results (for example the attention keys and values) are written back into HBM the same way, in reverse.',
      top: [[366, 150], [330, 150], [300, 150]], sec: [[366, 412], [352, 426], [336, 438], [310, 426], [290, 414], [290, 380], [290, 344]], many: true },
    { name: 'Output leaves', text: 'Finished values leave through the interposer, substrate and balls toward the NVLink connectors at the rear of the tray — to the other GPUs or back to the CPU.',
      top: [[506, 150], [600, 150], [670, 150], [760, 150]], sec: [[506, 410], [506, 426], [506, 450], [506, 472], [506, 500], [506, 528], [506, 548]] }
  ];

  /* ======================= ELECTRON'S ADVENTURE ======================= */
  const W = 0.75, X = 1.25, C0 = 0.5, PRODUCT = fp16(W * X), RESULT = W * X + C0;
  const CH = [
    {
      id: 'cell', cycle: 7, beats: [[0, 'Stored: the capacitor holds a 1 — waiting to be read'], [0.2, 'The wordline opens the access transistor'], [0.3, 'Charge sharing: an electron flows in from the bitline'], [0.5, 'The bitline rises by a tiny δ — that is the signal']], sec: [[296, 346], [296, 350]], top: [[296, 112]], ref: 'package', name: 'A DRAM cell',
      text: 'Our bit, a 1, is stored as charge on a tiny capacitor in an HBM DRAM die. When the wordline opens the access transistor, electrons hop in from the bitline — the cell shares its charge and the bitline voltage rises by a small δ. That disturbance, not the electron, is the message.',
      draw(s) {
        R(s, 60, 360, 780, 170, '#f1f2f4', { stroke: N.steel }); T(s, 820, 520, 'silicon (DRAM die)', { anchor: 'end', size: 11, fill: K.mid });
        R(s, 300, 360, 90, 28, '#dbe7f1', { stroke: '#9fbcd3' }); R(s, 470, 360, 90, 28, '#dbe7f1', { stroke: '#9fbcd3' });
        R(s, 380, 336, 100, 22, '#f6f5f0'); const gate = R(s, 380, 296, 100, 40, '#e9ecef', { stroke: N.ink });
        T(s, 430, 320, 'wordline (gate)', { anchor: 'middle', size: 10.5, fill: N.ink, weight: 600 });
        const ch = R(s, 392, 360, 76, 7, '#7fa9c9', { stroke: 'none', opacity: 0 });
        // bitline contact + bitline
        R(s, 330, 150, 30, 210, N.cuL, { stroke: N.cu }); R(s, 80, 120, 290, 30, N.cuL, { stroke: N.cu }); T(s, 90, 112, 'bitline', { size: 11, weight: 600 });
        // capacitor (tall cylinder)
        R(s, 500, 90, 44, 270, '#fff', { stroke: K.ink }); R(s, 494, 84, 56, 282, 'none', { stroke: '#8f9aa6', 'stroke-width': 3 });
        T(s, 560, 100, 'storage capacitor', { size: 11, weight: 600 });
        const charges = []; for (let k = 0; k < 9; k++) charges.push(T(s, 522, 120 + k * 26, '+', { anchor: 'middle', size: 14, fill: C.red, weight: 700 }));
        const zz = T(s, 600, 220, 'z z z', { size: 14, fill: K.soft, italic: true });
        const m = mascot(s, 1);
        const path = [[180, 135], [345, 135], [345, 350], [430, 364], [515, 350], [522, 300]];
        const wv = wave(s, { x0: 80, x1: 370, y: 135, amp: 9, speed: 0.5, field: [100, 112] });
        const dl = T(s, 90, 200, '', { size: 12, mono: true, fill: C.red });
        return t => {
          const k = (t % 7) / 7, open = k > 0.2;
          gate.setAttribute('fill', open ? '#fbd5d5' : '#e9ecef'); ch.setAttribute('opacity', open ? 1 : 0);
          zz.setAttribute('opacity', open ? 0 : 1);
          const u = clamp((k - 0.22) / 0.45, 0, 1);
          const [x, y] = along(path, u); m.set(x, y);
          charges.forEach((c, i) => c.setAttribute('opacity', i < 9 - Math.round(u * 4) ? 1 : 0.15));
          if (k > 0.5) { wv(t); dl.textContent = 'bitline: VDD/2 → VDD/2 + δ'; } else dl.textContent = '';
        };
      }
    },
    {
      id: 'sense', cycle: 6, beats: [[0, 'The tiny δ travels along the bitline to the sense amplifier'], [0.45, 'The sense amplifier latches: it amplifies δ into a full-size 1'], [0.7, 'The full 1 leaves on the data line toward the TSVs']], sec: [[296, 350], [300, 356]], top: [[300, 112]], ref: 'package', name: 'The sense amplifier',
      text: 'The small δ travels along the bitline as a wave and reaches the sense amplifier — two cross-coupled inverters. Electrons are pulled through one of its n-transistors, the latch tips over, and the tiny δ becomes a full-size 1 on the data line toward the TSVs.',
      draw(s) {
        L(s, 80, 160, 500, 160, C.cu, 8); L(s, 80, 380, 500, 380, C.cu, 8);
        T(s, 80, 146, 'bitline', { size: 11, weight: 600 }); T(s, 80, 404, 'reference bitline', { size: 11, weight: 600 });
        R(s, 500, 120, 220, 300, '#fff'); T(s, 610, 110, 'sense amplifier', { anchor: 'middle', size: 12, weight: 700 });
        const n1 = R(s, 530, 300, 70, 44); T(s, 565, 327, 'N1', { anchor: 'middle', size: 12, weight: 700 });
        const p2 = R(s, 620, 190, 70, 44); T(s, 655, 217, 'P2', { anchor: 'middle', size: 12, weight: 700 });
        R(s, 530, 190, 70, 44); T(s, 565, 217, 'P1', { anchor: 'middle', size: 12, weight: 700 });
        R(s, 620, 300, 70, 44); T(s, 655, 327, 'N2', { anchor: 'middle', size: 12, weight: 700 });
        P(s, 'M720,270 H840', C.cu, 6); T(s, 760, 258, 'data line → TSV', { size: 11, weight: 600 });
        const wv = wave(s, { x0: 80, x1: 500, y: 160, amp: 10, speed: 0.45, field: [176, 230] });
        const bl = T(s, 90, 260, '', { mono: true, size: 13 }), rf = T(s, 90, 300, '', { mono: true, size: 13 });
        const m = mascot(s, 2);
        const out = wave(s, { x0: 720, x1: 840, y: 270, amp: 8, speed: 0.8, field: [282, 300] });
        return t => {
          const k = (t % 6) / 6;
          if (k < 0.45) wv(t);
          const latched = k > 0.5;
          [n1, p2].forEach(r => { r.setAttribute('fill', latched ? N.redL : '#fff'); r.setAttribute('stroke', latched ? C.red : K.ink); });
          bl.textContent = `bitline   ${latched ? 'VDD  (1)' : 'VDD/2 + δ'}`; rf.textContent = `reference ${latched ? '0' : 'VDD/2'}`;
          const u = clamp((k - 0.45) / 0.3, 0, 1); m.set(565, 280 + u * 60, 0.9);
          if (k > 0.7) out(t);
        };
      }
    },
    {
      id: 'tsv', cycle: 3.25, beats: [[0, 'Down a TSV: the bit drops through the DRAM dies to the base die']], sec: [[290, 356], [290, 414]], top: [[290, 112]], ref: 'package', name: 'Down the TSV',
      text: 'Through-silicon vias are copper columns through every DRAM die, each wrapped in a thin oxide liner. The signal rides down as a wave in that dielectric, hopping die to die through micro-bumps, until it reaches the base die at the bottom of the stack.',
      draw(s) {
        for (let k = 0; k < 5; k++) { const y = 60 + k * 86; R(s, 200, y, 500, 60, k === 4 ? '#cfd5db' : k % 2 ? N.mem : N.mem2, { stroke: N.steel }); T(s, 190, y + 36, k === 4 ? 'base die' : `DRAM die ${8 - k}`, { anchor: 'end', size: 11, weight: 600 }); }
        T(s, 190, 40, '(top dies above, not shown)', { anchor: 'end', size: 10.5, fill: K.soft });
        [330, 450, 570].forEach(x => {
          for (let k = 0; k < 5; k++) { const y = 60 + k * 86; R(s, x - 12, y, 24, 60, '#fbfaf7', { stroke: N.steel, 'stroke-width': 0.6 }); R(s, x - 7, y, 14, 60, N.cuL, { stroke: N.cu }); if (k < 4) { el('circle', { cx: x, cy: y + 73, r: 9, fill: '#e6e9ec', stroke: N.steel }, s); } }
        });
        label(s, 462, 100, 760, 90, 'copper TSV', {}); label(s, 440, 110, 760, 120, 'oxide liner (dielectric)', {}); label(s, 450, 133, 760, 150, 'micro-bump', {});
        const wv = wave(s, { vertical: true, y0: 60, y1: 470, x: 450, amp: 9, speed: 0.4, fx: [438, 444] });
        const m = mascot(s, 3);
        const note = T(s, 712, 300, '', { size: 11.5, fill: K.mid });
        T(s, 712, 318, 'the wave carries the bit', { size: 11.5, fill: C.red });
        return t => { const c = wv(t); m.set(450 + Math.sin(t * 9) * 2, 270, 0.85); note.textContent = 'electron #3 stays put;'; void c; };
      }
    },
    {
      id: 'interposer', cycle: 2.9, beats: [[0, 'Across the interposer: the bit travels as a wave in the dielectric between wire and ground'], [0.5, 'Side by side with many other bits through the silicon bridge — 1,024 per HBM3E stack']], sec: [[290, 414], [310, 426], [336, 438], [352, 426]], top: [[300, 112], [345, 112]], ref: 'package', name: 'Across the interposer',
      text: 'A driver in the base die pushes the bit through a micro-bump onto a wire in the silicon bridge. Between that wire and the ground below it is dielectric — that is where the energy travels, as an electromagnetic wave. Our bit is not alone: each HBM3E stack sends 1,024 data bits across at once. The electrons in the copper barely move.',
      draw(s) {
        R(s, 40, 60, 150, 120, '#cfd5db', Object.assign({ stroke: N.ink }, SH)); T(s, 115, 52, 'HBM base die', { anchor: 'middle', size: 11, weight: 600 });
        R(s, 710, 60, 150, 120, N.panel, Object.assign({ stroke: N.ink }, SH)); T(s, 785, 52, 'compute die', { anchor: 'middle', size: 11, weight: 600 });
        el('circle', { cx: 150, cy: 196, r: 11, fill: '#e6e9ec', stroke: N.steel }, s); el('circle', { cx: 750, cy: 196, r: 11, fill: '#e6e9ec', stroke: N.steel }, s);
        T(s, 168, 200, 'micro-bump', { size: 10.5, fill: K.mid });
        R(s, 40, 216, 820, 150, N.ip, { stroke: N.ipS }); T(s, 52, 356, 'dielectric', { size: 11, fill: K.mid });
        L(s, 150, 207, 150, 232, C.cu, 7); L(s, 750, 207, 750, 232, C.cu, 7);
        L(s, 150, 232, 750, 232, C.cu, 8); T(s, 450, 226, 'signal wire (in the silicon bridge)', { anchor: 'middle', size: 11, weight: 600 });
        L(s, 40, 360, 860, 360, C.cu, 10); T(s, 450, 382, 'ground (return path)', { anchor: 'middle', size: 11, weight: 600 });
        const wv = wave(s, { x0: 150, x1: 750, y: 296, amp: 22, speed: 0.35, field: [240, 352] });
        const m = mascot(s, 4);
        // the wide road, seen from above
        T(s, 40, 414, 'seen from above: many lanes side by side', { size: 11, weight: 600 });
        const pk = [];
        for (let i = 0; i < 10; i++) { const y = 424 + i * 9; L(s, 150, y, 750, y, C.cu, 2); pk.push(el('circle', { r: 3, fill: C.red }, s)); }
        T(s, 760, 470, 'drawn: 10', { size: 10.5, fill: K.soft }); T(s, 760, 484, 'real: 1,024 per stack', { size: 10.5, fill: C.red });
        T(s, 450, 535, `wave in SiO₂ (εr ≈ ${EPS_SIO2}): v ≈ ${V_FRAC.toFixed(2)} c   ·   electron drift at 1 MA/cm²: ≈ ${VDRIFT.toFixed(2)} m/s`, { anchor: 'middle', mono: true, size: 11.5, fill: C.red });
        return t => { wv(t); m.set(420 + Math.sin(t * 0.6) * 3, 232, 0.75); pk.forEach((d, i) => { const u = (t * 0.45 + (i % 4) * 0.03) % 1; d.setAttribute('cx', 150 + u * 600); d.setAttribute('cy', 424 + i * 9); }); };
      }
    },
    {
      id: 'phy', cycle: 6, beats: [[0, 'The bits arrive at the compute die’s HBM PHY on the DQ pins, with a read strobe (RDQS)'], [0.25, 'Receivers decide 0 or 1 from each incoming voltage'], [0.45, 'The strobe, delayed to the middle of each bit, clocks the bits into flip-flops'], [0.72, 'A FIFO hands the bits over to the chip’s own clock — then on toward the cores']], sec: [[352, 426], [360, 418], [366, 416]], top: [[345, 112], [352, 112]], ref: 'die', name: 'The HBM PHY',
      text: 'On the compute die, the HBM PHY catches the incoming bits. The memory sends a read strobe (RDQS) together with the data (DQ). Receivers turn each voltage into a 0 or 1; the strobe, delayed so its edges sit in the middle of each bit, clocks them into flip-flops; and a FIFO passes them from the strobe’s timing to the chip’s own clock, toward the memory controller, caches and cores.',
      draw(s) {
        const blk = (x, y, w, h, n) => { const r = R(s, x, y, w, h, '#fff'); T(s, x + w / 2, y + h / 2 + 4, n, { anchor: 'middle', size: 11.5, weight: 600 }); return r; };
        el('circle', { cx: 50, cy: 110, r: 11, fill: '#e6e9ec', stroke: N.steel }, s); T(s, 50, 140, 'DQ', { anchor: 'middle', size: 11, weight: 700 });
        el('circle', { cx: 50, cy: 200, r: 11, fill: '#e6e9ec', stroke: N.steel }, s); T(s, 50, 230, 'RDQS', { anchor: 'middle', size: 11, weight: 700 });
        el('path', { d: 'M110,88 L110,132 L150,110 Z', fill: '#fff', stroke: K.ink, 'stroke-width': 1.4 }, s); T(s, 130, 80, 'receiver', { anchor: 'middle', size: 11 });
        T(s, 98, 150, 'vs Vref', { size: 10, fill: K.soft });
        L(s, 61, 110, 110, 110); L(s, 61, 200, 200, 200);
        const dly = blk(200, 180, 90, 40, 'delay ¼ bit');
        const ff = blk(330, 80, 110, 60, 'flip-flops');
        L(s, 150, 110, 330, 110); P(s, 'M290,200 H385 V140', K.ink, 1.4);
        const fifo = []; for (let k = 0; k < 4; k++) fifo.push(R(s, 490 + k * 34, 85, 30, 50, '#fff'));
        T(s, 556, 76, 'FIFO', { anchor: 'middle', size: 11.5, weight: 600 }); L(s, 440, 110, 490, 110);
        arrow(s, 628, 110, 700, 110, K.mid, 1.4);
        R(s, 700, 80, 180, 60, N.panel, Object.assign({ stroke: N.ink }, SH)); T(s, 790, 106, 'controller → L2', { anchor: 'middle', size: 11, fill: N.ink }); T(s, 790, 122, '→ tensor cores', { anchor: 'middle', size: 11, fill: N.ink });
        // waveforms
        const bits = '0111010011';
        const X0 = 120, BW = 64, y0 = 300;
        T(s, 40, y0 + 4, 'DQ', { size: 11, weight: 700 }); T(s, 40, y0 + 74, 'RDQS', { size: 11, weight: 700 }); T(s, 40, y0 + 144, 'delayed', { size: 11, weight: 700 });
        let d = `M${X0},${y0 + (bits[0] === '1' ? -16 : 16)}`;
        bits.split('').forEach((b, i) => { const y = y0 + (b === '1' ? -16 : 16); d += ` L${X0 + i * BW + 6},${y} L${X0 + (i + 1) * BW},${y}`; });
        P(s, d, K.ink, 2);
        let q = `M${X0},${y0 + 86}`, qd = `M${X0},${y0 + 156}`;
        for (let i = 0; i < bits.length; i++) { const hi = i % 2 === 0; q += ` V${y0 + (hi ? 56 : 86)} H${X0 + (i + 1) * BW}`; }
        for (let i = 0; i <= bits.length; i++) { const x = X0 + i * BW + BW / 2, hi = i % 2 === 0; qd += ` H${Math.min(x, X0 + bits.length * BW)} V${y0 + (hi ? 126 : 156)}`; }
        P(s, q, C.teal, 2); P(s, qd, C.red, 2);
        T(s, 760, y0 + 200, 'sampled on both edges (double data rate)', { anchor: 'end', size: 11, fill: K.mid });
        const marks = bits.split('').map((b, i) => { const x = X0 + i * BW + BW / 2; const ln = L(s, x, y0 - 30, x, y0 + 160, C.red, 1, { 'stroke-dasharray': '3 3', opacity: 0 }); const v = T(s, x, y0 - 36, b, { anchor: 'middle', mono: true, size: 14, weight: 700, fill: C.red }); v.setAttribute('opacity', 0); return { ln, v }; });
        const m = mascot(s, 5);
        return t => {
          const k = (t % 6) / 6;
          const n = Math.floor(clamp((k - 0.4) / 0.4, 0, 1) * bits.length);
          marks.forEach((mk, i) => { mk.ln.setAttribute('opacity', i < n ? 0.9 : 0); mk.v.setAttribute('opacity', i < n ? 1 : 0); });
          [ff].forEach(r => { r.setAttribute('stroke', k > 0.45 && k < 0.72 ? C.red : K.ink); });
          dly.setAttribute('stroke', k > 0.4 && k < 0.5 ? C.red : K.ink);
          fifo.forEach((r, i) => r.setAttribute('fill', k > 0.72 && ((t * 2 + i * 0.25) % 1) < 0.5 ? N.redL : '#fff'));
          const u = clamp(k / 0.45, 0, 1);
          m.set(u < 0.5 ? 61 + u * 2 * 70 : 131 + (u - 0.5) * 2 * 240, 110, 0.75);
        };
      }
    },
    {
      id: 'beol', cycle: 6.25, beats: [[0, 'Into the compute die: down from the micro-bump through the metal layers'], [0.42, 'A repeater refreshes the signal on a long, thin wire'], [0.8, 'Bottom metal reached — just above the transistors']], sec: [[352, 426], [366, 416], [372, 410]], top: [[350, 112], [372, 112]], ref: 'die', name: 'Down the BEOL',
      text: 'Into the compute die. (Drawn upright here; in the package the die is flipped and this wiring faces down.) The signal drops from the bump through thick top-metal layers into ever thinner ones, via by via. Thin wires have more resistance, so long runs need repeaters — small inverters that refresh the signal.',
      draw(s) {
        el('circle', { cx: 450, cy: 46, r: 18, fill: '#e6e9ec', stroke: N.steel }, s); T(s, 478, 50, 'micro-bump', { size: 11 });
        R(s, 60, 70, 780, 400, '#f5f8f6', { stroke: N.steel }); T(s, 70, 88, 'low-k dielectric between all wires', { size: 11, fill: K.mid });
        const layers = 9, ys = [], th = [];
        for (let k = 0; k < layers; k++) { const y = 100 + k * 40; ys.push(y); const h = 16 - k * 1.4; th.push(h); for (let x = 70; x < 830; x += 60 - k * 4) R(s, x, y, 30 - k * 2, h, N.cuL, { stroke: N.cu }); T(s, 846, y + h, `M${layers - k}`, { size: 10, fill: K.soft }); }
        R(s, 60, 470, 780, 70, '#f1f2f4', { stroke: N.steel }); T(s, 70, 530, 'silicon with transistors', { size: 11, fill: K.mid });
        const xs = [450, 450, 420, 420, 390, 390, 360, 360, 340];
        const pts = [[450, 64]]; ys.forEach((y, k) => { pts.push([xs[k], y + th[k] / 2]); if (k < layers - 1) pts.push([xs[k + 1], y + th[k] / 2]); });
        pts.push([340, 486]);
        P(s, pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(' '), C.red, 2, { opacity: 0.35 });
        // a repeater halfway
        R(s, 470, 236, 60, 34, '#fff'); el('path', { d: 'M482,242 L482,264 L504,253 Z', fill: 'none', stroke: K.ink }, s); el('circle', { cx: 508, cy: 253, r: 3, fill: 'none', stroke: K.ink }, s);
        T(s, 540, 258, 'repeater', { size: 11 });
        const m = mascot(s, 5);
        const pk = packets(s, 3, C.red, 5);
        return t => { const u = (t * 0.16) % 1; const [x, y] = along(pts, u); m.set(x + 26, y, 0.7); runPackets(pk, pts, t, 0.16, 0.12); };
      }
    },
    {
      id: 'gate', cycle: 6, beats: [[0, 'The signal arrives at a transistor gate'], [0.35, 'Gate charged: a channel forms and electrons flow from source to drain']], sec: [[374, 408], [380, 406]], top: [[380, 112]], ref: 'transistor', name: 'Into a transistor',
      text: 'The signal arrives at a gate. Charging the gate pulls electrons into the channel under it and the transistor turns on: electrons flow from source to drain. This transistor sits in a NAND gate, in an adder, in a tensor core.',
      draw(s) {
        R(s, 60, 330, 780, 200, '#f1f2f4', { stroke: N.steel });
        R(s, 140, 330, 200, 60, '#dbe7f1', { stroke: '#9fbcd3' }); R(s, 560, 330, 200, 60, '#dbe7f1', { stroke: '#9fbcd3' });
        T(s, 240, 420, 'source', { anchor: 'middle', size: 11.5, weight: 600 }); T(s, 660, 420, 'drain', { anchor: 'middle', size: 11.5, weight: 600 });
        R(s, 330, 318, 240, 12, '#f6f5f0'); const gate = R(s, 330, 250, 240, 68, '#e9ecef', { stroke: N.ink });
        T(s, 450, 290, 'gate', { anchor: 'middle', size: 12, fill: N.ink, weight: 700 });
        R(s, 430, 120, 40, 130, N.cuL, { stroke: N.cu }); T(s, 480, 140, 'contact (from M1)', { size: 11 });
        const ch = R(s, 340, 330, 220, 10, '#7fa9c9', { stroke: 'none', opacity: 0 });
        const wv = wave(s, { vertical: true, y0: 70, y1: 250, x: 450, amp: 8, speed: 0.6, fx: [420, 424] });
        const es = packets(s, 18, C.e, 4.5);
        const m = mascot(s, 6);
        // NAND inset
        R(s, 640, 60, 200, 150, '#fff'); T(s, 650, 80, 'where: one NAND gate', { size: 11, weight: 600 });
        [[680, 110, 'pA'], [760, 110, 'pB'], [720, 150, 'nA'], [720, 186, 'nB']].forEach(([x, y, n]) => { const r = R(s, x - 22, y - 13, 44, 26); T(s, x, y + 4, n, { anchor: 'middle', size: 10.5 }); if (n === 'nA') r.setAttribute('stroke', C.red); });
        return t => {
          const k = (t % 6) / 6, on = k > 0.35;
          if (k < 0.4) wv(t);
          gate.setAttribute('fill', on ? '#fbd5d5' : '#e9ecef'); ch.setAttribute('opacity', on ? 1 : 0);
          es.forEach((d, i) => { if (on) { const u = (t * 0.25 + i / es.length) % 1; d.setAttribute('cx', 180 + u * 540); d.setAttribute('cy', u < 0.3 || u > 0.7 ? 350 + (i % 3) * 10 : 335); } else { d.setAttribute('cx', (i % 2 ? 160 : 580) + (i * 23) % 160); d.setAttribute('cy', 345 + (i * 7) % 35); } });
          m.set(on ? 340 + ((t * 0.25) % 1) * 220 : 450, on ? 335 : 300, 0.8);
        };
      }
    },
    {
      id: 'compute', cycle: 3.6, beats: [[0, 'Gates wired as multipliers and adders compute 1.25 × 0.75 + 0.5'], [0.5, 'The result is a new pattern of charged and discharged nodes']], sec: [[380, 404], [400, 400]], top: [[394, 112], [400, 112]], ref: 'transistor', name: 'Switches compute',
      text: `Many such switches, wired as adders and multipliers, compute ${X} × ${W} = ${W * X} and add it to ${C0}: ${RESULT}. The answer is again a pattern of bits — each one a node that is either charged (1) or discharged (0).`,
      draw(s) {
        T(s, 450, 60, `${X} × ${W} + ${C0} = ${RESULT}`, { anchor: 'middle', serif: true, weight: 700, size: 22 });
        const names = ['FP16 multiplier', 'exponent adder', 'fraction shift-and-add', 'accumulator'];
        const bx = names.map((n, i) => { const r = R(s, 80 + i * 195, 110, 170, 70); T(s, 165 + i * 195, 150, n, { anchor: 'middle', size: 12, weight: 600 }); return r; });
        T(s, 450, 236, `product ${W * X} = FP16 ${PRODUCT.hex}`, { anchor: 'middle', mono: true, size: 14 });
        const bits = PRODUCT.bits.split('').map((b, i) => { const r = R(s, 210 + i * 30, 270, 26, 34); T(s, 223 + i * 30, 293, b, { anchor: 'middle', mono: true, size: 15, weight: 700 }); return { r, b }; });
        T(s, 450, 350, '1 = node charged · 0 = node discharged', { anchor: 'middle', size: 12, fill: K.mid });
        const grid = []; for (let i = 0; i < 48; i++) grid.push(R(s, 160 + (i % 16) * 36, 380 + Math.floor(i / 16) * 36, 28, 28, '#fff', { stroke: K.line }));
        T(s, 450, 506, 'each square: a logic gate switching', { anchor: 'middle', size: 11, fill: K.soft });
        return t => {
          bx.forEach((r, i) => { const on = Math.floor(t / 0.9) % 4 === i; r.setAttribute('fill', on ? N.redL : '#fff'); r.setAttribute('stroke', on ? C.red : K.ink); });
          bits.forEach((b, i) => b.r.setAttribute('fill', t * 6 > i ? (b.b === '1' ? N.redL : '#fff') : C.paper));
          grid.forEach((g, i) => g.setAttribute('fill', ((t * 3 + i * 0.37) % 1) < 0.3 ? '#7fa9c9' : '#fff'));
        };
      }
    },
    {
      id: 'return', cycle: 5.5, beats: [[0, 'The result climbs back: up the BEOL, across the bridge, up a TSV']], sec: [[400, 410], [366, 416], [352, 426], [336, 438], [310, 426], [290, 414], [290, 356]], top: [[394, 112], [336, 112], [300, 112]], ref: 'package', name: 'The result climbs back',
      text: 'The result bits now travel the same road in reverse: up the BEOL, out through a micro-bump, across the bridge as a wave in the dielectric, into the HBM base die and up a TSV. Different electrons, same relay.',
      draw(s) {
        R(s, 520, 300, 300, 60, N.panel, Object.assign({ stroke: N.ink }, SH)); R(s, 520, 360, 300, 18, N.cuL, { stroke: N.cu }); T(s, 670, 336, 'compute die', { anchor: 'middle', size: 11, fill: N.ink, weight: 600 });
        R(s, 80, 210, 200, 150, N.mem, Object.assign({ stroke: N.ink }, SH)); R(s, 80, 360, 200, 18, '#cfd5db', { stroke: N.steel });
        for (let k = 1; k < 8; k++) L(s, 80, 210 + k * 18.75, 280, 210 + k * 18.75, N.steel, 0.7);
        T(s, 290, 300, '8 DRAM dies', { size: 10.5, fill: N.soft }); T(s, 290, 373, 'base die', { size: 10.5, fill: N.soft });
        T(s, 670, 292, 'BEOL faces down', { anchor: 'middle', size: 10.5, fill: N.soft }); T(s, 236, 250, 'TSV', { size: 10.5, fill: N.cu }); T(s, 180, 200, 'HBM stack', { anchor: 'middle', size: 11, weight: 600 });
        R(s, 60, 400, 780, 50, N.ip, { stroke: N.ipS }); R(s, 250, 396, 320, 26, '#e6e9ec', { stroke: N.steel }); T(s, 410, 470, 'bridge in the interposer', { anchor: 'middle', size: 11, fill: K.mid });
        for (let x = 100; x <= 800; x += 16) el('circle', { cx: x, cy: 386, r: 4, fill: '#e6e9ec', stroke: N.steel }, s);
        L(s, 230, 230, 230, 378, C.cu, 4);
        const pts = [[620, 340], [620, 386], [560, 409], [270, 409], [230, 386], [230, 230]];
        P(s, pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(' '), C.red, 2, { opacity: 0.35 });
        const m = mascot(s, 7);
        const pk = packets(s, 6, C.red, 5);
        const wv = wave(s, { x0: 270, x1: 560, y: 430, amp: 7, speed: 0.5, field: [412, 448] });
        return t => { const u = (t * 0.18) % 1; const [x, y] = along(pts, u); m.set(x, y - 22, 0.7); runPackets(pk, pts, t, 0.18, 0.3); wv(t); };
      }
    },
    {
      id: 'write', cycle: 7, beats: [[0, 'The write driver holds the bitline at VDD'], [0.15, 'The wordline opens: electrons leave the storage node'], [0.78, 'Stored: 1 — until the next refresh']], sec: [[290, 356], [296, 346]], top: [[296, 112]], ref: 'package', name: 'Written into a cell',
      text: 'To store a 1, the write driver holds the bitline at VDD and the wordline opens: electrons are pulled out of the storage node until the capacitor sits at VDD. The wordline closes and the bit stays — until the next refresh.',
      draw(s) {
        R(s, 60, 360, 780, 170, '#f1f2f4', { stroke: N.steel });
        R(s, 300, 360, 90, 28, '#dbe7f1', { stroke: '#9fbcd3' }); R(s, 470, 360, 90, 28, '#dbe7f1', { stroke: '#9fbcd3' });
        R(s, 380, 336, 100, 22, '#f6f5f0'); const gate = R(s, 380, 296, 100, 40, '#e9ecef', { stroke: N.ink });
        R(s, 330, 150, 30, 210, N.cuL, { stroke: N.cu }); R(s, 80, 120, 290, 30, N.cuL, { stroke: N.cu });
        R(s, 80, 60, 140, 40, '#fff', Object.assign({ stroke: N.ink }, SH)); T(s, 150, 85, 'write driver: VDD', { anchor: 'middle', size: 11, weight: 600 });
        T(s, 90, 112, 'bitline', { size: 11, weight: 600 }); T(s, 430, 290, 'wordline (gate)', { anchor: 'middle', size: 10.5, weight: 600 });
        T(s, 560, 100, 'storage capacitor', { size: 11, weight: 600 }); T(s, 820, 520, 'silicon (DRAM die)', { anchor: 'end', size: 11, fill: N.mid });
        R(s, 500, 90, 44, 270, '#fff'); R(s, 494, 84, 56, 282, 'none', { stroke: '#8f9aa6', 'stroke-width': 3 });
        const charges = []; for (let k = 0; k < 9; k++) charges.push(T(s, 522, 120 + k * 26, '+', { anchor: 'middle', size: 14, fill: C.red, weight: 700 }));
        const ch = R(s, 392, 360, 76, 7, '#7fa9c9', { stroke: 'none', opacity: 0 });
        const m = mascot(s, 8);
        const path = [[522, 300], [515, 350], [430, 364], [345, 350], [345, 135], [180, 135]];
        const done = T(s, 600, 220, '', { size: 14, fill: C.red, weight: 700 });
        return t => {
          const k = (t % 7) / 7, open = k > 0.15 && k < 0.75;
          gate.setAttribute('fill', open ? '#fbd5d5' : '#e9ecef'); ch.setAttribute('opacity', open ? 1 : 0);
          const u = clamp((k - 0.18) / 0.5, 0, 1); const [x, y] = along(path, u); m.set(x, y);
          charges.forEach((c, i) => c.setAttribute('opacity', i < 4 + Math.round(u * 5) ? 1 : 0.15));
          done.textContent = k > 0.78 ? 'stored: 1' : '';
        };
      }
    }
  ];


  /* ---------------- adventure detail: semiconductor cross-section style ---------------- */
  function matDefs(svg) {
    shadowDefs(svg);
    const d = el('defs', {}, svg);
    const hatch = (id, col, bg, ang, gap) => { const p = el('pattern', { id, width: gap, height: gap, patternUnits: 'userSpaceOnUse', patternTransform: `rotate(${ang})` }, d); el('rect', { width: gap, height: gap, fill: bg }, p); el('line', { x1: 0, y1: 0, x2: 0, y2: gap, stroke: col, 'stroke-width': 1 }, p); };
    hatch('mSi', '#d5dae0', '#f2f4f6', 45, 7);
    hatch('mPoly', '#aab2bb', '#e4e8ec', -45, 5);
    hatch('mPolyOn', '#e89aa0', '#fdecec', -45, 5);
    const lg = (id, a, b, vert) => { const g = el('linearGradient', { id, x1: 0, y1: 0, x2: vert ? 0 : 1, y2: vert ? 1 : 0 }, d); el('stop', { offset: '0', 'stop-color': a }, g); el('stop', { offset: '1', 'stop-color': b }, g); };
    lg('mCu', '#f1cda9', '#c98a55', true);
    lg('mCuV', '#f1cda9', '#c98a55', false);
    const rg = el('radialGradient', { id: 'mBump', cx: '35%', cy: '35%', r: '75%' }, d); el('stop', { offset: '0', 'stop-color': '#ffffff' }, rg); el('stop', { offset: '1', 'stop-color': '#a9b0b8' }, rg);
    const eg = el('radialGradient', { id: 'eGlow' }, d); el('stop', { offset: '0', 'stop-color': '#4aa3e8', 'stop-opacity': 0.75 }, eg); el('stop', { offset: '1', 'stop-color': '#4aa3e8', 'stop-opacity': 0 }, eg);
  }
  const M = {
    si: (p, x, y, w, h) => R(p, x, y, w, h, 'url(#mSi)', { stroke: '#a9b0b8', 'stroke-width': 0.8 }),
    nplus: (p, x, y, w, h) => R(p, x, y, w, h, '#d9e7f4', { stroke: '#7fa9c9', 'stroke-width': 0.9, rx: 12 }),
    ox: (p, x, y, w, h) => R(p, x, y, w, h, '#f8f4e8', { stroke: '#dccfa9', 'stroke-width': 0.7 }),
    lowk: (p, x, y, w, h) => R(p, x, y, w, h, '#f4f6f1', { stroke: '#ccd4c6', 'stroke-width': 0.7 }),
    cu: (p, x, y, w, h) => R(p, x, y, w, h, 'url(#mCu)', { stroke: '#9a5b2c', 'stroke-width': 0.8 }),
    cuV: (p, x, y, w, h) => R(p, x, y, w, h, 'url(#mCuV)', { stroke: '#9a5b2c', 'stroke-width': 0.8 }),
    w: (p, x, y, w, h) => R(p, x, y, w, h, '#c6cbd1', { stroke: '#8d96a0', 'stroke-width': 0.8 }),
    gate: (p, x, y, w, h) => R(p, x, y, w, h, 'url(#mPoly)', { stroke: N.ink, 'stroke-width': 1 }),
    bump: (p, cx, cy, r) => el('ellipse', { cx, cy, rx: r, ry: r * 0.78, fill: 'url(#mBump)', stroke: '#8d96a0', 'stroke-width': 0.8 }, p)
  };
  // an electron: a small glowing dot
  function eDot(p, r) {
    const g = el('g', { transform: 'translate(-99,-99)' }, p);
    el('circle', { r: (r || 4) * 2.8, fill: 'url(#eGlow)' }, g);
    el('circle', { r: r || 4, fill: '#2f8fd8', stroke: '#fff', 'stroke-width': 1 }, g);
    return { g, set(x, y) { g.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)})`); }, hide() { g.setAttribute('transform', 'translate(-99,-99)'); } };
  }
  const eDots = (p, n, r) => Array.from({ length: n }, () => eDot(p, r || 3.2));
  const lead = (p, x, y, lx, ly, text) => label(p, x, y, lx, ly, text, { size: 10.5, col: N.mid });
  function legend(p, x, y, kinds) {
    const sw = { si: ['url(#mSi)', '#a9b0b8', 'silicon'], nplus: ['#d9e7f4', '#7fa9c9', 'n+ silicon'], ox: ['#f8f4e8', '#dccfa9', 'oxide (insulator)'], lowk: ['#f4f6f1', '#ccd4c6', 'low-k dielectric'], cu: ['url(#mCu)', '#9a5b2c', 'copper'], w: ['#c6cbd1', '#8d96a0', 'tungsten plug'], gate: ['url(#mPoly)', N.ink, 'gate'], e: [null, null, 'electron'] };
    kinds.forEach((k, i) => {
      const yy = y + i * 18, [f, st, lab] = sw[k];
      if (k === 'e') { const d = eDot(p, 3.4); d.set(x + 8, yy + 6); } else R(p, x, yy, 16, 12, f, { stroke: st, 'stroke-width': 0.8 });
      T(p, x + 24, yy + 10, lab, { size: 10, fill: N.mid });
    });
  }
  // one DRAM cell (1 transistor + 1 capacitor), shared by "cell" and "write"
  function dramCell(s) {
    M.ox(s, 40, 52, 804, 304);
    M.si(s, 40, 356, 804, 176);
    T(s, 832, 522, 'p-type silicon (DRAM die)', { anchor: 'end', size: 10.5, fill: N.mid });
    M.nplus(s, 250, 346, 132, 40); M.nplus(s, 468, 346, 132, 40);
    M.ox(s, 370, 344, 110, 8);
    el('path', { d: 'M370,344 L358,344 Q362,300 370,292 Z', fill: '#f8f4e8', stroke: '#dccfa9' }, s);
    el('path', { d: 'M480,344 L492,344 Q488,300 480,292 Z', fill: '#f8f4e8', stroke: '#dccfa9' }, s);
    const gate = M.gate(s, 370, 288, 110, 56);
    const ch = R(s, 382, 352, 86, 5, '#4aa3e8', { stroke: 'none', opacity: 0 });
    M.w(s, 300, 142, 28, 206);
    const bl = M.cu(s, 60, 112, 290, 30);
    M.w(s, 522, 300, 28, 48);
    R(s, 492, 76, 88, 226, '#e9ecef', Object.assign({ stroke: N.steel }, SH));
    R(s, 502, 86, 68, 216, '#f8f4e8', { stroke: '#dccfa9' });
    const node = R(s, 512, 96, 48, 206, '#dfe3e7', { stroke: N.steel });
    const charges = []; for (let k = 0; k < 8; k++) charges.push(T(s, 536, 122 + k * 23, '+', { anchor: 'middle', size: 15, fill: C.red, weight: 700 }));
    lead(s, 120, 127, 120, 96, 'bitline (copper)');
    lead(s, 314, 220, 220, 220, 'contact plug');
    lead(s, 425, 300, 425, 262, 'wordline = gate');
    lead(s, 425, 348, 330, 450, 'gate oxide');
    lead(s, 575, 160, 640, 140, 'storage capacitor');
    lead(s, 560, 250, 640, 236, 'storage node');
    lead(s, 316, 380, 230, 470, 'n+ source / drain');
    legend(s, 690, 380, ['si', 'nplus', 'ox', 'cu', 'w', 'gate', 'e']);
    const path = [[120, 127], [314, 127], [314, 352], [425, 356], [536, 352], [536, 300], [536, 200]];
    return { gate, ch, charges, path, bl, node };
  }
  // the bridge section: HBM base die ↔ silicon bridge ↔ compute die (shared by "interposer" and "return")
  function bridgeSection(s, y0) {
    const Y = y0 || 0;
    R(s, 40, Y + 52, 190, 96, 'url(#mSi)', Object.assign({ stroke: N.ink }, SH)); T(s, 135, Y + 46, 'HBM base die', { anchor: 'middle', size: 11, weight: 600 });
    R(s, 670, Y + 52, 190, 96, 'url(#mSi)', Object.assign({ stroke: N.ink }, SH)); T(s, 765, Y + 46, 'compute die', { anchor: 'middle', size: 11, weight: 600 });
    M.lowk(s, 40, Y + 136, 190, 12); M.lowk(s, 670, Y + 136, 190, 12);
    M.ox(s, 40, Y + 172, 820, 168);
    T(s, 52, Y + 334, 'interposer (RDL)', { size: 10.5, fill: N.mid });
    M.si(s, 150, Y + 236, 600, 70); T(s, 450, Y + 296, 'silicon bridge', { anchor: 'middle', size: 10.5, fill: N.mid, weight: 600 });
    M.lowk(s, 150, Y + 196, 600, 40);
    M.bump(s, 168, Y + 160, 12); M.bump(s, 732, Y + 160, 12);
    M.cuV(s, 162, Y + 170, 12, 34); M.cuV(s, 726, Y + 170, 12, 34);
    const wire = M.cu(s, 162, Y + 200, 576, 8);
    M.cu(s, 150, Y + 228, 600, 6);
    return { wire, yWire: Y + 204, yGnd: Y + 231 };
  }

  const DRAW2 = {
    cell(s) {
      const c = dramCell(s);
      const es = eDots(s, 5);
      const wv = wave(s, { x0: 60, x1: 350, y: 127, amp: 8, speed: 0.5, field: [146, 170] });
      const dl = T(s, 70, 196, '', { size: 12, mono: true, fill: C.red });
      return t => {
        const k = (t % 7) / 7, open = k > 0.2;
        c.gate.setAttribute('fill', open ? 'url(#mPolyOn)' : 'url(#mPoly)'); c.gate.setAttribute('stroke', open ? C.red : N.ink);
        c.ch.setAttribute('opacity', open ? 0.85 : 0);
        const u = clamp((k - 0.22) / 0.45, 0, 1);
        es.forEach((e, i) => { const v = clamp(u * 1.25 - i * 0.06, 0, 1); if (open && v > 0 && v < 1) { const [x, y] = along(c.path, v); e.set(x, y); } else e.hide(); });
        c.charges.forEach((ch, i) => ch.setAttribute('opacity', i < 8 - Math.round(u * 3) ? 1 : 0.15));
        if (k > 0.5) { wv(t); dl.textContent = 'bitline: VDD/2 → VDD/2 + δ'; } else dl.textContent = '';
      };
    },
    sense(s) {
      M.cu(s, 60, 140, 400, 12); M.cu(s, 60, 400, 400, 12);
      T(s, 60, 130, 'bitline', { size: 11, weight: 600 }); T(s, 60, 432, 'reference bitline', { size: 11, weight: 600 });
      // waveform
      R(s, 70, 196, 340, 170, '#fff', { stroke: N.line, rx: 4 });
      T(s, 80, 214, 'VDD', { size: 9.5, fill: N.soft }); T(s, 80, 284, 'VDD/2', { size: 9.5, fill: N.soft }); T(s, 80, 356, '0', { size: 9.5, fill: N.soft });
      L(s, 120, 280, 400, 280, N.faint, 1, { 'stroke-dasharray': '3 3' });
      P(s, 'M120,280 L220,280 Q240,272 250,272 L270,272 Q300,272 320,212 L400,210', C.red, 2);
      P(s, 'M120,280 L250,280 L270,280 Q300,280 320,350 L400,352', N.ink, 2);
      T(s, 236, 264, 'δ', { size: 12, fill: C.red, weight: 700 });
      const cur = L(s, 120, 204, 120, 360, C.red, 1, { 'stroke-dasharray': '2 3' });
      // the latch: two cross-coupled inverters
      R(s, 480, 92, 330, 368, '#fff', Object.assign({ stroke: N.ink, rx: 6 }, SH)); T(s, 496, 114, 'SENSE AMPLIFIER', { size: 10, weight: 700, fill: N.soft });
      L(s, 500, 134, 790, 134, C.red, 2); T(s, 795, 138, 'VDD', { size: 10, fill: C.red, weight: 700 });
      L(s, 500, 424, 790, 424, N.ink, 2); T(s, 795, 428, 'GND', { size: 10, weight: 700 });
      const fet = (x, y, n) => { const r = R(s, x - 26, y - 20, 52, 40, '#fff', { stroke: N.ink, rx: 4 }); T(s, x, y - 3, n, { anchor: 'middle', size: 11, weight: 700 }); const st = T(s, x, y + 12, 'off', { anchor: 'middle', size: 9, fill: N.soft }); return { r, st }; };
      const P1 = fet(570, 200, 'p'), N1 = fet(570, 358, 'n'), P2 = fet(720, 200, 'p'), N2 = fet(720, 358, 'n');
      [570, 720].forEach(x => { L(s, x, 134, x, 180); L(s, x, 220, x, 338); L(s, x, 378, x, 424); });
      // outputs: left node = bitline, right node = reference; cross-coupled gates
      L(s, 460, 146, 520, 146, N.cu, 3); L(s, 520, 146, 520, 279); L(s, 520, 279, 570, 279);
      L(s, 460, 406, 770, 406, N.cu, 3); L(s, 770, 406, 770, 279); L(s, 770, 279, 720, 279);
      el('circle', { cx: 570, cy: 279, r: 3.5, fill: N.ink }, s); el('circle', { cx: 720, cy: 279, r: 3.5, fill: N.ink }, s);
      P(s, 'M570,279 L640,279 L660,250 L694,250 L694,200', N.soft, 1, { 'stroke-dasharray': '3 2' });
      P(s, 'M720,279 L650,279 L630,330 L596,330 L596,358', N.soft, 1, { 'stroke-dasharray': '3 2' });
      T(s, 530, 296, 'bitline node', { size: 9.5, fill: N.soft }); T(s, 730, 296, 'reference node', { size: 9.5, fill: N.soft });
      P(s, 'M810,279 L860,279', N.cu, 4); T(s, 812, 270, '→ TSV', { size: 10.5, weight: 600 });
      const wv = wave(s, { x0: 60, x1: 460, y: 146, amp: 9, speed: 0.45, field: [160, 186] });
      const es = eDots(s, 4, 3);
      const out = wave(s, { x0: 810, x1: 860, y: 279, amp: 6, speed: 0.8, field: [286, 300] });
      const on = (f, v, col) => { f.r.setAttribute('fill', v ? (col === 'p' ? N.redL : '#eef4fa') : '#fff'); f.r.setAttribute('stroke', v ? (col === 'p' ? C.red : '#3d7fa6') : N.ink); f.st.textContent = v ? 'ON' : 'off'; f.st.setAttribute('fill', v ? (col === 'p' ? C.red : '#3d7fa6') : N.soft); };
      return t => {
        const k = (t % 6) / 6, latched = k > 0.45;
        if (k < 0.45) wv(t);
        on(P1, latched, 'p'); on(N2, latched, 'n'); on(N1, false, 'n'); on(P2, false, 'p');
        cur.setAttribute('x1', 120 + k * 280); cur.setAttribute('x2', 120 + k * 280);
        es.forEach((e, i) => { if (latched) { const u = ((t * 0.7) + i / 4) % 1; e.set(720, 424 - u * 145); } else e.hide(); });
        if (k > 0.7) out(t);
      };
    },
    tsv(s) {
      const dieY = [56, 150, 244, 338, 432];
      dieY.forEach((y, k) => {
        M.si(s, 200, y, 500, 62); M.lowk(s, 200, y + 62, 500, 8);
        T(s, 190, y + 36, k === 4 ? 'base die' : `DRAM die ${8 - k}`, { anchor: 'end', size: 11, weight: 600 });
        if (k < 4) { R(s, 200, y + 70, 500, 24, '#f6f3ea', { stroke: 'none' }); }
      });
      T(s, 190, 40, '(dies above not shown)', { anchor: 'end', size: 10, fill: N.soft });
      const cols = [330, 450, 570];
      cols.forEach(x => dieY.forEach((y, k) => {
        R(s, x - 12, y, 24, 70, '#f8f4e8', { stroke: '#dccfa9', 'stroke-width': 0.7 });
        M.cuV(s, x - 7, y, 14, 70);
        if (k < 4) M.bump(s, x, y + 82, 12);
      }));
      lead(s, 457, 90, 760, 80, 'copper TSV');
      lead(s, 440, 100, 760, 110, 'oxide liner (dielectric)');
      lead(s, 462, 232, 760, 226, 'micro-bump');
      lead(s, 640, 226, 760, 256, 'underfill');
      lead(s, 680, 120, 760, 146, 'wiring layer');
      const wv = wave(s, { vertical: true, y0: 56, y1: 494, x: 450, amp: 9, speed: 0.4, fx: [438, 444] });
      const es = []; cols.forEach(x => [90, 184, 278, 372, 466].forEach(y => es.push({ d: eDot(s, 2.6), x, y })));
      T(s, 712, 330, 'electrons only jiggle in place —', { size: 11, fill: N.mid });
      T(s, 712, 348, 'the wave carries the bit', { size: 11, fill: C.red, weight: 600 });
      legend(s, 712, 400, ['si', 'ox', 'cu', 'e']);
      return t => { wv(t); es.forEach((e, i) => e.d.set(e.x + Math.sin(t * 7 + i) * 1.5, e.y + Math.cos(t * 5 + i * 2) * 3)); };
    },
    interposer(s) {
      const b = bridgeSection(s, 0);
      const wv = wave(s, { x0: 174, x1: 726, y: 218, amp: 7, speed: 0.35, field: [209, 227] });
      lead(s, 300, 204, 300, 186, 'signal wire');
      lead(s, 600, 231, 640, 352, 'ground (return path)');
      lead(s, 450, 222, 454, 186, 'dielectric: the wave travels here');
      lead(s, 168, 160, 260, 160, 'micro-bump');
      const es = []; for (let i = 0; i < 8; i++) es.push({ d: eDot(s, 2.4), x: 200 + i * 66 });
      // the wide road, seen from above
      T(s, 40, 372, 'SEEN FROM ABOVE: MANY LANES SIDE BY SIDE', { size: 10, weight: 700, fill: N.soft });
      R(s, 150, 382, 600, 104, '#fff', { stroke: N.line, rx: 4 });
      const pk = [];
      for (let i = 0; i < 10; i++) { const y = 392 + i * 9.5; M.cu(s, 160, y - 2, 580, 4); pk.push(el('circle', { r: 3, fill: C.red }, s)); }
      T(s, 760, 428, 'drawn: 10', { size: 10.5, fill: N.soft }); T(s, 760, 444, 'real: 1,024', { size: 10.5, fill: C.red, weight: 600 }); T(s, 760, 458, 'per HBM3E stack', { size: 10, fill: N.soft });
      T(s, 450, 520, `wave in SiO₂ (εr ≈ ${EPS_SIO2}): v ≈ ${V_FRAC.toFixed(2)} c   ·   electron drift at 1 MA/cm²: ≈ ${VDRIFT.toFixed(2)} m/s`, { anchor: 'middle', mono: true, size: 11.5, fill: C.red });
      void b;
      return t => {
        wv(t);
        es.forEach((e, i) => e.d.set(e.x + Math.sin(t * 6 + i) * 1.5, 204));
        pk.forEach((d, i) => { const u = (t * 0.45 + (i % 4) * 0.03) % 1; d.setAttribute('cx', 160 + u * 580); d.setAttribute('cy', 392 + i * 9.5); });
      };
    },
    beol(s) {
      el('circle', { cx: 450, cy: 44, r: 0, fill: 'none' }, s);
      M.bump(s, 450, 50, 20); T(s, 478, 54, 'micro-bump', { size: 10.5, fill: N.mid });
      M.lowk(s, 60, 68, 780, 384);
      const layers = 9, ys = [], th = [];
      for (let k = 0; k < layers; k++) {
        const y = 82 + k * 40, h = 18 - k * 1.5; ys.push(y); th.push(h);
        const pitch = 64 - k * 4, w = 32 - k * 2.4;
        for (let x = 72; x < 830 - w; x += pitch) M.cu(s, x, y, w, h);
        T(s, 846, y + h, `M${layers - k}`, { size: 10, fill: N.soft });
      }
      // transistor layer
      M.si(s, 60, 452, 780, 84);
      for (let x = 90; x < 820; x += 70) { M.nplus(s, x - 4, 452, 22, 14); M.gate(s, x + 22, 440, 18, 12); }
      T(s, 72, 528, 'silicon: transistors', { size: 10.5, fill: N.mid });
      // the route: down the stack to M2, along M2, through a repeater (in the transistor layer), on to a gate
      const xs = [450, 450, 430, 430, 410, 410, 390, 390];
      const pts = [[450, 66]];
      for (let k = 0; k < 7; k++) { pts.push([xs[k], ys[k] + th[k] / 2]); pts.push([xs[k + 1], ys[k] + th[k] / 2]); }
      pts.push([390, ys[7] + th[7] / 2], [230, ys[7] + th[7] / 2], [230, 446], [210, 446], [210, ys[7] + th[7] / 2], [130, ys[7] + th[7] / 2], [130, ys[8] + th[8] / 2], [116, 446]);
      P(s, pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(' '), C.red, 2, { opacity: 0.45, 'stroke-linejoin': 'round' });
      const rep = R(s, 196, 424, 48, 26, '#fff', Object.assign({ stroke: N.ink, rx: 3 }, SH));
      el('path', { d: 'M208,429 L208,445 L224,437 Z', fill: 'none', stroke: N.ink }, s); el('circle', { cx: 227, cy: 437, r: 2.4, fill: 'none', stroke: N.ink }, s);
      lead(s, 244, 437, 300, 500, 'repeater (an inverter) refreshes the signal');
      lead(s, 640, ys[0] + 6, 700, 60, 'thick top metal');
      lead(s, 700, ys[8] + 4, 720, 418, 'thin bottom metal');
      const es = eDots(s, 3, 3.4);
      return t => {
        es.forEach((e, i) => { const u = (t * 0.14 + i * 0.05) % 1; const [x, y] = along(pts, u); e.set(x, y); });
        const k = (t * 0.14) % 1; rep.setAttribute('stroke', k > 0.55 && k < 0.75 ? C.red : N.ink);
      };
    },
    gate(s) {
      M.ox(s, 60, 52, 780, 236); T(s, 72, 112, 'oxide between the wires', { size: 10, fill: N.soft });
      M.cu(s, 120, 66, 240, 20); M.cu(s, 400, 66, 100, 20); M.cu(s, 540, 66, 240, 20); T(s, 802, 80, 'M1', { size: 10, fill: N.soft });
      M.si(s, 60, 288, 780, 244);
      M.nplus(s, 130, 280, 210, 70); M.nplus(s, 560, 280, 210, 70);
      M.ox(s, 330, 276, 240, 10);
      el('path', { d: 'M330,276 L312,276 Q318,214 330,200 Z', fill: '#f8f4e8', stroke: '#dccfa9' }, s);
      el('path', { d: 'M570,276 L588,276 Q582,214 570,200 Z', fill: '#f8f4e8', stroke: '#dccfa9' }, s);
      const gate = M.gate(s, 330, 196, 240, 80);
      M.w(s, 216, 86, 28, 196); M.w(s, 436, 86, 28, 110); M.w(s, 656, 86, 28, 196);
      const ch = R(s, 340, 288, 220, 7, '#4aa3e8', { stroke: 'none', opacity: 0 });
      lead(s, 520, 236, 600, 160, 'gate (metal)');
      lead(s, 230, 330, 150, 400, 'source (n+)');
      lead(s, 670, 330, 750, 400, 'drain (n+)');
      lead(s, 450, 281, 330, 440, 'gate oxide (a few atoms thick)');
      const chL = T(s, 450, 318, '', { anchor: 'middle', size: 10.5, fill: '#2f8fd8', weight: 600 });
      T(s, 830, 522, 'p-type silicon', { anchor: 'end', size: 10.5, fill: N.mid });
      T(s, 70, 548, 'A planar transistor, drawn for clarity; modern chips use FinFET or gate-all-around shapes.', { size: 10, fill: N.soft });
      const wv = wave(s, { vertical: true, y0: 86, y1: 196, x: 450, amp: 7, speed: 0.6, fx: [430, 434] });
      const es = eDots(s, 14, 3);
      legend(s, 690, 420, ['si', 'nplus', 'ox', 'w', 'gate', 'e']);
      return t => {
        const k = (t % 6) / 6, on = k > 0.35;
        if (k < 0.4) wv(t);
        gate.setAttribute('fill', on ? 'url(#mPolyOn)' : 'url(#mPoly)'); gate.setAttribute('stroke', on ? C.red : N.ink);
        ch.setAttribute('opacity', on ? 0.85 : 0); chL.textContent = on ? 'channel: electrons flow source → drain' : '';
        es.forEach((e, i) => {
          if (on) { const u = (t * 0.22 + i / es.length) % 1; const x = 170 + u * 560; const y = x < 340 || x > 560 ? 304 + (i % 3) * 12 : 291; e.set(x, y); }
          else e.set((i % 2 ? 150 : 580) + (i * 29) % 170, 298 + (i * 11) % 40);
        });
      };
    },
    return(s) {
      bridgeSection(s, 60);
      R(s, 40, 40, 190, 72, N.mem, Object.assign({ stroke: N.ink }, SH));
      for (let k = 1; k < 6; k++) L(s, 40, 40 + k * 12, 230, 40 + k * 12, N.steel, 0.7);
      T(s, 240, 52, 'HBM stack: DRAM dies above the base die', { size: 10.5, weight: 600 });
      M.cuV(s, 120, 40, 12, 80);
      const pts = [[732, 180], [732, 220], [726, 264], [174, 264], [168, 220], [126, 160], [126, 44]];
      P(s, pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ',' + p[1]).join(' '), C.red, 2, { opacity: 0.4 });
      lead(s, 126, 90, 260, 84, 'TSV, up into the stack');
      T(s, 450, 448, 'Same road, reverse direction: up the BEOL, across the bridge, up a TSV.', { anchor: 'middle', size: 12, fill: N.mid });
      const pk = packets(s, 6, C.red, 4.5);
      const wv = wave(s, { x0: 174, x1: 726, y: 278, amp: 7, speed: -0.35, field: [269, 287] });
      return t => { runPackets(pk, pts, t, 0.18, 0.3); wv(t); };
    },
    write(s) {
      const c = dramCell(s);
      R(s, 190, 58, 160, 34, '#fff', Object.assign({ stroke: N.ink, rx: 4 }, SH)); T(s, 270, 80, 'write driver: VDD', { anchor: 'middle', size: 11, weight: 600 });
      L(s, 270, 92, 270, 112, C.red, 2);
      const es = eDots(s, 5);
      const back = c.path.slice().reverse();
      const done = T(s, 640, 300, '', { size: 14, fill: C.red, weight: 700 });
      return t => {
        const k = (t % 7) / 7, open = k > 0.15 && k < 0.75;
        c.gate.setAttribute('fill', open ? 'url(#mPolyOn)' : 'url(#mPoly)'); c.gate.setAttribute('stroke', open ? C.red : N.ink);
        c.ch.setAttribute('opacity', open ? 0.85 : 0);
        const u = clamp((k - 0.18) / 0.5, 0, 1);
        es.forEach((e, i) => { const v = clamp(u * 1.25 - i * 0.06, 0, 1); if (open && v > 0 && v < 1) { const [x, y] = along(back, v); e.set(x, y); } else e.hide(); });
        c.charges.forEach((ch, i) => ch.setAttribute('opacity', i < 4 + Math.round(u * 4) ? 1 : 0.15));
        done.textContent = k > 0.78 ? 'stored: 1' : '';
      };
    }
  };
  CH.forEach(c => { if (DRAW2[c.id]) c.draw = DRAW2[c.id]; });
  window.__eDot = eDot;

  /* ---------------- adventure: where are we? ---------------- */
  // section group: original package coords → context band
  const SX = 0.9, STX = 456 - 220 * 0.9, STY = 40 - 300 * 0.9;     // section at right
  const TX = 0.86, TTX = 12 - 220 * 0.86, TTY = 40 - 26 * 0.86;    // top view at left
  const secXY = ([x, y]) => [STX + x * SX, STY + y * SX];
  function context(svg, idx) {
    T(svg, 16, 24, 'WHERE WE ARE', { size: 11, weight: 700, fill: K.soft });
    T(svg, 16 + 2, 262, 'top view', { size: 10.5, fill: K.soft });
    T(svg, 460, 262, 'section A–A', { size: 10.5, fill: K.soft });
    const gt = el('g', { transform: `translate(${TTX},${TTY}) scale(${TX})` }, svg);
    pkgTop(gt, true);
    const gs = el('g', { transform: `translate(${STX},${STY}) scale(${SX})` }, svg);
    pkgSection(gs, true);
    // trail so far
    const done = []; CH.slice(0, idx).forEach(c => c.sec.forEach(p => done.push(p)));
    const doneTop = []; CH.slice(0, idx).forEach(c => c.top.forEach(p => doneTop.push(p)));
    const trail = el('polyline', { fill: 'none', stroke: C.red, 'stroke-width': 2.2, 'stroke-dasharray': '4 3', opacity: 0.7 }, gs);
    const trailT = el('polyline', { fill: 'none', stroke: C.red, 'stroke-width': 2.2, 'stroke-dasharray': '4 3', opacity: 0.7 }, gt);
    const c = CH[idx];
    // focus box + zoom lines to the detail panel
    const cx = c.sec.reduce((a, p) => a + p[0], 0) / c.sec.length, cy = c.sec.reduce((a, p) => a + p[1], 0) / c.sec.length;
    const fw = 54, fh = 36;
    el('rect', { x: cx - fw / 2, y: cy - fh / 2, width: fw, height: fh, fill: 'none', stroke: C.red, 'stroke-width': 1.6 }, gs);
    const [ax, ay] = secXY([cx - fw / 2, cy + fh / 2]), [bx, by] = secXY([cx + fw / 2, cy + fh / 2]);
    el('line', { x1: ax, y1: ay, x2: 88, y2: 346, stroke: C.red, 'stroke-width': 1, opacity: 0.45 }, svg);
    el('line', { x1: bx, y1: by, x2: 812, y2: 346, stroke: C.red, 'stroke-width': 1, opacity: 0.45 }, svg);
    const cap = el('g', {}, svg);
    el('rect', { x: 150, y: 288, width: 600, height: 34, rx: 17, fill: '#fff', stroke: C.red, 'stroke-width': 1.4 }, cap);
    T(cap, 176, 310, 'NOW ›', { size: 12, weight: 700, fill: C.red });
    const capT = T(cap, 226, 310, '', { size: 13, weight: 600 });
    const mk = el('circle', { r: 5.5, fill: C.red, stroke: '#fff', 'stroke-width': 1.5 }, gs);
    const mkT = el('circle', { r: 6, fill: C.red, stroke: '#fff', 'stroke-width': 1.5 }, gt);
    const seg = c.sec.length > 1 ? c.sec : [c.sec[0], c.sec[0]];
    const segT = c.top.length > 1 ? c.top : [c.top[0], c.top[0]];
    return t => {
      const u = clamp((t % 9) / 7, 0, 1);
      const [x, y] = along(seg, u), [xt, yt] = along(segT, u);
      mk.setAttribute('cx', x); mk.setAttribute('cy', y); mkT.setAttribute('cx', xt); mkT.setAttribute('cy', yt);
      trail.setAttribute('points', done.concat([[x, y]]).map(p => p.join(',')).join(' '));
      trailT.setAttribute('points', doneTop.concat([[xt, yt]]).map(p => p.join(',')).join(' '));
      const f = (t % c.cycle) / c.cycle;
      let b = c.beats[0][1]; c.beats.forEach(([at, txt]) => { if (f >= at) b = txt; });
      if (capT.textContent !== b) capT.textContent = b;
    };
  }

  /* ======================= mounting ======================= */
  function newSvg(host) {
    host.innerHTML = '';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', VB); svg.setAttribute('class', 's2-svg'); svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    host.appendChild(svg);
    return svg;
  }

  function mount(kind, ctx) {
    kit();
    unmount();
    const mine = pending && pending.kind === kind;
    const sub0 = mine ? pending.sub : 0;
    if (mine) pending = null;   // a pending step for another view waits for that view
    st = { kind, ctx, sub: sub0, playing: kind !== 'tray', tick: null, t0: performance.now(), raf: 0, info: null };
    draw();
    notify(false);
    st.raf = requestAnimationFrame(loop);
  }
  function unmount() { if (st) { cancelAnimationFrame(st.raf); if (st.ctx && st.ctx.host) st.ctx.host.innerHTML = ''; } st = null; }

  function draw(zoom) {
    const host = st.ctx.host;
    const old = host.querySelector('.s2-svg');
    const build = () => {
      const svg = newSvg(host);
      st.svg = svg; st.tick = null;
      if (st.kind === 'tray') {
        const r = st.sub === 0 ? trayTop(svg) : trayFront(svg);
        svg.querySelectorAll('[data-go]').forEach(g => g.addEventListener('click', () => st.ctx.go(1)));
        void r;
      } else if (st.kind === 'package') {
        pkgTop(svg); pkgSection(svg);
        const top = packets(svg, 1, C.red, 6), sec = packets(svg, 1, C.red, 5), many = packets(svg, 8, C.red, 3.5);
        const glow = el('rect', { x: G.dieL[0], y: 66, width: G.dieR[1] - G.dieL[0], height: 156, fill: C.red, opacity: 0 }, svg);
        el('rect', { x: 230, y: 272, width: 440, height: 26, rx: 13, fill: '#fff', stroke: C.red, 'stroke-width': 1.2 }, svg);
        T(svg, 246, 290, `NOW › ${st.sub + 1}. ${FLOW[st.sub].name}`, { size: 12, weight: 700, fill: C.red });
        const hit = el('rect', { x: G.hbmL[0], y: 60, width: G.hbmR[1] - G.hbmL[0], height: 170, fill: 'transparent', style: 'cursor:pointer' }, svg);
        hit.addEventListener('click', () => st.ctx.go(1));
        st.tick = t => {
          const f = FLOW[st.sub];
          runPackets(top, f.top, t, 0.5); runPackets(sec, f.sec, t, 0.5);
          if (f.many) runPackets(many, f.sec, t, 0.5, 0.25); else hide(many);
          glow.setAttribute('opacity', f.compute ? (0.12 + 0.12 * Math.sin(t * 6)).toFixed(2) : 0);
        };
      } else if (EXT[st.kind]) {
        const v = EXT[st.kind];
        if (v.viewBox) svg.setAttribute('viewBox', v.viewBox);
        st.tick = v.draw(svg, {
          sub: st.sub, K, C, el, tx, R, L, P, T, label, packets, runPackets, along, mascot, wave, fp16,
          go: d => st.ctx.go(d),
          step: i => setSub(i),                                   // user moved to another step
          pause: () => { if (st.playing) { st.playing = false; renderInfo(); } },
          refresh: () => renderInfo()
        }) || null;
      } else if (st.kind === 'adventure') {
        svg.setAttribute('viewBox', '0 0 900 812');
        matDefs(svg);
        const c = CH[st.sub];
        const where = context(svg, st.sub);
        const det = el('g', { transform: 'translate(81,346) scale(0.82)' }, svg);   // detail drawn smaller so the whole stage fits a laptop screen
        R(det, 8, 0, 884, 564, '#fff', Object.assign({ stroke: N.line, rx: 8 }, SH));
        T(det, 24, 22, `CHAPTER ${st.sub + 1} / ${CH.length}`, { size: 10, weight: 700, fill: N.soft });
        T(det, 112, 22, c.name, { serif: true, size: 15, weight: 700 });
        const tk = c.draw(det);
        st.tick = t => { tk(t); where(t); };
        if (st.ctx.setRef) st.ctx.setRef(c.ref);
      }
      st.t0 = performance.now();
      renderInfo();
      if (zoom) { svg.style.transform = 'scale(0.75)'; svg.style.opacity = '0'; requestAnimationFrame(() => { svg.style.transform = 'scale(1)'; svg.style.opacity = '1'; }); }
    };
    st.t0 = performance.now();
    if (old && zoom) { st.busy = true; old.style.transform = 'scale(2.2)'; old.style.opacity = '0'; setTimeout(() => { if (st) { st.busy = false; build(); } }, 280); } else build();
  }

  function loop(now) {
    if (!st) return;
    st.raf = requestAnimationFrame(loop);
    const v = document.getElementById('view-system');
    if (!v || !v.classList.contains('active') || document.hidden) return;
    // every step lasts STEP_SEC real seconds; each drawing's own timeline (dur) is played faster to fit
    const dur = EXT[st.kind] ? (EXT[st.kind].dur || 7) : st.kind === 'package' ? 4.5 : 9;
    const t = Math.max(0, (now - st.t0) / 1000) * (dur / STEP_SEC);
    if (st.tick) st.tick(t);
    if (st.bar) st.bar.style.width = st.playing ? Math.min(100, t / dur * 100).toFixed(1) + '%' : '0%';
    if (st.playing && !st.busy && st.kind !== 'tray' && t > dur) setSub((st.sub + 1) % count(), true);
  }
  const count = () => EXT[st.kind] ? EXT[st.kind].steps.length : st.kind === 'tray' ? 2 : st.kind === 'package' ? FLOW.length : CH.length;
  // extra 2D views (die, SM, tensor core, multiplier, gate) registered by js/system-2d-compute.js
  const EXT = {};
  const STEP_SEC = 3;   // seconds per step, the same on every level
  function register(kind, view) { EXT[kind] = view; }

  function setSub(i, auto, quiet) {
    if (!st) return;
    if (!auto) st.playing = false;
    st.sub = i;
    draw(st.kind === 'adventure');
    if (!quiet) notify(auto);
  }
  let pending = null;
  function notify(auto) { const S = window.SystemSync; if (S && S.onSub && st) S.onSub(st.kind, st.sub, auto); }
  // called by the linked journey (Part 02)
  function select(kind, sub) {
    if (st && st.kind === kind) { if (st.sub !== sub) setSub(sub, true, true); }
    else pending = { kind, sub };
  }
  function setPlaying(on) { if (st && st.kind !== 'tray') { st.playing = on; st.t0 = performance.now(); renderInfo(); } }

  // the panel under the level text: tabs / steps / chapters
  function attachInfo(box, stepsBox) { if (!st) return; st.info = box; st.steps = stepsBox || null; renderInfo(); }
  function renderInfo() {
    const box = st && st.info;
    if (!box || !box.isConnected) return;
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const ext = EXT[st.kind];
    const tray = st.kind === 'tray';
    const list = tray ? [{ name: 'Top view', text: '' }, { name: 'Front view', text: '' }] : ext ? ext.steps : st.kind === 'package' ? FLOW : CH;
    const cur = list[st.sub];
    const head = tray ? 'Views' : ext ? ext.head : st.kind === 'package' ? 'Data flow' : 'Electron’s adventure';
    // the step list: its own column (right), vertical, joined by arrows
    const sb = st.steps && st.steps.isConnected ? st.steps : null;
    const stepsHtml = `
      <div class="s2-col-head"><b>${esc(head)}</b><span>${st.sub + 1} / ${list.length}</span></div>
      ${tray ? '' : `<button class="s2-play">${st.playing ? 'Pause' : 'Play'}</button>`}
      <ol class="s2-vsteps${list.length > 6 ? ' is-dense' : ''}">${list.map((c, i) => `<li class="${i === st.sub ? 'is-on' : i < st.sub ? 'is-past' : ''}"><button class="s2-step${i === st.sub ? ' is-on' : ''}" data-i="${i}"><span class="s2-n">${i < st.sub ? '✓' : i + 1}</span><span class="s2-name">${esc(c.name)}</span>${i === st.sub && !tray ? '<span class="s2-bar"><i></i></span>' : ''}</button></li>`).join('')}</ol>`;
    if (sb) sb.innerHTML = stepsHtml;
    box.innerHTML = tray
      ? `${sb ? '' : stepsHtml}<p class="s2-note">Arrangement simplified from NVIDIA’s published tray description; exact placement differs.</p>`
      : `${sb ? '' : stepsHtml}
        <p class="s2-cur"><span>${st.sub + 1}</span>${esc(cur.name)}</p>
        <p class="s2-text">${esc(cur.text)}</p>
        ${cur.num ? `<p class="s2-num">${esc(cur.num)}</p>` : ''}
        ${ext && ext.note ? `<p class="s2-note">${esc(ext.note)}</p>` : ''}
        ${st.kind === 'adventure' ? '<p class="s2-note">Each glowing dot is an electron. No single electron makes the whole trip: each one moves a tiny distance and nudges the next, while the bit itself travels as a wave in the dielectric. Materials are drawn with the usual cross-section conventions (hatched silicon, oxide, copper).</p>' : ''}`;
    const scope = sb ? [sb, box] : [box];
    scope.forEach(r => {
      const pb = r.querySelector('.s2-play');
      if (pb) pb.addEventListener('click', () => { st.playing = !st.playing; st.t0 = performance.now(); renderInfo(); });
      r.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => setSub(+b.dataset.i)));
    });
    st.bar = (sb || box).querySelector('.s2-bar i');
  }

  window.System2D = { mount, unmount, attachInfo, select, setPlaying, register, current: () => st ? { kind: st.kind, sub: st.sub, playing: st.playing } : null, chapters: () => CH.map(c => c.id), physics: { V_FRAC, VDRIFT, RATIO } };
})();
