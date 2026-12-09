/* SAS STOCK — module Comptabilité (étape 1 : caisse, dépenses, tableau de bord, résultat)
   Pensé pour une boutique qui travaille surtout en espèces. Les soldes sont calculés à partir de ce que SAS STOCK
   enregistre déjà (ventes, règlements, achats, dépenses, retours, payé non livré) : rien à ressaisir.
   Mobile Money : facultatif. Ce qui est encaissé autrement qu'en espèces est montré « hors caisse » ;
   le gérant peut choisir de suivre un portefeuille s'il le souhaite.
   Module à part : offert au lancement, il aura plus tard son propre abonnement (comptaOuvert). */
'use strict';
{
LISTES.z = 'tresor';
const E = 'Espèces';
const entitesCptBase = entites;
entites = function () { if (C.db) C.listeTresor(); return entitesCptBase(); };
const appliquerCptBase = appliquer;
appliquer = function (docs) { if (C.db) C.listeTresor(); return appliquerCptBase(docs); };

/* ---------- accès au module (abonnement à part, plus tard) ---------- */
/* Droits : gérant = tout ; comptable = tout sauf la mise en route et la réouverture d'une période ; gestionnaire = consultation.
   Abonnement : le module est offert au lancement (C.comptaAbonnement). Le jour où il devient payant, seule cette fonction change. */
C.comptaAbonnement = () => ({ actif: true, offert: true });
C.comptaDroit = () => { const r = S.user && S.user.role; return r === 'gerant' ? 'tout' : r === 'comptable' ? 'ecrire' : r === 'gestionnaire' ? 'lire' : null; };
C.comptaEcrire = () => { const d = C.comptaDroit(); return d === 'tout' || d === 'ecrire'; };
const comptaOuvert = () => !!C.comptaDroit() && C.comptaAbonnement().actif;
const CATS_BASE = ['Loyer', 'Électricité', 'Eau', 'Transport', 'Carburant', 'Salaires', 'Communication', 'Entretien', 'Réparation', 'Frais Mobile Money', 'Fournitures', 'Impôts et taxes', 'Autres dépenses'];
const conf = () => C.compta();
const cats = () => { const c = conf(); return (c && c.cats) || CATS_BASE; };
const suivis = () => { const c = conf(); return (c && c.suivis) || [E]; };
const enregistrerConf = (c, quoi) => { if (quoi) c.journal = (c.journal || []).concat([{ date: Date.now(), userId: S.user && S.user.id, quoi }]).slice(-300); C.db.meta.opt.compta = c; C.touche(); sauver(); };
const J = 864e5;
const debutJour = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const caisseMaintenant = () => { const s = C.soldesTresor(); return s ? Math.round(s[E] || 0) : 0; };
const dernierPoint = () => C.listeTresor().filter(x => x.type === 'point' && !x.annule).sort((a, b) => b.date - a.date)[0];

document.head.insertAdjacentHTML('beforeend', '<style>' +
  '.cpt-gros{font-size:2rem;font-weight:800;letter-spacing:-.02em;line-height:1.1}' +
  '.cpt-3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.cpt-3>div{background:var(--carte,#fff);border:1px solid var(--bord,#e5e7eb);border-radius:14px;padding:10px}' +
  '.cpt-3 span{display:block;font-size:.78rem;opacity:.75}.cpt-3 b{font-size:1.02rem}' +
  '.cpt-3 small{display:block;font-size:.72rem;opacity:.65;margin-top:2px;line-height:1.25}' +
  '@media(max-width:420px){.cpt-3{grid-template-columns:1fr}}' +
  '.cpt-livre{width:100%;border-collapse:collapse;font-size:.86rem}.cpt-livre td,.cpt-livre th{padding:7px 4px;border-bottom:1px solid var(--bord,#e5e7eb);text-align:left;vertical-align:top}' +
  '.cpt-livre th{font-size:.74rem;opacity:.7;font-weight:700}.cpt-livre .n{text-align:right;white-space:nowrap}.cpt-livre tr.ouv td{font-weight:700;background:rgba(0,0,0,.03)}' +
  '.cpt-livre tr[data-a]{cursor:pointer}' +
  '.cpt-billets{display:grid;grid-template-columns:1fr 1fr;gap:6px 10px}.cpt-billets label{display:flex;align-items:center;gap:6px;font-size:.9rem}' +
  '.cpt-billets label span{flex:1;white-space:nowrap;font-weight:700}.cpt-billets input{width:72px;text-align:right}' +
  '.cpt-barre{height:8px;border-radius:99px;background:rgba(0,0,0,.07);overflow:hidden}.cpt-barre i{display:block;height:100%;background:#1F7A5A;border-radius:99px}' +
  '.cpt-leg{display:flex;gap:14px;font-size:.78rem;margin-top:6px;flex-wrap:wrap}.cpt-leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px}' +
  '.cpt-badge{display:inline-block;font-size:.72rem;font-weight:800;padding:3px 9px;border-radius:99px;background:#FDF3DC;color:#8A5A00}' +
  '</style>');

/* ---------- périodes ---------- */
const PER = [['jour', 'Aujourd’hui'], ['semaine', 'Cette semaine'], ['30j', '30 derniers jours'], ['mois', 'Ce mois'], ['trimestre', 'Ce trimestre'], ['annee', 'Cette année'], ['perso', 'Dates…']];
const cper = () => S.cper || (S.cper = { k: '30j' });
function bornesC() {
  const p = cper(), n = new Date(), d0 = debutJour(Date.now()), fin = d0 + J - 1;
  const pd = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null; };
  if (p.k === 'semaine') { const j = (n.getDay() + 6) % 7; return [d0 - j * J, fin]; }
  if (p.k === '30j') return [d0 - 29 * J, fin];
  if (p.k === 'mois') return [new Date(n.getFullYear(), n.getMonth(), 1).getTime(), fin];
  if (p.k === 'trimestre') return [new Date(n.getFullYear(), Math.floor(n.getMonth() / 3) * 3, 1).getTime(), fin];
  if (p.k === 'annee') return [new Date(n.getFullYear(), 0, 1).getTime(), fin];
  if (p.k === 'perso') { const a = pd(p.de), b = pd(p.a); return [a == null ? d0 : a, b == null ? fin : b + J - 1]; }
  return [d0, fin];
}
const barreC = () => '<div class="puces">' + PER.map(x => '<button class="puce' + (cper().k === x[0] ? ' on' : '') + '" data-a="cPer" data-k="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
  (cper().k === 'perso' ? '<div class="rangee" style="margin-bottom:10px"><label class="f"><span class="petit doux">Du</span><input type="date" data-ch="cDe" value="' + esc(cper().de || '') + '"></label><label class="f"><span class="petit doux">Au</span><input type="date" data-ch="cA" value="' + esc(cper().a || '') + '"></label></div>' : '');
A.cPer = d => { cper().k = d.k; rendre(); };
CH.cDe = v => { cper().de = v; rendre(); };
CH.cA = v => { cper().a = v; rendre(); };

/* ---------- mise en route ---------- */
function vueDepart() {
  return '<div class="titre"><h1>Comptabilité</h1></div>' +
    '<div class="carte"><span class="cpt-badge">Nouveau module · offert pendant le lancement</span>' +
    '<h2 style="margin:10px 0 6px">Une seule question pour commencer</h2>' +
    '<p class="doux" style="margin-bottom:12px">Combien d’argent y a-t-il <b>dans la caisse en ce moment</b> ? Comptez les billets et les pièces. Ensuite, SAS STOCK suit la caisse tout seul, à chaque vente, dépense, règlement ou achat.</p>' +
    '<form data-form="cDepart"><label class="ch"><span>Argent dans la caisse maintenant (F CFA)</span><input name="caisse" inputmode="numeric" required placeholder="Ex. 150 000"></label>' +
    '<details style="margin:6px 0 12px"><summary class="petit" style="cursor:pointer">Suivre aussi un compte Mobile Money (facultatif)</summary>' +
    '<p class="petit doux" style="margin:6px 0">À cocher seulement si vous notez toujours dans SAS STOCK les paiements reçus par ce moyen. Sinon, laissez vide : ils seront simplement montrés « hors caisse ».</p>' +
    MODES.filter(m => m !== E && m !== 'Chèque').map(m => '<label class="ch"><span>' + esc(m) + ' : solde actuel (laisser vide pour ne pas suivre)</span><input name="w_' + esc(m) + '" inputmode="numeric"></label>').join('') + '</details>' +
    '<button class="btn p large">Commencer le suivi de la caisse</button></form></div>';
}
FORMS.cDepart = (v0, f) => {
  const v = num(f.caisse.value); if (!(v >= 0) || f.caisse.value.trim() === '') return toast('Indiquez combien il y a dans la caisse (0 si elle est vide).', true);
  const ouv = { [E]: v }, sv = [E];
  MODES.forEach(m => { const i = f['w_' + m]; if (i && i.value.trim() !== '') { ouv[m] = num(i.value) || 0; sv.push(m); } });
  enregistrerConf({ depart: Date.now(), ouverture: ouv, suivis: sv, cats: CATS_BASE.slice() }, 'Mise en route du suivi de la caisse (' + M(v) + ' au départ)');
  toast('C’est parti : la caisse est suivie à partir de maintenant'); rendre();
};

/* ---------- écran principal ---------- */
V.compta = function () {
  if (!comptaOuvert()) return '<div class="titre"><h1>Comptabilité</h1></div><div class="carte">' + vide('Réservé au gérant', '') + '</div>';
  if (!conf()) return admin() ? vueDepart() : '<div class="titre"><h1>Comptabilité</h1></div><div class="carte">' + vide('Pas encore mise en route', 'Le gérant doit indiquer une fois ce qu’il y a dans la caisse.') + '</div>';
  const f = S.f; f.ctab = f.ctab || 'bord';
  const h = '<div class="titre"><h1>Comptabilité</h1><span class="cpt-badge">Offert pendant le lancement</span></div>' +
    puces('ctab', [['bord', 'Tableau de bord'], ['caisse', 'Caisse'], ['depenses', 'Dépenses'], ['resultat', 'Résultat']]);
  if (f.ctab === 'caisse') return h + vueCaisse();
  if (f.ctab === 'depenses') return h + vueDepenses();
  if (f.ctab === 'resultat') return h + vueResultat();
  return h + vueBord();
};

/* ---------- tableau de bord ---------- */
function horsCaisse(de, a) { // encaissé autrement qu'en espèces, et pas suivi : on le montre à part
  const sv = suivis(); let t = 0;
  C.flux().forEach(x => { if (x.date >= de && x.date <= a && x.m > 0 && sv.indexOf(x.mode) < 0) t += x.m; });
  return t;
}
function dormant() { // argent bloqué dans des articles qui ne se vendent pas depuis 60 jours
  const lim = Date.now() - 60 * J, vu = new Set();
  C.db.ventes.forEach(v => { if (!v.annule && v.date >= lim) v.lignes.forEach(l => vu.add(l.articleId)); });
  let t = 0; C.db.articles.forEach(a => { if (a.actif === false || vu.has(a.id)) return; const q = C.qteTot(a.id); if (q > 0) t += q * (a.pa || 0); });
  return t;
}
function vueBord() {
  const [de, a] = bornesC(), R = C.rapport(de, a), cai = caisseMaintenant(), dp = dernierPoint();
  const R30 = C.rapport(Date.now() - 30 * J, Date.now()), parJour = R30.decDepenses / 30;
  const doit = C.impayes('client').reduce((s, x) => s + x.du, 0), dois = C.impayes('fournisseur').reduce((s, x) => s + x.du, 0);
  const apayer = C.db.depenses.filter(d => !d.annule && d.paye === false).reduce((s, d) => s + d.montant, 0);
  const pnl = C.listeCommandes().filter(k => k.statut === 'attente').reduce((s, k) => s + C.dispoCommande(k), 0);
  const avances = C.db.tiers.filter(t => t.type === 'client').reduce((s, t) => s + C.avanceClient(t.id), 0);
  const vs = C.valeurStock(), dor = dormant(), hc = horsCaisse(de, a);
  const autres = suivis().filter(m => m !== E), S2 = C.soldesTresor();
  const pat = C.listeTresor().reduce((s, x) => s + (!x.annule && x.type === 'retrait' && x.date >= de && x.date <= a ? x.montant : 0), 0);
  let h = '<div class="carte" style="margin-bottom:12px"><span class="petit doux">Argent dans la caisse en ce moment</span><div class="cpt-gros n ' + (cai < 0 ? 'rouge' : '') + '">' + M(cai) + '</div>' +
    '<p class="petit doux" style="margin:4px 0 10px">' + (dp ? 'Dernier point : ' + dh(dp.date) : 'Aucun point de caisse fait pour l’instant') + (parJour > 0 ? ' · couvre environ <b>' + Math.floor(Math.max(0, cai) / parJour) + ' jours</b> de dépenses' : '') + '</p>' +
    (autres.length ? '<div class="compte" style="margin-bottom:10px">' + autres.map(m => cl(esc(m), M(Math.round(S2[m] || 0)))).join('') + cl('Total de l’argent disponible', M(Math.round(Object.values(S2).reduce((x, y) => x + y, 0))), 'tot') + '</div>' : '') +
    '<div class="rangee"><button class="btn p f" data-a="cPoint">' + ic('caisse') + 'Faire le point de la caisse</button><button class="btn f" data-a="cDepense">Dépense</button></div></div>';
  h += barreC();
  h += '<div class="cpt-3" style="margin-bottom:12px">' +
    '<div><span>Ventes</span><b class="n">' + M(R.caNet) + '</b><small>ce qui a été vendu (retours déduits)</small></div>' +
    '<div><span>Argent encaissé</span><b class="n">' + M(R.entrees) + '</b><small>ce qui est vraiment entré' + (hc ? ', dont ' + M(hc) + ' hors caisse' : '') + '</small></div>' +
    '<div><span>Bénéfice</span><b class="n ' + (R.benefice < 0 ? 'rouge' : 'vert') + '">' + M(R.benefice) + '</b><small>ventes − coût d’achat − dépenses</small></div></div>';
  h += graphique(de, a);
  h += '<div class="deux"><div class="carte compte"><h2>Argent sorti</h2>' + cl('Dépenses payées', M(R.decDepenses)) + cl('Achats payés', M(R.payeAchats)) + cl('Paiements aux fournisseurs', M(R.reglFourn)) + cl('Remboursements aux clients', M(R.rembourses)) + cl('Total sorti', M(R.sorties), 'tot') + (pat ? cl('Récupéré par le patron (ce n’est pas une charge)', M(pat)) : '') + '</div>' +
    '<div class="carte compte"><h2>Achats de la période</h2>' + cl('Marchandises achetées', M(R.achats)) + cl('Nombre d’achats', F(R.nbAchats)) + cl('Dépenses (charges)', M(R.depenses)) + '</div></div>';
  h += '<div class="deux" style="margin-top:12px"><div class="carte compte"><h2>Ce qu’on me doit</h2>' + cl('Crédits clients', M(doit)) + '<button class="btn f" style="margin-top:8px" data-a="aller" data-v="relances">Relancer</button></div>' +
    '<div class="carte compte"><h2>Ce que je dois</h2>' + cl('Fournisseurs', M(dois)) + cl('Dépenses pas encore payées', M(apayer)) + cl('Payé non livré à remettre', M(pnl)) + cl('Avances des clients', M(avances)) + '</div></div>';
  h += '<div class="carte compte" style="margin-top:12px"><h2>Argent dans le stock</h2>' + cl('Valeur au prix d’achat', M(vs.achat)) + cl('Si tout est vendu au prix affiché', M(vs.pv || vs.vente)) +
    cl('Dont articles sans vente depuis 60 jours', M(dor), dor > 0 ? 'rouge' : '') + (vs.achat > 0 ? '<div class="cpt-barre" style="margin-top:6px"><i style="width:' + Math.min(100, Math.round(dor / vs.achat * 100)) + '%;background:#C2410C"></i></div><p class="petit doux" style="margin-top:4px">' + Math.round(dor / vs.achat * 100) + ' % du stock dort sur les étagères.</p>' : '') + '</div>';
  return h;
}
function graphique(de, a) {
  const jours = Math.round((a - de) / J) + 1, pas = jours <= 31 ? 'j' : jours <= 120 ? 's' : 'm', B = [];
  if (pas === 'm') { const d = new Date(de); let t = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); while (t <= a) { const n = new Date(t); const t2 = new Date(n.getFullYear(), n.getMonth() + 1, 1).getTime(); B.push([t, t2 - 1, n.toLocaleDateString('fr-FR', { month: 'short' })]); t = t2; } }
  else { const st = pas === 'j' ? J : 7 * J; for (let t = de; t <= a; t += st) B.push([t, Math.min(a, t + st - 1), new Date(t).toLocaleDateString('fr-FR', pas === 'j' ? { day: 'numeric' } : { day: 'numeric', month: 'short' })]); }
  const D = B.map(b => { const R = C.rapport(b[0], b[1]); return { l: b[2], e: R.entrees, s: R.sorties, b: R.benefice }; });
  const mx = Math.max(1, ...D.map(x => Math.max(x.e, x.s, Math.abs(x.b))));
  const W = 640, H = 170, g = W / D.length, bw = Math.max(2, Math.min(16, g * 0.32)), y0 = 150, k = 130 / mx;
  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto;display:block" role="img" aria-label="Entrées, sorties et bénéfice">';
  svg += '<line x1="0" x2="' + W + '" y1="' + y0 + '" y2="' + y0 + '" stroke="currentColor" stroke-opacity=".2"/>';
  D.forEach((x, i) => { const cx = i * g + g / 2;
    svg += '<rect x="' + (cx - bw - 1) + '" y="' + (y0 - x.e * k) + '" width="' + bw + '" height="' + (x.e * k) + '" rx="2" fill="#1F7A5A"><title>' + x.l + ' · entrées ' + M(x.e) + '</title></rect>';
    svg += '<rect x="' + (cx + 1) + '" y="' + (y0 - x.s * k) + '" width="' + bw + '" height="' + (x.s * k) + '" rx="2" fill="#C2410C"><title>' + x.l + ' · sorties ' + M(x.s) + '</title></rect>';
    if (D.length <= 16 || i % Math.ceil(D.length / 12) === 0) svg += '<text x="' + cx + '" y="166" font-size="10" text-anchor="middle" fill="currentColor" fill-opacity=".6">' + esc(x.l) + '</text>'; });
  svg += '<polyline fill="none" stroke="#F2A413" stroke-width="2.5" points="' + D.map((x, i) => (i * g + g / 2) + ',' + (y0 - Math.max(0, x.b) * k)).join(' ') + '"/></svg>';
  return '<div class="carte" style="margin-bottom:12px"><h2 style="margin-bottom:6px">Entrées, sorties et bénéfice</h2>' + svg +
    '<div class="cpt-leg"><span><i style="background:#1F7A5A"></i>Argent entré</span><span><i style="background:#C2410C"></i>Argent sorti</span><span><i style="background:#F2A413"></i>Bénéfice</span></div></div>';
}

/* ---------- caisse : livre de caisse ---------- */
function vueCaisse() {
  const f = S.f, sv = suivis(); f.cmode = sv.indexOf(f.cmode) >= 0 ? f.cmode : E;
  const [de, a] = bornesC(), c = conf(), mode = f.cmode;
  const ouv = C.soldesTresor(de - 1)[mode] || 0;
  const L = C.flux().filter(x => x.mode === mode && x.date >= Math.max(de, c.depart) && x.date <= a);
  const debut = Math.round(de - 1 < c.depart ? (c.ouverture[mode] || 0) : ouv);
  let s = debut, te = 0, ts = 0; const jours = [];
  L.forEach(x => { // regroupé par jour : on ouvre un jour pour voir le détail
    s += x.m; if (x.m > 0) te += x.m; else ts -= x.m;
    const j = debutJour(x.date); let g = jours[jours.length - 1];
    if (!g || g.j !== j) jours.push(g = { j, e: 0, s: 0, L: [] });
    if (x.m > 0) g.e += x.m; else g.s -= x.m; g.fin = Math.round(s); g.L.push(Object.assign({ solde: Math.round(s) }, x));
  });
  if (f.cjour == null && jours.length) f.cjour = jours[jours.length - 1].j;
  const lien = x => x.src === 'tresor' || x.src === 'point' ? ' data-a="cOp" data-id="' + x.id + '"' : x.src === 'vente' ? ' data-a="detailVente" data-id="' + x.id + '"' : x.src === 'depense' ? ' data-a="cDep" data-id="' + x.id + '"' : '';
  const blocs = jours.slice().reverse().map(g => {
    const ouvert = f.cjour === g.j, nom = new Date(g.j).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
    return '<button class="ligne" data-a="cJour" data-j="' + g.j + '"><div class="f"><b>' + esc(nom) + '</b><span>entré +' + F(g.e) + ' · sorti −' + F(g.s) + ' · ' + g.L.length + ' opération' + (g.L.length > 1 ? 's' : '') + '</span></div><div class="d"><b class="n">' + M(g.fin) + '</b><span>en fin de journée</span></div></button>' +
      (ouvert ? '<div style="padding:2px 0 8px 12px;border-left:3px solid #1F7A5A;margin:0 0 6px 6px">' + g.L.map(x => '<div class="ligne"' + lien(x) + ' style="cursor:' + (lien(x) ? 'pointer' : 'default') + '"><div class="f"><b style="font-weight:600">' + esc(x.lib) + '</b><span>' + new Date(x.date).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + (x.ref ? ' · ' + esc(x.ref) : '') + ' · reste ' + F(x.solde) + '</span></div><div class="d"><b class="n ' + (x.m > 0 ? 'vert' : 'rouge') + '">' + (x.m > 0 ? '+' : '−') + F(Math.abs(x.m)) + '</b></div></div>').join('') + '</div>' : '');
  }).join('');
  let h = (sv.length > 1 ? '<div class="puces">' + sv.map(m => '<button class="puce' + (m === mode ? ' on' : '') + '" data-a="onglet" data-c="cmode" data-k="' + esc(m) + '">' + esc(m === E ? 'Caisse (espèces)' : m) + '</button>').join('') + '</div>' : '') +
    '<div class="carte" style="margin-bottom:12px"><span class="petit doux">' + (mode === E ? 'Argent dans la caisse maintenant' : 'Solde ' + esc(mode)) + '</span><div class="cpt-gros n">' + M(Math.round(C.soldesTresor()[mode] || 0)) + '</div>' +
    '<div class="rangee" style="margin-top:10px"><button class="btn p f" data-a="cPoint">Faire le point</button><button class="btn f" data-a="cEntree" data-m="' + esc(mode) + '">Mettre de l’argent</button><button class="btn f" data-a="cSortie" data-m="' + esc(mode) + '">Sortir de l’argent</button></div></div>' + barreC();
  h += '<div class="carte"><h2>Livre de caisse' + (mode === E ? '' : ' · ' + esc(mode)) + '</h2><p class="petit doux" style="margin-bottom:8px">Chaque jour avec ses entrées, ses sorties et ce qui reste le soir. Touchez un jour pour le détail.</p>' +
    '<div class="compte" style="margin-bottom:8px">' + cl(de - 1 < c.depart ? 'Au départ du suivi (' + dj(c.depart) + ')' : 'Au début de la période', M(debut)) + cl('Entré sur la période', '+' + M(te)) + cl('Sorti sur la période', '−' + M(ts)) + cl('À la fin de la période', M(Math.round(s)), 'tot') + '</div>' +
    '<div class="liste">' + (blocs || '<div class="ligne"><div class="f"><span>Aucun mouvement sur cette période.</span></div></div>') + '</div>' +
    '<button class="btn f" style="margin-top:10px" data-a="cImprimer">Imprimer</button></div>';
  if (mode === E) { const hc = horsCaisse(de, a); if (hc) h += '<p class="info" style="display:block;margin-top:10px">Encaissé hors caisse sur la période (Mobile Money, carte…) : <b>' + M(hc) + '</b>. Cet argent n’est pas dans le tiroir, il n’apparaît donc pas dans ce livre.</p>'; }
  return h;
}
A.cImprimer = () => window.print();
A.cJour = d => { S.f.cjour = S.f.cjour === +d.j ? -1 : +d.j; rendre(); };

/* point de la caisse : on compte les billets, l'écart est calculé et noté */
const BILLETS = [10000, 5000, 2000, 1000, 500], PIECES = [500, 250, 200, 100, 50, 25, 10, 5];
A.cPoint = () => {
  const s = C.soldesTresor(), theo = Math.round(s[E] || 0), autres = suivis().filter(m => m !== E);
  const R = C.rapport(debutJour(Date.now()), Date.now());
  ouvrir('Point de la caisse', '<form data-form="cPoint">' +
    '<div class="carte compte" style="margin-bottom:10px">' + cl('Ventes du jour', M(R.caNet)) + cl('Argent entré aujourd’hui', M(R.entrees)) + cl('Argent sorti aujourd’hui', M(R.sorties)) + cl('La caisse devrait contenir', M(theo), 'tot') + '</div>' +
    '<h2 style="margin:4px 0 8px">Comptez ce qu’il y a dans la caisse</h2>' +
    '<p class="petit doux" style="margin:0 0 6px">Billets : combien de chaque ?</p><div class="cpt-billets">' + BILLETS.map(b => '<label><span>' + F(b) + ' F</span><input inputmode="numeric" data-in="cBil" data-v="' + b + '" name="b' + b + '" placeholder="0"></label>').join('') + '</div>' +
    '<p class="petit doux" style="margin:10px 0 6px">Pièces : combien de chaque ?</p><div class="cpt-billets">' + PIECES.map(b => '<label><span>' + F(b) + ' F</span><input inputmode="numeric" data-in="cBil" data-v="' + b + '" name="p' + b + '" placeholder="0"></label>').join('') + '</div>' +
    '<label class="ch" style="margin-top:10px"><span>Ou tapez directement le total compté</span><input inputmode="numeric" name="total" id="cTot" data-in="cTotal" placeholder="' + F(theo) + '"></label>' +
    '<p class="info" id="cEcart" style="display:block">Comptez, l’écart s’affiche ici.</p>' +
    autres.map(m => '<label class="ch"><span>' + esc(m) + ' : solde lu sur le téléphone (attendu ' + M(Math.round(s[m] || 0)) + ')</span><input inputmode="numeric" name="w_' + esc(m) + '" placeholder="' + F(Math.round(s[m] || 0)) + '"></label>').join('') +
    '<label class="ch"><span>Argent que le patron récupère ce soir (facultatif)</span><input inputmode="numeric" name="retrait" placeholder="0"></label>' +
    '<input type="hidden" name="theo" value="' + theo + '"><button class="btn p large">Enregistrer le point</button></form>');
};
const totalBillets = () => { let t = 0; document.querySelectorAll('[data-in=cBil]').forEach(i => { t += (num(i.value) || 0) * +i.dataset.v; }); return t; };
const majEcart = reel => {
  const th = +$('[name=theo]').value, p = $('#cEcart'); if (!p) return;
  if (reel == null) { p.className = 'info'; p.textContent = 'Comptez, l’écart s’affiche ici.'; return; }
  const e = reel - th; p.className = 'info ' + (e < 0 ? 'cr' : e > 0 ? 'mo' : '');
  p.textContent = 'Compté : ' + M(reel) + ' · ' + (e === 0 ? 'la caisse est juste.' : e < 0 ? 'il manque ' + M(-e) + '.' : 'il y a ' + M(e) + ' en trop.');
};
I.cBil = () => { const t = totalBillets(), c = $('#cTot'); if (c) c.value = t ? t : ''; majEcart(t || null); };
I.cTotal = v => majEcart(v.trim() === '' ? null : num(v));
FORMS.cPoint = (v0, f) => {
  const th = +f.theo.value, s = C.soldesTresor();
  const reel = f.total.value.trim() === '' ? (totalBillets() || null) : num(f.total.value);
  if (reel == null || !(reel >= 0)) return toast('Comptez la caisse ou tapez le total.', true);
  const billets = {}; document.querySelectorAll('[data-in=cBil]').forEach(i => { const n = num(i.value); if (n > 0) billets[i.name] = n; });
  const lignes = [{ mode: E, theo: th, reel, billets: Object.keys(billets).length ? billets : undefined }];
  suivis().filter(m => m !== E).forEach(m => { const i = f['w_' + m]; if (i && i.value.trim() !== '') lignes.push({ mode: m, theo: Math.round(s[m] || 0), reel: num(i.value) }); });
  const ret = num(f.retrait.value) || 0;
  if (ret > reel) return toast('Le patron ne peut pas récupérer plus que ce qu’il y a dans la caisse.', true);
  const p = agir(() => C.opTresor({ type: 'point', lignes, userId: S.user.id }));
  if (!p) return;
  if (ret > 0) agir(() => C.opTresor({ type: 'retrait', mode: E, montant: ret, libelle: 'Récupéré au point du ' + dj(p.date), userId: S.user.id }));
  fermer(); rendre(); resumePoint(p.id, ret);
};
function resumePoint(id, ret) {
  const p = C.listeTresor().find(x => x.id === id); if (!p) return;
  const R = C.rapport(debutJour(p.date), p.date), l = p.lignes[0], e = l.reel - l.theo, reste = l.reel - (ret || 0);
  const t = '*Point de caisse — ' + (C.db.meta.shop.nom || 'Boutique') + '*\n' + dh(p.date) + '\n\nVentes du jour : ' + M(R.caNet) + '\nArgent entré : ' + M(R.entrees) + '\nArgent sorti : ' + M(R.sorties) +
    '\n\nCaisse attendue : ' + M(l.theo) + '\nCaisse comptée : ' + M(l.reel) + '\n' + (e === 0 ? 'Caisse juste ✅' : e < 0 ? 'Manque : ' + M(-e) + ' ⚠️' : 'En trop : ' + M(e)) +
    (ret ? '\nRécupéré par le patron : ' + M(ret) : '') + '\nReste dans la caisse : ' + M(reste) + '\n\nFait par ' + ((C.user(p.userId) || {}).nom || '');
  ouvrir('Point enregistré', '<div class="carte compte" style="margin-bottom:10px">' + cl('Caisse attendue', M(l.theo)) + cl('Caisse comptée', M(l.reel)) +
    cl(e === 0 ? 'Écart' : e < 0 ? 'Manque' : 'En trop', M(Math.abs(e)), 'tot' + (e < 0 ? ' rouge' : '')) + (ret ? cl('Récupéré par le patron', M(ret)) : '') + cl('Reste dans la caisse', M(reste)) + '</div>' +
    '<a class="btn p large" href="https://wa.me/?text=' + encodeURIComponent(t) + '" target="_blank" rel="noopener">Envoyer le résumé sur WhatsApp</a>' +
    '<button class="btn large" style="margin-top:8px" data-a="fermer">Terminé</button>');
}

/* entrées et sorties de caisse */
const choixModes = (sauf) => suivis().concat(MODES.filter(m => suivis().indexOf(m) < 0 && m !== 'Chèque')).filter(m => m !== sauf);
A.cEntree = d => formulaire('Mettre de l’argent dans la caisse', [
  { n: 'type', l: 'D’où vient cet argent ?', t: 'select', opts: [['apport', 'Apport du propriétaire'], ['entree', 'Autre entrée (préciser)']] },
  { n: 'montant', l: 'Montant', t: 'nombre', req: 1 }, { n: 'libelle', l: 'Motif ou précision' }], v => {
    const x = agir(() => C.opTresor({ type: v.type, mode: d.m || E, montant: num(v.montant), libelle: v.libelle, userId: S.user.id }));
    if (x) { toast('Entrée enregistrée'); rendre(); }
  }, { ok: 'Enregistrer' });
A.cSortie = d => formulaire('Sortir de l’argent de la caisse', [
  { n: 'type', l: 'Pourquoi ?', t: 'select', opts: [['retrait', 'Le patron récupère de l’argent'], ['transfert', 'Dépôt (Mobile Money, banque, coffre…)'], ['sortie', 'Autre sortie (préciser)']] },
  { n: 'montant', l: 'Montant', t: 'nombre', req: 1 },
  { n: 'vers', l: 'Pour un dépôt : vers où ?', t: 'select', opts: [['Coffre', 'Coffre'], ['Banque', 'Banque']].concat(MODES.filter(m => m !== (d.m || E) && m !== 'Chèque').map(m => [m, m])) },
  { n: 'frais', l: 'Frais du dépôt (facultatif)', t: 'nombre' },
  { n: 'libelle', l: 'Motif ou précision' }], v => {
    const mt = num(v.montant);
    const o = { type: v.type, mode: d.m || E, montant: mt, libelle: v.libelle, userId: S.user.id };
    if (v.type === 'transfert') { o.vers = v.vers; o.frais = num(v.frais) || 0; }
    const x = agir(() => C.opTresor(o));
    if (x) { toast(v.type === 'transfert' ? 'Dépôt enregistré : ce n’est ni une dépense ni une perte' : 'Sortie enregistrée'); rendre(); }
  }, { ok: 'Enregistrer' });
A.cOp = d => {
  const x = C.listeTresor().find(y => y.id === d.id); if (!x) return;
  const T = { transfert: 'Dépôt', frais: 'Frais', apport: 'Apport du propriétaire', retrait: 'Retrait du propriétaire', entree: 'Entrée', sortie: 'Sortie', point: 'Point de caisse' }[x.type];
  const corps = x.type === 'point' ? x.lignes.map(l => cl(esc(l.mode === E ? 'Caisse' : l.mode) + ' attendue / comptée', M(l.theo) + ' / ' + M(l.reel)) + cl('Écart', M(l.reel - l.theo), l.reel < l.theo ? 'rouge' : '')).join('')
    : cl('Montant', M(x.montant)) + (x.vers ? cl('Vers', esc(x.vers)) : '') + (x.frais ? cl('Frais', M(x.frais)) : '') + (x.libelle ? cl('Motif', esc(x.libelle)) : '');
  ouvrir(T, '<div class="carte compte">' + cl('Date', dh(x.date)) + cl('Par', esc((C.user(x.userId) || {}).nom || '')) + corps + (x.annule ? cl('Annulé le', dh(x.annuleLe)) : '') + '</div>' +
    (x.annule || !C.comptaEcrire() ? '' : '<button class="btn d large" style="margin-top:10px" data-a="cOpAnnuler" data-id="' + x.id + '">Annuler cette opération</button><p class="petit doux" style="margin-top:6px">Elle restera visible, marquée annulée.</p>'));
};
A.cOpAnnuler = d => confirmer('Annuler l’opération', 'Elle ne comptera plus dans la caisse, mais restera dans l’historique.', 'Annuler l’opération', () => { if (agir(() => C.annulerOpTresor(d.id, S.user.id))) { fermer(); rendre(); toast('Opération annulée'); } });

/* ---------- dépenses ---------- */
A.cDepense = () => formulaire('Nouvelle dépense', [
  { n: 'libelle', l: 'Description', req: 1 }, { n: 'categorie', l: 'Catégorie', t: 'select', opts: cats().map(c => [c, c]) },
  { n: 'montant', l: 'Montant', t: 'nombre', req: 1 }, { n: 'date', l: 'Date', t: 'date', v: jourISO(Date.now()), max: jourISO(Date.now()) },
  { n: 'beneficiaire', l: 'Payée à (facultatif)' },
  { n: 'paye', l: 'Paiement', t: 'select', opts: [['oui', 'Payée maintenant'], ['non', 'Pas encore payée']] },
  { n: 'mode', l: 'Payée avec', t: 'select', opts: MODES.filter(m => m !== 'Chèque').map(m => [m, m === E ? 'Espèces (caisse)' : m]) }], v => {
    const dt = v.date && v.date !== jourISO(Date.now()) ? new Date(v.date + 'T12:00:00').getTime() : Date.now();
    const d = agir(() => C.depenser({ libelle: v.libelle.trim(), categorie: v.categorie, montant: num(v.montant), date: dt, beneficiaire: (v.beneficiaire || '').trim(), paye: v.paye !== 'non', mode: v.mode, userId: S.user.id }));
    if (d) { toast(v.paye === 'non' ? 'Dépense notée : à payer' : 'Dépense enregistrée'); rendre(); }
  }, { ok: 'Enregistrer la dépense' });
A.formDepense = A.cDepense; // le bouton « Dépense » de l'application ouvre ce formulaire complet
A.supprDepense = d => A.cDep(d);
A.cDep = d => {
  const x = C.db.depenses.find(y => y.id === d.id); if (!x) return;
  ouvrir('Dépense', '<div class="carte compte">' + cl('Description', esc(x.libelle)) + cl('Catégorie', esc(x.categorie)) + cl('Montant', M(x.montant)) + cl('Date', dh(x.date)) +
    (x.beneficiaire ? cl('Payée à', esc(x.beneficiaire)) : '') + cl('Paiement', x.paye === false ? '<span class="rouge">Pas encore payée</span>' : esc(x.mode || 'Espèces') + (x.payeLe ? ', le ' + dj(x.payeLe) : '')) +
    cl('Notée par', esc((C.user(x.userId) || {}).nom || '')) + (x.annule ? cl('Annulée le', dh(x.annuleLe) + ' par ' + esc((C.user(x.annulePar) || {}).nom || '')) : '') + '</div>' +
    (!x.annule && x.paye === false ? '<button class="btn p large" style="margin-top:10px" data-a="cPayer" data-id="' + x.id + '">Payer maintenant</button>' : '') +
    (!x.annule && C.comptaEcrire() ? '<button class="btn d large" style="margin-top:8px" data-a="cDepAnnuler" data-id="' + x.id + '">Annuler cette dépense</button><p class="petit doux" style="margin-top:6px">Elle n’est pas effacée : elle reste visible, marquée annulée.</p>' : ''));
};
A.cPayer = d => formulaire('Payer la dépense', [{ n: 'mode', l: 'Payée avec', t: 'select', opts: MODES.filter(m => m !== 'Chèque').map(m => [m, m === E ? 'Espèces (caisse)' : m]) }], v => {
  if (agir(() => C.payerDepense(d.id, { mode: v.mode, userId: S.user.id }))) { toast('Dépense payée'); rendre(); }
}, { ok: 'Payer' });
A.cDepAnnuler = d => confirmer('Annuler la dépense', 'Elle ne comptera plus dans la caisse ni dans les charges, mais restera visible.', 'Annuler la dépense', () => { if (agir(() => C.annulerDepense(d.id, S.user.id))) { fermer(); rendre(); toast('Dépense annulée'); } });
function vueDepenses() {
  const [de, a] = bornesC(), L = C.db.depenses.filter(d => d.date >= de && d.date <= a).sort((x, y) => y.date - x.date);
  const ok = L.filter(d => !d.annule), tot = ok.reduce((s, d) => s + d.montant, 0), par = {};
  ok.forEach(d => { par[d.categorie] = (par[d.categorie] || 0) + d.montant; });
  const nonP = C.db.depenses.filter(d => !d.annule && d.paye === false);
  let h = '<div class="rangee" style="margin-bottom:10px"><button class="btn p f" data-a="cDepense">' + ic('ajout') + 'Nouvelle dépense</button><button class="btn f" data-a="cCats">Catégories</button></div>';
  if (nonP.length) h += '<div class="carte" style="margin-bottom:12px"><h2>Pas encore payées : ' + M(nonP.reduce((s, d) => s + d.montant, 0)) + '</h2><div class="liste">' + nonP.map(ligneDep).join('') + '</div></div>';
  h += barreC();
  if (!L.length) return h + '<div class="carte">' + vide('Aucune dépense sur cette période', 'Loyer, électricité, transport… notez-les ici pour connaître votre vrai bénéfice.') + '</div>';
  const cs = Object.keys(par).sort((x, y) => par[y] - par[x]);
  h += '<div class="carte" style="margin-bottom:12px"><h2>Où part l’argent : ' + M(tot) + '</h2>' + cs.map(c => '<div style="margin:8px 0"><div style="display:flex;justify-content:space-between;font-size:.88rem"><span>' + esc(c) + '</span><b class="n">' + M(par[c]) + '</b></div><div class="cpt-barre"><i style="width:' + Math.round(par[c] / tot * 100) + '%"></i></div></div>').join('') + '</div>';
  return h + '<div class="liste">' + L.map(ligneDep).join('') + '</div>';
}
const ligneDep = d => '<button class="ligne" data-a="cDep" data-id="' + d.id + '"><div class="f"><b>' + esc(d.libelle) + (d.annule ? ' <span class="etiq ko">Annulée</span>' : d.paye === false ? ' <span class="etiq al">À payer</span>' : '') + '</b><span>' + esc(d.categorie + ' · ' + dj(d.date) + (d.beneficiaire ? ' · ' + d.beneficiaire : '') + (d.mode ? ' · ' + d.mode : '')) + '</span></div><div class="d"><b class="n' + (d.annule ? ' doux' : '') + '"' + (d.annule ? ' style="text-decoration:line-through"' : '') + '>' + M(d.montant) + '</b></div></button>';
A.cCats = () => ouvrir('Catégories de dépenses', '<div class="liste">' + cats().map(c => '<div class="ligne"><div class="f"><b>' + esc(c) + '</b></div>' + (cats().length > 1 ? '<button class="btn mini" data-a="cCatSuppr" data-c="' + esc(c) + '">Retirer</button>' : '') + '</div>').join('') + '</div>' +
  '<form data-form="cCat" class="rangee" style="margin-top:10px"><input class="f" name="nom" placeholder="Nouvelle catégorie" required><button class="btn p">Ajouter</button></form>');
FORMS.cCat = (v0, f) => { const n = f.nom.value.trim(); if (!n) return; const c = conf(); if (cats().indexOf(n) < 0) { c.cats = cats().concat([n]); enregistrerConf(c, 'Catégorie de dépense ajoutée : ' + n); } A.cCats(); };
A.cCatSuppr = d => { const c = conf(); c.cats = cats().filter(x => x !== d.c); enregistrerConf(c, 'Catégorie de dépense retirée : ' + d.c); A.cCats(); };

/* ---------- résultat ---------- */
function vueResultat() {
  const [de, a] = bornesC(), R = C.rapport(de, a);
  const par = {}; C.db.depenses.forEach(d => { if (!d.annule && !d.incorpore && d.date >= de && d.date <= a) par[d.categorie] = (par[d.categorie] || 0) + d.montant; });
  let ecart = 0, retraits = 0, apports = 0;
  C.listeTresor().forEach(x => { if (x.annule || x.date < de || x.date > a) return; if (x.type === 'point') x.lignes.forEach(l => { ecart += l.reel - l.theo; }); if (x.type === 'retrait') retraits += x.montant; if (x.type === 'apport') apports += x.montant; if (x.type === 'frais' || x.frais) ecart -= x.type === 'frais' ? x.montant : x.frais; });
  const cout = R.cout - R.retoursCout, res = R.benefice + ecart;
  return barreC() + '<div class="carte compte"><h2>Compte de résultat simplifié</h2>' +
    cl('Ventes', M(R.ca)) + (R.retours ? cl('Retours de marchandises', '−' + M(R.retours)) : '') + cl('Chiffre d’affaires', M(R.caNet), 'tot') +
    cl('Coût d’achat des articles vendus', '−' + M(cout)) + cl('Marge sur les ventes', M(R.marge), 'tot') +
    Object.keys(par).sort((x, y) => par[y] - par[x]).map(c => cl(esc(c), '−' + M(par[c]))).join('') +
    (ecart ? cl(ecart < 0 ? 'Manques de caisse et frais' : 'Surplus de caisse', (ecart < 0 ? '−' : '+') + M(Math.abs(ecart))) : '') +
    cl('Résultat de la période', '<b class="' + (res < 0 ? 'rouge' : 'vert') + '">' + M(res) + '</b>', 'tot') + '</div>' +
    '<div class="carte compte" style="margin-top:12px"><h2>Pour information</h2>' + cl('Argent récupéré par le patron', M(retraits)) + cl('Apports du patron', M(apports)) +
    '<p class="petit doux" style="margin-top:6px">Ces mouvements entre le patron et la caisse ne changent pas le résultat. Les achats de marchandises non plus : seul le coût des articles vendus compte.</p></div>' +
    '<p class="petit doux" style="margin-top:10px">Document de gestion. Pour un usage officiel, faites-le valider par un comptable.</p>' +
    '<button class="btn f" style="margin-top:10px" data-a="cImprimer">Imprimer</button>';
}

/* ---------- accès : menu Plus et Accueil ---------- */
const V_plusCpt = V.plus;
V.plus = function () {
  const html = V_plusCpt(); if (!comptaOuvert()) return html;
  const b = '<button class="ligne" data-a="aller" data-v="compta">' + ic('graph').replace('<svg', '<svg width="24" height="24"') +
    '<div class="f"><b>Comptabilité <span class="cpt-badge" style="margin-left:4px">Nouveau</span></b><span>' + (conf() ? 'Caisse : ' + M(caisseMaintenant()) + ' · point du soir, dépenses, résultat' : 'Suivez l’argent de la caisse, les dépenses et le vrai bénéfice') + '</span></div></button>';
  return html.replace('<button class="ligne" data-a="licence">', b + '<button class="ligne" data-a="licence">');
};
const V_accueilCpt = V.accueil;
V.accueil = function () {
  const html = V_accueilCpt(); if (!comptaOuvert() || !conf()) return html;
  const dp = dernierPoint(), auj = dp && dp.date >= debutJour(Date.now());
  const b = '<button class="carte" style="display:block;width:100%;text-align:left;margin-bottom:12px;cursor:pointer" data-a="aller" data-v="compta"><span class="petit doux">Argent dans la caisse</span><div class="cpt-gros n" style="font-size:1.6rem">' + M(caisseMaintenant()) + '</div>' +
    '<span class="petit ' + (auj ? 'doux' : '') + '">' + (auj ? 'Point de caisse fait aujourd’hui' : 'Pensez au point de caisse ce soir') + '</span></button>';
  return b + html;
};
}

/* ======================= Étape 2 : écritures comptables (SYSCOHADA révisé) =======================
   Les écritures ne sont pas stockées : elles sont DÉDUITES des opérations (ventes, achats, règlements, dépenses, retours,
   payé non livré, opérations de caisse). Une opération = ses écritures, jamais deux fois. Une annulation garde l'écriture
   d'origine et ajoute une écriture inverse (extourne) le jour de l'annulation. Seules les opérations diverses (OD) sont saisies.
   Numéros de comptes : plan SYSCOHADA révisé, à faire valider par un comptable ; tous modifiables dans Comptes › Plan. */
{
const E = 'Espèces', J = 864e5;
const PLAN_BASE = {
  caisse: ['571', 'Caisse'], om: ['5521', 'Orange Money'], mtn: ['5522', 'MTN Mobile Money'], moov: ['5523', 'Moov Money'], wave: ['5524', 'Wave'],
  banque: ['521', 'Banque'], autremm: ['5528', 'Autre monnaie électronique'], coffre: ['5711', 'Coffre'],
  clients: ['411', 'Clients'], fournisseurs: ['401', 'Fournisseurs'], avances: ['4191', 'Clients, avances et acomptes reçus'],
  stock: ['311', 'Marchandises'], achats: ['601', 'Achats de marchandises'], varstock: ['6031', 'Variation des stocks de marchandises'],
  ventes: ['701', 'Ventes de marchandises'], virements: ['585', 'Virements de fonds'], frais: ['631', 'Frais bancaires et Mobile Money'],
  exploitant: ['104', 'Compte de l’exploitant'], chdiv: ['658', 'Charges diverses'], prodiv: ['758', 'Produits divers']
};
const CAT_BASE = { 'Loyer': ['6222', 'Locations de bâtiments'], 'Électricité': ['6052', 'Électricité'], 'Eau': ['6051', 'Eau'], 'Transport': ['618', 'Autres frais de transport'],
  'Carburant': ['605', 'Autres achats (carburant)'], 'Salaires': ['661', 'Rémunérations du personnel'], 'Communication': ['628', 'Frais de télécommunications'],
  'Entretien': ['624', 'Entretien, réparations'], 'Réparation': ['624', 'Entretien, réparations'], 'Frais Mobile Money': ['631', 'Frais bancaires et Mobile Money'],
  'Fournitures': ['6055', 'Fournitures de bureau'], 'Impôts et taxes': ['64', 'Impôts et taxes'], 'Autres dépenses': ['658', 'Charges diverses'],
  'Électricité et eau': ['605', 'Eau et électricité'], 'Téléphone et Internet': ['628', 'Frais de télécommunications'], 'Divers': ['658', 'Charges diverses'] };
const confC = () => C.compta() || {};
C.plan = () => Object.assign({}, PLAN_BASE, confC().plan || {});
C.compteCat = cat => (confC().planCats || {})[cat] || CAT_BASE[cat] || PLAN_BASE.chdiv;
const MODE_CLE = { 'Espèces': 'caisse', 'Orange Money': 'om', 'MTN MoMo': 'mtn', 'Moov Money': 'moov', 'Wave': 'wave', 'Carte ou virement': 'banque', 'Chèque': 'banque', 'Banque': 'banque', 'Coffre': 'coffre' };
C.compteMode = m => C.plan()[MODE_CLE[m || E] || 'autremm'];
C.libCompte = n => { // libellé d'un numéro, à partir du plan et des catégories
  const P = C.plan(); for (const k in P) if (P[k][0] === n) return P[k][1];
  for (const c in CAT_BASE) { const x = C.compteCat(c); if (x[0] === n) return x[1]; }
  const od = (confC().comptesOD || {})[n]; return od || '';
};
const nomT = id => (C.tiers(id) || {}).nom || '';

/* une écriture : { date, j (journal), piece, lib, L: [[compte, débit, crédit]], src, id } */
function ecr(out, date, j, piece, lib, L, src, id) {
  L = L.filter(x => Math.round(x[1]) || Math.round(x[2])).map(x => [x[0], Math.round(x[1] || 0), Math.round(x[2] || 0)]);
  if (L.length) out.push({ date, j, piece, lib, L, src, id });
}
const inverse = L => L.map(x => [x[0], x[2], x[1]]);
function avecExtourne(out, o, date, j, piece, lib, L, src) {
  ecr(out, date, j, piece, lib, L, src, o.id);
  if (o.annule && o.annuleLe) ecr(out, o.annuleLe, j, piece, 'Annulation : ' + lib, inverse(L), src, o.id);
}
C.ecrituresToutes = function () { // toutes les écritures depuis la mise en route du suivi, triées par date
  const c = confC(); if (!c.depart) return [];
  const P = C.plan(), T = m => C.compteMode(m)[0], out = [], d0 = c.depart, db = C.db;
  db.ventes.forEach(v => { if (v.date < d0) return;
    const enc = v.paye - (v.avance || 0) - (v.avanceCompte || 0), cli = v.clientId ? ' · ' + nomT(v.clientId) : '';
    avecExtourne(out, v, v.date, 'VT', v.num, 'Vente' + cli, [[T(v.mode), enc, 0], [P.avances[0], v.avance || 0, 0], [P.clients[0], v.total - v.paye + (v.avanceCompte || 0), 0], [P.ventes[0], 0, v.total]], 'vente'); });
  C.listeRetours().forEach(r => { if (r.date < d0) return;
    avecExtourne(out, r, r.date, 'VT', r.num, 'Retour de marchandise' + (r.clientId ? ' · ' + nomT(r.clientId) : ''), [[P.ventes[0], r.total, 0], [r.mode === 'espece' ? T(E) : P.clients[0], 0, r.total]], 'retour'); });
  db.achats.forEach(a => { if (a.date < d0) return;
    avecExtourne(out, a, a.date, 'AC', a.num, 'Achat · ' + nomT(a.fournisseurId) + (a.ref ? ' · ' + a.ref : ''), [[P.achats[0], a.total, 0], [T(a.mode), 0, a.paye], [P.fournisseurs[0], 0, a.total - a.paye]], 'achat'); });
  db.reglements.forEach(r => { if (r.date < d0) return;
    if (r.type === 'client') ecr(out, r.date, 'TR', r.num, 'Règlement de ' + nomT(r.tiersId), [[T(r.mode), r.montant, 0], [P.clients[0], 0, r.montant]], 'reglement', r.id);
    else ecr(out, r.date, 'TR', r.num, 'Paiement à ' + nomT(r.tiersId), [[P.fournisseurs[0], r.montant, 0], [T(r.mode), 0, r.montant]], 'reglement', r.id); });
  db.depenses.forEach(d => { if (d.date < d0) return;
    const cc = d.incorpore ? P.achats[0] : C.compteCat(d.categorie)[0], lib = 'Dépense : ' + d.libelle + (d.beneficiaire ? ' · ' + d.beneficiaire : '');
    if (d.paye === false || d.payeLe) {
      avecExtourne(out, d, d.date, 'OD', 'DEP', lib, [[cc, d.montant, 0], [P.fournisseurs[0], 0, d.montant]], 'depense');
      if (d.payeLe) avecExtourne(out, d, d.payeLe, 'TR', 'DEP', 'Paiement : ' + d.libelle, [[P.fournisseurs[0], d.montant, 0], [T(d.mode), 0, d.montant]], 'depense');
    } else avecExtourne(out, d, d.date, 'TR', 'DEP', lib, [[cc, d.montant, 0], [T(d.mode), 0, d.montant]], 'depense'); });
  C.listeCommandes().forEach(k => {
    if (k.date >= d0) ecr(out, k.date, 'TR', k.num, 'Payé non livré · ' + nomT(k.clientId), [[T(k.mode), k.paye, 0], [P.avances[0], 0, k.paye]], 'commande', k.id);
    (k.rendus || []).forEach(x => { if (x.date >= d0) ecr(out, x.date, 'TR', k.num, 'Avance rendue · ' + nomT(k.clientId), [[P.avances[0], x.montant, 0], [T(E), 0, x.montant]], 'commande', k.id); });
    const da = k.livreLe || k.annuleLe;
    if (k.avance > 0 && da >= d0) ecr(out, da, 'OD', k.num, 'Reste gardé en avance au compte du client · ' + nomT(k.clientId), [[P.avances[0], k.avance, 0], [P.clients[0], 0, k.avance]], 'commande', k.id); });
  C.listeTresor().forEach(x => { if (x.date < d0 || x.type === 'cloture') return;
    let L = [], lib = '';
    if (x.type === 'transfert') { lib = 'Dépôt ' + x.mode + ' → ' + x.vers; L = [[P.virements[0], x.montant, 0], [T(x.mode), 0, x.montant], [T(x.vers), x.montant, 0], [P.virements[0], 0, x.montant]]; if (x.frais) L.push([P.frais[0], x.frais, 0], [T(x.mode), 0, x.frais]); }
    else if (x.type === 'frais') { lib = 'Frais'; L = [[P.frais[0], x.montant, 0], [T(x.mode), 0, x.montant]]; }
    else if (x.type === 'apport') { lib = 'Apport du propriétaire'; L = [[T(x.mode), x.montant, 0], [P.exploitant[0], 0, x.montant]]; }
    else if (x.type === 'retrait') { lib = 'Retrait du propriétaire'; L = [[P.exploitant[0], x.montant, 0], [T(x.mode), 0, x.montant]]; }
    else if (x.type === 'entree') { lib = 'Entrée'; L = [[T(x.mode), x.montant, 0], [P.prodiv[0], 0, x.montant]]; }
    else if (x.type === 'sortie') { lib = 'Sortie'; L = [[P.chdiv[0], x.montant, 0], [T(x.mode), 0, x.montant]]; }
    else if (x.type === 'point') { lib = 'Écart constaté au point de caisse'; x.lignes.forEach(l => { const e = l.reel - l.theo; if (e < 0) L.push([P.chdiv[0], -e, 0], [T(l.mode), 0, -e]); else if (e > 0) L.push([T(l.mode), e, 0], [P.prodiv[0], 0, e]); }); }
    else if (x.type === 'od') { lib = 'Opération diverse'; L = x.L; }
    if (x.libelle) lib += ' : ' + x.libelle;
    avecExtourne(out, x, x.date, x.type === 'od' ? 'OD' : 'TR', x.type === 'od' ? 'OD' : x.type === 'point' ? 'PT' : 'CA', lib, L, 'tresor'); });
  return out.sort((a, b) => a.date - b.date);
};

/* stock à une date : quantités reconstituées à partir des mouvements, valorisées au coût moyen actuel */
C.valeurStockA = function (t) {
  const q = {}; C.db.articles.forEach(a => { if (a.actif !== false) q[a.id] = C.qteTot(a.id); });
  C.db.mouvements.forEach(m => { if (m.date > t && q[m.articleId] != null) q[m.articleId] -= m.qte; });
  let v = 0; C.db.articles.forEach(a => { if (q[a.id] > 0) v += q[a.id] * (a.pa || 0); }); return Math.round(v);
};
/* soldes des clients et des fournisseurs à une date (pour l'ouverture) */
function soldesTiersA(t) {
  const s = {}, d = C.db;
  d.tiers.forEach(x => { let v = 0; (x.dettes || []).forEach(y => { if ((y.date || 0) <= t) v += y.montant; }); s[x.id] = v; });
  d.ventes.forEach(v => { if (!v.annule && v.clientId && v.date <= t && s[v.clientId] != null) s[v.clientId] += v.total - v.paye + (v.avanceCompte || 0); });
  C.listeCommandes().forEach(k => { const da = k.livreLe || k.annuleLe; if (k.avance > 0 && da <= t && s[k.clientId] != null) s[k.clientId] -= k.avance; });
  d.achats.forEach(a => { if (!a.annule && a.date <= t && s[a.fournisseurId] != null) s[a.fournisseurId] += a.total - a.paye; });
  C.listeRetours().forEach(r => { if (!r.annule && r.mode === 'avoir' && r.clientId && r.date <= t && s[r.clientId] != null) s[r.clientId] -= r.total; });
  d.reglements.forEach(r => { if (r.date <= t && s[r.tiersId] != null) s[r.tiersId] -= r.montant; });
  return s;
}
/* écriture d'ouverture : ce qui existait au départ du suivi, en face du compte de l'exploitant */
C.ecritureOuverture = function () {
  const c = confC(); if (!c.depart) return null;
  const P = C.plan(), t = c.depart - 1, s = soldesTiersA(t), L = [];
  for (const m in (c.ouverture || {})) if (c.ouverture[m]) L.push([C.compteMode(m)[0], c.ouverture[m], 0]);
  const vs = C.valeurStockA(t); if (vs) L.push([P.stock[0], vs, 0]);
  let cl = 0, fo = 0; C.db.tiers.forEach(x => { const v = s[x.id] || 0; if (x.type === 'client') cl += v; else fo += v; });
  if (cl > 0) L.push([P.clients[0], cl, 0]); else if (cl < 0) L.push([P.clients[0], 0, -cl]);
  if (fo > 0) L.push([P.fournisseurs[0], 0, fo]); else if (fo < 0) L.push([P.fournisseurs[0], -fo, 0]);
  const pnl = C.listeCommandes().reduce((x, k) => x + (k.date <= t ? Math.max(0, k.paye - (k.rendus || []).filter(r => r.date <= t).reduce((y, r) => y + r.montant, 0) - ((k.livreLe || k.annuleLe || Infinity) <= t ? k.paye : 0)) : 0), 0);
  if (pnl) L.push([P.avances[0], 0, pnl]);
  const dd = L.reduce((x, l) => x + l[1] - l[2], 0); if (dd) L.push([P.exploitant[0], dd < 0 ? -dd : 0, dd > 0 ? dd : 0]);
  const o = []; ecr(o, c.depart, 'AN', 'AN', 'Ouverture du suivi', L, 'ouverture', 'ouverture'); return o[0] || null;
};
/* écritures de la période [de, a] ; avec ouverture et variation de stock calculée à la fin de la période */
C.ecritures = function (de, a, opt) {
  const c = confC(); if (!c.depart) return [];
  const P = C.plan(), deb = Math.max(de, c.depart), out = C.ecrituresToutes().filter(e => e.date >= deb && e.date <= a);
  if (de <= c.depart && (!opt || opt.ouverture !== false)) { const o = C.ecritureOuverture(); if (o) out.unshift(o); }
  const v0 = C.valeurStockA(deb - 1 < c.depart ? c.depart - 1 : deb - 1), v1 = C.valeurStockA(Math.min(a, Date.now())), dv = v1 - v0;
  if (dv) ecr(out, Math.min(a, Date.now()), 'OD', 'INV', 'Variation de stock (stock valorisé au coût moyen)', dv > 0 ? [[P.stock[0], dv, 0], [P.varstock[0], 0, dv]] : [[P.varstock[0], -dv, 0], [P.stock[0], 0, -dv]], 'stock', 'inv');
  return out;
};
C.balance = function (a) { // soldes de tous les comptes depuis le départ jusqu'à a
  const c = confC(), b = {};
  C.ecritures(c.depart || 0, a).forEach(e => e.L.forEach(l => { const x = b[l[0]] || (b[l[0]] = { c: l[0], d: 0, k: 0 }); x.d += l[1]; x.k += l[2]; }));
  return Object.values(b).sort((x, y) => x.c < y.c ? -1 : 1);
};
C.verifierEquilibre = L => L.every(e => e.L.reduce((s, l) => s + l[1] - l[2], 0) === 0);

/* opérations diverses (saisie libre, équilibrée) */
const opBase = C.opTresor, errM = m => { const e = new Error(m); e.metier = true; return e; };
C.opTresor = function (o) {
  if (o.type !== 'od') return opBase(o);
  C.touche();
  const L = (o.L || []).filter(l => l[0] && (l[1] > 0 || l[2] > 0)).map(l => [String(l[0]).trim(), Math.round(l[1] || 0), Math.round(l[2] || 0)]);
  if (L.length < 2) throw errM('Une opération diverse demande au moins deux lignes.');
  if (L.reduce((s, l) => s + l[1] - l[2], 0) !== 0) throw errM('Le total des débits doit être égal au total des crédits.');
  if (!String(o.libelle || '').trim()) throw errM('Indiquez le libellé de l’opération.');
  const x = { id: C.uid(), type: 'od', date: o.date || Date.now(), userId: o.userId, libelle: String(o.libelle).trim(), L };
  C.listeTresor().push(x); return x;
};

/* ---------- écrans ---------- */
const JNX = { VT: 'Ventes', AC: 'Achats', TR: 'Trésorerie', OD: 'Opérations diverses', AN: 'Ouverture' };
const ligneCpt = (n, d, k) => '<div style="display:grid;grid-template-columns:minmax(0,1fr) 90px 90px;gap:6px;font-size:.85rem;padding:2px 0"><span>' + esc(n) + ' <span class="doux">' + esc(C.libCompte(n)) + '</span></span><span class="n" style="text-align:right">' + (d ? F(d) : '') + '</span><span class="n" style="text-align:right">' + (k ? F(k) : '') + '</span></div>';
function vueEcritures() {
  const f = S.f; f.cj = f.cj || 'tous';
  const [de, a] = bornesC2(), L = C.ecritures(de, a).filter(e => f.cj === 'tous' || e.j === f.cj).reverse();
  const td = L.reduce((s, e) => s + e.L.reduce((x, l) => x + l[1], 0), 0), tk = L.reduce((s, e) => s + e.L.reduce((x, l) => x + l[2], 0), 0), ok = C.verifierEquilibre(L);
  let h = '<div class="puces">' + [['tous', 'Journal général'], ['VT', 'Ventes'], ['AC', 'Achats'], ['TR', 'Trésorerie'], ['OD', 'Opérations diverses']].map(x => '<button class="puce' + (f.cj === x[0] ? ' on' : '') + '" data-a="onglet" data-c="cj" data-k="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' + barreC2();
  h += '<p class="info ' + (ok && td === tk ? 'mo' : 'cr') + '" style="display:block;margin-bottom:10px">' + L.length + ' écriture' + (L.length > 1 ? 's' : '') + ' · total débit ' + M(td) + ' · total crédit ' + M(tk) + (ok && td === tk ? ' · équilibré ✓' : ' · déséquilibre à vérifier') + '</p>' +
    '<div class="rangee" style="margin-bottom:10px"><button class="btn f" data-a="cOD">' + ic('ajout') + 'Opération diverse</button><button class="btn f" data-a="cImprimer">Imprimer</button></div>';
  if (!L.length) return h + '<div class="carte">' + vide('Aucune écriture sur cette période', '') + '</div>';
  return h + L.slice(0, 400).map(e => '<div class="carte" style="margin-bottom:8px;padding:10px 12px"><div style="display:flex;justify-content:space-between;gap:8px;font-size:.8rem" class="doux"><span>' + dh(e.date) + ' · ' + esc(JNX[e.j] || e.j) + ' · ' + esc(e.piece) + '</span></div><b style="display:block;margin:2px 0 6px;font-size:.92rem">' + esc(e.lib) + '</b>' +
    '<div style="display:grid;grid-template-columns:minmax(0,1fr) 90px 90px;gap:6px;font-size:.72rem" class="doux"><span>Compte</span><span style="text-align:right">Débit</span><span style="text-align:right">Crédit</span></div>' + e.L.map(l => ligneCpt(l[0], l[1], l[2])).join('') + '</div>').join('') +
    (L.length > 400 ? '<p class="petit doux">Les 400 plus récentes sont affichées : réduisez la période pour voir les autres.</p>' : '');
}
function vueComptes() {
  const f = S.f; f.cc = f.cc || 'balance';
  let h = '<div class="puces">' + [['balance', 'Balance'], ['grandlivre', 'Grand livre'], ['bilan', 'Bilan'], ['plan', 'Plan comptable']].map(x => '<button class="puce' + (f.cc === x[0] ? ' on' : '') + '" data-a="onglet" data-c="cc" data-k="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>';
  if (f.cc === 'plan') return h + vuePlan();
  const [de, a] = bornesC2();
  if (f.cc === 'grandlivre') return h + barreC2() + vueGrandLivre(de, a);
  if (f.cc === 'bilan') return h + barreC2() + vueBilan(a);
  const B = C.balance(a); let td = 0, tk = 0, sd = 0, sk = 0;
  const rows = B.map(x => { td += x.d; tk += x.k; const s = x.d - x.k; if (s > 0) sd += s; else sk -= s;
    return '<button class="ligne" data-a="cGL" data-c="' + esc(x.c) + '"><div class="f"><b>' + esc(x.c) + ' ' + esc(C.libCompte(x.c)) + '</b><span>débit ' + F(x.d) + ' · crédit ' + F(x.k) + '</span></div><div class="d"><b class="n">' + F(Math.abs(s)) + '</b><span>' + (s > 0 ? 'solde débiteur' : s < 0 ? 'solde créditeur' : 'soldé') + '</span></div></button>'; }).join('');
  return h + barreC2() + '<p class="petit doux" style="margin-bottom:8px">Balance générale au ' + dj(a) + ', depuis le départ du suivi (' + dj(confC().depart) + '). Touchez un compte pour son grand livre.</p>' +
    '<div class="carte compte" style="margin-bottom:10px">' + cl('Total des débits', M(td)) + cl('Total des crédits', M(tk)) + cl('Soldes débiteurs / créditeurs', M(sd) + ' / ' + M(sk), 'tot') +
    '<p class="info ' + (td === tk && sd === sk ? 'mo' : 'cr') + '" style="display:block;margin-top:8px">' + (td === tk && sd === sk ? 'La balance est équilibrée ✓' : 'Déséquilibre : à signaler') + '</p></div><div class="liste">' + rows + '</div>';
}
A.cGL = d => { S.f.cc = 'grandlivre'; S.f.cgl = d.c; rendre(); };
function vueGrandLivre(de, a) {
  const B = C.balance(a), comptes = B.map(x => x.c), f = S.f; if (comptes.indexOf(f.cgl) < 0) f.cgl = comptes[0];
  if (!f.cgl) return '<div class="carte">' + vide('Aucun compte mouvementé', '') + '</div>';
  const c = confC(), avant = de > c.depart ? C.ecritures(c.depart, de - 1) : [], ouv = avant.reduce((s, e) => s + e.L.filter(l => l[0] === f.cgl).reduce((x, l) => x + l[1] - l[2], 0), 0);
  let s = ouv, td = 0, tk = 0;
  const L = []; C.ecritures(de, a).forEach(e => e.L.forEach(l => { if (l[0] === f.cgl) { s += l[1] - l[2]; td += l[1]; tk += l[2]; L.push({ e, d: l[1], k: l[2], s }); } }));
  return '<label class="ch"><span>Compte</span><select data-ch="cCompte">' + comptes.map(x => '<option value="' + esc(x) + '"' + (x === f.cgl ? ' selected' : '') + '>' + esc(x + ' ' + C.libCompte(x)) + '</option>').join('') + '</select></label>' +
    '<div class="carte compte" style="margin-bottom:10px">' + cl('Solde au début de la période', M(ouv)) + cl('Mouvements débit / crédit', M(td) + ' / ' + M(tk)) + cl('Solde à la fin', M(s) + (s > 0 ? ' (débiteur)' : s < 0 ? ' (créditeur)' : ''), 'tot') + '</div>' +
    '<div class="liste">' + L.reverse().slice(0, 400).map(x => '<div class="ligne"><div class="f"><b style="font-weight:600">' + esc(x.e.lib) + '</b><span>' + dh(x.e.date) + ' · ' + esc(x.e.piece) + ' · solde ' + F(x.s) + '</span></div><div class="d"><b class="n ' + (x.d ? 'vert' : 'rouge') + '">' + (x.d ? 'D ' + F(x.d) : 'C ' + F(x.k)) + '</b></div></div>').join('') + '</div>';
}
CH.cCompte = v => { S.f.cgl = v; rendre(); };
function vueBilan(a) {
  const B = C.balance(a), cls = c => c[0];
  let act = [], pas = [], res = 0;
  B.forEach(x => { const s = x.d - x.k, k = cls(x.c);
    if (k === '6' || k === '7') { res -= s; return; }
    if (s > 0) act.push([x.c, s]); else if (s < 0) pas.push([x.c, -s]); });
  const ta = act.reduce((s, x) => s + x[1], 0), tp = pas.reduce((s, x) => s + x[1], 0) + res;
  const bloc = (t, L, extra) => '<div class="carte compte"><h2>' + t + '</h2>' + L.map(x => cl(esc(x[0] + ' ' + C.libCompte(x[0])), M(x[1]))).join('') + (extra || '') + '</div>';
  return '<div class="deux">' + bloc('Actif (ce que la boutique possède)', act) + bloc('Passif (d’où vient l’argent)', pas, cl('Résultat depuis le départ', '<b class="' + (res < 0 ? 'rouge' : 'vert') + '">' + M(res) + '</b>')) + '</div>' +
    '<div class="carte compte" style="margin-top:10px">' + cl('Total actif', M(ta)) + cl('Total passif', M(tp), 'tot') + '<p class="info ' + (ta === tp ? 'mo' : 'cr') + '" style="display:block;margin-top:8px">' + (ta === tp ? 'Actif = passif ✓' : 'Écart à vérifier') + '</p></div>' +
    '<p class="petit doux" style="margin-top:10px">Bilan de gestion simplifié, établi à partir des opérations saisies dans SAS STOCK. Pour un usage officiel, faites-le valider par un comptable.</p>';
}
function vuePlan() {
  const P = C.plan(), lp = { caisse: 'Caisse (espèces)', om: 'Orange Money', mtn: 'MTN Mobile Money', moov: 'Moov Money', wave: 'Wave', banque: 'Banque, carte, chèque', autremm: 'Autre Mobile Money', coffre: 'Coffre',
    clients: 'Clients', fournisseurs: 'Fournisseurs', avances: 'Avances des clients, payé non livré', stock: 'Stock de marchandises', achats: 'Achats de marchandises', varstock: 'Variation de stock',
    ventes: 'Ventes', virements: 'Dépôts entre caisse et comptes', frais: 'Frais de transfert', exploitant: 'Apports et retraits du patron', chdiv: 'Manques, autres sorties', prodiv: 'Surplus, autres entrées' };
  return '<p class="petit doux" style="margin-bottom:8px">Numéros du plan SYSCOHADA révisé proposés par SAS STOCK. Faites-les vérifier par votre comptable ; touchez une ligne pour la modifier.</p>' +
    '<div class="bloc"><h2>Comptes utilisés automatiquement</h2><div class="liste">' + Object.keys(lp).map(k => '<button class="ligne" data-a="cPlan" data-k="' + k + '"><div class="f"><b>' + esc(P[k][0] + ' ' + P[k][1]) + '</b><span>' + esc(lp[k]) + '</span></div></button>').join('') + '</div></div>' +
    '<div class="bloc" style="margin-top:12px"><h2>Catégories de dépenses</h2><div class="liste">' + (C.compta().cats || []).map(c => { const x = C.compteCat(c); return '<button class="ligne" data-a="cPlanCat" data-c="' + esc(c) + '"><div class="f"><b>' + esc(c) + '</b><span>' + esc(x[0] + ' ' + x[1]) + '</span></div></button>'; }).join('') + '</div></div>';
}
const majConfC = (fn, quoi) => { const c = Object.assign({}, C.compta()); fn(c); if (quoi) c.journal = (c.journal || []).concat([{ date: Date.now(), userId: S.user && S.user.id, quoi }]).slice(-300); C.db.meta.opt.compta = c; C.touche(); sauver(); };
A.cPlan = d => { const x = C.plan()[d.k]; formulaire('Compte', [{ n: 'num', l: 'Numéro', v: x[0], req: 1 }, { n: 'lib', l: 'Libellé', v: x[1], req: 1 }], v => { majConfC(c => { c.plan = Object.assign({}, c.plan || {}, { [d.k]: [v.num.trim(), v.lib.trim()] }); }, 'Plan comptable : ' + x[0] + ' devient ' + v.num.trim() + ' ' + v.lib.trim()); toast('Compte modifié'); rendre(); }, { ok: 'Enregistrer' }); };
A.cPlanCat = d => { const x = C.compteCat(d.c); formulaire('Compte de « ' + d.c + ' »', [{ n: 'num', l: 'Numéro', v: x[0], req: 1 }, { n: 'lib', l: 'Libellé', v: x[1], req: 1 }], v => { majConfC(c => { c.planCats = Object.assign({}, c.planCats || {}, { [d.c]: [v.num.trim(), v.lib.trim()] }); }, 'Plan comptable : « ' + d.c + ' » passe au compte ' + v.num.trim()); toast('Compte modifié'); rendre(); }, { ok: 'Enregistrer' }); };
A.cOD = () => {
  const P = C.plan(), opts = Object.keys(P).map(k => P[k]).concat((C.compta().cats || []).map(c => C.compteCat(c)));
  const vus = new Set(), O = opts.filter(x => !vus.has(x[0]) && vus.add(x[0])).sort((a, b) => a[0] < b[0] ? -1 : 1);
  const sel = n => '<select name="c' + n + '"><option value="">Compte…</option>' + O.map(x => '<option value="' + esc(x[0]) + '">' + esc(x[0] + ' ' + x[1]) + '</option>').join('') + '</select>';
  ouvrir('Opération diverse', '<form data-form="cOD"><label class="ch"><span>Libellé</span><input name="lib" required placeholder="Ex. Achat d’une étagère payée par le patron"></label><label class="ch"><span>Date</span><input type="date" name="date" value="' + jourISO(Date.now()) + '" max="' + jourISO(Date.now()) + '"></label>' +
    [1, 2, 3, 4].map(n => '<div style="display:grid;grid-template-columns:minmax(0,1fr) 90px 90px;gap:6px;margin-bottom:6px">' + sel(n) + '<input name="d' + n + '" inputmode="numeric" placeholder="Débit"><input name="k' + n + '" inputmode="numeric" placeholder="Crédit"></div>').join('') +
    '<label class="ch"><span>Autre numéro de compte (facultatif, remplace la ligne 4)</span><input name="libre" placeholder="Ex. 2441"></label>' +
    '<p class="petit doux" style="margin:4px 0 10px">Le total des débits doit être égal au total des crédits. Une OD ne change pas la caisse du tableau de bord.</p><button class="btn p large">Enregistrer l’écriture</button></form>');
};
FORMS.cOD = (v) => {
  const L = [1, 2, 3, 4].map(n => [n === 4 && v.libre.trim() ? v.libre.trim() : v['c' + n], num(v['d' + n]) || 0, num(v['k' + n]) || 0]);
  const dt = v.date && v.date !== jourISO(Date.now()) ? new Date(v.date + 'T12:00:00').getTime() : Date.now();
  if (agir(() => C.opTresor({ type: 'od', libelle: v.lib, date: dt, L, userId: S.user.id }))) { fermer(); toast('Écriture enregistrée'); rendre(); }
};
/* périodes : on reprend celles du module */
const bornesC2 = () => { const p = S.cper || { k: '30j' }, n = new Date(), d0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime(), fin = d0 + J - 1;
  const pd = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null; };
  if (p.k === 'semaine') return [d0 - ((n.getDay() + 6) % 7) * J, fin]; if (p.k === '30j') return [d0 - 29 * J, fin];
  if (p.k === 'mois') return [new Date(n.getFullYear(), n.getMonth(), 1).getTime(), fin]; if (p.k === 'trimestre') return [new Date(n.getFullYear(), Math.floor(n.getMonth() / 3) * 3, 1).getTime(), fin];
  if (p.k === 'annee') return [new Date(n.getFullYear(), 0, 1).getTime(), fin]; if (p.k === 'perso') { const x = pd(p.de), y = pd(p.a); return [x == null ? d0 : x, y == null ? fin : y + J - 1]; }
  return [d0, fin]; };
const barreC2 = () => { const L = [['jour', 'Aujourd’hui'], ['semaine', 'Cette semaine'], ['30j', '30 derniers jours'], ['mois', 'Ce mois'], ['trimestre', 'Ce trimestre'], ['annee', 'Cette année'], ['perso', 'Dates…']], k = (S.cper || { k: '30j' }).k;
  return '<div class="puces">' + L.map(x => '<button class="puce' + (k === x[0] ? ' on' : '') + '" data-a="cPer" data-k="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
    (k === 'perso' ? '<div class="rangee" style="margin-bottom:10px"><label class="f"><span class="petit doux">Du</span><input type="date" data-ch="cDe" value="' + esc((S.cper || {}).de || '') + '"></label><label class="f"><span class="petit doux">Au</span><input type="date" data-ch="cA" value="' + esc((S.cper || {}).a || '') + '"></label></div>' : ''); };
/* deux onglets de plus dans la Comptabilité */
const V_comptaE1 = V.compta;
V.compta = function () {
  const f = S.f;
  if (!C.compta() || !C.comptaDroit() || (f.ctab !== 'ecritures' && f.ctab !== 'comptes')) return V_comptaE1().replace('data-k="resultat">Résultat</button></div>', 'data-k="resultat">Résultat</button><button class="puce" data-a="onglet" data-c="ctab" data-k="ecritures">Écritures</button><button class="puce" data-a="onglet" data-c="ctab" data-k="comptes">Comptes</button></div>');
  const keep = f.ctab; f.ctab = 'resultat'; let h = V_comptaE1(); f.ctab = keep;
  h = h.slice(0, h.indexOf('</div>', h.indexOf('class="puces"')) + 6).replace('class="puce on" data-a="onglet" data-c="ctab" data-k="resultat"', 'class="puce" data-a="onglet" data-c="ctab" data-k="resultat"')
    .replace('data-k="resultat">Résultat</button></div>', 'data-k="resultat">Résultat</button><button class="puce' + (keep === 'ecritures' ? ' on' : '') + '" data-a="onglet" data-c="ctab" data-k="ecritures">Écritures</button><button class="puce' + (keep === 'comptes' ? ' on' : '') + '" data-a="onglet" data-c="ctab" data-k="comptes">Comptes</button></div>');
  return h + (keep === 'ecritures' ? vueEcritures() : vueComptes());
};
}

/* ======================= Étape 3 : clôtures, verrouillage, historique, exports, droits ======================= */
{
const E = 'Espèces', J = 864e5;
const errM = m => { const e = new Error(m); e.metier = true; return e; };
const nomU = id => (C.user(id) || {}).nom || '—';
const nomT = id => (C.tiers(id) || {}).nom || '';
const MOIS = t => new Date(t).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

/* ---------- clôtures et verrouillage ---------- */
C.clotures = () => C.listeTresor().filter(x => x.type === 'cloture' && !x.annule);
C.verrou = t => C.clotures().find(k => t >= k.de && t <= k.a) || null;
const garde = (t, quoi) => { const k = C.verrou(t); if (k) throw errM('Période clôturée (' + k.libelle + ') : ' + quoi + ' impossible. Le gérant peut rouvrir la période ; sinon, passez une correction datée d’aujourd’hui.'); };
const enveloppe = (nom, date, quoi) => { const base = C[nom]; C[nom] = function () { garde(date.apply(null, arguments), quoi); return base.apply(this, arguments); }; };
const trouve = (L, id) => L.find(x => x.id === id) || {};
enveloppe('creerVente', o => o.date || Date.now(), 'enregistrer une vente à cette date');
enveloppe('annulerVente', id => trouve(C.db.ventes, id).date, 'annuler ou corriger cette vente');
enveloppe('creerAchat', o => o.date || Date.now(), 'enregistrer un achat à cette date');
enveloppe('annulerAchat', id => trouve(C.db.achats, id).date, 'annuler cet achat');
enveloppe('depenser', o => o.date || Date.now(), 'noter une dépense à cette date');
enveloppe('annulerDepense', id => trouve(C.db.depenses, id).date, 'annuler cette dépense');
enveloppe('payerDepense', (id, o) => (o && o.date) || Date.now(), 'payer à cette date');
enveloppe('annulerRetour', id => trouve(C.listeRetours(), id).date, 'annuler ce retour');
enveloppe('opTresor', o => o.date || Date.now(), 'enregistrer une opération à cette date');
{ const base = C.annulerOpTresor; C.annulerOpTresor = function (id, u) { const x = trouve(C.listeTresor(), id); if (x.type !== 'cloture') garde(x.date, 'annuler cette opération'); return base.apply(this, arguments); }; }

function resumePeriode(de, a) {
  const R = C.rapport(de, a), L = C.ecritures(de, a, { ouverture: false }), s = C.soldesTresor(a) || {};
  let res = 0; L.forEach(e => e.L.forEach(l => { if ('67'.includes(l[0][0])) res -= l[1] - l[2]; }));
  let ecarts = 0; const jp = new Set(), jv = new Set();
  C.listeTresor().forEach(x => { if (!x.annule && x.type === 'point' && x.date >= de && x.date <= a) { jp.add(new Date(x.date).toDateString()); x.lignes.forEach(l => { if (l.mode === E) ecarts += l.reel - l.theo; }); } });
  C.db.ventes.forEach(v => { if (!v.annule && v.date >= de && v.date <= a) jv.add(new Date(v.date).toDateString()); });
  return { ventes: R.caNet, encaisse: R.entrees, sorties: R.sorties, benefice: R.benefice, resultat: res, caisseFin: Math.round(s[E] || 0), equilibre: C.verifierEquilibre(L), nbEcritures: L.length, ecarts, joursSansPoint: [...jv].filter(j => !jp.has(j)).length };
}
C.cloturer = function (periode, de, a, userId) {
  C.touche();
  if (periode !== 'mois' && periode !== 'annee') throw errM('Période inconnue.');
  if (a >= new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).getTime()) throw errM('On ne clôture qu’une période terminée.');
  if (C.clotures().some(k => k.periode === periode && k.de === de)) throw errM('Cette période est déjà clôturée.');
  const r = resumePeriode(de, a);
  if (!r.equilibre) throw errM('Les écritures ne sont pas équilibrées : clôture impossible, signalez-le.');
  const x = { id: C.uid(), type: 'cloture', periode, de, a, libelle: periode === 'mois' ? MOIS(de) : 'année ' + new Date(de).getFullYear(), date: Date.now(), userId, resume: r };
  C.listeTresor().push(x); return x;
};
C.rouvrir = function (id, userId, motif) {
  C.touche();
  const x = trouve(C.listeTresor(), id);
  if (x.type !== 'cloture' || x.annule) throw errM('Clôture introuvable.');
  if (!String(motif || '').trim()) throw errM('Indiquez pourquoi la période est rouverte.');
  x.annule = true; x.annuleLe = Date.now(); x.annulePar = userId; x.motif = String(motif).trim(); return x;
};

/* ---------- historique des actions (déduit des opérations, rien n'est effacé) ---------- */
C.historique = function () {
  const H = [], h = (date, userId, action, quoi) => { if (date) H.push({ date, userId, action, quoi }); }, db = C.db;
  db.ventes.forEach(v => { h(v.saisieLe || v.date, v.userId, v.remplace ? 'Correction' : 'Création', 'Vente ' + v.num + ' · ' + M(v.total) + (v.remplace ? ' (remplace ' + (C.par(db.ventes, v.remplace) || {}).num + ')' : '') + (v.saisieLe ? ' · datée du ' + dj(v.date) : '')); if (v.annule) h(v.annuleLe, v.annulePar, 'Annulation', 'Vente ' + v.num); });
  db.achats.forEach(a => { h(a.date, a.userId, 'Création', 'Achat ' + a.num + ' · ' + nomT(a.fournisseurId) + ' · ' + M(a.total)); if (a.annule) h(a.annuleLe, a.annulePar, 'Annulation', 'Achat ' + a.num); });
  db.reglements.forEach(r => h(r.date, r.userId, 'Création', 'Règlement ' + r.num + ' · ' + nomT(r.tiersId) + ' · ' + M(r.montant)));
  db.depenses.forEach(d => { h(d.date, d.userId, 'Création', 'Dépense « ' + d.libelle + ' » · ' + M(d.montant) + (d.paye === false && !d.payeLe ? ' (à payer)' : '')); if (d.payeLe) h(d.payeLe, d.payePar, 'Validation', 'Paiement de la dépense « ' + d.libelle + ' »'); if (d.annule) h(d.annuleLe, d.annulePar, 'Annulation', 'Dépense « ' + d.libelle + ' »'); });
  C.listeRetours().forEach(r => { h(r.date, r.userId, 'Création', 'Retour ' + r.num + ' · ' + M(r.total)); if (r.annule) h(r.annuleLe, r.annulePar, 'Annulation', 'Retour ' + r.num); });
  C.listeCommandes().forEach(k => { h(k.date, k.userId, 'Création', 'Payé non livré ' + k.num + ' · ' + M(k.paye)); if (k.livreLe) h(k.livreLe, k.livrePar, 'Validation', 'Retrait de ' + k.num); if (k.annuleLe) h(k.annuleLe, k.annulePar, 'Annulation', 'Payé non livré ' + k.num); });
  const T = { transfert: 'Dépôt', frais: 'Frais', apport: 'Apport du patron', retrait: 'Retrait du patron', entree: 'Entrée', sortie: 'Sortie', point: 'Point de caisse', od: 'Opération diverse', cloture: 'Clôture' };
  C.listeTresor().forEach(x => { const q = (T[x.type] || x.type) + (x.type === 'cloture' ? ' de ' + x.libelle : x.montant ? ' · ' + M(x.montant) : '') + (x.libelle && x.type !== 'cloture' ? ' · ' + x.libelle : '');
    h(x.date, x.userId, x.type === 'cloture' ? 'Clôture' : 'Création', q); if (x.annule) h(x.annuleLe, x.annulePar, x.type === 'cloture' ? 'Réouverture' : 'Annulation', q + (x.motif ? ' · motif : ' + x.motif : '')); });
  ((C.compta() || {}).journal || []).forEach(j => h(j.date, j.userId, 'Modification', j.quoi));
  return H.sort((a, b) => b.date - a.date);
};

/* ---------- exports Excel (fichier .csv lisible par Excel) ---------- */
const csv = (nom, entete, lignes) => {
  const q = v => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const t = '﻿' + [entete].concat(lignes).map(r => r.map(q).join(';')).join('\r\n');
  telecharger(new Blob([t], { type: 'text/csv;charset=utf-8' }), nom + '.csv'); toast('Fichier Excel enregistré : ' + nom + '.csv');
};
const jj = t => new Date(t).toLocaleDateString('fr-FR'), hh = t => new Date(t).toLocaleString('fr-FR');
const nomFic = (x, de, a) => 'SAS-STOCK-' + x + '-' + jourISO(de) + '-au-' + jourISO(a);
const bornesP = () => { const p = S.cper || { k: '30j' }, n = new Date(), d0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime(), fin = d0 + J - 1;
  const pd = s => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null; };
  if (p.k === 'semaine') return [d0 - ((n.getDay() + 6) % 7) * J, fin]; if (p.k === '30j') return [d0 - 29 * J, fin];
  if (p.k === 'mois') return [new Date(n.getFullYear(), n.getMonth(), 1).getTime(), fin]; if (p.k === 'trimestre') return [new Date(n.getFullYear(), Math.floor(n.getMonth() / 3) * 3, 1).getTime(), fin];
  if (p.k === 'annee') return [new Date(n.getFullYear(), 0, 1).getTime(), fin]; if (p.k === 'perso') { const x = pd(p.de), y = pd(p.a); return [x == null ? d0 : x, y == null ? fin : y + J - 1]; }
  return [d0, fin]; };
A.cExp = d => {
  const [de, a] = bornesP();
  if (d.k === 'journal') return csv(nomFic('journal-general', de, a), ['Date', 'Journal', 'Pièce', 'Libellé', 'Compte', 'Intitulé', 'Débit', 'Crédit'], [].concat(...C.ecritures(de, a).map(e => e.L.map(l => [jj(e.date), e.j, e.piece, e.lib, l[0], C.libCompte(l[0]), l[1] || '', l[2] || '']))));
  if (d.k === 'balance') return csv(nomFic('balance', C.compta().depart, a), ['Compte', 'Intitulé', 'Total débit', 'Total crédit', 'Solde débiteur', 'Solde créditeur'], C.balance(a).map(x => [x.c, C.libCompte(x.c), x.d, x.k, x.d > x.k ? x.d - x.k : '', x.k > x.d ? x.k - x.d : '']));
  if (d.k === 'grandlivre') { const R = []; const S2 = {}; C.ecritures(de, a).forEach(e => e.L.forEach(l => { S2[l[0]] = (S2[l[0]] || 0) + l[1] - l[2]; R.push([l[0], C.libCompte(l[0]), jj(e.date), e.piece, e.lib, l[1] || '', l[2] || '', S2[l[0]]]); }));
    return csv(nomFic('grand-livre', de, a), ['Compte', 'Intitulé', 'Date', 'Pièce', 'Libellé', 'Débit', 'Crédit', 'Solde cumulé sur la période'], R.sort((x, y) => x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)); }
  if (d.k === 'caisse') { const c = C.compta(); let s = Math.round((C.soldesTresor(Math.max(de, c.depart) - 1) || {})[E] || 0); if (de <= c.depart) s = c.ouverture[E] || 0;
    return csv(nomFic('livre-de-caisse', de, a), ['Date', 'Opération', 'Référence', 'Entrée', 'Sortie', 'Solde'], [['', 'Solde au début', '', '', '', s]].concat(C.flux().filter(x => x.mode === E && x.date >= Math.max(de, c.depart) && x.date <= a).map(x => { s += x.m; return [hh(x.date), x.lib, x.ref, x.m > 0 ? x.m : '', x.m < 0 ? -x.m : '', Math.round(s)]; }))); }
  if (d.k === 'depenses') return csv(nomFic('depenses', de, a), ['Date', 'Catégorie', 'Compte', 'Description', 'Bénéficiaire', 'Montant', 'Payée avec', 'Statut'], C.db.depenses.filter(x => x.date >= de && x.date <= a).map(x => [jj(x.date), x.categorie, C.compteCat(x.categorie)[0], x.libelle, x.beneficiaire || '', x.montant, x.mode || E, x.annule ? 'Annulée' : x.paye === false ? 'À payer' : 'Payée']));
  if (d.k === 'resultat') { const L = C.ecritures(de, a, { ouverture: false }), b = {}; L.forEach(e => e.L.forEach(l => { if ('67'.includes(l[0][0])) b[l[0]] = (b[l[0]] || 0) + l[2] - l[1]; }));
    const R = Object.keys(b).sort().map(k => [k, C.libCompte(k), k[0] === '7' ? b[k] : '', k[0] === '6' ? -b[k] : '']); const res = Object.values(b).reduce((x, y) => x + y, 0);
    return csv(nomFic('compte-de-resultat', de, a), ['Compte', 'Intitulé', 'Produits', 'Charges'], R.concat([['', 'Résultat', res > 0 ? res : '', res < 0 ? -res : '']])); }
  if (d.k === 'historique') return csv(nomFic('historique', de, a), ['Date', 'Utilisateur', 'Action', 'Détail'], C.historique().filter(x => x.date >= de && x.date <= a).map(x => [hh(x.date), nomU(x.userId), x.action, x.quoi]));
};

/* ---------- écran « Clôtures » ---------- */
function vueClotures() {
  const c = C.compta(), f = S.f, peut = C.comptaEcrire(), gerant = C.comptaDroit() === 'tout';
  const n = new Date(), mois = [];
  for (let t = new Date(new Date(c.depart).getFullYear(), new Date(c.depart).getMonth(), 1).getTime(); t < new Date(n.getFullYear(), n.getMonth(), 1).getTime(); ) { const d = new Date(t), t2 = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(); mois.push([t, t2 - 1]); t = t2; }
  const ann = []; for (let y = new Date(c.depart).getFullYear(); y < n.getFullYear(); y++) ann.push([new Date(y, 0, 1).getTime(), new Date(y + 1, 0, 1).getTime() - 1]);
  const clo = C.clotures();
  const ligneP = (p, de, a) => { const k = clo.find(x => x.periode === p && x.de === de);
    return '<div class="ligne"><div class="f"><b>' + esc(p === 'mois' ? MOIS(de) : 'Année ' + new Date(de).getFullYear()) + '</b><span>' + (k ? 'Résultat ' + M(k.resume.resultat) + ' · par ' + esc(nomU(k.userId)) : 'Ouverte, encore modifiable') + '</span></div>' +
      (k ? '<span class="etiq">Verrouillée</span>' + (gerant ? '<button class="btn mini" data-a="cRouvrir" data-id="' + k.id + '">Rouvrir</button>' : '') : peut ? '<button class="btn mini p" data-a="cCloVoir" data-p="' + p + '" data-de="' + de + '" data-a2="' + a + '">Clôturer</button>' : '') + '</div>'; };
  let h = '<div class="carte" style="margin-bottom:12px"><h2>Clôture du jour</h2><p class="petit doux" style="margin:4px 0 10px">Chaque soir, le point de caisse compare la caisse attendue et la caisse comptée, note l’écart et envoie le résumé.</p><button class="btn p f" data-a="cPoint">Faire le point de caisse</button></div>';
  h += '<div class="carte" style="margin-bottom:12px"><h2>Clôtures du mois et de l’année</h2><p class="petit doux" style="margin:4px 0 8px">Une période clôturée est verrouillée : plus aucune opération ne peut y être ajoutée, annulée ou corrigée. Seul le gérant peut la rouvrir, en donnant un motif qui reste dans l’historique.</p>' +
    '<div class="liste">' + (mois.length ? mois.slice().reverse().map(m => ligneP('mois', m[0], m[1])).join('') : '<div class="ligne"><div class="f"><span>Aucun mois terminé depuis le départ du suivi (' + dj(c.depart) + ').</span></div></div>') + ann.reverse().map(y => ligneP('annee', y[0], y[1])).join('') + '</div></div>';
  h += '<div class="carte" style="margin-bottom:12px"><h2>Exporter vers Excel</h2><p class="petit doux" style="margin:4px 0 8px">Pour la période choisie ci-dessous. Fichiers .csv, ouverts directement par Excel.</p>' + barreP() +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' + [['journal', 'Journal général'], ['grandlivre', 'Grand livre'], ['balance', 'Balance'], ['resultat', 'Compte de résultat'], ['caisse', 'Livre de caisse'], ['depenses', 'Dépenses'], ['historique', 'Historique']].map(x => '<button class="btn" data-a="cExp" data-k="' + x[0] + '">' + x[1] + '</button>').join('') + '<button class="btn" data-a="etatStock">État du stock</button><button class="btn" data-a="etatCredits" data-type="client">Crédits clients</button><button class="btn" data-a="etatCredits" data-type="fournisseur">Dettes fournisseurs</button><button class="btn" data-a="listeArticles">Liste des articles</button></div></div>';
  const us = C.db.users; f.hu = f.hu || '';
  const H = C.historique().filter(x => !f.hu || x.userId === f.hu);
  const nb = f.hn || 30, Hv = H.slice(0, nb);
  h += '<div class="carte"><h2>Historique des actions</h2><label class="ch" style="margin-top:6px"><span>Personne</span><select data-ch="cHu"><option value="">Tout le monde</option>' + us.map(u => '<option value="' + u.id + '"' + (f.hu === u.id ? ' selected' : '') + '>' + esc(u.nom) + '</option>').join('') + '</select></label>' +
    '<div class="liste">' + Hv.map(x => '<div class="ligne"><div class="f"><b style="font-weight:600">' + esc(x.quoi) + '</b><span>' + dh(x.date) + ' · ' + esc(nomU(x.userId)) + '</span></div><span class="etiq' + (x.action === 'Annulation' || x.action === 'Réouverture' ? ' ko' : x.action === 'Clôture' ? '' : ' al') + '">' + esc(x.action) + '</span></div>').join('') + '</div>' +
    (H.length > nb ? '<button class="btn f" style="margin-top:8px" data-a="cHplus">Voir plus (' + (H.length - nb) + ' autres)</button>' : '') + '</div>';
  return h;
}
CH.cHu = v => { S.f.hu = v; S.f.hn = 30; rendre(); };
A.cHplus = () => { S.f.hn = (S.f.hn || 30) + 50; rendre(); };
const barreP = () => { const L = [['30j', '30 jours'], ['mois', 'Ce mois'], ['trimestre', 'Trimestre'], ['annee', 'Année'], ['perso', 'Dates…']], k = (S.cper || { k: '30j' }).k;
  return '<div class="puces">' + L.map(x => '<button class="puce' + (k === x[0] ? ' on' : '') + '" data-a="cPer" data-k="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
    (k === 'perso' ? '<div class="rangee" style="margin-bottom:10px"><label class="f"><span class="petit doux">Du</span><input type="date" data-ch="cDe" value="' + esc((S.cper || {}).de || '') + '"></label><label class="f"><span class="petit doux">Au</span><input type="date" data-ch="cA" value="' + esc((S.cper || {}).a || '') + '"></label></div>' : ''); };
A.cCloVoir = d => {
  const de = +d.de, a = +d.a2, r = resumePeriode(de, a), nom = d.p === 'mois' ? MOIS(de) : 'année ' + new Date(de).getFullYear();
  ouvrir('Clôturer ' + nom, '<div class="carte compte" style="margin-bottom:10px">' + cl('Ventes', M(r.ventes)) + cl('Argent encaissé', M(r.encaisse)) + cl('Argent sorti', M(r.sorties)) + cl('Bénéfice (rapports)', M(r.benefice)) + cl('Résultat comptable', M(r.resultat), 'tot') +
    cl('Caisse à la fin', M(r.caisseFin)) + cl('Écarts de caisse cumulés', M(r.ecarts), r.ecarts < 0 ? 'rouge' : '') + cl('Écritures', F(r.nbEcritures) + (r.equilibre ? ' · équilibrées ✓' : ' · déséquilibre')) + '</div>' +
    (r.joursSansPoint ? '<p class="info cr" style="display:block;margin-bottom:10px">' + r.joursSansPoint + ' jour' + (r.joursSansPoint > 1 ? 's' : '') + ' avec des ventes mais sans point de caisse.</p>' : '') +
    '<p class="petit doux" style="margin-bottom:10px">Après la clôture, plus personne ne pourra ajouter, annuler ou corriger une opération de cette période.</p>' +
    '<button class="btn p large" data-a="cCloOk" data-p="' + d.p + '" data-de="' + de + '" data-a2="' + a + '"' + (r.equilibre ? '' : ' disabled') + '>Clôturer ' + esc(nom) + '</button>');
};
A.cCloOk = d => { const k = agir(() => C.cloturer(d.p, +d.de, +d.a2, S.user.id)); if (k) { fermer(); rendre(); toast('Période clôturée : ' + k.libelle); } };
A.cRouvrir = d => formulaire('Rouvrir la période', [{ n: 'motif', l: 'Pourquoi la rouvrir ? (restera dans l’historique)', req: 1 }], v => { if (agir(() => C.rouvrir(d.id, S.user.id, v.motif))) { toast('Période rouverte'); rendre(); } }, { ok: 'Rouvrir' });

/* gestionnaire : consultation seulement dans la Comptabilité */
['cPoint', 'cDepense', 'cEntree', 'cSortie', 'cOpAnnuler', 'cDepAnnuler', 'cPayer', 'cCats', 'cCatSuppr', 'cOD', 'cPlan', 'cPlanCat', 'cCloVoir', 'cCloOk', 'cRouvrir'].forEach(k => {
  const base = A[k]; if (!base) return;
  A[k] = (d, el) => { if (S.vue === 'compta' && !C.comptaEcrire()) return toast('Votre accès à la comptabilité est en consultation seulement.', true); return base(d, el); };
});
const rouvrirBase = A.cRouvrir; A.cRouvrir = (d, el) => C.comptaDroit() === 'tout' ? rouvrirBase(d, el) : toast('Seul le gérant peut rouvrir une période.', true);

/* onglet « Clôtures » dans la Comptabilité */
const TABS = [['bord', 'Tableau de bord'], ['caisse', 'Caisse'], ['depenses', 'Dépenses'], ['resultat', 'Résultat'], ['ecritures', 'Écritures'], ['comptes', 'Comptes'], ['clotures', 'Clôtures']];
const V_comptaE2 = V.compta;
V.compta = function () {
  if (!C.compta() || !C.comptaDroit() || !C.comptaAbonnement().actif) return V_comptaE2();
  const f = S.f, ab = C.comptaAbonnement();
  const tete = '<div class="titre"><h1>Comptabilité</h1>' + (ab.offert ? '<span class="cpt-badge">Offert pendant le lancement</span>' : '') + '</div>' + puces('ctab', TABS) +
    (C.comptaDroit() === 'lire' ? '<p class="info" style="display:block;margin-bottom:10px">Accès en consultation : vous pouvez tout voir et exporter, sans rien modifier.</p>' : '');
  if (f.ctab === 'clotures') return tete + vueClotures();
  const h = V_comptaE2();
  const i = h.indexOf('<div class="puces">'), j = h.indexOf('</div>', i);
  return i < 0 ? h : tete + h.slice(j + 6);
};
}
