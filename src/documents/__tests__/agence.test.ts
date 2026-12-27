import { createMigratedDatabase, createNodeDatabase } from '../../db/__tests__/nodeDatabase';
import { migrate } from '../../db/migrate';
import { MIGRATIONS } from '../../db/schema';
import { formatFCFA } from '../../domain/format';
import { creerLogement } from '../../repositories/logementRepository';
import { emettreRecuEntree, entrerLocataire, type VersementEntree } from '../../repositories/locataireRepository';
import { annulerPaiement, enregistrerPaiement, genererEcheances, listerEcheancesDuMois, syntheseDuMois } from '../../repositories/loyerRepository';
import { definirAdresseMaison, enregistrerProprietaire } from '../../repositories/proprietaireRepository';
import { avecSouche } from '../bordereaux';
import { cachetParDefaut } from '../commun';
import { donneesRecu, donneesRecuEntree, emetteur } from '../donnees';
import { htmlRecu, htmlRecuEntree, totalEntree } from '../gabarits';
import { htmlRapportMensuel, lignesRapport } from '../rapport';

async function entree(versement?: VersementEntree, caution = 75000) {
  const db = await createMigratedDatabase();
  await enregistrerProprietaire(db, { nom: 'Agence Test', telephone: '+229 01 00 00 00 00', adresse: 'Cotonou' });
  await db.run("UPDATE proprietaire SET type_compte = 'agence', rccm = 'RCCM-TEST', ifu = 'IFU-TEST'");
  const logementId = await creerLogement(db, { reference: 'Chambre 1', type: 'chambre_salon', loyer_indicatif: 25000, toilettes: 0 });
  const { locataireId } = await entrerLocataire(
    db,
    { nom_complet: 'Awa <b>Test</b>' },
    logementId,
    { date_debut: '2027-01-05', loyer: 25000, toilettes: 0, caution, prix_kwh: 250, releve_initial: 0, jour_echeance: 5 },
    undefined,
    { versement }
  );
  const contrat = await db.get<{ id: number }>('SELECT id FROM contrats WHERE locataire_id = ?', [locataireId]);
  return { db, locataireId, contratId: contrat!.id };
}

test('reçu d’entrée : payé avant l’entrée, trois mois d’avance et caution, un seul total', async () => {
  const { db, contratId } = await entree({ date: '2026-12-20', mode: 'cheque', reference: 'CHQ 123', moisAvance: 3 });
  await emettreRecuEntree(db, contratId);
  const d = await donneesRecuEntree(db, contratId, 'Maison Test');
  expect(d).toMatchObject({ date: '2026-12-20', dateEntree: '2027-01-05', mode: 'Chèque', reference: 'CHQ 123', credit: 0 });
  expect(totalEntree(d)).toBe(150000);
  expect(d.loyers.map((l) => l.montant)).toEqual([25000, 25000, 25000]);
  const html = htmlRecuEntree(d);
  for (const t of ['REÇU D’ENTRÉE', formatFCFA(150000), 'CHQ 123', 'Maison Test', 'RCCM-TEST', 'IFU-TEST', 'Pour le bailleur']) expect(html).toContain(t);
  expect(html).not.toContain('<b>Test</b>');
  await emettreRecuEntree(db, contratId);
  expect((await donneesRecuEntree(db, contratId)).numero).toBe(d.numero);
});

test('reçu d’entrée : un paiement d’avance annulé n’est plus compté ; caution seule = reçu de caution', async () => {
  const { db, contratId } = await entree({ date: '2026-12-20', mode: 'especes', moisAvance: 1 });
  const p = await db.get<{ id: number }>('SELECT id FROM paiements WHERE entree_contrat_id = ?', [contratId]);
  await annulerPaiement(db, p!.id, 'Erreur');
  await emettreRecuEntree(db, contratId);
  const d = await donneesRecuEntree(db, contratId);
  expect(totalEntree(d)).toBe(75000);
  expect(htmlRecuEntree(d)).toContain('REÇU DE CAUTION');
});

test('reçu d’entrée refusé quand rien n’a été versé', async () => {
  const { db, contratId } = await entree(undefined, 0);
  await expect(emettreRecuEntree(db, contratId)).rejects.toThrow();
});

test('paiement d’un trimestre : les mois sont nommés dans les trois modèles, jamais « crédit »', async () => {
  const { db, locataireId } = await entree();
  await genererEcheances(db, '2027-02-01');
  const { paiementId } = await enregistrerPaiement(db, { locataireId, montant: 75000, mode: 'cheque', reference: 'CHQ 9', datePaiement: '2027-02-01' });
  for (const modele of ['onile', 'quittance', 'carnet']) {
    await db.run('UPDATE proprietaire SET modele_recu = ?', [modele]);
    const html = htmlRecu(await donneesRecu(db, paiementId));
    for (const t of [formatFCFA(75000), '2027', 'Chèque', 'CHQ 9']) expect(html).toContain(t);
    expect(html.toLowerCase()).toContain('soixante-quinze mille');
    expect(html).not.toMatch(/en crédit/i);
  }
});

test('rapport mensuel : attendu, payé, reste', async () => {
  const { db, locataireId } = await entree();
  await genererEcheances(db, '2027-02-01');
  await enregistrerPaiement(db, { locataireId, montant: 10000, mode: 'especes', datePaiement: '2027-02-02' });
  const lignes = lignesRapport(await listerEcheancesDuMois(db, 2027, 2, '2027-02-10'), []);
  expect(lignes).toEqual([{ locataire: 'Awa <b>Test</b>', logement: 'Chambre 1', attendu: 25000, paye: 10000 }]);
  const html = htmlRapportMensuel({
    emetteur: await emetteur(db),
    maison: 'Maison Test',
    periode: { annee: 2027, mois: 2 },
    date: '2027-02-10',
    lignes,
    encaisse: (await syntheseDuMois(db, 2027, 2, '2027-02-10')).encaisse,
  });
  for (const t of [formatFCFA(25000), formatFCFA(10000), formatFCFA(15000), 'Partiel', 'février 2027']) expect(html).toContain(t);
  expect(html).not.toContain('<b>Test</b>');
});

test('version 12 : une base déjà remplie garde ses paiements et accepte ensuite les chèques', async () => {
  const db = createNodeDatabase();
  await migrate(db, MIGRATIONS.filter((x) => x.version < 12));
  await db.exec(`
    INSERT INTO logements (id, reference, type, loyer_indicatif, cree_le) VALUES (1, 'A1', 'autre', 20000, '2026-09-01');
    INSERT INTO locataires (id, nom_complet, cree_le) VALUES (1, 'Test', '2026-09-01');
    INSERT INTO paiements (id, locataire_id, date_paiement, montant, mode, cree_le) VALUES (7, 1, '2026-10-01', 20000, 'mobile_money', '2026-10-01');
    INSERT INTO recus (numero, paiement_id, montant, solde_restant, cree_le) VALUES ('REC-2026-00001', 7, 20000, 0, '2026-10-01');
  `);
  const objets = () => db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type IN ('trigger', 'index') AND sql IS NOT NULL ORDER BY name");
  const avant = await objets();
  await expect(db.run("UPDATE paiements SET mode = 'cheque' WHERE id = 7")).rejects.toThrow();
  await migrate(db);
  expect(await db.get('SELECT id, montant, mode FROM paiements')).toEqual({ id: 7, montant: 20000, mode: 'mobile_money' });
  await db.run("UPDATE paiements SET mode = 'cheque' WHERE id = 7");
  await expect(db.run("UPDATE paiements SET mode = 'troc' WHERE id = 7")).rejects.toThrow();
  const apres = (await objets()).map((o) => o.name);
  expect(apres).toEqual(expect.arrayContaining(avant.map((o) => o.name)));
  expect(await db.get('SELECT numero, paiement_id FROM recus')).toEqual({ numero: 'REC-2026-00001', paiement_id: 7 });
  expect(await db.all('PRAGMA foreign_key_check')).toEqual([]);
});

test('carnet : la souche reste au bailleur, sauf à l’impression ; l’adresse remplace le nom de la maison', async () => {
  const { db, locataireId } = await entree();
  await genererEcheances(db, '2027-02-01');
  const { paiementId } = await enregistrerPaiement(db, { locataireId, montant: 25000, mode: 'especes', datePaiement: '2027-02-01' });
  await definirAdresseMaison(db, 'Akpakpa, rue 12');
  await db.run("UPDATE proprietaire SET modele_recu = 'carnet'");
  const html = htmlRecu(await donneesRecu(db, paiementId));
  expect(html).toContain('Akpakpa, rue 12');
  expect(html).not.toContain('class="carnet avec-souche"');
  expect(avecSouche(html)).toContain('class="carnet avec-souche"');
});

test('cachet Onílé : le nom saisi est échappé', () => {
  const svg = atob(cachetParDefaut('Awa <script>').split(',')[1]);
  expect(svg).toContain('AWA &lt;SCRIPT&gt;');
});
