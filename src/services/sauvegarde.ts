/**
 * Sauvegarde chiffrée de toute la base dans un fichier partageable (WhatsApp, Drive, e-mail…),
 * restauration validée et atomique, réinitialisation.
 */
import * as Crypto from 'expo-crypto';

import { getDatabase, maisons } from '../db/client';
import { partagerFichierTexte } from '../documents/partage';
import {
  chiffrerSauvegarde,
  dechiffrerSauvegarde,
  estFichierChiffre,
  lireTexteSauvegarde,
  type Aes,
} from '../domain/chiffrementSauvegarde';
import { ErreurMetier } from '../domain/erreurs';
import { aujourdhui } from '../domain/format';
import { exporterPaquet, restaurerPaquet, validerPaquet, type ResumePaquet } from '../repositories/paquetRepository';
import { reinitialiserDonnees } from '../repositories/sauvegardeRepository';
import { choisirFichierTexte } from './fichiers';
import { annulerRappels, annulerRappelsDeLaMaison, synchroniserNotifications } from './notifications';
import { tr } from '../i18n';

export const aesExpo: Aes = {
  async chiffrer(cle, clair) {
    const key = await Crypto.AESEncryptionKey.import(cle);
    const scelle = await Crypto.aesEncryptAsync(clair, key);
    return { iv: await scelle.iv('bytes'), donnees: await scelle.ciphertext({ includeTag: true, encoding: 'bytes' }) };
  },
  async dechiffrer(cle, iv, donnees) {
    const key = await Crypto.AESEncryptionKey.import(cle);
    return Crypto.aesDecryptAsync(Crypto.AESSealedData.fromParts(iv, donnees, 16), key);
  },
  aleatoire: (n) => Crypto.getRandomBytes(n),
};

const CLE_DERNIERE = 'derniere_sauvegarde';

export async function derniereSauvegarde(): Promise<string | null> {
  const db = await getDatabase();
  return (await db.get<{ valeur: string }>('SELECT valeur FROM parametres WHERE cle = ?', [CLE_DERNIERE]))?.valeur ?? null;
}

/** La sauvegarde contient toutes les maisons : l'alerte « pas de sauvegarde » s'éteint dans chacune. */
export async function noterSauvegarde(): Promise<void> {
  for (const m of await maisons.lister()) {
    await (await maisons.basePour(m)).run('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur', [
      CLE_DERNIERE,
      aujourdhui(),
    ]);
  }
}

/** Exporte toutes les maisons, chiffrées par le mot de passe, puis ouvre la feuille de partage. */
export async function exporterEtPartager(motDePasse: string): Promise<void> {
  const json = JSON.stringify(await exporterPaquet(maisons));
  const fichier = await chiffrerSauvegarde(json, motDePasse, aesExpo);
  await partagerFichierTexte(JSON.stringify(fichier), `Onile-${aujourdhui()}.json`, 'application/json', tr`Enregistrer la sauvegarde`);
  await noterSauvegarde();
}

/** Étape 1 : choisir le fichier. Indique s'il faut un mot de passe. */
export async function choisirSauvegarde(): Promise<{ nom: string; brut: unknown; chiffree: boolean } | null> {
  const f = await choisirFichierTexte();
  if (!f) return null;
  let brut: unknown;
  try {
    brut = lireTexteSauvegarde(f.contenu);
  } catch {
    throw new ErreurMetier(tr`Ce fichier n’est pas une sauvegarde Onílé (contenu illisible).`);
  }
  return { nom: f.nom, brut, chiffree: estFichierChiffre(brut) };
}

/** Étapes annoncées à l'écran pendant l'ouverture et la restauration d'une sauvegarde. */
export type EtapeRestauration = 'dechiffrement' | 'extraction' | 'verification' | 'remplacement' | 'rappels';

/** Laisse l'écran afficher l'étape avant un calcul long (le déchiffrement occupe le processeur). */
const laisserAfficher = () => new Promise((resolve) => setTimeout(resolve, 60));

/** Étape 2 : déchiffrer (si besoin) et valider ; renvoie le résumé à montrer avant confirmation. */
export async function preparerRestauration(
  brut: unknown,
  motDePasse: string | null,
  onEtape: (etape: EtapeRestauration) => void = () => undefined
): Promise<{ contenu: unknown; resume: ResumePaquet }> {
  let contenu = brut;
  if (estFichierChiffre(brut)) {
    if (!motDePasse) throw new ErreurMetier(tr`Saisissez le mot de passe de la sauvegarde.`);
    onEtape('dechiffrement');
    await laisserAfficher();
    const clair = await dechiffrerSauvegarde(brut, motDePasse, aesExpo);
    onEtape('extraction');
    await laisserAfficher();
    try {
      contenu = lireTexteSauvegarde(clair);
    } catch {
      throw new ErreurMetier(tr`Le contenu déchiffré de cette sauvegarde est illisible.`);
    }
  }
  onEtape('verification');
  await laisserAfficher();
  return { contenu, resume: await validerPaquet(maisons, contenu) };
}

/** Étape 3 : remplacement atomique des données, puis rappels recalculés. */
export async function restaurer(contenu: unknown, onEtape: (etape: EtapeRestauration) => void = () => undefined): Promise<ResumePaquet> {
  onEtape('remplacement');
  await laisserAfficher();
  // Les rappels de l'ancienne version des données sont annulés avant d'être recalculés.
  const resume = await restaurerPaquet(maisons, contenu, async (m) => annulerRappels(await maisons.basePour(m)));
  onEtape('rappels');
  await laisserAfficher();
  await synchroniserNotifications();
  return resume;
}

/**
 * Code PIN oublié : toutes les maisons sont exportées dans un fichier chiffré par le nouveau mot de passe,
 * à garder hors du téléphone avant de désinstaller puis réinstaller l'application.
 */
export async function exporterPourRecuperation(motDePasse: string): Promise<number> {
  await laisserAfficher();
  await exporterEtPartager(motDePasse);
  return (await maisons.lister()).length;
}

export async function reinitialiser(): Promise<void> {
  await annulerRappelsDeLaMaison();
  await reinitialiserDonnees(await getDatabase());
  await synchroniserNotifications();
}

/** Chiffre un export (JSON) avec le mot de passe : utilisé aussi par la synchronisation cloud. */
export const chiffrerFichier = (json: string, motDePasse: string) => chiffrerSauvegarde(json, motDePasse, aesExpo);
