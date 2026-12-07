/** Lecture, dans la base, des données d'un reçu ou d'une facture (toujours les données réelles). */
import type { SqlDatabase } from '../db/types';
import { COMPTEURS, type Compteur } from '../domain/compteurs';
import { ErreurMetier } from '../domain/erreurs';
import { chargesDeLEcheance, LIBELLES_MODE, type ModePaiement } from '../repositories/loyerRepository';
import { avisElectricite } from '../domain/electricite';
import { situationElectricite } from '../repositories/electriciteRepository';
import { lireParametreNombre } from '../repositories/parametresRepository';
import type { DonneesAvisElectricite, DonneesFacture, DonneesFactureElectricite, DonneesRecu, DonneesRecuReservation, Emetteur } from './gabarits';
import { getReservation } from '../repositories/reservationRepository';

async function emetteur(db: SqlDatabase): Promise<Emetteur> {
  const p = await db.get<Emetteur>('SELECT nom, telephone, adresse, signature FROM proprietaire WHERE id = 1');
  return p ?? { nom: 'Propriétaire', telephone: null, adresse: null, signature: null };
}

export async function donneesRecu(db: SqlDatabase, paiementId: number): Promise<DonneesRecu> {
  const p = await db.get<{
    numero: string;
    solde_restant: number;
    date_paiement: string;
    montant: number;
    mode: ModePaiement;
    reference: string | null;
    annule_le: string | null;
    motif_annulation: string | null;
    cree_le: string;
    nom_complet: string;
    telephone: string | null;
    piece_identite: string | null;
    locataire_id: number;
  }>(
    `SELECT r.numero, r.solde_restant, p.date_paiement, p.montant, p.mode, p.reference, p.annule_le, p.motif_annulation, p.cree_le,
            t.nom_complet, t.telephone, t.piece_identite, t.id AS locataire_id
     FROM paiements p JOIN recus r ON r.paiement_id = p.id JOIN locataires t ON t.id = p.locataire_id
     WHERE p.id = ?`,
    [paiementId]
  );
  if (!p) throw new ErreurMetier('Reçu introuvable.');
  const lignes = await db.all<{ annee: number; mois: number; montant: number }>(
    'SELECT e.annee, e.mois, a.montant FROM affectations a JOIN echeances e ON e.id = a.echeance_id WHERE a.paiement_id = ? ORDER BY e.annee, e.mois',
    [paiementId]
  );
  const logement = await db.get<{ reference: string }>(
    `SELECT l.reference FROM contrats c JOIN logements l ON l.id = c.logement_id
     WHERE c.locataire_id = ? ORDER BY c.statut = 'actif' DESC, c.date_debut DESC LIMIT 1`,
    [p.locataire_id]
  );
  const affecte = lignes.reduce((s, l) => s + l.montant, 0);
  return {
    numero: p.numero,
    date: p.date_paiement,
    enregistreLe: p.cree_le,
    montant: p.montant,
    mode: LIBELLES_MODE[p.mode],
    reference: p.reference,
    lignes,
    credit: p.montant - affecte,
    soldeRestant: p.solde_restant,
    annule: p.annule_le ? { le: p.annule_le, motif: p.motif_annulation ?? '' } : null,
    emetteur: await emetteur(db),
    destinataire: { nom: p.nom_complet, telephone: p.telephone, pieceIdentite: p.piece_identite, logement: logement?.reference ?? '—' },
  };
}

export async function donneesRecuReservation(db: SqlDatabase, reservationId: number): Promise<DonneesRecuReservation> {
  const r = await getReservation(db, reservationId);
  if (!r) throw new ErreurMetier('Réservation introuvable.');
  const entree = r.contrat_id ? await db.get<{ date_debut: string }>('SELECT date_debut FROM contrats WHERE id = ?', [r.contrat_id]) : null;
  return {
    numero: r.numero,
    date: r.date_versement,
    enregistreLe: r.cree_le,
    montant: r.montant,
    mode: LIBELLES_MODE[r.mode],
    reference: r.reference,
    logement: r.logement_reference,
    loyerMensuel: r.loyer_indicatif + r.toilettes_indicatives,
    statut: r.statut,
    dateEntree: entree?.date_debut ?? null,
    annulation: r.statut === 'annulee' && r.annule_le ? { le: r.annule_le, motif: r.motif_annulation ?? '', rembourse: r.montant_rembourse } : null,
    emetteur: await emetteur(db),
    destinataire: { nom: r.nom_complet, telephone: r.telephone, pieceIdentite: r.piece_identite, logement: r.logement_reference },
  };
}

export async function donneesFacture(db: SqlDatabase, numero: string): Promise<DonneesFacture> {
  const f = await db.get<{
    numero: string;
    cree_le: string;
    statut: string;
    montant: number;
    echeance_id: number;
    annee: number;
    mois: number;
    loyer: number;
    toilettes: number;
    date_echeance: string;
    nom_complet: string;
    telephone: string | null;
    piece_identite: string | null;
    reference: string;
  }>(
    `SELECT f.numero, f.cree_le, f.statut, f.montant, f.echeance_id, e.annee, e.mois, e.loyer, e.toilettes, e.date_echeance,
            t.nom_complet, t.telephone, t.piece_identite, l.reference
     FROM factures f JOIN echeances e ON e.id = f.echeance_id JOIN contrats c ON c.id = e.contrat_id
     JOIN locataires t ON t.id = c.locataire_id JOIN logements l ON l.id = c.logement_id
     WHERE f.numero = ?`,
    [numero]
  );
  if (!f) throw new ErreurMetier('Facture introuvable.');
  const regle = await db.get<{ total: number }>(
    `SELECT COALESCE(SUM(a.montant), 0) AS total FROM affectations a JOIN paiements p ON p.id = a.paiement_id
     WHERE a.echeance_id = ? AND p.annule_le IS NULL`,
    [f.echeance_id]
  );
  return {
    numero: f.numero,
    dateEmission: f.cree_le,
    periode: { annee: f.annee, mois: f.mois },
    dateEcheance: f.date_echeance,
    loyer: f.loyer,
    toilettes: f.toilettes,
    charges: await chargesDeLEcheance(db, f.echeance_id),
    montant: f.montant,
    regle: regle?.total ?? 0,
    annulee: f.statut === 'annulee',
    emetteur: await emetteur(db),
    destinataire: { nom: f.nom_complet, telephone: f.telephone, pieceIdentite: f.piece_identite, logement: f.reference },
  };
}

export async function donneesFactureElectricite(db: SqlDatabase, achatId: number): Promise<DonneesFactureElectricite> {
  const a = await db.get<{
    numero: string;
    statut: string;
    date_achat: string;
    kwh: number;
    prix_kwh: number;
    montant_facture: number;
    montant_recu: number;
    ecart_arrondi: number;
    mode: ModePaiement;
    index_achat: number | null;
    index_coupure: number | null;
    cree_le: string;
    nom_complet: string;
    telephone: string | null;
    piece_identite: string | null;
    reference: string;
    type_contrat: string;
    compteur: Compteur;
  }>(
    `SELECT f.numero, f.statut, a.compteur, a.date_achat, a.kwh, a.prix_kwh, a.montant_facture, a.montant_recu, a.ecart_arrondi, a.mode, a.index_achat, a.index_coupure, a.cree_le,
            t.nom_complet, t.telephone, t.piece_identite, l.reference, c.type AS type_contrat
     FROM achats_electricite a JOIN factures f ON f.achat_electricite_id = a.id
     JOIN contrats c ON c.id = a.contrat_id JOIN locataires t ON t.id = c.locataire_id JOIN logements l ON l.id = c.logement_id
     WHERE a.id = ? ORDER BY f.id DESC LIMIT 1`,
    [achatId]
  );
  if (!a) throw new ErreurMetier('Facture introuvable.');
  return {
    compteur: a.compteur,
    numero: a.numero,
    date: a.date_achat,
    enregistreLe: a.cree_le,
    kwh: a.kwh,
    prixKwh: a.prix_kwh,
    montantFacture: a.montant_facture,
    montantRecu: a.montant_recu,
    ecart: a.ecart_arrondi,
    indexAchat: a.index_achat,
    indexCoupure: a.index_coupure,
    mode: LIBELLES_MODE[a.mode],
    annulee: a.statut === 'annulee',
    emetteur: await emetteur(db),
    destinataire: {
      nom: a.nom_complet,
      telephone: a.telephone,
      pieceIdentite: a.piece_identite,
      logement: a.reference,
      clientElectricite: a.type_contrat === 'electricite',
    },
  };
}

/** Avis d'électricité (ou d'eau) d'un contrat, d'après le dernier relevé et les achats non annulés. */
export async function donneesAvisElectricite(
  db: SqlDatabase,
  contratId: number,
  date: string,
  dateLimite: string,
  compteur: Compteur = 'electricite'
): Promise<DonneesAvisElectricite> {
  const s = await situationElectricite(db, contratId, compteur);
  if (!s) throw new ErreurMetier('Contrat introuvable.');
  const [seuil, client, dernierAchat] = await Promise.all([
    lireParametreNombre(db, COMPTEURS[compteur].parametres.seuil),
    db.get<{ telephone: string | null; piece_identite: string | null }>('SELECT telephone, piece_identite FROM locataires WHERE id = ?', [s.locataire_id]),
    db.get<{ index_achat: number | null }>(
      'SELECT index_achat FROM achats_electricite WHERE contrat_id = ? AND compteur = ? AND annule_le IS NULL ORDER BY date_achat DESC, id DESC LIMIT 1',
      [contratId, compteur]
    ),
  ]);
  return {
    avis: avisElectricite(s, seuil, dateLimite),
    date,
    indexDepart: dernierAchat?.index_achat ?? null,
    emetteur: await emetteur(db),
    destinataire: {
      nom: s.locataire_nom,
      telephone: client?.telephone ?? null,
      pieceIdentite: client?.piece_identite ?? null,
      logement: s.logement_reference,
      clientElectricite: s.type_contrat === 'electricite',
    },
  };
}
