import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CloudDownload, CloudUpload, KeyRound, LogOut, UserRound } from 'lucide-react-native';
import * as SecureStore from 'expo-secure-store';

import { confirmer, informer } from '../../components/ui/confirmer';
import { Bouton, BoutonRetour, Carte, Champ, ChampMotDePasse, Chargement, EnTete, LigneInfo } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { DELAI_RENVOI_SECONDES, nettoyerCode, normaliserEmail } from '../../domain/compte';
import { messageErreur } from '../../domain/erreurs';
import { formatDate } from '../../domain/format';
import { useRessource } from '../../hooks/useRessource';
import { restaurer } from '../../services/sauvegarde';
import {
  changerMotDePasse,
  CLE_MOT_DE_PASSE,
  compteConnecte,
  confirmerInscription,
  connecter,
  creerCompte,
  demanderReinitialisation,
  reinitialiserMotDePasse,
  renvoyerCodeInscription,
  deconnecter,
  derniereSynchronisation,
  listerSauvegardesCloud,
  recupererSauvegardeCloud,
  synchronisationConfiguree,
  synchroniserMaintenant,
  type SauvegardeCloud,
} from '../../services/synchronisation';
import { colors } from '../../theme/colors';

const erreurTexte = (error: unknown) => messageErreur(error, error instanceof Error ? error.message : 'Erreur inconnue.');

interface Etat {
  email: string | null;
  derniere: string | null;
  sauvegardes: SauvegardeCloud[];
  mdpMemorise: string | null;
}

const lireEtat = async (): Promise<Etat> => {
  if (!synchronisationConfiguree()) return { email: null, derniere: null, sauvegardes: [], mdpMemorise: null };
  const email = await compteConnecte();
  const [derniere, sauvegardes, mdpMemorise] = await Promise.all([
    derniereSynchronisation(),
    email ? listerSauvegardesCloud().catch(() => []) : Promise.resolve([]),
    SecureStore.getItemAsync(CLE_MOT_DE_PASSE).catch(() => null),
  ]);
  return { email, derniere, sauvegardes, mdpMemorise };
};

/**
 * Synchronisation : compte personnel (e-mail), envoi des données chiffrées dans le cloud,
 * récupération sur ce téléphone ou un autre.
 */
export function SynchronisationScreen({ onRetour }: { onRetour: () => void }) {
  const lire = useCallback(() => lireEtat(), []);
  const { donnees: e, chargement, rafraichir } = useRessource<Etat | null>(lire, null);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <BoutonRetour onPress={onRetour} />
      <EnTete titre="Synchronisation" sousTitre={e?.email ?? 'Vos données dans votre compte, récupérables partout'} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 16 }} keyboardShouldPersistTaps="handled">
        {!synchronisationConfiguree() ? (
          <Carte>
            <Text className="text-ink font-semibold">Pas encore disponible</Text>
            <Text className="text-muted mt-1">
              La synchronisation sera active dans une prochaine version de l’application. En attendant, utilisez Sauvegarde et restauration.
            </Text>
          </Carte>
        ) : !e ? (
          chargement ? <Chargement /> : null
        ) : !e.email ? (
          <Connexion onConnecte={rafraichir} />
        ) : (
          <Compte etat={e} onModifie={rafraichir} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

type Mode =
  | { nom: 'connexion' }
  | { nom: 'creation' }
  | { nom: 'confirmation' }
  | { nom: 'oubli' }
  | { nom: 'nouveau_mdp' };

const TITRES: Record<Mode['nom'], string> = {
  connexion: 'Se connecter',
  creation: 'Créer un compte',
  confirmation: 'Confirmer votre e-mail',
  oubli: 'Mot de passe oublié',
  nouveau_mdp: 'Nouveau mot de passe',
};

/** Compte à rebours avant de pouvoir redemander un code (limite d'envoi d'e-mails du serveur). */
function useAttente(): [number, () => void] {
  const [reste, setReste] = useState(0);
  useEffect(() => {
    if (reste <= 0) return;
    const t = setTimeout(() => setReste((r) => r - 1), 1000);
    return () => clearTimeout(t);
  }, [reste]);
  return [reste, () => setReste(DELAI_RENVOI_SECONDES)];
}

/**
 * Connexion au compte de synchronisation, création du compte (code de confirmation reçu par e-mail)
 * et mot de passe oublié (code reçu par e-mail, puis nouveau mot de passe).
 */
function Connexion({ onConnecte }: { onConnecte: () => void }) {
  const [mode, setMode] = useState<Mode>({ nom: 'connexion' });
  const [email, setEmail] = useState('');
  const [mdp, setMdp] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [code, setCode] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState('');
  const [info, setInfo] = useState('');
  const [attente, demarrerAttente] = useAttente();

  const aller = (m: Mode) => {
    setMode(m);
    setErreur('');
    setInfo('');
    setCode('');
    if (m.nom !== 'connexion') setMdp('');
    setConfirmation('');
  };

  /** Exécute une action réseau avec état de chargement et message d'erreur lisible. */
  const executer = async (action: () => Promise<void>) => {
    setEnCours(true);
    setErreur('');
    try {
      await action();
    } catch (error) {
      setErreur(erreurTexte(error));
    } finally {
      setEnCours(false);
    }
  };

  const seConnecter = () =>
    executer(async () => {
      await connecter(email, mdp);
      onConnecte();
    });

  const creer = () =>
    executer(async () => {
      if ((await creerCompte(email, mdp, confirmation)) === 'connecte') return onConnecte();
      demarrerAttente();
      aller({ nom: 'confirmation' });
      setInfo(`Un code de confirmation a été envoyé à ${normaliserEmail(email)}.`);
    });

  const confirmer = () =>
    executer(async () => {
      await confirmerInscription(email, code);
      onConnecte();
    });

  const demanderCode = () =>
    executer(async () => {
      await demanderReinitialisation(email);
      demarrerAttente();
      aller({ nom: 'nouveau_mdp' });
      setInfo(`Si un compte existe pour ${normaliserEmail(email)}, un code vient d’y être envoyé.`);
    });

  const renvoyer = () =>
    executer(async () => {
      if (mode.nom === 'confirmation') await renvoyerCodeInscription(email);
      else await demanderReinitialisation(email);
      demarrerAttente();
      setInfo('Nouveau code envoyé. Pensez à regarder dans les courriers indésirables.');
    });

  const reinitialiser = () =>
    executer(async () => {
      await reinitialiserMotDePasse(email, code, mdp, confirmation);
      informer('Mot de passe changé', 'Vous êtes connecté avec votre nouveau mot de passe.');
      onConnecte();
    });

  const champEmail = (
    <Champ
      libelle="E-mail"
      value={email}
      onChangeText={setEmail}
      keyboardType="email-address"
      autoCapitalize="none"
      autoComplete="email"
      textContentType="emailAddress"
      placeholder="vous@exemple.com"
    />
  );
  const champCode = (
    <Champ
      libelle="Code reçu par e-mail"
      value={code}
      onChangeText={(v) => setCode(nettoyerCode(v))}
      keyboardType="number-pad"
      autoComplete="one-time-code"
      textContentType="oneTimeCode"
      maxLength={10}
      placeholder="123456"
      style={{ letterSpacing: 4, fontSize: 20 }}
    />
  );
  const boutonRenvoi = (
    <Bouton
      titre={attente > 0 ? `Renvoyer le code (${attente} s)` : 'Renvoyer le code'}
      variante="discret"
      onPress={renvoyer}
      desactive={attente > 0 || enCours}
    />
  );
  const retour = (cible: Mode, libelle = 'Retour à la connexion') => (
    <Pressable onPress={() => aller(cible)} accessibilityRole="button" className="self-center py-2">
      <Text className="text-primary font-medium">{libelle}</Text>
    </Pressable>
  );

  return (
    <Carte className="gap-3">
      <View className="flex-row items-center gap-2">
        {mode.nom === 'oubli' || mode.nom === 'nouveau_mdp' ? <KeyRound size={20} color={colors.primary} /> : <UserRound size={20} color={colors.primary} />}
        <Text className="text-lg font-semibold text-ink" accessibilityRole="header">
          {TITRES[mode.nom]}
        </Text>
      </View>

      {mode.nom === 'connexion' ? (
        <>
          <Text className="text-muted">Un compte par propriétaire. Vos données y sont envoyées chiffrées : personne d’autre, ni même le serveur, ne peut les lire.</Text>
          {champEmail}
          <ChampMotDePasse libelle="Mot de passe du compte" value={mdp} onChangeText={setMdp} autoComplete="current-password" textContentType="password" />
          <Pressable onPress={() => aller({ nom: 'oubli' })} accessibilityRole="button" className="self-end py-1">
            <Text className="text-primary font-medium">Mot de passe oublié ?</Text>
          </Pressable>
          {erreur ? <Text className="text-danger">{erreur}</Text> : null}
          <Bouton titre="Se connecter" onPress={seConnecter} chargement={enCours} />
          <View className="flex-row items-center gap-3 my-1">
            <View className="flex-1 h-px bg-border" />
            <Text className="text-muted text-sm">Pas encore de compte ?</Text>
            <View className="flex-1 h-px bg-border" />
          </View>
          <Bouton titre="Créer un compte" variante="secondaire" onPress={() => aller({ nom: 'creation' })} />
        </>
      ) : null}

      {mode.nom === 'creation' ? (
        <>
          <Text className="text-muted">Choisissez un mot de passe que vous retiendrez : 8 caractères au moins, avec des lettres et des chiffres.</Text>
          {champEmail}
          <ChampMotDePasse libelle="Mot de passe" value={mdp} onChangeText={setMdp} autoComplete="new-password" textContentType="newPassword" />
          <ChampMotDePasse libelle="Confirmer le mot de passe" value={confirmation} onChangeText={setConfirmation} autoComplete="new-password" textContentType="newPassword" />
          {erreur ? <Text className="text-danger">{erreur}</Text> : null}
          <Bouton titre="Créer mon compte" onPress={creer} chargement={enCours} />
          {retour({ nom: 'connexion' }, 'J’ai déjà un compte')}
        </>
      ) : null}

      {mode.nom === 'confirmation' ? (
        <>
          {info ? <Text className="text-ink">{info}</Text> : null}
          <Text className="text-muted">Saisissez le code reçu. Si l’e-mail contient seulement un lien, ouvrez-le, puis revenez vous connecter.</Text>
          {champCode}
          {erreur ? <Text className="text-danger">{erreur}</Text> : null}
          <Bouton titre="Confirmer et me connecter" onPress={confirmer} chargement={enCours} />
          {boutonRenvoi}
          {retour({ nom: 'connexion' })}
        </>
      ) : null}

      {mode.nom === 'oubli' ? (
        <>
          <Text className="text-muted">Indiquez l’e-mail de votre compte : vous recevrez un code pour choisir un nouveau mot de passe.</Text>
          {champEmail}
          {erreur ? <Text className="text-danger">{erreur}</Text> : null}
          <Bouton titre="Recevoir un code" onPress={demanderCode} chargement={enCours} />
          {retour({ nom: 'connexion' })}
        </>
      ) : null}

      {mode.nom === 'nouveau_mdp' ? (
        <>
          {info ? <Text className="text-ink">{info}</Text> : null}
          {champCode}
          <ChampMotDePasse libelle="Nouveau mot de passe" value={mdp} onChangeText={setMdp} autoComplete="new-password" textContentType="newPassword" aide="8 caractères au moins, avec des lettres et des chiffres." />
          <ChampMotDePasse libelle="Confirmer le nouveau mot de passe" value={confirmation} onChangeText={setConfirmation} autoComplete="new-password" textContentType="newPassword" />
          {erreur ? <Text className="text-danger">{erreur}</Text> : null}
          <Bouton titre="Changer le mot de passe" onPress={reinitialiser} chargement={enCours} />
          {boutonRenvoi}
          {retour({ nom: 'connexion' })}
        </>
      ) : null}
    </Carte>
  );
}

/** Changement du mot de passe du compte connecté (un code peut être demandé par e-mail). */
function ChangementMotDePasse() {
  const [ouvert, setOuvert] = useState(false);
  const [mdp, setMdp] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [code, setCode] = useState('');
  const [codeRequis, setCodeRequis] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState('');

  const fermer = () => {
    setOuvert(false);
    setMdp('');
    setConfirmation('');
    setCode('');
    setCodeRequis(false);
    setErreur('');
  };

  const valider = async () => {
    setEnCours(true);
    setErreur('');
    try {
      const r = await changerMotDePasse(mdp, confirmation, codeRequis ? code : undefined);
      if (r === 'code_requis') {
        setCodeRequis(true);
        return;
      }
      informer('Mot de passe changé', 'Utilisez le nouveau mot de passe pour vos prochaines connexions.');
      fermer();
    } catch (error) {
      setErreur(erreurTexte(error));
    } finally {
      setEnCours(false);
    }
  };

  if (!ouvert)
    return <Bouton titre="Changer le mot de passe du compte" variante="secondaire" icone={<KeyRound size={18} color={colors.primary} />} onPress={() => setOuvert(true)} />;

  return (
    <Carte className="gap-3">
      <View className="flex-row items-center gap-2">
        <KeyRound size={20} color={colors.primary} />
        <Text className="text-lg font-semibold text-ink" accessibilityRole="header">
          Changer le mot de passe
        </Text>
      </View>
      <ChampMotDePasse libelle="Nouveau mot de passe" value={mdp} onChangeText={setMdp} autoComplete="new-password" aide="8 caractères au moins, avec des lettres et des chiffres." />
      <ChampMotDePasse libelle="Confirmer le nouveau mot de passe" value={confirmation} onChangeText={setConfirmation} autoComplete="new-password" />
      {codeRequis ? (
        <>
          <Text className="text-ink">Par sécurité, un code vient d’être envoyé sur l’e-mail du compte.</Text>
          <Champ
            libelle="Code reçu par e-mail"
            value={code}
            onChangeText={(v) => setCode(nettoyerCode(v))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={10}
            style={{ letterSpacing: 4, fontSize: 20 }}
          />
        </>
      ) : null}
      {erreur ? <Text className="text-danger">{erreur}</Text> : null}
      <Bouton titre="Enregistrer le nouveau mot de passe" onPress={valider} chargement={enCours} />
      <Bouton titre="Annuler" variante="discret" onPress={fermer} />
    </Carte>
  );
}

function Compte({ etat, onModifie }: { etat: Etat; onModifie: () => void }) {
  const [mdp, setMdp] = useState(etat.mdpMemorise ?? '');
  const [enCours, setEnCours] = useState<string | null>(null);
  const [erreur, setErreur] = useState('');

  const envoyer = async () => {
    if (mdp.length < 6) return setErreur('Mot de passe de chiffrement : 6 caractères au moins.');
    setEnCours('envoi');
    setErreur('');
    try {
      await synchroniserMaintenant(mdp);
      // Mémorisé dans le coffre sécurisé du téléphone, pour ne pas le ressaisir à chaque fois.
      await SecureStore.setItemAsync(CLE_MOT_DE_PASSE, mdp).catch(() => undefined);
      informer('Synchronisation terminée', 'Vos données sont à l’abri dans votre compte.');
      onModifie();
    } catch (error) {
      setErreur(erreurTexte(error));
    } finally {
      setEnCours(null);
    }
  };

  const recuperer = async (s: SauvegardeCloud) => {
    if (!mdp) return setErreur('Saisissez le mot de passe de chiffrement utilisé lors de cette synchronisation.');
    setEnCours(s.id);
    setErreur('');
    try {
      const { contenu, resume } = await recupererSauvegardeCloud(s.id, mdp);
      const ok = await confirmer(
        'Remplacer les données de ce téléphone ?',
        `Sauvegarde du ${formatDate(s.cree_le.slice(0, 10))} : ${resume.logements} logement(s), ${resume.locataires} locataire(s), ${resume.paiements} paiement(s). Les données actuelles de ce téléphone seront remplacées.`,
        'Récupérer',
        true
      );
      if (!ok) return;
      await restaurer(contenu);
      informer('Données récupérées', 'L’application contient maintenant les données de cette sauvegarde.');
      onModifie();
    } catch (error) {
      setErreur(erreurTexte(error));
    } finally {
      setEnCours(null);
    }
  };

  const sortir = async () => {
    if (!(await confirmer('Se déconnecter ?', 'Vos données restent sur ce téléphone et dans votre compte.', 'Se déconnecter'))) return;
    await deconnecter();
    await SecureStore.deleteItemAsync(CLE_MOT_DE_PASSE).catch(() => undefined);
    onModifie();
  };

  return (
    <>
      <Carte className="gap-3">
        <View className="flex-row items-center gap-2">
          <CloudUpload size={20} color={colors.primary} />
          <Text className="text-lg font-semibold text-ink">Envoyer mes données</Text>
        </View>
        <LigneInfo libelle="Compte" valeur={etat.email ?? ''} />
        <LigneInfo
          libelle="Dernière synchronisation"
          valeur={etat.derniere ? `${formatDate(etat.derniere.slice(0, 10))} à ${etat.derniere.slice(11, 16)}` : 'Jamais'}
        />
        <Text className="text-muted">
          {etat.mdpMemorise
            ? 'Envoi automatique actif : vos nouvelles saisies partent dès qu’il y a Internet, une fois par heure au plus.'
            : 'Après cette première synchronisation, vos nouvelles saisies seront envoyées toutes seules dès qu’il y a Internet.'}
        </Text>
        <ChampMotDePasse
          libelle="Mot de passe de chiffrement"
          value={mdp}
          onChangeText={setMdp}
          aide="Il chiffre vos données avant l’envoi. Notez-le : sans lui, impossible de les récupérer sur un autre téléphone."
        />
        {erreur ? <Text className="text-danger">{erreur}</Text> : null}
        <Bouton titre="Synchroniser maintenant" onPress={envoyer} chargement={enCours === 'envoi'} />
      </Carte>

      <Carte className="gap-1">
        <View className="flex-row items-center gap-2 mb-1">
          <CloudDownload size={20} color={colors.primary} />
          <Text className="text-lg font-semibold text-ink">Récupérer</Text>
        </View>
        {etat.sauvegardes.length === 0 ? (
          <Text className="text-muted">Aucune donnée dans votre compte pour l’instant.</Text>
        ) : (
          etat.sauvegardes.map((s) => (
            <View key={s.id} className="flex-row items-center py-2.5 border-b border-border">
              <View className="flex-1">
                <Text className="text-ink font-medium">
                  {formatDate(s.cree_le.slice(0, 10))} à {s.cree_le.slice(11, 16)}
                </Text>
                <Text className="text-xs text-muted">
                  {s.appareil ?? 'Téléphone'} · v{s.version_app ?? '?'} · {Math.max(1, Math.round(s.taille / 1024))} Ko
                </Text>
              </View>
              <Bouton titre="Récupérer" variante="discret" onPress={() => recuperer(s)} chargement={enCours === s.id} />
            </View>
          ))
        )}
      </Carte>

      <ChangementMotDePasse />
      <Bouton titre="Se déconnecter" variante="discret" icone={<LogOut size={18} color={colors.primary} />} onPress={sortir} />
    </>
  );
}
