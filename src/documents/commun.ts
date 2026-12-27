/** Éléments communs à tous les gabarits : échappement, identité de l'émetteur, logo, signature et cachet. */
import { colors } from '../theme/colors';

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
}

export const SYMBOLE = `<svg width="44" height="44" viewBox="0 0 512 512" aria-hidden="true">
  <path d="M118 392V214L252 96l134 116v26" fill="none" stroke="${colors.primary}" stroke-width="58" stroke-linecap="round" stroke-linejoin="round"/>
  <g fill="${colors.accent}"><rect x="207" y="194" width="35" height="35" rx="8"/><rect x="250" y="194" width="35" height="35" rx="8"/><rect x="207" y="237" width="35" height="35" rx="8"/><rect x="250" y="237" width="35" height="35" rx="8"/></g>
  <path d="M89 392c86-58 210-92 346-102-26 54-120 92-224 120-44 12-82 26-104 34-18 6-26-8-18-52Z" fill="#17885A"/>
  <path d="M152 458c112-12 214-58 286-130 6 76-42 138-118 156-62 14-122 4-168-26Z" fill="${colors.accent}"/>
</svg>`;

/** Seules les images « data: » enregistrées par l'application sont acceptées. */
function image(src: string | null | undefined, texte: string, style: string): string {
  if (!src || !/^data:image\/(png|jpeg|svg\+xml);/.test(src)) return '';
  return `<img src="${echapper(src)}" alt="${texte}" style="object-fit:contain;${style}">`;
}

export function imageSignature(src: string | null | undefined, hauteur = 70): string {
  return image(src, 'Signature', `height:${hauteur}px;max-width:240px;mix-blend-mode:multiply`);
}

/** Logo ou photo de l'émetteur ; à défaut, le symbole Onílé (ou rien). */
export function logo(e: Emetteur, hauteur = 52, defaut = SYMBOLE): string {
  return image(e.logo_uri, 'Logo', `height:${hauteur}px;max-width:${hauteur * 2}px`) || defaut;
}

export const estAgence = (e: Emetteur) => e.type_compte === 'agence';

export const telephones = (e: Emetteur) => [e.telephone, e.autres_telephones].filter(Boolean).join(' / ');

export const identifiants = (e: Emetteur) =>
  estAgence(e) ? [e.rccm && `RCCM : ${e.rccm}`, e.ifu && `N° IFU : ${e.ifu}`].filter(Boolean).join('   ') : '';

/** Signature et cachet du même côté, sous « Le bailleur » ou, pour une agence, « Pour le bailleur ». */
export function blocSignature(e: Emetteur, libelle = estAgence(e) ? 'Pour le bailleur' : 'Le bailleur'): string {
  return `<div style="text-align:center;min-width:220px"><div style="opacity:.75">${libelle}</div>
  <div style="height:92px;display:flex;align-items:center;justify-content:center;border-bottom:1px dotted #9CA3AF">${imageSignature(e.signature)}${image(
    e.cachet,
    'Cachet',
    'height:90px;max-width:150px;margin-left:-24px;mix-blend-mode:multiply'
  )}</div>
  <div style="margin-top:4px"><b>${echapper(e.nom)}</b></div></div>`;
}
