/* Page de signature du locataire. La clé est dans la partie « # » du lien : ni le site ni l'API ne la reçoivent. */
'use strict';
(async () => {
  const $ = (id) => document.getElementById(id);
  const [id, cleTexte] = location.hash.slice(1).split('.');
  // Sur Vercel, l'API est chez Render ; ailleurs, le site et l'API ont la même adresse.
  const route = (location.hostname.endsWith('.vercel.app') ? 'https://onile-api.onrender.com' : '') + '/api/signatures/' + id;

  function afficherMessage(titre, texte, reessayer) {
    $('contenu').hidden = true;
    $('message').hidden = false;
    $('m-titre').textContent = tr(titre);
    $('m-texte').textContent = tr(texte);
    $('m-bouton').hidden = !reessayer;
    scrollTo(0, 0);
  }
  $('m-bouton').onclick = () => location.reload();
  // Un autre lien collé dans le même onglet ne recharge pas la page tout seul.
  addEventListener('hashchange', () => location.reload());

  const octets = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const base64 = (o) => {
    let s = '';
    for (let i = 0; i < o.length; i += 32768) s += String.fromCharCode(...o.subarray(i, i + 32768));
    return btoa(s);
  };

  const FINS = {
    404: ['Lien non valable', 'Ce lien a déjà servi ou a été annulé. Demandez un nouveau lien à votre propriétaire.'],
    409: ['Contrat déjà signé', 'Votre signature a bien été transmise à votre propriétaire. Vous n’avez rien d’autre à faire.'],
    410: ['Lien expiré', 'Demandez un nouveau lien à votre propriétaire.'],
  };

  if (!/^[0-9a-f]{32}$/.test(id) || !/^[0-9a-f]{64}$/.test(cleTexte ?? '')) {
    return afficherMessage('Lien incomplet', 'Ouvrez le lien directement depuis le message de votre propriétaire, sans le recopier.');
  }

  let cle, doc;
  try {
    const r = await fetch(route, { signal: AbortSignal.timeout(90000) });
    if (FINS[r.status]) return afficherMessage(...FINS[r.status]);
    if (!r.ok) throw new Error('statut ' + r.status);
    const { document: d } = await r.json();
    try {
      cle = await crypto.subtle.importKey('raw', Uint8Array.from(cleTexte.match(/../g), (h) => parseInt(h, 16)), 'AES-GCM', false, ['encrypt', 'decrypt']);
      doc = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: octets(d.iv) }, cle, octets(d.donnees))));
    } catch {
      return afficherMessage('Lien incomplet', 'Ouvrez le lien directement depuis le message de votre propriétaire, sans le recopier.');
    }
  } catch {
    return afficherMessage('Connexion impossible', 'Vérifiez votre connexion Internet, puis réessayez.', true);
  }

  langue.choisir(doc.langue === 'en' ? 'en' : 'fr');
  $('resume').textContent = tr`${doc.bailleur} vous propose de signer le contrat du logement ${doc.logement}. Cela prend quelques minutes.`;
  $('annexe').textContent = doc.etatDesLieux ? tr('L’état des lieux d’entrée est à la fin du document.') : '';
  $('annexe').hidden = !doc.etatDesLieux;
  $('nom').textContent = doc.locataire;
  $('t-accord').textContent = tr(doc.etatDesLieux
    ? 'J’ai lu le contrat et l’état des lieux d’entrée. Ma signature vaut pour les deux.'
    : 'J’ai lu le contrat et j’en accepte les conditions.');
  $('message').hidden = true;
  $('contenu').hidden = false;
  $('titre').focus({ preventScroll: true });

  const cadre = $('document');
  const ajuster = () => {
    const racine = cadre.contentDocument?.body;
    if (!racine) return;
    // Marges d’une feuille imprimée : trop larges pour un téléphone, le tableau de l’état des lieux déborderait.
    if (innerWidth < 600) racine.style.padding = '16px';
    racine.style.zoom = 1;
    racine.style.zoom = Math.min(1, cadre.clientWidth / cadre.contentDocument.documentElement.scrollWidth);
    cadre.style.height = cadre.contentDocument.documentElement.offsetHeight + 24 + 'px';
  };
  cadre.onload = ajuster;
  addEventListener('resize', ajuster);
  cadre.srcdoc = doc.html;
  $('deplier').onclick = () => {
    const replie = $('feuille').classList.toggle('repliee');
    $('deplier').textContent = tr(replie ? 'Afficher tout le contrat' : 'Réduire le contrat');
    if (replie) $('feuille').scrollIntoView({ block: 'start' });
  };

  let piece = null;
  const erreur = (zone, texte) => {
    $(zone).textContent = tr(texte);
    $(zone).hidden = !texte;
  };
  $('piece').onchange = async (e) => {
    const fichier = e.target.files[0];
    e.target.value = '';
    if (!fichier) return;
    erreur('e-piece', '');
    const url = URL.createObjectURL(fichier);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const echelle = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
      const toile = document.createElement('canvas');
      toile.width = Math.round(image.naturalWidth * echelle);
      toile.height = Math.round(image.naturalHeight * echelle);
      const c = toile.getContext('2d');
      c.fillStyle = '#fff';
      c.fillRect(0, 0, toile.width, toile.height);
      c.drawImage(image, 0, 0, toile.width, toile.height);
      piece = toile.toDataURL('image/jpeg', 0.8);
      $('apercu').src = piece;
      $('apercu').hidden = false;
      $('choisir').textContent = tr('Changer la photo');
    } catch {
      erreur('e-piece', 'Cette photo ne peut pas être lue. Essayez avec une autre.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const svg = $('cadre');
  let traits = [];
  let courant = null;
  const point = (e) => {
    const r = svg.getBoundingClientRect();
    const borne = (v, max) => Math.round(Math.min(max, Math.max(0, v)) * 10) / 10;
    return { x: borne(((e.clientX - r.left) / r.width) * 360, 360), y: borne(((e.clientY - r.top) / r.height) * 180, 180) };
  };
  const dessiner = () => courant.trace.setAttribute('d', courant.points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' '));
  svg.onpointerdown = (e) => {
    if (courant) return;
    svg.setPointerCapture(e.pointerId);
    const p = point(e);
    courant = { id: e.pointerId, points: [p, { x: Math.abs(p.x - 0.5), y: Math.abs(p.y - 0.5) }], trace: document.createElementNS('http://www.w3.org/2000/svg', 'path') };
    $('traits').append(courant.trace);
    dessiner();
  };
  svg.onpointermove = (e) => {
    if (courant?.id !== e.pointerId) return;
    // Certains navigateurs renvoient une liste vide.
    const fins = e.getCoalescedEvents?.() ?? [];
    for (const m of fins.length ? fins : [e]) courant.points.push(point(m));
    dessiner();
  };
  svg.onpointerup = svg.onpointercancel = (e) => {
    if (courant?.id !== e.pointerId) return;
    traits.push(courant.points);
    courant = null;
    $('effacer').hidden = false;
  };
  $('effacer').onclick = () => {
    traits = [];
    $('traits').replaceChildren();
    $('effacer').hidden = true;
  };

  $('contenu').onsubmit = async (e) => {
    e.preventDefault();
    erreur('e-envoi', '');
    const manque = !piece ? ['Ajoutez la photo de votre pièce d’identité.', 'choisir'] : !traits.length ? ['Signez dans le cadre blanc.', 'cadre'] : !$('accord').checked ? ['Cochez la case pour confirmer que vous avez lu le document.', 'accord'] : null;
    if (manque) {
      erreur('e-envoi', manque[0]);
      $(manque[1]).scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return;
    }
    $('envoyer').disabled = true;
    $('envoyer').textContent = tr('Envoi en cours…');
    try {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const clair = new TextEncoder().encode(JSON.stringify({ signature: { traits, largeur: 360, hauteur: 180 }, piece }));
      const donnees = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cle, clair));
      const r = await fetch(route + '/reponse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reponse: { iv: base64(iv), donnees: base64(donnees) } }),
        signal: AbortSignal.timeout(120000),
      });
      if (FINS[r.status]) return afficherMessage(...FINS[r.status]);
      if (r.status === 413) throw new Error('La photo est trop lourde. Choisissez-en une autre.');
      if (!r.ok) throw new Error('L’envoi a échoué. Réessayez dans un instant.');
      afficherMessage('Contrat signé', tr`Merci. ${doc.bailleur} reçoit votre signature et vous enverra votre exemplaire du contrat. Vous pouvez fermer cette page.`);
    } catch (x) {
      erreur('e-envoi', x.name === 'Error' ? x.message : 'Pas de connexion Internet. Vos informations sont toujours là : réessayez.');
    } finally {
      $('envoyer').disabled = false;
      $('envoyer').textContent = tr('Signer et envoyer');
    }
  };
})();
