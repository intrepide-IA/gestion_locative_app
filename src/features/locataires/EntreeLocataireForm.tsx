import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { ChampDate } from '../../components/ui/ChampDate';
import { ChampIndex } from '../../components/ui/ChampIndex';
import { Feuille } from '../../components/ui/Feuille';
import { Bouton, Champ, Chargement, Choix } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { getDatabase } from '../../db/client';
import type { SqlDatabase } from '../../db/types';
import { messageErreur } from '../../domain/erreurs';
import { aujourdhui, formatDate, formatFCFA, lireMontant } from '../../domain/format';
import { dateEcheance, jourEcheanceParDefaut, premierMoisFacture } from '../../domain/echeances';
import { useRessource } from '../../hooks/useRessource';
import { listerLogements, type LogementAvecOccupant } from '../../repositories/logementRepository';
import { entrerLocataire, MOIS_AVANCE_MAX } from '../../repositories/locataireRepository';
import { LIBELLES_MODE, type ModePaiement } from '../../repositories/loyerRepository';
import { repartirVersement, type ReservationDetaillee } from '../../repositories/reservationRepository';
import { lireParametreNombre } from '../../repositories/parametresRepository';
import { ChargesEditeur, lireFrais, type LigneFrais } from './ChargesEditeur';

interface Props {
  ouverte: boolean;
  onFermer: () => void;
  /** Logement présélectionné (depuis la fiche d'un logement libre). */
  logementId?: number | null;
  /** Entrée de la personne qui a réservé : fiche préremplie, versement repris dans la caution. */
  reservation?: ReservationDetaillee | null;
  onEnregistre: (locataireId: number) => void;
}

/** Entrée d'un locataire : fiche, logement libre et conditions du contrat, enregistrés ensemble. */
export function EntreeLocataireForm({ ouverte, onFermer, logementId, reservation = null, onEnregistre }: Props) {
  return (
    <Feuille ouverte={ouverte} onFermer={onFermer} titre={reservation ? `Entrée de ${reservation.nom_complet}` : 'Nouveau locataire'}>
      <Formulaire logementInitial={logementId ?? null} reservation={reservation} onEnregistre={onEnregistre} />
    </Feuille>
  );
}

interface Contexte {
  logementsLibres: LogementAvecOccupant[];
  prixKwh: number;
  prixM3: number;
  jourEcheance: number;
}

const lireContexte = async (db: SqlDatabase): Promise<Contexte> => {
  const [logements, prixKwh, prixM3, jourEcheance] = await Promise.all([
    listerLogements(db),
    lireParametreNombre(db, 'prix_kwh_defaut'),
    lireParametreNombre(db, 'prix_m3_defaut'),
    lireParametreNombre(db, 'jour_echeance_defaut'),
  ]);
  return { logementsLibres: logements.filter((l) => l.contrat_id === null), prixKwh, prixM3, jourEcheance };
};

const MODES = (Object.keys(LIBELLES_MODE) as ModePaiement[]).map((m) => ({ valeur: m, libelle: LIBELLES_MODE[m] }));

const CONTEXTE_VIDE: Contexte = { logementsLibres: [], prixKwh: 250, prixM3: 600, jourEcheance: 5 };

function Formulaire({
  logementInitial,
  reservation,
  onEnregistre,
}: {
  logementInitial: number | null;
  reservation: ReservationDetaillee | null;
  onEnregistre: (id: number) => void;
}) {
  const { donnees: brut, chargement } = useRessource(lireContexte, CONTEXTE_VIDE);
  if (chargement) return <Chargement />;
  // Une chambre réservée n'est proposée qu'à la personne qui l'a réservée.
  const ctx = {
    ...brut,
    logementsLibres: reservation
      ? brut.logementsLibres.filter((l) => l.id === reservation.logement_id)
      : brut.logementsLibres.filter((l) => l.reservation_id === null),
  };
  if (ctx.logementsLibres.length === 0) {
    return (
      <View className="py-6">
        <Text className="text-ink font-semibold text-center">Aucun logement libre</Text>
        <Text className="text-muted text-center mt-1">
          Ajoutez un logement, ou enregistrez le départ d’un locataire, avant une nouvelle entrée. Une chambre réservée s’ouvre depuis sa
          réservation.
        </Text>
      </View>
    );
  }
  return <Champs ctx={ctx} logementInitial={logementInitial} reservation={reservation} onEnregistre={onEnregistre} />;
}

function Champs({
  ctx,
  logementInitial,
  reservation,
  onEnregistre,
}: {
  ctx: Contexte;
  logementInitial: number | null;
  reservation: ReservationDetaillee | null;
  onEnregistre: (id: number) => void;
}) {
  const initial = ctx.logementsLibres.find((l) => l.id === logementInitial) ?? (ctx.logementsLibres.length === 1 ? ctx.logementsLibres[0] : null);

  const [nom, setNom] = useState(reservation?.nom_complet ?? '');
  const [telephone, setTelephone] = useState(reservation?.telephone ?? '');
  const [piece, setPiece] = useState(reservation?.piece_identite ?? '');
  const [logementId, setLogementId] = useState<number | null>(initial?.id ?? null);
  const [dateEntree, setDateEntree] = useState(aujourdhui());
  const [loyer, setLoyer] = useState(initial ? String(initial.loyer_indicatif) : '');
  const [toilettes, setToilettes] = useState(initial ? String(initial.toilettes) : '');
  // Règle de la maison : le versement de réservation (3 mois) devient la caution de loyer.
  const [caution, setCaution] = useState(reservation ? String(reservation.montant) : '');
  const [cautionElec, setCautionElec] = useState('');
  const [cautionEau, setCautionEau] = useState('');
  const [prixKwh, setPrixKwh] = useState(String(ctx.prixKwh));
  const [jour, setJour] = useState(String(jourEcheanceParDefaut(aujourdhui())));
  const [releve, setReleve] = useState('');
  const [frais, setFrais] = useState<LigneFrais[]>([]);
  const [eau, setEau] = useState<'sans' | 'compteur'>('sans');
  const [prixM3, setPrixM3] = useState(String(ctx.prixM3));
  const [releveEau, setReleveEau] = useState('');
  const [moisAvance, setMoisAvance] = useState('');
  const [mode, setMode] = useState<ModePaiement>(reservation?.mode ?? 'especes');
  const [reference, setReference] = useState(reservation?.reference ?? '');
  // Vide tant qu'on n'y touche pas : la date du versement suit alors la date d'entrée.
  const [dateVersement, setDateVersement] = useState<string | null>(reservation?.date_versement ?? null);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreurGenerale, setErreurGenerale] = useState('');
  const [enCours, setEnCours] = useState(false);

  // Choisir un logement propose son loyer et ses toilettes (modifiables).
  const choisirLogement = useCallback(
    (id: number) => {
      setLogementId(id);
      const l = ctx.logementsLibres.find((x) => x.id === id);
      if (l) {
        setLoyer(String(l.loyer_indicatif));
        setToilettes(String(l.toilettes));
      }
    },
    [ctx.logementsLibres]
  );

  const enregistrer = async () => {
    const montants = {
      loyer: lireMontant(loyer),
      toilettes: toilettes.trim() === '' ? 0 : lireMontant(toilettes),
      caution: caution.trim() === '' ? 0 : lireMontant(caution),
      cautionElec: cautionElec.trim() === '' ? 0 : lireMontant(cautionElec),
      cautionEau: cautionEau.trim() === '' ? 0 : lireMontant(cautionEau),
      prixKwh: lireMontant(prixKwh),
      jour: lireMontant(jour),
      releve: releve.trim() === '' ? 0 : Number(releve.replace(',', '.')),
      prixM3: eau === 'compteur' ? lireMontant(prixM3) : null,
      releveEau: releveEau.trim() === '' ? 0 : Number(releveEau.replace(',', '.')),
    };
    const avance = moisAvance.trim() === '' ? 0 : lireMontant(moisAvance);
    const lecture = lireFrais(frais);
    const e: Record<string, string> = {};
    if (!nom.trim()) e.nom = 'Indiquez le nom du locataire.';
    if (logementId === null) e.logement = 'Choisissez le logement.';
    if (montants.loyer === null) e.loyer = 'Montant en FCFA, chiffres uniquement.';
    if (montants.toilettes === null) e.toilettes = 'Montant en FCFA, chiffres uniquement.';
    if (montants.caution === null) e.caution = 'Montant en FCFA, chiffres uniquement.';
    if (montants.cautionElec === null) e.cautionElec = 'Montant en FCFA, chiffres uniquement.';
    if (montants.cautionEau === null) e.cautionEau = 'Montant en FCFA, chiffres uniquement.';
    if (avance === null || avance > MOIS_AVANCE_MAX) e.moisAvance = `Un nombre de mois, ${MOIS_AVANCE_MAX} au plus.`;
    if (!montants.prixKwh) e.prixKwh = 'Prix en FCFA, supérieur à 0.';
    if (montants.jour === null || montants.jour < 1 || montants.jour > 28) e.jour = 'Un jour entre 1 et 28.';
    if (!Number.isFinite(montants.releve) || montants.releve < 0) e.releve = 'Index du compteur invalide.';
    if (eau === 'compteur' && !montants.prixM3) e.prixM3 = 'Prix en FCFA, supérieur à 0.';
    if (eau === 'compteur' && (!Number.isFinite(montants.releveEau) || montants.releveEau < 0)) e.releveEau = 'Index du compteur invalide.';
    if ('erreur' in lecture) e.frais = lecture.erreur;
    setErreurs(e);
    if (Object.keys(e).length || 'erreur' in lecture) return;

    setEnCours(true);
    setErreurGenerale('');
    try {
      const { locataireId } = await entrerLocataire(
        await getDatabase(),
        { nom_complet: nom, telephone, piece_identite: piece },
        logementId!,
        {
          date_debut: dateEntree,
          loyer: montants.loyer!,
          toilettes: montants.toilettes!,
          caution: montants.caution!,
          caution_electricite: montants.cautionElec!,
          caution_eau: montants.cautionEau!,
          prix_kwh: montants.prixKwh!,
          jour_echeance: montants.jour!,
          releve_initial: montants.releve,
          charges: lecture.charges,
          prix_m3: montants.prixM3,
          releve_initial_eau: montants.releveEau,
        },
        undefined,
        { reservationId: reservation?.id ?? null, versement: { date: dateVersement ?? dateEntree, mode, reference, moisAvance: avance! } }
      );
      onEnregistre(locataireId);
    } catch (error) {
      setErreurGenerale(messageErreur(error, 'Enregistrement impossible.'));
      setEnCours(false);
    }
  };

  return (
    <>
      <Text className="text-base font-bold text-ink tracking-[-0.2px]">Locataire</Text>
      <Champ libelle="Nom complet" obligatoire value={nom} onChangeText={setNom} erreur={erreurs.nom} placeholder="Ex. Awa Houngbo" />
      <Champ libelle="Téléphone (WhatsApp)" value={telephone} onChangeText={setTelephone} keyboardType="phone-pad" placeholder="01 XX XX XX XX" />
      <Champ libelle="Pièce d’identité" value={piece} onChangeText={setPiece} placeholder="N° CNI ou passeport (facultatif)" />

      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">Logement</Text>
      <Choix
        libelle="Logement libre"
        options={ctx.logementsLibres.map((l) => ({ valeur: l.id, libelle: l.reference, detail: formatFCFA(l.loyer_indicatif) }))}
        valeur={logementId}
        onChange={choisirLogement}
        erreur={erreurs.logement}
      />

      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">Contrat</Text>
      <ChampDate
        libelle="Date d’entrée (remise des clés)"
        valeur={dateEntree}
        onChange={(d) => {
          setDateEntree(d);
          setJour(String(jourEcheanceParDefaut(d)));
        }}
      />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Champ libelle="Loyer (FCFA)" obligatoire value={loyer} onChangeText={setLoyer} keyboardType="number-pad" erreur={erreurs.loyer} />
        </View>
        <View className="flex-1">
          <Champ libelle="Toilettes (FCFA)" value={toilettes} onChangeText={setToilettes} keyboardType="number-pad" erreur={erreurs.toilettes} />
        </View>
      </View>
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Champ libelle="Caution loyer (FCFA)" value={caution} onChangeText={setCaution} keyboardType="number-pad" placeholder="0" erreur={erreurs.caution} />
        </View>
        <View className="flex-1">
          <Champ libelle="Échéance (jour)" value={jour} onChangeText={setJour} keyboardType="number-pad" erreur={erreurs.jour} />
        </View>
      </View>
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Champ
            libelle="Caution électricité"
            value={cautionElec}
            onChangeText={setCautionElec}
            keyboardType="number-pad"
            placeholder="0"
            erreur={erreurs.cautionElec}
          />
        </View>
        <View className="flex-1">
          <Champ libelle="Caution eau" value={cautionEau} onChangeText={setCautionEau} keyboardType="number-pad" placeholder="0" erreur={erreurs.cautionEau} />
        </View>
      </View>
      <Text className="text-muted text-xs -mt-2">Cautions électricité et eau : facultatives, si vous les demandez en plus de la caution de loyer.</Text>
      <View className="flex-row gap-3">
        <View className="flex-1">
          <Champ libelle="Prix du kWh (FCFA)" value={prixKwh} onChangeText={setPrixKwh} keyboardType="number-pad" erreur={erreurs.prixKwh} />
        </View>
      </View>
      <ChampIndex
        libelle="Index du compteur d’électricité"
        valeur={releve}
        onChange={setReleve}
        compteur="electricite"
        indexPrecedent={null}
        placeholder="0"
        erreur={erreurs.releve}
      />

      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">Frais en plus du loyer</Text>
      <ChargesEditeur lignes={frais} onChange={setFrais} />
      {erreurs.frais ? <Text className="text-danger text-xs">{erreurs.frais}</Text> : null}

      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">Eau</Text>
      <Choix
        libelle=""
        options={[
          { valeur: 'sans', libelle: 'Sans compteur', detail: 'Rien, ou forfait dans les frais' },
          { valeur: 'compteur', libelle: 'Au compteur', detail: 'Comme l’électricité' },
        ]}
        valeur={eau}
        onChange={setEau}
      />
      {eau === 'compteur' ? (
        <>
          <Champ libelle="Prix du m³ (FCFA)" value={prixM3} onChangeText={setPrixM3} keyboardType="number-pad" erreur={erreurs.prixM3} />
          <ChampIndex
            libelle="Index du compteur d’eau"
            valeur={releveEau}
            onChange={setReleveEau}
            compteur="eau"
            indexPrecedent={null}
            placeholder="0"
            erreur={erreurs.releveEau}
          />
        </>
      ) : null}
      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">Versement à l’entrée</Text>
      <Champ
        libelle="Loyers payés d’avance (mois)"
        value={moisAvance}
        onChangeText={setMoisAvance}
        keyboardType="number-pad"
        placeholder="0"
        erreur={erreurs.moisAvance}
      />
      <ChampDate libelle="Date du versement" valeur={dateVersement ?? dateEntree} onChange={setDateVersement} />
      <Choix libelle="Moyen de paiement" options={MODES} valeur={mode} onChange={setMode} />
      <Champ
        libelle="Référence"
        value={reference}
        onChangeText={setReference}
        placeholder={mode === 'cheque' ? 'N° du chèque et banque' : 'N° de transaction (facultatif)'}
      />
      {reservation ? (
        <RepriseVersement
          versement={reservation.montant}
          numero={reservation.numero}
          cautions={[caution, cautionElec, cautionEau].reduce((s, v) => s + (lireMontant(v) ?? 0), 0) + lireFraisCautions(frais)}
        />
      ) : null}
      <PremierLoyer dateEntree={dateEntree} jour={jour} />
      {erreurGenerale ? <Text className="text-danger text-center">{erreurGenerale}</Text> : null}
      <Bouton titre="Enregistrer l’entrée" onPress={enregistrer} chargement={enCours} />
    </>
  );
}

/** Cautions des frais saisis (lignes valides seulement). */
function lireFraisCautions(frais: LigneFrais[]): number {
  const lecture = lireFrais(frais);
  return 'erreur' in lecture ? 0 : lecture.charges.reduce((s, c) => s + c.caution, 0);
}

/** Ce que devient le versement de la réservation : caution, avance sur les loyers, ou complément à demander. */
function RepriseVersement({ versement, numero, cautions }: { versement: number; numero: string; cautions: number }) {
  const { caution, avance, resteCaution } = repartirVersement(versement, cautions);
  return (
    <View className="bg-primary/10 rounded-xl px-4 py-3 gap-1">
      <Text className="text-ink text-sm">
        Versement de la réservation ({numero}) : <Text className="font-bold">{formatFCFA(versement)}</Text>
      </Text>
      <Text className="text-ink text-sm">• Repris dans les cautions : {formatFCFA(caution)}</Text>
      {avance > 0 ? <Text className="text-ink text-sm">• Gardé en avance sur les loyers : {formatFCFA(avance)} (un reçu est créé)</Text> : null}
      {resteCaution > 0 ? (
        <Text className="text-attention text-sm font-semibold">• Reste à encaisser pour les cautions : {formatFCFA(resteCaution)}</Text>
      ) : null}
    </View>
  );
}

/** Rappel de la règle : caution à l'entrée, premier loyer le mois suivant. */
function PremierLoyer({ dateEntree, jour }: { dateEntree: string; jour: string }) {
  const j = Number(jour);
  if (!Number.isInteger(j) || j < 1 || j > 28) return null;
  const [annee, mois] = premierMoisFacture(dateEntree).split('-').map(Number);
  return (
    <View className="bg-primary/10 rounded-xl px-4 py-3">
      <Text className="text-ink text-sm">
        La caution est versée à l’entrée. Premier loyer dû le{' '}
        <Text className="font-bold text-primary">{formatDate(dateEcheance(annee, mois, j, dateEntree))}</Text>, puis le {j} de chaque mois.
      </Text>
    </View>
  );
}
