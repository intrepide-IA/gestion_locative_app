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
import { aujourdhui, formatFCFA, lireMontant } from '../../domain/format';
import { jourEcheanceParDefaut } from '../../domain/echeances';
import { useRessource } from '../../hooks/useRessource';
import { listerLogements, type LogementAvecOccupant } from '../../repositories/logementRepository';
import { entrerLocataire, MOIS_AVANCE_MAX } from '../../repositories/locataireRepository';
import { LIBELLES_MODE, type ModePaiement } from '../../repositories/loyerRepository';
import { repartirVersement, type ReservationDetaillee } from '../../repositories/reservationRepository';
import { lireParametreNombre, lireSuivi } from '../../repositories/parametresRepository';
import type { Langue } from '../../i18n';
import { ChoixCalendrier, lireCalendrier, type SaisieCalendrier } from './ChoixCalendrier';
import { ChoixLangue } from './ChoixLangue';
import { ChargesEditeur, lireFrais, type LigneFrais } from './ChargesEditeur';
import { tr } from '../../i18n';
import { Rangee } from '../../components/ui/Rangee';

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
    <Feuille ouverte={ouverte} onFermer={onFermer} titre={reservation ? tr`Entrée de ${reservation.nom_complet}` : tr`Nouveau locataire`}>
      <Formulaire logementInitial={logementId ?? null} reservation={reservation} onEnregistre={onEnregistre} />
    </Feuille>
  );
}

interface Contexte {
  logementsLibres: LogementAvecOccupant[];
  prixKwh: number;
  prixM3: number;
  /** Jour de paiement commun à tous les locataires ; 0 : chacun le sien. */
  jourCommun: number;
  suiviElectricite: boolean;
  suiviEau: boolean;
}

const lireContexte = async (db: SqlDatabase): Promise<Contexte> => {
  const [logements, prixKwh, prixM3, jourCommun, suivi] = await Promise.all([
    listerLogements(db),
    lireParametreNombre(db, 'prix_kwh_defaut'),
    lireParametreNombre(db, 'prix_m3_defaut'),
    lireParametreNombre(db, 'jour_commun'),
    lireSuivi(db),
  ]);
  return { logementsLibres: logements.filter((l) => l.contrat_id === null), prixKwh, prixM3, jourCommun, suiviElectricite: suivi.electricite, suiviEau: suivi.eau };
};

const MODES = (Object.keys(LIBELLES_MODE) as ModePaiement[]).map((m) => ({ valeur: m, libelle: LIBELLES_MODE[m] }));

const CONTEXTE_VIDE: Contexte = { logementsLibres: [], prixKwh: 250, prixM3: 600, jourCommun: 0, suiviElectricite: true, suiviEau: true };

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
        <Text className="text-ink font-semibold text-center">{tr`Aucun logement libre`}</Text>
        <Text className="text-muted text-center mt-1">
          {tr`Ajoutez un logement, ou enregistrez le départ d’un locataire, avant une nouvelle entrée. Une chambre réservée s’ouvre depuis sa réservation.`}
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
  const [langue, setLangue] = useState<Langue>('fr');
  const [logementId, setLogementId] = useState<number | null>(initial?.id ?? null);
  const [dateEntree, setDateEntree] = useState(aujourdhui());
  const [loyer, setLoyer] = useState(initial ? String(initial.loyer_indicatif) : '');
  const [toilettes, setToilettes] = useState(initial ? String(initial.toilettes) : '');
  // Règle de la maison : le versement de réservation (3 mois) devient la caution de loyer.
  const [caution, setCaution] = useState(reservation ? String(reservation.montant) : '');
  const [cautionElec, setCautionElec] = useState('');
  const [cautionEau, setCautionEau] = useState('');
  const [prixKwh, setPrixKwh] = useState(String(ctx.prixKwh));
  const [calendrier, setCalendrier] = useState<SaisieCalendrier>({
    jour: String(ctx.jourCommun || jourEcheanceParDefaut(aujourdhui())),
    premier: null,
    periode: 'offerte',
    montant: null,
  });
  const [periodePayee, setPeriodePayee] = useState<'oui' | 'non'>('oui');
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

  const fraisLus = lireFrais(frais);
  const mensuel =
    (lireMontant(loyer) ?? 0) + (lireMontant(toilettes) ?? 0) + ('erreur' in fraisLus ? 0 : fraisLus.charges.reduce((s, c) => s + c.montant, 0));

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
      releve: releve.trim() === '' ? 0 : Number(releve.replace(',', '.')),
      prixM3: eau === 'compteur' ? lireMontant(prixM3) : null,
      releveEau: releveEau.trim() === '' ? 0 : Number(releveEau.replace(',', '.')),
    };
    const avance = moisAvance.trim() === '' ? 0 : lireMontant(moisAvance);
    const lecture = lireFrais(frais);
    const cal = lireCalendrier(calendrier, dateEntree, mensuel);
    const e: Record<string, string> = {};
    if (!nom.trim()) e.nom = tr`Indiquez le nom du locataire.`;
    if (logementId === null) e.logement = tr`Choisissez le logement.`;
    if (montants.loyer === null) e.loyer = tr`Montant en FCFA, chiffres uniquement.`;
    if (montants.toilettes === null) e.toilettes = tr`Montant en FCFA, chiffres uniquement.`;
    if (montants.caution === null) e.caution = tr`Montant en FCFA, chiffres uniquement.`;
    if (montants.cautionElec === null) e.cautionElec = tr`Montant en FCFA, chiffres uniquement.`;
    if (montants.cautionEau === null) e.cautionEau = tr`Montant en FCFA, chiffres uniquement.`;
    if (avance === null || avance > MOIS_AVANCE_MAX) e.moisAvance = tr`Un nombre de mois, ${MOIS_AVANCE_MAX} au plus.`;
    if (!montants.prixKwh) e.prixKwh = tr`Prix en FCFA, supérieur à 0.`;
    if ('erreur' in cal) e.jour = cal.erreur;
    if (!Number.isFinite(montants.releve) || montants.releve < 0) e.releve = tr`Index du compteur invalide.`;
    if (eau === 'compteur' && !montants.prixM3) e.prixM3 = tr`Prix en FCFA, supérieur à 0.`;
    if (eau === 'compteur' && (!Number.isFinite(montants.releveEau) || montants.releveEau < 0)) e.releveEau = tr`Index du compteur invalide.`;
    if ('erreur' in lecture) e.frais = lecture.erreur;
    setErreurs(e);
    if (Object.keys(e).length || 'erreur' in lecture || 'erreur' in cal) return;

    setEnCours(true);
    setErreurGenerale('');
    try {
      const { locataireId } = await entrerLocataire(
        await getDatabase(),
        { nom_complet: nom, telephone, piece_identite: piece, langue },
        logementId!,
        {
          date_debut: dateEntree,
          loyer: montants.loyer!,
          toilettes: montants.toilettes!,
          caution: montants.caution!,
          caution_electricite: montants.cautionElec!,
          caution_eau: montants.cautionEau!,
          prix_kwh: montants.prixKwh!,
          ...cal,
          releve_initial: montants.releve,
          charges: lecture.charges,
          prix_m3: montants.prixM3,
          releve_initial_eau: montants.releveEau,
        },
        undefined,
        { reservationId: reservation?.id ?? null, versement: { date: dateVersement ?? dateEntree, mode, reference, moisAvance: avance!, periodePayee: cal.entree_montant > 0 && periodePayee === 'oui' } }
      );
      onEnregistre(locataireId);
    } catch (error) {
      setErreurGenerale(messageErreur(error, tr`Enregistrement impossible.`));
      setEnCours(false);
    }
  };

  return (
    <>
      <Text className="text-base font-bold text-ink tracking-[-0.2px]">{tr`Locataire`}</Text>
      <Champ libelle={tr`Nom complet`} obligatoire value={nom} onChangeText={setNom} erreur={erreurs.nom} placeholder={tr`Ex. Awa Houngbo`} />
      <Champ libelle={tr`Téléphone (WhatsApp)`} value={telephone} onChangeText={setTelephone} keyboardType="phone-pad" placeholder={tr`01 XX XX XX XX`} />
      <Champ libelle={tr`Pièce d’identité`} value={piece} onChangeText={setPiece} placeholder={tr`N° CNI ou passeport (facultatif)`} />
      <ChoixLangue valeur={langue} onChange={setLangue} />

      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">{tr`Logement`}</Text>
      <Choix
        libelle={tr`Logement libre`}
        options={ctx.logementsLibres.map((l) => ({ valeur: l.id, libelle: l.reference, detail: formatFCFA(l.loyer_indicatif) }))}
        valeur={logementId}
        onChange={choisirLogement}
        erreur={erreurs.logement}
      />

      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">{tr`Contrat`}</Text>
      <ChampDate
        libelle={tr`Date d’entrée (remise des clés)`}
        valeur={dateEntree}
        onChange={(d) => {
          setDateEntree(d);
          setCalendrier((c) => ({ ...c, premier: null, montant: null, jour: ctx.jourCommun ? c.jour : String(jourEcheanceParDefaut(d)) }));
        }}
      />
      <Rangee>
        <View className="flex-1">
          <Champ libelle={tr`Loyer (FCFA)`} obligatoire value={loyer} onChangeText={setLoyer} keyboardType="number-pad" erreur={erreurs.loyer} />
        </View>
        <View className="flex-1">
          <Champ libelle={tr`Toilettes (FCFA)`} value={toilettes} onChangeText={setToilettes} keyboardType="number-pad" erreur={erreurs.toilettes} />
        </View>
      </Rangee>
      <Champ libelle={tr`Caution loyer (FCFA)`} value={caution} onChangeText={setCaution} keyboardType="number-pad" placeholder="0" erreur={erreurs.caution} />
      {ctx.suiviElectricite || ctx.suiviEau ? (
      <Rangee>
        {ctx.suiviElectricite ? (
        <View className="flex-1">
          <Champ
            libelle={tr`Caution électricité`}
            value={cautionElec}
            onChangeText={setCautionElec}
            keyboardType="number-pad"
            placeholder="0"
            erreur={erreurs.cautionElec}
          />
        </View>
        ) : null}
        {ctx.suiviEau ? (
        <View className="flex-1">
          <Champ libelle={tr`Caution eau`} value={cautionEau} onChangeText={setCautionEau} keyboardType="number-pad" placeholder="0" erreur={erreurs.cautionEau} />
        </View>
        ) : null}
      </Rangee>
      ) : null}
      {ctx.suiviElectricite ? (
      <>
      <Text className="text-muted text-xs -mt-2">{tr`Cautions électricité et eau : facultatives, si vous les demandez en plus de la caution de loyer.`}</Text>
      <Rangee>
        <View className="flex-1">
          <Champ libelle={tr`Prix du kWh (FCFA)`} value={prixKwh} onChangeText={setPrixKwh} keyboardType="number-pad" erreur={erreurs.prixKwh} />
        </View>
      </Rangee>
      <ChampIndex
        libelle={tr`Index du compteur d’électricité`}
        valeur={releve}
        onChange={setReleve}
        compteur="electricite"
        indexPrecedent={null}
        placeholder="0"
        erreur={erreurs.releve}
      />
      </>
      ) : null}

      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">{tr`Frais en plus du loyer`}</Text>
      <ChargesEditeur lignes={frais} onChange={setFrais} />
      {erreurs.frais ? <Text className="text-danger text-xs">{erreurs.frais}</Text> : null}

      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">{tr`Jour de paiement`}</Text>
      <ChoixCalendrier valeur={calendrier} onChange={setCalendrier} dateEntree={dateEntree} mensuel={mensuel} erreur={erreurs.jour} />

      {ctx.suiviEau ? (
      <>
      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">{tr`Eau`}</Text>
      <Choix
        libelle=""
        options={[
          { valeur: 'sans', libelle: tr`Sans compteur`, detail: tr`Rien, ou forfait dans les frais` },
          { valeur: 'compteur', libelle: tr`Au compteur`, detail: tr`Comme l’électricité` },
        ]}
        valeur={eau}
        onChange={setEau}
      />
      {eau === 'compteur' ? (
        <>
          <Champ libelle={tr`Prix du m³ (FCFA)`} value={prixM3} onChangeText={setPrixM3} keyboardType="number-pad" erreur={erreurs.prixM3} />
          <ChampIndex
            libelle={tr`Index du compteur d’eau`}
            valeur={releveEau}
            onChange={setReleveEau}
            compteur="eau"
            indexPrecedent={null}
            placeholder="0"
            erreur={erreurs.releveEau}
          />
        </>
      ) : null}
      </>
      ) : null}
      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-2">{tr`Versement à l’entrée`}</Text>
      {calendrier.periode === 'calculee' ? (
        <Choix
          libelle={tr`Jours avant le premier loyer`}
          options={[
            { valeur: 'oui', libelle: tr`Payés maintenant` },
            { valeur: 'non', libelle: tr`À payer plus tard` },
          ]}
          valeur={periodePayee}
          onChange={setPeriodePayee}
        />
      ) : null}
      <Champ
        libelle={tr`Loyers payés d’avance (mois)`}
        value={moisAvance}
        onChangeText={setMoisAvance}
        keyboardType="number-pad"
        placeholder="0"
        erreur={erreurs.moisAvance}
      />
      <ChampDate libelle={tr`Date du versement`} valeur={dateVersement ?? dateEntree} onChange={setDateVersement} />
      <Choix libelle={tr`Moyen de paiement`} options={MODES} valeur={mode} onChange={setMode} />
      <Champ
        libelle={tr`Référence`}
        value={reference}
        onChangeText={setReference}
        placeholder={mode === 'cheque' ? tr`N° du chèque et banque` : tr`N° de transaction (facultatif)`}
      />
      {reservation ? (
        <RepriseVersement
          versement={reservation.montant}
          numero={reservation.numero}
          cautions={[caution, cautionElec, cautionEau].reduce((s, v) => s + (lireMontant(v) ?? 0), 0) + lireFraisCautions(frais)}
        />
      ) : null}
      {erreurGenerale ? <Text className="text-danger text-center">{erreurGenerale}</Text> : null}
      <Bouton titre={tr`Enregistrer l’entrée`} onPress={enregistrer} chargement={enCours} />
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
        {tr`Versement de la réservation (${numero}) : `}<Text className="font-bold">{formatFCFA(versement)}</Text>
      </Text>
      <Text className="text-ink text-sm">{tr`• Repris dans les cautions : ${formatFCFA(caution)}`}</Text>
      {avance > 0 ? <Text className="text-ink text-sm">{tr`• Gardé en avance sur les loyers : ${formatFCFA(avance)} (un reçu est créé)`}</Text> : null}
      {resteCaution > 0 ? (
        <Text className="text-attention text-sm font-semibold">{tr`• Reste à encaisser pour les cautions : ${formatFCFA(resteCaution)}`}</Text>
      ) : null}
    </View>
  );
}
