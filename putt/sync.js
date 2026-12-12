/* Putt Perché ! : synchro de Trou en Folie ! (clés « putt- ») avec des canaux nommés.
   L'état de la salle (joueurs, réglages, partie, balles, cartes de score) passe par des transactions ; le canal
   rooms/putt-CLÉ-c-aim montre la visée du joueur en direct aux autres.
   Synchronisation de l'état d'une table entre tous les appareils.
   - Firebase Realtime Database si config.js contient une config (transactions : aucun conflit possible)
   - sinon broker MQTT public (message retenu), en secours.
   L'état est stocké en JSON texte pour éviter que Firebase ne supprime les tableaux/objets vides. */
(function (root) {
  const qs = new URLSearchParams(location.search);
  const CFG = root.TAPIS_CONFIG || {};
  const BROKERS = { emqx: 'wss://broker.emqx.io:8084/mqtt', hivemq: 'wss://broker.hivemq.com:8884/mqtt' };
  const emu = qs.get('fbemu');
  const fbConfig = emu ? { projectId: 'demo-tapis', databaseURL: 'http://' + emu + '?ns=demo-tapis' } : CFG.firebase;
  const KIND = qs.get('sync') === 'mqtt' || !fbConfig || !fbConfig.databaseURL ? 'mqtt' : 'firebase';
  const NS = 'putt-v1/';
  let offset = 0; // décalage entre l'horloge du téléphone et celle du serveur Firebase

  function load(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('chargement ' + src));
      document.head.appendChild(s);
    });
  }
  let libs = null;
  function ready() {
    if (libs) return libs;
    libs = KIND === 'firebase'
      ? load('../firebase-app-compat.js').then(() => load('../firebase-database-compat.js')).then(() => {
          if (!root.firebase.apps.length) root.firebase.initializeApp(fbConfig);
          return root.firebase.database();
        })
      : (root.mqtt ? Promise.resolve() : load('../mqtt.min.js'));
    return libs;
  }

  // Clé de la table : le code, plus une empreinte du mot de passe s'il y en a un
  async function roomKey(code, password) {
    code = String(code).toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!password) return code;
    const data = new TextEncoder().encode(code + ':' + password.trim().toLowerCase());
    const h = await crypto.subtle.digest('SHA-256', data);
    return code + '~' + Array.from(new Uint8Array(h)).slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  // "#K7QF" ou "#K7QF~a1b2c3..."
  function parseHash(h) {
    const m = String(h || '').replace(/^#/, '').match(/^([A-Za-z0-9]{4,6})(~[a-f0-9]{16})?$/);
    return m ? { code: m[1].toUpperCase(), key: m[1].toUpperCase() + (m[2] || '') } : null;
  }

  function open(key, cb) {
    const st = { cur: null, closed: false };
    let api;
    const p = ready().then(db => {
      if (st.closed) return;
      if (KIND === 'firebase') {
        const ref = db.ref('rooms/putt-' + key);
        const lives = {}; let subn = 0;
        const connRef = db.ref('.info/connected');
        const onConn = connRef.on('value', s => cb.onConn && cb.onConn(!!s.val()));
        const offRef = db.ref('.info/serverTimeOffset');
        const onOff = offRef.on('value', s => { offset = +s.val() || 0; });
        const onVal = ref.on('value', snap => {
          const v = snap.val();
          let s = null; if (v && v.json) { try { s = JSON.parse(v.json); } catch (e) { return; } }
          st.cur = s; cb.onState(s);
        }, e => { cb.onError && cb.onError(e); });
        api = {
          set: s => ref.set({ v: s.v, json: JSON.stringify(s), ts: Date.now() }).catch(e => cb.onError && cb.onError(e)),
          remove: () => ref.remove(),
          commit: build => new Promise(resolve => {
            let error = null;
            ref.transaction(raw => {
              error = null;
              if (!raw || !raw.json) return; // rien en cache : abandon
              let cur; try { cur = JSON.parse(raw.json); } catch (e) { return; }
              try { const next = build(cur); return { v: next.v, json: JSON.stringify(next), ts: Date.now() }; }
              catch (e) { error = e; return; }
            }, (err, committed) => resolve({ ok: !!committed && !err && !error, error: error || err }), false);
          }),
          // canaux en direct : une clé par canal
          pub: (ch, o) => db.ref('rooms/putt-' + key + '-c-' + ch).set({ v: 0, json: JSON.stringify(o), ts: Date.now() }).catch(() => {}),
          sub: (ch, fn) => {
            const r = db.ref('rooms/putt-' + key + '-c-' + ch);
            const f = r.on('value', snap => { const v = snap.val(); let o = null; if (v && v.json) { try { o = JSON.parse(v.json); } catch (e) { return; } } fn(o); });
            lives[ch + '#' + (++subn)] = { ref: r, fn: f };
            const k = ch + '#' + subn;
            return () => { if (lives[k]) { lives[k].ref.off('value', lives[k].fn); delete lives[k]; } };
          },
          close: () => { ref.off('value', onVal); connRef.off('value', onConn); offRef.off('value', onOff); Object.keys(lives).forEach(id => lives[id].ref.off('value', lives[id].fn)); }
        };
      } else {
        const broker = qs.get('broker') || BROKERS[qs.get('b')] || BROKERS.emqx;
        const topic = NS + key + '/state';
        const client = root.mqtt.connect(broker, { clientId: 'tp_' + Math.random().toString(36).slice(2, 12), clean: true, keepalive: 30, reconnectPeriod: 2000, connectTimeout: 10000 });
        let subscribed = false, gotAny = false;
        client.on('connect', () => {
          cb.onConn && cb.onConn(true);
          client.subscribe(NS + key + '/c/+', { qos: 0 });
          client.subscribe(topic, { qos: 1 }, () => {
            if (!subscribed) { subscribed = true; setTimeout(() => { if (!gotAny && !st.closed) cb.onState(null, { timeout: true }); }, 2500); }
          });
        });
        ['close', 'offline'].forEach(e => client.on(e, () => cb.onConn && cb.onConn(false)));
        client.on('error', () => {});
        const subs = {};
        client.on('message', (t, buf) => {
          if (t.startsWith(NS + key + '/c/')) {
            const ch = t.slice((NS + key + '/c/').length), txt = new TextDecoder().decode(buf);
            let o = null; if (txt) { try { o = JSON.parse(txt); } catch (e) { return; } }
            (subs[ch] || []).forEach(f => f(o)); return;
          }
          if (t !== topic) return;
          gotAny = true;
          const txt = new TextDecoder().decode(buf);
          let s = null; if (txt) { try { s = JSON.parse(txt); } catch (e) { return; } }
          if (s && st.cur && s.v < st.cur.v) return;
          st.cur = s; cb.onState(s);
        });
        const pub = s => { st.cur = s; cb.onState(s); client.publish(topic, JSON.stringify(s), { qos: 1, retain: true }); };
        api = {
          set: s => pub(s),
          remove: () => client.publish(topic, '', { qos: 1, retain: true }),
          commit: build => {
            if (!client.connected) return Promise.resolve({ ok: false, error: { user: true, message: 'Hors ligne, reconnexion en cours…' } });
            try { pub(build(st.cur)); return Promise.resolve({ ok: true }); }
            catch (e) { return Promise.resolve({ ok: false, error: e }); }
          },
          pub: (ch, o) => { if (client.connected) client.publish(NS + key + '/c/' + ch, JSON.stringify(o), { qos: 0, retain: true }); },
          sub: (ch, fn) => { (subs[ch] = subs[ch] || []).push(fn); return () => { subs[ch] = (subs[ch] || []).filter(f => f !== fn); }; },
          close: () => { try { client.end(true); } catch (e) {} },
          reconnect: () => { if (!client.connected) client.reconnect(); }
        };
      }
    }).catch(e => { console.error(e); cb.onError && cb.onError(e); });
    return {
      kind: KIND,
      get state() { return st.cur; },
      set: s => p.then(() => api && api.set(s)),
      remove: () => p.then(() => api && api.remove()),
      commit: build => p.then(() => api ? api.commit(build) : { ok: false, error: { user: true, message: 'Connexion en cours…' } }),
      reconnect: () => p.then(() => api && api.reconnect && api.reconnect()),
      pub: (ch, o) => { if (api) api.pub(ch, o); },
      // abonnement à un canal ; renvoie la fonction de désabonnement
      sub: (ch, fn) => { let off = null, dead = false; p.then(() => { if (api && !dead) off = api.sub(ch, fn); }); return () => { dead = true; if (off) off(); }; },
      close: () => { st.closed = true; p.then(() => api && api.close()); }
    };
  }

  root.Sync = { open, roomKey, parseHash, kind: KIND, now: () => Date.now() + offset };
})(this);
