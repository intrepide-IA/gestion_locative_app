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
import { tr } from '../i18n';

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
  /** Un premier chiffre aberrant a été écarté pour retrouver un index cohérent. */
  premierChiffreIgnore: boolean;
  /** Autres index plausibles trouvés sur la photo, du plus au moins probable. */
  autres: number[];
  /** Texte brut reconnu, ligne par ligne (pour comprendre une erreur de lecture). */
  texteLu: string[];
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

/** Unités imprimées à côté de l'écran : « kWh », « kW·h », « kW-h », « m3 », « m³ ». */
const UNITE = /k\s?w\s?[·.\-]?\s?h|m\s?[3³]/gi;

/**
 * Code de modèle ou de série (« DDS2233 », « DTS1531 », « No. DM2207 ») : des lettres en tête, puis des
 * chiffres. Les seules lettres admises en tête d'un index sont des « O » (zéros d'un écran à segments).
 */
const ressembleAUnCode = (jeton: string) => /^[A-Za-z]{2,}\d/.test(jeton) && !/^[Oo]+\d/.test(jeton);

/** Jeton « chiffre » : chiffres, séparateur décimal et lettres sosies, avec au moins un vrai chiffre ou des O. */
function jetonChiffre(brut: string): string | null {
  // Symboles collés à l'écran (②, *, :, guillemets…) retirés aux bords.
  const j = brut.replace(/^[^0-9A-Za-z|!]+|[^0-9A-Za-z|!.,]+$/g, '').replace(/[.,]$/, '');
  if (!j || ressembleAUnCode(j)) return null;
  if (![...j].every((c) => /[\d.,:]/.test(c) || c in SOSIES)) return null;
  if (!/\d/.test(j) && !/^[Oo]+$/.test(j)) return null;
  return j;
}

/** Morceau de texte transformé en chiffres (avec séparateur décimal éventuel), ou null. */
function traduire(utiles: string): { chiffres: string; apresVirgule: number | null; purete: number } | null {
  if (utiles.length < 3) return null;
  const vrais = (utiles.match(/\d/g) ?? []).length;
  if (vrais < 2) return null;
  const traduit = [...utiles].map((c) => SOSIES[c] ?? c).join('');
  const m = traduit.match(/^(\d+)(?:[.,:](\d{1,4}))?$/);
  if (!m) return null;
  const chiffres = m[1] + (m[2] ?? '');
  if (chiffres.length < 3 || chiffres.length > 10) return null;
  return { chiffres, apresVirgule: m[2] ? m[2].length : null, purete: vrais / utiles.length };
}

/**
 * Tous les nombres possibles d'une rangée lue : les jetons « chiffre » qui se suivent sont recollés
 * (« 00123 456 », « 0003 62.3 ») ; une unité, un symbole ou un mot les sépare sans faire rejeter la rangée.
 */
export function nombresDe(texte: string): { chiffres: string; apresVirgule: number | null; purete: number }[] {
  const jetons = texte.replace(UNITE, ' ').split(/\s+/);
  const groupes: string[][] = [[]];
  for (const brut of jetons) {
    const j = jetonChiffre(brut);
    if (j) groupes[groupes.length - 1].push(j);
    else if (groupes[groupes.length - 1].length) groupes.push([]);
  }
  const resultats: { chiffres: string; apresVirgule: number | null; purete: number }[] = [];
  for (const g of groupes) {
    if (!g.length) continue;
    const tout = traduire(g.join(''));
    if (tout) resultats.push(tout);
    // Un jeton seul peut aussi être l'index (un chiffre isolé à côté n'en fait pas partie).
    if (g.length > 1)
      for (const j of g) {
        const seul = traduire(j);
        if (seul) resultats.push(seul);
      }
  }
  return resultats;
}

/** Compatibilité : premier nombre lisible d'un texte, ou null. */
export function chiffresDe(texte: string) {
  return nombresDe(texte)[0] ?? null;
}

/** Années : à écarter. */
function ressembleAUnIndex(c: Candidat): boolean {
  if (c.apresVirgule === null && /^(19|20)\d\d$/.test(c.chiffres)) return false;
  return true;
}

function score(c: Candidat, hauteurMax: number, lecture: LectureIndex, indexPrecedent: number | null): number {
  const taille = c.hauteur / hauteurMax; // l'index est l'inscription la plus grande de l'écran
  const centre = 1 - Math.min(1, Math.abs(c.centreY - 0.5) * 2); // l'utilisateur vise l'écran au centre du cadre
  const longueur = c.chiffres.length >= 5 && c.chiffres.length <= 9 ? 0.6 : 0;
  const zeros = /^00/.test(c.chiffres) ? 0.6 : 0; // les écrans complètent l'index par des zéros
  // Le plus fort indice : un index cohérent avec le relevé précédent (même compteur, quelques jours après).
  const coherence = indexPrecedent === null ? 0 : lecture.avertissement === null ? 4 : -1;
  const corrige = lecture.premierChiffreIgnore ? -0.8 : 0;
  return (
    taille * 3 + c.purete * 1.5 + centre + longueur + zeros + coherence + corrige + (c.apresVirgule !== null ? 0.4 : 0)
  );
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
  const precedent = options.indexPrecedent ?? null;
  const candidats: { c: Candidat; lecture: LectureIndex }[] = [];
  for (const l of [...rangees(page.lignes), ...page.lignes]) {
    for (const n of nombresDe(l.texte)) {
      const c: Candidat = {
        ...n,
        hauteur: l.hauteur,
        centreY: page.hauteur > 0 ? (l.y + l.hauteur / 2) / page.hauteur : 0.5,
      };
      if (ressembleAUnIndex(c))
        candidats.push({ c, lecture: interpreter(c.chiffres, c.apresVirgule, options.decimales, precedent) });
    }
  }
  if (!candidats.length) return null;
  const hauteurMax = Math.max(...candidats.map((x) => x.c.hauteur), 1);
  const classes = candidats
    .map((x) => ({ ...x, note: score(x.c, hauteurMax, x.lecture, precedent) }))
    .sort((a, b) => b.note - a.note);
  const meilleur = classes[0].lecture;
  // Autres lectures plausibles, proposées en un geste si la première est fausse.
  const autres: number[] = [];
  for (const x of classes.slice(1)) {
    const i = x.lecture.index;
    if (i !== meilleur.index && !autres.includes(i) && (precedent === null || x.lecture.avertissement === null))
      autres.push(i);
    if (autres.length >= 3) break;
  }
  return { ...meilleur, autres, texteLu: page.lignes.map((l) => l.texte) };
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
  // Premier chiffre mal lu (un zéro d'écran pris pour 5, 6 ou 8 à cause d'un reflet) : sans lui, l'index
  // redevient cohérent avec le précédent. On garde cette lecture, en le signalant.
  let premierChiffreIgnore = false;
  let affiche = formatAffiche(chiffres, decimales);
  if (indexPrecedent !== null && avertissementIndex(index, indexPrecedent) !== null) {
    const entier = chiffres.slice(0, chiffres.length - decimales);
    for (let k = 1; k <= 2 && entier.length - k >= 3; k++) {
      const reste = Number(entier.slice(k));
      if (/[1-9]/.test(entier.slice(0, k)) && avertissementIndex(reste, indexPrecedent) === null) {
        index = reste;
        premierChiffreIgnore = true;
        affiche = formatAffiche(chiffres, decimales);
        break;
      }
    }
  }
  return {
    affiche,
    index,
    decimales,
    virguleVue,
    chiffres,
    avertissement: premierChiffreIgnore
      ? tr`Le premier chiffre lu (${chiffres[0]}) semble faux : index retenu ${formatIndexEntier(index)}. Vérifiez sur la photo.`
      : avertissementIndex(index, indexPrecedent),
    premierChiffreIgnore,
    autres: [],
    texteLu: [],
  };
}

/** Lecture à vérifier : index qui recule, ou hausse anormale depuis le relevé précédent. */
export function avertissementIndex(index: number, indexPrecedent: number | null): string | null {
  if (indexPrecedent === null) return null;
  const ecart = index - indexPrecedent;
  if (ecart < 0) return tr`Index plus petit que le précédent (${formatIndexEntier(indexPrecedent)}) : vérifiez la photo.`;
  if (ecart > Math.max(1000, indexPrecedent))
    return tr`Hausse très forte depuis le dernier relevé (+${formatIndexEntier(ecart)}) : vérifiez la lecture.`;
  return null;
}

/** Ce qui a été lu, avec la virgule placée selon le nombre de décimales. */
export const afficheLecture = formatAffiche;

const formatIndexEntier = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

/* ---------- Lecture continue : plusieurs images, un vote par chiffre ---------- */

export interface EtatConsensus {
  /** Lecture retenue (vote chiffre par chiffre), ou null tant que rien n'est lisible. */
  lecture: LectureIndex | null;
  /** Images qui ont voté pour cette lecture, sur le nombre d'images lisibles récentes. */
  accord: number;
  images: number;
  /** Assez d'images concordantes : la lecture peut être validée sans appuyer. */
  stable: boolean;
}

/** Nombre d'images concordantes exigé, et part minimale d'accord sur chaque chiffre. */
export const IMAGES_REQUISES = 3;
const ACCORD_MINIMAL = 0.7;
/** Seules les dernières images comptent : on peut bouger le téléphone sans fausser le vote. */
const FENETRE = 7;

/**
 * Combine les lectures de plusieurs images du même écran. Une image isolée se trompe parfois d'un
 * chiffre (reflet, segment mal vu) ; le vote par position corrige ces écarts « d'un de plus ou de moins ».
 */
export function consensus(
  lectures: LectureIndex[],
  options: { decimales: number; indexPrecedent?: number | null }
): EtatConsensus {
  const recentes = lectures.slice(-FENETRE);
  if (!recentes.length) return { lecture: null, accord: 0, images: 0, stable: false };
  // Longueur la plus fréquente (une image qui a perdu ou gagné un chiffre ne vote pas).
  const parLongueur = new Map<number, LectureIndex[]>();
  for (const l of recentes) parLongueur.set(l.chiffres.length, [...(parLongueur.get(l.chiffres.length) ?? []), l]);
  const groupe = [...parLongueur.values()].sort(
    (a, b) => b.length - a.length || recentes.lastIndexOf(b[b.length - 1]) - recentes.lastIndexOf(a[a.length - 1])
  )[0];
  const longueur = groupe[0].chiffres.length;
  let chiffres = '';
  let accordMin = 1;
  for (let i = 0; i < longueur; i++) {
    const votes = new Map<string, number>();
    for (const l of groupe) votes.set(l.chiffres[i], (votes.get(l.chiffres[i]) ?? 0) + 1);
    const [car, n] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
    chiffres += car;
    accordMin = Math.min(accordMin, n / groupe.length);
  }
  // Virgule : vue sur la majorité des images du groupe, avec le même nombre de décimales.
  const virgules = groupe.filter((l) => l.virguleVue).map((l) => l.decimales);
  const apresVirgule = virgules.length * 2 > groupe.length ? mode(virgules) : null;
  const lecture = interpreter(chiffres, apresVirgule, options.decimales, options.indexPrecedent ?? null);
  const accord = groupe.filter((l) => l.chiffres === chiffres).length;
  return {
    lecture: { ...lecture, autres: [], texteLu: groupe[groupe.length - 1].texteLu },
    accord,
    images: recentes.length,
    stable: accord >= IMAGES_REQUISES && accordMin >= ACCORD_MINIMAL,
  };
}

function mode(valeurs: number[]): number {
  const n = new Map<number, number>();
  for (const v of valeurs) n.set(v, (n.get(v) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0][0];
}
