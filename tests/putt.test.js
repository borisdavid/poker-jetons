// Tests de Putt Perché ! : node tests/putt.test.js
const assert = require('assert');
const T = require('../putt/jeu.js');
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const up = -Math.PI / 2;

t('les 9 trous : départ et trou sur la pelouse, hors des blocs et de l’eau', () => {
  assert.strictEqual(T.HOLES.length, 9);
  T.HOLES.forEach((h, i) => {
    [h.tee, h.cup].forEach(p => {
      assert.ok(h.floor.some(f => T.inPoly(f, p[0], p[1])), 'trou ' + (i + 1));
      assert.ok(!(h.blocks || []).some(f => T.inPoly(f, p[0], p[1])), 'trou ' + (i + 1));
      assert.ok(!(h.zones || []).some(z => z.t === 'water' && T.inZone(z, p[0], p[1])), 'trou ' + (i + 1));
    });
  });
});
t('chaque trou se joue en moins de 8 coups (solveur)', () => {
  T.HOLES.forEach((h, hi) => {
    let x = h.tee[0], y = h.tee[1], k = 0, ph = 0, res;
    const rnd = T.rng(hi + 1);
    while (k < T.MAXN) { const s = T.botShot(hi, x, y, ph, 3, rnd), sh = T.shotOf(s.a, s.p, ph), r = T.simulate(hi, x, y, sh.a, sh.p, sh.ph); k += r.res === 'water' ? 2 : 1; ph += r.dur / 1000 + 1; res = r.res; if (res === 'sunk') break; if (res !== 'water') { x = r.x; y = r.y; } }
    assert.strictEqual(res, 'sunk', 'trou ' + (hi + 1)); assert.ok(k <= h.par + 2, 'trou ' + (hi + 1) + ' en ' + k);
  });
});
t('la balle reste dans le parcours et s’arrête', () => {
  for (let hi = 0; hi < 9; hi++) for (let i = 0; i < 24; i++) {
    const h = T.HOLES[hi], r = T.simulate(hi, h.tee[0], h.tee[1], i * Math.PI / 12, 1, i * 0.37);
    assert.ok(h.floor.some(f => T.inPoly(f, r.x, r.y)), 'trou ' + (hi + 1) + ' angle ' + i);
    assert.ok(r.dur <= 25000 + 100);
  }
});
t('même coup = même résultat (rejoué à l’identique sur chaque téléphone)', () => {
  const a = T.simulate(2, 50, 140, up + 0.05, 0.8, 12.345), b = T.simulate(2, 50, 140, up + 0.05, 0.8, 12.345);
  assert.deepStrictEqual(a, b);
});
t('trop vite, la balle saute par-dessus le trou ; doucement, elle tombe', () => {
  const r = new T.Roll(2, 70, 58, up, 1, 0); let over = false;
  while (!r.res) { r.step(); if (r.y < 32 - T.CUP - 1) over = true; }
  assert.ok(over, 'la balle rapide passe au-dessus du trou');
  let ok = false; for (let p = 0.05; p < 0.5 && !ok; p += 0.01) ok = T.simulate(2, 70, 58, up, p, 0).res === 'sunk';
  assert.ok(ok, 'à la bonne force, elle tombe');
});
t('l’eau : plouf ; le passage : on passe', () => {
  assert.strictEqual(T.simulate(4, 30, 120, up, 0.5, 0).res, 'water');
  const r = T.simulate(4, 65.5, 120, up, 0.55, 0); assert.notStrictEqual(r.res, 'water'); assert.ok(r.y < 62);
});
t('le sable freine, la glace glisse', () => {
  const g = T.simulate(4, 40, 150, up, 0.25, 0), sand = T.simulate(3, 70, 126, up, 0.25, 0);
  assert.ok(150 - g.y > 126 - sand.y);
  const ice = T.simulate(7, 30, 100, up, 0.2, 0), green = T.simulate(4, 40, 150, up, 0.2, 0);
  assert.ok(100 - ice.y > 150 - green.y);
});
t('le relief : la pente fait rouler, la cuvette mène au trou, le niveau du haut est plus haut', () => {
  const r = T.simulate(2, 50, 86, 0, 0.02, 0); assert.ok(r.x < 40, 'la rampe des Lacets pousse à gauche (' + r.x + ')');
  assert.strictEqual(T.simulate(1, 60, 44, 0, 0.01, 0).res, 'sunk', 'la cuvette ramène la balle au trou');
  assert.ok(T.heightAt(6, 50, 30) > T.heightAt(6, 50, 130));
  assert.ok(T.heightAt(1, 50, 44) < T.heightAt(1, 50, 140));
});
t('les tunnels font ressortir la balle de l’autre côté', () => {
  const r = T.simulate(6, 28, 130, up, 0.35, 0);
  assert.ok(r.y < 66, 'ressortie dans la salle du haut (' + r.y + ')');
});
t('chacun son tour, pénalité à l’eau, fin du trou, trou suivant, fin de partie', () => {
  const s = T.newRoom('ABCD', 'a', 'Ana', 0); T.join(s, 'b', 'Bob'); T.setSettings(s, { holes: 3 });
  T.startGame(s, 1000, 42);
  const g = s.game; assert.strictEqual(g.list.length, 3); assert.strictEqual(g.turn, 'a');
  assert.ok(!T.canShoot(g, 'a', 1000)); assert.ok(T.canShoot(g, 'a', 4000)); assert.ok(!T.canShoot(g, 'b', 4000));
  assert.throws(() => T.shoot(s, 'b', 0, { a: up, p: 0.5, ph: 4 }, 4000), /pas ton tour/);
  const hi = T.holeOf(g), h = T.HOLES[hi];
  let now = 4000;
  // on joue avec le solveur jusqu'au bout
  while (!g.over) {
    if (g.next) { now = g.next; assert.ok(T.advance(s, now, g.h)); continue; }
    const id = g.mode === 'turn' ? g.turn : null, b = g.balls[id];
    now = Math.max(now, g.ready, b.s ? b.s.at + b.s.dur : 0) + 10;
    const sh = T.botShot(T.holeOf(g), b.x, b.y, now / 1000, 3, T.rng(now));
    T.shoot(s, id, b.k, { a: sh.a, p: sh.p, ph: now / 1000 }, now);
    if (!b.done && g.balls[id] === b) assert.strictEqual(T.shoot(s, id, b.k - 1, { a: 0, p: 0.1, ph: now / 1000 }, now), false, 'double envoi ignoré');
  }
  ['a', 'b'].forEach(id => { assert.strictEqual(g.cards[id].length, 3); assert.ok(g.cards[id].every(v => v >= 1 && v <= T.MAXN)); });
  assert.strictEqual(T.ranking(s)[0].t, Math.min(T.total(g, 'a'), T.total(g, 'b')));
});
t('à l’eau : +1 coup et retour au point de départ du coup', () => {
  const s = T.newRoom('ABCD', 'a', 'Ana', 0); T.setSettings(s, { holes: 9 }); T.startGame(s, 0, 1);
  const g = s.game; g.h = 4; s.game.balls.a = { x: 30, y: 120, n: 0, k: 0, done: false }; g.ready = 0;
  const r = T.shoot(s, 'a', 0, { a: up, p: 0.5, ph: 1 }, 1000);
  assert.strictEqual(r.res, 'water'); assert.strictEqual(g.balls.a.n, 2); assert.strictEqual(g.balls.a.x, 30); assert.strictEqual(g.balls.a.y, 120);
});
t('8 coups au plus, passer un tour, arrivée en cours de partie, départ d’un joueur', () => {
  const s = T.newRoom('ABCD', 'a', 'Ana', 0); T.join(s, 'b', 'Bob'); T.startGame(s, 0, 3);
  const g = s.game; g.ready = 0;
  g.balls.a.n = 7; T.shoot(s, 'a', 0, { a: Math.PI / 2, p: 0.05, ph: 1 }, 1000);
  assert.ok(g.balls.a.done && g.balls.a.gave); assert.strictEqual(g.cards.a[0], 8); assert.strictEqual(g.turn, 'b');
  T.join(s, 'c', 'Cléo'); assert.ok(g.ids.includes('c')); assert.strictEqual(g.balls.c.n, 0);
  assert.ok(T.giveUp(s, 'b', 5000)); assert.strictEqual(g.turn, 'c');
  T.removePlayer(s, 'c'); assert.ok(!g.ids.includes('c')); assert.ok(g.next > 0, 'trou fini quand il ne reste que des balles finies');
});
t('tous en même temps : chacun tape quand sa balle est arrêtée', () => {
  const s = T.newRoom('ABCD', 'a', 'Ana', 0); T.join(s, 'b', 'Bob'); T.setSettings(s, { mode: 'free' }); T.startGame(s, 0, 3);
  const g = s.game; assert.strictEqual(g.turn, null);
  T.shoot(s, 'a', 0, { a: up, p: 0.4, ph: 3 }, 3000);
  assert.ok(T.canShoot(g, 'b', 3001)); assert.ok(!T.canShoot(g, 'a', 3001));
  assert.ok(T.canShoot(g, 'a', g.balls.a.s.at + g.balls.a.s.dur));
});
console.log(n + ' tests ok');
