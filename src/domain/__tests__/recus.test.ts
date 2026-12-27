import { montantEnLettres, nombreEnLettres } from '../lettres';
import { libelleLigneLoyer, partDuMois, regrouperMois, repartirAvance } from '../moisPayes';

test('nombres en lettres : accords et traits d’union', () => {
  const cas: [number, string][] = [
    [0, 'zéro'], [21, 'vingt et un'], [71, 'soixante et onze'], [80, 'quatre-vingts'], [81, 'quatre-vingt-un'], [91, 'quatre-vingt-onze'],
    [99, 'quatre-vingt-dix-neuf'], [200, 'deux cents'], [201, 'deux cent un'], [1000, 'mille'], [25000, 'vingt-cinq mille'],
    [80000, 'quatre-vingt mille'], [200000, 'deux cent mille'], [1250500, 'un million deux cent cinquante mille cinq cents'],
  ];
  for (const [n, texte] of cas) expect(nombreEnLettres(n)).toBe(texte);
  expect(montantEnLettres(75000)).toBe('Soixante-quinze mille francs CFA');
  expect(montantEnLettres(2000000)).toBe('Deux millions de francs CFA');
});

test('mois payés : entiers regroupés, acompte et solde nommés', () => {
  expect(partDuMois(26000, 0, 26000)).toBe('entier');
  expect(partDuMois(10000, 0, 26000)).toBe('acompte');
  expect(partDuMois(16000, 10000, 26000)).toBe('solde');
  expect(libelleLigneLoyer({ annee: 2026, mois: 10, montant: 1, part: 'solde' })).toBe('Solde d’octobre 2026');
  expect(
    regrouperMois([
      { annee: 2026, mois: 10, montant: 1, part: 'solde' },
      { annee: 2026, mois: 11, montant: 2 },
      { annee: 2026, mois: 12, montant: 2 },
      { annee: 2027, mois: 1, montant: 2 },
      { annee: 2027, mois: 2, montant: 1, part: 'acompte' },
    ])
  ).toEqual([
    { libelle: 'Solde d’octobre 2026', montant: 1 },
    { libelle: 'Loyer de novembre 2026 à janvier 2027 (3 mois)', montant: 6 },
    { libelle: 'Acompte sur février 2027', montant: 1 },
  ]);
  const futurs = [1, 2, 3].map((mois) => ({ annee: 2027, mois, montant: 100 }));
  expect(repartirAvance(futurs, 130, 100)).toEqual({
    lignes: [
      { annee: 2027, mois: 2, montant: 70, part: 'solde' },
      { annee: 2027, mois: 3, montant: 30, part: 'acompte' },
    ],
    reste: 0,
  });
  expect(repartirAvance(futurs, 0, 350).reste).toBe(50);
});
