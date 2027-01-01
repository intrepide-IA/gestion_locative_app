/**
 * Échéances, paiements, factures et reçus de loyer.
 * Règles : montant dû figé à la création de l'échéance ; paiements jamais supprimés (annulation tracée) ;
 * la part non affectée d'un paiement forme un crédit, affecté ensuite aux échéances suivantes.
 */
import type { SqlDatabase } from '../db/types';
import {
  dateEcheance,
  echeancier,
  etatEcheance,
  moisEntre,
  premierMoisFacture,
  type Echeancier,
  type EtatEcheance,
  type LigneEcheancier,
} from '../domain/echeances';
import { ErreurMetier, exigerDate, exigerMontant, texteOuNull } from '../domain/erreurs';
import { formatFCFA } from '../domain/format';
import { prochainNumero } from './numerotation';
import { tr } from '../i18n';

export type ModePaiement = 'especes' | 'mobile_money' | 'virement' | 'cheque' | 'autre';

export const LIBELLES_MODE: Record<ModePaiement, string> = {
  especes: 'Espèces',
  mobile_money: 'Mobile Money',
  virement: 'Virement',
  cheque: 'Chèque',
  autre: 'Autre',
};

export interface EcheanceDetaillee extends EtatEcheance {
  id: number;
  contrat_id: number;
  annee: number;
  mois: number;
  loyer: number;
  /** Charges du mois : toilettes + frais fixes (détail : chargesDeLEcheance). */
  toilettes: number;
  montant_du: number;
  paye: number;
  date_echeance: string;
  locataire_id: number;
  locataire_nom: string;
  locataire_telephone: string | null;
  logement_reference: string;
  facture_numero: string | null;
}

export interface PaiementDetaille {
  id: number;
  locataire_id: number;
  date_paiement: string;
  montant: number;
  mode: ModePaiement;
  reference: string | null;
  note: string | null;
  annule_le: string | null;
  motif_annulation: string | null;
  cree_le: string;
  recu_numero: string | null;
  affecte: number;
}

export interface SituationLocataire {
  /** Total dû sur les échéances créées. */
  du: number;
  /** Total affecté aux échéances (paiements non annulés). */
  regle: number;
  /** Reste à payer (dette). */
  dette: number;
  /** Montant reçu non encore affecté (trop-perçu). */
  credit: number;
}

const PAYE_PAR_ECHEANCE = `
  SELECT a.echeance_id, SUM(a.montant) AS paye
  FROM affectations a JOIN paiements p ON p.id = a.paiement_id
  WHERE p.annule_le IS NULL
  GROUP BY a.echeance_id`;

const SELECT_ECHEANCES = `
  SELECT e.*, COALESCE(pe.paye, 0) AS paye, c.locataire_id, t.nom_complet AS locataire_nom,
         t.telephone AS locataire_telephone, l.reference AS logement_reference,
         (SELECT numero FROM factures f WHERE f.echeance_id = e.id AND f.statut = 'emise' ORDER BY f.id DESC LIMIT 1) AS facture_numero
  FROM echeances e
  JOIN contrats c ON c.id = e.contrat_id
  JOIN locataires t ON t.id = c.locataire_id
  JOIN logements l ON l.id = c.logement_id
  LEFT JOIN (${PAYE_PAR_ECHEANCE}) pe ON pe.echeance_id = e.id`;

type LigneEcheance = Omit<EcheanceDetaillee, keyof EtatEcheance>;

const avecEtat =
  (aujourdhui: string) =>
  (e: LigneEcheance): EcheanceDetaillee => ({
    ...e,
    ...etatEcheance(e.montant_du, e.paye, e.date_echeance, aujourdhui),
  });

/* ---------- Génération des échéances ---------- */

/**
 * Crée les échéances manquantes de tous les contrats jusqu'au mois de `aujourdhui` (inclus),
 * et jusqu'au mois de sortie pour un contrat terminé. Idempotent : relancer ne crée aucun doublon.
 * Applique ensuite les crédits disponibles aux nouvelles échéances.
 */
export async function genererEcheances(
  db: SqlDatabase,
  aujourdhui: string,
  maintenant = new Date().toISOString()
): Promise<number> {
  return db.transaction((tx) => genererEcheancesDans(tx, aujourdhui, maintenant));
}

interface ContratEcheances {
  id: number;
  date_debut: string;
  premier_mois: string | null;
  entree_montant: number;
  loyer: number;
  toilettes: number;
  charges_mensuelles: number;
  jour_echeance: number;
}

/**
 * Jours entre l'entrée et le premier loyer, quand ils sont payants : une échéance due à l'entrée, sur le mois
 * d'entrée. Si le premier loyer tombe ce même mois, ils s'ajoutent à lui comme un frais.
 */
async function creerPeriodeEntree(tx: SqlDatabase, c: ContratEcheances, maintenant: string): Promise<boolean> {
  if (c.entree_montant <= 0) return false;
  const entree = c.date_debut.slice(0, 7);
  const [annee, mois] = entree.split('-').map(Number);
  const memeMois = premierMoisFacture(c.date_debut, c.premier_mois) === entree;
  const loyer = memeMois ? c.loyer : c.entree_montant;
  const charges = memeMois ? c.toilettes + c.charges_mensuelles + c.entree_montant : 0;
  const { changes, lastInsertRowId } = await tx.run(
    `INSERT OR IGNORE INTO echeances (contrat_id, annee, mois, loyer, toilettes, montant_du, date_echeance, cree_le)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [c.id, annee, mois, loyer, charges, loyer + charges, memeMois ? dateEcheance(annee, mois, c.jour_echeance, c.date_debut) : c.date_debut, maintenant]
  );
  if (!changes) return false;
  if (memeMois) {
    await figerChargesEcheance(tx, lastInsertRowId, c.id);
    await tx.run('INSERT INTO echeance_charges (echeance_id, libelle, montant) VALUES (?, ?, ?)', [lastInsertRowId, JOURS_ENTREE, c.entree_montant]);
  }
  return true;
}

/** Remet la date de toutes les échéances du contrat, payées ou passées comprises, sur son jour de paiement. */
export async function deplacerEcheances(tx: SqlDatabase, contratId: number): Promise<void> {
  const c = await tx.get<ContratEcheances>(`${SELECT_CONTRAT_ECHEANCES} AND id = ?`, [contratId]);
  if (!c) return;
  const premier = premierMoisFacture(c.date_debut, c.premier_mois);
  const echeances = await tx.all<{ id: number; annee: number; mois: number }>('SELECT id, annee, mois FROM echeances WHERE contrat_id = ?', [contratId]);
  for (const e of echeances) {
    const avant = `${e.annee}-${String(e.mois).padStart(2, '0')}` < premier;
    await tx.run('UPDATE echeances SET date_echeance = ? WHERE id = ?', [avant ? c.date_debut : dateEcheance(e.annee, e.mois, c.jour_echeance, c.date_debut), e.id]);
  }
}

/** Libellé enregistré du frais « jours avant le premier loyer ». */
export const JOURS_ENTREE = 'Jours avant le premier loyer';

const SELECT_CONTRAT_ECHEANCES = `SELECT id, locataire_id, date_debut, premier_mois, entree_montant, date_sortie, statut, loyer, toilettes, charges_mensuelles, jour_echeance
  FROM contrats WHERE type = 'bail'`;

/** Crée l'échéance de la période d'entrée d'un contrat qui vient d'être signé, avant ses premiers paiements. */
export async function preparerPeriodeEntree(tx: SqlDatabase, contratId: number, maintenant: string): Promise<void> {
  const c = await tx.get<ContratEcheances>(`${SELECT_CONTRAT_ECHEANCES} AND id = ?`, [contratId]);
  if (c) await creerPeriodeEntree(tx, c, maintenant);
}

/** Corps de la génération, dans une transaction déjà ouverte ; `aRepartir` : locataires dont l'argent reçu est à répartir de nouveau. */
export async function genererEcheancesDans(tx: SqlDatabase, aujourdhui: string, maintenant: string, aRepartir: number[] = []): Promise<number> {
  const contrats = await tx.all<{
    id: number;
    locataire_id: number;
    date_debut: string;
    premier_mois: string | null;
    entree_montant: number;
    date_sortie: string | null;
    statut: string;
    loyer: number;
    toilettes: number;
    charges_mensuelles: number;
    jour_echeance: number;
  }>(SELECT_CONTRAT_ECHEANCES);

  let creees = 0;
  const locatairesConcernes = new Set<number>(aRepartir);
  for (const c of contrats) {
    const fin =
      c.statut === 'termine' && c.date_sortie
        ? c.date_sortie < aujourdhui
          ? c.date_sortie
          : aujourdhui
        : aujourdhui;
    if (fin < c.date_debut) continue;
    if (await creerPeriodeEntree(tx, c, maintenant)) {
      creees += 1;
      locatairesConcernes.add(c.locataire_id);
    }
    for (const { annee, mois } of moisEntre(premierMoisFacture(c.date_debut, c.premier_mois), fin)) {
      // La colonne « toilettes » de l'échéance porte toutes les charges du mois (toilettes + frais).
      const charges = c.toilettes + c.charges_mensuelles;
      const { changes, lastInsertRowId } = await tx.run(
        `INSERT OR IGNORE INTO echeances (contrat_id, annee, mois, loyer, toilettes, montant_du, date_echeance, cree_le)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          c.id,
          annee,
          mois,
          c.loyer,
          charges,
          c.loyer + charges,
          dateEcheance(annee, mois, c.jour_echeance, c.date_debut),
          maintenant,
        ]
      );
      if (changes > 0) {
        if (c.charges_mensuelles > 0) await figerChargesEcheance(tx, lastInsertRowId, c.id);
        creees += 1;
        locatairesConcernes.add(c.locataire_id);
      }
    }
  }
  for (const id of locatairesConcernes) await appliquerCredits(tx, id, maintenant);
  // Avances enregistrées avant la version 1.1.4 : leurs mois deviennent des échéances payées ordinaires.
  const avecAvance = await tx.all<{ id: number }>(
    `SELECT DISTINCT p.locataire_id AS id FROM paiements p JOIN contrats c ON c.locataire_id = p.locataire_id AND c.statut = 'actif' AND c.type = 'bail'
     WHERE p.annule_le IS NULL AND p.montant > COALESCE((SELECT SUM(a.montant) FROM affectations a WHERE a.paiement_id = p.id), 0)`
  );
  for (const { id } of avecAvance) await creerMoisPayes(tx, id, maintenant);
  return creees;
}

/** Recopie le détail des frais du contrat sur l'échéance : il ne bouge plus si les frais changent ensuite. */
export async function figerChargesEcheance(tx: SqlDatabase, echeanceId: number, contratId: number): Promise<void> {
  await tx.run('DELETE FROM echeance_charges WHERE echeance_id = ?', [echeanceId]);
  await tx.run(
    `INSERT INTO echeance_charges (echeance_id, libelle, montant)
     SELECT ?, libelle, montant FROM charges_contrat WHERE contrat_id = ? AND montant > 0 ORDER BY ordre, id`,
    [echeanceId, contratId]
  );
}

export interface LigneCharge {
  libelle: string;
  montant: number;
}

/** Détail des charges d'une échéance : toilettes (le reste de la colonne) puis chaque frais. */
export async function chargesDeLEcheance(db: SqlDatabase, echeanceId: number): Promise<LigneCharge[]> {
  const [e, frais] = await Promise.all([
    db.get<{ toilettes: number }>('SELECT toilettes FROM echeances WHERE id = ?', [echeanceId]),
    db.all<LigneCharge>('SELECT libelle, montant FROM echeance_charges WHERE echeance_id = ? ORDER BY id', [echeanceId]),
  ]);
  if (!e) return [];
  const toilettes = e.toilettes - frais.reduce((s, f) => s + f.montant, 0);
  return [...(toilettes > 0 ? [{ libelle: 'Toilettes', montant: toilettes }] : []), ...frais];
}

/** Crée l'échéance d'un mois à venir du contrat actif, au loyer et aux frais actuels. */
async function creerMoisAVenir(tx: SqlDatabase, locataireId: number, l: LigneEcheancier, maintenant: string): Promise<void> {
  const c = await tx.get<{ id: number; loyer: number }>(
    "SELECT id, loyer FROM contrats WHERE locataire_id = ? AND statut = 'actif' AND type = 'bail'",
    [locataireId]
  );
  if (!c) throw new ErreurMetier(tr`Contrat introuvable.`);
  const { lastInsertRowId } = await tx.run(
    `INSERT INTO echeances (contrat_id, annee, mois, loyer, toilettes, montant_du, date_echeance, cree_le)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [c.id, l.annee, l.mois, c.loyer, l.montant - c.loyer, l.montant, l.date, maintenant]
  );
  await figerChargesEcheance(tx, lastInsertRowId, c.id);
}

/**
 * Un mois à venir entièrement couvert par l'argent reçu devient une échéance payée comme les autres :
 * même fiche, même reçu. Un mois couvert en partie reste une avance, pour ne pas créer de dette avant l'heure.
 */
async function creerMoisPayes(tx: SqlDatabase, locataireId: number, maintenant: string): Promise<void> {
  if ((await situationLocataire(tx, locataireId)).credit <= 0) return;
  // shortcut: 10 ans d'avance au plus, à allonger si le cas se présente.
  const { lignes } = await echeancierDuLocataire(tx, locataireId, maintenant.slice(0, 10), 120);
  const couverts = lignes.filter((l) => l.futur && l.statut === 'avance');
  for (const l of couverts) await creerMoisAVenir(tx, locataireId, l, maintenant);
  if (couverts.length) await appliquerCredits(tx, locataireId, maintenant);
}

/**
 * Retire les échéances des mois pas encore commencés, à partir de `depuis` (AAAA-MM) : l'argent qui les
 * payait règle les mois encore dus, puis redevient une avance. Un mois déjà facturé est conservé.
 */
export async function libererMoisAVenir(tx: SqlDatabase, locataireId: number, depuis: string, maintenant: string): Promise<void> {
  const mois = await tx.all<{ id: number }>(
    `SELECT e.id FROM echeances e JOIN contrats c ON c.id = e.contrat_id
     WHERE c.locataire_id = ? AND printf('%04d-%02d', e.annee, e.mois) >= ? AND printf('%04d-%02d', e.annee, e.mois) > ?
       AND printf('%04d-%02d', e.annee, e.mois) > substr(c.date_debut, 1, 7)
       AND NOT EXISTS (SELECT 1 FROM factures f WHERE f.echeance_id = e.id)`,
    [locataireId, depuis, maintenant.slice(0, 7)]
  );
  for (const { id } of mois) {
    await tx.run('DELETE FROM affectations WHERE echeance_id = ?', [id]);
    await tx.run('DELETE FROM echeance_charges WHERE echeance_id = ?', [id]);
    await tx.run('DELETE FROM echeances WHERE id = ?', [id]);
  }
  if (mois.length) await appliquerCredits(tx, locataireId, maintenant);
}

/** Affecte la part non utilisée des paiements valides aux échéances impayées, de la plus ancienne à la plus récente. */
async function appliquerCredits(tx: SqlDatabase, locataireId: number, maintenant: string): Promise<void> {
  const paiements = await tx.all<{ id: number; disponible: number }>(
    `SELECT p.id, p.montant - COALESCE((SELECT SUM(montant) FROM affectations WHERE paiement_id = p.id), 0) AS disponible
     FROM paiements p WHERE p.locataire_id = ? AND p.annule_le IS NULL ORDER BY p.date_paiement, p.id`,
    [locataireId]
  );
  for (const p of paiements) {
    if (p.disponible > 0) await affecter(tx, locataireId, p.id, p.disponible, maintenant);
  }
}

/** Répartit `montant` du paiement sur les échéances impayées, le mois choisi d'abord, puis les plus anciennes. */
async function affecter(
  tx: SqlDatabase,
  locataireId: number,
  paiementId: number,
  montant: number,
  maintenant: string,
  choisi?: MoisLoyer
): Promise<void> {
  const impayees = await tx.all<{ id: number; reste: number }>(
    `SELECT e.id, e.montant_du - COALESCE(pe.paye, 0) AS reste
     FROM echeances e JOIN contrats c ON c.id = e.contrat_id
     LEFT JOIN (${PAYE_PAR_ECHEANCE}) pe ON pe.echeance_id = e.id
     WHERE c.locataire_id = ? AND e.montant_du - COALESCE(pe.paye, 0) > 0
     ORDER BY (e.annee = ? AND e.mois = ?) DESC, e.annee, e.mois, e.id`,
    [locataireId, choisi?.annee ?? 0, choisi?.mois ?? 0]
  );
  let disponible = montant;
  for (const e of impayees) {
    if (disponible <= 0) break;
    const part = Math.min(disponible, e.reste);
    await tx.run('INSERT INTO affectations (paiement_id, echeance_id, montant, cree_le) VALUES (?, ?, ?, ?)', [
      paiementId,
      e.id,
      part,
      maintenant,
    ]);
    disponible -= part;
  }
}

/* ---------- Lecture ---------- */

export async function listerEcheancesDuMois(
  db: SqlDatabase,
  annee: number,
  mois: number,
  aujourdhui: string
): Promise<EcheanceDetaillee[]> {
  const lignes = await db.all<LigneEcheance>(
    `${SELECT_ECHEANCES} WHERE e.annee = ? AND e.mois = ? ORDER BY l.reference COLLATE NOCASE`,
    [annee, mois]
  );
  return lignes.map(avecEtat(aujourdhui));
}

export async function echeancesDuLocataire(
  db: SqlDatabase,
  locataireId: number,
  aujourdhui: string
): Promise<EcheanceDetaillee[]> {
  const lignes = await db.all<LigneEcheance>(
    `${SELECT_ECHEANCES} WHERE c.locataire_id = ? ORDER BY e.annee DESC, e.mois DESC`,
    [locataireId]
  );
  return lignes.map(avecEtat(aujourdhui));
}

export async function getEcheance(db: SqlDatabase, id: number, aujourdhui: string): Promise<EcheanceDetaillee | null> {
  const ligne = await db.get<LigneEcheance>(`${SELECT_ECHEANCES} WHERE e.id = ?`, [id]);
  return ligne ? avecEtat(aujourdhui)(ligne) : null;
}

export async function paiementsDuLocataire(db: SqlDatabase, locataireId: number): Promise<PaiementDetaille[]> {
  return db.all<PaiementDetaille>(
    `SELECT p.*, r.numero AS recu_numero, COALESCE((SELECT SUM(montant) FROM affectations WHERE paiement_id = p.id), 0) AS affecte
     FROM paiements p LEFT JOIN recus r ON r.paiement_id = p.id
     WHERE p.locataire_id = ? ORDER BY p.date_paiement DESC, p.id DESC`,
    [locataireId]
  );
}

export async function paiementsDeLEcheance(
  db: SqlDatabase,
  echeanceId: number
): Promise<(PaiementDetaille & { part: number })[]> {
  return db.all(
    `SELECT p.*, r.numero AS recu_numero, a.montant AS part, a.montant AS affecte
     FROM affectations a JOIN paiements p ON p.id = a.paiement_id LEFT JOIN recus r ON r.paiement_id = p.id
     WHERE a.echeance_id = ? ORDER BY p.date_paiement, p.id`,
    [echeanceId]
  );
}

export async function situationLocataire(db: SqlDatabase, locataireId: number): Promise<SituationLocataire> {
  const row = await db.get<{ du: number; regle: number; recu: number }>(
    `SELECT
       (SELECT COALESCE(SUM(e.montant_du), 0) FROM echeances e JOIN contrats c ON c.id = e.contrat_id WHERE c.locataire_id = ?) AS du,
       (SELECT COALESCE(SUM(a.montant), 0) FROM affectations a JOIN paiements p ON p.id = a.paiement_id
          WHERE p.locataire_id = ? AND p.annule_le IS NULL) AS regle,
       (SELECT COALESCE(SUM(montant), 0) FROM paiements WHERE locataire_id = ? AND annule_le IS NULL) AS recu`,
    [locataireId, locataireId, locataireId]
  );
  const du = row?.du ?? 0;
  const regle = row?.regle ?? 0;
  return { du, regle, dette: du - regle, credit: (row?.recu ?? 0) - regle };
}

export interface SyntheseMois {
  attendu: number;
  regle: number;
  reste: number;
  /** Paiements reçus pendant le mois (trésorerie), quelle que soit l'échéance réglée. */
  encaisse: number;
  enRetard: number;
}

export async function syntheseDuMois(
  db: SqlDatabase,
  annee: number,
  mois: number,
  aujourdhui: string
): Promise<SyntheseMois> {
  const echeances = await listerEcheancesDuMois(db, annee, mois, aujourdhui);
  const p = (n: number) => String(n).padStart(2, '0');
  const encaisse = await db.get<{ total: number }>(
    'SELECT COALESCE(SUM(montant), 0) AS total FROM paiements WHERE annule_le IS NULL AND substr(date_paiement, 1, 7) = ?',
    [`${annee}-${p(mois)}`]
  );
  return {
    attendu: echeances.reduce((s, e) => s + e.montant_du, 0),
    regle: echeances.reduce((s, e) => s + Math.min(e.paye, e.montant_du), 0),
    reste: echeances.reduce((s, e) => s + e.reste, 0),
    encaisse: encaisse?.total ?? 0,
    enRetard: echeances.filter((e) => e.enRetard).length,
  };
}

/* ---------- Écritures ---------- */

export interface MoisLoyer {
  annee: number;
  mois: number;
}

export interface NouveauPaiement {
  locataireId: number;
  montant: number;
  mode: ModePaiement;
  datePaiement: string;
  reference?: string | null;
  note?: string | null;
  /** Mois à régler en premier ; sans choix, le plus ancien mois impayé. */
  mois?: MoisLoyer;
}

export interface ResultatPaiement {
  paiementId: number;
  recuNumero: string;
  /** Part du paiement non affectée (trop-perçu conservé en crédit). */
  credit: number;
  /** Dette restante du locataire après le paiement. */
  dette: number;
}

/**
 * Enregistre un paiement : affectation aux échéances impayées (mois choisi, puis plus anciennes), crédit pour
 * l'excédent, mouvement de trésorerie et reçu numéroté — le tout dans une seule transaction.
 */
export async function enregistrerPaiement(
  db: SqlDatabase,
  p: NouveauPaiement,
  maintenant = new Date().toISOString()
): Promise<ResultatPaiement> {
  const montant = exigerMontant(p.montant, tr`Montant`, { strictementPositif: true });
  const date = exigerDate(p.datePaiement, tr`Date du paiement`);
  if (!(p.mode in LIBELLES_MODE)) throw new ErreurMetier(tr`Mode de paiement inconnu.`);

  return db.transaction((tx) => enregistrerPaiementDans(tx, p, date, montant, maintenant, { tresorerie: true }));
}

/** Corps de l'enregistrement d'un paiement, dans une transaction déjà ouverte. */
export async function enregistrerPaiementDans(
  tx: SqlDatabase,
  p: NouveauPaiement,
  date: string,
  montant: number,
  maintenant: string,
  options: { tresorerie: boolean }
): Promise<ResultatPaiement> {
  const locataire = await tx.get<{ id: number }>('SELECT id FROM locataires WHERE id = ?', [p.locataireId]);
  if (!locataire) throw new ErreurMetier(tr`Locataire introuvable.`);
  if (p.mois) await preparerMoisChoisi(tx, p.locataireId, p.mois, montant, maintenant);

  const { lastInsertRowId: paiementId } = await tx.run(
    'INSERT INTO paiements (locataire_id, date_paiement, montant, mode, reference, note, cree_le) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [p.locataireId, date, montant, p.mode, texteOuNull(p.reference), texteOuNull(p.note), maintenant]
  );
  await affecter(tx, p.locataireId, paiementId, montant, maintenant, p.mois);
  await creerMoisPayes(tx, p.locataireId, maintenant);
  const affecte = await tx.get<{ total: number }>('SELECT COALESCE(SUM(montant), 0) AS total FROM affectations WHERE paiement_id = ?', [paiementId]);
  const credit = montant - (affecte?.total ?? 0);

  // Une retenue sur la caution règle le loyer sans nouvelle entrée d'argent : la caution est déjà en trésorerie.
  if (options.tresorerie) {
    const categorie = await tx.get<{ id: number }>("SELECT id FROM categories_financieres WHERE code = 'loyer'");
    await tx.run(
      `INSERT INTO mouvements_financiers (date_operation, sens, montant, categorie_id, mode, description, origine_type, origine_id, statut, cree_le)
     VALUES (?, 'entree', ?, ?, ?, 'Paiement de loyer', 'paiement', ?, 'valide', ?)`,
      [date, montant, categorie!.id, p.mode, paiementId, maintenant]
    );
  }

  const situation = await situationLocataire(tx, p.locataireId);
  const recuNumero = await prochainNumero(tx, 'REC', Number(date.slice(0, 4)));
  await tx.run('INSERT INTO recus (numero, paiement_id, montant, solde_restant, cree_le) VALUES (?, ?, ?, ?, ?)', [
    recuNumero,
    paiementId,
    montant,
    situation.dette,
    maintenant,
  ]);
  return { paiementId, recuNumero, credit, dette: situation.dette };
}

/** Vérifie que le mois choisi reste à payer ; crée le prochain mois s'il n'est pas encore facturé. */
async function preparerMoisChoisi(tx: SqlDatabase, locataireId: number, choisi: MoisLoyer, montant: number, maintenant: string): Promise<void> {
  const { lignes } = await echeancierDuLocataire(tx, locataireId, maintenant.slice(0, 10), 1);
  const ligne = lignes.find((l) => l.annee === choisi.annee && l.mois === choisi.mois && l.regle < l.montant);
  if (!ligne) throw new ErreurMetier(tr`Ce mois est déjà payé ou ne peut pas encore être choisi.`);
  if (!ligne.futur) return;
  if (montant < ligne.montant) throw new ErreurMetier(tr`Pour un mois à venir, le montant doit couvrir le mois entier (${formatFCFA(ligne.montant)}).`);
  await creerMoisAVenir(tx, locataireId, ligne, maintenant);
}

/**
 * Annule un paiement (erreur de saisie) : il reste dans l'historique avec son motif, ne compte plus
 * dans les règlements ni dans la trésorerie. Son reçu garde son numéro.
 */
export async function annulerPaiement(
  db: SqlDatabase,
  paiementId: number,
  motif: string,
  maintenant = new Date().toISOString()
): Promise<void> {
  const raison = motif.trim();
  if (!raison) throw new ErreurMetier(tr`Indiquez le motif de l’annulation.`);
  await db.transaction(async (tx) => {
    const p = await tx.get<{ locataire_id: number; annule_le: string | null }>(
      'SELECT locataire_id, annule_le FROM paiements WHERE id = ?',
      [paiementId]
    );
    if (!p) throw new ErreurMetier(tr`Paiement introuvable.`);
    if (p.annule_le) throw new ErreurMetier(tr`Ce paiement est déjà annulé.`);
    await tx.run('UPDATE paiements SET annule_le = ?, motif_annulation = ? WHERE id = ?', [
      maintenant,
      raison,
      paiementId,
    ]);
    await tx.run(
      "UPDATE mouvements_financiers SET statut = 'annule', motif_annulation = ? WHERE origine_type = 'paiement' AND origine_id = ?",
      [raison, paiementId]
    );
    // Un mois à venir que ce paiement réglait n'est plus dû : il attend de nouveau son tour.
    const premier = await tx.get<{ ym: string | null }>(
      `SELECT MIN(printf('%04d-%02d', e.annee, e.mois)) AS ym FROM affectations a JOIN echeances e ON e.id = a.echeance_id
       WHERE a.paiement_id = ? AND printf('%04d-%02d', e.annee, e.mois) > ?`,
      [paiementId, maintenant.slice(0, 7)]
    );
    if (premier?.ym) await libererMoisAVenir(tx, p.locataire_id, premier.ym, maintenant);
    // Les crédits d'autres paiements peuvent couvrir ce que l'annulation a rouvert.
    await appliquerCredits(tx, p.locataire_id, maintenant);
    await creerMoisPayes(tx, p.locataire_id, maintenant);
  });
}

/** Facture de loyer d'une échéance (montant dû). Réutilise la facture existante si elle a déjà été émise. */
export async function emettreFactureLoyer(
  db: SqlDatabase,
  echeanceId: number,
  maintenant = new Date().toISOString()
): Promise<string> {
  return db.transaction(async (tx) => {
    const existante = await tx.get<{ numero: string }>(
      "SELECT numero FROM factures WHERE echeance_id = ? AND statut = 'emise'",
      [echeanceId]
    );
    if (existante) return existante.numero;
    const e = await tx.get<{ montant_du: number; annee: number; locataire_id: number }>(
      'SELECT e.montant_du, e.annee, c.locataire_id FROM echeances e JOIN contrats c ON c.id = e.contrat_id WHERE e.id = ?',
      [echeanceId]
    );
    if (!e) throw new ErreurMetier(tr`Échéance introuvable.`);
    const numero = await prochainNumero(tx, 'FAC', e.annee);
    await tx.run(
      "INSERT INTO factures (numero, type, locataire_id, echeance_id, montant, statut, cree_le) VALUES (?, 'loyer', ?, ?, ?, 'emise', ?)",
      [numero, e.locataire_id, echeanceId, e.montant_du, maintenant]
    );
    return numero;
  });
}

/** Annule une facture : elle reste dans l'historique et son numéro n'est jamais réattribué. */
export async function annulerFacture(db: SqlDatabase, numero: string, motif: string): Promise<void> {
  const raison = motif.trim();
  if (!raison) throw new ErreurMetier(tr`Indiquez le motif de l’annulation.`);
  const { changes } = await db.run(
    "UPDATE factures SET statut = 'annulee', motif_annulation = ? WHERE numero = ? AND statut = 'emise'",
    [raison, numero]
  );
  if (changes === 0) throw new ErreurMetier(tr`Facture introuvable ou déjà annulée.`);
}

/** Échéancier du locataire : échéances créées + 12 mois à venir (couverts ou non par son avance). */
export async function echeancierDuLocataire(
  db: SqlDatabase,
  locataireId: number,
  aujourdhui: string,
  moisFuturs = 12
): Promise<Echeancier> {
  const [echeances, situation, contrat] = await Promise.all([
    echeancesDuLocataire(db, locataireId, aujourdhui),
    situationLocataire(db, locataireId),
    db.get<{ date_debut: string; premier_mois: string | null; date_fin: string | null; jour_echeance: number; loyer: number; toilettes: number; charges_mensuelles: number }>(
      "SELECT date_debut, premier_mois, date_fin, jour_echeance, loyer, toilettes, charges_mensuelles FROM contrats WHERE locataire_id = ? AND statut = 'actif' AND type = 'bail'",
      [locataireId]
    ),
  ]);
  const triees = [...echeances].sort((a, b) => a.annee - b.annee || a.mois - b.mois);
  return echeancier({
    echeances: triees,
    credit: situation.credit,
    contrat: contrat ? { ...contrat, montant: contrat.loyer + contrat.toilettes + contrat.charges_mensuelles } : null,
    aujourdhui,
    moisFuturs: contrat ? moisFuturs : 0,
  });
}

export interface PrevisionMois {
  contrat_id: number;
  loyer: number;
  locataire_id: number;
  locataire_nom: string;
  locataire_telephone: string | null;
  logement_reference: string;
  date: string;
  montant: number;
  /** Part déjà couverte par l'avance du locataire. */
  regle: number;
  statut: 'avance' | 'partielle' | 'a_venir';
}

/**
 * Mois pas encore facturé (à venir) : pour chaque contrat actif, ce qui sera dû et la part déjà
 * payée d'avance. Permet de voir dès aujourd'hui qu'un locataire a déjà réglé un mois futur.
 */
export async function previsionsDuMois(
  db: SqlDatabase,
  annee: number,
  mois: number,
  aujourdhui: string
): Promise<PrevisionMois[]> {
  const contrats = await db.all<Pick<PrevisionMois, 'contrat_id' | 'loyer' | 'locataire_id' | 'locataire_nom' | 'locataire_telephone' | 'logement_reference'>>(
    `SELECT c.id AS contrat_id, c.loyer, c.locataire_id, t.nom_complet AS locataire_nom, t.telephone AS locataire_telephone, l.reference AS logement_reference
     FROM contrats c JOIN locataires t ON t.id = c.locataire_id JOIN logements l ON l.id = c.logement_id
     WHERE c.statut = 'actif' AND c.type = 'bail'
       AND NOT EXISTS (SELECT 1 FROM echeances e WHERE e.contrat_id = c.id AND e.annee = ? AND e.mois = ?)
     ORDER BY l.reference COLLATE NOCASE`,
    [annee, mois]
  );
  const ecart = (annee - Number(aujourdhui.slice(0, 4))) * 12 + (mois - Number(aujourdhui.slice(5, 7)));
  if (ecart <= 0) return [];
  const resultat: PrevisionMois[] = [];
  for (const c of contrats) {
    const e = await echeancierDuLocataire(db, c.locataire_id, aujourdhui, ecart + 1);
    const l = e.lignes.find((x) => x.futur && x.annee === annee && x.mois === mois);
    if (!l) continue;
    resultat.push({
      ...c,
      date: l.date,
      montant: l.montant,
      regle: l.regle,
      statut: l.statut === 'avance' ? 'avance' : l.regle > 0 ? 'partielle' : 'a_venir',
    });
  }
  return resultat;
}

/** Un mois à venir présenté comme une échéance ordinaire ; identifiant négatif : rien n'est encore en base. */
export const previsionEnEcheance = (p: PrevisionMois): EcheanceDetaillee => ({
  id: -p.contrat_id,
  contrat_id: p.contrat_id,
  annee: Number(p.date.slice(0, 4)),
  mois: Number(p.date.slice(5, 7)),
  loyer: p.loyer,
  toilettes: p.montant - p.loyer,
  montant_du: p.montant,
  paye: p.regle,
  reste: p.montant - p.regle,
  statut: p.statut === 'avance' ? 'payee' : p.statut === 'partielle' ? 'partielle' : 'en_attente',
  enRetard: false,
  date_echeance: p.date,
  locataire_id: p.locataire_id,
  locataire_nom: p.locataire_nom,
  locataire_telephone: p.locataire_telephone,
  logement_reference: p.logement_reference,
  facture_numero: null,
});

/** Charges mensuelles prévues au contrat, dans le même ordre que sur une échéance. */
export async function chargesDuContrat(db: SqlDatabase, contratId: number): Promise<LigneCharge[]> {
  const [c, frais] = await Promise.all([
    db.get<{ toilettes: number }>('SELECT toilettes FROM contrats WHERE id = ?', [contratId]),
    db.all<LigneCharge>('SELECT libelle, montant FROM charges_contrat WHERE contrat_id = ? AND montant > 0 ORDER BY ordre, id', [contratId]),
  ]);
  return [...(c && c.toilettes > 0 ? [{ libelle: 'Toilettes', montant: c.toilettes }] : []), ...frais];
}

export interface FactureEcheance {
  numero: string;
  statut: 'emise' | 'annulee';
  motif_annulation: string | null;
  cree_le: string;
}

/** Toutes les factures d'une échéance, annulées comprises (historique visible). */
export async function facturesDeLEcheance(db: SqlDatabase, echeanceId: number): Promise<FactureEcheance[]> {
  return db.all<FactureEcheance>(
    'SELECT numero, statut, motif_annulation, cree_le FROM factures WHERE echeance_id = ? ORDER BY id DESC',
    [echeanceId]
  );
}
