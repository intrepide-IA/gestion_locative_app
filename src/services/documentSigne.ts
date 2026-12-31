/** Document signé sur papier : photos réduites ou PDF, prêts à enregistrer dans la base chiffrée. */
import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

import { ErreurMetier } from '../domain/erreurs';
import { PAGES_SIGNEES_MAX } from '../repositories/documentsSignesRepository';
import { reduireImage } from './images';
import { tr } from '../i18n';

const PDF_MAX = 2_900_000;

export async function photosEnPages(uris: string[]): Promise<string[]> {
  if (uris.length > PAGES_SIGNEES_MAX) throw new ErreurMetier(tr`${PAGES_SIGNEES_MAX} pages au maximum.`);
  const pages: string[] = [];
  // Une à la fois : quinze photos ouvertes ensemble saturent la mémoire d'un petit téléphone.
  for (const uri of uris) pages.push(await reduireImage(uri, { largeur: 1000, format: 'jpeg' }));
  return pages;
}

/** Photos de la galerie, ou null si la personne annule. */
export async function choisirPagesSignees(): Promise<string[] | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['image/*'], multiple: true, copyToCacheDirectory: true });
  return r.canceled ? null : photosEnPages(r.assets.map((a) => a.uri));
}

export async function choisirPdfSigne(): Promise<string[] | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf'], copyToCacheDirectory: true });
  if (r.canceled || !r.assets[0]) return null;
  const { uri, size, file } = r.assets[0];
  if ((size ?? 0) > PDF_MAX) throw new ErreurMetier(tr`PDF trop lourd (3 Mo au maximum). Photographiez plutôt les pages.`);
  if (Platform.OS === 'web' && file) {
    const octets = new Uint8Array(await file.arrayBuffer());
    let binaire = '';
    for (const o of octets) binaire += String.fromCharCode(o);
    return [`data:application/pdf;base64,${btoa(binaire)}`];
  }
  return [`data:application/pdf;base64,${await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 })}`];
}
