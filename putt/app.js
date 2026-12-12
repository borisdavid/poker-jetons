/* Putt Perché ! — interface téléphone (et ordinateur), en 3D.
   La salle (joueurs, réglages, partie : balles, coups, cartes de score) est synchronisée par transactions. Pour taper,
   on tire en arrière depuis n'importe où sur l'écran (comme un lance-pierre) et on relâche. Le téléphone calcule le
   coup et l'inscrit ; tout le monde le rejoue avec la même physique. La caméra suit la balle ; quand ce n'est pas
   mon tour (ou à deux doigts, clic droit, molette, boutons), on tourne autour et on zoome. */
{
  const T = window.PP, D = window.PPDraw3D;
  const qs = new URLSearchParams(location.search);
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const store = {
    get(k, d) { try { const v = localStorage.getItem('pp.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('pp.' + k, JSON.stringify(v)); } catch (e) {} }
  };
  let myId = qs.get('id') || store.get('id', null);
  if (!myId) { myId = Array.from({ length: 12 }, () => ALPHA[Math.random() * ALPHA.length | 0]).join(''); store.set('id', myId); }
  if (window.Chat) Chat.me(myId);

  let S = null, room = null, code = null, connected = false, pendingCreate = null, pendingName = null;
  let solo = null;          // partie seul, sans salle : { S }
  const ui = { sheet: null };
  const $app = document.getElementById('app');
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const cur = () => solo ? solo.S : S;
  const me = () => solo ? 'me' : myId;
  const nm = id => esc(cur() ? T.nameOf(cur(), id) : '?');
  const now = () => Sync.now();
  const isHost = () => S && S.hostId === myId;
  const SILENT = { silent: true };
  const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
  const sw = col => `<span class="sw" style="--c:${T.COLS[col] ? T.COLS[col][0] : '#888'}"></span>`;
  const swId = id => `<span class="sw" style="--c:${cur() ? T.colOf(cur(), id) : '#888'}"></span>`;
  const clone = o => JSON.parse(JSON.stringify(o));
  const vib = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  function toast(msg) {
    document.querySelectorAll('.toast').forEach(t => t.remove());
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  }

  const view = new D.View('phone'), cv = view.cv;
  const replays = new D.Replays();

  /* ---------- Synchronisation ---------- */
  function onState(s) {
    if (!s || !s.code) {
      if (S) { toast('La salle a été fermée.'); leave(); return; }
      if (pendingCreate) { const c = pendingCreate; pendingCreate = null; room.set(c); return; }
      toast('Salle introuvable : vérifie le code.'); leave(); return;
    }
    if (pendingCreate) {
      if (s.hostId !== myId) { const c = pendingCreate; pendingCreate = null; createRoom(c.players[0].name); return; }
      pendingCreate = null;
    }
    S = s;
    if (pendingName && !T.player(S, myId)) {
      const n = pendingName; pendingName = null;
      commit(st => T.join(st, myId, n)).then(ok => { if (!ok) render(); });
      return;
    }
    pendingName = null;
    render();
  }
  // fn(copie, heure serveur) modifie la copie ; renvoyer false annule sans message
  function commit(fn, quiet) {
    if (solo) { try { if (fn(solo.S, now()) !== false) render(); } catch (e) { if (!quiet) toast(e.user ? e.message : 'Erreur : ' + e.message); return Promise.resolve(false); } return Promise.resolve(true); }
    if (!S || !room) return Promise.resolve(false);
    return room.commit(c => {
      const next = clone(c);
      if (fn(next, now()) === false) throw SILENT;
      next.v = c.v + 1; next.ts = Date.now();
      return next;
    }).then(r => {
      if (!r.ok) { if (r.error && !r.error.silent && !quiet) toast(r.error.user ? r.error.message : 'Erreur : ' + (r.error.message || r.error)); return false; }
      render(); return true;
    });
  }
  function newCode() { return Array.from({ length: 4 }, () => ALPHA[Math.random() * ALPHA.length | 0]).join(''); }
  function createRoom(name) { const c = newCode(), s = T.newRoom(c, myId, name, Date.now()); s.players[0].col = store.get('col', 0); enterRoom(c, null, s); }
  let offs = [];
  function enterRoom(c, asName, create) {
    if (room) { offs.forEach(f => f()); room.close(); }
    solo = null;
    code = c; S = null; pendingName = asName || null; pendingCreate = create || null; connected = false;
    store.set('room', c);
    if (location.hash !== '#' + c) history.replaceState(null, '', location.pathname + location.search + '#' + c);
    room = Sync.open(c, {
      onState, onConn: on => { connected = on; document.querySelectorAll('.dot').forEach(d => d.classList.toggle('on', on)); },
      onError: e => { toast(/permission/i.test(String(e && (e.code || e.message))) ? 'Accès refusé par la base de données.' : 'Problème de connexion au serveur.'); leave(); }
    });
    offs = [room.sub('aim', m => { others = m; })];
    render(); keepAwake();
  }
  function leave() {
    if (room) { offs.forEach(f => f()); offs = []; room.close(); room = null; }
    S = null; code = null; connected = false; ui.sheet = null; pendingCreate = null; solo = null;
    store.set('room', null);
    history.replaceState(null, '', location.pathname + location.search);
    render();
  }
  let wake = null;
  async function keepAwake() { try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && (code || solo)) { keepAwake(); if (room) room.reconnect(); } });

  /* ---------- La partie ---------- */
  const game = () => { const St = cur(); return St && St.game; };
  const inGame = () => { const g = game(); return g && !g.over && g.ids.includes(me()) ? g : null; };
  let pend = null;          // mon coup, affiché tout de suite en attendant que la salle l'inscrive
  let others = null;        // la visée d'un autre joueur, en direct
  function ballOf(g, id) {
    const b = g.balls[id]; if (!b) return null;
    if (pend && id === me() && pend.g === g.id && pend.h === g.h && b.k < pend.b.k) return pend.b;
    return b;
  }
  function myTurn() { const g = inGame(); if (!g || (pend && pend.g === g.id && pend.h === g.h && g.balls[me()] && g.balls[me()].k < pend.b.k)) return false; return T.canShoot(g, me(), now()); }

  // taper : je calcule le résultat ici (même calcul que la salle) pour le montrer sans attendre
  function doShot(a, p) {
    const g = inGame(); if (!g || !myTurn()) return;
    const b = g.balls[me()], sh = T.shotOf(a, p, now() / 1000);
    const copy = clone({ game: g }), t = now();
    try { T.shoot(copy, me(), b.k, sh, t); } catch (e) { toast(e.message); return; }
    pend = { g: g.id, h: g.h, b: copy.game.balls[me()] };
    vib(18); aim = null; kbAim.on = false;
    if (room) room.pub('aim', { id: me(), k: -1 });
    commit(s => { if (!s.game || s.game.id !== g.id || s.game.h !== g.h) return false; return T.shoot(s, me(), b.k, sh, t) === false ? false : undefined; })
      .then(ok => { if (!ok) pend = null; });
  }

  // tâche de fond : passer au trou suivant quand l'heure est venue
  setInterval(() => {
    const St = cur(), g = St && St.game; if (!g || g.over) return;
    if (g.next && now() >= g.next) { const h = g.h; commit(s => T.advance(s, now(), h) ? undefined : false, true); }
  }, 400);

  /* ---------- Viser : tirer en arrière et relâcher ---------- */
  let aim = null;           // { sx, sy, a, p } pendant que je tire
  const kbAim = { on: false, a: -Math.PI / 2, p: 0.4, key: '' };
  let sentAim = 0;
  function maxDrag() { return Math.max(110, Math.min(260, Math.min(view.W, view.H) * 0.42)); }
  // un doigt : viser (si c'est mon tour) sinon tourner autour ; deux doigts : tourner et zoomer ; clic droit : tourner
  const ptrs = new Map();
  let orbit = null, pinch = null;
  function bindField(el) {
    el.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (er) {}
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) {
        if (aim) { aim = null; if (room) room.pub('aim', { id: me(), k: -1 }); }
        const [p1, p2] = [...ptrs.values()]; pinch = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y), mx: (p1.x + p2.x) / 2, dist: view.dist }; orbit = null; return;
      }
      if (ptrs.size > 2) return;
      if (myTurn() && e.button !== 2) { aim = { id: e.pointerId, sx: e.clientX, sy: e.clientY, a: 0, p: 0 }; kbAim.on = false; }
      else orbit = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    el.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && ptrs.size >= 2) {
        const [p1, p2] = [...ptrs.values()], d = Math.hypot(p1.x - p2.x, p1.y - p2.y), mx = (p1.x + p2.x) / 2;
        view.dist = Math.max(12, Math.min(140, pinch.dist * pinch.d / Math.max(20, d)));
        view.yaw += (mx - pinch.mx) * 0.008; pinch.mx = mx; view.over = false; return;
      }
      if (orbit && orbit.id === e.pointerId) {
        view.yaw += (e.clientX - orbit.x) * 0.008; view.pitch = Math.max(0.12, Math.min(1.4, view.pitch + (e.clientY - orbit.y) * 0.005));
        orbit.x = e.clientX; orbit.y = e.clientY; view.over = false; return;
      }
      if (!aim || aim.id !== e.pointerId) return;
      const px = e.clientX - aim.sx, py = e.clientY - aim.sy, d = Math.hypot(px, py);
      const p = Math.min(1, d / maxDrag());
      if (d > 4) aim.a = view.shotAngle(px, py);
      if (Math.floor(p * 20) !== Math.floor(aim.p * 20) && p > 0.02) vib(3);
      aim.p = p;
      pubAim(aim.a, aim.p);
    });
    const up = e => {
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (orbit && orbit.id === e.pointerId) orbit = null;
      if (!aim || aim.id !== e.pointerId) return;
      const a = aim; aim = null;
      if (a.p >= 0.03 && myTurn() && e.type === 'pointerup') doShot(a.a, a.p);
      else if (room) room.pub('aim', { id: me(), k: -1 });
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', e => { e.preventDefault(); view.dist = Math.max(12, Math.min(140, view.dist * Math.exp(e.deltaY * 0.0012))); view.over = false; }, { passive: false });
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  function pubAim(a, p) {
    const t = performance.now(); if (!room || t - sentAim < 110) return; sentAim = t;
    const g = inGame(); if (!g) return;
    room.pub('aim', { id: me(), k: g.balls[me()].k, h: g.h, a: Math.round(a * 1000) / 1000, p: Math.round(p * 100) / 100, t: now() });
  }
  // au clavier : ← → pour viser, ↑ ↓ pour la force, espace pour taper
  const held = {};
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (!inGame()) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const map = { ArrowLeft: 'l', q: 'l', a: 'l', ArrowRight: 'r', d: 'r', ArrowUp: 'u', z: 'u', w: 'u', ArrowDown: 'n', s: 'n' };
    if (map[k]) { held[map[k]] = true; e.preventDefault(); kbStart(); return; }
    if ((k === ' ' || k === 'Enter') && !e.repeat && !e.target.closest('button')) {
      e.preventDefault();
      if (!myTurn()) return;
      if (!kbAim.on) { kbStart(); return; }
      doShot(kbAim.a, kbAim.p);
    }
  });
  document.addEventListener('keyup', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; const m = { ArrowLeft: 'l', q: 'l', a: 'l', ArrowRight: 'r', d: 'r', ArrowUp: 'u', z: 'u', w: 'u', ArrowDown: 'n', s: 'n' }[k]; if (m) held[m] = false; });
  window.addEventListener('blur', () => { for (const k in held) held[k] = false; });
  function kbStart() {
    const g = inGame(); if (!g || !myTurn()) return;
    const key = g.id + ':' + g.h + ':' + g.balls[me()].k;
    if (kbAim.key !== key) { const b = g.balls[me()], h = T.HOLES[T.holeOf(g)]; kbAim.key = key; kbAim.a = pathYaw(T.holeOf(g), b.x, b.y); kbAim.p = Math.min(0.6, Math.max(0.15, Math.sqrt(Math.hypot(h.cup[0] - b.x, h.cup[1] - b.y) * 44) / T.VMAX)); }
    kbAim.on = true;
  }
  let lastKb = 0;
  function kbTick(t) {
    const dt = Math.min(0.1, (t - (lastKb || t)) / 1000); lastKb = t;
    if (!kbAim.on) return;
    if (!myTurn()) { kbAim.on = false; return; }
    // ← → tournent la flèche (et la caméra derrière elle)
    if (held.l) kbAim.a -= 1.2 * dt;
    if (held.r) kbAim.a += 1.2 * dt;
    view.yaw = kbAim.a; view.over = false;
    if (held.u) kbAim.p = Math.min(1, kbAim.p + 0.45 * dt);
    if (held.n) kbAim.p = Math.max(0.03, kbAim.p - 0.45 * dt);
    if (held.l || held.r || held.u || held.n) pubAim(kbAim.a, kbAim.p);
  }

  /* ---------- Les annonces ---------- */
  const seen = {};
  let wasTurn = false;
  function pop(msg, cls, sub) {
    const el = document.getElementById('pop'); if (!el) return;
    el.innerHTML = esc(msg) + (sub ? `<small>${esc(sub)}</small>` : ''); el.className = 'popmsg show ' + (cls || '');
    clearTimeout(pop.t); pop.t = setTimeout(() => { el.className = 'popmsg'; }, 2000);
  }
  function announce(g, t) {
    const St = cur(), n = now(), par = T.HOLES[T.holeOf(g)].par;
    g.ids.forEach(id => {
      const b = ballOf(g, id); if (!b || !b.s) return;
      const key = g.id + ':' + g.h + ':' + id + ':' + b.s.k;
      if (seen[key]) return;
      const end = b.s.at + b.s.dur;
      if (n < end) return;
      seen[key] = 1;
      if (n - end > 2500) return;
      const mine = id === me(), who = T.nameOf(St, id);
      if (b.s.res === 'sunk') {
        const w = T.scoreWord(b.n, par);
        const h = T.HOLES[T.holeOf(g)]; view.confetti(h.cup[0], h.cup[1], t);
        if (mine) { vib([40, 30, 90]); pop(w === 'Par' ? 'Dans le trou !' : w, '', plural(b.n, 'coup') + (w === 'Par' ? ' · le par' : '')); }
        else pop(who + ' : ' + (w === 'Par' ? 'dans le trou' : w), '', plural(b.n, 'coup'));
      } else if (b.s.res === 'water') { if (mine) vib(120); pop(mine ? 'Plouf !' : who + ' : plouf !', 'warn', '+1 coup de pénalité, on rejoue d’où on était'); }
      else if (b.gave) { pop(mine ? 'Balle ramassée' : who + ' ramasse sa balle', 'warn', T.MAXN + ' coups au plus par trou'); }
    });
    const mt = myTurn();
    if (mt && !wasTurn && g.mode === 'turn' && g.ids.length > 1) { vib(35); pop('À toi !', '', ''); }
    wasTurn = mt;
  }

  /* ---------- Dessin ---------- */
  // vers où regarder : le chemin le plus court jusqu'au trou (en contournant les murs), une vingtaine d'unités plus loin
  function pathYaw(hi, x, y) {
    const f = T.field(hi), h = T.HOLES[hi];
    let px = x, py = y;
    for (let i = 0; i < 12; i++) {
      let best = null;
      for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, nx = px + Math.cos(a) * 2.5, ny = py + Math.sin(a) * 2.5, v = f.at(nx, ny); if (!best || v < best.v) best = { v, x: nx, y: ny }; }
      px = best.x; py = best.y;
      if (Math.hypot(px - h.cup[0], py - h.cup[1]) < 4) break;
    }
    if (Math.hypot(px - x, py - y) < 3) { px = h.cup[0]; py = h.cup[1]; }
    return Math.atan2(py - y, px - x);
  }
  let camKey = '', powKey = '';
  function loop(t) {
    requestAnimationFrame(loop);
    kbTick(t);
    const slot = document.getElementById('slot');
    if (!slot || !view.ok) return;
    if (cv.parentNode !== slot) slot.appendChild(cv);
    const W = slot.clientWidth, H = slot.clientHeight;
    if (!W || !H) return;
    view.size(W, H);
    const g = game(); if (!g || g.over) return;
    const St = cur(), hi = T.holeOf(g), n = now();
    announce(g, t);
    const turnId = g.mode === 'turn' ? g.turn : null, mt = myTurn();
    let moving = null;
    const balls = g.ids.map(id => {
      const b = ballOf(g, id); if (!b) return null;
      const p = replays.pos(id, hi, b, n);
      if (p.moving && (!moving || id === me())) moving = { id, ...p };
      return { id, ...p, key: id + b.k, col: T.colOf(St, id), me: id === me(), name: g.ids.length > 1 ? T.nameOf(St, id) : '', ghost: id !== me() && turnId && id !== turnId && !p.moving, glow: id === me() && mt };
    }).filter(Boolean);
    // la caméra : la balle qui roule, sinon la mienne quand c'est à moi, sinon celle du joueur dont c'est le tour
    const mb = ballOf(g, me());
    const focusId = moving ? moving.id : mt || !turnId || g.balls[me()] && g.balls[me()].done === false && g.mode !== 'turn' ? me() : turnId;
    const fb = balls.find(b => b.id === focusId) || balls.find(b => b.me) || balls[0];
    const ck = g.id + ':' + g.h + ':' + (mt ? 'me' + (mb ? mb.k : '') : 'x');
    if (ck !== camKey) {
      const newHole = camKey.split(':').slice(0, 2).join(':') !== g.id + ':' + g.h;
      camKey = ck;
      if (fb && (mt || newHole)) { view.yaw = pathYaw(hi, fb.x, fb.y); view.over = false; if (newHole) { view.pitch = 0.62; view.dist = 52; } }
      if (newHole) { view.setHole(hi); if (fb) view.follow(fb.x, fb.y, true); }
    }
    if (fb && fb.st !== 'in') view.follow(fb.x, fb.y);
    let a = null;
    if (aim && mb && mt && aim.p > 0) a = { x: mb.x, y: mb.y, a: aim.a, p: aim.p };
    else if (kbAim.on && mb && mt) a = { x: mb.x, y: mb.y, a: kbAim.a, p: kbAim.p };
    else if (others && others.id !== me() && others.k >= 0 && others.h === g.h && n - others.t < 1500) {
      const ob = g.balls[others.id];
      if (ob && ob.k === others.k && !ob.done && (!ob.s || n >= ob.s.at + ob.s.dur)) a = { x: ob.x, y: ob.y, a: others.a, p: others.p };
    }
    view.frame(t, { hi, now: n, balls, aim: a, names: g.ids.length > 1 });
    const pw = document.getElementById('pow');
    const pk = a && (aim || kbAim.on) && mt ? String(Math.round(a.p * 100)) : '';
    if (pw && pk !== powKey) { powKey = pk; pw.classList.toggle('on', !!pk); if (pk) { pw.querySelector('b').textContent = pk + ' %'; pw.querySelector('i').style.width = pk + '%'; pw.querySelector('i').style.background = a.p < 0.45 ? '#7cf08b' : a.p < 0.78 ? '#ffd23f' : '#ff5d5d'; } }
    hud(g);
  }
  requestAnimationFrame(loop);

  // le haut et le bas de l'écran de jeu
  let hudKey = '', barKey = '', endKey = '';
  function hud(g) {
    const St = cur(), hi = T.holeOf(g), h = T.HOLES[hi], n = now();
    const mb = g.balls[me()] || {};
    const mt = myTurn();
    let line;
    if (g.next) line = '';
    else if (n < g.ready && !g.balls[me()].k && !Object.values(g.balls).some(b => b.k)) line = `<b>Trou ${g.h + 1}</b> · c’est parti !`;
    else if (mt) line = `<b class="go">À toi de jouer !</b> <span class="tch">Tire en arrière puis relâche · 2 doigts : caméra</span><span class="kbd">Glisse à la souris (clic droit : caméra), ou <kbd>←</kbd><kbd>→</kbd> viser · <kbd>↑</kbd><kbd>↓</kbd> force · <kbd>Espace</kbd> taper</span>`;
    else if (mb.done) line = mb.sunk ? `Dans le trou en ${plural(mb.n, 'coup')} · on attend les autres` : 'Balle ramassée · on attend les autres';
    else if (g.mode === 'turn' && g.turn) {
      const wait = Math.max(g.ready, 0), long = n - wait > 40000;
      line = `Au tour de ${swId(g.turn)}<b>${nm(g.turn)}</b>${long && (isHost() || solo) ? ` <button class="btn-small skip" data-a="skip" data-id="${esc(g.turn)}">Passer</button>` : ''}`;
    } else line = 'Ta balle roule…';
    const html = `<div class="hrow"><div class="hole"><span class="hn">Trou ${g.h + 1}<small>/${g.list.length}</small></span><span class="ht">${esc(h.name)}</span></div>
      <div class="par">Par ${h.par}<small>${mb.n != null ? plural(mb.n, 'coup') : ''}</small></div></div><div class="tline">${line}</div>`;
    const el = document.getElementById('hudin');
    if (el && html !== hudKey) { hudKey = html; el.innerHTML = html; }
    // le bas : les scores
    const bar = document.getElementById('bbin');
    if (bar) {
      const rows = g.ids.map(id => { const s = T.standing(g, id), b = g.balls[id]; return { id, t: s.t, rel: s.rel, b }; });
      const b2 = rows.map(r => `<span class="sc ${r.id === me() ? 'me' : ''} ${g.mode === 'turn' && g.turn === r.id && !g.next ? 'turn' : ''}">${swId(r.id)}<span class="scn">${nm(r.id)}</span><b>${r.t}</b>${r.b && r.b.done ? (r.b.sunk ? '⛳' : '✕') : ''}</span>`).join('');
      if (b2 !== barKey) { barKey = b2; bar.innerHTML = b2; }
    }
    // fin du trou : le récapitulatif
    const end = document.getElementById('hend');
    if (end) {
      let e2 = '';
      if (g.next && n >= (g.hend || 0)) {
        const last = g.h + 1 >= g.list.length, left = Math.max(0, Math.ceil((g.next - n) / 1000));
        const rows = g.ids.map(id => ({ id, v: g.cards[id][g.h] })).sort((a, b) => a.v - b.v);
        e2 = `<div class="kicker">Trou ${g.h + 1} · ${esc(h.name)} · par ${h.par}</div><ul class="list">${rows.map(r => `<li>${swId(r.id)}<span class="grow">${nm(r.id)}${r.id === me() ? ' <span class="mut small">(toi)</span>' : ''}</span><span class="mut small">${esc(g.balls[r.id] && g.balls[r.id].gave ? 'ramassée' : T.scoreWord(r.v, h.par))}</span><span class="pts">${r.v}</span></li>`).join('')}</ul>
          <p class="next">${last ? 'Les résultats' : 'Trou suivant'} dans ${left} s</p>`;
      }
      if (e2 !== endKey) { endKey = e2; end.innerHTML = e2; end.classList.toggle('on', !!e2); }
    }
  }

  /* ---------- Écrans ---------- */
  let viewKey = '';
  function render() {
    const St = cur(), g = St && St.game;
    const key = g && !g.over && St && (solo || T.player(St, myId)) && g.ids.includes(me()) ? 'play' + g.id : '';
    if (key && key === viewKey && !ui.sheet && !document.querySelector('.sheet-bg')) return;
    if (key !== viewKey) { aim = null; kbAim.on = false; }
    viewKey = key; hudKey = barKey = endKey = '';
    if (key) $app.innerHTML = playView();
    else if (solo) $app.innerHTML = `<div class="wrap">${resultView()}</div>`;
    else if (!code) $app.innerHTML = home();
    else if (!S) $app.innerHTML = `${topbar()}<div class="wrap"><p class="mut" style="text-align:center;margin-top:60px">Connexion à la salle ${esc(code)}…</p></div>`;
    else if (!T.player(S, myId)) $app.innerHTML = topbar() + `<div class="wrap">${joinForm()}</div>`;
    else if (g && g.over) $app.innerHTML = topbar() + `<div class="wrap">${resultView()}</div>`;
    else $app.innerHTML = topbar() + `<div class="wrap">${lobby()}</div>`;
    if (ui.sheet) $app.insertAdjacentHTML('beforeend', `<div class="sheet-bg" data-a="close"><div class="sheet" data-stop>${sheet()}</div></div>`);
    const q = document.getElementById('qrimg'); if (q) drawQR(q);
    const f = document.getElementById('field'); if (f) bindField(f);
    document.body.classList.toggle('playing', !!key);
  }
  function topbar() {
    return `<div class="top"><button class="code" data-a="share" aria-label="Partager la salle"><span class="dot ${connected ? 'on' : ''}"></span>${esc(code)}</button><span class="grow"></span>
      <button class="ico" data-a="rules" aria-label="Règles">?</button><button class="ico" data-a="menu" aria-label="Menu">⋯</button></div>`;
  }
  const logo = `<div class="logo" aria-hidden="true"><svg viewBox="0 0 320 170" class="art">
    <defs><linearGradient id="isl" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#6a4f7a"/><stop offset="1" stop-color="#3d2d52"/></linearGradient></defs>
    <g class="cl" fill="#fff" opacity=".85"><ellipse cx="44" cy="40" rx="26" ry="10"/><ellipse cx="62" cy="34" rx="16" ry="10"/><ellipse cx="270" cy="56" rx="30" ry="10"/><ellipse cx="252" cy="50" rx="16" ry="9"/></g>
    <g class="isle"><path d="M40 98 L160 66 L290 92 L170 128Z" fill="#46b957"/><path d="M40 98 L170 128 L290 92 L290 102 L170 140 L40 108Z" fill="#f6ead0"/><path d="M48 110 L170 142 L284 104 L230 150 L170 168 L100 150Z" fill="url(#isl)"/>
      <path d="M70 97 L160 73 L174 77 L84 101Z" fill="#3ba84d"/><path d="M120 108 L210 82 L226 86 L136 112Z" fill="#3ba84d"/>
      <ellipse cx="212" cy="96" rx="11" ry="5" fill="#07090b"/><line x1="212" y1="96" x2="212" y2="36" stroke="#fff" stroke-width="3"/><path d="M212 36 L240 44 L212 54Z" fill="#ff4f6d"/>
      <circle cx="100" cy="104" r="8" fill="#ffd23f"/><circle cx="97" cy="101" r="2.6" fill="#fff"/><path d="M110 100 Q150 76 198 94" stroke="#fff" stroke-width="3" stroke-dasharray="5 6" fill="none" stroke-linecap="round"/></g></svg>
    <div class="word">Putt Perché !</div></div>`;
  function home() {
    const name = store.get('name', '');
    const h = (location.hash || '').replace('#', '').toUpperCase();
    const inv = /^[A-Z0-9]{4,6}$/.test(h) ? h : '';
    return `<div class="wrap${inv ? ' inv' : ''}"><div class="hero"><h1 class="sr">Putt Perché !</h1>${logo}<p>Du minigolf en 3D sur des parcours suspendus dans le ciel :<br>tire en arrière, relâche… <b>et vise le trou</b>.</p></div>
      ${inv ? `
      <div class="panel invite"><div class="kick">Tu es invité·e à rejoindre la partie</div><div class="bigcode">${esc(inv)}</div>
        <label for="nm">Ton prénom</label><input id="nm" maxlength="16" autocomplete="given-name" value="${esc(name)}" placeholder="ex. Camille" data-enter="join"><input id="jc" type="hidden" value="${esc(inv)}">
        <div style="margin-top:14px"><button class="btn-main" data-a="join">Rejoindre la partie</button></div></div>
      <button class="linkish" data-a="create">Pas invité·e ? Créer une nouvelle partie</button>` : `
      <div class="panel"><label for="nm" style="margin-top:0">Ton prénom</label><input id="nm" maxlength="16" autocomplete="given-name" value="${esc(name)}" placeholder="ex. Camille"></div>
      <div class="panel"><div class="opt-t">Rejoindre des amis</div><p class="opt-d">Entre le code de leur partie (ou ouvre le lien qu’ils t’ont envoyé).</p><div class="row"><input id="jc" maxlength="6" autocapitalize="characters" value="${esc(h)}" placeholder="ABCD" style="text-transform:uppercase;letter-spacing:.14em;font-weight:800"><button class="btn-main" data-a="join" style="flex:none;width:auto">Rejoindre</button></div></div>
      <div class="or">ou</div>
      <div class="panel"><div class="opt-t">Nouvelle partie</div><p class="opt-d">Tu la crées, puis tu invites les autres avec le lien ou le QR code.</p><button class="btn-main" data-a="create">Créer une partie</button></div>`}
      <div class="row"><button class="btn-soft" data-a="soloask">Jouer seul</button><button class="btn-line" data-a="rules">Les règles</button></div>
      <p class="mut small" style="text-align:center;margin-top:22px">9 trous · 1 à 8 joueurs · chacun son tour ou tous en même temps · écran TV facultatif</p></div>`;
  }
  function joinForm() {
    const g = S.game, playing = g && !g.over;
    return `<div class="panel" style="margin-top:30px"><h2 style="margin-top:0">Rejoindre la partie</h2>
      <label for="jn">Ton prénom</label><input id="jn" maxlength="16" value="${esc(store.get('name', ''))}" placeholder="ex. Camille">
      <div style="margin-top:14px"><button class="btn-main" data-a="joinname">Entrer</button></div>
      ${playing ? `<p class="mut small">La partie a commencé (trou ${g.h + 1} sur ${g.list.length}) : tu joues à partir du prochain coup, les trous déjà joués comptent ${T.MAXN} coups.</p>` : ''}
      <p class="mut small">${plural(S.players.length, 'joueur')} déjà là : ${S.players.map(p => esc(p.name)).join(', ')}</p></div>`;
  }
  function chips(a, opts, curV, dis) {
    return `<div class="chips">${opts.map(([v, l]) => `<button class="chip ${String(curV) === String(v) ? 'on' : ''}" data-a="${a}" data-v="${v}" ${dis ? 'disabled' : ''}>${l}</button>`).join('')}</div>`;
  }
  function settingsPanel(st, dis, pre) {
    pre = pre || '';
    const modes = pre ? '' : `<div class="kicker" style="margin-top:16px">Qui joue quand ?</div>${chips(pre + 'mode', [['turn', 'Chacun son tour'], ['free', 'Tous en même temps']], st.mode, dis)}
      <p class="mut small" style="margin:8px 0 0">${st.mode === 'turn' ? 'Un coup chacun, à tour de rôle ; le meilleur du trou précédent commence.' : 'Chacun tape dès que sa balle s’arrête : plus rapide à beaucoup.'}</p>`;
    return `<div class="panel"><div class="kicker">Le parcours</div>${chips(pre + 'holes', Object.keys(T.HOLECOUNTS).map(k => [k, T.HOLECOUNTS[k]]), st.holes, dis)}
      <p class="mut small" style="margin:8px 0 0">${st.holes >= 9 ? 'Les 9 trous dans l’ordre, du plus simple au Grand Huit.' : 'Tirés au hasard parmi les 9, dans l’ordre du parcours.'}</p>
      ${modes}</div>`;
  }
  function players() {
    const list = T.participants(S);
    return `<ul class="list">${list.map(p => { return `<li>${p.id === myId ? `<button class="swb" data-a="colors" aria-label="Changer de couleur">${sw(p.col)}</button>` : sw(p.col)}
      <span class="grow">${esc(p.name)}${p.id === myId ? ' <span class="mut small">(toi)</span>' : ''}${p.id === S.hostId ? ' <span class="tag">hôte</span>' : ''}</span>
      ${isHost() && p.id !== myId ? `<button class="btn-small ico" data-a="kick" data-id="${p.id}" aria-label="Retirer ${esc(p.name)}" style="background:none;color:var(--mut)">×</button>` : ''}</li>`; }).join('')}</ul>`;
  }
  function lobby() {
    const st = { ...T.DEF, ...S.settings };
    return `<div class="panel" style="text-align:center"><div class="kicker">La partie</div>
        <p class="disp" style="font-size:30px;margin:4px 0">Code <span style="letter-spacing:.1em">${esc(S.code)}</span></p>
        <p class="mut small" style="margin:0">Les autres scannent le QR code ou tapent le code sur la même page.</p>
        <img id="qrimg" class="qr" alt="QR code pour rejoindre">
        <div class="row"><button class="btn-soft" data-a="share">Partager le lien</button><button class="btn-soft" data-a="tv">Écran TV</button></div>
        <p class="mut small" style="margin:10px 0 0">Facultatif : l’écran TV montre le parcours en grand et les scores.</p></div>
      <h2>Les joueurs (${T.participants(S).length})</h2>${players()}
      <p class="mut small" style="margin:6px 0 0">Touche ta pastille pour changer la couleur de ta balle.</p>
      ${settingsPanel(st, !isHost())}
      ${isHost() ? `<button class="btn-main" data-a="start">Premier trou !</button>` : `<p class="mut" style="text-align:center">${nm(S.hostId)} lance la partie.</p>`}`;
  }
  function card(g) {
    const St = cur(), rk = T.ranking(St);
    const pars = g.list.map(i => T.HOLES[i].par);
    return `<div class="card"><table><thead><tr><th></th>${g.list.map((x, i) => `<th>${i + 1}</th>`).join('')}<th>Tot.</th></tr>
      <tr class="parr"><td>Par</td>${pars.map(p => `<td>${p}</td>`).join('')}<td>${pars.reduce((a, b) => a + b, 0)}</td></tr></thead>
      <tbody>${rk.map(r => `<tr class="${r.id === me() ? 'me' : ''}"><td class="nmc">${swId(r.id)}${esc(r.name)}</td>${g.list.map((x, i) => { const v = g.cards[r.id][i]; const cls = v == null ? '' : v === 1 ? 'ace' : v < pars[i] ? 'under' : v > pars[i] ? 'over' : ''; return `<td class="${cls}">${v == null ? (i === g.h && !g.over ? (g.balls[r.id] ? '<span class="mut">' + g.balls[r.id].n + '</span>' : '') : '·') : v}</td>`; }).join('')}<td><b>${T.standing(g, r.id).t}</b></td></tr>`).join('')}</tbody></table></div>`;
  }
  function resultView() {
    const St = cur(), g = St.game, rk = T.ranking(St);
    const best = rk[0], ties = rk.filter(r => r.t === best.t);
    const parAll = T.parSum(g, g.list.length);
    const title = ties.length > 1 ? 'Égalité en tête !' : best.id === me() ? 'Tu gagnes !' : esc(best.name) + ' gagne !';
    return `<div class="result pop"><div class="kicker">${plural(g.list.length, 'trou')} · par ${parAll}</div>${best.id === me() || ties.some(r => r.id === me()) ? '<div class="crown">🏆</div>' : '<div class="crown">⛳</div>'}<h1>${title}</h1></div>
      <ul class="list podium">${rk.map((r, i) => `<li><span class="rk">${rk.findIndex(x => x.t === r.t) + 1}</span>${swId(r.id)}<span class="grow">${esc(r.name)}${r.id === me() ? ' <span class="mut small">(toi)</span>' : ''}</span><span class="mut small">${T.relTxt(r.t - parAll)}</span><span class="pts">${r.t}</span></li>`).join('')}</ul>
      <h2>La carte de score</h2>${card(g)}
      ${solo ? `<div class="stack" style="margin-top:16px"><button class="btn-main" data-a="soloagain">Rejouer</button><button class="btn-line" data-a="quitsolo">Revenir à l’accueil</button></div>`
        : isHost() ? `<div class="stack" style="margin-top:16px"><button class="btn-main" data-a="again">Rejouer (mêmes réglages)</button><button class="btn-line" data-a="lobby">Revenir à la salle</button></div>` : `<p class="mut" style="text-align:center;margin-top:16px">${nm(S.hostId)} peut relancer une partie.</p>`}`;
  }
  function playView() {
    const St = cur(), p = T.who(St, me());
    return `<div class="play" style="--me:${T.COLS[p.col] ? T.COLS[p.col][0] : '#fff'}">
      <div id="field" class="field"><div class="slot" id="slot"></div>${view.ok ? '' : '<p class="nogl">Ce téléphone ne sait pas afficher la 3D (WebGL). Essaie Trou en Folie !, la version vue du dessus.</p>'}</div>
      <div class="hud" id="hud"><div id="hudin" class="hudin"></div><button class="ico small" data-a="menu" aria-label="Menu">⋯</button></div>
      <div class="bbar" id="bbar"><div id="bbin" class="bbin"></div><button class="ico small" data-a="card" aria-label="Carte de score">📋</button></div>
      <div class="camb"><button class="ico small" data-a="rotl" aria-label="Tourner la caméra à gauche">⟲</button><button class="ico small" data-a="rotr" aria-label="Tourner la caméra à droite">⟳</button><button class="ico small" data-a="overv" aria-label="Vue d’ensemble">🗺</button></div>
      <div id="pow" class="pow"><i></i><b></b></div>
      <div id="hend" class="hend"></div>
      <div id="pop" class="popmsg"></div>
    </div>`;
  }

  function sheet() {
    const s = ui.sheet;
    if (s.k === 'rules') return `<h2>Comment on joue</h2><div class="rules">
      <p>Du <b>minigolf en 3D</b> sur 9 parcours suspendus dans le ciel : rampes, cuvette, lacets, pont, lac, moulin, terriers, glissade sur la glace et Grand Huit. Le but : mettre la balle dans le trou en <b>le moins de coups</b> possible.</p>
      <p><b>Taper</b> : pose le doigt n’importe où, <b>tire en arrière</b> (comme un lance-pierre) puis relâche. Plus tu tires loin, plus c’est fort (la jauge en bas l’indique). Reviens au point de départ pour annuler.</p>
      <p><b>La caméra</b> se place derrière ta balle, tournée vers le chemin du trou. Pour regarder ailleurs : deux doigts (tourner et zoomer), les boutons ⟲ ⟳ et 🗺 (vue d’ensemble), ou un doigt quand ce n’est pas ton tour. À l’ordinateur : glisse à la souris pour taper, clic droit pour tourner, molette pour zoomer, ou ← → pour viser, ↑ ↓ pour la force et espace pour taper.</p>
      <p><b>Attention</b> : les pentes font rouler la balle, une balle trop rapide saute par-dessus le trou, le sable freine et la glace glisse. À l’eau, c’est 1 coup de pénalité et on rejoue d’où on était. ${T.MAXN} coups au plus par trou.</p>
      <p><b>À plusieurs</b> : chacun son tour ou tous en même temps ; les balles ne se gênent pas. Le plus petit total gagne (le par est le nombre de coups prévu : « birdie » un de moins, « bogey » un de plus).</p></div>
      <button class="btn-soft" data-a="close" style="width:100%;margin-top:10px">Compris</button>`;
    if (s.k === 'menu') return `<h2>${solo ? 'Partie seul' : 'Partie ' + esc(code)}</h2><div class="stack">
      ${solo ? '' : '<button class="btn-soft" data-a="share">Partager le lien de la partie</button><button class="btn-soft" data-a="tv">Ouvrir l’écran TV</button>'}
      ${game() && !game().over ? '<button class="btn-soft" data-a="card">La carte de score</button>' : ''}
      <button class="btn-soft" data-a="rules">Les règles</button>
      ${S && T.player(S, myId) && !solo ? '<button class="btn-soft" data-a="renameask">Changer de prénom</button><button class="btn-soft" data-a="colors">Changer de couleur</button>' : ''}
      ${!solo && S && S.game && !S.game.over && isHost() ? '<button class="btn-soft" data-a="stopask">Arrêter la partie et revenir à la salle</button>' : ''}
      ${!solo && S && T.player(S, myId) ? '<button class="btn-soft" data-a="quit">Quitter la partie</button>' : ''}
      ${solo ? '<button class="btn-soft" data-a="quitsolo">Arrêter et revenir à l’accueil</button>' : '<button class="btn-line" data-a="leave">Revenir à l’accueil</button>'}</div>`;
    if (s.k === 'card') { const g = game(); return `<h2>La carte de score</h2>${g ? card(g) : ''}<button class="btn-line" data-a="close" style="margin-top:12px">Fermer</button>`; }
    if (s.k === 'colors') {
      const used = S ? T.participants(S).filter(p => p.id !== myId).map(p => p.col) : [];
      const cc = S ? (T.player(S, myId) || {}).col : store.get('col', 0);
      return `<h2>La couleur de ta balle</h2><div class="cols">${T.COLS.map(([c, n], i) => `<button class="colb ${i === cc ? 'on' : ''}" data-a="setcol" data-v="${i}" style="--c:${c}"><span></span>${esc(n)}${used.includes(i) ? '<small>échange</small>' : ''}</button>`).join('')}</div>
        <button class="btn-line" data-a="close" style="margin-top:12px">Fermer</button>`;
    }
    if (s.k === 'soloask') {
      const st = soloSettings();
      return `<h2>Jouer seul</h2><p class="mut" style="margin-top:0">Une partie rien que pour toi, sans salle : vise le meilleur score sur le parcours.</p>
        ${settingsPanel(st, false, 's')}
        <div class="stack" style="margin-top:6px"><button class="btn-main" data-a="solo">C’est parti</button><button class="btn-line" data-a="close">Annuler</button></div>`;
    }
    if (s.k === 'confirm') return `<h2>${esc(s.title)}</h2><p class="mut">${esc(s.text || '')}</p><div class="stack"><button class="btn-main" data-a="yes">${esc(s.ok || 'Confirmer')}</button><button class="btn-line" data-a="close">Annuler</button></div>`;
    if (s.k === 'rename') return `<h2>Ton prénom</h2><input id="rn" maxlength="16" value="${esc(T.nameOf(S, myId))}"><div class="stack" style="margin-top:12px"><button class="btn-main" data-a="rename">Valider</button><button class="btn-line" data-a="close">Annuler</button></div>`;
    return '';
  }

  /* ---------- Seul (sans salle) ---------- */
  function soloSettings() { return { ...T.DEF, mode: 'turn', ...store.get('solo', {}) }; }
  function startSolo() {
    const st = soloSettings();
    const s = T.newRoom('SOLO', 'me', store.get('name', '') || 'Toi', now());
    s.players[0].col = store.get('col', 0);
    T.setSettings(s, st);
    T.startGame(s, now());
    solo = { S: s }; ui.sheet = null; pend = null;
    render(); keepAwake();
  }

  /* ---------- QR et partage ---------- */
  function joinUrl() { return location.origin + location.pathname + '#' + code; }
  function tvUrl() { return location.origin + location.pathname.replace(/[^/]*$/, '') + 'tv.html' + location.search + '#' + code; }
  function drawQR(img) { try { const q = qrcode(0, 'M'); q.addData(joinUrl()); q.make(); img.src = q.createDataURL(6, 2); } catch (e) { img.classList.add('hidden'); } }
  async function share() {
    const url = joinUrl();
    try { if (navigator.share) { await navigator.share({ title: 'Putt Perché !', text: 'Viens faire un minigolf en 3D, partie ' + code, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url); toast('Lien copié !'); } catch (e) { toast(url); }
  }
  function confirmThen(title, text, fn, ok) { ui.sheet = { k: 'confirm', title, text, ok }; ui.confirmFn = fn; render(); }

  /* ---------- Actions ---------- */
  $app.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const m = e.target.dataset.enter || { nm: 'create', jc: 'join', jn: 'joinname', rn: 'rename' }[e.target.id];
    if (m) { e.preventDefault(); e.stopPropagation(); act(m, e.target); }
  });
  $app.addEventListener('click', e => {
    const el = e.target.closest('[data-a]');
    if (!el) return;
    if (el.classList.contains('sheet-bg') && e.target !== el) return;
    act(el.dataset.a, el);
  });
  function act(a, el) {
    const val = id => (document.getElementById(id) || {}).value || '';
    switch (a) {
      case 'create': { const n = val('nm').trim(); if (!n) return toast('Entre ton prénom.'); store.set('name', n); createRoom(n); break; }
      case 'join': { const c = val('jc').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length < 4) return toast('Le code fait 4 caractères.'); const n = val('nm').trim(); if (n) store.set('name', n); enterRoom(c, n || null); break; }
      case 'joinname': { const n = val('jn').trim(); if (!n) return toast('Entre ton prénom.'); store.set('name', n); commit(s => T.join(s, myId, n)); break; }
      case 'soloask': { const n = val('nm').trim(); if (n) store.set('name', n); ui.sheet = { k: 'soloask' }; render(); break; }
      case 'solo': startSolo(); break;
      case 'soloagain': startSolo(); break;
      case 'sholes': { const st = store.get('solo', {}); st[a.slice(1)] = a === 'smode' ? el.dataset.v : +el.dataset.v; store.set('solo', st); render(); break; }
      case 'quitsolo': solo = null; ui.sheet = null; pend = null; render(); break;
      case 'share': ui.sheet = null; share(); render(); break;
      case 'tv': ui.sheet = null; window.open(tvUrl(), '_blank'); render(); break;
      case 'rules': ui.sheet = { k: 'rules' }; render(); break;
      case 'menu': ui.sheet = { k: 'menu' }; render(); break;
      case 'card': ui.sheet = { k: 'card' }; render(); break;
      case 'colors': ui.sheet = { k: 'colors' }; render(); break;
      case 'setcol': { const v = +el.dataset.v; ui.sheet = null; store.set('col', v); if (S) commit(s => T.setColor(s, myId, v)); else render(); break; }
      case 'close': ui.sheet = null; render(); break;
      case 'rotl': view.yaw -= Math.PI / 4; view.over = false; break;
      case 'rotr': view.yaw += Math.PI / 4; view.over = false; break;
      case 'overv': view.over = !view.over; break;
      case 'yes': { const f = ui.confirmFn; ui.sheet = null; ui.confirmFn = null; render(); if (f) f(); break; }
      case 'leave': leave(); break;
      case 'quit': confirmThen('Quitter la partie ?', 'Tu seras retiré·e de la partie et de la carte de score.', () => commit(s => T.removePlayer(s, myId)).then(ok => { if (ok) leave(); }), 'Quitter'); break;
      case 'renameask': ui.sheet = { k: 'rename' }; render(); break;
      case 'rename': { const n = val('rn').trim(); ui.sheet = null; store.set('name', n); commit(s => T.rename(s, myId, n)); break; }
      case 'kick': { const id = el.dataset.id; confirmThen('Retirer ' + T.nameOf(S, id) + ' ?', 'Il ou elle pourra revenir avec le code.', () => commit(s => T.removePlayer(s, id)), 'Retirer'); break; }
      case 'holes': case 'mode': { const v = el.dataset.v; commit(s => T.setSettings(s, { [a]: v })); break; }
      case 'start': commit((s, n) => T.startGame(s, n)); break;
      case 'again': commit((s, n) => { T.toLobby(s); T.startGame(s, n); }); break;
      case 'lobby': commit(s => T.toLobby(s)); break;
      case 'skip': { const id = el.dataset.id; confirmThen('Passer le tour de ' + T.nameOf(cur(), id) + ' ?', 'Sa balle est ramassée sur ce trou (' + T.MAXN + ' coups).', () => commit((s, n) => T.giveUp(s, id, n) ? undefined : false), 'Passer'); break; }
      case 'stopask': confirmThen('Arrêter la partie ?', 'On revient à la salle ; les scores de cette partie sont perdus.', () => commit(s => T.toLobby(s)), 'Arrêter'); break;
    }
  }

  // démarrage : lien #CODE ou dernière salle
  const h0 = (location.hash || '').replace('#', '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const last = store.get('room', null);
  if (h0.length >= 4 && h0.length <= 6) {
    if (last === h0 || store.get('name', '')) enterRoom(h0, last === h0 ? null : store.get('name', '') || null);
    else render();
  } else if (last) enterRoom(last, null);
  else render();
  window.__tf = { get state() { return cur(); }, get view() { return view; }, myId, ui, doShot, myTurn, get aim() { return aim; }, kbAim };
}
