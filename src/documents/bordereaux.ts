/** Petits reçus : quittance d'agence, carnet à souche, et reçu de compteur lisible sans savoir lire. */
import { COMPTEURS, formatIndex } from '../domain/compteurs';
import { formatDate, formatFCFA } from '../domain/format';
import { montantEnLettres } from '../domain/lettres';
import { colors } from '../theme/colors';
import { blocSignature, dansSaLangue, echapper, estAgence, identifiants, logo, telephones } from './commun';
import type { DonneesFactureElectricite, DonneesQuittance } from './gabarits';
import { langueCourante, tr } from '../i18n';

const pied = () => tr`Document établi avec Onílé. Gérer aujourd’hui, habiter demain.`;

const filigrane = (texte: string | undefined) => (texte ? `<div class="filigrane">${echapper(texte)}</div>` : '');

const STYLE_COMMUN = `
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; background: #fff; font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; }
  .filigrane { position: absolute; top: 40%; left: 12%; font-size: 64px; font-weight: 800; color: rgba(192,57,43,.2); transform: rotate(-20deg); }
  .pied { text-align: center; font-size: 10px; opacity: .7; margin-top: 12px; }`;

/** Lignes « libellé, valeur » communes aux deux quittances. */
const STYLE_QUITTANCE = `
  body { padding: 24px; color: ${colors.ink}; font-size: 14px; line-height: 1.4; }
  .rang { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px 18px; }
  .emetteur { display: flex; align-items: center; gap: 14px; flex: 1 1 250px; min-width: 0; }
  .nom { font-size: 19px; font-weight: 800; line-height: 1.2; }
  .muted { color: ${colors.muted}; font-size: 12px; }
  h1 { font-size: 19px; margin: 0; }
  .montant { white-space: nowrap; font-weight: 800; font-size: 24px; }
  .champ { display: flex; gap: 14px; padding: 9px 0; border-bottom: 1px solid ${colors.border}; }
  .champ span { flex: 0 0 112px; color: ${colors.muted}; }
  .champ b { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
  .notes { margin: 12px 0 0; }
  .bas { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: 14px; margin-top: 18px; }`;
const champ = (libelle: string, valeur: string) =>
  valeur ? `<div class="champ"><span>${libelle}</span><b>${echapper(valeur)}</b></div>` : '';

const pour = (d: DonneesQuittance) =>
  d.objets.length === 1 ? d.objets[0].libelle : d.objets.map((o) => `${o.libelle} : ${formatFCFA(o.montant)}`).join(' ; ');

const reglement = (d: DonneesQuittance) => `${d.mode}${d.reference ? tr`, référence ${d.reference}` : ''}`;

const complements = (d: DonneesQuittance) => `
  ${d.reste ? champ(tr`Reste à payer`, formatFCFA(d.reste)) : ''}
  ${d.notes ? `<p class="notes">${d.notes}</p>` : ''}
  ${d.annule ? `<p class="notes" style="color:${colors.danger}">${tr`<b>Paiement annulé le ${formatDate(d.annule.le)}</b> : ${echapper(d.annule.motif)}`}</p>` : ''}`;

/** Nom de la maison et logement ; l'endroit où elle se trouve a sa propre ligne. */
const logement = (d: Pick<DonneesQuittance, 'destinataire'>) =>
  [d.destinataire.maison, d.destinataire.logement].filter(Boolean).join(', ');

const situation = (d: DonneesQuittance) =>
  `${champ(tr`Maison sise à`, d.emetteur.adresse_maison ?? '')}${champ(tr`Logement`, logement(d))}`;

const coordonnees = (d: DonneesQuittance) =>
  [identifiants(d.emetteur), d.emetteur.adresse, telephones(d.emetteur) && tr`Tél : ${telephones(d.emetteur)}`]
    .filter(Boolean)
    .map((l) => `<div class="muted">${echapper(l as string)}</div>`)
    .join('');

/** Quittance d'une seule bande, comme celles que les agences font imprimer. */
export function htmlBandeQuittance(d: DonneesQuittance): string {
  const e = d.emetteur;
  return `<!doctype html><html lang="${langueCourante()}"><head><meta charset="utf-8"><title>${echapper(d.titre)} ${echapper(d.numero)}</title><style>${STYLE_COMMUN}${STYLE_QUITTANCE}
  .bande { position: relative; overflow: hidden; border: 1px solid ${colors.border}; border-top: 6px solid ${colors.primary}; border-radius: 6px; padding: 20px 24px; }
  .titre { background: ${colors.background}; border-radius: 6px; padding: 12px 16px; margin: 18px 0 6px; }
  .titre h1, .titre .montant { color: ${colors.primary}; }
</style></head><body><div class="bande">${filigrane(d.filigrane)}
  <div class="emetteur">${logo(e, 60, '')}<div><div class="nom">${echapper(e.nom)}</div>
    ${estAgence(e) ? `<div><b>${tr`Agence immobilière`}</b></div>` : ''}${coordonnees(d)}</div></div>
  <div class="rang titre"><div><h1>${echapper(d.titre)}</h1><div class="muted">N° ${echapper(d.numero)}</div></div><div class="montant">${formatFCFA(d.montant)}</div></div>
  ${champ(d.destinataire.clientElectricite ? tr`Client` : tr`Locataire`, d.destinataire.nom)}
  ${champ(tr`La somme de`, montantEnLettres(d.montant))}
  ${champ(tr`Pour`, pour(d))}
  ${situation(d)}
  ${champ(tr`Payé par`, reglement(d))}
  ${complements(d)}
  <div class="bas"><div>${tr`Pour acquit, le <b>${formatDate(d.date)}</b>`}</div>${blocSignature(e)}</div>
</div><div class="pied">${pied()}</div></body></html>`;
}

const CARNET = 'class="carnet"';

/** Impression : le bailleur garde la souche. Le document envoyé au locataire ne la montre jamais. */
export const avecSouche = (html: string) => html.replace(CARNET, 'class="carnet avec-souche"');

/** Reçu de carnet : seul le reçu est visible, la souche du bailleur s'ajoute à l'impression. */
export function htmlCarnet(d: DonneesQuittance): string {
  const e = d.emetteur;
  const bleu = '#1D3A7A';
  return `<!doctype html><html lang="${langueCourante()}"><head><meta charset="utf-8"><title>${echapper(d.titre)} ${echapper(d.numero)}</title><style>${STYLE_COMMUN}${STYLE_QUITTANCE}
  .carnet { position: relative; overflow: hidden; display: flex; border: 1px solid #C9D4E6; border-radius: 6px; }
  .souche { display: none; width: 27%; padding: 18px 14px; border-right: 2px dashed ${bleu}; font-size: 12px; }
  .avec-souche .souche { display: block; }
  .souche .champ { display: block; }
  .souche .champ b { display: block; }
  .souche .montant { font-size: 17px; margin-top: 12px; }
  .recu { flex: 1; min-width: 0; }
  .tete { background: ${bleu}; color: #fff; padding: 14px 20px; }
  .tete .muted { color: #D6E0F2; }
  .corps { padding: 8px 20px 18px; }
  .souche h2 { font-size: 13px; margin: 0; color: ${bleu}; }
</style></head><body><div ${CARNET}>${filigrane(d.filigrane)}
  <div class="souche"><h2>${tr`Souche du bailleur`}</h2><div class="muted">N° ${echapper(d.numero)}</div>
    ${champ(tr`Reçu de`, d.destinataire.nom)}${champ(tr`Pour`, pour(d))}${champ(tr`Le`, formatDate(d.date))}
    <div class="montant">${formatFCFA(d.montant)}</div></div>
  <div class="recu"><div class="rang tete"><div><h1>${echapper(d.titre)}</h1><div class="muted">N° ${echapper(d.numero)}</div></div><div class="montant">${formatFCFA(d.montant)}</div></div>
    <div class="corps">
    ${champ(tr`Reçu de`, d.destinataire.nom)}
    ${champ(tr`La somme de`, montantEnLettres(d.montant))}
    ${champ(tr`Pour`, pour(d))}
    ${situation(d)}
    ${champ(tr`Payé par`, reglement(d))}
    ${champ(tr`Pour acquit, le`, formatDate(d.date))}
    ${complements(d)}
    <div class="bas"><div class="emetteur">${logo(e, 44, '')}<div><b>${echapper(e.nom)}</b>${coordonnees(d)}</div></div>${blocSignature(e)}</div>
  </div></div></div><div class="pied">${pied()}</div></body></html>`;
}

const nombre = (n: number) => formatIndex(Math.round(n * 10) / 10);

const PICTOS = {
  electricite: `<path d="M27 3 8 27h13l-4 18 21-26H25z" fill="${colors.accent}" stroke="${colors.ink}" stroke-width="2" stroke-linejoin="round"/>`,
  eau: `<path d="M24 4C16 15 9 22 9 30a15 15 0 0 0 30 0C39 22 32 15 24 4z" fill="#4A9BD4" stroke="${colors.ink}" stroke-width="2"/>`,
};

/** Les deux chiffres à retenir : ce qui est acheté et l'index où le compteur s'arrête. */
export function chiffresCompteur(d: DonneesFactureElectricite, taille: number): string {
  const compteur = d.compteur ?? 'electricite';
  const c = COMPTEURS[compteur];
  const cadre = `flex:1;border-radius:12px;padding:12px;text-align:center`;
  const chiffre = `font-size:${taille}px;font-weight:800;line-height:1.1;white-space:nowrap`;
  return `<div style="display:flex;gap:12px">
  <div style="${cadre};border:2px solid ${colors.primary}"><svg width="34" height="34" viewBox="0 0 48 48" aria-hidden="true">${PICTOS[compteur]}</svg>
    <div>${tr`Acheté`}</div><div style="${chiffre};color:${colors.primary}">${nombre(d.kwh)}</div><b>${c.unite}</b></div>
  ${
    d.indexCoupure !== null
      ? `<div style="${cadre};background:${colors.ink};color:#fff"><svg width="34" height="34" viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="6" width="38" height="36" rx="5" fill="none" stroke="#fff" stroke-width="3"/><rect x="11" y="13" width="26" height="11" fill="${colors.accent}"/><circle cx="24" cy="33" r="4" fill="#fff"/></svg>
    <div>${tr`Le compteur s’arrête à`}</div><div style="${chiffre};color:${colors.accent}">${nombre(d.indexCoupure)}</div><b>${tr`au compteur`}</b></div>`
      : ''
  }</div>`;
}

/** Reçu de compteur simple : deux grands chiffres, le calcul, puis les détails. */
export const htmlRecuCompteur = dansSaLangue((d: DonneesFactureElectricite): string => {
  const c = COMPTEURS[d.compteur ?? 'electricite'];
  const e = d.emetteur;
  const complet = d.indexAchat !== null && d.indexCoupure !== null;
  // Positif : crédit qui restait avant l'achat. Négatif : consommation au-delà du dernier arrêt prévu.
  const avant = complet ? Math.round((d.indexCoupure! - d.indexAchat! - d.kwh) * 10) / 10 : 0;
  const terme = (valeur: string, texte: string) => `<div><b>${valeur}</b><small>${texte}</small></div>`;
  const calcul = complet
    ? `<div class="calcul">${terme(nombre(d.indexAchat!), tr`au compteur`)}${
        avant ? `<i>${avant > 0 ? '+' : '−'}</i>${terme(nombre(Math.abs(avant)), avant > 0 ? tr`il restait` : tr`dépassé`)}` : ''
      }<i>+</i>${terme(nombre(d.kwh), tr`acheté`)}<i>=</i>${terme(nombre(d.indexCoupure!), tr`arrêt`)}</div>`
    : '';
  const ligne = (libelle: string, valeur: string) => `<tr><td>${libelle}</td><td>${valeur}</td></tr>`;
  const annule = d.annulee ? tr`ANNULÉE` : d.filigrane;
  return `<!doctype html><html lang="${langueCourante()}"><head><meta charset="utf-8"><meta name="viewport" content="width=480"><title>${tr`Facture ${echapper(d.numero)}`}</title><style>${STYLE_COMMUN}
  body { padding: 18px; color: ${colors.ink}; font-size: 14px; max-width: 480px; margin: 0 auto; }
  .fiche { position: relative; overflow: hidden; border: 1px solid ${colors.border}; border-radius: 12px; padding: 16px; }
  .rang { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  .piece { border-top: 1px solid ${colors.border}; margin-top: 12px; padding-top: 10px; }
  .muted { color: ${colors.muted}; font-size: 12px; }
  h1 { font-size: 15px; margin: 0; color: ${colors.primary}; }
  .client { margin: 14px 0; font-size: 19px; font-weight: 700; }
  .depasse { margin-top: 12px; border: 2px solid ${colors.danger}; border-radius: 10px; padding: 8px 12px; text-align: center; font-size: 17px; font-weight: 700; color: ${colors.danger}; }
  .calcul { display: flex; justify-content: center; align-items: flex-start; gap: 9px; margin: 16px 0; font-size: 22px; text-align: center; }
  .calcul small { display: block; font-size: 11px; color: ${colors.muted}; }
  .calcul i { font-style: normal; }
  .paye { display: flex; justify-content: space-between; align-items: center; background: ${colors.background}; border-radius: 10px; padding: 10px 14px; margin-top: 14px; }
  .paye b { font-size: 24px; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 12px; }
  td { padding: 6px 2px; border-top: 1px solid ${colors.border}; }
  td:last-child { text-align: right; font-weight: 600; }
  .bas { display: flex; justify-content: flex-end; margin-top: 14px; }
</style></head><body><div class="fiche">${filigrane(annule)}
  <div class="rang"><div class="rang">${logo(e, 40)}<div><b>${echapper(e.nom)}</b><div class="muted">${echapper(telephones(e))}</div>${
    identifiants(e) ? `<div class="muted">${echapper(identifiants(e))}</div>` : ''
  }</div></div></div>
  <div class="rang piece"><div><h1>${tr`FACTURE`}</h1><div class="muted">N° ${echapper(d.numero)}</div></div><b>${formatDate(d.date)}</b></div>
  <div class="client">${echapper(d.destinataire.nom)}<div class="muted">${echapper([logement(d), e.adresse_maison].filter(Boolean).join(', '))}</div></div>
  ${chiffresCompteur(d, 54)}
  ${avant < 0 ? `<div class="depasse">${tr`${nombre(-avant)} ${c.unite} déjà utilisés avant cet achat`}</div>` : ''}
  ${calcul}
  <div class="paye"><span>${tr`Payé`}</span><b>${formatFCFA(d.montantRecu)}</b></div>
  <table>
    ${
      complet && avant
        ? `${ligne(tr`Le compteur devait s’arrêter à`, nombre(d.indexAchat! + avant))}${ligne(
            avant > 0 ? tr`Il restait avant cet achat` : tr`Consommé en plus avant cet achat`,
            `${nombre(Math.abs(avant))} ${c.unite}`
          )}`
        : ''
    }
    ${d.indexAchat !== null ? ligne(tr`Compteur au moment de l’achat`, nombre(d.indexAchat)) : ''}
    ${ligne(tr`${c.nom} : ${nombre(d.kwh)} ${c.unite} à ${formatFCFA(d.prixKwh)}`, formatFCFA(d.montantFacture))}
    ${d.ecart > 0 ? ligne(tr`Rendu`, formatFCFA(d.ecart)) : ''}
    ${ligne(tr`Payé par`, echapper(d.mode))}
  </table>
  <div class="bas">${blocSignature(e, d.destinataire.clientElectricite ? tr`Le fournisseur` : undefined)}</div>
</div><div class="pied">${pied()}</div></body></html>`;
});
