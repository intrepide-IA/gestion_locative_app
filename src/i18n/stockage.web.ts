/** Aperçu web : langue dans localStorage. */
import type { Langue } from './index';

const CLE = 'onile.langue';

export function lireLangueEnregistree(): Langue | null {
  try {
    const valeur = globalThis.localStorage?.getItem(CLE);
    return valeur === 'fr' || valeur === 'en' ? valeur : null;
  } catch {
    return null;
  }
}

export function enregistrerLangue(langue: Langue): void {
  globalThis.localStorage?.setItem(CLE, langue);
}
