import { Linking } from 'react-native';
import { MessageCircle, Phone } from 'lucide-react-native';

import { informer } from './confirmer';
import { Bouton } from './kit';
import { lienWhatsApp, numeroWhatsApp } from '../../domain/whatsapp';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';
import { Rangee } from './Rangee';

/** Appeler le locataire ou lui écrire sur WhatsApp (même si le numéro n'est pas dans les contacts). */
export function BoutonsContact({ telephone, message = '' }: { telephone: string | null; message?: string }) {
  if (!telephone) return null;
  const lien = lienWhatsApp(telephone, message);
  // Hors du Bénin, l'indicatif est indispensable pour appeler.
  const numero = numeroWhatsApp(telephone);
  const appel = numero && !numero.startsWith('229') ? `+${numero}` : telephone.replace(/[^\d+]/g, '');
  const ouvrir = (url: string) => Linking.openURL(url).catch(() => informer(tr`Action impossible`, tr`Aucune application ne peut ouvrir ce lien.`));
  return (
    <Rangee className="gap-2 self-stretch">
      <Bouton
        titre={tr`Appeler`}
        variante="secondaire"
        className="flex-1 py-2.5"
        icone={<Phone size={16} color={colors.primary} />}
        onPress={() => ouvrir(`tel:${appel}`)}
      />
      {lien ? (
        <Bouton
          titre={tr`WhatsApp`}
          variante="secondaire"
          className="flex-1 py-2.5"
          icone={<MessageCircle size={16} color={colors.primary} />}
          onPress={() => ouvrir(lien)}
        />
      ) : null}
    </Rangee>
  );
}
