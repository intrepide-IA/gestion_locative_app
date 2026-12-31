/**
 * Langue de l'application, lue de façon synchrone avant tout affichage (les libellés constants sont évalués au chargement).
 * Fichier à part de `preferences.json`, dont la lecture est asynchrone.
 */
import { File, Paths } from 'expo-file-system';

import type { Langue } from './index';

const fichier = () => new File(Paths.document, 'langue.txt');

export function lireLangueEnregistree(): Langue | null {
  try {
    const f = fichier();
    const valeur = f.exists ? f.textSync().trim() : '';
    return valeur === 'fr' || valeur === 'en' ? valeur : null;
  } catch {
    return null;
  }
}

export function enregistrerLangue(langue: Langue): void {
  fichier().write(langue);
}
