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

  describe('photos réelles envoyées par un propriétaire', () => {
    /** Compteur onelect DDS2233, écran 000231.7, index précédent 230 : on attend 231. */
    const onelect = (ecran: LigneLue[]) =>
      page([ligne('onelect', 200, 55, 300), ...ecran, ligne('kWh', 440, 38, 680), ligne('DDS2233', 560, 48, 360)], 900);

    test.each([
      ['écran lu proprement', [ligne('000231.7', 420, 85, 250)]],
      ['écran sans le point', [ligne('0002317', 420, 85, 250)]],
      ['écran collé au ② et à kWh', [ligne('② 000231.7 kWh', 420, 85, 180)]],
      ['écran en deux morceaux', [ligne('0002', 420, 85, 250, 160), ligne('31.7', 422, 84, 430, 140)]],
      ['segments lus comme des lettres', [ligne('OOO23l.7', 420, 85, 250)]],
    ])('onelect, %s : 231 (jamais le modèle DDS2233)', (_cas, ecran) => {
      const r = lireIndex(onelect(ecran as LigneLue[]), { decimales: 1, indexPrecedent: 230 });
      expect(r?.index).toBe(231);
    });

    test('onelect sans index précédent : le modèle DDS2233 n’est pas pris pour l’index', () => {
      expect(lireIndex(onelect([ligne('000231.7', 420, 85, 250)]), { decimales: 1 })?.index).toBe(231);
    });

    /** Compteur YAKI DDS1531, écran 000636.1, index précédent 635 : on attend 636. */
    const yaki = (ecran: LigneLue[]) =>
      page(
        [
          ligne('YAKI', 200, 60, 380),
          ligne('Electric', 260, 25, 470),
          ...ecran,
          ligne('kW·h', 440, 38, 690),
          ligne('DDS1531', 600, 45, 360),
        ],
        900
      );

    test.each([
      ['écran lu proprement', [ligne('000636.1', 420, 85, 260)]],
      ['premier zéro lu comme un 5, sans le point', [ligne('5006361', 420, 85, 260)]],
      ['premier zéro lu comme un S', [ligne('S00636.1', 420, 85, 260)]],
      ['collé à kW·h', [ligne('000636.1 kW·h', 420, 85, 260)]],
    ])('YAKI, %s : 636', (_cas, ecran) => {
      const r = lireIndex(yaki(ecran as LigneLue[]), { decimales: 1, indexPrecedent: 635 });
      expect(r?.index).toBe(636);
    });

    test('premier chiffre écarté : signalé à l’utilisateur', () => {
      const r = lireIndex(yaki([ligne('5006361', 420, 85, 260)]), { decimales: 1, indexPrecedent: 635 });
      expect(r).toMatchObject({ index: 636, premierChiffreIgnore: true });
      expect(r?.avertissement).toMatch(/premier chiffre/);
    });

    test('autres lectures proposées et texte lu conservé', () => {
      const r = lireIndex(onelect([ligne('000231.7', 420, 85, 250), ligne('000229.0', 700, 30, 250)]), {
        decimales: 1,
        indexPrecedent: 225,
      });
      expect(r?.index).toBe(231);
      expect(r?.autres).toContain(229);
      expect(r?.texteLu).toContain('DDS2233');
    });
  });
});
