import { useState, type ReactNode } from 'react';
import { Linking, Pressable, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, BellRing, BookOpen, CalendarClock, Droplet, ChevronRight, Compass, Megaphone, MessageSquareHeart, FileText, History, Home, Cloud, Database, Download, Fingerprint, ImageIcon, Lock, PenLine, Receipt, Shield, Stamp, Zap } from 'lucide-react-native';
import { nouvelleVersion, telechargerEtInstaller, type VersionPubliee } from '../../services/miseAJour';
import { useNavigation } from '@react-navigation/native';

import { ApercuSignature } from '../../components/ui/ApercuSignature';
import { ListeMaisons, useMaisons } from '../../components/maisons/Maisons';
import { Feuille } from '../../components/ui/Feuille';
import { PadSignature } from '../../components/ui/PadSignature';
import { informer } from '../../components/ui/confirmer';
import { LANGUES, langueCourante } from '../../i18n';
import { changerLangue } from '../../i18n/ChoixLangueApp';
import { Bouton, BoutonRetour, Champ, ChampMotDePasse, Choix, EnTete } from '../../components/ui/kit';
import { Cible, useDefilementVisite, useReinitialiserVisite, useVisite } from '../../components/visite/Visite';
import { VISITES } from '../../components/visite/visites';
import { ouvrirPageNouveautes } from '../nouveautes/AvecNouveautes';
import { AvisForm } from './AvisForm';
import { ImageProfilForm } from './ImageProfilForm';
import { ModelesRecusForm } from './ModelesRecusForm';
import { reglerPartout, reglerProfil } from './reglerProfil';
import { JourPaiementForm } from './JourPaiementForm';
import { LivreForm } from './LivreForm';
import { Text } from '../../components/ui/Text';
import { APP_VERSION } from '../../constants';
import { getDatabase } from '../../db/client';
import { messageErreur } from '../../domain/erreurs';
import { formatDateHeure, initiales } from '../../domain/format';
import { journalDesModifications } from '../../repositories/correctionsRepository';
import { useRessource } from '../../hooks/useRessource';
import { definirSignature, enregistrerProprietaire, getProprietaire, type Proprietaire, type TypeCompte } from '../../repositories/proprietaireRepository';
import { ecrireParametreNombre, lireSuivi } from '../../repositories/parametresRepository';
import { importerImage } from '../../services/images';
import { formatDelay } from '../../security/format';
import { definirNotificationsActives, notificationsActives } from '../../repositories/rappelsRepository';
import { demanderPermissionNotifications, envoyerNotificationTest, etatRappels, synchroniserNotifications } from '../../services/notifications';
import { authentifierBiometrie, biometrieActivee, biometrieDisponible, definirBiometrie } from '../../security/biometrie';
import { pinService } from '../../security/native';
import { PIN_FORMAT_MESSAGES, PIN_MAX_LENGTH, PIN_MIN_LENGTH, validateNewPin } from '../../security/pin';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';

const lireMiseAJour = () => nouvelleVersion();
const lireEtatRappels = () => synchroniserNotifications().then(etatRappels);
const lireBiometrie = async () => ({ disponible: await biometrieDisponible(), activee: await biometrieActivee() });

export function PlusScreen({ onVerrouiller, onRetour }: { onVerrouiller: () => void; onRetour: () => void }) {
  const { donnees: proprietaire, rafraichir } = useRessource(getProprietaire, null);
  const [profil, setProfil] = useState(false);
  const [pin, setPin] = useState(false);
  const [signature, setSignature] = useState(false);
  const [image, setImage] = useState<'logo' | 'cachet' | null>(null);
  const [modeles, setModeles] = useState(false);
  const [avis, setAvis] = useState(false);
  const [journal, setJournal] = useState(false);
  const [livre, setLivre] = useState(false);
  const [jourPaiement, setJourPaiement] = useState(false);
  const suivi = useRessource(lireSuivi, { electricite: true, eau: true });
  const [maisons, setMaisons] = useState(false);
  const { active: maisonActive } = useMaisons();
  const navigation = useNavigation<{ navigate: (ecran: string, params?: object) => void }>();
  const notifs = useRessource(notificationsActives, true);
  const rappels = useRessource(lireEtatRappels, null);
  const biometrie = useRessource(lireBiometrie, { disponible: false, activee: false });

  const basculerBiometrie = async (activee: boolean) => {
    // L'activation est confirmée par l'empreinte elle-même : on vérifie qu'elle fonctionne.
    if (activee && !(await authentifierBiometrie())) return;
    await definirBiometrie(activee);
    biometrie.rafraichir();
  };

  const testerNotification = async () => {
    try {
      const r = await envoyerNotificationTest();
      informer(
        r === 'programmee' ? tr`Notification envoyée dans 10 secondes` : tr`Notifications refusées`,
        r === 'programmee'
          ? tr`Vous pouvez quitter l’application : la notification doit s’afficher en haut de l’écran.`
          : tr`Autorisez les notifications d’Onílé dans les réglages Android (Applications → Onílé → Notifications).`
      );
    } catch (error) {
      informer(tr`Test impossible`, messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`));
    }
  };
  const maj = useRessource(lireMiseAJour, null);

  const basculerSuivi = async (cle: 'suivi_electricite' | 'suivi_eau', actif: boolean) => {
    try {
      await reglerPartout((db) => ecrireParametreNombre(db, cle, actif ? 1 : 0));
      suivi.rafraichir();
      void synchroniserNotifications();
    } catch (error) {
      informer(tr`Action impossible`, messageErreur(error));
    }
  };

  const basculerNotifications = async (actives: boolean) => {
    try {
      if (actives && !(await demanderPermissionNotifications())) {
        informer(
          tr`Autorisation refusée`,
          tr`Autorisez les notifications d’Onílé dans les réglages Android pour recevoir les rappels de loyers et les alertes d’électricité.`
        );
        return;
      }
      await definirNotificationsActives(await getDatabase(), actives);
      notifs.rafraichir();
      await synchroniserNotifications();
    } catch (error) {
      informer(tr`Action impossible`, messageErreur(error));
    }
  };

  const reinitialiserVisite = useReinitialiserVisite();
  const { attacher: attacherDefilement, onScroll: suivreDefilement, defiler } = useDefilementVisite();
  useVisite('parametres', VISITES.parametres, { defiler });
  const revoirVisite = async () => {
    await reinitialiserVisite();
    informer(tr`Visite guidée relancée`, tr`Les explications réapparaîtront sur chaque écran, à commencer par l’accueil.`);
    onRetour();
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <BoutonRetour onPress={onRetour} />
      <EnTete titre={tr`Paramètres`} />
      <ScrollView
        ref={attacherDefilement}
        onScroll={suivreDefilement}
        scrollEventThrottle={32}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40, gap: 20 }}
      >
        <Pressable
          onPress={() => setProfil(true)}
          accessibilityRole="button"
          className="bg-white rounded-2xl p-4 flex-row items-center active:bg-background"
        >
          <View className="w-14 h-14 rounded-full bg-primary items-center justify-center">
            <Text className="text-white text-lg font-bold">{proprietaire ? initiales(proprietaire.nom) : '—'}</Text>
          </View>
          <View className="flex-1 ml-3">
            <Text className="text-lg font-semibold text-ink">{proprietaire?.nom ?? tr`Propriétaire`}</Text>
            <Text className="text-muted">{proprietaire?.telephone ?? tr`Téléphone non renseigné`}</Text>
            <Text className="text-primary text-sm font-medium mt-0.5">{tr`Modifier le profil`}</Text>
          </View>
          <ChevronRight size={18} color={colors.muted} />
        </Pressable>

        {maj.donnees ? <BandeauMiseAJour version={maj.donnees} /> : null}

        <Cible id="parametres.maisons">
        <Groupe titre={tr`Maisons`}>
          <Cible id="parametres.adresse">
          <Ligne icone={<Home size={18} color={colors.primary} />} libelle={tr`Mes maisons`} detail={maisonActive?.nom} onPress={() => setMaisons(true)} dernier />
          </Cible>
        </Groupe>
        </Cible>

        <Cible id="parametres.documents">
        <Groupe titre={tr`Documents`}>
          <Ligne
            icone={<PenLine size={18} color={colors.primary} />}
            libelle={tr`Ma signature`}
            detail={proprietaire?.signature ? tr`Enregistrée` : tr`À ajouter`}
            onPress={() => setSignature(true)}
          />
          <Ligne
            icone={<ImageIcon size={18} color={colors.primary} />}
            libelle={tr`Logo ou photo`}
            detail={proprietaire?.logo_uri ? tr`Enregistré` : tr`À ajouter`}
            onPress={() => setImage('logo')}
          />
          <Cible id="parametres.cachet">
          <Ligne
            icone={<Stamp size={18} color={colors.primary} />}
            libelle={tr`Cachet`}
            detail={proprietaire?.cachet ? tr`Enregistré` : tr`À ajouter`}
            onPress={() => setImage('cachet')}
          />
          </Cible>
          <Cible id="parametres.recus">
          <Ligne
            icone={<Receipt size={18} color={colors.primary} />}
            libelle={tr`Modèles de reçu`}
            detail={tr`Choisir`}
            onPress={() => setModeles(true)}
          />
          </Cible>
          <Ligne
            icone={<FileText size={18} color={colors.primary} />}
            libelle={tr`Modèles de contrat`}
            detail={tr`Choisir`}
            onPress={() => navigation.navigate('ModeleContrat')}
          />
          <Ligne
            icone={<BookOpen size={18} color={colors.primary} />}
            libelle={tr`Livre de tenue de la maison`}
            detail={tr`PDF ou Excel`}
            onPress={() => setLivre(true)}
            dernier
          />
        </Groupe>
        </Cible>

        <Cible id="parametres.gestion">
        <Groupe titre={tr`Gestion`}>
          <Ligne icone={<CalendarClock size={18} color={colors.primary} />} libelle={tr`Jour de paiement des loyers`} onPress={() => setJourPaiement(true)} />
          <LigneInterrupteur
            icone={<Zap size={18} color={colors.primary} />}
            libelle={tr`Vendre l’électricité`}
            detail={tr`À couper si chaque locataire a son propre compteur`}
            valeur={suivi.donnees.electricite}
            onChange={(v) => basculerSuivi('suivi_electricite', v)}
          />
          <LigneInterrupteur
            icone={<Droplet size={18} color={colors.primary} />}
            libelle={tr`Vendre l’eau au compteur`}
            detail={tr`À couper si chaque locataire a son propre compteur`}
            valeur={suivi.donnees.eau}
            onChange={(v) => basculerSuivi('suivi_eau', v)}
          />
          {suivi.donnees.electricite || suivi.donnees.eau ? (
            <Ligne icone={<Zap size={18} color={colors.primary} />} libelle={tr`Compteurs et ventes`} onPress={() => navigation.navigate('Electricite')} />
          ) : null}
          <Ligne
            icone={<Database size={18} color={colors.primary} />}
            libelle={tr`Sauvegarde et restauration`}
            onPress={() => navigation.navigate('Sauvegarde')}
          />
          <Ligne
            icone={<Cloud size={18} color={colors.primary} />}
            libelle={tr`Synchronisation (compte)`}
            onPress={() => navigation.navigate('Synchronisation')}
            dernier
          />
        </Groupe>
        </Cible>

        <Cible id="parametres.aide">
          <Groupe titre={tr`Aide`}>
            <Ligne
              icone={<MessageSquareHeart size={18} color={colors.primary} />}
              libelle={tr`Avis et suggestions`}
              detail={tr`Écrivez-nous`}
              onPress={() => setAvis(true)}
            />
            <Cible id="parametres.nouveautes">
            <Ligne
              icone={<Megaphone size={18} color={colors.primary} />}
              libelle={tr`Nouveautés`}
              detail={tr`Version ${APP_VERSION}`}
              onPress={() => void ouvrirPageNouveautes()}
            />
            </Cible>
            <Ligne
              icone={<Compass size={18} color={colors.primary} />}
              libelle={tr`Revoir la visite guidée`}
              detail={tr`Toutes les explications`}
              onPress={revoirVisite}
              dernier
            />
          </Groupe>
        </Cible>

        <Groupe titre={tr`Rappels`}>
          <View className="flex-row items-center px-4 py-4">
            <View className="w-9 h-9 rounded-xl bg-primary/10 items-center justify-center mr-3">
              <Bell size={18} color={colors.primary} />
            </View>
            <View className="flex-1">
              <Text className="text-base text-ink">{tr`Notifications`}</Text>
              <Text className="text-muted text-xs">{suivi.donnees.electricite ? tr`Loyers (J-3, jour J, J+3), fins de contrat, électricité, sauvegarde` : tr`Loyers (J-3, jour J, J+3), fins de contrat, sauvegarde`}</Text>
            </View>
            <Switch
              value={notifs.donnees}
              onValueChange={basculerNotifications}
              trackColor={{ true: colors.secondary, false: colors.border }}
              thumbColor={colors.white}
              accessibilityLabel={tr`Activer les notifications`}
            />
          </View>
          <View className="px-4 pb-3 -mt-1">
            <Text className="text-muted text-xs">
              {!rappels.donnees
                ? ' '
                : !rappels.donnees.autorisees
                  ? tr`Notifications non autorisées sur ce téléphone.`
                  : rappels.donnees.programmes === 0
                    ? tr`Aucun rappel programmé pour le moment.`
                    : tr`${rappels.donnees.programmes} rappel(s) programmé(s)${
                        rappels.donnees.prochain
                          ? tr` · prochain le ${rappels.donnees.prochain.date.toLocaleDateString(langueCourante() === 'en' ? 'en-GB' : 'fr-FR')} à ${rappels.donnees.prochain.date
                              .toLocaleTimeString(langueCourante() === 'en' ? 'en-GB' : 'fr-FR', { hour: '2-digit', minute: '2-digit' })} : ${rappels.donnees.prochain.titre}`
                          : ''
                      }`}
            </Text>
          </View>
          <Ligne
            icone={<BellRing size={18} color={colors.primary} />}
            libelle={tr`Tester une notification`}
            detail={tr`dans 10 s`}
            onPress={testerNotification}
            dernier
          />
        </Groupe>

        <Groupe titre={tr`Langue`}>
          <View className="px-4 py-4">
            <Choix
              libelle={tr`Langue de l’application`}
              options={LANGUES}
              valeur={langueCourante()}
              onChange={(langue) => void changerLangue(langue)}
            />
            <Text className="text-xs text-muted mt-2">
              {tr`L’application redémarre. Les documents d’un locataire suivent la langue choisie sur sa fiche.`}
            </Text>
          </View>
        </Groupe>

        <Groupe titre={tr`Sécurité`}>
          <View className="flex-row items-center px-4 py-4 border-b border-border">
            <View className="w-9 h-9 rounded-xl bg-primary/10 items-center justify-center mr-3">
              <Fingerprint size={18} color={colors.primary} />
            </View>
            <View className="flex-1">
              <Text className="text-base text-ink">{tr`Empreinte ou visage`}</Text>
              <Text className="text-muted text-xs">
                {biometrie.donnees.disponible
                  ? tr`Ouvrir Onílé avec ce qui est enregistré sur le téléphone`
                  : tr`Aucune empreinte ni visage enregistrés sur ce téléphone`}
              </Text>
            </View>
            <Switch
              value={biometrie.donnees.activee}
              onValueChange={basculerBiometrie}
              disabled={!biometrie.donnees.disponible}
              trackColor={{ true: colors.secondary, false: colors.border }}
              thumbColor={colors.white}
              accessibilityLabel={tr`Déverrouiller avec l’empreinte ou le visage`}
            />
          </View>
          <Ligne icone={<Shield size={18} color={colors.primary} />} libelle={tr`Modifier le code PIN`} onPress={() => setPin(true)} />
          <Ligne icone={<History size={18} color={colors.primary} />} libelle={tr`Journal des modifications`} onPress={() => setJournal(true)} />
          <Ligne icone={<Lock size={18} color={colors.primary} />} libelle={tr`Verrouiller maintenant`} onPress={onVerrouiller} dernier />
        </Groupe>

        <Text className="text-center text-xs text-muted">{tr`Onílé v${APP_VERSION} · données stockées et chiffrées sur ce téléphone`}</Text>
      </ScrollView>

      <Feuille ouverte={profil} onFermer={() => setProfil(false)} titre={tr`Mon profil`}>
        <FormProfil
          proprietaire={proprietaire}
          onEnregistre={() => {
            setProfil(false);
            rafraichir();
          }}
        />
      </Feuille>
      <Feuille ouverte={signature} onFermer={() => setSignature(false)} titre={tr`Ma signature`}>
        <FormSignature
          actuelle={proprietaire?.signature ?? null}
          nom={proprietaire?.nom ?? ''}
          onModifiee={() => {
            setSignature(false);
            rafraichir();
          }}
        />
      </Feuille>
      <Feuille ouverte={image !== null} onFermer={() => setImage(null)} titre={image === 'cachet' ? tr`Cachet` : tr`Logo ou photo`}>
        {image ? (
          <ImageProfilForm
            laquelle={image}
            nom={proprietaire?.nom ?? ''}
            actuelle={(image === 'logo' ? proprietaire?.logo_uri : proprietaire?.cachet) ?? null}
            onModifiee={() => {
              setImage(null);
              rafraichir();
            }}
          />
        ) : null}
      </Feuille>
      <Feuille ouverte={modeles} onFermer={() => setModeles(false)} titre={tr`Modèles de reçu`}>
        <ModelesRecusForm
          recu={proprietaire?.modele_recu ?? 'onile'}
          electricite={proprietaire?.modele_electricite ?? 'simple'}
          onEnregistre={() => {
            setModeles(false);
            rafraichir();
          }}
        />
      </Feuille>
      <Feuille ouverte={maisons} onFermer={() => setMaisons(false)} titre={tr`Mes maisons`}>
        <ListeMaisons onChange={() => setMaisons(false)} />
      </Feuille>
      <Feuille ouverte={avis} onFermer={() => setAvis(false)} titre={tr`Avis et suggestions`}>
        <AvisForm nom={proprietaire?.nom} telephone={proprietaire?.telephone} onEnvoye={() => setAvis(false)} />
      </Feuille>
      <Feuille ouverte={jourPaiement} onFermer={() => setJourPaiement(false)} titre={tr`Jour de paiement`}>
        <JourPaiementForm
          onOuvrirLocataire={(id) => {
            setJourPaiement(false);
            navigation.navigate('Main', { screen: 'Tenants', params: { ouvrir: id } });
          }}
        />
      </Feuille>
      <Feuille ouverte={livre} onFermer={() => setLivre(false)} titre={tr`Livre de tenue`}>
        <LivreForm />
      </Feuille>
      <Feuille ouverte={journal} onFermer={() => setJournal(false)} titre={tr`Journal des modifications`}>
        <Journal />
      </Feuille>
      <Feuille ouverte={pin} onFermer={() => setPin(false)} titre={tr`Changer le code PIN`}>
        <FormPin onTermine={() => setPin(false)} />
      </Feuille>
    </SafeAreaView>
  );
}

function Groupe({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <View>
      <Text className="text-base font-bold text-ink tracking-[-0.2px] mb-2 px-1">{titre}</Text>
      <View className="bg-white rounded-2xl overflow-hidden">{children}</View>
    </View>
  );
}

function Ligne({
  icone,
  libelle,
  detail,
  onPress,
  dernier,
}: {
  icone: ReactNode;
  libelle: string;
  detail?: string;
  onPress: () => void;
  dernier?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className={`flex-row items-center px-4 py-4 active:bg-background ${dernier ? '' : 'border-b border-border'}`}
    >
      <View className="w-9 h-9 rounded-xl bg-primary/10 items-center justify-center mr-3">{icone}</View>
      {/* Le détail passe sous le libellé quand les deux ne tiennent pas (grande police). */}
      <View className="flex-1 flex-row flex-wrap items-center justify-between gap-x-3 mr-2">
        <Text className="text-base text-ink">{libelle}</Text>
        {detail ? <Text className="text-muted text-sm">{detail}</Text> : null}
      </View>
      <ChevronRight size={18} color={colors.muted} />
    </Pressable>
  );
}

function LigneInterrupteur({
  icone,
  libelle,
  detail,
  valeur,
  onChange,
}: {
  icone: ReactNode;
  libelle: string;
  detail: string;
  valeur: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View className="flex-row items-center px-4 py-4 border-b border-border">
      <View className="w-9 h-9 rounded-xl bg-primary/10 items-center justify-center mr-3">{icone}</View>
      <View className="flex-1 mr-2">
        <Text className="text-base text-ink">{libelle}</Text>
        <Text className="text-muted text-xs">{detail}</Text>
      </View>
      <Switch
        value={valeur}
        onValueChange={onChange}
        trackColor={{ true: colors.secondary, false: colors.border }}
        thumbColor={colors.white}
        accessibilityLabel={libelle}
      />
    </View>
  );
}

function FormProfil({ proprietaire, onEnregistre }: { proprietaire: Proprietaire | null; onEnregistre: () => void }) {
  const [type, setType] = useState<TypeCompte>(proprietaire?.type_compte ?? 'proprietaire');
  const [nom, setNom] = useState(proprietaire?.nom ?? '');
  const [autresTelephones, setAutresTelephones] = useState(proprietaire?.autres_telephones ?? '');
  const [rccm, setRccm] = useState(proprietaire?.rccm ?? '');
  const [ifu, setIfu] = useState(proprietaire?.ifu ?? '');
  const agence = type === 'agence';
  const [telephone, setTelephone] = useState(proprietaire?.telephone ?? '');
  const [adresse, setAdresse] = useState(proprietaire?.adresse ?? '');
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);

  const enregistrer = async () => {
    setEnCours(true);
    setErreur('');
    try {
      await reglerProfil(async (db) => {
        const ancien = await getProprietaire(db);
        // Une autre maison peut avoir sa propre adresse : on ne remplace que l'adresse commune.
        const adressePropre = ancien && ancien.adresse !== (proprietaire?.adresse ?? null);
        await enregistrerProprietaire(db, {
          nom,
          telephone,
          adresse: adressePropre ? ancien.adresse : adresse,
          type_compte: type,
          rccm,
          ifu,
          autres_telephones: autresTelephones,
        });
      });
      onEnregistre();
    } catch (error) {
      setErreur(messageErreur(error, tr`Enregistrement impossible.`));
      setEnCours(false);
    }
  };

  return (
    <>
      <Text className="text-muted">{tr`Ces informations apparaissent sur vos factures et reçus.`}</Text>
      <Choix
        libelle={tr`Vous êtes`}
        options={[
          { valeur: 'proprietaire', libelle: tr`Propriétaire` },
          { valeur: 'agence', libelle: tr`Agence immobilière` },
        ]}
        valeur={type}
        onChange={setType}
      />
      <Champ libelle={agence ? tr`Nom de l’agence` : tr`Nom et prénom(s)`} obligatoire value={nom} onChangeText={setNom} />
      <Champ libelle={tr`Téléphone`} value={telephone} onChangeText={setTelephone} keyboardType="phone-pad" />
      {agence ? (
        <Champ
          libelle={tr`Autres téléphones`}
          aide={tr`Séparez les numéros par une barre oblique : ils sont imprimés tels quels.`}
          value={autresTelephones}
          onChangeText={setAutresTelephones}
        />
      ) : null}
      <Champ libelle={tr`Adresse`} value={adresse} onChangeText={setAdresse} />
      {agence ? (
        <>
          <Champ libelle={tr`RCCM`} value={rccm} onChangeText={setRccm} autoCapitalize="characters" />
          <Champ libelle={tr`Numéro IFU`} value={ifu} onChangeText={setIfu} keyboardType="number-pad" />
        </>
      ) : null}
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      <Bouton titre={tr`Enregistrer`} onPress={enregistrer} chargement={enCours} />
    </>
  );
}

function FormPin({ onTermine }: { onTermine: () => void }) {
  const [actuel, setActuel] = useState('');
  const [nouveau, setNouveau] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);

  const valider = async () => {
    const format = validateNewPin(nouveau);
    if (format) return setErreur(PIN_FORMAT_MESSAGES[format]);
    if (nouveau !== confirmation) return setErreur(tr`La confirmation ne correspond pas au nouveau code.`);
    if (nouveau === actuel) return setErreur(tr`Le nouveau code doit être différent de l’actuel.`);
    setEnCours(true);
    setErreur('');
    try {
      const r = await pinService.changePin(actuel, nouveau);
      if (r.status === 'ok') {
        informer(tr`Code PIN modifié`, tr`Utilisez désormais votre nouveau code.`);
        onTermine();
      } else if (r.status === 'locked') {
        setErreur(tr`Trop d’essais. Réessayez dans ${formatDelay(r.lockedUntil)}.`);
      } else if (r.status === 'wrong') {
        setErreur(
          r.lockedUntil
            ? tr`Code actuel incorrect. Saisie bloquée ${formatDelay(r.lockedUntil)}.`
            : tr`Code actuel incorrect (${r.remainingBeforeLock} essai(s) avant blocage).`
        );
      } else {
        setErreur(tr`Aucun code PIN enregistré.`);
      }
    } finally {
      setEnCours(false);
    }
  };

  const chiffres = (v: string) => v.replace(/\D/g, '');
  return (
    <>
      <Text className="text-muted">
        {tr`${PIN_MIN_LENGTH} à ${PIN_MAX_LENGTH} chiffres, sans suite évidente (1234, 0000…).`}
      </Text>
      <ChampMotDePasse libelle={tr`Code actuel`} value={actuel} onChangeText={(v) => setActuel(chiffres(v))} keyboardType="number-pad" maxLength={PIN_MAX_LENGTH} />
      <ChampMotDePasse libelle={tr`Nouveau code`} value={nouveau} onChangeText={(v) => setNouveau(chiffres(v))} keyboardType="number-pad" maxLength={PIN_MAX_LENGTH} />
      <ChampMotDePasse
        libelle={tr`Confirmer le nouveau code`}
        value={confirmation}
        onChangeText={(v) => setConfirmation(chiffres(v))}
        keyboardType="number-pad"
        maxLength={PIN_MAX_LENGTH}
      />
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      <Bouton titre={tr`Valider`} onPress={valider} chargement={enCours} />
    </>
  );
}

/** Signature du bailleur : importée (photo d'une signature sur papier blanc) ou dessinée sur place. */
function FormSignature({ actuelle, nom, onModifiee }: { actuelle: string | null; nom: string; onModifiee: () => void }) {
  const [dessin, setDessin] = useState(false);
  const [enCours, setEnCours] = useState(false);

  const enregistrer = async (image: string | null) => {
    setEnCours(true);
    try {
      await reglerProfil((db) => definirSignature(db, image));
      onModifiee();
    } catch (error) {
      informer(tr`Enregistrement impossible`, messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`));
      setEnCours(false);
    }
  };

  const importer = async () => {
    try {
      const image = await importerImage({ largeur: 700, format: 'png' });
      if (image) await enregistrer(image);
    } catch (error) {
      informer(tr`Import impossible`, messageErreur(error, error instanceof Error ? error.message : tr`Erreur inconnue.`));
    }
  };

  if (dessin) return <PadSignature nom={nom} onValider={enregistrer} chargement={enCours} />;

  return (
    <>
      <Text className="text-muted">
        {tr`Elle est apposée sur vos contrats de bail, reçus et factures. Pour un contrat, vous pouvez aussi signer sur place au moment de la signature.`}
      </Text>
      {actuelle ? (
        <View className="bg-white rounded-2xl p-4">
          <ApercuSignature image={actuelle} />
        </View>
      ) : (
        <View className="bg-white rounded-2xl border border-dashed border-border p-6 items-center">
          <Text className="text-muted">{tr`Aucune signature enregistrée`}</Text>
        </View>
      )}
      <Bouton titre={tr`Dessiner ma signature`} onPress={() => setDessin(true)} />
      <Bouton titre={tr`Importer une image`} variante="secondaire" onPress={importer} chargement={enCours} />
      <Text className="text-muted text-xs">{tr`Image conseillée : signature à l’encre noire sur fond blanc ou transparent (PNG).`}</Text>
      {actuelle ? <Bouton titre={tr`Retirer la signature`} variante="danger" onPress={() => enregistrer(null)} /> : null}
    </>
  );
}

const lireJournal = (db: Parameters<typeof journalDesModifications>[0]) => journalDesModifications(db);

/** Corrections et suppressions faites avec le code PIN : date, heure, action et motif. */
function Journal() {
  const { donnees, chargement } = useRessource(lireJournal, []);
  if (chargement && !donnees.length) return <Text className="text-muted">{tr`Chargement…`}</Text>;
  if (!donnees.length) return <Text className="text-muted">{tr`Aucune correction ni suppression pour le moment.`}</Text>;
  return (
    <>
      {donnees.map((j) => {
        let nom = '';
        try {
          const d = JSON.parse(j.details ?? '{}') as { nom?: string; apres?: { fiche?: { nom_complet?: string } } };
          nom = d.nom ?? d.apres?.fiche?.nom_complet ?? '';
        } catch {
          nom = '';
        }
        return (
          <View key={j.id} className="py-2.5 border-b border-border">
            <Text className="text-ink font-semibold">
              {j.action === 'suppression' ? tr`Suppression` : tr`Correction`}
              {nom ? ` · ${nom}` : ''}
            </Text>
            <Text className="text-muted text-xs">{formatDateHeure(j.quand)}</Text>
            <Text className="text-ink text-sm mt-0.5">{tr`Motif : ${j.motif}`}</Text>
          </View>
        );
      })}
    </>
  );
}

/** Nouvelle version : téléchargée dans l'application (progression), puis fenêtre « Installer » d'Android. */
function BandeauMiseAJour({ version }: { version: VersionPubliee }) {
  const [part, setPart] = useState<number | null>(null);
  const [termine, setTermine] = useState(false);

  const lancer = async () => {
    if (part !== null) return;
    setPart(0);
    setTermine(false);
    try {
      await telechargerEtInstaller(version, setPart);
      setTermine(true);
    } catch {
      // Dernier recours : le navigateur télécharge le fichier.
      informer(tr`Téléchargement dans l’application impossible`, tr`Le navigateur va s’ouvrir pour télécharger la nouvelle version.`);
      void Linking.openURL(version.lien);
    } finally {
      setPart(null);
    }
  };

  const enCours = part !== null;
  return (
    <Pressable onPress={lancer} accessibilityRole="button" className="bg-accent rounded-2xl p-4 active:opacity-80">
      <View className="flex-row items-center">
        <Download size={20} color={colors.ink} />
        <View className="flex-1 ml-3">
          <Text className="font-bold text-ink">
            {enCours ? tr`Téléchargement de la version ${version.version}… ${Math.round(part * 100)} %` : tr`Nouvelle version ${version.version} disponible`}
          </Text>
          <Text className="text-ink/80 text-sm">
            {enCours
              ? tr`Ne quittez pas cet écran : l’installation s’ouvrira à la fin.`
              : termine
                ? tr`Touchez « Installer » dans la fenêtre d’Android. Vos données sont conservées. Touchez ici pour relancer.`
                : (version.notes ?? tr`Touchez pour la télécharger et l’installer par-dessus.`)}
          </Text>
        </View>
      </View>
      {enCours ? (
        <View className="h-2 rounded-full bg-white/50 mt-3 overflow-hidden">
          <View className="h-full rounded-full bg-primary" style={{ width: `${Math.round(part * 100)}%` }} />
        </View>
      ) : null}
    </Pressable>
  );
}
