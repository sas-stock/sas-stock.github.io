/* SAS STOCK — facture au format page (sans TVA) et logo de la boutique */
'use strict';
function cadreFacture(o) {
  const sh = C.db.meta.shop;
  // pages suivantes à l'impression : le numéro de la facture est rappelé en haut
  const suite = String(o.titre || '').replace(/[\\"<>]/g, '').replace(/[\r\n]+/g, ' ');
  return '<style class="f-page">@page{@top-right{content:"' + suite + ' (suite)";font-size:9pt;color:#555}}@page:first{@top-right{content:none}}</style>' +
    '<div class="facture">' + (window.__DEMO ? '<p class="f-demo" style="text-align:center;font-weight:800;letter-spacing:.2em;color:#B3261E;border:2px solid #B3261E;border-radius:6px;padding:4px;margin:0 0 8px">DÉMONSTRATION · SANS VALEUR</p>' : '') + '<div class="f-ent">' + (logoSain(sh.logo) ? '<img class="f-logo" src="' + esc(sh.logo) + '" alt="">' : '') + '<div><div class="f-nom">' + esc(sh.nom) + '</div>' + lignesBoutique().map(x => '<div>' + esc(x) + '</div>').join('') + '</div></div>' +
    '<div class="f-haut"><table class="f-infos">' + o.infos.map(i => '<tr><td>' + esc(i[0]) + '</td><td>' + esc(i[1]) + '</td></tr>').join('') + '</table>' +
    '<div class="f-dest"><b>Destinataire</b>' + o.dest.filter(Boolean).map(x => '<div>' + esc(x) + '</div>').join('') + '</div></div>' +
    '<div class="f-titre">' + esc(o.titre) + '</div>' + o.corps + (o.sansBas ? '' : '<div class="f-fin">' + basFacture() + '</div>') + '</div>';
}
const basFacture = () => '<div class="f-bas"><div>' + esc(C.db.meta.shop.pied || '') + '</div><div class="f-sign">Signature</div></div>';
const PAGE1 = 22; // lignes tenant sur la première page imprimée
const uniteLigne = l => l.libre ? '' : l.unite || (C.article(l.articleId) || {}).unite || 'pièce'; // anciennes ventes : unité de l'article
const ligneTot = (l, m, g) => '<tr' + (g ? ' class="g"' : '') + '><td>' + l + '</td><td class="n">' + m + '</td></tr>';
function ticketVente(id, nouveau) {
  const v = C.par(C.db.ventes, id), c = v.clientId && C.tiers(v.clientId), du = v.total - v.paye;
  const THEAD = '<thead><tr><th>Désignation des produits</th><th>Quantité</th><th>Unité</th><th>Prix unitaire</th><th>Total</th></tr></thead>';
  const LN = v.lignes.map(l => { return '<tr><td>' + esc(l.nom) + '</td><td class="c n">' + F(l.qte) + '</td><td class="c">' + esc(uniteLigne(l)) + '</td><td class="d n">' + M(l.pu) + '</td><td class="d n">' + M(l.qte * l.pu) + '</td></tr>'; });
  const TOT = '<table class="f-tot">' + (v.remise > 0 ? ligneTot('Sous-total', M(v.brut)) + ligneTot('Remise' + (v.remiseP ? ' (' + F(v.remiseP) + ' %)' : ''), '-' + M(v.remise)) : '') + ligneTot('Montant payé', M(v.paye)) + (v.monnaie > 0 ? ligneTot('Monnaie rendue', M(v.monnaie)) : '') + (du > 0 ? ligneTot('Reste à payer', M(du)) : '') + ligneTot('Total', M(v.total), 1) + '</table>' +
    (v.tampon ? '<div class="f-tampon">' + esc(v.tampon) + '</div>' : nonPaye(v) ? '<div class="f-tampon">Livré et non payé</div>' : '');
  // totaux et signature dans le tableau, avec les 2 dernières lignes : à l'impression ils ne sont jamais seuls sur une page
  const tab = (ls, vide) => { const k = Math.max(0, ls.length - 2); return '<table class="f-tab">' + THEAD + (k ? '<tbody>' + ls.slice(0, k).join('') + '</tbody>' : '') + '<tbody class="f-der">' + ls.slice(k).join('') + (vide ? '<tr class="vide"><td></td><td></td><td></td><td></td><td></td></tr>' : '') +
    '<tr class="f-pied"><td colspan="5"><div class="f-fin">' + TOT + basFacture() + '</div></td></tr></tbody></table>'; };
  // un seul tableau : à l'impression, l'en-tête des colonnes se répète sur chaque page et les totaux restent à la fin
  const corps = tab(LN, LN.length < 8);
  ouvrir(nouveau ? 'Vente enregistrée' : 'Vente ' + v.num, cadreFacture({
    infos: [['Date d’émission', dj(v.date)], ['Émis par', (C.user(v.userId) || {}).nom || ''], ['Mode de paiement', (du > 0 ? (v.paye > 0 ? 'Acompte, reste à crédit' : 'Livré et non payé') : 'Comptant') + (v.paye > 0 && v.mode ? ' (' + v.mode + ')' : '')]].concat(v.avance > 0 ? [['Payé d’avance', M(v.avance) + ' (commande ' + v.commandeNum + ')']] : [], v.avanceCompte > 0 ? [['Avance du client utilisée', M(v.avanceCompte)]] : [], v.numAvant ? [['N° provisoire', v.numAvant]] : [], v.remplace ? [['Remplace la facture', v.remplace]] : [], v.remplaceePar ? [['Remplacée par', v.remplaceePar]] : []),
    dest: c ? [c.nom, c.tel] : ['Client de passage'], titre: 'Facture n° ' + v.num + (v.annule ? ' (annulée)' : ''), corps, sansBas: true }) + boutonsTicket(texteTicket(v)) +
    (nouveau ? '<button class="btn p large nonimp" style="margin-top:8px" data-a="fermer">Vente suivante</button>'
      : admin() && !v.annule && C.retoursValides(v.id).length ? '<p class="info nonimp" style="display:block;margin-top:8px">Cette facture a un retour : elle ne peut plus être corrigée ni annulée. ' + esc(C.blocageRetour(v.id)) + '</p>' +
        C.retoursValides(v.id).map(r => '<button class="btn large nonimp" style="margin-top:8px" data-a="ticketRetour" data-id="' + esc(r.id) + '">Voir le retour ' + esc(r.num) + '</button>').join('')
      : admin() && !v.annule ? '<button class="btn p large nonimp" style="margin-top:8px" data-a="corrigerVente" data-id="' + esc(v.id) + '">Corriger cette vente</button><button class="btn d large nonimp" style="margin-top:8px" data-a="annulerVente" data-id="' + esc(v.id) + '">Annuler cette vente</button>' : ''));
}
function ticketRecu(id) {
  const r = C.par(C.db.reglements, id), cli = r.type === 'client', t = C.tiers(r.tiersId) || {};
  const txt = [C.db.meta.shop.nom, 'Reçu de règlement ' + r.num + ' du ' + dh(r.date), (cli ? 'Client : ' : 'Fournisseur : ') + (t.nom || ''), 'Montant : ' + M(r.montant) + ' (' + r.mode + ')', 'Reste dû : ' + M(r.resteApres)].join('\n');
  const corps = '<table class="f-tab"><thead><tr><th>Désignation</th><th>Moyen de paiement</th><th>Montant</th></tr></thead><tbody><tr><td>' + esc(cli ? 'Règlement reçu du client' : 'Règlement payé au fournisseur') + (r.note ? '<br>' + esc(r.note) : '') + '</td><td class="c">' + esc(r.mode) + '</td><td class="d n">' + M(r.montant) + '</td></tr>' +
    '<tr class="vide court"><td></td><td></td><td></td></tr></tbody></table><table class="f-tot">' + ligneTot('Reste dû après ce règlement', M(r.resteApres)) + ligneTot(cli ? 'Montant reçu' : 'Montant payé', M(r.montant), 1) + '</table>';
  ouvrir('Règlement ' + r.num, cadreFacture({ infos: [['Date d’émission', dj(r.date)], ['Émis par', (C.user(r.userId) || {}).nom || '']], dest: [t.nom, t.tel], titre: 'Reçu de règlement n° ' + r.num, corps }) + boutonsTicket(txt));
}
/* Logo : dans Réglages (enregistré tout de suite) et sur l'écran de création de la boutique (gardé jusqu'à la création) */
const logoActuel = tmp => { const l = tmp ? S.logoTmp : C.db.meta.shop.logo; return logoSain(l) ? l : null; }; // seulement une image dans la page (data:image), jamais une adresse extérieure
function blocLogo(tmp) {
  const src = logoActuel(tmp);
  return '<div class="carte" id="blocLogo" style="margin-top:12px"><span class="petit doux gras">Logo sur les factures' + (tmp ? ' (facultatif)' : '') + '</span>' +
    (src ? '<img src="' + esc(src) + '" alt="Logo actuel" style="display:block;max-height:80px;max-width:200px;margin:8px 0">' : '<p class="petit doux" style="margin:6px 0 8px">Aucun logo pour l’instant.</p>') +
    '<div class="rangee"><label class="btn f" style="cursor:pointer">' + (src ? 'Changer le logo' : 'Choisir un logo') + '<input type="file" accept="image/*" data-ch="' + (tmp ? 'logoTmp' : 'logo') + '" hidden></label>' +
    (src ? '<button type="button" class="btn d f" data-a="retirerLogo" data-tmp="' + (tmp ? 1 : '') + '">Retirer</button>' : '') + '</div></div>';
}
const majBlocLogo = tmp => { const b = $('#blocLogo'); if (b) b.outerHTML = blocLogo(tmp); };
function lireLogo(el, cb) {
  const fi = el.files && el.files[0]; if (!fi) return;
  const img = new Image(), url = URL.createObjectURL(fi);
  img.onload = () => {
    const k = Math.min(1, 320 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url); const d = c.toDataURL('image/jpeg', 0.85); if (!logoSain(d)) return toast('Cette image ne peut pas être lue. Essayez un fichier JPG ou PNG.', true); cb(d);
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast('Cette image ne peut pas être lue. Essayez un fichier JPG ou PNG.', true); };
  img.src = url;
}
const formBoutiqueBase = A.formBoutique;
A.formBoutique = () => { formBoutiqueBase(); $('#modale .boite').insertAdjacentHTML('beforeend', blocLogo()); };
A.retirerLogo = d => { if (d.tmp) S.logoTmp = null; else { delete C.db.meta.shop.logo; sauver(); toast('Logo retiré'); } majBlocLogo(!!d.tmp); };
CH.logo = (v, el) => lireLogo(el, d => { C.db.meta.shop.logo = d; sauver(); majBlocLogo(); toast('Logo enregistré'); });
CH.logoTmp = (v, el) => lireLogo(el, d => { S.logoTmp = d; majBlocLogo(true); });
const vuePremiereBase = vuePremiere;
vuePremiere = () => vuePremiereBase().replace('<button class="btn p large">Créer ma boutique</button>', blocLogo(true) + '<button class="btn p large" style="margin-top:12px">Créer ma boutique</button>');
const premiereBase = FORMS.premiere;
FORMS.premiere = v => { const logo = S.logoTmp; premiereBase(v); if (logo && C.db.users.length) { C.db.meta.shop.logo = logo; S.logoTmp = null; sauver(true); } };
