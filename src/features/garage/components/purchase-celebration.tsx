import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Text } from '@/components/ui/text';
import { colors, radius, spacing } from '@/theme';

const DURATION = 1900;
const TINTS = [colors.neon, '#FFFFFF', '#FF3B5C', '#5AA9FF', '#FFC83D'];
/** Confettis répartis en étoile ; distances et tailles variées sans tirage au sort. */
const PIECES = Array.from({ length: 36 }, (_, i) => ({
  angle: (i / 36) * Math.PI * 2,
  reach: 90 + ((i * 47) % 100),
  size: 7 + (i % 3) * 3,
  turns: (i % 2 ? 1 : -1) * (1 + (i % 3)),
  color: TINTS[i % TINTS.length],
}));

/**
 * Fête d'un achat, posée par-dessus le kart : confettis qui jaillissent et retombent, et le nom de la pièce qui
 * claque. À monter avec une `key` par achat ; `onDone` la retire à la fin.
 */
export function PurchaseCelebration({ name, onDone }: { name: string; onDone: () => void }) {
  const still = useReducedMotion(); // « Réduire les animations » : le bandeau seul.
  const burst = useSharedValue(0);
  const pop = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    burst.set(withTiming(1, { duration: DURATION, easing: Easing.linear }));
    pop.set(withSpring(1, { damping: 11, stiffness: 180 }));
    const timer = setTimeout(onDone, DURATION);
    return () => clearTimeout(timer);
  }, [burst, pop, onDone]);

  const banner = useAnimatedStyle(() => ({
    opacity: Math.min(1, pop.get()) * Math.min(1, (1 - burst.get()) * 6),
    transform: [{ scale: 0.4 + pop.get() * 0.6 }, { rotate: '-4deg' }],
  }));

  return (
    <View style={styles.layer} pointerEvents="none" accessibilityLiveRegion="polite">
      {still ? null : PIECES.map((p, i) => <Confetti key={i} piece={p} burst={burst} />)}
      <Animated.View style={[styles.banner, banner]}>
        <Text style={styles.kicker}>NOUVEAU !</Text>
        <Text variant="heading" style={styles.name} numberOfLines={1}>
          {name}
        </Text>
      </Animated.View>
    </View>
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
        { translateY: Math.sin(piece.angle) * piece.reach * out + 160 * t * t }, // puis la gravité
        { rotate: `${piece.turns * 360 * t}deg` },
      ],
    };
  });
  return <Animated.View style={[styles.piece, { width: piece.size, height: piece.size * 1.6, backgroundColor: piece.color }, style]} />;
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  piece: { position: 'absolute', borderRadius: 2 },
  banner: {
    position: 'absolute',
    bottom: spacing.md,
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.neon,
  },
  kicker: { fontSize: 12, fontWeight: '900', letterSpacing: 2, color: colors.onNeon },
  name: { color: colors.onNeon },
});
