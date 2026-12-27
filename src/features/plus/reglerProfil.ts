import { getDatabase, maisons } from '../../db/client';
import type { SqlDatabase } from '../../db/types';
import { pourMaisonsDuBailleur } from '../../repositories/proprietaireRepository';

/** Applique un réglage du profil à toutes les maisons du même bailleur, pour ne pas le ressaisir dans chacune. */
export async function reglerProfil(action: (db: SqlDatabase) => Promise<unknown>): Promise<void> {
  const toutes = await Promise.all((await maisons.lister()).map((m) => maisons.basePour(m)));
  await pourMaisonsDuBailleur(await getDatabase(), toutes, action);
}
