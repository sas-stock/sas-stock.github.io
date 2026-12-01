/* SAS STOCK — suivi du stock par arrivage (lots), calculé à partir des achats et des mouvements */
'use strict';
let cacheLots = null;
const jourCourt = d => new Date(d).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' });
const jourLong = d => { const s = new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); return s.charAt(0).toUpperCase() + s.slice(1); };
/* Chaque ligne d'achat est un lot ; chaque ajout manuel (stock de départ, import, inventaire en plus) aussi.
   Les sorties (ventes, inventaires en moins) puisent d'abord dans le lot choisi à la caisse, sinon dans le plus ancien. */
function tousLesLots() {
  const D = C.db, cle = D.mouvements.length + '|' + D.achats.length + '|' + D.ventes.length + '|' + (D.mouvements.length ? D.mouvements[D.mouvements.length - 1].id : '') + '|' + D.achats.filter(a => a.annule).length + '|' + D.ventes.filter(v => v.annule).length;
  if (cacheLots && cacheLots.cle === cle) return cacheLots.parArticle;
  const P = {}, art = id => P[id] || (P[id] = { lots: [], conso: 0, choisi: {} });
  D.achats.forEach(ac => {
    if (ac.annule) return;
    const vus = {};
    ac.lignes.forEach(l => {
      const x = art(l.articleId); let lot = vus[l.articleId];
      if (!lot) { lot = vus[l.articleId] = { cle: ac.id, type: 'achat', achatId: ac.id, date: ac.date, ref: ac.num, bon: ac.ref || '', fournisseurId: ac.fournisseurId, qte: 0, pa: l.pu, sortis: 0 }; x.lots.push(lot); }
      lot.qte += l.qte;
    });
  });
  D.mouvements.forEach(m => {
    const x = art(m.articleId);
    if (m.type === 'ajustement' && m.qte > 0) x.lots.push({ cle: m.id, type: 'ajout', date: m.date, ref: m.ref || 'Ajout de stock', qte: m.qte, pa: (C.article(m.articleId) || {}).pa || 0, sortis: 0 });
    else if (m.type === 'vente' || (m.type === 'ajustement' && m.qte < 0)) x.conso -= m.qte;
    else if (m.type === 'annulation' && m.qte > 0) x.conso -= m.qte; // vente annulée : les articles reviennent
  });
  D.ventes.forEach(v => { if (v.annule) return; v.lignes.forEach(l => { if (l.lot && l.articleId) { const x = art(l.articleId); x.choisi[l.lot] = (x.choisi[l.lot] || 0) + l.qte; } }); });
  Object.keys(P).forEach(id => {
    const x = P[id]; x.lots.sort((a, b) => a.date - b.date || (a.cle < b.cle ? -1 : 1));
    let reste = Math.max(0, x.conso);
    x.lots.forEach(l => { const c = Math.min(x.choisi[l.cle] || 0, l.qte, reste); l.sortis += c; reste -= c; });
    x.lots.forEach(l => { const c = Math.min(l.qte - l.sortis, reste); if (c > 0) { l.sortis += c; reste -= c; } });
    if (reste > 0 && x.lots.length) x.lots[x.lots.length - 1].sortis += reste; // vente sans stock : reste négatif sur le dernier lot
    x.lots.forEach(l => { l.reste = Math.round((l.qte - l.sortis) * 1000) / 1000; });
  });
  cacheLots = { cle, parArticle: P };
  return P;
}
const lotsArticle = id => (tousLesLots()[id] || { lots: [] }).lots;
const nomLot = l => l.type === 'achat' ? jourCourt(l.date) + ' · ' + l.ref : jourCourt(l.date) + ' · ' + l.ref;

/* ---------- liste des arrivages (Stock > Arrivages) ---------- */
function arrivages() {
  const P = tousLesLots(), A = {};
  Object.keys(P).forEach(aid => P[aid].lots.forEach(l => {
    const k = l.type === 'achat' ? l.achatId : 'aj-' + new Date(l.date).toDateString();
    const g = A[k] || (A[k] = { cle: k, type: l.type, date: l.date, ref: l.type === 'achat' ? l.ref : 'Ajouts manuels', bon: l.bon || '', fournisseurId: l.fournisseurId, lignes: [] });
    g.lignes.push(Object.assign({ articleId: aid }, l)); if (l.date < g.date) g.date = l.date;
  }));
  return Object.values(A).sort((a, b) => b.date - a.date);
}
const totArr = g => g.lignes.reduce((s, l) => { s.q += l.qte; s.r += Math.max(0, l.reste); s.v += Math.max(0, l.reste) * (l.pa || 0); return s; }, { q: 0, r: 0, v: 0 });
function carteArrivage(g) {
  const t = totArr(g), pc = t.q ? Math.round(100 * t.r / t.q) : 0, f = g.fournisseurId && C.tiers(g.fournisseurId);
  return '<button class="ligne arr" data-a="ficheArrivage" data-id="' + esc(g.cle) + '"><div class="f"><b>' + esc(jourLong(g.date)) + '</b>' +
    '<span>' + esc([g.ref, f ? f.nom : '', g.bon ? 'Bon ' + g.bon : ''].filter(Boolean).join(' · ')) + '</span>' +
    '<i class="jauge"><i style="width:' + pc + '%"></i></i></div>' +
    '<div class="d"><b class="n">' + F(t.r) + ' / ' + F(t.q) + '</b><span>' + (t.r > 0 ? 'restants' : 'tout est sorti') + '</span></div></button>';
}
const stockArrBase = V.stock;
function puceArr() { return '<button class="puce' + (S.f.stab === 'arrivages' ? ' on' : '') + '" data-a="onglet" data-c="stab" data-k="arrivages">Arrivages</button>'; }
const ongletsArr = h => h.replace(/<button class="puce( on)?" data-a="onglet" data-c="stab" data-k="mouvements">/, m => puceArr() + m);
function contenuArr() {
  const q = sansAccent(S.f.arrq || '').trim();
  const L = arrivages().filter(g => !q || sansAccent([jourLong(g.date), jourCourt(g.date), g.ref, g.bon, (C.tiers(g.fournisseurId) || {}).nom || ''].concat(g.lignes.map(l => (C.article(l.articleId) || {}).nom || '')).join(' ')).indexOf(q) >= 0);
  const enStock = L.filter(g => totArr(g).r > 0), vides = L.filter(g => !(totArr(g).r > 0));
  if (!L.length) return '<div class="carte">' + (q ? vide('Aucun arrivage trouvé', 'Cherchez par jour (lundi), date, fournisseur ou article.') : vide('Aucun arrivage', 'Chaque achat enregistré dans Journaux > Achats devient un arrivage, avec sa date et son fournisseur.')) + '</div>';
  return (enStock.length ? '<p class="petit doux gras" style="margin:2px 2px 6px">Encore en stock</p><div class="liste">' + enStock.map(carteArrivage).join('') + '</div>' : '') +
    (vides.length ? '<p class="petit doux gras" style="margin:16px 2px 6px">Entièrement vendus</p><div class="liste">' + vides.slice(0, 60).map(carteArrivage).join('') + '</div>' : '');
}
V.stock = function () {
  const h = ongletsArr(stockArrBase());
  if (S.f.stab !== 'arrivages') return h;
  const i = h.indexOf('</div>', h.indexOf('<div class="puces">')) + 6;
  return h.slice(0, i) + '<div class="cherche" style="margin-bottom:10px">' + ic('loupe') + '<input data-in="arrq" value="' + esc(S.f.arrq || '') + '" placeholder="Chercher : lundi, date, fournisseur, article…" autocomplete="off"></div><div id="arrl">' + contenuArr() + '</div>';
};
I.arrq = v => { S.f.arrq = v; const el = $('#arrl'); if (el) el.innerHTML = contenuArr(); };
A.ficheArrivage = d => {
  const g = arrivages().find(x => x.cle === d.id); if (!g) return;
  const t = totArr(g), f = g.fournisseurId && C.tiers(g.fournisseurId), adm = admin();
  ouvrir(jourLong(g.date), '<p class="petit doux" style="margin-bottom:10px">' + esc([g.ref, f ? f.nom : '', g.bon ? 'Bon ' + g.bon : '', new Date(g.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })].filter(Boolean).join(' · ')) + '</p>' +
    '<div class="grille" style="margin-bottom:12px"><div class="chiffre"><span>Reçus</span><b class="n">' + F(t.q) + '</b></div><div class="chiffre"><span>Encore en stock</span><b class="n">' + F(t.r) + '</b></div>' +
    (adm ? '<div class="chiffre"><span>Valeur restante (achat)</span><b class="n">' + M(Math.round(t.v)) + '</b></div>' : '') + '</div>' +
    '<div class="liste">' + g.lignes.slice().sort((a, b) => b.reste - a.reste).map(l => { const a = C.article(l.articleId) || { nom: '?' };
      return '<button class="ligne" data-a="ficheArticle" data-id="' + l.articleId + '"><div class="f"><b>' + esc(a.nom) + '</b><span>Reçus ' + F(l.qte) + ' · sortis ' + F(l.sortis) + (adm ? ' · acheté ' + M(l.pa) : '') + '</span></div><div class="d"><b class="n' + (l.reste > 0 ? '' : ' doux') + '">' + F(l.reste) + '</b><span>restant' + (Math.abs(l.reste) > 1 ? 's' : '') + '</span></div></button>'; }).join('') + '</div>' +
    (g.type === 'achat' && adm ? '<button class="btn f large" style="margin-top:12px" data-a="detailAchat" data-id="' + g.cle + '">Voir le bon d’achat</button>' : '') +
    '<p class="petit doux" style="margin-top:12px">Les ventes puisent d’abord dans l’arrivage le plus ancien, sauf si un autre arrivage est choisi à la caisse.</p>');
};

/* ---------- fiche article : stock par arrivage ---------- */
const ficheArticleArrBase = ficheArticle;
ficheArticle = function (id) {
  ficheArticleArrBase(id);
  const L = lotsArticle(id), restants = L.filter(l => l.reste > 0).reverse(); if (!L.length) return;
  const liste = $('#modale .liste'); if (!liste) return;
  liste.insertAdjacentHTML('afterend', '<p class="petit doux gras" style="margin:14px 2px 6px">Par arrivage</p><div class="liste">' +
    (restants.length ? restants.map(l => '<button class="ligne" data-a="ficheArrivage" data-id="' + esc(l.type === 'achat' ? l.achatId : 'aj-' + new Date(l.date).toDateString()) + '"><div class="f"><b>' + esc(jourLong(l.date)) + '</b><span>' + esc(l.type === 'achat' ? l.ref + ((C.tiers(l.fournisseurId) || {}).nom ? ' · ' + C.tiers(l.fournisseurId).nom : '') : l.ref) + '</span></div><div class="d"><b class="n">' + F(l.reste) + '</b><span>sur ' + F(l.qte) + '</span></div></button>').join('')
      : '<div class="ligne"><div class="f"><span>Aucun arrivage en stock</span></div></div>') + '</div>');
};

/* ---------- caisse : choisir l'arrivage (option) ---------- */
const lotsEnStock = aid => lotsArticle(aid).filter(l => l.reste > 0);
const caisseArrBase = V.caisse;
V.caisse = function () {
  let h = caisseArrBase();
  if (!C.db.meta.opt.choixLot) return h;
  S.panier.lignes.forEach((l, i) => {
    if (l.libre) return;
    const L = lotsEnStock(l.articleId); if (L.length < 2 && !l.lot) return;
    const sel = '<label class="lotc"><span>Arrivage</span><select data-ch="pLot" data-i="' + i + '"><option value="">Le plus ancien (automatique)</option>' +
      L.map(x => '<option value="' + esc(x.cle) + '"' + (l.lot === x.cle ? ' selected' : '') + '>' + esc(nomLot(x)) + ' (' + F(x.reste) + ' restants)</option>').join('') + '</select></label>';
    h = h.replace(new RegExp('(<div class="pl" data-i="' + i + '">[\\s\\S]*?<span class="st">[^<]*</span>)'), '$1' + sel);
  });
  return h;
};
CH.pLot = (v, el) => { const l = S.panier.lignes[+el.dataset.i]; if (l) l.lot = v || undefined; };
const pValiderArrBase = A.pValider;
A.pValider = () => {
  const p = S.panier, lots = p.lignes.map(l => l.lot);
  const avant = C.creerVente, avantR = C.remplacerVente;
  C.creerVente = function (o) { o.lignes.forEach((l, i) => { if (lots[i]) l.lot = lots[i]; }); return avant.call(this, o); };
  try { pValiderArrBase(); } finally { C.creerVente = avant; C.remplacerVente = avantR; }
};

/* ---------- réglage ---------- */
const reglagesArrBase = V.reglages;
V.reglages = function () {
  return reglagesArrBase().replace('<span>Autoriser la caisse à modifier le prix de vente</span></label>', '<span>Autoriser la caisse à modifier le prix de vente</span></label>' +
    '<label class="coche" style="margin:12px 0 0"><input type="checkbox" data-ch="optLot"' + (C.db.meta.opt.choixLot ? ' checked' : '') + '><span>À la caisse, permettre de choisir l’arrivage (lundi, vendredi…) d’où sort l’article</span></label>');
};
CH.optLot = (v, el) => { C.db.meta.opt.choixLot = el.checked; sauver(); toast(el.checked ? 'Choix de l’arrivage activé à la caisse' : 'Choix de l’arrivage désactivé'); };

/* ---------- option : un trait entre chaque article sur la facture (2.7.1) ---------- */
{
const majTraits = () => document.body.classList.toggle('traits-fact', !!(C.db && C.db.meta.opt && C.db.meta.opt.traitsFact));
const ouvrirTraitsBase = ouvrir;
ouvrir = function (t, h) { majTraits(); return ouvrirTraitsBase(t, h); };
const reglagesTraitsBase = V.reglages;
V.reglages = function () {
  const h = reglagesTraitsBase(), k = '<span>Autoriser la caisse à modifier le prix de vente</span></label>';
  const o = '<label class="coche" style="margin:12px 0 0"><input type="checkbox" data-ch="optTraits"' + (C.db.meta.opt.traitsFact ? ' checked' : '') + '><span>Sur les factures, tracer un trait entre chaque article</span></label>';
  return h.includes(k) ? h.replace(k, k + o) : h;
};
CH.optTraits = (v, el) => { C.db.meta.opt.traitsFact = el.checked; sauver(); majTraits(); toast(el.checked ? 'Les factures auront un trait entre chaque article' : 'Factures sans trait entre les articles'); };
}

/* ---------- fiche article : « + Achat » — un arrivage en deux secondes, sans repasser par Journaux > Achats ----------
   Enregistre un vrai achat d'une seule ligne : le stock augmente, le prix d'achat moyen se recalcule,
   et l'arrivage apparaît dans Stock > Arrivages avec sa date (aucun nouvel article n'est créé). */
const ficheArticleAchatBase = ficheArticle;
ficheArticle = function (id) {
  ficheArticleAchatBase(id);
  if (!admin()) return;
  const h = $('#modale [data-a="histoArticle"]'), rang = h && h.parentNode;
  if (rang) rang.insertAdjacentHTML('beforebegin', '<button class="btn p large" style="margin-top:14px" data-a="achatRapide" data-id="' + id + '">' + ic('ajout') + 'Achat</button>');
};
function dernierFournisseur(id) {
  for (let i = C.db.achats.length - 1; i >= 0; i--) { const ac = C.db.achats[i]; if (!ac.annule && ac.lignes.some(l => l.articleId === id) && C.tiers(ac.fournisseurId)) return ac.fournisseurId; }
  return '';
}
function fournisseurDivers() {
  let t = C.db.tiers.find(x => x.type === 'fournisseur' && x.nom.toLowerCase() === 'divers');
  if (!t) { t = { id: C.uid(), type: 'fournisseur', nom: 'Divers', tel: '' }; C.db.tiers.push(t); }
  return t.id;
}
/* champ date (calendrier du téléphone) pour les formulaires */
const champArrBase = champ;
champ = function (c) {
  if (c.t !== 'date') return champArrBase(c);
  return '<label class="ch"><span>' + esc(c.l) + '</span><input name="' + c.n + '" type="date" value="' + esc(c.v || '') + '"' + (c.max ? ' max="' + c.max + '"' : '') + (c.req ? ' required' : '') + '></label>';
};
const jourISO = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
/* « 2026-11-28 » → ce jour-là à midi ; aujourd'hui → maintenant */
function dateArrivage(v) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v || ''); if (!m) return Date.now();
  if (v === jourISO(Date.now())) return Date.now();
  const t = new Date(+m[1], +m[2] - 1, +m[3], 12).getTime();
  if (t > Date.now()) throw new Error('La date d’arrivage ne peut pas être dans le futur.');
  return t;
}
function formAchatRapide(id) {
  const a = C.article(id); if (!a) return;
  const fours = C.db.tiers.filter(t => t.type === 'fournisseur').sort((x, y) => x.nom.localeCompare(y.nom));
  const ch = [{ t: 'texte', l: 'Nouvel arrivage de « ' + a.nom + ' ». Le stock augmente et l’arrivage apparaît dans Stock > Arrivages, à la date choisie.' },
    { n: 'qte', l: 'Quantité reçue', t: 'nombre', req: 1 },
    { n: 'date', l: 'Date d’arrivage', t: 'date', v: jourISO(Date.now()), max: jourISO(Date.now()), req: 1 },
    { n: 'pu', l: 'Prix d’achat unitaire', t: 'nombre', v: a.pa || '' },
    { n: 'fournisseurId', l: 'Fournisseur', t: 'select', opts: [['', 'Sans fournisseur']].concat(fours.map(t => [t.id, t.nom])), v: dernierFournisseur(id) }];
  if (C.db.depots.length > 1) ch.push({ n: 'depotId', l: 'Reçu dans', t: 'select', opts: C.db.depots.map(d => [d.id, d.nom]) });
  ch.push({ n: 'paye', l: 'Montant payé au fournisseur (vide = tout est payé)', t: 'nombre' }, { n: 'ref', l: 'N° du bon de livraison (facultatif)' });
  formulaire('+ Achat', ch, v => {
    const date = dateArrivage(v.date), qte = num(v.qte), pu = v.pu === '' ? (a.pa || 0) : num(v.pu), paye = v.paye === '' ? null : num(v.paye);
    if (!(qte > 0)) throw new Error('Indiquez la quantité reçue.');
    if (!(pu >= 0)) throw new Error('Prix d’achat incorrect.');
    if (paye != null && !(paye >= 0)) throw new Error('Montant payé incorrect.');
    if (!v.fournisseurId && paye != null && paye < qte * pu) throw new Error('Choisissez le fournisseur pour noter ce qui reste à lui payer.');
    const ac = C.creerAchat({ lignes: [{ articleId: id, qte, pu }], fournisseurId: v.fournisseurId || fournisseurDivers(),
      depotId: v.depotId || C.db.depots[0].id, ref: (v.ref || '').trim(), paye, date, userId: S.user.id });
    return () => { ficheArticle(id); toast('Arrivage du ' + new Date(date).toLocaleDateString('fr-FR') + ' enregistré : +' + F(qte) + ' en stock (achat ' + ac.num + ')'); };
  }, { ok: 'Enregistrer l’arrivage' });
}
A.achatRapide = d => { if (admin()) formAchatRapide(d.id); };

/* ---------- caisse : vente passée — enregistrer aujourd'hui une vente faite un autre jour (gérant seulement) ----------
   La vente, la facture, le stock et l'encaissement sont datés du jour choisi (à midi) ;
   l'heure réelle de saisie est gardée dans v.saisieLe et affichée sur la vente. */
function dateVente(v) {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v || ''); if (!m || v === jourISO(Date.now())) return null;
  const t = new Date(+m[1], +m[2] - 1, +m[3], 12).getTime();
  if (t > Date.now()) throw new Error('La date de la vente ne peut pas être dans le futur.');
  return t;
}
const caisseVPBase = V.caisse;
V.caisse = function () {
  let h = caisseVPBase();
  const p = S.panier; if (!admin() || p.remplace) return h;
  const auj = jourISO(Date.now()), d = p.date || auj, passe = d !== auj;
  const bloc = '<label class="ch"><span>Date de la vente</span><input type="date" data-ch="pDate" value="' + d + '" max="' + auj + '"></label>' +
    (passe ? '<p class="info" style="display:block;margin:-4px 0 10px">Vente passée : elle sera enregistrée au <b>' + esc(jourLong(new Date(d + 'T12:00').getTime()).toLowerCase()) + '</b>.</p>' : '');
  h = h.replace('<p class="info" id="cinfo">', bloc + '<p class="info" id="cinfo">');
  if (passe) { const lib = 'Valider la vente du ' + new Date(d + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
    h = h.replace('id="cval">Valider la vente</button>', 'id="cval">' + esc(lib) + '</button>')
      .replace('data-a="pValider">Valider la vente</button>', 'data-a="pValider">Valider · ' + new Date(d + 'T12:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + '</button>'); }
  return h;
};
CH.pDate = v => { S.panier.date = v && v !== jourISO(Date.now()) ? v : ''; rendre(); };
const pValiderVPBase = A.pValider;
A.pValider = () => {
  const p = S.panier;
  if (!p.date || p.remplace || !admin()) return pValiderVPBase();
  let date; try { date = dateVente(p.date); } catch (e) { return toast(e.message, true); }
  if (!date) return pValiderVPBase();
  const avant = C.creerVente;
  C.creerVente = function (o) { o.date = date; const v = avant.call(this, o); v.saisieLe = Date.now(); return v; };
  try { pValiderVPBase(); } finally { C.creerVente = avant; }
};
/* sur la vente : rappeler qu'elle a été saisie plus tard (pas sur la facture imprimée) */
const ticketVenteVPBase = ticketVente;
ticketVente = function (id, nouveau) {
  ticketVenteVPBase(id, nouveau);
  const v = C.par(C.db.ventes, id); if (!v || !v.saisieLe) return;
  const f = $('#modale .facture');
  if (f) f.insertAdjacentHTML('beforebegin', '<p class="info nonimp" style="display:block;margin-bottom:10px">Vente du ' + esc(jourLong(v.date).toLowerCase()) +
    ', enregistrée le ' + new Date(v.saisieLe).toLocaleDateString('fr-FR') + ' à ' + new Date(v.saisieLe).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + '.</p>');
};
