/**
 * Réservation d'un logement libre avant l'entrée du locataire.
 *
 * Cas réel : la chambre doit être remise en état ; la personne verse tout de suite une somme (souvent
 * 3 mois) pour la retenir, sans date d'entrée connue. On lui délivre un reçu, l'argent entre en
 * trésorerie, mais aucun contrat, loyer ou échéance n'existe encore.
 *
 * À l'entrée (entrerLocataire avec la réservation), le versement devient la caution ; ce qui dépasse
 * la caution est gardé en avance sur les loyers. Si la personne renonce, la réservation est annulée
 * avec son motif, et la somme rendue est enregistrée en dépense.
 */
import type { SqlDatabase } from '../db/types';
import { ErreurMetier, exigerDate, exigerMontant, texteOuNull } from '../domain/erreurs';
import { LIBELLES_MODE, type ModePaiement } from './loyerRepository';
import { prochainNumero } from './numerotation';
import { tr } from '../i18n';

export type StatutReservation = 'en_attente' | 'convertie' | 'annulee';

export interface Reservation {
  id: number;
  numero: string;
  logement_id: number;
  nom_complet: string;
  telephone: string | null;
  piece_identite: string | null;
  notes: string | null;
  date_versement: string;
  montant: number;
  mode: ModePaiement;
  reference: string | null;
  statut: StatutReservation;
  mouvement_id: number | null;
  contrat_id: number | null;
  converti_le: string | null;
  annule_le: string | null;
  motif_annulation: string | null;
  montant_rembourse: number;
  remboursement_id: number | null;
  cree_le: string;
}

export interface ReservationDetaillee extends Reservation {
  logement_reference: string;
  loyer_indicatif: number;
  toilettes_indicatives: number;
}

export interface NouvelleReservation {
  logementId: number;
  nom_complet: string;
  telephone?: string | null;
  piece_identite?: string | null;
  notes?: string | null;
  montant: number;
  mode: ModePaiement;
  dateVersement: string;
  reference?: string | null;
}

export interface AnnulationReservation {
  motif: string;
  /**
   * « desistement » : la personne renonce ; la somme rendue (0 à tout) sort de la trésorerie, le reste
   * est gardé. « erreur » : la réservation n'aurait pas dû être saisie ; son versement est retiré de la trésorerie.
   */
  cas: 'desistement' | 'erreur';
  montantRembourse?: number;
  dateRemboursement?: string;
  modeRemboursement?: ModePaiement;
}

const SELECT_DETAILLEE = `
  SELECT r.*, l.reference AS logement_reference, l.loyer_indicatif, l.toilettes AS toilettes_indicatives
  FROM reservations r JOIN logements l ON l.id = r.logement_id`;

/**
 * Part du versement qui devient la caution et part gardée en avance sur les loyers.
 * Si le versement ne couvre pas toute la caution, `resteCaution` est ce qu'il faut encore demander.
 */
export function repartirVersement(versement: number, cautionTotale: number) {
  const caution = Math.min(versement, Math.max(0, cautionTotale));
  return { caution, avance: versement - caution, resteCaution: Math.max(0, cautionTotale - versement) };
}

export async function getReservation(db: SqlDatabase, id: number): Promise<ReservationDetaillee | null> {
  return db.get<ReservationDetaillee>(`${SELECT_DETAILLEE} WHERE r.id = ?`, [id]);
}

/** Réservations en attente d'entrée, les plus anciennes d'abord. */
export async function listerReservationsEnAttente(db: SqlDatabase): Promise<ReservationDetaillee[]> {
  return db.all<ReservationDetaillee>(`${SELECT_DETAILLEE} WHERE r.statut = 'en_attente' ORDER BY r.date_versement, r.id`);
}

/** Réservation en attente sur ce logement, s'il y en a une. */
export async function reservationEnAttente(db: SqlDatabase, logementId: number): Promise<ReservationDetaillee | null> {
  return db.get<ReservationDetaillee>(`${SELECT_DETAILLEE} WHERE r.logement_id = ? AND r.statut = 'en_attente'`, [logementId]);
}

/**
 * Enregistre la réservation d'un logement libre : reçu numéroté (suite des reçus) et entrée en trésorerie
 * (catégorie « Réservations de logement »), dans une seule transaction.
 */
export async function reserverLogement(
  db: SqlDatabase,
  r: NouvelleReservation,
  maintenant = new Date().toISOString()
): Promise<{ id: number; numero: string }> {
  const nom = r.nom_complet.trim().replace(/\s+/g, ' ');
  if (!nom) throw new ErreurMetier(tr`Indiquez le nom de la personne qui réserve.`);
  const montant = exigerMontant(r.montant, tr`Montant versé`, { strictementPositif: true });
  const date = exigerDate(r.dateVersement, tr`Date du versement`);
  if (!(r.mode in LIBELLES_MODE)) throw new ErreurMetier(tr`Mode de paiement inconnu.`);

  return db.transaction(async (tx) => {
    const logement = await tx.get<{ reference: string; archive: number; usage: string }>(
      'SELECT reference, archive, usage FROM logements WHERE id = ?',
      [r.logementId]
    );
    if (!logement || logement.usage !== 'location') throw new ErreurMetier(tr`Logement introuvable.`);
    if (logement.archive) throw new ErreurMetier(tr`Ce logement est archivé.`);
    const occupe = await tx.get<{ n: number }>("SELECT count(*) AS n FROM contrats WHERE logement_id = ? AND statut = 'actif'", [r.logementId]);
    if ((occupe?.n ?? 0) > 0) throw new ErreurMetier(tr`Ce logement est occupé : il ne peut pas être réservé.`);
    const deja = await tx.get<{ nom_complet: string }>("SELECT nom_complet FROM reservations WHERE logement_id = ? AND statut = 'en_attente'", [r.logementId]);
    if (deja) throw new ErreurMetier(tr`Ce logement est déjà réservé par ${deja.nom_complet}.`);

    const numero = await prochainNumero(tx, 'REC', Number(date.slice(0, 4)));
    const categorie = await tx.get<{ id: number }>("SELECT id FROM categories_financieres WHERE code = 'reservation'");
    if (!categorie) throw new ErreurMetier(tr`Catégorie « Réservations de logement » introuvable.`);
    const { lastInsertRowId: mouvementId } = await tx.run(
      `INSERT INTO mouvements_financiers (reference, date_operation, sens, montant, categorie_id, mode, description, beneficiaire, logement_id, statut, cree_le)
       VALUES (?, ?, 'entree', ?, ?, ?, ?, ?, ?, 'valide', ?)`,
      [numero, date, montant, categorie.id, r.mode, `Réservation de ${logement.reference} par ${nom}`, nom, r.logementId, maintenant]
    );
    const { lastInsertRowId: id } = await tx.run(
      `INSERT INTO reservations (numero, logement_id, nom_complet, telephone, piece_identite, notes, date_versement, montant, mode, reference,
         statut, mouvement_id, cree_le)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'en_attente', ?, ?)`,
      [
        numero,
        r.logementId,
        nom,
        texteOuNull(r.telephone),
        texteOuNull(r.piece_identite),
        texteOuNull(r.notes),
        date,
        montant,
        r.mode,
        texteOuNull(r.reference),
        mouvementId,
        maintenant,
      ]
    );
    return { id, numero };
  });
}

/** Corrige les coordonnées de la personne (le montant, lui, ne se modifie pas : annuler pour erreur). */
export async function modifierCoordonneesReservation(
  db: SqlDatabase,
  id: number,
  c: { nom_complet: string; telephone?: string | null; piece_identite?: string | null; notes?: string | null }
): Promise<void> {
  const nom = c.nom_complet.trim().replace(/\s+/g, ' ');
  if (!nom) throw new ErreurMetier(tr`Indiquez le nom de la personne qui réserve.`);
  const { changes } = await db.run(
    "UPDATE reservations SET nom_complet = ?, telephone = ?, piece_identite = ?, notes = ? WHERE id = ? AND statut = 'en_attente'",
    [nom, texteOuNull(c.telephone), texteOuNull(c.piece_identite), texteOuNull(c.notes), id]
  );
  if (changes === 0) throw new ErreurMetier(tr`Cette réservation n’est plus en attente.`);
}

/** Annule une réservation en attente (désistement ou erreur de saisie). Rien n'est supprimé. */
export async function annulerReservation(
  db: SqlDatabase,
  id: number,
  a: AnnulationReservation,
  maintenant = new Date().toISOString()
): Promise<void> {
  const motif = a.motif.trim();
  if (!motif) throw new ErreurMetier(tr`Indiquez le motif de l’annulation.`);
  const rembourse = a.cas === 'desistement' ? exigerMontant(a.montantRembourse ?? 0, tr`Somme rendue`) : 0;
  await db.transaction(async (tx) => {
    const r = await tx.get<Reservation>('SELECT * FROM reservations WHERE id = ?', [id]);
    if (!r) throw new ErreurMetier(tr`Réservation introuvable.`);
    if (r.statut !== 'en_attente') throw new ErreurMetier(tr`Cette réservation n’est plus en attente.`);
    if (rembourse > r.montant) throw new ErreurMetier(tr`La somme rendue dépasse le versement (${r.montant} FCFA).`);

    let remboursementId: number | null = null;
    if (a.cas === 'erreur') {
      await tx.run("UPDATE mouvements_financiers SET statut = 'annule', motif_annulation = ? WHERE id = ?", [`Réservation ${r.numero} : ${motif}`, r.mouvement_id]);
    } else if (rembourse > 0) {
      const date = exigerDate(a.dateRemboursement ?? maintenant.slice(0, 10), tr`Date du remboursement`);
      if (date < r.date_versement) throw new ErreurMetier(tr`Le remboursement ne peut pas précéder le versement.`);
      const mode = a.modeRemboursement ?? r.mode;
      if (!(mode in LIBELLES_MODE)) throw new ErreurMetier(tr`Mode de paiement inconnu.`);
      const categorie = await tx.get<{ id: number }>("SELECT id FROM categories_financieres WHERE code = 'remboursement_reservation'");
      if (!categorie) throw new ErreurMetier(tr`Catégorie « Remboursements de réservation » introuvable.`);
      const reference = await prochainNumero(tx, 'DEP', Number(date.slice(0, 4)));
      const res = await tx.run(
        `INSERT INTO mouvements_financiers (reference, date_operation, sens, montant, categorie_id, mode, description, beneficiaire, logement_id, statut, cree_le)
         VALUES (?, ?, 'sortie', ?, ?, ?, ?, ?, ?, 'valide', ?)`,
        [reference, date, rembourse, categorie.id, mode, `Remboursement de la réservation ${r.numero}`, r.nom_complet, r.logement_id, maintenant]
      );
      remboursementId = res.lastInsertRowId;
    }
    await tx.run(
      "UPDATE reservations SET statut = 'annulee', annule_le = ?, motif_annulation = ?, montant_rembourse = ?, remboursement_id = ? WHERE id = ?",
      [maintenant, motif, rembourse, remboursementId, id]
    );
  });
}

/**
 * Entrée de la personne qui a réservé (dans la transaction de entrerLocataire, après la création du contrat
 * et avant l'enregistrement des cautions) : le mouvement du versement devient celui des cautions du contrat.
 * Renvoie la réservation pour que l'appelant enregistre le surplus en avance.
 */
export async function rattacherReservationAuContrat(
  tx: SqlDatabase,
  reservationId: number,
  logementId: number,
  contratId: number,
  maintenant: string
): Promise<Reservation> {
  const r = await tx.get<Reservation>('SELECT * FROM reservations WHERE id = ?', [reservationId]);
  if (!r) throw new ErreurMetier(tr`Réservation introuvable.`);
  if (r.statut !== 'en_attente') throw new ErreurMetier(tr`Cette réservation n’est plus en attente.`);
  if (r.logement_id !== logementId) throw new ErreurMetier(tr`Cette réservation concerne un autre logement.`);
  const categorie = await tx.get<{ id: number }>("SELECT id FROM categories_financieres WHERE code = 'caution'");
  await tx.run("UPDATE mouvements_financiers SET categorie_id = ?, origine_type = 'caution', origine_id = ? WHERE id = ?", [
    categorie!.id,
    contratId,
    r.mouvement_id,
  ]);
  await tx.run("UPDATE reservations SET statut = 'convertie', contrat_id = ?, converti_le = ? WHERE id = ?", [contratId, maintenant, reservationId]);
  return r;
}
