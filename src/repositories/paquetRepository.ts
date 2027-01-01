/**
 * Une seule sauvegarde pour toute l'application : le paquet contient l'export de chaque maison.
 * Une ancienne sauvegarde (une seule maison) reste restaurable, dans la maison ouverte.
 */
import type { GestionMaisons, Maison } from '../db/maisons';
import { ErreurMetier } from '../domain/erreurs';
import { tr } from '../i18n';
import { donneesComparables, exporterSauvegarde, restaurerSauvegarde, validerSauvegarde, type ResumeSauvegarde, type Sauvegarde } from './sauvegardeRepository';

export const FORMAT_PAQUET = 'onile-maisons';

export interface Paquet {
  format: typeof FORMAT_PAQUET;
  version: 1;
  exportee_le: string;
  maisons: { id: string; nom: string; sauvegarde: Sauvegarde }[];
}

/** Totaux de toutes les maisons, avec les maisons du téléphone qui seront remplacées et celles qui seront ajoutées. */
export interface ResumePaquet extends ResumeSauvegarde {
  remplacees: string[];
  ajoutees: string[];
}

export async function exporterPaquet(g: GestionMaisons): Promise<Paquet> {
  const maisons: Paquet['maisons'] = [];
  for (const m of await g.lister()) maisons.push({ id: m.id, nom: m.nom, sauvegarde: await exporterSauvegarde(await g.basePour(m)) });
  return { format: FORMAT_PAQUET, version: 1, exportee_le: new Date().toISOString(), maisons };
}

export const paquetComparable = (p: Paquet) => JSON.stringify(p.maisons.map((m) => [m.id, m.nom, donneesComparables(m.sauvegarde)]));

interface Destination {
  id?: string;
  nom: string;
  /** Maison du téléphone à remplacer ; absente : maison à ajouter. */
  cible: Maison | null;
  sauvegarde: unknown;
}

const memeNom = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

async function estVide(g: GestionMaisons, m: Maison): Promise<boolean> {
  const r = await (await g.basePour(m)).get<{ n: number }>(
    'SELECT (SELECT count(*) FROM logements) + (SELECT count(*) FROM locataires) + (SELECT count(*) FROM mouvements_financiers) AS n'
  );
  return !r?.n;
}

/** Maison du même nom, sinon la même maison renommée depuis, sinon la maison vide d'un téléphone neuf. */
async function destinations(g: GestionMaisons, brut: unknown): Promise<Destination[]> {
  const p = brut as Partial<Paquet> | null;
  if (p?.format !== FORMAT_PAQUET) {
    const active = await g.active();
    return [{ nom: active.nom, cible: active, sauvegarde: brut }];
  }
  if (p.version !== 1) throw new ErreurMetier(tr`Version de sauvegarde non prise en charge.`);
  if (!Array.isArray(p.maisons) || !p.maisons.length || p.maisons.some((m) => !m || typeof m.nom !== 'string' || !m.nom.trim() || typeof m.id !== 'string')) {
    throw new ErreurMetier(tr`Sauvegarde incomplète.`);
  }
  const libres = await g.lister();
  const prendre = (trouvee: Maison | undefined) => {
    if (trouvee) libres.splice(libres.indexOf(trouvee), 1);
    return trouvee ?? null;
  };
  const resultat: Destination[] = p.maisons.map((m) => ({ id: m.id, nom: m.nom.trim(), cible: prendre(libres.find((x) => memeNom(x.nom, m.nom))), sauvegarde: m.sauvegarde }));
  for (const [i, m] of p.maisons.entries()) {
    // « principale » est l'identifiant de la première maison de tout téléphone : il ne prouve rien.
    if (!resultat[i].cible && m.id !== 'principale') resultat[i].cible = prendre(libres.find((x) => x.id === m.id));
  }
  for (const d of resultat.filter((x) => !x.cible)) {
    for (const m of libres) {
      if (await estVide(g, m)) {
        d.cible = prendre(m);
        break;
      }
    }
  }
  return resultat;
}

export async function validerPaquet(g: GestionMaisons, brut: unknown): Promise<ResumePaquet> {
  const total: ResumePaquet = { exportee_le: '', proprietaire: null, logements: 0, locataires: 0, paiements: 0, factures: 0, mouvements: 0, remplacees: [], ajoutees: [] };
  // Toutes les bases ont le même schéma : celle de la maison ouverte suffit pour contrôler les colonnes.
  const db = await g.base();
  for (const d of await destinations(g, brut)) {
    const { resume } = await validerSauvegarde(db, d.sauvegarde);
    total.exportee_le ||= resume.exportee_le;
    total.proprietaire ??= resume.proprietaire;
    for (const c of ['logements', 'locataires', 'paiements', 'factures', 'mouvements'] as const) total[c] += resume[c];
    if (d.cible) total.remplacees.push(d.cible.nom);
    else total.ajoutees.push(d.nom);
  }
  return total;
}

/**
 * Restaure chaque maison du paquet. Tout est vérifié avant la première écriture, puis chaque maison est
 * remplacée en une seule transaction. Les maisons du téléphone absentes du paquet ne sont pas touchées.
 */
export async function restaurerPaquet(g: GestionMaisons, brut: unknown, avant: (m: Maison) => Promise<void> = async () => undefined): Promise<ResumePaquet> {
  const resume = await validerPaquet(g, brut);
  for (const d of await destinations(g, brut)) {
    const maison = d.cible ?? (await g.creer(d.nom, d.id));
    await avant(maison);
    await restaurerSauvegarde(await g.basePour(maison), d.sauvegarde);
    if (maison.nom !== d.nom) await g.renommer(maison.id, d.nom);
  }
  return resume;
}

/** Ce que la restauration va changer, à afficher avant de confirmer. */
export const texteMaisons = (r: ResumePaquet) =>
  [
    r.remplacees.length ? tr`Remplacée(s) sur ce téléphone : ${r.remplacees.join(', ')}.` : '',
    r.ajoutees.length ? tr`Ajoutée(s) : ${r.ajoutees.join(', ')}.` : '',
    tr`Les autres maisons du téléphone ne changent pas.`,
  ]
    .filter(Boolean)
    .join(' ');
