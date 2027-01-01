import type { SqlDatabase } from '../db/types';
import { ErreurMetier, exigerDate, exigerMontant, texteOuNull } from '../domain/erreurs';
import { prochainNumero } from './numerotation';
import { deplacerEcheances, enregistrerPaiementDans, libererMoisAVenir, LIBELLES_MODE, preparerPeriodeEntree, situationLocataire, type ModePaiement } from './loyerRepository';
import type { Langue } from '../i18n';
import { rattacherReservationAuContrat, repartirVersement } from './reservationRepository';
import { tr } from '../i18n';

export type StatutLocataire = 'actif' | 'contrat_termine' | 'parti';

export interface Locataire {
  id: number;
  nom_complet: string;
  telephone: string | null;
  piece_identite: string | null;
  notes: string | null;
  /** Langue de ses documents et de ses messages. */
  langue: Langue;
  statut: StatutLocataire;
  archive: 0 | 1;
  cree_le: string;
}

export interface Contrat {
  id: number;
  locataire_id: number;
  logement_id: number;
  date_debut: string;
  date_fin: string | null;
  date_sortie: string | null;
  loyer: number;
  toilettes: number;
  caution: number;
  caution_electricite: number;
  caution_eau: number;
  prix_kwh: number;
  releve_initial: number;
  jour_echeance: number;
  statut: 'actif' | 'termine';
  cree_le: string;
  caution_retenue_impayes: number;
  caution_retenue_reparations: number;
  motif_retenue: string | null;
  caution_rendue: number;
  caution_retenue_charges: number;
  motif_retenue_charges: string | null;
  /** « bail » : location ; « electricite » : client qui achète seulement l'électricité. */
  type: 'bail' | 'electricite';
  /** Total des frais fixes mensuels (poubelle, gardiennage…) : somme de `charges_contrat.montant`. */
  charges_mensuelles: number;
  /** Total des cautions prises sur ces frais. */
  caution_charges: number;
  /** Prix du m³ si l'eau est suivie au compteur (comme l'électricité), sinon null. */
  prix_m3: number | null;
  releve_initial_eau: number;
  /** Premier mois facturé (AAAA-MM) ; null : le mois après l'entrée. */
  premier_mois: string | null;
  /** Prix des jours entre l'entrée et le premier loyer ; 0 : offerts. */
  entree_montant: number;
}

/** Frais ajouté au loyer chaque mois, avec la caution éventuellement prise dessus à l'entrée. */
export interface ChargeSaisie {
  libelle: string;
  /** Montant mensuel (0 si seule une caution est prise). */
  montant: number;
  caution: number;
}

export interface ChargeContrat extends ChargeSaisie {
  id: number;
  contrat_id: number;
  ordre: number;
}

/** Frais proposés à la saisie : les plus courants chez les propriétaires. */
export const FRAIS_COURANTS = [
  'Poubelle',
  'Eau (forfait)',
  'Électricité (forfait)',
  'Vidange des toilettes',
  'Gardiennage',
  'Entretien des parties communes',
  'Éclairage des parties communes',
  'Internet',
  'Parking',
  'Ascenseur',
  'Groupe électrogène',
  'Jardinage',
  'Impôts et taxes',
  'Assurance',
] as const;

export const CHARGES_MAX = 20;

/** Fonds de garantie total d'un contrat : caution de loyer + électricité + eau + cautions des autres frais. */
export const cautionTotale = (c: Pick<Contrat, 'caution' | 'caution_electricite' | 'caution_eau'> & { caution_charges?: number }) =>
  c.caution + (c.caution_electricite ?? 0) + (c.caution_eau ?? 0) + (c.caution_charges ?? 0);

/** Montant dû chaque mois : loyer + toilettes + frais fixes. */
export const totalMensuel = (c: Pick<Contrat, 'loyer' | 'toilettes'> & { charges_mensuelles?: number }) =>
  c.loyer + c.toilettes + (c.charges_mensuelles ?? 0);

/** Locataire avec son contrat le plus récent (actif de préférence) et le logement associé. */
export interface LocataireAvecContrat extends Locataire {
  contrat_id: number | null;
  contrat_statut: 'actif' | 'termine' | null;
  logement_id: number | null;
  logement_reference: string | null;
  loyer: number | null;
  toilettes: number | null;
  date_debut: string | null;
  date_sortie: string | null;
  contrat_type: 'bail' | 'electricite';
}

export interface FicheLocataire {
  nom_complet: string;
  telephone?: string | null;
  piece_identite?: string | null;
  notes?: string | null;
  /** Absente : français à l'entrée, inchangée à la modification. */
  langue?: Langue;
}

export interface ConditionsContrat {
  date_debut: string;
  date_fin?: string | null;
  loyer: number;
  toilettes: number;
  /** Caution de loyer. */
  caution: number;
  /** Caution pour l'électricité (facultative). */
  caution_electricite?: number;
  /** Caution pour l'eau (facultative). */
  caution_eau?: number;
  prix_kwh: number;
  releve_initial: number;
  jour_echeance: number;
  /** Frais fixes mensuels en plus du loyer, avec leurs cautions. */
  charges?: ChargeSaisie[];
  /** Eau au compteur : prix du m³ (null ou absent : pas de suivi de l'eau au compteur). */
  prix_m3?: number | null;
  /** Index du compteur d'eau à l'entrée. */
  releve_initial_eau?: number;
  /** Premier mois facturé (AAAA-MM) ; absent : le mois après l'entrée. */
  premier_mois?: string | null;
  /** Prix des jours entre l'entrée et le premier loyer ; 0 ou absent : offerts. */
  entree_montant?: number;
}

/** Ce qui est versé le jour où l'on remet les clés, ou avant. */
export interface VersementEntree {
  date: string;
  mode: ModePaiement;
  reference?: string | null;
  /** Nombre de mois de loyer payés d'avance, en plus des cautions. */
  moisAvance?: number;
  /** Les jours avant le premier loyer sont payés en même temps (toujours vrai si des mois le sont). */
  periodePayee?: boolean;
}

export const MOIS_AVANCE_MAX = 36;

const SELECT_AVEC_CONTRAT = `
  SELECT t.*, c.id AS contrat_id, c.statut AS contrat_statut, c.logement_id, l.reference AS logement_reference,
         c.loyer, c.toilettes + COALESCE(c.charges_mensuelles, 0) AS toilettes, c.date_debut, c.date_sortie, COALESCE(c.type, 'bail') AS contrat_type
  FROM locataires t
  LEFT JOIN contrats c ON c.id = (
    SELECT id FROM contrats WHERE locataire_id = t.id ORDER BY statut = 'actif' DESC, date_debut DESC, id DESC LIMIT 1
  )
  LEFT JOIN logements l ON l.id = c.logement_id`;

function validerFiche(fiche: FicheLocataire) {
  const nom = fiche.nom_complet.trim();
  if (!nom) throw new ErreurMetier(tr`Le nom du locataire est obligatoire.`);
  return {
    nom_complet: nom,
    telephone: texteOuNull(fiche.telephone),
    piece_identite: texteOuNull(fiche.piece_identite),
    notes: texteOuNull(fiche.notes),
    langue: fiche.langue ?? null,
  };
}

function validerConditions(c: ConditionsContrat) {
  const date_debut = exigerDate(c.date_debut, tr`Date d’entrée`);
  const date_fin = c.date_fin ? exigerDate(c.date_fin, tr`Date de fin`) : null;
  if (date_fin && date_fin < date_debut) throw new ErreurMetier(tr`La date de fin précède la date d’entrée.`);
  if (!Number.isInteger(c.jour_echeance) || c.jour_echeance < 1 || c.jour_echeance > 28) {
    throw new ErreurMetier(tr`Le jour d’échéance doit être compris entre 1 et 28.`);
  }
  if (!Number.isFinite(c.releve_initial) || c.releve_initial < 0) {
    throw new ErreurMetier(tr`Relevé initial du compteur invalide.`);
  }
  const releveEau = c.releve_initial_eau ?? 0;
  if (!Number.isFinite(releveEau) || releveEau < 0) throw new ErreurMetier(tr`Index initial du compteur d’eau invalide.`);
  const charges = validerCharges(c.charges ?? []);
  return {
    charges,
    charges_mensuelles: charges.reduce((s, x) => s + x.montant, 0),
    caution_charges: charges.reduce((s, x) => s + x.caution, 0),
    prix_m3: c.prix_m3 === null || c.prix_m3 === undefined ? null : exigerMontant(c.prix_m3, tr`Prix du m³`, { strictementPositif: true }),
    releve_initial_eau: Math.round(releveEau * 10) / 10,
    date_debut,
    date_fin,
    loyer: exigerMontant(c.loyer, tr`Loyer`),
    toilettes: exigerMontant(c.toilettes, tr`Toilettes`),
    caution: exigerMontant(c.caution, tr`Caution`),
    caution_electricite: exigerMontant(c.caution_electricite ?? 0, tr`Caution électricité`),
    caution_eau: exigerMontant(c.caution_eau ?? 0, tr`Caution eau`),
    prix_kwh: exigerMontant(c.prix_kwh, tr`Prix du kWh`, { strictementPositif: true }),
    releve_initial: c.releve_initial,
    jour_echeance: c.jour_echeance,
  };
}

/** Premier mois facturé (AAAA-MM, null : le mois après l'entrée) et prix des jours qui le précèdent. */
export function validerCalendrier(dateDebut: string, jour: number, premierMois?: string | null, entreeMontant = 0): { premier_mois: string | null; entree_montant: number } {
  if (premierMois) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(premierMois)) throw new ErreurMetier(tr`Mois du premier loyer invalide.`);
    if (`${premierMois}-${String(jour).padStart(2, '0')}` < dateDebut) throw new ErreurMetier(tr`Le premier loyer ne peut pas être avant l’entrée.`);
  }
  return { premier_mois: premierMois ?? null, entree_montant: exigerMontant(entreeMontant, tr`Jours avant le premier loyer`) };
}

/** Frais d'un contrat : libellés non vides et distincts, montants entiers positifs ; lignes vides ignorées. */
export function validerCharges(charges: ChargeSaisie[]): ChargeSaisie[] {
  const resultat: ChargeSaisie[] = [];
  const vus = new Set<string>();
  for (const brut of charges) {
    const libelle = (brut.libelle ?? '').trim().replace(/\s+/g, ' ');
    if (!libelle && !brut.montant && !brut.caution) continue;
    if (!libelle) throw new ErreurMetier(tr`Donnez un nom à chaque frais (ex. Poubelle).`);
    if (libelle.length > 60) throw new ErreurMetier(tr`Nom de frais trop long : ${libelle.slice(0, 20)}…`);
    const cle = libelle.toLocaleLowerCase('fr');
    if (vus.has(cle) || cle === 'loyer' || cle === 'toilettes') throw new ErreurMetier(tr`Le frais « ${libelle} » est déjà indiqué.`);
    vus.add(cle);
    const montant = exigerMontant(brut.montant, tr`Montant de « ${libelle} »`);
    const caution = exigerMontant(brut.caution, tr`Caution de « ${libelle} »`);
    if (!montant && !caution) throw new ErreurMetier(tr`Indiquez le montant mensuel ou la caution de « ${libelle} ».`);
    resultat.push({ libelle, montant, caution });
  }
  if (resultat.length > CHARGES_MAX) throw new ErreurMetier(tr`${CHARGES_MAX} frais au plus par contrat.`);
  return resultat;
}

/** Remplace les frais du contrat et met à jour leurs totaux (dans une transaction ouverte). */
async function enregistrerCharges(tx: SqlDatabase, contratId: number, charges: ChargeSaisie[], maintenant: string): Promise<void> {
  await tx.run('DELETE FROM charges_contrat WHERE contrat_id = ?', [contratId]);
  for (const [ordre, ch] of charges.entries()) {
    await tx.run('INSERT INTO charges_contrat (contrat_id, libelle, montant, caution, ordre, cree_le) VALUES (?, ?, ?, ?, ?, ?)', [
      contratId,
      ch.libelle,
      ch.montant,
      ch.caution,
      ordre,
      maintenant,
    ]);
  }
  await tx.run('UPDATE contrats SET charges_mensuelles = ?, caution_charges = ? WHERE id = ?', [
    charges.reduce((s, x) => s + x.montant, 0),
    charges.reduce((s, x) => s + x.caution, 0),
    contratId,
  ]);
}

export async function chargesDuContrat(db: SqlDatabase, contratId: number): Promise<ChargeContrat[]> {
  return db.all<ChargeContrat>(
    'SELECT id, contrat_id, libelle, montant, caution, ordre FROM charges_contrat WHERE contrat_id = ? ORDER BY ordre, id',
    [contratId]
  );
}

/** Locataires non archivés : actifs d'abord, puis par nom. */
export async function listerLocataires(db: SqlDatabase): Promise<LocataireAvecContrat[]> {
  return db.all<LocataireAvecContrat>(
    // Les clients « électricité seule » sont gérés dans l'écran Électricité, pas parmi les locataires.
    `${SELECT_AVEC_CONTRAT} WHERE t.archive = 0 AND COALESCE(c.type, 'bail') = 'bail' ORDER BY t.statut = 'actif' DESC, t.nom_complet COLLATE NOCASE`
  );
}

export async function getLocataire(db: SqlDatabase, id: number): Promise<LocataireAvecContrat | null> {
  return db.get<LocataireAvecContrat>(`${SELECT_AVEC_CONTRAT} WHERE t.id = ?`, [id]);
}

export async function contratsDuLocataire(db: SqlDatabase, locataireId: number): Promise<(Contrat & { logement_reference: string })[]> {
  return db.all(
    `SELECT c.*, l.reference AS logement_reference FROM contrats c JOIN logements l ON l.id = c.logement_id
     WHERE c.locataire_id = ? ORDER BY c.date_debut DESC, c.id DESC`,
    [locataireId]
  );
}

export async function getContratActif(db: SqlDatabase, locataireId: number): Promise<Contrat | null> {
  return db.get<Contrat>("SELECT * FROM contrats WHERE locataire_id = ? AND statut = 'actif'", [locataireId]);
}

/**
 * Entrée d'un locataire : fiche + contrat sur un logement libre, en une seule transaction.
 * Échoue sans rien écrire si le logement est occupé, archivé ou introuvable, ou réservé par une autre personne.
 *
 * Avec `reservationId` : la personne avait réservé. Son versement devient les cautions du contrat (il reste
 * à sa date d'origine en trésorerie) ; ce qui dépasse les cautions est enregistré en paiement, gardé en
 * avance sur les loyers (avec son reçu). Si les cautions dépassent le versement, le complément est compté
 * avec le versement.
 */
export async function entrerLocataire(
  db: SqlDatabase,
  fiche: FicheLocataire,
  logementId: number,
  conditions: ConditionsContrat,
  maintenant: () => string = () => new Date().toISOString(),
  options: { reservationId?: number | null; versement?: VersementEntree } = {}
): Promise<{ locataireId: number; contratId: number; avanceRecuNumero: string | null }> {
  const f = validerFiche(fiche);
  const c = validerConditions(conditions);
  const calendrier = validerCalendrier(c.date_debut, c.jour_echeance, conditions.premier_mois, conditions.entree_montant);
  const v = options.versement;
  const moisAvance = v?.moisAvance ?? 0;
  if (v) {
    exigerDate(v.date, tr`Date du versement`);
    if (!(v.mode in LIBELLES_MODE)) throw new ErreurMetier(tr`Mode de paiement inconnu.`);
    if (!Number.isInteger(moisAvance) || moisAvance < 0 || moisAvance > MOIS_AVANCE_MAX) {
      throw new ErreurMetier(tr`Le nombre de mois payés d’avance doit être compris entre 0 et ${MOIS_AVANCE_MAX}.`);
    }
  }
  return db.transaction(async (tx) => {
    const logement = await tx.get<{ archive: number; usage: string }>('SELECT archive, usage FROM logements WHERE id = ?', [logementId]);
    if (!logement || logement.usage !== 'location') throw new ErreurMetier(tr`Logement introuvable.`);
    if (logement.archive) throw new ErreurMetier(tr`Ce logement est archivé.`);
    const occupe = await tx.get<{ n: number }>(
      "SELECT count(*) AS n FROM contrats WHERE logement_id = ? AND statut = 'actif'",
      [logementId]
    );
    if ((occupe?.n ?? 0) > 0) throw new ErreurMetier(tr`Ce logement est déjà occupé.`);
    const reserve = await tx.get<{ id: number; nom_complet: string }>(
      "SELECT id, nom_complet FROM reservations WHERE logement_id = ? AND statut = 'en_attente'",
      [logementId]
    );
    if (reserve && reserve.id !== options.reservationId) {
      throw new ErreurMetier(tr`Ce logement est réservé par ${reserve.nom_complet} : faites entrer cette personne depuis sa réservation, ou annulez la réservation.`);
    }
    if (options.reservationId && !reserve) throw new ErreurMetier(tr`Cette réservation n’est plus en attente sur ce logement.`);

    const now = maintenant();
    const { lastInsertRowId: locataireId } = await tx.run(
      "INSERT INTO locataires (nom_complet, telephone, piece_identite, notes, langue, statut, cree_le) VALUES (?, ?, ?, ?, ?, 'actif', ?)",
      [f.nom_complet, f.telephone, f.piece_identite, f.notes, f.langue ?? 'fr', now]
    );
    const { lastInsertRowId: contratId } = await tx.run(
      `INSERT INTO contrats (locataire_id, logement_id, date_debut, date_fin, loyer, toilettes, caution, caution_electricite, caution_eau,
         prix_kwh, releve_initial, jour_echeance, prix_m3, releve_initial_eau, premier_mois, entree_montant, statut, cree_le)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'actif', ?)`,
      [
        locataireId,
        logementId,
        c.date_debut,
        c.date_fin,
        c.loyer,
        c.toilettes,
        c.caution,
        c.caution_electricite,
        c.caution_eau,
        c.prix_kwh,
        c.releve_initial,
        c.jour_echeance,
        c.prix_m3,
        c.releve_initial_eau,
        calendrier.premier_mois,
        calendrier.entree_montant,
        now,
      ]
    );
    await enregistrerCharges(tx, contratId, c.charges, now);
    await preparerPeriodeEntree(tx, contratId, now);
    const reservation = options.reservationId ? await rattacherReservationAuContrat(tx, options.reservationId, logementId, contratId, now) : null;
    // Les cautions reçues entrent en trésorerie, distinguées des loyers (catégorie « Cautions reçues »).
    await enregistrerCautionEnTresorerie(tx, contratId, logementId, f.nom_complet, c, reservation?.date_versement ?? v?.date ?? c.date_debut, now, v?.mode);
    if (v) {
      await tx.run('UPDATE contrats SET entree_versee_le = ?, entree_mode = ?, entree_reference = ? WHERE id = ?', [v.date, v.mode, texteOuNull(v.reference), contratId]);
    }
    let avanceRecuNumero: string | null = null;
    let dejaAvance = 0;
    if (reservation) {
      const { avance } = repartirVersement(reservation.montant, cautionTotale(c));
      if (avance > 0) {
        const r = await enregistrerPaiementDans(
          tx,
          {
            locataireId,
            montant: avance,
            mode: reservation.mode,
            datePaiement: reservation.date_versement,
            reference: reservation.reference,
            note: `Avance versée à la réservation ${reservation.numero}`,
          },
          reservation.date_versement,
          avance,
          now,
          { tresorerie: true }
        );
        avanceRecuNumero = r.recuNumero;
        dejaAvance = avance;
        await tx.run('UPDATE paiements SET entree_contrat_id = ? WHERE id = ?', [contratId, r.paiementId]);
      }
    }
    // Le surplus de la réservation compte déjà dans les mois demandés.
    const mensuel = totalMensuel({ ...c, charges_mensuelles: (c.charges ?? []).reduce((s, x) => s + x.montant, 0) });
    const periode = v?.periodePayee || moisAvance > 0 ? calendrier.entree_montant : 0;
    const complement = v ? moisAvance * mensuel + periode - dejaAvance : 0;
    if (v && complement > 0) {
      const r = await enregistrerPaiementDans(
        tx,
        { locataireId, montant: complement, mode: v.mode, datePaiement: v.date, reference: v.reference, note: 'Loyers payés d’avance à l’entrée' },
        v.date,
        complement,
        now,
        { tresorerie: true }
      );
      avanceRecuNumero = r.recuNumero;
      await tx.run('UPDATE paiements SET entree_contrat_id = ? WHERE id = ?', [contratId, r.paiementId]);
    }
    return { locataireId, contratId, avanceRecuNumero };
  });
}

export async function modifierFicheLocataire(db: SqlDatabase, id: number, fiche: FicheLocataire): Promise<void> {
  const f = validerFiche(fiche);
  const { changes } = await db.run(
    'UPDATE locataires SET nom_complet = ?, telephone = ?, piece_identite = ?, notes = ?, langue = COALESCE(?, langue) WHERE id = ?',
    [f.nom_complet, f.telephone, f.piece_identite, f.notes, f.langue, id]
  );
  if (changes === 0) throw new ErreurMetier(tr`Locataire introuvable.`);
}

/**
 * Modifie les conditions d'un contrat actif. Les échéances déjà créées gardent leur montant
 * (elles sont figées à leur création) : seules les suivantes utiliseront le nouveau loyer.
 */
export async function modifierConditionsContrat(
  db: SqlDatabase,
  contratId: number,
  conditions: Omit<ConditionsContrat, 'date_debut' | 'releve_initial'>,
  maintenant = new Date().toISOString()
): Promise<void> {
  await db.transaction(async (tx) => {
    const contrat = await tx.get<Contrat>('SELECT * FROM contrats WHERE id = ?', [contratId]);
    if (!contrat) throw new ErreurMetier(tr`Contrat introuvable.`);
    if (contrat.statut !== 'actif') throw new ErreurMetier(tr`Ce contrat est terminé.`);
    validerCalendrier(contrat.date_debut, conditions.jour_echeance, contrat.premier_mois);
    // Frais et index d'eau non fournis : on garde ceux du contrat.
    const charges = conditions.charges ?? (await chargesDuContrat(tx, contratId));
    const c = validerConditions({
      ...conditions,
      charges,
      prix_m3: conditions.prix_m3 === undefined ? contrat.prix_m3 : conditions.prix_m3,
      releve_initial_eau: conditions.releve_initial_eau ?? contrat.releve_initial_eau,
      date_debut: contrat.date_debut,
      releve_initial: contrat.releve_initial,
    });
    // L'index d'eau de départ ne change plus une fois des relevés ou des ventes d'eau enregistrés.
    if (c.releve_initial_eau !== contrat.releve_initial_eau) {
      const usage = await tx.get<{ n: number }>(
        "SELECT (SELECT count(*) FROM releves WHERE contrat_id = ? AND compteur = 'eau') + (SELECT count(*) FROM achats_electricite WHERE contrat_id = ? AND compteur = 'eau') AS n",
        [contratId, contratId]
      );
      if ((usage?.n ?? 0) > 0) throw new ErreurMetier(tr`L’index de départ du compteur d’eau ne peut plus changer : des relevés ou des ventes existent.`);
    }
    if (c.prix_m3 === null && contrat.prix_m3 !== null) {
      const ventes = await tx.get<{ n: number }>(
        "SELECT count(*) AS n FROM achats_electricite WHERE contrat_id = ? AND compteur = 'eau' AND annule_le IS NULL",
        [contratId]
      );
      if ((ventes?.n ?? 0) > 0) throw new ErreurMetier(tr`Des ventes d’eau existent : gardez un prix du m³ (vous pouvez le modifier).`);
    }
    await tx.run(
      `UPDATE contrats SET date_fin = ?, loyer = ?, toilettes = ?, caution = ?, caution_electricite = ?, caution_eau = ?, prix_kwh = ?,
         jour_echeance = ?, prix_m3 = ?, releve_initial_eau = ? WHERE id = ?`,
      [c.date_fin, c.loyer, c.toilettes, c.caution, c.caution_electricite, c.caution_eau, c.prix_kwh, c.jour_echeance, c.prix_m3, c.releve_initial_eau, contratId]
    );
    await deplacerEcheances(tx, contratId);
    await enregistrerCharges(tx, contratId, c.charges, maintenant);
    // La trésorerie suit la caution réellement reçue.
    const nom = await tx.get<{ nom_complet: string }>('SELECT nom_complet FROM locataires WHERE id = ?', [contrat.locataire_id]);
    await enregistrerCautionEnTresorerie(tx, contratId, contrat.logement_id, nom?.nom_complet ?? '', c, contrat.date_debut, maintenant);
  });
}

type MontantsCaution = { caution: number; caution_electricite: number; caution_eau: number; caution_charges?: number; charges?: ChargeSaisie[] };

function libelleCaution(nom: string, c: MontantsCaution): string {
  const parts = [
    c.caution ? `loyer ${c.caution}` : '',
    c.caution_electricite ? `électricité ${c.caution_electricite}` : '',
    c.caution_eau ? `eau ${c.caution_eau}` : '',
    ...(c.charges ?? []).filter((x) => x.caution > 0).map((x) => `${x.libelle.toLocaleLowerCase('fr')} ${x.caution}`),
  ].filter(Boolean);
  return parts.length > 1 ? `Caution de ${nom} (${parts.join(', ')} FCFA)` : `Caution de ${nom}`;
}

/** Une seule entrée « Cautions reçues » par contrat, au total des cautions ; créée, ajustée ou annulée. */
async function enregistrerCautionEnTresorerie(
  tx: SqlDatabase,
  contratId: number,
  logementId: number,
  nom: string,
  c: MontantsCaution,
  date: string,
  maintenant: string,
  mode: ModePaiement | null = null
): Promise<void> {
  const total = cautionTotale(c);
  const existant = await tx.get<{ id: number }>("SELECT id FROM mouvements_financiers WHERE origine_type = 'caution' AND origine_id = ?", [contratId]);
  if (existant) {
    await tx.run(
      "UPDATE mouvements_financiers SET montant = ?, description = ?, statut = CASE WHEN ? > 0 THEN 'valide' ELSE 'annule' END WHERE id = ?",
      [Math.max(total, 1), libelleCaution(nom, c), total, existant.id]
    );
    return;
  }
  if (total <= 0) return;
  const categorie = await tx.get<{ id: number }>("SELECT id FROM categories_financieres WHERE code = 'caution'");
  await tx.run(
    `INSERT INTO mouvements_financiers (date_operation, sens, montant, categorie_id, mode, description, logement_id, origine_type, origine_id, statut, cree_le)
     VALUES (?, 'entree', ?, ?, ?, ?, ?, 'caution', ?, 'valide', ?)`,
    [date, total, categorie!.id, mode, libelleCaution(nom, c), logementId, contratId, maintenant]
  );
}

/** Numéro du reçu d'entrée : attribué à la première demande, puis conservé. */
export async function emettreRecuEntree(db: SqlDatabase, contratId: number): Promise<string> {
  return db.transaction(async (tx) => {
    const c = await tx.get<{ recu_entree: string | null; date: string; total: number }>(
      `SELECT recu_entree, COALESCE(entree_versee_le, date_debut) AS date,
              caution + caution_electricite + caution_eau
              + COALESCE((SELECT SUM(caution) FROM charges_contrat WHERE contrat_id = contrats.id), 0)
              + COALESCE((SELECT SUM(montant) FROM paiements WHERE entree_contrat_id = contrats.id AND annule_le IS NULL), 0) AS total
       FROM contrats WHERE id = ? AND type = 'bail'`,
      [contratId]
    );
    if (!c) throw new ErreurMetier(tr`Contrat introuvable.`);
    if (c.recu_entree) return c.recu_entree;
    if (c.total <= 0) throw new ErreurMetier(tr`Aucune caution ni avance enregistrée à l’entrée de ce locataire.`);
    const numero = await prochainNumero(tx, 'REC', Number(c.date.slice(0, 4)));
    await tx.run('UPDATE contrats SET recu_entree = ? WHERE id = ?', [numero, contratId]);
    return numero;
  });
}

/** Décompte de la caution au départ : retenues (impayés, charges, réparations) et somme rendue. */
export interface SoldeCaution {
  /** Part de la caution qui règle les loyers impayés (sans nouvelle entrée en trésorerie). */
  retenueImpayes?: number;
  /** Part gardée pour les charges impayées : électricité consommée sans crédit, eau… */
  retenueCharges?: number;
  motifCharges?: string | null;
  /** Part gardée pour réparer les dégradations. */
  retenueReparations?: number;
  motifReparations?: string | null;
  /** Part rendue au locataire (sortie de trésorerie). */
  cautionRendue?: number;
}

/** Proposition de décompte : loyers impayés, puis charges (électricité, eau), puis réparations ; le reste est rendu. */
export function proposerSoldeCaution(caution: number, dette: number, reparations: number, charges = 0) {
  const retenueImpayes = Math.min(caution, Math.max(0, dette));
  const retenueCharges = Math.min(caution - retenueImpayes, Math.max(0, charges));
  const retenueReparations = Math.min(caution - retenueImpayes - retenueCharges, Math.max(0, reparations));
  const cautionRendue = caution - retenueImpayes - retenueCharges - retenueReparations;
  const resteDu = Math.max(0, dette - retenueImpayes) + Math.max(0, charges - retenueCharges) + Math.max(0, reparations - retenueReparations);
  return { retenueImpayes, retenueCharges, retenueReparations, cautionRendue, resteDu };
}

/**
 * Départ du locataire : le contrat est terminé à la date de sortie, le logement redevient libre.
 * La caution n'est jamais comptée comme un loyer : au départ, on en retient les impayés et les
 * réparations, on rend le reste. Rien n'est supprimé : l'historique est conservé.
 */
export async function terminerContrat(
  db: SqlDatabase,
  contratId: number,
  dateSortie: string,
  /** Décompte de la caution (ou, par compatibilité, la seule somme rendue). */
  solde: SoldeCaution | number = 0,
  maintenant = new Date().toISOString()
): Promise<void> {
  const sortie = exigerDate(dateSortie, tr`Date de sortie`);
  const d: SoldeCaution = typeof solde === 'number' ? { cautionRendue: solde } : solde;
  const retenueImpayes = exigerMontant(d.retenueImpayes ?? 0, tr`Retenue pour impayés`);
  const retenueReparations = exigerMontant(d.retenueReparations ?? 0, tr`Retenue pour réparations`);
  const retenueCharges = exigerMontant(d.retenueCharges ?? 0, tr`Retenue pour charges`);
  if (retenueCharges > 0 && !texteOuNull(d.motifCharges)) throw new ErreurMetier(tr`Précisez les charges retenues sur la caution (électricité, eau…).`);
  const cautionRestituee = exigerMontant(d.cautionRendue ?? 0, tr`Caution restituée`);
  if (retenueReparations > 0 && !texteOuNull(d.motifReparations)) throw new ErreurMetier(tr`Précisez les réparations retenues sur la caution.`);
  await db.transaction(async (tx) => {
    const contrat = await tx.get<Contrat>('SELECT * FROM contrats WHERE id = ?', [contratId]);
    if (!contrat) throw new ErreurMetier(tr`Contrat introuvable.`);
    if (contrat.statut !== 'actif') throw new ErreurMetier(tr`Ce contrat est déjà terminé.`);
    if (sortie < contrat.date_debut) throw new ErreurMetier(tr`La date de sortie précède la date d’entrée.`);
    const fonds = cautionTotale(contrat);
    if (retenueImpayes + retenueCharges + retenueReparations + cautionRestituee > fonds) {
      throw new ErreurMetier(tr`Retenues et somme rendue dépassent les cautions reçues (${fonds} FCFA).`);
    }
    if (retenueImpayes > 0) {
      const dette = await situationLocataire(tx, contrat.locataire_id);
      if (retenueImpayes > dette.dette) throw new ErreurMetier(tr`La retenue pour impayés dépasse ce que le locataire doit.`);
      await enregistrerPaiementDans(
        tx,
        { locataireId: contrat.locataire_id, montant: retenueImpayes, mode: 'autre', datePaiement: sortie, note: 'Retenue sur la caution' },
        sortie,
        retenueImpayes,
        maintenant,
        { tresorerie: false }
      );
    }
    await tx.run(
      `UPDATE contrats SET statut = 'termine', date_sortie = ?, caution_retenue_impayes = ?, caution_retenue_reparations = ?,
         motif_retenue = ?, caution_rendue = ?, caution_retenue_charges = ?, motif_retenue_charges = ? WHERE id = ?`,
      [
        sortie,
        retenueImpayes,
        retenueReparations,
        texteOuNull(d.motifReparations),
        cautionRestituee,
        retenueCharges,
        texteOuNull(d.motifCharges),
        contratId,
      ]
    );
    // Les mois payés après la sortie ne sont plus dus : leur argent redevient une avance, visible sur la fiche.
    const [a, m] = sortie.split('-').map(Number);
    await libererMoisAVenir(tx, contrat.locataire_id, m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`, maintenant);
    await tx.run("UPDATE locataires SET statut = 'parti' WHERE id = ?", [contrat.locataire_id]);
    if (cautionRestituee > 0) {
      const categorie = await tx.get<{ id: number }>("SELECT id FROM categories_financieres WHERE code = 'restitution_caution'");
      const reference = await prochainNumero(tx, 'DEP', Number(sortie.slice(0, 4)));
      await tx.run(
        `INSERT INTO mouvements_financiers (reference, date_operation, sens, montant, categorie_id, description, logement_id, statut, cree_le)
         VALUES (?, ?, 'sortie', ?, ?, 'Restitution de caution', ?, 'valide', ?)`,
        [reference, sortie, cautionRestituee, categorie!.id, contrat.logement_id, maintenant]
      );
    }
  });
}

/**
 * Retire un locataire de la liste. Une fiche sans contrat est supprimée ; une fiche avec historique
 * est seulement archivée. Refusé tant qu'un contrat est actif.
 */
export async function retirerLocataire(db: SqlDatabase, id: number): Promise<'supprime' | 'archive'> {
  return db.transaction(async (tx) => {
    const actif = await tx.get<{ n: number }>(
      "SELECT count(*) AS n FROM contrats WHERE locataire_id = ? AND statut = 'actif'",
      [id]
    );
    if ((actif?.n ?? 0) > 0) throw new ErreurMetier(tr`Ce locataire a un contrat en cours : enregistrez d’abord son départ.`);
    const contrats = await tx.get<{ n: number }>('SELECT count(*) AS n FROM contrats WHERE locataire_id = ?', [id]);
    if ((contrats?.n ?? 0) === 0) {
      await tx.run('DELETE FROM locataires WHERE id = ?', [id]);
      return 'supprime';
    }
    await tx.run('UPDATE locataires SET archive = 1 WHERE id = ?', [id]);
    return 'archive';
  });
}
