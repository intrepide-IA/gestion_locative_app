/**
 * Génère un PDF sur le téléphone puis ouvre la feuille de partage Android (WhatsApp, e-mail…).
 * Ouvrir la feuille ne prouve pas l'envoi : l'application ne marque jamais un document « envoyé ».
 */
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Linking } from 'react-native';

import { PartageWhatsApp } from '../../modules/partage-whatsapp';
import { versBase64 } from '../domain/chiffrementSauvegarde';
import { tr } from '../i18n';

/** Génère le PDF dans un dossier neuf (l'application qui reçoit ne peut pas resservir un ancien fichier). */
async function genererPdf(html: string, nomFichier: string): Promise<string> {
  // A4 portrait (595 × 842 points) : le format des imprimantes au Bénin (Letter par défaut sinon).
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
  const dossier = `${FileSystem.cacheDirectory}partage-${Date.now()}/`;
  await FileSystem.makeDirectoryAsync(dossier, { intermediates: true });
  const destination = `${dossier}${nomFichier.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w.-]+/g, '-')}.pdf`;
  await FileSystem.moveAsync({ from: uri, to: destination });
  return destination;
}

/**
 * Envoie le PDF directement dans la discussion WhatsApp du numéro (même absent des contacts),
 * avec le message en légende. Sans WhatsApp, ouvre au moins la discussion avec le message (wa.me).
 * Renvoie « pdf » si le fichier part avec le message, « texte » si seul le message a pu être préparé.
 */
export async function envoyerPdfWhatsApp(
  html: string,
  nomFichier: string,
  numero: string,
  message: string,
  application: string | null = null
): Promise<'pdf' | 'texte'> {
  if (PartageWhatsApp) {
    const fichier = await genererPdf(html, nomFichier);
    const contenu = await FileSystem.getContentUriAsync(fichier);
    if (await PartageWhatsApp.envoyer(contenu, 'application/pdf', numero, message, application)) return 'pdf';
  }
  await Linking.openURL(`https://wa.me/${numero}?text=${encodeURIComponent(message)}`);
  return 'texte';
}

/** Ouvre directement la discussion du numéro avec le message (WhatsApp ne permet pas d'y joindre le PDF). */
export async function ouvrirDiscussionWhatsApp(numero: string, message: string, application: string | null = null): Promise<void> {
  if (PartageWhatsApp && (await PartageWhatsApp.ouvrirDiscussion(numero, message, application))) return;
  await Linking.openURL(`https://wa.me/${numero}?text=${encodeURIComponent(message)}`);
}

/** Versions de WhatsApp installées sur le téléphone (Business d'abord). */
export function applicationsWhatsApp(): string[] {
  try {
    return PartageWhatsApp?.applications() ?? [];
  } catch {
    return [];
  }
}

export async function partagerPdf(html: string, nomFichier: string, titre: string): Promise<void> {
  const destination = await genererPdf(html, nomFichier);
  if (!(await Sharing.isAvailableAsync())) throw new Error(tr`Le partage n’est pas disponible sur cet appareil.`);
  await Sharing.shareAsync(destination, { mimeType: 'application/pdf', dialogTitle: titre, UTI: 'com.adobe.pdf' });
}

/** Ouvre la fenêtre d'impression d'Android : imprimante Wi-Fi, ou enregistrement en PDF. */
export async function imprimerHtml(html: string): Promise<void> {
  await Print.printAsync({ html, width: 595, height: 842 });
}

/** Partage un fichier binaire (classeur Excel…) via la feuille Android. */
export async function partagerFichierBinaire(octets: Uint8Array, nomFichier: string, mimeType: string, titre: string): Promise<void> {
  const dossier = `${FileSystem.cacheDirectory}partage-${Date.now()}/`;
  await FileSystem.makeDirectoryAsync(dossier, { intermediates: true });
  const destination = `${dossier}${nomFichier.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\w.-]+/g, '-')}`;
  await FileSystem.writeAsStringAsync(destination, versBase64(octets), { encoding: FileSystem.EncodingType.Base64 });
  if (!(await Sharing.isAvailableAsync())) throw new Error(tr`Le partage n’est pas disponible sur cet appareil.`);
  await Sharing.shareAsync(destination, { mimeType, dialogTitle: titre });
}

/** Partage un fichier texte (CSV…) via la feuille Android. */
export async function partagerFichierTexte(contenu: string, nomFichier: string, mimeType: string, titre: string): Promise<void> {
  const destination = `${FileSystem.cacheDirectory}${nomFichier.replace(/[^\w.-]+/g, '-')}`;
  // BOM UTF-8 pour les CSV seulement : Excel affiche alors correctement les accents.
  await FileSystem.writeAsStringAsync(destination, mimeType.includes('csv') ? `\uFEFF${contenu}` : contenu);
  if (!(await Sharing.isAvailableAsync())) throw new Error(tr`Le partage n’est pas disponible sur cet appareil.`);
  await Sharing.shareAsync(destination, { mimeType, dialogTitle: titre });
}
