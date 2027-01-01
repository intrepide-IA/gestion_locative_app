import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Droplet, Zap } from 'lucide-react-native';

import { useGrandePolice } from '../../components/ui/Rangee';
import { Badge, Bouton, BoutonFlottant, BoutonRetour, Carte, Chargement, EnTete, EtatErreur, EtatVide, Filtres } from '../../components/ui/kit';
import { Cible, useVisite } from '../../components/visite/Visite';
import { VISITES } from '../../components/visite/visites';
import { Text } from '../../components/ui/Text';
import type { SqlDatabase } from '../../db/types';
import { formatQuantite, type Compteur } from '../../domain/compteurs';
import { LIBELLES_STOCK } from '../../domain/electricite';
import { messageErreur } from '../../domain/erreurs';
import { useRessource } from '../../hooks/useRessource';
import { useSuivi } from '../../hooks/useSuivi';
import { listerSituationsElectricite, type SituationElectricite } from '../../repositories/electriciteRepository';
import { colors } from '../../theme/colors';
import { ClientElectriciteForm } from './ClientElectriciteForm';
import { ElectriciteDetail, IconeCompteur, tonStock } from './ElectriciteDetail';
import { synchroniserNotifications } from '../../services/notifications';
import { tr } from '../../i18n';

interface Donnees {
  electricite: SituationElectricite[];
  eau: SituationElectricite[];
}

const AUCUNE: Donnees = { electricite: [], eau: [] };

const lire = async (db: SqlDatabase): Promise<Donnees> => {
  const [electricite, eau] = await Promise.all([listerSituationsElectricite(db), listerSituationsElectricite(db, 'eau')]);
  void synchroniserNotifications();
  return { electricite, eau };
};

const ONGLETS: { valeur: Compteur; libelle: string }[] = [
  { valeur: 'electricite', libelle: tr`Électricité` },
  { valeur: 'eau', libelle: tr`Eau` },
];

/** Compteurs prépayés : électricité (et clients électricité seule) et eau, gérée de la même manière. */
export function ElectriciteScreen({
  onRetour,
  ouvrir,
  compteurInitial = 'electricite',
}: {
  onRetour?: () => void;
  /** Compteur à ouvrir directement. */
  ouvrir?: number;
  compteurInitial?: Compteur;
}) {
  const grande = useGrandePolice();
  const { donnees, chargement, erreur, rafraichir } = useRessource(lire, AUCUNE);
  const suivi = useSuivi();
  const [choisi, setCompteur] = useState<Compteur>(compteurInitial);
  // Un compteur que le bailleur ne gère pas n'a pas d'onglet.
  const onglets = ONGLETS.filter((o) => suivi[o.valeur]);
  const compteur = onglets.length === 1 ? onglets[0].valeur : choisi;
  const [selection, setSelection] = useState<number | null>(ouvrir ?? null);
  const [creation, setCreation] = useState(false);
  const liste = donnees[compteur];
  const alertes = liste.filter((s) => s.etat !== 'ok' && s.achetes > 0).length;
  const eau = compteur === 'eau';
  useVisite('electricite', VISITES.electricite, { pret: !chargement });
  const changer = useCallback((c: Compteur) => {
    setSelection(null);
    setCompteur(c);
  }, []);

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      {onRetour ? <BoutonRetour onPress={onRetour} /> : null}
      <EnTete
        titre={tr`Électricité et eau`}
        sousTitre={liste.length ? (alertes ? tr`${alertes} alerte(s) de stock` : tr`Tous les stocks sont suffisants`) : undefined}
      />
      {onglets.length > 1 ? <Filtres options={onglets} valeur={compteur} onChange={changer} /> : null}
      {erreur ? (
        <EtatErreur message={messageErreur(erreur, erreur.message)} onReessayer={rafraichir} />
      ) : chargement && liste.length === 0 ? (
        <Chargement />
      ) : (
        <FlatList
          data={liste}
          keyExtractor={(s) => `${s.compteur}-${s.contrat_id}`}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 110, gap: 10 }}
          ListEmptyComponent={
            eau ? (
              <EtatVide
                icone={<Droplet size={30} color={colors.primary} />}
                titre={tr`Aucun compteur d’eau suivi`}
                message={tr`Pour suivre l’eau comme l’électricité (achats, relevés, index de coupure), ouvrez la fiche du locataire, « Modifier les conditions », et indiquez le prix du m³. Eau payée au forfait : ajoutez-la plutôt dans les frais du contrat.`}
              />
            ) : (
              <EtatVide
                icone={<Zap size={30} color={colors.primary} />}
                titre={tr`Aucun compteur suivi`}
                message={tr`Le suivi apparaît dès qu’un locataire occupe un logement. Vous vendez aussi l’électricité à quelqu’un qui ne loue pas ? Ajoutez-le comme client.`}
                action={<Bouton titre={tr`Ajouter un client électricité`} variante="secondaire" onPress={() => setCreation(true)} />}
              />
            )
          }
          renderItem={({ item, index }) => (
            <Cible id={index === 0 && !eau ? 'electricite.carte' : `electricite.carte.${item.compteur}.${item.contrat_id}`}>
              <Carte onPress={() => setSelection(item.contrat_id)}>
                <View className="flex-row flex-wrap items-center gap-y-2">
                  <View className={`w-11 h-11 rounded-xl items-center justify-center ${eau ? 'bg-primary/10' : 'bg-accent/20'}`}>
                    <IconeCompteur compteur={item.compteur} size={20} color={eau ? colors.primary : colors.attention} />
                  </View>
                  <View className={`flex-1 ml-3 ${grande ? 'min-w-[60%]' : ''}`}>
                    <Text className="text-base font-semibold text-ink">{item.locataire_nom}</Text>
                    <Text className="text-sm text-muted" numberOfLines={1}>
                      {item.type_contrat === 'electricite' ? tr`Client électricité` : item.logement_reference}
                    </Text>
                  </View>
                  <View className={grande ? 'w-full items-start' : 'items-end'}>
                    {item.achetes === 0 && item.consommes === 0 ? (
                      <Badge libelle={tr`Aucun achat`} ton="neutre" />
                    ) : (
                      <Badge libelle={LIBELLES_STOCK[item.etat]} ton={tonStock(item.etat)} />
                    )}
                    <Text className="text-sm font-semibold text-ink mt-1.5">
                      {item.stock < 0 ? `−${formatQuantite(-item.stock, item.compteur)}` : formatQuantite(item.stock, item.compteur)}
                    </Text>
                    {item.achetes > 0 ? (
                      <Text className="text-xs text-muted">{tr`Coupure : ${String(item.index_coupure).replace('.', ',')}`}</Text>
                    ) : null}
                  </View>
                </View>
              </Carte>
            </Cible>
          )}
        />
      )}
      {!eau && liste.length > 0 ? (
        <BoutonFlottant cible="electricite.client" libelle={tr`Ajouter un client électricité`} onPress={() => setCreation(true)} />
      ) : null}
      <ElectriciteDetail compteur={compteur} contratId={selection} onFermer={() => setSelection(null)} onModifie={rafraichir} />
      <ClientElectriciteForm
        ouverte={creation}
        onFermer={() => setCreation(false)}
        onEnregistre={(contratId) => {
          setCreation(false);
          setCompteur('electricite');
          rafraichir();
          setSelection(contratId);
        }}
      />
    </SafeAreaView>
  );
}
