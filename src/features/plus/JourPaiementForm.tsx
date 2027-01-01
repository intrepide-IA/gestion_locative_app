import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';

import { Bouton, Champ, Chargement, Choix } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import type { SqlDatabase } from '../../db/types';
import { messageErreur } from '../../domain/erreurs';
import { aujourdhui, formatDate } from '../../domain/format';
import { useRessource } from '../../hooks/useRessource';
import { tr } from '../../i18n';
import { calendriers, reglerJourCommun, type LocataireCalendrier } from '../../repositories/calendrierRepository';
import { lireParametreNombre } from '../../repositories/parametresRepository';
import { synchroniserNotifications } from '../../services/notifications';
import { colors } from '../../theme/colors';
import { reglerPartout } from './reglerProfil';

interface Donnees {
  commun: number;
  locataires: LocataireCalendrier[];
}

const lire = async (db: SqlDatabase): Promise<Donnees> => ({
  commun: await lireParametreNombre(db, 'jour_commun'),
  locataires: await calendriers(db, aujourdhui()),
});

/** Même jour de paiement pour tous, dans toutes les maisons, ou un jour par locataire. */
export function JourPaiementForm({ onOuvrirLocataire }: { onOuvrirLocataire: (id: number) => void }) {
  const { donnees, erreur: lecture, rafraichir } = useRessource<Donnees | null>(lire, null);
  const [modeChoisi, setMode] = useState<'commun' | 'libre' | null>(null);
  const [jourSaisi, setJour] = useState<string | null>(null);
  const [erreur, setErreur] = useState('');
  const [fait, setFait] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const mode = modeChoisi ?? (donnees?.commun ? 'commun' : 'libre');
  const jour = jourSaisi ?? String(donnees?.commun || 5);

  const enregistrer = useCallback(async () => {
    const n = mode === 'commun' ? Number(jour) : 0;
    if (mode === 'commun' && (!Number.isInteger(n) || n < 1 || n > 28)) return setErreur(tr`Jour d’échéance entre 1 et 28.`);
    setErreur('');
    setFait(false);
    setEnCours(true);
    try {
      await reglerPartout((db) => reglerJourCommun(db, n, aujourdhui()));
      setFait(true);
      void synchroniserNotifications();
    } catch (e) {
      setErreur(messageErreur(e, tr`Enregistrement impossible.`));
    } finally {
      setEnCours(false);
      rafraichir();
    }
  }, [mode, jour, rafraichir]);

  if (lecture) return <Text className="text-danger text-center">{messageErreur(lecture)}</Text>;
  if (!donnees) return <Chargement />;
  return (
    <View className="gap-4">
      <Choix
        libelle={tr`Quand vos locataires paient-ils ?`}
        options={[
          { valeur: 'commun', libelle: tr`Tous le même jour`, detail: tr`Dans toutes vos maisons` },
          { valeur: 'libre', libelle: tr`Chacun son jour`, detail: tr`À choisir sur chaque fiche` },
        ]}
        valeur={mode}
        onChange={(m) => {
          setMode(m);
          setFait(false);
        }}
      />
      {mode === 'commun' ? (
        <>
          <Champ libelle={tr`Jour du mois`} value={jour} onChangeText={setJour} keyboardType="number-pad" maxLength={2} aide={tr`Entre 1 et 28. Exemple : 5 pour le 5 de chaque mois.`} />
          <Text className="text-muted text-sm">
            {tr`Les locataires déjà enregistrés passent à ce jour, y compris pour les mois passés ou déjà payés. Les montants reçus ne changent pas.`}
          </Text>
        </>
      ) : null}
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      {fait ? <Text className="text-primary text-center font-semibold">{tr`Jour de paiement enregistré.`}</Text> : null}
      <Bouton titre={mode === 'commun' ? tr`Appliquer à tous mes locataires` : tr`Enregistrer`} onPress={enregistrer} chargement={enCours} />

      {donnees.locataires.length ? (
        <View>
          <Text className="text-base font-bold text-ink tracking-[-0.2px]">{tr`Locataires de cette maison`}</Text>
          <Text className="text-muted text-sm mb-1">{tr`Vérifiez le prochain paiement. Touchez un nom pour régler son cas.`}</Text>
          {donnees.locataires.map((l) => (
            <Pressable
              key={l.contrat_id}
              onPress={() => onOuvrirLocataire(l.locataire_id)}
              accessibilityRole="button"
              className="flex-row items-center border-b border-border py-3 active:bg-background"
            >
              <View className="flex-1 mr-2">
                <Text className="text-ink font-semibold">{l.locataire_nom}</Text>
                <Text className="text-muted text-sm">{tr`${l.logement_reference} · paie le ${l.jour_echeance}`}</Text>
                {l.prochain ? (
                  <Text className={`text-sm ${l.prochain.enRetard ? 'text-danger' : 'text-ink'}`}>
                    {l.prochain.enRetard ? tr`En retard depuis le ${formatDate(l.prochain.date)}` : tr`Prochain paiement : ${formatDate(l.prochain.date)}`}
                  </Text>
                ) : null}
              </View>
              <ChevronRight size={18} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}
