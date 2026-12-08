/* SAS STOCK — inventaires (2.8.0)
   Un inventaire = un comptage physique d'un dépôt (toutes familles ou une seule).
   Brouillon : les quantités comptées sont gardées (et synchronisées) jusqu'à la validation.
   Validation (gérant) : le stock de chaque article compté devient la quantité comptée ;
   l'écart passe par un mouvement « ajustement » (réf. « Inventaire I-00001 »). Les articles non comptés ne changent pas. */
{
const invs = () => { const d = C.db; if (!d) return []; if (!d.inventaires) d.inventaires = []; if (d.meta && d.meta.seq && d.meta.seq.I == null) d.meta.seq.I = 0; return d.inventaires; };
LISTES.i = 'inventaires';
const videInvBase = C.vide;
C.vide = function () { const d = videInvBase(); d.inventaires = []; d.meta.seq.I = 0; return d; };
const entitesInvBase = entites;
entites = function () { invs(); return entitesInvBase(); };
const appliquerInvBase = appliquer;
appliquer = function (docs) {
  invs(); const r = appliquerInvBase(docs);
  if (r) C.db.inventaires.forEach(x => { const n = parseInt(String(x.num).split('-')[1], 10); if (n > C.db.meta.seq.I) C.db.meta.seq.I = n; });
  return r;
};

const nbr = v => { const s = String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.'); if (s === '') return null; const n = Number(s); return isFinite(n) && n >= 0 ? n : NaN; };
const inv = id => invs().find(x => x.id === id);
const nomDepot = id => (C.depot(id) || {}).nom || 'Dépôt';
const portee = x => nomDepot(x.depotId) + ' · ' + (x.familleId ? ((C.famille(x.familleId) || {}).nom || 'Famille') : 'Toutes familles');
// articles concernés : calculés à l'affichage, donc un article créé après le début de l'inventaire y apparaît aussi
const articlesInv = x => C.db.articles.filter(a => a.actif !== false && (!x.familleId || a.familleId === x.familleId)).sort((a, b) => a.nom.localeCompare(b.nom));
const nbComptes = x => articlesInv(x).filter(a => x.comptes[a.id] != null).length;
const pa = a => +a.pa || 0;

/* ---------- onglet Stock > Inventaires ---------- */
const stockInvBase = V.stock;
const puceInv = () => '<button class="puce' + (S.f.stab === 'inventaires' ? ' on' : '') + '" data-a="onglet" data-c="stab" data-k="inventaires">Inventaires</button>';
function contenuInv() {
  const L = invs().slice().sort((a, b) => b.date - a.date), enCours = L.filter(x => x.statut !== 'valide'), finis = L.filter(x => x.statut === 'valide'), adm = admin();
  let h = adm ? '<button class="btn p large" style="margin-bottom:12px" data-a="invNouveau">' + ic('ajout') + 'Nouvel inventaire</button>' : '';
  if (!L.length) return h + '<div class="carte">' + vide('Aucun inventaire', adm ? 'Un inventaire, c’est compter ce qui est vraiment dans le dépôt. L’application compare avec le stock et corrige les écarts en une fois.' : 'Le gérant lance l’inventaire ; vous pourrez ensuite saisir les quantités comptées ici.') + '</div>';
  if (enCours.length) h += '<p class="petit doux gras" style="margin:2px 2px 6px">En cours</p><div class="liste">' + enCours.map(x => { const n = articlesInv(x).length, c = nbComptes(x);
    return '<button class="ligne" data-a="invOuvrir" data-id="' + esc(x.id) + '"><div class="f"><b>' + esc(x.num) + ' · ' + esc(portee(x)) + '</b><span>Commencé le ' + dj(x.date) + ' par ' + esc((C.user(x.userId) || {}).nom || '') + '</span></div><div class="d"><b class="n">' + F(c) + ' / ' + F(n) + '</b><span>comptés</span></div></button>'; }).join('') + '</div>';
  if (finis.length) h += '<p class="petit doux gras" style="margin:16px 2px 6px">Terminés</p><div class="liste">' + finis.map(x => { const t = totaux(x);
    return '<button class="ligne" data-a="invRapport" data-id="' + esc(x.id) + '"><div class="f"><b>' + esc(x.num) + ' · ' + esc(portee(x)) + '</b><span>Validé le ' + dj(x.valideLe) + ' · ' + F(x.lignes.length) + ' article' + (x.lignes.length > 1 ? 's' : '') + ' compté' + (x.lignes.length > 1 ? 's' : '') + '</span></div><div class="d">' +
      (t.nb ? '<b class="n">' + (adm ? (t.net > 0 ? '+' : '') + M(t.net) : F(t.nb) + ' écart' + (t.nb > 1 ? 's' : '')) + '</b><span>' + (adm ? F(t.nb) + ' écart' + (t.nb > 1 ? 's' : '') : '') + '</span>' : '<b class="n">0</b><span>aucun écart</span>') + '</div></button>'; }).join('') + '</div>';
  return h;
}
V.stock = function () {
  invs();
  const h = stockInvBase().replace(/<button class="puce( on)?" data-a="onglet" data-c="stab" data-k="mouvements">/, m => puceInv() + m);
  if (S.f.stab !== 'inventaires') return h;
  const i = h.indexOf('</div>', h.indexOf('<div class="puces">')) + 6;
  return h.slice(0, i) + '<div id="invt">' + contenuInv() + '</div>';
};

/* ---------- créer ---------- */
A.invNouveau = () => {
  if (!admin()) return;
  formulaire('Nouvel inventaire', [
    { t: 'texte', l: 'Choisissez ce que vous allez compter. Vous pourrez saisir les quantités en plusieurs fois, sur un ou plusieurs appareils, puis valider à la fin.' },
    { n: 'depot', l: 'Dépôt', t: 'select', opts: C.db.depots.map(d => [d.id, d.nom]), v: (C.db.depots[0] || {}).id },
    { n: 'fam', l: 'Articles à compter', t: 'select', opts: [['', 'Tous les articles']].concat(C.db.familles.map(f => [f.id, 'Famille : ' + f.nom])) }],
  v => {
    const ouvert = invs().find(x => x.statut !== 'valide' && x.depotId === v.depot && (x.familleId || '') === (v.fam || ''));
    if (ouvert) { const e = new Error('Un inventaire de ce dépôt est déjà en cours (' + ouvert.num + '). Terminez-le ou supprimez-le d’abord.'); e.metier = true; throw e; }
    const x = { id: C.uid(), num: C.numero('I'), date: Date.now(), depotId: v.depot, familleId: v.fam || '', userId: S.user.id, statut: 'brouillon', comptes: {} };
    invs().push(x); S.inv = { id: x.id, f: 'tous', q: '' };
    return () => ecranComptage();
  }, { ok: 'Commencer le comptage' });
};

/* ---------- compter ---------- */
let tInv = null;
const enregistrer = () => { clearTimeout(tInv); tInv = setTimeout(() => { const x = S.inv && inv(S.inv.id); if (x) x.maj = Date.now(); sauver(); }, 500); };
function lignesComptage(x) {
  const adm = admin(), f = S.inv.f, mots = sansAccent(S.inv.q).trim().split(/\s+/).filter(Boolean);
  let L = articlesInv(x).filter(a => mots.every(m => sansAccent(a.nom + ' ' + (a.code || '')).indexOf(m) >= 0));
  if (f === 'reste') L = L.filter(a => x.comptes[a.id] == null);
  if (f === 'faits') L = L.filter(a => x.comptes[a.id] != null);
  if (f === 'ecarts') L = L.filter(a => x.comptes[a.id] != null && x.comptes[a.id] !== C.qte(a.id, x.depotId));
  if (!L.length) return '<div class="carte">' + vide(mots.length ? 'Aucun article trouvé' : f === 'reste' ? 'Tout est compté' : 'Rien à afficher', f === 'reste' && !mots.length ? (adm ? 'Vous pouvez valider l’inventaire.' : 'Prévenez le gérant pour qu’il valide l’inventaire.') : '') + '</div>';
  return '<div class="liste">' + L.slice(0, 300).map(a => {
    const c = x.comptes[a.id], prevu = C.qte(a.id, x.depotId), e = c == null ? 0 : c - prevu;
    return '<div class="ligne invl"><div class="f"><b>' + esc(a.nom) + '</b><span>' + esc([a.code, a.unite || 'pièce'].filter(Boolean).join(' · ')) + (adm ? ' · prévu ' + F(prevu) : '') + '</span>' +
      (adm ? '<span class="invE" data-e="' + esc(a.id) + '">' + badge(c, e) + '</span>' : '') + '</div>' +
      '<input class="invQ" inputmode="decimal" data-in="invq" data-id="' + esc(a.id) + '" value="' + (c == null ? '' : c) + '" placeholder="Compté" aria-label="Quantité comptée de ' + esc(a.nom) + '"></div>';
  }).join('') + '</div>' + (L.length > 300 ? '<p class="petit doux" style="margin-top:8px">300 premiers articles affichés : cherchez un nom pour trouver les autres.</p>' : '');
}
const badge = (c, e) => c == null ? '' : e === 0 ? '<span class="etiq">juste</span>' : '<span class="etiq ' + (e < 0 ? 'ko' : 'al') + '">' + (e > 0 ? '+' : '') + F(e) + '</span>';
function progres(x) { const n = articlesInv(x).length, c = nbComptes(x); return '<div class="invP"><div style="width:' + (n ? Math.round(c / n * 100) : 0) + '%"></div></div><p class="petit doux" style="margin:6px 0 10px"><b>' + F(c) + ' / ' + F(n) + '</b> articles comptés</p>'; }
function ecranComptage() {
  const x = S.inv && inv(S.inv.id); if (!x) return fermer();
  const adm = admin(), F2 = [['tous', 'Tous'], ['reste', 'À compter'], ['faits', 'Comptés']].concat(adm ? [['ecarts', 'Écarts']] : []);
  ouvrir('Inventaire ' + x.num, '<p class="petit doux" style="margin-bottom:8px">' + esc(portee(x)) + ' · commencé le ' + dj(x.date) + '</p><div id="invp">' + progres(x) + '</div>' +
    '<div class="cherche">' + ic('loupe') + '<input id="invr" data-in="invr" value="' + esc(S.inv.q) + '" placeholder="Nom ou code de l’article" autocomplete="off" enterkeyhint="search"></div>' +
    '<div class="puces" style="margin:8px 0">' + F2.map(p => '<button class="puce' + (S.inv.f === p[0] ? ' on' : '') + '" data-a="invFiltre" data-k="' + p[0] + '">' + p[1] + '</button>').join('') + '</div>' +
    '<div id="invl">' + lignesComptage(x) + '</div>' +
    '<div class="rangee" style="margin-top:14px"><button class="btn f" data-a="invFeuille">' + ic('imprime') + 'Feuille de comptage</button>' + (adm ? '<button class="btn f d" data-a="invSupprimer">Supprimer</button>' : '') + '</div>' +
    (adm ? '<button class="btn p large" style="margin-top:8px" data-a="invVerifier">Vérifier et valider</button>' : '<p class="petit doux" style="margin-top:10px">Vos quantités sont enregistrées au fur et à mesure. Le gérant validera l’inventaire.</p>') +
    '<p class="petit doux" style="margin-top:10px">Comptez ce qui est vraiment dans le dépôt. Laissez vide un article pas encore compté : son stock ne changera pas.</p>');
}
A.invOuvrir = d => { S.inv = { id: d.id, f: 'tous', q: '' }; ecranComptage(); };
A.invFiltre = d => { S.inv.f = d.k; document.querySelectorAll('#modale .puces .puce').forEach(b => b.classList.toggle('on', b.dataset.k === d.k)); const x = inv(S.inv.id), el = $('#invl'); if (x && el) el.innerHTML = lignesComptage(x); };
I.invr = v => { S.inv.q = v; const x = inv(S.inv.id), el = $('#invl'); if (x && el) el.innerHTML = lignesComptage(x); };
I.invq = (v, el) => {
  const x = S.inv && inv(S.inv.id); if (!x || x.statut === 'valide') return;
  const id = el.dataset.id, n = nbr(v);
  if (Number.isNaN(n)) { el.classList.add('err'); return; } el.classList.remove('err');
  if (n == null) delete x.comptes[id]; else x.comptes[id] = n;
  const b = document.querySelector('[data-e="' + esc(id) + '"]'); if (b) b.innerHTML = badge(n, n == null ? 0 : n - C.qte(id, x.depotId));
  const p = $('#invp'); if (p) p.innerHTML = progres(x);
  enregistrer();
};
// lecteur de code-barres / touche Entrée : code exact → on va directement à la case de l'article
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target) return;
  if (e.target.id === 'invr') {
    const x = inv(S.inv.id), q = sansAccent(e.target.value).trim(); if (!x || !q) return; e.preventDefault();
    const a = articlesInv(x).find(y => sansAccent(y.code || '') === q) || (articlesInv(x).filter(y => sansAccent(y.nom + ' ' + (y.code || '')).indexOf(q) >= 0).length === 1 ? articlesInv(x).find(y => sansAccent(y.nom + ' ' + (y.code || '')).indexOf(q) >= 0) : null);
    if (!a) return toast('Aucun article avec ce code', true);
    S.inv.q = a.code || a.nom; e.target.value = S.inv.q; $('#invl').innerHTML = lignesComptage(x);
    const i = document.querySelector('.invQ[data-id="' + esc(a.id) + '"]'); if (i) { i.focus(); i.select(); }
  } else if (e.target.classList && e.target.classList.contains('invQ')) {
    e.preventDefault(); const r = $('#invr'); if (r) { r.value = ''; S.inv.q = ''; const x = inv(S.inv.id); if (x) $('#invl').innerHTML = lignesComptage(x); r.focus(); }
  }
});

/* ---------- feuille de comptage (papier) ---------- */
A.invFeuille = () => {
  const x = inv(S.inv.id); if (!x) return; const sh = C.db.meta.shop;
  ouvrir('Feuille de comptage', '<div class="facture"><p class="gras" style="font-size:1.05rem">' + esc(sh.nom) + '</p><p>Inventaire ' + esc(x.num) + ' · ' + esc(portee(x)) + '</p><p class="petit doux" style="margin-bottom:10px">Imprimé le ' + dj(Date.now()) + '</p>' +
    '<table class="f-tab traitsL"><thead><tr><th>Article</th><th>Code</th><th>Unité</th><th style="width:28%">Quantité comptée</th></tr></thead><tbody>' +
    articlesInv(x).map(a => '<tr><td>' + esc(a.nom) + '</td><td>' + esc(a.code || '') + '</td><td class="c">' + esc(a.unite || 'pièce') + '</td><td></td></tr>').join('') + '</tbody></table>' +
    '<p style="margin-top:16px">Compté par : ............................................ &nbsp; Date : ....................</p><p style="margin-top:10px">Signature :</p></div>' +
    '<div class="rangee nonimp" style="margin-top:14px"><button class="btn f" data-a="invRetour">Retour</button><button class="btn p" data-a="imprimer">' + ic('imprime') + 'Imprimer</button></div>');
};
A.invRetour = () => ecranComptage();

/* ---------- supprimer un brouillon ---------- */
A.invSupprimer = () => {
  const x = inv(S.inv.id); if (!x || !admin()) return;
  confirmer('Supprimer l’inventaire ' + x.num, 'Les quantités déjà comptées seront perdues. Le stock ne change pas.', 'Supprimer', () => {
    C.db.inventaires = invs().filter(y => y.id !== x.id); (C.db.meta.retires || (C.db.meta.retires = {}))['i_' + x.id] = Date.now(); S.inv = null; sauver(); fermer(); rendre(); toast('Inventaire ' + x.num + ' supprimé');
  }, true);
};

/* ---------- vérifier puis valider ---------- */
function ecarts(x) {
  return articlesInv(x).filter(a => x.comptes[a.id] != null).map(a => { const t = C.qte(a.id, x.depotId), c = x.comptes[a.id]; return { a: a.id, nom: a.nom, theo: t, c, e: c - t, pa: pa(a) }; });
}
function totaux(x) {
  const L = x.statut === 'valide' ? x.lignes : ecarts(x), E = L.filter(l => l.e !== 0);
  const moins = E.filter(l => l.e < 0).reduce((s, l) => s + l.e * l.pa, 0), plus = E.filter(l => l.e > 0).reduce((s, l) => s + l.e * l.pa, 0);
  return { nb: E.length, moins: Math.round(moins), plus: Math.round(plus), net: Math.round(moins + plus), E };
}
function tableEcarts(E, adm) {
  if (!E.length) return '<div class="carte">' + vide('Aucun écart', 'Le stock compté correspond au stock enregistré.') + '</div>';
  return '<table class="f-tab traitsL"><thead><tr><th>Article</th><th>Prévu</th><th>Compté</th><th>Écart</th>' + (adm ? '<th>Valeur (achat)</th>' : '') + '</tr></thead><tbody>' +
    E.slice().sort((a, b) => a.e * a.pa - b.e * b.pa).map(l => '<tr><td>' + esc(l.nom) + '</td><td class="c n">' + F(l.theo) + '</td><td class="c n">' + F(l.c) + '</td><td class="c n gras">' + (l.e > 0 ? '+' : '') + F(l.e) + '</td>' + (adm ? '<td class="d n">' + (l.e > 0 ? '+' : '') + M(Math.round(l.e * l.pa)) + '</td>' : '') + '</tr>').join('') + '</tbody></table>';
}
function blocTotaux(t, nbC, nbN) {
  return '<div class="grille" style="margin-bottom:12px"><div class="chiffre"><span>Articles comptés</span><b class="n">' + F(nbC) + '</b>' + (nbN ? '<span>' + F(nbN) + ' non compté' + (nbN > 1 ? 's' : '') + ' (inchangé' + (nbN > 1 ? 's' : '') + ')</span>' : '') + '</div>' +
    '<div class="chiffre"><span>Manquants (valeur d’achat)</span><b class="n">' + M(-t.moins) + '</b></div><div class="chiffre"><span>En trop (valeur d’achat)</span><b class="n">' + M(t.plus) + '</b></div>' +
    '<div class="chiffre fort"><span>Écart net</span><b class="n">' + (t.net > 0 ? '+' : '') + M(t.net) + '</b></div></div>';
}
A.invVerifier = () => {
  const x = inv(S.inv.id); if (!x || !admin()) return;
  const nbC = nbComptes(x), nbN = articlesInv(x).length - nbC;
  if (!nbC) return toast('Saisissez au moins une quantité comptée.', true);
  const t = totaux(x);
  ouvrir('Valider l’inventaire ' + x.num, '<p class="petit doux" style="margin-bottom:10px">' + esc(portee(x)) + '</p>' + blocTotaux(t, nbC, nbN) +
    '<p class="petit doux gras" style="margin:4px 2px 6px">' + (t.nb ? F(t.nb) + ' article' + (t.nb > 1 ? 's' : '') + ' avec un écart' : 'Écarts') + '</p>' + tableEcarts(t.E, true) +
    '<p class="petit doux" style="margin-top:12px">En validant, le stock de chaque article compté devient la quantité comptée. Chaque correction apparaît dans Stock > Mouvements sous « Inventaire ' + esc(x.num) + ' ». Cette action ne s’annule pas.</p>' +
    '<div class="rangee" style="margin-top:12px"><button class="btn f" data-a="invRetour">Continuer le comptage</button><button class="btn f p" data-a="invValider">Valider l’inventaire</button></div>');
};
A.invValider = () => {
  const x = inv(S.inv.id); if (!x || !admin() || x.statut === 'valide') return;
  const ok = agir(() => {
    const L = ecarts(x), ref = 'Inventaire ' + x.num;
    L.forEach(l => { if (l.e !== 0) C.ajuster(l.a, x.depotId, l.c, ref, S.user.id); });
    x.lignes = L; x.statut = 'valide'; x.valideLe = Date.now(); x.valideePar = S.user.id; x.nonComptes = articlesInv(x).length - L.length; x.comptes = {};
  });
  if (!ok) return;
  S.f.stab = 'inventaires'; rendre(); A.invRapport({ id: x.id }); toast('Inventaire ' + x.num + ' validé : stock corrigé');
};

/* ---------- rapport d'un inventaire terminé ---------- */
A.invRapport = d => {
  const x = inv(d.id); if (!x) return; const adm = admin(), t = totaux(x), sh = C.db.meta.shop;
  ouvrir('Inventaire ' + x.num, '<div class="facture"><p class="gras" style="font-size:1.05rem">' + esc(sh.nom) + '</p><p>Inventaire ' + esc(x.num) + ' · ' + esc(portee(x)) + '</p>' +
    '<p class="petit doux" style="margin-bottom:12px">Commencé le ' + dj(x.date) + ' · validé le ' + dj(x.valideLe) + ' par ' + esc((C.user(x.valideePar) || {}).nom || '') + '</p>' +
    (adm ? blocTotaux(t, x.lignes.length, x.nonComptes || 0) : '') + '<p class="gras" style="margin:6px 0">' + (t.nb ? F(t.nb) + ' écart' + (t.nb > 1 ? 's' : '') : 'Écarts') + '</p>' + tableEcarts(t.E, adm) +
    (x.lignes.length > t.nb ? '<details style="margin-top:12px"><summary class="petit">Voir les ' + F(x.lignes.length - t.nb) + ' articles sans écart</summary><p class="petit doux" style="margin-top:6px">' + x.lignes.filter(l => l.e === 0).map(l => esc(l.nom) + ' (' + F(l.c) + ')').join(', ') + '</p></details>' : '') +
    '<p style="margin-top:18px">Signature :</p></div><div class="rangee nonimp" style="margin-top:14px"><button class="btn f" data-a="imprimer">' + ic('imprime') + 'Imprimer</button></div>');
};
}

/* ======================= État du stock imprimable (et Excel) ======================= */
{
const J = 864e5, voitPA = () => admin() || (typeof C.comptaDroit === 'function' && !!C.comptaDroit());
const jourIso = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const lireJour = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null; };
/* quantité d'un article dans un dépôt à la date t : stock actuel moins les mouvements faits après t */
C.qteA = function (aid, did, t) {
  if (t == null || t >= Date.now()) return C.qte(aid, did);
  return C.db.mouvements.reduce((q, m) => m.articleId === aid && m.depotId === did && m.date > t ? q - m.qte : q, C.qte(aid, did));
};
/* calcule l'état : lignes et totaux selon les réglages o */
C.etatStock = function (o) {
  const t = o.date == null ? null : o.date, deps = o.depot ? [o.depot] : C.db.depots.map(d => d.id);
  let L = C.db.articles.filter(a => (o.inactifs || a.actif !== false) && (!o.famille || a.familleId === o.famille)).map(a => {
    const par = {}; let q = 0; deps.forEach(d => { par[d] = C.qteA(a.id, d, t); q += par[d]; });
    const f = C.famille(a.familleId);
    return { id: a.id, code: a.code || '', nom: a.nom, fam: f ? f.nom : 'Sans famille', par, q, seuil: a.seuil || 0, pa: +a.pa || 0, pv: +a.pv || 0, va: q * (+a.pa || 0), vv: q * (+a.pv || 0) };
  });
  if (o.quels === 'stock') L = L.filter(l => l.q > 0);
  else if (o.quels === 'rupture') L = L.filter(l => l.q <= 0);
  else if (o.quels === 'alerte') L = L.filter(l => l.q <= l.seuil);
  const tri = { nom: (a, b) => a.nom.localeCompare(b.nom), code: (a, b) => (a.code || '~').localeCompare(b.code || '~') || a.nom.localeCompare(b.nom), qte: (a, b) => b.q - a.q, valeur: (a, b) => b.va - a.va || b.vv - a.vv }[o.tri] || ((a, b) => a.nom.localeCompare(b.nom));
  L.sort((a, b) => (o.grouper ? a.fam.localeCompare(b.fam) : 0) || tri(a, b));
  const tot = L.reduce((s, l) => { s.q += l.q; s.va += l.q > 0 ? l.va : 0; s.vv += l.q > 0 ? l.vv : 0; return s; }, { n: L.length, q: 0, va: 0, vv: 0 });
  return { L, tot, deps };
};
const reglages = () => S.etatStk || (S.etatStk = { depot: '', famille: '', quels: 'tous', prix: voitPA() ? 'deux' : 'vente', tri: 'nom', grouper: false, compte: false, inactifs: false, jour: '' });

A.etatStock = () => {
  const r = reglages(), opt = (L, v) => L.map(x => '<option value="' + esc(x[0]) + '"' + (String(x[0]) === String(v) ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('');
  const sel = (n, l, L) => '<label class="ch"><span>' + l + '</span><select name="' + n + '">' + opt(L, r[n]) + '</select></label>';
  const coche = (n, l) => '<label class="coche"><input type="checkbox" name="' + n + '"' + (r[n] ? ' checked' : '') + '><span>' + l + '</span></label>';
  ouvrir('Imprimer le stock', '<form data-form="etatStock">' +
    sel('depot', 'Dépôt', [['', C.db.depots.length > 1 ? 'Tous les dépôts (une colonne par dépôt)' : 'Tous les dépôts']].concat(C.db.depots.map(d => [d.id, d.nom]))) +
    sel('famille', 'Famille', [['', 'Toutes les familles']].concat(C.db.familles.map(f => [f.id, f.nom]))) +
    sel('quels', 'Articles', [['tous', 'Tous les articles'], ['stock', 'Seulement ceux en stock'], ['alerte', 'À surveiller (sous le seuil d’alerte)'], ['rupture', 'En rupture (0 ou moins)']]) +
    sel('prix', 'Prix et valeurs', (voitPA() ? [['deux', 'Prix d’achat et prix de vente'], ['achat', 'Prix d’achat seulement']] : []).concat([['vente', 'Prix de vente seulement'], ['aucun', 'Quantités seulement']])) +
    sel('tri', 'Trier par', [['nom', 'Nom de l’article'], ['code', 'Code'], ['qte', 'Quantité (la plus grande d’abord)'], ['valeur', 'Valeur (la plus grande d’abord)']]) +
    '<label class="ch"><span>Stock à la date du (vide = maintenant)</span><input type="date" name="jour" value="' + esc(r.jour || '') + '" max="' + jourIso(Date.now()) + '"></label>' +
    coche('grouper', 'Regrouper par famille, avec sous-totaux') + coche('compte', 'Ajouter une colonne vide « Compté » (pour un inventaire)') + coche('inactifs', 'Inclure les articles désactivés') +
    '<div class="rangee" style="margin-top:12px"><button type="button" class="btn f" data-a="etatStockXls">Excel</button><button class="btn p f">' + ic('imprime') + 'Voir et imprimer</button></div></form>');
};
const lireForm = () => { const f = $('#modale form[data-form=etatStock]'), r = reglages(); if (!f) return r;
  ['depot', 'famille', 'quels', 'prix', 'tri', 'jour'].forEach(k => { r[k] = f.elements[k].value; }); ['grouper', 'compte', 'inactifs'].forEach(k => { r[k] = f.elements[k].checked; });
  if (!voitPA() && (r.prix === 'deux' || r.prix === 'achat')) r.prix = 'vente'; return r; };
const optsDe = r => { const j = lireJour(r.jour); return Object.assign({}, r, { date: j == null || j + J > Date.now() ? null : j + J - 1 }); };
FORMS.etatStock = () => { const r = lireForm(); apercuEtat(r); };
function colonnes(r, E) {
  const C2 = [], unDep = E.deps.length === 1, aCode = E.L.some(l => l.code);
  if (aCode) C2.push(['Code', l => esc(l.code), '']);
  C2.push(['Article', l => esc(l.nom), '']);
  if (!r.grouper && !r.famille) C2.push(['Famille', l => esc(l.fam), '']);
  if (!unDep) E.deps.forEach(d => C2.push([(C.depot(d) || {}).nom || '', l => F(l.par[d]), 'c n', l => l.par[d]]));
  C2.push([unDep ? 'Quantité' : 'Total', l => '<b>' + F(l.q) + '</b>', 'c n', l => l.q, 'q']);
  if (r.prix === 'deux' || r.prix === 'achat') C2.push(['Prix d’achat', l => F(Math.round(l.pa)), 'd n', l => Math.round(l.pa)], ['Valeur achat', l => F(Math.round(l.va)), 'd n', l => Math.round(l.va), 'va']);
  if (r.prix === 'deux' || r.prix === 'vente') C2.push(['Prix de vente', l => F(l.pv), 'd n', l => l.pv], ['Valeur vente', l => F(Math.round(l.vv)), 'd n', l => Math.round(l.vv), 'vv']);
  if (r.compte) C2.push(['Compté', () => '', 'c', () => '']);
  return C2;
}
const titreEtat = (r, o) => 'État du stock ' + (o.date ? 'au ' + dj(o.date) + ' (fin de journée)' : 'au ' + dh(Date.now()));
const porteeEtat = r => [r.depot ? 'Dépôt : ' + (C.depot(r.depot) || {}).nom : 'Tous les dépôts', r.famille ? 'Famille : ' + (C.famille(r.famille) || {}).nom : 'Toutes les familles',
  { tous: 'tous les articles', stock: 'articles en stock', alerte: 'articles sous le seuil d’alerte', rupture: 'articles en rupture' }[r.quels]].join(' · ');
function apercuEtat(r) {
  const o = optsDe(r), E = C.etatStock(o), K = colonnes(r, E), sh = C.db.meta.shop, n = K.length;
  const ligneTot = (lib, s, cls) => '<tr class="' + cls + '">' + K.map((k, i) => '<td class="' + (k[2] || '') + '">' + (i === 0 ? lib : k[4] ? '<b>' + F(Math.round(s[k[4]])) + '</b>' : '') + '</td>').join('') + '</tr>';
  let corps = '', fam = null, sf = null;
  const ferme = () => { if (sf) corps += ligneTot('Sous-total ' + esc(fam), sf, 'stot'); };
  E.L.forEach(l => {
    if (r.grouper && l.fam !== fam) { ferme(); fam = l.fam; sf = { q: 0, va: 0, vv: 0 }; corps += '<tr class="gfam"><td colspan="' + n + '"><b>' + esc(fam) + '</b></td></tr>'; }
    if (sf) { sf.q += l.q; if (l.q > 0) { sf.va += l.va; sf.vv += l.vv; } }
    corps += '<tr' + (l.q <= 0 ? ' class="rupt"' : '') + '>' + K.map(k => '<td class="' + (k[2] || '') + '">' + k[1](l) + '</td>').join('') + '</tr>';
  });
  ferme();
  const tot = E.tot, prix = r.prix;
  ouvrir(titreEtat(r, o), '<div class="facture etat-stk"><div class="f-haut"><div><p class="f-nom">' + esc(sh.nom) + '</p>' + lignesBoutique().map(x => '<p class="petit">' + esc(x) + '</p>').join('') + '</div>' +
    '<div style="text-align:right"><p class="f-titre" style="margin:0">' + esc(titreEtat(r, o)) + '</p><p class="petit">' + esc(porteeEtat(r)) + '</p><p class="petit doux">Imprimé le ' + dh(Date.now()) + ' par ' + esc(S.user ? S.user.nom : '') + '</p></div></div>' +
    (E.L.length ? '<div style="overflow-x:auto"><table class="f-tab traitsL"><thead><tr>' + K.map(k => '<th>' + esc(k[0]) + '</th>').join('') + '</tr></thead><tbody>' + corps + ligneTot('TOTAL (' + F(tot.n) + ' article' + (tot.n > 1 ? 's' : '') + ')', tot, 'gtot') + '</tbody></table></div>' : vide('Aucun article', 'Aucun article ne correspond à ces réglages.')) +
    '<div class="grille" style="margin-top:12px"><div class="chiffre"><span>Articles</span><b class="n">' + F(tot.n) + '</b></div><div class="chiffre"><span>Unités en stock</span><b class="n">' + F(tot.q) + '</b></div>' +
    (prix === 'deux' || prix === 'achat' ? '<div class="chiffre"><span>Valeur au prix d’achat</span><b class="n">' + M(Math.round(tot.va)) + '</b></div>' : '') +
    (prix === 'deux' || prix === 'vente' ? '<div class="chiffre"><span>Valeur au prix de vente</span><b class="n">' + M(Math.round(tot.vv)) + '</b></div>' : '') +
    (prix === 'deux' ? '<div class="chiffre fort"><span>Marge si tout est vendu</span><b class="n">' + M(Math.round(tot.vv - tot.va)) + '</b></div>' : '') + '</div>' +
    ((prix !== 'aucun') ? '<p class="petit doux" style="margin-top:6px">Les valeurs ne comptent que les quantités positives' + (prix !== 'vente' ? ' ; prix d’achat = coût moyen actuel' : '') + '.</p>' : '') +
    '<div class="sig-etat"><p>Signature du responsable :</p><p>Signature du contrôleur :</p></div></div>' +
    '<div class="rangee nonimp" style="margin-top:14px"><button class="btn f" data-a="etatStock">Réglages</button><button class="btn f" data-a="etatStockXls">Excel</button><button class="btn p f" data-a="imprimer">' + ic('imprime') + 'Imprimer</button></div>');
}
A.etatStockXls = () => {
  const r = lireForm(), o = optsDe(r), E = C.etatStock(o), K = colonnes(r, E).filter(k => k[0] !== 'Compté' || r.compte);
  const val = (k, l) => k[3] ? k[3](l) : k[0] === 'Code' ? l.code : k[0] === 'Article' ? l.nom : k[0] === 'Famille' ? l.fam : '';
  const q = v => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const R = [[titreEtat(r, o)], [porteeEtat(r)], [], K.map(k => k[0])].concat(E.L.map(l => K.map(k => val(k, l))));
  R.push(K.map((k, i) => i === 0 ? 'TOTAL' : k[4] ? Math.round(E.tot[k[4]]) : ''));
  telecharger(new Blob(['﻿' + R.map(x => x.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), 'SAS-STOCK-etat-du-stock-' + jourIso(o.date || Date.now()) + '.csv');
  toast('Fichier Excel enregistré');
};

/* bouton « Imprimer » sur l'écran Stock */
const stockEtatBase = V.stock;
V.stock = function () {
  return stockEtatBase().replace('<div class="titre"><h1>Stock</h1><div class="rangee">', '<div class="titre"><h1>Stock</h1><div class="rangee"><button class="btn mini" data-a="imprimerMenu" data-k="stock">' + ic('imprime') + 'Imprimer</button>');
};

/* ---------- outils communs des documents imprimables ---------- */
const csvQ = v => { const x = v == null ? '' : String(v); return /[;"\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
const csvFichier = (nom, R) => { telecharger(new Blob(['﻿' + R.map(x => x.map(csvQ).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), nom + '.csv'); toast('Fichier Excel enregistré'); };
const selR = (r, n, l, L) => '<label class="ch"><span>' + l + '</span><select name="' + n + '">' + L.map(x => '<option value="' + esc(x[0]) + '"' + (String(x[0]) === String(r[n]) ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('') + '</select></label>';
const cocheR = (r, n, l) => '<label class="coche"><input type="checkbox" name="' + n + '"' + (r[n] ? ' checked' : '') + '><span>' + l + '</span></label>';
const lireR = (form, r, sels, coches) => { const f = $('#modale form[data-form=' + form + ']'); if (!f) return r; sels.forEach(k => { if (f.elements[k]) r[k] = f.elements[k].value; }); coches.forEach(k => { if (f.elements[k]) r[k] = f.elements[k].checked; }); return r; };
function docImprime(titre, portee, corps, chiffres, note, actions) {
  const sh = C.db.meta.shop;
  ouvrir(titre, '<div class="facture etat-stk"><div class="f-haut"><div><p class="f-nom">' + esc(sh.nom) + '</p>' + lignesBoutique().map(x => '<p class="petit">' + esc(x) + '</p>').join('') + '</div>' +
    '<div style="text-align:right"><p class="f-titre" style="margin:0">' + esc(titre) + '</p><p class="petit">' + esc(portee) + '</p><p class="petit doux">Imprimé le ' + dh(Date.now()) + ' par ' + esc(S.user ? S.user.nom : '') + '</p></div></div>' + corps +
    (chiffres.length ? '<div class="grille" style="margin-top:12px">' + chiffres.map(c => '<div class="chiffre' + (c[2] ? ' fort' : '') + '"><span>' + c[0] + '</span><b class="n">' + c[1] + '</b></div>').join('') + '</div>' : '') +
    (note ? '<p class="petit doux" style="margin-top:6px">' + note + '</p>' : '') + '<div class="sig-etat"><p>Signature du responsable :</p><p>Signature du contrôleur :</p></div></div>' +
    '<div class="rangee nonimp" style="margin-top:14px">' + actions + '<button class="btn p f" data-a="imprimer">' + ic('imprime') + 'Imprimer</button></div>');
}
const tableau = (K, lignes) => '<div style="overflow-x:auto"><table class="f-tab traitsL"><thead><tr>' + K.map(k => '<th>' + esc(k) + '</th>').join('') + '</tr></thead><tbody>' + lignes + '</tbody></table></div>';

/* ---------- menu « Imprimer » ---------- */
const voitFourn = () => admin() || (typeof C.comptaDroit === 'function' && !!C.comptaDroit());
A.imprimerMenu = d => {
  const L = [['etatStock', 'imprime', 'État du stock', 'Quantités par dépôt, valeurs, à une date au choix'], ['listeArticles', 'imprime', 'Liste des articles', 'Codes, familles, prix de vente' + (voitPA() ? ' et d’achat' : '') + ', seuils'],
    ['etatCredits', 'gens', 'Crédits clients', 'Qui nous doit combien, depuis quand'], ['etatCredits', 'gens', 'Dettes fournisseurs', 'Ce que la boutique doit à chaque fournisseur', 'fournisseur'],
    ['relevesTous', 'gens', 'Fiches des clients qui nous doivent', 'Le détail de chaque client : achats, paiements, reste dû (une page par client)']]
    .filter(x => (d && d.k === 'stock' ? x[0] !== 'etatCredits' && x[0] !== 'relevesTous' : d && d.k === 'tiers' ? x[0] === 'etatCredits' || x[0] === 'relevesTous' : true) && (x[4] !== 'fournisseur' || voitFourn()));
  ouvrir('Imprimer', '<div class="liste">' + L.map(x => '<button class="ligne" data-a="' + x[0] + '"' + (x[4] ? ' data-type="fournisseur"' : x[0] === 'etatCredits' ? ' data-type="client"' : '') + '>' + ic(x[1]).replace('<svg', '<svg width="24" height="24"') + '<div class="f"><b>' + x[2] + '</b><span>' + x[3] + '</span></div></button>').join('') + '</div>' +
    '<p class="petit doux" style="margin-top:10px">Chaque document s’imprime sur A4 ou s’enregistre en PDF, et peut aussi partir en fichier Excel.</p>');
};


/* ---------- fiche d'un client (relevé de compte) ---------- */
/* Chaque ligne a le même effet sur le solde que C.soldes() : le reste dû imprimé est exactement celui de l'application.
   Par défaut, la fiche part du dernier moment où le compte était à zéro (fiche courte) ; « Tout l'historique » au choix. */
C.releveTiers = function (id, o) {
  o = o || {};
  const t = C.tiers(id); if (!t) return null;
  const cli = t.type !== 'fournisseur', L = [];
  (t.dettes || []).forEach(x => L.push({ date: x.date, lib: x.montant >= 0 ? 'Somme due ajoutée' + (x.note ? ' : ' + x.note : '') : 'Somme due retirée', du: Math.max(0, x.montant), paye: Math.max(0, -x.montant) }));
  if (cli) {
    C.db.ventes.filter(v => !v.annule && v.clientId === id).forEach(v => {
      const effet = v.total - v.paye + (v.avanceCompte || 0);
      L.push({ date: v.date, lib: 'Facture ' + v.num + (v.avanceCompte > 0 ? ' (dont ' + M(v.avanceCompte) + ' pris sur l’avance)' : ''), du: v.total, paye: v.total - effet });
    });
    C.listeCommandes().filter(k => k.clientId === id && k.avance > 0).forEach(k => L.push({ date: k.date || 0, lib: 'Avance gardée' + (k.num ? ' (commande ' + k.num + ')' : ''), du: 0, paye: k.avance }));
    C.listeRetours().filter(r => !r.annule && r.clientId === id).forEach(r => { const av = C.partsRetour(r).avoir; if (av) L.push({ date: r.date, lib: 'Retour ' + r.num + ' (avoir)', du: 0, paye: av }); });
  } else {
    C.db.achats.filter(a => !a.annule && a.fournisseurId === id).forEach(a => L.push({ date: a.date, lib: 'Achat ' + a.num + (a.ref ? ' (réf. ' + a.ref + ')' : ''), du: a.total, paye: a.paye }));
  }
  C.db.reglements.filter(r => r.tiersId === id).forEach(r => L.push({ date: r.date, lib: (cli ? 'Paiement reçu' : 'Paiement au fournisseur') + (r.mode ? ' (' + r.mode + ')' : '') + (r.num ? ' ' + r.num : ''), du: 0, paye: r.montant }));
  L.sort((a, b) => a.date - b.date);
  let s = 0, depuis = 0;
  L.forEach((l, i) => { s += l.du - l.paye; l.solde = s; if (Math.abs(s) < 0.5 && i < L.length - 1) depuis = i + 1; });
  const du = C.solde(id), lignes = o.tout ? L : L.slice(depuis);
  return { t, cli, lignes, du, partiel: !o.tout && depuis > 0, depuisDate: depuis > 0 && L[depuis] ? L[depuis].date : null,
    totDu: lignes.reduce((x, l) => x + l.du, 0), totPaye: lignes.reduce((x, l) => x + l.paye, 0), ecart: Math.abs(s - du) > 0.5 };
};
function corpsReleve(r, sig) {
  const K = ['Date', 'Opération', r.cli ? 'Acheté' : 'Facturé', 'Payé', 'Reste dû'];
  const lignes = r.lignes.map(l => '<tr><td>' + esc(dj(l.date)) + '</td><td>' + esc(l.lib) + '</td><td class="d n">' + (l.du ? M(l.du) : '') + '</td><td class="d n">' + (l.paye ? M(l.paye) : '') + '</td><td class="d n gras">' + M(l.solde) + '</td></tr>').join('');
  return '<div class="carte" style="margin:10px 0"><p class="gras" style="font-size:1.1em">' + esc(r.t.nom) + '</p>' + (r.t.tel ? '<p class="petit">Tél. ' + esc(r.t.tel) + '</p>' : '') +
    '<p style="margin-top:4px">' + (r.cli ? 'Reste à payer' : 'Reste à payer au fournisseur') + ' : <b class="n">' + M(Math.max(0, r.du)) + '</b>' + (r.du < -0.5 ? ' (avance de ' + M(-r.du) + ')' : '') + '</p></div>' +
    (r.lignes.length ? tableau(K, lignes) : vide('Aucune opération', '')) +
    (r.partiel ? '<p class="petit doux" style="margin-top:4px">Opérations depuis le ' + esc(dj(r.depuisDate)) + ' (le compte était soldé avant cette date).</p>' : '') +
    (sig ? '<div class="sig-etat"><p>' + (r.cli ? 'Signature du client :' : 'Pour le fournisseur :') + '</p><p>Pour la boutique :</p></div>' : '');
}
A.releveTiers = d => {
  const r = C.releveTiers(d.id, { tout: d.tout === '1' }); if (!r) return;
  const bascule = r.partiel || d.tout === '1' ? '<button class="btn f" data-a="releveTiers" data-id="' + esc(d.id) + '" data-tout="' + (d.tout === '1' ? '0' : '1') + '">' + (d.tout === '1' ? 'Depuis le dernier solde à zéro' : 'Tout l’historique') + '</button>' : '';
  docImprime((r.cli ? 'Fiche client' : 'Fiche fournisseur') + ' — ' + r.t.nom, d.tout === '1' ? 'Tout l’historique' : r.partiel ? 'Depuis le ' + dj(r.depuisDate) : 'Tout l’historique', corpsReleve(r),
    [[r.cli ? 'Total acheté' : 'Total facturé', M(r.totDu)], ['Total payé', M(r.totPaye)], ['Reste dû', M(Math.max(0, r.du)), 1]],
    'Sauf erreur ou omission. Merci de signaler tout écart à ' + esc(C.db.meta.shop.nom) + '.', '<button class="btn f" data-a="ficheTiers" data-id="' + esc(d.id) + '">Retour</button>' + bascule);
  sigFiche(r.cli);
};
const sigFiche = cli => { const z = $('#modale .sig-etat'); if (z) z.innerHTML = cli ? '<p>Signature du client :</p><p>Pour la boutique :</p>' : '<p>Pour le fournisseur :</p><p>Pour la boutique :</p>'; };
/* fiches de tous les clients (ou fournisseurs) qui ont un reste dû : une page par fiche */
A.relevesTous = d => {
  const type = d && d.type === 'fournisseur' ? 'fournisseur' : 'client', cli = type === 'client';
  const L = C.impayes(type); if (!L.length) return toast(cli ? 'Aucun client ne vous doit d’argent.' : 'Aucune dette fournisseur.');
  const sh = C.db.meta.shop;
  const corps = L.map((x, i) => '<div' + (i ? ' class="saut-page" style="break-before:page;page-break-before:always;margin-top:18px"' : '') + '>' + (i ? '<p class="petit doux">' + esc(sh.nom) + ' — ' + (cli ? 'Fiche client' : 'Fiche fournisseur') + ' — ' + esc(dj(Date.now())) + '</p>' : '') + corpsReleve(C.releveTiers(x.t.id), 1) + '</div>').join('');
  docImprime(cli ? 'Fiches des clients qui nous doivent' : 'Fiches des fournisseurs à payer', L.length + (cli ? ' client' : ' fournisseur') + (L.length > 1 ? 's' : '') + ', une page par fiche', corps,
    [[cli ? 'Total à encaisser (tous les clients)' : 'Total à payer (tous les fournisseurs)', M(L.reduce((s, x) => s + x.du, 0)), 1]], 'Sauf erreur ou omission.', '');
  const z = [...document.querySelectorAll('#modale .sig-etat')].pop(); if (z) z.remove(); // chaque fiche a déjà sa signature
};
/* bouton « Imprimer la fiche » dans la fiche d'un client ou d'un fournisseur */
const ficheTiersReleveBase = ficheTiers;
ficheTiers = function (id) {
  ficheTiersReleveBase(id);
  const t = C.tiers(id); if (!t || (t.type === 'fournisseur' && !voitFourn())) return;
  const r = $('#modale .rangee'); if (r) r.insertAdjacentHTML('beforeend', '<button class="btn f" data-a="releveTiers" data-id="' + esc(id) + '">' + ic('imprime') + 'Imprimer la fiche</button>');
};

/* ---------- crédits clients et dettes fournisseurs ---------- */
/* Détail des pièces encore dues : les règlements, avoirs et avances couvrent d'abord les plus anciennes (comme les relances). */
C.etatCredits = function (o) {
  const cli = o.type !== 'fournisseur', now = Date.now(), J2 = 864e5;
  let L = C.db.tiers.filter(t => t.type === (cli ? 'client' : 'fournisseur')).map(t => {
    const du = C.solde(t.id);
    const docs = (cli ? C.db.ventes.filter(v => !v.annule && v.clientId === t.id && v.total > v.paye).map(v => ({ date: v.date, lib: 'Facture ' + v.num, m: v.total - v.paye }))
      : C.db.achats.filter(a => !a.annule && a.fournisseurId === t.id && a.total > a.paye).map(a => ({ date: a.date, lib: 'Achat ' + a.num + (a.ref ? ' (réf. ' + a.ref + ')' : ''), m: a.total - a.paye })))
      .concat((t.dettes || []).filter(x => x.montant > 0).map(x => ({ date: x.date, lib: x.note || 'Somme due', m: x.montant }))).sort((a, b) => a.date - b.date);
    let couvert = docs.reduce((s, x) => s + x.m, 0) - Math.max(0, du);
    const reste = [];
    docs.forEach(x => { const c = Math.min(Math.max(couvert, 0), x.m); couvert -= c; if (x.m - c > 0.5) reste.push(Object.assign({}, x, { reste: x.m - c, jours: Math.floor((now - x.date) / J2) })); });
    const regs = C.db.reglements.filter(r => r.tiersId === t.id), dern = regs.reduce((m, r) => Math.max(m, r.date), 0);
    return { id: t.id, nom: t.nom, tel: t.tel || '', du, docs: reste, vieux: reste.length ? reste[0].date : null, jours: reste.length ? reste[0].jours : null, dern };
  });
  if (o.quels !== 'tous') L = L.filter(l => l.du > 0.5);
  if (o.quels === 'vieux') L = L.filter(l => l.jours != null && l.jours > 30);
  const tri = { montant: (a, b) => b.du - a.du, nom: (a, b) => a.nom.localeCompare(b.nom), anciennete: (a, b) => (a.vieux || Infinity) - (b.vieux || Infinity) || b.du - a.du }[o.tri] || ((a, b) => b.du - a.du);
  L.sort(tri);
  return { L, tot: L.reduce((s, l) => s + Math.max(0, l.du), 0), nb: L.filter(l => l.du > 0.5).length, avances: L.reduce((s, l) => s + Math.max(0, -l.du), 0) };
};
const reglCred = type => { S.etatCred = S.etatCred || {}; return S.etatCred[type] || (S.etatCred[type] = { type, quels: 'doivent', tri: 'montant', detail: false, tel: true }); };
A.etatCredits = d => {
  const type = (d && d.type) === 'fournisseur' && voitFourn() ? 'fournisseur' : 'client', r = reglCred(type), cli = type === 'client';
  ouvrir(cli ? 'Imprimer les crédits clients' : 'Imprimer les dettes fournisseurs', '<form data-form="etatCredits"><input type="hidden" name="type" value="' + type + '">' +
    selR(r, 'quels', cli ? 'Clients' : 'Fournisseurs', [['doivent', cli ? 'Seulement ceux qui nous doivent' : 'Seulement ceux à qui nous devons'], ['vieux', 'Seulement les dettes de plus de 30 jours'], ['tous', cli ? 'Tous les clients' : 'Tous les fournisseurs']]) +
    selR(r, 'tri', 'Trier par', [['montant', 'Montant (le plus gros d’abord)'], ['anciennete', 'Ancienneté (la plus vieille dette d’abord)'], ['nom', 'Nom']]) +
    cocheR(r, 'detail', cli ? 'Détailler les factures non réglées de chaque client' : 'Détailler les achats non réglés de chaque fournisseur') + cocheR(r, 'tel', 'Afficher les numéros de téléphone') +
    '<div class="rangee" style="margin-top:12px"><button type="button" class="btn f" data-a="etatCreditsXls">Excel</button><button class="btn p f">' + ic('imprime') + 'Voir et imprimer</button></div></form>');
};
const lireCred = () => { const f = $('#modale form[data-form=etatCredits]'), type = f ? f.elements.type.value : 'client'; return lireR('etatCredits', reglCred(type), ['quels', 'tri'], ['detail', 'tel']); };
const titreCred = r => (r.type === 'client' ? 'Crédits clients' : 'Dettes fournisseurs') + ' au ' + dj(Date.now());
const porteeCred = r => ({ doivent: r.type === 'client' ? 'Clients qui nous doivent' : 'Fournisseurs à payer', vieux: 'Dettes de plus de 30 jours', tous: r.type === 'client' ? 'Tous les clients' : 'Tous les fournisseurs' })[r.quels] + ' · tri : ' + ({ montant: 'montant', anciennete: 'ancienneté', nom: 'nom' })[r.tri];
FORMS.etatCredits = () => {
  const r = lireCred(), E = C.etatCredits(r), cli = r.type === 'client';
  const K = ['N°', cli ? 'Client' : 'Fournisseur'].concat(r.tel ? ['Téléphone'] : [], ['Plus ancienne dette', 'Dernier paiement', cli ? 'Nous doit' : 'À payer']), n = K.length;
  const corps = E.L.map((l, i) => '<tr><td class="c">' + (i + 1) + '</td><td><b>' + esc(l.nom) + '</b></td>' + (r.tel ? '<td>' + esc(l.tel) + '</td>' : '') +
    '<td>' + (l.vieux ? dj(l.vieux) + ' <span class="doux">(' + l.jours + ' j)</span>' : '—') + '</td><td>' + (l.dern ? dj(l.dern) : '—') + '</td><td class="d n"><b>' + (l.du > 0.5 ? F(Math.round(l.du)) : l.du < -0.5 ? 'avance ' + F(Math.round(-l.du)) : 'à jour') + '</b></td></tr>' +
    (r.detail && l.docs.length ? l.docs.map(x => '<tr class="stot"><td></td><td colspan="' + (n - 3) + '" class="petit">' + esc(x.lib) + ' du ' + dj(x.date) + ' (' + x.jours + ' j)' + (x.reste < x.m - 0.5 ? ' · reste sur ' + F(Math.round(x.m)) : '') + '</td><td></td><td class="d n petit">' + F(Math.round(x.reste)) + '</td></tr>').join('') : '')).join('') +
    '<tr class="gtot"><td></td><td colspan="' + (n - 2) + '">TOTAL (' + F(E.nb) + ' ' + (cli ? 'client' : 'fournisseur') + (E.nb > 1 ? 's' : '') + ')</td><td class="d n">' + F(Math.round(E.tot)) + '</td></tr>';
  docImprime(titreCred(r), porteeCred(r), E.L.length ? tableau(K, corps) : vide(cli ? 'Personne ne vous doit d’argent' : 'Aucune dette fournisseur', 'Rien à imprimer avec ces réglages.'),
    [[cli ? 'Total à encaisser' : 'Total à payer', M(Math.round(E.tot)), 1], [cli ? 'Clients concernés' : 'Fournisseurs concernés', F(E.nb)]].concat(E.avances > 0.5 ? [[cli ? 'Avances des clients' : 'Avances versées', M(Math.round(E.avances))]] : []),
    'Les paiements et avoirs sont imputés sur les dettes les plus anciennes.', '<button class="btn f" data-a="etatCredits" data-type="' + r.type + '">Réglages</button><button class="btn f" data-a="etatCreditsXls" data-type="' + r.type + '">Excel</button>');
};
A.etatCreditsXls = d => {
  const r = $('#modale form[data-form=etatCredits]') ? lireCred() : reglCred(d && d.type === 'fournisseur' ? 'fournisseur' : 'client'), E = C.etatCredits(r), cli = r.type === 'client';
  const R = [[titreCred(r)], [porteeCred(r)], [], [cli ? 'Client' : 'Fournisseur', 'Téléphone', 'Pièce', 'Date', 'Jours', 'Montant dû']];
  E.L.forEach(l => { if (r.detail && l.docs.length) l.docs.forEach(x => R.push([l.nom, l.tel, x.lib, dj(x.date), x.jours, Math.round(x.reste)])); R.push([l.nom, l.tel, r.detail ? 'Total ' + l.nom : 'Solde', l.vieux ? dj(l.vieux) : '', l.jours == null ? '' : l.jours, Math.round(l.du)]); });
  R.push(['TOTAL', '', '', '', '', Math.round(E.tot)]);
  csvFichier('SAS-STOCK-' + (cli ? 'credits-clients' : 'dettes-fournisseurs') + '-' + jourIso(Date.now()), R);
};

/* ---------- liste des articles (tarif) ---------- */
const reglArt = () => S.listeArt || (S.listeArt = { famille: '', quels: 'actifs', tri: 'nom', prix: voitPA() ? 'deux' : 'vente', grouper: true, stock: false, seuil: true });
A.listeArticles = () => {
  const r = reglArt();
  ouvrir('Imprimer la liste des articles', '<form data-form="listeArticles">' +
    selR(r, 'famille', 'Famille', [['', 'Toutes les familles']].concat(C.db.familles.map(f => [f.id, f.nom]))) +
    selR(r, 'quels', 'Articles', [['actifs', 'Articles en vente'], ['tous', 'Tous, y compris les désactivés'], ['inactifs', 'Seulement les désactivés']]) +
    selR(r, 'prix', 'Prix', (voitPA() ? [['deux', 'Prix de vente, prix d’achat et marge'], ['achat', 'Prix d’achat seulement']] : []).concat([['vente', 'Prix de vente seulement'], ['aucun', 'Sans prix']])) +
    selR(r, 'tri', 'Trier par', [['nom', 'Nom'], ['code', 'Code'], ['prix', 'Prix de vente (le plus cher d’abord)']]) +
    cocheR(r, 'grouper', 'Regrouper par famille') + cocheR(r, 'seuil', 'Afficher le seuil d’alerte') + cocheR(r, 'stock', 'Afficher le stock actuel') +
    '<div class="rangee" style="margin-top:12px"><button type="button" class="btn f" data-a="listeArticlesXls">Excel</button><button class="btn p f">' + ic('imprime') + 'Voir et imprimer</button></div></form>');
};
const lireArt = () => { const r = lireR('listeArticles', reglArt(), ['famille', 'quels', 'prix', 'tri'], ['grouper', 'stock', 'seuil']); if (!voitPA() && (r.prix === 'deux' || r.prix === 'achat')) r.prix = 'vente'; return r; };
C.listeArticles = function (o) {
  let L = C.db.articles.filter(a => (o.quels === 'tous' || (o.quels === 'inactifs' ? a.actif === false : a.actif !== false)) && (!o.famille || a.familleId === o.famille))
    .map(a => { const f = C.famille(a.familleId), pa = +a.pa || 0, pv = +a.pv || 0; return { a, code: a.code || '', nom: a.nom, fam: f ? f.nom : 'Sans famille', pa, pv, marge: pv - pa, taux: pv > 0 ? Math.round((pv - pa) / pv * 100) : null, seuil: a.seuil || 0, q: C.qteTot(a.id), actif: a.actif !== false }; });
  const tri = { code: (x, y) => (x.code || '~').localeCompare(y.code || '~') || x.nom.localeCompare(y.nom), prix: (x, y) => y.pv - x.pv }[o.tri] || ((x, y) => x.nom.localeCompare(y.nom));
  return L.sort((x, y) => (o.grouper ? x.fam.localeCompare(y.fam) : 0) || tri(x, y));
};
const colsArt = (r, L) => {
  const K = [];
  if (L.some(l => l.code)) K.push(['Code', l => esc(l.code), '', l => l.code]);
  K.push(['Article', l => esc(l.nom) + (l.actif ? '' : ' <span class="doux">(désactivé)</span>'), '', l => l.nom + (l.actif ? '' : ' (désactivé)')]);
  if (!r.grouper && !r.famille) K.push(['Famille', l => esc(l.fam), '', l => l.fam]);
  if (r.prix === 'deux' || r.prix === 'vente') K.push(['Prix de vente', l => '<b>' + F(l.pv) + '</b>', 'd n', l => l.pv]);
  if (r.prix === 'deux' || r.prix === 'achat') K.push(['Prix d’achat', l => F(Math.round(l.pa)), 'd n', l => Math.round(l.pa)]);
  if (r.prix === 'deux') K.push(['Marge', l => F(Math.round(l.marge)) + (l.taux != null ? ' <span class="doux">(' + l.taux + ' %)</span>' : ''), 'd n', l => Math.round(l.marge)]);
  if (r.seuil) K.push(['Seuil d’alerte', l => F(l.seuil), 'c n', l => l.seuil]);
  if (r.stock) K.push(['Stock', l => F(l.q), 'c n', l => l.q]);
  return K;
};
FORMS.listeArticles = () => {
  const r = lireArt(), L = C.listeArticles(r), K = colsArt(r, L), n = K.length;
  let corps = '', fam = null;
  L.forEach(l => { if (r.grouper && l.fam !== fam) { fam = l.fam; corps += '<tr class="gfam"><td colspan="' + n + '"><b>' + esc(fam) + '</b> <span class="doux">(' + L.filter(x => x.fam === fam).length + ')</span></td></tr>'; }
    corps += '<tr' + (l.actif ? '' : ' class="rupt"') + '>' + K.map(k => '<td class="' + k[2] + '">' + k[1](l) + '</td>').join('') + '</tr>'; });
  const fams = new Set(L.map(l => l.fam)).size;
  docImprime('Liste des articles au ' + dj(Date.now()), [r.famille ? 'Famille : ' + (C.famille(r.famille) || {}).nom : 'Toutes les familles', { actifs: 'articles en vente', tous: 'tous les articles', inactifs: 'articles désactivés' }[r.quels]].join(' · '),
    L.length ? tableau(K.map(k => k[0]), corps) : vide('Aucun article', 'Aucun article ne correspond à ces réglages.'), [['Articles', F(L.length)], ['Familles', F(fams)]],
    r.prix === 'deux' || r.prix === 'achat' ? 'Prix d’achat = coût moyen actuel. Document interne : ne pas remettre aux clients.' : '', '<button class="btn f" data-a="listeArticles">Réglages</button><button class="btn f" data-a="listeArticlesXls">Excel</button>');
};
A.listeArticlesXls = () => {
  const r = $('#modale form[data-form=listeArticles]') ? lireArt() : reglArt(), L = C.listeArticles(r), K = colsArt(Object.assign({}, r, { grouper: false, famille: '' }), L);
  csvFichier('SAS-STOCK-liste-des-articles-' + jourIso(Date.now()), [['Liste des articles au ' + dj(Date.now())], []].concat([K.map(k => k[0])], L.map(l => K.map(k => k[3](l)))));
};

/* boutons « Imprimer » : Clients et fournisseurs, menu Plus */
const tiersImpBase = V.tiers;
V.tiers = function () {
  const h = tiersImpBase(), t = S.f.ttab === 'fournisseur' ? 'fournisseur' : 'client';
  return h.replace(/(<div class="titre"><h1>[^<]*<\/h1>)(<button class="btn mini p" data-a="nouveauTiers"[^>]*>.*?<\/button>)/, '$1<div class="rangee"><button class="btn mini" data-a="imprimerMenu" data-k="tiers">' + ic('imprime') + 'Imprimer</button>$2</div>');
};
const plusImpBase = V.plus;
V.plus = function () {
  return plusImpBase().replace('<button class="ligne" data-a="licence">', '<button class="ligne" data-a="imprimerMenu">' + ic('imprime').replace('<svg', '<svg width="24" height="24"') + '<div class="f"><b>Imprimer</b><span>Stock, liste des articles, crédits clients' + (voitFourn() ? ', dettes fournisseurs' : '') + '</span></div></button><button class="ligne" data-a="licence">');
};
}
