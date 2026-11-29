/**
 * Lecture de l'index d'un compteur sur une photo, à partir du texte reconnu (ML Kit, sur le téléphone).
 * Règles pures, sans module natif : testées avec des lectures réelles ou simulées.
 *
 * Ce qu'on relève : la partie entière seulement. Les chiffres après la virgule (après le point sur un
 * écran électronique, ou les rouleaux rouges d'un compteur mécanique) comptent les fractions de kWh ou
 * de m³ et sont ignorés : « 000362.3 » donne 362.
 *
 * Types de compteurs pris en compte :
 * - électronique à écran (LCD) : 6 chiffres, un point, 1 décimale (ex. 000362.3) ; le point est parfois
 *   trop petit pour être lu, d'où le nombre de décimales réglé par type de compteur ;
 * - mécanique à rouleaux (électricité) : 5 chiffres noirs + 1 rouge, sans point ;
 * - eau : 4 ou 5 chiffres noirs (m³) + 3 ou 4 rouges (litres), souvent séparés par un cadre.
 */
import type { LigneLue, PageLue } from '../../modules/lecture-texte';

export interface LectureIndex {
  /** Ce qui a été lu, mis en forme : « 000362,3 ». */
  affiche: string;
  /** Index retenu (partie entière). */
  index: number;
  /** Nombre de chiffres ignorés après la virgule. */
  decimales: number;
  /** La virgule (ou le point) a été vue sur la photo : le nombre de décimales en découle. */
  virguleVue: boolean;
  /** Chiffres lus, sans séparateur : permet de recalculer l'index avec un autre nombre de décimales. */
  chiffres: string;
  /** Lecture à vérifier (index plus petit que le précédent, saut inhabituel), sinon null. */
  avertissement: string | null;
}

/** Caractères que la lecture confond souvent avec des chiffres sur un écran à segments. */
const SOSIES: Record<string, string> = {
  O: '0',
  o: '0',
  D: '0',
  Q: '0',
  U: '0',
  I: '1',
  l: '1',
  i: '1',
  '|': '1',
  '!': '1',
  Z: '2',
  z: '2',
  S: '5',
  s: '5',
  b: '6',
  G: '6',
  T: '7',
  B: '8',
  g: '9',
  q: '9',
};

interface Candidat {
  chiffres: string;
  /** Chiffres après le séparateur décimal lu (null s'il n'y en a pas). */
  apresVirgule: number | null;
  hauteur: number;
  /** Centre vertical, en proportion de la hauteur de l'image. */
  centreY: number;
  /** Part de vrais chiffres dans le texte lu (hors sosies). */
  purete: number;
}

/** Regroupe les morceaux d'une même rangée (ML Kit coupe parfois l'index en deux : noirs | rouges). */
function rangees(lignes: LigneLue[]): LigneLue[] {
  const triees = [...lignes].sort((a, b) => a.x - b.x);
  const groupes: LigneLue[][] = [];
  for (const l of triees) {
    const centre = l.y + l.hauteur / 2;
    const g = groupes.find((grp) => {
      const r = grp[grp.length - 1];
      const rc = r.y + r.hauteur / 2;
      const proche = Math.abs(rc - centre) < Math.max(r.hauteur, l.hauteur) * 0.5;
      const tailles = Math.min(r.hauteur, l.hauteur) / Math.max(r.hauteur, l.hauteur) > 0.5;
      const ecart = l.x - (r.x + r.largeur);
      return proche && tailles && ecart < Math.max(r.hauteur, l.hauteur) * 2.5;
    });
    if (g) g.push(l);
    else groupes.push([l]);
  }
  return groupes.map((g) =>
    g.length === 1
      ? g[0]
      : {
          texte: g.map((l) => l.texte).join(' '),
          x: g[0].x,
          y: Math.min(...g.map((l) => l.y)),
          largeur: g[g.length - 1].x + g[g.length - 1].largeur - g[0].x,
          hauteur: Math.max(...g.map((l) => l.hauteur)),
          bloc: g[0].bloc,
        }
  );
}

/** Transforme un texte lu en suite de chiffres (avec séparateur décimal éventuel), ou null. */
export function chiffresDe(texte: string): { chiffres: string; apresVirgule: number | null; purete: number } | null {
  // Unité éventuelle collée à l'index.
  const sansUnite = texte.replace(/\s*(k\s?w\s?h|m\s?[3³])\s*$/i, '').trim();
  const utiles = sansUnite.replace(/[\s'’]/g, '');
  if (utiles.length < 3) return null;
  const vrais = (utiles.match(/\d/g) ?? []).length;
  const lisibles = [...utiles].filter((c) => /[\d.,:]/.test(c) || c in SOSIES).length;
  const purete = vrais / utiles.length;
  // Un texte qui contient d'autres lettres (marque, modèle, « kWh ») n'est pas un index.
  if (lisibles < utiles.length || vrais < 2) return null;
  const traduit = [...utiles].map((c) => SOSIES[c] ?? c).join('');
  const m = traduit.match(/^(\d+)(?:[.,:](\d{1,4}))?$/);
  if (!m) return null;
  const chiffres = m[1] + (m[2] ?? '');
  if (chiffres.length < 3 || chiffres.length > 10) return null;
  // Une rangée lue en morceaux (« 00123 456 ») est recollée ; sans virgule lue, le réglage décide des décimales.
  return { chiffres, apresVirgule: m[2] ? m[2].length : null, purete };
}

/** Années, numéros de série, codes : à écarter. */
function ressembleAUnIndex(c: Candidat): boolean {
  if (c.apresVirgule === null && /^(19|20)\d\d$/.test(c.chiffres)) return false;
  return true;
}

function score(c: Candidat, hauteurMax: number): number {
  const taille = c.hauteur / hauteurMax; // l'index est l'inscription la plus grande de l'écran
  const centre = 1 - Math.min(1, Math.abs(c.centreY - 0.5) * 2); // l'utilisateur vise l'écran au centre du cadre
  const longueur = c.chiffres.length >= 5 && c.chiffres.length <= 9 ? 0.6 : 0;
  return taille * 4 + c.purete * 1.5 + centre + longueur + (c.apresVirgule !== null ? 0.4 : 0);
}

/** Index (partie entière) pour un nombre donné de chiffres après la virgule. */
export function indexAvecDecimales(chiffres: string, decimales: number): number {
  const d = Math.max(0, Math.min(decimales, chiffres.length - 1));
  return Number(chiffres.slice(0, chiffres.length - d));
}

const formatAffiche = (chiffres: string, decimales: number) =>
  decimales > 0 && decimales < chiffres.length
    ? `${chiffres.slice(0, -decimales)},${chiffres.slice(-decimales)}`
    : chiffres;

/**
 * Cherche l'index du compteur dans le texte reconnu.
 * @param decimales chiffres après la virgule de ce type de compteur (réglage), utilisés quand la virgule n'est pas lue.
 * @param indexPrecedent dernier index relevé, pour repérer une lecture douteuse.
 */
export function lireIndex(
  page: PageLue,
  options: { decimales: number; indexPrecedent?: number | null }
): LectureIndex | null {
  const candidats: Candidat[] = [];
  for (const l of rangees(page.lignes)) {
    const c = chiffresDe(l.texte);
    if (!c) continue;
    const candidat: Candidat = {
      ...c,
      hauteur: l.hauteur,
      centreY: page.hauteur > 0 ? (l.y + l.hauteur / 2) / page.hauteur : 0.5,
    };
    if (ressembleAUnIndex(candidat)) candidats.push(candidat);
  }
  if (!candidats.length) return null;
  const hauteurMax = Math.max(...candidats.map((c) => c.hauteur), 1);
  const meilleur = candidats.reduce((a, b) => (score(b, hauteurMax) > score(a, hauteurMax) ? b : a));
  return interpreter(meilleur.chiffres, meilleur.apresVirgule, options.decimales, options.indexPrecedent ?? null);
}

/** Choisit la partie entière, en vérifiant la cohérence avec le relevé précédent. */
export function interpreter(
  chiffres: string,
  apresVirgule: number | null,
  decimalesReglees: number,
  indexPrecedent: number | null
): LectureIndex {
  const virguleVue = apresVirgule !== null;
  let decimales = virguleVue ? apresVirgule : Math.max(0, Math.min(decimalesReglees, chiffres.length - 1));
  let index = indexAvecDecimales(chiffres, decimales);
  // Les chiffres rouges n'ont pas été lus : moins de décimales redonne un index cohérent avec le précédent.
  if (!virguleVue && indexPrecedent !== null && index < indexPrecedent) {
    // Seulement si le résultat est plausible : sinon on garde le réglage et on avertit (compteur changé ?).
    for (let d = decimales - 1; d >= 0; d--) {
      if (avertissementIndex(indexAvecDecimales(chiffres, d), indexPrecedent) === null) {
        decimales = d;
        index = indexAvecDecimales(chiffres, d);
        break;
      }
    }
  }
  return {
    affiche: formatAffiche(chiffres, decimales),
    index,
    decimales,
    virguleVue,
    chiffres,
    avertissement: avertissementIndex(index, indexPrecedent),
  };
}

/** Lecture à vérifier : index qui recule, ou hausse anormale depuis le relevé précédent. */
export function avertissementIndex(index: number, indexPrecedent: number | null): string | null {
  if (indexPrecedent === null) return null;
  const ecart = index - indexPrecedent;
  if (ecart < 0) return `Index plus petit que le précédent (${formatIndexEntier(indexPrecedent)}) : vérifiez la photo.`;
  if (ecart > Math.max(1000, indexPrecedent))
    return `Hausse très forte depuis le dernier relevé (+${formatIndexEntier(ecart)}) : vérifiez la lecture.`;
  return null;
}

/** Ce qui a été lu, avec la virgule placée selon le nombre de décimales. */
export const afficheLecture = formatAffiche;

const formatIndexEntier = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');
