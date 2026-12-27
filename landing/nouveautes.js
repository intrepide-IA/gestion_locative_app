// Nouveautés depuis la version quittée : /nouveautes?depuis=1.1.0 (sans paramètre : toute la liste).
const plusRecente = (a, b) => a.localeCompare(b, 'en', { numeric: true }) > 0;
const balise = (nom, texte) => Object.assign(document.createElement(nom), { textContent: texte });
const demande = new URLSearchParams(location.search).get('depuis') ?? '';
const depuis = /^\d+(\.\d+){1,3}$/.test(demande) ? demande : null;
const liste = document.getElementById('liste');

try {
  const r = await fetch('/nouveautes.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(String(r.status));
  const versions = (await r.json()).filter((v) => !depuis || plusRecente(v.version, depuis));
  document.getElementById('resume').textContent = !versions.length
    ? `Vous avez déjà la dernière version (${depuis}).`
    : depuis
      ? `Ce qui a changé depuis votre version ${depuis}.`
      : 'Ce qui a changé, version par version.';
  liste.replaceChildren(
    ...versions.map((v) => {
      const bloc = document.createElement('section');
      const date = new Date(`${v.date}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
      const quand = balise('p', date);
      quand.className = 'maj';
      bloc.append(balise('h2', `Version ${v.version}`), quand);
      if (v.nouveautes.length) {
        const dl = document.createElement('dl');
        for (const n of v.nouveautes) dl.append(balise('dt', n.titre), balise('dd', n.texte));
        bloc.append(balise('h3', 'Nouveautés'), dl);
      }
      if (v.corrections.length) {
        const ul = document.createElement('ul');
        ul.append(...v.corrections.map((c) => balise('li', c)));
        bloc.append(balise('h3', 'Corrections'), ul);
      }
      return bloc;
    })
  );
} catch {
  document.getElementById('resume').textContent = 'La liste ne s’est pas chargée. Vérifiez votre connexion, puis rechargez la page.';
}
