/** node --test server/site.test.mjs */
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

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
  for (const p of ['/', '/telecharger', '/admin', '/signer', '/mot-de-passe', '/signer.js', '/locataire', '/locataire.js', '/locataire.webmanifest', '/icone.png', '/polices/inter-400.woff2', '/captures/accueil.webp']) {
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

test('rien hors du site public', async () => {
  for (const p of ['/vercel.json', '/api/apk.mjs', '/../server/index.mjs', '/..%2fserver%2findex.mjs', '/%2e%2e/server/site.mjs', '/%', '/captures/LISEZMOI.txt']) {
    assert.equal((await appeler(p)).statut, 404, p);
  }
});

test('le reste revient à l’API', async () => {
  assert.equal((await appeler('/api/sante')).corps, 'api');
  assert.equal((await appeler('/apk')).corps, 'api');
  assert.equal((await appeler('/', 'POST')).corps, 'api');
});
