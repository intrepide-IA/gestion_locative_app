import { Children } from 'react';
import { Text as RNText, type TextProps } from 'react-native';

import { tr } from '../../i18n';
import { FONT_FAMILY } from '../../theme/fonts';

/**
 * Texte Onílé : applique la police Inter ; la graisse vient des classes (`font-medium`, `font-bold`…).
 * À utiliser à la place du `Text` de react-native.
 * Les libellés gardés en français dans le code ou la base (catégories, types, modes) sont traduits ici, à l'affichage.
 */
/** Au-delà, le texte ne grossit plus : il reste lisible sans casser la mise en page. Les grands titres le sont déjà. */
export const ZOOM_TEXTE = 1.6;
const ZOOM_TITRE = 1.25;
const GRAND_TITRE = /\btext-(?:[2-5]xl|\[[23]\dpx\])/;

export function Text({ style, children, ...props }: TextProps) {
  return (
    <RNText
      maxFontSizeMultiplier={GRAND_TITRE.test(props.className ?? '') ? ZOOM_TITRE : ZOOM_TEXTE}
      {...props}
      style={[{ fontFamily: FONT_FAMILY }, style]}
    >
      {typeof children === 'string' ? tr(children) : Children.map(children, (c) => (typeof c === 'string' ? tr(c) : c))}
    </RNText>
  );
}
