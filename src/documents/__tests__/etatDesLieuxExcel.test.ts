import { writeFileSync } from 'fs';

import { strFromU8, unzipSync } from 'fflate';

import { ELEMENTS_ETAT } from '../../repositories/etatDesLieuxRepository';
import { etatDesLieuxXlsx } from '../etatDesLieuxExcel';

const feuille = (o: Uint8Array) => strFromU8(unzipSync(o)['xl/worksheets/sheet1.xml']);

test('la fiche vide liste tous les éléments, sans aucune croix', () => {
  const octets = etatDesLieuxXlsx(null);
  if (process.env.EDL_APERCU) writeFileSync(process.env.EDL_APERCU, octets);
  const x = feuille(octets);
  for (const e of ELEMENTS_ETAT) expect(x).toContain(`>${e}<`);
  expect(x).not.toContain('>X<');
});

test('la fiche remplie coche le bon état et garde un élément ajouté', () => {
  const x = feuille(
    etatDesLieuxXlsx({
      adresse: 'Rue <1>', logement: 'A1', locataire: 'Awa', proprietaire: 'Koffi', dateEntree: '2026-12-01', sortie: null,
      entree: { date_etat: '2026-12-02', elements: [{ element: 'Mur', etat: 'moyen' }, { element: 'Portail neuf', etat: 'bon' }], observations: null } as never,
    })
  );
  expect(x).toContain('Rue &lt;1&gt;');
  expect(x).toContain('>Portail neuf<');
  expect(x.match(/>X</g)).toHaveLength(2);
  expect(x).toMatch(/<c r="C10"[^>]*><is><t[^>]*>X</);
});
