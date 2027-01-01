import { useEffect, useMemo, useState } from 'react';
import { useNavigation, useRoute } from '@react-navigation/native';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Users } from 'lucide-react-native';

import {
  Badge,
  BarreRecherche,
  Bouton,
  BoutonFlottant,
  Carte,
  Chargement,
  EnTete,
  EtatErreur,
  EtatVide,
  Filtres,
} from '../../components/ui/kit';
import { Cible, useVisite } from '../../components/visite/Visite';
import { VISITES } from '../../components/visite/visites';
import { OutilsEnTete } from '../../components/navigation/OutilsEnTete';
import { useGrandePolice } from '../../components/ui/Rangee';
import { PastillesSituation } from '../../components/ui/Situation';
import { Text } from '../../components/ui/Text';
import { messageErreur } from '../../domain/erreurs';
import { aujourdhui, formatDate, formatFCFA, initiales } from '../../domain/format';
import type { SituationContrat } from '../../domain/rappels';
import type { SqlDatabase } from '../../db/types';
import { listerSituations } from '../../repositories/rappelsRepository';
import { useRessource } from '../../hooks/useRessource';
import { listerLocataires, type LocataireAvecContrat } from '../../repositories/locataireRepository';
import { colors } from '../../theme/colors';
import { EntreeLocataireForm } from './EntreeLocataireForm';
import { LocataireDetail } from './LocataireDetail';
import { tr } from '../../i18n';

type Filtre = 'actifs' | 'retard' | 'attention' | 'partis' | 'tous';

const AUCUN: LocataireAvecContrat[] = [];
const AUCUNE_SITUATION = new Map<number, SituationContrat>();
const lireSituations = (db: SqlDatabase) => listerSituations(db, aujourdhui());

export function LocatairesScreen() {
  const { donnees: locataires, chargement, erreur, rafraichir: rafraichirLocataires } = useRessource(listerLocataires, AUCUN);
  const { donnees: situations, rafraichir: rafraichirSituations } = useRessource(lireSituations, AUCUNE_SITUATION);
  const rafraichir = () => {
    rafraichirLocataires();
    rafraichirSituations();
  };
  const situationDe = (l: LocataireAvecContrat) =>
    l.contrat_statut === 'actif' && l.contrat_id !== null ? situations.get(l.contrat_id) : undefined;
  const [recherche, setRecherche] = useState('');
  const [filtre, setFiltre] = useState<Filtre>('actifs');
  const [entree, setEntree] = useState(false);
  const [selection, setSelection] = useState<number | null>(null);

  // Ouverture directe d'une fiche depuis une notification.
  const route = useRoute();
  const navigation = useNavigation();
  const ouvrir = (route.params as { ouvrir?: number } | undefined)?.ouvrir;
  const [dejaOuvert, setDejaOuvert] = useState<number | undefined>();
  if (ouvrir !== dejaOuvert) {
    setDejaOuvert(ouvrir);
    if (ouvrir) setSelection(ouvrir);
  }
  useEffect(() => {
    if (ouvrir) navigation.setParams({ ouvrir: undefined } as never);
  }, [ouvrir, navigation]);

  const actifs = locataires.filter((l) => l.contrat_statut === 'actif').length;
  const enRetard = locataires.filter((l) => situationDe(l)?.niveau === 'retard').length;
  const aSurveiller = locataires.filter((l) => situationDe(l)?.niveau === 'attention').length;
  useVisite('locataires', VISITES.locataires, { pret: !chargement });
  const visibles = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return locataires.filter((l) => {
      const actif = l.contrat_statut === 'actif';
      if (filtre === 'actifs' && !actif) return false;
      if (filtre === 'partis' && actif) return false;
      if ((filtre === 'retard' || filtre === 'attention') && situationDe(l)?.niveau !== filtre) return false;
      return !q || l.nom_complet.toLowerCase().includes(q) || (l.logement_reference ?? '').toLowerCase().includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locataires, recherche, filtre, situations]);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <EnTete outils={<OutilsEnTete />} titre={tr`Locataires`} sousTitre={locataires.length ? tr`${actifs} locataire(s) actif(s)${enRetard ? tr` · ${enRetard} en retard` : ''}` : undefined} />
      {locataires.length > 0 ? (
        <>
          <Cible id="locataires.recherche">
            <BarreRecherche valeur={recherche} onChange={setRecherche} placeholder={tr`Rechercher un locataire ou un logement…`} />
          </Cible>
          <Filtres
            options={[
              { valeur: 'actifs', libelle: tr`Actifs (${actifs})` },
              { valeur: 'retard', libelle: tr`En retard (${enRetard})` },
              { valeur: 'attention', libelle: tr`À surveiller (${aSurveiller})` },
              { valeur: 'partis', libelle: tr`Partis (${locataires.length - actifs})` },
              { valeur: 'tous', libelle: tr`Tous` },
            ]}
            valeur={filtre}
            onChange={setFiltre}
          />
        </>
      ) : null}

      {erreur ? (
        <EtatErreur message={messageErreur(erreur, erreur.message)} onReessayer={rafraichir} />
      ) : chargement && locataires.length === 0 ? (
        <Chargement />
      ) : (
        <FlatList
          data={visibles}
          keyExtractor={(l) => String(l.id)}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 110, gap: 10 }}
          ListEmptyComponent={
            locataires.length === 0 ? (
              <EtatVide
                icone={<Users size={30} color={colors.primary} />}
                titre={tr`Aucun locataire`}
                message={tr`Enregistrez l’entrée d’un locataire dans un de vos logements libres.`}
                action={<Bouton titre={tr`Ajouter un locataire`} onPress={() => setEntree(true)} />}
              />
            ) : (
              <Text className="text-muted text-center py-10">{tr`Aucun locataire ne correspond.`}</Text>
            )
          }
          renderItem={({ item, index }) => (
            <Cible id={index === 0 ? 'locataires.carte' : `locataires.carte.${item.id}`}>
              <CarteLocataire locataire={item} situation={situationDe(item)} onPress={() => setSelection(item.id)} />
            </Cible>
          )}
        />
      )}

      {locataires.length > 0 ? <BoutonFlottant cible="locataires.ajouter" libelle={tr`Ajouter un locataire`} onPress={() => setEntree(true)} /> : null}

      <EntreeLocataireForm
        ouverte={entree}
        onFermer={() => setEntree(false)}
        onEnregistre={(id) => {
          setEntree(false);
          rafraichir();
          setSelection(id);
        }}
      />
      <LocataireDetail locataireId={selection} onFermer={() => setSelection(null)} onModifie={rafraichir} />
    </SafeAreaView>
  );
}

function CarteLocataire({ locataire, situation, onPress }: { locataire: LocataireAvecContrat; situation?: SituationContrat; onPress: () => void }) {
  const actif = locataire.contrat_statut === 'actif';
  const grande = useGrandePolice();
  return (
    <Carte onPress={onPress}>
      <View className={`flex-row items-center ${grande ? 'flex-wrap gap-y-2' : ''}`}>
        <View className={`w-11 h-11 rounded-full items-center justify-center ${actif ? 'bg-primary' : 'bg-border'}`}>
          <Text className={`font-bold ${actif ? 'text-white' : 'text-muted'}`}>{initiales(locataire.nom_complet)}</Text>
        </View>
        <View className="flex-1 ml-3">
          <Text className="text-base font-semibold text-ink" numberOfLines={grande ? 2 : 1}>
            {locataire.nom_complet}
          </Text>
          <Text className="text-sm text-muted" numberOfLines={grande ? 2 : 1}>
            {actif
              ? `${locataire.logement_reference} · ${tr`${formatFCFA((locataire.loyer ?? 0) + (locataire.toilettes ?? 0))} / mois`}`
              : locataire.date_sortie
                ? tr`Parti le ${formatDate(locataire.date_sortie)}`
                : tr`Sans contrat`}
          </Text>
        </View>
        <Badge libelle={actif ? tr`Actif` : tr`Parti`} ton={actif ? 'succes' : 'neutre'} />
      </View>
      <PastillesSituation situation={situation} />
    </Carte>
  );
}
