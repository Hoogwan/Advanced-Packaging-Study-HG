/* System Stack — five extra 2D levels between the GPU package and the electron's adventure:
 *   die         GPU die (Volta V100 floorplan): SMs, L2, memory controllers
 *   sm          one streaming multiprocessor: 4 processing blocks, registers, tensor cores
 *   tensorcore  the 4×4×4 tensor core cube: D = A × B + C
 *   multiplier  a 4-bit array multiplier (AND gates + adders), a full adder, scaling up
 *   gate        an AND gate = NAND + inverter = 6 transistors
 * Registered into System2D (js/system-2d.js). Volta V100 is used because NVIDIA documented it
 * from the die down to the tensor core; numbers are from the sources listed in data/system-stack.js.
 * Everything that is computed (matrices, bits, gate counts, chain lengths) is computed here. */
(function () {
  if (!window.System2D || !window.System2D.register) return;
  const NS = 'http://www.w3.org/2000/svg';
  let K, el, tx;
  const RED = '#e30613', GOLD = '#c9a227', ZERO = '#c8c5bc', PAPER = '#f6f5f0', INK = '#16191d', SOFT = '#7d838a', MID = '#444a51', LINE = '#c8c5bc';

  /* ---------- small drawing kit ---------- */
  function kit(a) { K = a.K; el = a.el; tx = a.tx; }
  const g = (p, o) => el('g', o || {}, p);
  const rect = (p, x, y, w, h, o) => el('rect', Object.assign({ x, y, width: w, height: h, fill: '#fff', stroke: INK, 'stroke-width': 1 }, o || {}), p);
  const line = (p, x1, y1, x2, y2, col, w, o) => el('line', Object.assign({ x1, y1, x2, y2, stroke: col || INK, 'stroke-width': w || 1.2 }, o || {}), p);
  const path = (p, d, col, w, o) => el('path', Object.assign({ d, fill: 'none', stroke: col || INK, 'stroke-width': w || 1.2 }, o || {}), p);
  const t = (p, x, y, s, o) => tx(p, x, y, s, o);
  const dot = (p, r, fill) => el('circle', { r, fill: fill || RED, cx: -99, cy: -99 }, p);
  const at = (c, x, y) => { c.setAttribute('cx', x.toFixed(1)); c.setAttribute('cy', y.toFixed(1)); };
  const lerp = (a, b, u) => a + (b - a) * u;
  const ease = k => k * k * (3 - 2 * k);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function defs(svg) {
    const d = el('defs', {}, svg);
    const f = el('filter', { id: 'c2sh', x: '-10%', y: '-10%', width: '120%', height: '130%' }, d);
    el('feDropShadow', { dx: 0, dy: 1.5, stdDeviation: 2.2, 'flood-color': '#16191d', 'flood-opacity': 0.13 }, f);
    const h = el('pattern', { id: 'c2hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, d);
    el('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: '#d9d6ce', 'stroke-width': 2 }, h);
  }
  function head(svg, kicker, title) {
    t(svg, 24, 30, kicker.toUpperCase(), { size: 10.5, weight: 700, fill: SOFT });
    t(svg, 24, 52, title, { serif: true, size: 19, weight: 700 });
  }
  function nowPill(svg, x, y, s) {
    const w = Math.max(200, s.length * 7.1 + 30);
    rect(svg, x, y, w, 26, { rx: 13, stroke: RED, 'stroke-width': 1.2 });
    t(svg, x + 15, y + 17.5, s, { size: 12, weight: 700, fill: RED });
  }
  function along(pts, u) {
    let L = 0; const seg = [];
    for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); L += l; }
    let d = clamp(u, 0, 1) * L;
    for (let i = 0; i < seg.length; i++) { if (d <= seg[i]) { const k = seg[i] ? d / seg[i] : 0; return [lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)]; } d -= seg[i]; }
    return pts[pts.length - 1];
  }
  // a clickable group: hover outlines it red (see .s2-hit in styles.css)
  function hit(p, x, y, w, h, fn) {
    const gg = g(p, { class: 's2-hit' });
    rect(gg, x, y, w, h, { fill: 'transparent', stroke: 'transparent', 'stroke-width': 2, rx: 4 });
    gg.addEventListener('click', fn);
    return gg;
  }
  function button(p, x, y, w, label, on, fn) {
    const b = g(p, { class: 's2-hit', style: 'cursor:pointer' });
    rect(b, x, y, w, 26, { rx: 13, fill: on ? '#2b323b' : '#fff', stroke: on ? '#2b323b' : LINE });
    t(b, x + w / 2, y + 17.5, label, { anchor: 'middle', size: 12, weight: 600, fill: on ? '#fff' : INK });
    b.addEventListener('click', fn);
    return b;
  }
  function bitBox(p, x, y, w, h, v, o) {
    o = o || {};
    const r = rect(p, x - w / 2, y - h / 2, w, h, { rx: 3, fill: v ? '#fdecec' : '#fff', stroke: v ? RED : (o.stroke || LINE), 'stroke-width': v ? 1.4 : 1 });
    const s = t(p, x, y + 5, String(v), { anchor: 'middle', mono: true, size: o.size || 15, weight: 700, fill: v ? RED : SOFT });
    return { r, s, set(nv) { r.setAttribute('fill', nv ? '#fdecec' : '#fff'); r.setAttribute('stroke', nv ? RED : (o.stroke || LINE)); r.setAttribute('stroke-width', nv ? 1.4 : 1); s.textContent = String(nv); s.setAttribute('fill', nv ? RED : SOFT); } };
  }

  /* ============================================================ 1. GPU DIE ===== */
  // GV100: 6 GPCs × 7 TPCs × 2 SMs = 84 SMs (80 enabled on V100); L2 in the middle;
  // eight 512-bit memory controllers (4,096 bits) to four HBM2 stacks.
  const DIE = { x: 170, y: 74, w: 560, h: 440 };
  const GPC = [];   // [x, y, w, h]
  (function () {
    const gw = 152, gh = 168, gx0 = DIE.x + 44, gap = 12;
    for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) GPC.push([gx0 + c * (gw + gap), r === 0 ? DIE.y + 38 : DIE.y + 236, gw, gh]);
  })();
  const SMPOS = [];   // per SM: [x, y, w, h, gpc]
  GPC.forEach(([x, y, w, h], gi) => {
    const sw = 16, sh = 64, gx = 4.6;
    for (let c = 0; c < 7; c++) for (let r = 0; r < 2; r++) SMPOS.push([x + 7 + c * (sw + gx), y + 24 + r * (sh + 8), sw, sh, gi]);
  });
  const OFF = [5, 20, 47, 76];          // 4 of 84 switched off (positions illustrative)
  const PICK = 30;                       // the SM we open
  const DIE_STEPS = [
    { name: 'The die at a glance', text: 'A GPU die is a city of identical workers called streaming multiprocessors (SMs). Volta V100 has 84 of them in six groups (GPCs), a shared L2 cache across the middle, and memory controllers along the edges that talk to the HBM stacks.', num: '84 SMs (80 switched on in V100) · 6 GPCs × 7 TPCs × 2 SMs · 815 mm² · 21 billion transistors' },
    { name: 'Weights arrive', text: 'The weights come in from the four HBM2 stacks through the memory controllers and are kept in the L2 cache, where every SM can reach them.', num: 'Eight 512-bit memory controllers = a 4,096-bit path to HBM2' },
    { name: 'Cut into tiles', text: 'One big matrix multiplication is cut into small tiles. The GigaThread engine hands each tile — a block of threads — to a free SM.' },
    { name: 'All SMs at once', text: 'Every SM works on its own tile at the same time. Nothing here is fast on its own; the speed comes from 80 SMs doing the same thing side by side.' },
    { name: 'Results out', text: 'Finished tiles go back through the L2 cache and the memory controllers to HBM, ready for the next layer.' }
  ];
  function drawDie(svg, a) {
    kit(a); defs(svg);
    const s = a.sub;
    head(svg, 'Level 5 · GPU die (example: Volta V100)', 'A city of 84 streaming multiprocessors');
    // HBM stacks
    const hbm = [[52, 150], [52, 330], [770, 150], [770, 330]];
    hbm.forEach(([x, y], i) => {
      const gg = g(svg, { filter: 'url(#c2sh)' });
      for (let k = 0; k < 4; k++) rect(gg, x + k * 1.5, y - k * 4, 78, 96, { fill: k === 3 ? '#e9ecef' : '#dfe3e7', stroke: '#8d96a0' });
      t(svg, x + 41, y + 44, 'HBM2', { anchor: 'middle', size: 11, weight: 700, fill: MID });
      t(svg, x + 41, y + 60, `stack ${i + 1}`, { anchor: 'middle', size: 10, fill: SOFT });
    });
    // die
    rect(svg, DIE.x, DIE.y, DIE.w, DIE.h, { fill: '#fbfaf7', stroke: INK, 'stroke-width': 1.6, rx: 3, filter: 'url(#c2sh)' });
    rect(svg, DIE.x + 46, DIE.y + 8, DIE.w - 92, 22, { fill: PAPER, stroke: LINE });
    t(svg, DIE.x + DIE.w / 2, DIE.y + 23, 'PCI Express · GigaThread engine (hands out the work)', { anchor: 'middle', size: 10.5, fill: MID });
    rect(svg, DIE.x + 46, DIE.y + DIE.h - 30, DIE.w - 92, 22, { fill: PAPER, stroke: LINE });
    t(svg, DIE.x + DIE.w / 2, DIE.y + DIE.h - 15, 'NVLink (to other GPUs)', { anchor: 'middle', size: 10.5, fill: MID });
    // memory controllers (4 each side)
    const mcs = [];
    for (let i = 0; i < 4; i++) {
      [DIE.x + 8, DIE.x + DIE.w - 36].forEach((x, side) => {
        const y = DIE.y + 40 + i * 98;
        rect(svg, x, y, 28, 86, { fill: '#eef1f3', stroke: '#8d96a0' });
        t(svg, x + 14, y + 47, 'MC', { anchor: 'middle', size: 9.5, weight: 700, fill: MID });
        mcs.push([x + (side ? 0 : 28), y + 43, side]);
      });
    }
    // L2
    const l2 = [DIE.x + 46, DIE.y + 210, DIE.w - 92, 22];
    rect(svg, ...l2, { fill: '#f1ede3', stroke: '#9c8f6e' });
    t(svg, DIE.x + DIE.w / 2, DIE.y + 225, 'L2 cache — shared by all SMs', { anchor: 'middle', size: 11, weight: 600, fill: '#6b5f42' });
    // GPCs and SMs
    GPC.forEach(([x, y, w, h], i) => {
      rect(svg, x, y, w, h, { fill: '#fff', stroke: LINE, rx: 2 });
      t(svg, x + 6, y + 15, `GPC ${i + 1}`, { size: 9.5, weight: 700, fill: SOFT });
    });
    const smRects = SMPOS.map(([x, y, w, h], i) => {
      const off = OFF.indexOf(i) !== -1;
      return rect(svg, x, y, w, h, { fill: off ? 'url(#c2hatch)' : '#f3f4f6', stroke: off ? LINE : '#8d96a0', 'stroke-width': 0.8, rx: 1.5 });
    });
    rect(svg, DIE.x + DIE.w - 150, DIE.y + DIE.h + 9, 12, 14, { fill: 'url(#c2hatch)', stroke: LINE });
    t(svg, DIE.x + DIE.w - 132, DIE.y + DIE.h + 20, 'switched off in V100 (positions illustrative)', { size: 9.5, fill: SOFT });
    // the SM we open
    const [px, py, pw, ph] = SMPOS[PICK];
    const pick = rect(svg, px - 2, py - 2, pw + 4, ph + 4, { fill: 'none', stroke: RED, 'stroke-width': 2, rx: 2 });
    pick.classList.add('s2-go');
    line(svg, px + pw + 2, py + 10, 744, 96, RED, 1, { 'stroke-dasharray': '3 3' });
    t(svg, 748, 92, 'one SM →', { size: 11, weight: 700, fill: RED });
    t(svg, 748, 106, 'click to open', { size: 10, fill: SOFT });
    hit(svg, px - 6, py - 6, pw + 12, ph + 12, () => a.go(1));
    // scale bar
    t(svg, DIE.x, DIE.y + DIE.h + 20, 'die area ≈ 815 mm²', { size: 10.5, fill: SOFT });
    nowPill(svg, 250, 548, `NOW › ${s + 1}. ${DIE_STEPS[s].name}`);
    // animation
    const pk = []; for (let i = 0; i < 16; i++) pk.push(dot(svg, 3.6));
    const hide = () => pk.forEach(d => at(d, -99, -99));
    const l2y = l2[1] + 11;
    const tiles = SMPOS.map((_, i) => i).filter(i => OFF.indexOf(i) === -1);
    return T => {
      hide();
      smRects.forEach((r, i) => { if (OFF.indexOf(i) === -1) r.setAttribute('fill', '#f3f4f6'); });
      if (s === 1 || s === 4) {
        pk.forEach((d, i) => {
          const m = mcs[i % 8], hb = hbm[[0, 2, 0, 2, 1, 3, 1, 3][i % 8]];
          const p0 = [hb[0] + (m[2] ? 0 : 78), hb[1] + 48], p1 = [m[0], m[1]], p2 = [m[2] ? m[0] - 40 : m[0] + 40, l2y], p3 = [DIE.x + 120 + (i * 37) % 320, l2y];
          const pts = s === 1 ? [p0, p1, p2, p3] : [p3, p2, p1, p0];
          const [x, y] = along(pts, ((T * 0.35 + i / 16) % 1));
          at(d, x, y);
        });
      }
      if (s === 2) {
        pk.forEach((d, i) => {
          const sm = SMPOS[tiles[(i * 5 + Math.floor(T * 0.5) * 16) % tiles.length]];
          const u = ((T * 0.5 + i / 16) % 1);
          const [x, y] = along([[DIE.x + 140 + (i * 23) % 280, l2y], [sm[0] + sm[2] / 2, sm[1] + sm[3] / 2]], ease(u));
          at(d, x, y);
        });
        const lit = Math.floor(T * 14) % tiles.length;
        for (let k = 0; k < Math.min(tiles.length, T * 14); k++) smRects[tiles[k]].setAttribute('fill', '#fdecec');
        void lit;
      }
      if (s === 3) tiles.forEach((i, k) => smRects[i].setAttribute('fill', Math.sin(T * 5 + k * 0.7) > 0.2 ? '#fbd5d5' : '#fdecec'));
      if (s === 4) tiles.forEach(i => smRects[i].setAttribute('fill', '#fdecec'));
    };
  }

  /* ============================================================ 2. SM ===== */
  // Volta SM: 4 processing blocks; each: L0 I-cache, warp scheduler + dispatch, 64 KB register file,
  // 8 FP64, 16 INT32, 16 FP32, 2 tensor cores, LD/ST, SFU. Shared: L1 I-cache, 128 KB L1 data / shared memory.
  const SM_STEPS = [
    { name: 'Four processing blocks', text: 'An SM is four identical processing blocks. Each has its own scheduler, its own registers, ordinary cores (FP32, INT32, FP64) and two tensor cores. Below them, the four share an L1 cache / shared memory.', num: 'per SM: 64 FP32 · 64 INT32 · 32 FP64 cores · 8 tensor cores · 256 KB registers · 128 KB L1 / shared' },
    { name: 'Tile into shared memory', text: 'The SM pulls its tile of A and B from the L2 cache into its fast shared memory.' },
    { name: 'Into the registers', text: 'Pieces of the tile are loaded into the register files of the four blocks — the registers sit right next to the tensor cores.' },
    { name: 'One instruction, a whole piece', text: 'A warp of 32 threads issues one matrix-multiply instruction for a whole piece of the tile. The block’s two tensor cores work through it, 4×4×4 at a time; the ordinary cores are not needed for it.' },
    { name: 'Results back', text: 'The answers go back into the registers, then to shared memory and out to L2 when the tile is done.' }
  ];
  function drawSM(svg, a) {
    kit(a); defs(svg);
    const s = a.sub;
    head(svg, 'Level 6 · One streaming multiprocessor (Volta)', 'Four blocks, eight tensor cores');
    const X = 150, Y = 70, W = 600, H = 462;
    rect(svg, X, Y, W, H, { fill: '#fbfaf7', stroke: INK, 'stroke-width': 1.5, rx: 4, filter: 'url(#c2sh)' });
    rect(svg, X + 12, Y + 10, W - 24, 20, { fill: PAPER, stroke: LINE });
    t(svg, X + W / 2, Y + 24, 'L1 instruction cache', { anchor: 'middle', size: 10.5, fill: MID });
    const blocks = [];
    for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) {
      const bx = X + 12 + c * 294, by = Y + 38 + r * 184, bw = 282, bh = 176;
      rect(svg, bx, by, bw, bh, { fill: '#fff', stroke: '#8d96a0', rx: 3 });
      t(svg, bx + 8, by + 14, `Processing block ${r * 2 + c + 1}`, { size: 9.5, weight: 700, fill: SOFT });
      rect(svg, bx + 8, by + 20, bw - 16, 14, { fill: PAPER, stroke: LINE }); t(svg, bx + bw / 2, by + 31, 'L0 instruction cache', { anchor: 'middle', size: 8.5, fill: SOFT });
      const ws = rect(svg, bx + 8, by + 38, bw - 16, 16, { fill: '#eef1f3', stroke: '#8d96a0' }); t(svg, bx + bw / 2, by + 50, 'Warp scheduler · dispatch (32 threads)', { anchor: 'middle', size: 9, fill: MID });
      const rf = rect(svg, bx + 8, by + 58, bw - 16, 20, { fill: '#f1ede3', stroke: '#9c8f6e' }); t(svg, bx + bw / 2, by + 72, 'Register file · 64 KB', { anchor: 'middle', size: 9.5, weight: 600, fill: '#6b5f42' });
      // ordinary cores: FP64 ×8 (2 cols × 4), INT32 ×16, FP32 ×16 (4 × 4)
      const grid = (x0, n, cols, lab) => {
        for (let i = 0; i < n; i++) rect(svg, x0 + (i % cols) * 11, by + 96 + Math.floor(i / cols) * 11, 9, 9, { fill: '#f3f4f6', stroke: '#a9b0b8', 'stroke-width': 0.6 });
        t(svg, x0, by + 92, lab, { size: 8, weight: 700, fill: SOFT });
      };
      grid(bx + 10, 8, 2, 'FP64'); grid(bx + 40, 16, 4, 'INT32'); grid(bx + 92, 16, 4, 'FP32');
      const tcs = [0, 1].map(k => {
        const tx0 = bx + 148 + k * 64, ty0 = by + 86;
        const r0 = rect(svg, tx0, ty0, 58, 58, { fill: '#fff', stroke: INK, 'stroke-width': 1.2, rx: 2 });
        for (let q = 1; q < 4; q++) { line(svg, tx0 + q * 14.5, ty0 + 4, tx0 + q * 14.5, ty0 + 54, '#e2e0da', 0.6); line(svg, tx0 + 4, ty0 + q * 14.5, tx0 + 54, ty0 + q * 14.5, '#e2e0da', 0.6); }
        t(svg, tx0 + 29, ty0 + 33, 'Tensor', { anchor: 'middle', size: 9.5, weight: 700 });
        t(svg, tx0 + 29, ty0 + 44, 'core', { anchor: 'middle', size: 9.5, weight: 700 });
        return r0;
      });
      rect(svg, bx + 8, by + 150, bw - 16, 16, { fill: PAPER, stroke: LINE }); t(svg, bx + bw / 2, by + 162, 'LD/ST · SFU (special functions)', { anchor: 'middle', size: 8.5, fill: SOFT });
      blocks.push({ bx, by, bw, bh, ws, rf, tcs });
    }
    const sh = [X + 12, Y + 408, W - 24, 22];
    rect(svg, ...sh, { fill: '#f1ede3', stroke: '#9c8f6e' });
    t(svg, X + W / 2, Y + 423, '128 KB L1 data cache / shared memory', { anchor: 'middle', size: 11, weight: 600, fill: '#6b5f42' });
    rect(svg, X + 12, Y + 434, W - 24, 18, { fill: PAPER, stroke: LINE });
    t(svg, X + W / 2, Y + 447, 'Texture units', { anchor: 'middle', size: 9.5, fill: SOFT });
    // pick one tensor core
    const T0 = blocks[0].tcs[0];
    T0.classList.add('s2-go');
    t(svg, 770, 150, 'one tensor core', { size: 11, weight: 700, fill: RED });
    t(svg, 770, 164, 'click to open →', { size: 10, fill: SOFT });
    line(svg, blocks[0].bx + 206, blocks[0].by + 100, 766, 146, RED, 1, { 'stroke-dasharray': '3 3' });
    hit(svg, blocks[0].bx + 144, blocks[0].by + 82, 66, 66, () => a.go(1));
    t(svg, 770, 470, 'from / to', { size: 10, fill: SOFT }); t(svg, 770, 484, 'the L2 cache ↕', { size: 10, fill: SOFT });
    nowPill(svg, 250, 548, `NOW › ${s + 1}. ${SM_STEPS[s].name}`);
    const pk = []; for (let i = 0; i < 12; i++) pk.push(dot(svg, 3.4));
    return T => {
      pk.forEach(d => at(d, -99, -99));
      blocks.forEach(b => { b.tcs.forEach(r => r.setAttribute('fill', '#fff')); b.ws.setAttribute('fill', '#eef1f3'); b.rf.setAttribute('fill', '#f1ede3'); });
      if (s === 1) pk.forEach((d, i) => { const u = (T * 0.45 + i / 12) % 1; const [x, y] = along([[790, 500], [X + W - 40, sh[1] + 11], [X + 40 + (i * 47) % 520, sh[1] + 11]], u); at(d, x, y); });
      if (s === 2) pk.forEach((d, i) => { const b = blocks[i % 4]; const u = (T * 0.45 + i / 12) % 1; const [x, y] = along([[b.bx + 60 + (i * 31) % 160, sh[1]], [b.bx + 60 + (i * 31) % 160, b.by + 68]], ease(u)); at(d, x, y); });
      if (s === 3) blocks.forEach((b, k) => {
        const on = Math.sin(T * 4 + k) > -0.2;
        b.ws.setAttribute('fill', on ? '#fdecec' : '#eef1f3');
        b.tcs.forEach(r => r.setAttribute('fill', Math.sin(T * 6 + k) > 0 ? '#fbd5d5' : '#fdecec'));
      });
      if (s === 3) pk.forEach((d, i) => { const b = blocks[i % 4], k = Math.floor(i / 4) % 2; const u = (T * 0.8 + i / 12) % 1; const [x, y] = along([[b.bx + 150 + k * 64, b.by + 70], [b.bx + 177 + k * 64, b.by + 112]], u); at(d, x, y); });
      if (s === 4) pk.forEach((d, i) => { const b = blocks[i % 4], k = Math.floor(i / 4) % 2; const u = (T * 0.45 + i / 12) % 1; const [x, y] = along([[b.bx + 177 + k * 64, b.by + 112], [b.bx + 177 + k * 64, b.by + 68], [b.bx + 177 + k * 64, sh[1] + 11], [790, 500]], u); at(d, x, y); });
    };
  }

  /* ============================================================ 3. TENSOR CORE ===== */
  const A = [[1, 2, 0, 1], [0, 1, 3, 2], [2, 0, 1, 1], [1, 1, 0, 2]];
  const B = [[2, 0, 1, 1], [1, 3, 0, 2], [0, 1, 2, 1], [1, 0, 1, 3]];
  const Cm = [[1, 0, 0, 1], [0, 2, 1, 0], [1, 0, 0, 2], [0, 1, 1, 0]];
  const D = A.map((row, i) => B[0].map((_, j) => row.reduce((s, a, k) => s + a * B[k][j], 0) + Cm[i][j]));
  let pickCell = [1, 2];
  // Volta V100 numbers for the scale-up
  const FMA_TC = 64, TC_SM = 8, SMS = 80, TFLOPS = 125;
  const PER_CLK = FMA_TC * TC_SM * SMS * 2;           // FLOPs per clock (an FMA = 2 FLOPs)
  const CLOCK = TFLOPS * 1e12 / PER_CLK;              // implied clock, Hz
  const TC_STEPS = [
    { name: 'Load A, B and C', text: 'A tensor core computes D = A × B + C for 4×4 matrices. Picture a cube: A on the left wall, B on the right wall, C on the floor. The 4 × 4 × 4 = 64 small cubes inside are 64 multipliers.', num: 'Volta tensor core: 4×4×4 — FP16 inputs, FP32 sums' },
    { name: '64 multiplies at once', text: 'Each small cube multiplies the A value on its row by the B value on its column. All 64 multiply in the same clock tick — each one is a multiply like our 1.25 × 0.75.' },
    { name: 'Add down each column', text: 'The four products stacked above each floor square fall down and are added together, plus C. Sixteen sums finish at once: the matrix D.' },
    { name: 'One cell, up close', text: 'Click any square on the floor. Its value is one row of A times one column of B, plus C: four multiplies and four adds.' },
    { name: 'Scale it up', text: 'One tensor core does 64 multiply-adds per clock. Multiply by everything on the chip and the clock rate, and you get the number on the box.', num: `64 × 8 per SM × 80 SMs = ${(FMA_TC * TC_SM * SMS).toLocaleString('en-US')} multiply-adds per clock` }
  ];
  function drawTC(svg, a) {
    kit(a); defs(svg);
    const s = a.sub;
    head(svg, 'Level 7 · Tensor core (Volta)', 'D = A × B + C, all in one clock');
    const S = 44, ca = S * 0.866, cb = S * 0.5, ox = 270, oy = 248;
    const P = (i, j, k) => [ox + (j - i) * ca, oy + (i + j) * cb - k * S];
    const poly = (p, pts, o) => el('polygon', Object.assign({ points: pts.map(q => q.map(v => v.toFixed(1)).join(',')).join(' '), fill: '#fff', stroke: LINE, 'stroke-width': 0.8 }, o || {}), p);
    // walls and floor
    const wallA = [], wallB = [], floor = [];
    for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) {
      const q = poly(svg, [P(i, 0, k), P(i + 1, 0, k), P(i + 1, 0, k + 1), P(i, 0, k + 1)], { fill: '#f7f3ea', stroke: '#cdbf9b' });
      const c = P(i + 0.5, 0, k + 0.5); const tt = t(svg, c[0], c[1] + 4, String(A[i][k]), { anchor: 'middle', mono: true, size: 12, weight: 700, fill: '#6b5f42' });
      wallA.push({ i, k, q, tt });
    }
    for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) {
      const q = poly(svg, [P(0, j, k), P(0, j + 1, k), P(0, j + 1, k + 1), P(0, j, k + 1)], { fill: '#eef2f6', stroke: '#a9b6c4' });
      const c = P(0, j + 0.5, k + 0.5); const tt = t(svg, c[0], c[1] + 4, String(B[k][j]), { anchor: 'middle', mono: true, size: 12, weight: 700, fill: '#2f5a6b' });
      wallB.push({ j, k, q, tt });
    }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const q = poly(svg, [P(i, j, 0), P(i, j + 1, 0), P(i + 1, j + 1, 0), P(i + 1, j, 0)], { fill: '#fff', stroke: '#b9b5ab' });
      const c = P(i + 0.5, j + 0.5, 0); const tt = t(svg, c[0], c[1] + 4, '', { anchor: 'middle', mono: true, size: 12, weight: 700 });
      q.style.cursor = 'pointer'; tt.style.pointerEvents = 'none';
      q.addEventListener('click', () => { pickCell = [i, j]; a.pause(); if (s !== 3) a.step(3); else redrawPick(); });
      floor.push({ i, j, q, tt });
    }
    // labels
    const la = P(4.3, 0, 2.2); t(svg, la[0] - 10, la[1], 'A', { anchor: 'end', serif: true, size: 22, weight: 700, fill: '#6b5f42' });
    const lb = P(0, 4.3, 2.2); t(svg, lb[0] + 10, lb[1], 'B', { serif: true, size: 22, weight: 700, fill: '#2f5a6b' });
    const lc = P(4.2, 4.2, 0); t(svg, lc[0], lc[1] + 26, s >= 2 ? 'floor: D = A × B + C' : 'floor: C', { anchor: 'middle', size: 12, weight: 700 });
    // 64 small cubes (drawn back to front)
    const cubes = [];
    const order = []; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) order.push([i, j, k]);
    order.sort((u, v) => (u[0] + u[1]) - (v[0] + v[1]) || u[2] - v[2]);
    order.forEach(([i, j, k]) => {
      const h = 0.27, c = [i + 0.5, j + 0.5, k + 0.5];
      const cg = g(svg);
      const top = poly(cg, [P(c[0] - h, c[1] - h, c[2] + h), P(c[0] - h, c[1] + h, c[2] + h), P(c[0] + h, c[1] + h, c[2] + h), P(c[0] + h, c[1] - h, c[2] + h)], { fill: '#ffffff', stroke: '#9aa3ad', 'stroke-width': 0.6 });
      const lf = poly(cg, [P(c[0] + h, c[1] - h, c[2] + h), P(c[0] + h, c[1] + h, c[2] + h), P(c[0] + h, c[1] + h, c[2] - h), P(c[0] + h, c[1] - h, c[2] - h)], { fill: '#e9ecef', stroke: '#9aa3ad', 'stroke-width': 0.6 });
      const rf = poly(cg, [P(c[0] - h, c[1] + h, c[2] + h), P(c[0] + h, c[1] + h, c[2] + h), P(c[0] + h, c[1] + h, c[2] - h), P(c[0] - h, c[1] + h, c[2] - h)], { fill: '#dde1e6', stroke: '#9aa3ad', 'stroke-width': 0.6 });
      cg.setAttribute('opacity', 0.55);
      cubes.push({ i, j, k, cg, top, lf, rf, base: P(c[0], c[1], c[2]) });
    });
    // side panel: the matrices
    const mat = (x, y, M, lab, col, dim) => {
      t(svg, x, y - 8, lab, { size: 11, weight: 700, fill: col });
      const cells = [];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const r = rect(svg, x + j * 24, y + i * 22, 22, 20, { fill: '#fff', stroke: LINE, 'stroke-width': 0.8 });
        const v = t(svg, x + j * 24 + 11, y + i * 22 + 14.5, dim ? '' : String(M[i][j]), { anchor: 'middle', mono: true, size: 11.5, weight: 600, fill: col });
        cells.push({ r, v, i, j });
      }
      return cells;
    };
    const PX = 570;
    let mA, mB, mC, mD;
    if (s < 4) {
      mA = mat(PX, 92, A, 'A', '#6b5f42'); mB = mat(PX + 118, 92, B, 'B', '#2f5a6b');
      mC = mat(PX, 214, Cm, 'C', MID); mD = mat(PX + 118, 214, D, 'D = A × B + C', RED, s < 2);
      t(svg, PX + 104, 140, '×', { anchor: 'middle', size: 16, fill: SOFT }); t(svg, PX + 104, 262, '+', { anchor: 'middle', size: 16, fill: SOFT });
    }
    const read1 = t(svg, PX, 340, '', { size: 12, weight: 700 });
    const read2 = t(svg, PX, 364, '', { mono: true, size: 11.5 });
    const read3 = t(svg, PX, 384, '', { mono: true, size: 11.5 });
    const read4 = t(svg, PX, 410, '', { size: 11.5, fill: SOFT });
    // scale-up ladder
    if (s === 4) {
      const rows = [
        ['one tensor core', `${FMA_TC} multiply-adds`, 'per clock'],
        ['× 8 per SM', `${(FMA_TC * TC_SM).toLocaleString('en-US')}`, 'per clock'],
        ['× 80 SMs', `${(FMA_TC * TC_SM * SMS).toLocaleString('en-US')}`, 'per clock'],
        ['× 2 (multiply + add)', `${PER_CLK.toLocaleString('en-US')} FLOPs`, 'per clock'],
        [`× ≈ ${(CLOCK / 1e9).toFixed(2)} billion clocks/s`, `≈ ${TFLOPS} TFLOPS`, 'NVIDIA’s V100 tensor rating']
      ];
      rows.forEach((r, k) => {
        const y = 100 + k * 62;
        const box = rect(svg, PX - 10, y - 24, 320, 50, { fill: k === 4 ? '#fdecec' : '#fff', stroke: k === 4 ? RED : LINE, rx: 4, opacity: 0 });
        const a1 = t(svg, PX, y - 6, r[0], { size: 11, fill: SOFT, opacity: 0 });
        const a2 = t(svg, PX, y + 15, r[1], { mono: true, size: 16, weight: 700, fill: k === 4 ? RED : INK, opacity: 0 });
        const a3 = t(svg, PX + 300, y + 15, r[2], { anchor: 'end', size: 10, fill: SOFT, opacity: 0 });
        cubes.push({ fade: [box, a1, a2, a3], k });
      });
      t(svg, PX - 10, 432, `${TFLOPS} TFLOPS ÷ ${PER_CLK.toLocaleString('en-US')} FLOPs per clock = ${(CLOCK / 1e9).toFixed(2)} GHz.`, { size: 10.5, fill: SOFT });
      t(svg, PX - 10, 448, 'Newer GPUs keep the same idea with bigger tiles per clock.', { size: 10.5, fill: SOFT });
    }
    nowPill(svg, 250, 548, `NOW › ${s + 1}. ${TC_STEPS[s].name}`);
    function redrawPick() {
      const [pi, pj] = pickCell;
      wallA.forEach(w => { const on = s >= 3 && w.i === pi; w.q.setAttribute('fill', on ? '#f3dcc0' : '#f7f3ea'); w.q.setAttribute('stroke', on ? '#a0763c' : '#cdbf9b'); });
      wallB.forEach(w => { const on = s >= 3 && w.j === pj; w.q.setAttribute('fill', on ? '#cfe0ee' : '#eef2f6'); w.q.setAttribute('stroke', on ? '#3d7fa6' : '#a9b6c4'); });
      floor.forEach(f => {
        const on = s >= 3 && f.i === pi && f.j === pj;
        f.q.setAttribute('fill', on ? '#fdecec' : '#fff'); f.q.setAttribute('stroke', on ? RED : '#b9b5ab'); f.q.setAttribute('stroke-width', on ? 1.6 : 0.8);
        f.tt.textContent = s >= 2 ? String(D[f.i][f.j]) : String(Cm[f.i][f.j]);
        f.tt.setAttribute('fill', s >= 2 ? RED : MID);
      });
      if (mA) {
        mA.forEach(c => c.r.setAttribute('fill', s >= 3 && c.i === pi ? '#f3dcc0' : '#fff'));
        mB.forEach(c => c.r.setAttribute('fill', s >= 3 && c.j === pj ? '#cfe0ee' : '#fff'));
        mC.forEach(c => c.r.setAttribute('fill', s >= 3 && c.i === pi && c.j === pj ? '#eee' : '#fff'));
        mD.forEach(c => { const on = s >= 3 && c.i === pi && c.j === pj; c.r.setAttribute('fill', on ? '#fdecec' : '#fff'); c.r.setAttribute('stroke', on ? RED : LINE); });
      }
      if (s === 3) {
        const terms = [0, 1, 2, 3].map(k => `${A[pi][k]}×${B[k][pj]}`);
        read1.textContent = `D[${pi + 1}][${pj + 1}] = row ${pi + 1} of A · column ${pj + 1} of B + C[${pi + 1}][${pj + 1}]`;
        read2.textContent = `= ${terms.join(' + ')} + ${Cm[pi][pj]}`;
        read3.textContent = `= ${[0, 1, 2, 3].map(k => A[pi][k] * B[k][pj]).join(' + ')} + ${Cm[pi][pj]} = ${D[pi][pj]}`;
        read4.textContent = 'click another floor square to try it';
      } else if (s === 1) { read1.textContent = '64 products, one clock'; read4.textContent = 'each cube: A[i][k] × B[k][j]'; }
      else if (s === 2) { read1.textContent = '16 columns of 4 products'; read4.textContent = 'each column + C = one square of D'; }
      else if (s === 0) { read1.textContent = 'inputs in place'; read4.textContent = 'small integers here; FP16 numbers in a real one'; }
    }
    redrawPick();
    return T => {
      const [pi, pj] = pickCell;
      cubes.forEach(c => {
        if (c.fade) { const on = T > 0.5 + c.k * 0.9; c.fade.forEach(n => n.setAttribute('opacity', on ? 1 : 0)); return; }
        let op = s === 0 ? 0.22 : 0.35, fill = '#ffffff', tr = '';
        if (s === 1) { const ph = Math.sin(T * 5 + (c.i + c.j + c.k)); op = 0.95; fill = ph > 0 ? '#fbd5d5' : '#fdecec'; }
        if (s === 2) { const u = clamp((T % 4) / 2.5, 0, 1); op = 1 - u * 0.75; fill = '#fbd5d5'; tr = `translate(0,${(ease(u) * (c.k + 0.5) * S).toFixed(1)})`; }
        if (s === 3) { const on = c.i === pi && c.j === pj; op = on ? 1 : 0.18; fill = on ? '#fbd5d5' : '#fff'; }
        if (s === 4) op = 0.25;
        c.cg.setAttribute('opacity', op.toFixed(2)); c.top.setAttribute('fill', fill); c.cg.setAttribute('transform', tr);
      });
    };
  }

  /* ============================================================ 4. MULTIPLIER ===== */
  let MA = [1, 0, 1, 0], MB = [1, 1, 0, 0];   // LSB first: A = 0101 = 5, B = 0011 = 3  (→ 101 × 11, like 1.01₂ × 1.1₂)
  let FA = { a: 1, b: 1, c: 0 };
  let BITS = 4;
  const val = v => v.reduce((s, b, i) => s + (b << i), 0);
  const binStr = (v, n) => v.toString(2).padStart(n, '0');
  // ripple-carry array multiplier, n bits: returns partial products, adders and the product
  function arrayMul(Av, Bv) {
    const n = Av.length;
    const pp = Bv.map(b => Av.map(a => a & b));        // pp[k][p] → column k + p
    let run = {}; for (let p = 0; p < n; p++) run[p] = pp[0][p];
    const prod = {}; prod[0] = run[0]; delete run[0];
    const rows = [];
    for (let k = 1; k < n; k++) {
      let carry = null; const cells = []; const nr = {};
      for (let p = 0; p < n; p++) {
        const c = k + p, x = run[c] || 0, y = pp[k][p];
        let sum, cout;
        if (carry === null) { sum = x ^ y; cout = x & y; cells.push({ c, x, y, cin: null, sum, cout, half: true }); }
        else { sum = x ^ y ^ carry; cout = (x & y) | ((x ^ y) & carry); cells.push({ c, x, y, cin: carry, sum, cout, half: false }); }
        carry = cout; nr[c] = sum;
      }
      nr[k + n] = carry; prod[k] = nr[k]; delete nr[k]; run = nr; rows.push(cells);
    }
    Object.keys(run).forEach(c => { prod[c] = run[c]; });
    const P = []; for (let c = 0; c < 2 * n; c++) P.push(prod[c] || 0);
    return { pp, rows, P };
  }
  // gate count and longest chain (each gate = one step) for the same design, n bits
  function mulStats(n) {
    let run = {}; for (let p = 0; p < n; p++) run[p] = 1;
    const prod = { 0: 1 }; delete run[0];
    for (let k = 1; k < n; k++) {
      let carry = null; const nr = {};
      for (let p = 0; p < n; p++) {
        const c = k + p, ta = run[c] || 0, tb = 1;
        let s, co;
        if (carry === null) { s = Math.max(ta, tb) + 1; co = s; }
        else { const x1 = Math.max(ta, tb) + 1; s = Math.max(x1, carry) + 1; co = Math.max(Math.max(ta, tb) + 1, Math.max(x1, carry) + 1) + 1; }
        carry = co; nr[c] = s;
      }
      nr[k + n] = carry; prod[k] = nr[k]; delete nr[k]; run = nr;
    }
    Object.keys(run).forEach(c => { prod[c] = run[c]; });
    const depth = Math.max(...Object.values(prod));
    return { and: n * n, ha: n - 1, fa: (n - 1) * (n - 1), gates: n * n + 2 * (n - 1) + 5 * (n - 1) * (n - 1), depth };
  }
  const MUL_STEPS = [
    { name: 'Long multiplication', text: 'Binary multiplication is the long multiplication from school, only easier: a 1 in the bottom number copies the top number, a 0 gives all zeros. Then add the shifted rows. Click the bits to change the numbers.', num: '101 × 11 = 1111 — the same as our fractions: 1.01₂ × 1.1₂ = 1.111₂' },
    { name: 'AND gates make the rows', text: 'Copy-or-zero is exactly what an AND gate does: a bit of A AND a bit of B. Sixteen AND gates make all four rows at once.' },
    { name: 'Adders add the rows', text: 'Three rows of adders add the shifted rows. Each adder passes its carry (gold) to its left neighbour, so the answer ripples across — this chain of carries is the slowest part.' },
    { name: 'Inside one adder', text: 'A full adder adds three bits: A, B and a carry in. 1 + 1 = 10 in binary — write 0, carry 1, just like 5 + 5 = 10 in decimal. It takes two XOR, two AND and one OR gate. Flip the switches.' },
    { name: 'Bigger multipliers', text: 'Real multipliers are wider. Doubling the bits roughly quadruples the gates, and the carry chain gets longer — which is why real chips use faster adder trees and pipelines.' }
  ];
  function drawMul(svg, a) {
    kit(a); defs(svg);
    const s = a.sub;
    head(svg, 'Level 8 · Inside one multiply', s === 3 ? 'A full adder: three bits in, two bits out' : s === 4 ? 'Scaling up the multiplier' : 'A 4-bit array multiplier');
    const redraw = () => { a.pause(); a.step(s); };
    const X = c => 700 - c * 68;
    nowPill(svg, 250, 556, `NOW › ${s + 1}. ${MUL_STEPS[s].name}`);
    if (s <= 2) {
      const R = arrayMul(MA, MB);
      // inputs
      t(svg, 760, 84, `A = ${val(MA)}`, { size: 12, weight: 700 });
      t(svg, 760, 118, `B = ${val(MB)}`, { size: 12, weight: 700 });
      for (let p = 0; p < 4; p++) {
        const bx = bitBox(svg, X(p), 80, 34, 28, MA[p]);
        hit(svg, X(p) - 17, 66, 34, 28, () => { MA[p] ^= 1; redraw(); }); void bx;
        bitBox(svg, X(p), 114, 34, 28, MB[p]);
        hit(svg, X(p) - 17, 100, 34, 28, () => { MB[p] ^= 1; redraw(); });
      }
      t(svg, X(3) - 50, 86, 'A', { anchor: 'end', size: 13, weight: 700, fill: SOFT });
      t(svg, X(3) - 50, 120, '× B', { anchor: 'end', size: 13, weight: 700, fill: SOFT });
      line(svg, X(7) - 24, 134, X(0) + 24, 134, INK, 1);
      const Pv = val(R.P);
      if (s === 0) {
        R.pp.forEach((row, k) => {
          const y = 166 + k * 44;
          row.forEach((v, p) => bitBox(svg, X(k + p), y, 32, 28, v));
          t(svg, X(k + 3) - 36, y + 5, `b${k} = ${MB[k]}: ${MB[k] ? 'copy A' : 'zeros'}${k ? `, shifted ${k}` : ''}`, { anchor: 'end', size: 11, fill: MB[k] ? RED : SOFT });
        });
        line(svg, X(7) - 24, 334, X(0) + 24, 334, INK, 1);
        R.P.forEach((v, c) => bitBox(svg, X(c), 362, 32, 30, v, { size: 16 }));
        t(svg, X(0) + 40, 368, `= ${Pv}`, { size: 14, weight: 700, fill: RED });
        t(svg, X(7) - 24, 410, `${val(MA)} × ${val(MB)} = ${Pv}   ·   ${binStr(val(MA), 4)} × ${binStr(val(MB), 4)} = ${binStr(Pv, 8)}`, { mono: true, size: 12.5 });
        t(svg, X(7) - 24, 436, 'click any bit of A or B', { size: 11, fill: SOFT });
        return null;
      }
      // array view: PP rows and adder rows
      const Y = { pp: [170, 222, 330, 438], add: [0, 276, 384, 492] };
      const andBoxes = [];
      R.pp.forEach((row, k) => row.forEach((v, p) => {
        const x = X(k + p), y = Y.pp[k];
        const b = bitBox(svg, x, y, 34, 24, v, { size: 13 });
        t(svg, x, y - 15, `a${p}·b${k}`, { anchor: 'middle', size: 8.5, fill: SOFT });
        andBoxes.push(b);
      }));
      t(svg, X(0) + 40, Y.pp[0] + 4, '16 AND gates', { size: 10.5, fill: SOFT });
      // adders
      const cellEls = [];
      R.rows.forEach((cells, r) => {
        const k = r + 1, y = Y.add[k];
        cells.forEach((cell, q) => {
          const x = X(cell.c);
          // inputs: running sum (from above-left lane) and PP bit (from just above)
          const srcY = k === 1 ? Y.pp[0] : Y.add[k - 1];
          line(svg, x - 9, srcY + 13, x - 9, y - 15, LINE, 1);
          line(svg, x + 9, Y.pp[k] + 12, x + 9, y - 15, LINE, 1);
          const box = rect(svg, x - 20, y - 15, 40, 30, { fill: '#fff', stroke: INK, rx: 3 });
          t(svg, x - 16, y - 5, cell.half ? 'HA' : 'FA', { size: 7, weight: 700, fill: SOFT });
          const sv = t(svg, x + 3, y + 8, '', { anchor: 'middle', mono: true, size: 14, weight: 700 });
          // carry out → the next column to the left
          const cx1 = x - 20, cx2 = X(cell.c + 1) + 26;
          const carryEl = path(svg, `M${cx1},${y + 4} L${cx2},${y + 4}`, LINE, 1.2);
          el('polygon', { points: `${cx2 - 6},${y + 4} ${cx2},${y} ${cx2},${y + 8}`, fill: LINE }, svg);
          const cv = t(svg, (cx1 + cx2) / 2, y - 4, '', { anchor: 'middle', size: 9, weight: 700, fill: GOLD });
          cellEls.push({ cell, box, sv, carryEl, cv, order: r * 4 + q });
        });
        t(svg, X(k + 3) - 54, y + 4, `adder row ${k}`, { anchor: 'end', size: 10, fill: SOFT });
      });
      // product
      t(svg, X(7) - 30, 548 - 18, '', {});
      const prodEls = R.P.map((v, c) => { const b = bitBox(svg, X(c), 534, 30, 24, 0, { size: 13 }); return { b, v }; });
      // product drop lines
      for (let c = 0; c < 4; c++) { const y0 = c === 0 ? Y.pp[0] + 13 : Y.add[c] + 15; line(svg, X(c), y0, X(c), 522, '#e2e0da', 1, { 'stroke-dasharray': '2 3' }); }
      const res = t(svg, X(0) + 30, 539, '', { size: 13, weight: 700, fill: RED });
      return T => {
        andBoxes.forEach(b => b.r.setAttribute('opacity', s === 1 ? (0.7 + 0.3 * Math.sin(T * 4)).toFixed(2) : 1));
        const n = s === 1 ? -1 : Math.floor((T - 0.4) / 0.5);
        cellEls.forEach(e => {
          const done = e.order <= n;
          e.sv.textContent = done ? String(e.cell.sum) : '';
          e.sv.setAttribute('fill', e.cell.sum ? RED : SOFT);
          e.box.setAttribute('fill', done && e.cell.sum ? '#fdecec' : '#fff');
          e.box.setAttribute('stroke', e.order === n ? RED : INK);
          const cOn = done && e.cell.cout;
          e.carryEl.setAttribute('stroke', cOn ? GOLD : LINE); e.carryEl.setAttribute('stroke-width', cOn ? 2.2 : 1.2);
          e.cv.textContent = cOn ? 'carry 1' : '';
        });
        const all = n >= 11;
        prodEls.forEach(p => { p.b.set(all ? p.v : 0); if (!all) p.b.s.textContent = '·'; });
        res.textContent = all ? `= ${Pv}` : '';
      };
    }
    if (s === 3) {
      // full adder, gate level
      const xA = 190, yA = 160, yB = 250, yC = 380;
      const sw = (y, key, lab) => {
        const on = FA[key];
        const b = g(svg, { class: 's2-hit', style: 'cursor:pointer' });
        rect(b, xA - 70, y - 18, 64, 36, { rx: 18, fill: on ? '#fdecec' : '#fff', stroke: on ? RED : LINE, 'stroke-width': 1.4 });
        el('circle', { cx: on ? xA - 24 : xA - 52, cy: y, r: 12, fill: on ? RED : '#c8c5bc' }, b);
        t(b, xA - 80, y + 5, lab, { anchor: 'end', size: 13, weight: 700 });
        t(b, xA - 38, y + 34, String(on), { anchor: 'middle', mono: true, size: 12, weight: 700, fill: on ? RED : SOFT });
        b.addEventListener('click', () => { FA[key] ^= 1; redraw(); });
      };
      sw(yA, 'a', 'A'); sw(yB, 'b', 'B'); sw(yC, 'c', 'Carry in');
      const x1 = FA.a ^ FA.b, sum = x1 ^ FA.c, a1 = FA.a & FA.b, a2 = x1 & FA.c, cout = a1 | a2;
      const W = (pts, v) => path(svg, 'M' + pts.map(p => p.join(',')).join(' L'), v ? RED : '#9aa3ad', v ? 2.2 : 1.4);
      const J = (x, y, v) => el('circle', { cx: x, cy: y, r: 3.2, fill: v ? RED : '#9aa3ad' }, svg);
      // gate shapes: left edge x, centre y; inputs at y ± 10; output at x + 52
      const gateBody = (kind, x, y, v) => {
        const d = kind === 'and' ? `M${x},${y - 22} L${x + 28},${y - 22} A22,22 0 0 1 ${x + 28},${y + 22} L${x},${y + 22} Z`
          : `M${x},${y - 22} Q${x + 34},${y - 22} ${x + 52},${y} Q${x + 34},${y + 22} ${x},${y + 22} Q${x + 12},${y} ${x},${y - 22} Z`;
        el('path', { d, fill: v ? '#fdecec' : '#fff', stroke: INK, 'stroke-width': 1.4, filter: 'url(#c2sh)' }, svg);
        if (kind === 'xor') path(svg, `M${x - 7},${y - 22} Q${x + 5},${y} ${x - 7},${y + 22}`, INK, 1.4);
        t(svg, x + 24, y + 4, kind.toUpperCase(), { anchor: 'middle', size: 9.5, weight: 700, fill: MID });
      };
      // A → XOR1 (top) and AND1 (top); B → XOR1 (bottom) and AND1 (bottom)
      W([[xA, yA], [300, yA], [300, 190], [330, 190]], FA.a); W([[262, yA], [262, 440], [330, 440]], FA.a); J(262, yA, FA.a);
      W([[xA, yB], [282, yB], [282, 210], [330, 210]], FA.b); W([[282, yB], [282, 460], [330, 460]], FA.b); J(282, yB, FA.b);
      // x1 = A xor B → XOR2 (top) and AND2 (top)
      W([[382, 200], [440, 200], [440, 250], [520, 250]], x1); W([[440, 250], [440, 340], [520, 340]], x1); J(440, 250, x1);
      // Cin → XOR2 (bottom) and AND2 (bottom)
      W([[xA, yC], [470, yC], [470, 270], [520, 270]], FA.c); W([[470, 360], [520, 360]], FA.c); J(470, 360, FA.c);
      W([[572, 260], [700, 260]], sum);
      W([[572, 350], [612, 350], [612, 410], [660, 410]], a2); W([[382, 450], [630, 450], [630, 430], [660, 430]], a1);
      W([[712, 420], [740, 420]], cout);
      gateBody('xor', 330, 200, x1); gateBody('xor', 520, 260, sum); gateBody('and', 520, 350, a2); gateBody('and', 330, 450, a1); gateBody('or', 660, 420, cout);
      const out = (x, y, lab, v) => { bitBox(svg, x + 30, y, 44, 36, v, { size: 20 }); t(svg, x + 60, y + 6, lab, { size: 13, weight: 700 }); };
      out(700, 260, 'Sum', sum); out(740, 420, 'Carry out', cout);
      const tot = FA.a + FA.b + FA.c;
      rect(svg, 120, 482, 660, 54, { fill: PAPER, stroke: LINE, rx: 4 });
      t(svg, 140, 505, `${FA.a} + ${FA.b} + ${FA.c} = ${tot}  →  in binary ${binStr(tot, 2)}: carry out ${cout}, sum ${sum}`, { mono: true, size: 13, weight: 700 });
      t(svg, 140, 525, 'Sum = A ⊕ B ⊕ Cin   ·   Carry out = (A · B) + ((A ⊕ B) · Cin)', { mono: true, size: 11.5, fill: MID });
      return null;
    }
    // s === 4: bigger multipliers
    const st = mulStats(BITS);
    [4, 8, 16, 32].forEach((n, i) => button(svg, 60 + i * 76, 80, 68, `${n}-bit`, n === BITS, () => { BITS = n; redraw(); }));
    const gx = 60, gy = 130, size = 300, cell = size / BITS;
    rect(svg, gx - 6, gy - 6, size + 12, size + 12, { fill: '#fff', stroke: LINE, rx: 4 });
    const cells = [];
    for (let i = 0; i < BITS; i++) for (let j = 0; j < BITS; j++) cells.push(rect(svg, gx + j * cell + cell * 0.12, gy + i * cell + cell * 0.12, cell * 0.76, cell * 0.76, { fill: '#f3f4f6', stroke: 'none' }));
    t(svg, gx, gy + size + 26, `${BITS} × ${BITS} grid: one square per AND gate`, { size: 11, fill: SOFT });
    const rows = [
      ['AND gates (partial products)', st.and],
      ['half adders (2 gates each)', st.ha],
      ['full adders (5 gates each)', st.fa],
      ['total gates', st.gates],
      ['longest chain of gates', st.depth]
    ];
    rows.forEach(([lab, v], k) => {
      const y = 150 + k * 48;
      line(svg, 430, y + 14, 840, y + 14, '#e2e0da', 1);
      t(svg, 430, y, lab, { size: 12, fill: k >= 3 ? INK : MID, weight: k >= 3 ? 700 : 400 });
      t(svg, 840, y, v.toLocaleString('en-US'), { anchor: 'end', mono: true, size: 17, weight: 700, fill: k >= 3 ? RED : INK });
    });
    t(svg, 430, 420, 'Counted for this textbook design (ripple-carry array).', { size: 11, fill: SOFT });
    t(svg, 430, 438, 'Gate count = n² + 2(n − 1) + 5(n − 1)²; chain counted', { size: 11, fill: SOFT });
    t(svg, 430, 454, 'gate by gate from the inputs to the last product bit.', { size: 11, fill: SOFT });
    t(svg, 430, 486, 'AND gate = 6 transistors (next level).', { size: 11.5, weight: 600 });
    return T => { const n = Math.floor(T * BITS * BITS / 2.5); cells.forEach((c, k) => c.setAttribute('fill', k < n ? '#fbd5d5' : '#f3f4f6')); };
  }

  /* ============================================================ 5. GATE ===== */
  let GA = 1, GB = 1, gateManual = false;
  const GATE_STEPS = [
    { name: 'The AND gate', text: 'One square of the multiplier: a bit of A AND a bit of B. The output is 1 only when both inputs are 1.', num: 'a0 · b0 = 1 · 1 = 1 in our 101 × 11' },
    { name: 'NAND: four transistors', text: 'In CMOS, a p-type transistor conducts when its gate is 0 and an n-type when its gate is 1. Two p-types in parallel to VDD and two n-types in series to ground make a NAND: the output is pulled to 0 only when both inputs are 1.' },
    { name: 'Add an inverter: six', text: 'CMOS gates naturally invert, so an AND gate is a NAND followed by an inverter (one p-type, one n-type): six transistors in total.' },
    { name: 'Try all inputs', text: 'Watch the current paths: whichever network conducts decides the output — VDD through the p-types, or ground through the n-types. Click A or B to flip them.' }
  ];
  function drawGate(svg, a) {
    kit(a); defs(svg);
    const s = a.sub;
    head(svg, 'Level 9 · Logic gate → transistors', s === 0 ? 'AND: both inputs must be 1' : 'AND = NAND + inverter = 6 transistors');
    nowPill(svg, 250, 548, `NOW › ${s + 1}. ${GATE_STEPS[s].name}`);
    const redraw = () => { a.pause(); a.step(s); };
    // input switches
    const swEls = {};
    [['A', 150], ['B', 230]].forEach(([n, y]) => {
      const b = g(svg, { class: 's2-hit', style: 'cursor:pointer' });
      const r0 = rect(b, 40, y - 16, 56, 32, { rx: 16, fill: '#fff', stroke: LINE, 'stroke-width': 1.4 });
      const k0 = el('circle', { cx: 56, cy: y, r: 11, fill: '#c8c5bc' }, b);
      t(b, 30, y + 5, n, { anchor: 'end', size: 14, weight: 700 });
      const v0 = t(b, 68, y + 34, '', { anchor: 'middle', mono: true, size: 12, weight: 700 });
      b.addEventListener('click', () => { if (n === 'A') GA ^= 1; else GB ^= 1; gateManual = true; redraw(); });
      swEls[n] = { r0, k0, v0 };
    });
    const paint = (A_, B_) => {
      [['A', A_], ['B', B_]].forEach(([n, v]) => { const e = swEls[n]; e.r0.setAttribute('fill', v ? '#fdecec' : '#fff'); e.r0.setAttribute('stroke', v ? RED : LINE); e.k0.setAttribute('cx', v ? 80 : 56); e.k0.setAttribute('fill', v ? RED : '#c8c5bc'); e.v0.textContent = v ? '1 (VDD)' : '0 (ground)'; e.v0.setAttribute('fill', v ? RED : SOFT); });
    };
    if (s === 0) {
      // symbol + truth table
      const lw = (pts, v) => path(svg, 'M' + pts.map(p => p.join(',')).join(' L'), v ? RED : '#9aa3ad', v ? 2.2 : 1.4);
      const wa = lw([[100, 150], [300, 150], [300, 175], [340, 175]], GA), wb = lw([[100, 230], [300, 230], [300, 205], [340, 205]], GB);
      el('path', { d: 'M340,150 L400,150 A40,40 0 0 1 400,230 L340,230 Z', fill: '#fff', stroke: INK, 'stroke-width': 1.6, filter: 'url(#c2sh)' }, svg);
      t(svg, 385, 195, 'AND', { anchor: 'middle', size: 13, weight: 700 });
      const wo = lw([[440, 190], [520, 190]], GA & GB);
      const ob = bitBox(svg, 548, 190, 44, 36, GA & GB, { size: 20 });
      t(svg, 580, 196, 'output', { size: 12, fill: SOFT });
      // truth table
      const tx0 = 620, ty0 = 300;
      t(svg, 120, 320, 'Truth table', { size: 12, weight: 700 });
      ['A', 'B', 'A AND B'].forEach((h, i) => t(svg, 140 + i * 80, 350, h, { anchor: 'middle', size: 11.5, weight: 700, fill: SOFT }));
      const trs = [[0, 0], [0, 1], [1, 0], [1, 1]].map(([x, y], r) => {
        const yy = 380 + r * 30;
        const bg = rect(svg, 100, yy - 20, 260, 28, { fill: '#fff', stroke: 'none' });
        [x, y, x & y].forEach((v, i) => t(svg, 140 + i * 80, yy, String(v), { anchor: 'middle', mono: true, size: 14, weight: 700, fill: v ? RED : SOFT }));
        return { bg, x, y };
      });
      t(svg, tx0 - 200, ty0 + 30, 'In the multiplier, every AND gate decides one bit', { size: 12, fill: MID });
      t(svg, tx0 - 200, ty0 + 50, 'of one row: copy (1) or zero (0).', { size: 12, fill: MID });
      void wa; void wb; void wo; void ob;
      return T => { paint(GA, GB); trs.forEach(r => r.bg.setAttribute('fill', r.x === GA && r.y === GB ? '#fdecec' : '#fff')); };
    }
    // transistor schematic
    const VY = 96, GY = 484;
    line(svg, 300, VY, 800, VY, RED, 2.4); t(svg, 806, VY + 4, 'VDD (1)', { size: 11, weight: 700, fill: RED });
    line(svg, 300, GY, 800, GY, INK, 2.4); t(svg, 806, GY + 4, 'ground (0)', { size: 11, weight: 700 });
    const fet = (x, y, type, lab) => {
      const gg = g(svg);
      const body = rect(gg, x - 22, y - 20, 44, 40, { rx: 4, fill: '#fff', stroke: INK, 'stroke-width': 1.3 });
      t(gg, x, y - 2, type === 'p' ? 'p-type' : 'n-type', { anchor: 'middle', size: 9.5, weight: 700, fill: MID });
      const st = t(gg, x, y + 12, '', { anchor: 'middle', size: 9.5, weight: 700 });
      t(gg, x - 28, y + 4, lab, { anchor: 'end', size: 10, fill: SOFT });
      return { body, st, set(on) { body.setAttribute('fill', on ? (type === 'p' ? '#fdecec' : '#eef2f6') : '#fff'); body.setAttribute('stroke', on ? (type === 'p' ? RED : '#3d7fa6') : '#9aa3ad'); st.textContent = on ? 'ON' : 'off'; st.setAttribute('fill', on ? (type === 'p' ? RED : '#3d7fa6') : SOFT); } };
    };
    const showInv = s >= 2;
    // NAND: P1 (A) and P2 (B) in parallel between VDD and X; N1 (A), N2 (B) in series X → ground
    const P1 = fet(380, 170, 'p', 'gate A'), P2 = fet(500, 170, 'p', 'gate B'), N1 = fet(440, 330, 'n', 'gate A'), N2 = fet(440, 420, 'n', 'gate B');
    const segs = {
      p1: [[380, VY], [380, 150]], p1o: [[380, 190], [380, 250], [440, 250]],
      p2: [[500, VY], [500, 150]], p2o: [[500, 190], [500, 250], [440, 250]],
      x: [[440, 250], [440, 310]], n12: [[440, 350], [440, 400]], n2g: [[440, 440], [440, GY]]
    };
    const wires = {}; Object.keys(segs).forEach(k => { wires[k] = path(svg, 'M' + segs[k].map(p => p.join(',')).join(' L'), '#9aa3ad', 1.4); });
    el('circle', { cx: 440, cy: 250, r: 4, fill: INK }, svg);
    const xLab = t(svg, 452, 262, '', { size: 11.5, weight: 700 });
    t(svg, 530, 126, 'NAND', { size: 11, weight: 700, fill: SOFT }); t(svg, 530, 140, '4 transistors', { size: 10, fill: SOFT });
    let I = null;
    if (showInv) {
      const P3 = fet(690, 200, 'p', 'gate X'), N3 = fet(690, 380, 'n', 'gate X');
      const iw = {
        p3: path(svg, `M690,${VY} L690,180`, '#9aa3ad', 1.4), p3o: path(svg, 'M690,220 L690,290', '#9aa3ad', 1.4),
        n3o: path(svg, 'M690,290 L690,360', '#9aa3ad', 1.4), n3: path(svg, `M690,400 L690,${GY}`, '#9aa3ad', 1.4),
        xg: path(svg, 'M440,250 L620,250 L620,200 L668,200 M620,250 L620,380 L668,380', '#9aa3ad', 1.4), out: path(svg, 'M690,290 L770,290', '#9aa3ad', 1.4)
      };
      el('circle', { cx: 690, cy: 290, r: 4, fill: INK }, svg);
      t(svg, 716, 150, 'inverter', { size: 11, weight: 700, fill: SOFT }); t(svg, 716, 164, '2 more', { size: 10, fill: SOFT });
      el('circle', { cx: 620, cy: 250, r: 3.2, fill: INK }, svg);
      const ob = bitBox(svg, 792, 290, 44, 36, 0, { size: 20 });
      t(svg, 792, 330, 'A AND B', { anchor: 'middle', size: 11, weight: 700 });
      I = { P3, N3, iw, ob };
    }
    // gate-input labels
    t(svg, 120, 300, 'p-type: ON when its gate is 0', { size: 11, fill: RED });
    t(svg, 120, 318, 'n-type: ON when its gate is 1', { size: 11, fill: '#3d7fa6' });
    const caption = t(svg, 120, 520, '', { size: 12, weight: 600 });
    const flow = []; for (let i = 0; i < 6; i++) flow.push(dot(svg, 3.2));
    return T => {
      let A_ = GA, B_ = GB;
      if (s === 3 && !gateManual) { const ph = Math.floor(T / 1.6) % 4; A_ = ph >> 1; B_ = ph & 1; }
      paint(A_, B_);
      const p1 = !A_, p2 = !B_, n1 = !!A_, n2 = !!B_;
      P1.set(p1); P2.set(p2); N1.set(n1); N2.set(n2);
      const X = (A_ && B_) ? 0 : 1;
      const hot = (k, on, col) => { wires[k].setAttribute('stroke', on ? col : '#9aa3ad'); wires[k].setAttribute('stroke-width', on ? 2.4 : 1.4); };
      hot('p1', p1, RED); hot('p1o', p1, RED); hot('p2', p2, RED); hot('p2o', p2, RED);
      hot('x', X ? (p1 || p2) : true, X ? RED : '#3d7fa6'); hot('n12', n1 && n2, '#3d7fa6'); hot('n2g', n1 && n2, '#3d7fa6');
      xLab.textContent = `X = ${X}`; xLab.setAttribute('fill', X ? RED : '#3d7fa6');
      let pts;
      if (X) pts = [[p1 ? 380 : 500, VY], [p1 ? 380 : 500, 250], [440, 250]];
      else pts = [[440, 250], [440, GY]];
      let Y = null;
      if (I) {
        Y = X ? 0 : 1;
        I.P3.set(!X); I.N3.set(!!X);
        const iw = I.iw, on = (n, v, col) => { n.setAttribute('stroke', v ? col : '#9aa3ad'); n.setAttribute('stroke-width', v ? 2.4 : 1.4); };
        on(iw.p3, !X, RED); on(iw.p3o, !X, RED); on(iw.n3o, !!X, '#3d7fa6'); on(iw.n3, !!X, '#3d7fa6'); on(iw.xg, X, RED); on(iw.out, Y, RED);
        I.ob.set(Y);
      }
      flow.forEach((d, i) => { const u = (T * 0.6 + i / 6) % 1; const [x, y] = along(pts, u); at(d, x, y); d.setAttribute('fill', X ? RED : '#3d7fa6'); });
      caption.textContent = I ? `A = ${A_}, B = ${B_} → NAND gives X = ${X} → inverter gives ${Y}` : `A = ${A_}, B = ${B_} → ${X ? 'a p-type is on: X is pulled up to VDD = 1' : 'both n-types are on: X is pulled down to ground = 0'}`;
    };
  }

  /* ---------- register ---------- */
  const R = window.System2D.register;
  R('die', { head: 'GPU die', steps: DIE_STEPS, dur: 7, viewBox: '0 0 900 590', draw: drawDie, note: 'Volta V100 is used as the example because NVIDIA documented it from the die down to the tensor core. Newer GPUs, such as the Blackwell above, are built on the same plan: many SMs with tensor cores around a shared L2 cache.' });
  R('sm', { head: 'Streaming multiprocessor', steps: SM_STEPS, dur: 7, viewBox: '0 0 900 590', draw: drawSM });
  R('tensorcore', { head: 'Tensor core', steps: TC_STEPS, dur: 7, viewBox: '0 0 900 590', draw: drawTC, note: 'The cube is how NVIDIA’s Volta whitepaper pictures the tensor core; the real circuit is not literally a cube.' });
  R('multiplier', { head: 'Inside one multiply', steps: MUL_STEPS, dur: 8, viewBox: '0 0 900 590', draw: drawMul });
  R('gate', { head: 'Logic gate', steps: GATE_STEPS, dur: 7, viewBox: '0 0 900 590', draw: drawGate });
  window.ComputeLevels = { arrayMul, mulStats, tensor: { A, B, C: Cm, D }, v100: { FMA_TC, TC_SM, SMS, TFLOPS, PER_CLK, CLOCK } };
})();
