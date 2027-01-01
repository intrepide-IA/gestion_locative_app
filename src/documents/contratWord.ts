/**
 * Contrat modifiable (Word) : même texte que le PDF, à retoucher puis à imprimer et signer sur papier.
 * Les règles de mise en forme suivent `modeleEnHtml` (titres, articles, listes, {{variables}}).
 */
import { strToU8, zipSync } from 'fflate';

import { avecLangue, tr, type Langue } from '../i18n';
import { nomBailleur, texteModele, valeursContrat, type DonneesContrat } from './contrat';
import { xml } from './tableur';

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const ENTETE = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

const texteWord = (t: string, gras = false) => `<w:r>${gras ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${xml(t)}</w:t></w:r>`;
const paragraphe = (contenu: string, style?: string) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${contenu}</w:p>`;

const STYLES = `${ENTETE}<w:styles ${W}>
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/><w:lang w:val="fr-FR"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="100" w:line="264" w:lineRule="auto"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Titre1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:after="240"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Titre2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Liste"><w:name w:val="List Bullet"/><w:basedOn w:val="Normal"/><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr><w:spacing w:after="40"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Signature"><w:name w:val="Signature"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/></w:pPr></w:style>
</w:styles>`;

const PUCES = `${ENTETE}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="500" w:hanging="250"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

export function contratDocx(d: DonneesContrat): Uint8Array {
  const langue = d.langue ?? 'fr';
  const valeursDe = { [langue]: valeursContrat(d, langue) } as Record<Langue, Record<string, string | null>>;
  const lignesDe = (l: Langue) => texteModele(d, l).split(/\r\n?|\n/).map((t) => t.trim()).filter(Boolean);
  const traduction = d.langue2 ? lignesDe(d.langue2) : null;
  if (d.langue2) valeursDe[d.langue2] = valeursContrat(d, d.langue2);

  const remplirEn = (ligne: string, valeurs: Record<string, string | null>) =>
    ligne
      // Le séparateur capturé place les noms de variables aux rangs impairs.
      .split(/\{\{\s*([\w-]+)\s*\}\}/)
      .map((t, i) => (i % 2 ? texteWord(valeurs[t] || '………………', Boolean(valeurs[t])) : t ? texteWord(t) : ''))
      .join('');

  const corps = lignesDe(langue).map((l, i) => {
      // Contrat bilingue : la même ligne dans la langue du locataire, juste dessous.
      const remplir = (texte: string) =>
        remplirEn(texte, valeursDe[langue]) +
        (traduction ? `<w:r><w:br/></w:r>${remplirEn(traduction[i].replace(/^([-•*]|#{1,2})\s+/, ''), valeursDe[d.langue2!])}` : '');
      if (/^[-•*]\s+/.test(l)) return paragraphe(remplir(l.replace(/^[-•*]\s+/, '')), 'Liste');
      if (l.startsWith('# ')) return paragraphe(remplir(l.slice(2)), 'Titre1');
      if (l.startsWith('## ')) return paragraphe(remplir(l.slice(3)), 'Titre2');
      return paragraphe(remplir(l), /^article\s+\d+/i.test(l) ? 'Titre2' : undefined);
    });

  const role = (r: string) => [langue, d.langue2].flatMap((l) => (l ? avecLangue(l, () => tr(r)) : [])).join(' / ');
  const signature = (role: string, nom: string) =>
    `<w:tc><w:tcPr><w:tcW w:w="4800" w:type="dxa"/></w:tcPr>${paragraphe(texteWord(role, true), 'Signature')}${paragraphe('', 'Signature').repeat(4)}${paragraphe(texteWord(nom), 'Signature')}</w:tc>`;

  const document = `${ENTETE}<w:document ${W}><w:body>${corps.join('')}${paragraphe('')}
<w:tbl><w:tblPr><w:tblW w:w="9600" w:type="dxa"/></w:tblPr><w:tblGrid><w:gridCol w:w="4800"/><w:gridCol w:w="4800"/></w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>${signature(role('Le Bailleur'), nomBailleur(d))}${signature(role('Le Locataire'), d.locataire.nom)}</w:tr></w:tbl>${paragraphe('')}
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;

  const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const RELS = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
  return zipSync(
    {
      '[Content_Types].xml': strToU8(
        `${ENTETE}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${TYPE}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${TYPE}.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="${TYPE}.numbering+xml"/></Types>`
      ),
      '_rels/.rels': strToU8(`${ENTETE}<Relationships ${RELS}><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`),
      'word/document.xml': strToU8(document),
      'word/_rels/document.xml.rels': strToU8(
        `${ENTETE}<Relationships ${RELS}><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/numbering" Target="numbering.xml"/></Relationships>`
      ),
      'word/styles.xml': strToU8(d.langue === 'en' ? STYLES.replace('fr-FR', 'en-GB') : STYLES),
      'word/numbering.xml': strToU8(PUCES),
    },
    { level: 6 }
  );
}
