import { lireSuivi } from '../repositories/parametresRepository';
import { useRessource } from './useRessource';

/** Compteurs gérés par le bailleur ; tout s'affiche tant que le réglage n'est pas lu. */
export const useSuivi = () => useRessource(lireSuivi, { electricite: true, eau: true }).donnees;
