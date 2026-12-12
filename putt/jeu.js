/* Putt Perché ! — parcours en relief, physique de la balle et règles de la salle.
   Le monde de chaque trou fait 100 × 160 unités vu du dessus (y vers le bas, départ en bas, trou en haut), avec une
   hauteur en plus (terrain) : la pente pousse la balle (GRAV × pente).
   La balle est simulée à 120 pas par seconde, de façon déterministe : un coup = (position, angle, force, phase des
   obstacles mobiles). Le téléphone qui tape calcule le résultat et l'inscrit ; les autres rejouent le même coup. */
(function (root) {
  const HZ = 120, DT = 1 / HZ;
  const W = 100, H = 160;
  const R = 1.5;            // rayon de la balle
  const CUP = 3.1;          // rayon du trou
  const SINK = 58;          // au-dessus de cette vitesse, la balle saute par-dessus le trou
  const VMAX = 170;         // vitesse d'un coup à pleine force
  const MAXN = 8;           // coups au plus par trou
  const MAXP = 8;           // joueurs dans la salle
  const MAXT = 25;          // une balle roule 25 s au plus
  const SURF = { green: { c: 22, k: 0.55 }, sand: { c: 120, k: 2.8 }, ice: { c: 2.6, k: 0.07 } };
  const COLS = [['#ff5d73', 'framboise'], ['#3fb5ff', 'azur'], ['#ffd23f', 'citron'], ['#7cf08b', 'menthe'], ['#b78cff', 'lilas'], ['#ff9a3c', 'mandarine'], ['#3fe3d6', 'lagon'], ['#ff8fd8', 'barbapapa']];
  const LEVELS = [null, { name: 'facile', na: 30, np: 5, ea: 0.13, ep: 0.24 }, { name: 'moyen', na: 60, np: 7, ea: 0.05, ep: 0.1 }, { name: 'costaud', na: 90, np: 9, ea: 0.01, ep: 0.02, fine: true }];
  const BOTNAMES = ['Robot Birdie', 'Robot Bogey', 'Robot Albatros'];

  function rng(seed) {
    let a = seed >>> 0 || 1;
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

  /* ---------- Les 9 trous (en relief) ----------
     floor : contours (leurs bords sont des bordures) ; blocks : obstacles en bois ; zones : sable, eau, glace ;
     terrain : niveaux { r, h } ou rampes { r, ramp: 'x' | 'y', h: [hauteur au bord gauche/haut, au bord droit/bas] }
     (le dernier qui contient le point gagne) ; bowls : cuvettes (d > 0) ou bosses (d < 0) qui s'ajoutent ;
     bumpers : champignons [x, y, r] ; mills : moulins ; sliders : blocs qui vont et viennent ; tunnels : a → b, direction d. */
  const HOLES = [
    { name: 'Le Tremplin', par: 2, tee: [50, 140], cup: [50, 34],
      floor: [rect(30, 18, 40, 134)],
      terrain: [{ r: [30, 18, 40, 52], h: 3 }, { r: [30, 70, 40, 30], ramp: 'y', h: [3, 0] }],
      bumpers: [[50, 54, 3]] },
    { name: 'La Cuvette', par: 2, tee: [50, 142], cup: [50, 44],
      floor: [[[34, 152], [66, 152], [86, 128], [86, 36], [68, 16], [32, 16], [14, 36], [14, 128]]],
      bowls: [{ c: [50, 44, 24], d: 2 }, { c: [50, 100, 13], d: -1.4 }],
      bumpers: [[28, 72, 3.5], [72, 72, 3.5]] },
    { name: 'Les Lacets', par: 3, tee: [30, 138], cup: [70, 32],
      floor: [rect(16, 16, 68, 136)],
      blocks: [rect(16, 108, 46, 4), rect(38, 62, 46, 4)],
      terrain: [{ r: [16, 110, 68, 42], h: 6 }, { r: [16, 64, 68, 46], ramp: 'x', h: [2, 6] }, { r: [16, 16, 68, 48], ramp: 'x', h: [4, 0] }] },
    { name: 'Le Pont', par: 3, tee: [30, 140], cup: [66, 32],
      floor: [[[14, 152], [86, 152], [86, 98], [56, 98], [56, 72], [86, 72], [86, 16], [14, 16], [14, 72], [44, 72], [44, 98], [14, 98]]],
      terrain: [{ r: [14, 16, 72, 56], h: 2.4 }, { r: [44, 72, 12, 26], ramp: 'y', h: [2.4, 0] }],
      zones: [{ t: 'sand', c: [70, 120, 8] }],
      mills: [{ c: [50, 50], L: 11, n: 2, w: 1.5 }] },
    { name: 'Le Lac', par: 3, tee: [40, 140], cup: [36, 32],
      floor: [rect(14, 16, 72, 136)],
      zones: [{ t: 'water', r: [14, 62, 46, 36] }, { t: 'water', r: [71, 62, 15, 36] }, { t: 'sand', c: [64, 36, 7] }],
      bowls: [{ c: [36, 32, 10], d: 0.8 }],
      bridges: [[60, 62, 11, 36]] },
    { name: 'Le Moulin Perché', par: 3, tee: [50, 140], cup: [50, 30],
      floor: [rect(20, 16, 60, 136)],
      blocks: [rect(20, 66, 23, 16), rect(57, 66, 23, 16)],
      terrain: [{ r: [20, 16, 60, 80], h: 2 }, { r: [20, 96, 60, 24], ramp: 'y', h: [2, 0] }],
      mills: [{ c: [50, 90], L: 14, n: 4, w: 1.6 }],
      bumpers: [[34, 44, 3.5], [66, 44, 3.5]] },
    { name: 'Les Terriers', par: 2, tee: [50, 142], cup: [62, 28],
      floor: [rect(16, 96, 68, 56), rect(24, 16, 52, 50)],
      blocks: [[[50, 100], [57, 114], [43, 114]]],
      terrain: [{ r: [24, 16, 52, 50], h: 6 }],
      bumpers: [[70, 113, 3]],
      tunnels: [{ a: [28, 104], b: [68, 58], d: [0, -1] }, { a: [73, 104], b: [30, 58], d: [0, -1] }] },
    { name: 'La Glissade', par: 3, tee: [50, 142], cup: [50, 28],
      floor: [rect(18, 16, 64, 136)],
      terrain: [{ r: [18, 120, 64, 32], h: 2 }, { r: [18, 104, 64, 16], ramp: 'y', h: [0, 2] }],
      zones: [{ t: 'ice', r: [18, 52, 64, 52] }],
      bumpers: [[36, 86, 3], [64, 86, 3], [50, 70, 3]],
      sliders: [{ r: [38, 40.5, 24, 5], a: [20, 0], T: 3.6 }] },
    { name: 'Le Grand Huit', par: 4, tee: [24, 140], cup: [72, 30],
      floor: [rect(12, 16, 76, 136)],
      blocks: [rect(12, 104, 52, 4), rect(36, 58, 52, 4)],
      terrain: [{ r: [12, 60, 76, 46], h: 2.5 }, { r: [64, 96, 24, 20], ramp: 'y', h: [2.5, 0] }, { r: [12, 16, 76, 44], h: 5 }, { r: [12, 52, 24, 20], ramp: 'y', h: [5, 2.5] }],
      zones: [{ t: 'water', r: [30, 120, 18, 16] }],
      bowls: [{ c: [72, 30, 12], d: 1 }],
      mills: [{ c: [50, 82], L: 12, n: 3, w: -1.4 }],
      bumpers: [[46, 34, 3.5]] }
  ];
  // la hauteur du sol et sa pente (dh/dx, dh/dy)
  const GRAV = 600;
  function terrainAt(h, x, y) {
    let v = 0, gx = 0, gy = 0;
    const T = h.terrain;
    if (T) for (let i = T.length - 1; i >= 0; i--) {
      const t = T[i], r = t.r;
      if (x < r[0] || x > r[0] + r[2] || y < r[1] || y > r[1] + r[3]) continue;
      if (t.ramp === 'x') { const k = (x - r[0]) / r[2]; v = t.h[0] + (t.h[1] - t.h[0]) * k; gx = (t.h[1] - t.h[0]) / r[2]; }
      else if (t.ramp === 'y') { const k = (y - r[1]) / r[3]; v = t.h[0] + (t.h[1] - t.h[0]) * k; gy = (t.h[1] - t.h[0]) / r[3]; }
      else v = t.h;
      break;
    }
    if (h.bowls) for (const b of h.bowls) {
      const dx = x - b.c[0], dy = y - b.c[1], d = Math.hypot(dx, dy);
      if (d >= b.c[2]) continue;
      const k = Math.PI * d / b.c[2];
      v -= b.d * 0.5 * (1 + Math.cos(k));
      if (d > 1e-6) { const dd = b.d * 0.5 * Math.sin(k) * Math.PI / b.c[2]; gx += dd * dx / d; gy += dd * dy / d; }
    }
    return { h: v, gx, gy };
  }
  const heightAt = (hi, x, y) => terrainAt(HOLES[hi], x, y).h;

  // segments de bordure, zones de balayage des obstacles mobiles…
  const prepCache = [];
  function prep(i) {
    if (prepCache[i]) return prepCache[i];
    const h = HOLES[i], segs = [];
    (h.floor || []).concat(h.blocks || []).forEach(poly => poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length]; segs.push([p[0], p[1], q[0], q[1]]); }));
    const sweeps = [];
    (h.mills || []).forEach(m => sweeps.push({ c: m.c, r: m.L + R + 1.5 }));
    (h.sliders || []).forEach(s => sweeps.push({ r: [s.r[0] - Math.abs(s.a[0]) - R - 1, s.r[1] - Math.abs(s.a[1]) - R - 1, s.r[2] + 2 * Math.abs(s.a[0]) + 2 * R + 2, s.r[3] + 2 * Math.abs(s.a[1]) + 2 * R + 2] }));
    return (prepCache[i] = { i, h, segs, zones: h.zones || [], bumpers: h.bumpers || [], mills: h.mills || [], sliders: h.sliders || [], tunnels: h.tunnels || [], sweeps });
  }
  const inZone = (z, x, y) => z.r ? x >= z.r[0] && x <= z.r[0] + z.r[2] && y >= z.r[1] && y <= z.r[1] + z.r[3] : (x - z.c[0]) ** 2 + (y - z.c[1]) ** 2 <= z.c[2] * z.c[2];
  function inPoly(poly, x, y) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  // position d'un bloc mobile à l'instant t (secondes)
  function sliderAt(s, t) {
    const w = 2 * Math.PI / s.T, f = Math.sin(w * t), df = Math.cos(w * t) * w;
    return { x: s.r[0] + s.a[0] * f, y: s.r[1] + s.a[1] * f, vx: s.a[0] * df, vy: s.a[1] * df };
  }
  const millAng = (m, t) => m.w * t;

  // la balle contre un segment (éventuellement mobile, vitesse wvx, wvy)
  function hitSeg(b, ax, ay, bx, by, rr, wvx, wvy, e) {
    const ex = bx - ax, ey = by - ay, L2 = ex * ex + ey * ey;
    let t = L2 > 0 ? ((b.x - ax) * ex + (b.y - ay) * ey) / L2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = ax + ex * t, qy = ay + ey * t;
    let dx = b.x - qx, dy = b.y - qy; const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) return false;
    let d = Math.sqrt(d2), nx, ny;
    if (d < 1e-6) { const l = Math.sqrt(L2) || 1; nx = -ey / l; ny = ex / l; if (nx * (b.vx - wvx) + ny * (b.vy - wvy) > 0) { nx = -nx; ny = -ny; } }
    else { nx = dx / d; ny = dy / d; }
    b.x = qx + nx * rr; b.y = qy + ny * rr;
    bounce(b, nx, ny, wvx, wvy, e);
    return true;
  }
  function bounce(b, nx, ny, wvx, wvy, e, minOut) {
    let rvx = b.vx - wvx, rvy = b.vy - wvy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      const tx = rvx - vn * nx, ty = rvy - vn * ny;
      let out = -vn * e; if (minOut && out < minOut) out = minOut;
      rvx = tx * 0.97 + out * nx; rvy = ty * 0.97 + out * ny;
      b.vx = rvx + wvx; b.vy = rvy + wvy; b.hits++;
    }
  }

  /* ---------- Un coup ----------
     new Roll(trou, x, y, angle, force 0..1, phase en s) puis step() jusqu'à res : 'sunk' (dans le trou), 'water' (à l'eau),
     'stop' (arrêtée). */
  function Roll(hi, x, y, a, p, ph) {
    this.P = prep(hi); this.x = x; this.y = y;
    const v = clamp(p, 0, 1) * VMAX;
    this.vx = Math.cos(a) * v; this.vy = Math.sin(a) * v;
    this.ph = ph || 0; this.k = 0; this.res = null; this.slow = 0; this.cool = 0; this.hits = 0; this.tun = 0; this.surf = 'green';
  }
  Roll.prototype.time = function () { return this.k * DT; };
  Roll.prototype.step = function () {
    if (this.res) return;
    const P = this.P, h = P.h, t = this.ph + this.k * DT; this.k++;
    // le sol sous la balle
    let surf = 'green', ax = 0, ay = 0;
    for (let i = 0; i < P.zones.length; i++) {
      const z = P.zones[i]; if (!inZone(z, this.x, this.y)) continue;
      if (z.t === 'water') { if (!(h.bridges || []).some(r => inZone({ r }, this.x, this.y))) { this.res = 'water'; return; } }
      else surf = z.t;
    }
    this.surf = surf;
    const tr = terrainAt(h, this.x, this.y);
    ax -= GRAV * tr.gx; ay -= GRAV * tr.gy;
    const F = SURF[surf];
    this.vx += ax * DT; this.vy += ay * DT;
    let sp = Math.hypot(this.vx, this.vy);
    if (sp > 0) { const ns = Math.max(0, sp - (F.c + F.k * sp) * DT), f = ns / sp; this.vx *= f; this.vy *= f; sp = ns; }
    // le trou : la balle tombe si elle n'est pas trop rapide, sinon elle est déviée (« lèvre »)
    const cx = h.cup[0] - this.x, cy = h.cup[1] - this.y, cd = Math.hypot(cx, cy);
    if (cd < CUP) {
      if (sp < SINK) { this.res = 'sunk'; this.x = h.cup[0]; this.y = h.cup[1]; this.vx = this.vy = 0; return; }
      this.vx += cx / (cd || 1) * 260 * DT; this.vy += cy / (cd || 1) * 260 * DT;
    } else if (cd < CUP + 2.6 && sp < 32) { this.vx += cx / cd * 38 * DT; this.vy += cy / cd * 38 * DT; }
    // on avance
    sp = Math.hypot(this.vx, this.vy);
    if (sp > VMAX * 1.15) { this.vx *= VMAX * 1.15 / sp; this.vy *= VMAX * 1.15 / sp; }
    this.x += this.vx * DT; this.y += this.vy * DT;
    // obstacles mobiles
    for (let i = 0; i < P.mills.length; i++) {
      const m = P.mills[i], a0 = millAng(m, t), rr = R + 1.2;
      for (let j = 0; j < m.n; j++) {
        const a = a0 + j * 2 * Math.PI / m.n, c = Math.cos(a), s = Math.sin(a);
        const x1 = m.c[0] + c * 3, y1 = m.c[1] + s * 3, x2 = m.c[0] + c * m.L, y2 = m.c[1] + s * m.L;
        // vitesse de la pale au point le plus proche
        const ex = x2 - x1, ey = y2 - y1, L2 = ex * ex + ey * ey;
        let u = ((this.x - x1) * ex + (this.y - y1) * ey) / L2; u = u < 0 ? 0 : u > 1 ? 1 : u;
        const qx = x1 + ex * u, qy = y1 + ey * u;
        hitSeg(this, x1, y1, x2, y2, rr, -m.w * (qy - m.c[1]), m.w * (qx - m.c[0]), 0.75);
      }
    }
    for (let i = 0; i < P.sliders.length; i++) {
      const s = P.sliders[i], o = sliderAt(s, t), r = [o.x, o.y, s.r[2], s.r[3]];
      const pts = [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0] + r[2], r[1] + r[3]], [r[0], r[1] + r[3]]];
      for (let k = 0; k < 4; k++) { const a = pts[k], b = pts[(k + 1) % 4]; hitSeg(this, a[0], a[1], b[0], b[1], R, o.vx, o.vy, 0.8); }
    }
    // bordures et blocs
    for (let pass = 0; pass < 2; pass++) {
      let any = false;
      for (let i = 0; i < P.segs.length; i++) { const g = P.segs[i]; if (hitSeg(this, g[0], g[1], g[2], g[3], R, 0, 0, 0.78)) any = true; }
      if (!any) break;
    }
    for (let i = 0; i < P.bumpers.length; i++) {
      const u = P.bumpers[i], dx = this.x - u[0], dy = this.y - u[1], d = Math.hypot(dx, dy), rr = u[2] + R;
      if (d < rr && d > 1e-6) { const nx = dx / d, ny = dy / d; this.x = u[0] + nx * rr; this.y = u[1] + ny * rr; bounce(this, nx, ny, 0, 0, 1.12, 30); }
    }
    // tunnels
    if (this.cool > 0) this.cool--;
    else for (let i = 0; i < P.tunnels.length; i++) {
      const tn = P.tunnels[i];
      if ((this.x - tn.a[0]) ** 2 + (this.y - tn.a[1]) ** 2 < 2.9 * 2.9) {
        const v = Math.max(28, Math.hypot(this.vx, this.vy) * 0.85);
        this.x = tn.b[0] + tn.d[0] * 3; this.y = tn.b[1] + tn.d[1] * 3; this.vx = tn.d[0] * v; this.vy = tn.d[1] * v;
        this.cool = Math.round(0.3 * HZ); this.tun++; break;
      }
    }
    // arrêt : presque immobile (hors pente et hors de portée d'un obstacle mobile), ou trop longtemps
    sp = Math.hypot(this.vx, this.vy);
    const swept = P.sweeps.some(z => z.c ? (this.x - z.c[0]) ** 2 + (this.y - z.c[1]) ** 2 < z.r * z.r : inZone(z, this.x, this.y));
    const sloped = Math.abs(ax) + Math.abs(ay) > 6;
    if (sp < 1 && !sloped && !swept) { this.res = 'stop'; this.vx = this.vy = 0; return; }
    this.slow = sp < 4 ? this.slow + 1 : 0;
    if ((this.slow > 0.6 * HZ && !swept) || this.slow > 4 * HZ || this.k > MAXT * HZ) { this.res = 'stop'; this.vx = this.vy = 0; }
  };
  // le coup en entier : { x, y, res, dur (ms) }
  function simulate(hi, x, y, a, p, ph, maxSteps) {
    const r = new Roll(hi, x, y, a, p, ph), lim = maxSteps || MAXT * HZ + 10;
    while (!r.res && r.k < lim) r.step();
    return { x: r.x, y: r.y, res: r.res || 'stop', dur: Math.round(r.k * DT * 1000), hits: r.hits, tun: r.tun };
  }
  // valeurs arrondies : tout le monde rejoue exactement le même coup
  const q4 = v => Math.round(v * 1e4) / 1e4;
  function shotOf(a, p, ph) { return { a: q4(((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)), p: q4(clamp(p, 0, 1)), ph: Math.round(ph * 1000) / 1000 }; }

  /* ---------- Le solveur (tests) ----------
     Pas de robot dans le jeu : ce solveur sert aux tests, pour vérifier que chaque trou se joue. Une carte des distances jusqu'au trou (en contournant bordures, blocs et eau, tunnels compris), puis il essaie des
     dizaines de coups avec la vraie physique et garde le meilleur ; selon le niveau, sa main tremble plus ou moins. */
  const CELL = 2, GW = W / CELL, GH = H / CELL;
  const fieldCache = [];
  function field(hi) {
    if (fieldCache[hi]) return fieldCache[hi];
    const P = prep(hi), h = P.h, N = GW * GH, blocked = new Uint8Array(N), dist = new Float64Array(N).fill(Infinity);
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      const x = (gx + 0.5) * CELL, y = (gy + 0.5) * CELL, i = gy * GW + gx;
      let ok = h.floor.some(p => inPoly(p, x, y)) && !(h.blocks || []).some(p => inPoly(p, x, y));
      if (ok) for (const g of P.segs) { if (segDist(x, y, g) < R + 0.4) { ok = false; break; } }
      if (ok && P.zones.some(z => z.t === 'water' && inZone(z, x, y) && !(h.bridges || []).some(r => inZone({ r }, x, y)))) ok = false;
      if (ok && P.bumpers.some(u => Math.hypot(x - u[0], y - u[1]) < u[2] + R)) ok = false;
      blocked[i] = ok ? 0 : 1;
    }
    const cellOf = (x, y) => clamp(Math.floor(y / CELL), 0, GH - 1) * GW + clamp(Math.floor(x / CELL), 0, GW - 1);
    const start = cellOf(h.cup[0], h.cup[1]);
    const exits = P.tunnels.map(t => ({ from: cellOf(t.b[0] + t.d[0] * 3, t.b[1] + t.d[1] * 3), to: cellOf(t.a[0], t.a[1]) }));
    // Dijkstra simple (tableau, la grille est petite)
    dist[start] = 0;
    const open = [start], done = new Uint8Array(N);
    const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
    while (open.length) {
      let bi = 0; for (let k = 1; k < open.length; k++) if (dist[open[k]] < dist[open[bi]]) bi = k;
      const u = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (done[u]) continue; done[u] = 1;
      const ux = u % GW, uy = (u / GW) | 0;
      for (const [dx, dy, c] of nb) {
        const vx = ux + dx, vy = uy + dy; if (vx < 0 || vy < 0 || vx >= GW || vy >= GH) continue;
        const v = vy * GW + vx; if (blocked[v] || done[v]) continue;
        if (dx && dy && (blocked[uy * GW + vx] || blocked[vy * GW + ux])) continue;
        const nd = dist[u] + c * CELL; if (nd < dist[v]) { dist[v] = nd; open.push(v); }
      }
      exits.forEach(e => { if (e.from === u && dist[u] + 4 < dist[e.to]) { dist[e.to] = dist[u] + 4; open.push(e.to); } });
    }
    const f = { dist, blocked, at(x, y) {
      const gx = clamp(Math.floor(x / CELL), 0, GW - 1), gy = clamp(Math.floor(y / CELL), 0, GH - 1);
      let best = dist[gy * GW + gx];
      if (best === Infinity) for (let r = 1; r <= 2 && best === Infinity; r++) for (let yy = gy - r; yy <= gy + r; yy++) for (let xx = gx - r; xx <= gx + r; xx++) {
        if (xx < 0 || yy < 0 || xx >= GW || yy >= GH) continue; const d = dist[yy * GW + xx] + Math.hypot(xx - gx, yy - gy) * CELL; if (d < best) best = d;
      }
      return best === Infinity ? 999 : best;
    } };
    return (fieldCache[hi] = f);
  }
  function segDist(x, y, g) {
    const ex = g[2] - g[0], ey = g[3] - g[1], L2 = ex * ex + ey * ey;
    let t = L2 > 0 ? ((x - g[0]) * ex + (y - g[1]) * ey) / L2 : 0; t = clamp(t, 0, 1);
    return Math.hypot(x - g[0] - ex * t, y - g[1] - ey * t);
  }
  function scoreOf(f, r) { return r.res === 'sunk' ? -1000 + r.dur / 1000 : r.res === 'water' ? 1500 : f.at(r.x, r.y) + (r.res === 'stop' ? 0 : 5); }
  // { a, p } : le coup choisi (avec le tremblement du niveau), pour une balle en x, y à la phase ph
  function botShot(hi, x, y, ph, lvl, rnd) {
    const L = LEVELS[lvl] || LEVELS[2], f = field(hi), h = HOLES[hi];
    rnd = rnd || Math.random;
    let best = null;
    const tryShot = (a, p) => { const r = simulate(hi, x, y, a, p, ph, 16 * HZ), s = scoreOf(f, r); if (!best || s < best.s) best = { a, p, s }; };
    const direct = Math.atan2(h.cup[1] - y, h.cup[0] - x), dd = Math.hypot(h.cup[0] - x, h.cup[1] - y);
    // le coup droit au trou, à plusieurs forces (utile quand la voie est libre)
    for (let k = 0; k < 8; k++) tryShot(direct, clamp(Math.sqrt(dd * 44) / VMAX * (0.85 + k * 0.06), 0.05, 1));
    for (let i = 0; i < L.na; i++) for (let j = 0; j < L.np; j++) tryShot(i * 2 * Math.PI / L.na + rnd() * 0.02, 0.12 + 0.88 * (j + rnd() * 0.5) / L.np);
    if (L.fine && best.s > -900) {
      const b0 = best;
      for (let i = -6; i <= 6; i++) for (let j = -3; j <= 3; j++) tryShot(b0.a + i * 0.012, clamp(b0.p + j * 0.025, 0.04, 1));
    }
    const g = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return s - 3; };
    return { a: best.a + g() * L.ea, p: clamp(best.p * (1 + g() * L.ep), 0.04, 1) };
  }

  /* ---------- La salle ---------- */
  const DEF = { holes: 9, mode: 'turn' };
  const HOLECOUNTS = { 3: '3 trous', 6: '6 trous', 9: 'les 9 trous' };
  function clean(name) { return String(name || '').trim().replace(/\s+/g, ' ').slice(0, 16) || 'Joueur'; }
  function err(m) { const e = new Error(m); e.user = true; return e; }
  function newRoom(code, hostId, name, now) {
    return { v: 1, ts: now, code, hostId, players: [{ id: hostId, name: clean(name), col: 0 }], bots: [], settings: { ...DEF }, games: 0, game: null };
  }
  const player = (s, id) => s.players.find(p => p.id === id);
  const bot = (s, id) => (s.bots || []).find(b => b.id === id);
  const who = (s, id) => player(s, id) || bot(s, id);
  const nameOf = (s, id) => { const p = who(s, id); return p ? p.name : '?'; };
  const colOf = (s, id) => { const p = who(s, id); return COLS[p && COLS[p.col] ? p.col : 7][0]; };
  const isBot = (s, id) => !!bot(s, id);
  function join(s, id, name) {
    if (player(s, id)) { player(s, id).name = clean(name); return; }
    if (s.players.length >= MAXP) throw err('La salle est pleine (' + MAXP + ' joueurs).');
    let n = clean(name), k = 2; while (s.players.concat(s.bots || []).some(p => p.name.toLowerCase() === n.toLowerCase())) n = clean(name).slice(0, 13) + ' ' + k++;
    const used = s.players.concat(s.bots || []).map(p => p.col);
    s.players.push({ id, name: n, col: Math.max(0, COLS.findIndex((c, i) => !used.includes(i))) });
    const g = s.game;
    if (g && !g.over) addToGame(s, id);
    else fitBots(s);
  }
  // arrivé en cours de partie : il joue à partir du trou en cours ; les trous manqués comptent le maximum
  function addToGame(s, id) {
    const g = s.game; if (g.ids.includes(id)) return;
    g.ids.push(id);
    g.cards[id] = g.list.slice(0, g.h).map(() => MAXN);
    const h = HOLES[g.list[g.h]];
    g.balls[id] = { x: h.tee[0], y: h.tee[1], n: 0, k: 0, done: false };
    if (g.next) { g.balls[id].done = true; g.balls[id].n = MAXN; g.balls[id].gave = 1; g.cards[id][g.h] = MAXN; }
    else if (g.mode === 'turn' && !g.turn) g.turn = id;
  }
  function rename(s, id, name) { const p = player(s, id); if (p) p.name = clean(name); }
  function setColor(s, id, col) {
    const p = player(s, id); col = +col; if (!p || !(col >= 0 && col < COLS.length)) return;
    const other = s.players.concat(s.bots || []).find(q => q.col === col && q !== p);
    if (other) other.col = p.col;
    p.col = col;
  }
  function removePlayer(s, id) {
    s.players = s.players.filter(p => p.id !== id);
    if (s.hostId === id && s.players.length) s.hostId = s.players[0].id;
    const g = s.game;
    if (g && !g.over && g.ids.includes(id)) {
      const wasTurn = g.turn === id;
      if (wasTurn) g.turn = nextTurn(g, id);
      g.ids = g.ids.filter(x => x !== id); delete g.balls[id];
      if (g.turn === id) g.turn = null;
      if (!g.ids.some(x => player(s, x))) { s.game = null; fitBots(s); return; }
      checkHoleEnd(g, Date.now());
    }
    if (!g || g.over) fitBots(s);
  }
  function setSettings(s, o) {
    s.settings = { ...DEF, ...s.settings };
    if (o.holes != null && HOLECOUNTS[o.holes]) s.settings.holes = +o.holes;
    if (o.mode === 'turn' || o.mode === 'free') s.settings.mode = o.mode;
    fitBots(s);
  }
  // pas de robots dans la salle (Boris : « c'est jouable en solo ») ; botShot sert aux tests (chaque trou est jouable)
  function fitBots(s) { s.bots = []; }
  const participants = s => s.players.concat(s.bots || []);
  // nouvelle partie : trous tirés au hasard (dans l'ordre du parcours) si on n'en joue pas 9
  function startGame(s, now, seed) {
    if (s.game && !s.game.over) throw err('Une partie est déjà en cours.');
    fitBots(s);
    const st = { ...DEF, ...s.settings }, ids = participants(s).map(p => p.id);
    if (!ids.length) throw err('Il faut au moins un joueur.');
    seed = (seed || (Math.floor(Math.random() * 2147483647) ^ (now & 0xffff))) >>> 0 || 7;
    const r = rng(seed), all = HOLES.map((h, i) => i);
    let list = all;
    if (st.holes < all.length) { const pick = all.slice(); for (let i = pick.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pick[i], pick[j]] = [pick[j], pick[i]]; } list = pick.slice(0, st.holes).sort((a, b) => a - b); }
    s.games = (s.games || 0) + 1;
    const g = { n: s.games, id: s.games + '-' + seed.toString(36), seed, list, h: 0, mode: st.mode, ids, balls: {}, cards: {}, turn: null, ready: now + 2500, next: 0, over: false, at: now };
    ids.forEach(id => { g.cards[id] = []; });
    s.game = g; setupHole(g, now + 2500);
  }
  function setupHole(g, ready) {
    const h = HOLES[g.list[g.h]];
    g.balls = {}; g.ids.forEach(id => { g.balls[id] = { x: h.tee[0], y: h.tee[1], n: 0, k: 0, done: false }; });
    g.turn = g.mode === 'turn' ? g.ids[0] : null; g.ready = ready; g.next = 0; g.hend = 0;
  }
  const holeOf = g => g.list[g.h];
  // chacun son tour : le suivant dans l'ordre qui n'a pas fini le trou
  function nextTurn(g, from) {
    const i0 = g.ids.indexOf(from);
    for (let k = 1; k <= g.ids.length; k++) { const id = g.ids[(i0 + k) % g.ids.length]; const b = g.balls[id]; if (b && !b.done) return id; }
    return null;
  }
  // peut-il taper maintenant ?
  function canShoot(g, id, now) {
    if (!g || g.over || g.next) return false;
    const b = g.balls[id]; if (!b || b.done) return false;
    if (g.mode === 'turn' && g.turn !== id) return false;
    if (now < g.ready) return false;
    return !b.s || now >= b.s.at + b.s.dur;
  }
  // inscrit un coup (calculé ici à nouveau : le résultat ne dépend que des valeurs arrondies)
  function shoot(s, id, k, shot, now) {
    const g = s.game; if (!g || g.over || g.next) throw err('Le trou est fini.');
    const b = g.balls[id]; if (!b || b.done) throw err('Ta balle est déjà dans le trou.');
    if (b.k !== k) return false; // déjà joué (double envoi)
    if (g.mode === 'turn' && g.turn !== id) throw err('Ce n’est pas ton tour.');
    const sh = shotOf(shot.a, shot.p, shot.ph);
    const r = simulate(holeOf(g), b.x, b.y, sh.a, sh.p, sh.ph);
    const at = Math.abs(now - sh.ph * 1000) < 5000 ? Math.round(sh.ph * 1000) : now; // l'animation part de l'heure du coup
    b.s = { k: b.k + 1, x0: b.x, y0: b.y, a: sh.a, p: sh.p, ph: sh.ph, at, dur: r.dur + (r.res === 'water' ? 700 : r.res === 'sunk' ? 350 : 0), res: r.res };
    b.k++;
    b.n += r.res === 'water' ? 2 : 1;
    if (r.res === 'water') { b.x = b.s.x0; b.y = b.s.y0; } else { b.x = Math.round(r.x * 1000) / 1000; b.y = Math.round(r.y * 1000) / 1000; }
    if (r.res === 'sunk') { b.done = true; b.sunk = true; }
    else if (b.n >= MAXN) { b.done = true; b.n = MAXN; b.gave = 1; }
    if (b.n > MAXN) b.n = MAXN;
    if (b.done) g.cards[id][g.h] = b.n;
    if (g.mode === 'turn') { g.turn = nextTurn(g, id); g.ready = at + b.s.dur + 350; }
    checkHoleEnd(g, now);
    return r;
  }
  // l'hôte passe le tour de quelqu'un qui ne joue pas : il abandonne le trou (maximum de coups)
  function giveUp(s, id, now) {
    const g = s.game; if (!g || g.over || g.next) return false;
    const b = g.balls[id]; if (!b || b.done) return false;
    b.done = true; b.n = MAXN; b.gave = 1; g.cards[id][g.h] = MAXN;
    if (g.mode === 'turn' && g.turn === id) { g.turn = nextTurn(g, id); g.ready = now + 300; }
    checkHoleEnd(g, now);
    return true;
  }
  function checkHoleEnd(g, now) {
    if (g.next || g.over) return;
    if (!g.ids.length || !g.ids.every(id => g.balls[id] && g.balls[id].done)) return;
    let end = now; g.ids.forEach(id => { const s = g.balls[id].s; if (s) end = Math.max(end, s.at + s.dur); });
    g.hend = end; g.next = end + 6000;
  }
  // trou suivant (ou fin de la partie), quand l'heure est venue
  function advance(s, now, hn) {
    const g = s.game; if (!g || g.over || !g.next || now < g.next || (hn != null && g.h !== hn)) return false;
    const prevH = g.h;
    g.h++;
    if (g.h >= g.list.length) { g.over = true; g.end = now; g.next = 0; g.turn = null; return true; }
    // l'ordre : le meilleur du trou précédent commence (à égalité, l'ordre d'avant)
    const pos = {}; g.ids.forEach((id, i) => { pos[id] = i; });
    g.ids.sort((a, b) => (g.cards[a][prevH] || MAXN) - (g.cards[b][prevH] || MAXN) || pos[a] - pos[b]);
    setupHole(g, now + 1200);
    return true;
  }
  const total = (g, id) => (g.cards[id] || []).reduce((t, v) => t + (v || 0), 0);
  const parSum = (g, n) => g.list.slice(0, n).reduce((t, i) => t + HOLES[i].par, 0);
  // en cours de trou : coups des trous finis + coups sur ce trou ; le « par » des trous finis par ce joueur
  function standing(g, id) {
    const c = g.cards[id] || [], b = g.balls[id];
    let t = 0, par = 0;
    c.forEach((v, i) => { if (v != null) { t += v; par += HOLES[g.list[i]].par; } });
    const fin = t;
    if (b && !b.done && !g.over) t += b.n;
    return { t, rel: fin - par, par };
  }
  function ranking(s) {
    const g = s.game; if (!g) return [];
    return g.ids.map(id => ({ id, name: nameOf(s, id), col: colOf(s, id), t: total(g, id), par: standing(g, id).par }))
      .sort((a, b) => a.t - b.t || a.name.localeCompare(b.name));
  }
  function toLobby(s) { s.game = null; fitBots(s); }
  function scoreWord(n, par) {
    if (n === 1) return 'Trou en un !';
    const d = n - par;
    return d <= -3 ? 'Albatros !' : d === -2 ? 'Eagle !' : d === -1 ? 'Birdie !' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : d === 2 ? 'Double bogey' : '+' + d;
  }
  const relTxt = d => d === 0 ? 'par' : (d > 0 ? '+' : '−') + Math.abs(d);

  const TF = { GRAV, terrainAt, heightAt, HZ, DT, W, H, R, CUP, SINK, VMAX, MAXN, MAXP, SURF, COLS, LEVELS, HOLES, DEF, HOLECOUNTS, BOTNAMES,
    rng, prep, inZone, inPoly, sliderAt, millAng, Roll, simulate, shotOf, field, botShot,
    newRoom, player, bot, who, nameOf, colOf, isBot, join, rename, setColor, removePlayer, setSettings, fitBots, participants,
    startGame, holeOf, nextTurn, canShoot, shoot, giveUp, advance, total, parSum, standing, ranking, toLobby, scoreWord, relTxt };
  if (typeof module !== 'undefined' && module.exports) module.exports = TF; else root.PP = TF;
})(this);
