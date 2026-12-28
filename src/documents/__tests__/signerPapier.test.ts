import { strFromU8, unzipSync } from 'fflate';
import { writeFileSync } from 'fs';

import { createMigratedDatabase } from '../../db/__tests__/nodeDatabase';
import { entrerLocataire } from '../../repositories/locataireRepository';
import { creerLogement, typeDepuisLibelle } from '../../repositories/logementRepository';
import { enregistrerDocumentSigne, getDocumentSigne, lireContenuSigne, PAGES_SIGNEES_MAX, supprimerDocumentSigne } from '../../repositories/documentsSignesRepository';
import { donneesContrat } from '../contrat';
import { contratDocx } from '../contratWord';

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const PDF = 'data:application/pdf;base64,JVBERi0xLjQK';

async function contrat() {
  const db = await createMigratedDatabase();
  const logementId = await creerLogement(db, { reference: 'B1', ...typeDepuisLibelle('Boutique'), loyer_indicatif: 25000, toilettes: 0 });
  const { contratId } = await entrerLocataire(db, { nom_complet: 'Awa & <Fils>' }, logementId, {
    date_debut: '2026-10-15', loyer: 25000, toilettes: 0, caution: 75000, prix_kwh: 250, releve_initial: 0, jour_echeance: 5,
  });
  return { db, contratId };
}

test('contrat Word : texte rempli, noms échappés, titres, puces et signatures', async () => {
  const { db, contratId } = await contrat();
  const d = await donneesContrat(db, contratId);
  const octets = contratDocx({ ...d, modele: '# BAIL\r\nArticle 1 : prix\n- Loyer {{loyer}}\n{{ inconnue }} fin' });
  const doc = strFromU8(unzipSync(octets)['word/document.xml']).replace(/[\u00a0\u202f]/g, ' ');
  expect(doc).toContain('Awa &amp; &lt;Fils&gt;');
  expect(doc).toMatch(/w:val="Titre1".*BAIL.*w:val="Titre2".*Article 1 : prix.*w:val="Liste".*Loyer .*<w:b\/>.*25 000 FCFA.*………………/s);
  expect(doc).toContain('Le Bailleur');
  if (process.env.WORD_APERCU) writeFileSync(process.env.WORD_APERCU, contratDocx(d));
});

test('papier signé : photos ou PDF seulement, remplacé puis supprimé', async () => {
  const { db, contratId } = await contrat();
  const enregistrer = (f: string[]) => enregistrerDocumentSigne(db, contratId, 'contrat', f, '2026-10-16');
  await enregistrer([PHOTO, PHOTO]);
  expect(await getDocumentSigne(db, contratId, 'contrat')).toMatchObject({ format: 'photos', pages: 2, signe_le: '2026-10-16' });
  await enregistrer([PDF]);
  expect(await lireContenuSigne(db, contratId, 'contrat')).toEqual({ format: 'pdf', fichiers: [PDF] });
  for (const faux of [[], [PDF, PHOTO], ['data:application/pdf;base64,PHNjcmlwdD4='], [`${PHOTO}" onerror="x`], Array(PAGES_SIGNEES_MAX + 1).fill(PHOTO), [PDF + 'A'.repeat(4_000_000)]])
    await expect(enregistrer(faux)).rejects.toThrow();
  expect(await getDocumentSigne(db, contratId, 'entree')).toBeNull();
  await supprimerDocumentSigne(db, contratId, 'contrat');
  expect(await getDocumentSigne(db, contratId, 'contrat')).toBeNull();
});
