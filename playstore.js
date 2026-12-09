/* SAS STOCK — version Google Play (2.18.0)
   L'application Android du Play Store ouvre sas-stock.com dans une « Trusted Web Activity » (paquet
   com.sastech.sasstock). Règle de Google Play : dans l'application, rien ne doit pousser à payer la
   licence en dehors de Google Play (tarifs, liens WhatsApp ou téléphone pour acheter, renouveler,
   télécharger l'APK). La vente des licences continue en dehors de l'application, directement avec le client.
   Détection : au lancement par l'application Android, document.referrer vaut « android-app://com.sastech.sasstock » ;
   on le garde pour la session (sessionStorage), qui n'est pas partagée avec les onglets ordinaires de Chrome.
   Sur le site et dans l'APK téléchargé depuis sas-stock.com ouvert dans le navigateur, rien ne change. */
'use strict';
{
let play = false;
try {
  if (String(document.referrer || '').indexOf('android-app://com.sastech.sasstock') === 0) sessionStorage.setItem('sas_play', '1');
  play = sessionStorage.getItem('sas_play') === '1' || /[?&]src=play(&|$)/.test(location.search);
  if (play) sessionStorage.setItem('sas_play', '1');
} catch (e) {}
window.SAS_PLAY = play;
if (play) {
  const neutre = 'L’application se rouvrira toute seule dès que la licence de votre boutique sera active.';
  /* écrans d'entrée : pas de tarifs, pas de lien d'achat ni de contact commercial */
  window.blocTarifs = () => '';
  lienDemande = () => '';
  blocContact = () => '';
  const vueActivationPlay = vueActivation;
  vueActivation = function () {
    const r = etat.raison, mail = compte ? '<div class="code" style="font-size:1rem;letter-spacing:0;word-break:break-all">' + esc(compte.email) + '</div>' : '';
    const changer = '<button class="btn large" style="margin-top:10px" data-a="quitterCompte">Utiliser un autre compte Google</button>';
    if (r === 'essaiFini') return porte('<p class="ex">Votre essai gratuit de ' + JESSAI + ' jours s’est terminé le ' + dj(etat.expDate.getTime()) + '. <b>Tout ce que vous avez saisi est conservé.</b></p><div class="carte"><span class="petit doux gras">Votre compte</span>' + mail + '<p class="petit doux" style="margin-top:10px">' + neutre + '</p></div>' + changer);
    if (r === 'expiree') return porte('<p class="ex">La licence de votre boutique a pris fin le ' + dj(etat.expDate.getTime()) + '. Vos données sont conservées.</p><div class="carte"><span class="petit doux gras">Votre compte</span>' + mail + '<p class="petit doux" style="margin-top:10px">' + neutre + '</p></div>' + changer);
    if (r === 'attente') return porte('<p class="ex">Votre compte est créé. La licence de votre boutique n’est pas encore active.</p><div class="carte"><span class="petit doux gras">Votre compte</span>' + mail + '<button class="btn mini" data-a="copier" data-t="' + esc(compte.email) + '">Copier l’adresse</button><p class="petit doux" style="margin-top:10px">' + neutre + '</p></div>' + changer);
    return vueActivationPlay();
  };
  const modaleLicencePlay = modaleLicence;
  modaleLicence = function () {
    modaleLicencePlay();
    nettoyer(document);
    document.querySelectorAll('#modale .carte p').forEach(p => { if (/Demandez votre licence|Ou contactez/.test(p.textContent)) p.remove(); });
  };
  A.licence = () => modaleLicence();
  /* filet de sécurité : tout ce qui reste à l'écran (page de présentation, réglages…) */
  const telV = String(REVENDEUR.tel || '').replace(/\D/g, ''), num2 = String(REVENDEUR.tel2 || '').replace(/\D/g, '');
  const versVendeur = h => { const d = String(h || '').replace(/\D/g, ''); return (/wa\.me|^tel:/.test(h)) && ((telV && d.indexOf(telV.slice(-8)) >= 0) || (num2 && d.indexOf(num2.slice(-8)) >= 0)); };
  function nettoyer(rac) {
    rac.querySelectorAll('.tarifs, #abonnements, a[href="#abonnements"], a[href*="telecharger.html"], .contact').forEach(e => e.remove());
    rac.querySelectorAll('a[href]').forEach(a => { if (versVendeur(a.getAttribute('href'))) a.remove(); });
    rac.querySelectorAll('.v-faq details').forEach(d => { if (/abonnement|payer|tarif|prix/i.test(d.textContent)) d.remove(); });
    rac.querySelectorAll('[data-a="copierLienDl"]').forEach(b => { const bl = b.closest('.bloc'); if (bl) bl.remove(); });
  }
  let prevu = false;
  const obs = new MutationObserver(() => { if (prevu) return; prevu = true; queueMicrotask(() => { prevu = false; nettoyer(document); }); });
  const go = () => { nettoyer(document); obs.observe(document.body, { childList: true, subtree: true }); };
  if (document.body) go(); else document.addEventListener('DOMContentLoaded', go);
}
}
