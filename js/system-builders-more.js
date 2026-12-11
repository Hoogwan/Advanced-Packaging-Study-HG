// 3D levels for the Electric vehicle, Robot and Satellite stacks.
// Same conventions as js/system-view.js: each builder returns
// { group, labels, pick, hbm, view, tick? }; one red-outlined part leads to the next level.
(function () {
  'use strict';
  const K = window.StackKit;
  if (!K || !window.THREE) return;
  const { C, mat, box, pipe, ball, target, level0, BUILD } = K;

  /* ---------- extra helpers ---------- */
  // cylinder along x, y or z
  function cyl(g, r, len, axis, color, x, y, z, o, seg) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg || 28), mat(color, o));
    if (axis === 'x') m.rotation.z = Math.PI / 2;
    if (axis === 'z') m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z); g.add(m); return m;
  }
  // a box stretched between two points (for links and beams)
  function beam(g, a, b, w, d, color, o) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, A.distanceTo(B), d), mat(color, o));
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    g.add(m); return m;
  }
  // arched bond wire
  function wire(g, a, b, h, color) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const M = A.clone().add(B).multiplyScalar(0.5); M.y += h;
    const curve = new THREE.QuadraticBezierCurve3(A, M, B);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.018, 6, false), mat(color || 0xc7c3ba, { metal: 0.5, rough: 0.35 }));
    g.add(m); return m;
  }
  function electrons(g, n, color) {
    const geo = new THREE.SphereGeometry(0.07, 12, 9);
    const m = new THREE.MeshStandardMaterial({ color: color || 0x2f8fd8, emissive: color ? 0x000000 : 0x1f6fb0, roughness: 0.3 });
    const out = [];
    for (let i = 0; i < n; i++) { const e = new THREE.Mesh(geo, m); e.userData.ph = Math.random(); e.userData.r = Math.random(); g.add(e); out.push(e); }
    return out;
  }
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ======================= ELECTRIC VEHICLE ======================= */
  BUILD.vehicle = function () {
    const L = level0(), g = L.group;
    box(g, 12, 0.06, 7, C.floor, 0, -0.03, 0);
    // wheels
    [[-1.45, -0.86], [-1.45, 0.86], [1.45, -0.86], [1.45, 0.86]].forEach(([x, z]) => {
      cyl(g, 0.38, 0.26, 'z', 0x22262b, x, 0.38, z, { rough: 0.9 });
      cyl(g, 0.2, 0.27, 'z', C.grey, x, 0.38, z, { metal: 0.4 });
    });
    box(g, 4.3, 0.12, 1.5, C.slate2, 0, 0.3, 0);                               // floor pan
    const pack = box(g, 2.5, 0.2, 1.4, 0x3d4652, -0.1, 0.42, 0);                // battery pack
    for (let i = 0; i < 6; i++) box(g, 0.36, 0.02, 1.3, 0x55606b, -1.15 + i * 0.42, 0.53, 0);
    // drive unit at the rear axle
    const du = new THREE.Group(); g.add(du);
    const mot = cyl(du, 0.22, 0.62, 'z', C.grey, 1.45, 0.42, 0, { metal: 0.35 });
    const inv = box(du, 0.5, 0.2, 0.46, C.slate, 1.45, 0.72, 0);
    box(du, 0.34, 0.3, 0.3, 0x7d8794, 1.45, 0.42, 0.42);
    // body shell (see-through)
    box(g, 4.4, 0.55, 1.78, 0x9aa3ab, 0, 0.82, 0, { opacity: 0.2 });
    box(g, 2.3, 0.5, 1.6, 0x9aa3ab, -0.2, 1.35, 0, { opacity: 0.2 });
    // cables pack → inverter
    pipe(g, 0.03, [1.15, 0.45, 0.2], [1.28, 0.7, 0.12], 0xd26a2a);
    pipe(g, 0.03, [1.15, 0.45, -0.2], [1.28, 0.7, -0.12], 0xd26a2a);
    L.pick.push(target(inv, du));
    mot.userData.root = du; mot.material = mot.material.clone(); L.pick.push(mot);
    L.labels = [
      { text: 'Drive unit', pos: [1.45, 0.85, 0], go: true },
      { text: 'Battery pack', pos: [-0.9, 0.53, 0.7], side: 'left' },
      { text: 'High-voltage cables', pos: [1.2, 0.58, 0.2] },
      { text: 'Wheels', pos: [-1.45, 0.75, 0.86], side: 'left' }
    ];
    void pack;
    L.view = { pos: [4.6, 3.3, 5.4], target: [0.1, 0.5, 0] };
    return L;
  };

  BUILD.drive = function () {
    const L = level0(), g = L.group;
    cyl(g, 1.05, 2.0, 'x', 0x8f9aa6, -0.6, 1.05, 0, { metal: 0.35, rough: 0.5 });   // motor
    cyl(g, 1.08, 0.16, 'x', 0x7d8794, -1.65, 1.05, 0, { metal: 0.35 });
    box(g, 1.1, 1.6, 1.7, 0x7d8794, 1.0, 0.9, 0, { metal: 0.3, rough: 0.5 });      // gearbox
    cyl(g, 0.22, 1.0, 'z', C.grey, 1.0, 0.9, 1.2, { metal: 0.5 });                // output shaft
    // inverter housing on top
    box(g, 3.2, 0.1, 2.2, C.steel, -0.2, 2.15, 0);
    [[-1.8, 0], [1.4, 0]].forEach(([x]) => box(g, 0.06, 0.7, 2.2, C.steel, x, 2.5, 0));
    box(g, 3.2, 0.7, 0.06, C.steel, -0.2, 2.5, -1.1);
    box(g, 3.3, 0.08, 2.3, C.steel, -0.2, 3.85, 0, { opacity: 0.25 });             // lifted lid
    // DC-link capacitor
    box(g, 2.6, 0.5, 0.55, 0x6c7988, -0.25, 2.45, -0.72);
    // three power modules
    let tgt = null;
    [-1.1, -0.2, 0.7].forEach((x, i) => {
      const m = box(g, 0.7, 0.16, 0.95, C.slate, x, 2.28, 0.2);
      box(g, 0.5, 0.04, 0.7, C.copper, x, 2.38, 0.2, { metal: 0.5 });
      // busbar to motor terminal
      box(g, 0.12, 0.04, 0.7, C.copper, x, 2.4, 0.95, { metal: 0.5 });
      pipe(g, 0.05, [x, 2.4, 1.3], [x * 0.6 - 0.3, 1.9, 1.05], C.copper, { metal: 0.5 });
      if (i === 1) tgt = m;
    });
    // control / gate-driver board above the modules
    box(g, 2.4, 0.04, 0.9, C.pcb, -0.2, 2.78, 0.35, { opacity: 0.55 });
    [-0.9, 0, 0.6].forEach(x => box(g, 0.22, 0.05, 0.22, 0x1d2228, x, 2.82, 0.5));
    // coolant
    pipe(g, 0.07, [-1.9, 2.25, 0.5], [-2.6, 2.25, 0.5], C.blue);
    pipe(g, 0.07, [-1.9, 2.25, -0.1], [-2.6, 2.25, -0.1], C.ret);
    L.pick.push(target(tgt));
    L.labels = [
      { text: 'Power module', pos: [-0.2, 2.42, 0.65], go: true },
      { text: 'DC-link capacitor', pos: [-1.4, 2.7, -0.72], side: 'left' },
      { text: 'Control & gate-driver board', pos: [0.6, 2.85, 0.6] },
      { text: 'Motor', pos: [-1.2, 0.2, 0.8], side: 'left' },
      { text: 'Gearbox', pos: [1.55, 0.9, 0.6] },
      { text: 'Coolant', pos: [-2.6, 2.25, 0.5], side: 'left' }
    ];
    L.view = { pos: [5.2, 6.4, 7.6], target: [-0.2, 1.8, 0] };
    return L;
  };

  BUILD.module = function () {
    const L = level0(), g = L.group;
    box(g, 6, 0.3, 4, C.copper, 0, 0.15, 0, { metal: 0.45, rough: 0.4 });         // baseplate
    for (let i = 0; i < 9; i++) box(g, 0.25, 0.5, 3.6, 0x9e6a3c, -2.6 + i * 0.65, -0.25, 0, { metal: 0.4 }); // pin-fin/cooler
    let tgt = null;
    [-1.9, 0, 1.9].forEach((x, k) => {
      box(g, 1.7, 0.12, 3.2, 0xe9e7e1, x, 0.36, 0);                               // ceramic
      box(g, 1.55, 0.05, 1.4, C.copper, x, 0.445, -0.75, { metal: 0.5 });          // top copper
      box(g, 1.55, 0.05, 1.3, C.copper, x, 0.445, 0.85, { metal: 0.5 });
      [[-0.4, -0.95], [0.4, -0.95], [-0.4, -0.45], [0.4, -0.45]].forEach(([dx, dz], j) => {
        const d = box(g, 0.5, 0.08, 0.38, C.slate, x + dx, 0.51, dz);
        box(g, 0.34, 0.01, 0.22, C.steel, x + dx, 0.555, dz);
        for (let w = 0; w < 3; w++) wire(g, [x + dx - 0.12 + w * 0.12, 0.56, dz + 0.1], [x + dx - 0.12 + w * 0.12, 0.47, 0.5], 0.35);
        if (k === 1 && j === 1) tgt = d;
      });
      // terminals
      box(g, 0.5, 1.0, 0.1, C.copper, x, 0.95, 1.55, { metal: 0.5 });
    });
    box(g, 6.1, 0.9, 4.1, 0xd6d3cc, 0, 0.75, 0, { opacity: 0.12 });              // housing
    L.pick.push(target(tgt));
    L.labels = [
      { text: 'SiC MOSFET die', pos: [0.4, 0.6, -0.95], go: true },
      { text: 'Bond wires', pos: [-2.3, 0.75, 0.2], side: 'left' },
      { text: 'Ceramic substrate (copper both sides)', pos: [1.9, 0.42, 1.55] },
      { text: 'Baseplate and cooler', pos: [2.9, 0.1, 1.8] },
      { text: 'Power terminals', pos: [1.9, 1.45, 1.55] }
    ];
    L.view = { pos: [5.6, 6.0, 7.4], target: [0, 0.3, 0] };
    return L;
  };

  BUILD.sicdie = function () {
    const L = level0(), g = L.group;
    box(g, 6, 0.06, 6, C.copper, 0, -0.03, 0, { metal: 0.5 });                     // drain (back side)
    box(g, 6, 0.4, 6, 0x3c4a44, 0, 0.2, 0, { rough: 0.5 });                        // SiC
    // source metal, with one corner cut away to show the cells
    box(g, 5.6, 0.1, 3.6, C.steel, 0, 0.45, -1.0, { metal: 0.35, rough: 0.45 });
    box(g, 2.6, 0.1, 2.0, C.steel, 1.5, 0.45, 1.8, { metal: 0.35, rough: 0.45 });
    // gate pad + runners
    box(g, 0.9, 0.12, 0.9, C.gold, 2.2, 0.46, -2.2, { metal: 0.4 });
    box(g, 5.6, 0.05, 0.1, C.gold, 0, 0.5, 0.86, { metal: 0.4 });
    // exposed cell stripes
    let tgt = null;
    for (let i = 0; i < 9; i++) {
      const s = box(g, 0.16, 0.14, 1.9, 0x5c6b78, -2.55 + i * 0.3, 0.47, 1.85);
      if (i === 4) tgt = s;
    }
    L.pick.push(target(tgt));
    L.labels = [
      { text: 'A row of cells', pos: [-1.35, 0.56, 2.8], go: true },
      { text: 'Source metal', pos: [-1.6, 0.52, -1.6], side: 'left' },
      { text: 'Gate pad', pos: [2.2, 0.55, -2.2] },
      { text: 'Gate runner', pos: [2.4, 0.55, 0.86] },
      { text: 'Drain (whole back side)', pos: [2.9, -0.03, 2.9] }
    ];
    L.view = { pos: [6.0, 7.2, 8.4], target: [0, 0, 0.4] };
    return L;
  };

  BUILD.trench = function () {
    const L = level0(), g = L.group;
    const D = 2.0;
    box(g, 4.4, 0.2, D, C.copper, 0, 0.1, 0, { metal: 0.5 });                     // drain metal
    box(g, 4.4, 0.35, D, 0x8f9aa6, 0, 0.375, 0);                                   // n+ substrate
    box(g, 4.4, 1.65, D, 0xc9d3dc, 0, 1.375, 0);                                   // n- drift
    [-1, 1].forEach(s => {
      box(g, 1.9, 0.6, D, 0xd9cfb8, s * 1.25, 2.5, 0);                             // p-body
      box(g, 0.9, 0.25, D, 0xa9c4d8, s * 0.75, 2.925, 0);                          // n+ source
      box(g, 0.9, 0.25, D, 0xb99f7c, s * 1.75, 2.925, 0);                          // p+ contact
    });
    box(g, 0.6, 1.65, D, 0xf2f0ea, 0, 2.225, 0);                                   // trench oxide
    const gate = box(g, 0.42, 1.5, D + 0.03, C.slate, 0, 2.2, 0, { rough: 0.4 });  // trench gate
    box(g, 0.7, 0.14, D, 0xf2f0ea, 0, 3.12, 0);                                    // oxide cap
    box(g, 4.4, 0.25, D, C.steel, 0, 3.32, 0, { metal: 0.35 });                    // source metal
    const es = electrons(g, 40);
    L.tick = t => {
      const on = K.gate();
      gate.material.emissive.setRGB(on ? 0.25 : 0, on ? 0.02 : 0, on ? 0.03 : 0);
      es.forEach((e, i) => {
        const s = i % 2 ? -1 : 1, u = e.userData;
        const z = D / 2 + 0.06;
        if (!on) { e.position.set(s * (0.5 + u.r * 0.5) + Math.sin(t * 2 + i) * 0.02, 2.9 + Math.cos(t * 2.3 + i) * 0.04, z); return; }
        const p = (u.ph + t * 0.18) % 1;
        let x, y;
        if (p < 0.15) { x = s * lerp(0.75 + u.r * 0.2, 0.34, p / 0.15); y = 2.9; }
        else if (p < 0.45) { x = s * 0.34; y = lerp(2.9, 2.1, (p - 0.15) / 0.3); }
        else { const k = (p - 0.45) / 0.55; x = s * lerp(0.34, 0.4 + u.r * 1.5, k); y = lerp(2.1, 0.45, k); }
        e.position.set(x, y, z);
      });
    };
    L.labels = [
      { text: 'Trench gate', pos: [0, 2.0, D / 2 + 0.02], side: 'left' },
      { text: 'Channel (along the trench wall)', pos: [0.34, 2.45, D / 2] },
      { text: 'n+ source', pos: [-0.75, 2.95, D / 2], side: 'left' },
      { text: 'p-body', pos: [-1.6, 2.45, D / 2], side: 'left' },
      { text: 'Drift layer (holds the voltage)', pos: [1.4, 1.2, D / 2] },
      { text: 'Drain', pos: [1.6, 0.12, D / 2] }
    ];
    L.view = { pos: [3.8, 4.4, 9.8], target: [0, 1.75, 0] };
    return L;
  };

  /* ======================= ROBOT ======================= */
  BUILD.arm = function () {
    const L = level0(), g = L.group;
    box(g, 9, 0.06, 7, C.floor, 0, -0.03, 0);
    cyl(g, 0.7, 0.35, 'y', C.slate2, 0, 0.18, 0);                                 // base
    cyl(g, 0.5, 0.6, 'y', 0x9aa3ab, 0, 0.65, 0);
    cyl(g, 0.36, 0.8, 'z', C.slate, 0, 1.05, 0);                                    // shoulder
    const S = [0, 1.05, 0], E = [1.2, 2.45, 0], W = [2.75, 1.95, 0];
    beam(g, S, E, 0.42, 0.5, 0x9aa3ab);
    const el = cyl(g, 0.3, 0.72, 'z', C.slate, ...E);                                // elbow
    beam(g, E, W, 0.34, 0.42, 0x9aa3ab);
    cyl(g, 0.2, 0.5, 'x', C.slate, W[0] + 0.15, W[1], 0);                          // wrist
    box(g, 0.1, 0.4, 0.42, C.grey, W[0] + 0.45, W[1], 0, { metal: 0.4 });
    box(g, 0.32, 0.08, 0.08, C.grey, W[0] + 0.65, W[1] + 0.12, 0, { metal: 0.4 });
    box(g, 0.32, 0.08, 0.08, C.grey, W[0] + 0.65, W[1] - 0.12, 0, { metal: 0.4 });
    box(g, 0.9, 1.4, 0.7, 0x55606b, -2.6, 0.7, -1.4);                              // controller
    pipe(g, 0.04, [-2.15, 0.1, -1.4], [-0.5, 0.1, -0.2], 0x1d2228);
    L.pick.push(target(el));
    L.labels = [
      { text: 'Elbow joint', pos: [1.2, 2.45, 0.36], go: true },
      { text: 'Shoulder joint', pos: [0, 1.05, 0.4], side: 'left' },
      { text: 'Wrist and gripper', pos: [2.9, 2.2, 0], side: 'left' },
      { text: 'Links', pos: [0.6, 1.75, 0.25], side: 'left' },
      { text: 'Controller', pos: [-2.6, 1.4, -1.05], side: 'left' }
    ];
    L.view = { pos: [5.4, 4.2, 8.2], target: [0.9, 1.25, 0] };
    return L;
  };

  BUILD.actuator = function () {
    const L = level0(), g = L.group;
    const y = 1.2;
    cyl(g, 1.05, 0.2, 'x', C.grey, -3.0, y, 0, { metal: 0.45 });                   // output flange
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; cyl(g, 0.07, 0.22, 'x', 0x1d2228, -3.1, y + Math.cos(a) * 0.8, Math.sin(a) * 0.8); }
    cyl(g, 1.0, 0.5, 'x', 0x8f9aa6, -1.9, y, 0, { metal: 0.4 });                    // gear reducer
    cyl(g, 0.55, 0.52, 'x', 0x55606b, -1.9, y, 0, { metal: 0.4 });
    // motor: stator with coils, rotor with magnets
    cyl(g, 1.05, 0.8, 'x', 0x7d8794, -0.4, y, 0, { opacity: 0.35, metal: 0.3 });
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const c = box(g, 0.7, 0.22, 0.26, C.copper, -0.4, y + Math.cos(a) * 0.78, Math.sin(a) * 0.78, { metal: 0.5 }); c.rotation.x = -a; }
    cyl(g, 0.48, 0.75, 'x', 0x55606b, -0.4, y, 0, { metal: 0.4 });
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const m = box(g, 0.74, 0.08, 0.28, i % 2 ? 0xb5543c : 0x3d7fa6, -0.4, y + Math.cos(a) * 0.52, Math.sin(a) * 0.52); m.rotation.x = -a; }
    cyl(g, 0.08, 4.4, 'x', C.grey, -1.2, y, 0, { metal: 0.6 });                     // shaft
    // encoder: magnet + sensor
    cyl(g, 0.22, 0.12, 'x', 0xb5543c, 1.0, y, 0);
    // driver board (round PCB)
    const pcb = cyl(g, 0.95, 0.08, 'x', C.pcb, 1.7, y, 0);
    box(g, 0.06, 0.34, 0.34, 0x1d2228, 1.78, y + 0.2, 0.15);
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; box(g, 0.06, 0.16, 0.22, 0x1d2228, 1.78, y + Math.cos(a) * 0.62, Math.sin(a) * 0.62); }
    box(g, 0.05, 0.12, 0.12, 0x1d2228, 1.64, y, 0);                                 // encoder chip (facing the magnet)
    L.pick.push(target(pcb));
    L.labels = [
      { text: 'Driver board', pos: [1.75, y + 1.0, 0], go: true },
      { text: 'Encoder magnet', pos: [1.0, y - 0.3, 0.2] },
      { text: 'Motor: coils + magnets', pos: [-0.4, y + 1.15, 0] },
      { text: 'Gear reducer', pos: [-1.9, y - 1.0, 0.4], side: 'left' },
      { text: 'Output flange', pos: [-3.0, y + 1.1, 0], side: 'left' }
    ];
    L.view = { pos: [3.2, 3.6, 7.2], target: [-0.6, 1.1, 0] };
    return L;
  };

  BUILD.driver = function () {
    const L = level0(), g = L.group;
    cyl(g, 2.6, 0.12, 'y', C.pcb, 0, 0.06, 0, null, 48);
    const mcu = box(g, 0.9, 0.12, 0.9, 0x1d2228, -0.2, 0.18, -0.4);
    for (let i = 0; i < 6; i++) { box(g, 0.04, 0.03, 0.14, C.grey, -0.55 + i * 0.14, 0.13, 0.1, { metal: 0.6 }); box(g, 0.04, 0.03, 0.14, C.grey, -0.55 + i * 0.14, 0.13, -0.9, { metal: 0.6 }); }
    box(g, 0.55, 0.1, 0.55, 0x2b323b, 0.9, 0.17, -0.5);                            // gate driver
    // six power transistors (three half-bridges)
    [[-1.4, 0.9], [-0.4, 1.5], [0.8, 1.4]].forEach(([x, z]) => {
      box(g, 0.45, 0.1, 0.55, 0x22262b, x - 0.27, 0.17, z);
      box(g, 0.45, 0.1, 0.55, 0x22262b, x + 0.27, 0.17, z);
      box(g, 0.18, 0.05, 0.4, C.steel, x, 0.14, z - 0.55, { metal: 0.4 });         // shunt
    });
    [[1.6, 0.3], [1.7, -0.6], [-1.6, -0.6]].forEach(([x, z]) => cyl(g, 0.22, 0.5, 'y', 0x7d8794, x, 0.37, z, { metal: 0.3 }));
    box(g, 0.8, 0.3, 0.4, 0xd6d3cc, 0.1, 0.27, -1.8);                              // connector
    L.pick.push(target(mcu));
    L.labels = [
      { text: 'Microcontroller', pos: [-0.2, 0.26, -0.4], go: true },
      { text: 'Gate driver', pos: [0.9, 0.24, -0.5] },
      { text: 'Six power transistors', pos: [-1.67, 0.24, 0.9], side: 'left' },
      { text: 'Current-sense resistors', pos: [0.8, 0.18, 0.85] },
      { text: 'Capacitors', pos: [1.6, 0.62, 0.3] },
      { text: 'Connector', pos: [0.1, 0.42, -1.8], side: 'left' }
    ];
    L.view = { pos: [3.4, 5.2, 5.8], target: [0, 0, 0] };
    return L;
  };

  BUILD.mcu = function () {
    const L = level0(), g = L.group;
    box(g, 7, 0.3, 7, 0x3a3f47, 0, 0.15, 0, { rough: 0.5 });
    for (let i = 0; i < 16; i++) ['n', 's', 'e', 'w'].forEach(sd => {
      const p = -3.1 + i * 0.41;
      const [x, z] = sd === 'n' ? [p, -3.3] : sd === 's' ? [p, 3.3] : sd === 'e' ? [3.3, p] : [-3.3, p];
      box(g, 0.24, 0.04, 0.24, C.gold, x, 0.32, z, { metal: 0.45 });
    });
    const cpu = box(g, 2.0, 0.16, 2.0, C.teal, -1.6, 0.38, -1.5, { rough: 0.5 });
    box(g, 2.6, 0.12, 2.0, 0x8f9aa6, 1.25, 0.36, -1.5);                            // flash
    box(g, 2.0, 0.12, 1.4, 0xa7aeb5, -1.6, 0.36, 0.5);                             // SRAM
    box(g, 2.6, 0.12, 0.8, C.gold, 1.25, 0.36, 0.1, { metal: 0.3 });               // PWM timers
    box(g, 1.25, 0.12, 1.6, 0x6c7988, 0.6, 0.36, 1.7);                             // ADC
    box(g, 1.2, 0.12, 1.6, 0x55606b, 2.0, 0.36, 1.7);                              // comms
    box(g, 2.0, 0.12, 1.2, 0x55606b, -1.6, 0.36, 2.05);                            // clock/power
    L.pick.push(target(cpu));
    L.labels = [
      { text: 'CPU core', pos: [-1.6, 0.48, -1.5], go: true },
      { text: 'Flash (program)', pos: [1.25, 0.44, -1.5] },
      { text: 'SRAM', pos: [-2.4, 0.44, 0.5], side: 'left' },
      { text: 'PWM timers', pos: [2.5, 0.44, 0.1] },
      { text: 'ADCs', pos: [0.6, 0.44, 1.7], side: 'left' },
      { text: 'Comms', pos: [2.3, 0.44, 2.1] }
    ];
    L.view = { pos: [5.4, 8.4, 8.6], target: [0, 0, 0.3] };
    return L;
  };

  BUILD.logic = function () {
    const L = level0(), g = L.group;
    const D = 2.4;
    box(g, 5.6, 1.4, D, 0xd9cfb8, 0, -0.7, 0);                                      // p-type silicon
    [-1, 1].forEach(s => {
      box(g, 0.5, 1.0, D, 0xf2f0ea, s * 2.55, -0.5, 0);                            // isolation
      box(g, 1.5, 0.35, D + 0.02, 0xa9c4d8, s * 1.45, -0.17, 0);                   // n+ source/drain
      box(g, 0.45, 1.0, 0.5, C.copper, s * 1.5, 0.5, 0, { metal: 0.5 });           // contacts
      box(g, 0.14, 0.9, D - 0.4, 0xe9e7e1, s * 0.62, 0.45, 0, { opacity: 0.7 });   // spacers
    });
    box(g, 1.1, 0.06, D - 0.4, 0xf6f5f0, 0, 0.03, 0);                              // gate oxide
    const gate = box(g, 1.1, 0.8, D - 0.4, C.slate, 0, 0.46, 0, { rough: 0.4 });
    box(g, 4.6, 0.2, 0.5, C.copper, 0, 1.1, 0.6, { metal: 0.5 });
    box(g, 4.6, 0.2, 0.5, C.copper, 0, 1.1, -0.6, { metal: 0.5 });
    const es = electrons(g, 34);
    const z0 = D / 2 + 0.07;
    L.tick = t => {
      const on = K.gate();
      gate.material.emissive.setRGB(on ? 0.25 : 0, on ? 0.02 : 0, on ? 0.03 : 0);
      es.forEach((e, i) => {
        const u = e.userData;
        if (on) { const p = (u.ph + t * 0.22) % 1; e.position.set(-2.1 + p * 4.2, Math.abs(-2.1 + p * 4.2) < 0.7 ? -0.04 : -0.1 - u.r * 0.18, z0); }
        else { const s = i % 2 ? -1 : 1; e.position.set(s * (0.85 + u.r * 1.15) + Math.sin(t * 2 + i) * 0.02, -0.1 - u.r * 0.2, z0); }
      });
    };
    L.labels = [
      { text: 'Gate', pos: [0, 0.86, (D - 0.4) / 2] },
      { text: 'Gate oxide', pos: [0.55, 0.05, (D - 0.4) / 2] },
      { text: 'Source', pos: [-1.9, -0.2, D / 2], side: 'left' },
      { text: 'Drain', pos: [1.9, -0.2, D / 2] },
      { text: 'Contacts', pos: [-1.5, 1.0, 0.25], side: 'left' },
      { text: 'p-type silicon', pos: [2.2, -1.1, D / 2] }
    ];
    L.view = { pos: [3.4, 2.6, 8.8], target: [0, -0.25, 0] };
    return L;
  };

  /* ======================= SATELLITE ======================= */
  BUILD.satellite = function () {
    const L = level0(), g = L.group;
    box(g, 1.8, 1.8, 1.8, C.gold, 0, 1.6, 0, { metal: 0.55, rough: 0.35 });         // bus in MLI
    box(g, 1.7, 1.7, 0.04, 0xe9e7e1, 0, 1.6, -0.92);                               // radiator
    // open panel on the front with the avionics box visible
    box(g, 1.6, 1.6, 0.04, 0x3a3f47, 0, 1.6, 0.9);
    const av = box(g, 0.9, 0.55, 0.5, C.slate2, -0.2, 1.4, 0.98);
    box(g, 0.9, 0.05, 0.5, C.steel, -0.2, 1.7, 0.98);
    box(g, 0.5, 0.35, 0.4, 0x55606b, 0.5, 2.05, 0.95);
    // solar arrays
    [-1, 1].forEach(s => {
      pipe(g, 0.04, [s * 0.9, 1.6, 0], [s * 1.6, 1.6, 0], C.grey);
      for (let p = 0; p < 3; p++) {
        const x = s * (2.15 + p * 1.15);
        box(g, 1.1, 0.04, 1.6, 0x24364a, x, 1.6, 0, { metal: 0.3, rough: 0.35 });
        for (let r = 0; r < 4; r++) box(g, 1.08, 0.045, 0.012, 0x8f9aa6, x, 1.6, -0.6 + r * 0.4);
      }
    });
    // antenna dish
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.75, 28, 14, 0, Math.PI * 2, 0, 0.7), mat(0xf2f0ea, { rough: 0.5 }));
    dish.material.side = THREE.DoubleSide;
    dish.rotation.x = Math.PI; dish.position.set(0, 3.25, 0); g.add(dish);
    pipe(g, 0.04, [0, 2.5, 0], [0, 2.75, 0], C.grey);
    L.pick.push(target(av));
    L.labels = [
      { text: 'Avionics box', pos: [-0.2, 1.4, 1.25], go: true },
      { text: 'Solar array', pos: [-3.3, 1.65, 0.8], side: 'left' },
      { text: 'Antenna', pos: [0.75, 3.0, 0] },
      { text: 'Body in thermal insulation', pos: [0.9, 0.9, 0.9] },
      { text: 'Radiator', pos: [0.6, 2.3, -0.92] }
    ];
    L.view = { pos: [6.4, 5.6, 12.4], target: [0, 1.6, 0] };
    return L;
  };

  BUILD.avionics = function () {
    const L = level0(), g = L.group;
    box(g, 4.4, 0.12, 2.8, 0x7d8794, 0, 0.06, 0, { metal: 0.35 });                 // chassis floor
    box(g, 4.4, 1.9, 0.1, 0x7d8794, 0, 1.0, -1.4, { metal: 0.35 });                // backplane wall
    box(g, 0.1, 1.9, 2.8, 0x7d8794, -2.2, 1.0, 0, { metal: 0.35 });
    box(g, 0.1, 1.9, 2.8, 0x7d8794, 2.2, 1.0, 0, { metal: 0.35, opacity: 0.35 });
    const names = ['Power', 'Processor', 'Memory', 'I/O', 'I/O'];
    let tgt = null, firstBoard = null;
    names.forEach((n, i) => {
      const x = -1.6 + i * 0.8;
      const up = n === 'Processor' ? 0.75 : 0;
      const b = box(g, 0.06, 1.6, 2.4, C.pcb, x, 0.95 + up, -0.05);
      box(g, 0.14, 1.65, 0.1, 0xc7c3ba, x, 0.95 + up, 1.2, { metal: 0.3 });        // front panel
      for (let k = 0; k < 3; k++) box(g, 0.1, 0.35, 0.4, 0x1d2228, x + 0.07, 0.6 + up + k * 0.45, -0.4 + (k % 2) * 0.6);
      if (n === 'Processor') tgt = b;
      if (i === 0) firstBoard = b;
    });
    L.pick.push(target(tgt));
    L.labels = [
      { text: 'Processor board', pos: [-0.8, 2.6, 0.4], go: true },
      { text: 'Power board', pos: [-1.6, 1.8, 1.2], side: 'left' },
      { text: 'Memory board (EDAC)', pos: [0.0, 1.8, 1.2] },
      { text: 'I/O boards', pos: [1.2, 1.8, 1.2] },
      { text: 'Backplane', pos: [1.6, 1.6, -1.35] }
    ];
    void firstBoard;
    L.view = { pos: [4.6, 4.4, 6.6], target: [0, 1.0, 0] };
    return L;
  };

  BUILD.board = function () {
    const L = level0(), g = L.group;
    box(g, 6, 0.1, 4.2, C.pcb, 0, 0.05, 0);
    const pkg = box(g, 1.6, 0.25, 1.6, 0xd6d3cc, -1.3, 0.22, -0.3);                 // ceramic package
    box(g, 1.1, 0.05, 1.1, C.gold, -1.3, 0.37, -0.3, { metal: 0.5 });
    for (let i = 0; i < 4; i++) box(g, 0.7, 0.12, 1.0, 0x1d2228, 0.6 + (i % 2) * 0.9, 0.16, -0.9 + Math.floor(i / 2) * 1.3);
    box(g, 1.3, 0.14, 1.3, 0x2b323b, 2.3, 0.17, -0.2);                             // FPGA
    box(g, 0.3, 0.12, 0.2, C.steel, -0.2, 0.16, 1.2);
    box(g, 5.4, 0.35, 0.35, 0xc7c3ba, 0, 0.27, 1.85, { metal: 0.3 });               // connector
    L.pick.push(target(pkg));
    L.labels = [
      { text: 'Processor (ceramic package)', pos: [-1.3, 0.42, -0.3], go: true },
      { text: 'Memory chips', pos: [1.05, 0.25, 0.4] },
      { text: 'FPGA', pos: [2.3, 0.27, -0.2] },
      { text: 'Backplane connector', pos: [1.8, 0.45, 1.85] }
    ];
    L.view = { pos: [4.0, 5.2, 6.4], target: [0, 0, 0] };
    return L;
  };

  BUILD.procdie = function () {
    const L = level0(), g = L.group;
    box(g, 7, 0.3, 7, 0x3a3f47, 0, 0.15, 0, { rough: 0.5 });
    box(g, 2.6, 0.14, 2.4, C.teal, -1.7, 0.37, -1.8, { rough: 0.5 });              // core 1
    box(g, 2.6, 0.14, 2.4, C.teal, 1.5, 0.37, -1.8, { rough: 0.5 });               // core 2
    const sram = box(g, 5.8, 0.12, 2.0, 0xa7aeb5, -0.1, 0.36, 0.9);                // cache
    for (let i = 0; i < 12; i++) box(g, 0.02, 0.01, 1.8, 0x8f9aa6, -2.8 + i * 0.49, 0.425, 0.9);
    box(g, 3.0, 0.12, 0.9, C.gold, -1.5, 0.36, 2.6, { metal: 0.3 });               // memory controller
    box(g, 2.6, 0.12, 0.9, 0x55606b, 1.6, 0.36, 2.6);                              // I/O
    L.pick.push(target(sram));
    L.labels = [
      { text: 'SRAM cache', pos: [0.6, 0.45, 0.9], go: true },
      { text: 'Cores', pos: [-1.7, 0.47, -1.8], side: 'left' },
      { text: 'Memory controller with EDAC', pos: [-1.5, 0.45, 2.6] },
      { text: 'I/O', pos: [1.6, 0.45, 2.6] }
    ];
    L.view = { pos: [5.2, 9.4, 10.2], target: [0, 0, 0.5] };
    return L;
  };

  BUILD.sram = function () {
    const L = level0(), g = L.group;
    const D = 2.4;
    box(g, 6, 2.2, D, 0xd9cfb8, 0, -1.1, 0);                                        // p-type silicon
    box(g, 1.3, 0.4, D + 0.02, 0xa9c4d8, -0.9, -0.2, 0);                            // drain (storage node)
    box(g, 1.3, 0.4, D + 0.02, 0xa9c4d8, -2.5, -0.2, 0);
    box(g, 0.25, 0.08, D - 0.4, 0xf6f5f0, -1.7, 0.04, 0);
    box(g, 0.25, 0.6, D - 0.4, C.slate, -1.7, 0.38, 0);
    box(g, 1.3, 0.4, D + 0.02, 0xa9c4d8, 1.8, -0.2, 0);
    box(g, 0.4, 0.9, 0.4, C.copper, -0.9, 0.45, 0, { metal: 0.5 });
    box(g, 0.4, 0.9, 0.4, C.copper, 1.8, 0.45, 0, { metal: 0.5 });
    box(g, 3.6, 0.18, 0.4, C.copper, 0.45, 0.95, 0, { metal: 0.5 });
    // ion track (a long thin red rod) and the charge it frees
    const zf = D / 2 + 0.06;   // everything happens on the cut face so it stays visible
    const A = new THREE.Vector3(-3.0, 2.6, zf), B = new THREE.Vector3(0.6, -2.3, zf);
    const track = pipe(g, 0.035, [A.x, A.y, A.z], [B.x, B.y, B.z], C.red, { opacity: 0.85 });
    const ion = ball(g, 0.12, C.red, A.x, A.y, A.z);
    const elec = electrons(g, 36);
    const holes = electrons(g, 36, 0xb5543c);
    const node = new THREE.Vector3(-0.9, -0.2, zf);
    L.tick = t => {
      const T = 5, k = (t % T) / T;
      const sweep = Math.min(1, k / 0.18);
      ion.position.lerpVectors(A, B, sweep);
      ion.visible = k < 0.18;
      track.material.opacity = k < 0.6 ? 0.85 : Math.max(0, 0.85 * (1 - (k - 0.6) / 0.25));
      [elec, holes].forEach((arr, w) => arr.forEach((e, i) => {
        const along = (i + 0.5) / arr.length;
        const born = along <= sweep;
        const p = new THREE.Vector3().lerpVectors(A, B, along);
        e.visible = born && p.y < 0 && k < 0.9;
        if (!e.visible) return;
        const age = Math.max(0, k - 0.18) / 0.6;
        // electrons drift to the storage node (collected), holes drift down into the substrate
        const dest = w === 0 ? node : new THREE.Vector3(p.x, -2.1, p.z);
        const near = p.distanceTo(node) < 2.0;
        const f = w === 0 ? (near ? Math.min(1, age * 1.4) : Math.min(0.35, age * 0.4)) : Math.min(1, age);
        e.position.lerpVectors(p, dest, f).add(new THREE.Vector3((w ? 0.06 : -0.06), 0, 0));
      }));
      // storage node flips colour once enough charge arrives
      L.flip.material.color.setHex(k > 0.5 && k < 0.92 ? 0xb5543c : 0xa9c4d8);
    };
    L.flip = g.children[1];
    L.flip.material = L.flip.material.clone();
    L.labels = [
      { text: 'Ion track', pos: [-2.6, 2.05, zf], side: 'left' },
      { text: 'Storage node (drain)', pos: [-0.4, -0.05, zf] },
      { text: 'Holes drift into the substrate', pos: [0.5, -2.0, zf] },
      { text: 'Gate', pos: [-1.7, 0.7, 0], side: 'left' },
      { text: 'p-type silicon', pos: [2.4, -1.2, zf] }
    ];
    L.view = { pos: [2.2, 1.6, 10.2], target: [-0.6, -0.5, 0] };
    return L;
  };
})();
