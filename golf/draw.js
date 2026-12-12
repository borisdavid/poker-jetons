/* Trou en Folie ! — dessin du parcours (téléphone et écran TV).
   Le trou (100 × 160) est mis à l'échelle dans la zone donnée ; si la zone est en largeur, il est tourné d'un quart de
   tour (départ à gauche, trou à droite). Le décor fixe est dessiné une fois dans un canvas caché. */
(function (root) {
  const T = root.TF;
  const TAU = Math.PI * 2;

  // le coup en train de rouler, rejoué à partir de ses valeurs (même physique que le joueur qui a tapé)
  function Replays() { this.m = {}; }
  Replays.prototype.pos = function (id, hi, b, now) {
    const s = b.s, h = T.HOLES[hi];
    if (!s || now >= s.at + s.dur) return { x: b.x, y: b.y, st: b.sunk ? 'in' : 'rest' };
    if (now < s.at) return { x: s.x0, y: s.y0, st: 'rest' };
    const key = id + ':' + s.k + ':' + hi + ':' + s.at;
    let r = this.m[id];
    if (!r || r.key !== key) r = this.m[id] = { key, roll: new T.Roll(hi, s.x0, s.y0, s.a, s.p, s.ph) };
    const el = (now - s.at) / 1000, R = r.roll;
    let guard = 0;
    while (!R.res && R.k * T.DT < el && guard++ < 4000) R.step();
    const t = el - R.k * T.DT;
    if (R.res === 'water') return { x: R.x, y: R.y, st: 'splash', t };
    if (R.res === 'sunk') return { x: h.cup[0], y: h.cup[1], st: 'sinking', t };
    return { x: R.x, y: R.y, st: 'roll', moving: true };
  };

  function View(cv, mode) {
    this.cv = cv; this.ctx = cv.getContext('2d'); this.mode = mode || 'phone';
    this.W = 0; this.H = 0; this.dpr = 1; this.area = null; this.rot = false; this.s = 1; this.ox = 0; this.oy = 0;
    this.bg = document.createElement('canvas'); this.bgKey = '';
    this.fx = []; // éclaboussures, confettis
  }
  const V = View.prototype;
  V.size = function (w, h) {
    const dpr = Math.min(2.5, root.devicePixelRatio || 1);
    if (w === this.W && h === this.H && dpr === this.dpr) return;
    this.W = w; this.H = h; this.dpr = dpr;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.bgKey = '';
  };
  // zone { x, y, w, h } en pixels CSS ; rot : 'auto' (tourner si la zone est en largeur), true, false
  V.layout = function (a, rot) {
    const m = 3, ww = T.W + 2 * m, hh = T.H + 2 * m;
    const r = rot === 'auto' || rot == null ? a.w > a.h * 1.08 : !!rot;
    const s = r ? Math.min(a.w / hh, a.h / ww) : Math.min(a.w / ww, a.h / hh);
    const cw = (r ? hh : ww) * s, ch = (r ? ww : hh) * s;
    const ox = a.x + (a.w - cw) / 2, oy = a.y + (a.h - ch) / 2;
    const k = [r, s.toFixed(4), ox.toFixed(1), oy.toFixed(1)].join();
    if (k !== this.lk) { this.lk = k; this.bgKey = ''; }
    this.rot = r; this.s = s; this.ox = ox + m * s; this.oy = oy + m * s;
    this.box = { x: ox, y: oy, w: cw, h: ch };
  };
  // monde → écran (pixels CSS) et l'inverse
  V.toScreen = function (x, y) { return this.rot ? [this.ox + (T.H - y) * this.s, this.oy + x * this.s] : [this.ox + x * this.s, this.oy + y * this.s]; };
  V.toWorld = function (sx, sy) { return this.rot ? [(sy - this.oy) / this.s, T.H - (sx - this.ox) / this.s] : [(sx - this.ox) / this.s, (sy - this.oy) / this.s]; };
  // une direction à l'écran → dans le monde
  V.dirWorld = function (dx, dy) { return this.rot ? [dy, -dx] : [dx, dy]; };
  V.world = function (ctx, dpr) {
    const s = this.s * dpr;
    if (this.rot) ctx.setTransform(0, s, -s, 0, (this.ox + T.H * this.s) * dpr, this.oy * dpr);
    else ctx.setTransform(s, 0, 0, s, this.ox * dpr, this.oy * dpr);
  };

  /* ---------- le décor fixe ---------- */
  function path(ctx, poly) { ctx.beginPath(); poly.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); }
  function zonePath(ctx, z) { ctx.beginPath(); if (z.r) ctx.rect(z.r[0], z.r[1], z.r[2], z.r[3]); else ctx.arc(z.c[0], z.c[1], z.c[2], 0, TAU); }
  V.drawBg = function (hi) {
    const key = hi + '|' + this.W + 'x' + this.H + '|' + this.lk + '|' + this.dpr;
    if (key === this.bgKey) return;
    this.bgKey = key;
    const c = this.bg; c.width = this.cv.width; c.height = this.cv.height;
    const g = c.getContext('2d'), dpr = this.dpr, h = T.HOLES[hi], P = T.prep(hi), rnd = T.rng(hi * 97 + 13);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    this.world(g, dpr);
    // la haie autour
    const m = 3;
    g.fillStyle = '#123323'; g.beginPath(); g.roundRect ? g.roundRect(-m, -m, T.W + 2 * m, T.H + 2 * m, 4) : g.rect(-m, -m, T.W + 2 * m, T.H + 2 * m); g.fill();
    g.save(); g.clip();
    for (let i = 0; i < 260; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(30,80,50,.55)' : 'rgba(8,30,18,.5)'; g.beginPath(); g.arc(rnd() * T.W, rnd() * T.H, 1.5 + rnd() * 3.5, 0, TAU); g.fill(); }
    for (let i = 0; i < 26; i++) { const x = rnd() * T.W, y = rnd() * T.H, col = ['#ff8fd8', '#ffd23f', '#ffffff', '#b78cff'][i % 4]; g.fillStyle = col; for (let k = 0; k < 5; k++) { const a = k * TAU / 5; g.beginPath(); g.arc(x + Math.cos(a) * 0.9, y + Math.sin(a) * 0.9, 0.7, 0, TAU); g.fill(); } g.fillStyle = '#ffb000'; g.beginPath(); g.arc(x, y, 0.5, 0, TAU); g.fill(); }
    g.restore();
    // la pelouse rayée
    h.floor.forEach(poly => {
      g.save(); path(g, poly); g.fillStyle = '#3aa64c'; g.fill(); g.clip();
      g.fillStyle = '#44b556';
      for (let k = -T.H; k < T.W + T.H; k += 12) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 6, 0); g.lineTo(k + 6 - T.H * 0.5, T.H); g.lineTo(k - T.H * 0.5, T.H); g.closePath(); g.fill(); }
      // les zones
      P.zones.forEach(z => {
        g.save(); zonePath(g, z); g.clip();
        if (z.t === 'sand') {
          g.fillStyle = '#e9cf8e'; g.fill();
          g.fillStyle = 'rgba(160,120,60,.35)'; for (let i = 0; i < 120; i++) { g.beginPath(); g.arc((z.r ? z.r[0] + rnd() * z.r[2] : z.c[0] - z.c[2] + rnd() * 2 * z.c[2]), (z.r ? z.r[1] + rnd() * z.r[3] : z.c[1] - z.c[2] + rnd() * 2 * z.c[2]), 0.35, 0, TAU); g.fill(); }
        } else if (z.t === 'water') {
          g.fillStyle = '#2b86d6'; g.fill();
          g.strokeStyle = 'rgba(190,230,255,.45)'; g.lineWidth = 0.6;
          const b = z.r || [z.c[0] - z.c[2], z.c[1] - z.c[2], z.c[2] * 2, z.c[2] * 2];
          for (let i = 0; i < b[2] * b[3] / 70; i++) { const x = b[0] + rnd() * b[2], y = b[1] + rnd() * b[3]; g.beginPath(); g.arc(x, y, 2, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
          // des nénuphars
          for (let i = 0; i < Math.max(1, b[2] * b[3] / 400); i++) { const x = b[0] + 3 + rnd() * (b[2] - 6), y = b[1] + 3 + rnd() * (b[3] - 6); g.fillStyle = '#3fbf6a'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 2.2, 0.4, TAU - 0.2); g.closePath(); g.fill(); }
        } else if (z.t === 'ice') {
          g.fillStyle = '#c8efff'; g.fill();
          g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 0.5;
          const b = z.r; for (let i = 0; i < 26; i++) { const x = b[0] + rnd() * b[2], y = b[1] + rnd() * b[3], l = 3 + rnd() * 6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y - l * 0.5); g.stroke(); }
        } else if (z.t === 'slope') {
          g.fillStyle = 'rgba(10,60,25,.22)'; g.fill();
          const b = z.r, a = Math.atan2(z.a[1], z.a[0]);
          g.strokeStyle = 'rgba(230,255,200,.38)'; g.lineWidth = 1.1; g.lineCap = 'round'; g.lineJoin = 'round';
          for (let y = b[1] + 6; y < b[1] + b[3]; y += 11) for (let x = b[0] + 6; x < b[0] + b[2]; x += 11) {
            g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(-1.6, -2.4); g.lineTo(1.2, 0); g.lineTo(-1.6, 2.4); g.stroke(); g.restore();
          }
        }
        g.restore();
      });
      g.restore();
    });
    // les ponts
    (h.bridges || []).forEach(b => {
      g.fillStyle = '#a8743f'; g.fillRect(b[0], b[1], b[2], b[3]);
      g.strokeStyle = '#6e4521'; g.lineWidth = 0.45; for (let y = b[1] + 2; y < b[1] + b[3]; y += 2.4) { g.beginPath(); g.moveTo(b[0], y); g.lineTo(b[0] + b[2], y); g.stroke(); }
    });
    // le départ
    g.fillStyle = 'rgba(0,40,15,.35)'; g.beginPath(); g.roundRect ? g.roundRect(h.tee[0] - 6, h.tee[1] - 4, 12, 8, 1.5) : g.rect(h.tee[0] - 6, h.tee[1] - 4, 12, 8); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 0.4; g.stroke();
    // les tunnels
    const tcol = ['#ff9a3c', '#b78cff', '#3fe3d6'];
    P.tunnels.forEach((t, i) => {
      g.fillStyle = '#0b1a10'; g.beginPath(); g.arc(t.a[0], t.a[1], 3.2, 0, TAU); g.fill();
      g.strokeStyle = tcol[i % 3]; g.lineWidth = 1.1; g.stroke();
      g.save(); g.translate(t.b[0], t.b[1]); g.rotate(Math.atan2(t.d[1], t.d[0]));
      g.fillStyle = '#0b1a10'; g.beginPath(); g.arc(-0.6, 0, 3.4, Math.PI / 2, Math.PI * 1.5); g.closePath(); g.fill();
      g.strokeStyle = tcol[i % 3]; g.lineWidth = 1.1; g.beginPath(); g.arc(-0.6, 0, 3.4, Math.PI / 2, Math.PI * 1.5); g.stroke();
      g.fillStyle = tcol[i % 3]; g.beginPath(); g.moveTo(5.5, 0); g.lineTo(3.4, -1.6); g.lineTo(3.4, 1.6); g.closePath(); g.fill();
      g.restore();
    });
    // les bordures (bois peint) et les blocs
    g.lineJoin = 'round'; g.lineCap = 'round';
    (h.blocks || []).forEach(poly => { path(g, poly); g.fillStyle = '#8b5a32'; g.fill(); g.strokeStyle = '#5a3418'; g.lineWidth = 3.4; g.stroke(); g.strokeStyle = '#f4e7c9'; g.lineWidth = 2.4; g.stroke();
      g.save(); path(g, poly); g.clip(); g.strokeStyle = 'rgba(90,52,24,.6)'; g.lineWidth = 0.4; for (let y = -T.H; y < T.H * 2; y += 2.2) { g.beginPath(); g.moveTo(0, y); g.lineTo(T.W, y); g.stroke(); } g.restore(); });
    h.floor.forEach(poly => { path(g, poly); g.strokeStyle = '#5a3418'; g.lineWidth = 3.6; g.stroke(); g.strokeStyle = '#f4e7c9'; g.lineWidth = 2.6; g.stroke(); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 0.5; g.stroke(); });
    // les champignons
    P.bumpers.forEach(u => {
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(u[0] + 0.7, u[1] + 0.9, u[2], 0, TAU); g.fill();
      g.fillStyle = '#e8344a'; g.beginPath(); g.arc(u[0], u[1], u[2], 0, TAU); g.fill();
      g.fillStyle = '#fff'; [[0, 0, 0.32], [0.5, -0.4, 0.2], [-0.5, -0.3, 0.22], [-0.3, 0.55, 0.18], [0.5, 0.45, 0.16]].forEach(d => { g.beginPath(); g.arc(u[0] + d[0] * u[2], u[1] + d[1] * u[2], d[2] * u[2], 0, TAU); g.fill(); });
      g.strokeStyle = '#8f1424'; g.lineWidth = 0.5; g.beginPath(); g.arc(u[0], u[1], u[2], 0, TAU); g.stroke();
    });
    // le trou
    g.fillStyle = '#0a0f0b'; g.beginPath(); g.arc(h.cup[0], h.cup[1], T.CUP, 0, TAU); g.fill();
    g.strokeStyle = '#e9f5e9'; g.lineWidth = 0.6; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.arc(h.cup[0] - 0.7, h.cup[1] - 0.7, T.CUP * 0.65, 0, TAU); g.fill();
  };

  /* ---------- chaque image ----------
     o : { hi, now (heure serveur, ms), balls: [{ x, y, st, t, col, me, name, ghost }], aim: { x, y, a, p, col, mine }, glow } */
  V.frame = function (t, o) {
    const ctx = this.ctx, dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    if (o.hi == null || !this.s) return;
    this.drawBg(o.hi);
    ctx.drawImage(this.bg, 0, 0);
    const h = T.HOLES[o.hi], P = T.prep(o.hi), ts = (o.now || 0) / 1000;
    this.world(ctx, dpr);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // les blocs qui glissent
    P.sliders.forEach(s => {
      const p = T.sliderAt(s, ts), w = s.r[2], hh = s.r[3];
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(p.x + 0.7, p.y + 0.9, w, hh);
      ctx.save(); ctx.beginPath(); ctx.rect(p.x, p.y, w, hh); ctx.clip();
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(p.x, p.y, w, hh);
      ctx.fillStyle = '#2a2140'; for (let k = -hh; k < w; k += 4) { ctx.beginPath(); ctx.moveTo(p.x + k, p.y + hh); ctx.lineTo(p.x + k + 2, p.y + hh); ctx.lineTo(p.x + k + 2 + hh, p.y); ctx.lineTo(p.x + k + hh, p.y); ctx.closePath(); ctx.fill(); }
      ctx.restore();
      ctx.strokeStyle = '#2a2140'; ctx.lineWidth = 0.5; ctx.strokeRect(p.x, p.y, w, hh);
    });
    // le drapeau (il flotte)
    {
      const fx = h.cup[0], fy = h.cup[1], wv = Math.sin(t / 260) * 0.8;
      ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + 5, fy + 3); ctx.stroke();
      ctx.strokeStyle = '#f5f5f5'; ctx.lineWidth = 0.55; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 11); ctx.stroke();
      ctx.fillStyle = '#ff5d73'; ctx.beginPath(); ctx.moveTo(fx, fy - 11); ctx.quadraticCurveTo(fx + 3.5, fy - 10.5 + wv, fx + 7, fy - 9.2 + wv); ctx.lineTo(fx, fy - 7); ctx.closePath(); ctx.fill();
    }
    // la visée
    if (o.aim && o.aim.p > 0.005) {
      const a = o.aim, len = 8 + a.p * 46, cx = Math.cos(a.a), sy = Math.sin(a.a);
      const col = a.p < 0.45 ? '#7cf08b' : a.p < 0.78 ? '#ffd23f' : '#ff5d5d';
      ctx.setLineDash([2.2, 2.2]); ctx.lineDashOffset = -t / 60;
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(a.x + 0.5, a.y + 0.6); ctx.lineTo(a.x + cx * len + 0.5, a.y + sy * len + 0.6); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(a.x + cx * 2.5, a.y + sy * 2.5); ctx.lineTo(a.x + cx * len, a.y + sy * len); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = col; ctx.save(); ctx.translate(a.x + cx * len, a.y + sy * len); ctx.rotate(a.a); ctx.beginPath(); ctx.moveTo(2.6, 0); ctx.lineTo(-1.4, -2); ctx.lineTo(-1.4, 2); ctx.closePath(); ctx.fill(); ctx.restore();
      // l'élastique (du côté du doigt)
      if (a.mine) { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x - cx * (4 + a.p * 14), a.y - sy * (4 + a.p * 14)); ctx.stroke(); }
    }
    // les balles
    const balls = (o.balls || []).slice().sort((a, b) => (a.me ? 1 : 0) - (b.me ? 1 : 0));
    balls.forEach(b => {
      if (b.st === 'in') return;
      let r = T.R, x = b.x, y = b.y, al = b.ghost ? 0.55 : 1;
      if (b.st === 'sinking') { const k = Math.min(1, b.t / 0.3); r *= 1 - k * 0.75; al *= 1 - k * 0.6; }
      if (b.st === 'splash') { this.splash(x, y, b.key, t); return; }
      ctx.globalAlpha = al;
      if (b.glow) { const k = 0.5 + 0.5 * Math.sin(t / 220); ctx.strokeStyle = b.col; ctx.lineWidth = 0.6; ctx.globalAlpha = al * (0.35 + 0.5 * k); ctx.beginPath(); ctx.arc(x, y, r + 2.2 + k * 1.4, 0, TAU); ctx.stroke(); ctx.globalAlpha = al; }
      ctx.fillStyle = 'rgba(0,0,0,.32)'; ctx.beginPath(); ctx.arc(x + 0.5, y + 0.7, r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fbfbf6'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = b.col; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(x, y, r - 0.35, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.28, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
    });
    // les pales des moulins (par-dessus les balles)
    P.mills.forEach(m => {
      const a0 = T.millAng(m, ts);
      for (let j = 0; j < m.n; j++) {
        const a = a0 + j * TAU / m.n;
        ctx.save(); ctx.translate(m.c[0], m.c[1]); ctx.rotate(a);
        ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(3 + 0.6, -1.2 + 0.9, m.L - 3, 2.4);
        ctx.fillStyle = '#7a4a26'; ctx.fillRect(2, -0.7, m.L - 2, 1.4);
        ctx.fillStyle = '#fff4e0'; ctx.fillRect(m.L * 0.32, -1.25, m.L * 0.68, 2.5);
        ctx.strokeStyle = '#c45a3a'; ctx.lineWidth = 0.35; for (let k = m.L * 0.32; k < m.L; k += 2.2) { ctx.beginPath(); ctx.moveTo(k, -1.25); ctx.lineTo(k, 1.25); ctx.stroke(); }
        ctx.restore();
      }
      ctx.fillStyle = '#c45a3a'; ctx.beginPath(); ctx.arc(m.c[0], m.c[1], 3, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(m.c[0], m.c[1], 1.3, 0, TAU); ctx.fill();
    });
    // les éclaboussures et confettis
    this.fx = this.fx.filter(f => t - f.t0 < f.life);
    this.fx.forEach(f => {
      const k = (t - f.t0) / f.life;
      if (f.k === 'conf') { f.p.forEach(p => { ctx.fillStyle = p.c; ctx.globalAlpha = 1 - k; ctx.fillRect(f.x + p.vx * k * 14, f.y + p.vy * k * 14 + k * k * 6, 1.1, 1.1); }); ctx.globalAlpha = 1; }
    });
    // les prénoms (à l'écran, toujours droits)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const tags = [];
    if (o.names) balls.slice().reverse().forEach(b => {
      if (b.st === 'in' || b.st === 'splash' || !b.name) return;
      const [sx, sy] = this.toScreen(b.x, b.y), fs = this.mode === 'tv' ? Math.max(13, this.s * 3.2) : 11;
      ctx.font = `800 ${fs}px Nunito, system-ui, sans-serif`; ctx.textAlign = 'center';
      const w = ctx.measureText(b.name).width + 10;
      let yy = sy - T.R * this.s - fs - 4;
      // les étiquettes ne se chevauchent pas (balles au même endroit, au départ)
      for (let k = 0; k < 10; k++) { const hit = tags.find(r => Math.abs(r.x - sx) < (r.w + w) / 2 && Math.abs(r.y - yy) < fs + 6); if (!hit) break; yy = hit.y - fs - 7; }
      tags.push({ x: sx, y: yy, w });
      ctx.globalAlpha = b.ghost ? 0.6 : 0.92; ctx.fillStyle = 'rgba(10,14,30,.75)';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(sx - w / 2, yy, w, fs + 5, 6) : ctx.rect(sx - w / 2, yy, w, fs + 5); ctx.fill();
      ctx.fillStyle = b.col; ctx.fillText(b.name, sx, yy + fs);
      ctx.globalAlpha = 1;
    });
    if (o.aim && o.aim.p > 0.005 && o.aim.pct) {
      const [sx, sy] = this.toScreen(o.aim.x, o.aim.y);
      ctx.font = '900 14px Nunito, system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(10,14,30,.8)'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(sx - 24, sy + T.R * this.s + 8, 48, 20, 8) : ctx.rect(sx - 24, sy + 14, 48, 20); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(Math.round(o.aim.p * 100) + ' %', sx, sy + T.R * this.s + 23);
    }
  };
  // les ronds dans l'eau
  V.splash = function (x, y, key, t) {
    const ctx = this.ctx;
    if (!this.spl || this.spl.key !== key) this.spl = { key, t0: t };
    const k = Math.min(1, (t - this.spl.t0) / 700);
    ctx.strokeStyle = 'rgba(230,248,255,' + (1 - k) + ')'; ctx.lineWidth = 0.6;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(x, y, 1 + k * (3 + i * 2.4), 0, TAU); ctx.stroke(); }
  };
  V.confetti = function (x, y, t) {
    const cols = ['#ff5d73', '#ffd23f', '#3fb5ff', '#7cf08b', '#ff8fd8', '#fff'], p = [];
    for (let i = 0; i < 40; i++) { const a = Math.random() * TAU, v = 0.3 + Math.random(); p.push({ vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.4, c: cols[i % cols.length] }); }
    this.fx.push({ k: 'conf', x, y, t0: t, life: 1400, p });
  };

  root.TFDraw = { View, Replays };
})(this);
