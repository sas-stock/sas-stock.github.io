/* 2.18.0 — Préparer une commande fournisseur dans l'écran « Nouvel achat ».
   Avant que la marchandise arrive : ajouter les frais (transport, douane…), voir le total à prévoir et le coût
   de revient de chaque article, imprimer le bon de commande ou l'envoyer au fournisseur sur WhatsApp.
   La commande en préparation est gardée sur l'appareil (brouillon) jusqu'à « Enregistrer l'achat » ou « Abandonner ».
   Rien n'est enregistré dans le stock ni dans les comptes tant que l'achat n'est pas enregistré. */
const cleBrouillonAch = () => 'sas_ach_' + (typeof compte !== 'undefined' && compte ? compte.uid : 'local');
function garderBrouillonAch() {
  try { if (S.ach && (S.ach.lignes.length || (S.ach.frais || []).length)) localStorage.setItem(cleBrouillonAch(), JSON.stringify(S.ach)); else localStorage.removeItem(cleBrouillonAch()); } catch (e) {}
}
function oublierBrouillonAch() { try { localStorage.removeItem(cleBrouillonAch()); } catch (e) {} }
function lireBrouillonAch() {
  try { const a = JSON.parse(localStorage.getItem(cleBrouillonAch()) || 'null'); if (!a || !Array.isArray(a.lignes)) return null;
    a.lignes = a.lignes.filter(l => C.article(l.articleId)); if (!C.db.depots.some(d => d.id === a.depotId)) a.depotId = C.db.depots[0].id; return a; } catch (e) { return null; }
}
const tabS = (K, lignes) => '<div style="overflow-x:auto"><table class="f-tab traitsL"><thead><tr>' + K.map(k => '<th>' + esc(k) + '</th>').join('') + '</tr></thead><tbody>' + lignes + '</tbody></table></div>';
const marchAch = a => a.lignes.reduce((s, l) => s + (l.qte > 0 && l.pu >= 0 ? l.qte * l.pu : 0), 0);
const fraisAch = a => (a.frais || []).reduce((s, f) => s + (f.m > 0 ? f.m : 0), 0);
/* coût de revient : les frais sont répartis sur les articles au prorata de leur valeur */
function revientAch(a) {
  const mt = marchAch(a), fr = fraisAch(a);
  return a.lignes.map(l => { const art = C.article(l.articleId) || {}, v = l.qte > 0 && l.pu >= 0 ? l.qte * l.pu : 0;
    const cu = l.qte > 0 ? (v + (mt > 0 ? fr * v / mt : 0)) / l.qte : 0, pv = art.pv || 0;
    return { l, art, v, cu: Math.round(cu), pv, marge: pv ? Math.round(pv - cu) : null, taux: pv && cu ? Math.round((pv - cu) / cu * 100) : null }; });
}

/* ---------- l'écran « Nouvel achat » amélioré ---------- */
const vueAchatBase = V.achat;
V.achat = function () {
  const a = S.ach; a.frais = a.frais || [];
  let h = vueAchatBase();
  h = h.replace('<h1>Nouvel achat</h1>', '<h1>Achat ou commande</h1>');
  h = h.replace('<div class="caisse2">', '<p class="petit doux" style="margin:-4px 0 10px">Préparez la commande, imprimez-la ou envoyez-la au fournisseur. Quand la marchandise arrive, appuyez sur « Enregistrer l’achat ».</p><div class="caisse2">');
  const al = aCommander().filter(x => !a.lignes.some(l => l.articleId === x.id));
  if (al.length) h = h.replace('<div class="cherche">', '<button class="btn" style="margin-bottom:8px" data-a="aReappro">' + ic('ajout') + 'Ajouter les ' + al.length + ' article' + (al.length > 1 ? 's' : '') + ' presque épuisé' + (al.length > 1 ? 's' : '') + '</button><div class="cherche">');
  const fr = '<div class="carte" style="margin:10px 0"><h2 style="font-size:1rem;margin:0 0 6px">Frais liés à cette commande</h2>' +
    (a.frais.length ? a.frais.map((f, i) => '<div class="rangee" data-fi="' + i + '" style="margin-bottom:6px"><input class="f" data-in="afl" value="' + esc(f.lib) + '" placeholder="Transport, douane…" aria-label="Nature du frais"><input inputmode="numeric" style="max-width:9em" data-in="afm" value="' + (f.m > 0 ? f.m : '') + '" placeholder="Montant" aria-label="Montant du frais"><button class="x" data-a="aFraisRetire" aria-label="Retirer ce frais">×</button></div>').join('') : '<p class="petit doux">Transport, douane, manutention, frais de dépôt Mobile Money… Ils s’ajoutent au total à prévoir.</p>') +
    '<div class="rangee" style="margin-top:4px">' + ['Transport', 'Douane', 'Manutention', 'Autre'].map(x => '<button class="btn mini" data-a="aFraisAjoute" data-lib="' + (x === 'Autre' ? '' : x) + '">+ ' + x + '</button>').join(' ') + '</div></div>';
  const tots = '<div class="compte" id="simtot">' + totauxAch(a) + '</div>';
  const env = '<div class="rangee" style="margin:10px 0;flex-wrap:wrap;gap:6px"><button class="btn" style="flex:1 1 150px" data-a="aBon">' + ic('imprime') + 'Bon de commande</button><button class="btn" style="flex:1 1 150px" data-a="aEstim">' + ic('imprime') + 'Estimation interne</button><button class="btn" style="flex:1 1 150px" data-a="aWhats">' + ic('envoi') + 'Envoyer au fournisseur</button></div>';
  h = h.replace(/<div class="compte"><div class="tot" style="border:0;margin:0"><span>Total de l’achat<\/span><span class="n" id="ctot">[^<]*<\/span><\/div><\/div>/, m => m.replace('Total de l’achat', 'Marchandises') + fr + tots + env);
  return h + '<p class="petit doux" style="margin-top:8px">La commande en préparation reste gardée sur cet appareil. Le stock et les comptes ne changent qu’à l’enregistrement de l’achat.</p>';
};
function totauxAch(a) {
  const mt = marchAch(a), fr = fraisAch(a);
  return (fr ? '<div class="ligne-c"><span>Frais</span><span class="n">' + M(fr) + '</span></div>' : '') + '<div class="tot" style="margin:4px 0 0"><span>Total à prévoir</span><span class="n">' + M(mt + fr) + '</span></div>';
}
const majAchatBase = majAchat;
majAchat = function () { majAchatBase(); const t = $('#simtot'); if (t) t.innerHTML = totauxAch(S.ach); garderBrouillonAch(); };
const apresAchatBase = apres.achat;
apres.achat = function () { if (apresAchatBase) apresAchatBase(); garderBrouillonAch(); };

/* articles presque épuisés qui ne sont pas déjà assez commandés (commandes fournisseur en cours) */
const enCmd = id => typeof C.enCommande === 'function' ? C.enCommande(id) : 0;
const aCommander = () => C.alertes().filter(x => Math.max(0, C.qteTot(x.id)) + enCmd(x.id) <= (x.seuil || 0));
function envoyerWhats(a, info) {
  const f = C.tiers(a.fournisseurId), lignes = a.lignes.filter(l => l.qte > 0); if (!lignes.length) { toast('Ajoutez d’abord des articles.'); return false; }
  const sh = C.db.meta.shop, msg = 'Bonjour' + (f ? ' ' + f.nom : '') + ',\n' + (sh.nom || 'Notre boutique') + ' souhaite commander' + (info && info.num ? ' (commande ' + info.num + ')' : '') + ' :\n' +
    lignes.map(l => '- ' + ((C.article(l.articleId) || l).nom) + ' : ' + F(l.qte) + (l.pu > 0 ? ' × ' + F(l.pu) + ' F = ' + F(l.qte * l.pu) + ' F' : '')).join('\n') +
    '\nTotal : ' + F(marchAch(a)) + ' F\nMerci de confirmer la disponibilité et le délai de livraison.' + (sh.tel ? '\n' + sh.nom + ' — ' + sh.tel : '');
  const n = f && f.tel ? numeroWA(f.tel) : ''; window.open('https://wa.me/' + n + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  return true;
}

/* ---------- actions ---------- */
const ligneFrais = el => +el.closest('[data-fi]').dataset.fi;
Object.assign(A, {
  aFraisAjoute: d => { S.ach.frais = S.ach.frais || []; S.ach.frais.push({ lib: d.lib || '', m: 0 }); rendre(); const L = document.querySelectorAll('[data-in=' + (d.lib ? 'afm' : 'afl') + ']'); if (L.length) try { L[L.length - 1].focus(); } catch (e) {} },
  aFraisRetire: (d, el) => { S.ach.frais.splice(ligneFrais(el), 1); rendre(); },
  aReappro: () => { aCommander().forEach(x => { if (!S.ach.lignes.some(l => l.articleId === x.id)) S.ach.lignes.push({ articleId: x.id, qte: Math.max(1, (x.seuil || 0) * 2 - Math.max(0, C.qteTot(x.id)) - enCmd(x.id)), pu: x.pa || 0 }); }); rendre(); },
  aBon: () => imprimerCommande(false), aEstim: () => imprimerCommande(true),
  aWhats: () => { envoyerWhats(S.ach); }
});
Object.assign(I, {
  afl: (v, el) => { S.ach.frais[ligneFrais(el)].lib = v; garderBrouillonAch(); },
  afm: (v, el) => { S.ach.frais[ligneFrais(el)].m = num(v); majAchat(); }
});
['aFraisAjoute', 'aFraisRetire', 'aReappro', 'aBon', 'aEstim', 'aWhats'].forEach(k => RESERVE_GERANT.A.push(k));

/* reprendre la commande en préparation ; l'oublier à l'abandon ou à l'enregistrement */
const nouvelAchatBase = A.nouvelAchat, annulerAchatBase = A.aAnnuler, validerAchatBase = A.aValider;
A.nouvelAchat = d => { if (!S.ach) { const b = lireBrouillonAch(); if (b) { S.ach = b; toast('Commande en préparation reprise'); } } nouvelAchatBase(d); };
A.aAnnuler = d => { const a = S.ach; const fin = () => { oublierBrouillonAch(); annulerAchatBase(d); };
  if (a && a.lignes.length) confirmer('Abandonner la commande', 'Les articles et les frais de cette commande en préparation seront effacés.', 'Abandonner', fin, true); else fin(); };
A.aValider = d => {
  const a = S.ach, frais = (a.frais || []).filter(f => f.m > 0); validerAchatBase(d);
  if (S.ach) return; // l'achat n'a pas été enregistré (erreur affichée)
  oublierBrouillonAch();
  if (frais.length) confirmer('Frais de la commande', 'Enregistrer aussi ' + M(frais.reduce((s, f) => s + f.m, 0)) + ' de frais (' + frais.map(f => f.lib || 'frais').join(', ') + ') dans les dépenses ? Faites-le seulement s’ils sont déjà payés.', 'Enregistrer les dépenses', () => {
    frais.forEach(f => C.depenser({ libelle: (f.lib || 'Frais') + ' (achat)', categorie: /transport/i.test(f.lib) ? 'Transport' : 'Divers', montant: f.m, userId: S.user.id })); sauver(); toast('Frais enregistrés dans les dépenses'); rendre(); });
};

/* ---------- documents imprimables ---------- */
function imprimerCommande(estim, src, info) {
  const a = src || S.ach, f = C.tiers(a.fournisseurId), R = revientAch(a).filter(x => x.l.qte > 0); if (!R.length) return toast('Ajoutez d’abord des articles.');
  const mt = marchAch(a), fr = fraisAch(a), K = estim ? ['Article', 'Qté', 'Prix d’achat', 'Montant', 'Coût de revient', 'Prix de vente', 'Marge'] : ['Article', 'Qté', 'Prix unitaire', 'Montant'];
  const lignes = R.map(x => '<tr><td>' + esc(x.art.nom) + '</td><td class="d n">' + F(x.l.qte) + '</td><td class="d n">' + M(x.l.pu) + '</td><td class="d n">' + M(x.v) + '</td>' +
    (estim ? '<td class="d n">' + M(x.cu) + '</td><td class="d n">' + (x.pv ? M(x.pv) : '') + '</td><td class="d n">' + (x.marge == null ? '' : M(x.marge) + (x.taux != null ? ' (' + x.taux + ' %)' : '')) + '</td>' : '') + '</tr>').join('');
  const fraisT = estim && fr ? tabS(['Frais', 'Montant'], (a.frais || []).filter(x => x.m > 0).map(x => '<tr><td>' + esc(x.lib || 'Frais') + '</td><td class="d n">' + M(x.m) + '</td></tr>').join('')) : '';
  const tete = '<div class="carte" style="margin:10px 0"><p>' + (f ? 'Fournisseur : <b>' + esc(f.nom) + '</b>' + (f.tel ? ' — ' + esc(f.tel) : '') : 'Fournisseur : —') + '</p>' + (estim ? '<p class="petit doux">Document interne : ne pas envoyer au fournisseur.</p>' : '<p class="petit doux">Merci de confirmer la disponibilité, les prix et le délai de livraison.</p>') + '</div>';
  docImprime(estim ? 'Estimation de commande' : 'Bon de commande', info && info.num ? 'N° ' + info.num + ' du ' + dj(info.date) : dj(Date.now()), tete + tabS(K, lignes) + fraisT,
    estim ? [['Marchandises', M(mt)], ['Frais', M(fr)], ['Total à prévoir', M(mt + fr), 1]] : [['Total de la commande', M(mt), 1]],
    estim ? 'Coût de revient = prix d’achat + part des frais (répartis selon la valeur de chaque article).' : 'Bon de commande, ce document n’est pas une facture.', info && info.id ? '<button class="btn f" data-a="bcFiche" data-id="' + esc(info.id) + '">Retour</button>' : '<button class="btn f" data-a="fermer">Retour</button>');
  const z = $('#modale .sig-etat'); if (z) z.innerHTML = estim ? '' : '<p>Pour la boutique :</p><p>Pour le fournisseur :</p>';
}
