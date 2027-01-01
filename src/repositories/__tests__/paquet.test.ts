import { creerGestionMaisons } from '../../db/maisons';
import type { SqlDatabase } from '../../db/types';
import { createMigratedDatabase } from '../../db/__tests__/nodeDatabase';
import { creerLogement, listerLogements } from '../logementRepository';
import { exporterPaquet, paquetComparable, restaurerPaquet, validerPaquet } from '../paquetRepository';
import { enregistrerProprietaire } from '../proprietaireRepository';
import { exporterSauvegarde } from '../sauvegardeRepository';

function telephone() {
  const bases = new Map<string, Promise<SqlDatabase>>();
  const stockage = new Map<string, string>();
  return creerGestionMaisons({
    fichierPrincipal: 'principale.db',
    ouvrir: (f: string) => {
      if (!bases.has(f)) bases.set(f, createMigratedDatabase());
      return bases.get(f)!;
    },
    fermer: async () => undefined,
    supprimerFichier: async (f: string) => void bases.delete(f),
    lire: async (c: string) => stockage.get(c) ?? null,
    ecrire: async (c: string, v: string) => void stockage.set(c, v),
  });
}

const loger = (db: SqlDatabase, reference: string) => creerLogement(db, { reference, type: 'autre', loyer_indicatif: 10000, toilettes: 0 });
const parametre = async (db: SqlDatabase, cle: string) => (await db.get<{ valeur: string }>('SELECT valeur FROM parametres WHERE cle = ?', [cle]))?.valeur;
const poser = (db: SqlDatabase, cle: string, valeur: string) => db.run('INSERT OR REPLACE INTO parametres (cle, valeur) VALUES (?, ?)', [cle, valeur]);
const references = async (db: SqlDatabase) => (await listerLogements(db)).map((l) => l.reference);

async function troisMaisons() {
  const g = telephone();
  await enregistrerProprietaire(await g.base(), { nom: 'Imdad', telephone: '01', adresse: 'Cotonou' });
  await g.renommer('principale', 'Akpakpa');
  await loger(await g.base(), 'A1');
  await poser(await g.base(), 'supabase:session', 'ancien téléphone');
  for (const nom of ['Calavi', 'Porto-Novo']) await loger(await g.basePour(await g.creer(nom)), nom[0] + '1');
  return g;
}

test('un seul paquet remet toutes les maisons sur un téléphone neuf, sans reprendre la session du compte', async () => {
  const paquet = JSON.parse(JSON.stringify(await exporterPaquet(await troisMaisons())));
  const neuf = telephone();
  await poser(await neuf.base(), 'supabase:session', 'nouveau téléphone');

  const resume = await validerPaquet(neuf, paquet);
  expect(resume).toMatchObject({ logements: 3, remplacees: ['Ma maison'], ajoutees: ['Calavi', 'Porto-Novo'] });
  await restaurerPaquet(neuf, paquet);

  const liste = await neuf.lister();
  expect(liste.map((m) => m.nom)).toEqual(['Akpakpa', 'Calavi', 'Porto-Novo']);
  expect(new Set(liste.map((m) => m.fichier)).size).toBe(3);
  expect(await Promise.all(liste.map(async (m) => references(await neuf.basePour(m))))).toEqual([['A1'], ['C1'], ['P1']]);
  expect(await parametre(await neuf.baseApplication(), 'supabase:session')).toBe('nouveau téléphone');

  // Une seconde restauration remplace les mêmes maisons, elle n'en ajoute pas.
  await restaurerPaquet(neuf, paquet);
  expect(await neuf.lister()).toHaveLength(3);
});

test('une maison remplie absente du paquet reste intacte ; un paquet abîmé ne change rien', async () => {
  const source = await troisMaisons();
  const paquet = JSON.parse(JSON.stringify(await exporterPaquet(source)));
  const g = telephone();
  await loger(await g.base(), 'X9');
  const abime = JSON.parse(JSON.stringify(paquet));
  abime.maisons[2].sauvegarde = { format: 'autre' };
  await expect(restaurerPaquet(g, abime)).rejects.toThrow();
  expect(await g.lister()).toHaveLength(1);

  await restaurerPaquet(g, paquet);
  expect((await g.lister()).map((m) => m.nom)).toEqual(['Ma maison', 'Akpakpa', 'Calavi', 'Porto-Novo']);
  expect(await references(await g.base())).toEqual(['X9']);

  // Un identifiant venu du fichier ne choisit jamais un chemin.
  const pirate = { ...paquet, maisons: [{ ...paquet.maisons[1], id: 'm/../../x', nom: 'Pirate' }] };
  await restaurerPaquet(g, pirate);
  expect((await g.lister()).at(-1)!.fichier).toMatch(/^onile-maison-m[a-z0-9]+\.db$/);
});

test('une ancienne sauvegarde d’une seule maison va dans la maison ouverte', async () => {
  const source = await troisMaisons();
  const ancienne = JSON.parse(JSON.stringify(await exporterSauvegarde(await source.base())));
  const g = await troisMaisons();
  await g.changer((await g.lister())[1].id);
  expect((await restaurerPaquet(g, ancienne)).remplacees).toEqual(['Calavi']);
  expect(await references(await g.base())).toEqual(['A1']);
  expect(await g.lister()).toHaveLength(3);
});

test('le compte suit quand la première maison est supprimée, et la comparaison voit chaque maison', async () => {
  const g = await troisMaisons();
  const avant = paquetComparable(await exporterPaquet(g));
  expect(paquetComparable(await exporterPaquet(g))).toBe(avant);
  await loger(await g.basePour((await g.lister())[2]), 'P2');
  expect(paquetComparable(await exporterPaquet(g))).not.toBe(avant);
  await g.changer((await g.lister())[1].id);
  await g.supprimer('principale');
  expect(await parametre(await g.baseApplication(), 'supabase:session')).toBe('ancien téléphone');
});
