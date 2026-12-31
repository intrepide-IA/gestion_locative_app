import { View } from 'react-native';

import { Choix } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import type { Langue } from '../../i18n';
import { tr } from '../../i18n';

/** Langue des documents et des messages d'un locataire, indépendante de celle de l'application. */
export function ChoixLangue({ valeur, onChange }: { valeur: Langue; onChange: (langue: Langue) => void }) {
  return (
    <View>
      <Choix
        libelle={tr`Langue de ses documents`}
        options={[
          { valeur: 'fr', libelle: tr`Français` },
          { valeur: 'en', libelle: tr`Anglais` },
        ]}
        valeur={valeur}
        onChange={onChange}
      />
      <Text className="text-xs text-muted mt-1.5">{tr`Contrat, factures, reçus et messages lui sont envoyés dans cette langue.`}</Text>
    </View>
  );
}
