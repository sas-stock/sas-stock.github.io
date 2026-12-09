/* SAS STOCK — commandes fournisseur (2.18.0)
   Une commande fournisseur BC-00001 se prépare, s'enregistre et se modifie autant de fois que nécessaire :
   le stock et les comptes ne bougent pas. Elle s'imprime (bon de commande, estimation interne) ou part sur WhatsApp.
   Le jour de la livraison, « Réceptionner » crée un vrai achat (A-…) avec les quantités et les prix réels :
   le stock et le prix d'achat moyen se mettent à jour. La réception peut être partielle : le reste attend.
   Les frais (transport, douane…) vont au choix dans les dépenses (par défaut) ou dans le prix d'achat des articles.

   Sécurité contre les doublons : la réception se fait EN LIGNE seulement. Avant de toucher au stock, l'appareil
   réserve la réception auprès du serveur (transaction sur un document « _bc_<id> » que la synchro ignore (premier caractère hors de LISTES)) :
   le compteur de réceptions du serveur doit être égal au nombre d'achats de cette commande connus ici. Si un autre
   appareil vient de réceptionner, son achat n'est pas encore arrivé ici : la réception est refusée.
   Les quantités reçues ne sont pas gardées dans la commande : elles viennent des achats liés (bcId). Une
   modification de la commande sur un autre appareil ne peut donc jamais effacer une réception. */
'use strict';
{
LISTES.b = 'bcs';
const bcs = () => { const d = C.db; if (!d) return []; if (!d.bcs) d.bcs = []; return d.bcs; };
const videBcBase = C.vide;
C.vide = function () { const d = videBcBase(); d.bcs = []; return d; };
const entitesBcBase = entites;
entites = function () { bcs(); return entitesBcBase(); };
const appliquerBcBase = appliquer;
appliquer = function (docs) { bcs(); return appliquerBcBase(docs); };

const r3 = x => Math.round(x * 1000) / 1000;
const err = m => { const e = new Error(m); e.metier = true; return e; };
const NOMS = { brouillon: 'Brouillon', envoyee: 'Envoyée', partielle: 'Reçue en partie', recue: 'Reçue', close: 'Close', annulee: 'Annulée' };

/* ---------- règles (C.*, testables sans écran) ---------- */
C.listeBcs = bcs;
C.bc = id => bcs().find(x => x.id === id) || null;
C.bcAchats = bc => C.db.achats.filter(a => a.bcId === bc.id);
C.bcRecus = bc => { const r = {}; C.bcAchats(bc).forEach(a => { if (a.annule) return; a.lignes.forEach(l => { r[l.articleId] = r3((r[l.articleId] || 0) + l.qte); }); }); return r; };
C.bcEtat = bc => {
  const R = C.bcRecus(bc), L = bc.lignes.map(l => { const recu = R[l.articleId] || 0; return { l, recu, reste: Math.max(0, r3(l.qte - recu)) }; });
  const actives = C.bcAchats(bc).filter(a => !a.annule).length, toutRecu = L.length > 0 && L.every(x => x.reste <= 0);
  const statut = bc.statut === 'annulee' ? 'annulee' : toutRecu ? 'recue' : bc.statut === 'close' ? 'close' : actives ? 'partielle' : bc.statut === 'envoyee' ? 'envoyee' : 'brouillon';
  const mt = bc.lignes.reduce((s, l) => s + Math.round(l.qte * l.pu), 0), fr = (bc.frais || []).reduce((s, f) => s + (f.m > 0 ? f.m : 0), 0);
  return { statut, nom: NOMS[statut], lignes: L, ouverte: ['brouillon', 'envoyee', 'partielle'].includes(statut), actives, mt, fr };
};
C.enCommande = aid => { let q = 0; bcs().forEach(bc => { if (!bc.lignes.some(l => l.articleId === aid)) return; const e = C.bcEtat(bc); if (e.ouverte) e.lignes.forEach(x => { if (x.l.articleId === aid) q += x.reste; }); }); return r3(q); };
function numeroBc() { let n = 0; bcs().forEach(x => { const k = parseInt(String(x.num).split('-')[1], 10); if (k > n) n = k; }); return 'BC-' + String(n + 1).padStart(5, '0'); }
function lignesPropres(lignes) {
  const m = new Map();
  (lignes || []).forEach(l => {
    const a = C.article(l.articleId); if (!a) throw err('Un article de la commande n’existe plus : retirez-le.');
    const q = r3(l.qte); if (!(q > 0)) throw err('Quantité invalide pour ' + a.nom + '.');
    if (!(l.pu >= 0)) throw err('Prix invalide pour ' + a.nom + '.');
    if (C.uniteEntiere && C.uniteEntiere(a) && !Number.isInteger(q)) throw err(a.nom + ' se compte par ' + (a.unite || 'pièce') + ' : nombre entier seulement.');
    const x = m.get(a.id); if (x) { x.qte = r3(x.qte + q); x.pu = l.pu; } else m.set(a.id, { articleId: a.id, nom: a.nom, qte: q, pu: l.pu });
  });
  if (!m.size) throw err('Ajoutez au moins un article.');
  return [...m.values()];
}
const fraisPropres = F0 => (F0 || []).filter(f => f && f.m > 0).map(f => ({ lib: String(f.lib || '').trim() || 'Frais', m: Math.round(f.m) }));
/* créer ou modifier (le stock ne bouge pas) */
C.bcEnregistrer = function (o, userId) {
  const lignes = lignesPropres(o.lignes), frais = fraisPropres(o.frais);
  let bc = o.id ? C.bc(o.id) : null;
  if (o.id && !bc) throw err('Commande introuvable.');
  if (bc) {
    const e = C.bcEtat(bc); if (!e.ouverte) throw err('Cette commande est « ' + e.nom + ' » : elle ne peut plus être modifiée.');
    const R = C.bcRecus(bc);
    for (const aid in R) { const l = lignes.find(x => x.articleId === aid); if (R[aid] > 0 && (!l || l.qte < R[aid])) throw err((C.article(aid) || {}).nom + ' : ' + F(R[aid]) + ' déjà reçu(s). La quantité commandée ne peut pas être plus petite.'); }
  }
  C.touche();
  if (!bc) { bc = { id: C.uid(), num: numeroBc(), date: Date.now(), userId, statut: 'brouillon', rev: 0 }; bcs().push(bc); }
  Object.assign(bc, { fournisseurId: o.fournisseurId || '', depotId: C.depot(o.depotId) ? o.depotId : C.db.depots[0].id, lignes, frais, maj: Date.now(), majPar: userId, rev: (bc.rev || 0) + 1 });
  C.modifie(bc); return bc;
};
C.bcStatut = function (id, statut, userId) {
  const bc = C.bc(id); if (!bc) throw err('Commande introuvable.');
  const e = C.bcEtat(bc);
  if (!e.ouverte) throw err('Cette commande est déjà « ' + e.nom + ' ».');
  if (statut === 'annulee' && e.actives) throw err('Une partie est déjà reçue : utilisez « Clore la commande » (le reste ne viendra pas).');
  if (statut === 'close' && !e.actives) throw err('Rien n’est encore reçu : annulez plutôt la commande.');
  if (statut === 'envoyee' && bc.statut !== 'brouillon') return bc;
  C.touche(); bc.statut = statut; bc.maj = Date.now(); bc.majPar = userId; bc.rev = (bc.rev || 0) + 1;
  if (statut === 'envoyee') bc.envoyeeLe = Date.now();
  C.modifie(bc); return bc;
};
/* contrôle complet AVANT la réservation en ligne : après, plus rien ne doit pouvoir échouer */
C.bcVerifierReception = function (bc, o) {
  const e = C.bcEtat(bc); if (!e.ouverte) throw err('Cette commande est « ' + e.nom + ' » : plus rien à recevoir.');
  if (!o.fournisseurId || !C.tiers(o.fournisseurId)) throw err('Choisissez le fournisseur qui livre.');
  if (!C.depot(o.depotId)) throw err('Choisissez le dépôt qui reçoit la marchandise.');
  const m = new Map();
  (o.lignes || []).forEach(l => {
    const x = e.lignes.find(y => y.l.articleId === l.articleId), a = C.article(l.articleId);
    if (l.qte == null || l.qte === '' || l.qte === 0) return;
    if (!x || !a) throw err('Un article de la commande n’existe plus : retirez-le de la commande.');
    const q = r3(l.qte); if (!(q > 0)) throw err('Quantité reçue invalide pour ' + a.nom + '.');
    if (C.uniteEntiere && C.uniteEntiere(a) && !Number.isInteger(q)) throw err(a.nom + ' : nombre entier seulement.');
    if (q > x.reste + 1e-9) throw err(a.nom + ' : ' + F(q) + ' reçu(s) mais il n’en reste que ' + F(x.reste) + ' à recevoir. Modifiez d’abord la commande.');
    if (!(l.pu >= 0)) throw err('Prix invalide pour ' + a.nom + '.');
    if (m.has(a.id)) throw err(a.nom + ' apparaît deux fois.');
    m.set(a.id, { articleId: a.id, qte: q, pu: l.pu });
  });
  if (!m.size) throw err('Indiquez au moins une quantité reçue.');
  const lignes = [...m.values()], mt = lignes.reduce((s, l) => s + Math.round(l.qte * l.pu), 0), frais = fraisPropres(o.frais), fr = frais.reduce((s, f) => s + f.m, 0);
  const paye = o.paye == null ? mt : o.paye;
  if (!(paye >= 0) || paye > mt) throw err('Le montant payé au fournisseur doit être compris entre 0 et ' + F(mt) + '.');
  const mode = o.modeFrais === 'achat' ? 'achat' : 'depense';
  return { lignes, mt, frais, fr, paye, mode };
};
C.bcRecevoir = function (id, o, userId, rid) {
  const bc = C.bc(id); if (!bc) throw err('Commande introuvable.');
  const p = C.bcVerifierReception(bc, o), avant = {};
  p.lignes.forEach(l => { avant[l.articleId] = Math.max(0, C.qteTot(l.articleId)); });
  const ac = C.creerAchat({ lignes: p.lignes, fournisseurId: o.fournisseurId, depotId: o.depotId, ref: (o.ref || '').trim(), paye: p.paye, userId });
  ac.bcId = bc.id; ac.bcNum = bc.num; ac.rid = rid || C.uid(); ac.modeFrais = p.mode; if (p.frais.length) ac.frais = p.frais;
  if (p.fr > 0 && p.mode === 'achat') { // frais répartis selon la valeur de chaque article (ou la quantité si tout est gratuit)
    const qt = ac.lignes.reduce((s, l) => s + l.qte, 0);
    ac.lignes.forEach(l => {
      const part = p.mt > 0 ? p.fr * l.qte * l.pu / p.mt : p.fr * l.qte / qt, a = C.article(l.articleId), av = avant[l.articleId];
      l.fr = Math.round(part / l.qte * 100) / 100;
      a.pa = Math.round((av * (l.paAvant || 0) + l.qte * (l.pu + l.fr)) / (av + l.qte)); l.paApres = a.pa;
    });
  }
  /* les frais payés sortent de la caisse dans les deux cas ; « dans le prix d'achat » : marqués incorporés, ils ne
     comptent pas une 2e fois dans les charges du résultat (ils sont déjà dans le coût des articles vendus) */
  if (p.fr > 0) ac.depenses = p.frais.map(f => { const d = C.depenser({ libelle: f.lib + ' — ' + bc.num + ' (' + ac.num + ')' + (p.mode === 'achat' ? ', dans le prix d’achat' : ''), categorie: /transport/i.test(f.lib) ? 'Transport' : 'Divers', montant: f.m, userId }); if (p.mode === 'achat') d.incorpore = true; return d.id; });
  if (!bc.fournisseurId) bc.fournisseurId = o.fournisseurId;
  bc.maj = Date.now(); bc.majPar = userId; bc.rev = (bc.rev || 0) + 1; C.modifie(bc); C.touche();
  const hausses = ac.lignes.map(l => ({ a: C.article(l.articleId), avant: l.paAvant || 0, apres: l.paApres })).filter(h => h.a && h.apres > h.avant);
  return { ac, hausses };
};

/* annuler l'achat d'une réception : ses frais (dépenses liées) sont annulés aussi */
const annulerAchatBc = C.annulerAchat;
C.annulerAchat = function (id, userId) {
  const r = annulerAchatBc.apply(this, arguments), ac = C.db.achats.find(a => a.id === id);
  if (ac && ac.depenses) ac.depenses.forEach(did => { const d = C.db.depenses.find(x => x.id === did); if (d && !d.annule) try { C.annulerDepense(did, userId); } catch (e) {} });
  return r;
};

/* ---------- réservation en ligne de la réception ---------- */
async function reserverReception(bc, rid) {
  if (window.__DEMO) return; // boutique d'exemple : un seul appareil, rien n'est en ligne
  const horsLigne = 'La réception se fait en ligne seulement (pour qu’elle ne soit jamais comptée deux fois). Vérifiez la connexion Internet puis recommencez.';
  if (!compte || !window.FB || !FB.ecrireControle || navigator.onLine === false) throw err(horsLigne);
  const uid = compte.uid, n = C.bcAchats(bc).length, k = '_bc_' + bc.id, moi = lic.appareil || '';
  try { await delai(FB.sonder(uid), 10000); } catch (e) { throw err(horsLigne); }
  let res;
  try {
    res = await delai(FB.ecrireControle(uid, [{ k, j: JSON.stringify({ n: n + 1, rid, t: Date.now(), a: moi }) }], moi, (x, cur) => {
      let s = { n: 0 }; try { if (cur) s = JSON.parse(cur); } catch (e) {}
      if ((s.n || 0) === n) return { ecrire: true, j: x.j, ok: true };
      // réservation de CET appareil restée sans achat (coupure juste après) : on la reprend
      if (s.a === moi && s.n === n + 1 && !C.db.achats.some(a => a.rid === s.rid)) return { ecrire: true, j: x.j, ok: true };
      return { ok: false };
    }), 20000);
  } catch (e) { throw err(horsLigne); }
  if (!res || !res[0] || !res[0].ok) throw err('Une réception de cette commande vient d’être faite sur un autre appareil et n’est pas encore arrivée ici. Attendez la synchronisation, rouvrez la commande et vérifiez ce qui reste à recevoir.');
}

/* ---------- écrans ---------- */
const nomU = id => (C.user(id) || {}).nom || '';
const etiqBc = e => '<span class="etiq' + (e.statut === 'annulee' ? ' ko' : e.ouverte ? ' al' : '') + '">' + e.nom + '</span>';
const ligneBc = bc => { const e = C.bcEtat(bc);
  return '<button class="ligne" data-a="bcFiche" data-id="' + esc(bc.id) + '"><div class="f"><b>' + esc(bc.fournisseurId ? nomT(bc.fournisseurId) : 'Fournisseur à choisir') + '</b><span>' + esc(bc.num) + ', ' + dj(bc.date) + ', ' + bc.lignes.length + ' article' + (bc.lignes.length > 1 ? 's' : '') + '</span></div>' +
    '<div class="d"><b class="n">' + M(e.mt + e.fr) + '</b><span>' + etiqBc(e) + '</span></div></button>'; };

/* Journaux > Achats : les commandes en cours au-dessus des achats */
const journalBcBase = V.journal;
V.journal = function () {
  let h = journalBcBase();
  if (S.f.jtab !== 'achats' || !admin()) return h;
  h = h.replace('data-a="nouvelAchat">' + ic('ajout') + 'Achat</button>', 'data-a="nouvelAchat">' + ic('ajout') + 'Achat</button><button class="btn mini" data-a="bcNouvelle">' + ic('ajout') + 'Commande</button>');
  const enCours = bcs().filter(x => C.bcEtat(x).ouverte).sort((a, b) => b.date - a.date), bp = barrePer(), i = h.indexOf(bp);
  const bloc = '<div class="carte" style="margin-bottom:12px"><div class="titre" style="margin:0 0 6px"><h2 style="font-size:1rem;margin:0">Commandes fournisseur en cours</h2><button class="btn mini" data-a="aller" data-v="bcs">Toutes</button></div>' +
    (enCours.length ? '<div class="liste">' + enCours.slice(0, 20).map(ligneBc).join('') + '</div>' : '<p class="petit doux">Aucune. « Commande » prépare une commande sans toucher au stock ; la marchandise entre en stock à la réception.</p>') + '</div>';
  return i >= 0 ? h.slice(0, i + bp.length) + bloc + h.slice(i + bp.length) : h;
};
/* toutes les commandes */
V.bcs = function () {
  if (!admin()) return V.accueil();
  const f = S.f; f.bctab = f.bctab || 'cours';
  const L = bcs().slice().sort((a, b) => b.date - a.date).filter(x => { const e = C.bcEtat(x); return f.bctab === 'cours' ? e.ouverte : f.bctab === 'recues' ? (e.statut === 'recue' || e.statut === 'close') : e.statut === 'annulee'; });
  return '<div class="titre"><h1>Commandes fournisseur</h1><div class="rangee"><button class="btn mini p" data-a="bcNouvelle">' + ic('ajout') + 'Commande</button></div></div>' +
    puces('bctab', [['cours', 'En cours'], ['recues', 'Reçues'], ['annulees', 'Annulées']]) +
    (L.length ? '<div class="liste">' + L.slice(0, 300).map(ligneBc).join('') + '</div>' : '<div class="carte">' + vide('Aucune commande ici', 'Une commande se prépare sans toucher au stock ; la marchandise entre en stock à la réception.') + '</div>');
};

/* fiche d'une commande */
function ficheBc(id) {
  const bc = C.bc(id); if (!bc) return toast('Commande introuvable.', true);
  const e = C.bcEtat(bc), d = C.depot(bc.depotId), ach = C.bcAchats(bc);
  const lignes = e.lignes.map(x => [esc(x.l.nom || (C.article(x.l.articleId) || {}).nom || ''), F(x.l.qte), F(x.recu), x.reste > 0 && e.ouverte ? '<b>' + F(x.reste) + '</b>' : F(x.reste), F(x.l.pu)]);
  const b = (a, t, c) => '<button class="btn' + (c ? ' ' + c : '') + '" style="flex:' + (c && c.includes('large') ? '1 1 100%' : '1 1 140px') + '" data-a="' + a + '" data-id="' + esc(id) + '">' + t + '</button>';
  ouvrir('Commande ' + bc.num,
    '<p class="doux petit" style="margin-bottom:8px">' + etiqBc(e) + ' ' + esc((bc.fournisseurId ? nomT(bc.fournisseurId) : 'Fournisseur pas encore choisi') + ', créée le ' + dj(bc.date) + (d ? ', livraison au dépôt ' + d.nom : '')) + '</p>' +
    table([['Article'], ['Commandé', 1], ['Reçu', 1], ['Reste', 1], ['Prix', 1]], lignes) +
    '<div class="carte compte" style="margin-top:10px">' + cl('Marchandises', M(e.mt)) + (e.fr ? cl('Frais prévus', M(e.fr)) : '') + cl('Total à prévoir', M(e.mt + e.fr), 'tot') + '</div>' +
    (ach.length ? '<p class="petit doux gras" style="margin:12px 2px 6px">Réceptions</p><div class="liste">' + ach.map(a => '<button class="ligne" data-a="detailAchat" data-id="' + esc(a.id) + '"><div class="f"><b>' + esc(a.num) + '</b><span>' + dh(a.date) + (a.ref ? ', BL ' + esc(a.ref) : '') + '</span></div><div class="d"><b class="n">' + M(a.total) + '</b><span>' + (a.annule ? '<span class="etiq ko">Annulé</span>' : '') + '</span></div></button>').join('') + '</div>' : '') +
    '<p class="petit doux" style="margin-top:8px">' + (bc.maj ? 'Modifiée le ' + dh(bc.maj) + (nomU(bc.majPar) ? ' par ' + esc(nomU(bc.majPar)) : '') + '. ' : '') + (e.ouverte ? 'Le stock ne change qu’à la réception.' : '') + '</p>' +
    '<div class="rangee" style="margin-top:12px;flex-wrap:wrap;gap:6px">' +
    (e.ouverte ? b('bcRecevoir', ic('ajout') + 'Réceptionner la marchandise', 'p large') + b('bcModifier', 'Modifier') : '') +
    b('bcBon', ic('imprime') + 'Bon de commande') + (e.ouverte ? b('bcWhats', ic('envoi') + 'Envoyer au fournisseur') + b('bcEstim', 'Estimation interne') : '') + b('bcDupliquer', 'Dupliquer') +
    (e.statut === 'partielle' ? b('bcClore', 'Clore (le reste ne viendra pas)') : '') + (e.ouverte && !e.actives ? b('bcAnnuler', 'Annuler la commande', 'd') : '') + '</div>');
}
const versAch = bc => ({ bc: true, bcId: bc.id, rev: bc.rev || 0, lignes: bc.lignes.map(l => ({ articleId: l.articleId, qte: l.qte, pu: l.pu })), frais: (bc.frais || []).map(f => Object.assign({}, f)), fournisseurId: bc.fournisseurId || '', depotId: bc.depotId, ref: '', paye: null });

/* l'écran de préparation (simul.js) en mode « commande » */
const vueAchatBc = V.achat;
V.achat = function () {
  const a = S.ach; let h = vueAchatBc();
  if (!a.bc) return h.replace('<button class="btn p large" data-a="aValider">', '<button class="btn large" style="margin-bottom:8px" data-a="bcDepuisAchat">Enregistrer comme commande (le stock ne bouge pas)</button><button class="btn p large" data-a="aValider">');
  const bc = a.bcId && C.bc(a.bcId);
  h = h.replace('<h1>Achat ou commande</h1>', '<h1>' + (bc ? 'Commande ' + esc(bc.num) : 'Nouvelle commande') + '</h1>');
  h = h.replace(/<p class="petit doux" style="margin:-4px 0 10px">[\s\S]*?<\/p>/, '<p class="petit doux" style="margin:-4px 0 10px">Commande au fournisseur : changez les articles, les quantités, les prix et les frais autant que nécessaire. Le stock ne change qu’à la réception.</p>');
  h = h.replace('<span>Fournisseur</span>', '<span>Fournisseur (facultatif)</span>').replace('<span>Reçu dans le dépôt</span>', '<span>Dépôt de livraison</span>');
  h = h.replace(/<label class="ch"><span>N° du bon de livraison[\s\S]*?Enregistrer l’achat<\/button>/, '<button class="btn p large" data-a="bcSauver">Enregistrer la commande</button>');
  h = h.replace(/<p class="petit doux" style="margin-top:8px">La commande en préparation[\s\S]*<\/p>$/, '<p class="petit doux" style="margin-top:8px">Rien n’est enregistré tant que vous n’appuyez pas sur « Enregistrer la commande ». Le stock ne change qu’à la réception.</p>');
  return h;
};

/* l'écran de réception */
const recL = () => S.rec.lignes;
function infoRec(x) {
  const a = C.article(x.articleId); if (!a) return '';
  if (x.qte > x.reste + 1e-9) return '<span class="rouge">Plus que le reste à recevoir (' + F(x.reste) + ')</span>';
  if (!(x.qte > 0) || !(x.pu >= 0)) return '';
  const R = S.rec, L = recL().filter(y => y.qte > 0 && y.pu >= 0), mt = L.reduce((s, y) => s + y.qte * y.pu, 0), fr = R.modeFrais === 'achat' ? fraisAch(R) : 0;
  const part = fr > 0 ? (mt > 0 ? fr * x.qte * x.pu / mt : fr * x.qte / L.reduce((s, y) => s + y.qte, 0)) / x.qte : 0;
  const av = Math.max(0, C.qteTot(a.id)), pa0 = a.pa || 0, pa1 = Math.round((av * pa0 + x.qte * (x.pu + part)) / (av + x.qte));
  let t = pa1 === pa0 ? 'Prix d’achat moyen inchangé : ' + M(pa0) : 'Prix d’achat moyen : ' + M(pa0) + ' → <b>' + M(pa1) + '</b>';
  if (a.pv && pa1 > pa0) t += ' · marge ' + M(a.pv - pa0) + ' → <b class="' + (a.pv - pa1 < 0 ? 'rouge' : '') + '">' + M(a.pv - pa1) + '</b>';
  return t;
}
function totRec() {
  const R = S.rec, mt = recL().reduce((s, x) => s + (x.qte > 0 && x.pu >= 0 ? Math.round(x.qte * x.pu) : 0), 0), fr = fraisAch(R);
  return cl('Marchandises reçues', M(mt)) + (fr ? cl(R.modeFrais === 'achat' ? 'Frais (dans le prix d’achat)' : 'Frais (en dépenses)', M(fr)) : '') + cl('Total', M(mt + fr), 'tot');
}
V.bcRecep = function () {
  const R = S.rec, bc = R && C.bc(R.bcId); if (!admin() || !bc) { S.rec = null; return V.accueil(); }
  const fs = C.db.tiers.filter(t => t.type === 'fournisseur').sort((x, y) => x.nom.localeCompare(y.nom)), mt = recL().reduce((s, x) => s + (x.qte > 0 && x.pu >= 0 ? Math.round(x.qte * x.pu) : 0), 0);
  const enLigne = window.__DEMO || navigator.onLine !== false;
  return '<div class="titre"><h1>Réception ' + esc(bc.num) + '</h1><button class="btn mini" data-a="bcRecAbandon">Abandonner</button></div>' +
    '<p class="petit doux" style="margin:-4px 0 10px">Saisissez ce qui est vraiment arrivé et les prix réels. Laissez 0 pour un article qui n’est pas venu : il reste en attente.</p>' +
    (enLigne ? '' : '<div class="carte" style="margin-bottom:10px;border-color:var(--rouge)"><b class="rouge">Pas de connexion Internet.</b><p class="petit">La réception se valide en ligne seulement, pour qu’elle ne soit jamais comptée deux fois.</p></div>') +
    '<div class="liste panier" style="margin-bottom:10px">' + recL().map((x, i) => '<div class="pl" data-i="' + i + '"><div class="nm"><span>' + esc(x.nom) + '</span><span class="n petit doux">reste ' + F(x.reste) + '</span></div><span class="st">Qté reçue et prix réel</span>' +
      '<input inputmode="decimal" data-in="bc_rq" value="' + (x.qte == null || isNaN(x.qte) ? '' : x.qte) + '" aria-label="Quantité reçue"><input inputmode="numeric" data-in="bc_rp" value="' + (isNaN(x.pu) ? '' : x.pu) + '" aria-label="Prix d’achat réel"><span></span>' +
      '<span class="st" data-info style="grid-column:1/-1">' + infoRec(x) + '</span></div>').join('') + '</div>' +
    '<div class="carte" style="margin:10px 0"><h2 style="font-size:1rem;margin:0 0 6px">Frais réels de cette livraison</h2>' +
    (R.frais.length ? R.frais.map((f, i) => '<div class="rangee" data-fi="' + i + '" style="margin-bottom:6px"><input class="f" data-in="bc_rfl" value="' + esc(f.lib) + '" placeholder="Transport, douane…" aria-label="Nature du frais"><input inputmode="numeric" style="max-width:9em" data-in="bc_rfm" value="' + (f.m > 0 ? f.m : '') + '" placeholder="Montant" aria-label="Montant du frais"><button class="x" data-a="bc_rFraisRetire" aria-label="Retirer ce frais">×</button></div>').join('') : '<p class="petit doux">Aucun frais pour cette livraison.</p>') +
    '<div class="rangee" style="margin-top:4px">' + ['Transport', 'Douane', 'Manutention', 'Autre'].map(x => '<button class="btn mini" data-a="bc_rFraisAjoute" data-lib="' + (x === 'Autre' ? '' : x) + '">+ ' + x + '</button>').join(' ') + '</div>' +
    '<p class="gras" style="margin:12px 0 4px">Comment compter les frais ?</p>' +
    '<label class="coche" style="margin:6px 0"><input type="radio" name="rmode" data-ch="bc_rMode" value="depense" style="width:22px;min-height:22px;height:22px;accent-color:var(--vert);flex:none;padding:0"' + (R.modeFrais !== 'achat' ? ' checked' : '') + '><span>Dans les dépenses <span class="petit doux">(le prix d’achat des articles ne change pas)</span></span></label>' +
    '<label class="coche" style="margin:6px 0"><input type="radio" name="rmode" data-ch="bc_rMode" value="achat" style="width:22px;min-height:22px;height:22px;accent-color:var(--vert);flex:none;padding:0"' + (R.modeFrais === 'achat' ? ' checked' : '') + '><span>Dans le prix d’achat des articles <span class="petit doux">(pas dans les dépenses)</span></span></label>' +
    '<label class="coche" style="margin:8px 0 0"><input type="checkbox" data-ch="bc_rRetenir"' + (R.retenir ? ' checked' : '') + '><span class="petit">Garder ce choix pour les prochaines réceptions</span></label></div>' +
    '<div class="carte"><div class="compte" id="rectot">' + totRec() + '</div>' +
    '<label class="ch" style="margin-top:8px"><span>Fournisseur qui livre</span><div class="rangee"><select class="f" data-ch="bc_rFourn"><option value="">Choisir…</option>' + fs.map(x => '<option value="' + esc(x.id) + '"' + (R.fournisseurId === x.id ? ' selected' : '') + '>' + esc(x.nom) + '</option>').join('') + '</select>' +
    '<button type="button" class="btn mini" data-a="nouveauTiers" data-type="fournisseur" data-pour="reception">Nouveau</button></div></label>' +
    '<label class="ch"><span>Reçu dans le dépôt</span><select data-ch="bc_rDepot">' + C.db.depots.map(d => '<option value="' + esc(d.id) + '"' + (R.depotId === d.id ? ' selected' : '') + '>' + esc(d.nom) + '</option>').join('') + '</select></label>' +
    '<label class="ch"><span>N° du bon de livraison (facultatif)</span><input data-in="bc_rRef" value="' + esc(R.ref) + '" autocomplete="off"></label>' +
    '<label class="ch"><span>Montant payé au fournisseur</span><input inputmode="numeric" data-in="bc_rPaye" value="' + (R.paye == null ? '' : R.paye) + '" placeholder="' + F(mt) + ' (tout est payé)"></label>' +
    '<button class="btn p large" data-a="bcValiderRecep">Valider la réception</button></div>' +
    '<p class="petit doux" style="margin-top:8px">La validation vérifie en ligne que personne n’a déjà réceptionné cette livraison, puis met le stock à jour.</p>';
};
function majRec() {
  document.querySelectorAll('.panier .pl').forEach(el => { const x = recL()[+el.dataset.i], z = $('[data-info]', el); if (x && z) z.innerHTML = infoRec(x); });
  const t = $('#rectot'); if (t) t.innerHTML = totRec();
  const p = $('[data-in=bc_rPaye]'); if (p) p.placeholder = F(recL().reduce((s, x) => s + (x.qte > 0 && x.pu >= 0 ? Math.round(x.qte * x.pu) : 0), 0)) + ' (tout est payé)';
}

/* après une réception : proposer (jamais imposer) un nouveau prix de vente quand le coût monte */
function proposerPrix(hausses, bcId) {
  const arr = p => Math.ceil(p / 5) * 5;
  ouvrir('Le prix d’achat a augmenté', '<p class="petit doux" style="margin-bottom:8px">Rien n’a changé dans vos prix de vente. Cochez ceux à mettre à jour (prix proposé : même pourcentage de marge).</p>' +
    hausses.map((h, i) => { const pv = h.a.pv || 0, prop = pv && h.avant > 0 ? arr(pv * h.apres / h.avant) : arr(h.apres);
      return '<div class="carte" style="margin-bottom:8px" data-hi="' + i + '" data-id="' + esc(h.a.id) + '"><b>' + esc(h.a.nom) + '</b><p class="petit">Coût ' + M(h.avant) + ' → <b>' + M(h.apres) + '</b>' + (pv ? ', prix de vente actuel ' + M(pv) + ' (marge ' + M(pv - h.apres) + ')' : '') + '</p>' +
        '<label class="rangee" style="gap:8px;margin-top:6px"><input type="checkbox" class="hpv-ok"><span>Nouveau prix de vente</span><input inputmode="numeric" class="hpv f" style="max-width:9em" value="' + prop + '" aria-label="Nouveau prix de vente"></label></div>'; }).join('') +
    '<div class="rangee" style="margin-top:10px"><button class="btn f" data-a="bcFiche" data-id="' + esc(bcId) + '">Garder les prix actuels</button><button class="btn p f" data-a="bcPrixOk" data-id="' + esc(bcId) + '">Mettre à jour les prix cochés</button></div>');
}

/* ---------- actions ---------- */
const nouvelleBc = () => ({ bc: true, lignes: [], frais: [], fournisseurId: '', depotId: C.db.depots[0].id, ref: '', paye: null });
function sauverBc(a) {
  const go = () => {
    const bc = agir(() => C.bcEnregistrer({ id: a.bcId, lignes: a.lignes, frais: a.frais, fournisseurId: a.fournisseurId, depotId: a.depotId }, S.user.id));
    if (!bc) return;
    oublierBrouillonAch(); S.ach = null; S.f.jtab = 'achats'; aller('journal'); ficheBc(bc.id); toast('Commande ' + bc.num + ' enregistrée. Le stock n’a pas changé.');
  };
  const bc = a.bcId && C.bc(a.bcId);
  if (a.bcId && !bc) return toast('Cette commande n’existe plus sur cet appareil.', true);
  if (bc && (bc.rev || 0) !== (a.rev || 0)) return confirmer('Commande modifiée ailleurs', 'Pendant que vous la modifiiez, cette commande a été changée' + (nomU(bc.majPar) ? ' par ' + nomU(bc.majPar) : '') + ' le ' + dh(bc.maj) + '. Enregistrer remplacera ses changements par les vôtres.', 'Enregistrer mes changements', go, true);
  go();
}
Object.assign(A, {
  bcNouvelle: () => {
    if (!S.ach) { const b = lireBrouillonAch(); if (b) { S.ach = b; toast('Commande en préparation reprise'); } }
    if (S.ach && S.ach.lignes.length && !S.ach.bc) { S.ach.bc = true; toast('La préparation en cours devient une commande'); }
    if (!S.ach) S.ach = nouvelleBc();
    S.ach.bc = true; aller('achat');
  },
  bcDepuisAchat: () => { S.ach.bc = true; sauverBc(S.ach); },
  bcSauver: () => sauverBc(S.ach),
  bcFiche: d => ficheBc(d.id),
  bcModifier: d => { const bc = C.bc(d.id); if (!bc) return;
    const go = () => { fermer(); S.ach = versAch(bc); aller('achat'); };
    if (S.ach && S.ach.lignes.length && S.ach.bcId !== bc.id) return confirmer('Préparation en cours', 'Une autre commande ou un achat est en cours de préparation. Le remplacer par la commande ' + bc.num + ' ?', 'Remplacer', go, true);
    go(); },
  bcBon: d => { const bc = C.bc(d.id); if (bc) imprimerCommande(false, bc, bc); },
  bcEstim: d => { const bc = C.bc(d.id); if (bc) imprimerCommande(true, bc, bc); },
  bcWhats: d => { const bc = C.bc(d.id); if (!bc) return; if (envoyerWhats(bc, bc) && bc.statut === 'brouillon') { agir(() => C.bcStatut(bc.id, 'envoyee', S.user.id)); if (S.vue === 'journal' || S.vue === 'bcs') rendre(); } },
  bcDupliquer: d => { const bc = C.bc(d.id); if (!bc) return;
    const go = () => { fermer(); const n = versAch(bc); delete n.bcId; n.rev = 0; S.ach = n; aller('achat'); toast('Copie de ' + bc.num + ' : modifiez-la puis enregistrez'); };
    if (S.ach && S.ach.lignes.length) return confirmer('Préparation en cours', 'Remplacer la préparation en cours par une copie de ' + bc.num + ' ?', 'Remplacer', go, true);
    go(); },
  bcClore: d => confirmer('Clore la commande', 'Ce qui n’est pas encore arrivé ne viendra pas : la commande passe en « Close ». Ce qui est déjà reçu ne change pas.', 'Clore', () => { if (agir(() => C.bcStatut(d.id, 'close', S.user.id))) { rendre(); ficheBc(d.id); toast('Commande close'); } }),
  bcAnnuler: d => confirmer('Annuler la commande', 'La commande reste dans l’historique avec la mention « Annulée ». Le stock ne change pas.', 'Annuler la commande', () => { if (agir(() => C.bcStatut(d.id, 'annulee', S.user.id))) { rendre(); toast('Commande annulée'); } }, true),
  bcRecevoir: d => { const bc = C.bc(d.id); if (!bc) return; const e = C.bcEtat(bc); if (!e.ouverte) return toast('Plus rien à recevoir.', true);
    S.rec = { bcId: bc.id, lignes: e.lignes.filter(x => x.reste > 0).map(x => ({ articleId: x.l.articleId, nom: x.l.nom || (C.article(x.l.articleId) || {}).nom || '', reste: x.reste, qte: x.reste, pu: x.l.pu })),
      frais: e.actives ? [] : (bc.frais || []).map(f => Object.assign({}, f)), modeFrais: C.db.meta.opt.fraisAchat === 'achat' ? 'achat' : 'depense', retenir: false,
      fournisseurId: bc.fournisseurId || '', depotId: C.depot(bc.depotId) ? bc.depotId : C.db.depots[0].id, ref: '', paye: null };
    fermer(); aller('bcRecep'); },
  bcRecAbandon: () => { S.rec = null; S.f.jtab = 'achats'; aller('journal'); },
  bc_rFraisAjoute: d => { S.rec.frais.push({ lib: d.lib || '', m: 0 }); rendre(); const L = document.querySelectorAll('[data-in=' + (d.lib ? 'bc_rfm' : 'bc_rfl') + ']'); if (L.length) try { L[L.length - 1].focus(); } catch (e) {} },
  bc_rFraisRetire: (d, el) => { S.rec.frais.splice(+el.closest('[data-fi]').dataset.fi, 1); rendre(); },
  bcValiderRecep: async () => {
    if (S.recEnCours) return;
    const R = S.rec, bc = R && C.bc(R.bcId); if (!bc) return;
    const o = { lignes: recL().map(x => ({ articleId: x.articleId, qte: x.qte, pu: x.pu })), frais: R.frais, modeFrais: R.modeFrais, fournisseurId: R.fournisseurId, depotId: R.depotId, ref: R.ref, paye: R.paye };
    try { C.bcVerifierReception(bc, o); } catch (e) { return toast(e.message, true); }
    S.recEnCours = true; const bt = $('[data-a=bcValiderRecep]'), remettre = () => { S.recEnCours = false; if (bt) { bt.disabled = false; bt.textContent = 'Valider la réception'; } };
    if (bt) { bt.disabled = true; bt.textContent = 'Vérification en ligne…'; }
    const rid = C.uid();
    try { await reserverReception(bc, rid); } catch (e) { remettre(); return toast(e.message, true); }
    let r; try { r = C.bcRecevoir(bc.id, o, S.user.id, rid); } catch (e) { remettre(); console.error(e); return toast(e.message, true); }
    if (R.retenir) C.db.meta.opt.fraisAchat = R.modeFrais;
    sauver(true); S.recEnCours = false; S.rec = null; S.f.jtab = 'achats'; aller('journal');
    toast('Réception enregistrée : achat ' + r.ac.num + ', stock mis à jour');
    if (r.hausses.length) proposerPrix(r.hausses, bc.id); else ficheBc(bc.id);
  },
  bcPrixOk: d => { let n = 0;
    document.querySelectorAll('#modale [data-hi]').forEach(el => { const ok = $('.hpv-ok', el), v = num(($('.hpv', el) || {}).value || ''), a = C.article(el.dataset.id);
      if (ok && ok.checked && a && v > 0 && v !== a.pv) { a.pv = v; n++; } });
    if (n) { sauver(); toast(n + ' prix de vente mis à jour'); } else toast('Aucun prix changé');
    ficheBc(d.id); }
});
Object.assign(I, {
  bc_rq: (v, el) => { const x = recL()[+el.closest('.pl').dataset.i]; x.qte = v.trim() === '' ? 0 : numStrict(v); el.style.borderColor = (v.trim() !== '' && !(x.qte >= 0)) || x.qte > x.reste + 1e-9 ? '#C0392B' : ''; majRec(); },
  bc_rp: (v, el) => { recL()[+el.closest('.pl').dataset.i].pu = num(v); majRec(); },
  bc_rfl: (v, el) => { S.rec.frais[+el.closest('[data-fi]').dataset.fi].lib = v; },
  bc_rfm: (v, el) => { S.rec.frais[+el.closest('[data-fi]').dataset.fi].m = num(v); majRec(); },
  bc_rRef: v => { S.rec.ref = v; }, bc_rPaye: v => { S.rec.paye = v.trim() === '' ? null : num(v); }
});
Object.assign(CH, {
  bc_rMode: v => { S.rec.modeFrais = v === 'achat' ? 'achat' : 'depense'; majRec(); const t = $('#rectot'); if (t) t.innerHTML = totRec(); },
  bc_rRetenir: (v, el) => { S.rec.retenir = el.checked; }, bc_rFourn: v => { S.rec.fournisseurId = v; }, bc_rDepot: v => { S.rec.depotId = v; }
});
/* Abandonner en mode commande : la commande enregistrée ne change pas */
const annulerAchBc = A.aAnnuler;
A.aAnnuler = d => { const a = S.ach; if (!a || !a.bc) return annulerAchBc(d);
  const fin = () => { oublierBrouillonAch(); S.ach = null; S.f.jtab = 'achats'; aller('journal'); };
  if (a.lignes.length) confirmer(a.bcId ? 'Abandonner les modifications' : 'Abandonner la commande', a.bcId ? 'La commande enregistrée reste comme avant.' : 'Les articles et les frais de cette commande en préparation seront effacés.', 'Abandonner', fin, true); else fin(); };
/* bons imprimés depuis l'écran de préparation d'une commande enregistrée : avec son numéro */
A.aBon = () => { const bc = S.ach.bcId && C.bc(S.ach.bcId); imprimerCommande(false, null, bc ? { num: bc.num, date: bc.date } : null); };
A.aEstim = () => { const bc = S.ach.bcId && C.bc(S.ach.bcId); imprimerCommande(true, null, bc ? { num: bc.num, date: bc.date } : null); };
/* fiche article : ce qui est déjà commandé */
const ficheArticleBcBase = ficheArticle;
ficheArticle = function (id) {
  ficheArticleBcBase(id);
  if (!admin()) return; const q = C.enCommande(id); if (!(q > 0)) return;
  const z = $('#modale .liste'); if (!z) return;
  const L = bcs().filter(bc => C.bcEtat(bc).ouverte && bc.lignes.some(l => l.articleId === id));
  z.insertAdjacentHTML('beforebegin', '<p class="petit" style="margin:0 2px 8px">En commande : <b>' + F(q) + '</b> (' + L.map(bc => esc(bc.num)).join(', ') + ')</p>');
};
['bcNouvelle', 'bcDepuisAchat', 'bcSauver', 'bcFiche', 'bcModifier', 'bcBon', 'bcEstim', 'bcWhats', 'bcDupliquer', 'bcClore', 'bcAnnuler', 'bcRecevoir', 'bcRecAbandon', 'bc_rFraisAjoute', 'bc_rFraisRetire', 'bcValiderRecep', 'bcPrixOk'].forEach(k => RESERVE_GERANT.A.push(k));
['bc_rMode', 'bc_rRetenir', 'bc_rFourn', 'bc_rDepot'].forEach(k => RESERVE_GERANT.CH.push(k));
}
