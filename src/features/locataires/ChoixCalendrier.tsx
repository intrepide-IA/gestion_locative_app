import { View } from 'react-native';

import { Champ, Choix } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { dateEcheance, joursAvantPremierLoyer, montantPeriodeEntree, premiersLoyersPossibles } from '../../domain/echeances';
import { formatDate, formatFCFA, lireMontant } from '../../domain/format';
import { tr } from '../../i18n';
import type { Calendrier } from '../../repositories/calendrierRepository';

export interface SaisieCalendrier {
  jour: string;
  /** Mois du premier loyer (AAAA-MM) ; null : la première date possible. */
  premier: string | null;
  periode: 'offerte' | 'calculee';
  /** Montant saisi pour les jours d'entrée ; null : le calcul. */
  montant: string | null;
}

const jourValide = (jour: string) => {
  const j = lireMontant(jour);
  return j !== null && j >= 1 && j <= 28 ? j : null;
};

/** Ce que donnent les réglages : dates proposées, premier loyer et jours à offrir ou à faire payer. */
function situation(v: SaisieCalendrier, dateEntree: string, mensuel: number) {
  const jour = jourValide(v.jour);
  if (jour === null) return null;
  const dates = premiersLoyersPossibles(dateEntree, jour);
  if (v.premier && !dates.some((d) => d.startsWith(v.premier!))) {
    const [annee, mois] = v.premier.split('-').map(Number);
    const actuelle = dateEcheance(annee, mois, jour, dateEntree);
    if (actuelle >= dateEntree) dates.push(actuelle);
  }
  dates.sort();
  const premier = dates.find((d) => v.premier && d.startsWith(v.premier)) ?? premiersLoyersPossibles(dateEntree, jour)[0];
  const jours = joursAvantPremierLoyer(dateEntree, premier);
  return { jour, dates, premier, jours, calcul: montantPeriodeEntree(mensuel, jours) };
}

export function lireCalendrier(v: SaisieCalendrier, dateEntree: string, mensuel: number): Calendrier | { erreur: string } {
  const s = situation(v, dateEntree, mensuel);
  if (!s) return { erreur: tr`Un jour entre 1 et 28.` };
  const montant = v.periode === 'offerte' ? 0 : v.montant === null ? s.calcul : lireMontant(v.montant);
  if (montant === null) return { erreur: tr`Montant en FCFA, chiffres uniquement.` };
  return { jour_echeance: s.jour, premier_mois: s.premier.slice(0, 7), entree_montant: montant };
}

/** Jour de paiement, date du premier loyer et jours qui le précèdent (offerts ou payés). */
export function ChoixCalendrier({
  valeur: v,
  onChange,
  dateEntree,
  mensuel,
  erreur,
}: {
  valeur: SaisieCalendrier;
  onChange: (v: SaisieCalendrier) => void;
  dateEntree: string;
  mensuel: number;
  erreur?: string;
}) {
  const s = situation(v, dateEntree, mensuel);
  return (
    <View className="gap-3">
      <Champ
        libelle={tr`Paie son loyer le (jour du mois)`}
        value={v.jour}
        onChangeText={(jour) => onChange({ ...v, jour })}
        keyboardType="number-pad"
        erreur={erreur}
      />
      {s ? (
        <>
          <Choix
            libelle={tr`Premier loyer`}
            options={s.dates.map((d) => ({ valeur: d.slice(0, 7), libelle: formatDate(d) }))}
            valeur={s.premier.slice(0, 7)}
            onChange={(premier) => onChange({ ...v, premier, montant: null })}
          />
          {s.jours > 0 ? (
            <>
              <Choix
                libelle={tr`Du ${formatDate(dateEntree)} au ${formatDate(s.premier)} : ${s.jours} jours`}
                options={[
                  { valeur: 'offerte', libelle: tr`Offerts`, detail: tr`Le locataire ne paie rien` },
                  { valeur: 'calculee', libelle: tr`À payer`, detail: formatFCFA(s.calcul) },
                ]}
                valeur={v.periode}
                onChange={(periode) => onChange({ ...v, periode: periode as SaisieCalendrier['periode'], montant: null })}
              />
              {v.periode === 'calculee' ? (
                <Champ
                  libelle={tr`Montant de ces jours (FCFA)`}
                  value={v.montant ?? String(s.calcul)}
                  onChangeText={(montant) => onChange({ ...v, montant })}
                  keyboardType="number-pad"
                  aide={tr`Calcul : ${formatFCFA(mensuel)} ÷ 30 × ${s.jours} jours. Vous pouvez changer le montant.`}
                />
              ) : null}
            </>
          ) : null}
          <View className="bg-primary/10 rounded-xl px-4 py-3">
            <Text className="text-ink text-sm">{tr`Premier loyer le ${formatDate(s.premier)}, puis le ${s.jour} de chaque mois.`}</Text>
          </View>
        </>
      ) : null}
    </View>
  );
}
