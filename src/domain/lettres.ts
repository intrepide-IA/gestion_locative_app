/** Montants en toutes lettres, comme sur une quittance papier. */

import { langueCourante } from '../i18n';

const UNITES = [
  'zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize',
  'dix-sept', 'dix-huit', 'dix-neuf',
];
const DIZAINES = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];

function moinsDeCent(n: number, final: boolean): string {
  if (n < 20) return UNITES[n];
  const d = Math.floor(n / 10);
  const reste = d === 7 || d === 9 ? n - (d - 1) * 10 : n % 10;
  if (reste === 0) return d === 8 && final ? 'quatre-vingts' : DIZAINES[d];
  if ((reste === 1 || reste === 11) && d < 8) return `${DIZAINES[d]} et ${UNITES[reste]}`;
  return `${DIZAINES[d]}-${UNITES[reste]}`;
}

/** `final` : le nombre termine l'écriture ou précède un nom (« quatre-vingts », « deux cents »), et non « mille ». */
function moinsDeMille(n: number, final: boolean): string {
  const c = Math.floor(n / 100);
  const reste = n % 100;
  if (c === 0) return moinsDeCent(n, final);
  const cent = c === 1 ? 'cent' : `${UNITES[c]} cent${reste === 0 && final ? 's' : ''}`;
  return reste === 0 ? cent : `${cent} ${moinsDeCent(reste, final)}`;
}

export function nombreEnLettres(nombre: number): string {
  const n = Math.round(Math.abs(nombre));
  if (n < 1000) return moinsDeMille(n, true);
  const parties: string[] = [];
  const milliards = Math.floor(n / 1e9);
  const millions = Math.floor(n / 1e6) % 1000;
  const milliers = Math.floor(n / 1000) % 1000;
  const reste = n % 1000;
  if (milliards) parties.push(`${nombreEnLettres(milliards)} milliard${milliards > 1 ? 's' : ''}`);
  if (millions) parties.push(`${moinsDeMille(millions, true)} million${millions > 1 ? 's' : ''}`);
  if (milliers) parties.push(milliers === 1 ? 'mille' : `${moinsDeMille(milliers, false)} mille`);
  if (reste) parties.push(moinsDeMille(reste, true));
  return parties.join(' ');
}

const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** 125 300 → « one hundred and twenty-five thousand three hundred ». */
export function nombreEnAnglais(nombre: number): string {
  const n = Math.round(Math.abs(nombre));
  if (n < 20) return ONES[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`;
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${nombreEnAnglais(n % 100)}` : ''}`;
  const [base, mot] = n >= 1e9 ? [1e9, 'billion'] : n >= 1e6 ? [1e6, 'million'] : [1000, 'thousand'];
  const reste = n % base;
  return `${nombreEnAnglais(Math.floor(n / base))} ${mot}${reste ? ` ${reste < 100 ? 'and ' : ''}${nombreEnAnglais(reste)}` : ''}`;
}

/** « Vingt-cinq mille francs CFA », « Un million de francs CFA », « Twenty-five thousand CFA francs » en anglais. */
export function montantEnLettres(montant: number): string {
  const anglais = langueCourante() === 'en';
  const singulier = Math.round(Math.abs(montant)) < 2;
  const texte = nombreEnLettres(montant);
  const phrase = anglais
    ? `${nombreEnAnglais(montant)} CFA ${singulier ? 'franc' : 'francs'}`
    : `${texte}${/(million|milliard)s?$/.test(texte) ? ' de' : ''} ${singulier ? 'franc' : 'francs'} CFA`;
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}
