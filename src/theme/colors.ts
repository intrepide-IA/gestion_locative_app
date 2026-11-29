/**
 * Palette Onílé — source unique des couleurs pour l'app, les PDF et la landing page.
 * Voir le cahier des charges, section 4 « Identité visuelle ».
 *
 * Révision 2 (lisibilité) : fond gris clair légèrement vert au lieu du crème, pour que les cartes
 * blanches ressortent ; encre et gris teintés du vert de la marque plutôt que les gris par défaut ;
 * rouge et gris secondaire assez contrastés pour du texte (WCAG AA, 4,5:1 au moins sur blanc et sur le fond).
 */
export const colors = {
  primary: '#0F6B4F',
  secondary: '#2E9E7A',
  accent: '#F5B301',
  /** Texte et icônes « à surveiller » posés sur un fond jaune clair. */
  attention: '#8A5D00',
  background: '#EFF2F0',
  ink: '#14201B',
  muted: '#55625C',
  border: '#D5DCD8',
  danger: '#C0392B',
  white: '#FFFFFF',
} as const;

export type ColorToken = keyof typeof colors;
