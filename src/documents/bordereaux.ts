/** Petits reçus imités du papier : quittance d'agence, carnet à souche, et reçu de compteur lisible sans savoir lire. */
import { COMPTEURS } from '../domain/compteurs';
import { formatDate, formatFCFA } from '../domain/format';
import { montantEnLettres } from '../domain/lettres';
import { colors } from '../theme/colors';
import { blocSignature, echapper, estAgence, identifiants, logo, telephones } from './commun';
import type { DonneesFactureElectricite, DonneesQuittance } from './gabarits';

const PIED = 'Document établi avec Onílé. Gérer aujourd’hui, habiter demain.';

const filigrane = (texte: string | undefined) => (texte ? `<div class="filigrane">${echapper(texte)}</div>` : '');

const STYLE_COMMUN = `
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; background: #fff; font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; }
  .filigrane { position: absolute; top: 40%; left: 12%; font-size: 64px; font-weight: 800; color: rgba(192,57,43,.2); transform: rotate(-20deg); }
  .pied { text-align: center; font-size: 10px; opacity: .7; margin-top: 12px; }`;

/** Ligne « libellé ……… valeur » des reçus papier. */
const champ = (libelle: string, valeur: string) =>
  valeur ? `<div class="champ"><span>${libelle}</span><b>${echapper(valeur)}</b></div>` : '';

const pour = (d: DonneesQuittance) =>
  d.objets.length === 1 ? d.objets[0].libelle : d.objets.map((o) => `${o.libelle} : ${formatFCFA(o.montant)}`).join(' ; ');

const reglement = (d: DonneesQuittance) => `${d.mode}${d.reference ? `, référence ${d.reference}` : ''}`;

const complements = (d: DonneesQuittance) => `
  ${d.reste ? champ('Reste à payer', formatFCFA(d.reste)) : ''}
  ${d.notes ? `<p class="notes">${d.notes}</p>` : ''}
  ${d.annule ? `<p class="notes" style="color:${colors.danger}"><b>Paiement annulé le ${formatDate(d.annule.le)}</b> : ${echapper(d.annule.motif)}</p>` : ''}`;

const lieu = (d: DonneesQuittance) => [d.destinataire.maison, d.destinataire.logement].filter(Boolean).join(', ');

/** Quittance d'une seule bande, comme celles que les agences font imprimer. */
export function htmlBandeQuittance(d: DonneesQuittance): string {
  const e = d.emetteur;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${echapper(d.titre)} ${echapper(d.numero)}</title><style>${STYLE_COMMUN}
  body { padding: 28px; color: #111; font-size: 14px; }
  .bande { position: relative; border: 1px solid #111; padding: 18px 22px; }
  .tete { display: flex; align-items: center; gap: 14px; }
  .tete .nom { font: 800 25px/1.15 Rockwell, 'Roboto Slab', Georgia, serif; text-transform: uppercase; }
  .tete small { display: block; font-size: 12px; margin-top: 3px; }
  .bpf { margin-left: auto; text-align: center; font-weight: 700; white-space: nowrap; }
  .bpf div { margin-top: 4px; padding: 8px 12px; border: 1px solid #111; font-size: 18px; background: repeating-linear-gradient(135deg, #fff 0 5px, #ECECEC 5px 7px); }
  .titre { display: flex; justify-content: center; align-items: center; gap: 18px; margin: 14px 0 8px; }
  .titre h1 { margin: 0; font-size: 18px; border: 2px solid #111; border-radius: 10px; padding: 6px 18px; }
  .titre span { color: #B3261E; font-weight: 700; font-size: 16px; }
  .champ { display: flex; gap: 10px; align-items: baseline; margin-top: 9px; }
  .champ span { font-family: Georgia, serif; font-style: italic; white-space: nowrap; }
  .champ b { flex: 1; border-bottom: 1px dotted #555; padding: 0 4px 2px; }
  .notes { margin: 10px 0 0; line-height: 1.45; }
  .bas { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 14px; }
</style></head><body><div class="bande">${filigrane(d.filigrane)}
  <div class="tete">${logo(e, 64, '')}<div><div class="nom">${echapper(e.nom)}</div>
    ${estAgence(e) ? '<small><b>AGENCE IMMOBILIÈRE</b></small>' : ''}
    ${identifiants(e) ? `<small>${echapper(identifiants(e))}</small>` : ''}
    <small>${echapper([telephones(e) && `Tél : ${telephones(e)}`, e.adresse].filter(Boolean).join('   '))}</small></div>
    <div class="bpf">B.P.F<div>${formatFCFA(d.montant)}</div></div></div>
  <div class="titre"><h1>${echapper(d.titre)}</h1><span>N° ${echapper(d.numero)}</span></div>
  ${champ(d.destinataire.clientElectricite ? 'Client' : 'Locataire', d.destinataire.nom)}
  ${champ('La somme de', montantEnLettres(d.montant))}
  ${champ('Pour', pour(d))}
  ${champ('Maison sise à', lieu(d))}
  ${champ('Payé par', reglement(d))}
  ${complements(d)}
  <div class="bas"><div>Pour acquit, le <b>${formatDate(d.date)}</b></div>${blocSignature(e)}</div>
</div><div class="pied">${PIED}</div></body></html>`;
}

/** Reçu de carnet : la souche à garder à gauche, le reçu à remettre à droite. */
export function htmlCarnet(d: DonneesQuittance): string {
  const e = d.emetteur;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${echapper(d.titre)} ${echapper(d.numero)}</title><style>${STYLE_COMMUN}
  body { padding: 24px; color: #1D3A7A; font-size: 13px; }
  .carnet { position: relative; display: flex; border: 1px solid #1D3A7A; background: #F3F7FC; }
  .souche { width: 27%; padding: 16px 14px; border-right: 2px dashed #1D3A7A; }
  .recu { flex: 1; padding: 16px 18px; }
  .rang { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  h1 { font-size: 17px; margin: 12px 0 4px; }
  .no { font-weight: 700; font-size: 15px; }
  .montant { border: 1.5px solid #1D3A7A; padding: 7px 12px; font-weight: 800; font-size: 17px; white-space: nowrap; color: #111; background: repeating-linear-gradient(135deg, #fff 0 5px, #DCE6F4 5px 7px); }
  .champ { margin-top: 9px; }
  .recu .champ { display: flex; gap: 8px; align-items: baseline; }
  .champ span { white-space: nowrap; }
  .champ b { flex: 1; display: block; color: #111; border-bottom: 1px dotted #1D3A7A; padding: 1px 3px 2px; }
  .adresse { border: 1px solid #1D3A7A; padding: 8px 10px; max-width: 260px; line-height: 1.45; }
  .notes { margin: 10px 0 0; line-height: 1.45; }
  .bas { display: flex; justify-content: space-between; align-items: flex-end; gap: 14px; margin-top: 14px; }
</style></head><body><div class="carnet">${filigrane(d.filigrane)}
  <div class="souche"><div class="no">N° ${echapper(d.numero)}</div>
    ${champ('Reçu de', d.destinataire.nom)}${champ('Pour', pour(d))}${champ('Le', formatDate(d.date))}
    <div class="montant" style="margin-top:14px;text-align:center;font-size:15px">${formatFCFA(d.montant)}</div></div>
  <div class="recu"><div class="rang"><span class="no">N° ${echapper(d.numero)}</span><span class="rang"><b>B.P.F</b><span class="montant">${formatFCFA(d.montant)}</span></span></div>
    <h1>${echapper(d.titre)}</h1>
    ${champ('Reçu de', d.destinataire.nom)}
    ${champ('La somme de', montantEnLettres(d.montant))}
    ${champ('Pour', pour(d))}
    ${champ('Logement', lieu(d))}
    ${champ('Payé par', reglement(d))}
    ${complements(d)}
    <div class="champ"><span>Pour acquit, le</span><b>${formatDate(d.date)}</b></div>
    <div class="bas"><div class="adresse">${logo(e, 36, '')}<div><b>${echapper(e.nom)}</b></div>${
      identifiants(e) ? `<div>${echapper(identifiants(e))}</div>` : ''
    }${e.adresse ? `<div>${echapper(e.adresse)}</div>` : ''}${telephones(e) ? `<div>Tél : ${echapper(telephones(e))}</div>` : ''}</div>${blocSignature(e)}</div>
  </div></div><div class="pied">${PIED}</div></body></html>`;
}

const nombre = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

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
    <div>Acheté</div><div style="${chiffre};color:${colors.primary}">${nombre(d.kwh)}</div><b>${c.unite}</b></div>
  ${
    d.indexCoupure !== null
      ? `<div style="${cadre};background:${colors.ink};color:#fff"><svg width="34" height="34" viewBox="0 0 48 48" aria-hidden="true"><rect x="5" y="6" width="38" height="36" rx="5" fill="none" stroke="#fff" stroke-width="3"/><rect x="11" y="13" width="26" height="11" fill="${colors.accent}"/><circle cx="24" cy="33" r="4" fill="#fff"/></svg>
    <div>Le compteur s’arrête à</div><div style="${chiffre};color:${colors.accent}">${nombre(d.indexCoupure)}</div><b>au compteur</b></div>`
      : ''
  }</div>`;
}

/** Reçu de compteur simple : deux grands chiffres, le calcul, puis les détails. */
export function htmlRecuCompteur(d: DonneesFactureElectricite): string {
  const c = COMPTEURS[d.compteur ?? 'electricite'];
  const e = d.emetteur;
  const complet = d.indexAchat !== null && d.indexCoupure !== null;
  // Positif : crédit qui restait avant l'achat. Négatif : consommation au-delà du dernier arrêt prévu.
  const avant = complet ? Math.round((d.indexCoupure! - d.indexAchat! - d.kwh) * 10) / 10 : 0;
  const terme = (valeur: string, texte: string) => `<div><b>${valeur}</b><small>${texte}</small></div>`;
  const calcul = complet
    ? `<div class="calcul">${terme(nombre(d.indexAchat!), 'au compteur')}${
        avant ? `<i>${avant > 0 ? '+' : '−'}</i>${terme(nombre(Math.abs(avant)), avant > 0 ? 'il restait' : 'dépassé')}` : ''
      }<i>+</i>${terme(nombre(d.kwh), 'acheté')}<i>=</i>${terme(nombre(d.indexCoupure!), 'arrêt')}</div>`
    : '';
  const ligne = (libelle: string, valeur: string) => `<tr><td>${libelle}</td><td>${valeur}</td></tr>`;
  const annule = d.annulee ? 'ANNULÉE' : d.filigrane;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=480"><title>Facture ${echapper(d.numero)}</title><style>${STYLE_COMMUN}
  body { padding: 18px; color: ${colors.ink}; font-size: 14px; max-width: 480px; margin: 0 auto; }
  .fiche { position: relative; overflow: hidden; border: 1px solid ${colors.border}; border-radius: 12px; padding: 16px; }
  .rang { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  .piece { border-top: 1px solid ${colors.border}; margin-top: 12px; padding-top: 10px; }
  .muted { color: ${colors.muted}; font-size: 12px; }
  h1 { font-size: 15px; margin: 0; color: ${colors.primary}; }
  .client { margin: 14px 0; font-size: 19px; font-weight: 700; }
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
  <div class="rang piece"><div><h1>FACTURE</h1><div class="muted">N° ${echapper(d.numero)}</div></div><b>${formatDate(d.date)}</b></div>
  <div class="client">${echapper(d.destinataire.nom)}<div class="muted">${echapper([d.destinataire.maison, d.destinataire.logement].filter(Boolean).join(', '))}</div></div>
  ${chiffresCompteur(d, 54)}
  ${calcul}
  <div class="paye"><span>Payé</span><b>${formatFCFA(d.montantRecu)}</b></div>
  <table>
    ${
      complet && avant
        ? `${ligne('Le compteur devait s’arrêter à', nombre(d.indexAchat! + avant))}${ligne(
            avant > 0 ? 'Il restait avant cet achat' : 'Consommé en plus avant cet achat',
            `${nombre(Math.abs(avant))} ${c.unite}`
          )}`
        : ''
    }
    ${d.indexAchat !== null ? ligne('Compteur au moment de l’achat', nombre(d.indexAchat)) : ''}
    ${ligne(`${c.nom} : ${nombre(d.kwh)} ${c.unite} à ${formatFCFA(d.prixKwh)}`, formatFCFA(d.montantFacture))}
    ${d.ecart > 0 ? ligne('Rendu', formatFCFA(d.ecart)) : ''}
    ${ligne('Payé par', echapper(d.mode))}
  </table>
  <div class="bas">${blocSignature(e, d.destinataire.clientElectricite ? 'Le fournisseur' : undefined)}</div>
</div><div class="pied">${PIED}</div></body></html>`;
}
