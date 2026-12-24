/**
 * Espace des locataires. L'application du propriétaire y dépose, pour chaque locataire invité, ses seules
 * informations, chiffrées. La clé est dans la partie « # » du lien : ce serveur ne peut pas les lire.
 *
 * L'invitation sert une seule fois : elle s'échange contre un jeton d'accès durable, propre à l'appareil.
 * La base ne garde que les empreintes de l'invitation et du jeton. Couper l'accès efface la ligne.
 */
import { createHash, randomBytes } from 'node:crypto';

import { ErreurHttp, adresseIp, enveloppe, limiter, lireJson } from './signatures.mjs';

export const INVITATION_JOURS = 7;
const CONTENU_MAX = 6_000_000;
const ACCES_MAX = 200;

const alea = (octets) => randomBytes(octets).toString('hex');
const empreinte = (t) => createHash('sha256').update(t).digest('hex');
const FERME = 'Cet accès n’existe plus. Demandez un nouveau lien à votre propriétaire.';

/** Jeton de 64 caractères hexadécimaux, ou erreur : rien d'autre n'entre dans une requête. */
function jetonValide(v) {
  if (typeof v !== 'string' || !/^[0-9a-f]{64}$/.test(v)) throw new ErreurHttp(404, FERME);
  return v;
}

/**
 * @param table (requête, options) => Response : appel PostgREST sur « acces_locataires » avec la clé de service
 * @param utilisateur (req) => { id } | null : session du propriétaire
 */
export function creerLocataires({ table, utilisateur }) {
  /** Lignes lues ou touchées par la requête. */
  async function lignes(requete, method = 'GET', corps) {
    const r = await table(requete, { method, headers: { Prefer: 'return=representation' }, body: corps && JSON.stringify(corps) });
    if (!r.ok) throw new Error(`Locataires ${r.status} : ${await r.text()}`);
    return r.json();
  }

  async function proprietaire(req) {
    const u = await utilisateur(req);
    if (!u) throw new ErreurHttp(401, 'Connectez-vous à votre compte Onílé.');
    limiter(`locataires:${u.id}`, 600, 3_600_000);
    return u;
  }

  async function traiter(req, chemin) {
    const m = /^\/api\/locataires(?:\/([0-9a-f]{32})(\/ouvrir|\/espace)?)?$/.exec(chemin);
    if (!m) return null;
    const [, id, action] = m;
    limiter(`locataires:${adresseIp(req)}`, 300, 600_000);

    // Côté locataire.
    if (action === '/ouvrir' && req.method === 'POST') {
      const invitation = empreinte(jetonValide((await lireJson(req, 1000)).invitation));
      const jeton = alea(32);
      const t = new Date().toISOString();
      // Une seule requête conditionnelle : deux ouvertures simultanées ne peuvent pas réussir toutes les deux.
      const ouvert = await lignes(`?id=eq.${id}&invitation=eq.${invitation}&jeton=is.null&invitation_expire_le=gt.${t}&select=id`, 'PATCH', { jeton: empreinte(jeton), ouvert_le: t });
      if (ouvert.length) return [200, { jeton }];
      const [l] = await lignes(`?id=eq.${id}&invitation=eq.${invitation}&select=jeton`);
      if (!l) throw new ErreurHttp(404, FERME);
      if (l.jeton) throw new ErreurHttp(409, 'Ce lien a déjà servi. Demandez un nouveau lien à votre propriétaire.');
      throw new ErreurHttp(410, 'Ce lien a expiré. Demandez un nouveau lien à votre propriétaire.');
    }
    if (action === '/espace' && req.method === 'GET') {
      const jeton = empreinte(jetonValide(/^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]));
      const [l] = await lignes(`?id=eq.${id}&jeton=eq.${jeton}&select=contenu,publie_le`, 'PATCH', { vu_le: new Date().toISOString() });
      if (!l) throw new ErreurHttp(404, FERME);
      return [200, l];
    }
    if (action) return null;

    // Côté propriétaire : le filtre user_id est dans chaque requête.
    const corpsAttendu = req.method === 'POST';
    if (!corpsAttendu && req.method !== 'GET' && req.method !== 'DELETE') return null;
    const u = await proprietaire(req);
    const mien = `?id=eq.${id}&user_id=eq.${encodeURIComponent(u.id)}`;

    if (!id && corpsAttendu) {
      limiter(`invitations:${u.id}`, 60, 3_600_000);
      const contenu = enveloppe((await lireJson(req, CONTENU_MAX)).contenu);
      if ((await lignes(`?user_id=eq.${encodeURIComponent(u.id)}&select=id`)).length >= ACCES_MAX) throw new ErreurHttp(409, 'Trop d’accès ouverts : coupez ceux qui ne servent plus.');
      const acces = { id: alea(16), user_id: u.id, invitation_expire_le: new Date(Date.now() + INVITATION_JOURS * 86_400_000).toISOString() };
      const invitation = alea(32);
      await lignes('?select=id', 'POST', { ...acces, invitation: empreinte(invitation), contenu });
      return [201, { id: acces.id, invitation, expire_le: acces.invitation_expire_le }];
    }
    if (!id) return null;
    if (corpsAttendu) {
      const contenu = enveloppe((await lireJson(req, CONTENU_MAX)).contenu);
      const [l] = await lignes(`${mien}&select=ouvert_le,vu_le`, 'PATCH', { contenu, publie_le: new Date().toISOString() });
      if (!l) throw new ErreurHttp(404, 'Accès introuvable.');
      return [200, l];
    }
    if (req.method === 'GET') {
      const [l] = await lignes(`${mien}&select=ouvert_le,vu_le`);
      if (!l) throw new ErreurHttp(404, 'Accès introuvable.');
      return [200, l];
    }
    const [l] = await lignes(`${mien}&select=id`, 'DELETE');
    if (!l) throw new ErreurHttp(404, 'Accès introuvable.');
    return [200, { ok: true }];
  }

  return {
    /** [statut, données], ou null si la route n'est pas la nôtre. */
    async repondre(req, chemin) {
      try {
        return await traiter(req, chemin);
      } catch (e) {
        if (e instanceof ErreurHttp) return [e.statut, { erreur: e.message }];
        throw e;
      }
    },
  };
}
