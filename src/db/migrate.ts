import { MIGRATIONS, type Migration } from './schema';
import type { SqlDatabase } from './types';
import { tr } from '../i18n';

export async function getSchemaVersion(db: SqlDatabase): Promise<number> {
  const row = await db.get<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/**
 * Applique les migrations manquantes, chacune dans sa propre transaction :
 * un échec annule la migration en cours et laisse la base à la version précédente.
 * `avant` : appelé une fois, seulement si une base déjà utilisée va être modifiée (copie de sécurité).
 */
export async function migrate(
  db: SqlDatabase,
  migrations: readonly Migration[] = MIGRATIONS,
  avant?: (version: number) => Promise<void>
): Promise<number> {
  let version = await getSchemaVersion(db);
  const latest = migrations.length ? migrations[migrations.length - 1].version : 0;
  if (version > latest) {
    throw new Error(tr`Base en version ${version}, plus récente que l'application (${latest}).`);
  }
  if (avant && version > 0 && version < latest) await avant(version);
  for (const migration of migrations) {
    if (migration.version <= version) continue;
    if (migration.version !== version + 1) {
      throw new Error(tr`Migration ${version + 1} manquante.`);
    }
    await db.transaction(async (tx) => {
      await tx.exec(migration.sql);
      await tx.exec(`PRAGMA user_version = ${migration.version}`);
    });
    version = migration.version;
  }
  return version;
}
