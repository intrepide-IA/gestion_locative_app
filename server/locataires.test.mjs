/** node --test server/ */
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';

import { creerLocataires } from './locataires.mjs';

/** Imite PostgREST : filtres eq, is.null et gt, lignes touchées renvoyées avec les colonnes demandées. */
function fausseTable() {
  let lignes = [];
  const table = async (requete, { method, body }) => {
    const q = new URLSearchParams(requete);
    const colonnes = q.get('select').split(',');
    q.delete('select');
    const vues = (l) => Response.json(l.map((x) => Object.fromEntries(colonnes.map((c) => [c, x[c] ?? null]))));
    if (method === 'POST') {
      lignes.push(JSON.parse(body));
      return vues(lignes.slice(-1));
    }
    const garde = (l) =>
      [...q].every(([c, v]) => (v === 'is.null' ? l[c] == null : v.startsWith('gt.') ? l[c] > v.slice(3) : l[c] === v.slice(3)));
    const touchees = lignes.filter(garde);
    if (method === 'PATCH') for (const l of touchees) Object.assign(l, JSON.parse(body));
    if (method === 'DELETE') lignes = lignes.filter((l) => !touchees.includes(l));
    return vues(touchees);
  };
  return { table, lire: () => lignes };
}

test('invitation à usage unique, espace réservé à son locataire, accès coupé par son propriétaire', async () => {
  const { table, lire } = fausseTable();
  const s = creerLocataires({ table, utilisateur: async (req) => (req.headers.compte ? { id: req.headers.compte } : null) });
  const appeler = (method, chemin, headers = {}, corps) =>
    s.repondre(Object.assign(Readable.from(corps ? [Buffer.from(JSON.stringify(corps))] : []), { method, headers: { ...headers, 'x-forwarded-for': '::1' } }), `/api/locataires${chemin}`);
  const contenu = { iv: 'AAAA', donnees: 'BBBB' };
  const a = { compte: 'a' };

  assert.equal((await appeler('POST', '', {}, { contenu }))[0], 401);
  assert.equal((await appeler('POST', '', a, { contenu: { iv: '<', donnees: 'B' } }))[0], 400);
  const [statut, { id, invitation }] = await appeler('POST', '', a, { contenu });
  assert.equal(statut, 201);
  assert.ok(!JSON.stringify(lire()).includes(invitation), 'invitation gardée en clair');

  assert.equal((await appeler('POST', `/${id}/ouvrir`, {}, { invitation: '0'.repeat(64) }))[0], 404);
  assert.equal((await appeler('POST', `/${id}/ouvrir`, {}, { invitation: 'x&jeton=eq.1' }))[0], 404);
  const deux = await Promise.all([1, 2].map(() => appeler('POST', `/${id}/ouvrir`, {}, { invitation })));
  assert.deepEqual(deux.map((r) => r[0]).sort(), [200, 409]);
  const { jeton } = deux.find((r) => r[0] === 200)[1];
  assert.ok(!JSON.stringify(lire()).includes(jeton), 'jeton gardé en clair');

  const locataire = { authorization: `Bearer ${jeton}` };
  assert.deepEqual((await appeler('GET', `/${id}/espace`, locataire))[1].contenu, contenu);
  assert.equal((await appeler('GET', `/${id}/espace`))[0], 404);
  assert.equal((await appeler('GET', `/${'0'.repeat(32)}/espace`, locataire))[0], 404);
  assert.equal((await appeler('POST', `/${id}`, locataire, { contenu }))[0], 401, 'un locataire ne publie rien');

  const suite = { iv: 'CCCC', donnees: 'DDDD' };
  for (const [method, corps] of [['GET'], ['POST', { contenu: suite }], ['DELETE']]) assert.equal((await appeler(method, `/${id}`, { compte: 'b' }, corps))[0], 404);
  assert.ok((await appeler('POST', `/${id}`, a, { contenu: suite }))[1].vu_le);
  assert.deepEqual((await appeler('GET', `/${id}/espace`, locataire))[1].contenu, suite);

  assert.equal((await appeler('DELETE', `/${id}`, a))[0], 200);
  assert.equal((await appeler('GET', `/${id}/espace`, locataire))[0], 404);

  const perime = (await appeler('POST', '', a, { contenu }))[1];
  lire()[0].invitation_expire_le = '2020-01-01T00:00:00.000Z';
  assert.equal((await appeler('POST', `/${perime.id}/ouvrir`, {}, { invitation: perime.invitation }))[0], 410);
});
