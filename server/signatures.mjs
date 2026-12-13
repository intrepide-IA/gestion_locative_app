/**
 * Signature du contrat à distance. L'application dépose un contrat chiffré, le locataire ouvre le lien,
 * renvoie sa signature (chiffrée aussi), l'application la récupère puis efface tout.
 *
 * La clé de chiffrement est dans la partie « # » du lien : le navigateur ne l'envoie jamais, ce serveur et
 * Supabase ne voient donc ni le contrat, ni la pièce d'identité, ni la signature.
 *
 * Stockage : bucket privé Supabase « signatures », créé au premier usage.
 *   demandes/<id>.json  { user_id, expire_le, document }
 *   reponses/<id>.json  { reponse, signe_le }   (écrite une seule fois)
 */
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';

const JOUR = 86_400_000;
export const VALIDITE_JOURS = 7;
/** Au-delà, une demande oubliée est effacée du serveur, signée ou non. */
const CONSERVATION_JOURS = 30;
const DOCUMENT_MAX = 1_500_000;
const REPONSE_MAX = 3_000_000;
const BUCKET = 'signatures';
const ID = /^[0-9a-f]{32}$/;

const PAGE = readFileSync(new URL('./signer.html', import.meta.url), 'utf8');

class ErreurHttp extends Error {
  constructor(statut, message) {
    super(message);
    this.statut = statut;
  }
}

/** Texte chiffré attendu : { iv, donnees } en base64, rien d'autre. */
function enveloppe(v) {
  const base64 = (t) => typeof t === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(t);
  if (!v || !base64(v.iv) || v.iv.length > 32 || !base64(v.donnees)) throw new ErreurHttp(400, 'Contenu invalide.');
  return { iv: v.iv, donnees: v.donnees };
}

// shortcut: compteurs en mémoire, remis à zéro au redémarrage et propres à une instance ; à déplacer en base si l'API tourne sur plusieurs instances.
const compteurs = new Map();
function limiter(cle, maximum, fenetreMs) {
  const t = Date.now();
  if (compteurs.size > 10_000) for (const [k, c] of compteurs) if (c.fin < t) compteurs.delete(k);
  const c = compteurs.get(cle);
  if (!c || c.fin < t) compteurs.set(cle, { n: 1, fin: t + fenetreMs });
  else if (++c.n > maximum) throw new ErreurHttp(429, 'Trop de demandes : patientez quelques minutes.');
}

const adresseIp = (req) => String(req.headers['x-forwarded-for'] ?? req.socket.remoteAddress ?? '').split(',')[0].trim();

async function lireJson(req, limite) {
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
 * @param stockage (chemin, options) => Response : appel Supabase Storage avec la clé de service
 * @param utilisateur (req) => { id } | null : session Supabase du propriétaire
 */
export function creerSignatures({ stockage, utilisateur }) {
  const ecrire = (chemin, contenu) =>
    stockage(`/object/${BUCKET}/${chemin}`, { method: 'POST', headers: { 'x-upsert': 'false' }, body: JSON.stringify(contenu) });

  /** Supabase répond 400 avec le vrai code dans le corps (« statusCode »). */
  const codeErreur = async (r) => {
    const corps = await r.json().catch(() => ({}));
    return { statut: Number(corps.statusCode) || r.status, message: `${corps.error ?? ''} ${corps.message ?? ''}` };
  };

  async function deposer(chemin, contenu) {
    let r = await ecrire(chemin, contenu);
    if (r.ok) return;
    let e = await codeErreur(r);
    if (/bucket not found/i.test(e.message)) {
      await stockage('/bucket', { method: 'POST', body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }) });
      r = await ecrire(chemin, contenu);
      if (r.ok) return;
      e = await codeErreur(r);
    }
    if (e.statut === 409) throw new ErreurHttp(409, 'Ce contrat a déjà été signé avec ce lien.');
    throw new Error(`Stockage ${e.statut} : ${e.message}`);
  }

  async function lire(chemin) {
    const r = await stockage(`/object/${BUCKET}/${chemin}`);
    if (r.ok) return r.json();
    const e = await codeErreur(r);
    if (e.statut === 404 || /not found/i.test(e.message)) return null;
    throw new Error(`Stockage ${e.statut} : ${e.message}`);
  }

  async function effacer(ids) {
    const r = await stockage(`/object/${BUCKET}`, {
      method: 'DELETE',
      body: JSON.stringify({ prefixes: ids.flatMap((id) => [`demandes/${id}.json`, `reponses/${id}.json`]) }),
    });
    if (!r.ok) throw new Error(`Effacement : ${(await codeErreur(r)).message}`);
  }

  async function purger() {
    const r = await stockage(`/object/list/${BUCKET}`, {
      method: 'POST',
      body: JSON.stringify({ prefix: 'demandes', limit: 100, sortBy: { column: 'created_at', order: 'asc' } }),
    });
    if (!r.ok) return;
    const vieux = (await r.json())
      .filter((f) => f.created_at && Date.parse(f.created_at) < Date.now() - CONSERVATION_JOURS * JOUR)
      .map((f) => f.name.replace(/\.json$/, ''))
      .filter((id) => ID.test(id));
    if (vieux.length) await effacer(vieux);
  }

  async function proprietaire(req) {
    const u = await utilisateur(req);
    if (!u) throw new ErreurHttp(401, 'Connectez-vous à votre compte Onílé.');
    return u;
  }

  async function demandeDe(id, u) {
    const d = await lire(`demandes/${id}.json`);
    // Même réponse pour « inexistante » et « à quelqu'un d'autre ».
    if (!d || d.user_id !== u.id) throw new ErreurHttp(404, 'Lien introuvable.');
    return d;
  }

  async function demandeOuverte(id) {
    const d = await lire(`demandes/${id}.json`);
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
      await deposer(`demandes/${id}.json`, { user_id: u.id, expire_le, document });
      purger().catch((e) => console.error('Purge impossible', e.message));
      return [201, { id, expire_le }];
    }

    const m = /^\/api\/signatures\/([0-9a-f]{32})(\/reponse)?$/.exec(chemin);
    if (!m) return null;
    const [, id, reponse] = m;
    limiter(`acces:${adresseIp(req)}`, 120, 600_000);

    if (req.method === 'GET' && !reponse) {
      const d = await demandeOuverte(id);
      if (await lire(`reponses/${id}.json`)) throw new ErreurHttp(409, 'Ce contrat a déjà été signé avec ce lien.');
      return [200, { document: d.document, expire_le: d.expire_le }];
    }
    if (req.method === 'POST' && reponse) {
      await demandeOuverte(id);
      const contenu = enveloppe((await lireJson(req, REPONSE_MAX)).reponse);
      await deposer(`reponses/${id}.json`, { reponse: contenu, signe_le: new Date().toISOString() });
      return [201, { ok: true }];
    }
    if (req.method === 'GET' && reponse) {
      await demandeDe(id, await proprietaire(req));
      return [200, (await lire(`reponses/${id}.json`)) ?? { reponse: null }];
    }
    if (req.method === 'DELETE' && !reponse) {
      await demandeDe(id, await proprietaire(req));
      await effacer([id]);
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
    page(res) {
      const nonce = randomBytes(16).toString('base64');
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        // Le contrat s'affiche dans une iframe sans script qui hérite de cette politique : ses styles sont « inline ».
        'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`,
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex, nofollow',
        'Strict-Transport-Security': 'max-age=31536000',
      });
      res.end(PAGE.replaceAll('__NONCE__', nonce));
    },
  };
}
