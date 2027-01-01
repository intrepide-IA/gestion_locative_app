import { writeFileSync } from 'fs';
import { strFromU8, unzipSync } from 'fflate';

import { createMigratedDatabase } from '../../db/__tests__/nodeDatabase';
import { entrelacer, MODELES_INTEGRES } from '../../domain/modeleContrat';
import { choisirModeleBail, enregistrerClauses, getBail, signerBail } from '../../repositories/bauxRepository';
import { entrerLocataire } from '../../repositories/locataireRepository';
import { creerLogement } from '../../repositories/logementRepository';
import { donneesContrat, htmlContrat } from '../contrat';
import { contratDocx } from '../contratWord';
import { donneesEtatDesLieux, sectionEtatDesLieux } from '../etatDesLieux';

const SIGNATURE = 'data:image/svg+xml;base64,PHN2Zy8+';
const lignes = (texte: string) => texte.split('\n').filter((l) => l.trim());
const forme = (l: string) => /^(#+ |- |Article \d+|$)/.exec(l)?.[1] ?? '';

test.each(MODELES_INTEGRES.map((m) => [m.nom, m] as const))('%s : la traduction suit le français ligne pour ligne', (_, m) => {
  const fr = lignes(m.texte);
  const en = lignes(m.anglais!);
  expect(en.map(forme)).toEqual(fr.map(forme));
  const variables = (l: string) => (l.match(/\{\{.*?\}\}/g) ?? []).sort();
  expect(en.map(variables)).toEqual(fr.map(variables));
});

async function anglophone() {
  const db = await createMigratedDatabase();
  const logementId = await creerLogement(db, { reference: 'B1', type: 'chambre_salon', loyer_indicatif: 25000, toilettes: 0 });
  const { contratId } = await entrerLocataire(db, { nom_complet: 'John Okafor', langue: 'en' }, logementId, {
    date_debut: '2026-10-15', loyer: 25000, toilettes: 1000, caution: 75000, prix_kwh: 250, releve_initial: 0, jour_echeance: 5,
  });
  await enregistrerClauses(db, contratId, await getBail(db, contratId));
  return { db, contratId };
}

test('chaque ligne française est suivie de sa ligne anglaise, dans le PDF, le Word et pour tous les modèles', async () => {
  const { db, contratId } = await anglophone();
  for (const m of MODELES_INTEGRES) {
    await choisirModeleBail(db, contratId, m.texte);
    const d = await donneesContrat(db, contratId);
    expect([d.langue, d.langue2]).toEqual(['fr', 'en']);
    const edl = await donneesEtatDesLieux(db, contratId, '2026-10-15');
    const html = htmlContrat(d, (langue) => sectionEtatDesLieux({ ...edl, langue: langue ?? 'fr' }));
    expect(html).toMatch(/<h1>CONTRAT[^<]*<span class="trad">[^<]*(LEASE|TENANCY)/);
    expect(html).toMatch(/Le Bailleur<span class="trad">The Landlord/i);
    const word = strFromU8(unzipSync(contratDocx(d))['word/document.xml']);
    expect(word).toMatch(/CONTRAT[^<]*<\/w:t><\/w:r><w:r><w:br\/><\/w:r><w:r><w:t[^>]*>[^<]*(LEASE|TENANCY)/);
    if (process.env.CONTRAT_APERCU) {
      const nom = `${process.env.CONTRAT_APERCU}/${m.texte.length}`;
      writeFileSync(`${nom}.html`, html);
      writeFileSync(`${nom}.docx`, contratDocx(d));
    }
  }
});

test('un contrat signé avant la 1.3.0 ne change pas ; signé maintenant, il reste en deux langues', async () => {
  const { db, contratId } = await anglophone();
  await signerBail(db, contratId, 'bailleur', SIGNATURE, '2026-10-15');
  await db.run("UPDATE locataires SET langue = 'fr'");
  const langues = async () => {
    const d = await donneesContrat(db, contratId);
    return [d.langue, d.langue2];
  };
  expect(await langues()).toEqual(['fr', 'en']);
  await db.run("UPDATE baux SET langue = 'en'");
  expect(await langues()).toEqual(['en', null]);
});

test('un modèle personnel sans traduction reste dans sa langue', async () => {
  const { db, contratId } = await anglophone();
  await choisirModeleBail(db, contratId, '# BAIL\nLe bailleur loue à {{locataire_nom}}.');
  const d = await donneesContrat(db, contratId);
  expect([d.langue, d.langue2]).toEqual(['fr', null]);
  expect(() => entrelacer('<p>a</p><p>b</p>', '<p>a</p>')).toThrow();
});

test('agence : le propriétaire de la maison est le bailleur du contrat, représenté par l’agence', async () => {
  const { db, contratId } = await anglophone();
  await db.run("INSERT OR REPLACE INTO proprietaire (id, nom, type_compte, proprietaire_maison, cree_le) VALUES (1, 'Agence Soleil', 'agence', 'Awa Dossou', '2026-10-01')");
  const d = await donneesContrat(db, contratId);
  expect(htmlContrat(d)).toContain('Awa Dossou, représenté par Agence Soleil');
  expect(strFromU8(unzipSync(contratDocx(d))['word/document.xml'])).toContain('Awa Dossou, représenté par Agence Soleil');
  // Un bailleur sans agence reste seul sur ses contrats.
  await db.run("UPDATE proprietaire SET type_compte = 'proprietaire'");
  expect(htmlContrat(await donneesContrat(db, contratId))).not.toContain('Awa Dossou');
});
