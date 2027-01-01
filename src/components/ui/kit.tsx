/**
 * Composants d'interface Onílé (d'après le guide de marque) : boutons, badges, cartes, champs, filtres, états.
 */
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, TextInput, View, type TextInputProps } from 'react-native';
import { AlertCircle, CheckCircle2, ChevronLeft, Eye, EyeOff, Plus, Search, TriangleAlert } from 'lucide-react-native';

import { Text, ZOOM_TEXTE } from './Text';
import { Cible } from '../visite/Visite';
import { FONT_FAMILY } from '../../theme/fonts';
import { colors } from '../../theme/colors';
import { tr } from '../../i18n';

/* ---------- Boutons ---------- */

type VarianteBouton = 'principal' | 'secondaire' | 'action' | 'danger' | 'discret';

/**
 * Hiérarchie des boutons : un seul « principal » plein par écran ; « secondaire » en aplat vert léger
 * (plus calme qu'un contour épais quand plusieurs actions se suivent) ; « danger » en aplat rouge léger.
 */
const STYLES_BOUTON: Record<VarianteBouton, { fond: string; texte: string }> = {
  principal: { fond: 'bg-primary', texte: 'text-white' },
  secondaire: { fond: 'bg-primary/10', texte: 'text-primary' },
  action: { fond: 'bg-accent', texte: 'text-ink' },
  danger: { fond: 'bg-danger/10', texte: 'text-danger' },
  discret: { fond: 'bg-transparent', texte: 'text-primary' },
};

export function Bouton({
  titre,
  onPress,
  variante = 'principal',
  icone,
  chargement = false,
  desactive = false,
  className = '',
}: {
  titre: string;
  onPress: () => void;
  variante?: VarianteBouton;
  icone?: ReactNode;
  chargement?: boolean;
  desactive?: boolean;
  className?: string;
}) {
  const s = STYLES_BOUTON[variante];
  const inactif = desactive || chargement;
  return (
    <Pressable
      onPress={onPress}
      disabled={inactif}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactif, busy: chargement }}
      className={`${s.fond} min-h-[50px] flex-row items-center justify-center rounded-2xl px-4 py-3 active:scale-[0.97] active:opacity-80 ${inactif ? 'opacity-50' : ''} ${className}`}
    >
      {chargement ? (
        <ActivityIndicator color={variante === 'principal' ? colors.white : colors.primary} />
      ) : (
        <>
          {icone ? <View className="mr-2">{icone}</View> : null}
          <Text className={`${s.texte} font-semibold text-base text-center shrink`}>{titre}</Text>
        </>
      )}
    </Pressable>
  );
}

/** Bouton flottant « + » en bas à droite. */
export function BoutonFlottant({ onPress, libelle, cible }: { onPress: () => void; libelle: string; /** Étape de visite guidée. */ cible?: string }) {
  const bouton = (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={libelle}
      className="w-14 h-14 rounded-full bg-primary items-center justify-center shadow-lg active:scale-95 active:opacity-90"
    >
      <Plus size={28} color={colors.white} />
    </Pressable>
  );
  return <View className="absolute right-5 bottom-6">{cible ? <Cible id={cible}>{bouton}</Cible> : bouton}</View>;
}

/* ---------- Badges de statut (couleur + libellé + icône) ---------- */

type TonBadge = 'succes' | 'attention' | 'erreur' | 'neutre' | 'info';

const STYLES_BADGE: Record<TonBadge, { fond: string; texte: string; couleur: string }> = {
  succes: { fond: 'bg-secondary/15', texte: 'text-primary', couleur: colors.primary },
  attention: { fond: 'bg-accent/20', texte: 'text-attention', couleur: colors.attention },
  erreur: { fond: 'bg-danger/10', texte: 'text-danger', couleur: colors.danger },
  neutre: { fond: 'bg-background', texte: 'text-muted', couleur: colors.muted },
  info: { fond: 'bg-primary/10', texte: 'text-primary', couleur: colors.primary },
};

export function Badge({ libelle, ton }: { libelle: string; ton: TonBadge }) {
  const s = STYLES_BADGE[ton];
  const Icone = ton === 'succes' ? CheckCircle2 : ton === 'erreur' ? AlertCircle : ton === 'attention' ? TriangleAlert : null;
  return (
    <View className={`${s.fond} flex-row items-center rounded-full px-2.5 py-1`}>
      {Icone ? <Icone size={12} color={s.couleur} /> : null}
      <Text className={`${s.texte} text-xs font-semibold ${Icone ? 'ml-1' : ''}`}>{libelle}</Text>
    </View>
  );
}

/* ---------- Cartes ---------- */

export function Carte({ children, onPress, className = '' }: { children: ReactNode; onPress?: () => void; className?: string }) {
  const base = `bg-white rounded-2xl p-4 ${className}`;
  if (!onPress) return <View className={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" className={`${base} active:scale-[0.98] active:opacity-80`}>
      {children}
    </Pressable>
  );
}

/** Pastille d'icône verte (cartes d'information du guide). */
export function PastilleIcone({ children, ton = 'vert' }: { children: ReactNode; ton?: 'vert' | 'jaune' | 'gris' }) {
  const fond = ton === 'vert' ? 'bg-primary' : ton === 'jaune' ? 'bg-accent/20' : 'bg-border';
  return <View className={`w-11 h-11 rounded-xl items-center justify-center ${fond}`}>{children}</View>;
}

/* ---------- En-tête d'écran ---------- */

export function EnTete({
  titre,
  sousTitre,
  droite,
  outils,
}: {
  titre: string;
  sousTitre?: string;
  droite?: ReactNode;
  /** Boutons en haut à droite (notifications, paramètres) ; `droite` passe alors en dessous. */
  outils?: ReactNode;
}) {
  return (
    <View className="px-5 pt-4 pb-3">
      <View className={`flex-row justify-between gap-2 ${outils ? 'items-center' : 'flex-wrap items-end'}`}>
        <View className={`flex-1 ${outils ? '' : 'min-w-[55%]'}`}>
          <Text className="text-[30px] leading-9 font-bold text-ink tracking-[-0.7px]" accessibilityRole="header">
            {titre}
          </Text>
          {sousTitre ? <Text className="text-muted mt-0.5">{sousTitre}</Text> : null}
        </View>
        {outils ?? droite}
      </View>
      {outils && droite ? <View className="flex-row mt-3">{droite}</View> : null}
    </View>
  );
}

/* ---------- Champs ---------- */

type PropsChamp = TextInputProps & { libelle: string; erreur?: string; aide?: string; obligatoire?: boolean };

/** Cadre du champ : bordure verte quand on écrit, rouge en cas d'erreur (épaisseur constante : rien ne bouge). */
const CADRE_CHAMP = 'bg-white rounded-xl px-4 py-3 text-base text-ink';
/** Aperçu web : la bordure verte suffit, sans le contour du navigateur. */
const SANS_CONTOUR_WEB = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null;
const bordureChamp = (focus: boolean, erreur?: string) => ({
  borderWidth: 1.5,
  borderColor: erreur ? colors.danger : focus ? colors.primary : colors.border,
});

function EnteteChamp({ libelle, obligatoire }: { libelle: string; obligatoire?: boolean }) {
  return (
    <Text className="text-sm font-medium text-ink mb-1.5">
      {libelle}
      {obligatoire ? <Text className="text-danger"> *</Text> : null}
    </Text>
  );
}

function PiedChamp({ erreur, aide }: { erreur?: string; aide?: string }) {
  if (erreur)
    return (
      <Text className="text-danger text-xs mt-1" accessibilityLiveRegion="polite">
        {erreur}
      </Text>
    );
  return aide ? <Text className="text-muted text-xs mt-1">{aide}</Text> : null;
}

export function Champ({ libelle, erreur, aide, obligatoire, ...props }: PropsChamp) {
  const [focus, setFocus] = useState(false);
  return (
    <View>
      <EnteteChamp libelle={libelle} obligatoire={obligatoire} />
      <TextInput maxFontSizeMultiplier={ZOOM_TEXTE}
        placeholderTextColor={colors.muted}
        accessibilityLabel={libelle}
        {...props}
        onFocus={(e) => {
          setFocus(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocus(false);
          props.onBlur?.(e);
        }}
        // La bordure passe de 1 à 2 px : la marge compense pour que le texte ne bouge pas.
        style={[{ fontFamily: FONT_FAMILY, minHeight: 50 }, bordureChamp(focus, erreur), SANS_CONTOUR_WEB, props.style]}
        className={CADRE_CHAMP}
      />
      <PiedChamp erreur={erreur} aide={aide} />
    </View>
  );
}

/** Mot de passe, avec un bouton pour l'afficher et vérifier ce qu'on a tapé. */
export function ChampMotDePasse({ libelle, erreur, aide, obligatoire, ...props }: Omit<PropsChamp, 'secureTextEntry'>) {
  const [visible, setVisible] = useState(false);
  const [focus, setFocus] = useState(false);
  return (
    <View>
      <EnteteChamp libelle={libelle} obligatoire={obligatoire} />
      <View className={`flex-row items-center pr-1 ${CADRE_CHAMP}`} style={[{ paddingVertical: 0, minHeight: 50 }, bordureChamp(focus, erreur)]}>
        <TextInput maxFontSizeMultiplier={ZOOM_TEXTE}
          placeholderTextColor={colors.muted}
          accessibilityLabel={libelle}
          autoCapitalize="none"
          autoCorrect={false}
          {...props}
          secureTextEntry={!visible}
          onFocus={(e) => {
            setFocus(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            props.onBlur?.(e);
          }}
          style={[{ fontFamily: FONT_FAMILY, flex: 1, paddingVertical: 12, fontSize: 16, color: colors.ink }, SANS_CONTOUR_WEB, props.style]}
        />
        <Pressable
          onPress={() => setVisible((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={visible ? tr`Masquer le mot de passe` : tr`Afficher le mot de passe`}
          hitSlop={8}
          className="w-10 h-10 items-center justify-center"
        >
          {visible ? <EyeOff size={20} color={colors.muted} /> : <Eye size={20} color={colors.muted} />}
        </Pressable>
      </View>
      <PiedChamp erreur={erreur} aide={aide} />
    </View>
  );
}

export function BarreRecherche({ valeur, onChange, placeholder }: { valeur: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <View className="mx-5 mb-3 flex-row items-center bg-white rounded-xl px-3">
      <Search size={18} color={colors.muted} />
      <TextInput maxFontSizeMultiplier={ZOOM_TEXTE}
        value={valeur}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        accessibilityLabel={placeholder}
        style={{ fontFamily: FONT_FAMILY }}
        className="flex-1 py-3 px-2 text-base text-ink"
      />
    </View>
  );
}

/* ---------- Filtres (pastilles) ---------- */

export function Filtres<T extends string>({
  options,
  valeur,
  onChange,
}: {
  options: { valeur: T; libelle: string }[];
  valeur: T;
  onChange: (v: T) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      className="mb-3"
      // Hauteur réservée à la rangée : sans elle, Android peut rogner le bas du texte des pastilles.
      style={{ flexGrow: 0, flexShrink: 0, minHeight: 46 }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingVertical: 3, gap: 8, alignItems: 'center' }}
    >
      {options.map((o) => {
        const actif = o.valeur === valeur;
        return (
          <Pressable
            key={o.valeur}
            onPress={() => onChange(o.valeur)}
            accessibilityRole="button"
            accessibilityState={{ selected: actif }}
            style={{ minHeight: 40, justifyContent: 'center' }}
            className={`px-4 rounded-full active:scale-[0.97] ${actif ? 'bg-primary' : 'bg-white'}`}
          >
            <Text
              className={`text-sm font-medium ${actif ? 'text-white' : 'text-ink'}`}
              style={{ lineHeight: 20, includeFontPadding: false }}
              numberOfLines={1}
            >
              {o.libelle}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Choix unique sous forme de pastilles (type de logement, logement libre…). */
export function Choix<T extends string | number>({
  libelle,
  options,
  valeur,
  onChange,
  erreur,
}: {
  libelle: string;
  options: { valeur: T; libelle: string; detail?: string }[];
  valeur: T | null;
  onChange: (v: T) => void;
  erreur?: string;
}) {
  return (
    <View>
      {libelle ? <Text className="text-sm font-medium text-ink mb-1.5">{libelle}</Text> : null}
      <View className="flex-row flex-wrap gap-2">
        {options.map((o) => {
          const actif = o.valeur === valeur;
          return (
            <Pressable
              key={String(o.valeur)}
              onPress={() => onChange(o.valeur)}
              accessibilityRole="radio"
              accessibilityState={{ checked: actif }}
              className={`px-4 py-2.5 rounded-xl border active:scale-[0.97] ${actif ? 'bg-primary border-primary' : 'bg-white border-border'}`}
            >
              <Text className={`text-sm font-semibold ${actif ? 'text-white' : 'text-ink'}`}>{o.libelle}</Text>
              {o.detail ? <Text className={`text-xs ${actif ? 'text-white/90' : 'text-muted'}`}>{o.detail}</Text> : null}
            </Pressable>
          );
        })}
      </View>
      {erreur ? <Text className="text-danger text-xs mt-1">{erreur}</Text> : null}
    </View>
  );
}

/** Lien « Retour » en haut des écrans ouverts par-dessus les onglets. */
export function BoutonRetour({ onPress, libelle = tr`Retour` }: { onPress: () => void; libelle?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={10} className="flex-row items-center self-start px-4 pt-3">
      <ChevronLeft size={20} color={colors.primary} />
      <Text className="text-primary font-medium">{libelle}</Text>
    </Pressable>
  );
}

/* ---------- États ---------- */

export function EtatVide({ icone, titre, message, action }: { icone: ReactNode; titre: string; message: string; action?: ReactNode }) {
  return (
    <View className="items-center px-8 py-12">
      <View className="mb-4">{icone}</View>
      <Text className="text-lg font-semibold text-ink text-center">{titre}</Text>
      <Text className="text-muted text-center mt-1 mb-5">{message}</Text>
      {action}
    </View>
  );
}

export function EtatErreur({ message, onReessayer }: { message: string; onReessayer: () => void }) {
  return (
    <View className="items-center px-8 py-12">
      <AlertCircle size={36} color={colors.danger} />
      <Text className="text-lg font-semibold text-ink text-center mt-3">{tr`Chargement impossible`}</Text>
      <Text className="text-muted text-center mt-1 mb-5">{message}</Text>
      <Bouton titre={tr`Réessayer`} variante="secondaire" onPress={onReessayer} />
    </View>
  );
}

export function Chargement() {
  return (
    <View className="py-16 items-center">
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

/** Ligne « libellé — valeur » pour les fiches de détail. */
export function LigneInfo({ libelle, valeur }: { libelle: string; valeur: ReactNode }) {
  return (
    <View className="flex-row flex-wrap justify-between items-center gap-x-3 py-2.5 border-b border-border">
      <Text className="text-muted">{libelle}</Text>
      {typeof valeur === 'string' ? <Text className="text-ink font-medium shrink">{valeur}</Text> : valeur}
    </View>
  );
}
