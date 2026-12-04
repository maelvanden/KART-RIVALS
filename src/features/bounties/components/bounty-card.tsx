import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { bountyState, prizesLeft, type TrackBounty } from '@/features/bounties/api';
import { formatLapTime } from '@/lib/format';
import { colors, fonts, radius, spacing } from '@/theme';

const day = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

/** « Jusqu'au 31 déc. », « Dès le 8 déc. » ou « Terminé le 2 déc. ». */
export function bountyWhen(b: Pick<TrackBounty, 'starts_at' | 'ends_at'>): string {
  const state = bountyState(b);
  if (state === 'upcoming') return `Du ${day.format(new Date(b.starts_at))} au ${day.format(new Date(b.ends_at))}`;
  return `${state === 'ended' ? 'Terminé le' : 'Jusqu’au'} ${day.format(new Date(b.ends_at))}`;
}

/** « 3 lots sur 5 restants », « Lots illimités » ou « Plus de lot ». */
export function prizesText(b: Pick<TrackBounty, 'max_winners' | 'winners'>): string {
  const left = prizesLeft(b);
  if (left === null) return 'Lot pour chaque pilote qui bat le temps';
  if (left === 0) return 'Tous les lots sont partis';
  return b.max_winners === 1 ? 'Un seul lot, au premier qui bat le temps' : `${left} lot${left > 1 ? 's' : ''} sur ${b.max_winners} restant${left > 1 ? 's' : ''}`;
}

/** Carte d'un défi sponsorisé : temps cible, lot, circuit, ma situation. */
export function BountyCard({ bounty: b, hideTrack }: { bounty: TrackBounty; hideTrack?: boolean }) {
  const state = bountyState(b);
  const accent = state === 'ended' ? colors.textMuted : colors.orange;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Défi ${b.title} : bats ${formatLapTime(b.target_ms)} secondes, lot ${b.prize}`}
      onPress={() => router.push({ pathname: '/bounty/[id]', params: { id: b.id } })}
      style={({ pressed }) => [styles.card, b.i_won && styles.won, pressed && styles.pressed]}>
      <View style={[styles.target, { borderColor: accent }]}>
        <Icon name={icons.trophy} size={16} color={accent} />
        <Text style={[styles.time, { color: accent }]} numberOfLines={1} adjustsFontSizeToFit>
          {formatLapTime(b.target_ms)}
        </Text>
      </View>
      <View style={styles.body}>
        <View style={styles.tags}>
          <Text style={[styles.tag, { color: accent, borderColor: accent }]}>
            {state === 'upcoming' ? 'Défi à venir' : state === 'ended' ? 'Défi terminé' : 'Défi karting'}
          </Text>
          {b.i_won ? <Text style={[styles.tag, styles.tagWon]}>Gagné</Text> : null}
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {b.title}
        </Text>
        <View style={styles.line}>
          <Icon name={icons.gift} size={13} color={colors.neon} />
          <Text style={styles.prize} numberOfLines={1}>
            {b.prize}
          </Text>
        </View>
        <Text variant="caption" numberOfLines={1}>
          {[hideTrack ? null : b.track_name, bountyWhen(b), b.qualifiers > 0 ? `${b.qualifiers} réussi${b.qualifiers > 1 ? 's' : ''}` : null]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <Icon name={icons.chevron} size={16} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: colors.orange,
    backgroundColor: colors.surface,
  },
  won: { borderColor: colors.neon, borderLeftColor: colors.neon },
  pressed: { opacity: 0.8 },
  target: {
    width: 64,
    height: 60,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
    backgroundColor: colors.surfaceAlt,
  },
  time: { fontFamily: fonts.display, fontSize: 16, lineHeight: 20 },
  body: { flex: 1, gap: 3 },
  tags: { flexDirection: 'row', gap: spacing.xs },
  tag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  tagWon: { color: colors.onNeon, backgroundColor: colors.neon, borderColor: colors.neon },
  title: { fontWeight: '800', fontSize: 15 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  prize: { flex: 1, fontWeight: '700', fontSize: 13, color: colors.neon },
});
