/** Aperçu web : la lecture des photos de compteur se fait sur le téléphone (module Android). */
import { ErreurMetier } from '../domain/erreurs';
import type { LectureIndex } from '../domain/lectureCompteur';

export const lectureDisponible = () => false;

export async function lireIndexSurPhoto(
  _fichier: string,
  _options: { decimales: number; indexPrecedent: number | null }
): Promise<LectureIndex | null> {
  throw new ErreurMetier('La lecture des photos n’est disponible que dans l’application Android.');
}

export async function choisirPhotoCompteur(): Promise<string | null> {
  throw new ErreurMetier('La lecture des photos n’est disponible que dans l’application Android.');
}
