/** Rapport mensuel : loyers attendus, payés et restants, locataire par locataire. */
import { formatDate, formatFCFA, formatMois } from '../domain/format';
import type { EcheanceDetaillee, PrevisionMois } from '../repositories/loyerRepository';
import { colors } from '../theme/colors';
import { blocSignature, echapper, identifiants, logo, telephones, type Emetteur } from './commun';
import { langueCourante, tr } from '../i18n';

export interface LigneRapport {
  locataire: string;
  logement: string;
  attendu: number;
  paye: number;
}

export interface DonneesRapport {
  emetteur: Emetteur;
  maison: string;
  periode: { annee: number; mois: number };
  date: string;
  lignes: LigneRapport[];
  /** Argent reçu pendant le mois, quel que soit le mois de loyer réglé. */
  encaisse: number;
}

export const lignesRapport = (echeances: EcheanceDetaillee[], previsions: PrevisionMois[]): LigneRapport[] => [
  ...echeances.map((e) => ({
    locataire: e.locataire_nom,
    logement: e.logement_reference,
    attendu: e.montant_du,
    paye: Math.min(e.paye, e.montant_du),
  })),
  ...previsions.map((p) => ({ locataire: p.locataire_nom, logement: p.logement_reference, attendu: p.montant, paye: p.regle })),
];

export function htmlRapportMensuel(d: DonneesRapport): string {
  const F = formatFCFA;
  const attendu = d.lignes.reduce((t, l) => t + l.attendu, 0);
  const paye = d.lignes.reduce((t, l) => t + l.paye, 0);
  const statut = (l: LigneRapport) => (l.paye >= l.attendu ? tr`Payé` : l.paye > 0 ? tr`Partiel` : tr`Non payé`);
  const case_ = (libelle: string, montant: number, couleur: string) =>
    `<td><div>${libelle}</div><b style="color:${couleur}">${F(montant)}</b></td>`;
  return `<!doctype html><html lang="${langueCourante()}"><head><meta charset="utf-8"><title>${tr`Rapport mensuel`}</title><style>
@page{size:A4;margin:14mm}
*{box-sizing:border-box}
body{font-family:Inter,Roboto,Arial,sans-serif;color:${colors.ink};font-size:14px;line-height:1.45;margin:0;padding:28px;background:#fff}
h1{font-size:24px;margin:22px 0 2px;color:${colors.primary}}
.tete{display:flex;gap:14px;align-items:center;border-bottom:2px solid ${colors.primary};padding-bottom:14px}
table{width:100%;border-collapse:collapse}
.synthese{margin:18px 0}.synthese td{border:1px solid #D9E0DB;padding:12px 14px;width:33.3%}.synthese b{font-size:20px}
.liste th{text-align:left;background:${colors.primary};color:#fff;padding:9px 10px}
.liste td{padding:9px 10px;border-bottom:1px solid #D9E0DB}
.liste .n{text-align:right;white-space:nowrap}
.liste tr{page-break-inside:avoid}.liste .total td{font-weight:700;border-top:2px solid ${colors.primary}}
</style></head><body>
<div class="tete">${logo(d.emetteur)}<div><b style="font-size:18px">${echapper(d.emetteur.nom)}</b><div>${echapper(
    [d.emetteur.adresse, telephones(d.emetteur)].filter(Boolean).join(' · ')
  )}</div><div>${echapper(identifiants(d.emetteur))}</div></div></div>
<h1>${tr`Rapport de ${echapper(formatMois(d.periode.mois, d.periode.annee))}`}</h1>
<div>${tr`${echapper(d.maison)} · établi le ${formatDate(d.date)}`}</div>
<table class="synthese"><tr>${case_(tr`Attendu`, attendu, colors.ink)}${case_(tr`Payé`, paye, '#1E7A46')}${case_(tr`Reste à payer`, attendu - paye, attendu > paye ? colors.danger : colors.ink)}</tr></table>
${
  d.lignes.length
    ? `<table class="liste"><thead><tr><th>${tr`Logement`}</th><th>${tr`Locataire`}</th><th class="n">${tr`Attendu`}</th><th class="n">${tr`Payé`}</th><th class="n">${tr`Reste`}</th><th>${tr`Situation`}</th></tr></thead><tbody>${d.lignes
        .map(
          (l) =>
            `<tr><td>${echapper(l.logement)}</td><td>${echapper(l.locataire)}</td><td class="n">${F(l.attendu)}</td><td class="n">${F(l.paye)}</td><td class="n">${F(l.attendu - l.paye)}</td><td>${statut(l)}</td></tr>`
        )
        .join('')}<tr class="total"><td colspan="2">${tr`Total`}</td><td class="n">${F(attendu)}</td><td class="n">${F(paye)}</td><td class="n">${F(attendu - paye)}</td><td></td></tr></tbody></table>`
    : tr`<p>Aucun loyer pour ce mois.</p>`
}
<p>${tr`Argent reçu pendant le mois, avances et retards compris : <b>${F(d.encaisse)}</b>`}</p>
<div style="display:flex;justify-content:flex-end;margin-top:26px">${blocSignature(d.emetteur)}</div>
</body></html>`;
}
