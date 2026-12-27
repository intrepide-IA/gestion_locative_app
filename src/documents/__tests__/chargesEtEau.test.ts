import { createMigratedDatabase } from '../../db/__tests__/nodeDatabase';
import { messageAvisElectricite, messageFactureElectricite } from '../../domain/messages';
import { acheterElectricite, enregistrerReleve } from '../../repositories/electriciteRepository';
import { creerLogement } from '../../repositories/logementRepository';
import { entrerLocataire } from '../../repositories/locataireRepository';
import { emettreFactureLoyer, genererEcheances, listerEcheancesDuMois } from '../../repositories/loyerRepository';
import { enregistrerProprietaire } from '../../repositories/proprietaireRepository';
import { donneesContrat, htmlContrat } from '../contrat';
import { donneesAvisElectricite, donneesFacture, donneesFactureElectricite } from '../donnees';
import { htmlAvisElectricite, htmlFacture, htmlFactureElectricite } from '../gabarits';

async function scenario() {
  const db = await createMigratedDatabase();
  await enregistrerProprietaire(db, { nom: 'Moussa', telephone: null, adresse: null });
  const logementId = await creerLogement(db, {
    reference: 'Chambre 1',
    type: 'chambre_salon',
    loyer_indicatif: 25000,
    toilettes: 1000,
  });
  const ids = await entrerLocataire(db, { nom_complet: 'Awa' }, logementId, {
    date_debut: '2026-09-05',
    loyer: 25000,
    toilettes: 1000,
    caution: 50000,
    prix_kwh: 250,
    releve_initial: 0,
    jour_echeance: 5,
    prix_m3: 600,
    releve_initial_eau: 10,
    charges: [
      { libelle: 'Poubelle <b>', montant: 1500, caution: 2000 },
      { libelle: 'Gardiennage', montant: 2000, caution: 0 },
    ],
  });
  return { db, ...ids };
}

test('facture de loyer : chaque frais sur sa ligne, échappé', async () => {
  const { db } = await scenario();
  await genererEcheances(db, '2026-10-10');
  const [e] = await listerEcheancesDuMois(db, 2026, 10, '2026-10-10');
  const html = htmlFacture(await donneesFacture(db, await emettreFactureLoyer(db, e.id)));
  expect(html).toContain('Contribution toilettes');
  expect(html).toContain('Poubelle &lt;b&gt;');
  expect(html).toContain('Gardiennage');
  expect(html).not.toContain('<b>Poubelle');
  expect(html).toMatch(/29\s500/);
});

test('facture et avis d’eau : m³, prix au m³, goutte d’eau', async () => {
  const { db, contratId } = await scenario();
  const achat = await acheterElectricite(db, {
    contratId,
    montantRecu: 3000,
    mode: 'especes',
    date: '2026-10-01',
    compteur: 'eau',
  });
  const facture = await donneesFactureElectricite(db, achat.achatId);
  const simple = htmlFactureElectricite(facture);
  expect(simple).toContain('Le compteur s’arrête à');
  expect(simple).toContain('m³');
  expect(simple).not.toContain('kWh');
  const html = htmlFactureElectricite({ ...facture, emetteur: { ...facture.emetteur, modele_electricite: 'complet' } });
  expect(html).toContain('Eau prépayée');
  expect(html).toContain('/ m³');
  expect(html).not.toContain('kWh');

  await enregistrerReleve(db, { contratId, nouvelIndex: 17, date: '2026-10-20', compteur: 'eau' });
  const avis = await donneesAvisElectricite(db, contratId, '2026-10-20', '2026-10-23', 'eau');
  expect(avis.avis).toMatchObject({ compteur: 'eau', cas: 'depasse', depasseKwh: 2, montantDu: 1200 });
  const htmlAvis = htmlAvisElectricite(avis);
  expect(htmlAvis).toContain('Avis d’eau');
  expect(htmlAvis).toContain('l’eau sera coupée');
  expect(htmlAvis).not.toContain('kWh');

  const message = messageAvisElectricite(avis.avis, 'Awa', 'Moussa', '2026-10-20');
  expect(message).toContain('crédit d’eau');
  expect(message).toContain('couper l’eau');
  expect(message).toContain('2 m³');
  expect(
    messageFactureElectricite({
      nom: 'Awa',
      numero: 'FAC',
      kwh: 5,
      montant: 3000,
      indexCoupure: 15,
      proprietaire: 'Moussa',
      compteur: 'eau',
    })
  ).toContain('Votre recharge d’eau est bien enregistrée : 5 m³');
});

test('contrat de bail : frais, cautions des frais et eau au compteur', async () => {
  const { db, contratId } = await scenario();
  const html = htmlContrat(await donneesContrat(db, contratId));
  expect(html).toContain('frais suivants');
  expect(html).toContain('gardiennage');
  expect(html).toContain('caution sur les frais suivants');
  expect(html).toContain('le m³');
});
