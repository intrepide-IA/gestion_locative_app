/** Lecture, dans la base, des données d'un reçu ou d'une facture (toujours les données réelles). */
import type { SqlDatabase } from '../db/types';
import { COMPTEURS, type Compteur } from '../domain/compteurs';
import { ErreurMetier } from '../domain/erreurs';
import { fusionnerMois, partDuMois, repartirAvance, type LigneLoyer } from '../domain/moisPayes';
import { chargesDeLEcheance, echeancierDuLocataire, LIBELLES_MODE, type ModePaiement } from '../repositories/loyerRepository';
import { avisElectricite } from '../domain/electricite';
import { situationElectricite } from '../repositories/electriciteRepository';
import { lireParametreNombre } from '../repositories/parametresRepository';
import type { DonneesAvisElectricite, DonneesFacture, DonneesFactureElectricite, DonneesRecu, DonneesRecuEntree, DonneesRecuReservation, Emetteur } from './gabarits';
import { avecLangue, lireLangue, tr } from '../i18n';
import { getReservation } from '../repositories/reservationRepository';

export async function emetteur(db: SqlDatabase): Promise<Emetteur> {
  const p = await db.get<Emetteur>(
    `SELECT nom, telephone, adresse, signature, type_compte, rccm, ifu, autres_telephones, logo_uri, cachet, adresse_maison, modele_recu, modele_electricite
     FROM proprietaire WHERE id = 1`
  );
  return p ?? { nom: 'Propriétaire', telephone: null, adresse: null, signature: null };
}

/** Mois réglés par un paiement : échéances affectées, puis mois à venir couverts par ce qui dépasse. */
export async function moisDuPaiement(
  db: SqlDatabase,
  p: { id: number; locataire_id: number; montant: number; date_paiement: string }
): Promise<{ lignes: LigneLoyer[]; reste: number }> {
  const affectees = await db.all<{ annee: number; mois: number; montant: number; montant_du: number; avant: number }>(
    `SELECT e.annee, e.mois, SUM(a.montant) AS montant, e.montant_du,
            (SELECT COALESCE(SUM(x.montant), 0) FROM affectations x JOIN paiements px ON px.id = x.paiement_id
             WHERE x.echeance_id = e.id AND x.paiement_id <> ? AND px.annule_le IS NULL AND x.id < MIN(a.id)) AS avant
     FROM affectations a JOIN echeances e ON e.id = a.echeance_id
     WHERE a.paiement_id = ? GROUP BY e.id ORDER BY e.annee, e.mois`,
    [p.id, p.id]
  );
  const lignes: LigneLoyer[] = affectees.map((a) => ({
    annee: a.annee,
    mois: a.mois,
    montant: a.montant,
    part: partDuMois(a.montant, a.avant, a.montant_du),
  }));
  const avance = p.montant - affectees.reduce((s, a) => s + a.montant, 0);
  if (avance <= 0) return { lignes, reste: 0 };
  // Même ordre que `appliquerCredits` : les avances les plus anciennes couvrent les mois les plus proches.
  const anterieurs = await db.get<{ total: number }>(
    `SELECT COALESCE(SUM(p.montant - COALESCE((SELECT SUM(montant) FROM affectations WHERE paiement_id = p.id), 0)), 0) AS total
     FROM paiements p WHERE p.locataire_id = ? AND p.annule_le IS NULL AND p.id <> ? AND (p.date_paiement < ? OR (p.date_paiement = ? AND p.id < ?))`,
    [p.locataire_id, p.id, p.date_paiement, p.date_paiement, p.id]
  );
  // shortcut: une avance de plus de 10 ans finit en « Avance sur les prochains loyers », à allonger si le cas se présente.
  const futurs = (await echeancierDuLocataire(db, p.locataire_id, p.date_paiement, 120)).lignes.filter((l) => l.futur);
  const suite = repartirAvance(futurs, anterieurs?.total ?? 0, avance);
  return { lignes: [...lignes, ...suite.lignes], reste: suite.reste };
}

export async function donneesRecu(db: SqlDatabase, paiementId: number, maison?: string | null): Promise<DonneesRecu> {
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
    langue: string;
    locataire_id: number;
  }>(
    `SELECT r.numero, r.solde_restant, p.date_paiement, p.montant, p.mode, p.reference, p.annule_le, p.motif_annulation, p.cree_le,
            t.nom_complet, t.telephone, t.langue, t.id AS locataire_id
     FROM paiements p JOIN recus r ON r.paiement_id = p.id JOIN locataires t ON t.id = p.locataire_id
     WHERE p.id = ?`,
    [paiementId]
  );
  if (!p) throw new ErreurMetier(tr`Reçu introuvable.`);
  const { lignes, reste } = await moisDuPaiement(db, { ...p, id: paiementId });
  const logement = await db.get<{ reference: string }>(
    `SELECT l.reference FROM contrats c JOIN logements l ON l.id = c.logement_id
     WHERE c.locataire_id = ? ORDER BY c.statut = 'actif' DESC, c.date_debut DESC LIMIT 1`,
    [p.locataire_id]
  );
  return {
    numero: p.numero,
    date: p.date_paiement,
    enregistreLe: p.cree_le,
    montant: p.montant,
    mode: avecLangue(lireLangue(p.langue), () => tr(LIBELLES_MODE[p.mode])),
    reference: p.reference,
    lignes,
    credit: reste,
    soldeRestant: p.solde_restant,
    annule: p.annule_le ? { le: p.annule_le, motif: p.motif_annulation ?? '' } : null,
    emetteur: await emetteur(db),
    destinataire: { nom: p.nom_complet, telephone: p.telephone, langue: lireLangue(p.langue), logement: logement?.reference ?? '—', maison },
  };
}

/** Reçu unique de l'entrée : cautions et loyers d'avance, même versés avant la remise des clés. */
export async function donneesRecuEntree(db: SqlDatabase, contratId: number, maison?: string | null): Promise<DonneesRecuEntree> {
  const c = await db.get<{
    recu_entree: string | null;
    entree_versee_le: string | null;
    entree_mode: ModePaiement | null;
    entree_reference: string | null;
    date_debut: string;
    cree_le: string;
    caution: number;
    caution_electricite: number;
    caution_eau: number;
    nom_complet: string;
    telephone: string | null;
    langue: string;
    logement: string;
  }>(
    `SELECT c.recu_entree, c.entree_versee_le, c.entree_mode, c.entree_reference, c.date_debut, c.cree_le, c.caution, c.caution_electricite, c.caution_eau,
            t.nom_complet, t.telephone, t.langue, l.reference AS logement
     FROM contrats c JOIN locataires t ON t.id = c.locataire_id JOIN logements l ON l.id = c.logement_id WHERE c.id = ?`,
    [contratId]
  );
  if (!c?.recu_entree) throw new ErreurMetier(tr`Reçu d’entrée introuvable.`);
  const paiements = await db.all<{ id: number; locataire_id: number; montant: number; date_paiement: string; numero: string }>(
    `SELECT p.id, p.locataire_id, p.montant, p.date_paiement, r.numero FROM paiements p JOIN recus r ON r.paiement_id = p.id
     WHERE p.entree_contrat_id = ? AND p.annule_le IS NULL ORDER BY p.date_paiement, p.id`,
    [contratId]
  );
  const lignes: LigneLoyer[] = [];
  let reste = 0;
  for (const p of paiements) {
    const m = await moisDuPaiement(db, p);
    lignes.push(...m.lignes);
    reste += m.reste;
  }
  const frais = await db.all<{ libelle: string; caution: number }>('SELECT libelle, caution FROM charges_contrat WHERE contrat_id = ? AND caution > 0 ORDER BY id', [
    contratId,
  ]);
  const reservation = await db.get<{ numero: string; montant: number; date_versement: string; mode: ModePaiement }>(
    "SELECT numero, montant, date_versement, mode FROM reservations WHERE contrat_id = ? AND statut = 'convertie'",
    [contratId]
  );
  const mode = c.entree_mode ?? reservation?.mode;
  return {
    numero: c.recu_entree,
    date: c.entree_versee_le ?? reservation?.date_versement ?? c.date_debut,
    enregistreLe: c.cree_le,
    dateEntree: c.date_debut,
    mode: avecLangue(lireLangue(c.langue), () => (mode ? tr(LIBELLES_MODE[mode]) : tr`Non précisé`)),
    reference: c.entree_reference,
    cautions: avecLangue(lireLangue(c.langue), () => [
      { libelle: tr`Caution de loyer`, montant: c.caution },
      { libelle: tr`Caution électricité`, montant: c.caution_electricite },
      { libelle: tr`Caution eau`, montant: c.caution_eau },
      ...frais.map((f) => ({ libelle: tr`Caution ${tr(f.libelle).toLocaleLowerCase('fr')}`, montant: f.caution })),
    ]).filter((x) => x.montant > 0),
    loyers: fusionnerMois(lignes),
    credit: reste,
    recusRemplaces: paiements.map((p) => p.numero),
    reservation,
    emetteur: await emetteur(db),
    destinataire: { nom: c.nom_complet, telephone: c.telephone, langue: lireLangue(c.langue), logement: c.logement, maison },
  };
}

export async function donneesRecuReservation(db: SqlDatabase, reservationId: number, maison?: string | null): Promise<DonneesRecuReservation> {
  const r = await getReservation(db, reservationId);
  if (!r) throw new ErreurMetier(tr`Réservation introuvable.`);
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
    destinataire: { nom: r.nom_complet, telephone: r.telephone, logement: r.logement_reference, maison },
  };
}

export async function donneesFacture(db: SqlDatabase, numero: string, maison?: string | null): Promise<DonneesFacture> {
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
    langue: string;
    reference: string;
  }>(
    `SELECT f.numero, f.cree_le, f.statut, f.montant, f.echeance_id, e.annee, e.mois, e.loyer, e.toilettes, e.date_echeance,
            t.nom_complet, t.telephone, t.langue, l.reference
     FROM factures f JOIN echeances e ON e.id = f.echeance_id JOIN contrats c ON c.id = e.contrat_id
     JOIN locataires t ON t.id = c.locataire_id JOIN logements l ON l.id = c.logement_id
     WHERE f.numero = ?`,
    [numero]
  );
  if (!f) throw new ErreurMetier(tr`Facture introuvable.`);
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
    destinataire: { nom: f.nom_complet, telephone: f.telephone, langue: lireLangue(f.langue), logement: f.reference, maison },
  };
}

export async function donneesFactureElectricite(db: SqlDatabase, achatId: number, maison?: string | null): Promise<DonneesFactureElectricite> {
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
    langue: string;
    reference: string;
    type_contrat: string;
    compteur: Compteur;
  }>(
    `SELECT f.numero, f.statut, a.compteur, a.date_achat, a.kwh, a.prix_kwh, a.montant_facture, a.montant_recu, a.ecart_arrondi, a.mode, a.index_achat, a.index_coupure, a.cree_le,
            t.nom_complet, t.telephone, t.langue, l.reference, c.type AS type_contrat
     FROM achats_electricite a JOIN factures f ON f.achat_electricite_id = a.id
     JOIN contrats c ON c.id = a.contrat_id JOIN locataires t ON t.id = c.locataire_id JOIN logements l ON l.id = c.logement_id
     WHERE a.id = ? ORDER BY f.id DESC LIMIT 1`,
    [achatId]
  );
  if (!a) throw new ErreurMetier(tr`Facture introuvable.`);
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
    mode: avecLangue(lireLangue(a.langue), () => tr(LIBELLES_MODE[a.mode])),
    annulee: a.statut === 'annulee',
    emetteur: await emetteur(db),
    destinataire: {
      nom: a.nom_complet,
      telephone: a.telephone,
      langue: lireLangue(a.langue),
      logement: a.reference,
      maison,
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
  if (!s) throw new ErreurMetier(tr`Contrat introuvable.`);
  const [seuil, client, dernierAchat] = await Promise.all([
    lireParametreNombre(db, COMPTEURS[compteur].parametres.seuil),
    db.get<{ telephone: string | null; langue: string }>('SELECT telephone, langue FROM locataires WHERE id = ?', [s.locataire_id]),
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
      langue: lireLangue(client?.langue),
      logement: s.logement_reference,
      clientElectricite: s.type_contrat === 'electricite',
    },
  };
}
