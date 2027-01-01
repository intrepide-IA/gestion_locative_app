/**
 * Modèle de contrat personnalisable : un texte simple, avec des informations à remplir écrites entre
 * doubles accolades, ex. {{locataire_nom}}. Chaque propriétaire peut utiliser le modèle Onílé, le modifier,
 * ou coller / importer le sien (copié depuis Word, enregistré en .txt…).
 *
 * Mise en forme : « # Titre » = grand titre, une ligne « Article … » ou « ## … » = intertitre,
 * « - … » = puce, une ligne vide sépare les paragraphes.
 */

import { MODELE_COMMERCIAL_EN, MODELE_OFFICIEL_EN } from './modelesContratEn';

export interface VariableModele {
  cle: string;
  libelle: string;
}

export const VARIABLES_MODELE: VariableModele[] = [
  { cle: 'bailleur_nom', libelle: 'Nom du bailleur' },
  { cle: 'bailleur_adresse', libelle: 'Adresse du bailleur' },
  { cle: 'bailleur_telephone', libelle: 'Téléphone du bailleur' },
  { cle: 'locataire_nom', libelle: 'Nom du locataire' },
  { cle: 'locataire_adresse', libelle: 'Adresse du locataire' },
  { cle: 'locataire_telephone', libelle: 'Téléphone du locataire' },
  { cle: 'locataire_piece', libelle: 'Pièce d’identité' },
  { cle: 'logement', libelle: 'Logement (référence)' },
  { cle: 'adresse_logement', libelle: 'Adresse du logement' },
  { cle: 'type_logement', libelle: 'Type de logement' },
  { cle: 'chambres', libelle: 'Nombre de chambres' },
  { cle: 'salon', libelle: 'Salon' },
  { cle: 'cuisine', libelle: 'Cuisine' },
  { cle: 'salle_de_bain', libelle: 'Salle de bain' },
  { cle: 'autres', libelle: 'Autres pièces' },
  { cle: 'duree_annees', libelle: 'Durée (années)' },
  { cle: 'loyer', libelle: 'Loyer mensuel' },
  { cle: 'duree_mois', libelle: 'Durée (en mois)' },
  { cle: 'loyer_trimestre', libelle: 'Loyer pour 3 mois' },
  { cle: 'toilettes', libelle: 'Contribution toilettes' },
  { cle: 'jour_paiement', libelle: 'Jour de paiement' },
  { cle: 'premier_loyer', libelle: 'Date du 1er loyer' },
  { cle: 'mois_impayes', libelle: 'Mois d’impayés avant résiliation' },
  { cle: 'caution', libelle: 'Caution de loyer' },
  { cle: 'caution_mois', libelle: 'Caution en mois de loyer' },
  { cle: 'caution_electricite', libelle: 'Caution électricité' },
  { cle: 'caution_eau', libelle: 'Caution eau' },
  { cle: 'frais', libelle: 'Frais mensuels en plus du loyer' },
  { cle: 'caution_frais', libelle: 'Cautions sur les frais' },
  { cle: 'date_effet', libelle: 'Date de prise d’effet' },
  { cle: 'date_fin', libelle: 'Date de fin' },
  { cle: 'preavis_mois', libelle: 'Préavis (mois)' },
  { cle: 'fait_a', libelle: 'Fait à (ville)' },
  { cle: 'date_signature', libelle: 'Date de signature' },
];

/** Modèle Onílé (celui du propriétaire d'origine), point de départ de toute personnalisation. */
export const MODELE_PAR_DEFAUT = `# CONTRAT DE BAIL D’HABITATION

## Identification des parties
Le Bailleur : {{bailleur_nom}}, demeurant à {{bailleur_adresse}}, téléphone {{bailleur_telephone}}.

Le Locataire : {{locataire_nom}}, demeurant à {{locataire_adresse}}, téléphone {{locataire_telephone}}, pièce d’identité {{locataire_piece}}.

Article 1 : Objet du contrat
Le bailleur donne en location au locataire un logement à usage d’habitation situé à : {{adresse_logement}} (logement {{logement}}).
Description du logement : nombre de chambres : {{chambres}}, salon : {{salon}}, cuisine : {{cuisine}}, salle de bain : {{salle_de_bain}}. Autres : {{autres}}.

Article 2 : Durée du bail
Le présent bail est conclu pour une durée de {{duree_annees}} année(s). Il peut être renouvelé par accord entre les parties.

Article 3 : Loyer
Le loyer mensuel est fixé à {{loyer}}, auquel s’ajoute une contribution aux toilettes de {{toilettes}}.
Le paiement doit être effectué le {{jour_paiement}} de chaque mois, le premier loyer étant dû le {{premier_loyer}}.

Article 4 : Défaut de paiement du loyer
Le non-paiement de {{mois_impayes}} mois de loyer constitue un motif de résiliation du présent contrat. Dans ce cas, le propriétaire peut demander la résiliation pure et simple du bail. Le locataire devra libérer le logement après notification conformément aux dispositions légales.

Article 5 : Charges
Les frais de consommation d’eau, d’électricité et les charges courantes d’entretien sont à la charge du locataire.

Article 6 : Caution
Le locataire verse une caution de {{caution}} (soit {{caution_mois}} mois de loyer), une caution pour l’électricité de {{caution_electricite}} et une caution pour l’eau de {{caution_eau}}.
Conformément à la réglementation en vigueur au Bénin, la caution ne peut excéder trois mois de loyer. Elle sera restituée à la fin du bail après vérification de l’état du logement.

Article 7 : Résiliation du bail et préavis
Le présent bail prend effet à compter du {{date_effet}}.
Il ne peut être résilié par l’une ou l’autre des parties qu’après un préavis de {{preavis_mois}} mois notifié à l’autre partie. En cas de non-respect des obligations du locataire ou de non-paiement du loyer, le propriétaire peut mettre fin au contrat conformément à la loi.

Article 8 : Obligations du locataire
- Payer régulièrement le loyer.
- Utiliser le logement en bon père de famille.
- Répondre des dégradations causées.
- Ne pas modifier les lieux sans l’accord du propriétaire.

Article 9 : Obligations du bailleur
- Mettre le logement à disposition du locataire.
- Garantir une jouissance paisible du logement.
- Effectuer les grosses réparations nécessaires.

Article 10 : État des lieux
Le locataire reconnaît avoir visité le logement et l’accepter dans l’état où il se trouve. Un état des lieux pourra être établi lors de l’entrée et de la sortie.

Article 11 : Activités interdites
Le logement est exclusivement destiné à un usage d’habitation. Toute activité commerciale ou illégale est interdite sans autorisation écrite du propriétaire.

Article 12 : Signatures
Fait à {{fait_a}}, le {{date_signature}}, en deux exemplaires, un pour chaque partie.`;

/** Traduction fidèle du modèle Onílé, pour les locataires anglophones. */
export const MODELE_PAR_DEFAUT_EN = `# RESIDENTIAL TENANCY AGREEMENT

## Parties
The Landlord: {{bailleur_nom}}, residing at {{bailleur_adresse}}, telephone {{bailleur_telephone}}.

The Tenant: {{locataire_nom}}, residing at {{locataire_adresse}}, telephone {{locataire_telephone}}, identity document {{locataire_piece}}.

Article 1: Purpose of the agreement
The landlord lets to the tenant a dwelling for residential use located at: {{adresse_logement}} (unit {{logement}}).
Description of the dwelling: number of bedrooms: {{chambres}}, living room: {{salon}}, kitchen: {{cuisine}}, bathroom: {{salle_de_bain}}. Other: {{autres}}.

Article 2: Term of the tenancy
This tenancy is granted for a term of {{duree_annees}} year(s). It may be renewed by agreement between the parties.

Article 3: Rent
The monthly rent is set at {{loyer}}, plus a contribution of {{toilettes}} for the toilets.
Payment is due on day {{jour_paiement}} of each month, the first rent being due on {{premier_loyer}}.

Article 4: Failure to pay the rent
Failure to pay {{mois_impayes}} month(s) of rent is a ground for terminating this agreement. In that case, the owner may request the outright termination of the tenancy. The tenant must vacate the dwelling after notice, in accordance with the law.

Article 5: Charges
Water and electricity consumption and routine maintenance charges are payable by the tenant.

Article 6: Deposit
The tenant pays a deposit of {{caution}} ({{caution_mois}} month(s) of rent), an electricity deposit of {{caution_electricite}} and a water deposit of {{caution_eau}}.
In accordance with the regulations in force in Benin, the deposit may not exceed three months of rent. It will be returned at the end of the tenancy after the condition of the dwelling has been checked.

Article 7: Termination and notice
This tenancy takes effect on {{date_effet}}.
It may be terminated by either party only after {{preavis_mois}} month(s) of notice given to the other party. If the tenant fails to meet their obligations or to pay the rent, the owner may end the agreement in accordance with the law.

Article 8: Tenant’s obligations
- Pay the rent regularly.
- Take reasonable care of the dwelling.
- Answer for any damage caused.
- Make no changes to the premises without the owner’s consent.

Article 9: Landlord’s obligations
- Make the dwelling available to the tenant.
- Guarantee the tenant’s quiet enjoyment of the dwelling.
- Carry out the necessary major repairs.

Article 10: Inventory of condition
The tenant acknowledges having visited the dwelling and accepts it in its present condition. An inventory of condition may be drawn up on moving in and on moving out.

Article 11: Prohibited activities
The dwelling is intended exclusively for residential use. Any commercial or illegal activity is prohibited without the owner’s written authorisation.

Article 12: Signatures
Done at {{fait_a}}, on {{date_signature}}, in two copies, one for each party.`;

/** Bail commercial, d'après le contrat d'un gestionnaire : données personnelles remplacées par des variables. */
export const MODELE_COMMERCIAL = `# CONTRAT DE BAIL COMMERCIAL

Entre les soussignés :

D’une part, {{bailleur_nom}}, demeurant et domicilié à {{bailleur_adresse}}, Tél. : {{bailleur_telephone}}, propriétaire et ci-après désigné « LE BAILLEUR »,

Et d’autre part, {{locataire_nom}}, demeurant et domicilié à {{locataire_adresse}}, Tél. : {{locataire_telephone}}, pièce d’identité : {{locataire_piece}}, ci-après désigné « LE PRENEUR »,

Il a été convenu et arrêté ce qui suit :

## Article 1 : Objet

Le Bailleur donne à bail à usage commercial au Preneur, qui accepte, le bien suivant : {{type_logement}}, référence {{logement}}, sis à {{adresse_logement}}.
Le Preneur déclare bien connaître les lieux pour les avoir visités.

## Article 2 : État des lieux

L’entrée en vigueur du présent bail est subordonnée à l’établissement contradictoire d’un état des lieux d’entrée et à la remise des clés au Preneur.
Un état des lieux de sortie est établi dans les mêmes conditions. Le Preneur rend les lieux dans l’état où il les a reçus.

## Article 3 : Durée du bail

Le présent bail est conclu pour une durée de {{duree_annees}} an(s), du {{date_effet}} au {{date_fin}}. Il se renouvelle par tacite reconduction pour la même durée, sauf résiliation notifiée par l’une des parties {{preavis_mois}} mois au moins avant l’expiration.

## Article 4 : Conditions et charges

4-1. Le Bailleur

- Il assure au Preneur la jouissance paisible des lieux loués.
- Il prend à sa charge les grosses réparations dues à l’usure ou aux intempéries.

4-2. Le Preneur

- Il use des lieux en bon responsable et effectue les réparations locatives.
- Il refait les peintures intérieures à son départ, sauf s’il les a faites à ses frais à son entrée.
- Il peut réaliser à ses frais des installations et améliorations, avec l’autorisation préalable et écrite du Bailleur. Elles restent sa propriété : il peut les céder ou les enlever. Le matériel du Bailleur qui a été remplacé est remis en place.
- Il paie les redevances fiscales liées à son exploitation à compter de son entrée. Celles d’avant restent à la charge du Bailleur.

4-3. Petits entretiens

Le Preneur est responsable de l’entretien, de la conservation et de la propreté des lieux. Les réparations locatives comprennent notamment la peinture intérieure, les installations sanitaires, les serrures, les prises, les interrupteurs et les ampoules.

4-4. Eau et électricité

Le Preneur paie directement ses consommations à la SBEE et à la SONEB. À son départ, il se rapproche de ces sociétés pour évaluer et payer les consommations entre la dernière facture et le jour du départ, et en apporte la preuve au Bailleur.

## Article 5 : Loyer

Le loyer mensuel est fixé à {{loyer}}. Il est payable par trimestre et d’avance, soit {{loyer_trimestre}}, au plus tard le {{jour_paiement}} du premier mois du trimestre.
Autres frais mensuels : {{frais}}.
Le loyer est révisable tous les deux (02) ans selon le coût de la vie, sans dépasser 15 % du loyer précédent, conformément à la loi.

## Article 6 : Garantie

À la signature du présent contrat, le Preneur verse :

- les loyers du premier trimestre : {{loyer_trimestre}} ;
- un dépôt de garantie de {{caution_mois}} mois de loyer : {{caution}} ;
- une caution d’électricité de {{caution_electricite}} et une caution d’eau de {{caution_eau}}.

Le dépôt de garantie et les cautions ne produisent pas d’intérêt. Ils sont restitués à l’expiration du bail, à la remise des clés, déduction faite des sommes dues au titre des réparations ou à tout autre titre. Ces sommes sont arrêtées d’un commun accord sur la base de devis contradictoires.

## Article 7 : Résiliation

Chaque partie peut résilier le présent bail dans les conditions de l’article 3.
À défaut de paiement d’un seul loyer échu ou en cas d’inexécution d’une clause du bail, celui-ci est résilié de plein droit, sans formalité judiciaire, un (01) mois après une mise en demeure par lettre recommandée restée sans effet.
Si le Preneur refuse d’évacuer les lieux, il y est contraint par ordonnance de référé, sans préjudice de dommages-intérêts.

## Article 8 : Cession de bail et sous-location

Le Preneur ne peut ni céder son droit au bail ni sous-louer les lieux, en totalité ou en partie.

## Article 9 : Élection de domicile et attribution de juridiction

Les parties élisent domicile en leur demeure respective. À défaut de règlement amiable, tout litige relève du Tribunal de Première Instance territorialement compétent.

Fait en trois (03) exemplaires originaux, dont un est remis à chaque partie.

Fait à {{fait_a}}, le {{date_signature}}.`;

export interface ModeleContrat {
  nom: string;
  texte: string;
  integre?: boolean;
  /** Traduction anglaise, ligne pour ligne, des modèles fournis. */
  anglais?: string;
}

/**
 * Formulaire officiel : arrêté 2022 n° 0120/MCVDD du 22 juin 2022, imposé pour les baux d'habitation (art. 2).
 * Texte repris de l'arrêté ; seuls les blancs connus de l'application sont devenus des variables.
 */
export const MODELE_OFFICIEL = `# CONTRAT TYPE DE BAIL À USAGE D’HABITATION DOMESTIQUE

Loi n° 2021-02 du 07 janvier 2021 modifiant et complétant la loi n° 2018-12 du 02 juillet 2018 portant régime juridique du bail à usage d’habitation domestique en République du Bénin

Entre les soussignés :

M/Mme {{bailleur_nom}}, carte d’identité/passeport N° ……………… expirant le ………………, N° IFU ………………, Tél. {{bailleur_telephone}}, domicilié(e) à {{bailleur_adresse}}, représenté(e) au présent contrat par M/Mme/Société ………………, carte d’identité/passeport N° ……………… expirant le ………………, N° IFU ………………, Tél. ……………… (Bénin),

Désigné ci-après sous la dénomination « le bailleur », d’une part,

Et

M/Mme {{locataire_nom}}, carte d’identité/passeport N° {{locataire_piece}} expirant le ………………, Tél. {{locataire_telephone}}, N° IFU ………………, domicilié(e) à {{locataire_adresse}}, représenté(e) au présent contrat par M/Mme ………………, carte d’identité/passeport N° ……………… expirant le ………………, N° IFU ………………, Tél. ……………… (Bénin). Parent à contacter en cas d’urgence (nom, prénoms, contacts, lien de parenté) : ………………

Désigné ci-après sous la dénomination « le locataire », d’autre part,

Il a été convenu ce qui suit :

M/Mme {{bailleur_nom}} loue par le présent à M/Mme {{locataire_nom}} un appartement de type {{type_logement}} (référence {{logement}}), permis de construire N° ………………, à usage d’habitation, situé au quartier/arrondissement/commune : {{adresse_logement}}.

Le locataire déclare bien connaître les lieux loués pour les avoir visités et pour avoir signé le procès-verbal d’état des lieux. Il déclare prendre le logement dans son état actuel sans exiger de travaux du propriétaire à l’exception de ceux précisés par la loi.

Le bailleur loue les locaux et équipements ci-après désignés au locataire qui les accepte aux conditions suivantes (article 7 de la loi n° 2021-02) :

## I- DESCRIPTION DE L’APPARTEMENT

Article 1
L’appartement ci-dessus indiqué se présente comme suit :

Bâtiment principal (caractéristiques par niveau : désignation et nombre de pièces)

- Nombre de chambres : {{chambres}}, surface totale : ………
- Nombre de séjours : {{salon}}, surface totale : ………
- Nombre de garages : ………, surface totale : ………
- Cuisine : {{cuisine}}, surface : ………
- Nombre de toilettes : {{salle_de_bain}}, surface : ………
- Autres : {{autres}}, surface totale : ………

Dépendances (nombre de pièces)

- Nombre de chambres : ………, surface totale : ………
- Cuisine : ………, surface : ………
- Nombre de toilettes : ………, surface : ………

Surface totale louée : ………

## II- DURÉE ET ADHÉSION

Article 2
Le présent contrat de location est établi pour une durée de {{duree_mois}} mois. Il prend effet à partir du {{date_effet}} et vient à échéance le {{date_fin}}.
Le renouvellement éventuel de cette location nécessite l’établissement d’un nouveau contrat. Dans ce cas, le locataire introduit une demande écrite de renouvellement du contrat, trois (03) mois avant la fin de cette période.
Le bailleur se réserve le droit de donner un avis favorable ou défavorable à cette demande. Toutefois, la réponse est adressée au locataire dans les 15 jours suivant la réception de sa demande. Passé ce délai, le bail est renouvelé par tacite reconduction pour la même période que le précédent.

## III- OBLIGATIONS DU LOCATAIRE (articles 88-11 à 88-16 et 19 de la loi n° 2021-02)

Le locataire s’engage à :

Article 3
S’acquitter exactement de toutes les contributions personnelles et autres redevances lui incombant et de toutes les taxes auxquelles il est ou pourra être assujetti personnellement et d’en justifier périodiquement ou mensuellement auprès du bailleur l’acquittement.

Article 4
Satisfaire toutes les charges de ville, de police auxquelles les locataires sont ordinairement tenus de manière que le bailleur ne puisse être aucunement inquiété, ni recherché.

Article 5
Jouir des lieux en « bon père de famille ».

- veiller à ce que la tranquillité des lieux loués ne soit troublée en aucune façon par lui-même, sa famille, ses visiteurs, son personnel, de ne pouvoir charger les planchers d’un poids supérieur à celui qu’ils peuvent supporter. Le preneur sera responsable de tout manquement à ces prescriptions, le bailleur ne devant en aucun cas être inquiété ou recherché à ce sujet.

Ne rendre en aucun cas le bailleur responsable en cas d’incident sur les lieux.

- ne rien déposer ni faire aucun déballage ou emballage dans les parties communes de l’immeuble,
- ne pouvoir faire dans les lieux loués aucune vente publique, même par autorité de justice,
- n’avoir dans les lieux loués aucun animal autre que familier et à condition encore que ledit animal ne cause aucun dégât à l’immeuble ni aucun trouble de jouissance aux occupants de celui-ci,
- prendre toutes mesures de destruction des rongeurs, insectes ou tous autres animaux nuisibles,
- n’exposer aux fenêtres, aux balcons et sur les terrasses, ni linge ni autre objet, de ne laisser écouler l’eau,
- déposer les ordures ménagères, après les avoir emballées dans des sacs, dans les poubelles installées dans le local prévu à cet effet.

Article 6
Assurer les réparations d’entretien. Il répond des dégradations dues à un défaut d’entretien au cours du bail.

## IV- OBLIGATIONS DU BAILLEUR

Le bailleur s’engage à :

Article 7
Effectuer toutes les grosses réparations et à accomplir toutes les obligations incombant normalement à tout bailleur de manière que le locataire ne soit ni troublé dans sa jouissance paisible, ni d’aucune autre manière.
Les grosses réparations sont des interventions importantes portant notamment sur des murs en élévation, des voûtes, des poutres, des toitures, des murs de soutènement, des murs de clôture, des fosses septiques, des puisards et autres ouvrages d’assainissement (article 15).

Article 8
Procéder dans un délai maximum de trois (03) mois aux travaux de réparation lui incombant dès que le locataire l’en a tenu informé.
Si les réparations urgentes sont de telle nature qu’elles rendent impossible la jouissance du bail, le locataire peut en demander la suspension pendant la durée des travaux à la juridiction compétente statuant en référé, en cas d’échec de toute tentative de conciliation dans un délai de huit (08) jours.
Il peut également en demander la résiliation judiciaire à la juridiction compétente.

## V- LOYER

Article 9
Préalablement à la fixation du loyer mensuel, les parties déclarent et reconnaissent que :

- le prix du loyer a été établi de commun accord entre elles sur la base du coût de l’appartement conformément aux index publiés par la commission nationale d’évaluation des immeubles bâtis ou non. Le prix annuel du loyer est inférieur ou égal à 8 % de la valeur réelle du logement, de l’appartement ou de l’immeuble (article 59 de la loi n° 2021-02).
- le loyer est payable par avance au domicile du bailleur contre quittance, ou au mode convenu d’accord parties, au plus tard le {{jour_paiement}} de chaque mois (compte bancaire N° ……………… ; transfert d’argent ; prélèvement sur salaire et autres à préciser).

Le montant du loyer mensuel est fixé à {{loyer}} pendant la durée du présent contrat.
Toute révision du prix du loyer fera l’objet d’un accord entre les deux parties et tiendra compte des barèmes des immeubles en vigueur (article 70 de la loi n° 2021-02).

## VI- GARANTIE

Article 10
Au titre de ce contrat, il est versé par le locataire une garantie de {{caution}}, représentant le loyer de {{caution_mois}} mois (articles 88-9 et 88-10 de la loi n° 2021-02).
Cette avance est remboursable au locataire à la fin du contrat après déduction des frais de réparation des dommages éventuels occasionnés par le locataire pendant la durée du bail et portant atteintes aux lieux et le paiement de toutes les factures d’électricité et d’eau consommées non soldées.
Cette garantie ne peut donc en aucun cas être consommée comme loyer et son montant ne saurait être révisé au cours du bail (articles 72 et 73 de la loi n° 2021-02).

## VII- TRAVAUX DE RÉFECTION

Article 11
Tous les travaux provenant de gros-œuvres (fondation, élévation de mur, toiture, plafond, vidange de fosses) sont à la charge du propriétaire (article 15 de la loi n° 2021-02).
Quant aux autres installations intérieures à savoir : robinetterie, serrures et clés, remplacement de portes, électricité, téléphone, elles sont à la charge exclusive du locataire.

Article 12
Tous autres aménagements de commodité désirés par le locataire, à l’exception de ceux arrêtés de commun accord avant la mise en exécution du contrat, seront également à sa charge et ne peuvent faire l’objet de remboursement, de compensation ou de récupération (article 19 de la loi n° 2021-02).
Dans tous les cas, aucun travail ou modification ne peut être fait sans l’accord préalable et écrit du bailleur.

## VIII- CESSION DU BAIL

Article 13
Le locataire ne peut céder son bail, qu’avec l’accord écrit et signé du bailleur. En cas de cession non autorisée, le bailleur résilie de plein droit le bail sans formalité judiciaire (articles 42 et 88-26 de la loi n° 2021-02).
La cession porte nécessairement sur l’intégralité des droits du locataire-accédant.
La cession substitue de plein droit le cessionnaire dans les droits et obligations du locataire-accédant cédant.

## IX- SOUS-LOCATION

Article 14
Le locataire ne peut sous-louer le logement qu’il occupe sauf avec l’accord écrit du bailleur, y compris sur le prix du loyer.
En cas de violation de l’alinéa précédent, le bailleur peut résilier de plein droit le bail, ce, sans formalités judiciaires (article 45 de la loi n° 2021-02).

Article 15
La résiliation du bail principal entraîne celle de la sous-location, sans que le sous-locataire puisse se prévaloir d’un quelconque droit à l’encontre du bailleur ni d’aucun titre d’occupation.
Il devient alors un occupant sans droit ni titre dont l’expulsion pourra être demandée par le locataire principal, voire, s’il ne le fait pas, directement par le bailleur (article 46 de la loi n° 2021-02).

Article 16
Le renouvellement du bail principal peut entraîner celui de la sous-location si les parties s’entendent sur la sous-location des locaux, à condition d’obtenir à nouveau l’autorisation écrite du bailleur (article 47 de la loi n° 2021-02).

Article 17
Le montant du prix de sous-location ne pourra être supérieur au montant du loyer dû par le locataire au propriétaire si les locaux sous-loués n’ont pas été meublés par le locataire (article 48 de la loi n° 2021-02).

## X- RÉSILIATION (articles 75 et 88-17 à 88-23 de la loi n° 2021-02)

Article 18
Le contrat de location-accession peut être résilié de plein droit pour inexécution de ses obligations par l’une ou l’autre partie.
Dans ce cas, la résiliation est mise en œuvre dans les mêmes conditions que celles prévues à l’article 75 de la loi n° 2021-02.
Le locataire est tenu de mettre l’immeuble dans son état initial avant de le libérer (articles 75 et 88-17 de la loi n° 2021-02).
Lorsque le contrat de location-accession est résilié, le locataire-accédant ne bénéficie d’aucun droit au maintien dans les lieux, sauf stipulations contraires du contrat de location-accession.
Le locataire-accédant ainsi que tout occupant de son chef sont tenus de quitter les lieux dans les délais prévus contractuellement ou au plus tard dans un délai maximum de trois (03) mois à compter de la date de la résiliation ou de la date limite fixée pour la levée d’option.
En plus du délai prévu à l’alinéa 2 du présent article, le locataire-accédant bénéficie d’un délai complémentaire de trois (03) mois pour quitter les lieux si la résiliation intervient en raison d’un manquement du vendeur à ses obligations.
La période des formalités judiciaires n’annule en aucun cas le paiement du loyer.

Article 19
Le locataire se verra expulser de la maison qu’il occupe pour défaut de paiement de trois (03) mois de loyer échu sans que le propriétaire ou le bailleur soit obligé de lui donner un préavis (articles 75 à 80 de la loi n° 2021-02).
Aussi, le locataire peut être, à tout moment, expulsé de l’immeuble si son comportement empêche ses voisins de mener une vie tranquille (cas de bruits à des heures de repos par exemple).

Article 20
Le locataire et le sous-locataire seront expulsés conformément à la loi en cas d’inobservance des conditions précitées.

## XI- EXPULSION LOCATIVE

Article 21
L’ordre de quitter les lieux est signifié par un huissier de justice. Celui-ci procède de son chef à l’expulsion du locataire ainsi qu’à celle de tout occupant de son chef (article 79 de la loi n° 2021-02).

## XII- LITIGES

Article 22
Les litiges pouvant naître de l’interprétation ou au cours de l’exécution du présent contrat de location, seront, si les deux parties ne parviennent pas à s’entendre à l’amiable, portés devant le tribunal territorialement compétent (article 81 de la loi n° 2021-02).

## XIII- DÉCÈS DU LOCATAIRE

Article 23
En cas de décès du LOCATAIRE, le bail à usage d’habitation continue jusqu’à son terme :

- au profit du conjoint ayant cohabité avec le LOCATAIRE, si celui-ci paie effectivement les loyers échus ;
- au profit du concubin ayant vécu en couple avec le LOCATAIRE, si celui-ci paie effectivement les loyers échus ;
- au profit des descendants ou des ascendants, si ceux-ci paient effectivement les loyers échus.

Au terme du bail à usage d’habitation précédemment conclu par le LOCATAIRE décédé, le BAILLEUR peut proposer un nouveau bail aux personnes ayant continué l’occupation de l’immeuble ou du local loué.
À défaut de personnes remplissant les conditions prévues ci-dessus ou à défaut de personnes désirant continuer le bail, le bail est résilié de plein droit.

## XIV- DROIT DE PRÉEMPTION DU LOCATAIRE EN CAS DE VENTE

Article 24
Le LOCATAIRE bénéficie d’un droit de préemption en cas de vente de l’immeuble ou du local loué, à moins que celui-ci ne fasse l’objet d’une vente par adjudication publique ou qu’il ne soit cédé à un membre de la famille du BAILLEUR, parent ou allié, jusqu’au troisième (3ème) degré inclusivement.
Le BAILLEUR qui veut vendre l’immeuble ou le local loué est tenu d’adresser au LOCATAIRE par tout moyen, une offre de vente. Dans l’offre de vente, le BAILLEUR doit avertir le LOCATAIRE qu’il a le droit de faire une contre-proposition.
Le LOCATAIRE dispose d’un délai de sept (07) jours calendaires pour faire éventuellement une contre-proposition et d’un délai d’un (01) mois calendaire pour effectuer le paiement du prix de vente, sauf stipulation contraire des parties. Le silence du LOCATAIRE à l’expiration du délai de sept (07) jours calendaires ci-dessus, vaut refus de l’offre.
Le BAILLEUR peut vendre l’immeuble ou le local loué à un tiers si celui-ci offre un prix supérieur à celui proposé par le LOCATAIRE dûment informé.

## XV- COPROPRIÉTÉ OU RÉGIME ASSIMILÉ

Article 25
Dans le cas où le bien loué se trouverait en copropriété en raison de l’existence de parties communes ou de l’usage d’espace de services ou d’équipements communs, le BAILLEUR et le PRENEUR conviennent que les charges ou les cotisations afférentes à ces parties communes seront à la charge exclusive du :

- PRENEUR (LOCATAIRE)
- BAILLEUR (PROPRIÉTAIRE)

## XVI- ÉLECTION DE DOMICILE ET ATTRIBUTION DE JURIDICTION

Article 26
Pour l’exécution des présentes et de leurs suites, les parties font élection de domicile en leur domicile ou siège social indiqué au début du présent bail.
En outre, toutes contestations qui pourraient s’élever pendant la durée du bail pourront être soumises à l’arbitrage de tout organisme qualifié à cette fin et requis par les parties ; à défaut, le litige sera soumis à la juridiction compétente de la situation de l’immeuble ou du local loué.

Fait en double exemplaire à {{fait_a}}, le {{date_signature}}.

Agent immobilier (nom, prénoms, n° d’enregistrement, contact) : ……………… N° ……………… Tél. ………………`;

export const NOM_MODELE_ONILE = 'Habitation (Onílé)';

/** Modèles fournis avec l'application : le propriétaire peut les copier, pas les écraser. */
export const MODELES_INTEGRES: readonly ModeleContrat[] = [
  { nom: NOM_MODELE_ONILE, texte: MODELE_PAR_DEFAUT, anglais: MODELE_PAR_DEFAUT_EN, integre: true },
  { nom: 'Contrat type officiel (Bénin)', texte: MODELE_OFFICIEL, anglais: MODELE_OFFICIEL_EN, integre: true },
  { nom: 'Bail commercial', texte: MODELE_COMMERCIAL, anglais: MODELE_COMMERCIAL_EN, integre: true },
];

/** Nom d'un texte de contrat ; s'il a été changé ou supprimé depuis, son titre. */
export function nomModele(modeles: readonly ModeleContrat[], texte: string | null): string {
  if (!texte) return NOM_MODELE_ONILE;
  return modeles.find((m) => m.texte === texte)?.nom ?? /^# (.+)$/m.exec(texte)?.[1]?.trim() ?? 'Modèle personnalisé';
}

/** Une traduction par élément de texte du document : `<p>français<span class="trad">anglais</span></p>`. */
const ELEMENT = /<(h1|h2|h3|p|li|th|td)\b([^>]*)>([\s\S]*?)<\/\1>/g;

/** Place sous chaque ligne de `html` la même ligne dans l'autre langue. Les deux doivent avoir les mêmes éléments. */
export function entrelacer(html: string, traduit: string): string {
  const lignes = [...traduit.matchAll(ELEMENT)].map((m) => m[3]);
  let i = 0;
  const resultat = html.replace(ELEMENT, (tout, balise: string, attributs: string, contenu: string) => {
    const autre = lignes[i++];
    return !autre || autre === contenu ? tout : `<${balise}${attributs}>${contenu}<span class="trad">${autre}</span></${balise}>`;
  });
  if (i !== lignes.length) throw new Error(`Contrat bilingue : ${i} lignes contre ${lignes.length}.`);
  return resultat;
}

export const STYLE_TRADUCTION = '.trad { display: block; font-style: italic; color: #444; text-transform: none; }';

const echapper = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Variables utilisées dans un texte qui n'existent pas (fautes de frappe), pour prévenir l'utilisateur. */
export function variablesInconnues(texte: string): string[] {
  const connues = new Set(VARIABLES_MODELE.map((v) => v.cle));
  const trouvees = [...texte.matchAll(/\{\{\s*([\w-]+)\s*\}\}/g)].map((m) => m[1]);
  return [...new Set(trouvees.filter((v) => !connues.has(v)))];
}

/**
 * Transforme le modèle en HTML : texte échappé, informations remplies en gras (vide = pointillés),
 * titres, intertitres, puces et paragraphes.
 */
export function modeleEnHtml(texte: string, valeurs: Record<string, string | null | undefined>): string {
  const remplir = (ligne: string) =>
    echapper(ligne).replace(/\{\{\s*([\w-]+)\s*\}\}/g, (_, cle: string) => {
      const v = valeurs[cle];
      return v === null || v === undefined || v === '' ? '<span class="vide">………………</span>' : `<b>${echapper(v)}</b>`;
    });

  const blocs: string[] = [];
  let liste: string[] = [];
  const fermerListe = () => {
    if (liste.length) blocs.push(`<ul>${liste.map((l) => `<li>${l}</li>`).join('')}</ul>`);
    liste = [];
  };

  for (const brute of texte.replace(/\r\n?/g, '\n').split('\n')) {
    const ligne = brute.trim();
    if (!ligne) {
      fermerListe();
      continue;
    }
    if (/^[-•*]\s+/.test(ligne)) {
      liste.push(remplir(ligne.replace(/^[-•*]\s+/, '')));
      continue;
    }
    fermerListe();
    if (ligne.startsWith('# ')) blocs.push(`<h1>${remplir(ligne.slice(2))}</h1>`);
    else if (ligne.startsWith('## ')) blocs.push(`<h2>${remplir(ligne.slice(3))}</h2>`);
    else if (/^article\s+\d+/i.test(ligne)) blocs.push(`<h2>${remplir(ligne)}</h2>`);
    else blocs.push(`<p>${remplir(ligne)}</p>`);
  }
  fermerListe();
  return blocs.join('\n');
}
