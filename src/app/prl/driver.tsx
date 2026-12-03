import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { usePrlDriverHistory, type PrlScoredResult } from '@/features/prl/results';
import { formatLapTime, STATUS_LABELS } from '@/features/prl/results-utils';
import { StatTiles } from '@/features/profile/components/stat-tiles';
import { colors, fonts, radius, spacing } from '@/theme';

/** Fiche d'un pilote de la PRL : totaux, meilleur tour et historique des manches. */
export default function PrlDriverScreen() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const history = usePrlDriverHistory(name);
  const rows = history.data ?? [];

  const finished = rows.filter((r) => r.status === 'finished');
  const wins = finished.filter((r) => r.position === 1).length;
  const podiums = finished.filter((r) => r.position <= 3).length;
  const fastest = rows.filter((r) => r.fastest_lap).length;
  const points = rows.reduce((n, r) => n + r.points, 0);
  const bestLap = rows.reduce<number | null>((m, r) => (r.best_lap_ms && (m === null || r.best_lap_ms < m) ? r.best_lap_ms : m), null);
  const teamNow = rows.find((r) => r.team_name);
  const profileId = rows.find((r) => r.profile_id)?.profile_id ?? null;

  return (
    <Screen safeTop={false} refreshing={history.isRefetching} onRefresh={history.refetch}>
      <View style={styles.head}>
        <Text variant="label" style={{ color: colors.orange }}>
          PACE RACING LEAGUE
        </Text>
        <Text variant="title">{name}</Text>
        {teamNow?.team_name ? (
          <View style={styles.team}>
            <View style={[styles.dot, { backgroundColor: teamNow.team_color ?? colors.textMuted }]} />
            <Text variant="caption">{teamNow.team_name}</Text>
          </View>
        ) : null}
      </View>

      {history.isPending ? <Loading /> : null}
      {history.error ? <ErrorState error={history.error} /> : null}
      {history.data && rows.length === 0 ? (
        <EmptyState title="Aucun résultat" message="Ce pilote n’a pas encore de manche enregistrée." />
      ) : null}

      {rows.length > 0 ? (
        <>
          <StatTiles
            tiles={[
              { label: 'Points', value: points },
              { label: 'Victoires', value: wins, color: colors.orange },
              { label: 'Podiums', value: podiums, color: colors.text },
              { label: 'Manches', value: rows.length, color: colors.text },
            ]}
          />
          <Card style={styles.card}>
            <View style={styles.stat}>
              <Text variant="label">Meilleur tour</Text>
              <Text style={styles.big}>{formatLapTime(bestLap)}</Text>
            </View>
            <View style={styles.stat}>
              <Text variant="label">Meilleurs tours en course</Text>
              <Text style={styles.big}>{fastest}</Text>
            </View>
          </Card>
          {profileId ? (
            <Button title="Voir sa licence Kart Rivals" variant="secondary" onPress={() => router.push({ pathname: '/pilot/[id]', params: { id: profileId } })} />
          ) : null}

          <Text variant="heading">Historique</Text>
          <View style={styles.list}>
            {rows.map((r) => (
              <HistoryRow key={r.id} r={r} />
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function HistoryRow({ r }: { r: PrlScoredResult }) {
  const ok = r.status === 'finished';
  return (
    <Card style={styles.history}>
      <View style={styles.posBox}>
        <Text style={[styles.pos, ok && r.position <= 3 && { color: colors.neon }]}>{ok ? `P${r.position}` : r.status === 'dnf' ? 'ABD' : 'DSQ'}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1}>
          M{r.round_no} · {r.round_title}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {[r.season_name, r.circuit, new Date(r.starts_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })].filter(Boolean).join(' · ')}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {[r.team_name, r.best_lap_ms ? `Meilleur tour ${formatLapTime(r.best_lap_ms)}${r.fastest_lap ? ' 🟣' : ''}` : null, ok ? null : STATUS_LABELS[r.status]]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <Text style={styles.pts}>{r.points} pts</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
  team: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  card: { flexDirection: 'row', gap: spacing.lg },
  stat: { flex: 1, gap: 2 },
  big: { fontFamily: fonts.display, fontSize: 24, color: colors.text },
  list: { gap: spacing.sm },
  history: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  posBox: { width: 46, height: 40, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  pos: { fontFamily: fonts.display, fontSize: 16, color: colors.text },
  pts: { fontFamily: fonts.display, fontSize: 16, color: colors.neon },
});
