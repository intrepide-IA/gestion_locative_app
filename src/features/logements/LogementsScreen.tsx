import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BookmarkPlus, ChevronRight, House, Pencil, Trash2, UserPlus, UserRound, Wallet, Zap } from 'lucide-react-native';

import { BoutonsContact } from '../../components/ui/Contact';
import { Cible, useVisite, useVisiteSi } from '../../components/visite/Visite';
import { VISITES } from '../../components/visite/visites';
import { Feuille, useDefilerFeuille } from '../../components/ui/Feuille';
import { confirmer, informer } from '../../components/ui/confirmer';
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
  LigneInfo,
  PastilleIcone,
} from '../../components/ui/kit';
import { OutilsEnTete } from '../../components/navigation/OutilsEnTete';
import { PastillesSituation } from '../../components/ui/Situation';
import { Text } from '../../components/ui/Text';
import { getDatabase } from '../../db/client';
import type { SqlDatabase } from '../../db/types';
import { messageErreur } from '../../domain/erreurs';
import { aujourdhui, formatDate, formatFCFA, formatMois } from '../../domain/format';
import { useRessource } from '../../hooks/useRessource';
import {
  LIBELLES_TYPE_LOGEMENT,
  listerLogements,
  retirerLogement,
  type LogementAvecOccupant,
} from '../../repositories/logementRepository';
import { echeancierDuLocataire, situationLocataire } from '../../repositories/loyerRepository';
import { listerSituations } from '../../repositories/rappelsRepository';
import type { SituationContrat } from '../../domain/rappels';
import { colors } from '../../theme/colors';
import { ElectriciteDetail } from '../electricite/ElectriciteDetail';
import { EntreeLocataireForm } from '../locataires/EntreeLocataireForm';
import { LocataireDetail } from '../locataires/LocataireDetail';
import { PaiementForm } from '../loyers/PaiementForm';
import { LogementForm } from './LogementForm';
import { AnnulationReservationForm, ReservationEnCours, ReservationForm } from './Reservation';
import type { ReservationDetaillee } from '../../repositories/reservationRepository';

type Filtre = 'tous' | 'occupes' | 'libres' | 'reserves' | 'retard' | 'attention';

const AUCUN: LogementAvecOccupant[] = [];
const AUCUNE_SITUATION = new Map<number, SituationContrat>();
const lireSituations = (db: SqlDatabase) => listerSituations(db, aujourdhui());

export function LogementsScreen() {
  const { donnees: logements, chargement, erreur, rafraichir: rafraichirLogements } = useRessource(listerLogements, AUCUN);
  const { donnees: situations, rafraichir: rafraichirSituations } = useRessource(lireSituations, AUCUNE_SITUATION);
  const rafraichir = () => {
    rafraichirLogements();
    rafraichirSituations();
  };
  const niveau = (l: LogementAvecOccupant) => (l.contrat_id !== null ? situations.get(l.contrat_id)?.niveau : undefined);
  const [recherche, setRecherche] = useState('');
  const [filtreChoisi, setFiltre] = useState<Filtre>('tous');
  const [creation, setCreation] = useState(false);
  const [selection, setSelection] = useState<LogementAvecOccupant | null>(null);
  const [edition, setEdition] = useState<LogementAvecOccupant | null>(null);
  const [attribution, setAttribution] = useState<number | null>(null);
  // Accès direct depuis la chambre : fiche du locataire, encaissement, électricité.
  const [fiche, setFiche] = useState<number | null>(null);
  const [encaisser, setEncaisser] = useState<{ id: number; nom: string; du: number } | null>(null);
  const [electricite, setElectricite] = useState<number | null>(null);
  // Réservation : nouvelle, entrée de la personne qui a réservé, annulation.
  const [reserver, setReserver] = useState<{ id: number; reference: string; loyerMensuel: number } | null>(null);
  const [entreeReservee, setEntreeReservee] = useState<ReservationDetaillee | null>(null);
  const [annulation, setAnnulation] = useState<ReservationDetaillee | null>(null);

  const occupes = logements.filter((l) => l.contrat_id !== null).length;
  const reserves = logements.filter((l) => l.contrat_id === null && l.reservation_id !== null).length;
  const libres = logements.length - occupes - reserves;
  // Le filtre « Réservés » disparaît quand il n'y a plus de réservation : on revient alors à « Tous ».
  const filtre: Filtre = filtreChoisi === 'reserves' && reserves === 0 ? 'tous' : filtreChoisi;
  const enRetard = logements.filter((l) => niveau(l) === 'retard').length;
  const aSurveiller = logements.filter((l) => niveau(l) === 'attention').length;
  useVisite('logements', VISITES.logements, { pret: !chargement });
  const visibles = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return logements.filter((l) => {
      if (filtre === 'occupes' && l.contrat_id === null) return false;
      if (filtre === 'libres' && (l.contrat_id !== null || l.reservation_id !== null)) return false;
      if (filtre === 'reserves' && (l.contrat_id !== null || l.reservation_id === null)) return false;
      if ((filtre === 'retard' || filtre === 'attention') && niveau(l) !== filtre) return false;
      return (
        !q ||
        l.reference.toLowerCase().includes(q) ||
        (l.locataire_nom ?? '').toLowerCase().includes(q) ||
        (l.reservation_nom ?? '').toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logements, recherche, filtre, situations]);

  const retirer = async (l: LogementAvecOccupant) => {
    const ok = await confirmer(
      'Retirer ce logement ?',
      'S’il a un historique (anciens contrats), il sera archivé et son historique conservé. Sinon il sera supprimé.',
      'Retirer',
      true
    );
    if (!ok) return;
    try {
      const resultat = await retirerLogement(await getDatabase(), l.id);
      setSelection(null);
      rafraichir();
      informer('Logement retiré', resultat === 'archive' ? 'Le logement est archivé, son historique est conservé.' : 'Le logement a été supprimé.');
    } catch (error) {
      informer('Impossible de retirer', messageErreur(error));
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top']}>
      <EnTete
        outils={<OutilsEnTete cible="logements.outils" />}
        titre="Logements"
        sousTitre={
          logements.length
            ? `${logements.length} logement(s) · ${occupes} occupé(s) · ${libres} libre(s)${reserves ? ` · ${reserves} réservé(s)` : ''}${enRetard ? ` · ${enRetard} en retard` : ''}`
            : undefined
        }
      />
      {logements.length > 0 ? (
        <>
          <BarreRecherche valeur={recherche} onChange={setRecherche} placeholder="Rechercher un logement ou un locataire…" />
          <Cible id="logements.filtres">
          <Filtres
            options={[
              { valeur: 'tous', libelle: `Tous (${logements.length})` },
              { valeur: 'occupes', libelle: `Occupés (${occupes})` },
              { valeur: 'libres', libelle: `Libres (${libres})` },
              ...(reserves ? [{ valeur: 'reserves' as Filtre, libelle: `Réservés (${reserves})` }] : []),
              { valeur: 'retard', libelle: `En retard (${enRetard})` },
              { valeur: 'attention', libelle: `À surveiller (${aSurveiller})` },
            ]}
            valeur={filtre}
            onChange={setFiltre}
          />
          </Cible>
        </>
      ) : null}

      {erreur ? (
        <EtatErreur message={messageErreur(erreur, erreur.message)} onReessayer={rafraichir} />
      ) : chargement && logements.length === 0 ? (
        <Chargement />
      ) : (
        <FlatList
          data={visibles}
          keyExtractor={(l) => String(l.id)}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 110, gap: 10 }}
          ListEmptyComponent={
            logements.length === 0 ? (
              <EtatVide
                icone={<House size={30} color={colors.primary} />}
                titre="Aucun logement"
                message="Ajoutez les chambres et appartements de votre maison pour commencer."
                action={<Bouton titre="Ajouter un logement" onPress={() => setCreation(true)} />}
              />
            ) : (
              <Text className="text-muted text-center py-10">Aucun logement ne correspond.</Text>
            )
          }
          renderItem={({ item }) => (
            <CarteLogement
              logement={item}
              situation={item.contrat_id !== null ? situations.get(item.contrat_id) : undefined}
              premierOccupe={item.locataire_id !== null && visibles.find((l) => l.locataire_id !== null)?.id === item.id}
              onPress={() => setSelection(item)}
              onLocataire={item.locataire_id ? () => setFiche(item.locataire_id) : undefined}
            />
          )}
        />
      )}

      {logements.length > 0 ? <BoutonFlottant cible="logements.ajouter" libelle="Ajouter un logement" onPress={() => setCreation(true)} /> : null}

      <LogementForm
        ouverte={creation || edition !== null}
        logement={edition}
        onFermer={() => {
          setCreation(false);
          setEdition(null);
        }}
        onEnregistre={() => {
          setCreation(false);
          setEdition(null);
          rafraichir();
        }}
      />

      <Feuille ouverte={selection !== null} onFermer={() => setSelection(null)} titre={selection?.reference ?? ''}>
        {selection ? (
          <DetailLogement
            logement={selection}
            onModifier={() => {
              setEdition(selection);
              setSelection(null);
            }}
            onAttribuer={() => {
              setAttribution(selection.id);
              setSelection(null);
            }}
            onRetirer={() => retirer(selection)}
            onFiche={(id) => {
              setSelection(null);
              setFiche(id);
            }}
            onEncaisser={(l) => {
              setSelection(null);
              setEncaisser(l);
            }}
            onElectricite={(contratId) => {
              setSelection(null);
              setElectricite(contratId);
            }}
            onReserver={() => {
              setReserver({ id: selection.id, reference: selection.reference, loyerMensuel: selection.loyer_indicatif + selection.toilettes });
              setSelection(null);
            }}
            onEntrerReservation={(r) => {
              setSelection(null);
              setEntreeReservee(r);
            }}
            onAnnulerReservation={(r) => {
              setSelection(null);
              setAnnulation(r);
            }}
          />
        ) : null}
      </Feuille>

      <LocataireDetail locataireId={fiche} onFermer={() => setFiche(null)} onModifie={rafraichir} />
      <ElectriciteDetail contratId={electricite} onFermer={() => setElectricite(null)} onModifie={rafraichir} />
      <PaiementForm
        ouverte={encaisser !== null}
        locataire={encaisser ? { id: encaisser.id, nom: encaisser.nom } : null}
        montantSuggere={encaisser?.du ?? 0}
        onFermer={() => setEncaisser(null)}
        onEnregistre={() => {
          setEncaisser(null);
          rafraichir();
        }}
      />

      <EntreeLocataireForm
        ouverte={attribution !== null || entreeReservee !== null}
        logementId={entreeReservee?.logement_id ?? attribution}
        reservation={entreeReservee}
        onFermer={() => {
          setAttribution(null);
          setEntreeReservee(null);
        }}
        onEnregistre={() => {
          setAttribution(null);
          setEntreeReservee(null);
          rafraichir();
        }}
      />

      <ReservationForm logement={reserver} onFermer={() => setReserver(null)} onEnregistre={rafraichir} />
      <AnnulationReservationForm
        reservation={annulation}
        onFermer={() => setAnnulation(null)}
        onAnnulee={() => {
          setAnnulation(null);
          rafraichir();
          informer('Réservation annulée', 'La chambre est de nouveau libre.');
        }}
      />
    </SafeAreaView>
  );
}

/** Carte d'un logement : touche = détail du logement ; bandeau du bas = fiche du locataire (deux zones distinctes). */
function CarteLogement({
  logement,
  situation,
  premierOccupe,
  onPress,
  onLocataire,
}: {
  logement: LogementAvecOccupant;
  situation?: SituationContrat;
  premierOccupe: boolean;
  onPress: () => void;
  onLocataire?: () => void;
}) {
  const occupe = logement.contrat_id !== null;
  const reserve = !occupe && logement.reservation_id !== null;
  const loyer = occupe ? (logement.loyer_contrat ?? 0) + (logement.toilettes_contrat ?? 0) : logement.loyer_indicatif + logement.toilettes;
  return (
    <Cible id={premierOccupe ? 'logements.carte' : `logements.carte.${logement.id}`}>
    <View className="bg-white rounded-2xl border border-border overflow-hidden">
      <Pressable onPress={onPress} accessibilityRole="button" className="p-4 active:bg-background">
        <View className="flex-row items-center">
          <PastilleIcone ton={occupe ? 'vert' : reserve ? 'gris' : 'jaune'}>
            <House size={22} color={occupe ? colors.white : reserve ? colors.primary : colors.attention} />
          </PastilleIcone>
          <View className="flex-1 ml-3">
            <Text className="text-base font-semibold text-ink">{logement.reference}</Text>
            <Text className="text-sm text-muted" numberOfLines={1}>
              {occupe ? logement.locataire_nom : reserve ? `Réservé par ${logement.reservation_nom}` : LIBELLES_TYPE_LOGEMENT[logement.type]}
            </Text>
          </View>
          <View className="items-end">
            <Badge libelle={occupe ? 'Occupé' : reserve ? 'Réservé' : 'Libre'} ton={occupe ? 'succes' : reserve ? 'info' : 'attention'} />
            <Text className="text-sm font-semibold text-ink mt-1.5">{formatFCFA(loyer)}</Text>
          </View>
        </View>
        <PastillesSituation situation={situation} />
      </Pressable>
      {occupe && onLocataire ? (
        <Cible id={premierOccupe ? 'logements.fiche' : `logements.fiche.${logement.id}`}>
        <Pressable
          onPress={onLocataire}
          accessibilityRole="button"
          accessibilityLabel={`Fiche de ${logement.locataire_nom ?? 'locataire'}`}
          className="flex-row items-center px-4 py-2.5 border-t border-border active:bg-background"
        >
          <UserRound size={16} color={colors.primary} />
          <Text className="flex-1 ml-2 text-sm text-primary font-medium" numberOfLines={1}>
            Fiche de {logement.locataire_nom}
          </Text>
          <ChevronRight size={16} color={colors.primary} />
        </Pressable>
        </Cible>
      ) : null}
    </View>
    </Cible>
  );
}

function DetailLogement({
  logement,
  onModifier,
  onAttribuer,
  onRetirer,
  onFiche,
  onEncaisser,
  onElectricite,
  onReserver,
  onEntrerReservation,
  onAnnulerReservation,
}: {
  logement: LogementAvecOccupant;
  onModifier: () => void;
  onAttribuer: () => void;
  onRetirer: () => void;
  onFiche: (locataireId: number) => void;
  onEncaisser: (l: { id: number; nom: string; du: number }) => void;
  onElectricite: (contratId: number) => void;
  onReserver: () => void;
  onEntrerReservation: (r: ReservationDetaillee) => void;
  onAnnulerReservation: (r: ReservationDetaillee) => void;
}) {
  const occupe = logement.contrat_id !== null && logement.locataire_id !== null;
  const reserve = !occupe && logement.reservation_id !== null;
  return (
    <>
      <Carte>
        <LigneInfo libelle="Type" valeur={LIBELLES_TYPE_LOGEMENT[logement.type]} />
        <LigneInfo
          libelle="Statut"
          valeur={<Badge libelle={occupe ? 'Occupé' : reserve ? 'Réservé' : 'Libre'} ton={occupe ? 'succes' : reserve ? 'info' : 'attention'} />}
        />
        <LigneInfo libelle="Loyer proposé" valeur={formatFCFA(logement.loyer_indicatif)} />
        <LigneInfo libelle="Toilettes" valeur={formatFCFA(logement.toilettes)} />
        {logement.description ? <Text className="text-muted pt-3">{logement.description}</Text> : null}
      </Carte>
      {occupe ? (
        <Occupant logement={logement} onFiche={onFiche} onEncaisser={onEncaisser} onElectricite={onElectricite} />
      ) : reserve ? (
        <ReservationEnCours logementId={logement.id} onEntrer={onEntrerReservation} onAnnuler={onAnnulerReservation} />
      ) : (
        <>
          <Bouton titre="Attribuer à un locataire" icone={<UserPlus size={18} color={colors.white} />} onPress={onAttribuer} />
          <Bouton
            titre="Réserver la chambre"
            variante="secondaire"
            icone={<BookmarkPlus size={18} color={colors.primary} />}
            onPress={onReserver}
          />
        </>
      )}
      <Bouton titre="Modifier le logement" variante="secondaire" icone={<Pencil size={18} color={colors.primary} />} onPress={onModifier} />
      {!occupe && !reserve ? (
        <Bouton titre="Retirer ce logement" variante="danger" icone={<Trash2 size={18} color={colors.danger} />} onPress={onRetirer} />
      ) : null}
    </>
  );
}

/** Locataire de la chambre : situation des paiements et accès direct à sa fiche, à l'encaissement et à l'électricité. */
function Occupant({
  logement,
  onFiche,
  onEncaisser,
  onElectricite,
}: {
  logement: LogementAvecOccupant;
  onFiche: (locataireId: number) => void;
  onEncaisser: (l: { id: number; nom: string; du: number }) => void;
  onElectricite: (contratId: number) => void;
}) {
  const locataireId = logement.locataire_id!;
  const lire = useCallback(
    async (db: SqlDatabase) => {
      const [situation, echeancier] = await Promise.all([
        situationLocataire(db, locataireId),
        echeancierDuLocataire(db, locataireId, aujourdhui(), 1),
      ]);
      return { situation, payeJusqua: echeancier.payeJusqua, prochain: echeancier.prochain };
    },
    [locataireId]
  );
  const { donnees, chargement } = useRessource(lire, null);
  const nom = logement.locataire_nom ?? '';
  useVisiteSi('chambre', VISITES.chambre, donnees !== null, useDefilerFeuille());
  return (
    <>
      <Cible id="chambre.locataire">
      <Carte onPress={() => onFiche(locataireId)}>
        <View className="flex-row items-center">
          <View className="flex-1">
            <Text className="text-xs font-bold text-muted uppercase tracking-wider mb-1">Locataire</Text>
            <Text className="text-base font-semibold text-ink">{nom}</Text>
            {logement.locataire_telephone ? <Text className="text-muted">{logement.locataire_telephone}</Text> : null}
          </View>
          <ChevronRight size={20} color={colors.muted} />
        </View>
        <View className="mt-2">
          <LigneInfo libelle="Loyer du contrat" valeur={`${formatFCFA((logement.loyer_contrat ?? 0) + (logement.toilettes_contrat ?? 0))} / mois`} />
          {chargement && !donnees ? (
            <Chargement />
          ) : donnees ? (
            <>
              <LigneInfo
                libelle="Reste à payer"
                valeur={
                  <Text className={`font-bold ${donnees.situation.dette > 0 ? 'text-danger' : 'text-primary'}`}>{formatFCFA(donnees.situation.dette)}</Text>
                }
              />
              {donnees.situation.credit > 0 ? <LigneInfo libelle="Avance" valeur={formatFCFA(donnees.situation.credit)} /> : null}
              <LigneInfo
                libelle="Payé jusqu’à"
                valeur={donnees.payeJusqua ? formatMois(donnees.payeJusqua.mois, donnees.payeJusqua.annee) : 'Aucun mois'}
              />
              {donnees.prochain ? (
                <LigneInfo
                  libelle={donnees.prochain.enRetard ? 'En retard depuis' : 'Prochain paiement'}
                  valeur={`${formatDate(donnees.prochain.date)} · ${formatFCFA(donnees.prochain.montant)}`}
                />
              ) : null}
            </>
          ) : null}
        </View>
      </Carte>
      </Cible>
      <Cible id="chambre.contact">
        <BoutonsContact telephone={logement.locataire_telephone} />
      </Cible>
      <Bouton titre="Voir la fiche du locataire" icone={<UserRound size={18} color={colors.white} />} onPress={() => onFiche(locataireId)} />
      <Cible id="chambre.encaisser">
      <Bouton
        titre="Encaisser un paiement"
        variante="secondaire"
        icone={<Wallet size={18} color={colors.primary} />}
        onPress={() => onEncaisser({ id: locataireId, nom, du: donnees?.situation.dette ?? 0 })}
      />
      </Cible>
      <Cible id="chambre.electricite">
        <Bouton
          titre="Électricité de la chambre"
          variante="secondaire"
          icone={<Zap size={18} color={colors.primary} />}
          onPress={() => onElectricite(logement.contrat_id!)}
        />
      </Cible>
    </>
  );
}
