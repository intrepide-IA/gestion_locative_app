/** Signature tracée (au doigt dans l'application, ou sur la page web du locataire) et réponse reçue à distance. */
import { ErreurMetier } from './erreurs';
import { tr } from '../i18n';

export type Point = { x: number; y: number };

/** Trait lissé : courbes passant par le milieu des segments successifs. */
export function tracer(points: Point[]): string {
  if (points.length === 0) return '';
  const f = (n: number) => Math.round(n * 10) / 10;
  if (points.length < 3) return `M${f(points[0].x)},${f(points[0].y)} ${points.map((p) => `L${f(p.x)},${f(p.y)}`).join(' ')}`;
  let d = `M${f(points[0].x)},${f(points[0].y)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const milieu = { x: (points[i].x + points[i + 1].x) / 2, y: (points[i].y + points[i + 1].y) / 2 };
    d += ` Q${f(points[i].x)},${f(points[i].y)} ${f(milieu.x)},${f(milieu.y)}`;
  }
  const dernier = points[points.length - 1];
  return `${d} L${f(dernier.x)},${f(dernier.y)}`;
}

/** Image SVG « data: » des traits (encre bleu nuit, fond transparent). */
export function signatureEnImage(traits: Point[][], largeur: number, hauteur: number): string {
  const chemins = traits
    .filter((t) => t.length)
    .map((t) => `<path d="${tracer(t)}" fill="none" stroke="#1E2A5A" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.round(largeur)} ${Math.round(hauteur)}" width="${Math.round(
    largeur
  )}" height="${Math.round(hauteur)}">${chemins}</svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

export interface ReponseSignature {
  signature: string;
  piece: string;
}

const PIECE = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * Réponse de la page de signature. Elle vient d'un navigateur inconnu et finit dans le contrat (HTML) :
 * tout ce qui n'est pas une suite de points ou une photo JPEG est refusé.
 */
export function lireReponseSignature(json: string): ReponseSignature {
  const r = JSON.parse(json) as { signature?: { traits?: unknown; largeur?: unknown; hauteur?: unknown }; piece?: unknown };
  const { traits, largeur, hauteur } = r.signature ?? {};
  const borne = (n: unknown, max: number): n is number => typeof n === 'number' && n >= 0 && n <= max;
  const valide =
    borne(largeur, 2000) &&
    borne(hauteur, 2000) &&
    Array.isArray(traits) &&
    traits.length > 0 &&
    traits.length <= 500 &&
    traits.every((t) => Array.isArray(t) && t.length > 0 && t.length <= 20_000 && t.every((p) => borne(p?.x, largeur) && borne(p?.y, hauteur)));
  if (!valide || typeof r.piece !== 'string' || !PIECE.test(r.piece)) throw new ErreurMetier(tr`Signature reçue illisible.`);
  return { signature: signatureEnImage(traits as Point[][], largeur as number, hauteur as number), piece: r.piece };
}
