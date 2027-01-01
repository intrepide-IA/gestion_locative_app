import { getDatabase, maisons } from '../../db/client';
import type { SqlDatabase } from '../../db/types';
import { pourMaisonsDuBailleur } from '../../repositories/proprietaireRepository';

/** Applique un réglage du profil à toutes les maisons du même bailleur, pour ne pas le ressaisir dans chacune. */
export async function reglerProfil(action: (db: SqlDatabase) => Promise<unknown>): Promise<void> {
  const toutes = await Promise.all((await maisons.lister()).map((m) => maisons.basePour(m)));
  await pourMaisonsDuBailleur(await getDatabase(), toutes, action);
}

/** Applique un réglage de l'application à toutes les maisons, quel que soit leur propriétaire. */
export async function reglerPartout(action: (db: SqlDatabase) => Promise<unknown>): Promise<void> {
  const active = await getDatabase();
  await action(active);
  for (const m of await maisons.lister()) {
    const db = await maisons.basePour(m);
    if (db !== active) await action(db);
  }
}
