/**
 * Signature du contrat à distance. L'application dépose un contrat chiffré, le locataire ouvre le lien,
 * renvoie sa signature (chiffrée aussi), l'application la récupère puis efface tout.
 *
 * La clé de chiffrement est dans la partie « # » du lien : le navigateur ne l'envoie jamais, ce serveur et
 * sa base ne voient donc ni le contrat, ni la pièce d'identité, ni la signature.
 *
 * Stockage : table « signatures », réservée à la clé de service.
 *   demandes/<id>  { user_id, expire_le, document }
 *   reponses/<id>  { reponse, signe_le }   (écrite une seule fois)
 */
import { randomBytes } from 'node:crypto';

const JOUR = 86_400_000;
export const VALIDITE_JOURS = 7;
/** Au-delà, une demande oubliée est effacée du serveur, signée ou non. */
const CONSERVATION_JOURS = 30;
const DOCUMENT_MAX = 1_500_000;
const REPONSE_MAX = 3_000_000;

export class ErreurHttp extends Error {
  constructor(statut, message) {
    super(message);
    this.statut = statut;
  }
}

/** Texte chiffré attendu : { iv, donnees } en base64, rien d'autre. */
export function enveloppe(v) {
  const base64 = (t) => typeof t === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(t);
  if (!v || !base64(v.iv) || v.iv.length > 32 || !base64(v.donnees)) throw new ErreurHttp(400, 'Contenu invalide.');
  return { iv: v.iv, donnees: v.donnees };
}

// shortcut: compteurs en mémoire, remis à zéro au redémarrage et propres à une instance ; à déplacer en base si l'API tourne sur plusieurs instances.
const compteurs = new Map();
export function limiter(cle, maximum, fenetreMs) {
  const t = Date.now();
  if (compteurs.size > 10_000) for (const [k, c] of compteurs) if (c.fin < t) compteurs.delete(k);
  const c = compteurs.get(cle);
  if (!c || c.fin < t) compteurs.set(cle, { n: 1, fin: t + fenetreMs });
  else if (++c.n > maximum) throw new ErreurHttp(429, 'Trop de demandes : patientez quelques minutes.');
}

export const adresseIp = (req) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();

export async function lireJson(req, limite) {
  const morceaux = [];
  let taille = 0;
  for await (const m of req) {
    taille += m.length;
    if (taille > limite) throw new ErreurHttp(413, 'Envoi trop volumineux.');
    morceaux.push(m);
  }
  try {
    return JSON.parse(Buffer.concat(morceaux).toString('utf8'));
  } catch {
    throw new ErreurHttp(400, 'Contenu invalide.');
  }
}

/**
 * @param table (requête, options) => Response : appel PostgREST sur la table « signatures » avec la clé de service
 * @param utilisateur (req) => { id } | null : session du propriétaire
 */
export function creerSignatures({ table, utilisateur }) {
  async function deposer(chemin, contenu) {
    const r = await table('', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ chemin, contenu }) });
    if (r.status === 409) throw new ErreurHttp(409, 'Ce contrat a déjà été signé avec ce lien.');
    if (!r.ok) throw new Error(`Signatures ${r.status} : ${await r.text()}`);
  }

  async function lire(chemin) {
    const r = await table(`?select=contenu&chemin=eq.${chemin}`);
    if (!r.ok) throw new Error(`Signatures ${r.status} : ${await r.text()}`);
    return (await r.json())[0]?.contenu ?? null;
  }

  async function effacer(filtre) {
    const r = await table(`?${filtre}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    if (!r.ok) throw new Error(`Effacement ${r.status} : ${await r.text()}`);
  }

  const purger = () => effacer(`cree_le=lt.${new Date(Date.now() - CONSERVATION_JOURS * JOUR).toISOString()}`);

  async function proprietaire(req) {
    const u = await utilisateur(req);
    if (!u) throw new ErreurHttp(401, 'Connectez-vous à votre compte Onílé.');
    return u;
  }

  async function demandeDe(id, u) {
    const d = await lire(`demandes/${id}`);
    // Même réponse pour « inexistante » et « à quelqu'un d'autre ».
    if (!d || d.user_id !== u.id) throw new ErreurHttp(404, 'Lien introuvable.');
    return d;
  }

  async function demandeOuverte(id) {
    const d = await lire(`demandes/${id}`);
    if (!d) throw new ErreurHttp(404, 'Ce lien a déjà servi ou n’est plus valable.');
    if (Date.parse(d.expire_le) < Date.now()) throw new ErreurHttp(410, 'Ce lien a expiré.');
    return d;
  }

  async function traiter(req, chemin) {
    if (chemin === '/api/signatures') {
      if (req.method !== 'POST') return null;
      limiter(`depot:${adresseIp(req)}`, 60, 3_600_000);
      const u = await proprietaire(req);
      limiter(`compte:${u.id}`, 30, 3_600_000);
      const document = enveloppe((await lireJson(req, DOCUMENT_MAX)).document);
      const id = randomBytes(16).toString('hex');
      const expire_le = new Date(Date.now() + VALIDITE_JOURS * JOUR).toISOString();
      await deposer(`demandes/${id}`, { user_id: u.id, expire_le, document });
      purger().catch((e) => console.error('Purge impossible', e.message));
      return [201, { id, expire_le }];
    }

    const m = /^\/api\/signatures\/([0-9a-f]{32})(\/reponse)?$/.exec(chemin);
    if (!m) return null;
    const [, id, reponse] = m;
    limiter(`acces:${adresseIp(req)}`, 120, 600_000);

    if (req.method === 'GET' && !reponse) {
      const d = await demandeOuverte(id);
      if (await lire(`reponses/${id}`)) throw new ErreurHttp(409, 'Ce contrat a déjà été signé avec ce lien.');
      return [200, { document: d.document, expire_le: d.expire_le }];
    }
    if (req.method === 'POST' && reponse) {
      await demandeOuverte(id);
      const contenu = enveloppe((await lireJson(req, REPONSE_MAX)).reponse);
      await deposer(`reponses/${id}`, { reponse: contenu, signe_le: new Date().toISOString() });
      return [201, { ok: true }];
    }
    if (req.method === 'GET' && reponse) {
      await demandeDe(id, await proprietaire(req));
      return [200, (await lire(`reponses/${id}`)) ?? { reponse: null }];
    }
    if (req.method === 'DELETE' && !reponse) {
      await demandeDe(id, await proprietaire(req));
      await effacer(`chemin=in.(demandes/${id},reponses/${id})`);
      return [200, { ok: true }];
    }
    return null;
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
