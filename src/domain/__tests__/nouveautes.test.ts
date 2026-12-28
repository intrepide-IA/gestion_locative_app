import { APP_VERSION } from '../../constants';
import { VERSIONS, versionsDepuis } from '../nouveautes';

test('chaque version publiée a ses notes, la plus récente en premier', () => {
  expect(VERSIONS[0].version).toBe(APP_VERSION);
});

test('seulement les versions sorties après celle que la personne avait', () => {
  expect(versionsDepuis('1.1.0').map((v) => v.version)).toEqual(VERSIONS.map((v) => v.version).filter((v) => v !== '1.1.0'));
  expect(versionsDepuis(APP_VERSION)).toEqual([]);
  expect(versionsDepuis('1.0.9')).toEqual(VERSIONS);
  expect(versionsDepuis(null)).toEqual(VERSIONS);
});

test('« Me montrer » mène à un écran prévu', () => {
  const ecrans = VERSIONS.flatMap((v) => v.nouveautes.flatMap((n) => n.ecran ?? []));
  for (const e of ecrans) expect(['Parametres', 'Electricite', 'Invoices', 'Tenants']).toContain(e);
});
