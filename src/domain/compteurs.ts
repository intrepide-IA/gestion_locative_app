/**
 * Compteurs suivis par le propriétaire : électricité (kWh) et eau (m³). Les deux se gèrent de la même
 * manière (crédit acheté, relevés, index de coupure) ; seuls les mots et l'unité changent.
 */
import { langueCourante, tr } from '../i18n';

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

// Accesseurs : le mot suit la langue au moment où on le lit.
export const COMPTEURS: Record<Compteur, DescriptionCompteur> = {
  electricite: {
    get nom() {
      return tr`Électricité`;
    },
    get le() {
      return tr`l’électricité`;
    },
    get de() {
      return tr`d’électricité`;
    },
    unite: 'kWh',
    get coupure() {
      return tr`le courant`;
    },
    categorie: 'electricite',
    parametres: { prix: 'prix_kwh_defaut', seuil: 'seuil_kwh_bas', decimales: 'decimales_electricite' },
  },
  eau: {
    get nom() {
      return tr`Eau`;
    },
    get le() {
      return tr`l’eau`;
    },
    get de() {
      return tr`d’eau`;
    },
    unite: 'm³',
    get coupure() {
      return tr`l’eau`;
    },
    categorie: 'eau',
    parametres: { prix: 'prix_m3_defaut', seuil: 'seuil_m3_bas', decimales: 'decimales_eau' },
  },
};

export const estCompteur = (v: unknown): v is Compteur => v === 'electricite' || v === 'eau';

/** Nombre lisible : 362,3 (362.3 en anglais). */
export const formatIndex = (n: number) => (langueCourante() === 'en' ? String(n) : String(n).replace('.', ','));

/** Quantité avec son unité : « 12,5 kWh », « 3 m³ ». */
export const formatQuantite = (n: number, compteur: Compteur = 'electricite') =>
  `${formatIndex(Math.round(n * 10) / 10)} ${COMPTEURS[compteur].unite}`;
