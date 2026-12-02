import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { hasStarted, useMyPrlRegistrations, usePrlRounds, usePrlSeason } from '@/features/prl/api';
import { colors, fonts, radius, spacing } from '@/theme';

/** Carte « Pace Racing League » du Paddock : prochaine manche, inscription, accès à l'espace de la ligue. */
export function PrlCard() {
  const season = usePrlSeason();
  const rounds = usePrlRounds(season.data?.id);
  const mine = useMyPrlRegistrations();
  const next = rounds.data?.find((r) => !hasStarted(r.starts_at));
  const registered = !!next && !!mine.data?.has(next.id);

  const subtitle = next
    ? `Manche ${next.round_no} · ${new Date(next.starts_at).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}${registered ? ' · inscrit ✓' : ''}`
    : season.data
      ? season.data.name
      : 'Ligue sim racing sur Discord';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Ouvrir l’espace Pace Racing League"
      onPress={() => router.push('/prl')}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.badge}>
        <Text style={styles.badgeText}>PRL</Text>
      </View>
      <View style={styles.text}>
        <Text variant="label">Sim racing · Discord</Text>
        <Text style={styles.title} numberOfLines={1}>
          Pace Racing League
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Icon name={icons.chevron} color={colors.textMuted} size={16} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: colors.orange,
  },
  badge: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.orangeDim,
    borderWidth: 1,
    borderColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontFamily: fonts.display, fontSize: 20, color: colors.orange },
  text: { flex: 1, gap: 1 },
  title: { fontFamily: fonts.display, fontSize: 22, lineHeight: 26, color: colors.text, textTransform: 'uppercase' },
  pressed: { opacity: 0.85 },
});
