/**
 * Contenu de la visite guidée, écran par écran. Ajouter une étape (avec `nouveau: true`) suffit à la
 * présenter après une mise à jour : les étapes déjà vues ne reviennent pas.
 */
import type { EtapeVisite } from './Visite';

const v = <T extends Record<string, EtapeVisite[]>>(x: T) => x;

export const VISITES = v({
  accueil: [
    {
      cible: 'accueil.loyers',
      titre: 'Bienvenue dans Onílé',
      texte: 'Voici les loyers du mois : ce qui est encaissé et ce qui reste à percevoir. Touchez la carte pour voir le détail par locataire.',
    },
    {
      cible: 'accueil.maison',
      titre: 'Votre maison',
      texte: 'Touchez ici pour passer d’une maison à l’autre ou en ajouter une. Chaque maison a ses propres logements, locataires et finances.',
    },
    {
      cible: 'accueil.notifications',
      titre: 'Ce qui demande votre attention',
      texte: 'Loyers en retard, électricité bientôt épuisée, fin de contrat… Le chiffre rouge indique ce qui est à traiter.',
    },
    {
      cible: 'accueil.parametres',
      titre: 'Paramètres',
      texte: 'Votre signature, le modèle de contrat, la sauvegarde, la synchronisation et les mises à jour de l’application.',
    },
    {
      cible: 'accueil.actions',
      titre: 'Actions rapides',
      texte: 'Les gestes du quotidien en un toucher : encaisser un loyer, noter une dépense, vendre de l’électricité, ajouter un locataire.',
    },
    { fixe: true, cible: 'onglet.Properties', titre: 'Logements', texte: 'Vos chambres et appartements. Touchez une chambre pour voir son locataire, ce qu’il a payé et son électricité.' },
    { fixe: true, cible: 'onglet.Tenants', titre: 'Locataires', texte: 'Les fiches de vos locataires : contrat, échéancier, paiements, départ.' },
    { fixe: true, cible: 'onglet.Invoices', titre: 'Loyers', texte: 'Mois par mois : qui a payé, qui est en retard. Encaissez un paiement et envoyez la facture ou le reçu.' },
    { fixe: true, cible: 'onglet.Finances', titre: 'Finances', texte: 'Toutes les entrées et dépenses, et l’argent disponible.' },
  ],
  logements: [
    {
      cible: 'logements.outils',
      titre: 'Notifications et paramètres partout',
      texte: 'Ces deux boutons sont maintenant en haut de chaque onglet : plus besoin de revenir à l’accueil.',
      nouveau: true,
    },
    { cible: 'logements.ajouter', titre: 'Ajouter un logement', texte: 'Créez ici chaque chambre ou appartement de la maison, avec son loyer.' },
    { cible: 'logements.filtres', titre: 'Occupés ou libres', texte: 'Affichez seulement les logements occupés, ou ceux qui sont libres.' },
    {
      cible: 'logements.carte',
      titre: 'Une chambre',
      texte: 'Touchez-la : vous voyez son locataire, ce qu’il reste à payer, et vous pouvez encaisser un paiement ou gérer son électricité.',
      nouveau: true,
    },
    { cible: 'logements.fiche', titre: 'Fiche du locataire', texte: 'Ce bandeau ouvre directement la fiche complète du locataire de la chambre.', nouveau: true },
  ],
  chambre: [
    { cible: 'chambre.locataire', titre: 'Le locataire de la chambre', texte: 'Reste à payer, mois payés, prochain paiement. Touchez la carte pour ouvrir sa fiche.', nouveau: true },
    { cible: 'chambre.contact', titre: 'Appeler ou écrire', texte: 'Appelez le locataire ou ouvrez sa discussion WhatsApp, même si son numéro n’est pas dans vos contacts.', nouveau: true },
    { cible: 'chambre.encaisser', titre: 'Encaisser un paiement', texte: 'Enregistrez ce que le locataire vient de payer : le reçu est prêt à être envoyé.', nouveau: true },
    { cible: 'chambre.electricite', titre: 'Électricité de la chambre', texte: 'Ventes de kWh, relevés du compteur et avis au locataire.', nouveau: true },
  ],
  locataires: [
    { cible: 'locataires.ajouter', titre: 'Nouveau locataire', texte: 'Enregistrez l’entrée d’un locataire : sa fiche, son logement, son loyer et ses cautions.' },
    { cible: 'locataires.recherche', titre: 'Rechercher', texte: 'Retrouvez un locataire par son nom ou par son logement.' },
    { cible: 'locataires.carte', titre: 'Fiche du locataire', texte: 'Touchez un locataire pour voir sa situation, son échéancier, son contrat et ses paiements.' },
  ],
  fiche: [
    { cible: 'fiche.contact', titre: 'Appeler ou écrire sur WhatsApp', texte: 'Le numéro enregistré ouvre directement sa discussion WhatsApp.', nouveau: true },
    { cible: 'fiche.encaisser', titre: 'Encaisser un paiement', texte: 'Loyer, avance ou autres frais : le paiement est réparti sur les mois dus et un reçu est créé.' },
    { cible: 'fiche.bail', titre: 'Contrat de bail', texte: 'Lisez, faites signer et partagez le contrat, avec l’état des lieux.' },
    { cible: 'fiche.electricite', titre: 'Électricité', texte: 'Stock de kWh, ventes, relevés et avis au locataire.' },
  ],
  bail: [
    { cible: 'bail.papier', titre: 'Signer sur papier', texte: 'Exportez le contrat en Word, modifiez-le, imprimez et signez. Puis remettez ici le papier signé, en photo ou en PDF.', nouveau: true },
  ],
  etat: [
    { cible: 'etat.papier', titre: 'État des lieux sur papier', texte: 'Exportez la grille en Excel, vide ou déjà remplie. Une fois signée, remettez-la ici en photo ou en PDF.', nouveau: true },
  ],
  loyers: [
    { cible: 'loyers.mois', titre: 'Changer de mois', texte: 'Passez d’un mois à l’autre. Un loyer réglé avant son mois y apparaît déjà payé.' },
    { cible: 'loyers.rapport', titre: 'Rapport du mois', texte: 'Un document qui résume le mois : ce qui était attendu, ce qui est payé et ce qui reste.', nouveau: true },
    { cible: 'loyers.encaisser', titre: 'Choisir le mois payé', texte: 'Touchez une ligne pour encaisser. Le mois le plus ancien est proposé, vous pouvez en choisir un autre. Un loyer payé s’ouvre avec son reçu.', nouveau: true },
  ],
  finances: [
    { cible: 'finances.courbe', titre: 'Évolution', texte: 'Entrées et sorties d’argent, mois par mois.' },
    { cible: 'finances.filtres', titre: 'Filtrer les opérations', texte: 'Entrées, sorties ou opérations annulées.' },
  ],
  electricite: [
    { cible: 'electricite.carte', titre: 'Un compteur', texte: 'Stock de kWh et index de coupure. Touchez pour vendre des kWh, saisir un relevé ou avertir la personne.' },
    {
      cible: 'electricite.client',
      titre: 'Client électricité seule',
      texte: 'Vous vendez l’électricité à quelqu’un qui ne loue pas chez vous ? Ajoutez-le ici : pas de loyer, seulement l’électricité.',
      nouveau: true,
    },
  ],
  compteur: [
    { cible: 'compteur.vendre', titre: 'Vendre des kWh', texte: 'Saisissez le montant reçu : les kWh, le nouvel index de coupure et la facture sont calculés.' },
    { cible: 'compteur.releve', titre: 'Relevé du compteur', texte: 'Photographiez le compteur (bouton appareil photo) : l’index est lu tout seul, sans la partie après la virgule. Vérifiez-le, la consommation est déduite du stock.', nouveau: true },
    {
      cible: 'compteur.avertir',
      titre: 'Avertir la personne',
      texte: 'Une fiche avec le dessin du compteur : quand le crédit se termine, ou combien payer et avant quelle date si le crédit est dépassé.',
      nouveau: true,
    },
  ],
  apercu: [
    {
      cible: 'apercu.message',
      titre: 'Un message déjà écrit',
      texte: 'Chaque document part avec un message adapté (loyer, électricité, contrat…). Modifiez-le si vous voulez avant d’envoyer.',
      nouveau: true,
    },
    {
      cible: 'apercu.whatsapp',
      titre: 'Envoyer sur WhatsApp',
      texte: 'Le PDF part sur WhatsApp avec le message : choisissez la discussion du locataire. « Écrire directement » ouvre sa discussion même si son numéro n’est pas enregistré.',
      nouveau: true,
    },
    { cible: 'apercu.partager', titre: 'Partager autrement', texte: 'Envoyez le PDF par une autre application, ou enregistrez-le.' },
  ],
  parametres: [
    { cible: 'parametres.maisons', titre: 'Mes maisons', texte: 'Ajoutez ou renommez vos maisons. Chaque maison garde ses données séparées.' },
    { cible: 'parametres.documents', titre: 'Signature et contrat', texte: 'Votre signature est apposée sur les contrats, factures et reçus. Le modèle de contrat se modifie ici.' },
    { cible: 'parametres.adresse', titre: 'Où se trouve la maison', texte: 'Touchez « Mes maisons », puis le crayon, et écrivez l’adresse. Elle apparaît sur les reçus à la place du nom de la maison.', nouveau: true },
    { cible: 'parametres.cachet', titre: 'Votre cachet', texte: 'Importez votre cachet : Onílé retire le fond. Vous n’en avez pas ? Utilisez le cachet Onílé à votre nom.', nouveau: true },
    { cible: 'parametres.recus', titre: 'Vos modèles de reçu', texte: 'Trois modèles pour le loyer, deux pour l’électricité. Touchez ici pour choisir le vôtre.', nouveau: true },
    { cible: 'parametres.gestion', titre: 'Sauvegarde et synchronisation', texte: 'Exportez une copie de vos données, ou synchronisez-les avec votre compte pour les retrouver sur un autre téléphone.' },
    { cible: 'parametres.nouveautes', titre: 'Ce qui a changé', texte: 'Retrouvez ici, sur le site, les nouveautés et les corrections de chaque version.', nouveau: true },
    {
      cible: 'parametres.aide',
      titre: 'Aide et avis',
      texte: 'Donnez votre avis ou proposez une idée : votre message nous arrive par e-mail. Vous pouvez aussi relancer cette visite guidée.',
      nouveau: true,
    },
  ],
});
