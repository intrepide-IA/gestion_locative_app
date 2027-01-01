/**
 * Contrat de bail d'habitation (modèle du propriétaire, articles 1 à 12), rempli avec les données réelles.
 * Toutes les valeurs saisies sont échappées ; les images (signatures, pièce) doivent être des « data: ».
 */
import type { SqlDatabase } from '../db/types';
import { dateEcheance, premierMoisFacture } from '../domain/echeances';
import { ErreurMetier } from '../domain/erreurs';
import { formatDate, formatFCFA } from '../domain/format';
import { formatIndex } from '../domain/compteurs';
import { getBail, type Bail } from '../repositories/bauxRepository';
import { colors } from '../theme/colors';
import { echapper, imageSignature, SYMBOLE } from './gabarits';
import { entrelacer, MODELE_PAR_DEFAUT, MODELES_INTEGRES, modeleEnHtml, NOM_MODELE_ONILE, STYLE_TRADUCTION, type ModeleContrat } from '../domain/modeleContrat';
import { libelleType, type TypeLogement } from '../repositories/logementRepository';
import { avecLangue, langueCourante, lireLangue, tr, type Langue } from '../i18n';

export interface DonneesContrat {
  bail: Bail;
  /** `mandant` : propriétaire de la maison quand une agence la gère pour lui. */
  bailleur: { nom: string; mandant?: string | null; adresse: string | null; telephone: string | null; signatureProfil: string | null };
  /** `langue` : celle du locataire, pour les messages ; celle du contrat est au premier niveau. */
  locataire: { nom: string; telephone: string | null; pieceIdentite: string | null; langue: Langue };
  logement: string;
  typeLogement: string | null;
  loyer: number;
  toilettes: number;
  caution: number;
  cautionElectricite: number;
  cautionEau: number;
  /** Frais en plus du loyer (poubelle, gardiennage…) et cautions prises dessus. */
  frais: { libelle: string; montant: number; caution: number }[];
  /** Prix du m³ si l'eau est suivie au compteur. */
  prixM3: number | null;
  jourEcheance: number;
  dateDebut: string;
  /** Mois du premier loyer fixé sur le contrat (AAAA-MM) ; absent : le mois suivant l'entrée. */
  premierMois?: string | null;
  dateFin: string | null;
  /** Modèle personnalisé du propriétaire (Paramètres → Modèle de contrat), sinon le modèle Onílé. */
  modele: string | null;
  /** Langue principale du contrat : celle du propriétaire quand il y en a deux. */
  langue?: Langue;
  /** Langue du locataire quand elle diffère : chaque ligne est alors répétée dans cette langue. */
  langue2?: Langue | null;
}

/** « a, b et c » ; null si la liste est vide. */
function listeFrais(elements: string[]): string | null {
  if (!elements.length) return null;
  return elements.length === 1 ? elements[0] : tr`${elements.slice(0, -1).join(', ')} et ${elements[elements.length - 1]}`;
}

/** Une agence signe au nom du propriétaire de la maison. */
export const nomBailleur = (d: DonneesContrat) => (d.bailleur.mandant ? tr`${d.bailleur.mandant}, représenté par ${d.bailleur.nom}` : d.bailleur.nom);

const anglaisDe = (modele: string) => MODELES_INTEGRES.find((m) => m.texte === modele)?.anglais;

/**
 * Langue du propriétaire (celle de l'application), puis celle du locataire si elle diffère.
 * Un contrat déjà signé garde celles de sa signature : « fr+en » ; une seule langue avant la version 1.3.0.
 * Un modèle écrit par le propriétaire n'a pas de traduction : il reste dans sa langue, dates et montants compris.
 */
function languesContrat(bail: Bail, modele: string | null, locataire: Langue): [Langue, Langue | null] {
  const signees = bail.signature_bailleur || bail.signature_locataire ? (bail.langue ?? 'fr') : null;
  const [premiere, seconde] = signees ? signees.split('+').map(lireLangue) : [langueCourante(), locataire];
  const ancienne = signees !== null && !signees.includes('+');
  if (modele && (ancienne || !anglaisDe(modele))) {
    if (/bailleur/i.test(modele.replace(/\{\{.*?\}\}/g, ''))) return ['fr', null];
    return [premiere === 'en' || seconde === 'en' ? 'en' : 'fr', null];
  }
  return [premiere, seconde && seconde !== premiere ? seconde : null];
}

/** Texte du modèle dans la langue demandée. */
export const texteModele = (d: DonneesContrat, langue: Langue): string => {
  const modele = d.modele ?? MODELE_PAR_DEFAUT;
  return (langue === 'en' && anglaisDe(modele)) || modele;
};

export async function donneesContrat(db: SqlDatabase, contratId: number): Promise<DonneesContrat> {
  const c = await db.get<{
    loyer: number;
    toilettes: number;
    caution: number;
    caution_electricite: number;
    caution_eau: number;
    prix_m3: number | null;
    jour_echeance: number;
    premier_mois: string | null;
    date_debut: string;
    date_fin: string | null;
    nom_complet: string;
    telephone: string | null;
    piece_identite: string | null;
    reference: string;
    type: TypeLogement;
    type_libelle: string | null;
    langue: string;
  }>(
    `SELECT c.loyer, c.toilettes, c.caution, c.caution_electricite, c.caution_eau, c.prix_m3, c.jour_echeance, c.premier_mois, c.date_debut, c.date_fin, t.nom_complet, t.telephone, t.piece_identite, t.langue, l.reference, l.type, l.type_libelle
     FROM contrats c JOIN locataires t ON t.id = c.locataire_id JOIN logements l ON l.id = c.logement_id WHERE c.id = ?`,
    [contratId]
  );
  if (!c) throw new ErreurMetier(tr`Contrat introuvable.`);
  const p = await db.get<{ nom: string; adresse: string | null; telephone: string | null; signature: string | null; mandant: string | null }>(
    "SELECT nom, adresse, telephone, signature, CASE WHEN type_compte = 'agence' THEN proprietaire_maison END AS mandant FROM proprietaire WHERE id = 1"
  );
  const bail = await getBail(db, contratId);
  const texte = (bail.modele ?? (await lireModeleContrat(db))) || null;
  const modele = texte === MODELE_PAR_DEFAUT ? null : texte;
  const [langue, langue2] = languesContrat(bail, modele, lireLangue(c.langue));
  const signe = bail.signature_bailleur || bail.signature_locataire;
  return {
    bail,
    bailleur: {
      nom: p?.nom ?? '',
      mandant: (signe ? bail.proprietaire_maison : p?.mandant) ?? null,
      adresse: p?.adresse ?? null, telephone: p?.telephone ?? null, signatureProfil: p?.signature ?? null,
    },
    locataire: { nom: c.nom_complet, telephone: c.telephone, pieceIdentite: c.piece_identite, langue: lireLangue(c.langue) },
    logement: c.reference,
    typeLogement: c.type === 'autre' && !c.type_libelle ? null : libelleType(c),
    loyer: c.loyer,
    toilettes: c.toilettes,
    caution: c.caution,
    cautionElectricite: c.caution_electricite ?? 0,
    cautionEau: c.caution_eau ?? 0,
    frais: await db.all<{ libelle: string; montant: number; caution: number }>(
      'SELECT libelle, montant, caution FROM charges_contrat WHERE contrat_id = ? ORDER BY ordre, id',
      [contratId]
    ),
    prixM3: c.prix_m3 ?? null,
    jourEcheance: c.jour_echeance,
    dateDebut: c.date_debut,
    premierMois: c.premier_mois,
    dateFin: c.date_fin,
    modele,
    langue,
    langue2,
  };
}

/** Veille du jour anniversaire : un an à partir du 01/01/2027 se termine le 31/12/2027. */
function finDeBail(debut: string, annees: number): string {
  const [a, m, j] = debut.split('-').map(Number);
  return new Date(Date.UTC(a + annees, m - 1, j - 1)).toISOString().slice(0, 10);
}

/** Informations du contrat pour remplir un modèle personnalisé (clés de VARIABLES_MODELE). */
export const valeursContrat = (d: DonneesContrat, langue = d.langue): Record<string, string | null> => avecLangue(langue, () => valeurs(d));

function valeurs(d: DonneesContrat): Record<string, string | null> {
  const b = d.bail;
  const [annee, m] = premierMoisFacture(d.dateDebut, d.premierMois).split('-').map(Number);
  const nombre = (n: number | null) => (n === null ? null : String(n));
  return {
    bailleur_nom: nomBailleur(d),
    bailleur_adresse: d.bailleur.adresse,
    bailleur_telephone: d.bailleur.telephone,
    locataire_nom: d.locataire.nom,
    locataire_adresse: b.locataire_adresse,
    locataire_telephone: d.locataire.telephone,
    locataire_piece: d.locataire.pieceIdentite,
    logement: d.logement,
    adresse_logement: b.adresse_logement,
    type_logement: d.typeLogement && tr(d.typeLogement),
    chambres: nombre(b.chambres),
    salon: nombre(b.salon),
    cuisine: nombre(b.cuisine),
    salle_de_bain: nombre(b.salle_de_bain),
    autres: b.autres,
    duree_annees: String(b.duree_annees),
    loyer: formatFCFA(d.loyer),
    duree_mois: String(b.duree_annees * 12),
    loyer_trimestre: formatFCFA(d.loyer * 3),
    toilettes: formatFCFA(d.toilettes),
    jour_paiement: String(d.jourEcheance),
    premier_loyer: formatDate(dateEcheance(annee, m, d.jourEcheance, d.dateDebut)),
    mois_impayes: String(b.mois_impayes),
    caution: formatFCFA(d.caution),
    caution_mois: d.loyer > 0 ? formatIndex(Math.round((d.caution / d.loyer) * 10) / 10) : null,
    caution_electricite: formatFCFA(d.cautionElectricite),
    caution_eau: formatFCFA(d.cautionEau),
    frais: listeFrais(d.frais.filter((f) => f.montant > 0).map((f) => `${tr(f.libelle).toLocaleLowerCase('fr')} ${formatFCFA(f.montant)}`)),
    caution_frais: listeFrais(d.frais.filter((f) => f.caution > 0).map((f) => `${tr(f.libelle).toLocaleLowerCase('fr')} ${formatFCFA(f.caution)}`)),
    date_effet: formatDate(d.dateDebut),
    date_fin: formatDate(d.dateFin ?? finDeBail(d.dateDebut, b.duree_annees)),
    preavis_mois: String(b.preavis_mois),
    fait_a: b.fait_a,
    date_signature: b.signe_le ? formatDate(b.signe_le) : null,
  };
}

const CLE_MODELE = 'modele_contrat';

export async function lireModeleContrat(db: SqlDatabase): Promise<string | null> {
  const r = await db.get<{ valeur: string }>('SELECT valeur FROM parametres WHERE cle = ?', [CLE_MODELE]);
  return r?.valeur?.trim() ? r.valeur : null;
}

/** Enregistre le modèle personnalisé (null : revenir au modèle Onílé). */
export async function enregistrerModeleContrat(db: SqlDatabase, texte: string | null): Promise<void> {
  if (texte === null || !texte.trim() || texte === MODELE_PAR_DEFAUT) {
    await db.run('DELETE FROM parametres WHERE cle = ?', [CLE_MODELE]);
    return;
  }
  if (texte.length > 60000) throw new ErreurMetier(tr`Modèle trop long (60 000 caractères au plus).`);
  await db.run('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur', [CLE_MODELE, texte]);
}

const CLE_MODELES = 'modeles_contrat';
const MODELES_MAX = 20;

async function lireModelesPropres(db: SqlDatabase): Promise<ModeleContrat[]> {
  const r = await db.get<{ valeur: string }>('SELECT valeur FROM parametres WHERE cle = ?', [CLE_MODELES]);
  return r ? (JSON.parse(r.valeur) as ModeleContrat[]) : [];
}

async function ecrireModelesPropres(db: SqlDatabase, modeles: ModeleContrat[]): Promise<void> {
  await db.run('INSERT INTO parametres (cle, valeur) VALUES (?, ?) ON CONFLICT (cle) DO UPDATE SET valeur = excluded.valeur', [
    CLE_MODELES,
    JSON.stringify(modeles.map(({ nom, texte }) => ({ nom, texte }))),
  ]);
}

/** Modèles fournis puis ceux du propriétaire, et le nom de celui des nouveaux contrats. */
export async function listerModeles(db: SqlDatabase): Promise<{ modeles: ModeleContrat[]; parDefaut: string }> {
  const texte = await lireModeleContrat(db);
  const modeles = [...MODELES_INTEGRES, ...(await lireModelesPropres(db))];
  if (texte && !modeles.some((m) => m.texte === texte)) {
    // Modèle unique enregistré avant qu'on puisse en avoir plusieurs.
    let nom = 'Mon modèle';
    for (let i = 2; modeles.some((m) => m.nom === nom); i++) nom = `Mon modèle ${i}`;
    modeles.push({ nom, texte });
  }
  return { modeles, parDefaut: texte ? modeles.find((m) => m.texte === texte)!.nom : NOM_MODELE_ONILE };
}

const memeNom = (a: string, b: string) => a.toLocaleLowerCase('fr') === b.toLocaleLowerCase('fr');

/** Crée un modèle, ou remplace celui nommé `ancien`. Les contrats sans signature suivent le nouveau texte. */
export async function enregistrerModele(db: SqlDatabase, nom: string, texte: string, ancien: string | null = null): Promise<string> {
  const propre = nom.trim();
  if (!propre) throw new ErreurMetier(tr`Donnez un nom au modèle.`);
  if (propre.length > 60) throw new ErreurMetier(tr`Nom trop long (60 caractères au plus).`);
  if (!texte.trim()) throw new ErreurMetier(tr`Le modèle est vide.`);
  if (texte.length > 60000) throw new ErreurMetier(tr`Modèle trop long (60 000 caractères au plus).`);
  const { modeles, parDefaut } = await listerModeles(db);
  if (modeles.some((m) => m.nom !== ancien && memeNom(m.nom, propre))) throw new ErreurMetier(tr`Un modèle porte déjà ce nom.`);
  const propres = modeles.filter((m) => !m.integre);
  const precedent = propres.find((m) => m.nom === ancien);
  if (ancien && !precedent) throw new ErreurMetier(tr`Ce modèle ne peut pas être remplacé.`);
  if (!precedent && propres.length >= MODELES_MAX) throw new ErreurMetier(tr`${MODELES_MAX} modèles au plus.`);
  await db.transaction(async (tx) => {
    await ecrireModelesPropres(tx, precedent ? propres.map((m) => (m === precedent ? { nom: propre, texte } : m)) : [...propres, { nom: propre, texte }]);
    if (!precedent) return;
    if (parDefaut === ancien) await enregistrerModeleContrat(tx, texte);
    await tx.run('UPDATE baux SET modele = ? WHERE modele = ? AND signature_bailleur IS NULL AND signature_locataire IS NULL', [texte, precedent.texte]);
  });
  return propre;
}

/** Même modèle dans une autre maison, où il peut être absent ou porter déjà le nouveau nom. */
export async function enregistrerModeleAilleurs(db: SqlDatabase, nom: string, texte: string, ancien: string | null): Promise<string> {
  const propres = (await listerModeles(db)).modeles.filter((m) => !m.integre);
  const present = propres.find((m) => memeNom(m.nom, nom.trim())) ?? propres.find((m) => m.nom === ancien);
  return enregistrerModele(db, nom, texte, present?.nom ?? null);
}

/** Les contrats qui utilisent déjà ce modèle gardent leur texte. */
export async function supprimerModele(db: SqlDatabase, nom: string): Promise<void> {
  const { modeles, parDefaut } = await listerModeles(db);
  await db.transaction(async (tx) => {
    await ecrireModelesPropres(tx, modeles.filter((m) => !m.integre && m.nom !== nom));
    if (parDefaut === nom) await enregistrerModeleContrat(tx, null);
  });
}

const vide = '<span class="vide">………………</span>';
const v = (valeur: string | number | null | undefined) => (valeur === null || valeur === undefined || valeur === '' ? vide : `<b>${echapper(valeur)}</b>`);
const mois = (n: number) => (n === 1 ? tr`1 mois` : tr`${n} mois`);

/** `annexe` : fragment HTML ajouté sur une nouvelle page (fiche d'état des lieux). */
export function htmlContrat(d: DonneesContrat, annexe: string | ((langue?: Langue) => string) = ''): string {
  const dans = (langue?: Langue) => avecLangue(langue, () => rediger(d, typeof annexe === 'string' ? annexe : annexe(langue)));
  return d.langue2 ? entrelacer(dans(d.langue), dans(d.langue2)) : dans(d.langue);
}

function rediger(d: DonneesContrat, annexe: string): string {
  const b = d.bail;
  const [annee, m] = premierMoisFacture(d.dateDebut, d.premierMois).split('-').map(Number);
  const premierLoyer = dateEcheance(annee, m, d.jourEcheance, d.dateDebut);
  const moisCaution = d.loyer > 0 ? Math.round((d.caution / d.loyer) * 10) / 10 : 0;
  const signatureBailleur = b.signature_bailleur;
  const piece = b.photo_piece && /^data:image\/(png|jpeg);/.test(b.photo_piece) ? b.photo_piece : null;
  const corpsParDefaut = `<h1>${tr`CONTRAT DE BAIL D’HABITATION`}</h1>

<h2>${tr`Identification des parties`}</h2>
<div class="parties">
  <div class="partie"><h3>${tr`Le Bailleur`}</h3>
    <p>${tr`Nom et prénom : ${v(nomBailleur(d))}`}</p><p>${tr`Adresse : ${v(d.bailleur.adresse)}`}</p><p>${tr`Téléphone : ${v(d.bailleur.telephone)}`}</p></div>
  <div class="partie"><h3>${tr`Le Locataire`}</h3>
    <p>${tr`Nom et prénom : ${v(d.locataire.nom)}`}</p><p>${tr`Adresse : ${v(b.locataire_adresse)}`}</p><p>${tr`Téléphone : ${v(d.locataire.telephone)}`}</p>
    ${d.locataire.pieceIdentite ? `<p>${tr`Pièce d’identité : ${v(d.locataire.pieceIdentite)}`}</p>` : ''}</div>
</div>

<h2>${tr`Article 1 : Objet du contrat`}</h2>
<p>${tr`Le bailleur donne en location au locataire un logement à usage d’habitation situé à :`}</p>
<p>${tr`Adresse du logement : ${v(b.adresse_logement)} — logement ${v(d.logement)}`}</p>
<p>${tr`Description du logement : nombre de chambres : ${v(b.chambres)} · salon : ${v(b.salon)} · cuisine : ${v(b.cuisine)} · salle de bain : ${v(b.salle_de_bain)}`}${b.autres ? tr` · autres : ${v(b.autres)}` : ''}</p>

<h2>${tr`Article 2 : Durée du bail`}</h2>
<p>${tr`Le présent bail est conclu pour une durée de : ${v(b.duree_annees)} année(s). Il peut être renouvelé par accord entre les parties.`}</p>

<h2>${tr`Article 3 : Loyer`}</h2>
<p>${tr`Le loyer mensuel est fixé à : ${v(formatFCFA(d.loyer))}`}${d.toilettes > 0 ? tr`, auquel s’ajoute une contribution aux toilettes de ${v(formatFCFA(d.toilettes))}` : ''}.</p>
${
  d.frais.some((f) => f.montant > 0)
    ? `<p>${tr`S’ajoutent chaque mois au loyer les frais suivants : ${v(listeFrais(d.frais.filter((f) => f.montant > 0).map((f) => `${tr(f.libelle).toLocaleLowerCase('fr')} ${formatFCFA(f.montant)}`)))}.`}</p>`
    : ''
}
<p>${tr`Le paiement doit être effectué le ${v(d.jourEcheance)} de chaque mois, le premier loyer étant dû le ${v(formatDate(premierLoyer))}.`}</p>

<h2>${tr`Article 4 : Défaut de paiement du loyer`}</h2>
<p>${tr`Le non‑paiement de ${v(mois(b.mois_impayes))} de loyer constitue un motif de résiliation du présent contrat. Dans ce cas, le propriétaire peut demander la résiliation pure et simple du bail. Le locataire devra libérer le logement après notification conformément aux dispositions légales.`}</p>

<h2>${tr`Article 5 : Charges`}</h2>
<p>${tr`Les frais de consommation d’eau, d’électricité et les charges courantes d’entretien sont à la charge du locataire.`}</p>
${d.prixM3 ? `<p>${tr`L’eau est relevée au compteur et payée d’avance au prix de ${v(formatFCFA(d.prixM3))} le m³, comme l’électricité.`}</p>` : ''}

<h2>${tr`Article 6 : Caution`}</h2>
<p>${tr`Le locataire verse une caution de : ${v(formatFCFA(d.caution))}`}${moisCaution > 0 ? tr` (soit ${formatIndex(moisCaution)} mois de loyer)` : ''}.</p>
${
  d.cautionElectricite || d.cautionEau
    ? `<p>${tr`Il verse en outre ${listeFrais([
        ...(d.cautionElectricite ? [tr`une caution pour l’électricité de ${v(formatFCFA(d.cautionElectricite))}`] : []),
        ...(d.cautionEau ? [tr`une caution pour l’eau de ${v(formatFCFA(d.cautionEau))}`] : []),
      ])}, qui garantissent le paiement de ces consommations.`}</p>`
    : ''
}
${
  d.frais.some((f) => f.caution > 0)
    ? `<p>${tr`Il verse également une caution sur les frais suivants : ${v(listeFrais(d.frais.filter((f) => f.caution > 0).map((f) => `${tr(f.libelle).toLocaleLowerCase('fr')} ${formatFCFA(f.caution)}`)))}.`}</p>`
    : ''
}
<p>${tr`Conformément à la réglementation en vigueur au Bénin, la caution ne peut excéder trois mois de loyer. Elle sera restituée à la fin du bail après vérification de l’état du logement.`}</p>

<h2>${tr`Article 7 : Résiliation du bail et préavis`}</h2>
<p>${tr`Le présent bail prend effet à compter du : ${v(formatDate(d.dateDebut))}.`}</p>
<p>${tr`Il ne peut être résilié par l’une ou l’autre des parties qu’après un préavis de ${v(mois(b.preavis_mois))} notifié à l’autre partie. En cas de non‑respect des obligations du locataire ou de non‑paiement du loyer, le propriétaire peut mettre fin au contrat conformément à la loi.`}</p>

<h2>${tr`Article 8 : Obligations du locataire`}</h2>
<ul><li>${tr`Payer régulièrement le loyer.`}</li><li>${tr`Utiliser le logement en bon père de famille.`}</li><li>${tr`Répondre des dégradations causées.`}</li>
<li>${tr`Ne pas modifier les lieux sans l’accord du propriétaire.`}</li></ul>

<h2>${tr`Article 9 : Obligations du bailleur`}</h2>
<ul><li>${tr`Mettre le logement à disposition du locataire.`}</li><li>${tr`Garantir une jouissance paisible du logement.`}</li>
<li>${tr`Effectuer les grosses réparations nécessaires.`}</li></ul>

<h2>${tr`Article 10 : État des lieux`}</h2>
<p>${tr`Le locataire reconnaît avoir visité le logement et l’accepter dans l’état où il se trouve. Un état des lieux pourra être établi lors de l’entrée et de la sortie.`}</p>

<h2>${tr`Article 11 : Activités interdites`}</h2>
<p>${tr`Le logement est exclusivement destiné à un usage d’habitation. Toute activité commerciale ou illégale est interdite sans autorisation écrite du propriétaire.`}</p>

<h2>${tr`Article 12 : Signatures`}</h2>
<p>${tr`Fait à : ${v(b.fait_a)} &nbsp; Le : ${v(b.signe_le ? formatDate(b.signe_le) : null)}, en deux exemplaires, un pour chaque partie.`}</p>`;

  return `<!doctype html><html lang="${langueCourante()}"><head><meta charset="utf-8"><title>${tr`Contrat de bail — ${echapper(d.locataire.nom)}`}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Times New Roman', Georgia, serif; color: #111; margin: 0; padding: 34px 40px; font-size: 13px; line-height: 1.5; }
  h1 { text-align: center; font-size: 22px; text-decoration: underline; margin: 4px 0 18px; letter-spacing: .5px; }
  h2 { font-size: 15px; margin: 16px 0 4px; }
  p { margin: 3px 0; }
  .vide { color: #999; }
  .parties { display: flex; gap: 18px; }
  .partie { flex: 1; border: 1px solid ${colors.border}; border-radius: 8px; padding: 8px 12px; }
  .partie h3 { margin: 0 0 4px; font-size: 13px; text-transform: uppercase; color: ${colors.primary}; }
  ul { margin: 2px 0 0 18px; padding: 0; }
  .signatures { display: flex; justify-content: space-between; margin-top: 18px; gap: 30px; }
  .signature { flex: 1; text-align: center; }
  .cadre { height: 84px; border-bottom: 1px dotted #888; display: flex; align-items: flex-end; justify-content: center; margin: 6px 0; }
  .entete { display: flex; align-items: center; gap: 8px; color: ${colors.muted}; font-family: Arial, sans-serif; font-size: 10px; }
  .annexe { page-break-before: always; }
  .annexe img { max-width: 100%; max-height: 520px; border: 1px solid ${colors.border}; border-radius: 8px; }
  .pied { margin-top: 26px; font-family: Arial, sans-serif; font-size: 10px; color: ${colors.muted}; text-align: center; }
  ${STYLE_TRADUCTION}
  h1 .trad { font-size: 17px; }
</style></head><body>
<div class="entete">${SYMBOLE.replace(/width="44" height="44"/, 'width="22" height="22"')} ${tr`Établi avec Onílé`}</div>
${d.modele ? modeleEnHtml(texteModele(d, langueCourante()), valeurs(d)) : corpsParDefaut}
<div class="signatures">
  <div class="signature"><p>${tr`Le Bailleur`}</p><div class="cadre">${imageSignature(signatureBailleur, 76)}</div>${echapper(nomBailleur(d))}</div>
  <div class="signature"><p>${tr`Le Locataire`}</p><div class="cadre">${imageSignature(b.signature_locataire, 76)}</div>${echapper(d.locataire.nom)}</div>
</div>
${
  piece
    ? `<div class="annexe"><h2>${tr`Annexe : pièce d’identité du locataire`}</h2><p>${echapper(d.locataire.nom)}${
        d.locataire.pieceIdentite ? ` — ${echapper(d.locataire.pieceIdentite)}` : ''
      }</p><img src="${echapper(piece)}" alt="${tr`Pièce d’identité`}"></div>`
    : ''
}
${annexe ? `<div class="annexe">${annexe}</div>` : ''}
<div class="pied">${tr`Contrat établi avec Onílé — Gérer aujourd’hui, habiter demain.`}</div>
</body></html>`;
}

/** Aperçu d'un modèle avec des informations d'exemple (avant de l'enregistrer). */
export function htmlApercuModele(texte: string): string {
  const exemple: Record<string, string> = {
    bailleur_nom: 'Koffi Adjovi',
    bailleur_adresse: 'Akpakpa, Cotonou',
    bailleur_telephone: '+229 01 00 00 00 00',
    locataire_nom: 'Awa Houngbo',
    locataire_adresse: 'Calavi',
    locataire_telephone: '+229 01 11 11 11 11',
    locataire_piece: 'CNI 1234567',
    logement: 'Chambre 1',
    adresse_logement: 'Akpakpa, Cotonou',
    chambres: '1',
    salon: '1',
    cuisine: '0',
    salle_de_bain: '1',
    autres: tr`Douche interne`,
    duree_annees: '1',
    type_logement: tr`Boutique`,
    loyer: '25 000 FCFA',
    duree_mois: '12',
    loyer_trimestre: '75 000 FCFA',
    toilettes: '1 000 FCFA',
    jour_paiement: '15',
    premier_loyer: '15 nov. 2026',
    mois_impayes: '3',
    caution: '75 000 FCFA',
    caution_mois: '3',
    caution_electricite: '10 000 FCFA',
    caution_eau: '5 000 FCFA',
    frais: 'poubelle 1 500 FCFA',
    caution_frais: 'poubelle 2 000 FCFA',
    date_effet: '15 oct. 2026',
    date_fin: '14 oct. 2027',
    preavis_mois: '1',
    fait_a: 'Cotonou',
    date_signature: '15 oct. 2026',
  };
  return `<!doctype html><html lang="${langueCourante()}"><head><meta charset="utf-8"><title>${tr`Aperçu du modèle de contrat`}</title>
<style>
  body { font-family: 'Times New Roman', Georgia, serif; color: #111; margin: 0; padding: 34px 40px; font-size: 13px; line-height: 1.5; }
  h1 { text-align: center; font-size: 22px; text-decoration: underline; margin: 4px 0 18px; }
  h2 { font-size: 15px; margin: 16px 0 4px; }
  p { margin: 3px 0; }
  ul { margin: 2px 0 0 18px; padding: 0; }
  .vide { color: #999; }
  .note { font-family: Arial, sans-serif; font-size: 11px; color: ${colors.muted}; border: 1px dashed ${colors.border}; padding: 8px 10px; border-radius: 8px; margin-bottom: 16px; }
</style></head><body>
<p class="note">${tr`Aperçu avec des informations d’exemple. Les signatures et la pièce d’identité sont ajoutées automatiquement à la fin du contrat.`}</p>
${modeleEnHtml(texte, exemple)}
</body></html>`;
}
