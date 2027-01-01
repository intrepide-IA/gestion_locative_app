/**
 * Contrat de bail numérique : complète le contrat de location (loyer, caution, dates) avec les clauses
 * du modèle du propriétaire, les signatures et la photo de la pièce d'identité du locataire.
 */
import type { SqlDatabase } from '../db/types';
import { ErreurMetier, texteOuNull } from '../domain/erreurs';
import { MODELE_PAR_DEFAUT } from '../domain/modeleContrat';
import type { TypeLogement } from './logementRepository';
import { langueCourante, tr } from '../i18n';

export interface ClausesBail {
  adresse_logement: string | null;
  chambres: number | null;
  salon: number | null;
  cuisine: number | null;
  salle_de_bain: number | null;
  autres: string | null;
  locataire_adresse: string | null;
  duree_annees: number;
  preavis_mois: number;
  mois_impayes: number;
  fait_a: string | null;
}

export interface Bail extends ClausesBail {
  contrat_id: number;
  /** Faux tant que le bail n'a jamais été enregistré (valeurs proposées par défaut). */
  enregistre: boolean;
  signature_bailleur: string | null;
  signature_locataire: string | null;
  photo_piece: string | null;
  signe_le: string | null;
  /** null : modèle par défaut du propriétaire ; '' : modèle Onílé ; sinon texte propre à ce contrat. */
  modele: string | null;
  /** Langue figée à la première signature ; ne compte que si une partie a signé. */
  langue?: string | null;
  /** Propriétaire de la maison (agence), figé à la première signature ; ne compte que si une partie a signé. */
  proprietaire_maison?: string | null;
}

const PIECES: Record<TypeLogement, Pick<ClausesBail, 'chambres' | 'salon' | 'cuisine' | 'salle_de_bain'>> = {
  entree_couchee: { chambres: 1, salon: 0, cuisine: 0, salle_de_bain: 1 },
  chambre_salon: { chambres: 1, salon: 1, cuisine: 0, salle_de_bain: 1 },
  autre: { chambres: null, salon: null, cuisine: null, salle_de_bain: null },
};

/** Ville proposée pour « Fait à » : la dernière partie de l'adresse du propriétaire (« Akpakpa, Cotonou » → Cotonou). */
export function villeDeAdresse(adresse: string | null): string | null {
  const morceaux = adresse?.split(',').map((m) => m.trim()).filter(Boolean) ?? [];
  return morceaux.length ? morceaux[morceaux.length - 1] : null;
}

/** Bail du contrat ; s'il n'existe pas encore, des valeurs par défaut tirées du logement et du profil. */
export async function getBail(db: SqlDatabase, contratId: number): Promise<Bail> {
  const ligne = await db.get<Omit<Bail, 'enregistre'>>(
    `SELECT contrat_id, adresse_logement, chambres, salon, cuisine, salle_de_bain, autres, locataire_adresse, duree_annees,
            preavis_mois, mois_impayes, fait_a, signature_bailleur, signature_locataire, photo_piece, signe_le, modele, langue, proprietaire_maison
     FROM baux WHERE contrat_id = ?`,
    [contratId]
  );
  if (ligne) return { ...ligne, enregistre: true };

  const contexte = await db.get<{ type: TypeLogement; type_libelle: string | null; adresse: string | null }>(
    `SELECT l.type, l.type_libelle, p.adresse FROM contrats c JOIN logements l ON l.id = c.logement_id
     LEFT JOIN proprietaire p ON p.id = 1 WHERE c.id = ?`,
    [contratId]
  );
  if (!contexte) throw new ErreurMetier(tr`Contrat introuvable.`);
  return {
    contrat_id: contratId,
    enregistre: false,
    adresse_logement: contexte.adresse,
    ...piecesDe(contexte.type, contexte.type_libelle),
    autres: null,
    locataire_adresse: null,
    duree_annees: 1,
    preavis_mois: 1,
    mois_impayes: 3,
    fait_a: villeDeAdresse(contexte.adresse),
    signature_bailleur: null,
    signature_locataire: null,
    photo_piece: null,
    signe_le: null,
    modele: null,
  };
}

const entierOuNull = (n: number | null) => {
  if (n === null) return null;
  if (!Number.isInteger(n) || n < 0) throw new ErreurMetier(tr`Nombre de pièces invalide.`);
  return n;
};

/**
 * Enregistre les clauses. Clauses identiques : rien ne change et les signatures restent. Clauses réellement
 * modifiées : les signatures portaient sur l'ancien texte, elles sont effacées (l'écran demande confirmation).
 */
export async function enregistrerClauses(db: SqlDatabase, contratId: number, c: ClausesBail, maintenant = new Date().toISOString()): Promise<void> {
  if (!Number.isInteger(c.duree_annees) || c.duree_annees < 1) throw new ErreurMetier(tr`Durée du bail : au moins 1 an.`);
  if (!Number.isInteger(c.preavis_mois) || c.preavis_mois < 0) throw new ErreurMetier(tr`Préavis : nombre de mois invalide.`);
  if (!Number.isInteger(c.mois_impayes) || c.mois_impayes < 1) throw new ErreurMetier(tr`Impayés avant résiliation : au moins 1 mois.`);
  const valeurs = [
    texteOuNull(c.adresse_logement),
    entierOuNull(c.chambres),
    entierOuNull(c.salon),
    entierOuNull(c.cuisine),
    entierOuNull(c.salle_de_bain),
    texteOuNull(c.autres),
    texteOuNull(c.locataire_adresse),
    c.duree_annees,
    c.preavis_mois,
    c.mois_impayes,
    texteOuNull(c.fait_a),
  ];
  await db.run(
    `INSERT INTO baux (contrat_id, adresse_logement, chambres, salon, cuisine, salle_de_bain, autres, locataire_adresse,
                       duree_annees, preavis_mois, mois_impayes, fait_a, cree_le)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (contrat_id) DO UPDATE SET
       adresse_logement = excluded.adresse_logement, chambres = excluded.chambres, salon = excluded.salon,
       cuisine = excluded.cuisine, salle_de_bain = excluded.salle_de_bain, autres = excluded.autres,
       locataire_adresse = excluded.locataire_adresse, duree_annees = excluded.duree_annees,
       preavis_mois = excluded.preavis_mois, mois_impayes = excluded.mois_impayes, fait_a = excluded.fait_a,
       signature_bailleur = NULL, signature_locataire = NULL, signe_le = NULL, modifie_le = ?
     WHERE (adresse_logement, chambres, salon, cuisine, salle_de_bain, autres, locataire_adresse, duree_annees, preavis_mois, mois_impayes, fait_a)
       IS NOT (excluded.adresse_logement, excluded.chambres, excluded.salon, excluded.cuisine, excluded.salle_de_bain, excluded.autres,
               excluded.locataire_adresse, excluded.duree_annees, excluded.preavis_mois, excluded.mois_impayes, excluded.fait_a)`,
    [contratId, ...valeurs, maintenant, maintenant]
  );
}

export type Signataire = 'bailleur' | 'locataire';

const estImage = (v: string) => /^data:image\/(png|jpeg|svg\+xml);/.test(v);

/** Enregistre une signature (image « data: ») ; le bail est signé quand les deux parties ont signé. */
export async function signerBail(db: SqlDatabase, contratId: number, qui: Signataire, image: string, jour: string): Promise<void> {
  if (!estImage(image)) throw new ErreurMetier(tr`Signature invalide.`);
  const bail = await getBail(db, contratId);
  if (!bail.enregistre) throw new ErreurMetier(tr`Enregistrez d’abord les clauses du contrat.`);
  const colonne = qui === 'bailleur' ? 'signature_bailleur' : 'signature_locataire';
  await db.run(
    `UPDATE baux SET ${colonne} = ?,
       signe_le = CASE WHEN COALESCE(?, signature_bailleur) IS NOT NULL AND COALESCE(?, signature_locataire) IS NOT NULL THEN ? ELSE NULL END,
       langue = CASE WHEN signature_bailleur IS NULL AND signature_locataire IS NULL
         THEN (SELECT ? || '+' || t.langue FROM contrats c JOIN locataires t ON t.id = c.locataire_id WHERE c.id = contrat_id) ELSE langue END,
       proprietaire_maison = CASE WHEN signature_bailleur IS NULL AND signature_locataire IS NULL
         THEN (SELECT proprietaire_maison FROM proprietaire WHERE id = 1 AND type_compte = 'agence') ELSE proprietaire_maison END,
       modele = COALESCE(modele, (SELECT valeur FROM parametres WHERE cle = 'modele_contrat'), '')
     WHERE contrat_id = ?`,
    [image, qui === 'bailleur' ? image : null, qui === 'locataire' ? image : null, jour, langueCourante(), contratId]
  );
}

/** Pièces déduites du type ; « 3 chambres salon » donne 3 chambres et 1 salon. */
function piecesDe(type: TypeLogement, libelle: string | null) {
  const n = /^(\d+) chambres? salon/i.exec(libelle ?? '')?.[1];
  return n ? { ...PIECES.autre, chambres: Number(n), salon: 1 } : PIECES[type];
}

/** Change le modèle de ce contrat. Les signatures portaient sur l'ancien texte : elles sont effacées. */
export async function choisirModeleBail(db: SqlDatabase, contratId: number, texte: string): Promise<void> {
  const modele = texte === MODELE_PAR_DEFAUT ? '' : texte;
  if (!(await getBail(db, contratId)).enregistre) throw new ErreurMetier(tr`Enregistrez d’abord les clauses du contrat.`);
  await db.run(
    'UPDATE baux SET modele = ?, signature_bailleur = NULL, signature_locataire = NULL, signe_le = NULL WHERE contrat_id = ? AND modele IS NOT ?',
    [modele, contratId, modele]
  );
}

/** Supprime une signature à la demande du propriétaire ; l'autre partie reste signée. */
export async function retirerSignature(db: SqlDatabase, contratId: number, qui: Signataire): Promise<void> {
  const colonne = qui === 'bailleur' ? 'signature_bailleur' : 'signature_locataire';
  await db.run(`UPDATE baux SET ${colonne} = NULL, signe_le = NULL WHERE contrat_id = ?`, [contratId]);
}

/** Photo de la pièce d'identité (JPEG « data: », déjà réduite) ou null pour la retirer. */
export async function definirPhotoPiece(db: SqlDatabase, contratId: number, image: string | null): Promise<void> {
  if (image !== null && !estImage(image)) throw new ErreurMetier(tr`Photo invalide.`);
  const bail = await getBail(db, contratId);
  if (!bail.enregistre) throw new ErreurMetier(tr`Enregistrez d’abord les clauses du contrat.`);
  await db.run('UPDATE baux SET photo_piece = ? WHERE contrat_id = ?', [image, contratId]);
}
