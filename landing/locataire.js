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
    $('m-titre').textContent = tr(titre);
    $('m-texte').textContent = tr(texte);
    $('m-bouton').hidden = !reessayer;
    montrer('message');
  }
  const erreur = (zone, texte) => {
    $(zone).textContent = tr(texte);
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
      $('v-titre').textContent = tr(verrou ? 'Votre espace est protégé' : 'Choisissez un code');
      $('v-code').hidden = Boolean(verrou?.telephone);
      $('v-telephone').hidden = !verrou?.telephone;
      $('v-annuler').hidden = Boolean(verrou);
      $('v-oubli').hidden = !verrou;
      document.querySelector('label[for=code]').textContent = tr(verrou ? 'Votre code à 4 chiffres' : '4 chiffres au choix, même 0000');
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

  const el = (balise, classe, ...enfants) => {
    const e = document.createElement(balise);
    if (classe) e.className = classe;
    e.append(...enfants.filter((x) => x !== '' && x !== null).map((x) => (typeof x === 'string' ? tr(x) : x)));
    return e;
  };
  const SVG = 'http://www.w3.org/2000/svg';
  const icone = (nom) => {
    const s = document.createElementNS(SVG, 'svg');
    s.setAttribute('class', 'icone');
    s.setAttribute('aria-hidden', 'true');
    s.append(document.createElementNS(SVG, 'use'));
    s.firstChild.setAttribute('href', `#i-${nom}`);
    return s;
  };
  const nombre = (n) => Math.round(n).toLocaleString(langue.region());
  const francs = (n) => `${nombre(n)} FCFA`;
  const jourLocal = (iso) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  const date = (iso) => jourLocal(iso).toLocaleDateString(langue.region(), { day: 'numeric', month: 'long', year: 'numeric' });
  const dateCourte = (iso) => jourLocal(iso).toLocaleDateString(langue.region(), { day: 'numeric', month: 'short', year: 'numeric' });
  const mois = (e) => new Date(e.annee, e.mois - 1, 15).toLocaleDateString(langue.region(), { month: 'long', year: 'numeric' });
  const majuscule = (t) => t[0].toUpperCase() + t.slice(1);
  /** Nombre de jours d'ici à cette date (négatif : passée). */
  const dans = (iso) => Math.round((jourLocal(iso.slice(0, 10)) - new Date().setHours(12, 0, 0, 0)) / 86400000);
  const delai = (n) => (n === 0 ? tr('aujourd’hui') : n === 1 ? tr('demain') : tr`dans ${n} jours`);

  /* Onglets */
  const PAGES = ['accueil', 'paiements', 'documents', 'compteurs', 'reglages'];
  function ouvrirPage(page) {
    for (const p of PAGES) $(`p-${p}`).hidden = p !== page;
    for (const b of $('onglets').children) {
      if (b.dataset.page === page) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    scrollTo(0, 0);
    $(`p-${page}`).querySelector('h1').focus({ preventScroll: true });
  }
  for (const b of $('onglets').children) b.onclick = () => ouvrirPage(b.dataset.page);
  $('reglages').onclick = () => ouvrirPage('reglages');

  /** `etat` : bon, partiel, mauvais ou vide. Il donne la couleur ; l'icône et le mot disent la même chose. */
  function rang(balise, signe, etat, titre, detail, droite, sousDroite) {
    return el(balise, `rang ${etat}`,
      el('span', 'signe', icone(signe)),
      el('span', 'texte', el('strong', '', titre), detail ? el('small', '', detail) : ''),
      droite ? el('span', 'droite', el('strong', '', droite), sousDroite ? el('small', '', sousDroite) : '') : '');
  }
  function liste(zone, lignes, visibles) {
    const bouton = $(`plus-${zone}`);
    const remplir = (tout) => {
      $(zone).replaceChildren(...(tout ? lignes : lignes.slice(0, visibles)).map((r) => el('li', '', r)));
      if (bouton) bouton.hidden = tout || lignes.length <= visibles;
    };
    if (bouton) bouton.onclick = () => remplir(true);
    remplir(false);
  }
  const jauge = (part) => {
    const i = el('i');
    i.style.width = `${Math.max(0, Math.min(1, part)) * 100}%`;
    return el('div', 'jauge', i);
  };

  function carteLoyer(x, dues) {
    const retards = dues.filter((e) => dans(e.date) < 0);
    const suivante = dues.find((e) => dans(e.date) >= 0);
    const carte = (classe, signe, titre, montant, ...suite) =>
      el('section', `loyer ${classe}`, el('p', 'haut', icone(signe), titre), el('p', 'montant', ...montant), ...suite);
    const somme = (n) => [`${nombre(n)} `, el('small', '', 'FCFA')];
    const avance = x.avance > 0 ? el('p', 'bande', tr`Gardé pour les prochains loyers : ${francs(x.avance)}`) : '';

    if (retards.length) {
      const reste = retards.reduce((t, e) => t + e.montant - e.regle, 0);
      const regle = retards.reduce((t, e) => t + e.regle, 0);
      return carte('retard', 'alerte', 'Loyer en retard', somme(reste),
        el('p', '', tr`À payer depuis le ${date(retards[0].date)}`),
        regle ? jauge(regle / (regle + reste)) : '',
        regle ? el('p', 'suite', tr`Déjà payé : ${francs(regle)}`) : '',
        suivante ? el('p', 'bande', tr`Ensuite : ${francs(suivante.montant - suivante.regle)} le ${date(suivante.date)}`) : '', avance);
    }
    if (!suivante) return carte('', 'paye', 'Loyer', [x.echeances.length ? 'Tout est payé' : 'Aucun loyer enregistré'], avance);
    // Loin de l'échéance, le locataire doit d'abord voir qu'il est à jour.
    return carte('', dans(suivante.date) > 7 ? 'paye' : 'calendrier', dans(suivante.date) > 7 ? 'Vous êtes à jour' : 'Loyer à payer', somme(suivante.montant - suivante.regle),
      el('p', '', tr`${tr(dans(suivante.date) > 7 ? 'Prochain loyer' : 'À payer')} ${delai(dans(suivante.date))}, le ${date(suivante.date)}`),
      suivante.regle ? jauge(suivante.regle / suivante.montant) : '',
      suivante.regle ? el('p', 'suite', tr`Déjà payé : ${francs(suivante.regle)}`) : '', avance);
  }

  const signeCompteur = (c) => (/eau|water/i.test(c.nom) ? 'eau' : 'courant');
  function carteCompteur(c) {
    const n = c.epuisement ? dans(c.epuisement) : null;
    const etat = n === null ? '' : n < 0 ? 'mauvais' : n <= 13 ? 'partiel' : 'bon';
    return el('section', `compteur ${etat}`,
      el('p', 'haut', el('span', 'pastille', icone(signeCompteur(c))), c.nom),
      el('p', 'montant', n === null ? `${c.stock.toLocaleString(langue.region())} ${c.unite}` : n < 0 ? 'Crédit terminé ?' : n === 0 ? 'Dernier jour' : n > 1 ? tr`${n} jours` : tr`${n} jour`),
      // Jauge pleine : un mois de crédit ou plus.
      n === null ? '' : jauge(n < 0 ? 0.03 : Math.max(0.03, n / 30)),
      el('p', '', n === null ? 'Crédit restant' : n < 0 ? 'Vérifiez votre compteur.' : tr`Crédit restant estimé, jusqu’au ${date(c.epuisement)}`),
      el('p', 'discret', `${n === null ? '' : tr`${c.stock.toLocaleString(langue.region())} ${c.unite} au dernier calcul. `}${tr`Coupure à l’index ${c.coupure.toLocaleString(langue.region())}.`}${c.releveLe ? tr` Relevé du ${date(c.releveLe)}.` : ''}`));
  }

  const SORTES = { recu: ['Reçus', 'recu', 'bon'], facture: ['Factures', 'facture', ''], compteur: ['Compteurs', 'courant', 'partiel'], contrat: ['Contrat', 'papier', ''] };
  let filtre = '';

  function afficher({ espace: x, publie_le }) {
    langue.choisir(x.langue === 'en' ? 'en' : 'fr');
    $('titre').textContent = new Date().getHours() >= 18 ? tr`Bonsoir, ${x.nom}` : tr`Bonjour, ${x.nom}`;
    $('sous-titre').textContent = x.logement || tr('Votre logement');

    const dues = x.echeances.filter((e) => e.regle < e.montant);
    $('loyer').replaceChildren(carteLoyer(x, dues));
    $('signer').hidden = !x.signer;
    if (x.signer) $('signer').href = '/signer#' + x.signer.split('#')[1];

    $('avis').replaceChildren(...x.compteurs.filter((c) => c.epuisement && dans(c.epuisement) <= 13).map((c) => {
      const n = dans(c.epuisement);
      const b = el('button', n < 0 ? 'avis grave' : 'avis', icone(signeCompteur(c)),
        el('span', '', n < 0 ? tr`${c.nom} : votre crédit est sans doute terminé. Vérifiez votre compteur.` : tr`${c.nom} : votre crédit peut se terminer ${delai(n)}.`), icone('suite'));
      b.type = 'button';
      b.onclick = () => ouvrirPage('compteurs');
      return b;
    }));

    /* Gros boutons */
    const action = (balise, signe, texte, faire) => {
      const a = el(balise, '', el('span', 'pastille', icone(signe)), texte);
      if (balise === 'button') a.type = 'button';
      a.onclick = faire;
      return a;
    };
    const papiers = (sorte) => () => {
      filtre = sorte;
      remplirDocuments();
      ouvrirPage('documents');
    };
    const actions = [];
    const numero = (x.bailleur.telephone ?? '').replace(/[^\d+]/g, '');
    if (numero) {
      const a = action('a', 'appeler', 'Appeler le propriétaire', null);
      a.href = `tel:${numero}`;
      actions.push(a);
    }
    const contrat = x.documents.find((d) => d.type === 'contrat');
    if (contrat) actions.push(action('button', 'papier', 'Mon contrat', () => ouvrirDocument(contrat, x.images)));
    if (x.documents.some((d) => d.type === 'recu')) actions.push(action('button', 'recu', 'Mes reçus', papiers('recu')));
    if (x.documents.some((d) => d.type === 'facture')) actions.push(action('button', 'facture', 'Mes factures', papiers('facture')));
    $('actions').replaceChildren(...actions);

    /* Loyers : ce qui reste à payer, du plus ancien au plus lointain, puis les mois payés, du plus récent au plus ancien. */
    const payees = x.echeances.filter((e) => e.regle >= e.montant).reverse();
    $('b-a-payer').hidden = !dues.length;
    $('b-payes').hidden = !payees.length;
    liste('a-payer', dues.map((e) => {
      const [signe, etat, mot] = dans(e.date) < 0 ? ['alerte', 'mauvais', 'En retard'] : e.regle > 0 ? ['calendrier', 'partiel', 'Payé en partie'] : ['calendrier', '', 'À venir'];
      return rang('div', signe, etat, majuscule(mois(e)), tr`Avant le ${dateCourte(e.date)}`, francs(e.montant - e.regle), mot);
    }), 4);
    liste('payes', payees.map((e) => rang('div', 'paye', 'bon', majuscule(mois(e)), '', francs(e.montant), 'Payé')), 6);

    /* Papiers */
    const parDate = [...x.documents].sort((a, b) => (a.type === 'contrat' ? -1 : b.type === 'contrat' ? 1 : (b.date ?? '').localeCompare(a.date ?? '')));
    const ligneDocument = (d) => {
      const [, signe, etat] = SORTES[d.type];
      const r = rang('button', signe, etat, d.titre, [d.montant === null ? '' : francs(d.montant), d.date ? dateCourte(d.date) : ''].filter(Boolean).join(' · '));
      r.append(icone('suite'));
      r.type = 'button';
      r.onclick = () => ouvrirDocument(d, x.images);
      return r;
    };
    const sortes = Object.keys(SORTES).filter((s) => parDate.some((d) => d.type === s));
    if (!sortes.includes(filtre)) filtre = '';
    function remplirDocuments() {
      $('filtres').replaceChildren(...['', ...sortes].map((s) => {
        const b = el('button', '', s ? SORTES[s][0] : 'Tout');
        b.type = 'button';
        b.setAttribute('aria-pressed', String(s === filtre));
        b.onclick = () => {
          filtre = s;
          remplirDocuments();
          $('filtres').querySelector('[aria-pressed=true]').focus();
        };
        return b;
      }));
      liste('documents', parDate.filter((d) => !filtre || d.type === filtre).map(ligneDocument), 8);
    }
    remplirDocuments();
    $('filtres').hidden = sortes.length < 2;
    $('documents').hidden = !parDate.length;
    $('sans-document').hidden = parDate.length > 0;
    const recents = parDate.filter((d) => d.type !== 'contrat');
    $('recents').hidden = !recents.length;
    liste('derniers', recents.map(ligneDocument), 3);

    /* Compteurs : l'onglet n'existe que si le logement en a un. */
    const nom = x.compteurs.length === 1 ? x.compteurs[0].nom : tr('Compteurs');
    $('o-compteurs').hidden = !x.compteurs.length;
    if (x.compteurs.length) $('o-compteurs').replaceChildren(icone(signeCompteur(x.compteurs[0])), el('span', '', nom));
    $('o-compteurs').setAttribute('aria-label', nom);
    $('t-compteurs').textContent = nom;
    $('compteurs').replaceChildren(...x.compteurs.map(carteCompteur));
    if (!x.compteurs.length && !$('p-compteurs').hidden) ouvrirPage('accueil');

    $('maj').textContent = tr`Informations envoyées par ${x.bailleur.nom || tr('votre propriétaire')} le ${new Date(publie_le).toLocaleString(langue.region(), { dateStyle: 'long', timeStyle: 'short' })}.`;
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
    $('d-titre').textContent = d.titre;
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
    $('mettre-code').lastElementChild.textContent = tr(verrou?.code ? 'Changer mon code' : 'Protéger par un code');
    $('l-telephone').hidden = !telephonePossible || Boolean(verrou?.telephone);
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
    $('m-titre').textContent = tr('Ouverture de votre espace');
    montrer('message');
    afficher(await charger(acces));
  } catch (e) {
    return signaler(e);
  }
  afficherReglages();
  montrer('contenu');
  ouvrirPage('accueil');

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
