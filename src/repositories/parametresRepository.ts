import type { SqlDatabase } from '../db/types';
import { tr } from '../i18n';

export type CleParametreNombre =
  | 'jour_echeance_defaut'
  | 'prix_kwh_defaut'
  | 'seuil_kwh_bas'
  | 'delai_verrouillage_secondes'
  | 'prix_m3_defaut'
  | 'seuil_m3_bas'
  /** Chiffres après la virgule affichés par les compteurs (ignorés à la lecture d'une photo). */
  | 'decimales_electricite'
  | 'decimales_eau'
  /** Jour de paiement commun à tous les locataires (0 : chacun le sien). */
  | 'jour_commun'
  /** 1 : l'application suit le compteur et les ventes ; 0 : chacun a son propre compteur. */
  | 'suivi_electricite'
  | 'suivi_eau';

const DEFAUTS: Record<CleParametreNombre, number> = {
  jour_echeance_defaut: 5,
  prix_kwh_defaut: 250,
  seuil_kwh_bas: 5,
  delai_verrouillage_secondes: 120,
  prix_m3_defaut: 600,
  seuil_m3_bas: 1,
  decimales_electricite: 1,
  decimales_eau: 3,
  jour_commun: 0,
  suivi_electricite: 1,
  suivi_eau: 1,
};

export async function lireParametreNombre(db: SqlDatabase, cle: CleParametreNombre): Promise<number> {
  const row = await db.get<{ valeur: string }>('SELECT valeur FROM parametres WHERE cle = ?', [cle]);
  const n = Number(row?.valeur);
  return row && Number.isFinite(n) ? n : DEFAUTS[cle];
}

/** Enregistre un réglage numérique (entier positif ou nul). */
/** Compteurs que le bailleur gère : chacun peut être laissé aux locataires (compteurs personnels). */
export async function lireSuivi(db: SqlDatabase): Promise<{ electricite: boolean; eau: boolean }> {
  const [electricite, eau] = [await lireParametreNombre(db, 'suivi_electricite'), await lireParametreNombre(db, 'suivi_eau')];
  return { electricite: electricite === 1, eau: eau === 1 };
}

export async function ecrireParametreNombre(db: SqlDatabase, cle: CleParametreNombre, valeur: number): Promise<void> {
  if (!Number.isInteger(valeur) || valeur < 0) throw new Error(tr`Valeur invalide pour ${cle}.`);
  await db.run('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur', [cle, String(valeur)]);
}
