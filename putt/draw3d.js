/* Putt Perché ! — le parcours en 3D (Three.js), pour le téléphone et l'écran TV.
   Monde du jeu : x vers la droite, y vers le bas (vu du dessus), plus la hauteur du terrain.
   En 3D : X = x, Z = y, Y = hauteur. Le décor fixe (pelouse, bordures, blocs, dessous de l'île) est un seul maillage ;
   les éléments mobiles (balles, pales, bloc qui glisse, drapeau, visée) sont mis à jour à chaque image. */
(function (root) {
  const P = root.PP, TH = root.THREE;
  const TAU = Math.PI * 2;

  // le coup en train de rouler, rejoué avec la même physique que le joueur qui a tapé
  function Replays() { this.m = {}; }
  Replays.prototype.pos = function (id, hi, b, now) {
    const s = b.s, h = P.HOLES[hi];
    if (!s || now >= s.at + s.dur) return { x: b.x, y: b.y, st: b.sunk ? 'in' : 'rest' };
    if (now < s.at) return { x: s.x0, y: s.y0, st: 'rest' };
    const key = id + ':' + s.k + ':' + hi + ':' + s.at;
    let r = this.m[id];
    if (!r || r.key !== key) r = this.m[id] = { key, roll: new P.Roll(hi, s.x0, s.y0, s.a, s.p, s.ph) };
    const el = (now - s.at) / 1000, R = r.roll;
    let guard = 0;
    while (!R.res && R.k * P.DT < el && guard++ < 4000) R.step();
    const t = el - R.k * P.DT;
    if (R.res === 'water') return { x: R.x, y: R.y, st: 'splash', t };
    if (R.res === 'sunk') return { x: h.cup[0], y: h.cup[1], st: 'sinking', t };
    return { x: R.x, y: R.y, st: 'roll', moving: true, vx: R.vx, vy: R.vy };
  };

  const supported = (() => { try { const c = document.createElement('canvas'); return !!(TH && root.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; } })();

  /* ---------- petit assembleur de triangles (couleur par sommet, normales à plat) ---------- */
  function Builder() { this.p = []; this.c = []; }
  const col = (hex) => { const c = new TH.Color(hex); return [c.r, c.g, c.b]; };
  Builder.prototype.tri = function (a, b, c, k) { this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); for (let i = 0; i < 3; i++) this.c.push(k[0], k[1], k[2]); };
  Builder.prototype.quad = function (a, b, c, d, k) { this.tri(a, b, c, k); this.tri(a, c, d, k); };
  // boîte : centre (x, z au sol), du bas y0 au haut y1, longueur lx (selon l'angle ang dans le plan), largeur lz
  Builder.prototype.box = function (x, z, y0, y1, lx, lz, ang, kTop, kSide) {
    const c = Math.cos(ang), s = Math.sin(ang), hx = lx / 2, hz = lz / 2;
    const pt = (u, v, y) => [x + u * c - v * s, y, z + u * s + v * c];
    const b = [pt(-hx, -hz, y0), pt(hx, -hz, y0), pt(hx, hz, y0), pt(-hx, hz, y0)];
    const t = [pt(-hx, -hz, y1), pt(hx, -hz, y1), pt(hx, hz, y1), pt(-hx, hz, y1)];
    this.quad(t[0], t[3], t[2], t[1], kTop);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(b[i], b[j], t[j], t[i], kSide); }
  };
  // bordure qui suit le terrain : de (x0, z0) à (x1, z1), sol aux hauteurs h0 et h1, épaisseur w, hauteur ht
  Builder.prototype.wall = function (x0, z0, x1, z1, h0, h1, w, ht, kTop, kSide) {
    const L = Math.hypot(x1 - x0, z1 - z0) || 1, nx = -(z1 - z0) / L * w / 2, nz = (x1 - x0) / L * w / 2;
    const ex = (x1 - x0) / L * w / 2, ez = (z1 - z0) / L * w / 2; // on dépasse un peu aux bouts pour fermer les angles
    const A = [x0 - ex, z0 - ez], Bp = [x1 + ex, z1 + ez];
    const p = (q, s, y) => [q[0] + nx * s, y, q[1] + nz * s];
    const b0 = h0 - 0.8, b1 = h1 - 0.8, t0 = h0 + ht, t1 = h1 + ht;
    const a1 = p(A, 1, t0), a2 = p(A, -1, t0), c1 = p(Bp, 1, t1), c2 = p(Bp, -1, t1);
    this.quad(a2, a1, c1, c2, kTop);
    this.quad(p(A, 1, b0), p(Bp, 1, b1), c1, a1, kSide);
    this.quad(p(Bp, -1, b1), p(A, -1, b0), a2, c2, kSide);
    this.quad(p(A, -1, b0), p(A, 1, b0), a1, a2, kSide);
    this.quad(p(Bp, 1, b1), p(Bp, -1, b1), c2, c1, kSide);
  };
  Builder.prototype.mesh = function (map) {
    const g = new TH.BufferGeometry();
    g.setAttribute('position', new TH.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new TH.Float32BufferAttribute(this.c, 3));
    if (map) { // damier en losanges : coordonnées de texture tournées de 45°
      const uv = []; for (let i = 0; i < this.p.length; i += 3) { const x = this.p[i], z = this.p[i + 2]; uv.push((x + z) / 18, (x - z) / 18); }
      g.setAttribute('uv', new TH.Float32BufferAttribute(uv, 2));
    }
    g.computeVertexNormals();
    return new TH.Mesh(g, new TH.MeshLambertMaterial({ vertexColors: true, map: map || null }));
  };
  function checkerTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#c4c4c4'; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32);
    const t = new TH.CanvasTexture(c); t.wrapS = t.wrapT = TH.RepeatWrapping; t.magFilter = TH.NearestFilter; t.anisotropy = 4; t.colorSpace = TH.SRGBColorSpace;
    return t;
  }
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

  function dotsTexture() {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#e8344a'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff';
    [[64, 64, 18], [30, 34, 11], [98, 36, 12], [32, 96, 10], [96, 96, 11], [64, 14, 8], [64, 116, 8], [12, 64, 7], [116, 64, 7]].forEach(d => { g.beginPath(); g.arc(d[0], d[1], d[2], 0, TAU); g.fill(); });
    const t = new TH.CanvasTexture(c); t.colorSpace = TH.SRGBColorSpace; return t;
  }
  function label(text, color) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), fs = 44;
    g.font = `800 ${fs}px Nunito, system-ui, sans-serif`;
    const w = Math.ceil(g.measureText(text).width) + 36; c.width = w; c.height = fs + 26;
    g.font = `800 ${fs}px Nunito, system-ui, sans-serif`;
    g.fillStyle = 'rgba(20,16,50,.78)'; g.beginPath(); g.roundRect ? g.roundRect(0, 0, w, c.height, 18) : g.rect(0, 0, w, c.height); g.fill();
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, c.height / 2 + 2);
    const t = new TH.CanvasTexture(c); t.colorSpace = TH.SRGBColorSpace;
    const sp = new TH.Sprite(new TH.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
    sp.userData.ratio = w / c.height; sp.renderOrder = 10;
    return sp;
  }

  function View(mode) {
    this.mode = mode || 'phone';
    this.ok = supported;
    if (!this.ok) return;
    const r = this.renderer = new TH.WebGLRenderer({ antialias: true, alpha: true });
    r.setPixelRatio(Math.min(2, root.devicePixelRatio || 1));
    r.setClearColor(0x000000, 0);
    this.cv = r.domElement;
    this.scene = new TH.Scene();
    this.cam = new TH.PerspectiveCamera(52, 1, 0.5, 2000);
    this.scene.add(new TH.HemisphereLight(0xe8ecff, 0x3a3550, 0.75));
    const sun = new TH.DirectionalLight(0xfff6e8, 1.7); sun.position.set(-94, 70, -35); this.scene.add(sun);
    this.W = 0; this.H = 0; this.hi = -1; this.hole = null;
    this.yaw = -Math.PI / 2; this.pitch = 0.62; this.dist = 52; this.over = false;
    this.tgt = new TH.Vector3(50, 0, 140); this.tgtWant = this.tgt.clone();
    this.balls = {}; this.fx = [];
    this.clouds();
    this.dotTex = dotsTexture();
  }
  const V = View.prototype;
  V.size = function (w, h) {
    if (!this.ok || (w === this.W && h === this.H)) return;
    this.W = w; this.H = h; this.renderer.setSize(w, h, false);
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  };
  V.clouds = function () {
    const g = new TH.Group(), m = new TH.MeshLambertMaterial({ color: 0xdcdcf0, transparent: true, opacity: 0.55 }), rnd = P.rng(7);
    for (let i = 0; i < 16; i++) {
      const a = rnd() * TAU, d = 160 + rnd() * 260, c = new TH.Group();
      for (let k = 0; k < 5; k++) { const s = new TH.Mesh(new TH.SphereGeometry(6 + rnd() * 9, 12, 8), m); s.position.set(k * 9 - 18 + rnd() * 6, rnd() * 5, rnd() * 8); s.scale.y = 0.6; c.add(s); }
      c.position.set(50 + Math.cos(a) * d, -40 - rnd() * 60 + (rnd() < 0.3 ? 70 : 0), 80 + Math.sin(a) * d);
      g.add(c);
    }
    this.scene.add(g);
  };
  const H = (h, x, y) => P.terrainAt(h, x, y).h;

  /* ---------- construire un trou ---------- */
  V.setHole = function (hi) {
    if (!this.ok || hi === this.hi) return;
    if (this.hole) { this.scene.remove(this.hole); this.hole.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
    Object.values(this.balls).forEach(b => this.scene.remove(b.g)); this.balls = {};
    this.hi = hi;
    const h = P.HOLES[hi], Pp = P.prep(hi), grp = this.hole = new TH.Group(), B = new Builder(), F = new Builder();
    if (!this.checker) this.checker = checkerTexture();
    // damier en losanges (il se déforme sur les pentes), lignes de niveau tous les 0,5 de hauteur, ombrage selon la pente
    const grassA = col('#4cab3e'), grassB = grassA, sand = col('#e2c784'), ice = col('#cdeffd'), wood = col('#b07a45'), woodD = col('#8b5a32');
    const cream = col('#e4dccd'), creamS = col('#8f8577'), rock = col('#55506a'), rockD = col('#3a364c'), dark = [0.05, 0.12, 0.05];
    const LX = -0.94, LY = -0.35; // d'où vient la lumière (vu du dessus)
    const inFloor = (x, y) => h.floor.some(p => P.inPoly(p, x, y)) && !(h.blocks || []).some(p => P.inPoly(p, x, y));
    const inBridge = (x, y) => (h.bridges || []).some(r => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]);
    // la pelouse : une case par unité
    for (let gy = 0; gy < P.H; gy++) for (let gx = 0; gx < P.W; gx++) {
      const cx = gx + 0.5, cy = gy + 0.5;
      if (!inFloor(cx, cy)) continue;
      let k = grassA, water = false;
      for (const z of Pp.zones) if (P.inZone(z, cx, cy)) { if (z.t === 'water') water = true; else if (z.t === 'sand') k = sand; else if (z.t === 'ice') k = ice; }
      if (water && !inBridge(cx, cy)) continue;
      if (water) k = gy % 3 ? wood : woodD;
      const c = [[gx, gy], [gx + 1, gy], [gx + 1, gy + 1], [gx, gy + 1]].map(p => [p[0], H(h, p[0], p[1]), p[1]]);
      if (!water) {
        const tr = P.terrainAt(h, cx, cy), lit = Math.max(0.62, Math.min(1.4, 1 + 5 * (-tr.gx * LX - tr.gy * LY) + tr.h * 0.025));
        k = k.map(v => Math.min(1, v * lit));
        const lo = Math.min(c[0][1], c[1][1], c[2][1], c[3][1]), hi3 = Math.max(c[0][1], c[1][1], c[2][1], c[3][1]);
        if (hi3 - lo > 1e-3 && Math.floor(hi3 / 0.5 - 1e-6) !== Math.floor(lo / 0.5 - 1e-6)) k = mix(k, dark, 0.35);
      }
      F.quad(c[0], c[3], c[2], c[1], k);
    }
    // le dessous de l'île et les bordures
    const segs = (poly, fn) => poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; fn(p, q); });
    h.floor.forEach(poly => segs(poly, (p, q) => {
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(L / 2));
      for (let i = 0; i < n; i++) {
        const u0 = i / n, u1 = (i + 1) / n, x0 = p[0] + (q[0] - p[0]) * u0, y0 = p[1] + (q[1] - p[1]) * u0, x1 = p[0] + (q[0] - p[0]) * u1, y1 = p[1] + (q[1] - p[1]) * u1;
        const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2, hm = H(h, xm, ym);
        // la falaise sous la bordure
        const nx = -(y1 - y0) / (L / n), ny = (x1 - x0) / (L / n), side = inFloor(xm + nx * 2, ym + ny * 2) ? -1 : 1, o = 1.3 * side;
        const a = [x0 + nx * o, H(h, x0, y0), y0 + ny * o], b = [x1 + nx * o, H(h, x1, y1), y1 + ny * o];
        // le bloc de l'île : bords droits, épais
        B.quad(a, b, [b[0], hm - 7, b[2]], [a[0], hm - 7, a[2]], rock);
        B.wall(x0, y0, x1, y1, H(h, x0, y0), H(h, x1, y1), 3, 2.6, cream, creamS);
      }
    }));
    // le dessous de l'île
    h.floor.forEach(poly => {
      const tris = TH.ShapeUtils.triangulateShape(poly.map(p => new TH.Vector2(p[0], p[1])), []);
      tris.forEach(t => { const a = poly[t[0]], b = poly[t[1]], c = poly[t[2]]; B.tri([a[0], H(h, a[0], a[1]) - 7, a[1]], [b[0], H(h, b[0], b[1]) - 7, b[1]], [c[0], H(h, c[0], c[1]) - 7, c[1]], rockD); });
    });
    // les blocs (pierre)
    (h.blocks || []).forEach(poly => {
      let lo = 1e9, hi2 = -1e9; poly.forEach(p => { const v = H(h, p[0], p[1]); lo = Math.min(lo, v); hi2 = Math.max(hi2, v); });
      const top = hi2 + 2.6, bot = lo - 0.6;
      const tris = TH.ShapeUtils.triangulateShape(poly.map(p => new TH.Vector2(p[0], p[1])), []);
      tris.forEach(t => { const a = poly[t[0]], b = poly[t[1]], c = poly[t[2]]; B.tri([a[0], top, a[1]], [c[0], top, c[1]], [b[0], top, b[1]], cream); });
      segs(poly, (p, q) => B.quad([p[0], bot, p[1]], [q[0], bot, q[1]], [q[0], top, q[1]], [p[0], top, p[1]], creamS));
    });
    // l'eau (bassin un peu plus bas que le sol)
    Pp.zones.forEach(z => {
      if (z.t !== 'water') return;
      const r = z.r, hz = H(h, r[0] + r[2] / 2, r[1] + r[3] / 2);
      const wm = new TH.Mesh(new TH.BoxGeometry(r[2], 3, r[3]), new TH.MeshLambertMaterial({ color: 0x2d8fe0, transparent: true, opacity: 0.88 }));
      wm.position.set(r[0] + r[2] / 2, hz - 2.2, r[1] + r[3] / 2); grp.add(wm);
      B.box(r[0] + r[2] / 2, r[1] + r[3] / 2, hz - 8, hz - 3.6, r[2], r[3], 0, rockD, rockD);
    });
    grp.add(B.mesh()); grp.add(F.mesh(this.checker));
    // le départ
    const tee = new TH.Mesh(new TH.PlaneGeometry(12, 8), new TH.MeshLambertMaterial({ color: 0x2c7a3a }));
    tee.rotation.x = -Math.PI / 2; tee.position.set(h.tee[0], H(h, h.tee[0], h.tee[1]) + 0.04, h.tee[1]); grp.add(tee);
    // le trou et le drapeau
    const ch = H(h, h.cup[0], h.cup[1]);
    const cup = new TH.Mesh(new TH.CircleGeometry(P.CUP, 32), new TH.MeshBasicMaterial({ color: 0x07090b }));
    cup.rotation.x = -Math.PI / 2; cup.position.set(h.cup[0], ch + 0.06, h.cup[1]); grp.add(cup);
    const rim = new TH.Mesh(new TH.RingGeometry(P.CUP, P.CUP + 0.45, 32), new TH.MeshBasicMaterial({ color: 0xf2fff2 }));
    rim.rotation.x = -Math.PI / 2; rim.position.set(h.cup[0], ch + 0.07, h.cup[1]); grp.add(rim);
    const pole = new TH.Mesh(new TH.CylinderGeometry(0.22, 0.22, 12, 8), new TH.MeshLambertMaterial({ color: 0xffffff }));
    pole.position.set(h.cup[0], ch + 6, h.cup[1]); grp.add(pole);
    const fs = new TH.Shape(); fs.moveTo(0, 0); fs.lineTo(6.5, -1.6); fs.lineTo(0, -3.4); fs.lineTo(0, 0);
    this.flag = new TH.Mesh(new TH.ShapeGeometry(fs), new TH.MeshLambertMaterial({ color: 0xff4f6d, side: TH.DoubleSide }));
    this.flag.position.set(h.cup[0], ch + 12, h.cup[1]); grp.add(this.flag);
    // les champignons
    Pp.bumpers.forEach(u => {
      const hu = H(h, u[0], u[1]);
      const stem = new TH.Mesh(new TH.CylinderGeometry(u[2] * 0.9, u[2], 1.8, 24), new TH.MeshLambertMaterial({ color: 0xfff4e6 }));
      stem.position.set(u[0], hu + 0.9, u[1]); grp.add(stem);
      const cap = new TH.Mesh(new TH.SphereGeometry(u[2] * 1.05, 24, 12, 0, TAU, 0, Math.PI / 2), new TH.MeshLambertMaterial({ map: this.dotTex }));
      cap.scale.y = 0.75; cap.position.set(u[0], hu + 1.7, u[1]); grp.add(cap);
    });
    // les tunnels
    const tc = [0xff9a3c, 0xb78cff, 0x3fe3d6];
    Pp.tunnels.forEach((t, i) => {
      const ha = H(h, t.a[0], t.a[1]), hb = H(h, t.b[0], t.b[1]);
      const hole = new TH.Mesh(new TH.CircleGeometry(3.2, 24), new TH.MeshBasicMaterial({ color: 0x05070a }));
      hole.rotation.x = -Math.PI / 2; hole.position.set(t.a[0], ha + 0.06, t.a[1]); grp.add(hole);
      const ring = new TH.Mesh(new TH.TorusGeometry(3.4, 0.5, 8, 28), new TH.MeshLambertMaterial({ color: tc[i % 3] }));
      ring.rotation.x = Math.PI / 2; ring.position.set(t.a[0], ha + 0.2, t.a[1]); grp.add(ring);
      const arch = new TH.Mesh(new TH.TorusGeometry(3.6, 0.7, 8, 20, Math.PI), new TH.MeshLambertMaterial({ color: tc[i % 3] }));
      arch.rotation.y = Math.atan2(t.d[0], t.d[1]); arch.position.set(t.b[0], hb, t.b[1]); grp.add(arch);
      const mouth = new TH.Mesh(new TH.CircleGeometry(3.6, 20, 0, Math.PI), new TH.MeshBasicMaterial({ color: 0x05070a, side: TH.DoubleSide }));
      mouth.rotation.y = arch.rotation.y; mouth.position.set(t.b[0] - t.d[0] * 0.6, hb, t.b[1] - t.d[1] * 0.6); grp.add(mouth);
    });
    // les moulins (pales qui tournent au ras du sol, mât au milieu)
    this.mills = Pp.mills.map(m => {
      const hm = H(h, m.c[0], m.c[1]), g = new TH.Group(), wm = new TH.MeshLambertMaterial({ color: 0xfff4e0 }), rm = new TH.MeshLambertMaterial({ color: 0xc45a3a });
      for (let j = 0; j < m.n; j++) {
        const b = j * TAU / m.n, len = m.L - 3, bl = new TH.Mesh(new TH.BoxGeometry(len, 1.6, 1.8), j % 2 ? wm : rm);
        bl.position.set(Math.cos(b) * (3 + len / 2), 1.0, Math.sin(b) * (3 + len / 2)); bl.rotation.y = -b; g.add(bl);
      }
      const hub = new TH.Mesh(new TH.CylinderGeometry(2.8, 3.2, 3, 16), new TH.MeshLambertMaterial({ color: 0x8b5a32 })); hub.position.y = 1.5; g.add(hub);
      const top = new TH.Mesh(new TH.ConeGeometry(3.6, 3.4, 16), rm); top.position.y = 4.6; g.add(top);
      g.position.set(m.c[0], hm, m.c[1]); grp.add(g);
      return { m, g };
    });
    // les blocs qui glissent
    this.sliders = Pp.sliders.map(s => {
      const mesh = new TH.Mesh(new TH.BoxGeometry(s.r[2], 2.4, s.r[3]), new TH.MeshLambertMaterial({ color: 0xffd23f }));
      const st = new TH.Mesh(new TH.BoxGeometry(s.r[2] + 0.1, 0.6, s.r[3] + 0.1), new TH.MeshLambertMaterial({ color: 0x2a2140 })); st.position.y = 0.4; mesh.add(st);
      grp.add(mesh); return { s, mesh };
    });
    // la visée : des points et une pointe
    this.aimG = new TH.Group(); this.aimDots = [];
    const dm = new TH.MeshBasicMaterial({ color: 0xffffff });
    for (let i = 0; i < 14; i++) { const d = new TH.Mesh(new TH.CircleGeometry(0.45, 10), dm.clone()); d.rotation.x = -Math.PI / 2; this.aimG.add(d); this.aimDots.push(d); }
    this.aimHead = new TH.Mesh(new TH.ConeGeometry(1.3, 3, 12), new TH.MeshBasicMaterial({ color: 0xffffff })); this.aimG.add(this.aimHead);
    this.aimG.visible = false; grp.add(this.aimG);
    this.scene.add(grp);
  };

  /* ---------- la caméra ---------- */
  // vue d'ensemble (TV, ou bouton) ou derrière la balle suivie
  V.overview = function () {
    const h = P.HOLES[this.hi]; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    h.floor.forEach(p => p.forEach(q => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }));
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, l: y1 - y0 };
  };
  V.place = function (dt) {
    const h = P.HOLES[this.hi]; if (!h) return;
    let yaw = this.yaw, pitch = this.pitch, dist = this.dist;
    if (this.over || this.mode === 'tv') {
      const o = this.overview();
      if (this.mode === 'tv') { yaw = 0; pitch = 0.95; const tn = Math.tan(this.cam.fov * Math.PI / 360); dist = Math.max(o.l * 1.08 / (2 * tn * this.cam.aspect), o.w * 1.15 / (2 * tn)) + 6; }
      else { pitch = 0.9; dist = Math.max(o.l * 0.95, o.w / this.cam.aspect * 1.1) / Math.tan(this.cam.fov * Math.PI / 360) * 0.62 + 20; }
      this.tgtWant.set(o.x, 2, o.y);
    }
    const k = Math.min(1, dt * 5);
    this.tgt.lerp(this.tgtWant, this.snap ? 1 : k); this.snap = false;
    if (this.cur == null) this.cur = { yaw, pitch, dist };
    let dy = yaw - this.cur.yaw; while (dy > Math.PI) dy -= TAU; while (dy < -Math.PI) dy += TAU;
    this.cur.yaw += dy * k; this.cur.pitch += (pitch - this.cur.pitch) * k; this.cur.dist += (dist - this.cur.dist) * k;
    const c = this.cur, fx = Math.cos(c.yaw), fz = Math.sin(c.yaw);
    this.cam.position.set(this.tgt.x - fx * c.dist * Math.cos(c.pitch), this.tgt.y + c.dist * Math.sin(c.pitch), this.tgt.z - fz * c.dist * Math.cos(c.pitch));
    const ah = this.over || this.mode === 'tv' ? 0 : Math.min(18, c.dist * 0.3);
    this.cam.lookAt(this.tgt.x + fx * ah, this.tgt.y, this.tgt.z + fz * ah);
  };
  V.follow = function (x, y, snap) { const h = P.HOLES[this.hi]; if (!h) return; this.tgtWant.set(x, H(h, x, y) + 1, y); if (snap) this.snap = true; };
  // tirer l'écran (pull = position actuelle - départ, en pixels) → angle du coup dans le monde
  V.shotAngle = function (px, py) {
    const fx = Math.cos(this.cur ? this.cur.yaw : this.yaw), fy = Math.sin(this.cur ? this.cur.yaw : this.yaw);
    const rx = -fy, ry = fx; // la droite de l'écran
    const wx = fx * py + rx * (-px), wy = fy * py + ry * (-px);
    return Math.atan2(wy, wx);
  };

  /* ---------- chaque image ----------
     o : { hi, now, balls: [{ id, x, y, st, t, col, me, name, ghost, glow }], aim: { x, y, a, p }, names } */
  V.frame = function (t, o) {
    if (!this.ok) return;
    const dt = Math.min(0.1, (t - (this.lt || t)) / 1000); this.lt = t;
    if (o.hi == null) { this.renderer.render(this.scene, this.cam); return; }
    this.setHole(o.hi);
    const h = P.HOLES[o.hi], ts = (o.now || 0) / 1000;
    this.flag.rotation.y = Math.sin(t / 500) * 0.25 - 0.3;
    this.mills.forEach(({ m, g }) => { g.rotation.y = -P.millAng(m, ts); });
    this.sliders.forEach(({ s, mesh }) => { const p = P.sliderAt(s, ts), cx = p.x + s.r[2] / 2, cy = p.y + s.r[3] / 2; mesh.position.set(cx, H(h, cx, cy) + 1.2, cy); });
    // les balles
    const seen = {};
    const placed = [];
    (o.balls || []).forEach(b => {
      seen[b.id] = 1;
      const stack = placed.filter(q => Math.hypot(q.x - b.x, q.y - b.y) < 4).length; placed.push(b);
      let e = this.balls[b.id];
      if (!e || e.col !== b.col) {
        if (e) this.scene.remove(e.g);
        const g = new TH.Group();
        const ball = new TH.Mesh(new TH.SphereGeometry(P.R, 24, 16), new TH.MeshLambertMaterial({ color: new TH.Color(b.col).lerp(new TH.Color('#ffffff'), 0.25) }));
        const sh = new TH.Mesh(new TH.CircleGeometry(P.R * 1.1, 20), new TH.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));
        sh.rotation.x = -Math.PI / 2;
        const glow = new TH.Mesh(new TH.RingGeometry(P.R + 1.4, P.R + 2.1, 32), new TH.MeshBasicMaterial({ color: new TH.Color(b.col), transparent: true, opacity: 0.8, depthWrite: false }));
        glow.rotation.x = -Math.PI / 2;
        g.add(ball, sh, glow); this.scene.add(g);
        e = this.balls[b.id] = { g, ball, sh, glow, col: b.col, name: null, tag: null };
      }
      if (b.name !== e.name) { if (e.tag) e.g.remove(e.tag); e.name = b.name; e.tag = b.name ? label(b.name, b.col) : null; if (e.tag) e.g.add(e.tag); }
      const gh = H(h, b.x, b.y);
      e.g.visible = b.st !== 'in';
      let r = 1, dy = 0;
      if (b.st === 'sinking') { const k = Math.min(1, b.t / 0.3); dy = -k * 2.5; r = 1 - k * 0.3; }
      if (b.st === 'splash') { e.g.visible = false; this.splash(b.x, b.y, gh - 1.3, b.key, t); }
      e.g.position.set(b.x, gh, b.y);
      e.ball.position.y = P.R + dy; e.ball.scale.setScalar(r);
      e.ball.material.transparent = !!b.ghost; e.ball.material.opacity = b.ghost ? 0.6 : 1;
      e.sh.position.y = 0.06; e.sh.visible = b.st !== 'sinking';
      e.glow.visible = !!b.glow; if (b.glow) { const k = 0.5 + 0.5 * Math.sin(t / 220); e.glow.position.y = 0.08; e.glow.scale.setScalar(1 + k * 0.35); e.glow.material.opacity = 0.4 + 0.5 * k; }
      if (e.tag) { e.tag.visible = !!o.names && b.st !== 'splash'; const s = this.mode === 'tv' ? 3.8 : 2.4; e.tag.scale.set(s * e.tag.userData.ratio, s, 1); e.tag.position.y = P.R * 2 + 2.2 + (this.mode === 'tv' ? 2 : 0) + stack * s * 1.5; }
    });
    Object.keys(this.balls).forEach(id => { if (!seen[id]) { this.scene.remove(this.balls[id].g); delete this.balls[id]; } });
    // la visée
    const a = o.aim;
    this.aimG.visible = !!(a && a.p > 0.005);
    if (this.aimG.visible) {
      const len = 6 + a.p * 40, cx = Math.cos(a.a), sy = Math.sin(a.a);
      const c = new TH.Color(a.p < 0.45 ? '#7cf08b' : a.p < 0.78 ? '#ffd23f' : '#ff5d5d');
      this.aimDots.forEach((d, i) => {
        const u = 2.6 + (len - 3) * ((i + ((t / 700) % 1)) / this.aimDots.length), x = a.x + cx * u, y = a.y + sy * u;
        d.position.set(x, H(h, x, y) + 0.15, y); d.material.color.copy(c);
      });
      const x = a.x + cx * (len + 1), y = a.y + sy * (len + 1);
      this.aimHead.position.set(x, H(h, x, y) + 0.6, y); this.aimHead.material.color.copy(c);
      this.aimHead.rotation.set(0, 0, 0); this.aimHead.rotateY(-a.a); this.aimHead.rotateZ(-Math.PI / 2);
    }
    // confettis et éclaboussures
    this.fx = this.fx.filter(f => { const k = (t - f.t0) / f.life; if (k >= 1) { this.scene.remove(f.g); return false; } f.up(k); return true; });
    this.place(dt);
    this.renderer.render(this.scene, this.cam);
  };
  V.splash = function (x, z, hy, key, t) {
    if (this.splKey === key) return; this.splKey = key;
    const g = new TH.Group(), rings = [];
    for (let i = 0; i < 3; i++) { const r = new TH.Mesh(new TH.RingGeometry(0.8, 1.2, 24), new TH.MeshBasicMaterial({ color: 0xe6f8ff, transparent: true, side: TH.DoubleSide })); r.rotation.x = -Math.PI / 2; g.add(r); rings.push(r); }
    g.position.set(x, hy + 0.5, z);
    this.scene.add(g);
    this.fx.push({ g, t0: t, life: 800, up: k => rings.forEach((r, i) => { r.scale.setScalar(1 + k * (3 + i * 2.5)); r.material.opacity = 1 - k; }) });
  };
  V.confetti = function (x, y, t) {
    const h = P.HOLES[this.hi], g = new TH.Group(), parts = [], cols = [0xff5d73, 0xffd23f, 0x3fb5ff, 0x7cf08b, 0xff8fd8, 0xffffff];
    for (let i = 0; i < 46; i++) { const m = new TH.Mesh(new TH.PlaneGeometry(0.8, 0.5), new TH.MeshBasicMaterial({ color: cols[i % 6], side: TH.DoubleSide, transparent: true })); const a = Math.random() * TAU, v = 4 + Math.random() * 10; parts.push({ m, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 14 + Math.random() * 12 }); g.add(m); }
    g.position.set(x, H(h, x, y) + 1, y); this.scene.add(g);
    this.fx.push({ g, t0: t, life: 1600, up: k => { const s = k * 1.6; parts.forEach(p => { p.m.position.set(p.vx * s, p.vy * s - 16 * s * s, p.vz * s); p.m.rotation.x += 0.2; p.m.rotation.y += 0.13; p.m.material.opacity = 1 - k; }); } });
  };

  root.PPDraw3D = { View, Replays, supported };
})(this);
