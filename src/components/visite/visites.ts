/**
 * Contenu de la visite guidée, écran par écran. Ajouter une étape (avec `nouveau: true`) suffit à la
 * présenter après une mise à jour : les étapes déjà vues ne reviennent pas.
 */
import type { EtapeVisite } from './Visite';
import { tr } from '../../i18n';

const v = <T extends Record<string, EtapeVisite[]>>(x: T) => x;

export const VISITES = v({
  accueil: [
    {
      cible: 'accueil.loyers',
      titre: tr`Bienvenue dans Onílé`,
      texte: tr`Voici les loyers du mois : ce qui est encaissé et ce qui reste à percevoir. Touchez la carte pour voir le détail par locataire.`,
    },
    {
      cible: 'accueil.maison',
      titre: tr`Votre maison`,
      texte: tr`Touchez ici pour passer d’une maison à l’autre ou en ajouter une. Chaque maison a ses propres logements, locataires et finances.`,
    },
    {
      cible: 'accueil.notifications',
      titre: tr`Ce qui demande votre attention`,
      texte: tr`Loyers en retard, électricité bientôt épuisée, fin de contrat… Le chiffre rouge indique ce qui est à traiter.`,
    },
    {
      cible: 'accueil.parametres',
      titre: tr`Paramètres`,
      texte: tr`Votre signature, le modèle de contrat, la sauvegarde, la synchronisation et les mises à jour de l’application.`,
    },
    {
      cible: 'accueil.actions',
      titre: tr`Actions rapides`,
      texte: tr`Les gestes du quotidien en un toucher : encaisser un loyer, noter une dépense, vendre de l’électricité, ajouter un locataire.`,
    },
    { fixe: true, cible: 'onglet.Properties', titre: tr`Logements`, texte: tr`Vos chambres et appartements. Touchez une chambre pour voir son locataire, ce qu’il a payé et son électricité.` },
    { fixe: true, cible: 'onglet.Tenants', titre: tr`Locataires`, texte: tr`Les fiches de vos locataires : contrat, échéancier, paiements, départ.` },
    { fixe: true, cible: 'onglet.Invoices', titre: tr`Loyers`, texte: tr`Mois par mois : qui a payé, qui est en retard. Encaissez un paiement et envoyez la facture ou le reçu.` },
    { fixe: true, cible: 'onglet.Finances', titre: tr`Finances`, texte: tr`Toutes les entrées et dépenses, et l’argent disponible.` },
  ],
  logements: [
    {
      cible: 'logements.outils',
      titre: tr`Notifications et paramètres partout`,
      texte: tr`Ces deux boutons sont maintenant en haut de chaque onglet : plus besoin de revenir à l’accueil.`,
      nouveau: true,
    },
    { cible: 'logements.ajouter', titre: tr`Ajouter un logement`, texte: tr`Créez ici chaque chambre ou appartement de la maison, avec son loyer.` },
    { cible: 'logements.filtres', titre: tr`Occupés ou libres`, texte: tr`Affichez seulement les logements occupés, ou ceux qui sont libres.` },
    {
      cible: 'logements.carte',
      titre: tr`Une chambre`,
      texte: tr`Touchez-la : vous voyez son locataire, ce qu’il reste à payer, et vous pouvez encaisser un paiement ou gérer son électricité.`,
      nouveau: true,
    },
    { cible: 'logements.fiche', titre: tr`Fiche du locataire`, texte: tr`Ce bandeau ouvre directement la fiche complète du locataire de la chambre.`, nouveau: true },
  ],
  chambre: [
    { cible: 'chambre.locataire', titre: tr`Le locataire de la chambre`, texte: tr`Reste à payer, mois payés, prochain paiement. Touchez la carte pour ouvrir sa fiche.`, nouveau: true },
    { cible: 'chambre.contact', titre: tr`Appeler ou écrire`, texte: tr`Appelez le locataire ou ouvrez sa discussion WhatsApp, même si son numéro n’est pas dans vos contacts.`, nouveau: true },
    { cible: 'chambre.encaisser', titre: tr`Encaisser un paiement`, texte: tr`Enregistrez ce que le locataire vient de payer : le reçu est prêt à être envoyé.`, nouveau: true },
    { cible: 'chambre.electricite', titre: tr`Électricité de la chambre`, texte: tr`Ventes de kWh, relevés du compteur et avis au locataire.`, nouveau: true },
  ],
  locataires: [
    { cible: 'locataires.ajouter', titre: tr`Nouveau locataire`, texte: tr`Enregistrez l’entrée d’un locataire : sa fiche, son logement, son loyer et ses cautions.` },
    { cible: 'locataires.recherche', titre: tr`Rechercher`, texte: tr`Retrouvez un locataire par son nom ou par son logement.` },
    { cible: 'locataires.carte', titre: tr`Fiche du locataire`, texte: tr`Touchez un locataire pour voir sa situation, son échéancier, son contrat et ses paiements.` },
  ],
  fiche: [
    { cible: 'fiche.contact', titre: tr`Appeler ou écrire sur WhatsApp`, texte: tr`Le numéro enregistré ouvre directement sa discussion WhatsApp.`, nouveau: true },
    { cible: 'fiche.encaisser', titre: tr`Encaisser un paiement`, texte: tr`Loyer, avance ou autres frais : le paiement est réparti sur les mois dus et un reçu est créé.` },
    { cible: 'fiche.bail', titre: tr`Contrat de bail`, texte: tr`Lisez, faites signer et partagez le contrat, avec l’état des lieux.` },
    { cible: 'fiche.electricite', titre: tr`Électricité`, texte: tr`Stock de kWh, ventes, relevés et avis au locataire.` },
  ],
  bail: [
    { cible: 'bail.papier', titre: tr`Signer sur papier`, texte: tr`Exportez le contrat en Word, modifiez-le, imprimez et signez. Puis remettez ici le papier signé, en photo ou en PDF.`, nouveau: true },
  ],
  etat: [
    { cible: 'etat.papier', titre: tr`État des lieux sur papier`, texte: tr`Exportez la grille en Excel, vide ou déjà remplie. Une fois signée, remettez-la ici en photo ou en PDF.`, nouveau: true },
  ],
  loyers: [
    { cible: 'loyers.mois', titre: tr`Changer de mois`, texte: tr`Passez d’un mois à l’autre. Un loyer réglé avant son mois y apparaît déjà payé.` },
    { cible: 'loyers.rapport', titre: tr`Rapport du mois`, texte: tr`Un document qui résume le mois : ce qui était attendu, ce qui est payé et ce qui reste.`, nouveau: true },
    { cible: 'loyers.encaisser', titre: tr`Choisir le mois payé`, texte: tr`Touchez une ligne pour encaisser. Le mois le plus ancien est proposé, vous pouvez en choisir un autre. Un loyer payé s’ouvre avec son reçu.`, nouveau: true },
  ],
  finances: [
    { cible: 'finances.courbe', titre: tr`Évolution`, texte: tr`Entrées et sorties d’argent, mois par mois.` },
    { cible: 'finances.filtres', titre: tr`Filtrer les opérations`, texte: tr`Entrées, sorties ou opérations annulées.` },
  ],
  electricite: [
    { cible: 'electricite.carte', titre: tr`Un compteur`, texte: tr`Stock de kWh et index de coupure. Touchez pour vendre des kWh, saisir un relevé ou avertir la personne.` },
    {
      cible: 'electricite.client',
      titre: tr`Client électricité seule`,
      texte: tr`Vous vendez l’électricité à quelqu’un qui ne loue pas chez vous ? Ajoutez-le ici : pas de loyer, seulement l’électricité.`,
      nouveau: true,
    },
  ],
  compteur: [
    { cible: 'compteur.vendre', titre: tr`Vendre des kWh`, texte: tr`Saisissez le montant reçu : les kWh, le nouvel index de coupure et la facture sont calculés.` },
    { cible: 'compteur.releve', titre: tr`Relevé du compteur`, texte: tr`Photographiez le compteur (bouton appareil photo) : l’index est lu tout seul, sans la partie après la virgule. Vérifiez-le, la consommation est déduite du stock.`, nouveau: true },
    {
      cible: 'compteur.avertir',
      titre: tr`Avertir la personne`,
      texte: tr`Une fiche avec le dessin du compteur : quand le crédit se termine, ou combien payer et avant quelle date si le crédit est dépassé.`,
      nouveau: true,
    },
  ],
  apercu: [
    {
      cible: 'apercu.message',
      titre: tr`Un message déjà écrit`,
      texte: tr`Chaque document part avec un message adapté (loyer, électricité, contrat…). Modifiez-le si vous voulez avant d’envoyer.`,
      nouveau: true,
    },
    {
      cible: 'apercu.whatsapp',
      titre: tr`Envoyer sur WhatsApp`,
      texte: tr`Le PDF part sur WhatsApp avec le message : choisissez la discussion du locataire. « Écrire directement » ouvre sa discussion même si son numéro n’est pas enregistré.`,
      nouveau: true,
    },
    { cible: 'apercu.partager', titre: tr`Partager autrement`, texte: tr`Envoyez le PDF par une autre application, ou enregistrez-le.` },
  ],
  parametres: [
    { cible: 'parametres.maisons', titre: tr`Mes maisons`, texte: tr`Ajoutez ou renommez vos maisons. Chaque maison garde ses données séparées.` },
    { cible: 'parametres.documents', titre: tr`Signature et contrat`, texte: tr`Votre signature est apposée sur les contrats, factures et reçus. Le modèle de contrat se modifie ici.` },
    { cible: 'parametres.adresse', titre: tr`Où se trouve la maison`, texte: tr`Touchez « Mes maisons », puis le crayon, et écrivez l’adresse. Elle apparaît sur les reçus à la place du nom de la maison.`, nouveau: true },
    { cible: 'parametres.cachet', titre: tr`Votre cachet`, texte: tr`Importez votre cachet : Onílé retire le fond. Vous n’en avez pas ? Utilisez le cachet Onílé à votre nom.`, nouveau: true },
    { cible: 'parametres.recus', titre: tr`Vos modèles de reçu`, texte: tr`Trois modèles pour le loyer, deux pour l’électricité. Touchez ici pour choisir le vôtre.`, nouveau: true },
    { cible: 'parametres.gestion', titre: tr`Sauvegarde et synchronisation`, texte: tr`Exportez une copie de vos données, ou synchronisez-les avec votre compte pour les retrouver sur un autre téléphone.` },
    { cible: 'parametres.nouveautes', titre: tr`Ce qui a changé`, texte: tr`Retrouvez ici, sur le site, les nouveautés et les corrections de chaque version.`, nouveau: true },
    {
      cible: 'parametres.aide',
      titre: tr`Aide et avis`,
      texte: tr`Donnez votre avis ou proposez une idée : votre message nous arrive par e-mail. Vous pouvez aussi relancer cette visite guidée.`,
      nouveau: true,
    },
  ],
});
