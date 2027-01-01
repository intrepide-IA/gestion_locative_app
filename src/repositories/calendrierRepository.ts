/**
 * Jour de paiement des loyers : changement pour un locataire ou pour tous, à tout moment, y compris pour les
 * échéances passées ou payées. Aucun paiement n'est modifié : l'argent reçu est réparti sur les nouveaux mois.
 */
import type { SqlDatabase } from '../db/types';
import { dateEcheance, premierMoisFacture, premiersLoyersPossibles } from '../domain/echeances';
import { ErreurMetier, exigerDate } from '../domain/erreurs';
import { tr } from '../i18n';
import { journaliser } from './correctionsRepository';
import { validerCalendrier, type Contrat } from './locataireRepository';
import { deplacerEcheances, echeancierDuLocataire, genererEcheancesDans } from './loyerRepository';
import { ecrireParametreNombre } from './parametresRepository';

export interface Calendrier {
  jour_echeance: number;
  /** Premier mois facturé (AAAA-MM). */
  premier_mois: string;
  /** Prix des jours avant le premier loyer ; 0 : offerts. */
  entree_montant: number;
}

export interface ProchainLoyer {
  date: string;
  montant: number;
  enRetard: boolean;
}

/** Date du premier loyer d'un contrat. */
export function premierLoyer(c: Pick<Contrat, 'date_debut' | 'premier_mois' | 'jour_echeance'>): string {
  const [annee, mois] = premierMoisFacture(c.date_debut, c.premier_mois).split('-').map(Number);
  return dateEcheance(annee, mois, c.jour_echeance, c.date_debut);
}

async function appliquer(tx: SqlDatabase, contratId: number, cal: Calendrier, aujourdhui: string, maintenant: string): Promise<number> {
  const c = await tx.get<Contrat>("SELECT * FROM contrats WHERE id = ? AND type = 'bail'", [contratId]);
  if (!c) throw new ErreurMetier(tr`Contrat introuvable.`);
  if (!Number.isInteger(cal.jour_echeance) || cal.jour_echeance < 1 || cal.jour_echeance > 28) throw new ErreurMetier(tr`Jour d’échéance entre 1 et 28.`);
  const { entree_montant } = validerCalendrier(c.date_debut, cal.jour_echeance, cal.premier_mois, cal.entree_montant);
  const ancien = { jour_echeance: c.jour_echeance, premier_mois: premierMoisFacture(c.date_debut, c.premier_mois), entree_montant: c.entree_montant };

  await tx.run('UPDATE contrats SET jour_echeance = ?, premier_mois = ?, entree_montant = ? WHERE id = ?', [
    cal.jour_echeance,
    cal.premier_mois,
    entree_montant,
    contratId,
  ]);
  const moisChanges = ancien.premier_mois !== cal.premier_mois || ancien.entree_montant !== entree_montant;
  if (moisChanges) {
    await tx.run('DELETE FROM affectations WHERE echeance_id IN (SELECT id FROM echeances WHERE contrat_id = ?)', [contratId]);
    // Mois d'avant le premier loyer, mois d'entrée et mois à venir : recréés ensuite s'ils sont dus ou payés.
    const aRetirer = await tx.all<{ id: number }>(
      `SELECT id FROM echeances WHERE contrat_id = ?
         AND (printf('%04d-%02d', annee, mois) < ? OR printf('%04d-%02d', annee, mois) = ? OR printf('%04d-%02d', annee, mois) > ?)`,
      [contratId, cal.premier_mois, c.date_debut.slice(0, 7), aujourdhui.slice(0, 7)]
    );
    for (const { id } of aRetirer) {
      await tx.run(
        "UPDATE factures SET echeance_id = NULL, statut = 'annulee', motif_annulation = COALESCE(motif_annulation, 'Jour de paiement modifié') WHERE echeance_id = ?",
        [id]
      );
      await tx.run('DELETE FROM echeance_charges WHERE echeance_id = ?', [id]);
      await tx.run('DELETE FROM echeances WHERE id = ?', [id]);
    }
  }
  await deplacerEcheances(tx, contratId);
  await genererEcheancesDans(tx, aujourdhui, maintenant, moisChanges ? [c.locataire_id] : []);
  const nom = await tx.get<{ nom_complet: string }>('SELECT nom_complet FROM locataires WHERE id = ?', [c.locataire_id]);
  if (moisChanges || ancien.jour_echeance !== cal.jour_echeance) {
    await journaliser(tx, 'contrat', contratId, 'correction', 'Jour de paiement modifié', { nom: nom?.nom_complet, avant: ancien, apres: { ...cal } }, maintenant);
  }
  return c.locataire_id;
}

/** Change le jour de paiement, le premier loyer et la période d'entrée d'un contrat. Renvoie le prochain loyer attendu. */
export async function reglerCalendrier(
  db: SqlDatabase,
  contratId: number,
  cal: Calendrier,
  aujourdhui: string,
  maintenant = new Date().toISOString()
): Promise<ProchainLoyer | null> {
  return db.transaction(async (tx) => {
    const locataireId = await appliquer(tx, contratId, cal, aujourdhui, maintenant);
    return (await echeancierDuLocataire(tx, locataireId, aujourdhui, 60)).prochain;
  });
}

class Simulation extends Error {
  constructor(readonly prochain: ProchainLoyer | null) {
    super('simulation');
  }
}

/** Prochain loyer attendu avec ces réglages : le calcul est fait pour de vrai, puis annulé. */
export async function simulerCalendrier(db: SqlDatabase, contratId: number, cal: Calendrier, aujourdhui: string): Promise<ProchainLoyer | null> {
  try {
    await db.transaction(async (tx) => {
      const locataireId = await appliquer(tx, contratId, cal, aujourdhui, new Date().toISOString());
      throw new Simulation((await echeancierDuLocataire(tx, locataireId, aujourdhui, 60)).prochain);
    });
  } catch (e) {
    if (e instanceof Simulation) return e.prochain;
    throw e;
  }
  return null;
}

/**
 * Un même jour de paiement pour tous les locataires de la maison (0 : chacun le sien, rien ne change).
 * Chaque locataire garde son premier mois et donc ses mois payés : seules les dates bougent.
 */
export async function reglerJourCommun(db: SqlDatabase, jour: number, aujourdhui: string, maintenant = new Date().toISOString()): Promise<void> {
  if (!Number.isInteger(jour) || jour < 0 || jour > 28) throw new ErreurMetier(tr`Jour d’échéance entre 1 et 28.`);
  await db.transaction(async (tx) => {
    await ecrireParametreNombre(tx, 'jour_commun', jour);
    if (!jour) return;
    const contrats = await tx.all<Contrat>("SELECT * FROM contrats WHERE statut = 'actif' AND type = 'bail'");
    for (const c of contrats) {
      const premier = premierMoisFacture(c.date_debut, c.premier_mois);
      const valable = `${premier}-${String(jour).padStart(2, '0')}` >= c.date_debut;
      const premier_mois = valable ? premier : premiersLoyersPossibles(c.date_debut, jour)[0].slice(0, 7);
      await appliquer(tx, c.id, { jour_echeance: jour, premier_mois, entree_montant: c.entree_montant }, aujourdhui, maintenant);
    }
  });
}

export interface LocataireCalendrier extends Calendrier {
  contrat_id: number;
  locataire_id: number;
  locataire_nom: string;
  logement_reference: string;
  prochain: ProchainLoyer | null;
}

/** Jour de paiement et prochain loyer de chaque locataire en place. */
export async function calendriers(db: SqlDatabase, aujourdhui: string): Promise<LocataireCalendrier[]> {
  const contrats = await db.all<Contrat & { locataire_nom: string; logement_reference: string }>(
    `SELECT c.*, t.nom_complet AS locataire_nom, l.reference AS logement_reference
     FROM contrats c JOIN locataires t ON t.id = c.locataire_id JOIN logements l ON l.id = c.logement_id
     WHERE c.statut = 'actif' AND c.type = 'bail' ORDER BY l.reference COLLATE NOCASE`
  );
  const resultat: LocataireCalendrier[] = [];
  for (const c of contrats) {
    resultat.push({
      contrat_id: c.id,
      locataire_id: c.locataire_id,
      locataire_nom: c.locataire_nom,
      logement_reference: c.logement_reference,
      jour_echeance: c.jour_echeance,
      premier_mois: premierMoisFacture(c.date_debut, c.premier_mois),
      entree_montant: c.entree_montant,
      prochain: (await echeancierDuLocataire(db, c.locataire_id, aujourdhui, 60)).prochain,
    });
  }
  return resultat;
}

/** Change la date d'une seule échéance, même payée ou passée. */
export async function modifierDateEcheance(db: SqlDatabase, echeanceId: number, date: string, maintenant = new Date().toISOString()): Promise<void> {
  const nouvelle = exigerDate(date, tr`Date d’échéance`);
  await db.transaction(async (tx) => {
    const e = await tx.get<{ contrat_id: number; date_echeance: string; nom: string }>(
      `SELECT e.contrat_id, e.date_echeance, t.nom_complet AS nom FROM echeances e JOIN contrats c ON c.id = e.contrat_id
       JOIN locataires t ON t.id = c.locataire_id WHERE e.id = ?`,
      [echeanceId]
    );
    if (!e) throw new ErreurMetier(tr`Échéance introuvable.`);
    if (e.date_echeance === nouvelle) return;
    await tx.run('UPDATE echeances SET date_echeance = ? WHERE id = ?', [nouvelle, echeanceId]);
    await journaliser(tx, 'contrat', e.contrat_id, 'correction', 'Date d’échéance modifiée', { nom: e.nom, avant: e.date_echeance, apres: nouvelle }, maintenant);
  });
}

/** Corrige la date d'un paiement déjà enregistré ; la trésorerie suit. Son reçu garde son numéro. */
export async function modifierDatePaiement(db: SqlDatabase, paiementId: number, date: string, maintenant = new Date().toISOString()): Promise<void> {
  const nouvelle = exigerDate(date, tr`Date du paiement`);
  await db.transaction(async (tx) => {
    const p = await tx.get<{ locataire_id: number; date_paiement: string; annule_le: string | null; nom: string }>(
      'SELECT p.locataire_id, p.date_paiement, p.annule_le, t.nom_complet AS nom FROM paiements p JOIN locataires t ON t.id = p.locataire_id WHERE p.id = ?',
      [paiementId]
    );
    if (!p) throw new ErreurMetier(tr`Paiement introuvable.`);
    if (p.annule_le) throw new ErreurMetier(tr`Ce paiement est déjà annulé.`);
    if (p.date_paiement === nouvelle) return;
    await tx.run('UPDATE paiements SET date_paiement = ? WHERE id = ?', [nouvelle, paiementId]);
    await tx.run("UPDATE mouvements_financiers SET date_operation = ? WHERE origine_type = 'paiement' AND origine_id = ?", [nouvelle, paiementId]);
    await journaliser(tx, 'paiement', paiementId, 'correction', 'Date de paiement modifiée', { nom: p.nom, avant: p.date_paiement, apres: nouvelle }, maintenant);
  });
}

export interface DatesContrat {
  echeances: { id: number; annee: number; mois: number; date_echeance: string }[];
  paiements: { id: number; montant: number; date_paiement: string }[];
}

/** Échéances et paiements d'un contrat, du plus récent au plus ancien, pour en corriger les dates. */
export async function datesDuContrat(db: SqlDatabase, contratId: number): Promise<DatesContrat> {
  return {
    echeances: await db.all('SELECT id, annee, mois, date_echeance FROM echeances WHERE contrat_id = ? ORDER BY annee DESC, mois DESC', [contratId]),
    paiements: await db.all(
      `SELECT id, montant, date_paiement FROM paiements
       WHERE annule_le IS NULL AND locataire_id = (SELECT locataire_id FROM contrats WHERE id = ?) ORDER BY date_paiement DESC, id DESC`,
      [contratId]
    ),
  };
}
