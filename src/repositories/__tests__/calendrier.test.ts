import { createMigratedDatabase } from '../../db/__tests__/nodeDatabase';
import { joursAvantPremierLoyer, montantPeriodeEntree, premiersLoyersPossibles } from '../../domain/echeances';
import { calendriers, modifierDateEcheance, modifierDatePaiement, reglerCalendrier, reglerJourCommun, simulerCalendrier } from '../calendrierRepository';
import { soldeTresorerie } from '../financesRepository';
import { entrerLocataire, modifierConditionsContrat, type ConditionsContrat } from '../locataireRepository';
import { creerLogement } from '../logementRepository';
import { echeancierDuLocataire, emettreFactureLoyer, enregistrerPaiement, genererEcheances, situationLocataire } from '../loyerRepository';

const base: ConditionsContrat = { date_debut: '2026-10-01', loyer: 50000, toilettes: 0, caution: 0, prix_kwh: 200, releve_initial: 0, jour_echeance: 5 };

async function installer(conditions: Partial<ConditionsContrat>, versement?: { moisAvance?: number; periodePayee?: boolean }) {
  const db = await createMigratedDatabase();
  const logementId = await creerLogement(db, { reference: 'Chambre 1', type: 'chambre_salon', loyer_indicatif: 50000, toilettes: 0 });
  const c = { ...base, ...conditions };
  const ids = await entrerLocataire(db, { nom_complet: 'Awa' }, logementId, c, undefined, versement && { versement: { date: c.date_debut, mode: 'especes', ...versement } });
  return { db, ...ids };
}
const echeances = (db: Awaited<ReturnType<typeof installer>>['db']) =>
  db.all<{ m: string; d: string; du: number }>("SELECT printf('%04d-%02d', annee, mois) AS m, date_echeance AS d, montant_du AS du FROM echeances ORDER BY annee, mois");

test('dates proposées et prix des jours avant le premier loyer', () => {
  expect(premiersLoyersPossibles('2026-10-01', 5)).toEqual(['2026-10-05', '2026-11-05']);
  expect(premiersLoyersPossibles('2026-10-15', 5)).toEqual(['2026-11-05', '2026-12-05']);
  expect(premiersLoyersPossibles('2026-12-20', 5)).toEqual(['2027-01-05', '2027-02-05']);
  expect(joursAvantPremierLoyer('2026-10-15', '2026-11-05')).toBe(21);
  expect(montantPeriodeEntree(250000, 21)).toBe(175000);
});

test('entré le 1er octobre, 3 mois payés, jour 5 : prochain loyer le 5 janvier, aucun retard le 20 décembre', async () => {
  const { db, locataireId } = await installer({ premier_mois: '2026-10' }, { moisAvance: 3 });
  await genererEcheances(db, '2026-12-20');
  expect((await situationLocataire(db, locataireId)).dette).toBe(0);
  const { prochain } = await echeancierDuLocataire(db, locataireId, '2026-12-20', 12);
  expect(prochain).toMatchObject({ date: '2027-01-05', enRetard: false });
});

test('jours avant le premier loyer : payants et dus à l’entrée, ou offerts', async () => {
  const payant = await installer({ date_debut: '2026-10-15', premier_mois: '2026-11', entree_montant: 35000 }, { periodePayee: true });
  await genererEcheances(payant.db, '2026-11-02');
  expect(await echeances(payant.db)).toEqual([
    { m: '2026-10', d: '2026-10-15', du: 35000 },
    { m: '2026-11', d: '2026-11-05', du: 50000 },
  ]);
  expect((await situationLocataire(payant.db, payant.locataireId)).dette).toBe(50000);

  const offert = await installer({ date_debut: '2026-10-15', premier_mois: '2026-11' });
  await genererEcheances(offert.db, '2026-11-02');
  expect(await echeances(offert.db)).toEqual([{ m: '2026-11', d: '2026-11-05', du: 50000 }]);
});

test('premier loyer le mois même de l’entrée : les jours payants s’ajoutent au premier mois', async () => {
  const { db } = await installer({ premier_mois: '2026-10', entree_montant: 6667 });
  await genererEcheances(db, '2026-10-10');
  expect(await echeances(db)).toEqual([{ m: '2026-10', d: '2026-10-05', du: 56667 }]);
  expect(await db.all('SELECT libelle, montant FROM echeance_charges')).toEqual([{ libelle: 'Jours avant le premier loyer', montant: 6667 }]);
});

test('régularisation : échéances déjà payées déplacées au 5, sans toucher à l’argent reçu', async () => {
  const { db, locataireId, contratId } = await installer({ date_debut: '2026-09-20', jour_echeance: 20 });
  await genererEcheances(db, '2026-12-20');
  await enregistrerPaiement(db, { locataireId, montant: 100000, mode: 'especes', datePaiement: '2026-11-20' });
  const solde = await soldeTresorerie(db);
  await reglerJourCommun(db, 5, '2026-12-20');
  expect((await echeances(db)).map((e) => e.d)).toEqual(['2026-10-05', '2026-11-05', '2026-12-05']);
  expect((await situationLocataire(db, locataireId)).dette).toBe(50000);

  // Le premier loyer était dû en novembre : octobre (facturé) disparaît, l'argent passe sur novembre et décembre.
  const octobre = await db.get<{ id: number }>('SELECT id FROM echeances WHERE mois = 10');
  await emettreFactureLoyer(db, octobre!.id);
  const reglage = { jour_echeance: 5, premier_mois: '2026-11', entree_montant: 0 };
  expect(await simulerCalendrier(db, contratId, reglage, '2026-12-20')).toMatchObject({ date: '2027-01-05', enRetard: false });
  expect((await echeances(db)).length).toBe(3); // la simulation n'a rien écrit
  expect(await reglerCalendrier(db, contratId, reglage, '2026-12-20')).toMatchObject({ date: '2027-01-05' });
  expect((await echeances(db)).map((e) => e.m)).toEqual(['2026-11', '2026-12']);
  expect((await situationLocataire(db, locataireId)).dette).toBe(0);
  expect(await soldeTresorerie(db)).toBe(solde);
  expect((await calendriers(db, '2026-12-20'))[0]).toMatchObject({ jour_echeance: 5, premier_mois: '2026-11', prochain: { date: '2027-01-05' } });
});

test('changer le jour dans les conditions du contrat déplace aussi les échéances payées', async () => {
  const { db, locataireId, contratId } = await installer({ date_debut: '2026-09-20', jour_echeance: 20 });
  await genererEcheances(db, '2026-10-25');
  await enregistrerPaiement(db, { locataireId, montant: 50000, mode: 'especes', datePaiement: '2026-10-20' });
  await modifierConditionsContrat(db, contratId, { loyer: 50000, toilettes: 0, caution: 0, prix_kwh: 200, jour_echeance: 5 });
  expect((await echeances(db))[0].d).toBe('2026-10-05');
});

test('dates corrigées une par une : échéance payée et paiement, trésorerie comprise', async () => {
  const { db, locataireId } = await installer({ date_debut: '2026-09-20', jour_echeance: 20 });
  await genererEcheances(db, '2026-10-25');
  await enregistrerPaiement(db, { locataireId, montant: 50000, mode: 'especes', datePaiement: '2026-10-20' });
  const e = await db.get<{ id: number }>('SELECT id FROM echeances');
  const p = await db.get<{ id: number }>('SELECT id FROM paiements');
  await modifierDateEcheance(db, e!.id, '2026-10-05');
  await modifierDatePaiement(db, p!.id, '2026-10-04');
  expect((await echeances(db))[0].d).toBe('2026-10-05');
  expect(await db.get('SELECT date_operation AS d FROM mouvements_financiers WHERE origine_type = ?', ['paiement'])).toEqual({ d: '2026-10-04' });
  await expect(modifierDateEcheance(db, e!.id, '2026-13-40')).rejects.toThrow();
});
