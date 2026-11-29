import type { LigneLue, PageLue } from '../../../modules/lecture-texte';
import { chiffresDe, indexAvecDecimales, interpreter, lireIndex } from '../lectureCompteur';

const ligne = (
  texte: string,
  y: number,
  hauteur: number,
  x = 100,
  largeur = texte.length * hauteur * 0.6
): LigneLue => ({
  texte,
  x,
  y,
  largeur,
  hauteur,
  bloc: 0,
});
const page = (lignes: LigneLue[], hauteur = 1000): PageLue => ({ largeur: 900, hauteur, lignes });

/** Lecture type du compteur ingelec max DDS1531 photographié en entier (écran 000362.3). */
const photoIngelec = (ecran: string) =>
  page(
    [
      ligne('ingelec max', 300, 55),
      ligne(ecran, 420, 95, 160),
      ligne('22', 430, 30, 640),
      ligne('23', 470, 30, 640),
      ligne('DDS1531', 560, 45),
      ligne('single phase static kWh', 620, 35),
      ligne('220V 10(40)A 50Hz 1600imp/kWh', 690, 25),
      ligne('GB/T17215.321-2008', 740, 25),
      ligne('No. DM220738362', 820, 30),
      ligne('00193444', 520, 10, 700),
    ],
    1400
  );

describe('lecture de l’index sur une photo de compteur', () => {
  test('écran électronique 000362.3 : on relève 362', () => {
    expect(lireIndex(photoIngelec('000362.3'), { decimales: 1 })).toMatchObject({
      index: 362,
      decimales: 1,
      virguleVue: true,
      affiche: '000362,3',
    });
  });

  test('le point n’est pas lu : le réglage (1 décimale) retire le dernier chiffre', () => {
    expect(lireIndex(photoIngelec('0003623'), { decimales: 1 })).toMatchObject({ index: 362, virguleVue: false });
  });

  test('chiffres à segments confondus avec des lettres (O, b, S, l)', () => {
    expect(lireIndex(photoIngelec('OOO3b2.3'), { decimales: 1 })?.index).toBe(362);
    expect(lireIndex(photoIngelec('0O1S47.9'), { decimales: 1 })?.index).toBe(1547);
    expect(lireIndex(photoIngelec('000l25,0'), { decimales: 1 })?.index).toBe(125);
  });

  test('le numéro de série, le modèle et l’année ne sont pas pris pour l’index', () => {
    const r = lireIndex(photoIngelec('000362.3'), { decimales: 1 });
    expect(r?.chiffres).toBe('0003623');
  });

  test('écran coupé en deux morceaux sur la même rangée', () => {
    const p = page([ligne('0003', 400, 90, 100, 200), ligne('62.3', 405, 88, 320, 200)]);
    expect(lireIndex(p, { decimales: 1 })?.index).toBe(362);
  });

  test('compteur d’eau : chiffres noirs et rouges lus séparément, 3 décimales', () => {
    const p = page([ligne('00123', 400, 80, 100, 300), ligne('456', 402, 75, 430, 170), ligne('m³', 520, 30)]);
    expect(lireIndex(p, { decimales: 3 })).toMatchObject({ index: 123, affiche: '00123,456' });
  });

  test('compteur mécanique 5 + 1 rouge sans séparateur', () => {
    expect(lireIndex(page([ligne('04718 2', 400, 80)]), { decimales: 1 })?.index).toBe(4718);
  });

  test('chiffres rouges non lus : l’index précédent évite de retirer des chiffres noirs', () => {
    // Réglage 3 décimales, mais seuls les 5 chiffres noirs « 00123 » ont été lus.
    const r = interpreter('00123', null, 3, 118);
    expect(r).toMatchObject({ index: 123, decimales: 0, avertissement: null });
  });

  test('pas de correction invraisemblable : 0003623 après 817 reste 362, avec un avertissement', () => {
    const r = interpreter('0003623', null, 1, 817);
    expect(r).toMatchObject({ index: 362, decimales: 1 });
    expect(r.avertissement).toMatch(/plus petit/);
  });

  test('avertissements : index qui recule ou saut anormal', () => {
    expect(interpreter('0003503', 1, 1, 362).avertissement).toMatch(/plus petit/);
    expect(interpreter('0093623', 1, 1, 362).avertissement).toMatch(/très forte/);
    expect(interpreter('0003803', 1, 1, 362).avertissement).toBeNull();
  });

  test('rien de lisible : aucune lecture', () => {
    expect(lireIndex(page([ligne('ingelec max', 100, 60), ligne('kWh', 300, 40)]), { decimales: 1 })).toBeNull();
    expect(lireIndex(page([]), { decimales: 1 })).toBeNull();
  });

  test('outils', () => {
    expect(chiffresDe('362.3 kWh')).toMatchObject({ chiffres: '3623', apresVirgule: 1 });
    expect(chiffresDe('single phase')).toBeNull();
    expect(chiffresDe('2008')).toMatchObject({ chiffres: '2008' });
    expect(indexAvecDecimales('0003623', 1)).toBe(362);
    expect(indexAvecDecimales('0003623', 0)).toBe(3623);
    expect(indexAvecDecimales('12', 5)).toBe(1);
  });
});
