/* SAS STOCK — proposition de design : lignes de listes redessinées en colonnes.
   Mêmes données, mêmes filtres, mêmes boutons (data-a identiques) que les fonctions d'origine :
   seule la présentation change. Sur un écran étroit, les colonnes se replient. */
{
const ini = s => String(s || '').replace(/[^0-9A-Za-zÀ-ÿ ]+/g, ' ').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '·';
const TT = ['#DCEFE5', '#FBE3D3', '#E1E9F5', '#EFE9D8', '#E5E0F2', '#D8ECEC'];
const tt = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return TT[Math.abs(h) % TT.length]; };

/* article : tuile | nom, code et famille | stock (jauge par rapport au seuil d'alerte) | prix de vente */
const ligneArticleCl = ligneArticle;
ligneArticle = function (a, did) {
  if (!TH()) return ligneArticleCl(a, did);
  const q = did ? C.qte(a.id, did) : C.qteTot(a.id), f = C.famille(a.familleId), fam = f ? f.nom : 'Sans famille';
  const s = a.seuil || 0, niv = q <= 0 ? 'ko' : q <= s ? 'al' : 'ok', pc = s > 0 ? Math.max(4, Math.min(100, q / (s * 4) * 100)) : (q > 0 ? 100 : 0);
  return '<button class="ligne art" data-a="ficheArticle" data-id="' + esc(a.id) + '"><span class="tuile" style="background:' + tt(fam) + '">' + esc(ini(a.nom)) + '</span>' +
    '<div class="f"><b>' + esc(a.nom) + '</b><span>' + esc((a.code ? a.code + ', ' : '') + fam) + '</span></div>' +
    '<div class="q"><b class="n">' + F(q) + '</b>' + etiqStock(a, q) + (s > 0 ? '<i class="jg ' + niv + '"><i style="width:' + pc + '%"></i></i>' : '') + '</div>' +
    '<div class="px"><b class="n">' + M(a.pv) + '</b></div></button>';
};

/* vente : tuile | client et n° | date | vendeur | montant | statut */
const ligneVenteCl = ligneVente;
ligneVente = function (v) {
  if (!TH()) return ligneVenteCl(v);
  const c = v.clientId && C.tiers(v.clientId), du = v.total - v.paye, nom = c ? c.nom : 'Client de passage', u = (C.user(v.userId) || {}).nom || '';
  const st = v.annule ? '<span class="etiq ko">Annulée</span>' : du > 0 ? '<span class="etiq al">Crédit ' + M(du) + '</span>' : '<span class="etiq">Payée</span>';
  return '<button class="ligne vte" data-a="detailVente" data-id="' + esc(v.id) + '">' +
    (c ? '<span class="tuile" style="background:' + tt(nom) + '">' + esc(ini(nom)) + '</span>' : '<span class="tuile" style="background:#EEF0EC">' + ic('caisse') + '</span>') +
    '<div class="f"><b>' + esc(nom) + '</b><span class="lg">' + esc(v.num) + '</span><span class="ct">' + esc(v.num) + ', ' + dh(v.date) + ', ' + esc(u) + '</span></div>' +
    '<div class="dt">' + dh(v.date) + '</div><div class="us"><i>' + esc(ini(u)) + '</i>' + esc(u) + '</div>' +
    '<div class="mt"><b class="n">' + M(v.total) + '</b></div><div class="st">' + st + '</div></button>';
};

/* clients et fournisseurs : mêmes filtres et même tri que la liste d'origine */
const listeTiersCl = listeTiers;
listeTiers = function () {
  if (!TH()) return listeTiersCl();
  const f = S.f, q = sansAccent(f.tq).trim(), cli = f.ttab === 'client';
  const L = C.db.tiers.filter(t => t.type === f.ttab && (!q || cleRecherche(t).indexOf(q) >= 0)).map(t => ({ t, du: C.solde(t.id) })).sort((a, b) => b.du - a.du || TRI_FR.compare(a.t.nom, b.t.nom));
  if (!L.length) return '<div class="carte">' + vide(cli ? 'Aucun client' : 'Aucun fournisseur', 'Ajoutez-en un avec le bouton en haut.') + '</div>';
  const tot = L.reduce((s, x) => s + Math.max(0, x.du), 0), max = L.reduce((m, x) => Math.max(m, x.du), 1), nb = S.f.tmax || 60;
  return '<p class="petit doux" style="margin:0 2px 6px">' + (cli ? 'Total des crédits à encaisser : ' : 'Total des dettes à payer : ') + '<b class="n">' + M(tot) + '</b></p><div class="liste">' + L.slice(0, nb).map(x =>
    '<button class="ligne trs" data-a="ficheTiers" data-id="' + esc(x.t.id) + '"><span class="tuile rond" style="background:' + tt(x.t.nom) + '">' + esc(ini(x.t.nom)) + '</span>' +
    '<div class="f"><b>' + esc(x.t.nom) + '</b><span>' + esc(x.t.tel || 'Pas de numéro') + '</span></div>' +
    '<div class="pt">' + (x.du > 0 ? '<i class="jg ' + (cli ? 'al' : 'ok') + '"><i style="width:' + Math.max(3, x.du / max * 100) + '%"></i></i><span class="n">' + Math.round(x.du / Math.max(1, tot) * 100) + ' %</span>' : '') + '</div>' +
    '<div class="d">' + (x.du > 0 ? '<b class="n rouge">' + M(x.du) + '</b><span>' + (cli ? 'nous doit' : 'à payer') + '</span>' : '<span class="etiq">À jour</span>') + '</div></button>').join('') + '</div>' +
    (L.length > nb ? '<button class="btn large" style="margin-top:8px" data-a="tiersPlus">Voir les ' + (L.length - nb) + ' autres</button>' : '');
};
}

/* ---------- accueil : composition en deux colonnes, semaine et calendrier ---------- */
{
const J = 864e5;
const debutJour = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const ini = s => String(s || '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
function semaine() { // ventes des 7 derniers jours : mêmes calculs que les rapports
  const auj = debutJour(Date.now()), uid = admin() ? null : S.user.id, L = [];
  for (let i = 6; i >= 0; i--) { const d = auj - i * J; L.push({ d, ca: C.rapport(d, d + J - 1, uid).ca }); }
  return L;
}
function carteSemaine() {
  const L = semaine(), max = Math.max(1, ...L.map(x => x.ca)), tot = L.reduce((s, x) => s + x.ca, 0);
  const jr = t => new Date(t).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
  return '<div class="carte sem"><div class="sem-t"><div><h2>Ventes des 7 derniers jours</h2><p class="n">' + M(tot) + '</p></div></div><div class="sem-b">' +
    L.map((x, i) => '<div class="' + (i === 6 ? 'auj' : '') + '"><em class="n">' + (x.ca >= 1e6 ? (x.ca / 1e6).toFixed(1).replace('.', ',') + ' M' : x.ca >= 1e3 ? Math.round(x.ca / 1e3) + ' k' : F(x.ca)) + '</em><i style="height:' + Math.max(4, x.ca / max * 100) + '%"></i><span>' + jr(x.d) + '</span></div>').join('') + '</div></div>';
}
function carteCalendrier() {
  const n = new Date(), lun = new Date(n); lun.setDate(n.getDate() - ((n.getDay() + 6) % 7));
  const mois = n.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  let h = '<div class="carte cal"><h2>' + mois.charAt(0).toUpperCase() + mois.slice(1) + '</h2><div class="cal-j">';
  for (let i = 0; i < 7; i++) { const d = new Date(lun); d.setDate(lun.getDate() + i); const a = d.toDateString() === n.toDateString();
    h += '<div class="' + (a ? 'auj' : '') + '"><span>' + d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '') + '</span><b>' + d.getDate() + '</b></div>'; }
  return h + '</div></div>';
}
function accueil(main) {
  if (S.vue !== 'accueil' || main.querySelector('.acc')) return;
  const hero = main.querySelector(':scope > .hero'); if (!hero) return;
  /* l'équipe dans le bandeau, comme les avatars de la référence */
  const eq = C.db.users.filter(u => u.actif !== false);
  hero.insertAdjacentHTML('beforeend', '<div class="eq">' + eq.slice(0, 4).map(u => '<i title="' + esc(u.nom) + '">' + esc(ini(u.nom)) + '</i>').join('') + '<span>' + eq.length + ' personne' + (eq.length > 1 ? 's' : '') + ' dans l’équipe</span></div>');
  const g = document.createElement('div'); g.className = 'acc';
  const gauche = document.createElement('div'), droite = document.createElement('div'); gauche.className = 'acc-g'; droite.className = 'acc-d';
  [...main.children].forEach(el => { if (el.id !== 'demoBan') gauche.appendChild(el); });
  const deux = gauche.querySelector('.deux'), blocs = deux ? [...deux.querySelectorAll(':scope > .bloc')] : [];
  droite.insertAdjacentHTML('beforeend', carteCalendrier() + carteSemaine());
  if (blocs[0]) droite.appendChild(blocs[0]);           // Stock à surveiller, à droite
  if (deux && blocs[1]) deux.replaceWith(blocs[1]);     // Dernières ventes, pleine largeur à gauche
  g.append(gauche, droite); main.appendChild(g);
  /* une jauge dans les cartes qui s'y prêtent, avec les chiffres déjà affichés */
  const b = bornes({ k: 'jour' }), R = C.rapport(b[0], b[1], admin() ? null : S.user.id);
  const jauge = (lib, pc, txt) => { const c = [...gauche.querySelectorAll('.grille .chiffre')].find(x => ((x.querySelector('span:not(.ico)') || {}).textContent || '').startsWith(lib)); if (c && !c.querySelector('.mj')) c.insertAdjacentHTML('beforeend', '<div class="mj"><i><i style="width:' + Math.max(2, Math.min(100, pc)) + '%"></i></i><small>' + txt + '</small></div>'); };
  if (R.ca > 0) { jauge('Encaissé', R.entrees / R.ca * 100, Math.round(R.entrees / R.ca * 100) + ' % des ventes'); if (admin()) jauge('Bénéfice', R.benefice / R.ca * 100, Math.round(R.benefice / R.ca * 100) + ' % des ventes'); }
}
/* chaque bloc titre + liste devient une seule carte, titre dedans */
function cartes(main) {
  main.querySelectorAll('.bloc').forEach(b => { const h = b.querySelector(':scope > h2'), l = b.querySelector(':scope > .liste'); if (h && l && !b.classList.contains('bc')) b.classList.add('bc');
    const r = b.querySelector(':scope > .rangee > h2'), c = b.querySelector(':scope > .liste, :scope > .carte'); if (r && c) b.classList.add('bc', 'bc2'); });
}
const r2 = rendre;
rendre = function () { r2(); if (!TH()) return; const m = document.querySelector('#app main'); if (m) { try { accueil(m); cartes(m); } catch (e) { console.warn(e); } } };
}

/* ---------- menus d'options et mouvements ----------
   Onglets : icône + libellé, pastille qui glisse d'une option à l'autre.
   Périodes : petites puces claires, distinctes des onglets.
   Contenu : il arrive du côté de l'onglet choisi ; les lignes apparaissent en cascade.
   Menu principal : le repère vert clair glisse jusqu'à la page ouverte. */
{
const SV = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
const I = {
  boite: '<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  alerte: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5v.01"/>',
  podium: '<path d="M8 21V11h8v10"/><path d="M2 21v-6h6M16 21v-8h6v8"/><path d="M1 21h22"/>',
  camion: '<path d="M2 6h12v10H2z"/><path d="M14 10h4l3 3v3h-7"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
  inventaire: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.8h6V4"/><path d="M8.5 12l2.2 2.2L15.5 9.5"/>',
  fleches: '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
  caisse: '<path d="M3 4h2l2.4 11h11L21 7H6.2"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>',
  sac: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 016 0v2"/>',
  porte: '<path d="M3 7h18v12H3z"/><path d="M3 7l2-3h14l2 3"/><path d="M16 13h2"/>',
  recu: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  retour: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
  gens: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M21.5 20c0-2.6-1.4-4.4-3.6-5.1"/>',
  hausse: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  etiq: '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/>',
  horloge: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  liste: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
  cloche: '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 21h4"/><path d="M3 3l18 18"/>',
  ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 10"/>',
  croix: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>'
};
const ICONES = [[/^Articles vendus/, 'etiq'], [/^Articles/, 'boite'], [/^À surveiller/, 'alerte'], [/^Classement/, 'podium'], [/^Arrivages/, 'camion'], [/^Inventaires/, 'inventaire'], [/^Mouvements/, 'fleches'],
  [/^Ventes/, 'caisse'], [/^Achats/, 'sac'], [/^Dépenses/, 'porte'], [/^Règlements/, 'recu'], [/^Retours/, 'retour'], [/^Clients/, 'gens'], [/^Fournisseurs/, 'camion'],
  [/^Point de caisse|^Ma caisse/, 'porte'], [/^Bénéfice/, 'hausse'], [/^Caissiers/, 'user'], [/^Impayés/, 'horloge'], [/^Tous/, 'liste'], [/^Plus de 30/, 'horloge'],
  [/^Jamais/, 'cloche'], [/^Déjà/, 'ok'], [/^À remettre/, 'boite'], [/^Retirées/, 'ok'], [/^Annulées/, 'croix']];
const pos = {};       // dernière position de chaque pastille, pour la faire glisser depuis là
let sigAvant = '', vueAvant = '';
const reduit = matchMedia('(prefers-reduced-motion: reduce)');

function glisser(box, cle, cible, vertical) {
  if (!box || !cible) return;
  let ind = box.querySelector(':scope > .ind'); if (!ind) { ind = document.createElement('span'); ind.className = 'ind'; box.prepend(ind); }
  const b = box.getBoundingClientRect(), r = cible.getBoundingClientRect();
  const fin = { x: r.left - b.left + box.scrollLeft, y: r.top - b.top + box.scrollTop, w: r.width, h: r.height };
  const deb = pos[cle] || fin;
  ind.style.transition = 'none';
  Object.assign(ind.style, { transform: 'translate(' + deb.x + 'px,' + deb.y + 'px)', width: deb.w + 'px', height: deb.h + 'px' });
  void ind.offsetWidth;
  ind.style.transition = '';
  Object.assign(ind.style, { transform: 'translate(' + fin.x + 'px,' + fin.y + 'px)', width: fin.w + 'px', height: fin.h + 'px' });
  pos[cle] = fin;
}
function menus() {
  const app = document.getElementById('app'), main = app && app.querySelector('main'); if (!main) return;
  /* onglets et périodes */
  let ordre = '';
  main.querySelectorAll('.puces').forEach((pc, n) => {
    const per = !!pc.querySelector('[data-a="per"]');
    pc.classList.add(per ? 'per' : 'ong');
    if (!per) pc.querySelectorAll('.puce').forEach(b => {
      if (b.querySelector('svg')) return;
      const t = b.textContent.trim(), m = ICONES.find(x => x[0].test(t));
      if (m) b.insertAdjacentHTML('afterbegin', SV(I[m[1]]));
    });
    const on = pc.querySelector('.puce.on');
    const cle = S.vue + ':' + n + ':' + (per ? 'per' : ((pc.querySelector('[data-c]') || {}).dataset || {}).c || 'x');
    if (on) { glisser(pc, cle, on); ordre += cle + '=' + [...pc.querySelectorAll('.puce')].indexOf(on) + ';'; }
  });
  /* menu principal */
  const nav = app.querySelector('.nav'), on = nav && [...nav.querySelectorAll('button.on')].find(x => x.getBoundingClientRect().width > 0);
  if (on) glisser(nav, innerWidth >= 900 ? 'rail' : 'dock', on.querySelector('i') || on);
  /* mouvement du contenu */
  if (reduit.matches) return;
  const vueChange = S.vue !== vueAvant, ongletChange = !vueChange && ordre !== sigAvant;
  if (vueChange || ongletChange) {
    let sens = 1;
    if (ongletChange) { const a = sigAvant.split(';'), b = ordre.split(';'); for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) { sens = (+(b[i] || '').split('=')[1] || 0) >= (+(a[i] || '').split('=')[1] || 0) ? 1 : -1; break; } }
    const derniersMenus = [...main.querySelectorAll(':scope > .puces, :scope > .titre, :scope > #demoBan, :scope > .hero')];
    const apres = [...main.querySelectorAll(':scope > *')].filter(el => !derniersMenus.includes(el) && !el.matches('.rangee:has(input[type=date])'));
    main.style.setProperty('--dx', (vueChange ? 0 : sens * 22) + 'px');
    main.style.setProperty('--dy', (vueChange ? 12 : 0) + 'px');
    apres.forEach((el, i) => { el.classList.remove('arrive'); el.style.setProperty('--k', i); void el.offsetWidth; el.classList.add('arrive'); });
    main.querySelectorAll('.liste').forEach(L => [...L.children].slice(0, 14).forEach((l, i) => { l.style.setProperty('--i', i); l.classList.remove('cascade'); void l.offsetWidth; l.classList.add('cascade'); }));
    if (vueChange) main.querySelectorAll(':scope > .titre, :scope > .hero, :scope > .puces').forEach(el => { el.classList.remove('arrive'); el.style.setProperty('--k', 0); void el.offsetWidth; el.classList.add('arrive'); });
  }
  vueAvant = S.vue; sigAvant = ordre;
}
const r3 = rendre;
rendre = function () { r3(); if (!TH()) return; try { menus(); } catch (e) { console.warn('menus', e); } };
addEventListener('resize', () => { if (!TH()) return; const nav = document.querySelector('#app .nav'), on = nav && [...nav.querySelectorAll('button.on')].find(x => x.getBoundingClientRect().width > 0); if (on) glisser(nav, innerWidth >= 900 ? 'rail' : 'dock', on.querySelector('i') || on); });
}

/* fenêtres courtes (confirmation, petit formulaire) : au centre plutôt qu'en panneau pleine hauteur */
{
const ouvrirBase = ouvrir;
ouvrir = function () {
  const r = ouvrirBase.apply(this, arguments);
  if (!TH()) return r;
  const m = document.getElementById('modale'), bx = m && m.querySelector('.boite');
  if (m && bx) { m.classList.add('court'); if (bx.scrollHeight >= innerHeight * 0.62) m.classList.remove('court'); }
  return r;
};
}
