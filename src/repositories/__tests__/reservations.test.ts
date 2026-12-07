import { createMigratedDatabase } from '../../db/__tests__/nodeDatabase';
import type { SqlDatabase } from '../../db/types';
import { annulerMouvement, soldeTresorerie } from '../financesRepository';
import { creerLogement, getLogement, retirerLogement } from '../logementRepository';
import { entrerLocataire, type ConditionsContrat } from '../locataireRepository';
import { echeancierDuLocataire, genererEcheances, situationLocataire } from '../loyerRepository';
import { exporterSauvegarde, restaurerSauvegarde } from '../sauvegardeRepository';
import {
  annulerReservation,
  listerReservationsEnAttente,
  modifierCoordonneesReservation,
  repartirVersement,
  reservationEnAttente,
  reserverLogement,
} from '../reservationRepository';

const conditions = (caution: number): ConditionsContrat => ({
  date_debut: '2027-01-10',
  loyer: 25000,
  toilettes: 0,
  caution,
  prix_kwh: 250,
  releve_initial: 0,
  jour_echeance: 10,
});

async function maison() {
  const db = await createMigratedDatabase();
  const logementId = await creerLogement(db, { reference: 'Chambre 3', type: 'entree_couchee', loyer_indicatif: 25000, toilettes: 0 });
  return { db, logementId };
}

const reserver = (db: SqlDatabase, logementId: number, montant = 75000) =>
  reserverLogement(db, { logementId, nom_complet: '  Koffi   Mensah ', telephone: '0197000000', montant, mode: 'especes', dateVersement: '2026-12-07' }, '2026-12-07T09:00:00Z');

const mouvements = (db: SqlDatabase) =>
  db.all<{ montant: number; statut: string; code: string; origine_type: string | null; date_operation: string; sens: string }>(
    `SELECT m.montant, m.statut, c.code, m.origine_type, m.date_operation, m.sens FROM mouvements_financiers m
     JOIN categories_financieres c ON c.id = m.categorie_id ORDER BY m.id`
  );

describe('réservation d’un logement', () => {
  test('reçu numéroté, entrée en trésorerie, logement réservé sans contrat ni loyer', async () => {
    const { db, logementId } = await maison();
    const { numero } = await reserver(db, logementId);
    expect(numero).toBe('REC-2026-00001');
    expect(await soldeTresorerie(db)).toBe(75000);
    expect(await mouvements(db)).toEqual([
      { montant: 75000, statut: 'valide', code: 'reservation', origine_type: null, date_operation: '2026-12-07', sens: 'entree' },
    ]);
    expect(await getLogement(db, logementId)).toMatchObject({ contrat_id: null, reservation_nom: 'Koffi Mensah', reservation_montant: 75000 });
    expect(await genererEcheances(db, '2027-03-01')).toBe(0);
    expect((await listerReservationsEnAttente(db)).map((r) => r.logement_reference)).toEqual(['Chambre 3']);
  });

  test('refusée sur un logement déjà réservé ou occupé', async () => {
    const { db, logementId } = await maison();
    await reserver(db, logementId);
    await expect(reserver(db, logementId)).rejects.toThrow('déjà réservé par Koffi Mensah');
    const autre = await creerLogement(db, { reference: 'Chambre 4', type: 'entree_couchee', loyer_indicatif: 25000, toilettes: 0 });
    await entrerLocataire(db, { nom_complet: 'Awa' }, autre, conditions(75000));
    await expect(reserver(db, autre)).rejects.toThrow('occupé');
  });

  test('une autre personne ne peut pas entrer dans la chambre réservée', async () => {
    const { db, logementId } = await maison();
    await reserver(db, logementId);
    await expect(entrerLocataire(db, { nom_complet: 'Awa' }, logementId, conditions(75000))).rejects.toThrow('réservé par Koffi Mensah');
    await expect(retirerLogement(db, logementId)).rejects.toThrow('annulez d’abord la réservation');
  });

  test('le versement manuel de la réservation est verrouillé dans Finances', async () => {
    const { db, logementId } = await maison();
    await reserver(db, logementId);
    const m = await db.get<{ id: number }>('SELECT id FROM mouvements_financiers');
    await expect(annulerMouvement(db, m!.id, 'test')).rejects.toThrow('vient d’une réservation');
  });

  test('coordonnées corrigeables tant que la réservation est en attente', async () => {
    const { db, logementId } = await maison();
    const { id } = await reserver(db, logementId);
    await modifierCoordonneesReservation(db, id, { nom_complet: 'Koffi A. Mensah', telephone: '0196000000' });
    expect(await reservationEnAttente(db, logementId)).toMatchObject({ nom_complet: 'Koffi A. Mensah', telephone: '0196000000', montant: 75000 });
  });
});

describe('entrée de la personne qui a réservé', () => {
  test('versement égal à la caution : il devient la caution, sans double comptage', async () => {
    const { db, logementId } = await maison();
    const { id } = await reserver(db, logementId);
    const r = await entrerLocataire(db, { nom_complet: 'Koffi Mensah' }, logementId, conditions(75000), () => '2027-01-10T08:00:00Z', { reservationId: id });
    expect(r.avanceRecuNumero).toBeNull();
    expect(await soldeTresorerie(db)).toBe(75000);
    expect(await mouvements(db)).toEqual([
      { montant: 75000, statut: 'valide', code: 'caution', origine_type: 'caution', date_operation: '2026-12-07', sens: 'entree' },
    ]);
    expect(await reservationEnAttente(db, logementId)).toBeNull();
    const statut = await db.get<{ statut: string; contrat_id: number }>('SELECT statut, contrat_id FROM reservations WHERE id = ?', [id]);
    expect(statut).toEqual({ statut: 'convertie', contrat_id: r.contratId });
    // Premier loyer le mois suivant l'entrée : rien n'est dû en janvier.
    await genererEcheances(db, '2027-01-31');
    expect((await situationLocataire(db, r.locataireId)).dette).toBe(0);
  });

  test('versement supérieur à la caution : le surplus est une avance qui paie les premiers loyers', async () => {
    const { db, logementId } = await maison();
    const { id } = await reserver(db, logementId, 100000);
    const r = await entrerLocataire(db, { nom_complet: 'Koffi Mensah' }, logementId, conditions(75000), () => '2027-01-10T08:00:00Z', { reservationId: id });
    expect(r.avanceRecuNumero).toBe('REC-2026-00002');
    expect(await soldeTresorerie(db)).toBe(100000);
    expect((await mouvements(db)).map((m) => [m.code, m.montant, m.date_operation])).toEqual([
      ['caution', 75000, '2026-12-07'],
      ['loyer', 25000, '2026-12-07'],
    ]);
    await genererEcheances(db, '2027-02-15');
    const situation = await situationLocataire(db, r.locataireId);
    expect(situation).toMatchObject({ dette: 0, credit: 0 });
    expect((await echeancierDuLocataire(db, r.locataireId, '2027-02-15', 1)).payeJusqua).toMatchObject({ annee: 2027, mois: 2 });
  });

  test('versement inférieur à la caution : la caution complète est comptée', async () => {
    const { db, logementId } = await maison();
    const { id } = await reserver(db, logementId, 50000);
    await entrerLocataire(db, { nom_complet: 'Koffi Mensah' }, logementId, conditions(75000), undefined, { reservationId: id });
    expect(await soldeTresorerie(db)).toBe(75000);
  });

  test('une réservation déjà utilisée ou d’un autre logement est refusée', async () => {
    const { db, logementId } = await maison();
    const autre = await creerLogement(db, { reference: 'Chambre 4', type: 'entree_couchee', loyer_indicatif: 25000, toilettes: 0 });
    const { id } = await reserver(db, logementId);
    await expect(entrerLocataire(db, { nom_complet: 'K' }, autre, conditions(0), undefined, { reservationId: id })).rejects.toThrow();
    await entrerLocataire(db, { nom_complet: 'K' }, logementId, conditions(75000), undefined, { reservationId: id });
    expect(await db.get('SELECT count(*) AS n FROM contrats')).toEqual({ n: 1 });
  });
});

describe('annulation', () => {
  test('désistement avec remboursement partiel : dépense tracée, le reste est gardé', async () => {
    const { db, logementId } = await maison();
    const { id } = await reserver(db, logementId);
    await annulerReservation(db, id, { cas: 'desistement', motif: 'A trouvé ailleurs', montantRembourse: 50000, dateRemboursement: '2026-12-20' });
    expect(await soldeTresorerie(db)).toBe(25000);
    expect((await mouvements(db)).map((m) => [m.code, m.sens, m.montant])).toEqual([
      ['reservation', 'entree', 75000],
      ['remboursement_reservation', 'sortie', 50000],
    ]);
    expect(await reservationEnAttente(db, logementId)).toBeNull();
    // Le logement redevient libre.
    await entrerLocataire(db, { nom_complet: 'Awa' }, logementId, conditions(75000));
  });

  test('erreur de saisie : le versement sort de la trésorerie', async () => {
    const { db, logementId } = await maison();
    const { id } = await reserver(db, logementId);
    await annulerReservation(db, id, { cas: 'erreur', motif: 'Mauvais montant' });
    expect(await soldeTresorerie(db)).toBe(0);
    await expect(annulerReservation(db, id, { cas: 'erreur', motif: 'x' })).rejects.toThrow('n’est plus en attente');
  });

  test('motif obligatoire et remboursement limité au versement', async () => {
    const { db, logementId } = await maison();
    const { id } = await reserver(db, logementId);
    await expect(annulerReservation(db, id, { cas: 'erreur', motif: ' ' })).rejects.toThrow('motif');
    await expect(annulerReservation(db, id, { cas: 'desistement', motif: 'x', montantRembourse: 80000 })).rejects.toThrow('dépasse');
  });
});

test('répartition du versement', () => {
  expect(repartirVersement(75000, 75000)).toEqual({ caution: 75000, avance: 0, resteCaution: 0 });
  expect(repartirVersement(100000, 75000)).toEqual({ caution: 75000, avance: 25000, resteCaution: 0 });
  expect(repartirVersement(50000, 75000)).toEqual({ caution: 50000, avance: 0, resteCaution: 25000 });
});

test('les réservations sont sauvegardées et restaurées', async () => {
  const { db, logementId } = await maison();
  await reserver(db, logementId);
  const sauvegarde = JSON.parse(JSON.stringify(await exporterSauvegarde(db)));
  const autre = await createMigratedDatabase();
  await restaurerSauvegarde(autre, sauvegarde);
  expect(await reservationEnAttente(autre, logementId)).toMatchObject({ numero: 'REC-2026-00001', montant: 75000 });
});
