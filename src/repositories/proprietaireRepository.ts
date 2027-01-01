import type { SqlDatabase } from '../db/types';
import { tr } from '../i18n';

export type TypeCompte = 'proprietaire' | 'agence';
export type ModeleRecu = 'onile' | 'quittance' | 'carnet';
export type ModeleElectricite = 'simple' | 'complet';

export interface ProfilProprietaire {
  nom: string;
  telephone: string | null;
  adresse: string | null;
  type_compte?: TypeCompte;
  /** Informations d'agence, imprimées seulement pour un compte agence. */
  rccm?: string | null;
  ifu?: string | null;
  autres_telephones?: string | null;
}

export interface Proprietaire extends ProfilProprietaire {
  id: 1;
  type_compte: TypeCompte;
  /** Logo ou photo (image « data: »), en tête des documents. */
  logo_uri: string | null;
  /** Cachet (image « data: » sans fond). */
  cachet: string | null;
  /** Endroit où se trouve cette maison : propre à chaque maison, jamais recopié. */
  adresse_maison: string | null;
  /** Compte agence : propriétaire de cette maison. Propre à chaque maison, jamais recopié. */
  proprietaire_maison: string | null;
  modele_recu: ModeleRecu;
  modele_electricite: ModeleElectricite;
  /** Signature du bailleur (image « data: »), apposée sur les contrats, reçus et factures. */
  signature: string | null;
  solde_initial: number;
  cree_le: string;
}

export async function getProprietaire(db: SqlDatabase): Promise<Proprietaire | null> {
  return db.get<Proprietaire>('SELECT * FROM proprietaire WHERE id = 1');
}

const nettoyer = (valeur: string | null | undefined) => {
  const v = valeur?.trim();
  return v ? v : null;
};

/** Crée ou met à jour l'unique profil propriétaire. Les champs non fournis gardent leur valeur. */
export async function enregistrerProprietaire(
  db: SqlDatabase,
  profil: ProfilProprietaire,
  maintenant: () => string = () => new Date().toISOString()
): Promise<Proprietaire> {
  const nom = profil.nom.trim();
  if (!nom) throw new Error(tr`Le nom du propriétaire est obligatoire.`);
  const actuel = await getProprietaire(db);
  const garder = (valeur: string | null | undefined, ancien: string | null | undefined) => (valeur === undefined ? (ancien ?? null) : nettoyer(valeur));
  await db.run(
    `INSERT INTO proprietaire (id, nom, telephone, adresse, type_compte, rccm, ifu, autres_telephones, cree_le) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET nom = excluded.nom, telephone = excluded.telephone, adresse = excluded.adresse,
       type_compte = excluded.type_compte, rccm = excluded.rccm, ifu = excluded.ifu, autres_telephones = excluded.autres_telephones`,
    [
      nom,
      nettoyer(profil.telephone),
      nettoyer(profil.adresse),
      profil.type_compte ?? actuel?.type_compte ?? 'proprietaire',
      garder(profil.rccm, actuel?.rccm),
      garder(profil.ifu, actuel?.ifu),
      garder(profil.autres_telephones, actuel?.autres_telephones),
      maintenant(),
    ]
  );
  return (await getProprietaire(db))!;
}

const COLONNES_IMAGE = { signature: 'signature', logo: 'logo_uri', cachet: 'cachet' } as const;
export type ImageProfil = keyof typeof COLONNES_IMAGE;

/** Enregistre (image « data: » PNG, JPEG ou SVG) ou retire (null) la signature, le logo ou le cachet. */
export async function definirImage(db: SqlDatabase, laquelle: ImageProfil, image: string | null): Promise<void> {
  if (image !== null && !/^data:image\/(png|jpeg|svg\+xml);/.test(image)) throw new Error(tr`Image invalide.`);
  await db.run(`UPDATE proprietaire SET ${COLONNES_IMAGE[laquelle]} = ? WHERE id = 1`, [image]);
}

export async function definirAdresseMaison(db: SqlDatabase, adresse: string): Promise<void> {
  await db.run('UPDATE proprietaire SET adresse_maison = ? WHERE id = 1', [nettoyer(adresse)]);
}

export async function definirProprietaireMaison(db: SqlDatabase, nom: string): Promise<void> {
  await db.run('UPDATE proprietaire SET proprietaire_maison = ? WHERE id = 1', [nettoyer(nom)]);
}

export async function definirModeles(db: SqlDatabase, recu: ModeleRecu, electricite: ModeleElectricite): Promise<void> {
  await db.run('UPDATE proprietaire SET modele_recu = ?, modele_electricite = ? WHERE id = 1', [recu, electricite]);
}

/**
 * Applique un réglage du profil à la maison ouverte et aux autres maisons du même bailleur.
 * Une maison au nom d'un autre bailleur garde son propre profil.
 */
export async function pourMaisonsDuBailleur(active: SqlDatabase, toutes: SqlDatabase[], action: (db: SqlDatabase) => Promise<unknown>): Promise<void> {
  const nom = (await getProprietaire(active))?.nom;
  const autres: SqlDatabase[] = [];
  for (const db of toutes) {
    if (db !== active && nom && (await getProprietaire(db))?.nom === nom) autres.push(db);
  }
  await action(active);
  for (const db of autres) await action(db);
}

export const definirSignature = (db: SqlDatabase, image: string | null) => definirImage(db, 'signature', image);
