// "Follow one calculation" for the Electric vehicle, Robot and Satellite stacks.
// Waveforms are simulated live (PWM comparator, RL current, PID loop, encoder);
// curves marked "illustrative" show shape only.
(function () {
  'use strict';
  const KIT = window.ComputeKit;
  if (!KIT) return;
  const { K, el, tx, arrow, dot, at, ease, clamp, fetScene, inverterScene } = KIT;
  const STEPS = window.COMPUTE_STEPS;

  /* ---------- helpers ---------- */
  // axes box; returns mappers from data to svg
  function plot(s, x, y, w, h, o) {
    o = o || {};
    el('rect', { x, y, width: w, height: h, fill: K.paper }, s);
    if (o.zero != null) el('line', { x1: x, y1: y + h * o.zero, x2: x + w, y2: y + h * o.zero, stroke: K.line, 'stroke-dasharray': '4 4' }, s);
    if (o.xl) tx(s, x + w, y + h + 16, o.xl, { anchor: 'end', size: 11, fill: K.soft });
    if (o.yl) tx(s, x + 4, y - 6, o.yl, { size: 11, fill: K.soft });
    if (o.title) tx(s, x, y - 6, o.title, { size: 12, fill: K.mid, weight: 600 });
    const X = u => x + u * w, Y = (v, lo, hi) => y + h - ((v - lo) / (hi - lo)) * h;
    return { X, Y, x, y, w, h };
  }
  const pl = (s, col, w, dash) => el('polyline', { fill: 'none', stroke: col, 'stroke-width': w || 2, 'stroke-dasharray': dash || 'none', 'stroke-linejoin': 'round' }, s);
  const pts = (n, fx, fy) => { const a = []; for (let i = 0; i <= n; i++) { const u = i / n; a.push(`${fx(u).toFixed(1)},${fy(u).toFixed(1)}`); } return a.join(' '); };
  const rect = (s, x, y, w, h, o) => el('rect', Object.assign({ x, y, width: w, height: h, rx: 4, fill: '#fff', stroke: K.ink, 'stroke-width': 1.4 }, o || {}), s);
  const line = (s, x1, y1, x2, y2, col, w) => el('line', { x1, y1, x2, y2, stroke: col || K.ink, 'stroke-width': w || 1.5 }, s);
  // MOSFET switch symbol as a small box that lights up
  function sw(s, x, y, label) {
    const r = rect(s, x - 16, y - 14, 32, 28, { rx: 3 });
    if (label) tx(s, x + 22, y + 4, label, { size: 10.5, fill: K.soft });
    return r;
  }
  const on = (r, v) => { r.setAttribute('fill', v ? '#fde6e7' : '#fff'); r.setAttribute('stroke', v ? K.red : K.ink); };
  function chain(s, names, y, notes) {
    const n = names.length, w = Math.min(112, (700 - (n - 1) * 14) / n);
    return names.map((nm, i) => {
      const x = 30 + i * (w + 14);
      const b = rect(s, x, y, w, 46);
      tx(s, x + w / 2, y + 28, nm, { anchor: 'middle', size: n > 5 ? 10.5 : 12, weight: 600 });
      if (i < n - 1) arrow(s, x + w + 1, y + 23, x + w + 13, y + 23, K.mid, 1.3);
      if (notes && notes[i]) tx(s, x + w / 2, y + 64, notes[i], { anchor: 'middle', size: 11, fill: K.soft });
      return b;
    });
  }
  function cycleChain(boxes, t, dt) { const j = Math.floor(t / (dt || 0.7)) % boxes.length; boxes.forEach((b, i) => on(b, i === j)); }

  /* ---------- simulations ---------- */
  // three-phase PWM: sine reference vs triangle carrier, current through an R-L load
  const PWM = (() => {
    const N = 2400, m = 0.8, fc = 15;                  // carrier periods per output period
    const tri = u => { const p = (u * fc) % 1; return p < 0.5 ? -1 + 4 * p : 3 - 4 * p; };
    const ref = u => m * Math.sin(2 * Math.PI * u);
    const v = [], ia = [];
    let i = 0;
    const L = 0.035, R = 1, dt = 1 / N;
    for (let k = 0; k < 3 * N; k++) {                  // run three periods, keep the last
      const u = (k % N) / N;
      const vv = ref(u) > tri(u) ? 1 : -1;
      i += dt * (vv - R * i) / L;
      if (k >= 2 * N) { v.push(vv); ia.push(i); }
    }
    return { N, tri, ref, v, ia };
  })();

  // joint under PID control: J θ'' + b θ' = τ,  τ = Kp e + Ki ∫e − Kd θ'
  function pidSim(Kp, Ki, Kd, T) {
    const J = 1, b = 0.5, dt = 0.005, n = Math.round(T / dt);
    let th = 0, w = 0, ie = 0;
    const out = [];
    for (let k = 0; k <= n; k++) {
      const e = 1 - th;
      ie += e * dt;
      const P = Kp * e, I = Ki * ie, D = -Kd * w;
      const tau = P + I + D;
      out.push({ t: k * dt, th, P, I, D });
      w += dt * (tau - b * w) / J;
      th += dt * w;
    }
    return out;
  }
  const PID = pidSim(6, 2, 3, 8), PID_LO = pidSim(1.5, 0.3, 0.5, 8), PID_HI = pidSim(30, 5, 1, 8);

  // half-bridge into a coil: duty d, high side → V, low side → 0
  const HB = (() => {
    const d = 0.6, cycles = 6, N = 1200, L = 0.06, R = 1;
    const sw = [], cur = [];
    let i = 0.55;
    for (let k = 0; k < N; k++) {
      const p = (k / N * cycles) % 1, hi = p < d;
      i += (1 / N) * ((hi ? 1 : 0) - R * i) / L;
      sw.push(hi); cur.push(i);
    }
    return { d, cycles, N, sw, cur };
  })();

  /* =========================== ELECTRIC VEHICLE =========================== */
  STEPS.automotive = [
    {
      name: 'DC becomes three-phase AC', where: 'Traction inverter', level: 'drive',
      frames: [
        {
          title: 'Six switches, three phases',
          text: 'The battery gives a fixed DC voltage. The inverter has three legs, one per motor phase; each leg is two switches in series. Turning the top or bottom switch on connects that phase to + or − of the battery.',
          draw(s) {
            line(s, 90, 70, 560, 70, K.red, 2.2); line(s, 90, 330, 560, 330, K.ink, 2.2);
            tx(s, 70, 74, '+', { anchor: 'end', size: 16, fill: K.red, weight: 700 }); tx(s, 70, 334, '−', { anchor: 'end', size: 16, weight: 700 });
            rect(s, 40, 150, 50, 100); tx(s, 65, 205, 'battery', { anchor: 'middle', size: 11 }); line(s, 65, 150, 65, 70); line(s, 65, 250, 65, 330);
            const legs = [200, 330, 460].map((x, i) => {
              line(s, x, 70, x, 330);
              const top = sw(s, x, 135), bot = sw(s, x, 265);
              el('path', { d: `M${x},200 H${x + 40} V${360 + i * 12} H${600 + i * 14} V${150 + i * 50} H${628 + Math.abs(i - 1) * 6}`, fill: 'none', stroke: K.mid, 'stroke-width': 1.3 }, s);
              tx(s, x - 26, 205, 'ABC'[i], { anchor: 'end', serif: true, weight: 700, size: 15 });
              return { top, bot };
            });
            el('circle', { cx: 680, cy: 200, r: 52, fill: '#fff', stroke: K.ink, 'stroke-width': 1.4 }, s);
            tx(s, 680, 205, 'motor', { anchor: 'middle', size: 12 });
            // six-step pattern: + phase on top, − phase on bottom
            const seq = [[1, -1, 0], [1, 0, -1], [0, 1, -1], [-1, 1, 0], [-1, 0, 1], [0, -1, 1]];
            const lab = tx(s, 330, 30, '', { anchor: 'middle', mono: true, size: 13 });
            return t => {
              const k = Math.floor(t / 0.9) % 6, st = seq[k];
              legs.forEach((g, i) => { on(g.top, st[i] === 1); on(g.bot, st[i] === -1); });
              lab.textContent = st.map((v, i) => `${'ABC'[i]}:${v > 0 ? '+' : v < 0 ? '−' : 'off'}`).join('   ');
            };
          }
        },
        {
          title: 'Switching in turn makes a rotating field',
          text: 'Step through the pattern fast enough and the three phase currents become three sine waves, each a third of a cycle apart. Together they make the magnetic field that turns the rotor.',
          draw(s) {
            const P = plot(s, 70, 60, 620, 240, { zero: 0.5, xl: 'time →', title: 'phase currents' });
            const cols = [K.red, K.teal, K.slate];
            cols.forEach((c, k) => { pl(s, c, 2).setAttribute('points', pts(200, P.X, u => P.Y(Math.sin(2 * Math.PI * (u * 2 - k / 3)), -1.2, 1.2))); tx(s, 700, 80 + k * 18, 'ABC'[k], { size: 12, fill: c, weight: 700 }); });
            const cur = line(s, 0, 60, 0, 300, K.ink, 1);
            const lab = tx(s, 380, 340, '', { anchor: 'middle', mono: true, size: 13 });
            return t => {
              const u = (t * 0.12) % 1; const x = P.X(u);
              cur.setAttribute('x1', x); cur.setAttribute('x2', x);
              lab.textContent = [0, 1, 2].map(k => { const v = Math.sin(2 * Math.PI * (u * 2 - k / 3)); return `${'ABC'[k]}: ${v >= 0 ? 'top on ' : 'bottom on'}`; }).join('   ');
            };
          }
        }
      ]
    },
    {
      name: 'PWM shapes the sine', where: 'Control board → gate drivers', level: 'drive',
      frames: [
        {
          title: 'Compare a sine with a fast triangle',
          text: 'The controller compares the sine it wants with a fast triangle wave. Where the sine is higher, the top switch is on; where it is lower, the bottom one is. The result is a train of pulses whose width follows the sine.',
          draw(s) {
            const P = plot(s, 70, 50, 620, 160, { zero: 0.5, title: 'reference (sine) and carrier (triangle)' });
            pl(s, K.soft, 1.2).setAttribute('points', pts(1200, P.X, u => P.Y(PWM.tri(u), -1.1, 1.1)));
            pl(s, K.red, 2.2).setAttribute('points', pts(300, P.X, u => P.Y(PWM.ref(u), -1.1, 1.1)));
            const Q = plot(s, 70, 250, 620, 100, { zero: 0.5, xl: 'time →', title: 'switch-leg output' });
            const out = pl(s, K.ink, 1.4);
            const curx = line(s, 0, 50, 0, 350, K.ink, 0.8);
            return t => {
              const k = clamp((t % 6) / 4, 0, 1), n = Math.max(2, Math.floor(PWM.N * k));
              const a = []; for (let i = 0; i < n; i += 2) a.push(`${Q.X(i / PWM.N).toFixed(1)},${Q.Y(PWM.v[i], -1.3, 1.3).toFixed(1)}`);
              out.setAttribute('points', a.join(' '));
              curx.setAttribute('x1', Q.X(k)); curx.setAttribute('x2', Q.X(k));
            };
          }
        },
        {
          title: 'The motor’s coils smooth the pulses',
          text: 'The motor winding is an inductor, so its current cannot jump. It averages the pulses and follows the sine, with a small ripple at the switching frequency. Switching faster makes the ripple smaller.',
          draw(s) {
            const Q = plot(s, 70, 50, 620, 110, { zero: 0.5, title: 'pulses (voltage)' });
            const a = []; for (let i = 0; i < PWM.N; i += 2) a.push(`${Q.X(i / PWM.N).toFixed(1)},${Q.Y(PWM.v[i], -1.3, 1.3).toFixed(1)}`);
            pl(s, K.soft, 1.2).setAttribute('points', a.join(' '));
            const mx = Math.max(...PWM.ia.map(Math.abs)) * 1.15;
            const P = plot(s, 70, 200, 620, 150, { zero: 0.5, xl: 'time →', title: 'phase current (simulated R–L load)' });
            const cur = pl(s, K.red, 2);
            return t => {
              const k = clamp((t % 6) / 4, 0, 1), n = Math.max(2, Math.floor(PWM.N * k));
              const b = []; for (let i = 0; i < n; i += 3) b.push(`${P.X(i / PWM.N).toFixed(1)},${P.Y(PWM.ia[i], -mx, mx).toFixed(1)}`);
              cur.setAttribute('points', b.join(' '));
            };
          }
        }
      ]
    },
    {
      name: 'Why silicon carbide', where: 'Power module material', level: 'module',
      frames: [
        {
          title: 'A wider bandgap',
          text: 'The bandgap is the energy an electron needs to break free. Silicon’s is about 1.1 eV; silicon carbide’s is about 3.3 eV. A wider gap means the material can hold a much stronger electric field before it breaks down — about ten times stronger for SiC.',
          draw(s) {
            const items = [['Si', 1.1, K.si], ['SiC', 3.3, K.red], ['GaN', 3.4, K.teal]];
            const bars = items.map(([n, v, c], i) => {
              const x = 150 + i * 170;
              tx(s, x + 40, 360, n, { anchor: 'middle', serif: true, weight: 700, size: 16 });
              const r = el('rect', { x, y: 330, width: 80, height: 0, fill: c }, s);
              const l = tx(s, x + 40, 320, `${v} eV`, { anchor: 'middle', mono: true, size: 13 });
              return { r, l, v };
            });
            line(s, 120, 330, 680, 330, K.ink, 1.2);
            tx(s, 120, 60, 'bandgap', { size: 12, fill: K.soft });
            return t => {
              const k = ease(clamp(t / 1.5, 0, 1));
              bars.forEach(b => { const h = b.v * 70 * k; b.r.setAttribute('y', 330 - h); b.r.setAttribute('height', h); b.l.setAttribute('y', 322 - h); });
            };
          }
        },
        {
          title: 'Thinner drift layer, lower resistance',
          text: 'To block the same voltage, a SiC device needs a much thinner (and more heavily doped) drift layer than silicon. Current then crosses less resistive material when the switch is on, so less energy is lost as heat. (Drawing not to scale.)',
          draw(s) {
            const col = (x, hDrift, name) => {
              tx(s, x + 70, 50, name, { anchor: 'middle', serif: true, weight: 700, size: 16 });
              rect(s, x, 70, 140, 24, { fill: '#c7c3ba', rx: 0 }); tx(s, x + 70, 87, 'source / channel', { anchor: 'middle', size: 10.5 });
              const d = rect(s, x, 94, 140, hDrift, { fill: '#c9d3dc', rx: 0 });
              tx(s, x + 70, 94 + hDrift / 2, 'drift layer', { anchor: 'middle', size: 11 });
              rect(s, x, 94 + hDrift, 140, 20, { fill: C.cu, rx: 0 }); tx(s, x + 70, 108 + hDrift, 'drain', { anchor: 'middle', size: 10.5, fill: '#fff' });
              return d;
            };
            const C = { cu: K.copper };
            col(140, 230, 'Silicon'); col(460, 60, 'Silicon carbide');
            tx(s, 380, 380, 'same blocking voltage', { anchor: 'middle', size: 12, fill: K.soft });
            const e1 = []; const e2 = [];
            for (let i = 0; i < 10; i++) { e1.push(dot(s, 4, K.blue)); e2.push(dot(s, 4, K.blue)); }
            return t => {
              e1.forEach((d, i) => { const u = (t * 0.25 + i / 10) % 1; at(d, 160 + (i % 5) * 25, 94 + u * 230); });
              e2.forEach((d, i) => { const u = (t * 0.25 + i / 10) % 1; at(d, 480 + (i % 5) * 25, 94 + u * 60); });
            };
          }
        }
      ]
    },
    {
      name: 'Electrons through a trench MOSFET', where: 'Inside one SiC cell', level: 'trench',
      frames: [
        { title: 'Off: the drift layer holds the voltage', text: 'With the gate at 0 V there is no channel. The drain sits at the full battery voltage; the electric field spreads across the drift layer (shaded), which is what blocks it.', draw(s) { return trench2d(s, false); } },
        { title: 'On: a channel along the trench wall', text: 'A positive gate voltage pulls electrons to the p-body next to the trench and forms a vertical channel. Electrons flow from the source, down the channel and through the drift layer to the drain.', draw(s) { return trench2d(s, true); } }
      ]
    },
    {
      name: 'Every switch costs a little energy', where: 'Switching loss', level: 'module',
      frames: [
        {
          title: 'Voltage and current overlap',
          text: 'A switch never turns on instantly. While the current rises and the voltage has not yet fallen, both are large at once, and their product is lost as heat. This happens at every switching event, thousands of times per second.',
          draw(s) { return lossPlot(s, 1); }
        },
        {
          title: 'Switching faster loses less',
          text: 'A faster transition shrinks the overlap. SiC devices can switch faster with lower switching losses than silicon, which is one reason they improve inverter efficiency. (Illustrative waveforms.)',
          draw(s) { return lossPlot(s, 2); }
        }
      ]
    }
  ];

  Object.assign(KIT, { plot, pl, pts, rect, line, sw, on, chain, cycleChain, PWM, pidSim, PID, HB });

  function trench2d(s, isOn) {
    const x0 = 200, w = 360;
    rect(s, x0, 50, w, 22, { fill: '#c7c3ba', rx: 0 }); tx(s, x0 + w / 2, 66, 'source metal', { anchor: 'middle', size: 11 });
    [-1, 1].forEach(sd => {
      const xs = sd < 0 ? x0 : x0 + w / 2 + 30;
      rect(s, xs, 72, w / 2 - 30, 70, { fill: '#e6d9bd', rx: 0 });
      rect(s, sd < 0 ? x0 + w / 2 - 110 : x0 + w / 2 + 30, 72, 80, 22, { fill: '#a9c4d8', rx: 0 });
    });
    tx(s, x0 + 40, 120, 'p-body', { size: 11, fill: K.mid });
    tx(s, x0 + w / 2 - 70, 87, 'n+', { anchor: 'middle', size: 11 });
    rect(s, x0, 142, w, 190, { fill: '#d6dee6', rx: 0 }); tx(s, x0 + w - 10, 320, 'n− drift layer', { anchor: 'end', size: 11, fill: K.mid });
    rect(s, x0, 332, w, 30, { fill: K.copper, rx: 0 }); tx(s, x0 + w / 2, 352, 'drain (+V)', { anchor: 'middle', size: 11, fill: '#fff' });
    rect(s, x0 + w / 2 - 30, 72, 60, 150, { fill: '#f6f5f0', rx: 0 });
    const g = rect(s, x0 + w / 2 - 20, 76, 40, 140, { fill: isOn ? '#4a2c31' : K.slate, rx: 0 });
    tx(s, x0 + w / 2, 150, 'gate', { anchor: 'middle', size: 11, fill: '#fff' });
    void g;
    tx(s, x0 + w + 20, 110, isOn ? 'gate: +V' : 'gate: 0 V', { size: 13, fill: isOn ? K.red : K.ink, weight: 600 });
    if (!isOn) {
      const dep = el('rect', { x: x0, y: 142, width: w, height: 0, fill: K.red, opacity: 0.12 }, s);
      tx(s, x0 + w + 20, 220, 'field spread across', { size: 12, fill: K.mid }); tx(s, x0 + w + 20, 236, 'the drift layer', { size: 12, fill: K.mid });
      return t => dep.setAttribute('height', 175 * ease(clamp(t / 1.2, 0, 1)));
    }
    [-1, 1].forEach(sd => el('rect', { x: sd < 0 ? x0 + w / 2 - 36 : x0 + w / 2 + 30, y: 94, width: 6, height: 48, fill: '#8fb5d0' }, s));
    tx(s, x0 + w + 20, 140, 'channel along the wall', { size: 12, fill: K.blue });
    const es = []; for (let i = 0; i < 24; i++) es.push(dot(s, 3.6, K.blue));
    return t => es.forEach((d, i) => {
      const sd = i % 2 ? -1 : 1, r = ((i * 37) % 100) / 100, p = (t * 0.25 + i / 24) % 1;
      const cx = x0 + w / 2;
      let x, y;
      if (p < 0.15) { x = cx + sd * (110 - p / 0.15 * 77); y = 84; }
      else if (p < 0.4) { x = cx + sd * 33; y = 84 + (p - 0.15) / 0.25 * 58; }
      else { const k = (p - 0.4) / 0.6; x = cx + sd * (33 + k * (20 + r * 120)); y = 142 + k * 186; }
      at(d, x, y);
    });
  }

  function lossPlot(s, mode) {
    const draw = (x, y, w, h, tr, name) => {
      const P = plot(s, x, y, w, h, { xl: 'time →', title: name });
      const t0 = 0.25, t1 = t0 + tr;
      const I = u => 0.75 * clamp((u - t0) / (tr * 0.5), 0, 1);
      const V = u => 1 - clamp((u - t0 - tr * 0.5) / (tr * 0.5), 0, 1);
      pl(s, K.ink, 2).setAttribute('points', pts(300, P.X, u => P.Y(V(u), -0.05, 1.15)));
      pl(s, K.teal, 2).setAttribute('points', pts(300, P.X, u => P.Y(I(u), -0.05, 1.15)));
      const area = []; for (let i = 0; i <= 200; i++) { const u = t0 + (i / 200) * tr; area.push(`${P.X(u).toFixed(1)},${P.Y(V(u) * I(u), -0.05, 1.15).toFixed(1)}`); }
      const poly = el('polygon', { points: `${P.X(t0)},${P.Y(0, -0.05, 1.15)} ${area.join(' ')} ${P.X(t1)},${P.Y(0, -0.05, 1.15)}`, fill: K.red, opacity: 0 }, s);
      tx(s, x + w - 4, y + 16, 'voltage', { anchor: 'end', size: 11 });
      tx(s, x + w - 4, y + 32, 'current', { anchor: 'end', size: 11, fill: K.teal });
      tx(s, x + w - 4, y + 48, 'loss = V × I', { anchor: 'end', size: 11, fill: K.red });
      return poly;
    };
    const polys = mode === 1 ? [draw(90, 60, 580, 280, 0.4, 'turn-on')] : [draw(60, 70, 310, 250, 0.5, 'slower switch'), draw(410, 70, 310, 250, 0.16, 'faster switch')];
    return t => polys.forEach(p => p.setAttribute('opacity', 0.55 * ease(clamp((t - 0.6) / 1, 0, 1))));
  }

  /* =========================== ROBOT =========================== */
  STEPS.robotics = [
    {
      name: 'The control loop', where: 'Robot → every joint', level: 'arm',
      frames: [
        {
          title: 'Measure, compare, correct — again and again',
          text: 'The controller sends each joint a target angle. The joint measures where it actually is, computes the error, and changes the motor current to shrink it. The loop runs thousands of times per second.',
          draw(s) {
            const B = [['target', 40], ['compare', 170], ['controller (MCU)', 290], ['driver + motor', 450], ['joint angle', 600]];
            const boxes = B.map(([n, x], i) => { const w = i === 2 || i === 3 ? 130 : 100; const b = rect(s, x, 140, w, 56); tx(s, x + w / 2, 173, n, { anchor: 'middle', size: 12.5, weight: 600 }); return { b, x, w }; });
            for (let i = 0; i < 4; i++) arrow(s, boxes[i].x + boxes[i].w + 2, 168, boxes[i + 1].x - 2, 168, K.mid, 1.4);
            el('path', { d: 'M650,196 V280 H220 V198', fill: 'none', stroke: K.mid, 'stroke-width': 1.4 }, s);
            arrow(s, 220, 210, 220, 198, K.mid, 1.4);
            const enc = rect(s, 380, 258, 110, 44); tx(s, 435, 285, 'encoder', { anchor: 'middle', size: 12.5, weight: 600 });
            tx(s, 220, 128, 'error = target − angle', { anchor: 'middle', mono: true, size: 12, fill: K.red });
            const p = dot(s, 6, K.red);
            const path = [[90, 168], [650, 168], [650, 280], [220, 280], [220, 168]];
            const seg = u => { const n = path.length - 1, q = u * n, j = Math.min(n - 1, Math.floor(q)), f = q - j; return [path[j][0] + (path[j + 1][0] - path[j][0]) * f, path[j][1] + (path[j + 1][1] - path[j][1]) * f]; };
            return t => { const [x, y] = seg((t * 0.25) % 1); at(p, x, y); void enc; };
          }
        },
        {
          title: 'Loops inside loops',
          text: 'Motor control is split into layers: an outer position loop, a speed loop inside it, and a fast current (torque) loop innermost — the inner loops run fastest.',
          draw(s) {
            const ring = (x, y, w, h, n, col) => { el('rect', { x, y, width: w, height: h, rx: 10, fill: 'none', stroke: col, 'stroke-width': 2 }, s); tx(s, x + 14, y + 24, n, { size: 13, weight: 600, fill: col }); };
            ring(80, 50, 600, 310, 'position loop', K.slate);
            ring(150, 100, 460, 220, 'speed loop', K.teal);
            const inner = el('rect', { x: 220, y: 150, width: 320, height: 130, rx: 10, fill: '#fde6e7', stroke: K.red, 'stroke-width': 2 }, s);
            tx(s, 234, 174, 'current (torque) loop', { size: 13, weight: 600, fill: K.red });
            tx(s, 380, 230, 'fastest', { anchor: 'middle', size: 13, fill: K.mid });
            const d = [dot(s, 5, K.slate), dot(s, 5, K.teal), dot(s, 5, K.red)];
            const orbit = (c, x, y, w, h, sp, t) => { const u = (t * sp) % 1, P = 2 * (w + h), q = u * P; let px, py; if (q < w) { px = x + q; py = y; } else if (q < w + h) { px = x + w; py = y + q - w; } else if (q < 2 * w + h) { px = x + w - (q - w - h); py = y + h; } else { px = x; py = y + h - (q - 2 * w - h); } at(c, px, py); };
            return t => { orbit(d[0], 80, 50, 600, 310, 0.06, t); orbit(d[1], 150, 100, 460, 220, 0.15, t); orbit(d[2], 220, 150, 320, 130, 0.45, t); void inner; };
          }
        }
      ]
    },
    {
      name: 'The encoder counts the angle', where: 'Joint actuator', level: 'actuator',
      frames: [
        {
          title: 'Two signals, a quarter step apart',
          text: 'A patterned disk on the shaft passes two sensors. Each produces a square wave; because they are offset by a quarter step, the order in which they change tells the direction, and counting the edges gives the angle.',
          draw(s) {
            const cx = 150, cy = 200, R = 110, N = 12;
            el('circle', { cx, cy, r: R, fill: '#fff', stroke: K.ink }, s);
            const slots = [];
            for (let i = 0; i < N; i++) slots.push(el('path', { d: '', fill: K.slate }, s));
            el('circle', { cx, cy, r: 50, fill: '#fff', stroke: K.ink }, s);
            const sA = el('circle', { cx: cx + 80, cy: cy - 6, r: 7, fill: K.red }, s), sB = el('circle', { cx: cx + 78, cy: cy + 18, r: 7, fill: K.teal }, s);
            tx(s, cx, cy + 4, 'shaft', { anchor: 'middle', size: 11, fill: K.soft });
            const PA = plot(s, 320, 70, 400, 80, { title: 'A' }), PB = plot(s, 320, 190, 400, 80, { title: 'B' });
            const la = pl(s, K.red, 2), lb = pl(s, K.teal, 2);
            const cnt = tx(s, 320, 320, '', { mono: true, size: 15 });
            const ang = tx(s, 320, 346, '', { mono: true, size: 13, fill: K.mid });
            const sig = (th, ph) => Math.sin(N * th + ph) > 0 ? 1 : 0;
            return t => {
              const th = t * 0.5;
              slots.forEach((p, i) => { const a0 = th + i * 2 * Math.PI / N, a1 = a0 + Math.PI / N; const r1 = 62, r2 = 104; p.setAttribute('d', `M${cx + r1 * Math.cos(a0)},${cy + r1 * Math.sin(a0)} L${cx + r2 * Math.cos(a0)},${cy + r2 * Math.sin(a0)} A${r2},${r2} 0 0 1 ${cx + r2 * Math.cos(a1)},${cy + r2 * Math.sin(a1)} L${cx + r1 * Math.cos(a1)},${cy + r1 * Math.sin(a1)} Z`); });
              const A = [], B = [];
              for (let i = 0; i <= 200; i++) { const tt = th - (1 - i / 200) * 1.2; A.push(`${PA.X(i / 200).toFixed(1)},${PA.Y(sig(tt, 0), -0.2, 1.2).toFixed(1)}`); B.push(`${PB.X(i / 200).toFixed(1)},${PB.Y(sig(tt, -Math.PI / 2), -0.2, 1.2).toFixed(1)}`); }
              la.setAttribute('points', A.join(' ')); lb.setAttribute('points', B.join(' '));
              sA.setAttribute('opacity', sig(th, 0) ? 1 : 0.25); sB.setAttribute('opacity', sig(th, -Math.PI / 2) ? 1 : 0.25);
              const counts = Math.floor(th * N * 4 / (2 * Math.PI));
              cnt.textContent = `edges counted: ${counts}`;
              ang.textContent = `angle = ${counts} × 360° / ${N * 4} = ${(counts * 360 / (N * 4)).toFixed(1)}°`;
            };
          }
        }
      ]
    },
    {
      name: 'The MCU computes the correction', where: 'Microcontroller CPU core', level: 'mcu',
      frames: [
        {
          title: 'P, I and D',
          text: 'A common control law is PID: push in proportion to the error (P), add up the error that persists (I), and damp the motion (D). The MCU evaluates this every cycle; here a simulated joint steps from 0 to 1.',
          draw(s) {
            tx(s, 70, 60, 'torque = Kp·e + Ki·∫e dt − Kd·ω', { mono: true, size: 14 });
            const P = plot(s, 70, 90, 400, 250, { xl: 'time →', title: 'joint angle' });
            pl(s, K.soft, 1.4, '5 4').setAttribute('points', `${P.X(0)},${P.Y(1, -0.1, 1.4)} ${P.X(1)},${P.Y(1, -0.1, 1.4)}`);
            tx(s, P.X(1) - 4, P.Y(1, -0.1, 1.4) - 6, 'target', { anchor: 'end', size: 11, fill: K.soft });
            const curve = pl(s, K.red, 2.2);
            const bars = ['P', 'I', 'D'].map((n, i) => { tx(s, 520, 140 + i * 60, n, { serif: true, weight: 700, size: 16 }); const r = el('rect', { x: 600, y: 124 + i * 60, width: 0, height: 22, fill: [K.red, K.teal, K.slate][i] }, s); el('line', { x1: 600, y1: 118 + i * 60, x2: 600, y2: 152 + i * 60, stroke: K.ink }, s); const v = tx(s, 545, 140 + i * 60, '', { mono: true, size: 12 }); return { r, v }; });
            return t => {
              const k = clamp((t % 8) / 6, 0, 1), n = Math.floor(k * (PID.length - 1));
              curve.setAttribute('points', PID.slice(0, n + 1).filter((_, i) => i % 4 === 0).map(p => `${P.X(p.t / 8).toFixed(1)},${P.Y(p.th, -0.1, 1.4).toFixed(1)}`).join(' '));
              const p = PID[n];
              [p.P, p.I, p.D].forEach((v, i) => { const w = v * 14; bars[i].r.setAttribute('x', w < 0 ? 600 + w : 600); bars[i].r.setAttribute('width', Math.abs(w)); bars[i].v.textContent = v.toFixed(2); });
            };
          }
        },
        {
          title: 'Tuning: too soft, too stiff, about right',
          text: 'The same loop with different gains, simulated: low gains respond slowly, high gains overshoot and ring, balanced gains settle quickly. Joint controllers are tuned to sit near the balanced case.',
          draw(s) {
            const P = plot(s, 70, 60, 620, 290, { xl: 'time →', title: 'joint angle' });
            pl(s, K.soft, 1.2, '5 4').setAttribute('points', `${P.X(0)},${P.Y(1, -0.1, 1.8)} ${P.X(1)},${P.Y(1, -0.1, 1.8)}`);
            const sets = [[PID_LO, K.si, 'low gains'], [PID_HI, K.slate, 'high gains'], [PID, K.red, 'balanced']];
            const ls = sets.map(([d, c, n], i) => { tx(s, 560, 90 + i * 20, n, { size: 12, fill: c, weight: 600 }); return { d, l: pl(s, c, 2) }; });
            return t => {
              const k = clamp((t % 8) / 5, 0, 1);
              ls.forEach(({ d, l }) => { const n = Math.floor(k * (d.length - 1)); l.setAttribute('points', d.slice(0, n + 1).filter((_, i) => i % 4 === 0).map(p => `${P.X(p.t / 8).toFixed(1)},${P.Y(p.th, -0.1, 1.8).toFixed(1)}`).join(' ')); });
            };
          }
        }
      ]
    },
    {
      name: 'The bridge drives the coil', where: 'Motor-driver board', level: 'driver',
      frames: [
        {
          title: 'High side on: current rises. Low side on: it coasts',
          text: 'One leg of the bridge connects the coil either to the supply or to ground. While the top transistor is on, current builds up; while the bottom one is on, the coil keeps it flowing and it slowly decays. The fraction of time on top (the duty cycle) sets the average current.',
          draw(s) {
            line(s, 120, 50, 120, 330); line(s, 90, 50, 150, 50, K.red, 2.5); line(s, 90, 330, 150, 330, K.ink, 2.5);
            tx(s, 120, 42, 'supply', { anchor: 'middle', size: 11, fill: K.red }); tx(s, 120, 350, 'ground', { anchor: 'middle', size: 11 });
            const top = sw(s, 120, 120, 'high side'), bot = sw(s, 120, 260, 'low side');
            line(s, 120, 190, 210, 190);
            el('path', { d: 'M210,190 c10,-18 20,-18 30,0 c10,-18 20,-18 30,0 c10,-18 20,-18 30,0', fill: 'none', stroke: K.ink, 'stroke-width': 1.6 }, s);
            tx(s, 255, 222, 'motor coil', { anchor: 'middle', size: 11, fill: K.mid });
            const P = plot(s, 360, 70, 360, 110, { title: 'gate signals' }), Q = plot(s, 360, 230, 360, 110, { xl: 'time →', title: 'coil current (simulated)' });
            const gs = pl(s, K.red, 1.6), ic = pl(s, K.teal, 2.2), cur = line(s, 0, 70, 0, 340, K.ink, 0.8);
            const mx = Math.max(...HB.cur) * 1.1, mn = Math.min(...HB.cur) * 0.9;
            return t => {
              const k = (t * 0.15) % 1, n = Math.max(2, Math.floor(k * HB.N));
              const a = [], b = [];
              for (let i = 0; i < n; i += 2) { a.push(`${P.X(i / HB.N).toFixed(1)},${P.Y(HB.sw[i] ? 1 : 0, -0.2, 1.2).toFixed(1)}`); b.push(`${Q.X(i / HB.N).toFixed(1)},${Q.Y(HB.cur[i], mn, mx).toFixed(1)}`); }
              gs.setAttribute('points', a.join(' ')); ic.setAttribute('points', b.join(' '));
              cur.setAttribute('x1', P.X(k)); cur.setAttribute('x2', P.X(k));
              const hi = HB.sw[n - 1]; on(top, hi); on(bot, !hi);
            };
          }
        },
        {
          title: 'Three legs, six transistors',
          text: 'A three-phase motor needs three such legs — the six power transistors on the driver board. The MCU’s PWM timers drive all six through the gate driver, with each phase shifted by a third of a turn.',
          draw(s) {
            line(s, 140, 60, 530, 60, K.red, 2.2); line(s, 140, 330, 530, 330, K.ink, 2.2);
            const legs = [220, 350, 480].map((x, i) => { line(s, x, 60, x, 330); const tp = sw(s, x, 125), bt = sw(s, x, 265); el('path', { d: `M${x},195 H${x + 34} V${350 + i * 12} H${590 + i * 12} V${165 + i * 30} H${627 + Math.abs(i - 1) * 4}`, fill: 'none', stroke: K.mid, 'stroke-width': 1.2 }, s); tx(s, x - 24, 200, 'UVW'[i], { anchor: 'end', serif: true, weight: 700, size: 14 }); return { tp, bt }; });
            el('circle', { cx: 670, cy: 195, r: 45, fill: '#fff', stroke: K.ink }, s); tx(s, 670, 200, 'motor', { anchor: 'middle', size: 12 });
            rect(s, 30, 170, 80, 50); tx(s, 70, 199, 'MCU PWM', { anchor: 'middle', size: 11, weight: 600 });
            arrow(s, 110, 195, 196, 195, K.mid, 1.2);
            return t => legs.forEach((g, i) => { const v = Math.sin(t * 2 - i * 2 * Math.PI / 3) > 0; on(g.tp, v); on(g.bt, !v); });
          }
        }
      ]
    },
    {
      name: 'Electrons switch a transistor', where: 'MCU logic transistor', level: 'logic',
      frames: [
        { title: 'Gate off: no channel', text: 'Inside the MCU, every bit of the control law is computed by transistors like this one. With no gate voltage there is no path between source and drain.', draw(s) { return fetScene(s, false); } },
        { title: 'Gate on: electrons flow', text: 'A positive gate voltage forms a channel of electrons under the gate, and they flow from source to drain.', draw(s) { return fetScene(s, true); } },
        { title: 'Two transistors make an inverter', text: 'An n-type and a p-type transistor together make an inverter — the simplest logic gate. Gates build the adders and multipliers that evaluate the PID law.', draw(s) { return inverterScene(s); } },
        {
          title: 'From transistors back to the joint',
          text: 'Logic transistors compute the correction and time the PWM; the gate driver turns those signals into gate voltages for the power transistors; they push current through the coils, and the joint moves.',
          draw(s) { const b = chain(s, ['logic transistors', 'CPU + PWM timer', 'gate driver', 'power transistors', 'motor current', 'joint torque'], 170, ['Step 5', 'Step 3', '', 'Step 4', '', 'Step 1']); return t => cycleChain(b, t); }
        }
      ]
    }
  ];

  /* =========================== SATELLITE =========================== */
  STEPS.aerospace = [
    {
      name: 'Radiation in space', where: 'Around the satellite', level: 'satellite',
      frames: [
        {
          title: 'Three sources of energetic particles',
          text: 'Near Earth, electronics meet particles trapped in Earth’s magnetic field (the Van Allen belts), a low but steady flux of very energetic galactic cosmic rays from outside the solar system, and bursts of protons and heavier ions from the Sun.',
          draw(s) {
            const cx = 330, cy = 210;
            [140, 95].forEach((r, i) => el('ellipse', { cx, cy, rx: r, ry: r * 0.62, fill: 'none', stroke: i ? K.teal : K.red, 'stroke-width': 14, opacity: 0.18 }, s));
            el('circle', { cx, cy, r: 48, fill: '#3d7fa6' }, s); tx(s, cx, cy + 4, 'Earth', { anchor: 'middle', size: 12, fill: '#fff', weight: 600 });
            tx(s, cx, cy - 150, 'trapped belts', { anchor: 'middle', size: 12, fill: K.mid });
            el('ellipse', { cx, cy, rx: 190, ry: 70, fill: 'none', stroke: K.ink, 'stroke-dasharray': '4 4' }, s);
            const sat = el('rect', { width: 14, height: 10, fill: K.gold, stroke: K.ink }, s);
            el('circle', { cx: 700, cy: 80, r: 26, fill: K.gold }, s); tx(s, 700, 124, 'Sun', { anchor: 'middle', size: 12 });
            tx(s, 70, 70, 'galactic cosmic rays', { size: 12, fill: K.mid });
            const gcr = []; for (let i = 0; i < 6; i++) gcr.push(dot(s, 3, K.slate));
            const spe = []; for (let i = 0; i < 10; i++) spe.push(dot(s, 3, K.red));
            tx(s, 600, 170, 'solar particle events', { size: 12, fill: K.red });
            return t => {
              const a = t * 0.5; sat.setAttribute('x', cx + 190 * Math.cos(a) - 7); sat.setAttribute('y', cy + 70 * Math.sin(a) - 5);
              gcr.forEach((d, i) => { const u = (t * 0.2 + i / 6) % 1; at(d, 40 + i * 30 + u * 300, 40 + u * 330); });
              spe.forEach((d, i) => { const u = (t * 0.35 + i / 10) % 1; at(d, 690 - u * 330 + (i % 3) * 8, 90 + u * 110 + (i % 4) * 6); });
            };
          }
        }
      ]
    },
    {
      name: 'A particle leaves a trail of charge', where: 'Silicon under the storage node', level: 'sram',
      frames: [
        { title: 'The track: electron–hole pairs', text: 'A heavy ion crossing the silicon loses energy by freeing electrons, leaving a dense column of electron–hole pairs along its path.', draw(s) { return strike2d(s, 0); } },
        { title: 'Collected charge, a current pulse', text: 'Near a reverse-biased junction — such as the drain of an off transistor — the electric field separates the pairs. Electrons are swept into the drain, producing a short current pulse on that node. (Illustrative pulse shape.)', draw(s) { return strike2d(s, 1); } }
      ]
    },
    {
      name: 'A bit flips', where: 'One SRAM cell', level: 'sram',
      frames: [
        { title: 'An SRAM cell holds a bit in a loop', text: 'An SRAM cell is two inverters feeding each other. If Q is 1, the second inverter drives Q̄ to 0, which holds Q at 1 — the bit keeps itself.', draw(s) { return sramScene(s, false); } },
        { title: 'The pulse pushes it over', text: 'If the strike pulls Q down far enough, the second inverter switches, Q̄ rises, and the loop now holds the opposite value. This lasting but reversible change is a single event upset. (Illustrative waveforms.)', draw(s) { return sramScene(s, true); } }
      ]
    },
    {
      name: 'Catching the error', where: 'Processor die', level: 'procdie',
      frames: [
        {
          title: 'Triple modular redundancy',
          text: 'Keep three copies and let a voter output whatever at least two agree on. A single upset in one copy is outvoted.',
          draw(s) {
            const regs = [0, 1, 2].map(i => { const r = rect(s, 120, 80 + i * 90, 160, 56); tx(s, 100, 113 + i * 90, `copy ${i + 1}`, { anchor: 'end', size: 12, fill: K.mid }); const v = tx(s, 200, 116 + i * 90, '1', { anchor: 'middle', mono: true, size: 22, weight: 700 }); arrow(s, 282, 108 + i * 90, 420, 200, K.mid, 1.2); return { r, v }; });
            const vt = rect(s, 420, 160, 120, 80); tx(s, 480, 196, 'majority', { anchor: 'middle', size: 13, weight: 600 }); tx(s, 480, 214, 'voter', { anchor: 'middle', size: 13, weight: 600 });
            arrow(s, 540, 200, 640, 200, K.mid, 1.5); const out = tx(s, 660, 207, '1', { mono: true, size: 24, weight: 700 });
            const ion = dot(s, 6, K.red);
            return t => {
              const k = t % 6, hit = k > 1.6 && k < 5;
              at(ion, k < 1.6 ? 40 + k / 1.6 * 160 : -99, k < 1.6 ? 20 + k / 1.6 * 150 : -99);
              regs[1].v.textContent = hit ? '0' : '1'; on(regs[1].r, hit);
              regs[1].v.setAttribute('fill', hit ? K.red : K.ink);
              out.textContent = '1'; out.setAttribute('fill', K.ink); void vt;
            };
          }
        },
        {
          title: 'Scrubbing',
          text: 'Upsets can pile up, so stored data is read, checked, corrected and written back regularly — scrubbing — before a second upset can defeat the vote. Memory arrays use error-correcting codes (EDAC) the same way.',
          draw(s) {
            const b = chain(s, ['read', 'check', 'correct', 'write back'], 170, ['', 'vote or ECC', '', 'clean copy']);
            el('path', { d: 'M520,216 V290 H86 V216', fill: 'none', stroke: K.mid, 'stroke-width': 1.3, 'stroke-dasharray': '5 4' }, s);
            tx(s, 300, 310, 'repeated regularly', { anchor: 'middle', size: 12, fill: K.soft });
            return t => cycleChain(b, t, 0.9);
          }
        }
      ]
    },
    {
      name: 'Slow damage: total dose', where: 'Every transistor, over the mission', level: 'sram',
      frames: [
        {
          title: 'Charge trapped in the oxide',
          text: 'Radiation also creates electron–hole pairs inside the gate oxide. Some holes get trapped there and build up over the mission, adding a positive charge right above the channel.',
          draw(s) {
            const f = fetScene(s, false);
            const plus = []; for (let i = 0; i < 18; i++) plus.push(tx(s, 262 + (i % 9) * 28, 197 + Math.floor(i / 9) * 0, '+', { size: 12, fill: K.red, weight: 700 }));
            const yr = tx(s, 600, 120, '', { size: 13, mono: true });
            return t => { f(t); const k = clamp((t % 8) / 6, 0, 1); plus.forEach((p, i) => p.setAttribute('opacity', i / plus.length < k ? 1 : 0)); yr.textContent = `dose: ${Math.round(k * 100)}%`; };
          }
        },
        {
          title: 'The threshold voltage shifts',
          text: 'That trapped positive charge shifts an n-type transistor’s threshold voltage toward negative values: it starts to turn on earlier and leaks more when it should be off. First the parameters drift, eventually the circuit can fail. (Illustrative curves.)',
          draw(s) {
            const P = plot(s, 110, 60, 520, 280, { xl: 'gate voltage →', title: 'drain current (log scale)' });
            const curve = (vth) => u => { const vg = u * 1.2, lg = Math.max(-9.6, Math.min(-3, -9 + (vg - vth) * 18)); return P.Y(lg, -10, -2); };
            pl(s, K.ink, 2).setAttribute('points', pts(200, P.X, curve(0.45)));
            tx(s, 620, 110, 'before', { anchor: 'end', size: 12 });
            const after = pl(s, K.red, 2.2);
            const lab = tx(s, 620, 130, '', { anchor: 'end', size: 12, fill: K.red });
            return t => { const k = ease(clamp((t % 7) / 4, 0, 1)); after.setAttribute('points', pts(200, P.X, curve(0.45 - 0.2 * k))); lab.textContent = k > 0.05 ? 'after dose' : ''; };
          }
        }
      ]
    }
  ];

  function strike2d(s, phase) {
    el('rect', { x: 80, y: 120, width: 600, height: 250, fill: '#e9e4d6' }, s);
    tx(s, 670, 360, 'p-type silicon', { anchor: 'end', size: 12, fill: K.mid });
    el('rect', { x: 300, y: 120, width: 160, height: 50, rx: 10, fill: '#c9d9e4', stroke: K.blue }, s);
    tx(s, 470, 112, 'drain of an off transistor (storage node)', { size: 12 });
    el('rect', { x: 280, y: 120, width: 200, height: 90, rx: 20, fill: 'none', stroke: K.blue, 'stroke-dasharray': '5 4' }, s);
    tx(s, 490, 200, 'junction field', { size: 11, fill: K.blue });
    const A = [250, 60], B = [470, 390];
    const tr = el('line', { x1: A[0], y1: A[1], x2: A[0], y2: A[1], stroke: K.red, 'stroke-width': 3 }, s);
    const N = 26, el_ = [], ho = [];
    for (let i = 0; i < N; i++) { el_.push(dot(s, 3.5, K.blue)); ho.push(dot(s, 3.5, '#b5543c')); }
    let pulse = null, P = null;
    if (phase === 1) {
      P = { x: 560, y: 40, w: 150, h: 60 };
      el('rect', { x: P.x, y: P.y, width: P.w, height: P.h, fill: K.paper }, s);
      tx(s, P.x, P.y - 6, 'current pulse', { size: 11, fill: K.mid });
      pulse = pl(s, K.red, 2);
    }
    return t => {
      const k = (t % 5) / 5;
      const sweep = clamp(k / 0.15, 0, 1);
      tr.setAttribute('x2', A[0] + (B[0] - A[0]) * sweep); tr.setAttribute('y2', A[1] + (B[1] - A[1]) * sweep);
      for (let i = 0; i < N; i++) {
        const u = (i + 0.5) / N, x = A[0] + (B[0] - A[0]) * u, y = A[1] + (B[1] - A[1]) * u;
        const vis = u <= sweep && y > 120;
        if (!vis) { at(el_[i], -99, -99); at(ho[i], -99, -99); continue; }
        const age = phase === 1 ? clamp((k - 0.15) / 0.5, 0, 1) : 0;
        const near = y < 260;
        at(el_[i], x - 4 + (near ? (380 - x) * age : 0), y + (near ? (150 - y) * age : 0));
        at(ho[i], x + 4, y + (near ? 120 * age : 0));
      }
      if (pulse) {
        const a = []; for (let j = 0; j <= 60; j++) { const u = j / 60, tt = u * 1.0; const v = tt < 0.1 ? 0 : (Math.exp(-(tt - 0.1) / 0.18) - Math.exp(-(tt - 0.1) / 0.03)); if (u > clamp((k - 0.1) / 0.5, 0, 1)) break; a.push(`${(P.x + u * P.w).toFixed(1)},${(P.y + P.h - v * P.h * 1.2).toFixed(1)}`); }
        pulse.setAttribute('points', a.join(' '));
      }
    };
  }

  Object.assign(KIT, { trench2d, lossPlot, strike2d, sramScene: (s, k) => sramScene(s, k) });

  function sramScene(s, strike) {
    const inv = (x, y, flip) => {
      const d = flip ? `M${x + 60},${y - 26} L${x + 60},${y + 26} L${x + 14},${y} Z` : `M${x},${y - 26} L${x},${y + 26} L${x + 46},${y} Z`;
      el('path', { d, fill: '#fff', stroke: K.ink, 'stroke-width': 1.5 }, s);
      el('circle', { cx: flip ? x + 8 : x + 52, cy: y, r: 6, fill: '#fff', stroke: K.ink, 'stroke-width': 1.5 }, s);
    };
    inv(160, 120, false); inv(160, 250, true);
    el('path', { d: 'M218,120 H300 V250 H220', fill: 'none', stroke: K.ink, 'stroke-width': 1.5 }, s);
    el('path', { d: 'M162,250 H100 V120 H160', fill: 'none', stroke: K.ink, 'stroke-width': 1.5 }, s);
    const q = tx(s, 312, 190, '', { mono: true, size: 16, weight: 700 }), qb = tx(s, 56, 190, '', { mono: true, size: 16, weight: 700 });
    tx(s, 312, 170, 'Q', { serif: true, size: 15, weight: 700 }); tx(s, 56, 170, 'Q̄', { serif: true, size: 15, weight: 700 });
    const P = plot(s, 400, 70, 320, 240, { xl: 'time →', title: 'node voltages' });
    const lq = pl(s, K.red, 2.2), lqb = pl(s, K.ink, 1.8);
    tx(s, 726, 90, 'Q', { size: 12, fill: K.red, weight: 700 }); tx(s, 726, 300, 'Q̄', { size: 12, weight: 700 });
    const ion = dot(s, 6, K.red);
    const Qv = u => !strike || u < 0.35 ? 1 : u < 0.42 ? 1 - (u - 0.35) / 0.07 * 0.85 : u < 0.55 ? 0.15 - (u - 0.42) / 0.13 * 0.15 : 0;
    const QBv = u => !strike || u < 0.4 ? 0 : u < 0.55 ? (u - 0.4) / 0.15 : 1;
    return t => {
      const k = clamp((t % 7) / 5, 0, 1);
      lq.setAttribute('points', pts(120, u => P.X(u * k), u => P.Y(Qv(u * k), -0.1, 1.15)));
      lqb.setAttribute('points', pts(120, u => P.X(u * k), u => P.Y(QBv(u * k), -0.1, 1.15)));
      const qv = Qv(k), qbv = QBv(k);
      q.textContent = qv > 0.5 ? '1' : '0'; qb.textContent = qbv > 0.5 ? '1' : '0';
      q.setAttribute('fill', strike && k > 0.42 ? K.red : K.ink);
      if (strike && k > 0.2 && k < 0.36) { const f = (k - 0.2) / 0.16; at(ion, 380 - f * 70, 20 + f * 150); } else at(ion, -99, -99);
    };
  }
})();
