/**
 * Contrat envoyé à signer à distance : ce que le locataire reçoit, et ce qu'on enregistre à son retour.
 * Le lien en cours est gardé dans la base de la maison (table parametres), une entrée par contrat.
 */
import type { SqlDatabase } from '../db/types';
import { aujourdhui } from '../domain/format';
import type { ReponseSignature } from '../domain/signature';
import { definirPhotoPiece, getBail, retirerSignature, signerBail } from '../repositories/bauxRepository';
import { retirerSignatureEtatDesLieux, signerEtatDesLieux } from '../repositories/etatDesLieuxRepository';
import { donneesContrat, htmlContrat, nomBailleur, valeursContrat } from './contrat';
import { donneesEtatDesLieux, sectionEtatDesLieux } from './etatDesLieux';

export interface LienSignature {
  id: string;
  /** Clé de chiffrement (hexadécimal) : seulement ici et dans le lien, jamais sur le serveur. */
  cle: string;
  expire_le: string;
  /** Contenu du contrat au moment de l'envoi : une signature ne vaut que pour ce texte. */
  empreinte: string;
  etatDesLieux: boolean;
}

const PREFIXE = 'signature_distance:';

/** Variables ajoutées en 1.0.34 : hors empreinte si le modèle ne les cite pas, sinon les liens déjà envoyés seraient périmés. */
const VARIABLES_RECENTES = ['date_fin', 'duree_mois', 'loyer_trimestre', 'type_logement'];

export async function preparerEnvoi(db: SqlDatabase, contratId: number) {
  const d = await donneesContrat(db, contratId);
  const { entree, ...edl } = await donneesEtatDesLieux(db, contratId, aujourdhui());
  const bail = { ...d.bail, photo_piece: null };
  const valeurs = Object.entries(valeursContrat({ ...d, bail: { ...bail, signe_le: null } })).filter(
    ([cle]) => !VARIABLES_RECENTES.includes(cle) || d.modele?.includes(cle)
  );
  return {
    document: {
      html: htmlContrat({ ...d, bail }, entree ? (langue) => sectionEtatDesLieux({ ...edl, entree, sortie: null, langue: langue ?? d.langue }) : ''),
      bailleur: nomBailleur(d),
      locataire: d.locataire.nom,
      logement: d.logement,
      etatDesLieux: Boolean(entree),
      langue: d.locataire.langue,
    },
    empreinte: JSON.stringify([
      Object.fromEntries(valeurs),
      d.modele,
      entree && [entree.date_etat, entree.elements, entree.observations],
      // Rien en français : les liens déjà envoyés restent valables.
      ...(d.langue2 ? ['bilingue'] : d.langue === 'en' ? ['en'] : []),
    ]),
  };
}

export async function lireLiens(db: SqlDatabase): Promise<{ contratId: number; lien: LienSignature }[]> {
  const lignes = await db.all<{ cle: string; valeur: string }>('SELECT cle, valeur FROM parametres WHERE cle LIKE ?', [`${PREFIXE}%`]);
  return lignes.map((l) => ({ contratId: Number(l.cle.slice(PREFIXE.length)), lien: JSON.parse(l.valeur) as LienSignature }));
}

export async function ecrireLien(db: SqlDatabase, contratId: number, lien: LienSignature | null): Promise<void> {
  if (!lien) await db.run('DELETE FROM parametres WHERE cle = ?', [`${PREFIXE}${contratId}`]);
  else
    await db.run('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur', [
      `${PREFIXE}${contratId}`,
      JSON.stringify(lien),
    ]);
}

/**
 * Enregistre la photo et la signature reçues. Renvoie false si le contrat a changé depuis l'envoi :
 * la photo est gardée, pas la signature. Une signature déjà faite sur place n'est jamais remplacée.
 */
export async function appliquerReponse(db: SqlDatabase, contratId: number, lien: LienSignature, r: ReponseSignature, jour: string): Promise<boolean> {
  const bail = await getBail(db, contratId);
  if (!bail.photo_piece) await definirPhotoPiece(db, contratId, r.piece);
  if ((await preparerEnvoi(db, contratId)).empreinte !== lien.empreinte) return false;
  if (!bail.signature_locataire) await signerBail(db, contratId, 'locataire', r.signature, jour);
  if (lien.etatDesLieux) {
    const { entree } = await donneesEtatDesLieux(db, contratId, jour);
    if (entree && !entree.signature_locataire) await signerEtatDesLieux(db, contratId, 'entree', 'locataire', r.signature, jour);
  }
  return true;
}

/** Repart de zéro pour le locataire : sa signature (contrat et état des lieux d'entrée) et la photo de sa pièce. */
export async function effacerSignatureLocataire(db: SqlDatabase, contratId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await retirerSignature(tx, contratId, 'locataire');
    await retirerSignatureEtatDesLieux(tx, contratId, 'entree', 'locataire');
    if ((await getBail(tx, contratId)).enregistre) await definirPhotoPiece(tx, contratId, null);
  });
}
