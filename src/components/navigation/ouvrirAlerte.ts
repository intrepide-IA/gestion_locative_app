import type { TypeAlerte } from '../../domain/rappels';

export interface CibleAlerte {
  type: TypeAlerte;
  locataireId?: number;
  contratId?: number;
}

/** Écran où l'on agit sur l'alerte : fiche du locataire, compteur, mise à jour ou sauvegarde. */
export function destinationAlerte(a: CibleAlerte): [ecran: string, params?: object] {
  if (a.type === 'loyer' || a.type === 'fin_contrat')
    return ['Main', a.locataireId ? { screen: 'Tenants', params: { ouvrir: a.locataireId } } : { screen: 'Invoices' }];
  if (a.type === 'electricite') return ['Electricite', a.contratId ? { ouvrir: a.contratId } : undefined];
  return [a.type === 'mise_a_jour' ? 'Parametres' : 'Sauvegarde'];
}
