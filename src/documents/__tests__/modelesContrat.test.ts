import { createMigratedDatabase, createNodeDatabase } from '../../db/__tests__/nodeDatabase';
import { migrate } from '../../db/migrate';
import { MIGRATIONS } from '../../db/schema';
import { MODELE_COMMERCIAL, MODELE_OFFICIEL, MODELES_INTEGRES, modeleEnHtml, variablesInconnues } from '../../domain/modeleContrat';
import { choisirModeleBail, enregistrerClauses, getBail, signerBail } from '../../repositories/bauxRepository';
import { entrerLocataire } from '../../repositories/locataireRepository';
import { creerLogement, typeDepuisLibelle } from '../../repositories/logementRepository';
import { donneesContrat, enregistrerModele, enregistrerModeleContrat, htmlContrat, listerModeles, supprimerModele } from '../contrat';
import { preparerEnvoi } from '../signatureDistance';

const SIGNATURE = 'data:image/svg+xml;base64,PHN2Zy8+';

async function contrat() {
  const db = await createMigratedDatabase();
  const logementId = await creerLogement(db, { reference: 'B1', ...typeDepuisLibelle('Boutique'), loyer_indicatif: 25000, toilettes: 0 });
  const { contratId } = await entrerLocataire(db, { nom_complet: 'Awa' }, logementId, {
    date_debut: '2026-10-15', loyer: 25000, toilettes: 0, caution: 75000, prix_kwh: 250, releve_initial: 0, jour_echeance: 5,
  });
  await enregistrerClauses(db, contratId, { ...(await getBail(db, contratId)), duree_annees: 2 });
  const html = async () => htmlContrat(await donneesContrat(db, contratId)).replace(/[\u00a0\u202f]/g, ' ');
  return { db, contratId, html };
}

test('modèles fournis : aucune variable inconnue ; le contrat officiel garde ses 26 articles', () => {
  for (const m of MODELES_INTEGRES) expect([m.nom, variablesInconnues(m.texte)]).toEqual([m.nom, []]);
  expect(modeleEnHtml(MODELE_OFFICIEL, {}).match(/<h2>Article \d+<\/h2>/g)).toHaveLength(26);
});

test('contrat officiel : type de bien, durée en mois, garantie et dates remplis', async () => {
  const { db, contratId, html } = await contrat();
  await choisirModeleBail(db, contratId, MODELE_OFFICIEL);
  const h = await html();
  expect(h).toContain('appartement de type <b>Boutique</b>');
  expect(h).toContain('<b>24</b> mois');
  expect(h).toContain('garantie de <b>75 000 FCFA</b>, représentant le loyer de <b>3</b> mois');
  expect(h).toContain('échéance le <b>14 oct. 2028</b>');
});

test('un modèle par contrat ; un contrat signé garde son texte, en changer efface les signatures', async () => {
  const { db, contratId, html } = await contrat();
  await enregistrerModele(db, 'Le mien', '# MON BAIL\nVersion une {{loyer}}');
  await choisirModeleBail(db, contratId, '# MON BAIL\nVersion une {{loyer}}');
  await enregistrerModele(db, 'Le mien', '# MON BAIL\nVersion deux {{loyer}}', 'Le mien');
  expect(await html()).toContain('Version deux <b>25 000 FCFA</b>');
  await signerBail(db, contratId, 'locataire', SIGNATURE, '2026-10-15');
  await enregistrerModele(db, 'Le mien', '# MON BAIL\nVersion trois', 'Le mien');
  await enregistrerModeleContrat(db, MODELE_COMMERCIAL);
  await supprimerModele(db, 'Le mien');
  expect(await html()).toContain('Version deux');
  expect(await listerModeles(db)).toMatchObject({ parDefaut: 'Bail commercial', modeles: MODELES_INTEGRES });
  await choisirModeleBail(db, contratId, MODELE_COMMERCIAL);
  expect((await getBail(db, contratId)).signature_locataire).toBeNull();
});

test('un contrat signé avec le modèle par défaut ne suit plus un changement de modèle par défaut', async () => {
  const { db, contratId, html } = await contrat();
  await signerBail(db, contratId, 'bailleur', SIGNATURE, '2026-10-15');
  const avant = await html();
  await enregistrerModeleContrat(db, MODELE_OFFICIEL);
  expect(await html()).toBe(avant);
});

test('empreinte des liens déjà envoyés : sans les variables ajoutées depuis, sauf si le modèle les cite', async () => {
  const { db, contratId } = await contrat();
  const empreinte = async () => (await preparerEnvoi(db, contratId)).empreinte;
  expect(await empreinte()).not.toMatch(/duree_mois|date_fin|loyer_trimestre|type_logement/);
  await choisirModeleBail(db, contratId, MODELE_OFFICIEL);
  expect(await empreinte()).toContain('"duree_mois":"24"');
});

test('mise à jour V10 → V11 : contrats signés figés sur leur modèle, les autres suivent le modèle par défaut', async () => {
  const db = createNodeDatabase();
  await migrate(db, MIGRATIONS.slice(0, 10));
  const le = '2026-09-01T10:00:00.000Z';
  await db.run("INSERT INTO parametres (cle, valeur) VALUES ('modele_contrat', '# ANCIEN')");
  for (const i of [1, 2]) {
    await db.run("INSERT INTO logements (reference, type, loyer_indicatif, toilettes, cree_le) VALUES (?, 'autre', 25000, 0, ?)", [`L${i}`, le]);
    await db.run("INSERT INTO locataires (nom_complet, statut, cree_le) VALUES ('Awa', 'actif', ?)", [le]);
    await db.run(
      `INSERT INTO contrats (locataire_id, logement_id, date_debut, loyer, toilettes, caution, prix_kwh, releve_initial, jour_echeance, statut, cree_le)
       VALUES (?, ?, '2026-09-05', 25000, 0, 0, 250, 0, 5, 'actif', ?)`,
      [i, i, le]
    );
    await enregistrerAncienBail(db, i, i === 1 ? SIGNATURE : null);
  }
  await migrate(db);
  await enregistrerModeleContrat(db, '# NOUVEAU');
  expect(htmlContrat(await donneesContrat(db, 1))).toContain('ANCIEN');
  expect(htmlContrat(await donneesContrat(db, 2))).toContain('NOUVEAU');
});

/** Ligne de bail telle qu'une version d'avant la V11 l'écrivait. */
async function enregistrerAncienBail(db: ReturnType<typeof createNodeDatabase>, contratId: number, signature: string | null) {
  await db.run('INSERT INTO baux (contrat_id, signature_locataire, cree_le) VALUES (?, ?, ?)', [contratId, signature, '2026-09-05T10:00:00.000Z']);
}
