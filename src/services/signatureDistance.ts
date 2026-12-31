/**
 * Signature du contrat à distance : le contrat part chiffré vers l'API Onílé, le locataire signe sur la page
 * web du lien, l'application récupère la signature dès qu'il y a du réseau, puis efface la copie du serveur.
 */
import { informer } from '../components/ui/confirmer';
import { getDatabase } from '../db/client';
import { depuisBase64, depuisUtf8, versBase64 } from '../domain/chiffrementSauvegarde';
import { ErreurMetier } from '../domain/erreurs';
import { aujourdhui } from '../domain/format';
import { lireReponseSignature, type ReponseSignature } from '../domain/signature';
import { appliquerReponse, ecrireLien, effacerSignatureLocataire, lireLiens, preparerEnvoi, type LienSignature } from '../documents/signatureDistance';
import { getBail } from '../repositories/bauxRepository';
import { aesExpo } from './sauvegarde';
import { jetonSession } from './synchronisation';
import { tr } from '../i18n';

const URL_API = (process.env.EXPO_PUBLIC_API_URL || 'https://onile.geobizbenin.com').replace(/\/$/, '');
/** Page du site où le locataire lit et signe (landing/signer.html). */
const URL_PAGE = 'https://onile.geobizbenin.com/signer';
/** Large : un contrat avec photos part lentement sur une connexion mobile faible. */
const DELAI_MS = 75_000;

type Enveloppe = { iv: string; donnees: string };

export const enHexa = (o: Uint8Array) => Array.from(o, (n) => n.toString(16).padStart(2, '0')).join('');
export const depuisHexa = (t: string) => Uint8Array.from(t.match(/../g) ?? [], (h) => parseInt(h, 16));

export const adresseLien = (lien: LienSignature) => `${URL_PAGE}#${lien.id}.${lien.cle}`;

/** Appel à l’API Onílé ; `chemin` part de /api. */
export async function appeler(methode: string, chemin: string, jeton: string, corps?: unknown): Promise<{ statut: number; donnees: Record<string, unknown> }> {
  const controleur = new AbortController();
  const minuterie = setTimeout(() => controleur.abort(), DELAI_MS);
  try {
    const r = await fetch(`${URL_API}/api${chemin}`, {
      method: methode,
      headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
      body: corps === undefined ? undefined : JSON.stringify(corps),
      signal: controleur.signal,
    });
    return { statut: r.status, donnees: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  } catch {
    throw new ErreurMetier(tr`Pas de réponse du serveur. Vérifiez votre connexion Internet, puis réessayez.`);
  } finally {
    clearTimeout(minuterie);
  }
}

export async function exigerJeton(raison = tr`La signature du locataire vous reviendra par ce compte.`): Promise<string> {
  const jeton = await jetonSession();
  if (!jeton) throw new ErreurMetier(tr`Connectez-vous d’abord à votre compte : Paramètres, puis Synchronisation. ${raison}`);
  return jeton;
}

export async function creerLien(contratId: number): Promise<void> {
  const jeton = await exigerJeton();
  const db = await getDatabase();
  const { document, empreinte } = await preparerEnvoi(db, contratId);
  const cle = aesExpo.aleatoire(32);
  const scelle = await aesExpo.chiffrer(cle, new TextEncoder().encode(JSON.stringify(document)));
  const { statut, donnees } = await appeler('POST', '/signatures', jeton, { document: { iv: versBase64(scelle.iv), donnees: versBase64(scelle.donnees) } });
  if (statut !== 201) throw new ErreurMetier(typeof donnees.erreur === 'string' ? donnees.erreur : tr`Le lien n’a pas pu être créé. Réessayez dans un instant.`);
  await ecrireLien(db, contratId, {
    id: String(donnees.id),
    cle: enHexa(cle),
    expire_le: String(donnees.expire_le),
    empreinte,
    etatDesLieux: document.etatDesLieux,
  });
}

export async function annulerLien(contratId: number, lien: LienSignature): Promise<void> {
  const { statut } = await appeler('DELETE', `/signatures/${lien.id}`, await exigerJeton());
  if (statut !== 200 && statut !== 404) throw new ErreurMetier(tr`Le lien n’a pas pu être annulé. Réessayez dans un instant.`);
  await ecrireLien(await getDatabase(), contratId, null);
}

/** Annule le lien en cours, puis efface du téléphone la signature et la pièce du locataire. */
export async function recommencerSignature(contratId: number, lien: LienSignature | null): Promise<void> {
  if (lien) await annulerLien(contratId, lien);
  await effacerSignatureLocataire(await getDatabase(), contratId);
}

let enCours: Promise<number> | null = null;

/**
 * Récupère les signatures arrivées et prévient le propriétaire ; renvoie le nombre de liens traités.
 * Les appels simultanés (ouverture, retour dans l'application, écran du contrat) partagent la même vérification.
 *
 * shortcut: seule la maison ouverte est vérifiée, à étendre si des liens partent souvent de plusieurs maisons à la fois.
 */
export function recevoirSignatures(): Promise<number> {
  enCours ??= recevoir().finally(() => {
    enCours = null;
  });
  return enCours;
}

async function recevoir(): Promise<number> {
  const db = await getDatabase();
  const liens = await lireLiens(db);
  if (!liens.length) return 0;
  const jeton = await exigerJeton();
  let traites = 0;
  for (const { contratId, lien } of liens) {
    const { statut, donnees } = await appeler('GET', `/signatures/${lien.id}/reponse`, jeton);
    // Lien annulé ou remplacé pendant l'attente du serveur : sa réponse ne compte plus.
    if ((await lireLiens(db)).find((l) => l.contratId === contratId)?.lien.id !== lien.id) continue;
    if (statut === 404) {
      // Lien trop ancien (effacé par le serveur) ou créé avec un autre compte.
      await ecrireLien(db, contratId, null);
      traites++;
      if (!(await getBail(db, contratId)).signature_locataire) informer(tr`Lien de signature effacé`, tr`Le locataire n’a pas signé à temps. Envoyez-lui un nouveau lien depuis le contrat.`);
      continue;
    }
    if (statut !== 200) throw new ErreurMetier(tr`Le serveur ne répond pas correctement. Réessayez dans un instant.`);
    const recu = donnees.reponse as Enveloppe | null;
    if (!recu) continue;

    const { locataire } = (await preparerEnvoi(db, contratId)).document;
    let reponse: ReponseSignature | null = null;
    try {
      const clair = await aesExpo.dechiffrer(depuisHexa(lien.cle), depuisBase64(recu.iv), depuisBase64(recu.donnees));
      reponse = lireReponseSignature(depuisUtf8(clair));
    } catch {
      informer(tr`Signature illisible`, tr`La réponse de ${locataire} est abîmée. Envoyez un nouveau lien.`);
    }
    if (reponse) {
      // Une erreur d'enregistrement remonte : la copie du serveur est gardée et on réessaiera.
      const enregistree = await appliquerReponse(db, contratId, lien, reponse, aujourdhui());
      informer(
        enregistree ? tr`Contrat signé à distance` : tr`Signature à refaire`,
        enregistree
          ? tr`${locataire} a signé. Sa signature et la photo de sa pièce sont dans le contrat.`
          : tr`${locataire} a signé, mais le contrat a changé depuis l’envoi du lien. La photo de la pièce est gardée. Envoyez un nouveau lien pour faire signer le nouveau texte.`
      );
    }
    // D'abord enregistré sur le téléphone, ensuite seulement effacé du serveur.
    await ecrireLien(db, contratId, null);
    traites++;
    await appeler('DELETE', `/signatures/${lien.id}`, jeton).catch(() => undefined);
  }
  return traites;
}
