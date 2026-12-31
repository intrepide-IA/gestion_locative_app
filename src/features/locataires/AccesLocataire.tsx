import { useCallback, useState } from 'react';
import { Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { MessageCircle, UserPlus } from 'lucide-react-native';

import { confirmer, informer } from '../../components/ui/confirmer';
import { Bouton, Carte } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { getDatabase } from '../../db/client';
import type { SqlDatabase } from '../../db/types';
import { lireAcces, type AccesLocataire as Acces } from '../../documents/espaceLocataire';
import { ouvrirDiscussionWhatsApp } from '../../documents/partage';
import { messageErreur } from '../../domain/erreurs';
import { formatDate } from '../../domain/format';
import { messageEspaceLocataire } from '../../domain/messages';
import { numeroWhatsApp } from '../../domain/whatsapp';
import { avecLangue, type Langue } from '../../i18n';
import { useRessource } from '../../hooks/useRessource';
import { getProprietaire } from '../../repositories/proprietaireRepository';
import { adresseEspace, couperAcces, inviterLocataire, lireAccesLocataire, visitesLocataire } from '../../services/espaceLocataire';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';

async function lireEtat(db: SqlDatabase, locataireId: number) {
  const acces = (await lireAcces(db)).find((a) => a.locataireId === locataireId)?.acces ?? null;
  // undefined : visites inconnues (hors ligne) ; null : l'accès n'existe plus sur le serveur.
  const visites = acces ? await visitesLocataire(acces).catch(() => undefined) : undefined;
  return { acces, visites, expire: acces !== null && Date.parse(acces.expire_le) < Date.now() };
}

/** Espace du locataire : invitation par lien, dernière visite, coupure de l'accès. */
export function AccesLocataire({
  locataire,
  logement,
  actif,
}: {
  locataire: { id: number; nom: string; telephone: string | null; langue: Langue };
  logement: string;
  /** Contrat en cours : sans lui, on n'invite plus, mais un accès ouvert reste à couper. */
  actif: boolean;
}) {
  const { donnees: etatAcces, chargement, rafraichir } = useRessource(useCallback((db: SqlDatabase) => lireEtat(db, locataire.id), [locataire.id]), null);
  const { acces, visites, expire } = etatAcces ?? { acces: null, visites: undefined, expire: false };
  const [enCours, setEnCours] = useState<string | null>(null);

  const lancer = async (cle: string, f: () => Promise<unknown>) => {
    setEnCours(cle);
    try {
      await f();
    } catch (error) {
      informer(tr`Espace du locataire`, messageErreur(error, tr`Une erreur est survenue. Réessayez.`));
    } finally {
      setEnCours(null);
      rafraichir();
    }
  };

  const envoyer = async (a: Acces) => {
    const proprietaire = (await getProprietaire(await getDatabase()))?.nom ?? '';
    const message = avecLangue(locataire.langue, () =>
      messageEspaceLocataire({ nom: locataire.nom, logement, lien: adresseEspace(a), expire: a.expire_le, proprietaire })
    );
    const numero = numeroWhatsApp(locataire.telephone);
    if (numero) await ouvrirDiscussionWhatsApp(numero, message);
    else await Share.share({ message });
  };
  const inviter = async () => {
    if (visites?.ouvert_le && !(await confirmer(tr`Créer un nouveau lien ?`, tr`L’accès actuel de ${locataire.nom} s’arrêtera. Il devra ouvrir le nouveau lien.`, tr`Nouveau lien`))) return;
    await inviterLocataire(locataire.id);
    const a = await lireAccesLocataire(locataire.id);
    if (a) await envoyer(a);
  };
  const couper = async () => {
    if (await confirmer(tr`Couper l’accès ?`, tr`${locataire.nom} ne verra plus son espace. Vous pourrez l’inviter à nouveau.`, tr`Couper l’accès`, true)) await couperAcces(locataire.id);
  };

  if (chargement || (!acces && !actif)) return null;
  const ouvert = visites?.ouvert_le;
  const perime = acces !== null && !ouvert && (visites === null || expire);
  const etat = !acces
    ? tr`Le locataire ouvre un lien et voit ses échéances, ses reçus, ses factures et son crédit d’électricité. Son contrat apparaît une fois signé. Il ne peut rien modifier.`
    : visites === null
      ? tr`Cet accès n’existe plus sur le serveur. Envoyez un nouveau lien.`
      : ouvert
        ? tr`Accès ouvert le ${formatDate(ouvert)}. Dernière visite : ${formatDate(visites.vu_le ?? ouvert)}.`
        : perime
          ? tr`Le lien a expiré le ${formatDate(acces.expire_le)}.`
          : tr`${visites ? tr`Invitation pas encore ouverte` : tr`Invitation créée`}. Le lien s’ouvre jusqu’au ${formatDate(acces.expire_le)}, sur un seul téléphone.`;

  return (
    <Carte>
      <Text className="text-base font-bold text-ink tracking-[-0.2px] mb-1">{tr`Espace du locataire`}</Text>
      <Text className="text-sm text-muted mb-3">{etat}</Text>
      <View className="gap-2">
        {acces && !ouvert && !perime ? (
          <>
            <Bouton titre={tr`Envoyer par WhatsApp`} icone={<MessageCircle size={18} color={colors.white} />} onPress={() => void lancer('envoyer', () => envoyer(acces))} />
            <Bouton
              titre={tr`Copier le lien`}
              variante="secondaire"
              onPress={() => void lancer('copier', async () => {
                await Clipboard.setStringAsync(adresseEspace(acces));
                informer(tr`Lien copié`, tr`Collez-le dans un message au locataire.`);
              })}
            />
          </>
        ) : actif ? (
          <Bouton
            titre={acces ? tr`Envoyer un nouveau lien` : tr`Inviter le locataire`}
            variante={ouvert ? 'secondaire' : undefined}
            icone={<UserPlus size={18} color={ouvert ? colors.primary : colors.white} />}
            onPress={() => void lancer('inviter', inviter)}
            chargement={enCours === 'inviter'}
          />
        ) : null}
        {acces ? <Bouton titre={tr`Couper l’accès`} variante="discret" onPress={() => void lancer('couper', couper)} chargement={enCours === 'couper'} /> : null}
      </View>
    </Carte>
  );
}
