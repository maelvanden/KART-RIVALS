import { useEffect } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { KartViewer } from '@/features/avatar/components/kart-viewer';
import type { AvatarConfig } from '@/features/avatar/config';
import type { KartPiece } from '@/features/avatar/pilot-3d';
import { colors, radius, spacing } from '@/theme';

const TINTS = [colors.neon, '#FFFFFF', '#FF3B5C', '#5AA9FF', '#FFC83D'];
/** Confettis répartis en étoile ; distances et tailles variées sans tirage au sort. */
const PIECES = Array.from({ length: 40 }, (_, i) => ({
  angle: (i / 40) * Math.PI * 2,
  reach: 130 + ((i * 47) % 140),
  size: 7 + (i % 3) * 3,
  turns: (i % 2 ? 1 : -1) * (1 + (i % 3)),
  color: TINTS[i % TINTS.length],
}));

type Props = {
  piece: KartPiece;
  /** Catégorie (« Nez », « Jantes »…). */
  label: string;
  name: string;
  /** Le kart avec la pièce achetée. */
  config: Partial<AvatarConfig>;
  onClose: () => void;
};

/** Pop-up d'achat : la pièce seule qui tourne en vitrine, son nom, et des confettis. */
export function PurchasePopup({ piece, label, name, config, onClose }: Props) {
  const still = useReducedMotion(); // « Réduire les animations » : ni confettis ni rebond.
  const burst = useSharedValue(0);
  const pop = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    burst.set(withTiming(1, { duration: 2000, easing: Easing.linear }));
    pop.set(withSpring(1, { damping: 12, stiffness: 160 }));
  }, [burst, pop]);

  const card = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.get() * 2),
    transform: [{ scale: 0.5 + pop.get() * 0.5 }],
  }));

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop} accessibilityViewIsModal>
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
        </Animated.View>
        {still ? null : (
          <View style={styles.confetti} pointerEvents="none">
            {PIECES.map((p, i) => (
              <Confetti key={i} piece={p} burst={burst} />
            ))}
          </View>
        )}
      </View>
    </Modal>
  );
}

function Confetti({ piece, burst }: { piece: (typeof PIECES)[number]; burst: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const t = burst.get();
    const out = 1 - (1 - t) ** 3; // départ vif, puis freinage
    return {
      opacity: Math.min(1, (1 - t) * 2.5),
      transform: [
        { translateX: Math.cos(piece.angle) * piece.reach * out },
        { translateY: Math.sin(piece.angle) * piece.reach * 1.4 * out + 220 * t * t }, // puis la gravité
        { rotate: `${piece.turns * 360 * t}deg` },
      ],
    };
  });
  return <Animated.View style={[styles.piece, { width: piece.size, height: piece.size * 1.6, backgroundColor: piece.color }, style]} />;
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
  },
  kicker: { textAlign: 'center', fontSize: 14, fontWeight: '900', letterSpacing: 2, color: colors.neon },
  name: { textAlign: 'center' },
  note: { textAlign: 'center' },
  confetti: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  piece: { position: 'absolute', borderRadius: 2 },
});
