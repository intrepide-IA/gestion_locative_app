import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import {
  AlertCircle,
  Bell,
  ChevronRight,
  CloudUpload,
  Database,
  House,
  KeyRound,
  Receipt,
  Settings,
  UserPlus,
  Users,
  Wallet,
  Zap,
} from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import { Cible, useDefilementVisite, useVisite } from '../../components/visite/Visite';
import { VISITES } from '../../components/visite/visites';

import { LogoSymbole } from '../../components/brand/Logo';
import { BoutonMaison } from '../../components/maisons/Maisons';
import { Bouton, Carte, EtatErreur } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import type { SqlDatabase } from '../../db/types';
import { messageErreur } from '../../domain/erreurs';
import { aujourdhui, formatFCFA, formatMois, initiales } from '../../domain/format';
import type { Alerte } from '../../domain/rappels';
import { useRessource } from '../../hooks/useRessource';
import { useSuivi } from '../../hooks/useSuivi';
import { listerLogements } from '../../repositories/logementRepository';
import { listerLocataires } from '../../repositories/locataireRepository';
import { genererEcheances, syntheseDuMois, type SyntheseMois } from '../../repositories/loyerRepository';
import { getProprietaire } from '../../repositories/proprietaireRepository';
import { destinationAlerte } from '../../components/navigation/ouvrirAlerte';
import { lireNotificationsLues, listerAlertes, marquerNotifications, signatureAlerte } from '../../repositories/rappelsRepository';
import { synchroniserNotifications } from '../../services/notifications';
import { invitationCompte, reporterInvitationCompte } from '../../services/synchronisation';
import { colors } from '../../theme/colors';
import { EntreeLocataireForm } from '../locataires/EntreeLocataireForm';
import { LogementForm } from '../logements/LogementForm';
import { getDatabase } from '../../db/client';
import { tr } from '../../i18n';
import { Rangee, useGrandePolice } from '../../components/ui/Rangee';

interface Synthese {
  prenom: string;
  logements: number;
  occupes: number;
  locatairesActifs: number;
  loyers: SyntheseMois;
  periode: { annee: number; mois: number };
  alertes: Alerte[];
  /** Alertes à traiter pas encore lues (pastille de la cloche). */
  aTraiter: number;
}

const lireSynthese = async (db: SqlDatabase): Promise<Synthese> => {
  const jour = aujourdhui();
  await genererEcheances(db, jour);
  void synchroniserNotifications();
  const periode = { annee: Number(jour.slice(0, 4)), mois: Number(jour.slice(5, 7)) };
  const [proprietaire, logements, locataires, loyers, alertes, lues] = await Promise.all([
    getProprietaire(db),
    listerLogements(db),
    listerLocataires(db),
    syntheseDuMois(db, periode.annee, periode.mois, jour),
    listerAlertes(db, jour),
    lireNotificationsLues(db),
  ]);
  return {
    prenom: proprietaire?.nom.split(/\s+/)[0] ?? '',
    logements: logements.length,
    occupes: logements.filter((l) => l.contrat_id !== null).length,
    locatairesActifs: locataires.filter((l) => l.contrat_statut === 'actif').length,
    loyers,
    periode,
    alertes,
    aTraiter: alertes.filter((a) => a.gravite !== 'info' && !lues.has(signatureAlerte(a))).length,
  };
};

const VIDE: Synthese = {
  prenom: '',
  logements: 0,
  occupes: 0,
  locatairesActifs: 0,
  loyers: { attendu: 0, regle: 0, reste: 0, encaisse: 0, enRetard: 0 },
  periode: { annee: 2026, mois: 1 },
  alertes: [],
  aTraiter: 0,
};

type Nav = { navigate: (ecran: string, params?: object) => void };

function salutation(): string {
  const h = new Date().getHours();
  return h < 18 ? tr`Bonjour` : tr`Bonsoir`;
}

/** Avec Internet et sans compte : propose de mettre les données à l'abri. L'application reste utilisable sans. */
function InvitationCompte({ onOuvrir }: { onOuvrir: () => void }) {
  const { donnees: visible, rafraichir } = useRessource(invitationCompte, false);
  if (!visible) return null;
  return (
    <Carte className="gap-3">
      <View className="flex-row items-center gap-2">
        <CloudUpload size={20} color={colors.primary} />
        <Text className="text-ink font-semibold flex-1">{tr`Mettez vos données à l’abri`}</Text>
      </View>
      <Text className="text-muted">
        {tr`Vos informations sont seulement sur ce téléphone. Avec un compte, vous les retrouvez si vous le perdez ou le changez.`}
      </Text>
      <Bouton titre={tr`Se connecter ou créer un compte`} onPress={onOuvrir} />
      <Bouton titre={tr`Plus tard`} variante="discret" onPress={() => void reporterInvitationCompte().then(rafraichir)} />
    </Carte>
  );
}

export function AccueilScreen() {
  const suivi = useSuivi();
  const { donnees: s, erreur, rafraichir } = useRessource(lireSynthese, VIDE);
  const [nouveauLogement, setNouveauLogement] = useState(false);
  const [nouveauLocataire, setNouveauLocataire] = useState(false);
  const navigation = useNavigation<Nav>();
  const ouvrirAlerte = async (a: Alerte) => {
    await marquerNotifications(await getDatabase(), [signatureAlerte(a)], true, s.alertes.map(signatureAlerte));
    navigation.navigate(...destinationAlerte(a));
    rafraichir();
  };
  const { attacher: attacherDefilement, onScroll: suivreDefilement, defiler } = useDefilementVisite();
  useVisite('accueil', VISITES.accueil, { defiler });

  const taux = s.logements ? Math.round((s.occupes / s.logements) * 100) : 0;
  const part = s.loyers.attendu ? Math.min(1, s.loyers.regle / s.loyers.attendu) : 0;
  const aTraiter = s.aTraiter;

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <ScrollView
        ref={attacherDefilement}
        onScroll={suivreDefilement}
        scrollEventThrottle={32}
        contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 16 }}
      >
        <View className="flex-row items-center">
          <LogoSymbole taille={40} />
          <View className="flex-1 ml-3">
            <Text className="text-[22px] font-bold text-ink tracking-[-0.4px]" numberOfLines={2}>
              {salutation()}
              {s.prenom ? `, ${s.prenom}` : ''}
            </Text>
            <Cible id="accueil.maison" style={{ alignSelf: 'flex-start' }}>
              <BoutonMaison />
            </Cible>
          </View>
          <Cible id="accueil.notifications">
            <BoutonRond
              libelle={aTraiter ? tr`Notifications, ${aTraiter} à traiter` : tr`Notifications`}
              onPress={() => navigation.navigate('Notifications')}
              pastille={aTraiter}
            >
              <Bell size={20} color={colors.ink} />
            </BoutonRond>
          </Cible>
          <Cible id="accueil.parametres">
            <BoutonRond libelle={tr`Paramètres`} onPress={() => navigation.navigate('Parametres')}>
              <Settings size={20} color={colors.ink} />
            </BoutonRond>
          </Cible>
        </View>

        {erreur ? <EtatErreur message={messageErreur(erreur, erreur.message)} onReessayer={rafraichir} /> : null}

        <Cible id="accueil.loyers">
        <Pressable onPress={() => navigation.navigate('Invoices')} accessibilityRole="button" className="bg-primary rounded-3xl p-5 overflow-hidden active:scale-[0.98]">
          <Text className="text-white/80">{tr`Loyers de ${formatMois(s.periode.mois, s.periode.annee)}`}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} className="text-white text-[36px] leading-[42px] font-bold mt-1 tracking-[-0.4px]">{formatFCFA(s.loyers.regle)}</Text>
          <Text className="text-white/80">{tr`encaissés sur ${formatFCFA(s.loyers.attendu)} attendus`}</Text>
          <BarreProgression part={part} />
          <View className="flex-row flex-wrap justify-between gap-x-3 mt-3">
            <Text className="text-white/90">{tr`Reste à percevoir`}</Text>
            <Text className="text-accent font-bold">{formatFCFA(s.loyers.reste)}</Text>
          </View>
          {s.loyers.enRetard ? (
            <View className="flex-row items-center mt-3 bg-white/10 rounded-xl px-3 py-2">
              <AlertCircle size={16} color={colors.accent} />
              <Text className="text-white ml-2 font-medium flex-1">{tr`${s.loyers.enRetard} échéance(s) en retard`}</Text>
              <ChevronRight size={16} color={colors.white} />
            </View>
          ) : null}
        </Pressable>
        </Cible>

        <Rangee>
          <Chiffre
            icone={<House size={18} color={colors.primary} />}
            libelle={tr`Occupation · ${s.occupes}/${s.logements}`}
            valeur={`${taux} %`}
            onPress={() => navigation.navigate('Properties')}
          />
          <Chiffre
            icone={<Users size={18} color={colors.primary} />}
            libelle={tr`Locataires actifs`}
            valeur={String(s.locatairesActifs)}
            onPress={() => navigation.navigate('Tenants')}
          />
        </Rangee>

        <InvitationCompte onOuvrir={() => navigation.navigate('Synchronisation')} />

        <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-1">{tr`Actions rapides`}</Text>
        <Cible id="accueil.actions">
        <View className="flex-row flex-wrap bg-white rounded-2xl py-2">
          <Raccourci icone={<Wallet size={22} color={colors.primary} />} libelle={tr`Encaisser un loyer`} onPress={() => navigation.navigate('Invoices')} />
          <Raccourci icone={<Receipt size={22} color={colors.primary} />} libelle={tr`Ajouter une dépense`} onPress={() => navigation.navigate('Finances')} />
          {suivi.electricite || suivi.eau ? (
            <Raccourci icone={<Zap size={22} color={colors.primary} />} libelle={suivi.electricite ? tr`Électricité` : tr`Eau`} onPress={() => navigation.navigate('Electricite')} />
          ) : null}
          <Raccourci icone={<KeyRound size={22} color={colors.primary} />} libelle={tr`Ajouter un logement`} onPress={() => setNouveauLogement(true)} />
          <Raccourci icone={<UserPlus size={22} color={colors.primary} />} libelle={tr`Nouveau locataire`} onPress={() => setNouveauLocataire(true)} />
          <Raccourci icone={<Database size={22} color={colors.primary} />} libelle={tr`Sauvegarde`} onPress={() => navigation.navigate('Sauvegarde')} />
        </View>
        </Cible>

        <View className="flex-row flex-wrap items-center justify-between gap-x-3 mt-1">
          <Text className="text-base font-bold text-ink tracking-[-0.2px]">{tr`À traiter`}</Text>
          {s.alertes.length ? (
            <Pressable onPress={() => navigation.navigate('Notifications')} hitSlop={8} accessibilityRole="button">
              <Text className="text-primary font-medium text-sm">{tr`Tout voir (${s.alertes.length})`}</Text>
            </Pressable>
          ) : null}
        </View>
        {s.alertes.length === 0 ? (
          <Carte>
            <Text className="text-ink font-semibold">{tr`Tout est à jour`}</Text>
            <Text className="text-muted text-sm mt-0.5">{tr`Aucun retard ni alerte pour le moment.`}</Text>
          </Carte>
        ) : (
          <View className="bg-white rounded-2xl overflow-hidden">
            {s.alertes.slice(0, 3).map((a, i, liste) => (
              <LigneAlerte key={a.cle} alerte={a} dernier={i === liste.length - 1} onPress={() => void ouvrirAlerte(a)} />
            ))}
          </View>
        )}
      </ScrollView>

      <LogementForm
        ouverte={nouveauLogement}
        onFermer={() => setNouveauLogement(false)}
        onEnregistre={() => {
          setNouveauLogement(false);
          rafraichir();
        }}
      />
      <EntreeLocataireForm
        ouverte={nouveauLocataire}
        onFermer={() => setNouveauLocataire(false)}
        onEnregistre={() => {
          setNouveauLocataire(false);
          rafraichir();
        }}
      />
    </SafeAreaView>
  );
}

/** Barre de progression des loyers, qui se remplit en douceur. */
function BarreProgression({ part }: { part: number }) {
  const largeur = useSharedValue(0);
  useEffect(() => {
    largeur.set(withTiming(part, { duration: 900, easing: Easing.out(Easing.cubic) }));
  }, [part, largeur]);
  // Tout le style dans le style animé : sur Android, la partie fixe d'un tableau de styles peut être perdue.
  const style = useAnimatedStyle(() => ({ width: `${largeur.value * 100}%`, height: '100%', borderRadius: 999, backgroundColor: colors.accent }));
  return (
    <View className="h-2.5 rounded-full bg-white/20 mt-4 overflow-hidden">
      <Animated.View style={style} />
    </View>
  );
}

function BoutonRond({ children, libelle, onPress, pastille }: { children: ReactNode; libelle: string; onPress: () => void; pastille?: number }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={libelle}
      className="w-11 h-11 rounded-full bg-white items-center justify-center ml-2 active:bg-background"
    >
      {children}
      {pastille ? (
        <View
          className="absolute items-center justify-center rounded-full bg-danger border-2 border-background"
          style={{ top: -4, right: -4, minWidth: 20, height: 20, paddingHorizontal: 4 }}
        >
          <Text className="text-white text-[10px] font-bold">{pastille > 9 ? '9+' : pastille}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

function Chiffre({ icone, libelle, valeur, onPress }: { icone: ReactNode; libelle: string; valeur: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" className="flex-1 bg-white rounded-2xl p-4 active:scale-[0.98] active:opacity-80">
      <View className="w-9 h-9 rounded-xl bg-primary/10 items-center justify-center">{icone}</View>
      <Text className="text-ink font-bold text-[28px] leading-8 mt-3 tracking-[-0.6px]">{valeur}</Text>
      <Text className="text-muted text-sm" numberOfLines={2}>
        {libelle}
      </Text>
    </Pressable>
  );
}

const POINT_GRAVITE = { urgent: colors.danger, attention: colors.accent, info: null } as const;

function LigneAlerte({ alerte: a, dernier, onPress }: { alerte: Alerte; dernier: boolean; onPress: () => void }) {
  const point = POINT_GRAVITE[a.gravite];
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className={`flex-row items-center px-4 py-3 active:bg-background ${dernier ? '' : 'border-b border-border'}`}
    >
      <View className="w-9 h-9 rounded-full bg-background items-center justify-center">
        {a.qui ? <Text className="text-ink font-semibold text-sm">{initiales(a.qui)}</Text> : <Database size={16} color={colors.muted} />}
      </View>
      <View className="flex-1 ml-3">
        <Text className="font-semibold text-ink" numberOfLines={2}>
          {a.qui ?? a.titre}
        </Text>
        <Text className="text-muted text-sm" numberOfLines={2}>
          {a.qui ? a.titre : a.detail}
        </Text>
      </View>
      {point ? <View className="w-2 h-2 rounded-full mr-2" style={{ backgroundColor: point }} /> : null}
      <ChevronRight size={16} color={colors.muted} />
    </Pressable>
  );
}

function Raccourci({ icone, libelle, onPress }: { icone: ReactNode; libelle: string; onPress: () => void }) {
  const grande = useGrandePolice();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className="p-3 items-center active:scale-95 active:opacity-70"
      style={{ width: grande ? '50%' : '33.33%' }}
    >
      <View className="w-11 h-11 rounded-xl bg-primary/10 items-center justify-center">{icone}</View>
      <Text className="text-xs font-semibold text-ink mt-2 text-center" numberOfLines={2}>
        {libelle}
      </Text>
    </Pressable>
  );
}
