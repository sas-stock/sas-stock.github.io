/* SAS STOCK — données et règles de gestion (stock, ventes, achats, caisse, rapports) */
(function (root) {
  'use strict';
  var C = { db: null };

  C.vide = function () {
    return { v: 1,
      meta: { shop: { nom: '', tel: '', adresse: '', pied: 'Merci de votre confiance.' },
              opt: { venteSansStock: false, prixLibre: false, remiseCaisse: false }, seq: { V: 0, A: 0, R: 0, T: 0, C: 0 }, sauvegarde: 0, cree: Date.now() },
      users: [], depots: [], familles: [], articles: [], stock: {}, tiers: [],
      ventes: [], achats: [], reglements: [], depenses: [], mouvements: [], retours: [], commandes: [], tresor: [] };
  };
  C.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };

  /* ---------- index en mémoire (vitesse) ----------
     Les soldes et les rapports étaient recalculés à chaque affichage, en parcourant
     toutes les ventes pour chaque client : sur une grosse boutique l'application
     passait plus d'une seconde par écran. On les calcule maintenant en une passe et
     on les garde jusqu'à la prochaine modification. */
  C.rev = 0;
  C.V = '2.18.0'; // version de ce fichier (contrôlée au démarrage)
  var _soldes = null, _rapports = {}, _sig = '', _vieuxD = null, _vieuxJ = null;
  C.touche = function () { C.rev++; _soldes = null; _rapports = {}; _vieuxD = _vieuxJ = null; };
  C.modifie = C.modifie || function () {}; // la synchro (ui3.js) note les enregistrements modifiés sur place
  function signature() {
    var d = C.db;
    if (!d) return '';
    return d.ventes.length + '.' + d.achats.length + '.' + d.reglements.length + '.' + d.depenses.length + '.' +
      d.mouvements.length + '.' + d.tiers.length + '.' + d.articles.length + '.' + d.users.length + '.' + d.depots.length + '.' + d.familles.length + '.' + (d.retours || []).length + '.' + (d.commandes || []).length + '.' + C.rev;
  }
  function frais() { // vide les index si la base a changé sans passer par C.touche (synchro, restauration)
    var g = signature();
    if (g !== _sig) { _sig = g; _soldes = null; _rapports = {}; _vieuxD = _vieuxJ = null; }
  }
  C.sig = signature;
  C.soldes = function () { // tous les soldes en une seule passe
    frais();
    if (_soldes) return _soldes;
    var s = {}, d = C.db;
    d.tiers.forEach(function (t) { var x = 0; (t.dettes || []).forEach(function (y) { x += y.montant; }); s[t.id] = x; });
    d.ventes.forEach(function (v) { if (!v.annule && v.clientId && s[v.clientId] != null) s[v.clientId] += v.total - v.paye + (v.avanceCompte || 0); });
    C.listeCommandes().forEach(function (k) { if (k.avance > 0 && s[k.clientId] != null) s[k.clientId] -= k.avance; }); // reste d'une commande gardé en avance
    d.achats.forEach(function (a) { if (!a.annule && a.fournisseurId && s[a.fournisseurId] != null) s[a.fournisseurId] += a.total - a.paye; });
    C.listeRetours().forEach(function (r) { var av = C.partsRetour(r).avoir; if (!r.annule && av && r.clientId && s[r.clientId] != null) s[r.clientId] -= av; });
    d.reglements.forEach(function (r) { if (s[r.tiersId] != null) s[r.tiersId] -= r.montant; });
    _soldes = s;
    return s;
  };
  /* Le plus ancien montant encore dû, par client, en une passe.
     C.vieuxCreditsD() rend l'opération entière (date, reste dû, n° de facture) : les
     relances citent la facture au client. C.vieuxCredits() n'en garde que les dates.
     Les deux sont mémorisés : notif.js les interroge une fois par client impayé. */
  function calculVieux() {
    var parCli = {}, regle = {}, out = {};
    function ajoute(id, date, du, num) { if (du > 0) (parCli[id] || (parCli[id] = [])).push({ date: date, du: du, num: num || null }); }
    C.db.ventes.forEach(function (v) { if (!v.annule && v.clientId) { ajoute(v.clientId, v.date, v.total - v.paye, v.num); if (v.avanceCompte > 0) regle[v.clientId] = (regle[v.clientId] || 0) - v.avanceCompte; } });
    C.listeCommandes().forEach(function (k) { if (k.avance > 0) regle[k.clientId] = (regle[k.clientId] || 0) + k.avance; });
    C.db.tiers.forEach(function (t) { (t.dettes || []).forEach(function (d) { ajoute(t.id, d.date, d.montant, null); }); });
    C.db.reglements.forEach(function (r) { regle[r.tiersId] = (regle[r.tiersId] || 0) + r.montant; });
    C.listeRetours().forEach(function (r) { var av = C.partsRetour(r).avoir; if (!r.annule && av && r.clientId) regle[r.clientId] = (regle[r.clientId] || 0) + av; });
    Object.keys(parCli).forEach(function (id) {
      var reste = regle[id] || 0, L = parCli[id].sort(function (a, b) { return a.date - b.date; });
      for (var i = 0; i < L.length; i++) { if (reste >= L[i].du) { reste -= L[i].du; continue; } out[id] = L[i]; return; }
    });
    return out;
  }
  C.vieuxCreditsD = function () { frais(); if (!_vieuxD) _vieuxD = calculVieux(); return _vieuxD; };
  C.vieuxCredits = function () {
    frais();
    if (!_vieuxJ) { var d = C.vieuxCreditsD(); _vieuxJ = {}; Object.keys(d).forEach(function (k) { _vieuxJ[k] = d[k].date; }); }
    return _vieuxJ;
  };
  function err(m) { var e = new Error(m); e.metier = true; return e; }
  /* quantités au millième, montants au franc (0,1 + 0,2 ne fait pas exactement 0,3 en JavaScript) */
  function r3(x) { return Math.round(x * 1000) / 1000; }
  C.r3 = r3;
  C.fmt = function (x) { // nombre écrit à la française dans les messages : 40,5 ; 1 500
    x = Math.round((x || 0) * 1000) / 1000; var neg = x < 0, p = String(Math.abs(x)).split('.');
    return (neg ? '-' : '') + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (p[1] ? ',' + p[1] : '');
  };
  var fmt = C.fmt;
  /* unités qui ne se coupent pas : la quantité doit être un nombre entier (un article sans unité garde l'ancien comportement) */
  C.UNITES_ENTIERES = ['pièce', 'paire', 'jeu', 'carton', 'paquet', 'sac', 'bidon', 'rouleau'];
  C.uniteEntiere = function (a) { return !!(a && a.unite && C.UNITES_ENTIERES.indexOf(a.unite) >= 0); };
  function verifEntier(a, q) {
    if (C.uniteEntiere(a) && !Number.isInteger(r3(q))) throw err(a.nom + ' se vend par ' + a.unite + ' : indiquez un nombre entier (pas ' + fmt(q) + ').');
  }
  function par(liste, id) { for (var i = 0; i < liste.length; i++) if (liste[i].id === id) return liste[i]; return null; }
  C.par = par;
  /* Retrouver un article par son identifiant parcourait toute la liste : sur un rapport
     de plusieurs milliers de lignes cela faisait des millions de comparaisons. */
  var _idx = {}, _idxSig = null;
  /* 2.16.0 : l'index d'une liste ne dépend que de cette liste. Avant, une signature de toute la
     boutique était refaite à chaque appel (trois fois par ligne de vente dans un rapport). */
  var _idxK = {};
  function index(nom) {
    var d = C.db, L = d[nom], k = _idxK[nom], m = _idx[nom];
    if (!m || !k || k[0] !== d || k[1] !== C.rev || k[2] !== L || k[3] !== L.length) {
      m = _idx[nom] = Object.create(null); L.forEach(function (x) { m[x.id] = x; }); _idxK[nom] = [d, C.rev, L, L.length];
    }
    return m;
  }
  C.article = function (id) { return index('articles')[id] || null; };
  C.tiers = function (id) { return index('tiers')[id] || null; };
  C.user = function (id) { return index('users')[id] || null; };
  C.depot = function (id) { return index('depots')[id] || null; };
  C.famille = function (id) { return index('familles')[id] || null; };
  C.numero = function (p) { var n = (C.db.meta.seq[p] || 0) + 1; C.db.meta.seq[p] = n; return p + '-' + String(n).padStart(5, '0'); };
  C.listeRetours = function () { return C.db.retours || (C.db.retours = []); }; // anciennes boutiques : la liste n'existe pas encore
  C.listeCommandes = function () { // « payé non livré » (2.13.0) : anciennes boutiques sans la liste
    if (!C.db.commandes) C.db.commandes = [];
    if (C.db.meta && C.db.meta.seq && C.db.meta.seq.C == null) C.db.meta.seq.C = 0;
    return C.db.commandes;
  };
  C.dispoCommande = function (k) { var r = 0; (k.rendus || []).forEach(function (x) { r += x.montant; }); return Math.max(0, k.paye - r); }; // argent du client encore sur la commande
  C.avanceClient = function (cid) { var s = C.solde(cid); return s < 0 ? -s : 0; };

  /* ---------- stock ---------- */
  C.qte = function (aid, did) { return (C.db.stock[aid] || {})[did] || 0; };
  C.sorties = function (l, dep) { // [[dépôt, quantité], …] d'où sort (ou revient) une ligne ; sans répartition : tout le dépôt de la pièce
    if (l.rep) { var r = []; for (var d in l.rep) if (l.rep[d] > 0) r.push([d, l.rep[d]]); if (r.length) return r; }
    return [[dep, l.qte]];
  };
  C.qteTot = function (aid) { var s = C.db.stock[aid] || {}, t = 0; for (var k in s) t += s[k]; return t; };
  function mouv(aid, did, qte, type, ref, userId, date, note, id) {
    C.touche();
    /* 2.15.0 : une annulation a un identifiant fixe (pièce + ligne + dépôt). Si la même pièce est
       annulée sur deux appareils pendant une coupure, c'est le même mouvement : la marchandise
       ne revient qu'une fois en stock. */
    if (id && C.db.mouvements.some(function (m) { return m.id === id; })) return;
    var s = C.db.stock[aid] || (C.db.stock[aid] = {});
    s[did] = r3((s[did] || 0) + qte);
    C.db.mouvements.push({ id: id || C.uid(), date: date || Date.now(), userId: userId, articleId: aid, depotId: did, qte: qte, apres: s[did], type: type, ref: ref || '', note: note || '' });
  }
  C.transferer = function (aid, de, vers, qte, userId) {
    if (!(qte > 0)) throw err('Indiquez une quantité à transférer.');
    qte = r3(qte);
    if (de === vers) throw err('Choisissez deux dépôts différents.');
    if (C.qte(aid, de) < qte - 1e-9) throw err('Stock insuffisant dans ' + C.depot(de).nom + ' : ' + fmt(C.qte(aid, de)) + ' disponible(s).');
    var ref = 'Vers ' + C.depot(vers).nom, d = Date.now();
    mouv(aid, de, -qte, 'transfert', ref, userId, d);
    mouv(aid, vers, qte, 'transfert', 'De ' + C.depot(de).nom, userId, d);
  };
  C.ajuster = function (aid, did, nouvelle, motif, userId) {
    if (!(nouvelle >= 0)) throw err('La quantité comptée doit être 0 ou plus.');
    var ecart = r3(nouvelle - C.qte(aid, did));
    if (ecart === 0) throw err('La quantité comptée est identique au stock actuel.');
    mouv(aid, did, ecart, 'ajustement', motif || 'Inventaire', userId);
  };

  /* ---------- ventes ---------- */
  C.calcRemise = function (brut, r) { // r = { t: 'f' (francs) ou 'p' (pourcentage), v: valeur }
    if (!r || !(r.v > 0)) return 0;
    if (r.t === 'p' && r.v > 100) throw err('La remise ne peut pas dépasser 100 %.');
    var m = Math.round(r.t === 'p' ? brut * r.v / 100 : r.v);
    if (m > brut) throw err('La remise (' + m + ') dépasse le montant de la vente (' + brut + ').');
    return m;
  };
  C.creerVente = function (o) {
    C.touche();
    if (!o.lignes || !o.lignes.length) throw err('Ajoutez au moins un article.');
    var total = 0, besoin = {}, lignes = [];
    o.lignes.forEach(function (l) {
      if (l.libre) { // article saisi à la main, hors stock
        var nm = String(l.nom || '').trim();
        if (!nm) throw err('Indiquez le nom de l’article hors stock.');
        if (!(r3(l.qte) > 0)) throw err('Quantité invalide pour ' + nm + '.');
        if (!(l.pu >= 0)) throw err('Indiquez le prix unitaire de ' + nm + '.');
        total += Math.round(r3(l.qte) * l.pu);
        lignes.push({ articleId: '', libre: true, nom: nm, qte: r3(l.qte), pu: l.pu, pa: 0 });
        return;
      }
      var a = C.article(l.articleId);
      if (!a) throw err('Article introuvable.');
      if (!(r3(l.qte) > 0)) throw err('Quantité invalide pour ' + a.nom + '.');
      verifEntier(a, l.qte);
      if (!(l.pu >= 0)) throw err('Prix invalide pour ' + a.nom + '.');
      var rp = null;
      if (l.rep) { // quantités réparties entre plusieurs dépôts
        var somme = 0; rp = {};
        for (var d in l.rep) {
          var q = Math.round(l.rep[d] * 1000) / 1000;
          if (!(q > 0)) continue;
          if (!C.depot(d)) throw err('Dépôt introuvable pour ' + a.nom + '.');
          rp[d] = q; somme += q;
        }
        if (Math.abs(somme - l.qte) > 1e-6) throw err('Répartition par dépôt incorrecte pour ' + a.nom + '.');
        var ks = Object.keys(rp); if (!ks.length || (ks.length === 1 && ks[0] === o.depotId)) rp = null;
      }
      var nl = { articleId: a.id, nom: a.nom, qte: r3(l.qte), pu: l.pu, pa: a.pa || 0 };
      if (a.unite) nl.unite = a.unite; // l'unité de la facture ne change plus si l'article change ensuite
      if (l.lot) nl.lot = l.lot;
      if (rp) nl.rep = rp;
      C.sorties(nl, o.depotId).forEach(function (x) { var k = a.id + '|' + x[0]; besoin[k] = (besoin[k] || 0) + x[1]; });
      total += Math.round(nl.qte * l.pu); // chaque ligne arrondie au franc, comme sur la facture
      lignes.push(nl);
    });
    if (!C.db.meta.opt.venteSansStock) for (var k in besoin) {
      var aid = k.split('|')[0], did = k.slice(aid.length + 1), dispo = C.qte(aid, did);
      if (dispo < besoin[k] - 1e-9) throw err('Stock insuffisant pour ' + C.article(aid).nom + (did !== o.depotId ? ' dans ' + C.depot(did).nom : '') + ' : ' + fmt(dispo) + ' disponible(s).');
    }
    var brut = total, rem = C.calcRemise(brut, o.remise);
    total = brut - rem;
    var cmd = null, av = 0, avC = 0; // déjà payé : par la commande retirée, ou par l'avance du client
    if (o.commandeId) {
      cmd = par(C.listeCommandes(), o.commandeId);
      if (!cmd || cmd.statut !== 'attente') throw err('Cette commande n’est plus en attente de retrait.');
      if ((o.clientId || '') !== cmd.clientId) throw err('Le retrait doit se faire au nom du client de la commande.');
      av = Math.min(C.dispoCommande(cmd), total);
    } else if (o.avanceCompte && o.clientId) avC = Math.min(C.avanceClient(o.clientId), total);
    var dejaPaye = av + avC;
    var recu = o.recu == null ? total - dejaPaye : o.recu;
    if (!(recu >= 0)) throw err('Montant reçu invalide.');
    var paye = Math.min(dejaPaye + recu, total);
    if (paye < total && !o.clientId) throw err('Vente à crédit : choisissez un client pour suivre son impayé.');
    var v = { id: C.uid(), num: C.numero('V'), date: o.date || Date.now(), userId: o.userId, clientId: o.clientId || '', depotId: o.depotId,
              lignes: lignes, total: total, paye: paye, recu: recu, monnaie: Math.max(0, recu - (total - dejaPaye)), annule: false };
    if (cmd) { v.avance = av; v.commandeId = cmd.id; v.commandeNum = cmd.num; }
    if (avC > 0) v.avanceCompte = avC;
    if (rem > 0) { v.brut = brut; v.remise = rem; if (o.remise && o.remise.t === 'p') v.remiseP = o.remise.v; }
    if (o.remplace) v.remplace = o.remplace;
    if (paye > 0) v.mode = o.mode || 'Espèces';
    lignes.forEach(function (l) { if (!l.libre) C.sorties(l, o.depotId).forEach(function (x) { mouv(l.articleId, x[0], -x[1], 'vente', v.num, o.userId, v.date); }); });
    C.db.ventes.push(v);
    if (cmd) { // la commande est retirée : le reste éventuel est gardé en avance (par défaut) ou rendu
      var reste = Math.round(C.dispoCommande(cmd) - av);
      cmd.statut = 'livree'; cmd.venteId = v.id; cmd.venteNum = v.num; cmd.livreLe = v.date; cmd.livrePar = o.userId;
      if (reste > 0) { if (o.reste === 'rendre') (cmd.rendus || (cmd.rendus = [])).push({ date: Date.now(), montant: reste, userId: o.userId, venteId: v.id }); else cmd.avance = reste; }
    }
    return v;
  };
  /* Une facture qui a un retour valide ne peut être ni annulée ni corrigée : le stock reviendrait
     deux fois et le remboursement resterait compté. Il faut d'abord annuler le retour. */
  C.retoursValides = function (vid) { return C.listeRetours().filter(function (r) { return !r.annule && r.venteId === vid; }); };
  C.blocageRetour = function (vid) {
    var L = C.retoursValides(vid).map(function (r) { return r.num; });
    return L.length ? 'Annulez d’abord ' + (L.length > 1 ? 'les retours ' : 'le retour ') + L.join(', ') + '.' : '';
  };
  C.annulerVente = function (id, userId) {
    C.touche();
    var v = par(C.db.ventes, id);
    if (!v || v.annule) throw err('Vente déjà annulée.');
    var bloque = C.blocageRetour(v.id);
    if (bloque) throw err('Cette facture a un retour. ' + bloque);
    v.annule = true; v.annulePar = userId; v.annuleLe = Date.now(); C.modifie(v);
    v.lignes.forEach(function (l, i) { if (!l.libre) C.sorties(l, v.depotId).forEach(function (x) { mouv(l.articleId, x[0], x[1], 'annulation', v.num, userId, null, null, 'an-' + v.id + '-' + i + '-' + x[0]); }); });
    var k = v.commandeId && par(C.listeCommandes(), v.commandeId);
    if (k && k.venteId === v.id) { // la marchandise est de nouveau « payée non livrée »
      k.statut = 'attente'; delete k.venteId; delete k.venteNum; delete k.livreLe; delete k.livrePar; delete k.avance;
      if (k.rendus) k.rendus.forEach(function (x) { if (x.venteId === v.id) x.venteAnnulee = true; });
    }
  };

  /* ---------- retours et remboursements ---------- */
  C.dejaRetourne = function (vid) { // quantités déjà reprises, par numéro de ligne de la facture
    var q = {};
    C.listeRetours().forEach(function (r) {
      if (r.annule || r.venteId !== vid) return;
      r.lignes.forEach(function (l) { q[l.i] = r3((q[l.i] || 0) + l.qte); });
    });
    return q;
  };
  /* Montant d'un retour : la remise de la facture s'applique aussi au retour. On ne rembourse
     jamais plus que ce qui reste de la facture, et quand tout est repris on rend exactement ce reste
     (sinon trois retours de 1 sur une facture de 2 000 F remboursaient 667 + 667 + 667 = 2 001 F). */
  C.montantRetour = function (v, q) { // q = { numéro de ligne : quantité reprise }
    var brut = 0, deja = C.dejaRetourne(v.id), deja2 = 0, tout = true;
    v.lignes.forEach(function (l, i) {
      var x = r3(q[i] || 0); if (x > 0) brut += Math.round(x * l.pu);
      if (r3((deja[i] || 0) + x) < r3(l.qte) - 1e-9) tout = false;
    });
    C.listeRetours().forEach(function (r) { if (!r.annule && r.venteId === v.id) deja2 += r.total; });
    var reste = Math.max(0, v.total - deja2), t = v.remise > 0 && v.brut > 0 ? Math.round(brut * v.total / v.brut) : brut;
    return tout ? reste : Math.min(t, reste);
  };
  /* Un retour peut être payé en deux parts : des espèces (l'argent sort de la caisse) et une
     déduction de ce que le client doit. r.especes n'existe que quand il y a les deux. */
  C.partsRetour = function (r) {
    if (r.especes != null) return { especes: r.especes, avoir: r.total - r.especes };
    return r.mode === 'avoir' ? { especes: 0, avoir: r.total } : { especes: r.total, avoir: 0 };
  };
  /* Ce que le client a vraiment payé sur la facture et qu'on peut encore lui rendre en espèces :
     le reste de la facture, moins ce qu'il doit encore dessus (sans dépasser ce qu'il doit en tout).
     Sans règlement ni avance ailleurs, c'est « payé − retours déjà remboursés en espèces ». */
  C.dettesFacture = function (v) { // ce que le client doit encore sur cette facture
    if (!v.clientId) return 0;
    var A = 0; C.retoursValides(v.id).forEach(function (r) { A += C.partsRetour(r).avoir; });
    return Math.max(0, Math.min(v.total - v.paye - A, C.solde(v.clientId)));
  };
  C.especesPossibles = function (v) {
    var deja = 0; C.retoursValides(v.id).forEach(function (r) { deja += r.total; });
    return Math.max(0, v.total - deja - C.dettesFacture(v));
  };
  C.partageRetour = function (v, total, mode) { // { especes, avoir } d'un nouveau retour
    var esp;
    if (mode === 'avoir') esp = Math.max(0, total - Math.max(0, C.solde(v.clientId))); // la dette d'abord, le reste en espèces
    else esp = Math.min(total, C.especesPossibles(v)); // espèces plafonnées, le reste déduit de la dette
    return { especes: esp, avoir: total - esp };
  };
  C.retourner = function (o) {
    C.touche();
    var v = par(C.db.ventes, o.venteId);
    if (!v) throw err('Facture introuvable.');
    if (v.annule) throw err('Cette facture est annulée : il n’y a plus rien à reprendre.');
    var deja = C.dejaRetourne(v.id), brut = 0, lignes = [];
    (o.lignes || []).forEach(function (x) {
      var l = v.lignes[x.i];
      if (!l) throw err('Ligne introuvable sur la facture.');
      if (!(r3(x.qte) > 0)) return;
      var qx = r3(x.qte), reste = r3(l.qte - (deja[x.i] || 0));
      if (qx > reste + 1e-9) throw err('Pour ' + l.nom + ' : ' + fmt(reste) + ' au maximum (le reste a déjà été repris).');
      brut += Math.round(qx * l.pu);
      var nl = { i: x.i, articleId: l.articleId, libre: !!l.libre, nom: l.nom, qte: qx, pu: l.pu, pa: l.pa || 0 };
      if (l.rep && !o.depotId) { // chaque quantité revient dans le dépôt d'où elle est sortie
        var dejaD = {};
        C.listeRetours().forEach(function (r0) { if (r0.annule || r0.venteId !== v.id) return;
          r0.lignes.forEach(function (y) { if (String(y.i) === String(x.i)) C.sorties(y, r0.depotId).forEach(function (s) { dejaD[s[0]] = (dejaD[s[0]] || 0) + s[1]; }); }); });
        var rr = {}, reste2 = qx;
        C.sorties(l, v.depotId).forEach(function (s) { var c = Math.min(reste2, Math.max(0, Math.round((s[1] - (dejaD[s[0]] || 0)) * 1000) / 1000)); if (c > 0) { rr[s[0]] = c; reste2 = Math.round((reste2 - c) * 1000) / 1000; } });
        if (reste2 > 0) rr[v.depotId] = (rr[v.depotId] || 0) + reste2;
        var kr = Object.keys(rr); if (!(kr.length === 1 && kr[0] === v.depotId)) nl.rep = rr;
      }
      lignes.push(nl);
    });
    if (!lignes.length) throw err('Indiquez la quantité reprise pour au moins un article.');
    var qr = {}; lignes.forEach(function (l) { qr[l.i] = r3((qr[l.i] || 0) + l.qte); });
    var total = C.montantRetour(v, qr); // la remise de la facture s'applique aussi au retour, sans dépasser ce qui reste
    var mode = o.mode === 'avoir' ? 'avoir' : 'espece';
    if (mode === 'avoir') {
      if (!v.clientId) throw err('Sans client enregistré, le remboursement doit se faire en espèces.');
      var du = C.solde(v.clientId);
      if (du <= 0) throw err('Ce client ne doit rien : remboursez en espèces.');
    }
    var parts = C.partageRetour(v, total, mode);
    if (parts.avoir > 0 && !v.clientId) throw err('Sans client enregistré, le remboursement doit se faire en espèces.');
    if (total > 0) mode = parts.especes === 0 ? 'avoir' : parts.avoir === 0 ? 'espece' : mode;
    var r = { id: C.uid(), num: C.numero('T'), date: o.date || Date.now(), userId: o.userId, venteId: v.id, venteNum: v.num,
              clientId: v.clientId || '', depotId: o.depotId || v.depotId, lignes: lignes, total: total, mode: mode, motif: o.motif || '', annule: false };
    if (parts.especes > 0 && parts.avoir > 0) r.especes = parts.especes;
    lignes.forEach(function (l) { if (!l.libre) C.sorties(l, r.depotId).forEach(function (x) { mouv(l.articleId, x[0], x[1], 'retour', r.num, o.userId, r.date); }); });
    C.listeRetours().push(r);
    return r;
  };
  C.annulerRetour = function (id, userId) {
    C.touche();
    var r = par(C.listeRetours(), id);
    if (!r || r.annule) throw err('Retour déjà annulé.');
    r.lignes.forEach(function (l) { if (!l.libre) C.sorties(l, r.depotId).forEach(function (x) { if (C.qte(l.articleId, x[0]) < x[1]) throw err('Impossible : ' + l.nom + ' est déjà reparti de ' + (x[0] === r.depotId || !C.depot(x[0]) ? 'ce dépôt' : C.depot(x[0]).nom) + '.'); }); });
    r.annule = true; r.annulePar = userId; r.annuleLe = Date.now(); C.modifie(r);
    r.lignes.forEach(function (l, i) { if (!l.libre) C.sorties(l, r.depotId).forEach(function (x) { mouv(l.articleId, x[0], -x[1], 'annulation', r.num, userId, null, null, 'an-' + r.id + '-' + i + '-' + x[0]); }); });
  };

  C.remplacerVente = function (id, o) { // corriger une facture : annule l'ancienne et crée la nouvelle, ou ne change rien en cas d'erreur
    var v = par(C.db.ventes, id);
    if (!v || v.annule) throw err('Cette vente est déjà annulée.');
    var nMouv = C.db.mouvements.length, seq = C.db.meta.seq.V, kAvant = v.commandeId && par(C.listeCommandes(), v.commandeId), kCopie = kAvant && JSON.stringify(kAvant);
    C.annulerVente(id, o.userId);
    try {
      /* la facture corrigée garde la date et le vendeur d'origine : la caisse de ce jour-là et celle du
         caissier ne changent pas ; on note qui a corrigé et quand */
      var o2 = Object.assign({}, o, { remplace: v.num, date: v.date, userId: v.userId || o.userId });
      var n = C.creerVente(o2); n.corrigePar = o.userId; n.corrigeLe = Date.now(); C.modifie(n);
      v.remplaceePar = n.num; C.modifie(v); return n;
    }
    catch (e) {
      C.touche(); // les index (soldes, rapports) ont pu être calculés pendant l'essai : on les refait
      C.db.mouvements.splice(nMouv).forEach(function (m) { C.db.stock[m.articleId][m.depotId] -= m.qte; });
      v.annule = false; delete v.annulePar; delete v.annuleLe; C.modifie(v); C.db.meta.seq.V = seq;
      if (kAvant) { var kk = JSON.parse(kCopie); Object.keys(kAvant).forEach(function (x) { delete kAvant[x]; }); Object.assign(kAvant, kk); }
      throw e;
    }
  };

  /* ---------- payé non livré (2.13.0) ----------
     Le client paie aujourd'hui et récupère plus tard : l'argent entre en caisse, le stock ne bouge pas.
     Le jour du retrait, une vraie vente est créée (C.creerVente avec commandeId) : c'est elle qui sort le stock. */
  C.creerCommande = function (o) {
    C.touche();
    if (!o.lignes || !o.lignes.length) throw err('Ajoutez au moins un article.');
    if (!o.clientId || !C.tiers(o.clientId)) throw err('Payé non livré : choisissez le client à qui appartient la marchandise.');
    var total = 0, lignes = [];
    o.lignes.forEach(function (l) {
      if (l.libre) {
        var nm = String(l.nom || '').trim();
        if (!nm) throw err('Indiquez le nom de l’article hors stock.');
        if (!(r3(l.qte) > 0)) throw err('Quantité invalide pour ' + nm + '.');
        if (!(l.pu >= 0)) throw err('Indiquez le prix unitaire de ' + nm + '.');
        total += Math.round(r3(l.qte) * l.pu); lignes.push({ articleId: '', libre: true, nom: nm, qte: r3(l.qte), pu: l.pu, pa: 0 }); return;
      }
      var a = C.article(l.articleId);
      if (!a) throw err('Article introuvable.');
      if (!(r3(l.qte) > 0)) throw err('Quantité invalide pour ' + a.nom + '.');
      verifEntier(a, l.qte);
      if (!(l.pu >= 0)) throw err('Prix invalide pour ' + a.nom + '.');
      total += Math.round(r3(l.qte) * l.pu); lignes.push({ articleId: a.id, nom: a.nom, qte: r3(l.qte), pu: l.pu, pa: a.pa || 0 });
    });
    var brut = total, rem = C.calcRemise(brut, o.remise); total = brut - rem;
    var recu = o.recu == null ? total : o.recu;
    if (!(recu > 0)) throw err('Payé non livré : indiquez le montant que le client a payé.');
    var paye = Math.min(recu, total);
    C.listeCommandes();
    var k = { id: C.uid(), num: C.numero('C'), date: o.date || Date.now(), userId: o.userId, clientId: o.clientId, lignes: lignes,
              total: total, paye: paye, recu: recu, monnaie: Math.max(0, recu - total), mode: o.mode || 'Espèces', statut: 'attente' };
    if (rem > 0) { k.brut = brut; k.remise = rem; if (o.remise && o.remise.t === 'p') k.remiseP = o.remise.v; }
    C.db.commandes.push(k);
    return k;
  };
  C.annulerCommande = function (id, userId, choix) { // le client ne veut plus la marchandise : son argent est gardé en avance ou rendu
    C.touche();
    var k = par(C.listeCommandes(), id);
    if (!k || k.statut !== 'attente') throw err('Cette commande n’est plus en attente.');
    var d = C.dispoCommande(k);
    k.statut = 'annulee'; k.annuleLe = Date.now(); k.annulePar = userId;
    if (d > 0) { if (choix === 'rendre') (k.rendus || (k.rendus = [])).push({ date: k.annuleLe, montant: d, userId: userId }); else k.avance = d; }
    return k;
  };
  C.reserves = function (sauf) { // quantités payées non livrées, par article (pour avertir à la caisse)
    var r = {};
    C.listeCommandes().forEach(function (k) {
      if (k.statut !== 'attente' || k.id === sauf) return;
      k.lignes.forEach(function (l) { if (!l.libre) (r[l.articleId] || (r[l.articleId] = [])).push({ k: k, qte: l.qte }); });
    });
    return r;
  };

  /* ---------- achats (bons de livraison) ---------- */
  C.creerAchat = function (o) {
    C.touche();
    if (!o.lignes || !o.lignes.length) throw err('Ajoutez au moins un article.');
    if (!o.fournisseurId) throw err('Choisissez un fournisseur.');
    var total = 0, lignes = [];
    o.lignes.forEach(function (l) {
      var a = C.article(l.articleId);
      if (!(r3(l.qte) > 0)) throw err('Quantité invalide pour ' + a.nom + '.');
      if (!(l.pu >= 0)) throw err('Prix invalide pour ' + a.nom + '.');
      total += Math.round(r3(l.qte) * l.pu); lignes.push({ articleId: a.id, nom: a.nom, qte: r3(l.qte), pu: l.pu });
    });
    var paye = o.paye == null ? total : o.paye;
    if (!(paye >= 0) || paye > total) throw err('Le montant payé doit être compris entre 0 et ' + total + '.');
    var ac = { id: C.uid(), num: C.numero('A'), date: o.date || Date.now(), userId: o.userId, fournisseurId: o.fournisseurId, depotId: o.depotId,
               ref: o.ref || '', lignes: lignes, total: total, paye: paye, annule: false };
    if (paye > 0 && o.mode && o.mode !== 'Espèces') ac.mode = o.mode;
    lignes.forEach(function (l) { // coût moyen pondéré
      var a = C.article(l.articleId), avant = Math.max(0, C.qteTot(a.id));
      l.paAvant = a.pa || 0;
      a.pa = Math.round((avant * (a.pa || 0) + l.qte * l.pu) / (avant + l.qte));
      l.paApres = a.pa; // pour savoir à l'annulation si le prix n'a pas changé depuis
      mouv(a.id, o.depotId, l.qte, 'achat', ac.num, o.userId, ac.date);
    });
    C.db.achats.push(ac);
    return ac;
  };
  C.annulerAchat = function (id, userId) {
    C.touche();
    var ac = par(C.db.achats, id);
    if (!ac || ac.annule) throw err('Achat déjà annulé.');
    ac.lignes.forEach(function (l) {
      if (C.qte(l.articleId, ac.depotId) < l.qte) throw err('Impossible : une partie de ' + l.nom + ' a déjà quitté ce dépôt.');
    });
    /* le prix d'achat moyen revient comme avant l'achat : prix d'avant si c'est le dernier achat de
       l'article et que le prix n'a pas été changé depuis, sinon on retire l'achat de la moyenne pondérée */
    var qRestant = {};
    for (var j = ac.lignes.length - 1; j >= 0; j--) {
      var l = ac.lignes[j], a = C.article(l.articleId); if (!a) continue;
      if (qRestant[a.id] == null) qRestant[a.id] = Math.max(0, C.qteTot(a.id));
      var Q = qRestant[a.id], apres = r3(Q - l.qte);
      var dernier = !C.db.achats.some(function (x) { return x !== ac && !x.annule && x.date >= ac.date && x.lignes.some(function (y) { return y.articleId === a.id; }); });
      if (dernier && l.paAvant != null && (l.paApres == null || a.pa === l.paApres)) a.pa = l.paAvant;
      else if (apres > 0) {
        var x2 = (Q * (a.pa || 0) - l.qte * (l.pu + (l.fr || 0))) / apres; // l.fr : part des frais comptée dans le prix d'achat (2.18.0)
        if (isFinite(x2) && x2 >= 0) a.pa = Math.round(x2); else if (l.paAvant != null) a.pa = l.paAvant; // calcul impossible : prix d'avant l'achat
      } else if (l.paAvant != null) a.pa = l.paAvant;
      qRestant[a.id] = Math.max(0, apres);
    }
    ac.annule = true; ac.annulePar = userId; ac.annuleLe = Date.now(); C.modifie(ac);
    ac.lignes.forEach(function (l, i) { mouv(l.articleId, ac.depotId, -l.qte, 'annulation', ac.num, userId, null, null, 'an-' + ac.id + '-' + i); });
  };

  /* ---------- règlements, dépenses, soldes ---------- */
  C.solde = function (tid) { var s = C.soldes()[tid]; return s == null ? 0 : s; };
  C.regler = function (o) {
    C.touche();
    var t = C.tiers(o.tiersId);
    if (!t) throw err('Tiers introuvable.');
    if (!(o.montant > 0)) throw err('Indiquez un montant.');
    var du = C.solde(t.id);
    if (o.montant > du) throw err('Le montant dépasse le reste dû (' + du + ').');
    var r = { id: C.uid(), num: C.numero('R'), date: Date.now(), userId: o.userId, tiersId: t.id, type: t.type, montant: o.montant, mode: o.mode || 'Espèces', note: o.note || '', resteApres: du - o.montant };
    C.db.reglements.push(r);
    return r;
  };
  C.ajouterDette = function (o) {
    C.touche();
    var t = C.tiers(o.tiersId);
    if (!t) throw err('Tiers introuvable.');
    if (!(o.montant > 0)) throw err('Indiquez un montant.');
    var d = { id: C.uid(), date: o.date || Date.now(), montant: o.montant, note: o.note || '', userId: o.userId };
    t.dettes = (t.dettes || []).concat([d]);
    return d;
  };
  C.retirerDette = function (tid, did) {
    C.touche();
    var t = C.tiers(tid), d = t && (t.dettes || []).find(function (x) { return x.id === did; });
    if (!d) throw err('Somme introuvable.');
    if (C.solde(tid) - d.montant < 0) throw err('Impossible : des règlements ont déjà été enregistrés sur cette somme.');
    t.dettes = t.dettes.filter(function (x) { return x.id !== did; });
  };
  C.depenser = function (o) {
    C.touche();
    if (!o.libelle) throw err('Indiquez le motif de la dépense.');
    if (!(o.montant > 0)) throw err('Indiquez un montant.');
    var d = { id: C.uid(), date: o.date || Date.now(), userId: o.userId, libelle: o.libelle, categorie: o.categorie || 'Divers', montant: o.montant };
    if (o.mode && o.mode !== 'Espèces') d.mode = o.mode;
    if (o.beneficiaire) d.beneficiaire = o.beneficiaire;
    if (o.paye === false) d.paye = false; // dépense pas encore payée : elle compte dans les charges, pas encore dans la caisse
    C.db.depenses.push(d); return d;
  };
  C.payerDepense = function (id, o) {
    C.touche();
    var d = par(C.db.depenses, id);
    if (!d || d.annule) throw err('Dépense introuvable.');
    if (d.paye !== false) throw err('Cette dépense est déjà payée.');
    d.paye = true; d.payeLe = o.date || Date.now(); d.payePar = o.userId; if (o.mode && o.mode !== 'Espèces') d.mode = o.mode; else delete d.mode; C.modifie(d);
    return d;
  };
  C.annulerDepense = function (id, userId) { // une dépense n'est jamais effacée : elle est annulée, avec qui et quand
    C.touche();
    var d = par(C.db.depenses, id);
    if (!d || d.annule) throw err('Dépense déjà annulée.');
    d.annule = true; d.annulePar = userId; d.annuleLe = Date.now(); C.modifie(d);
  };

  /* ---------- trésorerie (module Comptabilité) ----------
     Les soldes de la caisse (et des autres moyens, si on les déclare) sont calculés à partir des opérations existantes
     (ventes, règlements, achats, dépenses, retours, payé non livré) et des opérations propres à la caisse (dépôts,
     apports, retraits, entrées et sorties diverses, points du soir). Rien n'est recopié : pas de double enregistrement. */
  C.listeTresor = function () { return C.db.tresor || (C.db.tresor = []); };
  C.compta = function () { return (C.db.meta.opt || {}).compta || null; };
  C.opTresor = function (o) {
    C.touche();
    var T = ['transfert', 'frais', 'apport', 'retrait', 'entree', 'sortie', 'point'];
    if (T.indexOf(o.type) < 0) throw err('Opération inconnue.');
    var x = { id: C.uid(), type: o.type, date: o.date || Date.now(), userId: o.userId, libelle: String(o.libelle || '').trim() };
    if (o.type === 'point') {
      if (!o.lignes || !o.lignes.length) throw err('Rien à compter.');
      x.lignes = o.lignes.map(function (l) { var y = { mode: l.mode, theo: Math.round(l.theo), reel: Math.round(l.reel) }; if (l.billets) y.billets = l.billets; return y; });
      if (o.fond != null) x.fond = Math.round(o.fond);
    } else {
      if (!(o.montant > 0)) throw err('Indiquez un montant.');
      if (!o.mode) throw err('Choisissez d’où vient l’argent.');
      x.montant = Math.round(o.montant); x.mode = o.mode;
      if (o.type === 'transfert') {
        if (!o.vers || o.vers === o.mode) throw err('Choisissez où va l’argent.');
        x.vers = o.vers; if (o.frais > 0) x.frais = Math.round(o.frais);
      }
      if ((o.type === 'sortie' || o.type === 'entree') && !x.libelle) throw err('Indiquez le motif.');
    }
    C.listeTresor().push(x); return x;
  };
  C.annulerOpTresor = function (id, userId) {
    C.touche();
    var x = par(C.listeTresor(), id);
    if (!x || x.annule) throw err('Opération déjà annulée.');
    x.annule = true; x.annulePar = userId; x.annuleLe = Date.now();
  };
  C.flux = function () { // tous les mouvements d'argent, signés, par moyen de paiement
    var F = [], db = C.db, E = 'Espèces';
    function f(date, mode, m, lib, src, id, ref) { if (m) F.push({ date: date, mode: mode || E, m: m, lib: lib, src: src, id: id, ref: ref || '' }); }
    db.ventes.forEach(function (v) { if (v.annule) return; f(v.date, v.mode, v.paye - (v.avance || 0) - (v.avanceCompte || 0), 'Vente' + (v.clientId ? ' · ' + ((C.tiers(v.clientId) || {}).nom || '') : ''), 'vente', v.id, v.num); });
    C.listeRetours().forEach(function (r) { if (!r.annule && r.mode === 'espece') f(r.date, E, -r.total, 'Remboursement au client', 'retour', r.id, r.num); });
    db.reglements.forEach(function (r) { var n = (C.tiers(r.tiersId) || {}).nom || ''; f(r.date, r.mode, r.type === 'client' ? r.montant : -r.montant, (r.type === 'client' ? 'Règlement de ' : 'Paiement à ') + n, 'reglement', r.id, r.num); });
    db.achats.forEach(function (a) { if (!a.annule) f(a.date, a.mode, -a.paye, 'Achat · ' + ((C.tiers(a.fournisseurId) || {}).nom || ''), 'achat', a.id, a.num); });
    db.depenses.forEach(function (d) { if (!d.annule && d.paye !== false) f(d.payeLe || d.date, d.mode, -d.montant, 'Dépense : ' + d.libelle, 'depense', d.id); });
    C.listeCommandes().forEach(function (k) {
      f(k.date, k.mode, k.paye, 'Payé non livré · ' + ((C.tiers(k.clientId) || {}).nom || ''), 'commande', k.id, k.num);
      (k.rendus || []).forEach(function (x) { f(x.date, E, -x.montant, 'Rendu au client', 'commande', k.id, k.num); });
    });
    C.listeTresor().forEach(function (x) {
      if (x.annule || x.type === 'od' || x.type === 'cloture') return; // OD et clôtures : pas de mouvement d'argent
      if (x.type === 'point') { x.lignes.forEach(function (l) { f(x.date, l.mode, l.reel - l.theo, l.reel > l.theo ? 'Surplus constaté au comptage' : 'Manque constaté au comptage', 'point', x.id); }); return; }
      if (x.type === 'transfert') {
        f(x.date, x.mode, -x.montant, 'Dépôt vers ' + x.vers + (x.libelle ? ' : ' + x.libelle : ''), 'tresor', x.id); f(x.date, x.vers, x.montant, 'Reçu de ' + x.mode, 'tresor', x.id);
        if (x.frais) f(x.date, x.mode, -x.frais, 'Frais du dépôt', 'tresor', x.id);
        return;
      }
      var L = { frais: 'Frais', apport: 'Apport du propriétaire', retrait: 'Retrait du propriétaire', entree: 'Entrée', sortie: 'Sortie' }[x.type];
      f(x.date, x.mode, x.type === 'apport' || x.type === 'entree' ? x.montant : -x.montant, L + (x.libelle ? ' : ' + x.libelle : ''), 'tresor', x.id);
    });
    return F.sort(function (a, b) { return a.date - b.date; });
  };
  C.soldesTresor = function (a) { // solde de chaque moyen à la date a (maintenant par défaut), depuis la mise en route
    var c = C.compta(); if (!c) return null;
    var s = {}, k; a = a || Date.now();
    for (k in (c.ouverture || {})) s[k] = c.ouverture[k] || 0;
    C.flux().forEach(function (x) { if (x.date >= c.depart && x.date <= a) s[x.mode] = (s[x.mode] || 0) + x.m; });
    return s;
  };

  /* ---------- rapports ---------- */
  C.rapport = function (de, a, userId) { // gardé en mémoire : un même écran l'appelle plusieurs fois
    frais();
    var k = de + '|' + a + '|' + (userId || '');
    if (_rapports[k]) return _rapports[k];
    var R = calculRapport(de, a, userId);
    if (Object.keys(_rapports).length > 8) _rapports = {};
    _rapports[k] = R;
    return R;
  };
  function calculRapport(de, a, userId) {
    var db = C.db;
    function dans(x) { return x.date >= de && x.date <= a && (!userId || x.userId === userId); }
    var R = { nbVentes: 0, ca: 0, cout: 0, encVentes: 0, credit: 0, reglClients: 0, depenses: 0, payeAchats: 0, reglFourn: 0, achats: 0, nbAchats: 0,
              remises: 0, retours: 0, retoursCout: 0, rembourses: 0, avoirs: 0, nbRetours: 0,
              encAnnulees: 0, annulVentes: 0, payeAchatsAnnules: 0, annulAchats: 0 };
    var art = {}, cli = {}, fam = {}, cai = {}, four = {}, modes = {};
    function mode(m, x) { m = m || 'Espèces'; modes[m] = (modes[m] || 0) + x; }
    function caisse(uid) { return cai[uid] || (cai[uid] = { id: uid, nom: (C.user(uid) || {}).nom || '—', nb: 0, ca: 0, enc: 0, dep: 0 }); }
    /* Pièce annulée : son argent reste compté le jour où il est entré (ou sorti), et l'annulation
       compte comme une sortie (vente) ou une entrée (achat) le jour de l'annulation. Ainsi la caisse
       d'un jour passé ne change plus. Annulée dans la même période : les deux s'annulent, rien n'apparaît.
       Une facture corrigée ne compte pas : la nouvelle facture la remplace à la même date. */
    function annulee(x, montant, ent) {
      if (!(montant > 0) || x.annuleLe == null || x.remplaceePar) return null;
      var d = dans(x), an = x.annuleLe >= de && x.annuleLe <= a && (!userId || (x.annulePar || x.userId) === userId);
      return d && an ? null : { date: d, annul: an };
    }
    db.ventes.forEach(function (v) {
      if (v.annule) {
        var e0 = v.paye - (v.avance || 0) - (v.avanceCompte || 0), q = annulee(v, e0);
        if (q && q.date) { R.encAnnulees += e0; caisse(v.userId).enc += e0; mode(v.mode, e0); }
        if (q && q.annul) { R.annulVentes += e0; var ka = caisse(v.annulePar || v.userId); ka.rem = (ka.rem || 0) + e0; }
        return;
      }
      if (!dans(v)) return;
      var enc = v.paye - (v.avance || 0) - (v.avanceCompte || 0); // l'argent déjà reçu (commande, avance) est compté le jour où il est entré
      R.nbVentes++; R.ca += v.total; R.encVentes += enc; R.credit += v.total - v.paye; if (enc > 0) mode(v.mode, enc);
      if (v.remise > 0) R.remises += v.remise;
      var kr = v.remise > 0 && v.brut > 0 ? v.total / v.brut : 1; // la remise se répartit sur les lignes
      var k = caisse(v.userId); k.nb++; k.ca += v.total; k.enc += enc;
      var cn = v.clientId ? (C.tiers(v.clientId) || {}).nom || '—' : 'Clients de passage', cid = v.clientId || '_';
      var c = cli[cid] || (cli[cid] = { id: cid, nom: cn, nb: 0, ca: 0 }); c.nb++; c.ca += v.total;
      v.lignes.forEach(function (l) {
        var m = Math.round(l.qte * l.pu * kr), co = l.qte * l.pa; R.cout += co;
        statArticle({ articleId: l.articleId, libre: l.libre, nom: l.nom, q: l.qte }, m, co);
      });
    });
    function statArticle(l, m, co) { // ajoute (ou retire, si négatif) une ligne aux statistiques par article et par famille
      var ka = l.articleId || 'libre:' + l.nom, x = art[ka] || (art[ka] = { id: ka, nom: l.libre ? l.nom + ' (hors stock)' : l.nom, qte: 0, ca: 0, marge: 0 });
      x.qte += l.q; x.ca += m; x.marge += m - co;
      var ar = C.article(l.articleId), f = ar && C.famille(ar.familleId), fid = f ? f.id : '_';
      var y = fam[fid] || (fam[fid] = { id: fid, nom: f ? f.nom : 'Sans famille', qte: 0, ca: 0, marge: 0 });
      y.qte += l.q; y.ca += m; y.marge += m - co;
    }
    C.listeRetours().forEach(function (r) {
      if (r.annule || !dans(r)) return;
      R.nbRetours++; R.retours += r.total;
      var kr2 = r.total && r.lignes.length ? r.total / r.lignes.reduce(function (s2, l) { return s2 + l.qte * l.pu; }, 0) : 1;
      r.lignes.forEach(function (l) {
        var co = l.qte * (l.pa || 0); R.retoursCout += co;
        statArticle({ articleId: l.articleId, libre: l.libre, nom: l.nom, q: -l.qte }, -Math.round(l.qte * l.pu * kr2), -co);
      });
      var pr = C.partsRetour(r);
      if (pr.especes) { R.rembourses += pr.especes; var kc = caisse(r.userId); kc.rem = (kc.rem || 0) + pr.especes; }
      R.avoirs += pr.avoir;
    });
    db.reglements.forEach(function (r) {
      if (!dans(r)) return;
      if (r.type === 'client') { R.reglClients += r.montant; caisse(r.userId).enc += r.montant; mode(r.mode, r.montant); } else R.reglFourn += r.montant;
    });
    R.decDepenses = 0;
    db.depenses.forEach(function (d) {
      if (d.annule) return;
      if (dans(d) && !d.incorpore) R.depenses += d.montant; // la charge compte le jour de la dépense ; frais incorporés au prix d'achat (2.18.0) : déjà dans le coût des articles vendus
      var dp = d.payeLe || d.date; // l'argent sort le jour du paiement
      if (d.paye !== false && dp >= de && dp <= a && (!userId || (d.payePar || d.userId) === userId)) { R.decDepenses += d.montant; caisse(d.payePar || d.userId).dep += d.montant; }
    });
    R.encCommandes = 0; R.nbCommandes = 0;
    C.listeCommandes().forEach(function (k) { // payé non livré : l'argent entre le jour du paiement, ce qui est rendu sort le jour où il est rendu
      if (dans(k)) { R.encCommandes += k.paye; R.nbCommandes++; caisse(k.userId).enc += k.paye; if (k.paye > 0) mode(k.mode, k.paye); }
      (k.rendus || []).forEach(function (x) { if (x.date >= de && x.date <= a && (!userId || x.userId === userId)) { R.rembourses += x.montant; var kc = caisse(x.userId); kc.rem = (kc.rem || 0) + x.montant; } });
    });
    db.achats.forEach(function (x) {
      if (x.annule) {
        var q = annulee(x, x.paye);
        if (q && q.date) R.payeAchatsAnnules += x.paye;
        if (q && q.annul) { R.annulAchats += x.paye; mode('Achats annulés', x.paye); }
        return;
      }
      if (!dans(x)) return;
      R.nbAchats++; R.achats += x.total; R.payeAchats += x.paye;
      var f = four[x.fournisseurId] || (four[x.fournisseurId] = { id: x.fournisseurId, nom: (C.tiers(x.fournisseurId) || {}).nom || '—', nb: 0, total: 0 });
      f.nb++; f.total += x.total;
    });
    R.entrees = R.encVentes + R.reglClients + R.encCommandes + R.encAnnulees + R.annulAchats;
    R.sorties = R.decDepenses + R.payeAchats + R.reglFourn + R.rembourses + R.annulVentes + R.payeAchatsAnnules;
    R.soldeCaisse = R.entrees - R.sorties;
    R.caNet = R.ca - R.retours;
    R.marge = R.caNet - (R.cout - R.retoursCout);
    R.benefice = R.marge - R.depenses;
    function tri(o, k) { return Object.keys(o).map(function (i) { return o[i]; }).sort(function (x, y) { return y[k] - x[k]; }); }
    R.parMode = Object.keys(modes).map(function (k) { return { nom: k, montant: modes[k] }; }).sort(function (x, y) { return y.montant - x.montant; });
    R.parArticle = tri(art, 'ca'); R.parClient = tri(cli, 'ca'); R.parFamille = tri(fam, 'ca'); R.parCaissier = tri(cai, 'ca'); R.parFournisseur = tri(four, 'total');
    return R;
  };
  C.valeurStock = function (did) {
    var pa = 0, pv = 0, n = 0;
    C.db.articles.forEach(function (a) { if (a.actif === false) return; var q = did ? C.qte(a.id, did) : C.qteTot(a.id); if (q > 0) { pa += q * (a.pa || 0); pv += q * (a.pv || 0); n += q; } });
    return { achat: pa, vente: pv, unites: n };
  };
  C.alertes = function () {
    return C.db.articles.filter(function (a) { return a.actif !== false && C.qteTot(a.id) <= (a.seuil || 0); })
      .sort(function (x, y) { return C.qteTot(x.id) - C.qteTot(y.id); });
  };
  C.impayes = function (type) {
    var s = C.soldes();
    return C.db.tiers.filter(function (t) { return t.type === type; }).map(function (t) { return { t: t, du: s[t.id] || 0 }; })
      .filter(function (x) { return x.du > 0; }).sort(function (x, y) { return y.du - x.du; });
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = C; else root.CORE = C;
})(typeof self !== 'undefined' ? self : this);
