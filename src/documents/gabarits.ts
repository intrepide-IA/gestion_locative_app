/**
 * Gabarits HTML des documents PDF (reçu, facture), aux couleurs Onílé.
 * Toutes les valeurs saisies sont échappées avant insertion (cahier des charges NF-10).
 */
import { formatDate, formatDateHeure, formatFCFA, formatMois } from '../domain/format';
import { COMPTEURS, formatIndex, type Compteur } from '../domain/compteurs';
import type { AvisElectricite, CasAvis } from '../domain/electricite';
import { montantEnLettres } from '../domain/lettres';
import { regrouperMois, type LigneLoyer } from '../domain/moisPayes';
import { colors } from '../theme/colors';
import { chiffresCompteur, htmlBandeQuittance, htmlCarnet, htmlRecuCompteur } from './bordereaux';
import { blocSignature, dansSaLangue, echapper, estAgence, logo, type Destinataire, type Emetteur } from './commun';
import { langueCourante, tr } from '../i18n';

export { echapper, imageSignature, SYMBOLE, type Destinataire, type Emetteur } from './commun';

export interface DonneesRecu {
  numero: string;
  date: string;
  /** Horodatage de l'enregistrement (ISO), pour l'heure. */
  enregistreLe: string;
  montant: number;
  mode: string;
  reference: string | null;
  /** Mois réglés par ce paiement, y compris les mois à venir payés d'avance. */
  lignes: LigneLoyer[];
  /** Part qui ne correspond à aucun mois connu (contrat terminé). */
  credit: number;
  /** Reste dû par le locataire après ce paiement. */
  soldeRestant: number;
  annule: { le: string; motif: string } | null;
  emetteur: Emetteur;
  destinataire: Destinataire;
}

export interface DonneesFacture {
  numero: string;
  dateEmission: string;
  periode: { annee: number; mois: number };
  dateEcheance: string;
  loyer: number;
  /** Charges du mois (toilettes + frais). */
  toilettes: number;
  /** Détail des charges ; absent : une seule ligne « Contribution toilettes ». */
  charges?: { libelle: string; montant: number }[];
  montant: number;
  regle: number;
  annulee: boolean;
  emetteur: Emetteur;
  destinataire: Destinataire;
}

/** Ligne « libellé : valeur » d'un bloc d'identité ; « non renseigné » si la valeur manque. */
function ligne(libelle: string, valeur: string | null | undefined): string {
  return `<div class="ligne"><span>${echapper(libelle)}</span><span>${valeur ? echapper(valeur) : `<i class="muted">${tr`non renseigné`}</i>`}</span></div>`;
}

function page(
  titre: string,
  numero: string,
  corps: string,
  d: { emetteur: Emetteur; destinataire: Destinataire },
  filigrane?: string,
  /** Remplace la ligne « N° … » sous le titre (document non numéroté). */
  ligneNumero?: string
) {
  const e = d.emetteur;
  const t = d.destinataire;
  return `<!doctype html><html lang="${langueCourante()}"><head><meta charset="utf-8"><title>${echapper(titre)} ${echapper(ligneNumero ?? numero)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; color: ${colors.ink}; margin: 0; padding: 36px; font-size: 13px; }
  .entete { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid ${colors.primary}; padding-bottom: 18px; }
  .marque { display: flex; gap: 10px; align-items: center; }
  .marque b { font-size: 20px; color: ${colors.primary}; display: block; }
  .muted { color: ${colors.muted}; }
  .doc { text-align: right; }
  .doc h1 { margin: 0; font-size: 22px; color: ${colors.primary}; letter-spacing: 1px; }
  .blocs { display: flex; flex-wrap: wrap; gap: 16px; margin: 22px 0 0; }
  .blocs.details { margin: 12px 0 22px; }
  .bloc .ligne { display: flex; justify-content: space-between; gap: 10px; padding: 2px 0; }
  .bloc .ligne span:first-child { color: ${colors.muted}; }
  .bloc .nom { font-size: 15px; font-weight: 700; display: block; margin-bottom: 4px; }
  .bloc { flex: 1 1 200px; min-width: 0; background: ${colors.background}; border-radius: 10px; padding: 12px 14px; }
  .bloc h2 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; color: ${colors.muted}; letter-spacing: .5px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; }
  th { text-align: left; background: ${colors.primary}; color: #fff; padding: 9px 10px; font-size: 12px; }
  td { padding: 9px 10px; border-bottom: 1px solid ${colors.border}; }
  .num { text-align: right; white-space: nowrap; }
  .totaux { margin-left: auto; width: 60%; margin-top: 14px; }
  .totaux td { border: none; padding: 5px 10px; }
  .grand td { font-size: 16px; font-weight: 700; color: ${colors.primary}; border-top: 2px solid ${colors.primary}; }
  .pied { margin-top: 36px; padding-top: 12px; border-top: 1px solid ${colors.border}; font-size: 11px; color: ${colors.muted}; text-align: center; }
  tr.coupure td { background: #FFF3CF; }
  .filigrane { position: fixed; top: 40%; left: 10%; font-size: 72px; color: rgba(239,68,68,.18); transform: rotate(-25deg); font-weight: 800; }
</style></head><body>
${filigrane ? `<div class="filigrane">${echapper(filigrane)}</div>` : ''}
<div class="entete">
  <div class="marque">${logo(e)}<div><b>${echapper(e.nom)}</b><span class="muted">${t.clientElectricite ? tr`Vente d’électricité` : estAgence(e) ? tr`Agence immobilière` : tr`Location de logements`}</span></div></div>
  <div class="doc"><h1>${echapper(titre)}</h1><div class="muted">${echapper(ligneNumero ?? `N° ${numero}`)}</div></div>
</div>
<div class="blocs">
  <div class="bloc"><h2>${t.clientElectricite ? tr`Fournisseur` : estAgence(e) ? tr`Agence` : tr`Propriétaire (bailleur)`}</h2><span class="nom">${echapper(e.nom)}</span>
    ${ligne(tr`Téléphone`, e.telephone)}${e.autres_telephones ? ligne(tr`Autres numéros`, e.autres_telephones) : ''}${ligne(tr`Adresse`, e.adresse)}${
      estAgence(e) ? `${e.rccm ? ligne(tr`RCCM`, e.rccm) : ''}${e.ifu ? ligne(tr`N° IFU`, e.ifu) : ''}` : ''
    }</div>
  <div class="bloc"><h2>${t.clientElectricite ? tr`Client` : tr`Locataire`}</h2><span class="nom">${echapper(t.nom)}</span>
    ${ligne(tr`Téléphone`, t.telephone)}${ligne(t.clientElectricite ? tr`Compteur` : tr`Logement`, t.logement)}${t.maison ? ligne(tr`Maison`, t.maison) : ''}${e.adresse_maison ? ligne(tr`Située à`, e.adresse_maison) : ''}</div>
</div>
<div class="blocs details">${corps.split('<!--blocs-->')[0]}</div>
${corps.split('<!--blocs-->')[1] ?? ''}
<div style="display:flex;justify-content:flex-end;margin-top:28px">${blocSignature(e, t.clientElectricite ? tr`Le fournisseur` : undefined)}</div>
<div class="pied">${tr`Document établi avec Onílé. Gérer aujourd’hui, habiter demain.`}</div>
</body></html>`;
}

const moisCapitalise = (annee: number, mois: number) => {
  const m = formatMois(mois, annee);
  return m.charAt(0).toUpperCase() + m.slice(1);
};

/** Tout versement reçu (loyers, entrée, réservation), rendu selon le modèle choisi dans les réglages. */
export interface DonneesQuittance {
  titre: string;
  numero: string;
  date: string;
  enregistreLe: string;
  montant: number;
  mode: string;
  reference: string | null;
  objets: { libelle: string; montant: number }[];
  /** Reste dû après ce versement ; null si la question ne se pose pas. */
  reste: number | null;
  /** Précision en HTML déjà échappé. */
  notes?: string;
  annule: { le: string; motif: string } | null;
  filigrane?: string;
  emetteur: Emetteur;
  destinataire: Destinataire;
}

export const htmlQuittance = dansSaLangue((d: DonneesQuittance): string => {
  if (d.emetteur.modele_recu === 'quittance') return htmlBandeQuittance(d);
  if (d.emetteur.modele_recu === 'carnet') return htmlCarnet(d);
  const corps = `<div class="bloc"><h2>${tr`Paiement`}</h2>${tr`Date : <b>${formatDate(d.date)}</b>`}<br>${tr`Enregistré le ${formatDateHeure(d.enregistreLe)}`}<br>${tr`Mode : ${echapper(d.mode)}`}${
    d.reference ? `<br>${tr`Référence : ${echapper(d.reference)}`}` : ''
  }</div><!--blocs-->
<table><thead><tr><th>${tr`Objet`}</th><th class="num">${tr`Montant`}</th></tr></thead><tbody>${d.objets
    .map((o) => `<tr><td>${echapper(o.libelle)}</td><td class="num">${formatFCFA(o.montant)}</td></tr>`)
    .join('')}</tbody></table>
<table class="totaux">
  <tr class="grand"><td>${tr`Montant reçu`}</td><td class="num">${formatFCFA(d.montant)}</td></tr>
  ${d.reste !== null ? `<tr><td>${tr`Reste à payer après ce paiement`}</td><td class="num">${formatFCFA(d.reste)}</td></tr>` : ''}
</table>
<p style="margin-top:14px">${tr`La somme de : <b>${montantEnLettres(d.montant)}</b>`}</p>
${d.notes ? `<p style="margin-top:12px;line-height:1.5">${d.notes}</p>` : ''}
${d.annule ? `<p style="color:${colors.danger};margin-top:18px">${tr`<b>Paiement annulé le ${formatDate(d.annule.le)}</b>, motif : ${echapper(d.annule.motif)}`}</p>` : ''}`;
  return page(d.titre, d.numero, corps, d, d.filigrane);
});

export const htmlRecu = dansSaLangue((d: DonneesRecu, filigrane?: string): string => {
  return htmlQuittance({
    ...d,
    // Une quittance atteste un mois entièrement payé : un acompte ne donne qu'un reçu.
    titre: d.lignes.length && d.lignes.every((l) => l.part !== 'acompte') ? tr`QUITTANCE DE LOYER` : tr`REÇU DE LOYER`,
    objets: [...regrouperMois(d.lignes), ...(d.credit > 0 ? [{ libelle: tr`Avance sur les prochains loyers`, montant: d.credit }] : [])],
    reste: d.soldeRestant,
    filigrane: d.annule ? tr`ANNULÉ` : filigrane,
  });
});

export interface DonneesRecuEntree {
  numero: string;
  date: string;
  enregistreLe: string;
  dateEntree: string;
  mode: string;
  reference: string | null;
  cautions: { libelle: string; montant: number }[];
  loyers: LigneLoyer[];
  credit: number;
  /** Reçus déjà numérotés des loyers d'avance, repris ici : la même somme ne doit pas compter deux fois. */
  recusRemplaces: string[];
  reservation: { numero: string; montant: number; date_versement: string } | null;
  emetteur: Emetteur;
  destinataire: Destinataire;
}

export const totalEntree = (d: Pick<DonneesRecuEntree, 'cautions' | 'loyers' | 'credit'>) =>
  d.credit + d.cautions.reduce((s, c) => s + c.montant, 0) + d.loyers.reduce((s, l) => s + (l.montant ?? 0), 0);

/** Reçu unique de l'entrée : le total, puis le détail des cautions et des mois payés d'avance. */
export const htmlRecuEntree = dansSaLangue((d: DonneesRecuEntree): string => {
  const notes = [
    `${tr`Entrée dans le logement le <b>${formatDate(d.dateEntree)}</b>.`}`,
    d.reservation ? tr`Dont ${formatFCFA(d.reservation.montant)} versés le ${formatDate(d.reservation.date_versement)} (reçu ${echapper(d.reservation.numero)}).` : '',
    d.recusRemplaces.length ? tr`Ce reçu reprend et remplace : ${d.recusRemplaces.map(echapper).join(', ')}.` : '',
  ];
  return htmlQuittance({
    ...d,
    titre: d.loyers.length || d.credit ? tr`REÇU D’ENTRÉE` : tr`REÇU DE CAUTION`,
    montant: totalEntree(d),
    objets: [
      ...regrouperMois(d.loyers).map((o) => ({ ...o, libelle: tr`${o.libelle}, payé d’avance` })),
      ...(d.credit > 0 ? [{ libelle: tr`Avance sur les prochains loyers`, montant: d.credit }] : []),
      ...d.cautions,
    ],
    reste: null,
    notes: notes.filter(Boolean).join(' '),
    annule: null,
  });
});

export interface DonneesRecuReservation {
  numero: string;
  date: string;
  enregistreLe: string;
  montant: number;
  mode: string;
  reference: string | null;
  logement: string;
  loyerMensuel: number;
  statut: 'en_attente' | 'convertie' | 'annulee';
  /** Entrée effective (réservation convertie). */
  dateEntree: string | null;
  annulation: { le: string; motif: string; rembourse: number } | null;
  emetteur: Emetteur;
  destinataire: Destinataire;
}

/** Reçu d'un versement de réservation : pas encore de contrat, la date d'entrée reste à fixer. */
export const htmlRecuReservation = dansSaLangue((d: DonneesRecuReservation): string => {
  const suite =
    d.statut === 'convertie' && d.dateEntree
      ? `${tr`Entrée effectuée le <b>${formatDate(d.dateEntree)}</b> : ce versement a été repris dans la caution et, s’il la dépassait, en avance sur les loyers.`}`
      : d.statut === 'annulee' && d.annulation
        ? `<span style="color:${colors.danger}">${tr`<b>Réservation annulée le ${formatDate(d.annulation.le)}</b> : ${echapper(d.annulation.motif)}.`}${
            d.annulation.rembourse > 0 ? ` ${tr`Somme rendue : ${formatFCFA(d.annulation.rembourse)}.`}` : ''
          }</span>`
        : tr`Date d’entrée à fixer d’un commun accord, quand le logement sera prêt. Ce versement sera déduit des sommes dues à l’entrée (caution, puis loyers), à la signature du contrat. Aucun loyer n’est dû avant l’entrée.`;
  return htmlQuittance({
    ...d,
    titre: tr`REÇU DE RÉSERVATION`,
    objets: [
      { libelle: `${tr`Réservation de ${d.logement}`}${d.loyerMensuel > 0 ? tr` (loyer mensuel ${formatFCFA(d.loyerMensuel)})` : ''}`, montant: d.montant },
    ],
    reste: null,
    notes: suite,
    annule: null,
    filigrane: d.statut === 'annulee' ? tr`ANNULÉE` : undefined,
  });
});

export const htmlFacture = dansSaLangue((d: DonneesFacture): string => {
  const reste = Math.max(0, d.montant - d.regle);
  const statut = reste === 0 ? tr`Réglée` : d.regle > 0 ? tr`Partiellement réglée` : tr`À régler`;
  const corps = `<div class="bloc"><h2>${tr`Facture`}</h2>${tr`Période : <b>${echapper(moisCapitalise(d.periode.annee, d.periode.mois))}</b>`}<br>${tr`Émise le ${formatDateHeure(d.dateEmission)}`}<br>${tr`Échéance : <b>${formatDate(d.dateEcheance)}</b>`}</div><!--blocs-->
<table><thead><tr><th>${tr`Désignation`}</th><th class="num">${tr`Montant`}</th></tr></thead><tbody>
  <tr><td>${tr`Loyer`}</td><td class="num">${formatFCFA(d.loyer)}</td></tr>
  ${(d.charges ?? (d.toilettes > 0 ? [{ libelle: tr`Toilettes`, montant: d.toilettes }] : []))
    .map((c) => `<tr><td>${c.libelle === 'Toilettes' ? tr`Contribution toilettes` : echapper(tr(c.libelle))}</td><td class="num">${formatFCFA(c.montant)}</td></tr>`)
    .join('')}
</tbody></table>
<table class="totaux">
  <tr class="grand"><td>${tr`Total dû`}</td><td class="num">${formatFCFA(d.montant)}</td></tr>
  <tr><td>${tr`Déjà réglé`}</td><td class="num">${formatFCFA(d.regle)}</td></tr>
  <tr><td><b>${tr`Reste à payer`}</b></td><td class="num"><b>${formatFCFA(reste)}</b></td></tr>
  <tr><td>${tr`Statut`}</td><td class="num">${statut}</td></tr>
</table>`;
  return page(tr`FACTURE`, d.numero, corps, d, d.annulee ? tr`ANNULÉE` : undefined);
});

export interface DonneesFactureElectricite {
  /** Compteur vendu (électricité par défaut). */
  compteur?: Compteur;
  numero: string;
  date: string;
  /** Horodatage de l'enregistrement (ISO), pour l'heure. */
  enregistreLe: string;
  kwh: number;
  prixKwh: number;
  montantFacture: number;
  montantRecu: number;
  ecart: number;
  /** Index du compteur lu au moment de l'achat (null pour les ventes antérieures à cette information). */
  indexAchat: number | null;
  /** Index auquel le crédit est épuisé : le compteur est coupé à cet index. */
  indexCoupure: number | null;
  mode: string;
  annulee: boolean;
  filigrane?: string;
  emetteur: Emetteur;
  destinataire: Destinataire;
}

export const htmlFactureElectricite = dansSaLangue((d: DonneesFactureElectricite): string => {
  if (d.emetteur.modele_electricite !== 'complet') return htmlRecuCompteur(d);
  const c = COMPTEURS[d.compteur ?? 'electricite'];
  const formatKwh = (n: number) => `${formatIndex(n)} ${c.unite}`;
  const corps = `<div class="bloc"><h2>${tr`${c.nom} prépayée`}</h2>${tr`Date : <b>${formatDate(d.date)}</b>`}<br>${tr`Enregistrée le ${formatDateHeure(d.enregistreLe)}`}<br>${tr`Mode : ${echapper(d.mode)}`}<br>${d.annulee ? tr`Statut : Annulée` : tr`Statut : Payée`}</div><!--blocs-->
${chiffresCompteur(d, 34)}
<table><thead><tr><th>${tr`Désignation`}</th><th class="num">${tr`Quantité`}</th><th class="num">${tr`Prix unitaire`}</th><th class="num">${tr`Montant`}</th></tr></thead><tbody>
  <tr><td>${tr`${c.nom} prépayée`}</td><td class="num">${formatKwh(d.kwh)}</td><td class="num">${formatFCFA(d.prixKwh)} / ${c.unite}</td><td class="num">${formatFCFA(
    d.montantFacture
  )}</td></tr>
</tbody></table>
<table class="totaux">
  <tr class="grand"><td>${tr`Total facturé`}</td><td class="num">${formatFCFA(d.montantFacture)}</td></tr>
  <tr><td>${tr`Montant reçu`}</td><td class="num">${formatFCFA(d.montantRecu)}</td></tr>
  ${d.ecart > 0 ? `<tr><td>${tr`Rendu (arrondi à 0,1 ${c.unite})`}</td><td class="num">${formatFCFA(d.ecart)}</td></tr>` : ''}
</table>
${
  d.indexAchat !== null && d.indexCoupure !== null
    ? `<table style="margin-top:22px"><thead><tr><th>${tr`Compteur`}</th><th class="num">${tr`Index`}</th></tr></thead><tbody>
  <tr><td>${tr`Index lu au moment de l’achat`}</td><td class="num">${formatIndex(d.indexAchat)}</td></tr>
  ${
    Math.round((d.indexCoupure - d.indexAchat - d.kwh) * 10) / 10 !== 0
      ? `<tr><td>${tr`Crédit restant avant cet achat`}</td><td class="num">${
          d.indexCoupure - d.indexAchat - d.kwh > 0 ? '+' : '−'
        } ${formatKwh(Math.abs(Math.round((d.indexCoupure - d.indexAchat - d.kwh) * 10) / 10))}</td></tr>`
      : ''
  }
  <tr><td>${tr`${c.unite} achetés`}</td><td class="num">+ ${formatKwh(d.kwh)}</td></tr>
  <tr class="coupure"><td>${tr`<b>Le crédit expire à l’index</b> (coupure du compteur)`}</td><td class="num"><b>${formatIndex(d.indexCoupure)}</b></td></tr>
</tbody></table>
<p class="muted" style="margin-top:8px">${tr`L’index de coupure tient compte du crédit qui restait avant cet achat.`}</p>`
    : ''
}`;
  return page(tr`FACTURE`, d.numero, corps, d, d.annulee ? tr`ANNULÉE` : d.filigrane);
});

export interface DonneesAvisElectricite {
  avis: AvisElectricite;
  /** Date de l'avis (AAAA-MM-JJ). */
  date: string;
  /** Index au moment du dernier achat, pour situer la consommation sur la jauge (si connu). */
  indexDepart: number | null;
  emetteur: Emetteur;
  destinataire: Destinataire;
}

const TONS_AVIS: Record<CasAvis, { fond: string; texte: string; titre: string }> = {
  credit: { fond: colors.primary, texte: '#fff', titre: 'Crédit en cours' },
  bientot: { fond: colors.accent, texte: colors.ink, titre: 'Crédit bientôt épuisé' },
  epuise: { fond: colors.danger, texte: '#fff', titre: 'Crédit épuisé' },
  depasse: { fond: colors.danger, texte: '#fff', titre: 'Consommation sans crédit' },
};

/** Dessin du compteur : écran avec l'index actuel, voyant de la couleur de la situation. */
function dessinCompteur(indexActuel: number, couleur: string, unite: string): string {
  const chiffres = formatIndex(indexActuel);
  return `<svg width="190" height="230" viewBox="0 0 190 230" role="img" aria-label="${tr`Compteur à l’index ${echapper(chiffres)}`}">
  <rect x="5" y="5" width="180" height="220" rx="18" fill="#F4F1EA" stroke="${colors.ink}" stroke-width="4"/>
  <text x="95" y="38" text-anchor="middle" font-size="13" font-weight="700" fill="${colors.muted}" font-family="Arial">${tr`COMPTEUR`}</text>
  <rect x="22" y="52" width="146" height="58" rx="8" fill="#1F2A24"/>
  <text x="95" y="92" text-anchor="middle" font-size="28" font-weight="700" fill="#9BF2C4" font-family="Courier New, monospace">${echapper(chiffres)}</text>
  <text x="95" y="130" text-anchor="middle" font-size="12" fill="${colors.muted}" font-family="Arial">${unite}</text>
  <circle cx="95" cy="168" r="18" fill="${couleur}" stroke="${colors.ink}" stroke-width="3"/>
  ${unite === 'm³' ? `<path d="M95 153c-5 7-10 12-10 18a10 10 0 0 0 20 0c0-6-5-11-10-18z" fill="#fff"/>` : `<path d="M99 154 86 171h9l-4 13 13-18h-9z" fill="#fff"/>`}
  <rect x="40" y="200" width="110" height="8" rx="4" fill="${colors.border}"/>
</svg>`;
}

/** Avis au locataire : où en est son compteur, quand il sera coupé, ou ce qu'il doit s'il a dépassé. */
export const htmlAvisElectricite = dansSaLangue((d: DonneesAvisElectricite): string => {
  const a = d.avis;
  const c = COMPTEURS[a.compteur ?? 'electricite'];
  const formatKwh = (n: number) => `${formatIndex(n)} ${c.unite}`;
  const ton = TONS_AVIS[a.cas];
  const eau = a.compteur === 'eau';
  const depart = d.indexDepart !== null && d.indexDepart < a.indexCoupure ? d.indexDepart : null;
  const enCours = a.cas === 'credit' || a.cas === 'bientot';
  const part = depart === null ? (enCours ? 0.5 : 1) : Math.min(1, Math.max(0, (a.indexActuel - depart) / (a.indexCoupure - depart)));
  const message =
    a.cas === 'depasse'
      ? `${tr`Votre crédit s’est terminé à l’index <b>${formatIndex(a.indexCoupure)}</b>. Le compteur affiche <b>${formatIndex(a.indexActuel)}</b> : <b>${formatKwh(
          a.depasseKwh
        )}</b> ont été consommés sans crédit.`}`
      : a.cas === 'epuise'
        ? `${tr`Votre crédit est terminé : le compteur est arrivé à l’index de coupure <b>${formatIndex(a.indexCoupure)}</b>.`}`
        : `${tr`Le compteur affiche <b>${formatIndex(a.indexActuel)}</b>. Votre crédit se termine à l’index <b>${formatIndex(a.indexCoupure)}</b> : il reste <b>${formatKwh(
            a.resteKwh
          )}</b>${a.epuisementEstime ? `${tr`, à peu près jusqu’au <b>${formatDate(a.epuisementEstime)}</b>`}` : ''}.`}`;
  const fin =
    a.cas === 'depasse'
      ? `<table class="totaux"><tr class="grand"><td>${tr`Montant à régler`}</td><td class="num">${formatFCFA(a.montantDu)}</td></tr>
  <tr><td>${tr`Avant le`}</td><td class="num"><b>${formatDate(a.dateLimite!)}</b></td></tr></table>
<p style="color:${colors.danger};font-weight:700;margin-top:14px">${eau ? tr`Sans règlement à cette date, l’eau sera coupée.` : tr`Sans règlement à cette date, le courant sera coupé.`}</p>`
      : a.cas === 'epuise'
        ? `<p style="color:${colors.danger};font-weight:700;margin-top:14px">${eau ? tr`Merci de recharger avant le ${formatDate(a.dateLimite!)} : sans recharge, l’eau sera coupée.` : tr`Merci de recharger avant le ${formatDate(a.dateLimite!)} : sans recharge, le courant sera coupé.`}</p>`
        : `<p class="muted" style="margin-top:14px">${tr`Pensez à recharger avant l’index de coupure pour ne pas être coupé.`}</p>`;
  const corps = `<div class="bloc"><h2>${tr`Avis ${c.de}`}</h2>${tr`Date : <b>${formatDate(d.date)}</b>`}<br>${tr`Prix : ${formatFCFA(a.prixKwh)} / ${c.unite}`}</div><!--blocs-->
<div style="display:flex;gap:22px;align-items:center;margin-top:6px">
  ${dessinCompteur(a.indexActuel, ton.fond, c.unite)}
  <div style="flex:1">
    <div style="background:${ton.fond};color:${ton.texte};border-radius:12px;padding:12px 16px;font-size:18px;font-weight:800">${tr(ton.titre)}</div>
    <p style="font-size:14px;line-height:1.55;margin:12px 0">${message}</p>
    <div style="height:16px;border-radius:8px;background:${colors.border};overflow:hidden"><div style="height:16px;width:${Math.round(part * 100)}%;background:${ton.fond}"></div></div>
    <div style="display:flex;justify-content:space-between;font-size:11px;color:${colors.muted};margin-top:4px">
      <span>${depart !== null ? tr`Dernier achat : ${formatIndex(depart)}` : ''}</span><span>${tr`Coupure : ${formatIndex(a.indexCoupure)}`}</span>
    </div>
  </div>
</div>
<table style="margin-top:20px"><thead><tr><th>${tr`Compteur`}</th><th class="num">${tr`Valeur`}</th></tr></thead><tbody>
  <tr><td>${tr`Index actuel`}</td><td class="num">${formatIndex(a.indexActuel)}</td></tr>
  <tr class="coupure"><td>${tr`<b>Index de coupure</b> (fin du crédit payé)`}</td><td class="num"><b>${formatIndex(a.indexCoupure)}</b></td></tr>
  ${a.resteKwh > 0 ? `<tr><td>${tr`Crédit restant`}</td><td class="num">${formatKwh(a.resteKwh)}</td></tr>` : ''}
  ${a.depasseKwh > 0 ? `<tr><td>${tr`Consommé sans crédit`}</td><td class="num">${formatKwh(a.depasseKwh)}</td></tr>` : ''}
</tbody></table>
${fin}`;
  return page(tr`AVIS`, '', corps, d, undefined, `${c.nom} · ${formatDate(d.date)}`);
});
