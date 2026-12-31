/**
 * Compteurs prépayés (électricité en kWh, eau en m³) : ventes, relevés et stock par contrat.
 * Le stock n'est pas stocké : stock = quantité achetée (non annulée) − consommation relevée.
 * Les deux compteurs partagent les mêmes tables (`achats_electricite.compteur`, `releves.compteur`).
 */
import type { SqlDatabase } from '../db/types';
import { COMPTEURS, estCompteur, type Compteur } from '../domain/compteurs';
import { arrondiKwh, calculerAchat, estimerEpuisement, etatStock, type EtatStock } from '../domain/electricite';
import { ErreurMetier, exigerDate, exigerMontant, texteOuNull } from '../domain/erreurs';
import { terminerContrat } from './locataireRepository';
import { LIBELLES_MODE, type ModePaiement } from './loyerRepository';
import { prochainNumero } from './numerotation';
import { lireParametreNombre } from './parametresRepository';
import { tr } from '../i18n';

export interface SituationElectricite {
  compteur: Compteur;
  contrat_id: number;
  locataire_id: number;
  locataire_nom: string;
  locataire_telephone: string | null;
  logement_reference: string;
  /** « bail » : locataire ; « electricite » : client qui achète seulement l'électricité. */
  type_contrat: 'bail' | 'electricite';
  /** Prix de l'unité du compteur : kWh pour l'électricité, m³ pour l'eau. */
  prix_kwh: number;
  releve_initial: number;
  achetes: number;
  consommes: number;
  stock: number;
  dernier_index: number;
  dernier_releve_le: string | null;
  date_debut: string;
  etat: EtatStock;
  /** Index auquel le crédit payé est épuisé : il faut couper le compteur. */
  index_coupure: number;
  kwh_par_jour: number | null;
  /** Date estimée d'épuisement (AAAA-MM-JJ), d'après la consommation moyenne. */
  epuisement_estime: string | null;
}

export interface Achat {
  id: number;
  cree_le: string;
  index_achat: number | null;
  index_coupure: number | null;
  date_achat: string;
  montant_recu: number;
  prix_kwh: number;
  kwh: number;
  montant_facture: number;
  ecart_arrondi: number;
  mode: ModePaiement;
  annule_le: string | null;
  motif_annulation: string | null;
  facture_numero: string | null;
}

export interface Releve {
  id: number;
  date_releve: string;
  ancien_index: number;
  nouvel_index: number;
  consommation: number;
  motif_correction: string | null;
  /** 1 si une photo du compteur accompagne le relevé (chargée à part : photoDuReleve). */
  a_photo: 0 | 1;
}

/** Requête de situation d'un compteur. `compteur` vient d'une liste fermée : il n'est jamais saisi. */
function selectSituation(compteur: Compteur): string {
  if (!estCompteur(compteur)) throw new ErreurMetier(tr`Compteur inconnu.`);
  const eau = compteur === 'eau';
  return `
  SELECT '${compteur}' AS compteur, c.id AS contrat_id, c.locataire_id, t.nom_complet AS locataire_nom, t.telephone AS locataire_telephone,
         l.reference AS logement_reference, c.type AS type_contrat,
         ${eau ? 'c.prix_m3' : 'c.prix_kwh'} AS prix_kwh, ${eau ? 'c.releve_initial_eau' : 'c.releve_initial'} AS releve_initial, c.date_debut,
         COALESCE((SELECT SUM(kwh) FROM achats_electricite WHERE contrat_id = c.id AND compteur = '${compteur}' AND annule_le IS NULL), 0) AS achetes,
         COALESCE((SELECT SUM(consommation) FROM releves WHERE contrat_id = c.id AND compteur = '${compteur}'), 0) AS consommes,
         COALESCE((SELECT nouvel_index FROM releves WHERE contrat_id = c.id AND compteur = '${compteur}'
                   ORDER BY date_releve DESC, id DESC LIMIT 1), ${eau ? 'c.releve_initial_eau' : 'c.releve_initial'}) AS dernier_index,
         (SELECT date_releve FROM releves WHERE contrat_id = c.id AND compteur = '${compteur}'
            ORDER BY date_releve DESC, id DESC LIMIT 1) AS dernier_releve_le
  FROM contrats c JOIN locataires t ON t.id = c.locataire_id JOIN logements l ON l.id = c.logement_id
  WHERE ${eau ? 'c.prix_m3 IS NOT NULL' : '1 = 1'}`;
}

type Ligne = Omit<SituationElectricite, 'stock' | 'etat' | 'index_coupure' | 'kwh_par_jour' | 'epuisement_estime'>;

const completer = (seuil: number) => (l: Ligne): SituationElectricite => {
  const achetes = arrondiKwh(l.achetes);
  const consommes = arrondiKwh(l.consommes);
  const stock = arrondiKwh(achetes - consommes);
  const estimation = estimerEpuisement({ stock, consommes, dateDebut: l.date_debut, dernierReleve: l.dernier_releve_le });
  return {
    ...l,
    achetes,
    consommes,
    stock,
    etat: etatStock(stock, seuil),
    index_coupure: arrondiKwh(l.dernier_index + stock),
    kwh_par_jour: estimation.kwhParJour === null ? null : Math.round(estimation.kwhParJour * 100) / 100,
    epuisement_estime: estimation.epuisement,
  };
};

/** Situation des compteurs (électricité par défaut, ou eau) des contrats actifs, les plus urgents d'abord. */
export async function listerSituationsElectricite(db: SqlDatabase, compteur: Compteur = 'electricite'): Promise<SituationElectricite[]> {
  const seuil = await lireParametreNombre(db, COMPTEURS[compteur].parametres.seuil);
  const lignes = await db.all<Ligne>(`${selectSituation(compteur)} AND c.statut = 'actif' ORDER BY l.reference COLLATE NOCASE`);
  const ordre: Record<EtatStock, number> = { deficit: 0, epuise: 1, bas: 2, ok: 3 };
  return lignes.map(completer(seuil)).sort((a, b) => ordre[a.etat] - ordre[b.etat]);
}

/** Situation d'un compteur du contrat ; null si le contrat n'existe pas (ou n'a pas de compteur d'eau). */
export async function situationElectricite(db: SqlDatabase, contratId: number, compteur: Compteur = 'electricite'): Promise<SituationElectricite | null> {
  const seuil = await lireParametreNombre(db, COMPTEURS[compteur].parametres.seuil);
  const ligne = await db.get<Ligne>(`${selectSituation(compteur)} AND c.id = ?`, [contratId]);
  return ligne ? completer(seuil)(ligne) : null;
}

export async function achatsDuContrat(db: SqlDatabase, contratId: number, compteur: Compteur = 'electricite'): Promise<Achat[]> {
  return db.all<Achat>(
    `SELECT a.*, (SELECT numero FROM factures f WHERE f.achat_electricite_id = a.id ORDER BY f.id DESC LIMIT 1) AS facture_numero
     FROM achats_electricite a WHERE a.contrat_id = ? AND a.compteur = ? ORDER BY a.date_achat DESC, a.id DESC`,
    [contratId, compteur]
  );
}

export async function relevesDuContrat(db: SqlDatabase, contratId: number, compteur: Compteur = 'electricite'): Promise<Releve[]> {
  return db.all<Releve>(
    `SELECT id, date_releve, ancien_index, nouvel_index, consommation, motif_correction, (photo IS NOT NULL) AS a_photo
     FROM releves WHERE contrat_id = ? AND compteur = ? ORDER BY date_releve DESC, id DESC`,
    [contratId, compteur]
  );
}

/** Photo du compteur prise lors d'un relevé (image « data: »), ou null. */
export async function photoDuReleve(db: SqlDatabase, releveId: number): Promise<string | null> {
  return (await db.get<{ photo: string | null }>('SELECT photo FROM releves WHERE id = ?', [releveId]))?.photo ?? null;
}

export interface ResultatAchat {
  achatId: number;
  kwh: number;
  /** Index du compteur au moment de la vente (dernier relevé). */
  indexAchat: number;
  /** Index auquel le crédit (reste + kWh achetés) sera épuisé. */
  indexCoupure: number;
  montantFacture: number;
  ecart: number;
  factureNumero: string;
}

/**
 * Vente de kWh : calcul au prix du contrat, facture d'électricité numérotée et encaissement en trésorerie,
 * dans une seule transaction. L'écart d'arrondi (montant reçu − montant facturé) est renvoyé pour être rendu.
 */
export async function acheterElectricite(
  db: SqlDatabase,
  achat: { contratId: number; montantRecu: number; mode: ModePaiement; date: string; compteur?: Compteur },
  maintenant = new Date().toISOString()
): Promise<ResultatAchat> {
  const montant = exigerMontant(achat.montantRecu, tr`Montant`, { strictementPositif: true });
  const date = exigerDate(achat.date, tr`Date`);
  if (!(achat.mode in LIBELLES_MODE)) throw new ErreurMetier(tr`Mode de paiement inconnu.`);
  const compteur = achat.compteur ?? 'electricite';
  if (!estCompteur(compteur)) throw new ErreurMetier(tr`Compteur inconnu.`);
  const d = COMPTEURS[compteur];

  return db.transaction(async (tx) => {
    const contrat = await tx.get<{ prix: number | null; locataire_id: number; statut: string }>(
      `SELECT ${compteur === 'eau' ? 'prix_m3' : 'prix_kwh'} AS prix, locataire_id, statut FROM contrats WHERE id = ?`,
      [achat.contratId]
    );
    if (!contrat) throw new ErreurMetier(tr`Contrat introuvable.`);
    if (contrat.statut !== 'actif') throw new ErreurMetier(tr`Ce contrat est terminé.`);
    if (!contrat.prix) throw new ErreurMetier(tr`Ce contrat n’a pas de compteur d’eau : indiquez d’abord le prix du m³.`);
    const calcul = calculerAchat(montant, contrat.prix);
    if (calcul.kwh <= 0) {
      throw new ErreurMetier(tr`Montant insuffisant : il faut au moins ${Math.ceil(contrat.prix / 10)} FCFA pour 0,1 ${d.unite}.`);
    }

    // Index lu au dernier relevé (enregistré juste avant la vente s'il a été saisi) et crédit restant.
    const avant = await tx.get<Ligne>(`${selectSituation(compteur)} AND c.id = ?`, [achat.contratId]);
    const indexAchat = arrondiKwh(avant?.dernier_index ?? 0);
    const reste = arrondiKwh((avant?.achetes ?? 0) - (avant?.consommes ?? 0));
    const indexCoupure = arrondiKwh(indexAchat + reste + calcul.kwh);

    const { lastInsertRowId: achatId } = await tx.run(
      `INSERT INTO achats_electricite (contrat_id, compteur, date_achat, montant_recu, prix_kwh, kwh, montant_facture, ecart_arrondi, mode, index_achat, index_coupure, cree_le)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [achat.contratId, compteur, date, montant, contrat.prix, calcul.kwh, calcul.montantFacture, calcul.ecart, achat.mode, indexAchat, indexCoupure, maintenant]
    );
    const factureNumero = await prochainNumero(tx, 'FAC', Number(date.slice(0, 4)));
    await tx.run(
      "INSERT INTO factures (numero, type, locataire_id, achat_electricite_id, montant, statut, cree_le) VALUES (?, ?, ?, ?, ?, 'emise', ?)",
      [factureNumero, compteur, contrat.locataire_id, achatId, calcul.montantFacture, maintenant]
    );
    const categorie = await tx.get<{ id: number }>('SELECT id FROM categories_financieres WHERE code = ?', [d.categorie]);
    if (!categorie) throw new ErreurMetier(tr`Catégorie de trésorerie introuvable.`);
    await tx.run(
      `INSERT INTO mouvements_financiers (date_operation, sens, montant, categorie_id, mode, description, origine_type, origine_id, statut, cree_le)
       VALUES (?, 'entree', ?, ?, ?, ?, 'achat_electricite', ?, 'valide', ?)`,
      [date, calcul.montantFacture, categorie.id, achat.mode, `Vente de ${String(calcul.kwh).replace('.', ',')} ${d.unite} ${d.de}`, achatId, maintenant]
    );
    return { achatId, ...calcul, indexAchat, indexCoupure, factureNumero };
  });
}

/** Annule une vente saisie par erreur : stock, facture et trésorerie sont corrigés, la trace reste. */
export async function annulerAchat(db: SqlDatabase, achatId: number, motif: string, maintenant = new Date().toISOString()): Promise<void> {
  const raison = motif.trim();
  if (!raison) throw new ErreurMetier(tr`Indiquez le motif de l’annulation.`);
  await db.transaction(async (tx) => {
    const a = await tx.get<{ annule_le: string | null }>('SELECT annule_le FROM achats_electricite WHERE id = ?', [achatId]);
    if (!a) throw new ErreurMetier(tr`Achat introuvable.`);
    if (a.annule_le) throw new ErreurMetier(tr`Cet achat est déjà annulé.`);
    await tx.run('UPDATE achats_electricite SET annule_le = ?, motif_annulation = ? WHERE id = ?', [maintenant, raison, achatId]);
    await tx.run("UPDATE factures SET statut = 'annulee', motif_annulation = ? WHERE achat_electricite_id = ? AND statut = 'emise'", [
      raison,
      achatId,
    ]);
    await tx.run(
      "UPDATE mouvements_financiers SET statut = 'annule', motif_annulation = ? WHERE origine_type = 'achat_electricite' AND origine_id = ?",
      [raison, achatId]
    );
  });
}

/** Taille maximale d'une photo de relevé (≈ 750 Ko d'image) : la base et les sauvegardes restent légères. */
const PHOTO_MAX = 1_000_000;

/**
 * Relevé de compteur : consommation = nouvel index − index précédent (relevé initial du contrat au départ).
 * Un index inférieur est refusé, sauf changement de compteur déclaré (motif) : la consommation est alors 0
 * et le nouvel index sert de nouvelle référence.
 */
export async function enregistrerReleve(
  db: SqlDatabase,
  r: {
    contratId: number;
    nouvelIndex: number;
    date: string;
    motifCorrection?: string | null;
    compteur?: Compteur;
    /** Photo du compteur (JPEG « data: »), conservée comme preuve. */
    photo?: string | null;
  },
  maintenant = new Date().toISOString()
): Promise<{ consommation: number }> {
  const date = exigerDate(r.date, tr`Date du relevé`);
  const nouvel = arrondiKwh(r.nouvelIndex);
  if (!Number.isFinite(nouvel) || nouvel < 0) throw new ErreurMetier(tr`Index du compteur invalide.`);
  const motif = texteOuNull(r.motifCorrection);
  const compteur = r.compteur ?? 'electricite';
  if (!estCompteur(compteur)) throw new ErreurMetier(tr`Compteur inconnu.`);
  const photo = r.photo ?? null;
  if (photo !== null && (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo) || photo.length > PHOTO_MAX)) {
    throw new ErreurMetier(tr`Photo du compteur invalide.`);
  }

  return db.transaction(async (tx) => {
    const s = await situationElectricite(tx, r.contratId, compteur);
    if (!s) throw new ErreurMetier(tr`Contrat introuvable.`);
    const ancien = arrondiKwh(s.dernier_index);
    if (nouvel < ancien && !motif) {
      throw new ErreurMetier(tr`Le nouvel index (${nouvel}) est inférieur au précédent (${ancien}). S’il s’agit d’un changement de compteur, indiquez-le.`);
    }
    const base = nouvel < ancien ? nouvel : ancien;
    // Différence brute stockée : la contrainte SQL vérifie consommation = nouvel − ancien au bit près.
    const consommationBrute = nouvel - base;
    await tx.run(
      `INSERT INTO releves (contrat_id, compteur, date_releve, ancien_index, nouvel_index, consommation, motif_correction, photo, cree_le)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [r.contratId, compteur, date, base, nouvel, consommationBrute, nouvel < ancien ? motif : null, photo, maintenant]
    );
    return { consommation: arrondiKwh(consommationBrute) };
  });
}

export interface NouveauClientElectricite {
  nom_complet: string;
  telephone?: string | null;
  /** Emplacement du compteur (boutique, maison voisine…). Par défaut : « Compteur — nom ». */
  emplacement?: string | null;
  prix_kwh: number;
  releve_initial: number;
  date_debut: string;
  caution_electricite?: number;
}

/**
 * Client « électricité seule » : une personne qui ne loue pas mais achète l'électricité.
 * On crée sa fiche, un compteur (hors liste des logements) et un contrat de type « electricite »
 * sans loyer ni échéance : seules les ventes de kWh et les relevés le concernent.
 */
export async function creerClientElectricite(
  db: SqlDatabase,
  client: NouveauClientElectricite,
  maintenant: () => string = () => new Date().toISOString()
): Promise<{ locataireId: number; contratId: number }> {
  const nom = client.nom_complet.trim();
  if (!nom) throw new ErreurMetier(tr`Le nom du client est obligatoire.`);
  const date = exigerDate(client.date_debut, tr`Date de début`);
  const prix = exigerMontant(client.prix_kwh, tr`Prix du kWh`, { strictementPositif: true });
  const caution = exigerMontant(client.caution_electricite ?? 0, tr`Caution électricité`);
  const releve = arrondiKwh(client.releve_initial);
  if (!Number.isFinite(releve) || releve < 0) throw new ErreurMetier(tr`Index initial du compteur invalide.`);

  return db.transaction(async (tx) => {
    const now = maintenant();
    // La référence d'un compteur est unique parmi les logements et compteurs : on ajoute un numéro si besoin.
    const base = texteOuNull(client.emplacement) ?? `Compteur — ${nom}`;
    let reference = base;
    for (let n = 2; await tx.get('SELECT 1 AS x FROM logements WHERE reference = ? COLLATE NOCASE', [reference]); n++) reference = `${base} (${n})`;
    const { lastInsertRowId: logementId } = await tx.run(
      "INSERT INTO logements (reference, type, loyer_indicatif, toilettes, usage, cree_le) VALUES (?, 'autre', 0, 0, 'electricite', ?)",
      [reference, now]
    );
    const { lastInsertRowId: locataireId } = await tx.run(
      "INSERT INTO locataires (nom_complet, telephone, statut, cree_le) VALUES (?, ?, 'actif', ?)",
      [nom, texteOuNull(client.telephone), now]
    );
    const { lastInsertRowId: contratId } = await tx.run(
      `INSERT INTO contrats (locataire_id, logement_id, date_debut, loyer, toilettes, caution, caution_electricite, prix_kwh, releve_initial, type, statut, cree_le)
       VALUES (?, ?, ?, 0, 0, 0, ?, ?, ?, 'electricite', 'actif', ?)`,
      [locataireId, logementId, date, caution, prix, releve, now]
    );
    if (caution > 0) {
      const categorie = await tx.get<{ id: number }>("SELECT id FROM categories_financieres WHERE code = 'caution'");
      await tx.run(
        `INSERT INTO mouvements_financiers (date_operation, sens, montant, categorie_id, description, logement_id, origine_type, origine_id, statut, cree_le)
         VALUES (?, 'entree', ?, ?, ?, ?, 'caution', ?, 'valide', ?)`,
        [date, caution, categorie!.id, `Caution électricité de ${nom}`, logementId, contratId, now]
      );
    }
    return { locataireId, contratId };
  });
}

/**
 * Fin du suivi d'un client « électricité seule » : l'électricité consommée sans crédit est retenue sur
 * sa caution électricité, le reste lui est rendu ; le compteur est archivé, l'historique conservé.
 */
export async function arreterClientElectricite(
  db: SqlDatabase,
  contratId: number,
  date: string
): Promise<{ retenue: number; rendue: number; resteDu: number }> {
  const jour = exigerDate(date, tr`Date`);
  const c = await db.get<{ type: string; statut: string; logement_id: number; caution_electricite: number }>(
    'SELECT type, statut, logement_id, caution_electricite FROM contrats WHERE id = ?',
    [contratId]
  );
  if (!c || c.type !== 'electricite') throw new ErreurMetier(tr`Client introuvable.`);
  if (c.statut !== 'actif') throw new ErreurMetier(tr`Ce suivi est déjà arrêté.`);
  const s = await situationElectricite(db, contratId);
  const deficit = s && s.stock < 0 ? Math.round(-s.stock * s.prix_kwh) : 0;
  const retenue = Math.min(c.caution_electricite, deficit);
  const rendue = c.caution_electricite - retenue;
  await terminerContrat(db, contratId, jour, {
    retenueCharges: retenue,
    motifCharges: retenue ? `électricité consommée sans crédit ${retenue} FCFA` : null,
    cautionRendue: rendue,
  });
  await db.run('UPDATE logements SET archive = 1 WHERE id = ?', [c.logement_id]);
  return { retenue, rendue, resteDu: deficit - retenue };
}
