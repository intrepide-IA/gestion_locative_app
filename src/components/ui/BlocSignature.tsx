import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { PenLine, Trash2 } from 'lucide-react-native';

import { ApercuSignature } from './ApercuSignature';
import { confirmer } from './confirmer';
import { Badge, Bouton } from './kit';
import { Text } from './Text';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';

/** Bloc « signataire » : signature affichée (touchable pour refaire) ou boutons pour signer. */
export function BlocSignature({
  titre,
  nom,
  image,
  desactive,
  onSigner,
  onSupprimer,
  supplement,
}: {
  titre: string;
  nom: string;
  image: string | null;
  desactive?: boolean;
  onSigner: () => void;
  /** Appelé après confirmation. */
  onSupprimer: () => void;
  supplement?: ReactNode;
}) {
  const supprimer = async () => {
    if (await confirmer(tr`Supprimer cette signature ?`, tr`${nom} devra signer à nouveau.`, tr`Supprimer`, true)) onSupprimer();
  };
  return (
    <View className="border-t border-border pt-3 mt-1 mb-2 gap-2">
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1">
          <Text className="text-ink font-semibold">{titre}</Text>
          <Text className="font-semibold text-ink">{nom}</Text>
        </View>
        {image ? <Badge libelle={tr`Signé`} ton="succes" /> : null}
      </View>
      {image ? (
        <>
          <Pressable onPress={onSigner} accessibilityRole="button" accessibilityLabel={tr`Refaire la signature : ${titre}`} className="bg-background rounded-xl p-2">
            <ApercuSignature image={image} hauteur={70} />
            <Text className="text-xs text-primary text-center">{tr`Toucher pour signer à nouveau`}</Text>
          </Pressable>
          <Bouton titre={tr`Supprimer la signature`} variante="discret" icone={<Trash2 size={18} color={colors.danger} />} onPress={() => void supprimer()} />
        </>
      ) : (
        <>
          {supplement}
          <Bouton titre={tr`Signer sur place`} variante="secondaire" icone={<PenLine size={18} color={colors.primary} />} onPress={onSigner} desactive={desactive} />
        </>
      )}
    </View>
  );
}
