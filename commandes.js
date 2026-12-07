/* SAS STOCK — payé non livré (2.13.0)
   Le client paie aujourd'hui et récupère sa marchandise un autre jour.
   - À la caisse, « Payé, non livré » enregistre une commande C-00001 : l'argent entre en caisse, le stock ne bouge pas.
     Sa facture porte la mention « PAYÉ ET NON LIVRÉ ».
   - Écran « Payé non livré » : toutes les commandes en attente, retirées ou annulées.
   - Le jour du retrait, « Le client récupère » remet la commande dans la caisse (prix payés gardés) ; on peut ajouter ou
     retirer des articles. La validation crée une vraie vente qui sort le stock ; le déjà-payé est déduit.
     S'il reste de l'argent au client : gardé en avance (par défaut) ou rendu.
   - La caisse avertit quand on vend un article déjà payé par un autre client et pas encore livré. */
'use strict';
{
LISTES.k = 'commandes';
const cmds = () => (C.db ? C.listeCommandes() : []);
const cmd = id => cmds().find(x => x.id === id);
const entitesCmdBase = entites;
entites = function () { cmds(); return entitesCmdBase(); };
const appliquerCmdBase = appliquer;
appliquer = function (docs) {
  cmds(); const r = appliquerCmdBase(docs);
  if (r) C.db.commandes.forEach(x => { const n = parseInt(String(x.num).split('-')[1], 10); if (n > C.db.meta.seq.C) C.db.meta.seq.C = n; });
  return r;
};
const nomCli = id => (C.tiers(id) || {}).nom || 'Client';
const jours = t => Math.max(0, Math.floor((Date.now() - t) / 864e5));
const attente = k => k.statut === 'attente';

/* ---------- facture de la commande (même mise en page que les ventes) ---------- */
const tampon = k => attente(k) ? 'Payé et non livré' : k.statut === 'livree' ? 'Payé, retiré le ' + dj(k.livreLe) : null;
const pseudoVente = k => Object.assign({}, k, { annule: k.statut === 'annulee', tampon: tampon(k), depotId: '' });
function ticketCommande(id, nouveau) {
  const k = cmd(id); if (!k) return;
  const pv = pseudoVente(k), ventes = C.db.ventes;
  C.db.ventes = [pv];
  try { ticketVente(pv.id, false); } finally { C.db.ventes = ventes; }
  const m = $('#modale'), h2 = $('#modale header h2');
  if (h2) h2.textContent = nouveau ? 'Payé non livré enregistré' : 'Payé non livré ' + k.num;
  m.querySelectorAll('[data-a]').forEach(b => { const a = b.dataset.a; if (a === 'pdfVente') b.dataset.a = 'pdfCommande'; else if (['imprimer', 'fermer'].indexOf(a) < 0) b.remove(); });
  m.querySelectorAll('p.info.nonimp').forEach(x => x.remove());
  const rendu = (k.rendus || []).reduce((s, x) => s + x.montant, 0);
  let info, boutons = '';
  if (attente(k)) {
    const j = jours(k.date);
    info = 'Payé le ' + dj(k.date) + ' par ' + nomCli(k.clientId) + '. Marchandise à remettre' + (j ? ' (attend depuis ' + j + ' jour' + (j > 1 ? 's' : '') + ')' : '') + '. Le stock ne bouge que le jour du retrait.';
    boutons = '<button class="btn p large nonimp" style="margin-top:8px" data-a="cmdRetirer" data-id="' + esc(k.id) + '">' + ic('caisse') + 'Le client récupère sa marchandise</button>' +
      (admin() ? '<button class="btn d large nonimp" style="margin-top:8px" data-a="cmdAnnuler" data-id="' + esc(k.id) + '">Annuler cette commande</button>' : '');
  } else if (k.statut === 'livree') {
    info = 'Retiré le ' + dh(k.livreLe) + (k.livrePar ? ' (remis par ' + ((C.user(k.livrePar) || {}).nom || '') + ')' : '') + ' : facture ' + k.venteNum + '.' +
      (k.avance > 0 ? ' Reste gardé en avance : ' + M(k.avance) + '.' : '') + (rendu > 0 ? ' Rendu au client : ' + M(rendu) + '.' : '');
    boutons = '<button class="btn large nonimp" style="margin-top:8px" data-a="detailVente" data-id="' + esc(k.venteId) + '">Voir la facture du retrait</button>';
  } else {
    info = 'Commande annulée le ' + dj(k.annuleLe) + '.' + (k.avance > 0 ? ' Argent gardé en avance : ' + M(k.avance) + '.' : '') + (rendu > 0 ? ' Argent rendu : ' + M(rendu) + '.' : '');
  }
  const f = $('#modale .facture');
  if (f) f.insertAdjacentHTML('beforebegin', '<p class="info nonimp" style="display:block;margin-bottom:10px">' + esc(info) + '</p>');
  $('#modale .boite').insertAdjacentHTML('beforeend', boutons + (nouveau ? '<button class="btn m large nonimp" style="margin-top:8px" data-a="fermer">Vente suivante</button>' : ''));
}
A.pdfCommande = async d => {
  const k = cmd(d.id); if (!k) return;
  let blob; try { blob = pdfFacture(pseudoVente(k)); } catch (e) { console.error(e); return toast('Impossible de créer le PDF.', true); }
  const nom = 'Facture-' + k.num + '.pdf', fi = new File([blob], nom, { type: 'application/pdf' });
  try { if (navigator.canShare && navigator.canShare({ files: [fi] })) { await navigator.share({ files: [fi], title: 'Facture ' + k.num }); return; } }
  catch (e) { if (e && e.name === 'AbortError') return; }
  telecharger(blob, nom); toast('PDF enregistré dans vos téléchargements');
};
A.cmdVoir = d => ticketCommande(d.id);

/* ---------- écran « Payé non livré » ---------- */
V.commandes = function () {
  const f = S.f; f.ktab = f.ktab || 'attente';
  const L = cmds().filter(k => k.statut === f.ktab).sort((a, b) => f.ktab === 'attente' ? a.date - b.date : b.date - a.date);
  const n = cmds().filter(attente).length;
  let h = '<div class="titre"><h1>Payé non livré</h1></div>' +
    puces('ktab', [['attente', 'À remettre' + (n ? ' (' + n + ')' : '')], ['livree', 'Retirées'], ['annulee', 'Annulées']]);
  if (!L.length) return h + '<div class="carte">' + vide(f.ktab === 'attente' ? 'Aucune marchandise à remettre' : 'Rien ici pour le moment',
    f.ktab === 'attente' ? 'Quand un client paie et revient chercher plus tard, faites sa vente à la caisse et touchez « Payé, non livré ».' : '') + '</div>';
  return h + '<div class="liste">' + L.map(k => {
    const j = jours(k.date), nb = k.lignes.reduce((s, l) => s + l.qte, 0);
    const sous = attente(k) ? 'Payé le ' + dj(k.date) + (j ? ' · attend depuis ' + j + ' j' : ' · aujourd’hui') : k.statut === 'livree' ? 'Retiré le ' + dj(k.livreLe) + ' · ' + k.venteNum : 'Annulée le ' + dj(k.annuleLe);
    return '<button class="ligne" data-a="cmdVoir" data-id="' + esc(k.id) + '"><div class="f"><b>' + esc(k.num + ' · ' + nomCli(k.clientId)) + '</b><span>' + esc(F(nb) + ' article' + (nb > 1 ? 's' : '') + ' · ' + sous) + '</span></div>' +
      '<div class="d"><b class="n">' + M(k.total) + '</b><span>' + (k.paye < k.total ? 'payé ' + M(k.paye) : 'payé') + '</span></div></button>'; }).join('') + '</div>';
};
const V_plusCmd = V.plus;
V.plus = function () {
  const html = V_plusCmd(), n = cmds().filter(attente).length;
  const b = '<button class="ligne" data-a="aller" data-v="commandes">' + ic('boite').replace('<svg', '<svg width="24" height="24"') +
    '<div class="f"><b>Payé non livré</b><span>' + (n ? n + ' client' + (n > 1 ? 's' : '') + ' à qui remettre la marchandise' : 'Marchandise payée à récupérer plus tard') + '</span></div></button>';
  return html.replace('<button class="ligne" data-a="licence">', b + '<button class="ligne" data-a="licence">');
};
const V_accueilCmd = V.accueil;
V.accueil = function () {
  const html = V_accueilCmd(), n = cmds().filter(attente).length;
  if (!n) return html;
  const b = '<button class="btn large" style="margin-top:8px" data-a="aller" data-v="commandes">' + ic('boite') + 'Payé non livré : ' + n + ' marchandise' + (n > 1 ? 's' : '') + ' à remettre</button>';
  return html.replace('Nouvelle vente</button>', 'Nouvelle vente</button>' + b);
};

/* ---------- caisse ---------- */
const dejaPaye = p => { // ce que le client a déjà payé et qui sera déduit
  if (p.commande) { const k = cmd(p.commande); return k ? C.dispoCommande(k) : 0; }
  if (!p.clientId || p.sansAvance) return 0;
  const v0 = p.remplace && C.par(C.db.ventes, p.remplace); // correction : l'avance déjà utilisée par la facture revient au client
  return C.avanceClient(p.clientId) + (v0 && v0.clientId === p.clientId && v0.avanceCompte || 0);
};
const caisseCmdBase = V.caisse;
V.caisse = function () {
  let h = caisseCmdBase();
  const p = S.panier, k = p.commande && cmd(p.commande), res = C.reserves(p.commande);
  p.lignes.forEach((l, i) => { // avertir : article déjà payé par un autre client et pas encore livré
    const r = !l.libre && res[l.articleId]; if (!r) return;
    const q = r.reduce((s, x) => s + x.qte, 0);
    if (C.qteTot(l.articleId) - q >= (l.qte > 0 ? l.qte : 0)) return;
    const qui = r.map(x => nomCli(x.k.clientId) + ' (' + F(x.qte) + ', ' + x.k.num + ')').join(', ');
    h = h.replace(new RegExp('(<div class="pl" data-i="' + i + '">[\\s\\S]*?<span class="st">[^<]*</span>)'), '$1<span class="st rouge" style="grid-column:1/-1">Attention : déjà payé par ' + esc(qui) + ', pas encore livré.</span>');
  });
  if (k) {
    h = '<div class="bandeau" style="border-radius:12px;margin-bottom:10px"><span>Retrait de <b>' + esc(k.num) + '</b> par ' + esc(nomCli(k.clientId)) + ' : déjà payé ' + M(C.dispoCommande(k)) + '. Ajoutez ou retirez des articles, puis validez.</span><button data-a="cmdAbandon">Abandonner</button></div>' + h;
    h = h.replace('<select class="f" data-ch="pClient">', '<select class="f" data-ch="pClient" disabled>');
    if (!p.remplace) h = h.split('>Valider la vente</button>').join('>Valider le retrait</button>');
  } else if (!p.remplace) {
    if (p.clientId && C.avanceClient(p.clientId) > 0)
      h = h.replace('<p class="info" id="cinfo">', '<label class="coche" style="margin:4px 0 8px"><input type="checkbox" data-ch="pAvance"' + (p.sansAvance ? '' : ' checked') + '><span>Utiliser l’avance de ' + esc(nomCli(p.clientId)) + ' (' + M(C.avanceClient(p.clientId)) + ')</span></label><p class="info" id="cinfo">');
    h = h.replace(/(<button class="btn m large" data-a="pValider" id="cval">[^<]*<\/button>)/, '$1<button class="btn f large" style="margin-top:8px" data-a="pCommande">' + ic('boite') + 'Payé, non livré (le client récupère plus tard)</button>');
  }
  return h;
};
CH.pAvance = (v, el) => { S.panier.sansAvance = !el.checked; rendre(); };
const pClientCmdBase = CH.pClient;
CH.pClient = (v, el) => { // client avec une avance : la case « Utiliser l'avance » apparaît
  const avant = S.panier.clientId; pClientCmdBase(v, el); delete S.panier.sansAvance;
  if ((avant && C.avanceClient(avant) > 0) || (v && C.avanceClient(v) > 0)) rendre(); else majCaisse();
};
const majCaisseCmdBase = majCaisse;
majCaisse = function () {
  majCaisseCmdBase();
  const p = S.panier, D = dejaPaye(p), i = $('#cinfo'), pr = $('#precu'); if (!D || !i || !pr) return;
  const tot = totalPanier(p), du = Math.max(0, tot - D), r = p.recu, quoi = p.commande ? 'Déjà payé' : 'Avance utilisée';
  pr.placeholder = F(du) + ' (tout est payé)';
  const b = $('#btot'); if (b) b.textContent = M(du);
  const ct = $('#ctot'); if (ct) ct.textContent = M(du);
  if (r != null && !(r >= 0)) { i.className = 'info cr'; i.textContent = 'Montant invalide'; }
  else if (p.commande && tot < D) { i.className = 'info mo'; i.textContent = 'Déjà payé ' + M(D) + ' : il reste ' + M(D - tot) + ' au client (gardé en avance ou rendu, au choix à la validation).'; }
  else if (r != null && r < du) { i.className = 'info cr'; i.textContent = quoi + ' : ' + M(Math.min(D, tot)) + '. Reste à payer (crédit) : ' + M(du - r); }
  else if (r != null && r > du) { i.className = 'info mo'; i.textContent = quoi + ' : ' + M(Math.min(D, tot)) + '. Monnaie à rendre : ' + M(r - du); }
  else { i.className = 'info'; i.textContent = quoi + ' : ' + M(Math.min(D, tot)) + (du ? '. À payer maintenant : ' + M(du) : '. Rien à payer maintenant.'); }
};
A.pCommande = () => {
  const p = S.panier;
  if (!p.clientId) return toast('Choisissez d’abord le client à qui appartient la marchandise.', true);
  const o = { lignes: p.lignes.map(l => ({ articleId: l.articleId, libre: l.libre, nom: l.nom, qte: l.qte, pu: l.pu })), clientId: p.clientId, recu: p.recu, mode: p.mode || 'Espèces', userId: S.user.id, remise: p.remise };
  const k = agir(() => C.creerCommande(o));
  if (k) { S.panier = panierVide(); rendre(); ticketCommande(k.id, true); }
};
const pValiderCmdBase = A.pValider;
A.pValider = () => {
  const p = S.panier, k = p.commande && cmd(p.commande);
  if (k) {
    const tot = totalPanier(p), D = C.dispoCommande(k);
    if (tot < D && !p.reste) {
      const x = M(D - tot);
      return ouvrir('Il reste ' + x + ' à ' + nomCli(k.clientId), '<p style="margin-bottom:12px">' + esc(nomCli(k.clientId)) + ' avait payé ' + M(D) + ', il emporte pour ' + M(tot) + '. Que faire des ' + x + ' qui restent ?</p>' +
        '<button class="btn p large" data-a="cmdReste" data-c="avance">Garder ' + x + ' en avance</button>' +
        '<p class="petit doux" style="margin:4px 2px 10px">Elle sera déduite automatiquement de sa prochaine vente.</p>' +
        '<button class="btn large" data-a="cmdReste" data-c="rendre">Rendre ' + x + ' au client</button>');
    }
  }
  const avant = C.creerVente, usage = !k && p.clientId && !p.sansAvance;
  C.creerVente = function (o) { if (k) { o.commandeId = k.id; o.reste = p.reste; } else if (usage) o.avanceCompte = true; return avant.call(this, o); };
  try { pValiderCmdBase(); } finally { C.creerVente = avant; if (S.panier === p) delete p.reste; }
};
A.cmdReste = d => { S.panier.reste = d.c; fermer(); A.pValider(); };
A.cmdAbandon = () => { S.panier = panierVide(); rendre(); toast('Retrait abandonné : la commande reste à remettre'); };
A.cmdRetirer = d => {
  const k = cmd(d.id); if (!k || !attente(k)) return;
  const go = () => {
    S.panier = Object.assign(panierVide(), { lignes: k.lignes.map(l => l.libre ? { articleId: '', libre: true, nom: l.nom, qte: l.qte, pu: l.pu } : { articleId: l.articleId, qte: l.qte, pu: l.pu }), clientId: k.clientId, commande: k.id });
    if (k.remise > 0) S.panier.remise = k.remiseP ? { t: 'p', v: k.remiseP } : { t: 'f', v: k.remise };
    fermer(); aller('caisse');
  };
  if (S.panier.lignes.length && S.panier.commande !== k.id) return confirmer('Remplacer le panier', 'Le panier en cours sera vidé pour préparer le retrait de ' + k.num + '.', 'Continuer', go);
  go();
};
A.cmdAnnuler = d => {
  const k = cmd(d.id); if (!k || !attente(k) || !admin()) return;
  const x = M(C.dispoCommande(k));
  ouvrir('Annuler ' + k.num, '<p style="margin-bottom:12px">' + esc(nomCli(k.clientId)) + ' a payé ' + x + ' et ne prendra pas la marchandise. Que faire de son argent ?</p>' +
    '<button class="btn p large" data-a="cmdAnnulerOk" data-id="' + esc(k.id) + '" data-c="avance">Garder ' + x + ' en avance</button>' +
    '<button class="btn d large" style="margin-top:8px" data-a="cmdAnnulerOk" data-id="' + esc(k.id) + '" data-c="rendre">Rendre ' + x + ' au client</button>');
};
A.cmdAnnulerOk = d => { if (agir(() => C.annulerCommande(d.id, S.user.id, d.c))) { fermer(); rendre(); toast(d.c === 'rendre' ? 'Commande annulée, argent rendu' : 'Commande annulée, argent gardé en avance'); } };

/* ---------- fiche client : avance et marchandise à remettre ---------- */
const ficheTiersCmdBase = ficheTiers;
ficheTiers = function (id) {
  ficheTiersCmdBase(id);
  const t = C.tiers(id); if (!t || t.type !== 'client') return;
  const av = C.avanceClient(id), L = cmds().filter(k => k.clientId === id && attente(k));
  if (!av && !L.length) return;
  const h = (av ? '<p class="info mo" style="display:block;margin-bottom:12px">Avance de ce client : <b>' + M(av) + '</b>. Elle est déduite de sa prochaine vente.</p>' : '') +
    (L.length ? '<div class="bloc" style="margin-bottom:12px"><h2>Payé non livré</h2><div class="liste">' + L.map(k => '<button class="ligne" data-a="cmdVoir" data-id="' + esc(k.id) + '"><div class="f"><b>' + esc(k.num) + '</b><span>Payé le ' + dj(k.date) + '</span></div><div class="d"><b class="n">' + M(k.paye) + '</b></div></button>').join('') + '</div></div>' : '');
  const c = $('#modale .chiffre.fort'); if (c) c.insertAdjacentHTML('afterend', h);
};
}
