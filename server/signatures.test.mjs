/** node --test server/ */
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { test } from 'node:test';

import { creerSignatures } from './signatures.mjs';

/** Imite PostgREST : clé primaire, filtres eq, in et lt. */
function fausseTable() {
  const lignes = new Map();
  const table = async (requete, { method = 'GET', body } = {}) => {
    const q = new URLSearchParams(requete);
    if (method === 'POST') {
      const l = JSON.parse(body);
      if (lignes.has(l.chemin)) return new Response('{}', { status: 409 });
      lignes.set(l.chemin, l.contenu);
      return new Response(null, { status: 201 });
    }
    if (method === 'DELETE') {
      if (q.has('chemin')) for (const c of q.get('chemin').slice(4, -1).split(',')) lignes.delete(c);
      else assert.match(q.get('cree_le'), /^lt\.\d{4}-/);
      return new Response(null, { status: 204 });
    }
    const contenu = lignes.get(q.get('chemin').slice(3));
    return Response.json(contenu ? [{ contenu }] : []);
  };
  return { table, lignes };
}

test('un contrat est déposé, signé une seule fois, lu par son propriétaire puis effacé', async () => {
  const { table, lignes } = fausseTable();
  const s = creerSignatures({ table, utilisateur: async (req) => (req.headers.compte ? { id: req.headers.compte } : null) });
  const appeler = (method, chemin, compte, corps) =>
    s.repondre(Object.assign(Readable.from(corps ? [Buffer.from(JSON.stringify(corps))] : []), { method, headers: { compte, 'x-forwarded-for': '::1' } }), chemin);
  const chiffre = { iv: 'AAAA', donnees: 'BBBB' };

  assert.equal((await appeler('POST', '/api/signatures', undefined, { document: chiffre }))[0], 401);
  const [statut, { id }] = await appeler('POST', '/api/signatures', 'a', { document: chiffre });
  assert.equal(statut, 201);
  const lien = `/api/signatures/${id}`;
  assert.deepEqual((await appeler('GET', lien))[1].document, chiffre);
  assert.deepEqual(await appeler('GET', `${lien}/reponse`, 'a'), [200, { reponse: null }]);
  assert.equal((await appeler('POST', `${lien}/reponse`, undefined, { reponse: chiffre }))[0], 201);
  assert.equal((await appeler('POST', `${lien}/reponse`, undefined, { reponse: chiffre }))[0], 409);
  assert.equal((await appeler('GET', lien))[0], 409);
  assert.equal((await appeler('GET', `${lien}/reponse`, 'b'))[0], 404);
  assert.deepEqual((await appeler('GET', `${lien}/reponse`, 'a'))[1].reponse, chiffre);
  assert.equal((await appeler('DELETE', lien, 'b'))[0], 404);
  assert.equal((await appeler('DELETE', lien, 'a'))[0], 200);
  assert.equal(lignes.size, 0);
});
