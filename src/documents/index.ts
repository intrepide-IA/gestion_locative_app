/**
 * Documents PDF : chaque document est d'abord préparé (HTML), affiché dans l'aperçu de l'application,
 * puis partagé en PDF depuis cet aperçu.
 */
import { COMPTEURS, type Compteur } from '../domain/compteurs';
import { getDatabase, maisons } from '../db/client';
import { aujourdhui, formatMois } from '../domain/format';
import { emettreRecuEntree } from '../repositories/locataireRepository';
import { emettreFactureLoyer, listerEcheancesDuMois, previsionsDuMois, syntheseDuMois } from '../repositories/loyerRepository';
import { donneesAvisElectricite, donneesFacture, donneesFactureElectricite, donneesRecu, donneesRecuEntree, donneesRecuReservation, emetteur } from './donnees';
import {
  messageAvisElectricite,
  messageContrat,
  messageEtatDesLieux,
  messageFactureElectricite,
  messageFactureLoyer,
  messageRecu,
  messageRecuEntree,
  messageRecuReservation,
} from '../domain/messages';
import { donneesContrat, htmlContrat } from './contrat';
import { donneesEtatDesLieux, htmlEtatDesLieux, sectionEtatDesLieux } from './etatDesLieux';
import { htmlAvisElectricite, htmlFacture, htmlFactureElectricite, htmlRecu, htmlRecuEntree, htmlRecuReservation, totalEntree } from './gabarits';
import { applicationsWhatsApp, envoyerPdfWhatsApp, ouvrirDiscussionWhatsApp, partagerFichierBinaire, imprimerHtml, partagerPdf } from './partage';
import { contratDocx } from './contratWord';
import { etatDesLieuxXlsx } from './etatDesLieuxExcel';
import { htmlPages } from './documentSigne';
import { avecSouche } from './bordereaux';
import { htmlLivre, xlsxLivre } from './livre';
import { htmlRapportMensuel, lignesRapport } from './rapport';
import type { ModeleElectricite, ModeleRecu } from '../repositories/proprietaireRepository';
import { donneesLivre, type PeriodeLivre } from '../repositories/livreRepository';

import { lireContenuSigne, type TypeSigne } from '../repositories/documentsSignesRepository';
import { numeroWhatsApp } from '../domain/whatsapp';
import { avecLangue, langueCourante, tr, type Langue } from '../i18n';

export interface DocumentPdf {
  html: string;
  /** Nom du fichier PDF, sans extension. */
  nomFichier: string;
  titre: string;
  /** Largeur de mise en page, pour les documents qui peuvent aussi partir en image. */
  largeurImage?: number;
  /** Envoi direct sur WhatsApp : numéro du destinataire et message déjà rédigé. */
  whatsapp?: { telephone: string | null; message: string };
}

/**
 * Noms de fichiers lisibles dans WhatsApp sans ouvrir le PDF : type, mois concerné, locataire, numéro.
 * Ex. « Facture-loyer-septembre-2026-Awa-Houngbo-FAC-2026-00012 ».
 */
export function nomDocument(...parties: (string | number | null | undefined)[]): string {
  return parties
    .filter((p) => p !== null && p !== undefined && p !== '')
    .map((p) => String(p).trim().replace(/\s+/g, '-'))
    .join('-');
}

const moisDe = (lignes: { annee: number; mois: number }[]) =>
  lignes.length === 0
    ? tr`avance`
    : lignes.length === 1
      ? formatMois(lignes[0].mois, lignes[0].annee)
      : `${formatMois(lignes[0].mois, lignes[0].annee).split(' ')[0]}-${tr`a`}-${formatMois(lignes[lignes.length - 1].mois, lignes[lignes.length - 1].annee)}`;

const LARGEUR_PAGE = 820;
const largeurCompteur = (modele: ModeleElectricite | undefined) => (modele === 'complet' ? LARGEUR_PAGE : 480);
const nomMaison = async () => (await maisons.active()).nom;

export async function preparerRecu(paiementId: number): Promise<DocumentPdf> {
  const d = await donneesRecu(await getDatabase(), paiementId, await nomMaison());
  return {
    largeurImage: LARGEUR_PAGE,
    html: htmlRecu(d),
    nomFichier: avecLangue(d.destinataire.langue, () => nomDocument(tr`Recu-loyer`, moisDe(d.lignes), d.destinataire.nom, d.numero)),
    titre: tr`Reçu ${d.numero}`,
    whatsapp: {
      telephone: d.destinataire.telephone,
      message: avecLangue(d.destinataire.langue, () => messageRecu({
        nom: d.destinataire.nom,
        numero: d.numero,
        date: d.date,
        montant: d.montant,
        mois: d.lignes,
        avance: d.credit,
        soldeRestant: d.soldeRestant,
        proprietaire: d.emetteur.nom,
      })),
    },
  };
}

/** Reçu de tout ce qui est versé à l'entrée : cautions et loyers d'avance. */
export async function preparerRecuEntree(contratId: number): Promise<DocumentPdf> {
  const db = await getDatabase();
  await emettreRecuEntree(db, contratId);
  const d = await donneesRecuEntree(db, contratId, await nomMaison());
  return {
    largeurImage: LARGEUR_PAGE,
    html: htmlRecuEntree(d),
    nomFichier: avecLangue(d.destinataire.langue, () => nomDocument(tr`Recu-entree`, d.destinataire.nom, d.numero)),
    titre: tr`Reçu ${d.numero}`,
    whatsapp: {
      telephone: d.destinataire.telephone,
      message: avecLangue(d.destinataire.langue, () => messageRecuEntree({ nom: d.destinataire.nom, numero: d.numero, montant: totalEntree(d), logement: d.destinataire.logement, proprietaire: d.emetteur.nom })),
    },
  };
}

/** Rapport des loyers d'un mois pour la maison ouverte. */
export async function preparerRapportMensuel(annee: number, mois: number): Promise<DocumentPdf> {
  const db = await getDatabase();
  const jour = aujourdhui();
  const [echeances, previsions, synthese, maison, e] = await Promise.all([
    listerEcheancesDuMois(db, annee, mois, jour),
    previsionsDuMois(db, annee, mois, jour),
    syntheseDuMois(db, annee, mois, jour),
    nomMaison(),
    emetteur(db),
  ]);
  return {
    html: htmlRapportMensuel({
      emetteur: e,
      maison,
      periode: { annee, mois },
      date: jour,
      lignes: lignesRapport(echeances, previsions),
      encaisse: synthese.encaisse,
    }),
    nomFichier: nomDocument(tr`Rapport`, formatMois(mois, annee), maison),
    titre: tr`Rapport ${formatMois(mois, annee)}`,
  };
}

/** Reçu du versement d'une réservation (chambre retenue avant l'entrée). */
export async function preparerRecuReservation(reservationId: number): Promise<DocumentPdf> {
  const d = await donneesRecuReservation(await getDatabase(), reservationId, await nomMaison());
  return {
    largeurImage: LARGEUR_PAGE,
    html: htmlRecuReservation(d),
    nomFichier: avecLangue(d.destinataire.langue, () => nomDocument(tr`Recu-reservation`, d.logement, d.destinataire.nom, d.numero)),
    titre: tr`Reçu ${d.numero}`,
    whatsapp: {
      telephone: d.destinataire.telephone,
      message: avecLangue(d.destinataire.langue, () => messageRecuReservation({ nom: d.destinataire.nom, numero: d.numero, montant: d.montant, logement: d.logement, proprietaire: d.emetteur.nom })),
    },
  };
}

/** Facture d'une échéance (émise à la première préparation, puis réutilisée). */
export async function preparerFactureEcheance(echeanceId: number): Promise<DocumentPdf> {
  const db = await getDatabase();
  const numero = await emettreFactureLoyer(db, echeanceId);
  const d = await donneesFacture(db, numero, await nomMaison());
  return {
    largeurImage: LARGEUR_PAGE,
    html: htmlFacture(d),
    nomFichier: avecLangue(d.destinataire.langue, () => nomDocument(tr`Facture-loyer`, formatMois(d.periode.mois, d.periode.annee), d.destinataire.nom, numero)),
    titre: tr`Facture ${numero}`,
    whatsapp: {
      telephone: d.destinataire.telephone,
      message: avecLangue(d.destinataire.langue, () => messageFactureLoyer({
        nom: d.destinataire.nom,
        numero,
        periode: d.periode,
        dateEcheance: d.dateEcheance,
        reste: Math.max(0, d.montant - d.regle),
        proprietaire: d.emetteur.nom,
      })),
    },
  };
}

export async function preparerFactureElectricite(achatId: number): Promise<DocumentPdf> {
  const d = await donneesFactureElectricite(await getDatabase(), achatId, await nomMaison());
  return {
    largeurImage: largeurCompteur(d.emetteur.modele_electricite),
    html: htmlFactureElectricite(d),
    nomFichier: avecLangue(d.destinataire.langue, () => nomDocument(d.compteur === 'eau' ? tr`Facture-eau` : tr`Facture-electricite`, `${d.kwh}${d.compteur === 'eau' ? 'm3' : 'kWh'}`, tr`du`, d.date.split('-').reverse().join('-'), d.destinataire.nom, d.numero)),
    titre: tr`Facture ${d.numero}`,
    whatsapp: {
      telephone: d.destinataire.telephone,
      message: avecLangue(d.destinataire.langue, () => messageFactureElectricite({
        nom: d.destinataire.nom,
        numero: d.numero,
        kwh: d.kwh,
        montant: d.montantFacture,
        indexCoupure: d.indexCoupure,
        proprietaire: d.emetteur.nom,
        compteur: d.compteur,
      })),
    },
  };
}

/** Exemple d'un modèle de reçu, aux couleurs du bailleur, avec un locataire fictif et la mention EXEMPLE. */
export async function preparerExemple(quoi: 'loyer' | 'compteur', modele_recu: ModeleRecu, modele_electricite: ModeleElectricite): Promise<DocumentPdf> {
  const e = { ...(await emetteur(await getDatabase())), modele_recu, modele_electricite };
  const date = aujourdhui();
  const annee = Number(date.slice(0, 4));
  const commun = { date, enregistreLe: new Date().toISOString(), mode: tr`Espèces`, emetteur: e, destinataire: { langue: langueCourante(), nom: tr`Nom du locataire`, telephone: null, logement: 'Chambre 1', maison: await nomMaison() } };
  const html =
    quoi === 'loyer'
      ? htmlRecu(
          {
            ...commun,
            numero: `REC-${annee}-00000`,
            montant: 75000,
            reference: null,
            lignes: [1, 2, 3].map((mois) => ({ annee, mois, montant: 25000 })),
            credit: 0,
            soldeRestant: 0,
            annule: null,
          },
          tr`EXEMPLE`
        )
      : htmlFactureElectricite({
          ...commun,
          numero: `FAC-${annee}-00000`,
          kwh: 9,
          prixKwh: 200,
          montantFacture: 1800,
          montantRecu: 1800,
          ecart: 0,
          indexAchat: 229,
          indexCoupure: 234,
          annulee: false,
          filigrane: tr`EXEMPLE`,
        });
  return { html, nomFichier: tr`Exemple-recu`, titre: tr`Exemple de reçu`, largeurImage: quoi === 'loyer' ? LARGEUR_PAGE : largeurCompteur(modele_electricite) };
}

/** Avis d'électricité (ou d'eau) : situation du compteur, date de coupure, ou somme due en cas de dépassement. */
export async function preparerAvisElectricite(contratId: number, dateLimite: string, compteur: Compteur = 'electricite'): Promise<DocumentPdf> {
  const d = await donneesAvisElectricite(await getDatabase(), contratId, aujourdhui(), dateLimite, compteur);
  return {
    html: htmlAvisElectricite(d),
    nomFichier: avecLangue(d.destinataire.langue, () => nomDocument(compteur === 'eau' ? tr`Avis-eau` : tr`Avis-electricite`, tr`du`, d.date.split('-').reverse().join('-'), d.destinataire.nom)),
    titre: tr`Avis ${COMPTEURS[compteur].de} — ${d.destinataire.nom}`,
    whatsapp: { telephone: d.destinataire.telephone, message: avecLangue(d.destinataire.langue, () => messageAvisElectricite(d.avis, d.destinataire.nom, d.emetteur.nom)) },
  };
}

/** Contrat de bail, avec la fiche d'état des lieux en annexe si elle existe, ou seul. */
export async function preparerContrat(contratId: number, avecEtatDesLieux = true): Promise<DocumentPdf> {
  const db = await getDatabase();
  const d = await donneesContrat(db, contratId);
  const edl = await donneesEtatDesLieux(db, contratId, aujourdhui());
  const annexe = avecEtatDesLieux && (edl.entree || edl.sortie) ? (langue?: Langue) => sectionEtatDesLieux({ ...edl, langue: langue ?? d.langue }) : '';
  return {
    html: htmlContrat(d, annexe),
    nomFichier: avecLangue(d.langue, () => tr`Contrat-bail-${d.locataire.nom}`),
    titre: tr`Contrat de bail — ${d.locataire.nom}`,
    whatsapp: {
      telephone: d.locataire.telephone,
      message: avecLangue(d.locataire.langue, () => messageContrat({ nom: d.locataire.nom, logement: d.logement, signe: !!d.bail.signe_le, proprietaire: d.bailleur.nom })),
    },
  };
}

export async function preparerEtatDesLieux(contratId: number): Promise<DocumentPdf> {
  const db = await getDatabase();
  const d = await donneesEtatDesLieux(db, contratId, aujourdhui());
  const tel = await db.get<{ telephone: string | null }>(
    'SELECT t.telephone FROM contrats c JOIN locataires t ON t.id = c.locataire_id WHERE c.id = ?',
    [contratId]
  );
  return {
    html: htmlEtatDesLieux(d),
    nomFichier: avecLangue(d.langue, () => tr`Etat-des-lieux-${d.locataire}`),
    titre: tr`État des lieux — ${d.locataire}`,
    whatsapp: {
      telephone: tel?.telephone ?? null,
      message: avecLangue(d.langue, () => messageEtatDesLieux({
        nom: d.locataire,
        logement: d.logement,
        type: d.entree && d.sortie ? 'les deux' : d.sortie ? 'sortie' : 'entree',
        proprietaire: d.proprietaire,
      })),
    },
  };
}

/** Contrat à modifier dans Word, puis à imprimer et signer sur papier. */
export async function exporterContratWord(contratId: number): Promise<void> {
  const d = await donneesContrat(await getDatabase(), contratId);
  await partagerFichierBinaire(
    contratDocx(d),
    `${avecLangue(d.langue, () => tr`Contrat-bail-${d.locataire.nom}`)}.docx`,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    tr`Contrat de bail (Word)`
  );
}

/** État des lieux à modifier dans Excel : celui du contrat, ou une grille vide (null). */
export async function exporterEtatDesLieuxExcel(contratId: number | null): Promise<void> {
  const d = contratId === null ? null : await donneesEtatDesLieux(await getDatabase(), contratId, aujourdhui());
  await partagerFichierBinaire(
    etatDesLieuxXlsx(d),
    `${avecLangue(d ? d.langue : langueCourante(), () => tr`Etat-des-lieux-${d?.locataire ?? tr`vide`}`)}.xlsx`,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    tr`État des lieux (Excel)`
  );
}

const TITRES_SIGNES: Record<TypeSigne, string> = {
  contrat: 'Contrat signé',
  entree: 'État des lieux d’entrée signé',
  sortie: 'État des lieux de sortie signé',
};

/** Document signé sur papier : les photos s'ouvrent dans l'aperçu, un PDF part tel quel (résultat null). */
export async function ouvrirDocumentSigne(contratId: number, type: TypeSigne): Promise<DocumentPdf | null> {
  const db = await getDatabase();
  const contenu = await lireContenuSigne(db, contratId, type);
  const d = await donneesContrat(db, contratId);
  const titre = `${tr(TITRES_SIGNES[type])} — ${d.locataire.nom}`;
  const nomFichier = titre.replace(' — ', ' ');
  if (contenu.format === 'pdf') {
    const octets = Uint8Array.from(atob(contenu.fichiers[0].split(',')[1]), (c) => c.charCodeAt(0));
    await partagerFichierBinaire(octets, `${nomFichier}.pdf`, 'application/pdf', titre);
    return null;
  }
  const infos = { nom: d.locataire.nom, logement: d.logement, proprietaire: d.bailleur.nom };
  return {
    html: htmlPages(contenu.fichiers, titre),
    nomFichier,
    titre,
    whatsapp: {
      telephone: d.locataire.telephone,
      message: avecLangue(d.locataire.langue, () => type === 'contrat' ? messageContrat({ ...infos, signe: true }) : messageEtatDesLieux({ ...infos, type })),
    },
  };
}

export function imprimerDocument(doc: DocumentPdf): Promise<void> {
  return imprimerHtml(avecSouche(doc.html));
}

export function partagerDocument(doc: DocumentPdf): Promise<void> {
  return partagerPdf(doc.html, doc.nomFichier, doc.titre);
}

/** Numéro WhatsApp du destinataire du document (format international), ou null. */
export const numeroWhatsAppDocument = (doc: DocumentPdf) => numeroWhatsApp(doc.whatsapp?.telephone);

/** Envoie le PDF et son message directement au numéro WhatsApp du locataire. */
export function envoyerDocumentWhatsApp(
  doc: DocumentPdf,
  message = doc.whatsapp?.message ?? '',
  application: string | null = null
): Promise<'pdf' | 'texte'> {
  const numero = numeroWhatsAppDocument(doc);
  if (!numero || !doc.whatsapp) return Promise.reject(new Error(tr`Aucun numéro WhatsApp valide pour ce locataire.`));
  return envoyerPdfWhatsApp(doc.html, doc.nomFichier, numero, message, application);
}
export { applicationsWhatsApp };

/** Ouvre la discussion WhatsApp du destinataire avec le message (sans le PDF). */
export function ouvrirDiscussionDocument(doc: DocumentPdf, message = doc.whatsapp?.message ?? '', application: string | null = null): Promise<void> {
  const numero = numeroWhatsAppDocument(doc);
  if (!numero) return Promise.reject(new Error(tr`Aucun numéro WhatsApp valide pour ce locataire.`));
  return ouvrirDiscussionWhatsApp(numero, message, application);
}

/** Livre de tenue de la maison active : PDF (document relié) ou classeur Excel, puis feuille de partage. */
export async function exporterLivre(periode: PeriodeLivre, format: 'pdf' | 'excel'): Promise<void> {
  const maison = await maisons.active();
  const livre = await donneesLivre(await getDatabase(), maison.nom, periode, aujourdhui());
  const nom = tr`Livre-de-tenue-${maison.nom}-${periode.libelle}`;
  if (format === 'pdf') await partagerPdf(htmlLivre(livre), nom, tr`Livre de tenue`);
  else
    await partagerFichierBinaire(
      xlsxLivre(livre),
      `${nom}.xlsx`,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      tr`Livre de tenue (Excel)`
    );
}
