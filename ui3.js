/* SAS STOCK 2 — compte Google, licence en ligne et synchronisation entre appareils */
'use strict';
let dernierContact = 0, ecrLance = 0, contactApres = 0, compte = null, licFin = null, syncEtat = 'attente', sy = { h: {}, last: 0, init: false, b: {}, env: {} }, arret = null, arretLic = null, tPousse = null, enPousse = false, encore = false, forcerSuppr = false, tReessai = null, ecrPendant = null, ecrDepuis = 0;
const cle = n => n + '_' + compte.uid;
const LISTES = { a: 'articles', t: 'tiers', v: 'ventes', c: 'achats', r: 'reglements', e: 'depenses', m: 'mouvements', x: 'retours' };
const DATEES = 'vcremx'; // listes qui ont une date : rangées par mois sur l'appareil
function hache(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return s.length + ':' + h; }
/* ---------- empreintes (2.16.0) ----------
   L'empreinte d'un enregistrement dit s'il a changé. Avant, toutes les empreintes étaient
   recalculées après chaque vente (plusieurs secondes sur un téléphone pour une grosse boutique).
   Désormais celle des ventes, achats, règlements, dépenses, retours et mouvements est gardée
   avec l'enregistrement ; le code qui modifie une pièce existante appelle C.modifie(pièce),
   et une vérification complète repasse sur tout quand l'appareil est au calme. */
const EMP = new WeakMap();
function empreinte(x) { let h = EMP.get(x); if (h === undefined) { h = hache(JSON.stringify(x)); EMP.set(x, h); } return h; }
C.modifie = function () { for (let i = 0; i < arguments.length; i++) { const x = arguments[i]; if (x && typeof x === 'object') EMP.delete(x); } };
const moisDe = t => { const x = new Date(t || 0); return x.getFullYear() * 100 + x.getMonth() + 1; };
const morceau = (p, x) => p + (DATEES.includes(p) ? moisDe(x.date) : '0');
const cfgLocal = d => ({ shop: d.meta.shop, opt: d.meta.opt, users: d.users, depots: d.depots, familles: d.familles });
/* Tous les enregistrements avec leur empreinte : [enregistrement, empreinte, morceau].
   Un seul calcul à la fois, partagé par l'enregistrement, l'envoi et le compteur « à envoyer ». */
let _ent = null, _entSig = null, _entPr = null, _entPrSig = null;
function entites() {
  const g = C.sig();
  if (_ent && _entSig === g) return Promise.resolve(_ent);
  if (_entPr && _entPrSig === g) return _entPr;
  _entPrSig = g;
  const pr = _entPr = (async () => {
    const d = C.db, o = new Map();
    if (d.users && d.users.length) o.set('cfg', [null, hache(JSON.stringify(cfgLocal(d))), '']);
    let n = 0;
    for (const p in LISTES) {
      const L = d[LISTES[p]] || [], garde = DATEES.includes(p);
      for (let i = 0; i < L.length; i++) {
        const x = L[i]; let h = garde ? EMP.get(x) : undefined;
        if (h === undefined) { h = hache(JSON.stringify(x)); if (garde) EMP.set(x, h); n += 8; }
        o.set(p + '_' + x.id, [x, h, garde ? morceauDe(p, x) : p + '0']);
        if (++n % 20000 < 9) await new Promise(r => setTimeout(r)); // on rend la main à l'écran régulièrement
      }
    }
    if (C.db === d) { _ent = o; _entSig = g; } // si les données ont bougé pendant le calcul, il sera refait au prochain appel
    return o;
  })();
  pr.then(() => { if (_entPr === pr) _entPr = null; }, () => { if (_entPr === pr) _entPr = null; });
  return pr;
}
/* Vérification complète au calme : rattrape une modification faite sur place sans C.modifie. */
let tVerif = null;
async function verifierEmpreintes() {
  const d = C.db; if (!d || !compte) return;
  let n = 0, faux = 0;
  for (const p of DATEES) for (const x of (d[LISTES[p]] || [])) {
    const h = EMP.get(x);
    if (h !== undefined && hache(JSON.stringify(x)) !== h) { EMP.delete(x); faux++; }
    if (++n % 1500 === 0) { await new Promise(r => setTimeout(r, 30)); if (C.db !== d) return; }
  }
  if (faux) { console.warn('sync : ' + faux + ' empreinte(s) corrigée(s)'); sauver(); }
}
function prevoirVerif(ms) { clearTimeout(tVerif); tVerif = setTimeout(() => { const calme = !(S.panier && S.panier.lignes && S.panier.lignes.length) && ($('#modale') || { hidden: true }).hidden; if (calme && !enPousse) verifierEmpreintes().then(() => prevoirVerif(6e5)); else prevoirVerif(6e4); }, ms); }
function dedoublonner(d, seulement) { // deux appareils hors ligne peuvent créer le même numéro : le plus ancien le garde, l'autre reçoit le suivant (même résultat sur tous les appareils)
  let modif = false;
  [['V', 'ventes'], ['A', 'achats'], ['R', 'reglements'], ['T', 'retours'], ['C', 'commandes'], ['I', 'inventaires']].forEach(p => {
    if (!Array.isArray(d[p[1]]) || (seulement && !seulement.has(p[1]))) return;
    const vus = new Set();
    d[p[1]].slice().sort((x, y) => x.date - y.date || (x.id < y.id ? -1 : 1)).forEach(x => {
      if (!x.num || !vus.has(x.num)) { if (x.num) vus.add(x.num); return; }
      const ancien = x.num; x.numAvant = x.numAvant || ancien; x.num = C.numero(p[0]); vus.add(x.num); modif = true; C.modifie(x);
      d.mouvements.forEach(m => { if (m.ref === ancien && ((m.type === 'vente' || m.type === 'achat' || m.type === 'retour') && m.date === x.date || m.type === 'annulation' && ((m.id || '').indexOf('an-' + x.id + '-') === 0 || (!/^an-/.test(m.id || '') && x.annuleLe && Math.abs(m.date - x.annuleLe) < 6e4)))) { m.ref = x.num; C.modifie(m); } });
    });
  });
  return modif;
}
/* ---------- fusion des modifications faites sur deux appareils ----------
   Réglages, clients, articles, commandes et inventaires : on garde la dernière version connue
   du serveur (la « base »). Quand cet appareil a une modification pas encore partie et que le
   serveur a changé entre-temps, on compare chacun à la base, champ par champ : ce qu'un seul
   côté a changé est gardé, et les listes d'éléments (sommes dues, utilisateurs, dépôts…) sont
   réunies. À l'envoi, l'écriture est contrôlée par le serveur (transaction) : un appareil qui
   revient d'une coupure ne peut plus écraser ce qu'un autre a écrit pendant ce temps. */
const avecBase = k => k === 'cfg' || (k[1] === '_' && 'atkib'.includes(k[0])); // b : commandes fournisseur (2.18.0)
const estObj = o => o && typeof o === 'object' && !Array.isArray(o);
const canon = v => JSON.stringify(v, (k, x) => estObj(x) ? Object.keys(x).sort().reduce((o, c) => { o[c] = x[c]; return o; }, {}) : x);
const pareil = (a, b) => a === b || canon(a) === canon(b);
const listeIds = a => Array.isArray(a) && a.every(x => estObj(x) && x.id != null);
function fusion3(b, l, r) {
  if (pareil(l, r)) return r;
  if (pareil(l, b)) return r;
  if (pareil(r, b)) return l;
  if (listeIds(l) && listeIds(r)) {
    const B = new Map((listeIds(b) ? b : []).map(x => [x.id, x])), Lm = new Map(l.map(x => [x.id, x])), Rm = new Map(r.map(x => [x.id, x])), out = [];
    const ids = []; r.forEach(x => ids.push(x.id)); l.forEach(x => { if (!Rm.has(x.id)) ids.push(x.id); }); // ordre du serveur, puis les ajouts d'ici
    ids.forEach(id => {
      const bi = B.get(id), li = Lm.get(id), ri = Rm.get(id);
      if (li && ri) { out.push(fusion3(bi, li, ri)); return; }
      const seul = li || ri; if (!(bi && pareil(seul, bi))) out.push(seul); // retiré d'un côté sans être modifié de l'autre : retiré
    });
    return out;
  }
  if (estObj(l) && estObj(r)) {
    const bo = estObj(b) ? b : {}, o = {};
    [...new Set([...Object.keys(r), ...Object.keys(l)])].forEach(k => { const v = fusion3(bo[k], l[k], r[k]); if (v !== undefined) o[k] = v; });
    return o;
  }
  return r; // les deux ont changé la même valeur : celle du serveur l'emporte
}
/* Une annulation ne revient jamais en arrière : si une version reçue l'a perdue (renvoi
   d'une ancienne version par un autre appareil), on la remet et on la renvoie. */
const CHAMPS_ANNUL = ['annule', 'annulePar', 'annuleLe', 'remplaceePar', 'motifAnnul', 'rendu', 'garde'];
function garderAnnulation(loc, r) {
  if (!loc || !r || !loc.annule || r.annule) return null;
  const o = Object.assign({}, r); CHAMPS_ANNUL.forEach(c => { if (c in loc) o[c] = loc[c]; }); return o;
}
let avantUser = null, aRenvoyer = false;
/* Une pièce a changé de numéro ailleurs : ses mouvements de stock prennent le même numéro. */
function renommerRefs(avant, apres) {
  if (!avant || !apres || !avant.num || avant.num === apres.num || !apres.num) return;
  const d = C.db, t0 = avant.date, ta = apres.annuleLe || avant.annuleLe;
  d.mouvements.forEach(m => { if (m.ref !== avant.num) return;
    const sien = m.type === 'annulation' ? (m.id && m.id.indexOf('an-' + avant.id + '-') === 0) || (!/^an-/.test(m.id || '') && ta && Math.abs(m.date - ta) < 6e4) : m.date === t0; // le même numéro peut appartenir à une autre pièce : on ne touche qu'aux mouvements de celle-ci
    if (sien) { m.ref = apres.num; C.modifie(m); } });
}
/* code secret changé ou utilisateur désactivé sur un autre appareil : on redemande le code */
function controleUser(avant) {
  if (!S.user) return;
  const u = C.user(S.user.id);
  if (!u || u.actif === false || (avant && avant.id === u.id && avant.pin !== u.pin)) { S.user = null; S.pin = ''; setTimeout(() => toast(u && u.actif !== false ? 'Le code secret a été changé sur un autre appareil : entrez le nouveau code.' : 'Cet utilisateur a été désactivé sur un autre appareil.', true), 50); }
  else S.user = u;
}
/* versions envoyées dont le serveur n'a pas encore confirmé la réception (gardées sur le disque) */
const envoye = (k, h) => { const e = sy.env && sy.env[k]; return Array.isArray(e) ? e.includes(h) : e === h; };
function oublierEnvoi(k, h) { const e = sy.env && sy.env[k]; if (!e) return; if (!Array.isArray(e)) { if (e === h) delete sy.env[k]; return; } const i = e.indexOf(h); if (i < 0) return; const r = e.slice(i + 1); if (r.length) sy.env[k] = r; else delete sy.env[k]; }
function appliquer(docs, enLot) {
  let change = false, mouv = false; const d = C.db, touchees = new Set(), ajouts = new Set(), positions = {};
  if (!d.retours) d.retours = [];
  if (!sy.b) sy.b = {}; if (!sy.env) sy.env = {};
  avantUser = S.user ? { id: S.user.id, pin: S.user.pin } : null;
  const pos = (nom, L) => { let m = positions[nom]; if (!m) { m = positions[nom] = new Map(); L.forEach((y, i) => m.set(y.id, i)); } return m; };
  const poser = (L, nom, i, id, o) => { if (i >= 0) L[i] = o; else { L.push(o); pos(nom, L).set(id, L.length - 1); ajouts.add(nom); } };
  docs.forEach(x => {
    if (x.m > sy.last) sy.last = x.m;
    const h = x.j == null ? null : hache(x.j);
    if ((h === null && !(x.k in sy.h)) || sy.h[x.k] === h) { oublierEnvoi(x.k, h); return; }
    if (x.k !== 'cfg' && !LISTES[x.k[0]]) return; // type d'enregistrement d'une version plus récente : ignoré ici
    const nom = x.k === 'cfg' ? null : LISTES[x.k[0]], L = nom ? d[nom] || (d[nom] = []) : null, id = x.k.slice(2), i = L ? (pos(nom, L).has(id) ? pos(nom, L).get(id) : -1) : -1;
    const base = j => { if (avecBase(x.k)) { if (j == null) delete sy.b[x.k]; else sy.b[x.k] = j; } };
    /* Écho de notre propre envoi (même après un redémarrage) : seul l'état de la synchro change. */
    if (h !== null && envoye(x.k, h)) { sy.h[x.k] = h; base(x.j); oublierEnvoi(x.k, h); if (i >= 0) { marquer(x.k, L[i]); if (x.m && DATEES.includes(x.k[0]) && L[i].date > x.m + AVANCE_MIN && signalerFutur(x.k)) sauverMalDates(); } const lh = x.k === 'cfg' ? hache(JSON.stringify(cfgLocal(d))) : i < 0 ? null : empreinte(L[i]); if (lh !== null && lh !== h) aRenvoyer = true; return; }
    const loc = x.k === 'cfg' ? (d.users.length ? hache(JSON.stringify(cfgLocal(d))) : null) : i < 0 ? null : empreinte(L[i]);
    if (loc !== null && loc === h) { sy.h[x.k] = h; base(x.j); if (i >= 0) marquer(x.k, L[i]); return; }
    const enAttente = sy.init && loc !== null && loc !== sy.h[x.k]; // modification de cet appareil pas encore partie
    if (h === null) { // supprimé en ligne
      if (enAttente) { console.warn('sync : saisie locale gardée', x.k); return; }
      delete sy.h[x.k]; base(null); change = true; touchees.add(nom || 'cfg');
      if (nom && i >= 0) { marquer(x.k, L[i]); L.splice(i, 1); delete positions[nom]; if (nom === 'mouvements') mouv = true; }
      return;
    }
    const r = JSON.parse(x.j);
    let f = r;
    if (enAttente && avecBase(x.k)) {
      const bj = sy.b[x.k], fx = fusion3(bj ? JSON.parse(bj) : undefined, x.k === 'cfg' ? JSON.parse(JSON.stringify(cfgLocal(d))) : L[i], r);
      if (!pareil(fx, r)) { f = fx; aRenvoyer = true; console.warn('sync : modifications fusionnées', x.k); }
    } else if (nom && i >= 0) {
      const g = garderAnnulation(L[i], r);
      if (g) { f = g; aRenvoyer = true; console.warn('sync : annulation gardée', x.k); }
      else if (enAttente && !(r.annule && !L[i].annule)) { console.warn('sync : saisie locale gardée', x.k); sy.h[x.k] = h; marquer(x.k, L[i]); return; } // repartira au prochain envoi
    }
    sy.h[x.k] = h; base(x.j); change = true; touchees.add(nom || 'cfg');
    if (x.k === 'cfg') { d.meta.shop = f.shop; d.meta.opt = f.opt; d.users = f.users; d.depots = f.depots; d.familles = f.familles; return; }
    if (nom === 'mouvements') mouv = true;
    if (i >= 0 && 'vcx'.includes(x.k[0])) renommerRefs(L[i], f);
    if (i >= 0) marquer(x.k, L[i]); poser(L, nom, i, id, f); marquer(x.k, f);
    if (x.m && DATEES.includes(x.k[0]) && f.date > x.m + AVANCE_MIN && !f.dateOrigine && signalerFutur(x.k)) sauverMalDates();
    if (f !== r) C.modifie(f);
    if (r.num && /^[A-Z]-\d+$/.test(r.num)) { const P = r.num[0], n = parseInt(r.num.slice(2), 10); if (n > (d.meta.seq[P] || 0)) d.meta.seq[P] = n; }
  });
  if (!change) return false;
  C.touche();
  ajouts.forEach(nom => { const L = d[nom]; if (!DATEES.includes(Object.keys(LISTES).find(p => LISTES[p] === nom) || '')) return; for (let i = 1; i < L.length; i++) if (L[i - 1].date > L[i].date) { L.sort((a, b) => a.date - b.date); break; } });
  if (enLot) { if (mouv) enLot.mouv = true; touchees.forEach(t => enLot.touchees.add(t)); return true; } // téléchargement par pages : stock et numéros contrôlés une seule fois à la fin
  finirApplication(d, mouv, touchees);
  return true;
}
const TXT = { ok: 'Synchronisé', envoi: 'Envoi en cours…', horsligne: 'Hors ligne, envoi au retour du réseau', erreur: 'Synchronisation en pause', attente: 'SAS STOCK', charge: 'Téléchargement de la boutique…' };
function etatSyncTexte() { return TXT[syncEtat]; }
function pastille() { const h = navigator.onLine === false || syncEtat === 'horsligne', k = syncEtat === 'erreur'; return '<span id="reseau" class="reseau' + (h ? ' off' : k ? ' ko' : '') + '">' + (h ? 'Hors ligne' : k ? 'En pause' : 'En ligne') + '</span>'; }
function majSync(e) { syncEtat = e; const el = $('#etatSync'); if (el) el.textContent = TXT[e]; const r = $('#reseau'); if (r) r.outerHTML = pastille(); }
const cleSecours = () => 'sas_attente_' + compte.uid;
function delai(p, ms) { let t; return Promise.race([p, new Promise((ok, ko) => { t = setTimeout(() => ko(new Error('délai dépassé')), ms); })]).finally(() => clearTimeout(t)); }
function reessayer(ms) { clearTimeout(tReessai); tReessai = setTimeout(pousser, ms); }
/* Ce qui n'est pas encore en ligne : [{ k, j, h, p, b }] (et les suppressions voulues). */
async function aEnvoyer(ent) {
  const lot = [], d = C.db; let n = 0;
  for (const [k, v] of ent) {
    if (++n % 20000 === 0) await new Promise(r => setTimeout(r));
    if (sy.h[k] === v[1]) continue;
    const j = k === 'cfg' ? JSON.stringify(cfgLocal(d)) : JSON.stringify(v[0]), h = hache(j);
    if (h !== v[1] && k !== 'cfg') { EMP.set(v[0], h); marquer(k, v[0]); } // empreinte périmée : corrigée, et le mois sera réécrit
    if (sy.h[k] === h) continue;
    lot.push({ k, j, h, p: sy.h[k] || null, b: avecBase(k) ? sy.b[k] || null : null, env: [].concat(sy.env[k] || []) });
  }
  return lot;
}
async function pousser() {
  if (!compte || !etat.ok || !window.FB) return;
  if (enPousse) { encore = true; return; }
  enPousse = true; clearTimeout(tReessai);
  const lent = setTimeout(() => majSync('horsligne'), 5000), uid = compte.uid;
  try {
    const ent = await entites(), lot = await aEnvoyer(ent), suppr = [];
    /* Suppressions : seule une suppression VOULUE part en ligne (dépense ou inventaire supprimé,
       restauration complète d'une copie). Un enregistrement simplement absent de cet appareil
       n'est jamais effacé en ligne : il est redemandé au serveur. */
    const retires = C.db.meta.retires || {}, manquants = [];
    Object.keys(sy.h).forEach(k => { if (ent.has(k)) return; if (forcerSuppr || retires[k]) suppr.push({ k, j: null, h: null }); else manquants.push(k); });
    Object.keys(retires).forEach(k => { if (!ent.has(k) && !(k in sy.h) && !suppr.some(y => y.k === k)) suppr.push({ k, j: null, h: null }); }); // suppression voulue, même après un redémarrage
    if (manquants.length) redemander(manquants);
    const nbH = Object.keys(sy.h).length, gardes = forcerSuppr ? suppr : suppr.filter(x => !'vcrmx'.includes(x.k[0]));
    if (gardes.length > 20 && gardes.length > nbH * 0.2 && !forcerSuppr) console.warn('sync : ' + gardes.length + ' suppressions bloquées (garde-fou)');
    else gardes.forEach(x => lot.push(x));
    /* copie de secours de ce qui n'est pas encore en ligne (stockage du navigateur, à part de la boutique) */
    try { const Ls = lot.filter(x => x.j != null && x.k !== 'cfg'); if (Ls.length && Ls.length <= 3000) localStorage.setItem(cleSecours(), JSON.stringify({ t: Date.now(), L: Ls.map(x => [x.k, x.j]) })); else if (!Ls.length) localStorage.removeItem(cleSecours()); } catch (e) {}
    if (!lot.length) { if (forcerSuppr) forcerSuppr = false; clearTimeout(lent); majSync('ok'); enPousse = false; if (encore) { encore = false; pousser(); } return; }
    majSync('envoi');
    /* On note sur le disque ce qui part, AVANT de l'envoyer : au retour de cet envoi, même
       après un redémarrage, l'appareil reconnaît son propre envoi et ne touche pas aux données. */
    lot.forEach(x => { if (x.h) { const e = Array.isArray(sy.env[x.k]) ? sy.env[x.k] : sy.env[x.k] ? [sy.env[x.k]] : []; if (!e.includes(x.h)) e.push(x.h); sy.env[x.k] = e.slice(-5); } });
    await persister();
    const noter = part => { if (!compte || compte.uid !== uid) return; const rt = C.db.meta.retires;
      part.forEach(x => { oublierEnvoi(x.k, x.h); const e = ent.get(x.k); if (e) marquer(x.k, e[0]); if (x.h === null) { delete sy.h[x.k]; delete sy.b[x.k]; if (rt) delete rt[x.k]; } else { sy.h[x.k] = x.h; if (avecBase(x.k)) sy.b[x.k] = x.j; } }); };
    /* écriture contrôlée : réglages/articles/clients/commandes/inventaires, et toute MODIFICATION
       d'une pièce déjà en ligne (annulation, renumérotation…) ; une pièce nouvelle part en lot */
    const ctrl = FB.ecrireControle ? lot.filter(x => x.j != null && (avecBase(x.k) || ('vcrx'.includes(x.k[0]) && x.p))) : [], libres = lot.filter(x => !ctrl.includes(x));
    /* 2) le reste (ventes, mouvements…) : envoi groupé, mis en attente par Firebase s'il n'y a pas de réseau */
    for (let i = 0; i < libres.length; i += 300) {
      const part = libres.slice(i, i + 300);
      /* un envoi précédent attend encore : on ne le double pas… sauf s'il est bloqué alors que le
         serveur répond pour le reste depuis plus d'une minute (liaison Firebase coincée) */
      if (ecrPendant && Date.now() - ecrDepuis > 12e4 && dernierContact <= ecrLance && FB.sonder && navigator.onLine !== false) { try { await delai(FB.sonder(uid), 10000); dernierContact = Date.now(); } catch (e) {} }
      if (ecrPendant && dernierContact > ecrLance && !contactApres) contactApres = Date.now(); // le serveur répond : on laisse 1 min à Firebase pour finir l'envoi lui-même
      if (ecrPendant && Date.now() - ecrDepuis > 12e4 && contactApres && Date.now() - contactApres > 6e4) { console.warn('sync : envoi bloqué, renvoyé'); ecrPendant = null; }
      if (ecrPendant) throw new Error('envoi précédent en attente du réseau'); // jamais deux fois le même envoi
      const pr = FB.ecrire(uid, part.map(x => (x.j == null ? { k: x.k, j: null } : { k: x.k, j: x.j })), lic.appareil);
      ecrPendant = pr; ecrDepuis = ecrLance = Date.now(); contactApres = 0;
      pr.then(() => { if (ecrPendant === pr) { ecrPendant = null; noter(part); persister(); reessayer(300); } }, () => { if (ecrPendant === pr) { ecrPendant = null; reessayer(5000); } });
      await delai(pr, 45000);
      if (ecrPendant === pr) ecrPendant = null;
      if (!compte || compte.uid !== uid) throw new Error('compte changé');
      noter(part);
    }
    /* 1) réglages, articles, clients, commandes, inventaires : écriture contrôlée par le serveur */
    if (ctrl.length && navigator.onLine !== false) {
      const res = await delai(FB.ecrireControle(uid, ctrl.map(x => ({ k: x.k, j: x.j, h: x.h, p: x.p })), lic.appareil, choisir(ctrl)), 30000);
      if (!compte || compte.uid !== uid) throw new Error('compte changé');
      adopter(ctrl, res);
    }
    if (ctrl.length && navigator.onLine === false) throw new Error('hors ligne');
    forcerSuppr = false;
    await persister();
    clearTimeout(lent); majSync('ok');
  } catch (e) { clearTimeout(lent); console.warn('sync', e); majSync(navigator.onLine === false ? 'horsligne' : 'erreur'); reessayer(30000); }
  enPousse = false;
  if (encore) { encore = false; pousser(); }
}
/* Décision prise DANS la transaction, face à la version actuelle du serveur (sans effet de bord :
   le serveur peut rejouer la transaction). */
function choisir(ctrl) {
  const parK = new Map(ctrl.map(x => [x.k, x]));
  return (x, cur) => {
    const o = parK.get(x.k), ch = cur == null ? null : hache(cur);
    if (ch === o.h) return { j: cur, h: ch };                        // déjà en ligne
    if (ch === o.p || cur == null || o.env.includes(ch)) return { j: o.j, h: o.h, ecrire: true, p: ch || undefined }; // le serveur n'a pas bougé (ou n'a que nos propres envois) : on écrit
    if (!avecBase(x.k)) { // pièce modifiée ailleurs aussi : la version du serveur, avec notre annulation si elle l'a perdue
      const g = garderAnnulation(JSON.parse(o.j), JSON.parse(cur));
      if (!g) return { j: cur, h: ch, adopter: true };
      const jg = JSON.stringify(g); return { j: jg, h: hache(jg), ecrire: true, p: ch, adopter: true };
    }
    const f = fusion3(o.b ? JSON.parse(o.b) : undefined, JSON.parse(o.j), JSON.parse(cur)); // il a bougé : on fusionne
    if (pareil(f, JSON.parse(cur))) return { j: cur, h: ch, adopter: true };
    const jf = JSON.stringify(f); return { j: jf, h: hache(jf), ecrire: true, p: ch, adopter: true };
  };
}
function adopter(ctrl, res) {
  const d = C.db; let modif = false; const avant = S.user ? { id: S.user.id, pin: S.user.pin } : null;
  ctrl.forEach((x, n) => {
    const r = res[n]; if (!r) return;
    oublierEnvoi(x.k, x.h); oublierEnvoi(x.k, r.h); sy.h[x.k] = r.h; if (avecBase(x.k)) sy.b[x.k] = r.j;
    if (x.k !== 'cfg') { const Lm = d[LISTES[x.k[0]]] || [], im = Lm.findIndex(y => y.id === x.k.slice(2)); if (im >= 0) marquer(x.k, Lm[im]); }
    if (!r.adopter) return;
    const o = JSON.parse(r.j);
    /* retouché pendant l'envoi : on fusionne (point de départ = ce qui a été envoyé) au lieu de
       garder l'ancienne copie, qui repartirait ensuite sans ce que l'autre appareil avait ajouté */
    if (x.k === 'cfg') {
      const lj = JSON.stringify(cfgLocal(d)); let f = o;
      if (hache(lj) !== x.h) { f = fusion3(JSON.parse(x.j), JSON.parse(lj), o); if (!pareil(f, o)) aRenvoyer = true; }
      d.meta.shop = f.shop; d.meta.opt = f.opt; d.users = f.users; d.depots = f.depots; d.familles = f.familles; modif = true; return;
    }
    const L = d[LISTES[x.k[0]]], i = L.findIndex(y => y.id === x.k.slice(2));
    if (i < 0) return;
    let f = o;
    if (hache(JSON.stringify(L[i])) !== x.h) { f = avecBase(x.k) ? fusion3(JSON.parse(x.j), L[i], o) : (garderAnnulation(L[i], o) || o); if (!pareil(f, o)) aRenvoyer = true; }
    renommerRefs(L[i], f); marquer(x.k, L[i]); L[i] = f; C.modifie(f); marquer(x.k, f); modif = true;
  });
  if (modif) { C.touche(); controleUser(avant); if (!S.user || ($('#modale').hidden && S.vue !== 'caisse' && S.vue !== 'achat')) rendre(); }
  if (aRenvoyer) { aRenvoyer = false; encore = true; } // le résultat de la fusion repart aussitôt
}
/* Au redémarrage, la copie de secours remet ce qui manque. Si elle est plus récente que la
   boutique enregistrée, ses versions l'emportent. Une suppression voulue n'est jamais annulée. */
function reprendreSecours(uid, nomCle) {
  let o = null; try { o = JSON.parse(localStorage.getItem((nomCle || 'sas_attente_') + uid) || 'null'); } catch (e) {}
  const L = Array.isArray(o) ? o : o && Array.isArray(o.L) ? o.L : null, recent = !!(o && o.t && o.t > ((C.db.meta && C.db.meta.sauveLe) || 0));
  if (!L || !L.length) return 0;
  let n = 0; const d = C.db, retires = (d.meta && d.meta.retires) || {};
  L.forEach(([k, j]) => { const nom = LISTES[k[0]]; if (!nom || retires[k]) return; const Lx = d[nom] || (d[nom] = []), id = k.slice(2), i = Lx.findIndex(y => y.id === id);
    try { if (i < 0) { Lx.push(JSON.parse(j)); n++; } else if (recent && JSON.stringify(Lx[i]) !== j) { Lx[i] = JSON.parse(j); n++; } } catch (e) {} });
  if (n) {
    ['ventes', 'achats', 'reglements', 'depenses', 'mouvements', 'retours'].forEach(l => (d[l] || []).sort((a, b) => a.date - b.date));
    const s = {}; d.mouvements.forEach(m => { const a = s[m.articleId] || (s[m.articleId] = {}); a[m.depotId] = (a[m.depotId] || 0) + m.qte; }); d.stock = s;
    [['V', 'ventes'], ['A', 'achats'], ['R', 'reglements'], ['T', 'retours']].forEach(p => (d[p[1]] || []).forEach(y => { const m = parseInt(String(y.num).split('-')[1], 10); if (m > (d.meta.seq[p[0]] || 0)) d.meta.seq[p[0]] = m; }));
    C.touche(); console.warn('sync : ' + n + ' enregistrement(s) repris de ' + (nomCle ? 'du journal' : 'la copie de secours'));
  }
  return n;
}
/* ---------- journal immédiat (2.16.0) ----------
   Au moment même où une vente (ou toute pièce) est validée, elle est écrite dans un petit journal
   (quelques Ko) avant l'enregistrement complet de la boutique. Si le téléphone s'éteint juste
   après la vente, elle est reprise au redémarrage. */
let jLen = {}, jMod = new Set();
{ const m0 = C.modifie; C.modifie = function () { for (let i = 0; i < arguments.length; i++) if (arguments[i] && typeof arguments[i] === 'object') jMod.add(arguments[i]); return m0.apply(C, arguments); }; }
function journalDepart() { jLen = {}; jMod = new Set(); const d = C.db; for (const p in LISTES) jLen[LISTES[p]] = (d[LISTES[p]] || []).length; }
function journaliser() {
  if (!compte || !C.db || !C.db.users || !C.db.users.length) return;
  try {
    const d = C.db, L = [], vus = new Set();
    for (const p in LISTES) {
      const nom = LISTES[p], X = d[nom] || [], n0 = jLen[nom] == null ? X.length : jLen[nom];
      if (X.length - n0 > 300) return; // gros arrivage depuis le serveur : déjà en sécurité, rien à journaliser
      for (let i = Math.max(0, n0); i < X.length; i++) { const k = p + '_' + X[i].id; if (!vus.has(k)) { vus.add(k); L.push([k, JSON.stringify(X[i])]); } }
    }
    jMod.forEach(x => { for (const p in LISTES) { const X = d[LISTES[p]]; if (X && X.indexOf(x) >= 0) { const k = p + '_' + x.id; if (!vus.has(k)) { vus.add(k); L.push([k, JSON.stringify(x)]); } break; } } });
    if (L.length) localStorage.setItem('sas_journal_' + compte.uid, JSON.stringify({ t: Date.now(), L })); else localStorage.removeItem('sas_journal_' + compte.uid);
  } catch (e) {}
}
/* Copie de secours (à chaque enregistrement) : tout ce qui n'est pas encore en ligne, à part de la
   boutique, dans le stockage du navigateur. */
function ecrireSecours(ent, uid) {
  try {
    const L = []; let trop = false;
    ent.forEach((v, k) => { if (trop || k === 'cfg' || sy.h[k] === v[1]) return; if (L.length >= 3000) { trop = true; return; } L.push([k, JSON.stringify(v[0])]); });
    if (trop) return; // grand premier envoi : la boutique est déjà sur le disque
    if (L.length) localStorage.setItem('sas_attente_' + uid, JSON.stringify({ t: Date.now(), L })); else localStorage.removeItem('sas_attente_' + uid);
  } catch (e) {}
}
/* ---------- enregistrement sur l'appareil ----------
   La boutique est rangée en morceaux (les pièces par mois, chaque liste à part), et l'état de la
   synchronisation est écrit DANS LA MÊME transaction. Seuls les morceaux qui contiennent un
   enregistrement modifié sont réécrits (quelques Ko par vente au lieu de plusieurs Mo). */
/* Ce qui a changé depuis le dernier enregistrement est repéré sans tout recalculer : une pièce
   nouvelle (jamais vue), une pièce dont l'empreinte a été effacée (modifiée), un mois dont le
   nombre de pièces a bougé (suppression, changement de date), ou une confirmation du serveur.
   Seuls ces mois sont réécrits ; les listes sans date (articles, clients…) le sont à chaque fois. */
let surDisque = new Set(), aEffacer = new Set(), aEcrire = new Set(), toutReecrire = true, vus = new WeakSet(), comptes = {}, dbVu = null, enEcriture = null, aRefaire = false;
const MOISC = new WeakMap();
const NON_DATEES = () => Object.keys(LISTES).filter(p => !DATEES.includes(p));
function morceauDe(p, x) { if (!DATEES.includes(p)) return p + '0'; let c = MOISC.get(x); if (c === undefined) { c = morceau(p, x); MOISC.set(x, c); } return c; }
function marquer(k, x) { if (!k || k === 'cfg' || !x) return; const p = k[0]; if (LISTES[p]) aEcrire.add(morceauDe(p, x)); }
async function ecrireTout(force) {
  if (!compte || !C.db || !C.db.users || !C.db.users.length) return true;
  if (!force && (autreFenetre || !proprio())) { cederLaMain(); return true; }
  const uid = compte.uid, d = C.db, pre = 'dbp_' + uid + '_';
  if (dbVu !== d) { toutReecrire = true; dbVu = d; } // boutique remplacée (restauration) : tout est réécrit
  /* filet : une pièce récente modifiée sur place sans C.modifie est quand même vue tout de suite */
  for (const p of DATEES) { const L = d[LISTES[p]] || []; for (let i = Math.max(0, L.length - 200); i < L.length; i++) { const x = L[i], h = EMP.get(x); if (h !== undefined && hache(JSON.stringify(x)) !== h) EMP.delete(x); } }
  const lensSnap = {}; for (const p in LISTES) lensSnap[LISTES[p]] = (d[LISTES[p]] || []).length; const modSnap = new Set(jMod), sigSnap = C.sig();
  const sales = new Set(aEffacer), nc = {}, tout = toutReecrire;
  aEcrire.forEach(c => sales.add(c)); aEcrire = new Set();
  /* pièces nouvelles ou modifiées, nombre de pièces par mois (rapide : pas de texte à refaire) */
  let n = 0;
  for (const p of DATEES) {
    const L = d[LISTES[p]] || [];
    for (let i = 0; i < L.length; i++) {
      const x = L[i]; let c = MOISC.get(x);
      if (c === undefined || !vus.has(x) || EMP.get(x) === undefined) { c = morceau(p, x); MOISC.set(x, c); if (!vus.has(x) || EMP.get(x) === undefined) { sales.add(c); empreinte(x); vus.add(x); } }
      nc[c] = (nc[c] || 0) + 1;
      if (++n % 20000 === 0) { await new Promise(r => setTimeout(r)); if (C.db !== d || !compte || compte.uid !== uid) return true; }
    }
  }
  for (const c in nc) if (nc[c] !== comptes[c]) sales.add(c);
  for (const c in comptes) if (!(c in nc)) sales.add(c);
  NON_DATEES().forEach(p => sales.add(p + '0'));
  if (tout) surDisque.forEach(c => sales.add(c)), Object.keys(nc).forEach(c => sales.add(c));
  /* les morceaux à écrire */
  const parts = {}, mettre = (k, x, c) => { const P = parts[c] || (parts[c] = { recs: [], e: {}, h: {}, b: {} }); P.recs.push(x); if (DATEES.includes(k[0])) P.e[k] = empreinte(x); if (sy.h[k] != null) P.h[k] = sy.h[k]; if (sy.b[k] != null) P.b[k] = sy.b[k]; };
  for (const p in LISTES) {
    const dat = DATEES.includes(p), L = d[LISTES[p]] || [];
    if (!dat) { if (sales.has(p + '0')) L.forEach(x => mettre(p + '_' + x.id, x, p + '0')); continue; }
    for (let i = 0; i < L.length; i++) { const x = L[i], c = MOISC.get(x); if (sales.has(c)) mettre(p + '_' + x.id, x, c); }
  }
  const ops = [], tous = new Set(surDisque);
  sales.forEach(c => { if (parts[c]) { ops.push([pre + c, parts[c]]); tous.add(c); } else { ops.push([pre + c, undefined]); tous.delete(c); } });
  /* hors morceaux : la configuration et les suppressions voulues pas encore parties */
  const hx = {}; if (sy.h.cfg) hx.cfg = sy.h.cfg; const rt = d.meta.retires || {}; for (const k in rt) if (sy.h[k] != null) hx[k] = sy.h[k];
  d.meta.sauveLe = Date.now();
  const listes = new Set(Object.values(LISTES)), base = {}; for (const k in d) if (!listes.has(k)) base[k] = d[k];
  ops.push(['db_' + uid, { v: 3, sauveLe: d.meta.sauveLe, base, parts: [...tous], sy: { last: sy.last, init: sy.init, hx, bcfg: sy.b.cfg || null, env: sy.env || {} } }]);
  if (tout) ops.push(['sync_' + uid, undefined]); // ancien format
  if (await Store.tx(ops)) {
    surDisque = tous; aEffacer = new Set(); comptes = nc; if (tout) toutReecrire = false;
    jLen = lensSnap; modSnap.forEach(x => jMod.delete(x)); // ce qui est sur le disque sort du journal
    if (C.sig() === sigSnap && !jMod.size) { try { localStorage.removeItem('sas_journal_' + uid); } catch (e) {} } else journaliser();
    try { localStorage.removeItem('sas_db2_' + uid); localStorage.removeItem('sas_db_' + uid); } catch (e) {}
    return true;
  }
  toutReecrire = true; sales.forEach(c => aEcrire.add(c)); // le disque n'est plus sûr : tout sera réécrit
  try { localStorage.setItem('sas_db2_' + uid, JSON.stringify({ db: d, sy })); return true; } catch (e) {}
  return false;
}
async function persister(force) {
  if (enEcriture) { aRefaire = true; return enEcriture; }
  enEcriture = (async () => { let ok = true; do { aRefaire = false; try { ok = await ecrireTout(force); } catch (e) { console.warn('enregistrement', e); ok = false; } } while (aRefaire); return ok; })();
  try { const ok = await enEcriture; enEcriture = null; memoirePleine(!ok); return ok; } finally { enEcriture = null; }
}
/* Lecture de la boutique : format en morceaux (v2, v3) ou ancien format (une seule pièce). */
async function chargerBoutique(uid) {
  let db = null, s2 = null, perdu = false; aVerifier = null; surDisque = new Set(); aEffacer = new Set(); aEcrire = new Set(); toutReecrire = true; vus = new WeakSet(); comptes = {}; dbVu = null;
  const idx = await Store.brut('db_' + uid), pre = 'dbp_' + uid + '_';
  if (idx && (idx.v === 2 || idx.v === 3)) {
    const lus = await Store.prefixe(pre), dispo = new Map(lus), v3 = idx.v === 3;
    db = Object.assign({}, idx.base);
    for (const p in LISTES) if (!Array.isArray(db[LISTES[p]])) db[LISTES[p]] = [];
    const h = Object.assign({}, v3 ? idx.sy.hx : idx.sy.h), b = v3 ? {} : Object.assign({}, idx.sy.b || {});
    if (v3 && idx.sy.bcfg) b.cfg = idx.sy.bcfg;
    idx.parts.slice().sort().forEach(c => {
      const P = dispo.get(pre + c); if (!P) { perdu = true; return; }
      const p = c[0], L = db[LISTES[p]] || (db[LISTES[p]] = []), garde = DATEES.includes(p);
      const e = P.e || {}; let nb = 0;
      P.recs.forEach(x => { L.push(x); if (garde) { const k = p + '_' + x.id; if (v3 && e[k]) { EMP.set(x, e[k]); vus.add(x); } MOISC.set(x, c); nb++; } });
      if (garde) comptes[c] = (comptes[c] || 0) + nb;
      Object.assign(h, P.h || {}); Object.assign(b, P.b || {}); surDisque.add(c);
    });
    lus.forEach(([cle]) => { const c = cle.slice(pre.length); if (!idx.parts.includes(c)) aEffacer.add(c); }); // morceau orphelin : effacé au prochain enregistrement
    if (v3 && !perdu) toutReecrire = false; else comptes = {};
    for (const p of DATEES) { const L = db[LISTES[p]]; for (let i = 1; i < L.length; i++) if (L[i - 1].date > L[i].date) { L.sort((a, c) => a.date - c.date); break; } }
    s2 = { h, last: idx.sy.last, init: idx.sy.init, b, env: Object.assign({}, idx.sy.env || {}) };
    if (v3 && !perdu) aVerifier = Object.keys(idx.sy.hx || {}); // le reste vient des morceaux, avec ses enregistrements : rien à vérifier
  } else {
    db = await Store.get('db_' + uid); s2 = await Store.get('sync_' + uid);
  }
  /* copie gardée dans le navigateur quand la mémoire de l'appareil était pleine */
  try { const o = JSON.parse(localStorage.getItem('sas_db2_' + uid) || 'null'); if (o && o.db && (!db || ((o.db.meta || {}).sauveLe || 0) > ((db.meta || {}).sauveLe || 0))) { db = o.db; s2 = o.sy; toutReecrire = true; comptes = {}; } } catch (e) {}
  s2 = s2 || { h: {}, last: 0, init: false }; if (!s2.b) s2.b = {}; if (!s2.env) s2.env = {};
  return { db: db || C.vide(), sy: s2, perdu };
}
/* Ce que l'état de synchro croit en ligne mais que la boutique n'a pas : on le redemande au
   serveur, document par document (jamais effacé en ligne, jamais toute la boutique relue). */
let aRedemander = [];
async function redemander(cles) {
  if (!cles.length) return;
  cles.forEach(k => { delete sy.h[k]; delete sy.b[k]; });
  console.warn('sync : ' + cles.length + ' enregistrement(s) absent(s) de cet appareil, redemandé(s) au serveur');
  if (window.FB && FB.lireDocs && compte) {
    const uid = compte.uid;
    try { const docs = await FB.lireDocs(uid, cles); if (compte && compte.uid === uid && appliquer(docs)) { persister(); if (!S.user || ($('#modale').hidden && S.vue !== 'caisse' && S.vue !== 'achat')) rendre(); } return; } catch (e) { console.warn('sync', e); }
  }
  sy.last = 0; pagesFaites = null; if (arret) { arret(); arret = null; } setTimeout(() => demarrerSync(), 0);
}
/* Base commune manquante (passage depuis une version plus ancienne, relecture) : pour tout
   enregistrement identique à ce que le serveur a confirmé, la version de l'appareil EST la base.
   Sans elle, une fusion ne saurait pas quel appareil a changé quoi. */
function remplirBases() {
  const d = C.db; if (!sy.b) sy.b = {};
  if (d.users && d.users.length && !sy.b.cfg && sy.h.cfg) { const j = JSON.stringify(cfgLocal(d)); if (hache(j) === sy.h.cfg) sy.b.cfg = j; }
  for (const p of 'atki') { const nom = LISTES[p]; if (!nom) continue; (d[nom] || []).forEach(x => { const k = p + '_' + x.id; if (sy.b[k] || !sy.h[k]) return; const j = JSON.stringify(x); if (hache(j) === sy.h[k]) sy.b[k] = j; }); }
}
let aVerifier = null;
function manquantsAuChargement() {
  const d = C.db, retires = (d.meta && d.meta.retires) || {};
  if (aVerifier) { const out = []; aVerifier.forEach(k => { if (k === 'cfg' || retires[k] || !LISTES[k[0]]) return; const id = k.slice(2); if (!(d[LISTES[k[0]]] || []).some(x => x.id === id)) out.push(k); }); return out; }
  const ids = new Set(), out = [];
  for (const p in LISTES) (d[LISTES[p]] || []).forEach(x => ids.add(p + '_' + x.id));
  for (const k in sy.h) if (k !== 'cfg' && !ids.has(k) && !retires[k]) out.push(k);
  return out;
}
function memoirePleine(on) {
  let el = document.getElementById('plein');
  if (!on) { if (el) el.remove(); return; }
  if (el) return;
  el = document.createElement('div'); el.id = 'plein';
  el.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(16,38,31,.92);display:flex;align-items:center;justify-content:center;padding:20px';
  el.innerHTML = '<div style="background:#fff;color:#10261F;border-radius:16px;max-width:420px;padding:22px;font:inherit;text-align:center"><b style="display:block;font-size:1.15rem;margin-bottom:8px;color:#B3261E">Mémoire de l’appareil pleine</b>' +
    '<p style="margin:0 0 10px">Les dernières opérations <b>ne sont pas enregistrées</b> sur cet appareil' + (navigator.onLine !== false ? ' (elles partent en ligne dès que possible)' : '') + '.</p>' +
    '<p style="margin:0 0 16px">Ne fermez pas l’application. Libérez de la place (photos, vidéos WhatsApp, applications inutiles), puis appuyez sur Réessayer.</p>' +
    '<button id="pleinOk" style="background:#0E7A53;color:#fff;border:0;border-radius:12px;padding:12px 18px;font:inherit;font-weight:700;width:100%">Réessayer</button></div>';
  document.body.appendChild(el);
  el.querySelector('#pleinOk').onclick = () => persister().then(ok => toast(ok ? 'Enregistré' : 'Toujours pas de place sur l’appareil', !ok));
}
/* Passage en arrière-plan (WhatsApp, appel) : on enregistre ce qui attend, sans jeter les calculs
   déjà faits (avant, tout était recalculé au retour : plusieurs secondes de gel). */
function sauverMaintenant() { clearTimeout(tSauve); journaliser(); const r = persister(); reessayer(700); return r; }
function sauver(tout) {
  C.touche(); // la base a changé : les index (soldes, rapports, alertes) sont à refaire
  journaliser(); // tout de suite, avant l'enregistrement complet
  clearTimeout(tSauve);
  if (tout) { const r = persister(); clearTimeout(tPousse); tPousse = setTimeout(pousser, 700); return r; }
  tSauve = setTimeout(() => persister(), 120);
  clearTimeout(tPousse); tPousse = setTimeout(pousser, 700);
}
const JESSAI = 7; // durée de l'essai gratuit, en jours
const HORS_LIGNE_MAX = 21; // jours d'utilisation sans contact avec le serveur
/* Heure de l'appareil (2.15.0) : comparée à celle du serveur à chaque ouverture en ligne.
   Avec plus de 30 minutes d'écart, les ventes seraient datées du mauvais jour et sortiraient
   des « ventes d'aujourd'hui » : on demande de régler l'heure avant de travailler. */
let ecartHeure = 0;
const ECART_MAX = 30 * 6e4;
function verifierLicence() {
  const now = Date.now();
  if (!compte) { etat = { ok: false, raison: etat.raison === 'chargement' ? 'chargement' : 'compte' }; return; }
  if (Math.abs(ecartHeure) > ECART_MAX) { etat = { ok: false, raison: 'horloge', ecart: ecartHeure }; return; }
  /* Plancher de temps : la date vue la plus avancée. lic.sol vient du serveur et résiste
     à l'effacement des données de l'application ; lic.vu n'est qu'un repère local. */
  const sol = Math.max(lic.vu || 0, lic.sol || 0);
  if (sol && now < sol - 864e5) { etat = { ok: false, raison: 'horloge' }; return; } // 2.16.0 : un jour de tolérance (avant : deux)
  if (now > (lic.vu || 0) + 36e5) { lic.vu = now; Store.set('lic', lic); }
  /* Sans licence vendue, la boutique vit sur son essai gratuit, daté par le serveur. */
  let fin = licFin, essai = false;
  if (fin == null && lic.essai) { fin = lic.essai + JESSAI * 864e5; essai = true; }
  if (fin == null) { etat = { ok: false, raison: 'attente' }; return; }
  const reste = Math.ceil((fin - now) / 864e5), aVie = fin > Date.UTC(2090, 0, 1), expDate = new Date(fin);
  /* 2.16.0 : un appareil qui ne se connecte jamais ne peut pas travailler indéfiniment sur une
     licence qu'il ne peut plus vérifier. Au-delà de 21 jours d'utilisation sans contact avec le
     serveur, on demande une connexion (quelques secondes suffisent). */
  const jour = new Date(now).toDateString(); if (!Array.isArray(lic.hj)) lic.hj = [];
  if (!lic.hj.includes(jour)) { lic.hj.push(jour); if (lic.hj.length > 40) lic.hj = lic.hj.slice(-40); Store.set('lic', lic); }
  if (!aVie && lic.hj.length > HORS_LIGNE_MAX) { etat = { ok: false, raison: 'connexion' }; return; }
  if (reste <= 0) etat = { ok: false, raison: essai ? 'essaiFini' : 'expiree', expDate, essai };
  else if (!sy.init) etat = { ok: false, raison: 'premier', licOk: true };
  else etat = { ok: true, aVie, essai, reste: aVie ? Infinity : reste, expDate, type: 1 };
}
/* Premier chargement (nouvel appareil, données effacées) : la boutique est téléchargée par pages
   et enregistrée au fur et à mesure, au lieu d'un seul bloc qui gelait l'écran de longues minutes. */
let enTelechargement = false, pagesFaites = null, juste = null;
function finirApplication(d, mouv, touchees) {
  if (mouv) { const s = {}; d.mouvements.forEach(m => { const a = s[m.articleId] || (s[m.articleId] = {}); a[m.depotId] = (a[m.depotId] || 0) + m.qte; }); d.stock = s; }
  if (dedoublonner(d, touchees)) setTimeout(pousser, 50);
  controleUser(avantUser);
}
async function chargerParPages(uid) {
  const depuis = Math.max(0, sy.last - 3e5); let curseur = null, n = 0; const lot = { mouv: false, touchees: new Set(), avant: S.user ? { id: S.user.id, pin: S.user.pin } : null };
  majSync('charge');
  const fin = async () => { if (lot.mouv || lot.touchees.size) { avantUser = lot.avant; finirApplication(C.db, lot.mouv, lot.touchees); await persister(); } return true; };
  for (;;) {
    const r = await delai(FB.pageDocs(uid, depuis, curseur, 2000), 25000); // réseau qui ne répond plus : on réessaie
    if (!compte || compte.uid !== uid) return false;
    if (r.docs.length) { appliquer(r.docs, lot); await persister(); }
    n += r.docs.length; curseur = r.curseur;
    const el = $('#etatSync'); if (el) el.textContent = 'Téléchargement de la boutique… ' + n;
    if (r.docs.length < 2000) return fin();
    await new Promise(ok => setTimeout(ok, 30));
  }
}
function demarrerSync() {
  if (arret || enTelechargement || !compte || !window.FB || !(etat.ok || etat.licOk)) return;
  const uid = compte.uid;
  if (FB.pageDocs && pagesFaites !== uid && (!sy.init || sy.last === 0)) {
    enTelechargement = true;
    chargerParPages(uid).then(ok => { enTelechargement = false; if (ok) { pagesFaites = uid; juste = uid; demarrerSync(); } }, e => { enTelechargement = false; console.warn('sync', e); majSync(navigator.onLine === false ? 'horsligne' : 'erreur'); setTimeout(demarrerSync, 5000); });
    return;
  }
  /* juste après le téléchargement par pages, l'écoute repart presque de la fin : sinon une boutique
     écrite en ligne en quelques minutes (migration, restauration) serait relue une 2e fois d'un bloc */
  const marge = juste === uid ? 1e4 : 3e5; juste = null;
  arret = FB.ecouterDocs(uid, Math.max(0, sy.last - marge), docs => {
    dernierContact = Date.now();
    const premier = !sy.init; sy.init = true;
    if (lic.hj && lic.hj.length > 1 && navigator.onLine !== false) { lic.hj = []; Store.set('lic', lic); } // le serveur répond : compteur hors ligne remis à zéro
    const change = appliquer(docs);
    if (change || premier || docs.length) persister(); // rien reçu (écho vide) : rien à écrire
    if (aRenvoyer) { aRenvoyer = false; reessayer(300); }
    if (aRedemander.length) { const l = aRedemander; aRedemander = []; redemander(l); }
    if (premier) { verifierLicence(); rendre(); pousser(); }
    else if (change && (!S.user || ($('#modale').hidden && S.vue !== 'caisse' && S.vue !== 'achat'))) rendre();
  }, () => { arret = null; majSync('erreur'); });
  if (etat.ok) pousser();
}
/* 2.18.0 : les modules du gérant (achats et commandes fournisseur, comptabilité) ne sont chargés que quand une
   boutique s'ouvre : la page de présentation d'une première visite s'affiche plus vite sur un réseau lent.
   Ils sont chargés AVANT les données de la boutique (leurs listes doivent exister au chargement), puis protégés
   (actions réservées au gérant). Fichier manquant : on ne charge pas la boutique à moitié. */
const MODULES_TARDIFS = ['simul.js', 'bcs.js', 'compta.js'];
let modulesCharges = null;
const modulesOk = new Set(); // un fichier déjà exécuté n'est jamais rechargé (il s'emballerait deux fois)
function chargerModules() {
  if (window.__DEMO || typeof C.compta === 'function' && typeof C.bc === 'function' && typeof C.comptaDroit === 'function') return Promise.resolve(true);
  if (!modulesCharges) modulesCharges = MODULES_TARDIFS.reduce((p, f) => p.then(ok => ok && (modulesOk.has(f) || new Promise(res => {
    const s = document.createElement('script'); s.src = f; s.onload = () => { modulesOk.add(f); res(true); }; s.onerror = () => { s.remove(); res(false); }; document.body.appendChild(s);
  }))), Promise.resolve(true)).then(ok => { if (ok) protegerActions(); else modulesCharges = null; return ok; });
  return modulesCharges;
}
function modulesManquants() {
  try { if (navigator.onLine !== false && 'caches' in window && !sessionStorage.getItem('sas_modules_rl')) { sessionStorage.setItem('sas_modules_rl', '1'); caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))).finally(() => location.reload()); return; } } catch (e) {}
  document.body.innerHTML = '<div style="max-width:420px;margin:15vh auto;padding:22px;font:16px system-ui;text-align:center;color:#10261F"><b style="font-size:1.2rem">Mise à jour incomplète</b><p>Une partie de l’application n’a pas pu être chargée. Vos données sont intactes sur cet appareil. Connectez-vous à Internet puis rouvrez SAS STOCK.</p></div>';
}
async function ouvrirCompte(u) {
  if (arret) arret(); if (arretLic) arretLic(); arret = arretLic = null;
  clearTimeout(tSauve); clearTimeout(tPousse); clearTimeout(tReessai);
  if (compte && C.db && C.db.users && C.db.users.length) await persister(); // ce qui était en mémoire est d'abord écrit
  compte = null; // personne n'écrit pendant le chargement
  S.user = null; S.pinU = null; S.pin = ''; S.panier = panierVide(); S.ach = null; S.vue = 'accueil'; licFin = null; syncEtat = 'attente';
  if (!u) { C.db = C.vide(); sy = { h: {}, last: 0, init: false }; etat = { ok: false, raison: 'compte' }; rendre(); return; }
  if (!(await chargerModules()) && !(await chargerModules())) { modulesManquants(); return; }
  try { sessionStorage.removeItem('sas_modules_rl'); } catch (e) {}
  Store.set('dernier', u);
  const ch = await chargerBoutique(u.uid), l = await Store.get('lic_' + u.uid);
  compte = u; C.db = ch.db; sy = ch.sy; licFin = l ? l.fin : null; _ent = null; _entPr = null; aRedemander = [];
  await chargerMalDates();
  if (!C.db.retours) C.db.retours = []; // boutique créée avant les retours
  const repris = reprendreSecours(u.uid) + reprendreSecours(u.uid, 'sas_journal_'), absents = manquantsAuChargement();
  journalDepart();
  if (absents.length) { absents.forEach(k => { delete sy.h[k]; delete sy.b[k]; }); aRedemander = absents; console.warn('sync : ' + absents.length + ' enregistrement(s) à redemander au serveur'); }
  remplirBases();
  if (ch.perdu) sy.last = 0; // un morceau de la boutique manque sur l'appareil : tout est relu
  dbVu = C.db;
  if (repris || absents.length || toutReecrire) persister();
  prevoirVerif(9e4);
  verifierLicence(); rendre();
  if (!window.FB) return;
  /* Une seule écriture à l'ouverture : elle met la fiche à jour et rend l'heure du
     serveur, qui fixe le plancher anti-recul et la date de début de l'essai. */
  if (FB.ouverture) FB.ouverture(u).then(h => {
    if (!h || !compte || compte.uid !== u.uid) return;
    const av = etat.ok + '|' + etat.raison;
    ecartHeure = h.now - Date.now(); // heure du serveur moins heure de l'appareil
    if (lic.vu && lic.vu > h.now + 36e5) { avanceVue = Math.max(avanceVue, lic.vu - h.now); lic.vu = h.now; sauverMalDates(); } // 2.16.1 : l'appareil s'était cru dans le futur, le serveur fait foi
    lic.sol = Math.max(lic.sol || 0, h.now); lic.essai = h.essai || null; lic.hj = []; Store.set('lic', lic); // contact avec le serveur : le compteur de jours hors ligne repart de zéro
    verifierLicence();
    const nf = chercherFuturs(h.now);
    if (av !== etat.ok + '|' + etat.raison || nf) rendre();
    demarrerSync();
  }).catch(() => {});
  else FB.profil(u).catch(() => {});   // ancienne liaison Firebase : pas d'essai gratuit
  arretLic = FB.ecouterLicence(u.uid, fin => {
    licFin = fin; Store.set(cle('lic'), { fin }); if (navigator.onLine !== false && lic.hj && lic.hj.length) { lic.hj = []; Store.set('lic', lic); }
    const av = etat.ok + '|' + etat.raison; verifierLicence();
    if (av !== etat.ok + '|' + etat.raison) rendre();
    demarrerSync();
  }, () => {});
  demarrerSync();
}
function texteLicence() {
  if (!etat.ok) return etat.raison === 'essaiFini' ? 'Essai gratuit terminé' : 'Aucune licence active';
  if (etat.essai) return 'Essai gratuit : il reste ' + etat.reste + ' jour' + (etat.reste > 1 ? 's' : '');
  return etat.aVie ? 'Licence à vie' : 'Licence valable jusqu’au ' + dj(etat.expDate.getTime()) + ' (' + etat.reste + ' jour' + (etat.reste > 1 ? 's' : '') + ')';
}
/* Demande de licence prête à envoyer : le vendeur reçoit l'adresse du compte, qui est
   la seule chose dont il a besoin pour activer la boutique depuis sa page Licences. */
function lienDemande(texte) {
  const nom = C.db && C.db.meta && C.db.meta.shop && C.db.meta.shop.nom ? C.db.meta.shop.nom : '';
  const m = 'Bonjour ' + REVENDEUR.nom + ', je souhaite activer ma licence SAS STOCK' + (nom ? ' pour ma boutique ' + nom : '') + '. Mon compte : ' + (compte ? compte.email : '') + '.';
  return '<a class="btn p large" style="margin-top:10px" target="_blank" rel="noopener" href="https://wa.me/' + REVENDEUR.tel2.replace(/\D/g, '') + '?text=' + encodeURIComponent(m) + '">' + texte + '</a>';
}
function vueActivation() {
  const r = etat.raison, mail = compte ? '<div class="code" style="font-size:1rem;letter-spacing:0;word-break:break-all">' + esc(compte.email) + '</div>' : '';
  const changer = '<button class="btn large" style="margin-top:10px" data-a="quitterCompte">Utiliser un autre compte Google</button>';
  if (r === 'chargement') return porte('<p class="ex">Ouverture de votre boutique…</p>');
  if (r === 'autre') return porte('<p class="ex">SAS STOCK est déjà ouvert dans une autre fenêtre ou un autre onglet de cet appareil.</p><div class="carte"><p>Pour ne perdre aucune vente, une seule fenêtre travaille à la fois. Fermez l’autre fenêtre, ou continuez ici : l’autre s’arrêtera.</p></div><button class="btn p large" style="margin-top:10px" data-a="ouvrirIci">Travailler dans cette fenêtre</button>');
  if (r === 'premier') return porte('<p class="ex">Chargement de vos données…</p><div class="carte"><p>La première ouverture sur cet appareil demande Internet. Vérifiez votre connexion : le chargement reprend tout seul.</p></div>' + changer, 1);
  if (r === 'connexion') return porte('<p class="ex">Connectez cet appareil à Internet quelques instants.</p><div class="carte"><p>SAS STOCK n’a pas pu vérifier votre licence depuis plus de ' + HORS_LIGNE_MAX + ' jours d’utilisation. Vos données sont bien gardées sur l’appareil.</p><p class="petit doux" style="margin-top:8px">Activez les données mobiles ou le Wi-Fi, puis appuyez sur Réessayer.</p></div><button class="btn p large" style="margin-top:10px" data-a="ouvrirIci">Réessayer</button>');
  if (r === 'horloge') {
    const vraie = etat.ecart ? new Date(Date.now() + etat.ecart) : null, f = x => dj(x.getTime()) + ' à ' + z2(x.getHours()) + 'h' + z2(x.getMinutes());
    return porte('<p class="ex">La date ou l’heure de cet appareil est fausse.</p><div class="carte">' + (vraie ? '<p>Cet appareil indique le <b>' + f(new Date()) + '</b>.<br>La bonne heure est le <b>' + f(vraie) + '</b>.</p>' : '') +
      '<p class="petit doux" style="margin-top:8px">Vos ventes seraient enregistrées au mauvais jour. Ouvrez les réglages de l’appareil, activez « Régler l’heure automatiquement » et choisissez le fuseau d’Abidjan (GMT), puis appuyez sur Réessayer.</p>' + (vraie ? '' : '<p class="petit doux" style="margin-top:8px">Si l’heure de l’appareil est déjà juste, connectez-le à Internet quelques secondes puis appuyez sur Réessayer : SAS STOCK vérifiera l’heure auprès du serveur.</p>') + '</div>' +
      '<button class="btn p large" style="margin-top:10px" data-a="ouvrirIci">Réessayer</button>');
  }
  if (r === 'attente') return porte('<p class="ex">Votre compte est créé. Il reste à activer votre licence.</p><div class="carte"><span class="petit doux gras">Votre adresse à envoyer à ' + esc(REVENDEUR.nom) + '</span>' + mail +
    '<button class="btn mini" data-a="copier" data-t="' + esc(compte.email) + '">Copier l’adresse</button><p class="petit doux" style="margin-top:10px">Dès que ' + esc(REVENDEUR.nom) + (REVENDEUR.tel ? ' (' + esc(REVENDEUR.tel) + ')' : '') + ' active votre licence, l’application s’ouvre toute seule sur cet écran.</p></div>' + changer, 1);
  if (r === 'essaiFini') return porte('<p class="ex">Votre essai gratuit de ' + JESSAI + ' jours s’est terminé le ' + dj(etat.expDate.getTime()) + '. <b>Tout ce que vous avez saisi est conservé</b> : vos articles, vos ventes et vos clients reviennent dès que votre licence est activée.</p>' +
    '<div class="carte"><span class="petit doux gras">Votre compte</span>' + mail + lienDemande('Demander ma licence sur WhatsApp') +
    '<p class="petit doux" style="margin-top:10px">Ou appelez ' + esc(REVENDEUR.nom) + ' au ' + esc(REVENDEUR.tel) + '. L’application se rouvrira toute seule dès l’activation.</p></div>' + changer, 1);
  if (r === 'expiree') return porte('<p class="ex">Votre licence a expiré le ' + dj(etat.expDate.getTime()) + '. Vos données sont conservées. Contactez ' + esc(REVENDEUR.nom) + ' pour la prolonger : l’application se rouvrira toute seule.</p><div class="carte"><span class="petit doux gras">Votre compte</span>' + mail + '</div>' + changer, 1);
  return porte('<p class="ex">Connectez-vous avec le compte Google de votre boutique. Vos données seront les mêmes sur votre téléphone et votre ordinateur.</p><div class="carte">' +
    (window.FB ? '<button class="btn p large" data-a="google">Continuer avec Google</button>' : '<p>Connexion Internet nécessaire pour la première ouverture. Vérifiez votre réseau puis rouvrez l’application.</p>') + '</div>', 1);
}
function modaleLicence() {
  ouvrir('Compte et licence', '<div class="carte"><p class="gras">' + esc(texteLicence()) + '</p><p class="petit doux" style="margin-top:10px">Compte Google de la boutique</p><p style="word-break:break-all">' + esc(compte.email) + '</p>' +
    '<p class="petit doux" style="margin-top:10px">État : ' + esc(TXT[syncEtat] === 'SAS STOCK' ? 'En attente' : TXT[syncEtat]) + '</p></div>' +
    '<div class="carte" style="margin-top:12px">' + (etat.essai ? '<p class="petit doux">Votre essai se termine le ' + dj(etat.expDate.getTime()) + '. Demandez votre licence dès maintenant : tout ce que vous avez saisi est conservé.</p>' + lienDemande('Demander ma licence sur WhatsApp') + '<p class="petit doux" style="margin-top:12px">Ou contactez ' + esc(REVENDEUR.nom) + ' :</p>' : '') + '<p class="petit doux">' + (etat.essai ? '' : 'Pour prolonger la licence ou obtenir de l’aide, contactez ' + esc(REVENDEUR.nom) + ' :') + '</p><p style="margin-top:6px"><a class="gras" style="color:inherit" href="tel:' + REVENDEUR.tel2 + '">' + esc(REVENDEUR.tel) + '</a></p><p style="word-break:break-all"><a style="color:inherit" href="mailto:' + REVENDEUR.mail + '">' + esc(REVENDEUR.mail) + '</a></p></div>' +
    '<button class="btn p large" style="margin-top:12px" data-a="synchro">Synchroniser maintenant</button>' + (admin() ? '<button class="btn large" style="margin-top:8px" data-a="quitterCompte">Utiliser un autre compte Google</button>' : '')); // changer de compte : gérant seulement
}
A.licence = () => modaleLicence();
A.google = () => FB.connecter().catch(e => toast(/popup/.test(e && e.code || '') ? 'Fenêtre Google fermée ou bloquée. Réessayez.' : 'Connexion impossible. Vérifiez votre Internet.', true));
A.synchro = () => { fermer(); if (!arret) demarrerSync(); pousser(); toast('Synchronisation lancée'); };
A.quitterCompte = () => confirmer('Changer de compte Google', 'Cet appareil sera déconnecté de la boutique. Les données restent en ligne et reviennent à la prochaine connexion.', 'Se déconnecter', () => { if (window.FB) FB.deconnecter(); else ouvrirCompte(null); }, true);
addEventListener('online', () => { majSync(syncEtat); if (!arret) demarrerSync(); pousser(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && compte) { if (!arret) demarrerSync(); reessayer(800); } });
setInterval(() => { if (compte && etat.ok && navigator.onLine !== false && !enPousse) pousser(); }, 60000); // filet : un envoi raté repart tout seul
/* Application ouverte sans réseau (2.15.0) : la liaison avec le serveur n'a pas pu se charger.
   Dès que le réseau répond de nouveau, on rouvre l'application au calme (aucune vente en cours,
   aucune fenêtre ouverte) pour que les ventes partent sans attendre la prochaine ouverture. */
let tLiaison = null;
function relierQuandPossible() {
  if (window.FB || window.__DEMO || tLiaison || location.protocol === 'file:') return;
  tLiaison = setTimeout(async () => {
    tLiaison = null; if (window.FB) return;
    let joignable = false;
    try { await fetch('https://www.gstatic.com/generate_204?t=' + Date.now(), { mode: 'no-cors', cache: 'no-store' }); joignable = true; } catch (e) {}
    const calme = !(S.panier && S.panier.lignes && S.panier.lignes.length) && !S.ach && ($('#modale') || { hidden: true }).hidden && !document.getElementById('plein');
    if (joignable && calme) { await persister(); location.reload(); } else relierQuandPossible();
  }, 15000);
}
addEventListener('online', relierQuandPossible);
setTimeout(relierQuandPossible, 20000);
addEventListener('offline', () => majSync(syncEtat));
async function demarrer() {
  if (window.__DEMO && window.demoDemarrer) return window.demoDemarrer(); // demo.html : boutique d'exemple, rien n'est enregistré
  await prendreLaMain();
  await Store.open();
  lic = (await Store.get('lic')) || {};
  if (!lic.appareil) { lic.appareil = LIC.newDeviceCode(); await Store.set('lic', lic); }
  C.db = C.vide(); etat = { ok: false, raison: 'chargement' }; rendre();
  const l = $('#lance'); if (l) setTimeout(() => { l.style.opacity = 0; setTimeout(() => l.remove(), 380); }, 750);
  let recu = false;
  const brancher = () => FB.onUser(u => { recu = true; if (!u) etat = { ok: false, raison: 'compte' }; ouvrirCompte(u); });
  if (window.FB) brancher(); else {
    addEventListener('fb-pret', brancher, { once: true });
    setTimeout(async () => { if (!recu) { etat = { ok: false, raison: 'compte' }; ouvrirCompte((await Store.get('dernier')) || null); } }, 7000);
  }
  setInterval(() => { const av = etat.ok; verifierLicence(); if (av !== etat.ok) rendre(); }, 6e5);
  try { if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
    /* nouvelle version installée pendant que l'application est ouverte : on recharge tout de suite
       si personne n'est en train de travailler (écran du code secret), sinon à la prochaine ouverture */
    const avait = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (avait && !S.user && !document.getElementById('plein')) persister().then(() => location.reload()); });
  } } catch (e) {}
}


/* ---------- restauration d'une copie (2.15.0) ----------
   Par défaut, on AJOUTE ce qui manque (rien n'est effacé, ni ici ni sur les autres appareils).
   Le remplacement complet reste possible, mais il dit d'abord combien de ventes il effacera. */
let copieEnAttente = null;
function proposerRestauration(d) {
  copieEnAttente = d;
  const ids = new Set(d.db.ventes.map(v => v.id)), perdues = C.db.ventes.filter(v => !ids.has(v.id)).length;
  ouvrir('Restaurer la copie', '<div class="carte"><p>Copie du <b>' + dj(d.date || Date.now()) + '</b> : ' + d.db.articles.length + ' articles, ' + d.db.ventes.length + ' ventes.</p></div>' +
    '<button class="btn p large" style="margin-top:12px" data-a="restAjout">Ajouter ce qui manque (conseillé)</button><p class="petit doux" style="margin:6px 2px 0">Remet les ventes, articles et clients de la copie qui ne sont plus dans la boutique. Rien n’est effacé.</p>' +
    '<button class="btn d large" style="margin-top:14px" data-a="restTout">Tout remplacer par la copie</button><p class="petit doux" style="margin:6px 2px 0">' + (perdues ? '<b>' + perdues + ' vente' + (perdues > 1 ? 's' : '') + ' faite' + (perdues > 1 ? 's' : '') + ' depuis cette copie ser' + (perdues > 1 ? 'ont effacées' : 'a effacée') + ' sur tous vos appareils.</b>' : 'Les données actuelles seront remplacées sur tous vos appareils.') + '</p>');
}
A.restAjout = () => {
  const c = copieEnAttente && copieEnAttente.db; if (!c) return; let n = 0; const d = C.db;
  for (const p in LISTES) { const nom = LISTES[p]; if (!Array.isArray(c[nom])) continue; const L = d[nom] || (d[nom] = []), ids = new Set(L.map(x => x.id));
    c[nom].forEach(x => { if (x && x.id && !ids.has(x.id)) { L.push(x); n++; } }); }
  if (n) {
    ['ventes', 'achats', 'reglements', 'depenses', 'mouvements', 'retours'].forEach(l => (d[l] || []).sort((a, b) => a.date - b.date));
    const s = {}; d.mouvements.forEach(m => { const a = s[m.articleId] || (s[m.articleId] = {}); a[m.depotId] = (a[m.depotId] || 0) + m.qte; }); d.stock = s;
    [['V', 'ventes'], ['A', 'achats'], ['R', 'reglements'], ['T', 'retours']].forEach(p => (d[p[1]] || []).forEach(y => { const m = parseInt(String(y.num).split('-')[1], 10); if (m > (d.meta.seq[p[0]] || 0)) d.meta.seq[p[0]] = m; }));
    if (typeof dedoublonner === 'function') dedoublonner(d);
  }
  copieEnAttente = null; fermer(); sauver(true); rendre(); toast(n ? n + ' élément' + (n > 1 ? 's' : '') + ' remis depuis la copie' : 'Rien ne manquait : la boutique contient déjà tout');
};
A.restTout = () => {
  const d = copieEnAttente; if (!d) return;
  confirmer('Tout remplacer', 'Dernière vérification : la boutique sera remplacée par la copie du ' + dj(d.date || Date.now()) + ' sur tous vos appareils. Ce qui a été fait depuis sera effacé.', 'Remplacer', () => { copieEnAttente = null; garderBloques(d.db); C.db = d.db; forcerSuppr = true; sauver(true); S.user = null; S.pinU = null; S.panier = panierVide(); S.ach = null; rendre(); toast('Copie restaurée'); }, true);
};

/* ---------- une seule fenêtre à la fois (2.13.1) ----------
   Deux onglets ouverts sur la même boutique gardaient chacun leur copie en mémoire et
   l'enregistraient tour à tour : l'onglet resté ouvert sans les ventes faites dans l'autre
   effaçait ces ventes du disque avant qu'elles partent en ligne. Désormais la dernière
   fenêtre ouverte travaille ; les autres s'arrêtent et n'écrivent plus rien. */
const MOI = Math.random().toString(36).slice(2) + Date.now().toString(36);
let autreFenetre = false;
const proprio = () => { try { const v = localStorage.getItem('sas_fenetre'); return !v || v === MOI; } catch (e) { return true; } };
/* 2.16.0 : la fenêtre qui travaillait enregistre TOUT (vente en cours d'écriture comprise) puis
   répond ; la nouvelle attend cette réponse (6 s au plus) avant de lire le disque. */
setInterval(() => { if (!autreFenetre && proprio()) try { localStorage.setItem('sas_fenetre_vie', String(Date.now())); } catch (e) {} }, 2000);
/* fenêtre fermée ou rechargée : elle le dit, la suivante n'attend pas sa réponse */
addEventListener('pagehide', () => { if (!autreFenetre && proprio()) try { localStorage.removeItem('sas_fenetre_vie'); } catch (e) {} });
addEventListener('pageshow', e => { if (e.persisted) { if (!proprio()) cederLaMain(); else try { localStorage.setItem('sas_fenetre_vie', String(Date.now())); } catch (x) {} } });
async function prendreLaMain() {
  let avant = null, vie = 0; try { avant = localStorage.getItem('sas_fenetre'); vie = +localStorage.getItem('sas_fenetre_vie') || 0; localStorage.setItem('sas_fenetre', MOI); } catch (e) {}
  if (!avant || avant === MOI) return;
  if (Date.now() - vie < 7000) await new Promise(r => {
    const fin = setTimeout(() => { removeEventListener('storage', f); r(); }, 6000);
    function f(e) { if (e.key === 'sas_fenetre_ok' && e.newValue === MOI) { clearTimeout(fin); removeEventListener('storage', f); r(); } }
    addEventListener('storage', f);
  });
  else await new Promise(r => setTimeout(r, 400));
}
function devenirInactif() {
  if (autreFenetre) return;
  autreFenetre = true;
  clearTimeout(tSauve); clearTimeout(tPousse); clearTimeout(tReessai);
  if (arret) arret(); if (arretLic) arretLic(); arret = arretLic = null;
  S.user = null; etat = { ok: false, raison: 'autre' };
  try { const m = $('#modale'); if (m && !m.hidden) fermer(); } catch (e) {}
  rendre();
}
let cession = null;
function cederLaMain() {
  if (autreFenetre || cession) return cession;
  let lui = ''; try { lui = localStorage.getItem('sas_fenetre') || ''; } catch (x) {}
  clearTimeout(tSauve); clearTimeout(tPousse);
  cession = (async () => { try { if (compte && C.db) await ecrireTout(true); } catch (x) {} try { localStorage.setItem('sas_fenetre_ok', lui); } catch (x) {} devenirInactif(); })();
  return cession;
}
addEventListener('storage', e => { if (e.key === 'sas_fenetre' && e.newValue && e.newValue !== MOI) cederLaMain(); });
{
  const setBase = Store.set.bind(Store);
  Store.set = function (k, v) {
    if (/^(db|sync)_/.test(k) && (autreFenetre || !proprio())) { cederLaMain(); return Promise.resolve(false); }
    return setBase(k, v);
  };
  const pousserBase = pousser;
  pousser = function () { if (autreFenetre || !proprio()) { cederLaMain(); return Promise.resolve(); } return pousserBase(); };
  const verifBase = verifierLicence;
  verifierLicence = function () { if (autreFenetre) { etat = { ok: false, raison: 'autre' }; return; } verifBase(); };
  const demarrerSyncBase = demarrerSync;
  demarrerSync = function () { if (autreFenetre) return; demarrerSyncBase(); };
}
A.ouvrirIci = () => location.reload();

/* 2.16.1 — Heure de l'appareil avancée pendant un travail hors ligne.
   1) Au retour du réseau, l'heure du serveur fait foi : un appareil qui s'était cru dans le futur
      n'est plus bloqué sur l'écran « heure fausse » une fois l'heure remise à l'heure juste.
   2) Une pièce ne peut pas avoir été faite APRÈS son arrivée sur le serveur (m) ni après l'heure
      réelle du serveur : ces pièces sont repérées sans fausse alerte.
   3) Le gérant corrige leur date en un geste ; la date d'origine est gardée dans la pièce. */
const AVANCE_MIN = 30 * 6e4;
let malDates = {}, avanceVue = 0, mdUid = null;
async function chargerMalDates() {
  malDates = {}; avanceVue = 0; mdUid = compte ? compte.uid : null; if (!compte) return;
  try { const o = await Store.get(cle('maldates')); if (o && mdUid === compte.uid) { malDates = o.k || {}; avanceVue = o.av || 0; } } catch (e) {}
}
function sauverMalDates() { if (!compte || mdUid !== compte.uid) return; try { Store.set(cle('maldates'), { k: malDates, av: avanceVue }); } catch (e) {} }
function signalerFutur(k) { if (!malDates[k]) { malDates[k] = 1; return true; } return false; }
/* toutes les pièces datées après l'heure réelle (serveur) */
function chercherFuturs(reel) {
  const d = C.db; if (!d || !reel) return 0; let n = 0;
  for (const p of DATEES) for (const x of (d[LISTES[p]] || [])) if (x && x.date > reel + AVANCE_MIN && signalerFutur(p + '_' + x.id)) n++;
  if (n) sauverMalDates(); return n;
}
/* pièces signalées encore présentes et toujours mal datées */
function piecesMalDatees() {
  const out = [], d = C.db; if (!d) return out;
  for (const k in malDates) { const p = k[0], L = d[LISTES[p]]; if (!L) continue; const x = L.find(y => y.id === k.slice(2)); if (x && !x.dateOrigine) out.push({ k, p, x }); }
  return out;
}
function bandeauDates() {
  if (!S.user || !admin() || S.vue !== 'accueil') return '';
  const L = piecesMalDatees(), nv = L.filter(o => o.p === 'v').length; if (!L.length) return '';
  return '<div class="bandeau" style="border-radius:12px;margin-bottom:10px"><span><b>' + (nv ? nv + ' vente' + (nv > 1 ? 's' : '') : L.length + ' opération' + (L.length > 1 ? 's' : '')) + '</b> ' + (nv > 1 || (!nv && L.length > 1) ? 'ont' : 'a') + ' été enregistrée' + ((nv || L.length) > 1 ? 's' : '') + ' avec une date dans le futur (heure de l’appareil fausse).</span> <button class="btn mini p" data-a="corrigerDates">Corriger les dates</button></div>';
}
/* écart proposé : l'avance de l'horloge mesurée au retour du réseau, sinon de quoi ramener la plus récente à maintenant */
function ecartPropose(L, reel) {
  const max = Math.max.apply(null, L.map(o => o.x.date));
  const auPlus = max - reel; // décalage minimal pour que plus rien ne soit dans le futur
  return avanceVue > 0 && avanceVue >= auPlus - AVANCE_MIN ? avanceVue : auPlus;
}
const dureeTxt = ms => { const th = Math.round(ms / 36e5), j = Math.floor(th / 24), h = th % 24; return (j ? j + ' jour' + (j > 1 ? 's' : '') : '') + (j && h ? ' et ' : '') + (h || !j ? h + ' heure' + (h > 1 ? 's' : '') : ''); };
A.corrigerDates = () => {
  const L = piecesMalDatees(); if (!L.length) { rendre(); return; }
  const reel = Date.now() + (ecartHeure || 0), e = ecartPropose(L, reel);
  const noms = { v: 'vente', c: 'achat', r: 'paiement', e: 'dépense', m: 'mouvement de stock', x: 'retour' }, compteP = {};
  L.forEach(o => { compteP[o.p] = (compteP[o.p] || 0) + 1; });
  const det = Object.keys(compteP).filter(p => p !== 'm').map(p => compteP[p] + ' ' + noms[p] + (compteP[p] > 1 ? 's' : '')).join(', ');
  const ex = L.filter(o => o.p === 'v').sort((a, b) => a.x.date - b.x.date).slice(0, 3).map(o => '<li>' + esc(o.x.num || '') + ' : ' + dh(o.x.date) + ' → <b>' + dh(Math.min(o.x.date - e, reel)) + '</b></li>').join('');
  ouvrir('Corriger les dates', '<div class="carte"><p>' + esc(det || L.length + ' opérations') + ' portent une date dans le futur : l’heure de l’appareil était en avance quand elles ont été saisies.</p>' +
    '<p style="margin-top:8px">SAS STOCK propose de les reculer de <b>' + esc(dureeTxt(e)) + '</b>' + (avanceVue > 0 ? ' (avance de l’horloge mesurée au retour d’Internet)' : '') + '.</p>' +
    (ex ? '<ul class="petit" style="margin:8px 0 0 18px">' + ex + '</ul>' : '') +
    '<p class="petit doux" style="margin-top:8px">Les numéros de facture, les montants et le stock ne changent pas. La date d’origine reste notée dans chaque pièce.</p></div>' +
    '<button class="btn p large" style="margin-top:10px" data-a="appliquerDates" data-e="' + Math.round(e) + '">Corriger les dates</button>' +
    '<button class="btn large" style="margin-top:8px" data-a="fermer">Plus tard</button>');
};
A.appliquerDates = d => {
  const L = piecesMalDatees(); if (!L.length) { fermer(); rendre(); return; }
  const e = +d.e, reel = Date.now() + (ecartHeure || 0), maintenant = Date.now(), listes = new Set();
  if (!(e > 0)) return;
  L.forEach(({ k, p, x }) => {
    marquer(k, x); // l'ancien mois de la pièce sera réécrit
    const av = x.date; x.dateOrigine = av; x.dateCorrigeeLe = maintenant;
    const recule = t => (typeof t === 'number' && t > reel + AVANCE_MIN) ? Math.min(t - e, reel) : t;
    x.date = Math.min(av - e, reel);
    Object.keys(x).forEach(f => { if (f !== 'dateOrigine' && f !== 'dateCorrigeeLe' && f !== 'date' && /Le$/.test(f)) x[f] = recule(x[f]); });
    C.modifie(x); MOISC.delete(x); marquer(k, x); listes.add(LISTES[p]);
    delete malDates[k];
  });
  listes.forEach(n => C.db[n].sort((a, b) => a.date - b.date));
  avanceVue = 0; sauverMalDates();
  sauver(true); fermer(); toast(L.filter(o => o.p !== 'm').length + ' date(s) corrigée(s).'); rendre();
};
RESERVE_GERANT.A.push('corrigerDates', 'appliquerDates');
/* 2.16.2 — Copie de sécurité : sur le forfait gratuit, le serveur ne garde aucune sauvegarde.
   Au-delà de 7 jours sans copie, le gérant voit un rappel en haut de l'accueil (pas seulement
   dans les notifications) et fait la copie en un geste. « Plus tard » le masque jusqu'au lendemain. */
const clePlusTard = () => 'sas_copie_plustard_' + (compte ? compte.uid : '');
function bandeauCopie() {
  if (!S.user || !admin() || S.vue !== 'accueil' || window.__DEMO || !etat || !etat.ok || etat.essai || !C.db || C.db.ventes.length < 10) return '';
  const now = Date.now(), sv = C.db.meta.sauvegarde || 0; if (now - sv <= 7 * 864e5) return '';
  let pt = 0; try { pt = +(localStorage.getItem(clePlusTard()) || 0); } catch (e) {} if (now < pt) return '';
  const j = sv ? Math.floor((now - sv) / 864e5) : 0;
  return '<div class="bandeau" style="border-radius:12px;margin-bottom:10px"><span><b>' + (sv ? 'Dernière copie de sécurité il y a ' + j + ' jours.' : 'Aucune copie de sécurité sur cet appareil.') + '</b> Gardez le fichier sur une clé USB ou envoyez-le-vous sur WhatsApp.</span> <span style="white-space:nowrap"><button class="btn mini p" data-a="copieMaintenant">Faire la copie</button> <button class="btn mini" data-a="copiePlusTard">Plus tard</button></span></div>';
}
A.copieMaintenant = () => { exporter(); rendre(); };
RESERVE_GERANT.A.push('copieMaintenant');
A.copiePlusTard = () => { try { localStorage.setItem(clePlusTard(), String(Date.now() + 864e5)); } catch (e) {} rendre(); };

A.tiersPlus = () => { S.f.tmax = (S.f.tmax || 60) + 300; const el = $('#tl'); if (el) el.innerHTML = listeTiers(); };
/* 2.16.0 : fichiers de deux versions mélangés (mise à jour interrompue) : on ne démarre pas sur
   un mélange. On vide le cache de l'application et on recharge ; sans réseau, on le dit. */
const V3 = '2.18.0';
function versionsCoherentes() {
  if (VERSION === V3 && C.V === V3) return true;
  let tente = false; try { tente = sessionStorage.getItem('sas_maj') === V3; sessionStorage.setItem('sas_maj', V3); } catch (e) {}
  if (!tente && navigator.onLine !== false && 'caches' in window) { caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))).finally(() => location.reload()); return false; }
  document.body.innerHTML = '<div style="max-width:420px;margin:15vh auto;padding:22px;font:16px system-ui;text-align:center;color:#10261F"><b style="font-size:1.2rem">Mise à jour incomplète</b><p>Une partie de la nouvelle version de SAS STOCK n’a pas pu être téléchargée. Vos données sont intactes.</p><p>Connectez l’appareil à Internet, puis appuyez sur Réessayer.</p><button style="background:#0E7A53;color:#fff;border:0;border-radius:12px;padding:12px 18px;font:inherit;font-weight:700" onclick="try{sessionStorage.removeItem(\'sas_maj\')}catch(e){};location.reload()">Réessayer</button></div>';
  return false;
}
if (versionsCoherentes()) demarrer();
