/** Mois réglés par un paiement, tels qu'ils sont écrits sur les reçus et dans les messages. */
import { langueCourante, tr } from '../i18n';
import { formatMois } from './format';

export interface LigneLoyer {
  annee: number;
  mois: number;
  montant?: number;
  /** Mois entier (par défaut), début de paiement d'un mois, ou complément d'un mois déjà entamé. */
  part?: 'entier' | 'acompte' | 'solde';
}

/** Part d'un mois réglée par `montant`, sachant ce qui était déjà versé avant. */
export function partDuMois(montant: number, dejaPaye: number, du: number): NonNullable<LigneLoyer['part']> {
  if (dejaPaye + montant < du) return 'acompte';
  return dejaPaye > 0 ? 'solde' : 'entier';
}

const de = (texte: string) => langueCourante() === 'en' ? texte : (/^[aeiouyâéèêô]/i.test(texte) ? `d’${texte}` : `de ${texte}`);

export function libelleLigneLoyer(l: LigneLoyer): string {
  const mois = formatMois(l.mois, l.annee);
  if (l.part === 'acompte') return tr`Acompte sur ${mois}`;
  if (l.part === 'solde') return tr`Solde ${de(mois)}`;
  return tr`Loyer ${de(mois)}`;
}

/** Les mois entiers qui se suivent sont regroupés : « Loyer de novembre 2026 à janvier 2027 (3 mois) ». */
export function regrouperMois(lignes: LigneLoyer[]): { libelle: string; montant: number }[] {
  const entier = (l: LigneLoyer) => !l.part || l.part === 'entier';
  const rang = (l: LigneLoyer) => l.annee * 12 + l.mois;
  const groupes: LigneLoyer[][] = [];
  for (const l of lignes) {
    const groupe = groupes[groupes.length - 1];
    const precedent = groupe?.[groupe.length - 1];
    if (precedent && entier(precedent) && entier(l) && rang(l) === rang(precedent) + 1) groupe.push(l);
    else groupes.push([l]);
  }
  return groupes.map((g) => {
    const fin = g[g.length - 1];
    return {
      libelle: g.length === 1 ? libelleLigneLoyer(fin) : tr`${libelleLigneLoyer(g[0])} à ${formatMois(fin.mois, fin.annee)} (${g.length} mois)`,
      montant: g.reduce((s, l) => s + (l.montant ?? 0), 0),
    };
  });
}

/** Un mois réglé en plusieurs versements ne donne qu'une ligne. */
export function fusionnerMois(lignes: LigneLoyer[]): LigneLoyer[] {
  const parMois = new Map<number, LigneLoyer>();
  for (const l of lignes) {
    const rang = l.annee * 12 + l.mois;
    const x = parMois.get(rang);
    if (!x) parMois.set(rang, { ...l });
    else {
      const parts = [x.part, l.part];
      const solde = parts.includes('solde');
      parMois.set(rang, { ...x, montant: (x.montant ?? 0) + (l.montant ?? 0), part: solde && parts.includes('acompte') ? 'entier' : solde ? 'solde' : 'acompte' });
    }
  }
  return [...parMois.entries()].sort(([a], [b]) => a - b).map(([, l]) => l);
}

/** Mois à venir (dans l'ordre) couverts par une avance, après `dejaPris` déjà couvert par des paiements plus anciens. */
export function repartirAvance(futurs: { annee: number; mois: number; montant: number }[], dejaPris: number, montant: number): { lignes: LigneLoyer[]; reste: number } {
  const lignes: LigneLoyer[] = [];
  let avant = dejaPris;
  let reste = montant;
  for (const f of futurs) {
    if (reste <= 0) break;
    const dejaPaye = Math.min(avant, f.montant);
    avant -= dejaPaye;
    const part = Math.min(reste, f.montant - dejaPaye);
    if (part <= 0) continue;
    lignes.push({ annee: f.annee, mois: f.mois, montant: part, part: partDuMois(part, dejaPaye, f.montant) });
    reste -= part;
  }
  return { lignes, reste };
}
