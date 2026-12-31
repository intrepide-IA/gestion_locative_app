/**
 * Lecture de l'index d'un compteur sur une photo, entièrement sur le téléphone (ML Kit, module LectureTexte) :
 * aucune image n'est envoyée sur Internet.
 */
import * as DocumentPicker from 'expo-document-picker';

import { LectureTexte } from '../../modules/lecture-texte';
import { ErreurMetier } from '../domain/erreurs';
import { lireIndex, type LectureIndex } from '../domain/lectureCompteur';
import { tr } from '../i18n';

export const lectureDisponible = () => LectureTexte !== null;

export async function lireIndexSurPhoto(
  fichier: string,
  options: { decimales: number; indexPrecedent: number | null }
): Promise<LectureIndex | null> {
  if (!LectureTexte) throw new ErreurMetier(tr`La lecture des photos n’est disponible que dans l’application Android.`);
  try {
    return lireIndex(await LectureTexte.lireImage(fichier), options);
  } catch (error) {
    const texte = error instanceof Error ? error.message : String(error);
    throw new ErreurMetier(
      /téléchargement|MODELE_INDISPONIBLE/i.test(texte)
        ? tr`Le module de lecture se télécharge (Google Play). Connectez-vous à Internet une fois, puis réessayez dans une minute.`
        : tr`Lecture de la photo impossible. Reprenez la photo ou saisissez l’index à la main.`
    );
  }
}

/** Photo déjà prise (galerie, WhatsApp…) ; null si l'utilisateur annule. */
export async function choisirPhotoCompteur(): Promise<string | null> {
  const r = await DocumentPicker.getDocumentAsync({
    type: ['image/jpeg', 'image/png', 'image/webp'],
    multiple: false,
    copyToCacheDirectory: true,
  });
  if (r.canceled || !r.assets?.[0]) return null;
  return r.assets[0].uri;
}
