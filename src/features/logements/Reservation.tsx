/**
 * Réservation d'un logement libre : la personne verse une somme pour retenir la chambre en attendant
 * qu'elle soit prête. Reçu immédiat, aucune date d'entrée exigée ; l'entrée se fait plus tard depuis
 * la réservation (le versement devient la caution).
 */
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { CalendarClock, CheckCircle2, LogIn, Share2, XCircle } from 'lucide-react-native';

import { useApercu } from '../../components/documents/Apercu';
import { BoutonsContact } from '../../components/ui/Contact';
import { ChampDate } from '../../components/ui/ChampDate';
import { Feuille } from '../../components/ui/Feuille';
import { Badge, Bouton, Carte, Champ, Choix, LigneInfo } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { getDatabase } from '../../db/client';
import { preparerRecuReservation } from '../../documents';
import { messageErreur } from '../../domain/erreurs';
import { aujourdhui, formatDate, formatFCFA, lireMontant } from '../../domain/format';
import { useRessource } from '../../hooks/useRessource';
import type { SqlDatabase } from '../../db/types';
import { LIBELLES_MODE, type ModePaiement } from '../../repositories/loyerRepository';
import { annulerReservation, reservationEnAttente, reserverLogement, type ReservationDetaillee } from '../../repositories/reservationRepository';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';

const MODES = (Object.keys(LIBELLES_MODE) as ModePaiement[]).map((m) => ({ valeur: m, libelle: LIBELLES_MODE[m] }));

/* ---------- Nouvelle réservation ---------- */

interface PropsReservation {
  logement: { id: number; reference: string; loyerMensuel: number } | null;
  onFermer: () => void;
  onEnregistre: () => void;
}

export function ReservationForm({ logement, onFermer, onEnregistre }: PropsReservation) {
  return (
    <Feuille ouverte={logement !== null} onFermer={onFermer} titre={logement ? tr`Réserver ${logement.reference}` : tr`Réserver`}>
      {logement ? <FormulaireReservation logement={logement} onEnregistre={onEnregistre} onTerminer={onFermer} /> : null}
    </Feuille>
  );
}

function FormulaireReservation({
  logement,
  onEnregistre,
  onTerminer,
}: {
  logement: NonNullable<PropsReservation['logement']>;
  onEnregistre: () => void;
  onTerminer: () => void;
}) {
  const [nom, setNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [piece, setPiece] = useState('');
  const [montant, setMontant] = useState(logement.loyerMensuel > 0 ? String(logement.loyerMensuel * 3) : '');
  const [mode, setMode] = useState<ModePaiement>('especes');
  const [date, setDate] = useState(aujourdhui());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);
  const [resultat, setResultat] = useState<{ id: number; numero: string } | null>(null);
  const ouvrirApercu = useApercu();
  const m = lireMontant(montant);

  const enregistrer = async () => {
    const e: Record<string, string> = {};
    if (!nom.trim()) e.nom = tr`Indiquez le nom de la personne.`;
    if (!m) e.montant = tr`Montant en FCFA, chiffres uniquement.`;
    setErreurs(e);
    if (Object.keys(e).length) return;
    setEnCours(true);
    setErreur('');
    try {
      const r = await reserverLogement(await getDatabase(), {
        logementId: logement.id,
        nom_complet: nom,
        telephone,
        piece_identite: piece,
        notes,
        montant: m!,
        mode,
        dateVersement: date,
        reference,
      });
      setResultat(r);
      onEnregistre();
    } catch (error) {
      setErreur(messageErreur(error, tr`Enregistrement impossible.`));
    } finally {
      setEnCours(false);
    }
  };

  if (resultat) {
    return (
      <>
        <View className="items-center py-2">
          <CheckCircle2 size={56} color={colors.secondary} />
          <Text className="text-xl font-bold text-ink mt-2">{tr`Chambre réservée`}</Text>
          <Text className="text-muted">{tr`Reçu ${resultat.numero}`}</Text>
        </View>
        <Carte>
          <LigneInfo libelle={tr`Logement`} valeur={logement.reference} />
          <LigneInfo libelle={tr`Réservé par`} valeur={nom.trim()} />
          <LigneInfo libelle={tr`Montant reçu`} valeur={formatFCFA(m ?? 0)} />
          <LigneInfo libelle={tr`Date d’entrée`} valeur={tr`À fixer`} />
        </Carte>
        <Text className="text-muted text-sm">
          {tr`Aucun loyer n’est compté avant l’entrée. Quand la chambre est prête, ouvrez-la et touchez « Faire entrer » : ce versement devient la caution.`}
        </Text>
        <Bouton
          titre={tr`Voir et partager le reçu`}
          variante="action"
          icone={<Share2 size={18} color={colors.ink} />}
          onPress={() => ouvrirApercu(() => preparerRecuReservation(resultat.id))}
        />
        <Bouton titre={tr`Terminer`} variante="secondaire" onPress={onTerminer} />
      </>
    );
  }

  return (
    <>
      <View className="bg-primary/10 rounded-xl px-4 py-3">
        <Text className="text-ink text-sm">
          {tr`La personne paie maintenant pour retenir la chambre ; elle entrera quand la chambre sera prête. Pas de date d’entrée à donner : aucun loyer n’est compté d’ici là.`}
        </Text>
      </View>
      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-1">{tr`Personne`}</Text>
      <Champ libelle={tr`Nom complet`} obligatoire value={nom} onChangeText={setNom} erreur={erreurs.nom} placeholder={tr`Ex. Koffi Mensah`} />
      <Champ libelle={tr`Téléphone (WhatsApp)`} value={telephone} onChangeText={setTelephone} keyboardType="phone-pad" placeholder={tr`01 XX XX XX XX`} />
      <Champ libelle={tr`Pièce d’identité`} value={piece} onChangeText={setPiece} placeholder={tr`N° CNI ou passeport (facultatif)`} />
      <Text className="text-base font-bold text-ink tracking-[-0.2px] mt-1">{tr`Versement`}</Text>
      <Champ
        libelle={tr`Montant reçu (FCFA)`}
        obligatoire
        value={montant}
        onChangeText={setMontant}
        keyboardType="number-pad"
        erreur={erreurs.montant}
        aide={logement.loyerMensuel > 0 ? tr`Proposé : 3 mois de loyer (${formatFCFA(logement.loyerMensuel)} / mois).` : undefined}
      />
      <Choix libelle={tr`Mode de paiement`} options={MODES} valeur={mode} onChange={setMode} />
      <ChampDate libelle={tr`Date du versement`} valeur={date} onChange={setDate} />
      <Champ libelle={tr`Référence`} value={reference} onChangeText={setReference} placeholder={tr`N° de transaction Mobile Money (facultatif)`} />
      <Champ libelle={tr`Note`} value={notes} onChangeText={setNotes} placeholder={tr`Ex. travaux de peinture en cours (facultatif)`} multiline />
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      <Bouton titre={tr`Enregistrer la réservation`} onPress={enregistrer} chargement={enCours} />
    </>
  );
}

/* ---------- Réservation en cours (dans la fiche du logement) ---------- */

export function ReservationEnCours({
  logementId,
  onEntrer,
  onAnnuler,
}: {
  logementId: number;
  onEntrer: (r: ReservationDetaillee) => void;
  onAnnuler: (r: ReservationDetaillee) => void;
}) {
  const lire = useCallback((db: SqlDatabase) => reservationEnAttente(db, logementId), [logementId]);
  const { donnees: r } = useRessource(lire, null);
  const ouvrirApercu = useApercu();
  if (!r) return null;
  return (
    <>
      <Carte>
        <View className="flex-row flex-wrap items-center justify-between gap-x-3 mb-1">
          <Text className="text-base font-bold text-ink tracking-[-0.2px]">{tr`Réservation`}</Text>
          <Badge libelle={tr`En attente d’entrée`} ton="info" />
        </View>
        <Text className="text-base font-semibold text-ink">{r.nom_complet}</Text>
        {r.telephone ? <Text className="text-muted">{r.telephone}</Text> : null}
        <View className="mt-2">
          <LigneInfo libelle={tr`Versé le`} valeur={formatDate(r.date_versement)} />
          <LigneInfo libelle={tr`Montant`} valeur={formatFCFA(r.montant)} />
          <LigneInfo libelle={tr`Moyen de paiement`} valeur={LIBELLES_MODE[r.mode]} />
          <LigneInfo libelle={tr`Reçu`} valeur={r.numero} />
        </View>
        {r.notes ? <Text className="text-muted pt-2">{r.notes}</Text> : null}
      </Carte>
      <BoutonsContact telephone={r.telephone} />
      <Bouton titre={tr`Faire entrer ${r.nom_complet}`} icone={<LogIn size={18} color={colors.white} />} onPress={() => onEntrer(r)} />
      <Bouton
        titre={tr`Voir et partager le reçu`}
        variante="secondaire"
        icone={<Share2 size={18} color={colors.primary} />}
        onPress={() => ouvrirApercu(() => preparerRecuReservation(r.id))}
      />
      <Bouton titre={tr`Annuler la réservation`} variante="danger" icone={<XCircle size={18} color={colors.danger} />} onPress={() => onAnnuler(r)} />
    </>
  );
}

/* ---------- Annulation ---------- */

export function AnnulationReservationForm({
  reservation,
  onFermer,
  onAnnulee,
}: {
  reservation: ReservationDetaillee | null;
  onFermer: () => void;
  onAnnulee: () => void;
}) {
  return (
    <Feuille ouverte={reservation !== null} onFermer={onFermer} titre={tr`Annuler la réservation`}>
      {reservation ? <FormulaireAnnulation r={reservation} onAnnulee={onAnnulee} /> : null}
    </Feuille>
  );
}

function FormulaireAnnulation({ r, onAnnulee }: { r: ReservationDetaillee; onAnnulee: () => void }) {
  const [cas, setCas] = useState<'desistement' | 'erreur'>('desistement');
  const [motif, setMotif] = useState('');
  const [rendu, setRendu] = useState(String(r.montant));
  const [date, setDate] = useState(aujourdhui());
  const [mode, setMode] = useState<ModePaiement>(r.mode);
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);
  const montantRendu = rendu.trim() === '' ? 0 : lireMontant(rendu);

  const valider = async () => {
    if (!motif.trim()) return setErreur(tr`Indiquez le motif de l’annulation.`);
    if (cas === 'desistement' && (montantRendu === null || montantRendu > r.montant)) {
      return setErreur(tr`Somme rendue : de 0 à ${formatFCFA(r.montant)}.`);
    }
    setEnCours(true);
    setErreur('');
    try {
      await annulerReservation(await getDatabase(), r.id, {
        cas,
        motif,
        montantRembourse: montantRendu ?? 0,
        dateRemboursement: date,
        modeRemboursement: mode,
      });
      onAnnulee();
    } catch (error) {
      setErreur(messageErreur(error, tr`Annulation impossible.`));
      setEnCours(false);
    }
  };

  return (
    <>
      <Carte>
        <LigneInfo libelle={tr`Réservé par`} valeur={r.nom_complet} />
        <LigneInfo libelle={tr`Logement`} valeur={r.logement_reference} />
        <LigneInfo libelle={tr`Versé`} valeur={tr`${formatFCFA(r.montant)} le ${formatDate(r.date_versement)}`} />
      </Carte>
      <Choix
        libelle={tr`Pourquoi annuler ?`}
        options={[
          { valeur: 'desistement' as const, libelle: tr`La personne renonce`, detail: tr`Vous rendez tout, une partie ou rien` },
          { valeur: 'erreur' as const, libelle: tr`Erreur de saisie`, detail: tr`Le versement est retiré des finances` },
        ]}
        valeur={cas}
        onChange={setCas}
      />
      <Champ libelle={tr`Motif`} obligatoire value={motif} onChangeText={setMotif} placeholder={cas === 'erreur' ? tr`Ex. mauvais montant saisi` : tr`Ex. a trouvé une autre chambre`} />
      {cas === 'desistement' ? (
        <>
          <Champ
            libelle={tr`Somme rendue (FCFA)`}
            value={rendu}
            onChangeText={setRendu}
            keyboardType="number-pad"
            aide={tr`0 si vous gardez tout. Ce qui n’est pas rendu reste dans vos recettes.`}
          />
          {montantRendu ? (
            <>
              <Choix libelle={tr`Rendue par`} options={MODES} valeur={mode} onChange={setMode} />
              <ChampDate libelle={tr`Date du remboursement`} valeur={date} onChange={setDate} />
            </>
          ) : null}
        </>
      ) : null}
      <View className="flex-row items-center gap-2">
        <CalendarClock size={16} color={colors.muted} />
        <Text className="text-muted text-xs flex-1">{tr`La chambre redevient libre. Le reçu reste dans l’historique, marqué « annulé ».`}</Text>
      </View>
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      <Bouton titre={tr`Annuler la réservation`} variante="danger" onPress={valider} chargement={enCours} />
    </>
  );
}
