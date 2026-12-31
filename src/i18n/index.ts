/**
 * Français et anglais. Le texte français est écrit sur place et sert de clé : tr`Reste à payer` ou tr`Loyer de ${mois}`.
 * Sa traduction est dans `en.ts` ; `i18n.test.ts` échoue si une traduction manque.
 *
 * Deux langues peuvent coexister : celle de l'application (réglage de l'appareil) et celle des documents d'un locataire.
 * Un document ou un message se rédige dans `avecLangue(langue, () => …)`.
 */
import { EN } from './en';
import { lireLangueEnregistree } from './stockage';

export type Langue = 'fr' | 'en';

export const LANGUES: { valeur: Langue; libelle: string }[] = [
  { valeur: 'fr', libelle: 'Français' },
  { valeur: 'en', libelle: 'English' },
];

/** `null` : jamais choisie, donc à demander au premier lancement. */
export const langueEnregistree: Langue | null = lireLangueEnregistree();

let courante: Langue = langueEnregistree ?? 'fr';

export const langueCourante = (): Langue => courante;

/** Lecture prudente d'une valeur venue de la base ou d'une sauvegarde. */
export const lireLangue = (valeur: unknown): Langue => (valeur === 'en' ? 'en' : 'fr');

/**
 * Exécute `rediger` dans une langue donnée, puis revient à celle de l'application.
 * `rediger` doit être synchrone : après un `await`, la langue serait déjà revenue en arrière.
 */
export function avecLangue<T>(langue: Langue | null | undefined, rediger: () => T extends Promise<unknown> ? never : T): T {
  const avant = courante;
  courante = langue ?? 'fr';
  try {
    return rediger() as T;
  } finally {
    courante = avant;
  }
}

/** Texte dans la langue courante. S'emploie en gabarit (tr`…`) ou sur une constante française : tr(LIBELLES[x]). */
export function tr(texte: string | TemplateStringsArray, ...valeurs: unknown[]): string {
  const cle = typeof texte === 'string' ? texte : texte.reduce((s, morceau, i) => `${s}{${i - 1}}${morceau}`);
  const modele = courante === 'en' ? (EN[cle] ?? cle) : cle;
  return valeurs.length ? modele.replace(/\{(\d+)\}/g, (_, i) => String(valeurs[Number(i)])) : modele;
}
