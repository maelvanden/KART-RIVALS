import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { analyzeSectors } from '@/features/chronos/analysis';
import { useChronoSessions, useDeleteChrono } from '@/features/chronos/api';
import { formatSessionDay } from '@/features/timing/components/session-row';
import { confirmAction } from '@/lib/confirm';
import { formatLapTime } from '@/lib/format';
import { colors, spacing } from '@/theme';

const seconds = (ms: number) => `${(ms / 1000).toFixed(3).replace('.', ',')} s`;
const signed = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${seconds(Math.abs(ms))}`;

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.line}>
      <Text variant="caption" style={styles.flex}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

/** Analyse d'une séance : tour idéal, chaque secteur, et le détail tour par tour. */
export default function ChronoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sessions = useChronoSessions();
  const remove = useDeleteChrono();

  if (sessions.isLoading) return <Screen safeTop={false}><Loading /></Screen>;
  if (sessions.error) return <Screen safeTop={false}><ErrorState error={sessions.error} /></Screen>;
  const all = sessions.data ?? [];
  const index = all.findIndex((s) => s.id === id);
  const session = all[index];
  const a = session ? analyzeSectors(session.laps, session.reference) : null;
  if (!session || !a) return <Screen safeTop={false}><EmptyState title="Séance introuvable" message="Elle a peut-être été supprimée." /></Screen>;
  // La liste va de la plus récente à la plus ancienne : la précédente sur ce circuit vient après.
  const previous = all.slice(index + 1).find((s) => s.track_id === session.track_id);

  return (
    <Screen safeTop={false}>
      <View style={styles.head}>
        <Text variant="label">{formatSessionDay(session.session_date)}</Text>
        <Text variant="title">{session.track?.name ?? 'Circuit'}</Text>
        <Text variant="caption">{[session.session_label, session.position ? `Position ${session.position}` : null].filter(Boolean).join(' · ')}</Text>
      </View>

      <Card style={styles.block}>
        <Line label="Meilleur tour" value={formatLapTime(a.bestLapMs)} />
        {a.idealMs !== null ? (
          <>
            <Line label="Tour idéal (tes meilleurs secteurs)" value={formatLapTime(a.idealMs)} />
            <Line label="À gagner en les enchaînant" value={seconds(Math.max(0, a.bestLapMs - a.idealMs))} />
          </>
        ) : null}
        {session.reference ? <Line label="Écart au meilleur tour de la séance" value={signed(a.bestLapMs - session.reference.ms)} /> : null}
        {previous ? <Line label={`Depuis le ${formatSessionDay(previous.session_date)}`} value={signed(a.bestLapMs - previous.best_lap_ms)} /> : null}
      </Card>

      {a.sectors.map((s, i) =>
        s ? (
          <Card key={i} style={[styles.block, a.focus === i && styles.focus]}>
            <View style={styles.line}>
              <Text variant="heading" style={styles.flex}>Secteur {i + 1}</Text>
              {a.focus === i ? <Text style={styles.focusText}>À travailler</Text> : null}
            </View>
            <Line label={`Meilleur (tour ${s.bestLap})`} value={seconds(s.bestMs)} />
            <Line label="Moyenne" value={seconds(s.averageMs)} />
            <Line label="Perdu en moyenne sur ton meilleur" value={signed(s.lossMs)} />
            <Line label="Régularité" value={`± ${seconds(s.spreadMs)}`} />
            {s.gapMs !== null ? <Line label="Écart au meilleur de la séance" value={signed(s.gapMs)} /> : null}
          </Card>
        ) : null,
      )}

      <Card style={styles.block}>
        <Text variant="label">Tour par tour</Text>
        <View style={styles.line}>
          {['Tour', 'S1', 'S2', 'S3', 'Temps'].map((h) => (
            <Text key={h} variant="label" style={styles.cell}>{h}</Text>
          ))}
        </View>
        {session.laps.map((lap) => (
          <View key={lap.n} style={[styles.line, !a.cleanLaps.includes(lap.n) && styles.slow]}>
            <Text style={styles.cell}>{lap.n}</Text>
            {lap.s.map((v, i) => (
              <Text key={i} style={[styles.cell, v !== null && v === a.sectors[i]?.bestMs && styles.best]}>
                {v === null ? '–' : formatLapTime(v)}
              </Text>
            ))}
            <Text style={[styles.cell, lap.ms === a.bestLapMs && styles.best]}>{lap.ms === null ? '–' : formatLapTime(lap.ms)}</Text>
          </View>
        ))}
        <Text variant="caption">
          En couleur : tes meilleurs. Les tours estompés sont à plus de 7 % du meilleur et ne comptent pas dans les moyennes.
          {session.reference ? ' La référence vient des secteurs des meilleurs tours du classement.' : ''}
        </Text>
      </Card>

      <Button
        title="Supprimer cette séance"
        variant="quiet"
        loading={remove.isPending}
        onPress={() =>
          confirmAction('Supprimer la séance ?', 'Ses tours seront effacés de ton carnet.', 'Supprimer', () =>
            remove.mutate(session.id, { onSuccess: () => router.replace('/chronos') }),
          )
        }
      />
      {remove.error ? <Text style={styles.error}>{remove.error.message}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
  block: { gap: spacing.xs },
  focus: { borderLeftWidth: 3, borderLeftColor: colors.orange },
  focusText: { color: colors.orange, fontWeight: '800' },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  value: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  cell: { flex: 1, textAlign: 'center', fontSize: 13, fontVariant: ['tabular-nums'] },
  best: { color: colors.neon, fontWeight: '800' },
  slow: { opacity: 0.5 },
  error: { color: colors.danger },
});
