import { Children, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';

/** Vrai quand l'écran est trop étroit pour la taille de texte réglée sur le téléphone : les blocs passent alors l'un sous l'autre. */
export function useGrandePolice(): boolean {
  const { width, fontScale } = useWindowDimensions();
  return width / fontScale < 300;
}

/** Éléments côte à côte (boutons, champs, chiffres) ; l'un sous l'autre et sur toute la largeur avec une grande police. */
export function Rangee({ children, className = 'gap-3' }: { children: ReactNode; className?: string }) {
  const grande = useGrandePolice();
  if (!grande) return <View className={`flex-row ${className}`}>{children}</View>;
  return (
    <View className={className}>
      {Children.toArray(children).map((enfant, i) => (
        <View key={i} className="flex-row">
          {enfant}
        </View>
      ))}
    </View>
  );
}
