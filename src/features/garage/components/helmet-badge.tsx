import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { gearArtFlat } from '@/features/garage/art';
import { useWornHelmet } from '@/features/garage/worn';
import { colors } from '@/theme';

type Props = { pilotId: string | null | undefined; size: number };

/** Petite pastille « casque porté » à poser dans le coin d'une photo de pilote ; rien s'il n'a que la location. */
export function HelmetBadge({ pilotId, size }: Props) {
  const helmetId = useWornHelmet(pilotId);
  const source = helmetId ? gearArtFlat[helmetId] : undefined;
  if (!source) return null;
  const box = Math.round(size * 0.5);
  return (
    <View pointerEvents="none" style={[styles.badge, { width: box, height: box, borderRadius: box / 2 }]}>
      <Image source={source} style={{ width: box * 0.82, height: box * 0.82 }} contentFit="contain" accessibilityLabel="Casque équipé" />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
