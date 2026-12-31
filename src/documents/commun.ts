/** Éléments communs à tous les gabarits : échappement, identité de l'émetteur, logo, signature et cachet. */
import { colors } from '../theme/colors';
import { avecLangue, tr, type Langue } from '../i18n';

export function echapper(valeur: unknown): string {
  return String(valeur ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface Emetteur {
  nom: string;
  telephone: string | null;
  adresse: string | null;
  /** Image « data: » de la signature du bailleur, apposée en bas des documents. */
  signature?: string | null;
  type_compte?: 'proprietaire' | 'agence';
  /** Registre du commerce et identifiant fiscal : agences seulement. */
  rccm?: string | null;
  ifu?: string | null;
  autres_telephones?: string | null;
  logo_uri?: string | null;
  cachet?: string | null;
  /** Endroit où se trouve la maison (quartier, ville), imprimé sur les reçus. */
  adresse_maison?: string | null;
  modele_recu?: 'onile' | 'quittance' | 'carnet';
  modele_electricite?: 'simple' | 'complet';
}

export interface Destinataire {
  nom: string;
  telephone: string | null;
  logement: string;
  /** Maison ou immeuble où se trouve le logement. */
  maison?: string | null;
  /** Client « électricité seule » : « Client » et « Compteur » au lieu de « Locataire » et « Logement ». */
  clientElectricite?: boolean;
  /** Langue dans laquelle ses documents sont rédigés (français par défaut). */
  langue?: Langue;
}

/** Rédige un document dans la langue de son destinataire, quelle que soit celle de l'application. */
export const dansSaLangue =
  <D extends { destinataire: Destinataire }, A extends unknown[]>(rediger: (d: D, ...reste: A) => string) =>
  (d: D, ...reste: A): string =>
    avecLangue(d.destinataire.langue, () => rediger(d, ...reste));

export const SYMBOLE = `<svg width="44" height="44" viewBox="0 0 512 512" aria-hidden="true">
  <path d="M118 392V214L252 96l134 116v26" fill="none" stroke="${colors.primary}" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/>
  <g fill="${colors.accent}"><rect x="207" y="194" width="35" height="35" rx="8"/><rect x="250" y="194" width="35" height="35" rx="8"/><rect x="207" y="237" width="35" height="35" rx="8"/><rect x="250" y="237" width="35" height="35" rx="8"/></g>
  <path d="M89 392c86-58 210-92 346-102-26 54-120 92-224 120-44 12-82 26-104 34-18 6-26-8-18-52Z" fill="#17885A"/>
  <path d="M152 458c112-12 214-58 286-130 6 76-42 138-118 156-62 14-122 4-168-26Z" fill="${colors.accent}"/>
</svg>`;

/**
 * Cachet simple au nom du bailleur, pour qui n'en a pas.
 * shortcut: le nom est figé dans l'image, à choisir de nouveau si le bailleur change de nom.
 */
export function cachetParDefaut(nom: string): string {
  const texte = nom.trim().toUpperCase();
  const taille = Math.min(38, Math.floor(390 / (Math.max(texte.length, 1) * 0.68)));
  const symbole = SYMBOLE.replace('<svg width="44" height="44" viewBox="0 0 512 512" aria-hidden="true">', '<g transform="translate(207 20) scale(0.17)">').replace('</svg>', '</g>');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="230" viewBox="0 0 500 230"><g fill="none" stroke="${colors.primary}"><rect x="6" y="6" width="488" height="218" rx="22" stroke-width="7"/><rect x="18" y="18" width="464" height="194" rx="14" stroke-width="2"/></g>${symbole}<g fill="${colors.primary}" font-family="Arial, sans-serif" font-weight="bold"><text x="250" y="150" font-size="${taille}" text-anchor="middle">${echapper(texte)}</text><text x="250" y="190" font-size="20" text-anchor="middle">${tr`Gestion avec Onílé`}</text></g></svg>`;
  // btoa n'accepte pas les accents : ils deviennent des entités XML.
  return `data:image/svg+xml;base64,${btoa(svg.replace(/[^\x00-\x7F]/gu, (c) => `&#${c.codePointAt(0)};`))}`;
}

/** Seules les images « data: » enregistrées par l'application sont acceptées. */
function image(src: string | null | undefined, texte: string, style: string): string {
  if (!src || !/^data:image\/(png|jpeg|svg\+xml);/.test(src)) return '';
  return `<img src="${echapper(src)}" alt="${texte}" style="object-fit:contain;${style}">`;
}

export function imageSignature(src: string | null | undefined, hauteur = 70): string {
  return image(src, tr`Signature`, `height:${hauteur}px;max-width:240px;mix-blend-mode:multiply`);
}

/** Logo ou photo de l'émetteur ; à défaut, le symbole Onílé (ou rien). */
export function logo(e: Emetteur, hauteur = 52, defaut = SYMBOLE): string {
  return image(e.logo_uri, tr`Logo`, `height:${hauteur}px;max-width:${hauteur * 2}px`) || defaut;
}

export const estAgence = (e: Emetteur) => e.type_compte === 'agence';

export const telephones = (e: Emetteur) => [e.telephone, e.autres_telephones].filter(Boolean).join(' / ');

export const identifiants = (e: Emetteur) =>
  estAgence(e) ? [e.rccm && tr`RCCM : ${e.rccm}`, e.ifu && tr`N° IFU : ${e.ifu}`].filter(Boolean).join('   ') : '';

/** Signature et cachet du même côté, sous « Le bailleur » ou, pour une agence, « Pour le bailleur ». */
export function blocSignature(e: Emetteur, libelle = estAgence(e) ? tr`Pour le bailleur` : tr`Le bailleur`): string {
  return `<div style="text-align:center;min-width:220px"><div style="opacity:.75">${libelle}</div>
  <div style="height:92px;display:flex;align-items:center;justify-content:center;border-bottom:1px dotted #9CA3AF">${imageSignature(e.signature)}${image(
    e.cachet,
    tr`Cachet`,
    'height:90px;max-width:150px;margin-left:-24px;mix-blend-mode:multiply'
  )}</div>
  <div style="margin-top:4px"><b>${echapper(e.nom)}</b></div></div>`;
}
