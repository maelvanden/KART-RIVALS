import { StyleSheet, View } from 'react-native';

import { Icon, icons, type IconName } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { roundCount, statusLabel } from '@/features/tournaments/bracket';
import { OfficialTag } from '@/features/tournaments/components/official-tag';
import { TournamentBanner } from '@/features/tournaments/components/tournament-banner';
import { colors, radius, spacing } from '@/theme';
import type { Tournament } from '@/types/models';

/** En-tête d'un tournoi : bannière, statut, et chiffres clés (pilotes, tours, type de duel). */
export function TournamentHeader({ tournament: t }: { tournament: Tournament }) {
  const rounds = roundCount(t.size);
  return (
    <>
      <TournamentBanner bannerUrl={t.banner_url} coverUrl={t.track.cover_url} height={200}>
        {t.is_official ? <OfficialTag /> : null}
        <View style={[styles.status, t.status === 'registration' ? styles.statusOpen : t.status === 'running' ? styles.statusLive : null]}>
          <Text style={[styles.statusText, t.status === 'registration' && { color: colors.onNeon }]}>{statusLabel[t.status]}</Text>
        </View>
        <Text variant="title" numberOfLines={2}>
          {t.name}
        </Text>
        <Text style={styles.bannerLine} numberOfLines={1}>
          {t.track.name} · {t.track.city}
          {t.is_private ? ' · 🔒 privé' : ''}
        </Text>
      </TournamentBanner>

      <View style={styles.facts}>
        <Fact icon={icons.group} value={`${t.entries.length}/${t.size}`} label="pilotes" />
        <Fact icon={icons.trophy} value={String(rounds)} label={rounds > 1 ? 'tours' : 'tour'} />
        <Fact icon={t.format === 'lap_time' ? icons.timer : icons.challenge} value={t.format === 'lap_time' ? 'Chrono' : 'Position'} label="duels" />
      </View>
    </>
  );
}

function Fact({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  return (
    <View style={styles.fact}>
      <Icon name={icon} size={18} color={colors.neon} />
      <Text style={styles.factValue}>{value}</Text>
      <Text variant="caption">{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  status: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surfaceAlt,
  },
  statusOpen: { backgroundColor: colors.neon },
  statusLive: { backgroundColor: colors.orange },
  statusText: { fontSize: 11, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 1 },
  bannerLine: { color: colors.text, opacity: 0.85, fontWeight: '600' },
  facts: { flexDirection: 'row', gap: spacing.sm },
  fact: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  factValue: { fontSize: 18, fontWeight: '900' },
});
