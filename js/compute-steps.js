// "Follow one calculation" — five animated SVG steps, from a Transformer's attention
// down to electrons in a transistor. Each frame draws a static figure and returns a
// tick(t) that animates it (t = seconds since the frame opened).
(function () {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const K = { ink: '#16191d', mid: '#444a51', soft: '#7d838a', line: '#c8c5bc', faint: '#e2e0da', paper: '#f4f3ef',
    slate: '#2b323b', red: '#e30613', teal: '#2f5a6b', blue: '#3d7fa6', gold: '#c9a227', si: '#a7aeb5', copper: '#b87333' };

  function el(tag, a, p) {
    const e = document.createElementNS(NS, tag);
    for (const k in a) e.setAttribute(k, a[k]);
    if (p) p.appendChild(e);
    return e;
  }
  function tx(p, x, y, s, o) {
    o = o || {};
    const e = el('text', { x, y, 'font-size': o.size || 13, fill: o.fill || K.ink, 'text-anchor': o.anchor || 'start',
      'font-family': o.serif ? 'var(--serif)' : o.mono ? 'JetBrains Mono, monospace' : 'var(--sans)', 'font-weight': o.weight || 400,
      'font-style': o.italic ? 'italic' : 'normal' }, p);
    e.textContent = s;
    return e;
  }
  const f2 = v => (Math.abs(v) < 0.005 ? 0 : v).toFixed(2);
  const fi = v => (Number.isInteger(v) ? String(v) : f2(v));
  const ease = k => k * k * (3 - 2 * k);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // matrix grid; returns cell rects for highlighting
  function matrix(p, x, y, M, o) {
    o = o || {};
    const c = o.cell || 42, h = o.ch || 30;
    const g = el('g', {}, p);
    if (o.label) tx(g, x + (M[0].length * c) / 2, y - 10, o.label, { anchor: 'middle', serif: true, weight: 700, size: 15, italic: o.italic });
    const cells = M.map((row, i) => row.map((v, j) => {
      const r = el('rect', { x: x + j * c, y: y + i * h, width: c - 3, height: h - 3, rx: 3, fill: '#fff', stroke: K.line }, g);
      tx(g, x + j * c + (c - 3) / 2, y + i * h + h / 2 + 2, o.fmt ? o.fmt(v) : fi(v), { anchor: 'middle', mono: true, size: 12 });
      return r;
    }));
    if (o.rows) o.rows.forEach((s, i) => tx(g, x - 8, y + i * h + h / 2 + 2, s, { anchor: 'end', size: 12, fill: K.mid }));
    return cells;
  }
  function paint(cells, fn) { cells.forEach((row, i) => row.forEach((r, j) => { const f = fn(i, j); r.setAttribute('fill', f || '#fff'); r.setAttribute('stroke', f ? K.ink : K.line); })); }
  function arrow(p, x1, y1, x2, y2, col, w) {
    const id = 'ah' + Math.random().toString(36).slice(2, 7);
    const d = el('defs', {}, p);
    const m = el('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, d);
    el('path', { d: 'M0,0 L10,5 L0,10 z', fill: col || K.mid }, m);
    return el('line', { x1, y1, x2, y2, stroke: col || K.mid, 'stroke-width': w || 1.5, 'marker-end': `url(#${id})` }, p);
  }
  function dot(p, r, fill) { return el('circle', { r, fill, cx: -99, cy: -99 }, p); }
  function at(c, x, y) { c.setAttribute('cx', x); c.setAttribute('cy', y); }

  /* ---------------- linear algebra for Step 1 (computed, not typed) ---------------- */
  const mul = (A, B) => A.map(r => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  const T = A => A[0].map((_, j) => A.map(r => r[j]));
  const softmax = r => { const m = Math.max(...r); const e = r.map(v => Math.exp(v - m)); const s = e.reduce((a, b) => a + b, 0); return e.map(v => v / s); };
  const TOK = ['memory', 'feeds', 'compute'];
  const X = [[1, 0], [1, 1], [0, 1]];
  const Wq = [[1, 1], [0, 1]], Wk = [[1, 0], [1, 1]], Wv = [[1, 0], [0, 2]];
  const Q = mul(X, Wq), Km = mul(X, Wk), V = mul(X, Wv);
  const dk = 2;
  const S = mul(Q, T(Km)).map(r => r.map(v => v / Math.sqrt(dk)));
  const A = S.map(softmax);
  const O = mul(A, V);

  /* ---------------- the five steps ---------------- */
  const AI_STEPS = [
    {
      name: 'A Transformer pays attention',
      where: 'What the data center is computing',
      level: 'datacenter',
      frames: [
        {
          title: 'Words become vectors',
          text: 'A Transformer turns each word (token) into a list of numbers. Real models use thousands of numbers per token; here each token gets two, so every step stays readable.',
          draw(s) {
            TOK.forEach((t, i) => {
              el('rect', { x: 90, y: 110 + i * 56, width: 120, height: 36, rx: 18, fill: '#fff', stroke: K.ink }, s);
              tx(s, 150, 133 + i * 56, t, { anchor: 'middle', serif: true, size: 15 });
              arrow(s, 216, 128 + i * 56, 330, 128 + i * 56);
            });
            const cells = matrix(s, 345, 112, X, { label: 'X  (token vectors)', cell: 52, ch: 56 });
            tx(s, 520, 200, 'one row per token', { size: 12, fill: K.soft });
            return t => { const i = Math.floor(t / 0.9) % 3; paint(cells, (r) => r === i ? '#fde6e7' : null); };
          }
        },
        {
          title: 'Three learned matrices make Q, K and V',
          text: 'Each token vector is multiplied by three weight matrices learned in training. The query Q asks “what am I looking for?”, the key K says “what do I contain?”, the value V is what gets passed on.',
          draw(s) {
            matrix(s, 40, 160, X, { label: 'X', cell: 40 });
            const outs = [['Q', Wq, Q], ['K', Wk, Km], ['V', Wv, V]];
            const grids = [];
            outs.forEach(([n, W, R], k) => {
              const y = 60 + k * 120;
              arrow(s, 130, 205, 250, y + 40, K.soft, 1.2);
              matrix(s, 270, y + 18, W, { label: `W${n === 'Q' ? 'q' : n === 'K' ? 'k' : 'v'}`, cell: 34, ch: 26 });
              tx(s, 360, y + 50, '→', { size: 20, fill: K.mid });
              grids.push(matrix(s, 395, y + 6, R, { label: n, cell: 40, ch: 26 }));
            });
            tx(s, 520, 100, 'Q = X · Wq', { mono: true, size: 13 });
            tx(s, 520, 220, 'K = X · Wk', { mono: true, size: 13 });
            tx(s, 520, 340, 'V = X · Wv', { mono: true, size: 13 });
            return t => { const k = Math.floor(t / 1.2) % 3; grids.forEach((g, i) => paint(g, () => i === k ? '#e8eef0' : null)); };
          }
        },
        {
          title: 'Every query is compared with every key',
          text: 'Score = Q · Kᵀ / √d. Each score is a dot product: multiply pairs of numbers and add them up. This multiply-and-add is the operation the hardware below is built for.',
          draw(s) {
            const KT = T(Km);
            const kc = matrix(s, 300, 60, KT, { label: 'Kᵀ', cell: 60, ch: 28 });
            const qc = matrix(s, 150, 140, Q, { cell: 52, ch: 40, label: 'Q', rows: TOK });
            const sc = matrix(s, 300, 140, S, { cell: 60, ch: 40, fmt: f2, label: '' });
            tx(s, 390, 282, 'scores  =  Q · Kᵀ / √2', { anchor: 'middle', mono: true, size: 13 });
            const eq = tx(s, 520, 180, '', { mono: true, size: 14 });
            const eq2 = tx(s, 520, 206, '', { mono: true, size: 14, fill: K.red });
            return t => {
              const n = Math.floor(t / 1.1) % 9, i = Math.floor(n / 3), j = n % 3;
              paint(qc, r => r === i ? '#fde6e7' : null);
              paint(kc, (r, c) => c === j ? '#fde6e7' : null);
              paint(sc, (r, c) => r === i && c === j ? '#fde6e7' : null);
              eq.textContent = `(${Q[i][0]}×${Km[j][0]} + ${Q[i][1]}×${Km[j][1]}) / √2`;
              eq2.textContent = `= ${f2(S[i][j])}`;
            };
          }
        },
        {
          title: 'Softmax turns scores into weights',
          text: 'Each row of scores goes through softmax, so the weights are positive and add up to 1. A large weight means “this token matters to me”.',
          draw(s) {
            matrix(s, 60, 110, S, { cell: 58, ch: 40, fmt: f2, label: 'scores', rows: null });
            arrow(s, 245, 170, 320, 170);
            tx(s, 282, 160, 'softmax', { anchor: 'middle', size: 12, fill: K.mid });
            const ac = matrix(s, 340, 110, A, { cell: 58, ch: 40, fmt: f2, label: 'attention weights' });
            const bars = [];
            A.forEach((row, i) => {
              tx(s, 560, 135 + i * 40, TOK[i], { size: 12, fill: K.mid, anchor: 'end' });
              let x = 570;
              row.forEach((v, j) => {
                const w = v * 160;
                bars.push(el('rect', { x, y: 120 + i * 40, width: 0, height: 22, fill: [K.slate, K.teal, K.si][j] }, s));
                bars[bars.length - 1].dataset.w = w;
                x += w;
              });
            });
            [K.slate, K.teal, K.si].forEach((c, j) => { el('rect', { x: 570 + j * 62, y: 250, width: 10, height: 10, fill: c }, s); tx(s, 584 + j * 62, 259, TOK[j], { size: 11, fill: K.mid }); });
            tx(s, 570, 290, 'each row adds up to 1', { size: 12, fill: K.soft });
            return t => {
              const k = ease(clamp(t / 1.6, 0, 1));
              let i = 0;
              A.forEach((row) => { let x = 570; row.forEach(() => { const b = bars[i++]; const w = b.dataset.w * k; b.setAttribute('x', x); b.setAttribute('width', w); x += w; }); });
              paint(ac, r => r === Math.floor(t / 1.2) % 3 ? '#e8eef0' : null);
            };
          }
        },
        {
          title: 'Each token becomes a weighted mix of values',
          text: 'Output = weights · V. Every token’s new vector blends the others’ values by how much attention it pays to them. The whole step is softmax(Q·Kᵀ/√d)·V — and almost all of it is multiply-and-add, repeated across many heads and layers.',
          draw(s) {
            const vc = matrix(s, 360, 50, V, { label: 'V', cell: 58, ch: 28 });
            const ac = matrix(s, 150, 140, A, { cell: 58, ch: 40, fmt: f2, label: 'weights', rows: TOK });
            const oc = matrix(s, 360, 140, O, { cell: 58, ch: 40, fmt: f2, label: '' });
            tx(s, 418, 282, 'output = weights · V', { anchor: 'middle', mono: true, size: 13 });
            const eq = tx(s, 520, 175, '', { mono: true, size: 12.5 });
            const eq2 = tx(s, 520, 200, '', { mono: true, size: 14, fill: K.red });
            tx(s, 520, 250, 'softmax(Q·Kᵀ/√d)·V', { mono: true, size: 13, fill: K.mid });
            tx(s, 520, 272, 'Vaswani et al., 2017', { size: 11, fill: K.soft });
            return t => {
              const n = Math.floor(t / 1.2) % 6, i = Math.floor(n / 2), j = n % 2;
              paint(ac, r => r === i ? '#fde6e7' : null);
              paint(vc, (r, c) => c === j ? '#fde6e7' : null);
              paint(oc, (r, c) => r === i && c === j ? '#fde6e7' : null);
              eq.textContent = A[i].map((a, k) => `${f2(a)}×${V[k][j]}`).join(' + ');
              eq2.textContent = `= ${f2(O[i][j])}`;
            };
          }
        }
      ]
    },

    {
      name: 'The GPU multiplies in parallel',
      where: 'Compute die → compute unit → tensor core',
      level: 'unit',
      frames: [
        {
          title: 'One big multiply is cut into tiles',
          text: 'In a real model the matrices have thousands of rows and columns. The GPU cuts the result into tiles; each tile needs one strip of A and one strip of B.',
          draw(s) {
            const n = 4, c = 40;
            const ax = 170, ay = 130, bx = 260, by = 40;
            const aR = [], bR = [], cR = [];
            for (let i = 0; i < n; i++) aR.push(el('rect', { x: ax, y: ay + i * c, width: 70, height: c - 3, fill: '#fff', stroke: K.line }, s));
            for (let j = 0; j < n; j++) bR.push(el('rect', { x: bx + j * c, y: by, width: c - 3, height: 70, fill: '#fff', stroke: K.line }, s));
            for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cR.push(el('rect', { x: bx + j * c, y: ay + i * c, width: c - 3, height: c - 3, fill: '#fff', stroke: K.line }, s));
            tx(s, ax + 35, ay - 10, 'A', { anchor: 'middle', serif: true, weight: 700, size: 15 });
            tx(s, bx - 14, by + 40, 'B', { anchor: 'end', serif: true, weight: 700, size: 15 });
            tx(s, bx + 80, ay + n * c + 24, 'C = A × B', { anchor: 'middle', mono: true, size: 13 });
            tx(s, 470, 170, 'tile (i, j) needs', { size: 13, fill: K.mid });
            const l = tx(s, 470, 194, '', { mono: true, size: 13, fill: K.red });
            return t => {
              const k = Math.floor(t / 0.8) % 16, i = Math.floor(k / 4), j = k % 4;
              aR.forEach((r, q) => r.setAttribute('fill', q === i ? '#fde6e7' : '#fff'));
              bR.forEach((r, q) => r.setAttribute('fill', q === j ? '#fde6e7' : '#fff'));
              cR.forEach((r, q) => r.setAttribute('fill', q === k ? K.red : q < k ? '#f1d0d2' : '#fff'));
              l.textContent = `row strip ${i + 1} of A, column strip ${j + 1} of B`;
            };
          }
        },
        {
          title: 'Tiles run on many compute units at once',
          text: 'Each compute unit takes its own tiles, so the die works on many tiles at the same time. This is why the die in Level 5 is mostly a grid of identical units.',
          draw(s) {
            const units = [];
            for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) {
              const x = 80 + c * 76, y = 60 + r * 62;
              units.push(el('rect', { x, y, width: 66, height: 52, rx: 3, fill: '#fff', stroke: K.line }, s));
              tx(s, x + 33, y + 31, 'CU', { anchor: 'middle', size: 11, fill: K.soft });
            }
            tx(s, 384, 330, 'compute die — one tile per unit, all running together', { anchor: 'middle', size: 13, fill: K.mid });
            return t => units.forEach((u, i) => {
              const ph = ((t * 1.3 + (i % 8) * 0.07 + Math.floor(i / 8) * 0.11) % 1);
              u.setAttribute('fill', ph < 0.55 ? '#fde6e7' : '#fff');
              u.setAttribute('stroke', ph < 0.55 ? K.red : K.line);
            });
          }
        },
        {
          title: 'A tensor core does D = A × B + C on a small tile',
          text: 'Inside each unit, tensor cores multiply small matrices and add the result to what is already there. The first tensor cores (Volta V100) worked on 4 × 4 tiles: 64 multiply-adds every clock.',
          draw(s) {
            const a = [[1, 2, 0, 1], [0, 1, 3, 1], [2, 0, 1, 0], [1, 1, 0, 2]];
            const b = [[2, 0, 1, 1], [1, 1, 0, 2], [0, 3, 1, 0], [1, 0, 2, 1]];
            const c0 = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
            const d = mul(a, b).map((r, i) => r.map((v, j) => v + c0[i][j]));
            const ac = matrix(s, 40, 130, a, { label: 'A', cell: 30, ch: 28 });
            tx(s, 172, 190, '×', { size: 20, anchor: 'middle' });
            const bc = matrix(s, 190, 130, b, { label: 'B', cell: 30, ch: 28 });
            tx(s, 322, 190, '+', { size: 20, anchor: 'middle' });
            matrix(s, 340, 130, c0, { label: 'C', cell: 30, ch: 28 });
            tx(s, 472, 190, '=', { size: 20, anchor: 'middle' });
            const dc = matrix(s, 490, 130, d, { label: 'D', cell: 30, ch: 28 });
            const eq = tx(s, 384, 300, '', { anchor: 'middle', mono: true, size: 13 });
            const eq2 = tx(s, 384, 326, '', { anchor: 'middle', mono: true, size: 14, fill: K.red });
            return t => {
              const k = Math.floor(t / 0.9) % 16, i = Math.floor(k / 4), j = k % 4;
              paint(ac, r => r === i ? '#fde6e7' : null);
              paint(bc, (r, c) => c === j ? '#fde6e7' : null);
              paint(dc, (r, c) => r === i && c === j ? '#fde6e7' : null);
              eq.textContent = `d${i + 1}${j + 1} = ` + a[i].map((v, q) => `${v}×${b[q][j]}`).join(' + ') + ` + ${c0[i][j]}`;
              eq2.textContent = `= ${d[i][j]}`;
            };
          }
        },
        {
          title: 'Underneath: multiply, add, keep the sum',
          text: 'Every one of those products is a multiply-accumulate (MAC): multiply two numbers, add the result to a running sum held in a register. The multiplier and adder are networks of logic gates — and logic gates are made of transistors (Step 5).',
          draw(s) {
            const bx = (x, y, w, h, label) => { el('rect', { x, y, width: w, height: h, rx: 4, fill: '#fff', stroke: K.ink, 'stroke-width': 1.4 }, s); tx(s, x + w / 2, y + h / 2 + 5, label, { anchor: 'middle', size: 15, serif: true, weight: 700 }); };
            tx(s, 70, 128, 'a', { mono: true, size: 15 }); tx(s, 70, 218, 'b', { mono: true, size: 15 });
            bx(200, 130, 90, 70, '×'); bx(380, 130, 90, 70, '+'); bx(560, 130, 110, 70, 'register');
            const w1 = [[85, 123, 200, 150]], w2 = [[85, 213, 200, 180]];
            el('path', { d: 'M85,123 H170 V150 H200', fill: 'none', stroke: K.mid, 'stroke-width': 1.5 }, s);
            el('path', { d: 'M85,213 H170 V180 H200', fill: 'none', stroke: K.mid, 'stroke-width': 1.5 }, s);
            arrow(s, 290, 165, 380, 165);
            arrow(s, 470, 165, 560, 165);
            el('path', { d: 'M615,200 V270 H425 V200', fill: 'none', stroke: K.mid, 'stroke-width': 1.5 }, s);
            tx(s, 520, 290, 'running sum fed back', { anchor: 'middle', size: 12, fill: K.soft });
            arrow(s, 670, 165, 730, 165);
            tx(s, 700, 150, 'd', { mono: true, size: 15, anchor: 'middle' });
            const p = [dot(s, 5, K.red), dot(s, 5, K.red), dot(s, 5, K.red), dot(s, 5, K.red)];
            void w1; void w2;
            const path = [[85, 123], [170, 123], [170, 150], [245, 165], [425, 165], [615, 165], [615, 270], [425, 270], [425, 200]];
            const seg = (pts, u) => { const n = pts.length - 1, k = Math.min(n - 1e-6, u * n), i = Math.floor(k), f = k - i; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]; };
            const path2 = [[85, 213], [170, 213], [170, 180], [245, 165]];
            return t => {
              const u = (t * 0.35) % 1;
              const [x, y] = seg(path, u); at(p[0], x, y);
              const [x2, y2] = seg(path, (u + 0.5) % 1); at(p[1], x2, y2);
              const [x3, y3] = seg(path2, (t * 0.6) % 1); at(p[2], x3, y3);
              const [x4, y4] = seg(path2, (t * 0.6 + 0.5) % 1); at(p[3], x4, y4);
            };
          }
        }
      ]
    },

    {
      name: 'Weights travel from HBM',
      where: 'Package: HBM → interposer → compute die',
      level: 'package',
      frames: [
        {
          title: 'The weights wait in stacked DRAM',
          text: 'The model’s weights are stored in HBM: DRAM dies stacked on a base (logic) die and joined vertically by through-silicon vias (TSVs). The stack sits next to the compute die on the silicon interposer.',
          draw(s) { return hbmScene(s, 0); }
        },
        {
          title: 'Down through the TSVs',
          text: 'When a row is read, its bits travel straight down the TSVs to the base die — a few hundred micrometres instead of centimetres of board wiring.',
          draw(s) { return hbmScene(s, 1); }
        },
        {
          title: 'Across the interposer, very wide',
          text: 'The base die sends the data across fine interposer wiring to the compute die. HBM is wide rather than fast per wire: 1,024 data bits per stack in HBM3 and HBM3E, and 2,048 in HBM4.',
          draw(s) { return hbmScene(s, 2); }
        },
        {
          title: 'Into the compute die',
          text: 'The data enters through the HBM interface on the die edge, lands in cache and registers, and feeds the tensor cores. A language model writes text one token at a time and reads its weights again at each step, so memory bandwidth often sets the pace.',
          draw(s) { return hbmScene(s, 3); }
        }
      ]
    },

    {
      name: 'A DRAM cell is read',
      where: 'Inside one HBM DRAM die',
      level: 'package',
      frames: [
        { title: 'Precharge: both bitlines at VDD/2', text: 'A DRAM cell is one transistor and one tiny capacitor. This cell stores a 1 (a charged capacitor). Before a read, the bitline and its reference are held at half the supply voltage.', draw(s) { return dramScene(s, 0); } },
        { title: 'The wordline opens the access transistor', text: 'The row address raises the wordline. Every access transistor on that row turns on and connects its capacitor to its bitline.', draw(s) { return dramScene(s, 1); } },
        { title: 'Charge sharing nudges the bitline', text: 'The small cell capacitor shares its charge with the much larger bitline. Electrons flow in from the bitline, and the bitline rises only a little, to VDD/2 + δ.', draw(s) { return dramScene(s, 2); } },
        { title: 'The sense amplifier decides', text: 'The sense amplifier compares the bitline with its reference and amplifies the tiny difference: the bitline is driven to VDD, the reference to 0. The 1 is now a full-size signal.', draw(s) { return dramScene(s, 3); } },
        { title: 'Data out, cell restored', text: 'The bit is sent out toward the interface. Reading drained the cell, so the amplified bitline writes the charge back while the wordline is still open. Charge also leaks away over time, so every cell is refreshed periodically.', draw(s) { return dramScene(s, 4); } }
      ]
    },

    {
      name: 'Electrons switch a transistor',
      where: 'Transistor → logic gate → MAC',
      level: 'transistor',
      frames: [
        { title: 'Gate off: no channel', text: 'An n-type transistor has two electron-rich regions, source and drain, in p-type silicon. With no voltage on the gate there is no path between them, so no current flows.', draw(s) { return fetScene(s, false); } },
        { title: 'Gate on: electrons form a channel', text: 'A positive gate voltage pulls electrons to the surface under the gate and forms a thin channel. With a voltage on the drain, electrons flow from source to drain (current flows the other way, by convention). In a gate-all-around transistor the same happens inside each nanosheet.', draw(s) { return fetScene(s, true); } },
        {
          title: 'Two transistors make an inverter',
          text: 'Pair an n-type with a p-type transistor and you get an inverter: input 1 turns the bottom one on and pulls the output to 0; input 0 turns the top one on and pulls the output to 1.',
          draw(s) { return inverterScene(s); }
        },
        {
          title: 'Gates build adders, adders build the MAC',
          text: 'Combine transistors into NAND gates and you can build any logic: adders, multipliers, the multiply-accumulate units inside a tensor core. That chain is how switching electrons become the attention scores of Step 1.',
          draw(s) { return chainScene(s); }
        }
      ]
    }
  ];

  /* ---------------- Step 3 scene: HBM cross-section ---------------- */
  function hbmScene(s, phase) {
    // interposer + substrate
    el('rect', { x: 40, y: 330, width: 680, height: 34, fill: K.si, stroke: K.mid }, s);
    el('rect', { x: 30, y: 364, width: 700, height: 26, fill: '#5d7363' }, s);
    tx(s, 600, 352, 'silicon interposer', { anchor: 'middle', size: 12, fill: K.ink });
    // HBM stack
    const hx = 80, hw = 220;
    el('rect', { x: hx, y: 286, width: hw, height: 28, fill: '#7d8794', stroke: K.ink }, s);
    tx(s, hx + hw + 8, 304, 'base (logic) die', { size: 11, fill: K.mid });
    const dies = [];
    for (let k = 0; k < 8; k++) {
      const y = 254 - k * 28;
      dies.push(el('rect', { x: hx, y, width: hw, height: 24, fill: k % 2 ? '#5e6b7a' : '#6c7988', stroke: K.ink, 'stroke-width': 0.6 }, s));
    }
    tx(s, hx + hw / 2, 48, 'HBM stack — 8 DRAM dies', { anchor: 'middle', size: 13, weight: 600 });
    const tsvX = [110, 140, 170, 200, 230, 260];
    tsvX.forEach(x => el('line', { x1: x, y1: 60, x2: x, y2: 314, stroke: K.copper, 'stroke-width': 3 }, s));
    // microbumps
    for (let x = hx + 10; x < hx + hw; x += 22) el('circle', { cx: x, cy: 322, r: 5, fill: '#b9bcc0', stroke: K.mid }, s);
    // GPU
    el('rect', { x: 430, y: 200, width: 260, height: 114, fill: K.slate, stroke: K.ink }, s);
    tx(s, 560, 190, 'compute die', { anchor: 'middle', size: 13, weight: 600 });
    el('rect', { x: 436, y: 270, width: 40, height: 40, fill: K.gold }, s);
    tx(s, 456, 264, 'PHY', { anchor: 'middle', size: 10, fill: '#fff' });
    const tc = el('rect', { x: 560, y: 216, width: 110, height: 36, rx: 3, fill: K.teal }, s);
    tx(s, 615, 239, 'tensor cores', { anchor: 'middle', size: 11, fill: '#fff' });
    for (let x = 440; x < 690; x += 22) el('circle', { cx: x, cy: 322, r: 5, fill: '#b9bcc0', stroke: K.mid }, s);
    // interposer wires
    const wiresY = [336, 342, 348, 354, 360];
    wiresY.forEach(y => el('path', { d: `M270,326 V${y} H446 V326`, fill: 'none', stroke: K.copper, 'stroke-width': 1.3 }, s));
    if (phase >= 2) { tx(s, 560, 120, '1,024 data bits per stack (HBM3/3E)', { anchor: 'middle', size: 12.5, fill: K.red, weight: 600 }); tx(s, 560, 140, '2,048 in HBM4', { anchor: 'middle', size: 12.5, fill: K.red, weight: 600 }); }

    const dots = [];
    const N = phase === 0 ? 0 : 18;
    for (let i = 0; i < N; i++) dots.push(dot(s, 3.6, K.red));
    // highlight the die being read
    if (phase >= 0) dies[5].setAttribute('stroke', K.red), dies[5].setAttribute('stroke-width', 2.2);
    return t => {
      if (phase === 0) { dies[5].setAttribute('fill', Math.sin(t * 4) > 0 ? '#8a5560' : '#5e6b7a'); return; }
      dots.forEach((d, i) => {
        const u = (t * 0.45 + i / N) % 1;
        const x0 = tsvX[i % tsvX.length];
        const yTop = 254 - 5 * 28 + 12;
        let x, y;
        if (phase === 1) { x = x0; y = yTop + u * (314 - yTop); }
        else if (phase === 2) {
          const wy = wiresY[i % wiresY.length];
          if (u < 0.15) { x = 270; y = 326 + (u / 0.15) * (wy - 326); }
          else if (u < 0.85) { x = 270 + ((u - 0.15) / 0.7) * 176; y = wy; }
          else { x = 446; y = wy - ((u - 0.85) / 0.15) * (wy - 326); }
        } else {
          if (u < 0.3) { x = 456; y = 326 - (u / 0.3) * 40; }
          else if (u < 0.7) { const k = (u - 0.3) / 0.4; x = 456 + k * 140; y = 286 - k * 40; }
          else { x = 596 + ((u - 0.7) / 0.3) * 50; y = 240; }
        }
        at(d, x, y);
      });
      if (phase === 3) tc.setAttribute('fill', Math.sin(t * 5) > 0 ? K.red : K.teal);
    };
  }

  /* ---------------- Step 4 scene: one DRAM cell + sense amplifier ---------------- */
  function dramScene(s, phase) {
    const BL = 230, BLB = 400, WL = 100;
    const hi = phase >= 1;
    // wordline
    el('line', { x1: 120, y1: WL, x2: 440, y2: WL, stroke: hi ? K.red : K.soft, 'stroke-width': hi ? 3.5 : 2 }, s);
    tx(s, 116, WL + 4, 'wordline', { anchor: 'end', size: 12, fill: hi ? K.red : K.mid });
    // bitlines
    const blC = phase >= 3 ? K.red : phase === 2 ? '#9a6b6f' : K.soft;
    const blbC = phase >= 3 ? K.ink : K.soft;
    el('line', { x1: BL, y1: 60, x2: BL, y2: 290, stroke: blC, 'stroke-width': 3 }, s);
    el('line', { x1: BLB, y1: 60, x2: BLB, y2: 290, stroke: blbC, 'stroke-width': 3 }, s);
    tx(s, BL, 52, 'bitline', { anchor: 'middle', size: 12, fill: K.mid });
    tx(s, BLB, 52, 'reference', { anchor: 'middle', size: 12, fill: K.mid });
    // access transistor (horizontal), gate tied to wordline
    el('line', { x1: BL, y1: 160, x2: 262, y2: 160, stroke: K.ink, 'stroke-width': 2 }, s);
    el('rect', { x: 262, y: 152, width: 46, height: 16, fill: hi ? '#f1d0d2' : '#fff', stroke: K.ink, 'stroke-width': 1.5 }, s);
    el('line', { x1: 262, y1: 144, x2: 308, y2: 144, stroke: K.ink, 'stroke-width': 3 }, s);
    el('line', { x1: 285, y1: WL, x2: 285, y2: 144, stroke: hi ? K.red : K.soft, 'stroke-width': 2 }, s);
    el('line', { x1: 308, y1: 160, x2: 340, y2: 160, stroke: K.ink, 'stroke-width': 2 }, s);
    el('line', { x1: 340, y1: 160, x2: 340, y2: 188, stroke: K.ink, 'stroke-width': 2 }, s);
    tx(s, 292, 136, 'access transistor', { size: 11, fill: K.mid });
    // capacitor
    el('line', { x1: 318, y1: 188, x2: 362, y2: 188, stroke: K.ink, 'stroke-width': 3 }, s);
    el('line', { x1: 318, y1: 200, x2: 362, y2: 200, stroke: K.ink, 'stroke-width': 3 }, s);
    el('line', { x1: 340, y1: 200, x2: 340, y2: 222, stroke: K.ink, 'stroke-width': 2 }, s);
    el('line', { x1: 328, y1: 222, x2: 352, y2: 222, stroke: K.ink, 'stroke-width': 2 }, s);
    tx(s, 370, 198, 'capacitor', { size: 11, fill: K.mid });
    const charge = [];
    for (let i = 0; i < 6; i++) charge.push(tx(s, 320 + i * 7.5, 198, '+', { size: 10, fill: K.red, weight: 700 }));
    // sense amplifier
    const sa = el('rect', { x: 196, y: 290, width: 238, height: 50, rx: 4, fill: phase >= 3 ? '#fde6e7' : '#fff', stroke: phase >= 3 ? K.red : K.ink, 'stroke-width': 1.5 }, s);
    tx(s, 315, 320, 'sense amplifier', { anchor: 'middle', size: 13, weight: 600 });
    void sa;
    if (phase === 4) { arrow(s, 434, 315, 470, 315, K.red, 2); tx(s, 452, 305, '1', { anchor: 'middle', mono: true, size: 15, fill: K.red, weight: 700 }); }
    // voltage plot
    const px = 520, py = 70, pw = 186, ph = 220;
    el('rect', { x: px, y: py, width: pw, height: ph, fill: K.paper }, s);
    const vy = v => py + ph - v * ph;   // v in 0..1 of VDD
    [[1, 'VDD'], [0.5, 'VDD/2'], [0, '0']].forEach(([v, l]) => { el('line', { x1: px, y1: vy(v), x2: px + pw, y2: vy(v), stroke: K.faint, 'stroke-dasharray': '4 4' }, s); tx(s, px - 6, vy(v) + 4, l, { anchor: 'end', size: 10.5, fill: K.soft }); });
    tx(s, px + pw / 2, py + ph + 18, 'time →', { anchor: 'middle', size: 11, fill: K.soft });
    // piecewise traces; stage boundaries along x
    const xs = [0, 0.2, 0.35, 0.55, 0.8, 1];
    const blV = u => u < xs[2] ? 0.5 : u < xs[3] ? 0.5 + 0.08 * ease((u - xs[2]) / (xs[3] - xs[2])) : u < xs[4] ? 0.58 + 0.42 * ease((u - xs[3]) / (xs[4] - xs[3])) : 1;
    const bbV = u => u < xs[3] ? 0.5 : u < xs[4] ? 0.5 - 0.5 * ease((u - xs[3]) / (xs[4] - xs[3])) : 0;
    const tBL = el('polyline', { fill: 'none', stroke: K.red, 'stroke-width': 2.2 }, s);
    const tBB = el('polyline', { fill: 'none', stroke: K.ink, 'stroke-width': 1.6 }, s);
    tx(s, px + pw + 4, vy(1) + 4, 'bitline', { size: 10.5, fill: K.red });
    tx(s, px + pw + 4, vy(0) + 4, 'ref.', { size: 10.5, fill: K.ink });
    if (phase >= 2) { tx(s, px + 70, vy(0.6) - 6, 'δ', { size: 13, fill: K.red, serif: true, italic: true }); }
    const start = xs[phase], stop = xs[phase + 1];
    const e = [];
    for (let i = 0; i < 7; i++) e.push(dot(s, 4, K.blue));
    return t => {
      const k = phase === 0 ? 1 : ease(clamp(t / 1.8, 0, 1));
      const end = start + (stop - start) * k;
      const pts = (fn) => { const a = []; for (let i = 0; i <= 60; i++) { const u = (i / 60) * end; a.push(`${(px + u * pw).toFixed(1)},${vy(fn(u)).toFixed(1)}`); } return a.join(' '); };
      tBL.setAttribute('points', pts(blV));
      tBB.setAttribute('points', pts(bbV));
      // stored charge: full → partly drained → restored
      const n = phase <= 1 ? 6 : phase === 2 ? Math.round(6 - 3 * k) : phase === 3 ? 3 : Math.round(3 + 3 * k);
      charge.forEach((c, i) => c.setAttribute('opacity', i < n ? 1 : 0.12));
      // electrons from bitline into the cell during charge sharing
      e.forEach((d, i) => {
        if (phase !== 2) { at(d, -99, -99); return; }
        const u = (t * 0.7 + i / 7) % 1;
        const path = [[BL, 230], [BL, 160], [262, 160], [308, 160], [340, 160], [340, 188]];
        const n2 = path.length - 1, q = u * n2, j = Math.floor(q), f = q - j;
        at(d, path[j][0] + (path[j + 1][0] - path[j][0]) * f, path[j][1] + (path[j + 1][1] - path[j][1]) * f);
      });
    };
  }

  /* ---------------- Step 5 scenes ---------------- */
  function fetScene(s, on) {
    el('rect', { x: 80, y: 200, width: 600, height: 170, fill: '#e9e4d6' }, s);
    tx(s, 660, 360, 'p-type silicon', { anchor: 'end', size: 12, fill: K.mid });
    el('rect', { x: 110, y: 200, width: 160, height: 60, rx: 14, fill: '#c9d9e4', stroke: K.blue }, s);
    el('rect', { x: 490, y: 200, width: 160, height: 60, rx: 14, fill: '#c9d9e4', stroke: K.blue }, s);
    tx(s, 190, 285, 'source (n+)', { anchor: 'middle', size: 12, fill: K.mid });
    tx(s, 570, 285, 'drain (n+)', { anchor: 'middle', size: 12, fill: K.mid });
    el('rect', { x: 250, y: 190, width: 260, height: 10, fill: '#f6f5f0', stroke: K.soft }, s);
    tx(s, 518, 198, 'oxide', { size: 10.5, fill: K.soft });
    el('rect', { x: 250, y: 140, width: 260, height: 50, fill: on ? '#4a2c31' : K.slate }, s);
    tx(s, 380, 170, 'gate', { anchor: 'middle', size: 13, fill: '#fff', weight: 600 });
    // terminals
    [[190, 'S', '0 V'], [380, 'G', on ? '+V  (above threshold)' : '0 V'], [570, 'D', '+V']].forEach(([x, n, v]) => {
      el('line', { x1: x, y1: x === 380 ? 140 : 200, x2: x, y2: 90, stroke: K.ink, 'stroke-width': 1.5 }, s);
      tx(s, x, 80, n, { anchor: 'middle', serif: true, weight: 700, size: 15, fill: n === 'G' && on ? K.red : K.ink });
      tx(s, x, 62, v, { anchor: 'middle', size: 11.5, fill: K.mid });
    });
    if (on) {
      el('rect', { x: 262, y: 200, width: 236, height: 8, fill: '#9fc0d6' }, s);
      tx(s, 380, 228, 'channel (inversion layer)', { anchor: 'middle', size: 11.5, fill: K.blue });
      arrow(s, 300, 310, 460, 310, K.blue, 1.8); tx(s, 380, 300, 'electrons', { anchor: 'middle', size: 12, fill: K.blue });
      arrow(s, 460, 340, 300, 340, K.red, 1.8); tx(s, 380, 356, 'current (conventional)', { anchor: 'middle', size: 12, fill: K.red });
    } else {
      tx(s, 380, 240, 'no channel — no current', { anchor: 'middle', size: 12.5, fill: K.soft });
    }
    const es = [];
    for (let i = 0; i < 26; i++) es.push(Object.assign(dot(s, 3.6, K.blue), { _p: Math.random(), _y: 204 + Math.random() * 3.5, _x: Math.random(), _side: i % 2 }));
    return t => es.forEach((d, i) => {
      if (on) {
        const u = (d._p + t * 0.22) % 1;
        at(d, 150 + u * 460, u < 0.18 || u > 0.82 ? 215 + Math.sin(i) * 14 : d._y);
      } else {
        const x0 = d._side ? 125 : 505;
        at(d, x0 + d._x * 130 + Math.sin(t * 2 + i) * 2, 215 + ((i * 7) % 30) + Math.cos(t * 2.3 + i) * 2);
      }
    });
  }

  function inverterScene(s) {
    const x = 300;
    tx(s, x, 50, 'VDD', { anchor: 'middle', size: 13, weight: 600 });
    el('line', { x1: x - 40, y1: 58, x2: x + 40, y2: 58, stroke: K.ink, 'stroke-width': 2 }, s);
    el('line', { x1: x, y1: 58, x2: x, y2: 330, stroke: K.ink, 'stroke-width': 1.5 }, s);
    const pT = el('rect', { x: x - 28, y: 95, width: 56, height: 56, rx: 4, fill: '#fff', stroke: K.ink, 'stroke-width': 1.5 }, s);
    tx(s, x, 128, 'p-type', { anchor: 'middle', size: 12 });
    const nT = el('rect', { x: x - 28, y: 235, width: 56, height: 56, rx: 4, fill: '#fff', stroke: K.ink, 'stroke-width': 1.5 }, s);
    tx(s, x, 268, 'n-type', { anchor: 'middle', size: 12 });
    tx(s, x, 352, 'ground', { anchor: 'middle', size: 13, weight: 600 });
    el('line', { x1: x - 40, y1: 333, x2: x + 40, y2: 333, stroke: K.ink, 'stroke-width': 2 }, s);
    // input
    el('path', { d: `M140,193 H220 V123 H${x - 28} M220,193 V263 H${x - 28}`, fill: 'none', stroke: K.ink, 'stroke-width': 1.5 }, s);
    const inT = tx(s, 120, 198, '', { anchor: 'end', mono: true, size: 18, weight: 700 });
    tx(s, 120, 222, 'input', { anchor: 'end', size: 12, fill: K.mid });
    el('line', { x1: x, y1: 193, x2: 440, y2: 193, stroke: K.ink, 'stroke-width': 1.5 }, s);
    el('circle', { cx: x, cy: 193, r: 4, fill: K.ink }, s);
    const outT = tx(s, 456, 198, '', { mono: true, size: 18, weight: 700 });
    tx(s, 456, 222, 'output', { size: 12, fill: K.mid });
    // truth table
    tx(s, 560, 110, 'in  →  out', { mono: true, size: 13, fill: K.mid });
    const rows = [tx(s, 560, 140, '0   →   1', { mono: true, size: 14 }), tx(s, 560, 166, '1   →   0', { mono: true, size: 14 })];
    return t => {
      const a = Math.floor(t / 1.6) % 2;
      inT.textContent = a; outT.textContent = 1 - a;
      inT.setAttribute('fill', a ? K.red : K.ink); outT.setAttribute('fill', a ? K.ink : K.red);
      pT.setAttribute('fill', a ? '#fff' : '#fde6e7'); pT.setAttribute('stroke', a ? K.ink : K.red);
      nT.setAttribute('fill', a ? '#fde6e7' : '#fff'); nT.setAttribute('stroke', a ? K.red : K.ink);
      rows.forEach((r, i) => r.setAttribute('fill', i === a ? K.red : K.ink));
    };
  }

  function chainScene(s) {
    // NAND symbol with truth table
    el('path', { d: 'M70,90 H120 A40,40 0 0 1 120,170 H70 Z', fill: '#fff', stroke: K.ink, 'stroke-width': 1.6 }, s);
    el('circle', { cx: 166, cy: 130, r: 6, fill: '#fff', stroke: K.ink, 'stroke-width': 1.6 }, s);
    el('line', { x1: 40, y1: 110, x2: 70, y2: 110, stroke: K.ink, 'stroke-width': 1.5 }, s);
    el('line', { x1: 40, y1: 150, x2: 70, y2: 150, stroke: K.ink, 'stroke-width': 1.5 }, s);
    el('line', { x1: 172, y1: 130, x2: 200, y2: 130, stroke: K.ink, 'stroke-width': 1.5 }, s);
    tx(s, 110, 70, 'NAND', { anchor: 'middle', serif: true, weight: 700, size: 15 });
    const ia = tx(s, 30, 115, '', { anchor: 'end', mono: true, size: 14 });
    const ib = tx(s, 30, 155, '', { anchor: 'end', mono: true, size: 14 });
    const io = tx(s, 208, 135, '', { mono: true, size: 14, weight: 700 });
    tx(s, 110, 200, 'out = NOT (a AND b)', { anchor: 'middle', mono: true, size: 12, fill: K.mid });
    tx(s, 110, 222, '4 transistors in CMOS', { anchor: 'middle', size: 12, fill: K.soft });
    // chain
    const names = ['NAND gates', 'adder', 'multiplier', 'MAC unit', 'tensor core', 'attention'];
    const boxes = names.map((n, i) => {
      const y = 270, w = 104, x = 30 + i * 120;
      const b = el('rect', { x, y, width: w, height: 46, rx: 4, fill: '#fff', stroke: K.ink, 'stroke-width': 1.4 }, s);
      tx(s, x + w / 2, y + 28, n, { anchor: 'middle', size: 12.5, weight: 600 });
      if (i < names.length - 1) arrow(s, x + w + 2, y + 23, x + 118, y + 23, K.mid, 1.3);
      return b;
    });
    tx(s, 30 + 5 * 120 + 52, 340, '(Step 1)', { anchor: 'middle', size: 11.5, fill: K.soft });
    tx(s, 30 + 4 * 120 + 52, 340, '(Step 2)', { anchor: 'middle', size: 11.5, fill: K.soft });
    // NAND truth table
    tx(s, 330, 90, 'a b → out', { mono: true, size: 13, fill: K.mid });
    const tt = [[0, 0], [0, 1], [1, 0], [1, 1]].map((r, i) => tx(s, 330, 118 + i * 24, `${r[0]} ${r[1]} →  ${r[0] && r[1] ? 0 : 1}`, { mono: true, size: 14 }));
    return t => {
      const k = Math.floor(t / 1.2) % 4, a = k >> 1, b = k & 1;
      ia.textContent = a; ib.textContent = b; io.textContent = a && b ? 0 : 1;
      tt.forEach((r, i) => r.setAttribute('fill', i === k ? K.red : K.ink));
      const j = Math.floor(t / 0.7) % names.length;
      boxes.forEach((bx, i) => { bx.setAttribute('fill', i === j ? '#fde6e7' : '#fff'); bx.setAttribute('stroke', i === j ? K.red : K.ink); });
    };
  }

  /* ---------------- player ---------------- */
  window.COMPUTE_STEPS = window.COMPUTE_STEPS || {};
  window.COMPUTE_STEPS.ai = AI_STEPS;
  let app = 'ai';
  let STEPS = AI_STEPS;
  let root, stepIdx = 0, frameIdx = 0, tick = null, t0 = 0, raf = 0, playing = false, touched = false;
  const AUTO = 7000;

  function render() {
    root = document.getElementById('compute-steps-root');
    if (!root) return;
    root.innerHTML = `
      <div class="cs-tabs" role="tablist"></div>
      <div class="cs-body">
        <div class="cs-figure"><svg class="cs-svg" viewBox="0 0 760 400" role="img"></svg></div>
        <div class="cs-text">
          <div class="cs-where"></div>
          <h3 class="cs-title"></h3>
          <p class="cs-desc"></p>
          <div class="cs-ctl">
            <button class="cs-prev" aria-label="Previous">←</button>
            <div class="cs-dots"></div>
            <button class="cs-next" aria-label="Next">→</button>
            <button class="cs-play"></button>
          </div>
          <button class="cs-up"></button>
        </div>
      </div>`;
    root.querySelector('.cs-prev').addEventListener('click', () => { move(-1); userTouched(); });
    root.querySelector('.cs-next').addEventListener('click', () => { move(1); userTouched(); });
    root.querySelector('.cs-play').addEventListener('click', () => { playing = !playing; t0 = performance.now(); paintCtl(); });
    root.querySelector('.cs-up').addEventListener('click', () => {
      const lv = STEPS[stepIdx].level;
      if (window.SystemView) {
        const list = (window.SYSTEM_STACK[app].levels || []).map(l => l.id);
        window.SystemView.go(list.indexOf(lv));
        const st = document.querySelector('.sy-descent');
        if (st) st.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    renderTabs();
    setStep(0, 0);
  }

  function renderTabs() {
    const tabs = root.querySelector('.cs-tabs');
    tabs.innerHTML = STEPS.map((s, i) => `<button class="cs-tab" role="tab" data-i="${i}"><b>${i + 1}</b><span>${s.name}</span></button>`).join('');
    tabs.querySelectorAll('.cs-tab').forEach(b => b.addEventListener('click', () => { setStep(+b.dataset.i, 0); userTouched(); }));
  }

  function setApp(id) {
    const list = window.COMPUTE_STEPS[id];
    if (!list || id === app) return;
    app = id; STEPS = list; touched = false; playing = false;
    if (!root) return;
    renderTabs();
    setStep(0, 0);
  }

  function userTouched() { touched = true; if (window.AppNav && window.AppNav.syncHash) window.AppNav.syncHash(); }

  function move(d) {
    const st = STEPS[stepIdx];
    let f = frameIdx + d, s = stepIdx;
    if (f >= st.frames.length) { s = (stepIdx + 1) % STEPS.length; f = 0; }
    else if (f < 0) { s = (stepIdx - 1 + STEPS.length) % STEPS.length; f = STEPS[s].frames.length - 1; }
    setStep(s, f);
  }

  function setStep(s, f) {
    stepIdx = s; frameIdx = f;
    const st = STEPS[s], fr = st.frames[f];
    root.querySelectorAll('.cs-tab').forEach((b, i) => b.classList.toggle('is-active', i === s));
    root.querySelector('.cs-where').innerHTML = `<b>Step ${s + 1}</b> · ${st.where}`;
    root.querySelector('.cs-title').textContent = fr.title;
    root.querySelector('.cs-desc').textContent = fr.text;
    const lv = (window.SYSTEM_STACK[app].levels || []).find(l => l.id === st.level);
    root.querySelector('.cs-up').textContent = lv ? `↑ See it in 3D: ${lv.name}` : '';
    const dots = root.querySelector('.cs-dots');
    dots.innerHTML = st.frames.map((_, i) => `<button class="cs-dot${i === f ? ' is-active' : ''}" data-i="${i}" aria-label="Frame ${i + 1}"></button>`).join('');
    dots.querySelectorAll('.cs-dot').forEach(d => d.addEventListener('click', () => { setStep(stepIdx, +d.dataset.i); userTouched(); }));
    const svg = root.querySelector('.cs-svg');
    svg.innerHTML = '';
    svg.setAttribute('aria-label', fr.title);
    tick = fr.draw(svg) || null;
    t0 = performance.now();
    paintCtl();
    if (!raf) raf = requestAnimationFrame(loop);
  }

  function paintCtl() {
    const b = root.querySelector('.cs-play');
    b.textContent = playing ? 'Pause' : 'Play all';
    b.classList.toggle('is-on', playing);
  }

  function visible() {
    const v = document.getElementById('view-system');
    return v && v.classList.contains('active') && !document.hidden;
  }

  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!visible()) return;
    const t = Math.max(0, (now - t0) / 1000);   // rAF time can trail t0 by a frame
    if (tick) tick(t);
    if (playing && now - t0 > AUTO) move(1);
  }

  window.ComputeSteps = {
    get names() { return STEPS.map(s => s.name); },
    setApp,
    reset() { touched = false; },
    show(n, silent) { if (!root) render(); if (n >= 1 && n <= STEPS.length) { setStep(n - 1, 0); touched = true; if (!silent && window.AppNav && window.AppNav.syncHash) window.AppNav.syncHash(); } },
    current() { return touched ? stepIdx + 1 : 0; },
    // drawing kit for js/compute-steps-more.js
    kit: { NS, K, el, tx, f2, fi, ease, clamp, matrix, paint, arrow, dot, at, mul, fetScene, inverterScene, chainScene },
    // for tests: the attention numbers actually shown
    _attention: { Q, K: Km, V, S, A, O }
  };

  function boot() { if (root) return; if (document.getElementById('compute-steps-root')) render(); else setTimeout(boot, 30); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
