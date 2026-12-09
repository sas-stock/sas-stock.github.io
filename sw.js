/* SAS STOCK — fonctionnement hors ligne. Changer VERSION à chaque mise à jour. */
const VERSION = 'sas-stock-2.18.0';
const FICHIERS = ['./', 'index.html', 'lic.js', 'core.js', 'ui.js', 'ui2.js', 'ui3.js', 'fb.js', 'facture.js', 'plus.js', 'retours.js', 'classement.js', 'lots.js', 'inventaire.js', 'simul.js', 'bcs.js', 'playstore.js', 'relances.js', 'commandes.js', 'compta.js', 'notif.js', 'tarifs.js', 'vitrine.js', 'consent.js', 'theme.js', 'theme-pages.js', 'theme.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable.png'];
/* 2.15.0 : la liaison avec le serveur (Firebase) est gardée dès l'installation. Avant, elle
   n'était gardée qu'après un premier usage : la première ouverture hors ligne après chaque mise
   à jour démarrait sans elle, et les ventes ne partaient plus avant la réouverture suivante. */
const FIREBASE = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => 'https://www.gstatic.com/firebasejs/12.6.0/' + f);
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c =>
  c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))
    .then(() => Promise.all(FIREBASE.map(u => fetch(u, { mode: 'cors', cache: 'reload' }).then(r => r.ok ? c.put(u, r) : null).catch(() => null)))) // sans réseau vers Google : l'installation réussit quand même
).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.pathname.endsWith('.apk')) return; // le fichier d'installation Android n'est pas mis en cache
  const fb = u.hostname === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/');
  if (u.origin !== location.origin && !fb) return; // ne jamais intercepter Firebase (données) ni les autres sites
  /* Les fichiers de l'application viennent tous de la même version : ceux gardés à l'installation
     ne sont plus remplacés un par un en arrière-plan (une ouverture pouvait mélanger l'ancienne
     et la nouvelle version). Une nouvelle version arrive entière, avec un nouveau VERSION. */
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(r => {
    if (r && r.status === 200 && (fb || u.origin === location.origin)) c.put(e.request, r.clone());
    return r;
  }))));
});
