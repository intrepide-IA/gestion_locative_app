/*
 * Français et anglais des pages du locataire. Le texte français sert de clé ; sans traduction, il s'affiche tel quel.
 * La langue vient du contenu envoyé par le propriétaire ; avant de l'avoir lu, de la dernière visite ou du téléphone.
 */
'use strict';
const langue = (() => {
  const EN = {
    'Mon logement | Onílé': 'My home | Onílé',
    'Signer le contrat | Onílé': 'Sign the contract | Onílé',
    'Ouverture de votre espace': 'Opening your space',
    'Ouverture du contrat': 'Opening the contract',
    'Cela peut prendre une minute avec une connexion lente.': 'This can take a minute on a slow connection.',
    'Réessayer': 'Try again',
    'Accès fermé': 'Access closed',
    'Cet accès a été coupé ou remplacé. Demandez un nouveau lien à votre propriétaire.': 'This access was closed or replaced. Ask your landlord for a new link.',
    'Lien incomplet': 'Incomplete link',
    'Ouvrez le lien directement depuis le message de votre propriétaire, sans le recopier.': 'Open the link straight from your landlord’s message, without copying it by hand.',
    'Lien déjà utilisé': 'Link already used',
    'Ce lien a déjà été ouvert sur un autre téléphone ou navigateur. Demandez un nouveau lien à votre propriétaire.': 'This link was already opened on another phone or browser. Ask your landlord for a new link.',
    'Lien expiré': 'Link expired',
    'Demandez un nouveau lien à votre propriétaire.': 'Ask your landlord for a new link.',
    'Connexion impossible': 'Cannot connect',
    'Vérifiez votre connexion Internet, puis réessayez.': 'Check your internet connection, then try again.',
    'Ouvrez votre lien': 'Open your link',
    'Pour entrer dans votre espace, touchez le lien envoyé par votre propriétaire.': 'To enter your space, tap the link your landlord sent you.',

    'Votre espace est protégé': 'Your space is locked',
    'Choisissez un code': 'Choose a code',
    'Votre code à 4 chiffres': 'Your 4-digit code',
    '4 chiffres au choix, même 0000': 'Any 4 digits, even 0000',
    'Valider': 'Confirm',
    'Déverrouiller avec mon téléphone': 'Unlock with my phone',
    'Annuler': 'Cancel',
    'Code oublié ? Demandez un nouveau lien à votre propriétaire.': 'Forgot your code? Ask your landlord for a new link.',
    'Entrez 4 chiffres.': 'Enter 4 digits.',
    'Ce code n’est pas le bon. Réessayez.': 'That code is not right. Try again.',
    'Le téléphone n’a pas été déverrouillé. Réessayez.': 'The phone was not unlocked. Try again.',

    'Bonjour, {0}': 'Hello, {0}',
    'Bonsoir, {0}': 'Good evening, {0}',
    'Votre logement': 'Your home',
    'Réglages': 'Settings',
    'Lire et signer mon contrat': 'Read and sign my contract',
    'Derniers reçus et factures': 'Latest receipts and invoices',
    'Pour garder cette page sous la main : touchez Partager, puis « Sur l’écran d’accueil ».': 'To keep this page handy: tap Share, then “Add to Home Screen”.',
    'Ajouter à mon écran d’accueil': 'Add to my home screen',
    'Mes loyers': 'My rent',
    'À payer': 'To pay',
    'Voir la suite': 'Show more',
    'Déjà payé': 'Already paid',
    'Mes papiers': 'My documents',
    'Choisir les papiers à voir': 'Choose which documents to show',
    'Vos reçus et vos factures apparaîtront ici.': 'Your receipts and invoices will appear here.',
    'Mon téléphone': 'My phone',
    'Vous pouvez protéger votre espace. Ce n’est pas obligatoire.': 'You can lock your space. It is optional.',
    'Protéger par un code': 'Lock with a code',
    'Changer mon code': 'Change my code',
    'Utiliser le verrouillage du téléphone': 'Use my phone’s screen lock',
    'Retirer la protection': 'Remove the lock',
    'Ce navigateur ne permet pas de garder ce réglage.': 'This browser cannot save this setting.',
    'Le verrouillage du téléphone n’a pas été activé.': 'The phone’s screen lock was not turned on.',
    'Rubriques': 'Sections',
    'Accueil': 'Home',
    'Loyers': 'Rent',
    'Papiers': 'Documents',
    'Retour': 'Back',
    'Document': 'Document',
    'Enregistrer ou imprimer': 'Save or print',

    'aujourd’hui': 'today',
    'demain': 'tomorrow',
    'dans {0} jours': 'in {0} days',
    '{0} jour': '{0} day',
    '{0} jours': '{0} days',
    'Loyer': 'Rent',
    'Loyer en retard': 'Rent overdue',
    'Loyer à payer': 'Rent to pay',
    'Vous êtes à jour': 'You are up to date',
    'Tout est payé': 'All paid',
    'Aucun loyer enregistré': 'No rent recorded',
    'Prochain loyer': 'Next rent',
    '{0} {1}, le {2}': '{0} {1}, on {2}',
    'À payer depuis le {0}': 'Due since {0}',
    'Déjà payé : {0}': 'Already paid: {0}',
    'Ensuite : {0} le {1}': 'Next: {0} on {1}',
    'Gardé pour les prochains loyers : {0}': 'Kept for your next rent: {0}',
    'Avant le {0}': 'Before {0}',
    'En retard': 'Overdue',
    'Payé en partie': 'Partly paid',
    'À venir': 'Upcoming',
    'Payé': 'Paid',

    'Crédit terminé ?': 'Credit used up?',
    'Dernier jour': 'Last day',
    'Crédit restant': 'Credit left',
    'Vérifiez votre compteur.': 'Check your meter.',
    'Crédit restant estimé, jusqu’au {0}': 'Estimated credit left, until {0}',
    '{0} {1} au dernier calcul. ': '{0} {1} at the last calculation. ',
    'Coupure à l’index {0}.': 'Cut-off at reading {0}.',
    ' Relevé du {0}.': ' Read on {0}.',
    '{0} : votre crédit est sans doute terminé. Vérifiez votre compteur.': '{0}: your credit has probably run out. Check your meter.',
    '{0} : votre crédit peut se terminer {1}.': '{0}: your credit may run out {1}.',
    'Compteurs': 'Meters',

    'Appeler le propriétaire': 'Call the landlord',
    'Mon contrat': 'My contract',
    'Mes reçus': 'My receipts',
    'Mes factures': 'My invoices',
    'Reçus': 'Receipts',
    'Factures': 'Invoices',
    'Contrat': 'Contract',
    'Tout': 'All',
    'votre propriétaire': 'your landlord',
    'Informations envoyées par {0} le {1}.': 'Information sent by {0} on {1}.',

    'Votre contrat de location': 'Your lease contract',
    'Contrat de location': 'Lease contract',
    '1. Lisez le contrat': '1. Read the contract',
    'Afficher tout le contrat': 'Show the full contract',
    'Réduire le contrat': 'Collapse the contract',
    '2. Photo de votre pièce d’identité': '2. Photo of your ID',
    'Carte d’identité ou passeport, bien à plat et lisible. Seul votre propriétaire pourra la voir.': 'ID card or passport, lying flat and easy to read. Only your landlord will be able to see it.',
    'Votre pièce d’identité': 'Your ID',
    'Prendre ou choisir une photo': 'Take or choose a photo',
    'Changer la photo': 'Change the photo',
    '3. Signez': '3. Sign',
    'Avec le doigt, dans le cadre blanc.': 'With your finger, inside the white box.',
    'Zone de signature': 'Signature area',
    'Effacer': 'Clear',
    'Signer et envoyer': 'Sign and send',
    'Envoi en cours…': 'Sending…',
    'Lien non valable': 'Link not valid',
    'Ce lien a déjà servi ou a été annulé. Demandez un nouveau lien à votre propriétaire.': 'This link was already used or cancelled. Ask your landlord for a new link.',
    'Contrat déjà signé': 'Contract already signed',
    'Votre signature a bien été transmise à votre propriétaire. Vous n’avez rien d’autre à faire.': 'Your signature has reached your landlord. You have nothing else to do.',
    '{0} vous propose de signer le contrat du logement {1}. Cela prend quelques minutes.': '{0} invites you to sign the contract for {1}. It takes a few minutes.',
    'L’état des lieux d’entrée est à la fin du document.': 'The move-in condition report is at the end of the document.',
    'J’ai lu le contrat et l’état des lieux d’entrée. Ma signature vaut pour les deux.': 'I have read the contract and the move-in condition report. My signature applies to both.',
    'J’ai lu le contrat et j’en accepte les conditions.': 'I have read the contract and I accept its terms.',
    'Cette photo ne peut pas être lue. Essayez avec une autre.': 'This photo cannot be read. Try another one.',
    'Ajoutez la photo de votre pièce d’identité.': 'Add the photo of your ID.',
    'Signez dans le cadre blanc.': 'Sign inside the white box.',
    'Cochez la case pour confirmer que vous avez lu le document.': 'Tick the box to confirm that you have read the document.',
    'La photo est trop lourde. Choisissez-en une autre.': 'The photo is too large. Choose another one.',
    'L’envoi a échoué. Réessayez dans un instant.': 'Sending failed. Try again in a moment.',
    'Contrat signé': 'Contract signed',
    'Merci. {0} reçoit votre signature et vous enverra votre exemplaire du contrat. Vous pouvez fermer cette page.': 'Thank you. {0} is receiving your signature and will send you your copy of the contract. You can close this page.',
    'Pas de connexion Internet. Vos informations sont toujours là : réessayez.': 'No internet connection. Your information is still here: try again.',
  };
  const CLE = 'onile:langue';
  let anglais = false;

  /** Textes écrits dans la page : [remettre en français, mettre en anglais], une seule lecture au premier passage. */
  let fixes = null;
  function textesDeLaPage() {
    const trouves = [];
    const noter = (fr, poser) => {
      const cle = fr.trim();
      if (EN[cle]) trouves.push({ fr, en: fr.replace(cle, EN[cle]), poser });
    };
    noter(document.title, (t) => (document.title = t));
    const marche = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = marche.nextNode(); n; n = marche.nextNode()) {
      const noeud = n;
      noter(noeud.data, (t) => (noeud.data = t));
    }
    for (const attribut of ['aria-label', 'alt', 'title']) {
      for (const e of document.querySelectorAll(`[${attribut}]`)) noter(e.getAttribute(attribut), (t) => e.setAttribute(attribut, t));
    }
    return trouves;
  }

  function choisir(nouvelle) {
    fixes ??= textesDeLaPage();
    try {
      localStorage.setItem(CLE, nouvelle);
    } catch {
      // Navigation privée : la langue revient avec le contenu.
    }
    if ((nouvelle === 'en') === anglais) return;
    anglais = nouvelle === 'en';
    document.documentElement.lang = anglais ? 'en' : 'fr';
    for (const f of fixes) f.poser(anglais ? f.en : f.fr);
  }

  /** tr`Déjà payé : ${somme}` ou tr('Valider'). */
  function tr(texte, ...valeurs) {
    const cle = typeof texte === 'string' ? texte : texte.reduce((s, morceau, i) => `${s}{${i - 1}}${morceau}`);
    return ((anglais && EN[cle]) || cle).replace(/\{(\d)\}/g, (tout, i) => (i < valeurs.length ? String(valeurs[i]) : tout));
  }

  let connue = null;
  try {
    connue = localStorage.getItem(CLE);
  } catch {
    // Stockage refusé : langue du téléphone.
  }
  choisir(connue ?? (/^en/i.test(navigator.language) ? 'en' : 'fr'));
  return { tr, choisir, region: () => (anglais ? 'en-GB' : 'fr-FR') };
})();
const { tr } = langue;
