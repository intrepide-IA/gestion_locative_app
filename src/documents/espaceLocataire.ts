/**
 * Espace du locataire : ce que l'application publie pour lui (échéances, compteurs, contrat signé, reçus et factures).
 * Rien d'un autre locataire n'y entre. L'accès en cours est gardé dans la base de la maison (table parametres).
 */
import { htmlPages } from './documentSigne';
import { getDocumentSigne, lireContenuSigne } from '../repositories/documentsSignesRepository';
import type { SqlDatabase } from '../db/types';
import { COMPTEURS, type Compteur } from '../domain/compteurs';
import type { LigneEcheancier } from '../domain/echeances';
import { formatMois } from '../domain/format';
import { avecLangue, tr, type Langue } from '../i18n';
import { getBail } from '../repositories/bauxRepository';
import { achatsDuContrat, situationElectricite } from '../repositories/electriciteRepository';
import { contratsDuLocataire, getLocataire } from '../repositories/locataireRepository';
import { echeancesDuLocataire, echeancierDuLocataire, paiementsDuLocataire, situationLocataire } from '../repositories/loyerRepository';
import { lireSuivi } from '../repositories/parametresRepository';
import { getProprietaire } from '../repositories/proprietaireRepository';
import { donneesFacture, donneesFactureElectricite, donneesRecu, donneesRecuEntree } from './donnees';
import { htmlFacture, htmlFactureElectricite, htmlRecu, htmlRecuEntree, totalEntree } from './gabarits';
import { lireLiens, preparerEnvoi, type LienSignature } from './signatureDistance';

export interface AccesLocataire {
  id: string;
  /** Clé de chiffrement (hexadécimal) : seulement ici et dans le lien, jamais sur le serveur. */
  cle: string;
  invitation: string;
  expire_le: string;
  /** Empreinte du dernier contenu envoyé : on ne renvoie que ce qui a changé. */
  publie: string;
}

export interface DocumentPublie {
  type: 'contrat' | 'recu' | 'facture' | 'compteur';
  titre: string;
  date: string | null;
  montant: number | null;
  html: string;
}

export interface ContenuLocataire {
  /** Langue de la page et des documents ; absente = français. */
  langue?: Langue;
  nom: string;
  logement: string;
  bailleur: { nom: string; telephone: string | null };
  avance: number;
  /** Sans statut : la page calcule les retards à la date du jour, même si l'application n'a rien envoyé depuis. */
  echeances: Pick<LigneEcheancier, 'annee' | 'mois' | 'date' | 'montant' | 'regle'>[];
  compteurs: { nom: string; unite: string; stock: number; coupure: number; epuisement: string | null; releveLe: string | null }[];
  /** Adresse de signature : seulement si le propriétaire a ouvert la signature et que le locataire n'a pas signé. */
  signer: string | null;
  documents: DocumentPublie[];
  /** Images communes aux documents : « @image:N@ » dans le html renvoie à la N-ième. */
  images: string[];
}

/** shortcut: les 24 derniers documents de chaque sorte, à paginer si des locataires réclament les plus anciens. */
// shortcut: le serveur refuse un espace de plus de 6 Mo chiffrés ; un contrat papier plus lourd, ou en PDF, n'y est pas publié.
const PAPIER_MAX = 3_000_000;
const DOCUMENTS_MAX = 24;
const PREFIXE = 'acces_locataire:';

export async function lireAcces(db: SqlDatabase): Promise<{ locataireId: number; acces: AccesLocataire }[]> {
  const lignes = await db.all<{ cle: string; valeur: string }>('SELECT cle, valeur FROM parametres WHERE cle LIKE ?', [`${PREFIXE}%`]);
  return lignes.map((l) => ({ locataireId: Number(l.cle.slice(PREFIXE.length)), acces: JSON.parse(l.valeur) as AccesLocataire }));
}

export async function ecrireAcces(db: SqlDatabase, locataireId: number, acces: AccesLocataire | null): Promise<void> {
  if (!acces) await db.run('DELETE FROM parametres WHERE cle = ?', [`${PREFIXE}${locataireId}`]);
  else
    await db.run('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur', [
      `${PREFIXE}${locataireId}`,
      JSON.stringify(acces),
    ]);
}

/** Contenu publié pour un locataire, ou null s'il a été supprimé ou retiré : son accès doit alors être coupé. */
export async function contenuLocataire(
  db: SqlDatabase,
  locataireId: number,
  jour: string,
  adresseSignature: (lien: LienSignature) => string,
  maison?: string
): Promise<ContenuLocataire | null> {
  const locataire = await getLocataire(db, locataireId);
  if (!locataire || locataire.archive) return null;
  const [proprietaire, contrats, situation, { lignes }, echeances, paiements, liens] = await Promise.all([
    getProprietaire(db),
    contratsDuLocataire(db, locataireId),
    situationLocataire(db, locataireId),
    echeancierDuLocataire(db, locataireId, jour, 6),
    echeancesDuLocataire(db, locataireId, jour),
    paiementsDuLocataire(db, locataireId),
    lireLiens(db),
  ]);
  const suivi = await lireSuivi(db);
  const contrat = contrats[0];
  const dans = (rediger: () => string) => avecLangue(locataire.langue, rediger);
  const documents: DocumentPublie[] = [];
  const compteurs: ContenuLocataire['compteurs'] = [];
  let signer: string | null = null;
  let recusRemplaces: string[] = [];

  if (contrat) {
    // Numéroté quand le propriétaire l'ouvre : une caution inscrite au contrat ne prouve pas, seule, qu'elle a été versée.
    const { recu_entree } = (await db.get<{ recu_entree: string | null }>('SELECT recu_entree FROM contrats WHERE id = ?', [contrat.id]))!;
    if (recu_entree) {
      const entree = await donneesRecuEntree(db, contrat.id, maison);
      const montant = totalEntree(entree);
      if (montant > 0) {
        documents.push({ type: 'recu', titre: dans(() => tr`Reçu d’entrée ${recu_entree}`), date: entree.date, montant, html: htmlRecuEntree(entree) });
        recusRemplaces = entree.recusRemplaces;
      }
    }
    const bail = await getBail(db, contrat.id);
    // Un contrat non signé reste chez le propriétaire : le locataire ne le lit que par la signature ouverte pour lui.
    const papier = await getDocumentSigne(db, contrat.id, 'contrat');
    if (papier?.format === 'photos' && papier.taille <= PAPIER_MAX) {
      const { fichiers } = await lireContenuSigne(db, contrat.id, 'contrat');
      documents.push({ type: 'contrat', titre: dans(() => tr`Contrat de location`), date: papier.signe_le, montant: null, html: htmlPages(fichiers, dans(() => tr`Contrat de location`)) });
    } else if (bail.signature_locataire) {
      documents.push({ type: 'contrat', titre: dans(() => tr`Contrat de location`), date: bail.signe_le, montant: null, html: (await preparerEnvoi(db, contrat.id)).document.html });
    } else if (contrat.statut === 'actif' && !papier) {
      const lien = liens.find((l) => l.contratId === contrat.id)?.lien;
      if (lien && lien.expire_le.slice(0, 10) >= jour) signer = adresseSignature(lien);
    }
    for (const compteur of Object.keys(COMPTEURS) as Compteur[]) {
      const { unite } = COMPTEURS[compteur];
      const nom = dans(() => COMPTEURS[compteur].nom);
      const achats = (await achatsDuContrat(db, contrat.id, compteur)).filter((a) => a.facture_numero && !a.annule_le);
      const s = contrat.statut === 'actif' && suivi[compteur] ? await situationElectricite(db, contrat.id, compteur) : null;
      if (s && (achats.length || s.dernier_releve_le)) {
        compteurs.push({ nom, unite, stock: s.stock, coupure: s.index_coupure, epuisement: s.epuisement_estime, releveLe: s.dernier_releve_le });
      }
      for (const a of achats.slice(0, DOCUMENTS_MAX)) {
        documents.push({ type: 'compteur', titre: dans(() => tr`${nom} : ${a.kwh} ${unite}`), date: a.date_achat, montant: a.montant_facture, html: htmlFactureElectricite(await donneesFactureElectricite(db, a.id, maison)) });
      }
    }
  }
  for (const p of paiements.filter((x) => x.recu_numero && !x.annule_le && !recusRemplaces.includes(x.recu_numero)).slice(0, DOCUMENTS_MAX)) {
    documents.push({ type: 'recu', titre: dans(() => tr`Reçu ${p.recu_numero}`), date: p.date_paiement, montant: p.montant, html: htmlRecu(await donneesRecu(db, p.id, maison)) });
  }
  for (const e of echeances.filter((x) => x.facture_numero).slice(0, DOCUMENTS_MAX)) {
    documents.push({ type: 'facture', titre: dans(() => tr`Loyer ${formatMois(e.mois, e.annee)}`), date: e.date_echeance, montant: e.montant_du, html: htmlFacture(await donneesFacture(db, e.facture_numero!, maison)) });
  }

  // La signature du bailleur est dans chaque document : une seule copie est envoyée.
  const images: string[] = [];
  for (const d of documents) {
    d.html = d.html.replace(/data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+/g, (image) => {
      const i = images.indexOf(image);
      return `@image:${i >= 0 ? i : images.push(image) - 1}@`;
    });
  }

  return {
    ...(locataire.langue === 'en' ? { langue: locataire.langue } : {}),
    nom: locataire.nom_complet,
    logement: contrat?.logement_reference ?? '',
    bailleur: { nom: proprietaire?.nom ?? '', telephone: proprietaire?.telephone ?? null },
    avance: situation.credit,
    echeances: lignes.map(({ annee, mois, date, montant, regle }) => ({ annee, mois, date, montant, regle })),
    compteurs,
    signer,
    documents,
    images,
  };
}
