/**
 * Règles du compte de synchronisation (e-mail, mot de passe, code reçu par e-mail), sans réseau : testées.
 */

import { tr } from '../i18n';

/** Durée minimale entre deux envois de code (limite du serveur d'e-mails). */
export const DELAI_RENVOI_SECONDES = 60;

export function normaliserEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Message d'erreur, ou null si l'e-mail est utilisable. */
export function erreurEmail(email: string): string | null {
  const e = normaliserEmail(email);
  if (!e) return tr`Indiquez votre e-mail.`;
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return tr`Cet e-mail ne semble pas valide.`;
  return null;
}

/** Mot de passe du compte : 8 caractères au moins, avec au moins une lettre et un chiffre. */
export function erreurMotDePasse(motDePasse: string, confirmation?: string): string | null {
  if (motDePasse.length < 8) return tr`Mot de passe trop court : 8 caractères au moins.`;
  if (motDePasse.length > 72) return tr`Mot de passe trop long : 72 caractères au plus.`;
  if (!/[A-Za-zÀ-ÿ]/.test(motDePasse) || !/\d/.test(motDePasse)) return tr`Mélangez des lettres et des chiffres.`;
  if (confirmation !== undefined && confirmation !== motDePasse)
    return tr`Les deux mots de passe ne sont pas identiques.`;
  return null;
}

/** Code reçu par e-mail : seuls les chiffres comptent (espaces ou tirets copiés ignorés). */
export function nettoyerCode(saisie: string): string {
  return saisie.replace(/\D/g, '').slice(0, 10);
}

export const codeValide = (code: string) => /^\d{6,10}$/.test(code);
