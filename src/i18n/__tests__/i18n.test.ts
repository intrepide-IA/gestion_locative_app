import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import ts from 'typescript';

import { avecLangue, langueCourante, lireLangue, tr } from '..';
import { EN } from '../en';
import { createMigratedDatabase } from '../../db/__tests__/nodeDatabase';
import { donneesContrat, htmlContrat } from '../../documents/contrat';
import { donneesFacture, donneesRecu } from '../../documents/donnees';
import { htmlFacture, htmlRecu } from '../../documents/gabarits';
import { formatFCFA } from '../../domain/format';
import { montantEnLettres } from '../../domain/lettres';
import { enregistrerClauses, getBail, signerBail } from '../../repositories/bauxRepository';
import { LIBELLES_NOTE } from '../../repositories/etatDesLieuxRepository';
import { creerLogement } from '../../repositories/logementRepository';
import { entrerLocataire } from '../../repositories/locataireRepository';
import { emettreFactureLoyer, enregistrerPaiement, genererEcheances, LIBELLES_MODE, listerEcheancesDuMois } from '../../repositories/loyerRepository';

const SRC = join(__dirname, '..', '..');

/** Toutes les clés écrites tr`…` dans le code. */
function clesDuCode(): Map<string, string> {
  const cles = new Map<string, string>();
  for (const f of readdirSync(SRC, { recursive: true }) as string[]) {
    if (!/\.tsx?$/.test(f) || /__tests__/.test(f) || /i18n[\\/](en|index)\.ts$/.test(f)) continue;
    const source = readFileSync(join(SRC, f), 'utf8');
    if (!source.includes('tr`')) continue;
    const visiter = (n: ts.Node): void => {
      if (ts.isTaggedTemplateExpression(n) && n.tag.getText() === 'tr') {
        const t = n.template;
        cles.set(ts.isNoSubstitutionTemplateLiteral(t) ? t.text : t.head.text + t.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join(''), f);
      }
      ts.forEachChild(n, visiter);
    };
    visiter(ts.createSourceFile(f, source, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  }
  return cles;
}

const variables = (s: string) => (s.match(/\{\d\}/g) ?? []).sort().join();

test('chaque texte du code a sa traduction anglaise', () => {
  const cles = clesDuCode();
  expect(cles.size).toBeGreaterThan(1500);
  expect([...cles].filter(([c]) => !(c in EN)).map(([c, f]) => `${f} : ${c}`)).toEqual([]);
});

test('les valeurs insérées sont les mêmes dans les deux langues', () => {
  expect(Object.entries(EN).filter(([fr, en]) => variables(fr) !== variables(en))).toEqual([]);
});

test('libellés et catégories enregistrés en français : traduits à l’affichage', async () => {
  const db = await createMigratedDatabase();
  const categories = await db.all<{ nom: string }>('SELECT nom FROM categories_financieres');
  const textes = [...categories.map((c) => c.nom), ...Object.values(LIBELLES_MODE), ...Object.values(LIBELLES_NOTE)];
  expect(textes.filter((t) => !(t in EN))).toEqual([]);
});

test('avecLangue revient à la langue de l’application, même après une erreur', () => {
  expect(avecLangue('en', () => tr`Reste à payer`)).not.toBe('Reste à payer');
  expect(() => avecLangue('en', () => { throw new Error('x'); })).toThrow('x');
  expect(langueCourante()).toBe('fr');
  expect(lireLangue('de')).toBe('fr');
});

test('montants en anglais', () => {
  expect(avecLangue('en', () => montantEnLettres(25000)).toLowerCase()).toContain('twenty-five thousand');
  expect(avecLangue('en', () => formatFCFA(25000))).toMatch(/25,000/);
});

async function locataire(langue: 'fr' | 'en') {
  const db = await createMigratedDatabase();
  const logementId = await creerLogement(db, { reference: 'Chambre 1', type: 'chambre_salon', loyer_indicatif: 25000, toilettes: 1000 });
  const { locataireId, contratId } = await entrerLocataire(db, { nom_complet: 'Chidi Okafor', telephone: '+2348031234567', langue }, logementId, {
    date_debut: '2026-09-05', loyer: 25000, toilettes: 1000, caution: 0, prix_kwh: 250, releve_initial: 0, jour_echeance: 5,
  });
  await genererEcheances(db, '2026-10-01');
  const { paiementId } = await enregistrerPaiement(db, { locataireId, montant: 15000, mode: 'especes', datePaiement: '2026-10-03' });
  const [echeance] = await listerEcheancesDuMois(db, 2026, 10, '2026-10-03');
  const numero = await emettreFactureLoyer(db, echeance.id);
  const documents = async () => [htmlRecu(await donneesRecu(db, paiementId)), htmlFacture(await donneesFacture(db, numero)), htmlContrat(await donneesContrat(db, contratId))];
  return { db, contratId, documents };
}

const SIGNATURE = 'data:image/svg+xml;base64,PHN2Zy8+';

/** Texte lu par le locataire, sans les styles. */
const texte = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');

test('locataire anglophone : reçu et facture en anglais, contrat dans les deux langues', async () => {
  const [recu, facture, contrat] = (await (await locataire('en')).documents()).map(texte);
  expect(recu).toContain('October 2026');
  expect(recu).toContain('Cash');
  expect(contrat).toMatch(/CONTRAT DE BAIL[\s\S]*LEASE CONTRACT/i);
  for (const t of [recu, facture]) expect(t).not.toMatch(/\b(loyer|locataire|octobre|bailleur|reste|payé|montant)\b/i);
});

test('locataire francophone : même reçu et même facture que l’application soit en français ou en anglais', async () => {
  const { documents } = await locataire('fr');
  const enFrancais = await documents();
  let langue = '';
  let enAnglais: string[] = [];
  await jest.isolateModulesAsync(async () => {
    jest.doMock('../stockage.web', () => ({ lireLangueEnregistree: () => 'en', enregistrerLangue: jest.fn() }));
    langue = (jest.requireActual('..') as typeof import('..')).langueCourante();
    const g = require('../../documents/gabarits') as typeof import('../../documents/gabarits');
    const d = require('../../documents/donnees') as typeof import('../../documents/donnees');
    const c = require('../../documents/contrat') as typeof import('../../documents/contrat');
    const { db, contratId } = await locataire('fr');
    const paiement = await db.get<{ id: number }>('SELECT id FROM paiements');
    const facture = await db.get<{ numero: string }>('SELECT numero FROM factures');
    enAnglais = [g.htmlRecu(await d.donneesRecu(db, paiement!.id)), g.htmlFacture(await d.donneesFacture(db, facture!.numero)), c.htmlContrat(await c.donneesContrat(db, contratId))];
  });
  expect(langue).toBe('en');
  expect(enAnglais.slice(0, 2)).toEqual(enFrancais.slice(0, 2));
  expect(enFrancais[2]).not.toMatch(/LEASE/);
  expect(enAnglais[2]).toMatch(/LEASE CONTRACT[\s\S]*CONTRAT DE BAIL/i);
});

test('contrat signé en français : il reste en français si le locataire passe à l’anglais', async () => {
  const { db, contratId } = await locataire('fr');
  await enregistrerClauses(db, contratId, await getBail(db, contratId));
  await signerBail(db, contratId, 'bailleur', SIGNATURE, '2026-10-15');
  await signerBail(db, contratId, 'locataire', SIGNATURE, '2026-10-15');
  await db.run("UPDATE locataires SET langue = 'en'");
  expect(texte(htmlContrat(await donneesContrat(db, contratId)))).toMatch(/CONTRAT DE BAIL/);
});
