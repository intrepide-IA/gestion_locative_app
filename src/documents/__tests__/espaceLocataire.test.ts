import { createMigratedDatabase } from '../../db/__tests__/nodeDatabase';
import { enregistrerClauses, getBail, signerBail } from '../../repositories/bauxRepository';
import { acheterElectricite } from '../../repositories/electriciteRepository';
import { emettreRecuEntree, entrerLocataire, terminerContrat, retirerLocataire } from '../../repositories/locataireRepository';
import { creerLogement } from '../../repositories/logementRepository';
import { enregistrerPaiement, genererEcheances } from '../../repositories/loyerRepository';
import { definirSignature, enregistrerProprietaire } from '../../repositories/proprietaireRepository';
import { contenuLocataire, ecrireAcces, lireAcces } from '../espaceLocataire';
import { ecrireLien } from '../signatureDistance';

const JOUR = '2026-12-20';
const SIGNATURE = 'data:image/svg+xml;base64,PHN2Zy8+';
const adresse = (l: { id: string }) => `lien:${l.id}`;

async function deuxLocataires() {
  const db = await createMigratedDatabase();
  await enregistrerProprietaire(db, { nom: 'Moussa', telephone: '+229 01', adresse: 'Akpakpa, Cotonou' });
  await definirSignature(db, SIGNATURE);
  const entrer = async (nom: string, reference: string) => {
    const logement = await creerLogement(db, { reference, type: 'chambre_salon', loyer_indicatif: 25000, toilettes: 0 });
    return entrerLocataire(db, { nom_complet: nom }, logement, {
      date_debut: '2026-10-15', loyer: 25000, toilettes: 0, caution: 75000, prix_kwh: 250, releve_initial: 0, jour_echeance: 15,
    });
  };
  const awa = await entrer('Awa', 'Chambre 1');
  const koffi = await entrer('Koffi Secret', 'Chambre 2');
  await genererEcheances(db, JOUR);
  return { db, awa, koffi };
}

test('le locataire voit ses reçus, et jamais un autre locataire', async () => {
  const { db, awa, koffi } = await deuxLocataires();
  for (const l of [awa, koffi]) {
    await enregistrerPaiement(db, { locataireId: l.locataireId, datePaiement: JOUR, montant: 25000, mode: 'especes' });
    await acheterElectricite(db, { contratId: l.contratId, date: JOUR, montantRecu: 5000, mode: 'especes' });
  }
  const c = (await contenuLocataire(db, awa.locataireId, JOUR, adresse))!;
  expect(c).toMatchObject({ nom: 'Awa', logement: 'Chambre 1', bailleur: { nom: 'Moussa' } });
  expect(c.documents.map((d) => d.type)).toEqual(expect.arrayContaining(['recu', 'compteur']));
  // Entré le 15 octobre : novembre payé, décembre dû depuis le 15.
  expect(c.echeances.slice(0, 2).map((e) => [e.date, e.montant - e.regle])).toEqual([['2026-11-15', 0], ['2026-12-15', 25000]]);
  expect(c.compteurs[0]).toMatchObject({ unite: 'kWh', stock: 20 });
  expect(JSON.stringify(c)).not.toMatch(/Koffi|Chambre 2/);
  // Une seule copie de la signature du bailleur, partagée par tous les documents.
  expect(c.images).toEqual([SIGNATURE]);
  expect(c.documents.every((d) => !d.html.includes('data:image'))).toBe(true);
});

test('reçu d’entrée : visible une fois émis, pour le bon locataire, sans compter l’avance deux fois', async () => {
  const { db, awa, koffi } = await deuxLocataires();
  const payer = () => enregistrerPaiement(db, { locataireId: awa.locataireId, datePaiement: JOUR, montant: 25000, mode: 'especes' });
  const avance = await payer();
  await db.run('UPDATE paiements SET entree_contrat_id = ? WHERE id = ?', [awa.contratId, avance.paiementId]);
  await payer();
  const recus = async (id: number) => (await contenuLocataire(db, id, JOUR, adresse))!.documents.filter((d) => d.type === 'recu');
  expect((await recus(awa.locataireId)).map((d) => d.montant)).toEqual([25000, 25000]);
  const numero = await emettreRecuEntree(db, awa.contratId);
  const [entree, ...autres] = await recus(awa.locataireId);
  expect(entree).toMatchObject({ titre: `Reçu d’entrée ${numero}`, montant: 100000 });
  expect(autres.map((d) => d.montant)).toEqual([25000]);
  expect(await recus(koffi.locataireId)).toEqual([]);
});

test('contrat : invisible avant signature, signature seulement si le bailleur l’a ouverte, puis lecture seule', async () => {
  const { db, awa } = await deuxLocataires();
  const lire = async () => (await contenuLocataire(db, awa.locataireId, JOUR, adresse))!;
  const contrat = async () => (await lire()).documents.some((d) => d.type === 'contrat');
  expect([(await lire()).signer, await contrat()]).toEqual([null, false]);
  const lien = { id: 'a', cle: 'b', expire_le: '2026-12-22T10:00:00Z', empreinte: '', etatDesLieux: false };
  await ecrireLien(db, awa.contratId, { ...lien, expire_le: '2026-12-19T10:00:00Z' });
  expect((await lire()).signer).toBeNull();
  await ecrireLien(db, awa.contratId, lien);
  expect([(await lire()).signer, await contrat()]).toEqual(['lien:a', false]);
  await enregistrerClauses(db, awa.contratId, await getBail(db, awa.contratId));
  await signerBail(db, awa.contratId, 'locataire', SIGNATURE, JOUR);
  expect([(await lire()).signer, await contrat()]).toEqual([null, true]);
});

test('locataire retiré : plus rien à publier ; accès gardé par locataire', async () => {
  const { db, awa } = await deuxLocataires();
  const acces = { id: 'a', cle: 'b', invitation: 'c', expire_le: JOUR, publie: '' };
  await ecrireAcces(db, awa.locataireId, acces);
  expect(await lireAcces(db)).toEqual([{ locataireId: awa.locataireId, acces }]);
  await terminerContrat(db, awa.contratId, JOUR, 0);
  expect(await contenuLocataire(db, awa.locataireId, JOUR, adresse)).not.toBeNull();
  await retirerLocataire(db, awa.locataireId);
  expect(await contenuLocataire(db, awa.locataireId, JOUR, adresse)).toBeNull();
});
