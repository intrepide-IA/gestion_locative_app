import { SOURCE_DETOURAGE } from '../detourage';

type Cadre = { x: number; y: number; largeur: number; hauteur: number } | null;
const detourer = new Function(`${SOURCE_DETOURAGE}; return detourer;`)() as (px: Uint8ClampedArray, l: number, h: number) => Cadre;

const L = 200;
const H = 160;
/** Papier éclairé de travers (ombre à droite) avec un anneau d'encre bleue au centre. */
const photo = (encre: boolean) => {
  const px = new Uint8ClampedArray(L * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < L; x++) {
      const lumiere = 1 - 0.45 * (x / L);
      const r = Math.hypot(x - 100, y - 80);
      const c = encre && r > 40 && r < 50 ? [30, 50, 170] : [245, 240, 230];
      const grain = ((x * 7 + y * 13) % 9) - 4;
      px.set([...c.map((v) => v * lumiere + grain), 255], (y * L + x) * 4);
    }
  return px;
};
const alpha = (px: Uint8ClampedArray, x: number, y: number) => px[(y * L + x) * 4 + 3];

describe('fond du cachet', () => {
  it('garde l’encre, retire le papier même dans l’ombre, et recadre', () => {
    const px = photo(true);
    const cadre = detourer(px, L, H)!;
    expect(alpha(px, 55, 80)).toBeGreaterThan(230);
    expect(alpha(px, 145, 80)).toBeGreaterThan(230);
    for (const [x, y] of [[5, 5], [195, 5], [195, 155], [100, 80]]) expect(alpha(px, x, y)).toBe(0);
    const i = (80 * L + 55) * 4;
    expect(px[i + 2]).toBeGreaterThan(px[i] + 60);
    expect(cadre.x).toBeGreaterThan(40);
    expect(cadre.largeur).toBeLessThan(115);
  });

  it('laisse intacte une image déjà sans fond', () => {
    const px = new Uint8ClampedArray(L * H * 4);
    for (let y = 60; y < 100; y++) for (let x = 60; x < 140; x++) px.set([200, 20, 20, 255], (y * L + x) * 4);
    const copie = px.slice();
    expect(detourer(px, L, H)).toEqual({ x: 56, y: 56, largeur: 88, hauteur: 48 });
    expect(px).toEqual(copie);
  });

  it('refuse une feuille vide', () => {
    expect(detourer(photo(false), L, H)).toBeNull();
  });
});
