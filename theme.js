/* SAS STOCK — apparence « Forêt & Ivoire » (2.14.0), au choix dans Réglages › Apparence.
   Sans ce choix, rien de ce fichier ne s'applique : l'application garde son apparence classique.
   Habillage seul : ce fichier redessine ce que l'application affiche déjà
   (mise en page, tuiles, graphiques tirés des chiffres présents). Il n'appelle
   aucune fonction qui enregistre, ne change aucun calcul ni aucune règle. */
/* l'apparence est choisie pour toute la boutique (meta.opt.theme, synchronisé) ; l'appareil garde
   le dernier choix pour l'afficher dès l'ouverture, avant que la boutique soit chargée */
const TH = () => document.documentElement.classList.contains('th-foret');
function appliquerTheme(on, memo = true) {
  const h = document.documentElement, l = document.getElementById('thcss');
  if (on === TH()) return false;
  h.classList.toggle('th-foret', on);
  if (on && !l) { const k = document.createElement('link'); k.id = 'thcss'; k.rel = 'stylesheet'; k.href = 'theme.css?v=' + VERSION; document.head.appendChild(k); }
  if (!on && l) l.remove();
  if (memo) try { localStorage.setItem('sas_theme', on ? 'foret' : 'classique'); } catch (e) {}
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', on ? '#0E2F25' : '#10261F');
  return true;
}
{
const initiales = s => String(s || '').replace(/[^0-9A-Za-zÀ-ÿ ]+/g, ' ').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '·';
const TEINTES = ['#DCEFE5', '#FBE3D3', '#E1E9F5', '#EFE9D8', '#E5E0F2', '#D8ECEC'];
const teinte = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return TEINTES[Math.abs(h) % TEINTES.length]; };
const nombre = t => { const x = parseFloat(String(t || '').replace(/[^\d,-]/g, '').replace(',', '.')); return isNaN(x) ? 0 : x; };

/* ---------- habillage après chaque affichage ---------- */
function habiller() {
  const app = document.getElementById('app'); if (!app) return;
  const nav = app.querySelector('.nav');
  if (nav && !nav.dataset.th) {
    nav.dataset.th = '1';
    nav.querySelectorAll('button').forEach(b => {
      const t = [...b.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
      if (t) { const s = document.createElement('span'); s.className = 'lbl'; s.textContent = t.textContent; t.replaceWith(s); b.setAttribute('aria-label', s.textContent); }
    });
    nav.insertAdjacentHTML('afterbegin', '<div class="rail-logo">' + LOGO + '</div>');
  }
  /* « Plus » ne s'allume que pour ses propres pages quand le menu de gauche montre déjà la page ouverte */
  if (nav) { const pl = nav.querySelector('button.plus'), autres = [...nav.querySelectorAll('button.on:not(.plus)')].filter(b => b.getBoundingClientRect().width > 0);
    if (pl) pl.classList.toggle('on', S.vue === 'plus' || (!autres.length && ['tiers', 'rapports', 'reglages', 'relances', 'commandes'].includes(S.vue))); }
  const moi = app.querySelector('.tete .moi');
  if (moi && !moi.querySelector('i')) { const nm = moi.textContent; moi.innerHTML = '<i>' + initiales(nm) + '</i><span class="mn">' + esc(nm) + '</span>'; }
  const main = app.querySelector('main'); if (!main) return;
  main.dataset.vue = S.vue;

  /* accueil : le titre devient un bandeau, le bouton « Nouvelle vente » y prend place */
  if (S.vue === 'accueil') {
    const t = main.querySelector(':scope > .titre');
    if (t && !t.classList.contains('hero')) {
      const d = t.querySelector('p'), h = t.querySelector('h1'), nom = S.user ? S.user.nom : '';
      const bouton = main.querySelector(':scope > .btn.p.large[data-v="caisse"]');
      t.className = 'hero';
      t.innerHTML = '<div><p class="dt">' + (d ? d.textContent : '') + '</p><h1>' + (h ? esc(h.textContent).replace(esc(nom), '<em>' + esc(nom) + '</em>') : '') + '</h1></div>';
      if (bouton) t.appendChild(bouton);
    }
    const g = main.querySelector(':scope > .grille'); if (g && g.children.length === 5) g.classList.add('g-acc');
    const ico = { 'Ventes': 'caisse', 'Mes ventes': 'caisse', 'Encaissé': 'journal', 'Bénéfice': 'graph', 'Dépenses': 'journal', 'Crédits': 'gens', 'Dettes': 'boite' };
    main.querySelectorAll('.grille .chiffre').forEach(c => {
      if (c.querySelector('.ico')) return;
      const lib = (c.querySelector('span') || {}).textContent || '', k = Object.keys(ico).find(x => lib.startsWith(x));
      if (k) c.insertAdjacentHTML('afterbegin', '<span class="ico">' + ic(ico[k]) + '</span>');
    });
  }

  if (S.vue === 'rapports') graphiquesRapports(main);
}


/* ---------- décor des listes : appelé à chaque changement du contenu (recherches comprises) ---------- */
function decorer(root) {
  root.querySelectorAll('.liste > .ligne').forEach(l => {
    if (l.dataset.th || l.closest('.rangs') || l.querySelector('.tuile')) return; l.dataset.th = '1';
    const f = l.querySelector(':scope > .f'); if (!f || l.firstElementChild !== f) return;
    const b = f.querySelector('b'); if (!b) return;
    const t = b.textContent.trim(); if (/^(Voir|Aucun)/.test(t)) return;
    const passage = /^Client de passage/.test(t);
    l.insertAdjacentHTML('afterbegin', '<span class="tuile' + (l.classList.contains('rl') || l.closest('.porte') ? ' rond' : '') + '" style="background:' + (passage ? '#EEF0EC' : teinte(t)) + '">' + (passage ? ic('caisse') : initiales(t)) + '</span>');
  });
  root.querySelectorAll('.liste.rangs').forEach(L => {
    const lignes = [...L.querySelectorAll('.ligne')], v = lignes.map(l => nombre((l.querySelector('.d b') || {}).textContent));
    const max = Math.max(1, ...v); lignes.forEach((l, i) => l.style.setProperty('--p', Math.round(v[i] / max * 100) + '%'));
  });
  root.querySelectorAll('.favs button:not([data-th])').forEach(bt => {
    bt.dataset.th = '1'; const nm = (bt.querySelector('b') || {}).textContent || '';
    const a = C.article(bt.dataset.id), fa = a && C.famille(a.familleId);
    bt.insertAdjacentHTML('afterbegin', '<span class="tuile" style="background:' + teinte(fa ? fa.nom : nm) + '">' + initiales(nm) + '</span>');
  });
  /* caisse : tuile devant chaque ligne du panier, et un en-tête */
  root.querySelectorAll('.liste.panier').forEach(P => {
    const n = P.querySelectorAll(':scope > .pl').length, h = P.querySelector(':scope > .ph');
    if (!h) P.insertAdjacentHTML('afterbegin', '<div class="ph"><b>Panier</b><span>' + n + ' article' + (n > 1 ? 's' : '') + '</span></div>');
    else if (h.lastChild.textContent !== n + ' article' + (n > 1 ? 's' : '')) h.lastChild.textContent = n + ' article' + (n > 1 ? 's' : '');
    P.querySelectorAll(':scope > .pl:not([data-th])').forEach(l => { l.dataset.th = '1'; const nm = (l.querySelector('.nm span') || {}).textContent || '';
      l.insertAdjacentHTML('afterbegin', '<span class="tuile" style="background:' + teinte(nm) + '">' + initiales(nm) + '</span>'); });
  });
  /* tableaux des rapports : une barre dans la colonne des montants */
  root.querySelectorAll('table.t:not([data-th])').forEach(T => {
    T.dataset.th = '1'; const th = [...T.querySelectorAll('thead th, tr:first-child th')].map(x => x.textContent.trim());
    let k = th.findIndex(x => /^(Ventes|Montant|Total)/.test(x)); if (k < 0) return;
    const rows = [...T.querySelectorAll('tbody tr')].filter(r => r.children[k]); const v = rows.map(r => nombre(r.children[k].textContent)), max = Math.max(1, ...v);
    rows.forEach((r, i) => r.children[k].insertAdjacentHTML('beforeend', '<i class="tb"><i style="width:' + Math.max(2, v[i] / max * 100) + '%"></i></i>'));
    rows.forEach(r => { const c = r.children[0]; if (c && !c.querySelector('.tuile') && c.textContent.trim()) c.insertAdjacentHTML('afterbegin', '<span class="tuile mini" style="background:' + teinte(c.textContent.trim()) + '">' + initiales(c.textContent.trim()) + '</span>'); });
  });
  root.querySelectorAll('.liste').forEach(L => {
    if (L.querySelector(':scope > .thead')) return;
    const p = L.querySelector(':scope > .ligne.art, :scope > .ligne.vte, :scope > .ligne.trs'); if (!p) return;
    const k = p.classList.contains('art') ? 'art' : p.classList.contains('vte') ? 'vte' : 'trs';
    const T = { art: ['', 'Article', 'Stock', 'Prix de vente'], vte: ['', 'Client', 'Date', 'Vendeur', 'Montant', 'Statut'], trs: ['', 'Nom', 'Part du total dû', 'Montant'] }[k];
    L.classList.add('tab-' + k);
    L.insertAdjacentHTML('afterbegin', '<div class="thead ' + k + '">' + T.map(x => '<span>' + x + '</span>').join('') + '</div>');
  });
}
let tDeco = 0;
new MutationObserver(() => { if (!TH()) return; cancelAnimationFrame(tDeco); tDeco = requestAnimationFrame(() => { try { decorer(document.getElementById('app')); } catch (e) {} }); })
  .observe(document.body, { childList: true, subtree: true });

/* ---------- rapports : graphiques dessinés avec les mêmes chiffres que la page ---------- */
function graphiquesRapports(main) {
  if (main.querySelector('.gr')) return;
  const b = bornes(), R = C.rapport(b[0], b[1], admin() ? null : S.user.id), tab = S.f.rtab || 'caisse';
  if (tab === 'caisse') {
    const fort = main.querySelector('.chiffre.fort'); if (!fort) return;
    const tot = Math.max(1, R.entrees + R.sorties), pe = R.entrees / tot * 100;
    fort.insertAdjacentHTML('beforeend', '<div class="gr" style="margin-top:6px"><div class="gr-barre"><i style="width:' + pe + '%;background:#A8E2C6"></i><i style="width:' + (100 - pe) + '%;background:#E5874A"></i></div>' +
      '<div class="gr-leg"><span style="--c:#A8E2C6">Entrées ' + M(R.entrees) + '</span><span style="--c:#E5874A">Sorties ' + M(R.sorties) + '</span></div></div>');
  } else if (tab === 'resultat') {
    const carte = main.querySelector('.carte.compte'); if (!carte) return;
    const V2 = [['Chiffre d’affaires', R.ca, '#215B48'], ['Coût d’achat', R.cout, '#E5874A'], ['Dépenses', R.depenses, '#F3C9A6'], ['Bénéfice', Math.max(0, R.benefice), '#2F8A66']];
    const max = Math.max(1, ...V2.map(x => x[1]));
    carte.insertAdjacentHTML('afterend', '<div class="carte gr"><div class="gr-t"><b>Lecture rapide</b><span>mêmes chiffres, en barres</span></div><div class="gr-col">' +
      V2.map(x => '<div><em class="n">' + M(x[1]) + '</em><i style="--c:' + x[2] + ';height:' + Math.max(3, x[1] / max * 100) + '%"></i></div>').join('') + '</div>' +
      '<div class="gr-lab">' + V2.map(x => '<span>' + x[0] + '</span>').join('') + '</div></div>');
  }
}

/* ---------- branchement sur l'affichage ---------- */
const rendreBase = rendre;
rendre = function () {
  /* le choix de la boutique arrive avec la synchronisation : on suit ce qu'elle dit */
  if (typeof compte !== 'undefined' && compte && C.db && C.db.users && C.db.users.length) appliquerTheme(C.db.meta.opt.theme === 'foret');
  /* page d'accueil du site (personne n'est connecté) : toujours classique. Pendant le chargement
     de la boutique, on garde l'apparence de la dernière ouverture : plus de clignotement. */
  else if (!(typeof compte !== 'undefined' && compte) && typeof etat !== 'undefined' && etat.raison === 'compte') appliquerTheme(false, false);
  rendreBase();
  if (!TH()) return;
  try { habiller(); } catch (e) { console.warn('habillage', e); }
};

/* ---------- Réglages › Apparence ---------- */
const reglagesTheme = V.reglages;
V.reglages = function () {
  const h = reglagesTheme(); if (!admin()) return h;
  const on = C.db.meta.opt.theme === 'foret';
  const carte = (k, titre, txt, apercu, actif) => '<button class="theme-c' + (actif ? ' on' : '') + '" data-a="choisirTheme" data-t="' + k + '"><span class="theme-a">' + apercu + '</span><b>' + titre + '</b><span>' + txt + '</span>' + (actif ? '<i>Utilisée</i>' : '') + '</button>';
  return h + '<div class="bloc"><div class="rangee" style="justify-content:space-between;margin:18px 2px 8px"><h2>Apparence</h2></div><div class="carte"><div class="theme-g">' +
    carte('classique', 'Classique', 'L’apparence habituelle de SAS STOCK.', '<i style="background:#10261F"></i><i style="background:#F1F4EF"></i><i style="background:#0E7A53"></i><i style="background:#F2A413"></i>', !on) +
    carte('foret', 'Forêt & Ivoire', 'Nouvelle : menu latéral, cartes arrondies, graphiques et animations.', '<i style="background:#0E2F25"></i><i style="background:#F5F2EA"></i><i style="background:#D5EBDF"></i><i style="background:#E5874A"></i>', on) +
    '</div><p class="petit doux" style="margin-top:10px">Le choix s’applique à tous les appareils de la boutique. Rien ne change dans les ventes, le stock ou les calculs.</p></div></div>';
};
A.choisirTheme = d => {
  const on = d.t === 'foret';
  if (on) C.db.meta.opt.theme = 'foret'; else delete C.db.meta.opt.theme;
  sauver(); appliquerTheme(on); rendre(); toast(on ? 'Apparence Forêt & Ivoire activée' : 'Apparence classique rétablie');
};
document.head.insertAdjacentHTML('beforeend', '<style>.theme-g{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}' +
  '.theme-c{position:relative;display:flex;flex-direction:column;align-items:flex-start;gap:4px;text-align:left;padding:12px;border-radius:16px;border:1.5px solid var(--trait);background:var(--surface);color:var(--encre);font:inherit;cursor:pointer}' +
  '.theme-c.on{border-color:var(--vert);box-shadow:0 0 0 3px var(--vert-p)}.theme-c b{font-size:.98rem}.theme-c > span:not(.theme-a){font-size:.8rem;color:var(--doux);line-height:1.35}' +
  '.theme-a{display:flex;gap:4px;width:100%;height:46px;margin-bottom:8px}.theme-a i{flex:1;border-radius:9px;border:1px solid rgba(0,0,0,.06)}' +
  '.theme-c > i{position:absolute;top:10px;right:10px;font-style:normal;font-size:.7rem;font-weight:700;background:var(--vert);color:#fff;border-radius:99px;padding:2px 8px}</style>');

/* ouverture : logo sur fond forêt, puis un cercle découvre l'application (apparence Forêt seulement) */
(function intro() {
  if (!TH() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('div'); el.id = 'intro';
  el.innerHTML = '<div class="in">' + LOGO + '<b>SAS STOCK</b><span>Stocks et caisses</span></div>';
  document.body.appendChild(el);
  setTimeout(() => el.classList.add('part'), 900);
  setTimeout(() => el.remove(), 1900);
})();
setTimeout(() => { if (typeof S !== 'undefined' && S.user && TH()) rendre(); }, 0);
}
