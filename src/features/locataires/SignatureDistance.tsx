import { useState } from 'react';
import { Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Link2, MessageCircle } from 'lucide-react-native';

import { confirmer, informer } from '../../components/ui/confirmer';
import { Bouton } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { ouvrirDiscussionWhatsApp } from '../../documents/partage';
import type { LienSignature } from '../../documents/signatureDistance';
import { messageErreur } from '../../domain/erreurs';
import { formatDate } from '../../domain/format';
import { messageLienSignature } from '../../domain/messages';
import { avecLangue, type Langue } from '../../i18n';
import { numeroWhatsApp } from '../../domain/whatsapp';
import { adresseLien, annulerLien, recevoirSignatures } from '../../services/signatureDistance';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';
import { Rangee } from '../../components/ui/Rangee';

/** Locataire absent : lien web pour lire le contrat, photographier sa pièce et signer. */
export function SignatureDistance({
  contratId,
  lien,
  expire,
  photoPresente,
  locataire,
  logement,
  proprietaire,
  onCreer,
  onChange,
}: {
  contratId: number;
  lien: LienSignature | null;
  expire: boolean;
  photoPresente: boolean;
  locataire: { nom: string; telephone: string | null; langue: Langue };
  logement: string;
  proprietaire: string;
  onCreer: () => Promise<void>;
  onChange: () => void;
}) {
  const [enCours, setEnCours] = useState<string | null>(null);

  const lancer = async (cle: string, f: () => Promise<unknown>) => {
    setEnCours(cle);
    try {
      await f();
    } catch (error) {
      informer(tr`Signature à distance`, messageErreur(error, tr`Une erreur est survenue. Réessayez.`));
    } finally {
      setEnCours(null);
      onChange();
    }
  };

  if (!lien || expire) {
    return (
      <>
        {lien ? <Text className="text-sm text-muted">{tr`Le lien précédent a expiré le ${formatDate(lien.expire_le)}.`}</Text> : null}
        <Bouton
          titre={tr`Faire signer à distance`}
          icone={<Link2 size={18} color={colors.white} />}
          onPress={() => void lancer('creer', onCreer)}
          chargement={enCours === 'creer'}
        />
        <Text className="text-xs text-muted">
          {enCours === 'creer'
            ? tr`Préparation du lien. Cela peut prendre une minute.`
            : tr`Vous envoyez un lien. Le locataire lit le contrat, photographie sa pièce d’identité et signe sur son téléphone.`}
        </Text>
        {photoPresente ? (
          <Text className="text-xs text-muted">{tr`La photo déjà enregistrée à l’étape 2 sera gardée. Supprimez-la pour recevoir celle du locataire.`}</Text>
        ) : null}
      </>
    );
  }

  const adresse = adresseLien(lien);
  const envoyer = async () => {
    const message = avecLangue(locataire.langue, () =>
      messageLienSignature({ nom: locataire.nom, logement, lien: adresse, expire: lien.expire_le, proprietaire })
    );
    const numero = numeroWhatsApp(locataire.telephone);
    if (numero) await ouvrirDiscussionWhatsApp(numero, message);
    else await Share.share({ message });
  };
  const verifier = async () => {
    if (!(await recevoirSignatures())) informer(tr`Pas encore signé`, tr`${locataire.nom} n’a pas encore signé. La signature arrivera ici toute seule.`);
  };
  const annuler = async () => {
    if (await confirmer(tr`Annuler ce lien ?`, tr`${locataire.nom} ne pourra plus signer avec ce lien.`, tr`Annuler le lien`, true)) await annulerLien(contratId, lien);
  };

  return (
    <View className="gap-2">
      <Text className="text-sm text-ink">{tr`Lien prêt, valable jusqu’au ${formatDate(lien.expire_le)}. La signature arrivera ici dès que vous aurez Internet.`}</Text>
      <Bouton
        titre={tr`Envoyer par WhatsApp`}
        icone={<MessageCircle size={18} color={colors.white} />}
        onPress={() => void lancer('envoyer', envoyer)}
      />
      <Rangee>
        <Bouton
          titre={tr`Copier le lien`}
          className="flex-1"
          variante="secondaire"
          onPress={() => void lancer('copier', async () => {
            await Clipboard.setStringAsync(adresse);
            informer(tr`Lien copié`, tr`Collez-le dans un message au locataire.`);
          })}
        />
        <Bouton titre={tr`Vérifier`} className="flex-1" variante="secondaire" onPress={() => void lancer('verifier', verifier)} chargement={enCours === 'verifier'} />
      </Rangee>
      <Bouton titre={tr`Annuler le lien`} variante="discret" onPress={() => void lancer('annuler', annuler)} chargement={enCours === 'annuler'} />
    </View>
  );
}
