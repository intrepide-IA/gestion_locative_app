import '../global.css';

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, View } from 'react-native';
import { Text } from './components/ui/Text';
import { NavigationContainer, DefaultTheme, type Theme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BarreOnglets } from './components/navigation/BarreOnglets';
import { FournisseurApercu } from './components/documents/Apercu';
import { FournisseurMaisons } from './components/maisons/Maisons';
import { FournisseurVisite } from './components/visite/Visite';
import { useOuvertureDepuisNotification } from './components/navigation/OuvertureNotification';
import { programmerVerificationMiseAJour, signalerMiseAJour } from './services/alerteMiseAJour';
import { publierEspaces } from './services/espaceLocataire';
import { recevoirSignatures } from './services/signatureDistance';
import { synchroniserAutomatiquement } from './services/synchronisation';
import { StatusBar } from 'expo-status-bar';
import { loadFonts } from './theme/fonts';
import { installerDemo } from './dev/installerDemo';
import { House, Users, Building2, Receipt, Wallet } from 'lucide-react-native';

import { AvecNouveautes, noterVersion } from './features/nouveautes/AvecNouveautes';
import { AccueilScreen } from './features/accueil/AccueilScreen';
import { LocatairesScreen } from './features/locataires/LocatairesScreen';
import { LogementsScreen } from './features/logements/LogementsScreen';
import { LoyersScreen } from './features/loyers/LoyersScreen';
import { FinancesScreen } from './features/finances/FinancesScreen';
import { PlusScreen } from './features/plus/PlusScreen';
import { ElectriciteScreen } from './features/electricite/ElectriciteScreen';
import { SauvegardeScreen } from './features/plus/SauvegardeScreen';
import { NotificationsScreen } from './features/notifications/NotificationsScreen';
import { BailScreen } from './features/locataires/BailScreen';
import { SynchronisationScreen } from './features/plus/SynchronisationScreen';
import { ModeleContratScreen } from './features/plus/ModeleContratScreen';
import { EtatDesLieuxScreen } from './features/locataires/EtatDesLieuxScreen';
import { PinScreen } from './screens/PinScreen';
import { OnboardingScreen } from './screens/OnboardingScreen';

import { langueEnregistree } from './i18n';
import { ChoixLangueApp } from './i18n/ChoixLangueApp';
import { getDatabase } from './db/client';
import { colors } from './theme/colors';
import { pinService } from './security/native';
import { shouldLockOnResume } from './security/autoLock';
import { tr } from './i18n';

// Aperçu web de développement uniquement (sans effet dans l'application Android).
installerDemo();

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();
const navigationTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.white,
    text: colors.ink,
    border: colors.border,
    notification: colors.danger,
  },
};

/** Cinq onglets au plus ; le reste (paramètres, électricité, sauvegarde) s'ouvre depuis l'accueil. */
function MainTabs() {
  useOuvertureDepuisNotification();
  return (
    <Tab.Navigator tabBar={(props) => <BarreOnglets {...props} />} screenOptions={{ headerShown: false }}>
      <Tab.Screen
        name="Dashboard"
        component={AccueilScreen}
        options={{
          title: tr`Accueil`,
          tabBarIcon: ({ color, size }) => <House size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Properties"
        component={LogementsScreen}
        options={{
          title: tr`Logements`,
          tabBarIcon: ({ color, size }) => <Building2 size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Tenants"
        component={LocatairesScreen}
        options={{
          title: tr`Locataires`,
          tabBarIcon: ({ color, size }) => <Users size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Invoices"
        component={LoyersScreen}
        options={{
          title: tr`Loyers`,
          tabBarIcon: ({ color, size }) => <Receipt size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Finances"
        component={FinancesScreen}
        options={{
          title: tr`Finances`,
          tabBarIcon: ({ color, size }) => <Wallet size={size} color={color} />,
        }}
      />
    </Tab.Navigator>
  );
}

type DatabaseState = { status: 'opening' } | { status: 'ready' } | { status: 'error'; message: string };

function useDatabaseReady(): DatabaseState {
  const [state, setState] = useState<DatabaseState>({ status: 'opening' });
  useEffect(() => {
    getDatabase().then(
      () => setState({ status: 'ready' }),
      (error: unknown) => setState({ status: 'error', message: error instanceof Error ? error.message : String(error) })
    );
  }, []);
  return state;
}

function useFontsReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // En cas d'échec, l'app continue avec la police système plutôt que de rester bloquée.
    loadFonts().finally(() => setReady(true));
  }, []);
  return ready;
}

type Access = 'checking' | 'onboarding' | 'locked' | 'unlocked';

/**
 * Accès à l'application : premier lancement (profil + PIN), puis PIN à chaque ouverture
 * et après 2 minutes en arrière-plan. La session n'est jamais conservée sur disque.
 */
function useAccess(ready: boolean) {
  const [access, setAccess] = useState<Access>('checking');
  const backgroundSince = useRef<number | null>(null);

  useEffect(() => {
    if (!ready) return;
    pinService.hasPin().then((hasPin) => setAccess(hasPin ? 'locked' : 'onboarding'));
  }, [ready]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        backgroundSince.current = Date.now();
      } else if (state === 'active') {
        void signalerMiseAJour();
        if (shouldLockOnResume(backgroundSince.current, Date.now())) {
          setAccess((current) => (current === 'unlocked' ? 'locked' : current));
        } else if (access === 'unlocked') {
          recevoirSignatures().catch(() => undefined);
        }
        backgroundSince.current = null;
      }
    });
    return () => subscription.remove();
  }, [access]);

  // Contrats signés à distance : récupérés à l'ouverture et à chaque retour ; sans réseau, ce sera pour la prochaine fois.
  useEffect(() => {
    if (access === 'unlocked') recevoirSignatures().catch(() => undefined);
  }, [access]);

  // Envoi des nouvelles saisies au serveur dès qu'Internet revient, application ouverte.
  useEffect(() => {
    if (access !== 'unlocked') return;
    const envoyer = () => {
      void synchroniserAutomatiquement();
      void publierEspaces();
    };
    envoyer();
    const minuterie = setInterval(envoyer, 60_000);
    return () => clearInterval(minuterie);
  }, [access]);

  return { access, unlock: () => setAccess('unlocked'), lock: () => setAccess('locked') };
}

const AccueilApresNouveautes = () => (
  <AvecNouveautes>
    <MainTabs />
  </AvecNouveautes>
);

export default function App() {
  const [langueChoisie, setLangueChoisie] = useState(langueEnregistree !== null);
  const fontsLoaded = useFontsReady();
  const database = useDatabaseReady();
  const { access, unlock, lock } = useAccess(database.status === 'ready');

  // Nouvelle version : notification à l'ouverture, puis vérification régulière en arrière-plan.
  useEffect(() => {
    void signalerMiseAJour();
    void programmerVerificationMiseAJour();
  }, []);

  if (database.status === 'error') {
    return (
      <View className="flex-1 items-center justify-center bg-background p-8">
        <Text className="text-lg font-bold text-danger mb-2">{tr`Impossible d’ouvrir les données`}</Text>
        <Text className="text-center text-muted">{database.message}</Text>
      </View>
    );
  }

  if (!fontsLoaded || database.status === 'opening' || access === 'checking') {
    return (
      <View className="flex-1 items-center justify-center bg-primary">
        <ActivityIndicator color={colors.white} />
      </View>
    );
  }

  if (!langueChoisie) return <ChoixLangueApp onChoisie={() => setLangueChoisie(true)} />;

  return (
    <SafeAreaProvider>
      <FournisseurVisite>
      <FournisseurApercu>
        <FournisseurMaisons>
          {(maison) => (
        <NavigationContainer key={maison?.id ?? 'aucune'} theme={navigationTheme}>
          <StatusBar style={access === 'unlocked' ? 'dark' : 'light'} />
          <Stack.Navigator screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
            {access === 'onboarding' ? (
              <Stack.Screen name="Onboarding">{() => <OnboardingScreen onDone={() => void noterVersion().then(unlock)} />}</Stack.Screen>
            ) : access === 'locked' ? (
              <Stack.Screen name="Pin">{() => <PinScreen onSuccess={unlock} />}</Stack.Screen>
            ) : (
              <>
                <Stack.Screen name="Main" component={AccueilApresNouveautes} />
                <Stack.Screen name="Parametres">
                  {({ navigation }) => <PlusScreen onVerrouiller={lock} onRetour={navigation.goBack} />}
                </Stack.Screen>
                <Stack.Screen name="Notifications">{({ navigation }) => <NotificationsScreen onRetour={navigation.goBack} />}</Stack.Screen>
                <Stack.Screen name="Electricite">
                  {({ navigation, route }) => (
                    <ElectriciteScreen onRetour={navigation.goBack} ouvrir={(route.params as { ouvrir?: number } | undefined)?.ouvrir} />
                  )}
                </Stack.Screen>
                <Stack.Screen name="Sauvegarde">{({ navigation }) => <SauvegardeScreen onRetour={navigation.goBack} />}</Stack.Screen>
                <Stack.Screen name="Synchronisation">{({ navigation }) => <SynchronisationScreen onRetour={navigation.goBack} />}</Stack.Screen>
                <Stack.Screen name="ModeleContrat">{({ navigation }) => <ModeleContratScreen onRetour={navigation.goBack} />}</Stack.Screen>
                <Stack.Screen name="Bail">
                  {({ navigation, route }) => {
                    const { contratId } = route.params as { contratId: number };
                    return (
                      <BailScreen
                        contratId={contratId}
                        onRetour={navigation.goBack}
                        onEtatDesLieux={(type) => navigation.navigate('EtatDesLieux', { contratId, type })}
                      />
                    );
                  }}
                </Stack.Screen>
                <Stack.Screen name="EtatDesLieux">
                  {({ navigation, route }) => {
                    const { contratId, type } = route.params as { contratId: number; type: 'entree' | 'sortie' };
                    return <EtatDesLieuxScreen contratId={contratId} type={type} onRetour={navigation.goBack} />;
                  }}
                </Stack.Screen>
              </>
            )}
          </Stack.Navigator>
        </NavigationContainer>
          )}
        </FournisseurMaisons>
      </FournisseurApercu>
      </FournisseurVisite>
    </SafeAreaProvider>
  );
}
