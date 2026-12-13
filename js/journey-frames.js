// Journeys for Part 02: input → down the stack → transistors → back up → output.
// Every number shown is computed here (FP16 encoding, binary adds, Hamming code, PID, PWM);
// curves marked "illustrative" show shape only.
(function () {
  'use strict';
  const KIT = window.ComputeKit;
  const LIB = window.COMPUTE_STEPS || {};
  if (!KIT) return;
  const { K, el, tx, arrow, dot, at, ease, clamp, fetScene, inverterScene, hbmScene, dramScene,
    plot, pl, pts, rect, line, sw, on, chain, cycleChain, pidSim, trench2d, lossPlot, strike2d, sramScene } = KIT;
  const AI = LIB.ai, EV = LIB.automotive, RB = LIB.robotics, SA = LIB.aerospace;
  const frames = (lib, i, from, to) => lib[i].frames.slice(from || 0, to == null ? undefined : to);

  /* ---------------- shared state + inputs ---------------- */
  const S = window.JourneyState = { pedal: 0.4, target: 90, angle: 0, edac: true };
  window.JOURNEY_INPUTS = {
    pedal: {
      label: 'Accelerator pedal',
      html: s => `<input type="range" min="0" max="100" value="${Math.round(s.pedal * 100)}" class="jy-range"><output>${Math.round(s.pedal * 100)} %</output>`,
      bind: (box, s, cb) => { const r = box.querySelector('input'), o = box.querySelector('output'); r.addEventListener('input', () => { s.pedal = r.value / 100; o.textContent = r.value + ' %'; cb(); }); }
    },
    target: {
      label: 'Target elbow angle',
      html: s => `<input type="range" min="10" max="150" value="${s.target}" class="jy-range"><output>${s.target}°</output>`,
      bind: (box, s, cb) => { const r = box.querySelector('input'), o = box.querySelector('output'); r.addEventListener('input', () => { s.target = +r.value; o.textContent = r.value + '°'; cb(); }); }
    },
    edac: {
      label: 'Error correction (EDAC)',
      html: s => `<span class="jy-toggle"><input type="checkbox" ${s.edac ? 'checked' : ''}><em>${s.edac ? 'on' : 'off'}</em></span>`,
      bind: (box, s, cb) => { const c = box.querySelector('input'), e = box.querySelector('em'); c.addEventListener('change', () => { s.edac = c.checked; e.textContent = c.checked ? 'on' : 'off'; cb(); }); }
    }
  };

  /* ---------------- number helpers ---------------- */
  const bin = (n, w) => (n >>> 0).toString(2).padStart(w, '0').slice(-w);
  // IEEE 754 half precision, normal numbers
  function fp16(x) {
    const s = x < 0 ? 1 : 0; x = Math.abs(x);
    let e = Math.floor(Math.log2(x)), m = Math.round((x / 2 ** e - 1) * 1024);
    if (m === 1024) { m = 0; e++; }
    const E = e + 15, word = (s << 15) | (E << 10) | m;
    return { s, E, m, e, bits: bin(word, 16), hex: '0x' + word.toString(16).toUpperCase().padStart(4, '0'), value: (s ? -1 : 1) * 2 ** e * (1 + m / 1024) };
  }
  const W = 0.75, X = 1.25, C0 = 0.5;            // weight, activation, running sum
  const FW = fp16(W), FX = fp16(X), FP = fp16(W * X);
  const SUM = W * X + C0;

  // ripple-carry add, LSB first, returns per-bit records
  function ripple(a, b, w) {
    let c = 0; const out = [];
    for (let i = 0; i < w; i++) {
      const A = (a >> i) & 1, B = (b >> i) & 1, x1 = A ^ B, s = x1 ^ c, co = (A & B) | (c & x1);
      out.push({ i, A, B, cin: c, x1, s, cout: co }); c = co;
    }
    return { bits: out, sum: out.reduce((v, r) => v | (r.s << r.i), 0), carry: c };
  }

  // Hamming(7,4): positions 1..7 = p1 p2 d1 p4 d2 d3 d4
  function hamming(d) {
    const [d1, d2, d3, d4] = d;
    const p1 = d1 ^ d2 ^ d4, p2 = d1 ^ d3 ^ d4, p4 = d2 ^ d3 ^ d4;
    return [p1, p2, d1, p4, d2, d3, d4];
  }
  function syndrome(c) {
    const s1 = c[0] ^ c[2] ^ c[4] ^ c[6], s2 = c[1] ^ c[2] ^ c[5] ^ c[6], s4 = c[3] ^ c[4] ^ c[5] ^ c[6];
    return { s1, s2, s4, pos: s1 + 2 * s2 + 4 * s4 };
  }
  const PIXEL = 178;                              // 1011 0010
  const NIB = [(PIXEL >> 7) & 1, (PIXEL >> 6) & 1, (PIXEL >> 5) & 1, (PIXEL >> 4) & 1];
  const CODE = hamming(NIB);
  const HIT = 5;                                  // position the particle flips (d2)
  const BAD = CODE.slice(); BAD[HIT - 1] ^= 1;
  const SYN = syndrome(BAD);
  const FIXED = BAD.slice(); if (SYN.pos) FIXED[SYN.pos - 1] ^= 1;
  const nibOf = c => [c[2], c[4], c[5], c[6]];
  const pixelFrom = c => { const n = nibOf(c); return ((n[0] << 3 | n[1] << 2 | n[2] << 1 | n[3]) << 4) | (PIXEL & 15); };

  // robot: joint encoder with 4,096 counts per turn (example)
  const CPR = 4096;
  const counts = deg => Math.round(deg / 360 * CPR);
  // the angle the encoder reads at the moment we look: 30 % of the way into the move
  const midAngle = () => S.angle === S.target ? S.angle : S.angle + (S.target - S.angle) * 0.3;

  // EV example parameters (not a specific car)
  const EVP = { Tmax: 300, kt: 0.75, mass: 1900, r: 0.34, gear: 9, CdA: 0.6, crr: 0.01 };
  const modIdx = p => 0.15 + 0.8 * p;

  /* ---------------- small drawing helpers ---------------- */
  const g = (p, tr) => el('g', tr ? { transform: tr } : {}, p);
  function bitBoxes(p, x, y, bits, o) {
    o = o || {};
    const w = o.w || 24, h = o.h || 30, gap = o.gap || 3;
    return bits.split('').map((b, i) => {
      const r = rect(p, x + i * (w + gap) + (o.groups ? o.groups.filter(k => i >= k).length * 8 : 0), y, w, h, { rx: 2, fill: '#fff' });
      const t = tx(p, +r.getAttribute('x') + w / 2, y + h / 2 + 5, b, { anchor: 'middle', mono: true, size: o.size || 14, weight: 700 });
      return { r, t, b };
    });
  }
  function laptop(p, x, y, w) {
    const h = w * 0.62;
    rect(p, x, y, w, h, { rx: 6, fill: '#fff' });
    rect(p, x + 8, y + 8, w - 16, h - 16, { rx: 2, fill: K.paper, stroke: K.line });
    el('path', { d: `M${x - 14},${y + h + 12} H${x + w + 14} L${x + w},${y + h} H${x} Z`, fill: '#e2e0da', stroke: K.ink, 'stroke-width': 1.2 }, p);
    return { x: x + 14, y: y + 14, w: w - 28, h: h - 28 };
  }
  function building(p, x, y, w, h, label) {
    rect(p, x, y, w, h, Object.assign({ rx: 2, fill: PAPER }, SHD));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) rect(p, x + 10 + j * (w - 20) / 4, y + 16 + i * 22, (w - 20) / 4 - 6, 12, { rx: 1, fill: MEM, stroke: STEEL, 'stroke-width': 0.7 });
    tx(p, x + w / 2, y + h + 16, label, { anchor: 'middle', size: 12, weight: 600 });
  }
  function mac(p, x, y, labels) {
    const bx = (bx0, by0, w, h, l) => { rect(p, bx0, by0, w, h); tx(p, bx0 + w / 2, by0 + h / 2 + 6, l, { anchor: 'middle', serif: true, weight: 700, size: 18 }); };
    bx(x + 120, y + 40, 60, 60, '×'); bx(x + 260, y + 40, 60, 60, '+');
    const ta = tx(p, x, y + 40, labels[0], { mono: true, size: 15 }), tb = tx(p, x, y + 110, labels[1], { mono: true, size: 15 });
    el('path', { d: `M${x + 70},${y + 35} H${x + 100} V${y + 60} H${x + 120}`, fill: 'none', stroke: K.mid, 'stroke-width': 1.4 }, p);
    el('path', { d: `M${x + 70},${y + 105} H${x + 100} V${y + 80} H${x + 120}`, fill: 'none', stroke: K.mid, 'stroke-width': 1.4 }, p);
    arrow(p, x + 180, y + 70, x + 260, y + 70, K.mid, 1.4);
    const tp = tx(p, x + 220, y + 62, '', { anchor: 'middle', mono: true, size: 13, fill: K.red });
    tx(p, x + 290, y + 150, labels[2], { anchor: 'middle', mono: true, size: 13 });
    arrow(p, x + 290, y + 140, x + 290, y + 102, K.mid, 1.4);
    arrow(p, x + 320, y + 70, x + 400, y + 70, K.mid, 1.4);
    const to = tx(p, x + 410, y + 76, '', { mono: true, size: 17, weight: 700, fill: K.red });
    return { ta, tb, tp, to };
  }

  (function () {
    if (document.getElementById('jsh-defs')) return;
    const NSs = 'http://www.w3.org/2000/svg';
    const h = document.createElementNS(NSs, 'svg'); h.setAttribute('id', 'jsh-defs'); h.setAttribute('width', 0); h.setAttribute('height', 0); h.style.position = 'absolute';
    h.innerHTML = '<defs><filter id="jsh" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="1.5" stdDeviation="2.2" flood-color="#16191d" flood-opacity="0.12"/></filter></defs>';
    (document.body || document.documentElement).appendChild(h);
  })();
  const SHD = { filter: 'url(#jsh)' };
  const MEM = '#dfe3e7', MEM2 = '#e9ecef', PANEL = '#f3f4f6', STEEL = '#8d96a0', PAPER = '#fbfaf7';
  function ftitle(s, title) { tx(s, 380, 30, title, { anchor: 'middle', serif: true, weight: 700, size: 16 }); }
  function kick(s, x, y, t) { tx(s, x, y, t.toUpperCase(), { size: 9.5, weight: 700, fill: K.soft }); }

  /* ===================================================================== AI ===== */
  const TOKENS = ['What', ' is', ' HB', 'M', '?'];
  const ANSWER = ['HBM', ' is', ' DRAM', ' stacked', ' in', ' layers', ' right', ' next', ' to', ' the', ' processor,', ' so', ' data', ' travels', ' over', ' short,', ' very', ' wide', ' connections.'];
  const VOCAB = [['HBM', 2.1], ['High', 1.3], ['It', 0.9], ['The', 0.6], ['DRAM', -0.4]];

  function aiPrompt(s) {
    const L = laptop(s, 220, 44, 320);
    const typed = tx(s, L.x + 12, L.y + 40, '', { size: 16 });
    tx(s, L.x + 12, L.y + 18, 'You', { size: 11, fill: K.soft, weight: 600 });
    const caret = el('rect', { width: 2, height: 18, fill: K.red }, s);
    const chips = TOKENS.map((t, i) => { const gg = g(s); const x = 160 + i * 92; rect(gg, x, 300, 84, 34, { rx: 17 }); tx(gg, x + 42, 322, JSON.stringify(t), { anchor: 'middle', mono: true, size: 12.5 }); gg.setAttribute('opacity', 0); return gg; });
    tx(s, 380, 366, 'tokens (illustrative split — real tokenizers differ)', { anchor: 'middle', size: 11.5, fill: K.soft });
    const full = TOKENS.join('');
    return t => {
      const n = Math.min(full.length, Math.floor(t * 9));
      typed.textContent = full.slice(0, n);
      caret.setAttribute('x', L.x + 14 + typed.getComputedTextLength()); caret.setAttribute('y', L.y + 25);
      caret.setAttribute('opacity', Math.floor(t * 2) % 2 ? 0 : 1);
      chips.forEach((c, i) => c.setAttribute('opacity', clamp((t - 1.8 - i * 0.25) * 3, 0, 1)));
    };
  }

  function aiNetwork(s, S, back) {
    ftitle(s, back ? 'The answer travels back' : 'Packets over the internet');
    laptop(s, 30, 150, 140);
    rect(s, 230, 190, 70, 40, SHD); tx(s, 265, 215, 'router', { anchor: 'middle', size: 12 });
    building(s, 590, 140, 140, 110, 'data center');
    line(s, 180, 210, 230, 210, K.mid);
    el('path', { d: 'M300,210 C380,150 460,270 590,200', fill: 'none', stroke: K.blue, 'stroke-width': 3, opacity: 0.35 }, s);
    tx(s, 445, 175, 'optical fiber — bits as pulses of light', { anchor: 'middle', size: 12, fill: K.blue });
    const pk = []; for (let i = 0; i < 10; i++) pk.push(el('rect', { width: 10, height: 6, rx: 2, fill: K.red }, s));
    const bez = u => { const p0 = [300, 210], p1 = [380, 150], p2 = [460, 270], p3 = [590, 200]; const m = 1 - u; return [m * m * m * p0[0] + 3 * m * m * u * p1[0] + 3 * m * u * u * p2[0] + u * u * u * p3[0], m * m * m * p0[1] + 3 * m * m * u * p1[1] + 3 * m * u * u * p2[1] + u * u * u * p3[1]]; };
    tx(s, 380, 330, back ? 'the answer returns the same way, token by token' : 'your tokens travel as packets', { anchor: 'middle', size: 13, fill: K.mid });
    return t => pk.forEach((r, i) => { let u = (t * 0.35 + i / 10) % 1; if (back) u = 1 - u; const [x, y] = bez(u); r.setAttribute('x', x - 5); r.setAttribute('y', y - 3); });
  }

  function aiDatacenter(s) {
    ftitle(s, 'Into the data center: hall → rack → compute tray');
    // 1. hall, top view
    kick(s, 24, 62, '1 · Hall (top view)');
    const lb = rect(s, 24, 76, 92, 30, Object.assign({ fill: '#fff' }, SHD)); tx(s, 70, 95, 'load balancer', { anchor: 'middle', size: 10.5, weight: 600 });
    tx(s, 130, 95, '← from the internet', { size: 10, fill: K.soft });
    rect(s, 24, 120, 220, 214, { fill: PAPER, stroke: STEEL });
    const racks = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 7; c++) racks.push(rect(s, 36 + c * 29, 134 + r * 50, 22, 26, { rx: 1.5, fill: MEM2, stroke: STEEL, 'stroke-width': 0.8 }));
    for (let r = 0; r < 4; r++) tx(s, 36, 172 + r * 50, '', {});
    tx(s, 134, 350, 'rows of racks', { anchor: 'middle', size: 10.5, fill: K.soft });
    const R0 = racks[2 * 7 + 3]; const rx0 = +R0.getAttribute('x'), ry0 = +R0.getAttribute('y');
    // 2. one rack, front view
    kick(s, 290, 62, '2 · One rack (front)');
    const RX = 290, RY = 76, RW = 120;
    rect(s, RX, RY, RW, 258, Object.assign({ fill: PAPER, stroke: K.ink }, SHD));
    const plan = ['power', 'c', 'c', 'c', 'c', 's', 's', 's', 'c', 'c', 'c', 'c', 'power'];
    let y = RY + 8, trayHit = null; const slots = [];
    plan.forEach((k, i) => {
      const h = k === 'c' ? 20 : 15;
      const r = rect(s, RX + 8, y, RW - 16, h, { rx: 1.5, fill: k === 'c' ? '#fff' : k === 's' ? MEM : '#f1ede3', stroke: k === 'power' ? '#9c8f6e' : STEEL, 'stroke-width': 0.8 });
      if (k === 's') for (let q = 0; q < 6; q++) rect(s, RX + 16 + q * 15, y + 5, 9, 5, { rx: 0.5, fill: STEEL, stroke: 'none' });
      slots.push({ r, k, y, h });
      if (k === 'c' && i === 9) trayHit = { r, y, h };
      y += h + 3;
    });
    tx(s, RX + RW + 8, RY + 52, 'compute', { size: 10, fill: K.mid }); tx(s, RX + RW + 8, RY + 64, 'trays', { size: 10, fill: K.mid });
    tx(s, RX + RW + 8, RY + 134, 'switch', { size: 10, fill: K.mid }); tx(s, RX + RW + 8, RY + 146, 'trays', { size: 10, fill: K.mid });
    tx(s, RX + RW + 8, RY + 18, 'power', { size: 10, fill: K.mid });
    // zoom lines: hall rack → rack
    el('path', { d: `M${rx0 + 22},${ry0} L${RX},${RY} M${rx0 + 22},${ry0 + 26} L${RX},${RY + 258}`, stroke: K.red, 'stroke-width': 0.8, 'stroke-dasharray': '3 3', fill: 'none', opacity: 0.6 }, s);
    // 3. one compute tray, top view
    kick(s, 470, 62, '3 · One compute tray (top)');
    const TX0 = 470, TY0 = 76;
    rect(s, TX0, TY0, 270, 258, Object.assign({ fill: PAPER, stroke: K.ink }, SHD));
    const gpus = [], cpus = [];
    [0, 1].forEach(b => {
      const bx = TX0 + 10 + b * 128;
      rect(s, bx, TY0 + 12, 122, 232, { rx: 2, fill: '#f6f4ee', stroke: STEEL });
      tx(s, bx + 61, TY0 + 28, `board ${b + 1}`, { anchor: 'middle', size: 9.5, fill: K.soft, weight: 700 });
      [0, 1].forEach(g2 => {
        const gx = bx + 8 + g2 * 56, gy = TY0 + 40;
        const gr = rect(s, gx, gy, 50, 64, Object.assign({ rx: 2, fill: '#fff' }, SHD));
        rect(s, gx + 14, gy + 12, 10, 40, { rx: 1, fill: PANEL, stroke: STEEL, 'stroke-width': 0.6 }); rect(s, gx + 26, gy + 12, 10, 40, { rx: 1, fill: PANEL, stroke: STEEL, 'stroke-width': 0.6 });
        for (let q = 0; q < 4; q++) { rect(s, gx + 4, gy + 8 + q * 12, 8, 9, { rx: 0.5, fill: MEM, stroke: STEEL, 'stroke-width': 0.5 }); rect(s, gx + 38, gy + 8 + q * 12, 8, 9, { rx: 0.5, fill: MEM, stroke: STEEL, 'stroke-width': 0.5 }); }
        tx(s, gx + 25, gy + 78, 'GPU', { anchor: 'middle', size: 10, weight: 600 });
        gpus.push(gr);
      });
      const cr = rect(s, bx + 31, TY0 + 140, 60, 46, Object.assign({ rx: 2, fill: '#eef1f3' }, SHD)); tx(s, bx + 61, TY0 + 167, 'CPU', { anchor: 'middle', size: 10, weight: 600 });
      cpus.push(cr);
      tx(s, bx + 61, TY0 + 220, '1 Grace + 2 Blackwell', { anchor: 'middle', size: 9.5, fill: K.soft });
    });
    el('path', { d: `M${RX + RW - 8},${trayHit.y} L${TX0},${TY0} M${RX + RW - 8},${trayHit.y + trayHit.h} L${TX0},${TY0 + 258}`, stroke: K.red, 'stroke-width': 0.8, 'stroke-dasharray': '3 3', fill: 'none', opacity: 0.6 }, s);
    const cap = tx(s, 380, 380, '', { anchor: 'middle', size: 12.5, fill: K.mid });
    const p = dot(s, 6, K.red);
    const path = [[124, 91], [70, 106], [70, 116], [rx0 + 11, ry0 + 13], [RX + RW / 2, trayHit.y + trayHit.h / 2], [TX0 + 10 + 61, TY0 + 163], [TX0 + 10 + 8 + 25, TY0 + 72]];
    const steps = ['a request arrives from the internet', 'the load balancer picks a server', 'in one rack…', '…one compute tray', 'its CPU takes the tokens', 'and hands them to a GPU, where the weights wait in HBM'];
    const seg = u => { const n = path.length - 1, q = Math.min(n - 1e-6, u * n), j = Math.floor(q), f = q - j; return [path[j][0] + (path[j + 1][0] - path[j][0]) * f, path[j][1] + (path[j + 1][1] - path[j][1]) * f, j]; };
    return t => {
      const u = (t * 0.16) % 1; const [x, y, j] = seg(u); at(p, x, y);
      on(lb, j <= 1); on(R0, j >= 2); on(trayHit.r, j >= 3); on(cpus[0], j === 4); on(gpus[0], j >= 5);
      cap.textContent = steps[Math.min(steps.length - 1, j)];
    };
  }

  function aiEmbed(s) {
    ftitle(s, 'Tokens become vectors; every layer is matrix multiplies');
    kick(s, 24, 62, 'tokens');
    const chips = TOKENS.map((tk, i) => { const r = rect(s, 24, 74 + i * 44, 84, 30, { rx: 15 }); tx(s, 66, 94 + i * 44, JSON.stringify(tk), { anchor: 'middle', mono: true, size: 11.5 }); return r; });
    kick(s, 150, 62, 'embedding table (in HBM)');
    const rows = [];
    for (let i = 0; i < 9; i++) rows.push(rect(s, 150, 74 + i * 26, 190, 20, { rx: 1.5, fill: i % 2 ? '#fff' : PAPER, stroke: STEEL, 'stroke-width': 0.8 }));
    const hit = [1, 3, 4, 6, 7];
    const link = el('path', { d: '', stroke: K.red, 'stroke-width': 1.2, fill: 'none', 'stroke-dasharray': '3 3' }, s);
    kick(s, 150, 330, 'one row per token: a vector');
    const vec = tx(s, 150, 350, '', { mono: true, size: 12, fill: K.red });
    tx(s, 150, 368, '(illustrative values; real vectors have thousands of numbers)', { size: 10, fill: K.soft });
    // layer stack
    kick(s, 420, 62, 'transformer layers');
    const layers = [];
    for (let i = 0; i < 5; i++) {
      const y = 280 - i * 50;
      const a1 = rect(s, 420, y, 150, 38, Object.assign({}, i === 0 ? SHD : {})); tx(s, 495, y + 24, 'attention', { anchor: 'middle', size: 11.5, weight: 600 });
      const a2 = rect(s, 578, y, 150, 38); tx(s, 653, y + 24, 'feed-forward', { anchor: 'middle', size: 11.5, weight: 600 });
      tx(s, 412, y + 24, i === 4 ? 'N' : String(i + 1), { anchor: 'end', size: 10.5, fill: K.soft });
      layers.push([a1, a2]);
    }
    tx(s, 574, 344, 'both are mostly: numbers × weights, then summed', { anchor: 'middle', size: 11.5, fill: K.red });
    arrow(s, 346, 180, 414, 290, K.mid, 1.2);
    const VALS = ['0.12  −0.40  0.83  0.05  …', '−0.31  0.27  0.09  −0.66  …', '0.48  0.11  −0.22  0.70  …', '0.03  −0.58  0.36  0.14  …', '−0.19  0.64  0.01  −0.37  …'];
    return t => {
      const k = Math.floor(t / 0.8) % TOKENS.length;
      chips.forEach((c, i) => on(c, i === k)); rows.forEach((r, i) => on(r, i === hit[k]));
      link.setAttribute('d', `M108,${89 + k * 44} C130,${89 + k * 44} 130,${84 + hit[k] * 26} 150,${84 + hit[k] * 26}`);
      vec.textContent = `[ ${VALS[k]} ]`;
      const L = Math.floor(t / 0.45) % 10;
      layers.forEach((pr, i) => pr.forEach((r, j) => on(r, Math.floor(L / 2) === i && L % 2 === j)));
    };
  }

  function aiHBMstage(s) {
    const tick = hbmScene(s, 2);
    rect(s, 470, 30, 270, 64, { fill: '#fff' });
    tx(s, 482, 52, `one weight: ${W}`, { size: 13, weight: 600 });
    tx(s, 482, 74, `FP16 ${FW.hex} = ${FW.bits.slice(0, 1)} ${FW.bits.slice(1, 6)} ${FW.bits.slice(6)}`, { mono: true, size: 11.5, fill: K.red });
    return tick;
  }

  function aiTensor(s) {
    const m = mac(s, 60, 90, [`x = ${X}`, `w = ${W}`, `sum = ${C0}`]);
    tx(s, 60, 60, 'one multiply-accumulate inside a tensor core', { size: 13, weight: 600 });
    tx(s, 60, 300, `${X} × ${W} = ${W * X}, then + ${C0} = ${SUM}`, { mono: true, size: 14 });
    tx(s, 60, 326, 'A real model does this for every weight, every token — billions of times.', { size: 12.5, fill: K.soft });
    const tiles = []; for (let i = 0; i < 24; i++) tiles.push(rect(s, 560 + (i % 6) * 28, 230 + Math.floor(i / 6) * 28, 22, 22, { rx: 2 }));
    tx(s, 560, 222, 'many units, in parallel', { size: 11, fill: K.soft });
    return t => {
      m.tp.textContent = t > 1 ? String(W * X) : '';
      m.to.textContent = t > 2 ? String(SUM) : '';
      tiles.forEach((r, i) => on(r, ((t * 2 + i * 0.37) % 1) < 0.5));
    };
  }

  function aiBottom(s) {
    const top = chain(s, ['multiply', 'adders', 'full adder', 'NAND gates', 'transistors'], 30);
    const gg = g(s, 'translate(110,100) scale(0.72)');
    const f = fetScene(gg, true);
    return t => { cycleChain(top, t, 0.6); f(t); };
  }

  // DQ lanes + strobe: the 16 bits of the weight are sampled and reassembled (illustrative lane/beat mapping)
  function phyFrame(s) {
    const lanes = 4, beats = 4, bits = FW.bits;
    tx(s, 380, 30, `receiving ${W}: 4 lanes × 4 bits (illustrative — a real HBM3 channel has 64 data lines)`, { anchor: 'middle', size: 12, fill: K.mid });
    const X0 = 110, BW = 90, Y0 = 60, LH = 46;
    const marks = [];
    for (let l = 0; l < lanes; l++) {
      const y = Y0 + l * LH;
      tx(s, 40, y + 22, `DQ${l}`, { size: 12, weight: 700 });
      let d = '';
      for (let b = 0; b < beats; b++) { const v = bits[l * beats + b] === '1'; const yy = y + (v ? 6 : 34); d += (b ? ' L' : 'M') + `${X0 + b * BW + (b ? 6 : 0)},${yy} L${X0 + (b + 1) * BW},${yy}`; }
      el('path', { d, fill: 'none', stroke: K.ink, 'stroke-width': 2 }, s);
      for (let b = 0; b < beats; b++) { const t = tx(s, X0 + b * BW + BW / 2, y + 24, bits[l * beats + b], { anchor: 'middle', mono: true, size: 15, weight: 700, fill: K.red }); t.setAttribute('opacity', 0); marks.push({ t, k: b * lanes + l, lane: l, beat: b }); }
    }
    const ys = Y0 + lanes * LH + 10;
    tx(s, 40, ys + 22, 'RDQS', { size: 12, weight: 700, fill: K.teal });
    let q = `M${X0},${ys + 34}`; for (let b = 0; b < beats; b++) q += ` V${ys + (b % 2 ? 34 : 6)} H${X0 + (b + 1) * BW}`;
    el('path', { d: q, fill: 'none', stroke: K.teal, 'stroke-width': 2 }, s);
    const cur = el('line', { x1: 0, y1: Y0 - 6, x2: 0, y2: ys + 40, stroke: K.red, 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }, s);
    tx(s, 560, ys + 24, 'strobe delayed to the middle', { size: 11.5, fill: K.red });
    tx(s, 560, ys + 40, 'of each bit → sample', { size: 11.5, fill: K.red });
    tx(s, 40, 362, 'register', { size: 11, fill: K.soft });
    const reg = bitBoxes(s, 110, 344, '0000000000000000', { w: 24, h: 28, gap: 3, groups: [1, 6], size: 13 });
    const out = tx(s, 590, 364, '', { mono: true, size: 14, fill: K.red, weight: 700 });
    return t => {
      const k = (t % 7) / 7, pos = clamp(k / 0.8, 0, 1) * beats;
      const x = X0 + Math.min(beats - 0.5, Math.floor(pos) + 0.5) * BW;
      cur.setAttribute('x1', x); cur.setAttribute('x2', x);
      const done = Math.floor(pos);
      marks.forEach(m => m.t.setAttribute('opacity', m.beat < done ? 1 : 0));
      reg.forEach((r, i) => { const lane = Math.floor(i / beats), beat = i % beats; const got = beat < done; r.t.textContent = got ? bits[i] : '·'; r.r.setAttribute('fill', got ? (bits[i] === '1' ? '#fde6e7' : '#fff') : K.paper); void lane; });
      out.textContent = done >= beats ? `= ${FW.hex} = ${W}` : '';
    };
  }

  function storeFrame(s) {
    const R16 = fp16(SUM);
    const x0 = 90, dx = 37, yW = 90;
    const wl = line(s, 60, yW, 700, yW, K.soft, 2);
    tx(s, 56, yW + 4, 'wordline', { anchor: 'end', size: 11, fill: K.mid });
    tx(s, 380, 40, `writing ${SUM} = FP16 ${R16.hex}`, { anchor: 'middle', mono: true, size: 14, fill: K.red });
    const cells = R16.bits.split('').map((b, i) => {
      const x = x0 + i * dx;
      line(s, x, 60, x, 300, K.line, 1.5);
      line(s, x, yW, x, 130, K.ink, 1);
      const c = rect(s, x - 11, 130, 22, 30, { rx: 2, fill: '#fff' });
      const d = rect(s, x - 14, 270, 28, 26, { rx: 2 });
      tx(s, x, 330, b, { anchor: 'middle', mono: true, size: 15, weight: 700 });
      return { c, d, b };
    });
    tx(s, 40, 288, 'write', { size: 10.5, fill: K.soft }); tx(s, 40, 300, 'drivers', { size: 10.5, fill: K.soft });
    return t => {
      const k = (t % 6) / 6, open = k > 0.25 && k < 0.85;
      wl.setAttribute('stroke', open ? K.red : K.soft); wl.setAttribute('stroke-width', open ? 3.5 : 2);
      cells.forEach((c, i) => { on(c.d, k > 0.1); c.c.setAttribute('fill', open && c.b === '1' ? '#f1b8bb' : k >= 0.85 && c.b === '1' ? '#f1b8bb' : '#fff'); });
    };
  }

  function aiWriteBack(s) {
    ftitle(s, 'The result goes back to HBM');
    el('rect', { x: 40, y: 330, width: 680, height: 34, fill: '#f7f3ea', stroke: '#cdbf9b' }, s);
    tx(s, 380, 352, 'interposer / bridge', { anchor: 'middle', size: 12 });
    el('rect', { x: 80, y: 120, width: 220, height: 190, fill: MEM, stroke: K.ink, filter: 'url(#jsh)' }, s); for (let q = 1; q < 8; q++) el('line', { x1: 80, y1: 120 + q * 23.75, x2: 300, y2: 120 + q * 23.75, stroke: STEEL, 'stroke-width': 0.7 }, s);
    tx(s, 190, 110, 'HBM stack', { anchor: 'middle', size: 13, weight: 600 });
    el('rect', { x: 440, y: 200, width: 260, height: 110, fill: PANEL, stroke: K.ink, filter: 'url(#jsh)' }, s);
    tx(s, 570, 190, 'compute die', { anchor: 'middle', size: 13, weight: 600 });
    const cell = el('rect', { x: 170, y: 150, width: 40, height: 26, fill: '#fff', stroke: K.ink }, s);
    tx(s, 190, 196, 'a DRAM cell', { anchor: 'middle', size: 11, fill: K.ink });
    const pts = [[570, 310], [570, 347], [190, 347], [190, 176]];
    const pk = []; for (let i = 0; i < 8; i++) pk.push(dot(s, 4.5, K.red));
    const seg = u => { const n = pts.length - 1, q = Math.min(n - 1e-6, u * n), j = Math.floor(q), f = q - j; return [pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f, pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f]; };
    tx(s, 380, 392, 'same road as the read, in reverse — then a write into the cell', { anchor: 'middle', size: 12.5, fill: K.mid });
    return t => { pk.forEach((d, i) => { const [x, y] = seg((t * 0.3 + i / 8) % 1); at(d, x, y); }); cell.setAttribute('fill', (t % 3) > 1.5 ? '#f1b8bb' : '#fff'); };
  }

  function aiNext(s) {
    ftitle(s, 'Scores → probabilities → the next token');
    const layers = [];
    for (let i = 0; i < 5; i++) layers.push(rect(s, 50, 300 - i * 50, 170, 38));
    tx(s, 135, 84, 'last layers', { anchor: 'middle', size: 12, weight: 600 });
    arrow(s, 225, 120, 300, 160, K.mid, 1.4);
    const logits = VOCAB.map(v => v[1]), mx = Math.max(...logits), ex = logits.map(v => Math.exp(v - mx)), sm = ex.reduce((a, b) => a + b, 0), pr = ex.map(v => v / sm);
    tx(s, 320, 72, 'score for each possible next token → softmax → probability', { size: 12.5, fill: K.mid });
    const bars = VOCAB.map(([w], i) => {
      tx(s, 400, 110 + i * 46, `"${w}"`, { anchor: 'end', mono: true, size: 13 });
      tx(s, 412, 110 + i * 46, VOCAB[i][1].toFixed(1), { mono: true, size: 12, fill: K.soft });
      const r = el('rect', { x: 450, y: 95 + i * 46, width: 0, height: 22, fill: i === 0 ? K.red : MEM }, s);
      const l = tx(s, 456, 111 + i * 46, '', { mono: true, size: 12 });
      return { r, l, p: pr[i] };
    });
    tx(s, 320, 340, `picked: "${VOCAB[0][0]}" — the first word of the answer`, { size: 12.5, fill: K.red, weight: 600 });
    tx(s, 320, 362, 'example scores over 5 tokens; a real model scores every token in its vocabulary', { size: 11.5, fill: K.soft });
    return t => {
      layers.forEach((r, i) => on(r, Math.floor(t / 0.35) % 6 === i));
      const k = ease(clamp((t - 1) / 1.2, 0, 1));
      bars.forEach(b => { b.r.setAttribute('width', b.p * 250 * k); b.l.setAttribute('x', 456 + b.p * 250 * k); b.l.textContent = k > 0.9 ? (b.p * 100).toFixed(0) + '%' : ''; });
    };
  }

  function aiStream(s) {
    const L = laptop(s, 180, 44, 400);
    tx(s, L.x + 12, L.y + 18, 'You: ' + TOKENS.join(''), { size: 12, fill: K.soft });
    tx(s, L.x + 12, L.y + 44, 'Answer (example):', { size: 11, fill: K.soft, weight: 600 });
    const lines = [tx(s, L.x + 12, L.y + 68, '', { size: 15 }), tx(s, L.x + 12, L.y + 90, '', { size: 15 }), tx(s, L.x + 12, L.y + 112, '', { size: 15 })];
    const per = [7, 13, 19];
    tx(s, 380, 340, 'each new token repeats the whole trip through every layer, then is sent back', { anchor: 'middle', size: 12.5, fill: K.mid });
    const tokN = tx(s, 380, 364, '', { anchor: 'middle', mono: true, size: 12, fill: K.red });
    return t => {
      const n = Math.min(ANSWER.length, Math.floor(t * 3));
      let start = 0;
      lines.forEach((ln, i) => { ln.textContent = ANSWER.slice(start, Math.min(n, per[i])).join(''); start = per[i]; });
      tokN.textContent = `tokens generated: ${n}`;
    };
  }

  // ---- AI deep-dive frames (concrete) ----
  function fp16Frame(s) {
    tx(s, 380, 50, `The weight ${W} stored as 16 bits (FP16)`, { anchor: 'middle', serif: true, weight: 700, size: 17 });
    const bx = bitBoxes(s, 120, 100, FW.bits, { groups: [1, 6], w: 26 });
    tx(s, 133, 152, 'sign', { anchor: 'middle', size: 11, fill: K.soft });
    tx(s, 230, 152, 'exponent (5 bits)', { anchor: 'middle', size: 11, fill: K.soft });
    tx(s, 490, 152, 'fraction (10 bits)', { anchor: 'middle', size: 11, fill: K.soft });
    const l1 = tx(s, 380, 210, `value = (−1)^${FW.s} × 2^(${FW.E} − 15) × (1 + ${FW.m}/1024)`, { anchor: 'middle', mono: true, size: 14 });
    const l2 = tx(s, 380, 240, `      = 1 × 2^${FW.e} × ${1 + FW.m / 1024}  =  ${FW.value}`, { anchor: 'middle', mono: true, size: 14, fill: K.red });
    tx(s, 380, 290, `exponent ${bin(FW.E, 5)} = ${FW.E}  ·  fraction ${bin(FW.m, 10)} = ${FW.m}  ·  hex ${FW.hex}`, { anchor: 'middle', mono: true, size: 12, fill: K.mid });
    tx(s, 380, 340, 'Each of these 16 bits is one DRAM cell: charged = 1, empty = 0.', { anchor: 'middle', size: 13 });
    return t => { bx.forEach((b, i) => b.r.setAttribute('fill', t * 8 > i ? (b.b === '1' ? '#fde6e7' : '#fff') : K.paper)); l1.setAttribute('opacity', t > 2 ? 1 : 0); l2.setAttribute('opacity', t > 2.6 ? 1 : 0); };
  }

  function dram16(s) {
    const x0 = 90, dx = 37, yW = 90;
    const wl = line(s, 60, yW, 700, yW, K.soft, 2);
    tx(s, 56, yW + 4, 'wordline', { anchor: 'end', size: 11, fill: K.mid });
    const cells = FW.bits.split('').map((b, i) => {
      const x = x0 + i * dx;
      line(s, x, 60, x, 300, K.line, 1.5);
      const c = rect(s, x - 11, 130, 22, 30, { rx: 2, fill: b === '1' ? '#f1b8bb' : '#fff' });
      line(s, x, yW, x, 130, K.ink, 1);
      const sa = rect(s, x - 14, 270, 28, 26, { rx: 2 });
      const out = tx(s, x, 330, '', { anchor: 'middle', mono: true, size: 15, weight: 700 });
      tx(s, x, 176, b === '1' ? '+' : '', { anchor: 'middle', size: 13, fill: K.red, weight: 700 });
      return { c, sa, out, b };
    });
    tx(s, 40, 288, 'sense', { size: 10.5, fill: K.soft }); tx(s, 40, 300, 'amps', { size: 10.5, fill: K.soft });
    tx(s, 40, 150, 'cells', { size: 10.5, fill: K.soft });
    const res = tx(s, 380, 370, '', { anchor: 'middle', mono: true, size: 14, fill: K.red });
    return t => {
      const open = t > 0.8, sensed = Math.floor((t - 1.4) * 10);
      wl.setAttribute('stroke', open ? K.red : K.soft); wl.setAttribute('stroke-width', open ? 3.5 : 2);
      cells.forEach((c, i) => { const done = i < sensed; on(c.sa, done); c.out.textContent = done ? c.b : ''; });
      res.textContent = sensed >= 16 ? `read: ${FW.bits.slice(0, 4)} ${FW.bits.slice(4, 8)} ${FW.bits.slice(8, 12)} ${FW.bits.slice(12)} = ${FW.hex} = ${W}` : '';
    };
  }

  function senseAmp(s, latched) {
    const BL = 120, BLB = 640;
    const vBL = latched ? 'VDD' : 'VDD/2 + δ', vBLB = latched ? '0' : 'VDD/2';
    line(s, BL, 60, BL, 340, latched ? K.red : '#9a6b6f', 3); line(s, BLB, 60, BLB, 340, latched ? K.ink : K.soft, 3);
    tx(s, BL, 50, `bitline: ${vBL}`, { anchor: 'middle', size: 12, weight: 600, fill: latched ? K.red : K.ink });
    tx(s, BLB, 50, `reference: ${vBLB}`, { anchor: 'middle', size: 12, weight: 600 });
    line(s, 250, 90, 510, 90, K.ink, 2); tx(s, 380, 82, 'SAP (to VDD when enabled)', { anchor: 'middle', size: 11, fill: K.mid });
    line(s, 250, 310, 510, 310, K.ink, 2); tx(s, 380, 330, 'SAN (to ground when enabled)', { anchor: 'middle', size: 11, fill: K.mid });
    const tr = (x, y, name, gate, onNow) => { const r = rect(s, x - 34, y - 22, 68, 44, { fill: onNow ? '#fde6e7' : '#fff', stroke: onNow ? K.red : K.ink }); tx(s, x, y - 2, name, { anchor: 'middle', size: 12.5, weight: 700 }); tx(s, x, y + 14, `gate ← ${gate}`, { anchor: 'middle', size: 10.5, fill: K.mid }); return r; };
    // inverter 1: input BL, output = reference node.  inverter 2: input reference, output = BL.
    const P1 = tr(310, 150, 'P1 (p)', 'BL', false), N1 = tr(310, 250, 'N1 (n)', 'BL', latched);
    const P2 = tr(450, 150, 'P2 (p)', 'ref', latched), N2 = tr(450, 250, 'N2 (n)', 'ref', false);
    line(s, 310, 90, 310, 128); line(s, 310, 172, 310, 228); line(s, 310, 272, 310, 310);
    line(s, 450, 90, 450, 128); line(s, 450, 172, 450, 228); line(s, 450, 272, 450, 310);
    el('path', { d: `M310,200 H560 V200 H${BLB}`, fill: 'none', stroke: K.mid, 'stroke-width': 1.3 }, s);
    el('path', { d: `M450,212 H200 H${BL}`, fill: 'none', stroke: K.mid, 'stroke-width': 1.3, 'stroke-dasharray': '4 3' }, s);
    tx(s, 560, 194, 'drives reference', { size: 10.5, fill: K.soft }); tx(s, 160, 228, 'drives bitline', { size: 10.5, fill: K.soft });
    const note = tx(s, 380, 376, latched ? 'N1 pulls the reference down → P2 turns on and pulls the bitline up: the latch locks in a 1' : 'two cross-coupled inverters, still off: they only see a tiny difference δ', { anchor: 'middle', size: 12, fill: latched ? K.red : K.mid });
    void P1; void N2; void note;
    return t => { if (latched) [N1, P2].forEach(r => r.setAttribute('stroke-width', 1.4 + (Math.sin(t * 5) > 0 ? 1.2 : 0))); };
  }

  function fpJobs(s) {
    tx(s, 380, 44, `${X} × ${W} in FP16: three separate jobs`, { anchor: 'middle', serif: true, weight: 700, size: 17 });
    const rows = [
      ['sign', `${FX.s} XOR ${FW.s}`, `${FX.s ^ FW.s}`, 'one XOR gate'],
      ['exponent', `${bin(FX.E, 5)} + ${bin(FW.E, 5)} − 01111`, `${bin(FX.E + FW.E - 15, 5)}`, 'add, then remove one bias (15)'],
      ['fraction', `1.${bin(FX.m, 10)} × 1.${bin(FW.m, 10)}`, `1.${bin(FP.m, 10)}`, 'shift-and-add multiplier']
    ];
    const rr = rows.map((r, i) => {
      const y = 100 + i * 82;
      const b = rect(s, 40, y - 30, 680, 64, { fill: '#fff' });
      tx(s, 60, y - 4, r[0], { size: 13, weight: 700 });
      tx(s, 60, y + 18, r[3], { size: 11, fill: K.soft });
      tx(s, 200, y + 6, r[1], { mono: true, size: 13 });
      tx(s, 545, y + 6, '= ' + r[2], { mono: true, size: 14, fill: K.red, weight: 700 });
      return b;
    });
    tx(s, 380, 370, `result: ${FP.bits.slice(0, 1)} ${FP.bits.slice(1, 6)} ${FP.bits.slice(6)} = ${FP.hex} = ${FP.value}`, { anchor: 'middle', mono: true, size: 14, fill: K.red });
    return t => rr.forEach((b, i) => on(b, Math.floor(t / 1.2) % 3 === i));
  }

  function fpMant(s) {
    const A = 1024 + FX.m, B = 1024 + FW.m;         // 11-bit significands
    const fmt = v => { const b = bin(v, 22); return b.slice(0, 2) + '.' + b.slice(2); }; // value / 2^20
    tx(s, 380, 44, 'Fraction multiply: shift and add', { anchor: 'middle', serif: true, weight: 700, size: 17 });
    tx(s, 140, 84, `multiplicand  1.${bin(FX.m, 10)}  (= ${1 + FX.m / 1024})`, { mono: true, size: 13 });
    tx(s, 140, 106, `multiplier    1.${bin(FW.m, 10)}  (= ${1 + FW.m / 1024})`, { mono: true, size: 13 });
    const ones = []; for (let k = 10; k >= 0; k--) if ((B >> k) & 1) ones.push(k);
    const rowsT = ones.map((k, i) => tx(s, 140, 150 + i * 26, `${fmt(A << k)}   multiplier bit 2^${k - 10} is 1`, { mono: true, size: 13 }));
    const yS = 150 + ones.length * 26 + 6;
    line(s, 140, yS, 460, yS, K.ink, 1.2);
    const prod = A * B;
    const sumT = tx(s, 140, yS + 24, `${fmt(prod)}   = ${prod / 2 ** 20}`, { mono: true, size: 13.5, fill: K.red, weight: 700 });
    tx(s, 140, yS + 60, `already between 1 and 2 → no shift; keep 10 fraction bits: ${bin(FP.m, 10)}`, { size: 12.5, fill: K.mid });
    tx(s, 140, yS + 84, 'Each row is the multiplicand shifted; the rows are summed by adders (next).', { size: 12.5, fill: K.mid });
    return t => { rowsT.forEach((r, i) => r.setAttribute('opacity', t > 0.6 + i * 0.7 ? 1 : 0.1)); sumT.setAttribute('opacity', t > 0.8 + rowsT.length * 0.7 ? 1 : 0); };
  }

  function accFrame(s) {
    tx(s, 380, 44, 'Accumulate: D = A × B + C', { anchor: 'middle', serif: true, weight: 700, size: 17 });
    const m = mac(s, 120, 90, [`${X}`, `${W}`, `C = ${C0}`]);
    tx(s, 380, 300, `${FP.value} + ${C0} = ${SUM}`, { anchor: 'middle', mono: true, size: 16, fill: K.red });
    tx(s, 380, 330, 'The tensor core keeps the running sum at higher precision (FP32), then the next product is added.', { anchor: 'middle', size: 12.5, fill: K.mid });
    return t => { m.tp.textContent = t > 0.8 ? String(FP.value) : ''; m.to.textContent = t > 1.6 ? String(SUM) : ''; };
  }

  function rippleFrame(s) {
    const a = FX.E, b = FW.E, R = ripple(a, b, 5);
    tx(s, 380, 40, `Adding the exponents bit by bit: ${bin(a, 5)} + ${bin(b, 5)}`, { anchor: 'middle', serif: true, weight: 700, size: 16 });
    // columns, MSB on the left
    const cx = i => 520 - i * 54;
    const cols = R.bits.map(r => {
      const x = cx(r.i);
      tx(s, x, 92, String(r.A), { anchor: 'middle', mono: true, size: 16 });
      tx(s, x, 118, String(r.B), { anchor: 'middle', mono: true, size: 16 });
      const c = tx(s, x, 70, '', { anchor: 'middle', mono: true, size: 12, fill: K.teal });
      const sm = tx(s, x, 156, '', { anchor: 'middle', mono: true, size: 17, weight: 700, fill: K.red });
      const hl = el('rect', { x: x - 20, y: 52, width: 40, height: 116, rx: 4, fill: 'none', stroke: K.red, 'stroke-width': 0 }, s);
      return { r, c, sm, hl };
    });
    tx(s, 270, 92, 'A', { mono: true, size: 14, fill: K.soft }); tx(s, 270, 118, 'B', { mono: true, size: 14, fill: K.soft }); tx(s, 250, 70, 'carry', { size: 11, fill: K.teal });
    line(s, 290, 130, 560, 130, K.ink, 1.2);
    // one full adder, gate level
    const fx = 120, fy = 210;
    const gate = (x, y, n) => { const r = rect(s, x, y, 70, 40); tx(s, x + 35, y + 25, n, { anchor: 'middle', size: 12, weight: 700 }); return r; };
    const wire = d => el('path', { d, fill: 'none', stroke: K.mid, 'stroke-width': 1.3 }, s);
    wire(`M${fx + 40},${fy + 12} H${fx + 90} M${fx + 40},${fy + 32} H${fx + 70} V${fy + 30} H${fx + 90}`);
    wire(`M${fx + 60},${fy + 12} V${fy + 92} H${fx + 90} M${fx + 70},${fy + 32} V${fy + 108} H${fx + 90}`);
    wire(`M${fx + 160},${fy + 20} H${fx + 230} M${fx + 195},${fy + 20} V${fy + 92} H${fx + 230}`);
    wire(`M${fx + 215},${fy - 6} V${fy + 30} H${fx + 230} M${fx + 215},${fy + 30} V${fy + 108} H${fx + 230}`);
    wire(`M${fx + 300},${fy + 20} H${fx + 318} M${fx + 160},${fy + 100} V${fy + 140} H${fx + 350} V${fy + 108} H${fx + 370} M${fx + 300},${fy + 100} H${fx + 370} M${fx + 440},${fy + 100} H${fx + 446}`);
    const X1 = gate(fx + 90, fy, 'XOR'), X2 = gate(fx + 230, fy, 'XOR'), A1 = gate(fx + 90, fy + 80, 'AND'), A2 = gate(fx + 230, fy + 80, 'AND'), O1 = gate(fx + 370, fy + 80, 'OR');
    const tA = tx(s, fx, fy + 16, '', { mono: true, size: 13 }), tB = tx(s, fx, fy + 36, '', { mono: true, size: 13 }), tC = tx(s, fx + 230, fy - 12, '', { mono: true, size: 13, fill: K.teal });
    const tX1 = tx(s, fx + 172, fy + 14, '', { mono: true, size: 12, fill: K.red }), tS = tx(s, fx + 322, fy + 26, '', { mono: true, size: 14, fill: K.red, weight: 700 }), tCo = tx(s, fx + 450, fy + 106, '', { mono: true, size: 14, fill: K.teal, weight: 700 });
    tx(s, fx + 20, fy + 168, 'sum = A ⊕ B ⊕ carry-in     carry-out = A·B + carry-in·(A ⊕ B)', { mono: true, size: 12, fill: K.mid });
    const res = tx(s, 600, 156, '', { mono: true, size: 13, fill: K.mid });
    void X1; void X2; void A1; void A2; void O1;
    return t => {
      const k = Math.min(4, Math.floor(t / 1.3)), r = R.bits[k];
      cols.forEach((c, i) => { const done = i <= k; c.sm.textContent = done ? String(c.r.s) : ''; c.c.textContent = done ? String(c.r.cin) : ''; c.hl.setAttribute('stroke-width', i === k ? 2 : 0); });
      tA.textContent = `A = ${r.A}`; tB.textContent = `B = ${r.B}`; tC.textContent = `carry-in = ${r.cin}`;
      tX1.textContent = `${r.x1}`; tS.textContent = `sum ${r.s}`; tCo.textContent = `carry ${r.cout}`;
      res.textContent = k === 4 ? `= ${bin(R.sum, 5)} (${R.sum}); − 15 → ${bin(R.sum - 15, 5)}` : '';
    };
  }

  function nandFrame(s) {
    tx(s, 380, 36, 'One NAND gate = 4 transistors', { anchor: 'middle', serif: true, weight: 700, size: 16 });
    line(s, 250, 70, 510, 70, K.red, 2.5); tx(s, 380, 62, 'VDD', { anchor: 'middle', size: 12, fill: K.red, weight: 600 });
    line(s, 330, 360, 430, 360, K.ink, 2.5); tx(s, 380, 380, 'ground', { anchor: 'middle', size: 12, weight: 600 });
    const T = (x, y, n) => { const r = rect(s, x - 30, y - 20, 60, 40); tx(s, x, y + 5, n, { anchor: 'middle', size: 12, weight: 700 }); return r; };
    const PA = T(300, 130, 'pA'), PB = T(460, 130, 'pB');
    line(s, 300, 70, 300, 110); line(s, 460, 70, 460, 110); line(s, 300, 150, 300, 180); line(s, 460, 150, 460, 180); line(s, 300, 180, 460, 180);
    const out = el('circle', { cx: 380, cy: 180, r: 5, fill: K.ink }, s);
    line(s, 380, 180, 380, 220); line(s, 380, 180, 600, 180);
    const NA = T(380, 240, 'nA'), NB = T(380, 310, 'nB');
    line(s, 380, 260, 380, 290); line(s, 380, 330, 380, 360);
    const tO = tx(s, 610, 186, '', { mono: true, size: 18, weight: 700 }); tx(s, 610, 206, 'output', { size: 11, fill: K.soft });
    const tIn = tx(s, 60, 200, '', { mono: true, size: 16 }); tx(s, 60, 222, 'inputs A B', { size: 11, fill: K.soft });
    tx(s, 60, 280, 'p-type: on when its input is 0', { size: 11.5, fill: K.mid }); tx(s, 60, 298, 'n-type: on when its input is 1', { size: 11.5, fill: K.mid });
    void out;
    return t => {
      const k = Math.floor(t / 1.4) % 4, a = k >> 1, b = k & 1, o = a && b ? 0 : 1;
      on(PA, !a); on(PB, !b); on(NA, a); on(NB, b);
      tIn.textContent = `${a} ${b}`; tO.textContent = String(o); tO.setAttribute('fill', o ? K.red : K.ink);
    };
  }

  /* ============================================================ ELECTRIC VEHICLE ===== */
  const evState = () => { const p = S.pedal, T = p * EVP.Tmax, I = T / EVP.kt; return { p, T, I, m: modIdx(p) }; };

  function evPedal(s) {
    tx(s, 60, 50, 'the driver presses the accelerator', { size: 13, weight: 600 });
    el('path', { d: 'M150,340 L330,340', stroke: K.ink, 'stroke-width': 3 }, s);
    const arm = el('g', {}, s);
    rect(arm, -8, -150, 16, 150, { rx: 4, fill: K.slate, stroke: 'none' });
    rect(arm, -40, -170, 80, 26, { rx: 6, fill: '#55606b', stroke: 'none' });
    el('circle', { cx: 300, cy: 330, r: 10, fill: K.ink }, s);
    tx(s, 420, 120, 'pedal position sensor', { size: 12.5, weight: 600 });
    const bar = el('rect', { x: 420, y: 140, width: 0, height: 26, fill: K.red }, s);
    rect(s, 420, 140, 260, 26, { fill: 'none' });
    const val = tx(s, 420, 196, '', { mono: true, size: 14 });
    tx(s, 420, 240, 'drag the slider on the right to change it', { size: 12, fill: K.soft });
    return t => {
      const p = S.pedal;
      arm.setAttribute('transform', `translate(300,330) rotate(${-25 + p * 28})`);
      bar.setAttribute('width', 260 * p);
      val.textContent = `${Math.round(p * 100)} %  → sent to the vehicle controller`;
    };
  }

  function evTorque(s) {
    tx(s, 60, 44, 'vehicle controller: pedal → torque request', { size: 13, weight: 600 });
    const P = plot(s, 90, 70, 380, 260, { xl: 'pedal →', title: 'torque request (example map)' });
    pl(s, K.ink, 2).setAttribute('points', pts(50, P.X, u => P.Y(u * EVP.Tmax, 0, EVP.Tmax * 1.1)));
    const pt = dot(s, 7, K.red);
    const v = tx(s, 510, 160, '', { mono: true, size: 15 }), v2 = tx(s, 510, 190, '', { mono: true, size: 13, fill: K.mid });
    tx(s, 510, 240, 'example values, not a specific car', { size: 11.5, fill: K.soft });
    return t => { const e = evState(); at(pt, P.X(e.p), P.Y(e.T, 0, EVP.Tmax * 1.1)); v.textContent = `${Math.round(e.p * 100)} % → ${Math.round(e.T)} N·m`; v2.textContent = `phase current ≈ ${Math.round(e.I)} A peak`; };
  }

  function evPWMstage(s) {
    tx(s, 60, 44, 'inverter controller: duty cycle for each phase, updated continuously', { size: 13, weight: 600 });
    const bars = [0, 1, 2].map(k => { tx(s, 80, 110 + k * 70, 'ABC'[k], { serif: true, weight: 700, size: 16 }); rect(s, 110, 90 + k * 70, 300, 30, { fill: '#fff' }); return { r: el('rect', { x: 110, y: 90 + k * 70, width: 0, height: 30, fill: [K.red, K.teal, K.slate][k] }, s), l: tx(s, 420, 111 + k * 70, '', { mono: true, size: 13 }) }; });
    const Q = plot(s, 110, 310, 560, 50, { title: 'phase A switch (one carrier period = one pulse)' });
    const pulse = pl(s, K.ink, 1.6);
    const ang = tx(s, 520, 110, '', { mono: true, size: 13, fill: K.mid });
    return t => {
      const e = evState(), th = t * 1.2;
      const d = [0, 1, 2].map(k => 0.5 + 0.5 * e.m * Math.sin(th - k * 2 * Math.PI / 3));
      bars.forEach((b, k) => { b.r.setAttribute('width', 300 * d[k]); b.l.textContent = `duty ${(d[k] * 100).toFixed(0)} %`; });
      ang.textContent = `rotor angle ${((th * 180 / Math.PI) % 360).toFixed(0)}°`;
      const a = []; for (let i = 0; i <= 8; i++) { const x0 = i / 8, x1 = x0 + d[0] / 8; a.push(`${Q.X(x0)},${Q.Y(0, -0.2, 1.2)}`, `${Q.X(x0)},${Q.Y(1, -0.2, 1.2)}`, `${Q.X(Math.min(1, x1))},${Q.Y(1, -0.2, 1.2)}`, `${Q.X(Math.min(1, x1))},${Q.Y(0, -0.2, 1.2)}`); }
      pulse.setAttribute('points', a.join(' '));
    };
  }

  function gateDrive(s) {
    tx(s, 60, 44, 'gate driver → SiC MOSFET gate (illustrative waveforms)', { size: 13, weight: 600 });
    const P = plot(s, 90, 80, 560, 240, { xl: 'time →', title: 'gate voltage and drain current' });
    const vth = 0.35;
    pl(s, K.soft, 1, '5 4').setAttribute('points', `${P.X(0)},${P.Y(vth, -0.05, 1.1)} ${P.X(1)},${P.Y(vth, -0.05, 1.1)}`);
    tx(s, P.X(1) - 4, P.Y(vth, -0.05, 1.1) - 6, 'threshold', { anchor: 'end', size: 11, fill: K.soft });
    const vg = u => u < 0.15 ? 0 : 1 - Math.exp(-(u - 0.15) / 0.09);
    const id = u => { const v = vg(u); return v < vth ? 0 : Math.min(1, (v - vth) / 0.45); };
    const lv = pl(s, K.ink, 2), li = pl(s, K.teal, 2.2);
    tx(s, 660, 110, 'gate', { size: 12 }); tx(s, 660, 128, 'current', { size: 12, fill: K.teal });
    const note = tx(s, 380, 360, '', { anchor: 'middle', size: 12.5, fill: K.red });
    return t => {
      const k = clamp((t % 5) / 3, 0, 1);
      lv.setAttribute('points', pts(120, u => P.X(u * k), u => P.Y(vg(u * k), -0.05, 1.1)));
      li.setAttribute('points', pts(120, u => P.X(u * k), u => P.Y(id(u * k), -0.05, 1.1)));
      note.textContent = vg(k) > vth ? 'gate charged past the threshold → the channel forms → current flows' : 'the driver charges the gate capacitance…';
    };
  }

  function deadTime(s) {
    tx(s, 60, 44, 'dead time: never both switches of a leg at once', { size: 13, weight: 600 });
    const A = plot(s, 90, 80, 560, 90, { title: 'top switch gate' }), B = plot(s, 90, 220, 560, 90, { xl: 'time →', title: 'bottom switch gate' });
    const top = [], bot = [];
    const segs = [[0, 0.3, 1], [0.34, 0.62, 0], [0.66, 0.96, 1]];
    const sig = (u, wantTop) => { for (const [a, b, who] of segs) if (u >= a && u < b) return wantTop ? who : 1 - who; return 0; };
    for (let i = 0; i <= 400; i++) { const u = i / 400; top.push(`${A.X(u)},${A.Y(sig(u, true), -0.2, 1.2)}`); bot.push(`${B.X(u)},${B.Y(sig(u, false), -0.2, 1.2)}`); }
    pl(s, K.red, 2).setAttribute('points', top.join(' ')); pl(s, K.ink, 2).setAttribute('points', bot.join(' '));
    [0.3, 0.62, 0.96].forEach(u => el('rect', { x: A.X(u), y: 80, width: A.X(u + 0.04) - A.X(u), height: 230, fill: K.red, opacity: 0.1 }, s));
    tx(s, 380, 350, 'both off for a moment (shaded): if both were on, the battery would be shorted through the leg', { anchor: 'middle', size: 12.5, fill: K.mid });
    const cur = line(s, 0, 80, 0, 310, K.ink, 0.8);
    return t => { const u = (t * 0.2) % 1; cur.setAttribute('x1', A.X(u)); cur.setAttribute('x2', A.X(u)); };
  }

  function dutyNumbers(s) {
    tx(s, 60, 44, 'from your pedal to the numbers the inverter uses (example values)', { size: 13, weight: 600 });
    const L = [tx(s, 80, 100, '', { mono: true, size: 14 }), tx(s, 80, 134, '', { mono: true, size: 14 }), tx(s, 80, 168, '', { mono: true, size: 14 }), tx(s, 80, 202, '', { mono: true, size: 14 }), tx(s, 80, 236, '', { mono: true, size: 14 }), tx(s, 80, 270, '', { mono: true, size: 14 })];
    tx(s, 80, 330, 'duty = 0.5 + 0.5 · m · sin(rotor angle − phase offset)    (sine PWM, simplified)', { mono: true, size: 12, fill: K.mid });
    return t => {
      const e = evState(), th = (t * 40) % 360, r = th * Math.PI / 180;
      const d = [0, 1, 2].map(k => 0.5 + 0.5 * e.m * Math.sin(r - k * 2 * Math.PI / 3));
      L[0].textContent = `pedal              ${Math.round(e.p * 100)} %`;
      L[1].textContent = `torque request     ${Math.round(e.T)} N·m   (max ${EVP.Tmax} N·m)`;
      L[2].textContent = `phase current      ${Math.round(e.I)} A peak   (${EVP.kt} N·m per A)`;
      L[3].textContent = `modulation m       ${e.m.toFixed(2)}`;
      L[4].textContent = `rotor angle        ${th.toFixed(0)}°`;
      L[5].textContent = `duty A / B / C     ${d.map(v => (v * 100).toFixed(0) + ' %').join('  /  ')}`;
    };
  }

  function evCurrents(s) {
    tx(s, 60, 44, 'switching → three phase currents → a rotating magnetic field', { size: 13, weight: 600 });
    const P = plot(s, 70, 80, 420, 240, { zero: 0.5, xl: 'time →' });
    const ls = [K.red, K.teal, K.slate].map(c => pl(s, c, 2));
    el('circle', { cx: 620, cy: 200, r: 90, fill: '#fff', stroke: K.ink }, s);
    tx(s, 620, 320, 'field direction', { anchor: 'middle', size: 12, fill: K.mid });
    const vec = arrow(s, 620, 200, 620, 120, K.red, 3);
    return t => {
      const e = evState(), amp = e.p;
      ls.forEach((l, k) => l.setAttribute('points', pts(150, P.X, u => P.Y(amp * Math.sin(2 * Math.PI * (u * 2 + t * 0.3) - k * 2 * Math.PI / 3), -1.1, 1.1))));
      const a = t * 0.3 * 2 * Math.PI;
      vec.setAttribute('x2', 620 + 80 * amp * Math.cos(a)); vec.setAttribute('y2', 200 - 80 * amp * Math.sin(a));
    };
  }

  function evWheels(s) {
    tx(s, 60, 44, 'torque → gearbox → wheels: the car accelerates (simple model, example values)', { size: 13, weight: 600 });
    el('path', { d: 'M110,250 L150,190 L290,170 L380,190 L450,250 Z', fill: '#e2e0da', stroke: K.ink, 'stroke-width': 1.4 }, s);
    line(s, 60, 300, 520, 300, K.ink, 2);
    const wheels = [170, 400].map(x => { const gg = g(s); el('circle', { cx: 0, cy: 0, r: 40, fill: K.slate }, gg); el('circle', { cx: 0, cy: 0, r: 16, fill: K.si }, gg); line(gg, 0, -36, 0, 36, '#fff', 3); return { gg, x }; });
    const sp = tx(s, 560, 120, '', { mono: true, size: 28, weight: 700 }); tx(s, 560, 146, 'km/h', { size: 12, fill: K.soft });
    const pw = tx(s, 560, 200, '', { mono: true, size: 14 }), tq = tx(s, 560, 226, '', { mono: true, size: 14 });
    let v = 0, last = null, rot = 0;
    const fn = t => {
      const dt = last == null ? 0 : Math.min(0.05, t - last); last = t;
      const e = evState(), F = e.T * EVP.gear / EVP.r, drag = 0.5 * 1.2 * EVP.CdA * v * v + (v > 0.01 ? EVP.crr * EVP.mass * 9.81 : 0);
      v = Math.max(0, v + dt * (F - drag) / EVP.mass);
      rot += dt * v / EVP.r * 180 / Math.PI * 0.2;
      wheels.forEach(w => w.gg.setAttribute('transform', `translate(${w.x},260) rotate(${rot})`));
      sp.textContent = (v * 3.6).toFixed(0);
      pw.textContent = `motor torque ${Math.round(e.T)} N·m`;
      tq.textContent = `power ≈ ${(e.T * (v / EVP.r * EVP.gear) / 1000).toFixed(0)} kW`;
    };
    return fn;
  }

  /* ===================================================================== ROBOT ===== */
  const R0 = { x: 220, y: 280 };
  function drawArm(p) {
    rect(p, R0.x - 110, R0.y - 10, 120, 20, { fill: K.si });           // upper arm (fixed)
    el('circle', { cx: R0.x, cy: R0.y, r: 18, fill: K.slate }, p);
    const fore = g(p);
    rect(fore, 0, -9, 170, 18, { fill: '#9aa3ab' });
    rect(fore, 170, -16, 16, 32, { fill: K.slate, stroke: 'none' });
    el('circle', { cx: R0.x, cy: R0.y, r: 7, fill: '#fff' }, p);
    return { set: deg => fore.setAttribute('transform', `translate(${R0.x},${R0.y}) rotate(${-deg})`) };
  }
  function targetMark(p) {
    el('path', { d: `M${R0.x + 210},${R0.y} A210,210 0 0 0 ${R0.x + 210 * Math.cos(150 * Math.PI / 180)},${R0.y - 210 * Math.sin(150 * Math.PI / 180)}`, fill: 'none', stroke: K.line, 'stroke-dasharray': '4 4' }, p);
    const m = el('circle', { r: 9, fill: 'none', stroke: K.red, 'stroke-width': 2.5 }, p);
    return { set: deg => at(m, R0.x + 210 * Math.cos(deg * Math.PI / 180), R0.y - 210 * Math.sin(deg * Math.PI / 180)) };
  }
  // PID-driven motion from the current angle to the target (simulated)
  const robotRun = () => { const a0 = S.angle, a1 = S.target, sim = pidSim(6, 2, 3, 6); return { a0, a1, sim, at: t => { const i = Math.min(sim.length - 1, Math.floor(t / 0.005)); return { deg: a0 + (a1 - a0) * sim[i].th, P: sim[i].P, I: sim[i].I, D: sim[i].D, t: sim[i].t }; } }; };

  function rbTarget(s) {
    tx(s, 40, 40, 'pick where the elbow should go: drag the slider or click the dashed arc', { size: 13, weight: 600 });
    const arm = drawArm(s), tm = targetMark(s);
    const lab = tx(s, 560, 120, '', { mono: true, size: 15 }), lab2 = tx(s, 560, 146, '', { mono: true, size: 13, fill: K.mid });
    const hit = el('rect', { x: 0, y: 0, width: 760, height: 400, fill: 'transparent', style: 'cursor:crosshair' }, s);
    hit.addEventListener('click', e => {
      const pt = s.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      const q = pt.matrixTransform(s.getScreenCTM().inverse());
      const deg = Math.atan2(R0.y - q.y, q.x - R0.x) * 180 / Math.PI;
      if (deg >= 10 && deg <= 150) { S.target = Math.round(deg); const r = document.querySelector('.jy-in input'); if (r) { r.value = S.target; r.dispatchEvent(new Event('input')); } }
    });
    return t => { arm.set(S.angle); tm.set(S.target); lab.textContent = `now ${S.angle.toFixed(0)}° → target ${S.target}°`; lab2.textContent = `= ${counts(S.target)} encoder counts`; };
  }

  function rbPlan(s) {
    tx(s, 40, 40, 'motion planner → a smooth path, sent to the joint over the robot’s network', { size: 13, weight: 600 });
    const P = plot(s, 70, 80, 380, 230, { xl: 'time →', title: 'planned elbow angle' });
    const path = pl(s, K.red, 2.2);
    rect(s, 520, 90, 170, 50); tx(s, 605, 120, 'main controller', { anchor: 'middle', size: 12.5, weight: 600 });
    rect(s, 520, 250, 170, 50); tx(s, 605, 280, 'elbow driver board', { anchor: 'middle', size: 12.5, weight: 600 });
    line(s, 605, 140, 605, 250, K.mid, 1.4);
    const pk = el('rect', { width: 14, height: 9, rx: 2, fill: K.red }, s);
    const lbl = tx(s, 620, 200, '', { mono: true, size: 12 });
    return t => {
      const a0 = S.angle, a1 = S.target, lo = Math.min(a0, a1) - 10, hi = Math.max(a0, a1) + 10;
      path.setAttribute('points', pts(100, P.X, u => P.Y(a0 + (a1 - a0) * (u < 0.15 ? 0 : u > 0.85 ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * (u - 0.15) / 0.7)), lo, hi)));
      const u = (t * 0.6) % 1; pk.setAttribute('x', 598); pk.setAttribute('y', 140 + u * 100);
      lbl.textContent = `target ${S.target}°`;
    };
  }

  function rbEncoder(s) {
    tx(s, 40, 40, `the joint encoder reads the angle partway through the move (example: ${CPR} counts per turn)`, { size: 13, weight: 600 });
    const cx = 200, cy = 210;
    el('circle', { cx, cy, r: 110, fill: '#fff', stroke: K.ink }, s);
    const ticks = []; for (let i = 0; i < 64; i++) { const a = i / 64 * 2 * Math.PI; ticks.push(line(s, cx + 96 * Math.cos(a), cy + 96 * Math.sin(a), cx + 108 * Math.cos(a), cy + 108 * Math.sin(a), K.ink, 1.2)); }
    const needle = line(s, cx, cy, cx + 90, cy, K.red, 3);
    const c = tx(s, 400, 150, '', { mono: true, size: 18, weight: 700 }), b = tx(s, 400, 182, '', { mono: true, size: 14, fill: K.mid }), d = tx(s, 400, 214, '', { mono: true, size: 13, fill: K.soft });
    tx(s, 400, 270, 'counts are a plain binary number in a register', { size: 12.5, fill: K.mid });
    return t => {
      const deg = midAngle(), n = counts(deg), a = -deg * Math.PI / 180;
      needle.setAttribute('x2', cx + 90 * Math.cos(a)); needle.setAttribute('y2', cy + 90 * Math.sin(a));
      c.textContent = `measured: ${n} counts`; b.textContent = `binary ${bin(n, 12)}`; d.textContent = `= ${n} × 360° / ${CPR} = ${(n * 360 / CPR).toFixed(1)}°`;
    };
  }

  function rbMCU(s) {
    tx(s, 40, 40, 'the MCU computes the error and the PID correction (at that same moment)', { size: 13, weight: 600 });
    const L = [0, 1, 2, 3, 4].map(i => tx(s, 70, 100 + i * 36, '', { mono: true, size: 14 }));
    tx(s, 70, 330, 'The same subtraction and multiply-adds as in the AI chip — on a much smaller CPU core.', { size: 12.5, fill: K.mid });
    return t => {
      const T = counts(S.target), M = counts(midAngle()), e = T - M;
      L[0].textContent = `target    ${T} counts`;
      L[1].textContent = `measured  ${M} counts`;
      L[2].textContent = `error     ${T} − ${M} = ${e} counts (${(e * 360 / CPR).toFixed(1)}°)`;
      L[3].textContent = `P term    Kp × error, I term adds up past error, D term damps`;
      L[4].textContent = `output    → current command → PWM duty cycle`;
    };
  }

  function binSub(s) {
    const Wd = 13;
    tx(s, 380, 36, 'Subtracting in binary: add the two’s complement', { anchor: 'middle', serif: true, weight: 700, size: 16 });
    const L = [0, 1, 2, 3, 4].map(i => tx(s, 120, 90 + i * 40, '', { mono: true, size: 15 }));
    const res = tx(s, 120, 300, '', { mono: true, size: 15, fill: K.red, weight: 700 });
    tx(s, 120, 350, 'Two’s complement: flip every bit, add 1. Then one ordinary adder does the subtraction.', { size: 12.5, fill: K.mid });
    return t => {
      const T = counts(S.target), M = counts(midAngle()), inv = (~M) & ((1 << Wd) - 1), neg = (inv + 1) & ((1 << Wd) - 1);
      const sum = (T + neg) & ((1 << Wd) - 1), signed = sum >= 1 << (Wd - 1) ? sum - (1 << Wd) : sum;
      L[0].textContent = `target     ${bin(T, Wd)}   (${T})`;
      L[1].textContent = `measured   ${bin(M, Wd)}   (${M})`;
      L[2].textContent = `flip bits  ${bin(inv, Wd)}`;
      L[3].textContent = `+ 1        ${bin(neg, Wd)}   (−${M})`;
      L[4].textContent = `target + (−measured):`;
      res.textContent = `           ${bin(sum, Wd)}   = ${signed}`;
      L.forEach((l, i) => l.setAttribute('opacity', t > i * 0.5 ? 1 : 0.15)); res.setAttribute('opacity', t > 2.6 ? 1 : 0);
    };
  }

  function pwmTimer(s) {
    tx(s, 380, 34, 'The PWM timer: a counter and a comparator', { anchor: 'middle', serif: true, weight: 700, size: 16 });
    const top = 999;
    const P = plot(s, 70, 70, 420, 150, { title: 'counter value' }), Q = plot(s, 70, 260, 420, 70, { xl: 'time →', title: 'output pin' });
    const ctr = pl(s, K.ink, 1.6), cmp = pl(s, K.red, 1.6, '5 4'), out = pl(s, K.teal, 2);
    const reg = tx(s, 520, 110, '', { mono: true, size: 14 }), cv = tx(s, 520, 140, '', { mono: true, size: 14, fill: K.red });
    tx(s, 520, 180, 'output is high while', { size: 12, fill: K.mid }); tx(s, 520, 198, 'counter < compare', { mono: true, size: 12, fill: K.mid });
    const o = tx(s, 520, 250, '', { mono: true, size: 16, weight: 700 });
    return t => {
      const e = counts(S.target) - counts(midAngle()), duty = clamp(0.5 + e / 4000, 0.05, 0.95), CCR = Math.round(duty * (top + 1));
      cmp.setAttribute('points', `${P.X(0)},${P.Y(CCR, 0, top)} ${P.X(1)},${P.Y(CCR, 0, top)}`);
      const a = [], b = [];
      for (let i = 0; i <= 300; i++) { const u = i / 300, c = Math.floor((u * 4 % 1) * (top + 1)); a.push(`${P.X(u)},${P.Y(c, 0, top)}`); b.push(`${Q.X(u)},${Q.Y(c < CCR ? 1 : 0, -0.2, 1.2)}`); }
      ctr.setAttribute('points', a.join(' ')); out.setAttribute('points', b.join(' '));
      const now = Math.floor(((t * 0.5) % 1) * (top + 1));
      reg.textContent = `counter ${bin(now, 10)} (${now})`; cv.textContent = `compare ${CCR}  → duty ${(duty * 100).toFixed(0)} %`;
      o.textContent = now < CCR ? 'output: 1' : 'output: 0';
    };
  }

  function rbBridge(s) {
    tx(s, 40, 36, 'gate driver → power transistor: electrons flow, current enters the coil', { size: 13, weight: 600 });
    const gg = g(s, 'translate(20,40) scale(0.86)');
    const f = fetScene(gg, true);
    return f;
  }

  function rbMotion(s) {
    tx(s, 40, 40, 'coil current → torque → gearbox → the elbow moves (PID loop, simulated)', { size: 13, weight: 600 });
    const arm = drawArm(s), tm = targetMark(s);
    const P = plot(s, 470, 90, 260, 180, { xl: 'time →', title: 'angle' });
    const tl = pl(s, K.soft, 1.2, '5 4'), cl = pl(s, K.red, 2);
    const lab = tx(s, 470, 320, '', { mono: true, size: 13 });
    let run = robotRun();
    const fn = t => {
      const r = run.at(t), lo = Math.min(run.a0, run.a1) - 10, hi = Math.max(run.a0, run.a1) + 25;
      arm.set(r.deg); tm.set(run.a1);
      tl.setAttribute('points', `${P.X(0)},${P.Y(run.a1, lo, hi)} ${P.X(1)},${P.Y(run.a1, lo, hi)}`);
      cl.setAttribute('points', pts(80, u => P.X(u * Math.min(1, t / 6)), u => P.Y(run.at(u * Math.min(6, t)).deg, lo, hi)));
      lab.textContent = `angle ${r.deg.toFixed(1)}°   error ${(run.a1 - r.deg).toFixed(1)}°`;
      if (t > 6) S.angle = run.a1;
    };
    fn.refresh = () => { run = robotRun(); };
    return fn;
  }

  function rbDone(s) {
    tx(s, 40, 40, 'the encoder confirms the target: the loop holds the arm there', { size: 13, weight: 600 });
    const arm = drawArm(s), tm = targetMark(s);
    const lab = tx(s, 520, 140, '', { mono: true, size: 15 }), lab2 = tx(s, 520, 170, '', { mono: true, size: 13, fill: K.mid });
    return t => { S.angle = S.target; arm.set(S.angle); tm.set(S.target); lab.textContent = `angle ${S.angle}°  ✓`; lab2.textContent = `encoder ${counts(S.angle)} counts, error 0`; };
  }

  /* ================================================================== SATELLITE ===== */
  const CMD = 0b10100011;   // example command code
  function satUplink(s) {
    tx(s, 40, 40, 'a ground station sends a command: “capture an image” (example command code)', { size: 13, weight: 600 });
    el('path', { d: 'M60,350 L140,350 L120,300 Z', fill: K.si, stroke: K.ink }, s);
    el('path', { d: 'M95,300 A50,50 0 0 1 165,260', fill: 'none', stroke: K.ink, 'stroke-width': 3 }, s);
    tx(s, 100, 372, 'ground station', { anchor: 'middle', size: 12 });
    rect(s, 570, 70, 70, 60, { fill: K.gold }); rect(s, 500, 90, 60, 20, { fill: '#24364a' }); rect(s, 650, 90, 60, 20, { fill: '#24364a' });
    tx(s, 605, 150, 'satellite', { anchor: 'middle', size: 12 });
    const waves = [0, 1, 2, 3].map(() => el('path', { d: '', fill: 'none', stroke: K.red, 'stroke-width': 2 }, s));
    tx(s, 330, 330, `command bits ${bin(CMD, 8)}`, { mono: true, size: 14, fill: K.red });
    return t => waves.forEach((w, i) => { const u = (t * 0.4 + i / 4) % 1, x = 160 + u * 400, y = 270 - u * 170; w.setAttribute('d', `M${x - 16},${y + 14} Q${x},${y - 6} ${x + 18},${y + 8}`); w.setAttribute('opacity', 1 - u * 0.6); });
  }

  function satRadio(s) {
    tx(s, 40, 40, 'antenna → radio (turns the wave back into bits) → processor', { size: 13, weight: 600 });
    rect(s, 60, 170, 110, 60); tx(s, 115, 205, 'antenna', { anchor: 'middle', size: 12.5, weight: 600 });
    rect(s, 280, 170, 120, 60); tx(s, 340, 205, 'radio', { anchor: 'middle', size: 12.5, weight: 600 });
    rect(s, 520, 160, 170, 80); tx(s, 605, 205, 'processor', { anchor: 'middle', size: 12.5, weight: 600 });
    const wv = pl(s, K.red, 2);
    const bits = bin(CMD, 8).split('').map((b, i) => tx(s, 0, 0, b, { mono: true, size: 15, weight: 700, fill: K.red }));
    arrow(s, 400, 200, 520, 200, K.mid, 1.4);
    tx(s, 380, 300, 'the command is decoded and the camera is triggered', { anchor: 'middle', size: 12.5, fill: K.mid });
    return t => {
      wv.setAttribute('points', pts(80, u => 170 + u * 110, u => 200 + 14 * Math.sin(u * 20 + t * 8)));
      bits.forEach((b, i) => { const u = (t * 0.35 + i / 8) % 1; b.setAttribute('x', 400 + u * 110); b.setAttribute('y', 190); b.setAttribute('opacity', u < 0.9 ? 1 : 0); });
    };
  }

  function cells7(p, x, y, code, o) {
    o = o || {};
    const names = ['p1', 'p2', 'd1', 'p4', 'd2', 'd3', 'd4'];
    return code.map((b, i) => {
      const cx = x + i * 62;
      const r = rect(p, cx, y, 50, 50, { fill: names[i][0] === 'p' ? '#eef2f4' : '#fff' });
      const v = tx(p, cx + 25, y + 32, String(b), { anchor: 'middle', mono: true, size: 20, weight: 700 });
      tx(p, cx + 25, y + 68, `${i + 1} · ${names[i]}`, { anchor: 'middle', size: 10.5, fill: K.soft });
      return { r, v };
    });
  }

  function satStore(s) {
    tx(s, 40, 36, `camera pixel ${PIXEL} = ${bin(PIXEL, 8)} → stored with check bits`, { size: 13, weight: 600 });
    tx(s, 60, 84, `upper 4 bits  ${NIB.join('')}  → Hamming(7,4) adds 3 parity bits`, { mono: true, size: 12.5 });
    tx(s, 60, 106, '(a small example code; real memories protect longer words the same way)', { size: 11.5, fill: K.soft });
    const c = cells7(s, 160, 150, CODE);
    tx(s, 60, 290, `p1 = d1 ⊕ d2 ⊕ d4 = ${NIB[0]} ⊕ ${NIB[1]} ⊕ ${NIB[3]} = ${CODE[0]}`, { mono: true, size: 13 });
    tx(s, 60, 316, `p2 = d1 ⊕ d3 ⊕ d4 = ${NIB[0]} ⊕ ${NIB[2]} ⊕ ${NIB[3]} = ${CODE[1]}`, { mono: true, size: 13 });
    tx(s, 60, 342, `p4 = d2 ⊕ d3 ⊕ d4 = ${NIB[1]} ⊕ ${NIB[2]} ⊕ ${NIB[3]} = ${CODE[3]}`, { mono: true, size: 13 });
    tx(s, 470, 316, '7 SRAM cells in the memory', { size: 12, fill: K.mid });
    return t => c.forEach((x, i) => x.r.setAttribute('stroke', Math.floor(t / 0.5) % 7 === i ? K.red : K.ink));
  }

  function satStrike(s) {
    tx(s, 40, 36, 'a heavy ion crosses the memory and flips one cell', { size: 13, weight: 600 });
    const c = cells7(s, 160, 170, CODE);
    const ion = line(s, 0, 0, 0, 0, K.red, 3);
    const lab = tx(s, 160, 320, '', { mono: true, size: 14, fill: K.red });
    return t => {
      const k = (t % 5) / 5, hx = 160 + (HIT - 1) * 62 + 25;
      const u = clamp(k / 0.3, 0, 1);
      ion.setAttribute('x1', hx - 160); ion.setAttribute('y1', 60); ion.setAttribute('x2', hx - 160 + 200 * u); ion.setAttribute('y2', 60 + 200 * u);
      const flipped = k > 0.3;
      c[HIT - 1].v.textContent = String(flipped ? BAD[HIT - 1] : CODE[HIT - 1]);
      on(c[HIT - 1].r, flipped);
      lab.textContent = flipped ? `cell ${HIT} flipped: ${CODE.join('')} → ${BAD.join('')}` : '';
    };
  }

  function satEDAC(s) {
    tx(s, 40, 36, 'read back: the check bits point at the wrong cell', { size: 13, weight: 600 });
    const c = cells7(s, 160, 70, BAD);
    const L = [
      `s1 = c1 ⊕ c3 ⊕ c5 ⊕ c7 = ${BAD[0]} ⊕ ${BAD[2]} ⊕ ${BAD[4]} ⊕ ${BAD[6]} = ${SYN.s1}`,
      `s2 = c2 ⊕ c3 ⊕ c6 ⊕ c7 = ${BAD[1]} ⊕ ${BAD[2]} ⊕ ${BAD[5]} ⊕ ${BAD[6]} = ${SYN.s2}`,
      `s4 = c4 ⊕ c5 ⊕ c6 ⊕ c7 = ${BAD[3]} ⊕ ${BAD[4]} ⊕ ${BAD[5]} ⊕ ${BAD[6]} = ${SYN.s4}`
    ].map((l, i) => tx(s, 80, 200 + i * 28, l, { mono: true, size: 13 }));
    const res = tx(s, 80, 300, '', { mono: true, size: 14, fill: K.red, weight: 700 });
    const res2 = tx(s, 80, 330, '', { mono: true, size: 13 });
    return t => {
      L.forEach((l, i) => l.setAttribute('opacity', t > 0.5 + i * 0.6 ? 1 : 0.15));
      const show = t > 2.4;
      if (S.edac) {
        res.textContent = show ? `syndrome s4 s2 s1 = ${SYN.s4}${SYN.s2}${SYN.s1} = ${SYN.pos} → flip cell ${SYN.pos} back` : '';
        c.forEach((x, i) => { const fixed = show && t > 3.2 && i === SYN.pos - 1; x.v.textContent = String(fixed ? FIXED[i] : BAD[i]); on(x.r, show && i === SYN.pos - 1); });
        res2.textContent = show && t > 3.2 ? `corrected: ${FIXED.join('')}  → data ${nibOf(FIXED).join('')}` : '';
      } else {
        res.textContent = show ? 'EDAC off: the error is not corrected' : '';
        res2.textContent = show ? `data read: ${nibOf(BAD).join('')} (should be ${NIB.join('')})` : '';
        c.forEach((x, i) => { x.v.textContent = String(BAD[i]); on(x.r, i === HIT - 1 && show); });
      }
    };
  }

  function satDownlink(s) {
    tx(s, 40, 36, 'the image goes back down to the ground', { size: 13, weight: 600 });
    const N = 8, px = 18, ox = 90, oy = 80, hitAt = [4, 3];
    const vals = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) vals.push(70 + ((i * 37 + j * 23) % 90));
    const cellsG = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const v = (i === hitAt[0] && j === hitAt[1]) ? PIXEL : vals[i * N + j];
      cellsG.push(el('rect', { x: ox + j * px, y: oy + i * px, width: px - 1, height: px - 1, fill: `rgb(${v},${v},${v})` }, s));
    }
    tx(s, ox, oy + N * px + 20, 'on board', { size: 12, fill: K.soft });
    const rx = 520;
    const rc = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) rc.push(el('rect', { x: rx + j * px, y: oy + i * px, width: px - 1, height: px - 1, fill: '#fff' }, s));
    tx(s, rx, oy + N * px + 20, 'received on the ground', { size: 12, fill: K.soft });
    const hl = el('rect', { x: rx + hitAt[1] * px - 2, y: oy + hitAt[0] * px - 2, width: px + 3, height: px + 3, fill: 'none', stroke: K.red, 'stroke-width': 2 }, s);
    const pk = []; for (let i = 0; i < 6; i++) pk.push(dot(s, 4, K.red));
    const lab = tx(s, 90, 320, '', { mono: true, size: 14 }), lab2 = tx(s, 90, 346, '', { size: 12.5, fill: K.mid });
    return t => {
      const got = S.edac ? PIXEL : pixelFrom(BAD);
      const n = Math.min(N * N, Math.floor(t * 30));
      rc.forEach((r, k) => { const i = Math.floor(k / N), j = k % N; const v = (i === hitAt[0] && j === hitAt[1]) ? got : vals[k]; r.setAttribute('fill', k < n ? `rgb(${v},${v},${v})` : '#fff'); });
      pk.forEach((d, i) => { const u = (t * 0.6 + i / 6) % 1; at(d, 260 + u * 240, 150 + Math.sin(u * 6) * 10); });
      hl.setAttribute('opacity', n >= N * N ? 1 : 0);
      lab.textContent = n >= N * N ? `pixel sent ${PIXEL} (${bin(PIXEL, 8)}) → received ${got} (${bin(got, 8)})` : '';
      lab2.textContent = n >= N * N ? (S.edac ? 'EDAC on: the flipped bit was corrected before sending' : 'EDAC off: one wrong bit became a wrong pixel') : '';
      void cellsG;
    };
  }

  function sram6T(s) {
    tx(s, 380, 34, 'Inside one SRAM cell: 6 transistors', { anchor: 'middle', serif: true, weight: 700, size: 16 });
    const T = (x, y, n) => { const r = rect(s, x - 30, y - 18, 60, 36); tx(s, x, y + 5, n, { anchor: 'middle', size: 12, weight: 700 }); return r; };
    line(s, 200, 70, 560, 70, K.red, 2.2); tx(s, 380, 62, 'VDD', { anchor: 'middle', size: 11, fill: K.red });
    line(s, 200, 330, 560, 330, K.ink, 2.2); tx(s, 380, 348, 'ground', { anchor: 'middle', size: 11 });
    const PL = T(290, 130, 'pL'), NL = T(290, 270, 'nL'), PR = T(470, 130, 'pR'), NR = T(470, 270, 'nR');
    const AL = T(140, 200, 'access'), AR = T(620, 200, 'access');
    [290, 470].forEach(x => { line(s, x, 70, x, 112); line(s, x, 148, x, 252); line(s, x, 288, x, 330); });
    line(s, 170, 200, 290, 200); line(s, 470, 200, 590, 200);
    const qb = tx(s, 300, 196, '', { mono: true, size: 14, weight: 700 }), q = tx(s, 480, 196, '', { mono: true, size: 14, weight: 700 });
    tx(s, 300, 224, 'Q̄ node', { size: 10.5, fill: K.soft }); tx(s, 480, 224, 'Q node', { size: 10.5, fill: K.soft });
    const lab = tx(s, 380, 380, '', { anchor: 'middle', size: 12.5, fill: K.red });
    void AL; void AR;
    return t => {
      const flipped = (t % 6) > 3;
      const Q = flipped ? 0 : 1;
      // left inverter's input is Q, right inverter's input is Q̄
      on(PL, !Q); on(NL, Q); on(PR, Q); on(NR, !Q);
      q.textContent = `Q=${Q}`; qb.textContent = `Q̄=${1 - Q}`;
      lab.textContent = flipped ? 'after the strike: the pull-up and pull-down roles swap — the cell now holds 0' : 'storing 1: one pull-up and one pull-down are on, holding each other';
    };
  }


  /* ---------- how one multiply happens (linked to the die / SM / tensor core / multiplier / gate levels) ---------- */
  const CL = () => window.ComputeLevels;
  function tilesFrame(s) {
    tx(s, 380, 34, 'One big multiply, cut into tiles', { anchor: 'middle', serif: true, weight: 700, size: 17 });
    const ox = 90, oy = 70, c = 16;
    const tiles = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const r = rect(s, ox + j * 4 * c, oy + i * 4 * c, 4 * c, 4 * c, { fill: '#fff' });
      for (let q = 1; q < 4; q++) { line(s, ox + j * 4 * c + q * c, oy + i * 4 * c, ox + j * 4 * c + q * c, oy + (i + 1) * 4 * c, K.faint, 0.8); line(s, ox + j * 4 * c, oy + i * 4 * c + q * c, ox + (j + 1) * 4 * c, oy + i * 4 * c + q * c, K.faint, 0.8); }
      tiles.push({ r, n: tx(s, ox + j * 4 * c + 2 * c, oy + i * 4 * c + 2 * c + 5, String(i * 4 + j + 1), { anchor: 'middle', size: 13, weight: 700, fill: K.soft }) });
    }
    tx(s, ox, oy + 16 * c + 24, 'result matrix, 16 × 16 = 16 tiles of 4 × 4', { size: 12, fill: K.mid });
    const sms = [];
    for (let k = 0; k < 16; k++) {
      const x = 450 + (k % 4) * 66, y = 80 + Math.floor(k / 4) * 62;
      sms.push({ r: rect(s, x, y, 56, 46, { fill: '#fff' }), x, y });
      tx(s, x + 28, y + 20, `SM ${k + 1}`, { anchor: 'middle', size: 11, weight: 600 });
    }
    const lab = tx(s, 450, 350, '', { size: 12.5, fill: K.red, weight: 600 });
    tx(s, 450, 372, 'sizes shrunk to fit; V100 has 80 SMs', { size: 11, fill: K.soft });
    const pk = dot(s, 5, K.red);
    return t => {
      const n = Math.min(16, Math.floor(t / 0.35));
      tiles.forEach((x, k) => { on(x.r, k < n); x.n.setAttribute('fill', k < n ? K.red : K.soft); });
      sms.forEach((x, k) => on(x.r, k < n));
      if (n < 16) { const u = (t / 0.35) % 1, i = Math.floor(n / 4), j = n % 4, sm = sms[n]; at(pk, ox + j * 64 + 32 + (sm.x + 28 - ox - j * 64 - 32) * u, oy + i * 64 + 32 + (sm.y + 23 - oy - i * 64 - 32) * u); } else at(pk, -99, -99);
      lab.textContent = n >= 16 ? 'all 16 tiles are computed at the same time' : `tile ${n + 1} → SM ${n + 1}`;
    };
  }
  function warpFrame(s) {
    tx(s, 380, 34, '32 threads, one instruction', { anchor: 'middle', serif: true, weight: 700, size: 17 });
    const th = [];
    for (let i = 0; i < 32; i++) th.push(el('circle', { cx: 120 + i * 17, cy: 90, r: 6, fill: '#fff', stroke: K.ink, 'stroke-width': 1 }, s));
    tx(s, 120, 66, 'a warp = 32 threads', { size: 12, fill: K.mid });
    const ins = rect(s, 250, 150, 260, 44, { fill: '#fff' });
    tx(s, 380, 177, 'mma   D = A × B + C', { anchor: 'middle', mono: true, size: 14, weight: 700 });
    tx(s, 522, 177, '← one matrix-multiply instruction', { size: 11.5, fill: K.soft });
    const tc = [rect(s, 250, 260, 120, 70, { fill: '#fff' }), rect(s, 390, 260, 120, 70, { fill: '#fff' })];
    tx(s, 310, 300, 'tensor core', { anchor: 'middle', size: 12, weight: 700 }); tx(s, 450, 300, 'tensor core', { anchor: 'middle', size: 12, weight: 700 });
    tx(s, 380, 360, 'registers hold the pieces of A, B and C right next to the tensor cores', { anchor: 'middle', size: 12, fill: K.mid });
    arrow(s, 380, 100, 380, 146, K.ink, 1.2); arrow(s, 380, 196, 310, 256, K.ink, 1.2); arrow(s, 380, 196, 450, 256, K.ink, 1.2);
    return t => {
      const k = t % 4;
      th.forEach((c, i) => c.setAttribute('fill', k < 1.2 && i <= k / 1.2 * 32 ? '#fdecec' : '#fff'));
      on(ins, k > 1.2 && k < 2.4); tc.forEach(r => on(r, k > 2.4));
    };
  }
  function cubeFrame(s) {
    const T = CL().tensor, pi = 1, pj = 2;
    tx(s, 380, 34, 'One square of D = a row of A · a column of B + C', { anchor: 'middle', serif: true, weight: 700, size: 16 });
    const grid = (x, y, M, lab, hi) => {
      tx(s, x, y - 8, lab, { size: 12, weight: 700 });
      const cells = [];
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const r = rect(s, x + j * 26, y + i * 24, 24, 22, { fill: '#fff' });
        tx(s, x + j * 26 + 12, y + i * 24 + 16, String(M[i][j]), { anchor: 'middle', mono: true, size: 12 });
        if (hi(i, j)) cells.push(r);
      }
      return cells;
    };
    const rA = grid(60, 80, T.A, 'A', i => i === pi), cB = grid(200, 80, T.B, 'B', (i, j) => j === pj), cC = grid(340, 80, T.C, 'C', (i, j) => i === pi && j === pj), cD = grid(480, 80, T.D, 'D', (i, j) => i === pi && j === pj);
    tx(s, 182, 132, '×', { anchor: 'middle', size: 16 }); tx(s, 322, 132, '+', { anchor: 'middle', size: 16 }); tx(s, 462, 132, '=', { anchor: 'middle', size: 16 });
    const prods = [0, 1, 2, 3].map(k => T.A[pi][k] * T.B[k][pj]);
    const lines = [0, 1, 2, 3].map(k => tx(s, 120, 230 + k * 24, `${T.A[pi][k]} × ${T.B[k][pj]} = ${prods[k]}`, { mono: true, size: 14 }));
    const sum = tx(s, 120, 334, `${prods.join(' + ')} + ${T.C[pi][pj]} = ${T.D[pi][pj]}`, { mono: true, size: 15, weight: 700, fill: K.red });
    tx(s, 420, 250, '4 multiplies + 4 adds for this square;', { size: 12.5, fill: K.mid });
    tx(s, 420, 272, '16 squares → 64 multiplies,', { size: 12.5, fill: K.mid });
    tx(s, 420, 294, 'all in the same clock tick.', { size: 12.5, fill: K.mid });
    return t => {
      const k = t % 6;
      rA.forEach(r => on(r, true)); cB.forEach(r => on(r, true)); cC.forEach(r => on(r, k > 3)); cD.forEach(r => on(r, k > 3.6));
      lines.forEach((l, i) => l.setAttribute('opacity', k > 0.5 + i * 0.6 ? 1 : 0.12));
      sum.setAttribute('opacity', k > 3.2 ? 1 : 0);
    };
  }
  function longMulFrame(s) {
    tx(s, 380, 34, 'Long multiplication — in decimal and in binary', { anchor: 'middle', serif: true, weight: 700, size: 16 });
    const col = (x, rows, y0) => rows.map((r, i) => tx(s, x, y0 + i * 28, r[0], { anchor: 'end', mono: true, size: 18, weight: r[1] ? 700 : 400, fill: r[1] === 2 ? K.red : K.ink }));
    tx(s, 150, 74, 'decimal', { size: 12, weight: 700, fill: K.soft });
    const d = col(230, [['13', 0], ['× 11', 0], ['13', 0], ['130', 0], ['143', 2]], 110);
    line(s, 160, 146, 236, 146, K.ink, 1); line(s, 160, 202, 236, 202, K.ink, 1);
    tx(s, 250, 166, '← 13 × 1', { size: 11, fill: K.soft }); tx(s, 250, 194, '← 13 × 10', { size: 11, fill: K.soft });
    tx(s, 420, 74, 'binary', { size: 12, weight: 700, fill: K.soft });
    const b = col(520, [['101', 0], ['× 11', 0], ['101', 0], ['1010', 0], ['1111', 2]], 110);
    line(s, 440, 146, 526, 146, K.ink, 1); line(s, 440, 202, 526, 202, K.ink, 1);
    tx(s, 540, 166, '← bit 1 is 1: copy', { size: 11, fill: K.soft }); tx(s, 540, 194, '← bit 2 is 1: copy, shift', { size: 11, fill: K.soft });
    tx(s, 380, 290, '5 × 3 = 15  →  101 × 11 = 1111', { anchor: 'middle', mono: true, size: 14, weight: 700 });
    tx(s, 380, 318, 'our fractions: 1.01₂ (1.25) × 1.1₂ (1.5) = 1.111₂ (1.875)', { anchor: 'middle', mono: true, size: 13 });
    tx(s, 380, 342, '0.75 is 1.1₂ × 2⁻¹, so the exponent moves the point: 1.875 × 2⁻¹ = 0.9375', { anchor: 'middle', size: 12.5, fill: K.mid });
    tx(s, 380, 372, 'In binary each row is just “copy or zero” — an AND gate', { anchor: 'middle', size: 12.5, fill: K.red });
    return t => { const k = t % 7; [d, b].forEach(c => c.forEach((n, i) => n.setAttribute('opacity', i < 2 || k > 0.8 + (i - 2) * 0.9 ? 1 : 0.1))); };
  }
  function fullAdderFrame(s) {
    tx(s, 380, 34, 'A full adder: three bits in, sum and carry out', { anchor: 'middle', serif: true, weight: 700, size: 16 });
    ['A', 'B', 'carry in', '', 'carry out', 'sum', '', 'A + B + carry in'].forEach((h, i) => { if (h) tx(s, 120 + i * 70, 76, h, { anchor: 'middle', size: 11.5, weight: 700, fill: K.soft }); });
    const rows = [];
    for (let v = 0; v < 8; v++) {
      const a = (v >> 2) & 1, b = (v >> 1) & 1, c = v & 1, tot = a + b + c;
      const y = 104 + v * 30;
      const bg = rect(s, 80, y - 20, 560, 28, { fill: '#fff', stroke: 'none' });
      [a, b, c, null, tot >> 1, tot & 1].forEach((x, i) => { if (x !== null) tx(s, 120 + i * 70, y, String(x), { anchor: 'middle', mono: true, size: 15, weight: 700, fill: x ? K.red : K.soft }); });
      tx(s, 610, y, `= ${tot}  (${bin(tot, 2)})`, { anchor: 'middle', mono: true, size: 13 });
      rows.push(bg);
    }
    tx(s, 380, 360, 'same as 5 + 5 = 10 in decimal: write 0, carry 1', { anchor: 'middle', size: 12.5, fill: K.mid });
    return t => { const k = Math.floor(t / 0.9) % 8; rows.forEach((r, i) => r.setAttribute('fill', i === k ? '#fdecec' : '#fff')); };
  }
  function and6Frame(s) {
    const st = CL().mulStats(4);
    tx(s, 380, 34, 'AND gate = NAND (4 transistors) + inverter (2)', { anchor: 'middle', serif: true, weight: 700, size: 16 });
    const g1 = rect(s, 90, 90, 150, 90, { fill: '#fff' }); tx(s, 165, 130, 'AND', { anchor: 'middle', size: 18, weight: 700 }); tx(s, 165, 152, 'one square of the multiplier', { anchor: 'middle', size: 10.5, fill: K.soft });
    tx(s, 270, 142, '=', { anchor: 'middle', size: 22 });
    const n = rect(s, 300, 90, 170, 90, { fill: '#fff' }); tx(s, 385, 126, 'NAND', { anchor: 'middle', size: 16, weight: 700 }); tx(s, 385, 150, '2 p-type + 2 n-type', { anchor: 'middle', size: 11.5, fill: K.mid });
    tx(s, 490, 142, '+', { anchor: 'middle', size: 22 });
    const iv = rect(s, 510, 90, 150, 90, { fill: '#fff' }); tx(s, 585, 126, 'inverter', { anchor: 'middle', size: 16, weight: 700 }); tx(s, 585, 150, '1 p-type + 1 n-type', { anchor: 'middle', size: 11.5, fill: K.mid });
    const dots = [];
    for (let i = 0; i < st.and; i++) for (let k = 0; k < 6; k++) dots.push(el('circle', { cx: 110 + i * 34 + (k % 3) * 9, cy: 250 + Math.floor(k / 3) * 9, r: 3.2, fill: K.faint }, s));
    tx(s, 110, 230, `a 4-bit multiplier needs ${st.and} AND gates for its rows:`, { size: 12.5, fill: K.mid });
    const lab = tx(s, 110, 300, '', { mono: true, size: 14, weight: 700, fill: K.red });
    tx(s, 110, 340, 'Each transistor is a switch: a 1 on its gate turns an n-type on, a 0 turns a p-type on.', { size: 12, fill: K.mid });
    return t => {
      const k = t % 6; on(g1, k < 1.5); on(n, k > 1.5); on(iv, k > 2.2);
      const m = Math.min(dots.length, Math.floor(Math.max(0, k - 2.5) * 40));
      dots.forEach((d, i) => d.setAttribute('fill', i < m ? K.red : K.faint));
      lab.textContent = m >= dots.length ? `${st.and} × 6 = ${st.and * 6} transistors` : '';
    };
  }
  function scaleFrame(s) {
    const V = CL().v100;
    tx(s, 380, 34, 'From one tensor core to a data center', { anchor: 'middle', serif: true, weight: 700, size: 16 });
    const f = n => n.toLocaleString('en-US');
    const rows = [
      ['one tensor core', V.FMA_TC, `${f(V.FMA_TC)} multiply-adds per clock`],
      ['× 8 tensor cores per SM', V.FMA_TC * V.TC_SM, `${f(V.FMA_TC * V.TC_SM)} per clock`],
      ['× 80 SMs per GPU', V.FMA_TC * V.TC_SM * V.SMS, `${f(V.FMA_TC * V.TC_SM * V.SMS)} per clock`],
      [`× 2 FLOPs × ≈ ${(V.CLOCK / 1e9).toFixed(2)} GHz`, V.TFLOPS * 1e12, `${V.TFLOPS} TFLOPS (one V100)`],
      ['× 8 GPUs in a server (example)', V.TFLOPS * 1e12 * 8, `${f(V.TFLOPS * 8)} TFLOPS = ${V.TFLOPS * 8 / 1000} PFLOPS`]
    ];
    const mx = Math.log10(rows[rows.length - 1][1]);
    const bars = rows.map((r, i) => {
      const y = 76 + i * 60;
      tx(s, 60, y, r[0], { size: 12, fill: K.mid });
      const b = rect(s, 60, y + 9, 4, 14, { fill: '#fdecec', stroke: K.red });
      const v = tx(s, 700, y, '', { anchor: 'end', mono: true, size: 12, weight: 700 });
      return { b, v, w: 640 * Math.log10(r[1]) / mx, txt: r[2] };
    });
    tx(s, 60, 384, 'bar length on a log scale; a data center links thousands of GPUs the same way', { size: 11, fill: K.soft });
    return t => bars.forEach((b, i) => { const u = clamp((t - i * 0.8) / 0.7, 0, 1); b.b.setAttribute('width', Math.max(4, b.w * ease(u))); b.v.textContent = u >= 1 ? b.txt : ''; });
  }

  /* ============================================================ JOURNEYS ===== */
  window.JOURNEYS = {
    ai: {
      input: 'a question typed on your laptop', output: 'an answer streamed back, token by token',
      stages: [
        { id: 'prompt', sys: { level: 'datacenter' }, short: 'Your question', dir: 'input', level: 'datacenter', where: ['Your device'], title: 'You type a question', text: 'The text is split into tokens — small pieces of words. From here on, the model only ever sees numbers.', draw: aiPrompt },
        { id: 'network', sys: { level: 'datacenter' }, short: 'Internet', dir: 'down', level: 'datacenter', where: ['Internet', 'Optical fiber'], title: 'Across the internet', text: 'The tokens leave as packets, hop through routers and cross long distances as pulses of light in optical fiber, to a data center.', draw: (s, S) => aiNetwork(s, S, false) },
        { id: 'server', sys: { level: 'tray' }, short: 'Data center', dir: 'down', level: 'rack', where: ['Data center hall', 'Rack', 'Compute tray', 'GPU'], title: 'Into a rack, onto a GPU', text: 'A load balancer picks a server. Its CPU hands the tokens to the GPUs, where the model’s weights already wait in HBM.', draw: aiDatacenter },
        { id: 'layers', sys: { level: 'package', subs: [0, 1] }, short: 'Model layers', dir: 'down', level: 'package', where: ['GPU package', 'Compute die'], title: 'Tokens become vectors, layers multiply them', text: 'Each token is looked up as a row of numbers, then passes through layer after layer. Every layer is attention plus a feed-forward network — mostly matrix multiplication.', draw: aiEmbed, deep: { title: 'One attention step with real numbers', frames: frames(AI, 0) } },
        { id: 'tiles', sys: { level: 'die', subs: [2, 3] }, short: 'GPU die', dir: 'down', level: 'die', where: ['GPU package', 'Compute die', 'SMs'], title: 'The multiply is cut into tiles', text: 'One layer’s matrix multiplication is far too big for one unit. It is cut into tiles and each streaming multiprocessor (SM) on the die gets its own — all of them work at once.', draw: tilesFrame },
        { id: 'warp', sys: { level: 'sm', subs: [2, 3] }, short: 'SM', dir: 'down', level: 'sm', where: ['Compute die', 'SM', 'Processing block'], title: 'One instruction for a whole piece', text: 'Inside an SM, 32 threads (a warp) load a piece of A and B into registers and issue a single matrix-multiply instruction to the tensor cores.', draw: warpFrame },
        { id: 'cube', sys: { level: 'tensorcore', subs: [1, 2, 3] }, short: 'Tensor core', dir: 'down', level: 'tensorcore', where: ['SM', 'Tensor core'], title: 'D = A × B + C in one clock', text: 'The tensor core takes 4×4 pieces: 64 multiplies at once, then for each square of D, four products and C are added.', draw: cubeFrame },
        { id: 'multiply', sys: { level: 'multiplier', subs: [0, 1, 2] }, short: 'Multiplier', dir: 'down', level: 'multiplier', where: ['Tensor core', 'One multiplier'], title: 'One multiply: copy, shift, add', text: 'Each of those multiplies is long multiplication in binary. AND gates make the shifted rows, rows of adders add them up.', draw: longMulFrame },
        { id: 'adder', sys: { level: 'multiplier', subs: [3] }, short: 'Full adder', dir: 'down', level: 'multiplier', where: ['One multiplier', 'Full adder'], title: 'A full adder: 1 + 1 = 10', text: 'Every adder adds three bits — A, B and a carry — and passes its own carry to the left, exactly like carrying in decimal.', draw: fullAdderFrame },
        { id: 'and6', sys: { level: 'gate', subs: [1, 2, 3] }, short: 'AND gate', dir: 'down', level: 'gate', where: ['One multiplier', 'AND gate', '6 transistors'], title: 'Each AND gate is six transistors', text: 'Gates are made of transistors used as switches. Now ride along with real electrons: follow one weight from memory all the way into these switches.', draw: and6Frame },
        { id: 'cell', sys: { level: 'adventure', subs: [0] }, short: 'DRAM cell', dir: 'down', level: 'adventure', where: ['GPU package', 'HBM stack', 'DRAM die', 'Bank', 'Row of cells'], title: `The weight ${W} sits in 16 DRAM cells`, text: `To multiply, the GPU needs the weights. Follow one of them — ${W}, stored as 16 bits (FP16 ${FW.hex}). Opening the row connects each cell to its bitline; a charged cell is a 1.`, draw: dram16,
          deep: { title: `${W} as bits, and one cell being read`, frames: [
            { title: `${W} as 16 bits`, text: 'Neural-network weights are often stored as 16-bit floating-point numbers (FP16): 1 sign bit, 5 exponent bits, 10 fraction bits.', draw: fp16Frame, where: ['HBM stack', 'DRAM die'] },
            ...frames(AI, 3, 0, 3).map(f => Object.assign({}, f, { where: ['DRAM die', 'Bank', 'One cell + its bitline'] }))
          ] } },
        { id: 'sense', sys: { level: 'adventure', subs: [1] }, short: 'Sense amp', dir: 'down', level: 'adventure', where: ['DRAM die', 'Bank', 'Sense-amplifier strip'], title: 'Sense amplifiers turn δ into full bits', text: 'Each bitline moved by only a tiny δ. One sense amplifier per bitline compares it with a reference and amplifies it to a full 0 or 1 — all 16 bits of our weight at once.', draw: s => dramScene(s, 3),
          deep: { title: 'Inside the sense amplifier', frames: [
            { title: 'Before: two inverters, a tiny difference', text: 'The sense amplifier is two cross-coupled inverters — four transistors. Before it is enabled, both sides sit near VDD/2 and differ only by the tiny δ from the cell.', draw: s => senseAmp(s, false), where: ['DRAM die', 'Bank', 'Sense-amplifier strip'] },
            { title: 'Latched', text: 'When enabled, the n-transistor whose gate sees the slightly higher bitline turns on harder and pulls the reference down; that turns on the opposite p-transistor, which pulls the bitline up to VDD. Positive feedback locks the bit.', draw: s => senseAmp(s, true), where: ['DRAM die', 'Bank', 'Sense-amplifier strip'] },
            ...frames(AI, 3, 3).map(f => Object.assign({}, f, { where: ['DRAM die', 'Bank', 'One cell + its bitline'] }))
          ] } },
        { id: 'tsv', sys: { level: 'adventure', subs: [2] }, short: 'TSV', dir: 'down', level: 'adventure', where: ['GPU package', 'HBM stack', 'TSVs'], title: 'The bits drop down the TSVs', text: `The 16 bits of ${W} leave the DRAM die and fall through the through-silicon vias to the base die at the bottom of the stack.`, draw: s => { const tk = hbmScene(s, 1); tx(s, 560, 120, `${W} = ${FW.bits.slice(0, 8)} ${FW.bits.slice(8)}`, { anchor: 'middle', mono: true, size: 13, fill: K.red }); return tk; } },
        { id: 'interposer', sys: { level: 'adventure', subs: [3] }, short: 'Interposer', dir: 'down', level: 'adventure', where: ['GPU package', 'Base die → silicon bridge → compute die'], title: 'Across the interposer', text: 'A driver in the base die launches each bit through a micro-bump onto a wire in the silicon bridge. The bits of our weight travel as waves in the dielectric, side by side with many others — 1,024 data bits per HBM3E stack.', draw: aiHBMstage,
          deep: { title: 'The HBM path step by step', frames: frames(AI, 2).map(f => Object.assign({}, f, { where: ['GPU package', 'HBM → interposer → GPU'] })) } },
        { id: 'phy', sys: { level: 'adventure', subs: [4] }, short: 'PHY', dir: 'down', level: 'adventure', where: ['Compute die', 'HBM PHY (die edge)'], title: 'The PHY catches the bits', text: `The compute die’s HBM PHY receives the data lines (DQ) with a read strobe (RDQS). The strobe, delayed to the middle of each bit, clocks the bits into flip-flops, and a FIFO hands them to the chip’s own clock — here the 16 bits reassemble into ${FW.hex} = ${W}.`, draw: phyFrame },
        { id: 'tensor', sys: { level: 'adventure', subs: [5] }, short: 'Tensor core', dir: 'down', level: 'adventure', where: ['Compute die', 'BEOL', 'Compute unit', 'Tensor core'], title: 'Down the wiring to a tensor core', text: `Inside the die the bits go down the metal layers to a tensor core, where the weight ${W} meets an activation ${X}: ${X} × ${W} + ${C0}.`, draw: aiTensor,
          deep: { title: 'How a GPU splits the work', frames: frames(AI, 1, 0, 3) } },
        { id: 'transistors', sys: { level: 'adventure', subs: [6] }, short: 'Transistor', dir: 'bottom', level: 'adventure', where: ['Tensor core', 'Adder', 'Logic gate', 'Transistor'], title: 'A bit reaches a transistor gate', text: 'Each incoming bit drives the gates of transistors inside the multiplier. A 1 charges a gate, a channel forms, and electrons flow from source to drain.', draw: aiBottom,
          deep: { title: 'A gate, a transistor', frames: [
            { title: 'One NAND gate = 4 transistors', text: 'Adders and multipliers are built from gates such as NAND; in CMOS a NAND gate is four transistors.', draw: nandFrame, where: ['Exponent adder', 'One NAND gate'] },
            ...frames(AI, 4, 0, 2).map(f => Object.assign({}, f, { where: ['One NAND gate', 'One transistor'] })),
            frames(AI, 4, 2, 3)[0]
          ] } },
        { id: 'compute', sys: { level: 'adventure', subs: [7] }, short: 'Compute', dir: 'bottom', level: 'adventure', where: ['Tensor core', 'FP16 multiplier + adder'], title: `${X} × ${W} + ${C0} = ${SUM}`, text: 'All those switches together do three small jobs — sign, exponent, fraction — and then add the running sum.', draw: fpJobs,
          deep: { title: 'The arithmetic, bit by bit', frames: [
            { title: 'Adding the exponents', text: `The exponent add (${bin(FX.E, 5)} + ${bin(FW.E, 5)}) runs through a chain of full adders, one per bit, each passing its carry to the next.`, draw: rippleFrame, where: ['Tensor core', 'Exponent adder'] },
            { title: 'Fraction: shift and add', text: 'Binary multiplication is shifted copies of one number, one for each 1-bit of the other, added together.', draw: fpMant },
            { title: 'Accumulate', text: 'The product joins the running sum — the “+ C” in D = A × B + C.', draw: accFrame }
          ] } },
        { id: 'writeback', sys: { level: 'adventure', subs: [8] }, short: 'Climb back', dir: 'up', level: 'adventure', where: ['Compute die', 'Bridge', 'HBM stack'], title: 'Back up: results travel to HBM', text: 'Results the model needs again — for example the attention keys and values of every token so far — go back up the wiring, across the bridge and up a TSV.', draw: aiWriteBack },
        { id: 'store', sys: { level: 'adventure', subs: [9] }, short: 'Store', dir: 'up', level: 'adventure', where: ['HBM stack', 'DRAM die', 'Row of cells'], title: `The result ${SUM} is written into cells`, text: `The write drivers force each bitline to the result’s bits (FP16 ${fp16(SUM).hex}) and the row opens: cells for a 1 are charged, cells for a 0 are emptied.`, draw: storeFrame },
        { id: 'next', sys: { level: 'package', subs: [5] }, short: 'Next token', dir: 'up', level: 'package', where: ['Compute die', 'Last layer'], title: 'Back up: scores for the next token', text: 'After the last layer, the model gives a score to every token it knows. Softmax turns the scores into probabilities and one token is chosen.', draw: aiNext },
        { id: 'scale', sys: { level: 'datacenter' }, short: 'Scale up', dir: 'up', level: 'datacenter', where: ['GPU', 'Server', 'Data center'], title: 'Add it all up', text: 'Tiny multiplies, repeated by every tensor core, every SM and every GPU, billions of times a second — that is where the computing power of a data center comes from.', draw: scaleFrame },
        { id: 'answer', sys: { level: 'datacenter' }, short: 'Answer', dir: 'output', level: 'datacenter', where: ['Data center', 'Internet', 'Your device'], title: 'Token by token, back to you', text: 'The chosen token is added to the input and the whole trip through the layers repeats for the next one. Each token is sent back as soon as it is ready, which is why answers appear word by word.', draw: aiStream }
      ]
    },

    automotive: {
      input: 'the accelerator pedal', output: 'wheel torque — the car speeds up',
      stages: [
        { id: 'pedal', short: 'Pedal', dir: 'input', level: 'vehicle', input: 'pedal', where: ['Vehicle', 'Pedal sensor'], title: 'You press the pedal', text: 'A sensor turns the pedal position into a signal for the vehicle controller. Try different positions — every later stage follows your input.', draw: evPedal },
        { id: 'torque', short: 'Torque request', dir: 'down', level: 'vehicle', input: 'pedal', where: ['Vehicle', 'Vehicle controller'], title: 'Pedal becomes a torque request', text: 'The vehicle controller maps the pedal to how much torque the motor should make, and sends that to the inverter.', draw: evTorque },
        { id: 'pwm', short: 'PWM', dir: 'down', level: 'drive', input: 'pedal', where: ['Drive unit', 'Inverter control board'], title: 'Torque becomes duty cycles', text: 'The inverter’s controller turns the torque request into phase currents, and those into duty cycles — how long each switch stays on within every short switching period.', draw: evPWMstage,
          deep: { title: 'PWM and the six switches', frames: [{ title: 'The numbers, from your pedal', text: 'Every value here follows the slider on the first stage.', draw: dutyNumbers }, ...frames(EV, 1), ...frames(EV, 0)] } },
        { id: 'gate', short: 'Gate driver', dir: 'down', level: 'module', where: ['Drive unit', 'Power module', 'Gate driver → SiC die'], title: 'The gate driver switches the SiC MOSFET', text: 'A logic-level signal cannot switch a power transistor on its own. The gate driver charges the transistor’s gate quickly; once the gate voltage passes the threshold, current flows.', draw: gateDrive,
          deep: { title: 'Safe, fast switching', frames: [{ title: 'Dead time', text: 'The two switches of one leg must never conduct together, so the controller leaves a short gap with both off.', draw: deadTime }, ...frames(EV, 4)] } },
        { id: 'sic', short: 'SiC transistor', dir: 'bottom', level: 'trench', where: ['Power module', 'SiC die', 'Trench MOSFET cell'], title: 'Electrons through the SiC transistor', text: 'With the gate on, electrons flow down a channel along the trench wall and through the drift layer to the drain — hundreds of amperes, shared by many cells in parallel.', draw: s => trench2d(s, true),
          deep: { title: 'Inside the trench MOSFET', frames: [...frames(EV, 3), ...frames(EV, 2)] } },
        { id: 'currents', short: 'Phase currents', dir: 'up', level: 'drive', input: 'pedal', where: ['Power module', 'Busbars', 'Motor windings'], title: 'Back up: currents make a rotating field', text: 'Switching all three legs in turn makes three sine-shaped currents in the motor windings; together they make a magnetic field that rotates and drags the rotor along.', draw: evCurrents },
        { id: 'wheels', short: 'Wheels', dir: 'output', level: 'vehicle', input: 'pedal', where: ['Drive unit', 'Gearbox', 'Wheels'], title: 'Torque turns the wheels', text: 'The rotor’s torque goes through the gearbox to the wheels. Press harder and the whole chain — duty cycles, currents, torque — rises with it.', draw: evWheels }
      ]
    },

    robotics: {
      input: 'a target angle for the elbow', output: 'the arm moves there and holds',
      stages: [
        { id: 'target', short: 'Target', dir: 'input', level: 'arm', input: 'target', where: ['Robot arm', 'Main controller'], title: 'You choose where the arm should go', text: 'Set a target angle for the elbow. The rest of the journey uses your number.', draw: rbTarget },
        { id: 'plan', short: 'Motion plan', dir: 'down', level: 'arm', input: 'target', where: ['Main controller', 'Robot network', 'Elbow driver'], title: 'A smooth path to the target', text: 'The main controller plans a smooth path and streams set-points to the elbow’s driver board.', draw: rbPlan, deep: { title: 'Loops inside loops', frames: frames(RB, 0) } },
        { id: 'encoder', short: 'Encoder', dir: 'down', level: 'actuator', where: ['Joint actuator', 'Encoder'], title: 'The encoder says where the joint is', text: 'The encoder turns the joint angle into a count — a binary number the MCU can use.', draw: rbEncoder, deep: { title: 'How an encoder counts', frames: frames(RB, 1) } },
        { id: 'mcu', short: 'MCU math', dir: 'down', level: 'mcu', where: ['Driver board', 'MCU', 'CPU core'], title: 'The MCU computes the correction', text: 'Error = target − measured. The PID law turns that error into a current command.', draw: rbMCU,
          deep: { title: 'The subtraction and the PID law', frames: [{ title: 'Subtracting in binary', text: 'The CPU subtracts by adding the two’s complement: flip every bit and add one. The adder is the same kind of circuit as in the AI chip.', draw: binSub, where: ['MCU', 'CPU core', 'Adder'] }, ...frames(RB, 2)] } },
        { id: 'pwm', short: 'PWM timer', dir: 'down', level: 'mcu', where: ['MCU', 'PWM timer'], title: 'A timer makes the switching signal', text: 'The current command becomes a compare value. A counter runs continuously; the output stays high while the counter is below the compare value — that is the duty cycle.', draw: pwmTimer },
        { id: 'bridge', short: 'Power transistor', dir: 'bottom', level: 'driver', where: ['Driver board', 'Half-bridge', 'Power transistor'], title: 'Electrons through the power transistor', text: 'The gate driver turns the timer signal into gate voltage; the power transistor’s channel opens and current flows into the motor coil.', draw: rbBridge,
          deep: { title: 'Bridge, switching and logic', frames: [...frames(RB, 3), { title: 'Dead time', text: 'As in any half-bridge, the two switches of a leg are never on together.', draw: deadTime }, ...frames(RB, 4)] } },
        { id: 'motion', short: 'Motion', dir: 'up', level: 'actuator', where: ['Motor', 'Gear reducer', 'Elbow'], title: 'Back up: current becomes motion', text: 'Coil current makes torque, the gear reducer multiplies it, the elbow turns. The encoder reports the new angle and the loop repeats until the error is gone.', draw: rbMotion },
        { id: 'done', short: 'At target', dir: 'output', level: 'arm', where: ['Robot arm'], title: 'The arm holds the target', text: 'Measured equals target; the loop keeps running to hold the arm there. Change the target on the first stage and run the journey again.', draw: rbDone }
      ]
    },

    aerospace: {
      input: 'a “capture image” command from the ground', output: 'the image, back on the ground — correct or not',
      stages: [
        { id: 'uplink', short: 'Command', dir: 'input', level: 'satellite', where: ['Ground station', 'Radio link', 'Satellite'], title: 'A command arrives from the ground', text: 'A ground station sends a command by radio. To the satellite it is just a pattern of bits.', draw: satUplink, deep: { title: 'The radiation the satellite lives in', frames: frames(SA, 0) } },
        { id: 'radio', short: 'Radio', dir: 'down', level: 'avionics', where: ['Satellite', 'Avionics box', 'Processor board'], title: 'Radio to processor', text: 'The radio turns the wave back into bits and passes them to the processor, which triggers the camera.', draw: satRadio },
        { id: 'store', short: 'Store + ECC', dir: 'down', level: 'procdie', where: ['Processor board', 'Processor die', 'SRAM'], title: 'Pixels are stored with check bits', text: `Follow one pixel: ${PIXEL}. Before it is written, extra parity bits are computed from its data bits so an error can be found later.`, draw: satStore },
        { id: 'strike', short: 'Particle strike', dir: 'bottom', level: 'sram', where: ['Processor die', 'SRAM', 'One cell', 'Storage node'], title: 'A particle flips one bit', text: 'A heavy ion passes through the memory. The charge it frees is collected at one cell’s storage node and flips the bit.', draw: satStrike,
          deep: { title: 'How the bit flips', frames: [...frames(SA, 1), { title: 'Six transistors, two states', text: 'An SRAM cell is two cross-coupled inverters plus two access transistors. Which pull-up and pull-down are on decides the stored value; the strike swaps them.', draw: sram6T, where: ['SRAM', 'One cell'] }, ...frames(SA, 2)] } },
        { id: 'edac', short: 'Error correction', dir: 'up', level: 'procdie', input: 'edac', where: ['Processor die', 'Memory controller (EDAC)'], title: 'Back up: the check bits find the error', text: 'When the word is read, the parity checks are recomputed. Together they spell out the position of the wrong bit, which is flipped back. Try turning EDAC off.', draw: satEDAC,
          deep: { title: 'More protection', frames: [...frames(SA, 3), ...frames(SA, 4)] } },
        { id: 'downlink', short: 'Image down', dir: 'output', level: 'satellite', input: 'edac', where: ['Satellite', 'Radio link', 'Ground station'], title: 'The image reaches the ground', text: 'With correction on, the pixel arrives as it was captured. With it off, the single flipped bit becomes a wrong pixel.', draw: satDownlink }
      ]
    }
  };

  // one-line "in numbers" notes for the AI stages (shown in the system view's text panel)
  (function () {
    const nib = b => b.match(/.{4}/g).join(' ');
    const FS = fp16(SUM);
    const NUM = {
      server: 'One GB200 compute tray: 2 Grace CPUs + 4 Blackwell GPUs.',
      layers: 'Attention = softmax(Q·Kᵀ / √d) · V — almost all of it multiply-and-add.',
      cell: `FP16 = 1 sign + 5 exponent + 10 fraction bits: ${W} → ${FW.bits[0]} · ${FW.bits.slice(1, 6)} · ${FW.bits.slice(6)} = ${FW.hex}.`,
      sense: 'Before: bitline = VDD/2 + δ, reference = VDD/2. After: bitline → VDD (a 1), reference → 0.',
      tsv: `The 16 bits on their way down: ${nib(FW.bits)}.`,
      interposer: '1,024 data bits per stack in HBM3 and HBM3E; 2,048 in HBM4.',
      phy: `Bits are caught on both edges of the strobe (double data rate). Register: ${nib(FW.bits)} = ${FW.hex} = ${W}.`,
      tensor: 'Volta V100 tensor core: D = A × B + C on 4 × 4 tiles — 64 multiply-adds every clock.',
      transistors: 'A CMOS NAND gate is 4 transistors; an inverter is 2.',
      compute: `Exponents: ${FX.bits.slice(1, 6)} + ${FW.bits.slice(1, 6)} = ${FX.E + FW.E}, minus the bias 15 = ${FX.E + FW.E - 15}. Fractions: 1.01₂ × 1.1₂ = 1.111₂ (${(1 + FX.m / 1024) * (1 + FW.m / 1024)}), × 2^(${FX.E + FW.E - 15} − 15) = ${W * X}. Plus ${C0} = ${SUM}.`,
      writeback: `Our result on its way: ${SUM} = ${FS.hex}.`,
      store: `${SUM} → ${nib(FS.bits)} = ${FS.hex}: a charged cell for each 1.`,
      next: 'Softmax: pᵢ = e^zᵢ / Σ e^zⱼ, so all the probabilities add up to 1.',
      tiles: 'Volta V100: 80 SMs working side by side',
      warp: 'per SM: 8 tensor cores, 256 KB of registers, 128 KB of L1 / shared memory',
      cube: 'one tensor core: 64 multiply-adds per clock (4 × 4 × 4)',
      multiply: '1.01₂ × 1.1₂ = 1.111₂ — the fractions of 1.25 × 0.75',
      adder: '1 + 1 + 0 = 10₂ → sum 0, carry 1',
      and6: 'AND = NAND (2 p + 2 n) + inverter (1 p + 1 n) = 6 transistors',
      scale: '64 × 8 × 80 = 40,960 multiply-adds per clock in one V100'
    };
    window.JOURNEYS.ai.stages.forEach(s => { if (NUM[s.id]) s.num = NUM[s.id]; });
  })();

  // expose the computed values for tests
  window.JourneyCheck = { FW, FX, FP, SUM, ripple: ripple(FX.E, FW.E, 5), CODE, BAD, SYN, FIXED, pixelBad: pixelFrom(BAD), counts };
})();
