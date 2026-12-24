/* Espace du locataire, en lecture seule. La clé est dans la partie « # » du lien : ni le site ni l'API ne la reçoivent. */
'use strict';
(async () => {
  const $ = (id) => document.getElementById(id);
  const VUES = ['message', 'verrou', 'contenu', 'lecture'];
  const montrer = (vue) => {
    for (const v of VUES) $(v).hidden = v !== vue;
    scrollTo(0, 0);
  };
  function afficherMessage(titre, texte, reessayer) {
    $('m-titre').textContent = titre;
    $('m-texte').textContent = texte;
    $('m-bouton').hidden = !reessayer;
    montrer('message');
  }
  const erreur = (zone, texte) => {
    $(zone).textContent = texte;
    $(zone).hidden = !texte;
  };
  $('m-bouton').onclick = () => location.reload();
  addEventListener('hashchange', () => location.reload());

  /* ---------- Accès gardé sur ce téléphone ---------- */

  // Navigation privée ou stockage refusé : l'espace s'ouvre quand même, sans être mémorisé.
  const lire = (cle) => {
    try {
      return JSON.parse(localStorage.getItem(cle));
    } catch {
      return null;
    }
  };
  const garder = (cle, valeur) => {
    try {
      if (valeur === null) localStorage.removeItem(cle);
      else localStorage.setItem(cle, JSON.stringify(valeur));
      return true;
    } catch {
      return false;
    }
  };
  const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const FERME = ['Accès fermé', 'Cet accès a été coupé ou remplacé. Demandez un nouveau lien à votre propriétaire.'];

  const appeler = (chemin, options) => fetch(`/api/locataires/${chemin}`, { signal: AbortSignal.timeout(60000), cache: 'no-store', ...options });

  /** Lien d'invitation (#id.clé.invitation), icône d'iPhone (#id.clé.jjeton) ou accès déjà gardé. */
  async function trouverAcces() {
    if (!location.hash) return lire('onile:acces');
    const m = /^#([0-9a-f]{32})\.([0-9a-f]{64})\.(j?)([0-9a-f]{64})$/.exec(location.hash);
    if (!m) throw ['Lien incomplet', 'Ouvrez le lien directement depuis le message de votre propriétaire, sans le recopier.'];
    const [, id, cle, dejaOuvert, secret] = m;
    const connu = lire('onile:acces');
    if (connu?.id === id) return connu;
    let jeton = secret;
    if (!dejaOuvert) {
      const r = await appeler(`${id}/ouvrir`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invitation: secret }) });
      if (r.status === 404) throw FERME;
      if (r.status === 409) throw ['Lien déjà utilisé', 'Ce lien a déjà été ouvert sur un autre téléphone ou navigateur. Demandez un nouveau lien à votre propriétaire.'];
      if (r.status === 410) throw ['Lien expiré', 'Demandez un nouveau lien à votre propriétaire.'];
      if (!r.ok) throw new Error('statut ' + r.status);
      jeton = (await r.json()).jeton;
    }
    const acces = { id, cle, jeton };
    garder('onile:acces', acces);
    garder('onile:verrou', null);
    return acces;
  }

  const octets = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const base64 = (o) => btoa(String.fromCharCode(...new Uint8Array(o)));

  async function charger(acces) {
    const r = await appeler(`${acces.id}/espace`, { headers: { Authorization: `Bearer ${acces.jeton}` } });
    if (r.status === 404) {
      garder('onile:acces', null);
      garder('onile:verrou', null);
      history.replaceState(null, '', '/locataire');
      throw FERME;
    }
    if (!r.ok) throw new Error('statut ' + r.status);
    const { contenu, publie_le } = await r.json();
    try {
      const cle = await crypto.subtle.importKey('raw', Uint8Array.from(acces.cle.match(/../g), (h) => parseInt(h, 16)), 'AES-GCM', false, ['decrypt']);
      const clair = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: octets(contenu.iv) }, cle, octets(contenu.donnees));
      return { espace: JSON.parse(new TextDecoder().decode(clair)), publie_le };
    } catch {
      throw ['Lien incomplet', 'Demandez un nouveau lien à votre propriétaire.'];
    }
  }

  /* ---------- Verrou facultatif : protège l'écran de ce téléphone, rien d'autre ---------- */

  const empreinte = async (sel, code) => base64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sel + code)));
  const alea = (n) => crypto.getRandomValues(new Uint8Array(n));

  async function creerVerrouTelephone() {
    const c = await navigator.credentials.create({
      publicKey: {
        challenge: alea(32),
        rp: { name: 'Onílé' },
        user: { id: alea(16), name: 'Mon logement', displayName: 'Mon logement' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      },
    });
    return { telephone: base64(c.rawId) };
  }
  const demanderTelephone = (verrou) =>
    navigator.credentials.get({ publicKey: { challenge: alea(32), userVerification: 'required', allowCredentials: [{ type: 'public-key', id: octets(verrou.telephone), transports: ['internal'] }] } });

  /** Écran du code. `verrou` : à déverrouiller ; sans lui : choisir un nouveau code. Rend le code choisi, ou null si annulé. */
  function ecranVerrou(verrou) {
    return new Promise((fini) => {
      $('v-titre').textContent = verrou ? 'Votre espace est protégé' : 'Choisissez un code';
      $('v-code').hidden = Boolean(verrou?.telephone);
      $('v-telephone').hidden = !verrou?.telephone;
      $('v-annuler').hidden = Boolean(verrou);
      $('v-oubli').hidden = !verrou;
      document.querySelector('label[for=code]').textContent = verrou ? 'Votre code à 4 chiffres' : '4 chiffres au choix, même 0000';
      $('code').value = '';
      erreur('v-erreur', '');
      montrer('verrou');
      (verrou?.telephone ? $('v-telephone') : $('code')).focus();
      $('verrou').onsubmit = async (e) => {
        e.preventDefault();
        const code = $('code').value;
        if (!/^\d{4}$/.test(code)) return erreur('v-erreur', 'Entrez 4 chiffres.');
        if (!verrou || (await empreinte(verrou.sel, code)) === verrou.code) return fini(code);
        $('code').value = '';
        erreur('v-erreur', 'Ce code n’est pas le bon. Réessayez.');
      };
      $('v-telephone').onclick = () => demanderTelephone(verrou).then(() => fini(''), () => erreur('v-erreur', 'Le téléphone n’a pas été déverrouillé. Réessayez.'));
      $('v-annuler').onclick = () => fini(null);
    });
  }

  /* ---------- Affichage ---------- */

  const el = (balise, texte, classe) => {
    const e = document.createElement(balise);
    if (texte) e.textContent = texte;
    if (classe) e.className = classe;
    return e;
  };
  const francs = (n) => `${Math.round(n).toLocaleString('fr-FR')} FCFA`;
  const jourLocal = (iso) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  const date = (iso) => jourLocal(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const mois = (e) => new Date(e.annee, e.mois - 1, 15).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const majuscule = (t) => t[0].toUpperCase() + t.slice(1);
  /** Nombre de jours d'ici à cette date (négatif : passée). */
  const dans = (iso) => Math.round((jourLocal(iso.slice(0, 10)) - new Date().setHours(12, 0, 0, 0)) / 86400000);
  const delai = (n) => (n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : `dans ${n} jours`);

  function rang(balise, titre, detail, droite, sousDroite, classe) {
    const r = el(balise, '', 'rang');
    const gauche = el('span');
    gauche.append(el('strong', titre), el('small', detail));
    const d = el('span');
    if (droite) d.append(el('strong', droite, classe));
    if (sousDroite) d.append(el('small', sousDroite, classe));
    r.append(gauche, d);
    return r;
  }
  function liste(zone, bouton, lignes, visibles) {
    const remplir = (tout) => {
      $(zone).replaceChildren(...(tout ? lignes : lignes.slice(0, visibles)).map((r) => {
        const li = el('li');
        li.append(r);
        return li;
      }));
      $(bouton).hidden = tout || lignes.length <= visibles;
    };
    $(bouton).onclick = () => remplir(true);
    remplir(false);
  }

  function afficher({ espace: x, publie_le }) {
    $('titre').textContent = x.logement || 'Votre logement';
    $('sous-titre').textContent = `${x.nom}, locataire${x.bailleur.nom ? ` de ${x.bailleur.nom}` : ''}`;

    const dues = x.echeances.filter((e) => e.regle < e.montant);
    const retards = dues.filter((e) => dans(e.date) < 0);
    const retard = retards.reduce((t, e) => t + e.montant - e.regle, 0);
    const suivante = dues.find((e) => dans(e.date) >= 0);

    const avis = [];
    if (suivante && dans(suivante.date) <= 7) avis.push([`Loyer de ${mois(suivante)} à payer ${delai(dans(suivante.date))} : ${francs(suivante.montant - suivante.regle)}.`]);
    for (const c of x.compteurs) {
      if (!c.epuisement) continue;
      const n = dans(c.epuisement);
      if (n < 0) avis.push([`${c.nom} : votre crédit est sans doute terminé. Vérifiez votre compteur.`, true]);
      else if (n <= 13) avis.push([`${c.nom} : votre crédit peut se terminer ${delai(n)}. Vérifiez votre compteur.`]);
    }
    $('avis').replaceChildren(...avis.map(([texte, grave]) => el('p', texte, grave ? 'avis grave' : 'avis')));

    const loyer = $('loyer');
    if (retard) loyer.replaceChildren(el('p', 'Loyer en retard', 'discret'), el('p', francs(retard), 'montant retard'), el('p', `Depuis le ${date(retards[0].date)}`));
    else if (suivante) loyer.replaceChildren(el('p', 'Prochain loyer', 'discret'), el('p', francs(suivante.montant - suivante.regle), 'montant'), el('p', `À payer le ${date(suivante.date)}`));
    else loyer.replaceChildren(el('p', 'Loyer', 'discret'), el('p', 'Tout est réglé', 'montant'));
    if (retard && suivante) loyer.append(el('p', `Ensuite : ${francs(suivante.montant - suivante.regle)} le ${date(suivante.date)}`));
    if (x.avance > 0) loyer.append(el('p', `Payé d’avance : ${francs(x.avance)}`, 'discret'));
    const numero = (x.bailleur.telephone ?? '').replace(/[^\d+]/g, '');
    if (numero) {
      const a = el('a', `Appeler ${x.bailleur.nom || 'le propriétaire'}`);
      a.href = `tel:${numero}`;
      a.className = 'secondaire bouton';
      a.style.margin = '16px 0 0';
      loyer.append(a);
    }

    $('signer').hidden = !x.signer;
    if (x.signer) $('signer').href = '/signer#' + x.signer.split('#')[1];

    $('compteurs').replaceChildren(...x.compteurs.map((c) => {
      const carte = el('section', '', 'carte');
      carte.append(el('p', `Crédit : ${c.nom.toLowerCase()}`, 'discret'), el('p', `${c.stock.toLocaleString('fr-FR')} ${c.unite}`, 'montant'), el('p', `Coupure à l’index ${c.coupure.toLocaleString('fr-FR')}`));
      if (c.epuisement && dans(c.epuisement) >= 0) carte.append(el('p', `Fin estimée le ${date(c.epuisement)}`));
      if (c.releveLe) carte.append(el('p', `Calculé sur le relevé du ${date(c.releveLe)}`, 'discret'));
      return carte;
    }));

    // Les échéances à payer d'abord, puis l'historique du plus récent au plus ancien.
    const payees = x.echeances.filter((e) => e.regle >= e.montant).reverse();
    liste('echeances', 'plus-echeances', [...dues, ...payees].map((e) => {
      const n = dans(e.date);
      const solde = e.regle >= e.montant;
      const etat = solde ? 'Payé' : n < 0 ? 'En retard' : e.regle > 0 ? 'Payé en partie' : 'À venir';
      return rang('div', majuscule(mois(e)), `Échéance du ${date(e.date)}`, francs(solde ? e.montant : e.montant - e.regle), etat, !solde && n < 0 ? 'retard' : '');
    }), 4);

    const parDate = [...x.documents].sort((a, b) => (a.type === 'contrat' ? -1 : b.type === 'contrat' ? 1 : (b.date ?? '').localeCompare(a.date ?? '')));
    $('b-documents').hidden = !parDate.length;
    $('sans-document').hidden = parDate.length > 0;
    liste('documents', 'plus-documents', parDate.map((d) => {
      const r = rang('button', d.titre, d.date ? date(d.date) : '', d.montant === null ? 'Lire' : francs(d.montant));
      r.type = 'button';
      r.onclick = () => ouvrirDocument(d, x.images);
      return r;
    }), 6);

    $('maj').textContent = `Informations envoyées par votre propriétaire le ${new Date(publie_le).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}.`;
    $('maj').style.marginTop = '32px';
  }

  /* ---------- Lecture d'un document ---------- */

  const cadre = $('document');
  const ajuster = () => {
    const racine = cadre.contentDocument?.body;
    if (!racine || $('lecture').hidden) return;
    if (innerWidth < 600) racine.style.padding = '16px';
    racine.style.zoom = 1;
    racine.style.zoom = Math.min(1, cadre.clientWidth / cadre.contentDocument.documentElement.scrollWidth);
    cadre.style.height = cadre.contentDocument.documentElement.offsetHeight + 24 + 'px';
  };
  cadre.onload = ajuster;
  addEventListener('resize', ajuster);
  let position = 0;
  function ouvrirDocument(d, images) {
    position = scrollY;
    montrer('lecture');
    cadre.srcdoc = d.html.replace(/@image:(\d+)@/g, (_, i) => images[i] ?? '');
    // Le bouton Retour du téléphone ferme le document, pas l'application.
    history.pushState({ lecture: true }, '');
    $('fermer').focus();
  }
  $('fermer').onclick = () => history.back();
  addEventListener('popstate', () => {
    if ($('lecture').hidden) return;
    montrer('contenu');
    scrollTo(0, position);
  });
  $('imprimer').onclick = () => cadre.contentWindow.print();

  /* ---------- Réglages de ce téléphone ---------- */

  const telephonePossible = await (window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.() ?? Promise.resolve(false)).catch(() => false);
  function afficherReglages() {
    const verrou = lire('onile:verrou');
    $('mettre-code').textContent = verrou?.code ? 'Changer mon code' : 'Protéger par un code';
    $('mettre-telephone').hidden = !telephonePossible || Boolean(verrou?.telephone);
    $('enlever-verrou').hidden = !verrou;
  }
  const poserVerrou = (verrou) => {
    erreur('r-erreur', garder('onile:verrou', verrou) ? '' : 'Ce navigateur ne permet pas de garder ce réglage.');
    afficherReglages();
  };
  $('mettre-code').onclick = async () => {
    const code = await ecranVerrou(null);
    montrer('contenu');
    if (code !== null) {
      const sel = base64(alea(16));
      poserVerrou({ sel, code: await empreinte(sel, code) });
    }
    $('mettre-code').focus();
  };
  $('mettre-telephone').onclick = () => creerVerrouTelephone().then(poserVerrou, () => erreur('r-erreur', 'Le verrouillage du téléphone n’a pas été activé.'));
  $('enlever-verrou').onclick = () => poserVerrou(null);

  if (!matchMedia('(display-mode: standalone)').matches && !navigator.standalone) $('installer-ios').hidden = !iOS;
  if (!iOS) {
    // Sur iPhone, l'icône doit garder l'adresse complète : pas de manifeste, qui imposerait la sienne.
    document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: '/locataire.webmanifest' }));
    addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      $('installer').hidden = false;
      $('installer').onclick = () => {
        $('installer').hidden = true;
        e.prompt();
      };
    });
  }

  /* ---------- Ouverture ---------- */

  const signaler = (e) => (Array.isArray(e) ? afficherMessage(...e) : afficherMessage('Connexion impossible', 'Vérifiez votre connexion Internet, puis réessayez.', true));
  let acces;
  try {
    acces = await trouverAcces();
    if (!acces) throw ['Ouvrez votre lien', 'Pour entrer dans votre espace, touchez le lien envoyé par votre propriétaire.'];
    // iPhone : l'icône de l'écran d'accueil n'a pas la mémoire de Safari, son adresse porte donc l'accès.
    history.replaceState(null, '', iOS ? `/locataire#${acces.id}.${acces.cle}.j${acces.jeton}` : '/locataire');
    const verrou = lire('onile:verrou');
    if (verrou) await ecranVerrou(verrou);
    $('m-titre').textContent = 'Ouverture de votre espace';
    montrer('message');
    afficher(await charger(acces));
  } catch (e) {
    return signaler(e);
  }
  afficherReglages();
  montrer('contenu');
  $('titre').focus({ preventScroll: true });

  // Retour sur la page : dernières informations, sans déranger si le réseau manque.
  let dernier = Date.now();
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden || Date.now() - dernier < 60000 || $('contenu').hidden) return;
    dernier = Date.now();
    try {
      afficher(await charger(acces));
    } catch (e) {
      if (Array.isArray(e)) signaler(e);
    }
  });
})();
