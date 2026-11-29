/**
 * Compteurs suivis par le propriétaire : électricité (kWh) et eau (m³). Les deux se gèrent de la même
 * manière (crédit acheté, relevés, index de coupure) ; seuls les mots et l'unité changent.
 */
export type Compteur = 'electricite' | 'eau';

export interface DescriptionCompteur {
  /** « Électricité », « Eau ». */
  nom: string;
  /** « l’électricité », « l’eau ». */
  le: string;
  /** « d’électricité », « d’eau ». */
  de: string;
  unite: 'kWh' | 'm³';
  /** Ce qui s'arrête à l'index de coupure. */
  coupure: string;
  /** Code de la catégorie de trésorerie des ventes. */
  categorie: 'electricite' | 'eau';
  /** Paramètres : prix par défaut, seuil de stock bas, chiffres après la virgule. */
  parametres: {
    prix: 'prix_kwh_defaut' | 'prix_m3_defaut';
    seuil: 'seuil_kwh_bas' | 'seuil_m3_bas';
    decimales: 'decimales_electricite' | 'decimales_eau';
  };
}

export const COMPTEURS: Record<Compteur, DescriptionCompteur> = {
  electricite: {
    nom: 'Électricité',
    le: 'l’électricité',
    de: 'd’électricité',
    unite: 'kWh',
    coupure: 'le courant',
    categorie: 'electricite',
    parametres: { prix: 'prix_kwh_defaut', seuil: 'seuil_kwh_bas', decimales: 'decimales_electricite' },
  },
  eau: {
    nom: 'Eau',
    le: 'l’eau',
    de: 'd’eau',
    unite: 'm³',
    coupure: 'l’eau',
    categorie: 'eau',
    parametres: { prix: 'prix_m3_defaut', seuil: 'seuil_m3_bas', decimales: 'decimales_eau' },
  },
};

export const estCompteur = (v: unknown): v is Compteur => v === 'electricite' || v === 'eau';

/** Nombre lisible à la française : 362,3. */
export const formatIndex = (n: number) => String(n).replace('.', ',');

/** Quantité avec son unité : « 12,5 kWh », « 3 m³ ». */
export const formatQuantite = (n: number, compteur: Compteur = 'electricite') =>
  `${formatIndex(Math.round(n * 10) / 10)} ${COMPTEURS[compteur].unite}`;
