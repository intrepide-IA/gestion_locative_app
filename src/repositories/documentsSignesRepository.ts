import type { SqlDatabase } from '../db/types';
import { ErreurMetier } from '../domain/erreurs';
import { tr } from '../i18n';

/** Contrat ou état des lieux signé sur papier, hors de l'application, puis réimporté. */
export type TypeSigne = 'contrat' | 'entree' | 'sortie';

export interface DocumentSigne {
  signe_le: string;
  format: 'photos' | 'pdf';
  pages: number;
  /** Poids enregistré, en caractères. */
  taille: number;
}

export const PAGES_SIGNEES_MAX = 15;
export const TAILLE_MAX = 4_000_000;
// shortcut: chaque sauvegarde en ligne contient tout (20 Mo chiffrés au plus) ; à relever quand les fichiers partiront à part.
export const TOTAL_MAX = 10_000_000;

/** « /9j/ » et « JVBERi0 » : premiers octets réels d'un JPEG et d'un PDF. */
const PHOTO = /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/;
const PDF = /^data:application\/pdf;base64,JVBERi0[A-Za-z0-9+/]+={0,2}$/;

export async function getDocumentSigne(db: SqlDatabase, contratId: number, type: TypeSigne): Promise<DocumentSigne | null> {
  return (
    (await db.get<DocumentSigne>(
      'SELECT signe_le, format, pages, length(contenu) AS taille FROM documents_signes WHERE contrat_id = ? AND type = ?',
      [contratId, type]
    )) ?? null
  );
}

export async function lireContenuSigne(db: SqlDatabase, contratId: number, type: TypeSigne) {
  const l = await db.get<{ format: 'photos' | 'pdf'; contenu: string }>('SELECT format, contenu FROM documents_signes WHERE contrat_id = ? AND type = ?', [contratId, type]);
  if (!l) throw new ErreurMetier(tr`Ce document signé n’existe plus.`);
  return { format: l.format, fichiers: JSON.parse(l.contenu) as string[] };
}

export async function enregistrerDocumentSigne(
  db: SqlDatabase,
  contratId: number,
  type: TypeSigne,
  fichiers: string[],
  signeLe: string
): Promise<void> {
  const pdf = fichiers.length === 1 && PDF.test(fichiers[0]);
  if (!fichiers.length || (!pdf && !fichiers.every((f) => PHOTO.test(f)))) throw new ErreurMetier(tr`Choisissez des photos ou un fichier PDF.`);
  if (fichiers.length > PAGES_SIGNEES_MAX) throw new ErreurMetier(tr`${PAGES_SIGNEES_MAX} pages au maximum.`);
  const contenu = JSON.stringify(fichiers);
  if (contenu.length > TAILLE_MAX) throw new ErreurMetier(tr`Document trop lourd (3 Mo au maximum). Importez moins de pages ou un PDF plus léger.`);
  const autres = await db.get<{ total: number | null }>('SELECT SUM(length(contenu)) AS total FROM documents_signes WHERE NOT (contrat_id = ? AND type = ?)', [contratId, type]);
  if ((autres?.total ?? 0) + contenu.length > TOTAL_MAX)
    throw new ErreurMetier(tr`Plus assez de place pour les documents papier de cette maison. Supprimez-en un ancien après l’avoir enregistré ailleurs.`);
  await db.run(
    `INSERT INTO documents_signes (contrat_id, type, signe_le, format, pages, contenu, cree_le) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (contrat_id, type) DO UPDATE SET signe_le = excluded.signe_le, format = excluded.format, pages = excluded.pages,
       contenu = excluded.contenu, cree_le = excluded.cree_le`,
    [contratId, type, signeLe, pdf ? 'pdf' : 'photos', fichiers.length, contenu, new Date().toISOString()]
  );
}

export async function supprimerDocumentSigne(db: SqlDatabase, contratId: number, type: TypeSigne): Promise<void> {
  await db.run('DELETE FROM documents_signes WHERE contrat_id = ? AND type = ?', [contratId, type]);
}
