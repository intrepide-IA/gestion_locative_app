import { reloadAppAsync } from 'expo';
import { Pressable, View } from 'react-native';

import { LogoSymbole } from '../components/brand/Logo';
import { Text } from '../components/ui/Text';
import { LANGUES, langueCourante, type Langue } from './index';
import { enregistrerLangue } from './stockage';

/** L'application redémarre : ses libellés sont fixés au chargement. Une même langue est seulement retenue. */
export async function changerLangue(langue: Langue): Promise<void> {
  const redemarrer = langue !== langueCourante();
  enregistrerLangue(langue);
  if (redemarrer) await reloadAppAsync();
}

/** Premier lancement : question posée dans les deux langues, avant tout autre écran. */
export function ChoixLangueApp({ onChoisie }: { onChoisie: () => void }) {
  return (
    <View className="flex-1 justify-center bg-primary px-6">
      <View className="items-center mb-10">
        <LogoSymbole taille={72} variante="fond-vert" />
        <Text className="text-white text-2xl font-bold mt-6 text-center">Choisissez votre langue</Text>
        <Text className="text-white/80 text-lg mt-1 text-center">Choose your language</Text>
      </View>
      {LANGUES.map((l) => (
        <Pressable
          key={l.valeur}
          onPress={() => void changerLangue(l.valeur).then(onChoisie)}
          accessibilityRole="button"
          accessibilityLanguage={l.valeur}
          className="bg-white rounded-2xl py-5 mb-3 items-center active:opacity-80"
        >
          <Text className="text-ink text-lg font-bold">{l.libelle}</Text>
        </Pressable>
      ))}
    </View>
  );
}
