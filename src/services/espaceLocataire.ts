/**
 * Espace du locataire : l'application publie, chiffré, ce que chaque locataire invité doit voir. La clé voyage
 * seulement dans la partie « # » du lien. Le locataire consulte ; il ne peut rien modifier ici.
 */
import * as Crypto from 'expo-crypto';

import { getDatabase, maisons } from '../db/client';
import type { SqlDatabase } from '../db/types';
import { versBase64 } from '../domain/chiffrementSauvegarde';
import { ErreurMetier } from '../domain/erreurs';
import { aujourdhui } from '../domain/format';
import { internetDisponible } from '../domain/reseau';
import { contenuLocataire, ecrireAcces, lireAcces, type AccesLocataire, type ContenuLocataire } from '../documents/espaceLocataire';
import { genererEcheances } from '../repositories/loyerRepository';
import { aesExpo } from './sauvegarde';
import { adresseLien, appeler, depuisHexa, enHexa, exigerJeton } from './signatureDistance';
import { jetonSession } from './synchronisation';
import { tr } from '../i18n';

const URL_PAGE = 'https://onile.geobizbenin.com/locataire';
const RAISON = tr`Les locataires reçoivent leurs informations par ce compte.`;

/** Dates envoyées par le serveur : première ouverture du lien et dernière visite. */
export interface VisitesLocataire {
  ouvert_le: string | null;
  vu_le: string | null;
}

export const adresseEspace = (a: AccesLocataire) => `${URL_PAGE}#${a.id}.${a.cle}.${a.invitation}`;

async function sceller(cle: Uint8Array, contenu: ContenuLocataire) {
  const texte = JSON.stringify(contenu);
  const scelle = await aesExpo.chiffrer(cle, new TextEncoder().encode(texte));
  return {
    empreinte: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, texte),
    enveloppe: { iv: versBase64(scelle.iv), donnees: versBase64(scelle.donnees) },
  };
}

const accesDe = async (db: SqlDatabase, locataireId: number) => (await lireAcces(db)).find((a) => a.locataireId === locataireId)?.acces ?? null;
export const lireAccesLocataire = async (locataireId: number) => accesDe(await getDatabase(), locataireId);

const refus = (donnees: Record<string, unknown>, defaut: string) => new ErreurMetier(typeof donnees.erreur === 'string' ? donnees.erreur : defaut);

/** Crée un accès neuf. L'ancien, s'il existe, est coupé : un seul lien vaut à la fois. */
export async function inviterLocataire(locataireId: number): Promise<void> {
  const jeton = await exigerJeton(RAISON);
  await couperAcces(locataireId);
  const db = await getDatabase();
  const jour = aujourdhui();
  await genererEcheances(db, jour);
  const contenu = await contenuLocataire(db, locataireId, jour, adresseLien, (await maisons.active()).nom);
  if (!contenu) throw new ErreurMetier(tr`Locataire introuvable.`);
  const cle = aesExpo.aleatoire(32);
  const { empreinte, enveloppe } = await sceller(cle, contenu);
  const { statut, donnees } = await appeler('POST', '/locataires', jeton, { contenu: enveloppe });
  if (statut !== 201) throw refus(donnees, tr`L’invitation n’a pas pu être créée. Réessayez dans un instant.`);
  await ecrireAcces(db, locataireId, {
    id: String(donnees.id),
    cle: enHexa(cle),
    invitation: String(donnees.invitation),
    expire_le: String(donnees.expire_le),
    publie: empreinte,
  });
}

export async function couperAcces(locataireId: number): Promise<void> {
  const db = await getDatabase();
  const acces = await accesDe(db, locataireId);
  if (!acces) return;
  const { statut, donnees } = await appeler('DELETE', `/locataires/${acces.id}`, await exigerJeton(RAISON));
  if (statut !== 200 && statut !== 404) throw refus(donnees, tr`L’accès n’a pas pu être coupé. Réessayez dans un instant.`);
  await ecrireAcces(db, locataireId, null);
}

/** Visites du locataire, ou null si l'accès n'existe plus sur le serveur. */
export async function visitesLocataire(acces: AccesLocataire): Promise<VisitesLocataire | null> {
  const { statut, donnees } = await appeler('GET', `/locataires/${acces.id}`, await exigerJeton(RAISON));
  if (statut === 404) return null;
  if (statut !== 200) throw refus(donnees, tr`Le serveur ne répond pas correctement. Réessayez dans un instant.`);
  return donnees as unknown as VisitesLocataire;
}

const DELAI_APRES_ECHEC = 10 * 60_000;
let enCours: Promise<void> | null = null;
let prochainEssai = 0;
let dernierControle = '';

/**
 * Envoie aux locataires invités ce qui a changé. Ne lève jamais d'erreur : sans réseau, ce sera au passage suivant.
 *
 * shortcut: seule la maison ouverte est publiée, à étendre si plusieurs maisons ont des locataires invités.
 */
export function publierEspaces(): Promise<void> {
  enCours ??= (async () => {
    try {
      if (Date.now() < prochainEssai) return;
      const db = await getDatabase();
      const jour = aujourdhui();
      const etat = async () => `${(await maisons.active()).id}:${jour}:${(await db.get<{ n: number }>('SELECT total_changes() AS n'))?.n}`;
      const avant = await etat();
      if (avant === dernierControle) return;
      const acces = await lireAcces(db);
      if (acces.length) {
        if (!(await internetDisponible(fetch))) return;
        const jeton = await jetonSession();
        if (!jeton) return;
        prochainEssai = Date.now() + DELAI_APRES_ECHEC;
        await genererEcheances(db, jour);
        for (const a of acces) await publier(db, a.locataireId, a.acces, jour, jeton);
        prochainEssai = 0;
      }
      dernierControle = avant;
    } catch {
      // Serveur ou réseau indisponible : nouvel essai plus tard, le locataire garde la version précédente.
    } finally {
      enCours = null;
    }
  })();
  return enCours;
}

async function publier(db: SqlDatabase, locataireId: number, acces: AccesLocataire, jour: string, jeton: string): Promise<void> {
  const contenu = await contenuLocataire(db, locataireId, jour, adresseLien, (await maisons.active()).nom);
  // Locataire supprimé ou retiré : son accès est coupé.
  if (!contenu) {
    const { statut } = await appeler('DELETE', `/locataires/${acces.id}`, jeton);
    if (statut !== 200 && statut !== 404) throw new Error(tr`Accès non coupé : ${statut}`);
    await ecrireAcces(db, locataireId, null);
    return;
  }
  const { empreinte, enveloppe } = await sceller(depuisHexa(acces.cle), contenu);
  if (empreinte === acces.publie) return;
  const { statut } = await appeler('POST', `/locataires/${acces.id}`, jeton, { contenu: enveloppe });
  // Invitation remplacée ou coupée pendant l'envoi : ne pas réécrire l'ancien accès.
  if ((await accesDe(db, locataireId))?.id !== acces.id) return;
  if (statut === 200) await ecrireAcces(db, locataireId, { ...acces, publie: empreinte });
  // L'accès reste affiché dans la fiche, qui dira qu'il n'existe plus sur ce compte.
  else if (statut !== 404) throw new Error(tr`Publication refusée : ${statut}`);
}
