import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ChampDate } from '../../components/ui/ChampDate';
import { Bouton, Carte, Chargement } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { getDatabase } from '../../db/client';
import type { SqlDatabase } from '../../db/types';
import { premierMoisFacture } from '../../domain/echeances';
import { messageErreur } from '../../domain/erreurs';
import { aujourdhui, formatDate, formatFCFA, formatMois } from '../../domain/format';
import { useRessource } from '../../hooks/useRessource';
import { tr } from '../../i18n';
import {
  datesDuContrat,
  modifierDateEcheance,
  modifierDatePaiement,
  reglerCalendrier,
  simulerCalendrier,
  type DatesContrat,
  type ProchainLoyer,
} from '../../repositories/calendrierRepository';
import { totalMensuel, type Contrat } from '../../repositories/locataireRepository';
import { ChoixCalendrier, lireCalendrier, type SaisieCalendrier } from './ChoixCalendrier';

/** Jour de paiement d'un locataire, et correction des dates déjà enregistrées. */
export function VueCalendrier({ contrat, onEnregistre }: { contrat: Contrat; onEnregistre: () => void }) {
  const [saisie, setSaisie] = useState<SaisieCalendrier>({
    jour: String(contrat.jour_echeance),
    premier: premierMoisFacture(contrat.date_debut, contrat.premier_mois),
    periode: contrat.entree_montant ? 'calculee' : 'offerte',
    montant: contrat.entree_montant ? String(contrat.entree_montant) : null,
  });
  const [prochain, setProchain] = useState<ProchainLoyer | null>(null);
  const [erreur, setErreur] = useState('');
  const [enCours, setEnCours] = useState(false);
  const mensuel = totalMensuel(contrat);
  const cal = lireCalendrier(saisie, contrat.date_debut, mensuel);
  const cle = JSON.stringify(cal);

  useEffect(() => {
    let actif = true;
    const lu = JSON.parse(cle) as typeof cal;
    const minuterie = setTimeout(async () => {
      if ('erreur' in lu) return setProchain(null);
      try {
        const p = await simulerCalendrier(await getDatabase(), contrat.id, lu, aujourdhui());
        if (actif) setProchain(p);
      } catch {
        if (actif) setProchain(null);
      }
    }, 300);
    return () => {
      actif = false;
      clearTimeout(minuterie);
    };
  }, [cle, contrat.id]);

  const enregistrer = async () => {
    if ('erreur' in cal) return setErreur(cal.erreur);
    setEnCours(true);
    setErreur('');
    try {
      await reglerCalendrier(await getDatabase(), contrat.id, cal, aujourdhui());
      onEnregistre();
    } catch (e) {
      setErreur(messageErreur(e, tr`Enregistrement impossible.`));
      setEnCours(false);
    }
  };

  return (
    <View className="gap-4">
      <ChoixCalendrier valeur={saisie} onChange={setSaisie} dateEntree={contrat.date_debut} mensuel={mensuel} erreur={'erreur' in cal ? cal.erreur : undefined} />
      {prochain ? (
        <View className={`rounded-xl px-4 py-3 ${prochain.enRetard ? 'bg-danger/10' : 'bg-primary/10'}`}>
          <Text className="text-ink text-sm">{tr`Avec ce réglage, prochain paiement : ${formatDate(prochain.date)}, ${formatFCFA(prochain.montant)}.`}</Text>
          {prochain.enRetard ? <Text className="text-danger text-sm font-semibold">{tr`Ce loyer est en retard.`}</Text> : null}
        </View>
      ) : null}
      <Text className="text-muted text-xs">{tr`Les mois passés et déjà payés prennent aussi ce jour. Les montants reçus ne changent pas.`}</Text>
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      <Bouton titre={tr`Enregistrer le jour de paiement`} onPress={enregistrer} chargement={enCours} />
      <DatesEnregistrees contratId={contrat.id} />
    </View>
  );
}

/** Dates déjà enregistrées, à corriger une par une. */
function DatesEnregistrees({ contratId }: { contratId: number }) {
  const [lire] = useState(() => (db: SqlDatabase) => datesDuContrat(db, contratId));
  const { donnees, rafraichir } = useRessource<DatesContrat | null>(lire, null);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [erreur, setErreur] = useState('');
  if (!donnees) return <Chargement />;

  const changer = async (action: (db: SqlDatabase) => Promise<void>) => {
    setErreur('');
    try {
      await action(await getDatabase());
      setOuverte(null);
      rafraichir();
    } catch (e) {
      setErreur(messageErreur(e, tr`Enregistrement impossible.`));
    }
  };
  const ligne = (cle: string, titre: string, date: string, onChange: (d: string) => void) => (
    <View key={cle} className="border-b border-border py-1">
      <Pressable
        onPress={() => setOuverte(ouverte === cle ? null : cle)}
        accessibilityRole="button"
        accessibilityState={{ expanded: ouverte === cle }}
        className="flex-row flex-wrap justify-between gap-x-3 py-3"
      >
        <Text className="text-ink">{titre}</Text>
        <Text className="text-primary font-semibold">{formatDate(date)}</Text>
      </Pressable>
      {ouverte === cle ? <ChampDate libelle={tr`Nouvelle date`} valeur={date} onChange={onChange} /> : null}
    </View>
  );

  return (
    <>
      {erreur ? <Text className="text-danger text-center">{erreur}</Text> : null}
      {donnees.echeances.length ? (
        <Carte>
          <Text className="text-base font-bold text-ink tracking-[-0.2px]">{tr`Dates d’échéance`}</Text>
          <Text className="text-muted text-xs">{tr`Touchez une date pour la corriger, même si le mois est payé.`}</Text>
          {donnees.echeances.map((e) =>
            ligne(`e${e.id}`, formatMois(e.mois, e.annee), e.date_echeance, (d) => changer((db) => modifierDateEcheance(db, e.id, d)))
          )}
        </Carte>
      ) : null}
      {donnees.paiements.length ? (
        <Carte>
          <Text className="text-base font-bold text-ink tracking-[-0.2px]">{tr`Dates des paiements reçus`}</Text>
          {donnees.paiements.map((p) =>
            ligne(`p${p.id}`, formatFCFA(p.montant), p.date_paiement, (d) => changer((db) => modifierDatePaiement(db, p.id, d)))
          )}
        </Carte>
      ) : null}
    </>
  );
}
