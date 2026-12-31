import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckCircle2, Download, KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react-native';

import { Bouton, BoutonRetour, Carte, ChampMotDePasse, EnTete } from '../components/ui/kit';
import { Text } from '../components/ui/Text';
import { LONGUEUR_MIN_MOT_DE_PASSE } from '../domain/chiffrementSauvegarde';
import { messageErreur } from '../domain/erreurs';
import { confirmerProprietaireTelephone } from '../security/biometrie';
import { pinService } from '../security/native';
import { PIN_FORMAT_MESSAGES, PIN_MAX_LENGTH, PIN_MIN_LENGTH, validateNewPin } from '../security/pin';
import { exporterPourRecuperation } from '../services/sauvegarde';
import { colors } from '../theme/colors';
import { tr } from '../i18n';

type Etape = 'explication' | 'choix' | 'nouveau_code' | 'mot_de_passe' | 'termine';

/**
 * Code PIN oublié, après le blocage de 3 h : les données étant seulement sur ce téléphone, on ne les bloque pas.
 * La personne prouve que le téléphone est le sien (son verrouillage d'écran), puis au choix :
 * - choisit un nouveau code PIN et retrouve aussitôt ses données ;
 * - ou extrait chaque maison dans une sauvegarde chiffrée, à restaurer après réinstallation.
 */
export function RecuperationScreen({ onRetour, onDeverrouille }: { onRetour: () => void; onDeverrouille: () => void }) {
  const [etape, setEtape] = useState<Etape>('explication');
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [mdp, setMdp] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [progression, setProgression] = useState('');
  const [fichiers, setFichiers] = useState(0);
  const [code, setCode] = useState('');
  const [codeConfirme, setCodeConfirme] = useState('');

  const changerCode = async () => {
    const format = validateNewPin(code);
    if (format) return setErreur(PIN_FORMAT_MESSAGES[format]);
    if (code !== codeConfirme) return setErreur(tr`Les deux codes sont différents.`);
    setErreur('');
    setEnCours(true);
    try {
      await pinService.replaceForgottenPin(code);
      onDeverrouille();
    } catch (error) {
      setErreur(error instanceof Error ? error.message : tr`Changement du code impossible.`);
      setEnCours(false);
    }
  };

  const aller = (suivante: Etape) => {
    setErreur('');
    setEtape(suivante);
  };

  const confirmerTelephone = async () => {
    setErreur('');
    setEnCours(true);
    try {
      const r = await confirmerProprietaireTelephone();
      if (r === 'ok') setEtape('choix');
      else if (r === 'aucun_verrou')
        setErreur(
          tr`Ce téléphone n’a pas de verrouillage d’écran. Ajoutez un code ou un schéma dans les réglages du téléphone (Sécurité → Verrouillage de l’écran), puis revenez ici.`
        );
      else setErreur(tr`Confirmation annulée ou refusée. Réessayez avec le code, le schéma ou l’empreinte du téléphone.`);
    } finally {
      setEnCours(false);
    }
  };

  const extraire = async () => {
    if (mdp.length < LONGUEUR_MIN_MOT_DE_PASSE) return setErreur(tr`Le mot de passe doit contenir au moins ${LONGUEUR_MIN_MOT_DE_PASSE} caractères.`);
    if (mdp !== confirmation) return setErreur(tr`Les deux mots de passe sont différents.`);
    setErreur('');
    setEnCours(true);
    try {
      const n = await exporterPourRecuperation(mdp, (nom, rang, total) =>
        setProgression(total > 1 ? tr`Extraction de « ${nom} » (${rang}/${total})…` : tr`Extraction de vos données…`)
      );
      setFichiers(n);
      setEtape('termine');
    } catch (error) {
      setErreur(messageErreur(error, error instanceof Error ? error.message : tr`Extraction impossible.`));
    } finally {
      setEnCours(false);
      setProgression('');
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <BoutonRetour onPress={onRetour} />
      <EnTete titre={tr`Code oublié`} sousTitre={tr`Récupérer vos données sans le code PIN`} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 16 }} keyboardShouldPersistTaps="handled">
        {etape === 'explication' ? (
          <Carte className="gap-3">
            <View className="flex-row items-center gap-2">
              <ShieldCheck size={20} color={colors.primary} />
              <Text className="text-lg font-semibold text-ink">{tr`Vos données ne seront pas perdues`}</Text>
            </View>
            <Text className="text-muted">
              {tr`Vos données sont gardées uniquement sur ce téléphone. Comme le code PIN est oublié, Onílé va les extraire dans un fichier de sauvegarde protégé par un nouveau mot de passe.`}
            </Text>
            <Text className="text-ink font-medium">{tr`Comment ça se passe :`}</Text>
            <Text className="text-muted">{tr`1. Vous confirmez que ce téléphone est le vôtre avec son code, son schéma ou votre empreinte.`}</Text>
            <Text className="text-muted">
              {tr`2. Vous choisissez un nouveau code PIN et retrouvez tout de suite vos données, ou vous les extrayez dans une sauvegarde pour réinstaller l’application.`}
            </Text>
            {erreur ? <Text className="text-danger">{erreur}</Text> : null}
            <Bouton titre={tr`Confirmer avec le verrouillage du téléphone`} onPress={confirmerTelephone} chargement={enCours} />
          </Carte>
        ) : null}

        {etape === 'choix' ? (
          <>
            <Carte className="gap-3">
              <View className="flex-row items-center gap-2">
                <LockKeyhole size={20} color={colors.primary} />
                <Text className="text-lg font-semibold text-ink">{tr`Choisir un nouveau code PIN`}</Text>
              </View>
              <Text className="text-muted">{tr`Le plus simple : l’ancien code est remplacé et vous retrouvez toutes vos données immédiatement.`}</Text>
              <Bouton titre={tr`Choisir un nouveau code`} onPress={() => aller('nouveau_code')} />
            </Carte>
            <Carte className="gap-3">
              <View className="flex-row items-center gap-2">
                <Download size={20} color={colors.primary} />
                <Text className="text-lg font-semibold text-ink">{tr`Extraire mes données`}</Text>
              </View>
              <Text className="text-muted">
                {tr`Une sauvegarde chiffrée à envoyer hors du téléphone, pour désinstaller puis réinstaller Onílé et tout restaurer.`}
              </Text>
              <Bouton titre={tr`Extraire mes données`} variante="secondaire" onPress={() => aller('mot_de_passe')} />
            </Carte>
          </>
        ) : null}

        {etape === 'nouveau_code' ? (
          <Carte className="gap-3">
            <View className="flex-row items-center gap-2">
              <LockKeyhole size={20} color={colors.primary} />
              <Text className="text-lg font-semibold text-ink">{tr`Nouveau code PIN`}</Text>
            </View>
            <Text className="text-muted">
              {tr`${PIN_MIN_LENGTH} à ${PIN_MAX_LENGTH} chiffres, sans suite évidente (1234, 0000…).`}
            </Text>
            <ChampMotDePasse
              libelle={tr`Nouveau code`}
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
              keyboardType="number-pad"
              maxLength={PIN_MAX_LENGTH}
            />
            <ChampMotDePasse
              libelle={tr`Confirmer le code`}
              value={codeConfirme}
              onChangeText={(v) => setCodeConfirme(v.replace(/\D/g, ''))}
              keyboardType="number-pad"
              maxLength={PIN_MAX_LENGTH}
            />
            {erreur ? <Text className="text-danger">{erreur}</Text> : null}
            <Bouton titre={tr`Enregistrer et ouvrir Onílé`} onPress={changerCode} chargement={enCours} />
            <Bouton titre={tr`Extraire mes données à la place`} variante="discret" onPress={() => aller('choix')} />
          </Carte>
        ) : null}

        {etape === 'mot_de_passe' ? (
          <Carte className="gap-3">
            <View className="flex-row items-center gap-2">
              <KeyRound size={20} color={colors.primary} />
              <Text className="text-lg font-semibold text-ink">{tr`Mot de passe de la sauvegarde`}</Text>
            </View>
            <Text className="text-muted">{tr`Il vous sera demandé pour restaurer vos données. Notez-le bien : sans lui, la sauvegarde ne peut pas être ouverte.`}</Text>
            <ChampMotDePasse libelle={tr`Mot de passe`} value={mdp} onChangeText={setMdp} autoCapitalize="none" />
            <ChampMotDePasse libelle={tr`Confirmer le mot de passe`} value={confirmation} onChangeText={setConfirmation} autoCapitalize="none" />
            {progression ? <Text className="text-primary font-medium">{progression}</Text> : null}
            {erreur ? <Text className="text-danger">{erreur}</Text> : null}
            <Bouton titre={tr`Extraire mes données`} onPress={extraire} chargement={enCours} />
          </Carte>
        ) : null}

        {etape === 'termine' ? (
          <Carte className="gap-3">
            <View className="flex-row items-center gap-2">
              <CheckCircle2 size={20} color={colors.secondary} />
              <Text className="text-lg font-semibold text-ink">{tr`Données extraites`}</Text>
            </View>
            <Text className="text-muted">
              {fichiers > 1 ? tr`${fichiers} fichiers de sauvegarde ont été créés (un par maison).` : tr`Le fichier de sauvegarde a été créé.`}
            </Text>
            <Text className="text-ink font-medium">{tr`Avant de désinstaller, vérifiez que le fichier est bien arrivé hors du téléphone.`}</Text>
            <Text className="text-muted">{tr`1. Désinstallez Onílé.`}</Text>
            <Text className="text-muted">{tr`2. Réinstallez-le depuis le site et créez un nouveau code PIN.`}</Text>
            <Text className="text-muted">{tr`3. Paramètres → Sauvegarde → Restaurer une sauvegarde, avec le mot de passe choisi.`}</Text>
            <Bouton titre={tr`Envoyer à nouveau le fichier`} variante="secondaire" onPress={extraire} chargement={enCours} />
          </Carte>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
