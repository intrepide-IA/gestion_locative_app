import { useEffect } from 'react';
import * as Notifications from 'expo-notifications';
import { useNavigation } from '@react-navigation/native';

import { useMaisons } from '../maisons/Maisons';
import { destinationAlerte, type CibleAlerte } from './ouvrirAlerte';

/** Notifications déjà ouvertes : la dernière réponse reste disponible après chaque déverrouillage. */
const traitees = new Set<string>();

/** Toucher une notification ouvre la vue où agir, dans la maison concernée. */
export function useOuvertureDepuisNotification() {
  const navigation = useNavigation<{ navigate: (ecran: string, params?: object) => void }>();
  const reponse = Notifications.useLastNotificationResponse();
  const { active, liste, changer } = useMaisons();
  useEffect(() => {
    if (!reponse || !active) return;
    const id = reponse.notification.request.identifier;
    if (traitees.has(id)) return;
    const data = (reponse.notification.request.content.data ?? {}) as Partial<CibleAlerte> & { ecran?: string; maison?: string };
    if (data.maison && data.maison !== active.id && liste.some((m) => m.id === data.maison)) {
      // Changer de maison recrée les écrans : ce même code reprend alors, dans la bonne maison.
      void changer(data.maison);
      return;
    }
    traitees.add(id);
    if (data.maison && data.maison !== active.id) return; // maison supprimée depuis
    if (data.type) navigation.navigate(...destinationAlerte(data as CibleAlerte));
    else if (typeof data.ecran === 'string') navigation.navigate(data.ecran);
  }, [reponse, navigation, active, liste, changer]);
}
