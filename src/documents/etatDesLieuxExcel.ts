/**
 * Fiche d'état des lieux modifiable (Excel, une page A4) : vide, ou déjà remplie avec ce que l'application connaît.
 * Les lignes, les colonnes et les textes se changent librement dans Excel avant d'imprimer et de signer sur papier.
 */
import { formatDate } from '../domain/format';
import { ELEMENTS_ETAT, type EtatDesLieux, type Note } from '../repositories/etatDesLieuxRepository';
import type { DonneesEtatDesLieux } from './etatDesLieux';
import { avecLangue, langueCourante, tr } from '../i18n';
import { cellule, classeurXlsx, lettreColonne } from './tableur';

const LARGEURS = [29, 8, 8, 9, 8, 8, 9, 24];
const NOTES: Note[] = ['bon', 'moyen', 'mauvais'];
const LIGNES_LIBRES = 4;

/** Grille vide (null) : dans la langue de l'application. */
export const etatDesLieuxXlsx = (d: DonneesEtatDesLieux | null): Uint8Array => avecLangue(d ? d.langue : langueCourante(), () => rediger(d));

function rediger(d: DonneesEtatDesLieux | null): Uint8Array {
  const rangs: string[] = [];
  const fusions: string[] = [];
  let r = 0;
  /** `blocs` : [première colonne, dernière colonne, texte, style] ; plusieurs colonnes = cellules fusionnées. */
  const ligne = (hauteur: number, blocs: [number, number, string, number][]) => {
    r++;
    const cellules = blocs.flatMap(([de, a, texte, style]) => {
      if (a > de) fusions.push(`${lettreColonne(de)}${r}:${lettreColonne(a)}${r}`);
      return Array.from({ length: a - de + 1 }, (_, i) => cellule(`${lettreColonne(de + i)}${r}`, i ? '' : texte, 'texte', style));
    });
    rangs.push(`<row r="${r}" ht="${hauteur}" customHeight="1">${cellules.join('')}</row>`);
  };
  const jour = (e: EtatDesLieux | null | undefined) => (e ? formatDate(e.date_etat) : '');

  ligne(28, [[0, 7, tr`FICHE D’ÉTAT DES LIEUX (ENTRÉE / SORTIE)`, 13]]);
  ligne(20, [[0, 0, tr`Adresse de la maison`, 8], [1, 7, d?.adresse ?? '', 9]]);
  ligne(20, [[0, 0, tr`Logement`, 8], [1, 7, d?.logement ?? '', 9]]);
  ligne(20, [[0, 0, tr`Propriétaire ou agence`, 8], [1, 7, d?.proprietaire ?? '', 9]]);
  ligne(20, [[0, 0, tr`Locataire`, 8], [1, 7, d?.locataire ?? '', 9]]);
  ligne(20, [
    [0, 0, tr`Date d’entrée`, 8],
    [1, 3, jour(d?.entree) || (d ? formatDate(d.dateEntree) : ''), 9],
    [4, 6, tr`Date de sortie`, 8],
    [7, 7, jour(d?.sortie), 9],
  ]);
  ligne(8, []);
  ligne(17, [[0, 0, tr`Élément`, 10], [1, 3, tr`ENTRÉE`, 10], [4, 6, tr`SORTIE`, 10], [7, 7, tr`Remarques`, 10]]);
  const entete = r;
  ligne(17, [[0, 0, '', 10], ...[1, 4].flatMap((c) => ['Bon', 'Moyen', 'Mauvais'].map((t, i): [number, number, string, number] => [c + i, c + i, tr(t), 10])), [7, 7, '', 10]]);
  fusions.push(`A${entete}:A${r}`, `H${entete}:H${r}`);

  const releves = [d?.entree, d?.sortie];
  const noms = [...new Set([...ELEMENTS_ETAT, ...releves.flatMap((e) => e?.elements.map((l) => l.element) ?? [])])];
  const debut = r + 1;
  for (const nom of [...noms, ...Array<string>(LIGNES_LIBRES).fill('')]) {
    const croix = releves.flatMap((e, k) =>
      NOTES.map((n, i): [number, number, string, number] => {
        const c = 1 + k * 3 + i;
        return [c, c, nom && e?.elements.find((l) => l.element === nom)?.etat === n ? 'X' : '', 11];
      })
    );
    ligne(18, [[0, 0, tr(nom), 12], ...croix, [7, 7, '', 12]]);
  }
  const fin = r;

  ligne(8, []);
  [tr`entrée`, tr`sortie`].forEach((quand, k) => {
    const e = releves[k];
    ligne(24, [[0, 0, k ? tr`Observations à la sortie` : tr`Observations à l’entrée`, 8], [1, 7, e?.observations ?? '', 14]]);
    const date = jour(e) ? tr`le ${jour(e)}` : tr`le ..... / ..... / ..........`;
    ligne(16, [[0, 3, tr`Propriétaire, ${quand}, ${date}`, 8], [4, 7, tr`Locataire, ${quand}, ${date}`, 8]]);
    ligne(58, [[0, 3, '', 14], [4, 7, '', 14]]);
  });

  const feuille = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews>
<cols>${LARGEURS.map((l, i) => `<col min="${i + 1}" max="${i + 1}" width="${l}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rangs.join('')}</sheetData>
<mergeCells count="${fusions.length}">${fusions.map((f) => `<mergeCell ref="${f}"/>`).join('')}</mergeCells>
<dataValidations count="1"><dataValidation type="list" allowBlank="1" sqref="B${debut}:G${fin}"><formula1>"X"</formula1></dataValidation></dataValidations>
<printOptions horizontalCentered="1"/>
<pageMargins left="0.4" right="0.4" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>
<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
  return classeurXlsx([{ nom: tr`État des lieux`, xml: feuille }], tr`Fiche d’état des lieux`);
}
