import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Check, Circle, Download, ShieldAlert, Upload } from 'lucide-react-native';

import { confirmer, informer } from '../../components/ui/confirmer';
import { Bouton, BoutonRetour, Carte, ChampMotDePasse, EnTete, LigneInfo } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { LONGUEUR_MIN_MOT_DE_PASSE } from '../../domain/chiffrementSauvegarde';
import { messageErreur } from '../../domain/erreurs';
import { formatDate } from '../../domain/format';
import { useRessource } from '../../hooks/useRessource';
import type { ResumeSauvegarde } from '../../repositories/sauvegardeRepository';
import { pinService } from '../../security/native';
import {
  choisirSauvegarde,
  derniereSauvegarde,
  exporterEtPartager,
  preparerRestauration,
  reinitialiser,
  restaurer,
  type EtapeRestauration,
} from '../../services/sauvegarde';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';

const lireDerniere = () => derniereSauvegarde();

const LIBELLES: Record<EtapeRestauration, string> = {
  dechiffrement: tr`Vérification du mot de passe et déchiffrement`,
  extraction: tr`Extraction des données`,
  verification: tr`Contrôle du contenu de la sauvegarde`,
  remplacement: tr`Remplacement des données du téléphone`,
  rappels: tr`Mise à jour des rappels`,
};
const OUVERTURE: EtapeRestauration[] = ['dechiffrement', 'extraction', 'verification'];
const APPLICATION: EtapeRestauration[] = ['remplacement', 'rappels'];

/** Étapes en cours : faites (coche), en cours (roue), à venir (cercle). */
function Progression({ etapes, actuelle }: { etapes: EtapeRestauration[]; actuelle: EtapeRestauration }) {
  const rang = etapes.indexOf(actuelle);
  return (
    <View className="bg-primary/5 border border-primary/20 rounded-2xl p-4 gap-3" accessibilityLiveRegion="polite">
      {etapes.map((e, i) => (
        <View key={e} className="flex-row items-center gap-3">
          {i < rang ? (
            <Check size={18} color={colors.secondary} />
          ) : i === rang ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Circle size={18} color={colors.border} />
          )}
          <Text className={i === rang ? 'text-ink font-semibold flex-1' : i < rang ? 'text-muted flex-1' : 'text-muted/60 flex-1'}>
            {LIBELLES[e]}
            {i === rang ? '…' : ''}
          </Text>
        </View>
      ))}
      <Text className="text-xs text-muted">{tr`Patientez, ne quittez pas l’application.`}</Text>
    </View>
  );
}

export function SauvegardeScreen({ onRetour }: { onRetour: () => void }) {
  const derniere = useRessource(lireDerniere, null as string | null);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <BoutonRetour onPress={onRetour} />
      <EnTete
        titre={tr`Sauvegarde`}
        sousTitre={derniere.donnees ? tr`Dernière sauvegarde : ${formatDate(derniere.donnees)}` : tr`Aucune sauvegarde réalisée`}
      />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Export onExporte={derniere.rafraichir} />
        <Restauration />
        <Reinitialisation />
      </ScrollView>
    </SafeAreaView>
  );
}

function Export({ onExporte }: { onExporte: () => void }) {
  const [mdp, setMdp] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);

  const exporter = async () => {
    if (mdp.length < LONGUEUR_MIN_MOT_DE_PASSE) return setErreur(tr`Au moins ${LONGUEUR_MIN_MOT_DE_PASSE} caractères.`);
    if (mdp !== confirmation) return setErreur(tr`Les deux mots de passe sont différents.`);
    setErreur('');
    setEnCours(true);
    try {
      await exporterEtPartager(mdp);
      setMdp('');
      setConfirmation('');
      onExporte();
    } catch (error) {
      setErreur(messageErreur(error, error instanceof Error ? error.message : tr`Export impossible.`));
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Carte className="gap-3">
      <View className="flex-row items-center gap-2">
        <Download size={20} color={colors.primary} />
        <Text className="text-lg font-semibold text-ink">{tr`Exporter une sauvegarde`}</Text>
      </View>
      <Text className="text-muted">
        {tr`Toutes vos données dans un fichier chiffré. Envoyez-le hors du téléphone (WhatsApp à vous-même, Google Drive, e-mail) : si le téléphone est perdu ou l’application désinstallée, c’est la seule façon de tout récupérer.`}
      </Text>
      <ChampMotDePasse libelle={tr`Mot de passe de la sauvegarde`} value={mdp} onChangeText={setMdp} autoCapitalize="none" />
      <ChampMotDePasse libelle={tr`Confirmer le mot de passe`} value={confirmation} onChangeText={setConfirmation} autoCapitalize="none" />
      <Text className="text-xs text-muted">{tr`Notez ce mot de passe : sans lui, la sauvegarde ne peut pas être ouverte.`}</Text>
      {erreur ? <Text className="text-danger">{erreur}</Text> : null}
      <Bouton titre={tr`Créer et partager la sauvegarde`} onPress={exporter} chargement={enCours} />
    </Carte>
  );
}

function Restauration() {
  const [fichier, setFichier] = useState<{ nom: string; brut: unknown; chiffree: boolean } | null>(null);
  const [mdp, setMdp] = useState('');
  const [preparee, setPreparee] = useState<{ contenu: unknown; resume: ResumeSauvegarde } | null>(null);
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [progression, setProgression] = useState<{ etapes: EtapeRestauration[]; actuelle: EtapeRestauration } | null>(null);

  const recommencer = () => {
    setFichier(null);
    setMdp('');
    setPreparee(null);
    setErreur('');
  };

  const etape = async (travail: () => Promise<void>) => {
    setErreur('');
    setEnCours(true);
    try {
      await travail();
    } catch (error) {
      setErreur(messageErreur(error, error instanceof Error ? error.message : tr`Opération impossible.`));
    } finally {
      setEnCours(false);
      setProgression(null);
    }
  };

  const suivre = (etapes: EtapeRestauration[]) => (actuelle: EtapeRestauration) => setProgression({ etapes, actuelle });

  const choisir = () =>
    etape(async () => {
      const f = await choisirSauvegarde();
      if (!f) return;
      setFichier(f);
      setPreparee(null);
      if (!f.chiffree) setPreparee(await preparerRestauration(f.brut, null, suivre(['verification'])));
    });

  const ouvrir = () => etape(async () => setPreparee(await preparerRestauration(fichier!.brut, mdp, suivre(OUVERTURE))));

  const confirmerRestauration = () =>
    etape(async () => {
      const ok = await confirmer(
        tr`Remplacer toutes les données ?`,
        tr`Les données actuelles de ce téléphone seront remplacées par celles de la sauvegarde. Si vous n’êtes pas sûr, exportez d’abord une sauvegarde des données actuelles.`,
        tr`Restaurer`,
        true
      );
      if (!ok) return;
      const r = await restaurer(preparee!.contenu, suivre(APPLICATION));
      informer(tr`Restauration terminée`, tr`${r.logements} logement(s), ${r.locataires} locataire(s) et ${r.paiements} paiement(s) restaurés.`);
      recommencer();
    });

  return (
    <Carte className="gap-3">
      <View className="flex-row items-center gap-2">
        <Upload size={20} color={colors.primary} />
        <Text className="text-lg font-semibold text-ink">{tr`Restaurer une sauvegarde`}</Text>
      </View>
      {!fichier ? (
        <>
          <Text className="text-muted">{tr`Le fichier est vérifié avant toute modification. En cas de problème, vos données actuelles restent intactes.`}</Text>
          <Bouton titre={tr`Choisir le fichier de sauvegarde`} variante="secondaire" onPress={choisir} chargement={enCours} />
        </>
      ) : (
        <>
          <LigneInfo libelle={tr`Fichier`} valeur={fichier.nom} />
          {fichier.chiffree && !preparee && !progression ? (
            <>
              <ChampMotDePasse libelle={tr`Mot de passe de la sauvegarde`} value={mdp} onChangeText={setMdp} autoCapitalize="none" />
              <Bouton titre={tr`Ouvrir la sauvegarde`} onPress={ouvrir} chargement={enCours} />
            </>
          ) : null}
          {progression ? <Progression etapes={progression.etapes} actuelle={progression.actuelle} /> : null}
          {preparee && !progression ? (
            <>
              <LigneInfo libelle={tr`Créée le`} valeur={formatDate(preparee.resume.exportee_le)} />
              {preparee.resume.proprietaire ? <LigneInfo libelle={tr`Propriétaire`} valeur={preparee.resume.proprietaire} /> : null}
              <LigneInfo libelle={tr`Logements`} valeur={String(preparee.resume.logements)} />
              <LigneInfo libelle={tr`Locataires`} valeur={String(preparee.resume.locataires)} />
              <LigneInfo libelle={tr`Paiements`} valeur={String(preparee.resume.paiements)} />
              <LigneInfo libelle={tr`Factures`} valeur={String(preparee.resume.factures)} />
              <LigneInfo libelle={tr`Opérations financières`} valeur={String(preparee.resume.mouvements)} />
              <Bouton titre={tr`Restaurer ces données`} variante="danger" onPress={confirmerRestauration} chargement={enCours} />
            </>
          ) : null}
          <Bouton titre={tr`Choisir un autre fichier`} variante="discret" onPress={recommencer} />
        </>
      )}
      {erreur ? <Text className="text-danger">{erreur}</Text> : null}
    </Carte>
  );
}

function Reinitialisation() {
  const [pin, setPin] = useState('');
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);

  const lancer = async () => {
    setErreur('');
    const premier = await confirmer(
      tr`Effacer toutes les données ?`,
      tr`Logements, locataires, loyers, factures, électricité et finances seront supprimés. Votre profil et votre code PIN sont conservés.`,
      tr`Continuer`,
      true
    );
    if (!premier) return;
    setEnCours(true);
    try {
      const verif = await pinService.verify(pin);
      if (verif.status !== 'ok') {
        setErreur(verif.status === 'locked' ? tr`Trop d’essais : saisie du PIN bloquée.` : tr`Code PIN incorrect.`);
        return;
      }
      const second = await confirmer(tr`Dernière confirmation`, tr`Cette action est définitive. Avez-vous exporté une sauvegarde ?`, tr`Tout effacer`, true);
      if (!second) return;
      await reinitialiser();
      setPin('');
      informer(tr`Données effacées`, tr`L’application est vide. Vous pouvez restaurer une sauvegarde ou recommencer la saisie.`);
    } catch (error) {
      setErreur(messageErreur(error));
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Carte className="gap-3 border-danger/40">
      <View className="flex-row items-center gap-2">
        <ShieldAlert size={20} color={colors.danger} />
        <Text className="text-lg font-semibold text-danger">{tr`Réinitialiser`}</Text>
      </View>
      <Text className="text-muted">{tr`Efface toutes les données de gestion. À utiliser seulement pour repartir de zéro.`}</Text>
      <ChampMotDePasse libelle={tr`Votre code PIN`} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} />
      {erreur ? <Text className="text-danger">{erreur}</Text> : null}
      <Bouton titre={tr`Effacer toutes les données`} variante="danger" onPress={lancer} chargement={enCours} desactive={pin.length < 4} />
    </Carte>
  );
}
