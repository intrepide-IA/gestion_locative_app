import { useNavigation } from '@react-navigation/native';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { informer } from '../../components/ui/confirmer';
import { Bouton } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { APP_VERSION } from '../../constants';
import { versionsDepuis } from '../../domain/nouveautes';
import { ecrirePreferences, lirePreferences } from '../../services/preferences';
import { tr } from '../../i18n';

const CLE = 'version.vue';

export const ouvrirPageNouveautes = (depuis: string | null = null) =>
  Linking.openURL(`https://onile.geobizbenin.com/nouveautes${depuis ? `?depuis=${encodeURIComponent(depuis)}` : ''}`).catch(() =>
    informer(tr`Page non ouverte`, tr`Aucun navigateur n’a répondu sur ce téléphone.`)
  );

/** Retient que les nouveautés de cette version sont connues (aussi appelé à la première installation). */
export async function noterVersion() {
  await ecrirePreferences({ ...(await lirePreferences()), [CLE]: APP_VERSION });
}

/**
 * Après une mise à jour, montre ce qui a changé avant l'accueil. L'accueil n'est monté qu'ensuite,
 * pour que la visite guidée ne s'ouvre pas par-dessus.
 */
export function AvecNouveautes({ children }: { children: ReactNode }) {
  const navigation = useNavigation<{ navigate: (ecran: string, params?: object) => void }>();
  // undefined : lecture en cours ; null : version quittée inconnue (avant la 1.1.2).
  const [depuis, setDepuis] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    void lirePreferences().then((p) => setDepuis(typeof p[CLE] === 'string' ? p[CLE] : null));
  }, []);

  if (depuis === undefined) return <View className="flex-1 bg-background" />;
  const versions = versionsDepuis(depuis);
  if (!versions.length) return children;

  const continuer = async (ecran?: string) => {
    await noterVersion();
    setDepuis(APP_VERSION);
    if (ecran === 'Invoices' || ecran === 'Tenants') navigation.navigate('Main', { screen: ecran });
    else if (ecran) navigation.navigate(ecran);
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView contentContainerClassName="p-5 gap-6">
        <View>
          <Text className="text-2xl font-bold text-ink tracking-[-0.4px]">{tr`Onílé a été mis à jour`}</Text>
          <Text className="text-muted mt-1">
            {depuis ? tr`Ce qui a changé depuis votre version ${depuis}.` : tr`Ce qui a changé dans les dernières versions.`}
          </Text>
        </View>
        {versions.map((v) => (
          <View key={v.version} className="gap-3">
            <Text className="text-base font-bold text-primary">{tr`Version ${v.version}`}</Text>
            {v.nouveautes.map((n) => (
              <View key={n.titre} className="bg-white rounded-2xl p-4 gap-1">
                <Text className="text-base font-semibold text-ink">{n.titre}</Text>
                <Text className="text-muted">{n.texte}</Text>
                {n.ecran ? <Bouton titre={tr`Me montrer`} variante="secondaire" className="mt-2" onPress={() => void continuer(n.ecran)} /> : null}
              </View>
            ))}
            {v.corrections.length ? (
              <View className="bg-white rounded-2xl p-4 gap-2">
                <Text className="text-base font-semibold text-ink">{tr`Corrections`}</Text>
                {v.corrections.map((c) => (
                  <Text key={c} className="text-muted">{c}</Text>
                ))}
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
      <View className="p-5 gap-2 border-t border-border">
        <Bouton titre={tr`Continuer`} onPress={() => void continuer()} />
        <Bouton titre={tr`Voir sur le site`} variante="secondaire" onPress={() => void ouvrirPageNouveautes(depuis)} />
      </View>
    </SafeAreaView>
  );
}
