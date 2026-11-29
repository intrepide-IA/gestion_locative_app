import { codeValide, erreurEmail, erreurMotDePasse, nettoyerCode, normaliserEmail } from '../compte';

test('e-mail', () => {
  expect(normaliserEmail('  Moussa@Exemple.COM ')).toBe('moussa@exemple.com');
  expect(erreurEmail('')).toMatch(/Indiquez/);
  expect(erreurEmail('moussa@exemple')).toMatch(/valide/);
  expect(erreurEmail('moussa exemple@x.com')).toMatch(/valide/);
  expect(erreurEmail('moussa@exemple.bj')).toBeNull();
});

test('mot de passe du compte', () => {
  expect(erreurMotDePasse('abc12')).toMatch(/court/);
  expect(erreurMotDePasse('abcdefgh')).toMatch(/chiffres/);
  expect(erreurMotDePasse('12345678')).toMatch(/lettres/);
  expect(erreurMotDePasse('maison2026', 'maison2025')).toMatch(/identiques/);
  expect(erreurMotDePasse('maison2026', 'maison2026')).toBeNull();
  expect(erreurMotDePasse('a1'.repeat(40))).toMatch(/long/);
});

test('code reçu par e-mail', () => {
  expect(nettoyerCode(' 123 456 ')).toBe('123456');
  expect(nettoyerCode('12-34-56')).toBe('123456');
  expect(codeValide('123456')).toBe(true);
  expect(codeValide('12345')).toBe(false);
  expect(codeValide('12345a')).toBe(false);
});
