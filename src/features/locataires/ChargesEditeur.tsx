/**
 * Saisie des frais d'un contrat en plus du loyer (poubelle, gardiennage, eau au forfait…) : montant
 * mensuel et caution éventuelle, pour chaque frais. Utilisé à l'entrée du locataire et dans ses conditions.
 */
import { Pressable, View } from 'react-native';
import { Plus, Trash2 } from 'lucide-react-native';

import { Champ } from '../../components/ui/kit';
import { Text } from '../../components/ui/Text';
import { formatFCFA, lireMontant } from '../../domain/format';
import { CHARGES_MAX, FRAIS_COURANTS, type ChargeSaisie } from '../../repositories/locataireRepository';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';
import { Rangee } from '../../components/ui/Rangee';

export interface LigneFrais {
  cle: number;
  libelle: string;
  montant: string;
  caution: string;
}

let prochaineCle = 1;
export const nouvelleLigne = (libelle = '', montant = '', caution = ''): LigneFrais => ({
  cle: prochaineCle++,
  libelle,
  montant,
  caution,
});

export const lignesDepuis = (charges: ChargeSaisie[]): LigneFrais[] =>
  charges.map((c) => nouvelleLigne(c.libelle, c.montant ? String(c.montant) : '', c.caution ? String(c.caution) : ''));

/** Lignes saisies → frais ; message d'erreur si un montant n'est pas un nombre entier. */
export function lireFrais(lignes: LigneFrais[]): { charges: ChargeSaisie[] } | { erreur: string } {
  const charges: ChargeSaisie[] = [];
  for (const l of lignes) {
    const montant = l.montant.trim() === '' ? 0 : lireMontant(l.montant);
    const caution = l.caution.trim() === '' ? 0 : lireMontant(l.caution);
    if (montant === null || caution === null)
      return { erreur: tr`Frais « ${l.libelle.trim() || tr`sans nom`} » : montants en FCFA, chiffres uniquement.` };
    charges.push({ libelle: l.libelle, montant, caution });
  }
  return { charges };
}

export function ChargesEditeur({
  lignes,
  onChange,
}: {
  lignes: LigneFrais[];
  onChange: (lignes: LigneFrais[]) => void;
}) {
  const pris = new Set(lignes.map((l) => l.libelle.trim().toLocaleLowerCase('fr')));
  const suggestions = FRAIS_COURANTS.filter((f) => !pris.has(f.toLocaleLowerCase('fr')));
  const modifier = (cle: number, champ: keyof Omit<LigneFrais, 'cle'>, valeur: string) =>
    onChange(lignes.map((l) => (l.cle === cle ? { ...l, [champ]: valeur } : l)));
  const ajouter = (libelle: string) => {
    if (lignes.length >= CHARGES_MAX) return;
    onChange([...lignes, nouvelleLigne(libelle)]);
  };
  const totalMensuel = lignes.reduce((s, l) => s + (lireMontant(l.montant) ?? 0), 0);
  const totalCautions = lignes.reduce((s, l) => s + (lireMontant(l.caution) ?? 0), 0);

  return (
    <View className="gap-3">
      {lignes.map((l) => (
        <View key={l.cle} className="rounded-xl border border-border bg-white/60 p-3 gap-3">
          <View className="flex-row items-end gap-2">
            <View className="flex-1">
              <Champ
                libelle={tr`Frais`}
                value={l.libelle}
                onChangeText={(v) => modifier(l.cle, 'libelle', v)}
                placeholder={tr`Ex. Poubelle`}
                maxLength={60}
              />
            </View>
            <Pressable
              onPress={() => onChange(lignes.filter((x) => x.cle !== l.cle))}
              accessibilityRole="button"
              accessibilityLabel={tr`Retirer le frais ${l.libelle || tr`sans nom`}`}
              className="w-[48px] h-[48px] rounded-xl items-center justify-center bg-white"
            >
              <Trash2 size={18} color={colors.danger} />
            </Pressable>
          </View>
          <Rangee>
            <View className="flex-1">
              <Champ
                libelle={tr`Par mois (FCFA)`}
                value={l.montant}
                onChangeText={(v) => modifier(l.cle, 'montant', v)}
                keyboardType="number-pad"
                placeholder="0"
              />
            </View>
            <View className="flex-1">
              <Champ
                libelle={tr`Caution (FCFA)`}
                value={l.caution}
                onChangeText={(v) => modifier(l.cle, 'caution', v)}
                keyboardType="number-pad"
                placeholder="0"
              />
            </View>
          </Rangee>
        </View>
      ))}

      {lignes.length < CHARGES_MAX ? (
        <View className="flex-row flex-wrap gap-2">
          {suggestions.map((f) => (
            <Pressable
              key={f}
              onPress={() => ajouter(f)}
              accessibilityRole="button"
              accessibilityLabel={tr`Ajouter le frais ${f}`}
              className="flex-row items-center px-3 py-2 rounded-full border border-primary/40 bg-white active:opacity-80"
            >
              <Plus size={14} color={colors.primary} />
              <Text className="text-sm text-primary font-medium ml-1">{f}</Text>
            </Pressable>
          ))}
          <Pressable
            onPress={() => ajouter('')}
            accessibilityRole="button"
            className="flex-row items-center px-3 py-2 rounded-full bg-white active:opacity-80"
          >
            <Plus size={14} color={colors.ink} />
            <Text className="text-sm text-ink font-medium ml-1">{tr`Autre frais`}</Text>
          </Pressable>
        </View>
      ) : null}

      {lignes.length ? (
        <Text className="text-muted text-xs">
          {tr`Frais : ${formatFCFA(totalMensuel)} par mois, ajoutés au loyer de chaque échéance${totalCautions ? tr` · cautions sur ces frais : ${formatFCFA(totalCautions)}` : ''}.`}
        </Text>
      ) : (
        <Text className="text-muted text-xs">
          {tr`Aucun frais en plus du loyer et des toilettes. Une caution sans frais mensuel est possible (laissez « Par mois » à 0).`}
        </Text>
      )}
    </View>
  );
}
