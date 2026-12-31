/** node --test server/site.test.mjs */
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { versionsPubliees } from '../landing/api/apk.mjs';
import { creerSite } from './site.mjs';

let serveur;
let port;
before(async () => {
  const servir = await creerSite(fileURLToPath(new URL('../landing', import.meta.url)));
  serveur = createServer(async (req, res) => {
    if (!(await servir(req, res, new URL(req.url, 'http://localhost')))) res.writeHead(404).end('api');
  }).listen(0);
  await new Promise((r) => serveur.once('listening', r));
  port = serveur.address().port;
});
after(() => serveur.close());

// http.request plutôt que fetch : fetch normaliserait les « .. » avant l'envoi.
const appeler = (path, method = 'GET') =>
  new Promise((ok, ko) => {
    request({ port, path, method }, (r) => {
      let corps = '';
      r.on('data', (m) => (corps += m)).on('end', () => ok({ statut: r.statusCode, entetes: r.headers, corps }));
    })
      .on('error', ko)
      .end();
  });

test('pages sans extension, comme sur Vercel', async () => {
  for (const p of ['/', '/telecharger', '/admin', '/signer', '/mot-de-passe', '/signer.js', '/langue.js', '/locataire', '/locataire.js', '/locataire.webmanifest', '/nouveautes', '/nouveautes.js', '/nouveautes.json', '/icone.png', '/polices/inter-400.woff2', '/captures/accueil.webp']) {
    assert.equal((await appeler(p)).statut, 200, p);
  }
  const r = await appeler('/telecharger.html?a=1');
  assert.equal(r.statut, 308);
  assert.equal(r.entetes.location, '/telecharger?a=1');
  assert.equal((await appeler('//exemple.com/a.html')).entetes.location?.startsWith('//') ?? false, false);
});

test('les pages du locataire parlent à leur propre adresse', async () => {
  for (const page of ['/signer', '/locataire']) {
    const { entetes } = await appeler(page);
    assert.match(entetes['content-security-policy'], /connect-src 'self'/);
    assert.equal(entetes['referrer-policy'], 'no-referrer');
    assert.equal(entetes['cache-control'], 'no-store');
  }
});

test('pages du locataire : chaque texte français a sa traduction anglaise', async () => {
  const cles = new Set([...(await appeler('/langue.js')).corps.matchAll(/^ {4}'([^']+)': '[^']+',$/gm)].map((m) => m[1]));
  assert.ok(cles.size > 100);
  for (const page of ['/locataire', '/signer']) {
    const html = (await appeler(page)).corps.split('<body>')[1].replace(/<!--[^]*?-->|<(script|noscript|svg hidden)[^]*?<\/(script|noscript|svg)>/g, '');
    const js = (await appeler(`${page}.js`)).corps.replace(/^\s*\/\/.*$/gm, '');
    const textes = [
      ...[...html.matchAll(/>([^<>]*\p{L}{2}[^<>]*)</gu), ...html.matchAll(/(?:aria-label|alt|title)="([^"]+)"/g)].map((m) => m[1].trim()),
      ...[...js.matchAll(/\btr\('([^']+)'\)/g)].map((m) => m[1]),
      ...[...js.matchAll(/'([A-ZÀÉ][^'\n]*[éèàê’ ][^'\n]*)'/g)].map((m) => m[1]).filter((t) => !/^(Mon logement|Content-Type)$/.test(t)),
    ].filter((t) => t !== 'Onílé');
    assert.deepEqual(textes.filter((t) => !cles.has(t)), [], page);
  }
});

test('rien hors du site public', async () => {
  for (const p of ['/vercel.json', '/VERCEL.json', '/%76ercel.json', '/api/apk.mjs', '/../server/index.mjs', '/..%2fserver%2findex.mjs', '/%2e%2e/server/site.mjs', '/%', '/captures/LISEZMOI.txt']) {
    assert.equal((await appeler(p)).statut, 404, p);
  }
});

test('le reste revient à l’API', async () => {
  assert.equal((await appeler('/api/sante')).corps, 'api');
  assert.equal((await appeler('/apk')).corps, 'api');
  assert.equal((await appeler('/', 'POST')).corps, 'api');
});

test('versions proposées : les 10 dernières qui ont un APK, sans brouillon ni essai', () => {
  const rel = (n, plus = {}) => ({ tag_name: `v1.0.${n}`, name: `Onílé 1.0.${n} (${n})`, assets: [{ name: `onile-${n}.apk`, size: n, browser_download_url: 'x' }], ...plus });
  const liste = versionsPubliees([...Array.from({ length: 12 }, (_, i) => rel(i + 1)), rel(20, { draft: true }), rel(21, { prerelease: true }), rel(22, { assets: [] })]);
  assert.deepEqual(liste.map((v) => v.version), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3].map((n) => `1.0.${n}`));
  assert.equal(liste[0].version_code, 12);
});
