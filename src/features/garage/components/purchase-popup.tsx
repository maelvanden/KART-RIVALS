import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { KartViewer } from '@/features/avatar/components/kart-viewer';
import type { AvatarConfig } from '@/features/avatar/config';
import type { KartPiece } from '@/features/avatar/pilot-3d';
import { colors, radius, spacing } from '@/theme';

type Props = {
  piece: KartPiece;
  /** Catégorie (« Nez », « Jantes »…). */
  label: string;
  name: string;
  /** Le kart avec la pièce achetée. */
  config: Partial<AvatarConfig>;
  onClose: () => void;
};

/** Pop-up d'achat : la pièce seule qui tourne en vitrine et son nom, sur un halo de lumière, avec un reflet. */
export function PurchasePopup({ piece, label, name, config, onClose }: Props) {
  const still = useReducedMotion(); // « Réduire les animations » : lumière fixe, ni reflet ni rebond.
  const spin = useSharedValue(0);
  const shine = useSharedValue(0);
  const pop = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    spin.set(withRepeat(withTiming(360, { duration: 24000, easing: Easing.linear }), -1));
    shine.set(withDelay(450, withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) })));
    pop.set(withSpring(1, { damping: 14, stiffness: 140 }));
  }, [spin, shine, pop]);

  const card = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.get() * 2),
    transform: [{ scale: 0.5 + pop.get() * 0.5 }],
  }));

  const rays = useAnimatedStyle(() => ({ opacity: Math.min(1, pop.get()), transform: [{ rotate: `${spin.get()}deg` }] }));
  const glint = useAnimatedStyle(() => ({
    opacity: shine.get() > 0 && shine.get() < 1 ? 1 : 0,
    transform: [{ translateX: -260 + shine.get() * 620 }, { rotate: '18deg' }],
  }));

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop} accessibilityViewIsModal>
        <View style={styles.halo} pointerEvents="none">
          <Animated.View style={rays}>
            <Image source={require('../../../../assets/fx/halo.svg')} style={styles.sun} />
          </Animated.View>
        </View>
        <Animated.View style={[styles.card, card]}>
          <Text style={styles.kicker}>NOUVEAU ! · {label.toUpperCase()}</Text>
          <KartViewer config={config} piece={piece} height={260} />
          <Text variant="heading" style={styles.name}>
            {name}
          </Text>
          <Text variant="caption" style={styles.note}>
            C&apos;est monté sur ton kart.
          </Text>
          <Button title="Super !" onPress={onClose} />
          {still ? null : (
            <Animated.View style={[styles.glint, glint]} pointerEvents="none">
              <LinearGradient
                colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: spacing.lg, backgroundColor: 'rgba(8, 9, 12, 0.85)' },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.neon,
    backgroundColor: colors.surface,
    overflow: 'hidden', // le reflet reste dans la carte
  },
  kicker: { textAlign: 'center', fontSize: 14, fontWeight: '900', letterSpacing: 2, color: colors.neon },
  name: { textAlign: 'center' },
  note: { textAlign: 'center' },
  halo: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  sun: { width: 820, height: 820 },
  glint: { position: 'absolute', top: -60, bottom: -60, left: 0, width: 130 },
});
