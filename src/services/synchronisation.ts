/**
 * Synchronisation avec le serveur Onílé (GoTrue et PostgREST, voir supabase/docker-compose.yml) : chaque propriétaire a un compte (e-mail + mot de passe) et
 * ne voit que ses sauvegardes. Les données sont chiffrées sur le téléphone avant l'envoi (même format que
 * la sauvegarde manuelle) : le serveur ne peut pas les lire. On peut les récupérer sur n'importe quel téléphone.
 *
 * Configuration (au moment du build) : EXPO_PUBLIC_SUPABASE_URL et EXPO_PUBLIC_SUPABASE_ANON_KEY.
 */
import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { getDatabase, maisons } from '../db/client';
import { SCHEMA_VERSION } from '../db/schema';
import { APP_VERSION } from '../constants';
import { codeValide, erreurEmail, erreurMotDePasse, nettoyerCode, normaliserEmail } from '../domain/compte';
import { ErreurMetier } from '../domain/erreurs';
import { aujourdhui } from '../domain/format';
import { fetchDiagnostique, internetDisponible, SERVEUR_INJOIGNABLE } from '../domain/reseau';
import { donneesComparables, exporterSauvegarde } from '../repositories/sauvegardeRepository';
import { ecrirePreferences, lirePreferences } from './preferences';
import { chiffrerFichier, preparerRestauration } from './sauvegarde';
import { tr } from '../i18n';

const URL_SUPABASE = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const CLE_ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const synchronisationConfiguree = () => URL_SUPABASE.startsWith('https://') && CLE_ANON.length > 20;

/** Session de connexion conservée dans la base chiffrée de l'application (table parametres). */
const stockage = {
  async getItem(cle: string) {
    const db = await getDatabase();
    return (await db.get<{ valeur: string }>('SELECT valeur FROM parametres WHERE cle = ?', [`supabase:${cle}`]))?.valeur ?? null;
  },
  async setItem(cle: string, valeur: string) {
    const db = await getDatabase();
    await db.run('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur', [
      `supabase:${cle}`,
      valeur,
    ]);
  },
  async removeItem(cle: string) {
    const db = await getDatabase();
    await db.run('DELETE FROM parametres WHERE cle = ?', [`supabase:${cle}`]);
  },
};

let client: SupabaseClient | null = null;
function supabase(): SupabaseClient {
  if (!synchronisationConfiguree()) throw new ErreurMetier(tr`La synchronisation n’est pas encore configurée dans cette version.`);
  client ??= createClient(URL_SUPABASE, CLE_ANON, {
    auth: { storage: stockage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    global: { fetch: fetchDiagnostique((...args) => fetch(...args)) },
  });
  return client;
}

/** Messages Supabase traduits pour l'utilisateur. */
function traduire(message: string): string {
  if (/invalid login credentials/i.test(message)) return tr`E-mail ou mot de passe incorrect.`;
  if (/already registered|already exists/i.test(message)) return tr`Un compte existe déjà avec cet e-mail : connectez-vous.`;
  if (/email not confirmed/i.test(message)) return tr`Confirmez d’abord votre e-mail (lien reçu par e-mail), puis connectez-vous.`;
  if (/password should be at least/i.test(message)) return tr`Mot de passe trop court (8 caractères au moins).`;
  if (/token has expired|otp.*(expired|invalid)|invalid.*(otp|token)/i.test(message)) return tr`Code incorrect ou expiré. Vérifiez-le ou demandez un nouveau code.`;
  if (/rate limit|security purposes|after \d+ seconds|too many/i.test(message)) return tr`Trop de demandes d’affilée : patientez une minute avant de réessayer.`;
  if (/different from the old|same password/i.test(message)) return tr`Choisissez un mot de passe différent de l’ancien.`;
  if (/weak password|pwned|leaked/i.test(message)) return tr`Mot de passe trop facile à deviner : choisissez-en un plus long ou plus original.`;
  if (/signups not allowed|signup.*disabled/i.test(message)) return tr`La création de compte est momentanément fermée. Réessayez plus tard.`;
  if (message.includes(SERVEUR_INJOIGNABLE))
    return tr`Le service de synchronisation est momentanément indisponible (votre connexion Internet fonctionne). Vos données restent sur ce téléphone : réessayez plus tard.`;
  if (/network|fetch/i.test(message)) return tr`Pas de connexion Internet. Vérifiez le Wi-Fi ou les données mobiles, puis réessayez.`;
  return message;
}

function verifier<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new ErreurMetier(traduire(r.error.message));
  return r.data;
}

export async function compteConnecte(): Promise<string | null> {
  if (!synchronisationConfiguree()) return null;
  const { data } = await supabase().auth.getSession();
  return data.session?.user.email ?? null;
}

/** Jeton de la session, pour l'API Onílé (elle le fait vérifier par Supabase) ; null si déconnecté. */
export async function jetonSession(): Promise<string | null> {
  if (!synchronisationConfiguree()) return null;
  const { data } = await supabase().auth.getSession();
  return data.session?.access_token ?? null;
}

function exigerEmail(email: string): string {
  const erreur = erreurEmail(email);
  if (erreur) throw new ErreurMetier(erreur);
  return normaliserEmail(email);
}

function exigerCode(saisie: string): string {
  const code = nettoyerCode(saisie);
  if (!codeValide(code)) throw new ErreurMetier(tr`Saisissez le code à 6 chiffres reçu par e-mail.`);
  return code;
}

function exigerMotDePasse(motDePasse: string, confirmation?: string): void {
  const erreur = erreurMotDePasse(motDePasse, confirmation);
  if (erreur) throw new ErreurMetier(erreur);
}

/** Création du compte. « confirmation » : un code (ou un lien) a été envoyé pour confirmer l'e-mail. */
export async function creerCompte(email: string, motDePasse: string, confirmation?: string): Promise<'connecte' | 'confirmation'> {
  const adresse = exigerEmail(email);
  exigerMotDePasse(motDePasse, confirmation);
  const data = verifier(await supabase().auth.signUp({ email: adresse, password: motDePasse }));
  return data.session ? 'connecte' : 'confirmation';
}

/** Confirme l'e-mail avec le code reçu après la création du compte ; le compte est alors connecté. */
export async function confirmerInscription(email: string, code: string): Promise<void> {
  verifier(await supabase().auth.verifyOtp({ email: exigerEmail(email), token: exigerCode(code), type: 'signup' }));
}

export async function renvoyerCodeInscription(email: string): Promise<void> {
  verifier(await supabase().auth.resend({ type: 'signup', email: exigerEmail(email) }));
}

export async function connecter(email: string, motDePasse: string): Promise<void> {
  const adresse = exigerEmail(email);
  if (!motDePasse) throw new ErreurMetier(tr`Indiquez le mot de passe du compte.`);
  const { error } = await supabase().auth.signInWithPassword({ email: adresse, password: motDePasse });
  if (error) throw new ErreurMetier(traduire(error.message));
}

/**
 * Mot de passe oublié : envoie un code par e-mail. Le serveur répond de la même façon que le compte
 * existe ou non : on ne révèle pas quels e-mails ont un compte.
 */
export async function demanderReinitialisation(email: string): Promise<void> {
  verifier(await supabase().auth.resetPasswordForEmail(exigerEmail(email)));
}

/** Vérifie le code reçu, puis enregistre le nouveau mot de passe : le compte est connecté. */
export async function reinitialiserMotDePasse(email: string, code: string, motDePasse: string, confirmation: string): Promise<void> {
  const adresse = exigerEmail(email);
  const jeton = exigerCode(code);
  exigerMotDePasse(motDePasse, confirmation);
  verifier(await supabase().auth.verifyOtp({ email: adresse, token: jeton, type: 'recovery' }));
  const { error } = await supabase().auth.updateUser({ password: motDePasse });
  if (error) throw new ErreurMetier(traduire(error.message));
}

/**
 * Changement du mot de passe d'un compte connecté. Si le serveur exige une vérification (connexion
 * ancienne), un code est envoyé par e-mail : on renvoie « code_requis » et l'appel est refait avec le code.
 */
export async function changerMotDePasse(motDePasse: string, confirmation: string, code?: string): Promise<'change' | 'code_requis'> {
  exigerMotDePasse(motDePasse, confirmation);
  const nonce = code ? exigerCode(code) : undefined;
  const { error } = await supabase().auth.updateUser({ password: motDePasse, ...(nonce ? { nonce } : {}) });
  if (!error) return 'change';
  if (!nonce && /reauthenticat|nonce/i.test(error.message)) {
    verifier(await supabase().auth.reauthenticate());
    return 'code_requis';
  }
  throw new ErreurMetier(traduire(error.message));
}

export async function deconnecter(): Promise<void> {
  await supabase().auth.signOut();
}

export interface SauvegardeCloud {
  id: string;
  cree_le: string;
  appareil: string | null;
  version_app: string | null;
  taille: number;
}

/** Mot de passe de chiffrement, gardé dans le coffre du téléphone après une première synchronisation réussie. */
export const CLE_MOT_DE_PASSE = 'onile_mdp_synchronisation';

/**
 * Chiffre toute la base avec le mot de passe de chiffrement, puis l'envoie dans le compte.
 * `seulementSiModifie` : n'envoie rien si les données sont celles du dernier envoi.
 */
export async function synchroniserMaintenant(motDePasseChiffrement: string, seulementSiModifie = false): Promise<void> {
  const db = await getDatabase();
  const sauvegarde = await exporterSauvegarde(db);
  const empreinte = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, donneesComparables(sauvegarde));
  if (seulementSiModifie && empreinte === (await lireParametre('derniere_empreinte'))) return;
  const fichier = JSON.stringify(await chiffrerFichier(JSON.stringify(sauvegarde), motDePasseChiffrement));
  verifier(
    await supabase()
      .from('sauvegardes')
      .insert({ donnees: fichier, taille: fichier.length, appareil: `${(await maisons.active()).nom} · ${Platform.OS} ${Platform.Version}`, version_app: APP_VERSION, schema: SCHEMA_VERSION })
  );
  await db.run('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur', [
    'derniere_synchronisation',
    new Date().toISOString(),
  ]);
  await db.run('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur', [
    'derniere_sauvegarde',
    aujourdhui(),
  ]);
  await db.run('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur', [
    'derniere_empreinte',
    empreinte,
  ]);
}

// shortcut: un envoi automatique par heure au plus (le serveur garde 20 sauvegardes, photos comprises) ; à réduire avec des envois partiels.
const INTERVALLE_ENVOI = 60 * 60_000;
const DELAI_APRES_ECHEC = 10 * 60_000;

let envoiEnCours: Promise<void> | null = null;
let prochainEssai = 0;
/** Maison et compteur d'écritures SQLite au dernier contrôle : évite de relire toute la base quand rien n'a bougé. */
let dernierControle = '';

/**
 * Envoi automatique au retour d'Internet. Sans compte, sans première synchronisation manuelle (mot de passe
 * de chiffrement inconnu) ou sans nouvelle donnée, ne fait rien. N'échoue jamais : nouvel essai plus tard.
 * `sansAttendre` : avant une mise à jour, envoie tout de suite, sans l'intervalle d'une heure.
 */
export function synchroniserAutomatiquement(sansAttendre = false): Promise<void> {
  envoiEnCours ??= (async () => {
    try {
      if (!synchronisationConfiguree() || (!sansAttendre && Date.now() < prochainEssai)) return;
      const derniere = Date.parse((await lireParametre('derniere_synchronisation')) ?? '');
      if (!sansAttendre && Math.abs(Date.now() - derniere) < INTERVALLE_ENVOI) return;
      const etat = async () => {
        const r = await (await getDatabase()).get<{ n: number }>('SELECT total_changes() AS n');
        return `${(await maisons.active()).id}:${r?.n}`;
      };
      if ((await etat()) === dernierControle) return;
      const motDePasse = await SecureStore.getItemAsync(CLE_MOT_DE_PASSE);
      if (!motDePasse || !(await internetDisponible(fetch)) || !(await compteConnecte())) return;
      prochainEssai = Date.now() + DELAI_APRES_ECHEC;
      const avant = await etat();
      await synchroniserMaintenant(motDePasse, true);
      prochainEssai = 0;
      dernierControle = avant;
    } catch {
      // Serveur ou réseau indisponible : les données restent sur le téléphone, la date du dernier envoi reste visible.
    } finally {
      envoiEnCours = null;
    }
  })();
  return envoiEnCours;
}

const CLE_INVITATION = 'compte.invitation_reportee';
const REPORT_INVITATION = 7 * 24 * 60 * 60_000;

/** Proposer un compte : seulement avec Internet, sans compte connecté, et pas dans les 7 jours suivant un « Plus tard ». */
export async function invitationCompte(): Promise<boolean> {
  if (!synchronisationConfiguree()) return false;
  const reportee = Number((await lirePreferences())[CLE_INVITATION] ?? 0);
  if (Date.now() - reportee < REPORT_INVITATION) return false;
  return (await internetDisponible(fetch)) && !(await compteConnecte());
}

export async function reporterInvitationCompte(): Promise<void> {
  await ecrirePreferences({ ...(await lirePreferences()), [CLE_INVITATION]: Date.now() });
}

export async function listerSauvegardesCloud(): Promise<SauvegardeCloud[]> {
  return verifier(
    await supabase().from('sauvegardes').select('id, cree_le, appareil, version_app, taille').order('cree_le', { ascending: false }).limit(20)
  ) as SauvegardeCloud[];
}

/** Télécharge et déchiffre une sauvegarde du compte ; renvoie de quoi confirmer puis restaurer. */
export async function recupererSauvegardeCloud(id: string, motDePasseChiffrement: string) {
  const ligne = verifier(await supabase().from('sauvegardes').select('donnees').eq('id', id).single()) as { donnees: string };
  let brut: unknown;
  try {
    brut = JSON.parse(ligne.donnees);
  } catch {
    throw new ErreurMetier(tr`Sauvegarde illisible.`);
  }
  return preparerRestauration(brut, motDePasseChiffrement);
}

async function lireParametre(cle: string): Promise<string | null> {
  const db = await getDatabase();
  return (await db.get<{ valeur: string }>('SELECT valeur FROM parametres WHERE cle = ?', [cle]))?.valeur ?? null;
}

export const derniereSynchronisation = () => lireParametre('derniere_synchronisation');
