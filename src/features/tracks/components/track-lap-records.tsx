import { Pressable, StyleSheet, View } from 'react-native';

import { PilotRow } from '@/components/pilot-row';
import { Text } from '@/components/ui/text';
import { useReportTimingSession } from '@/features/timing/review';
import { confirmAction } from '@/lib/confirm';
import { formatLapTime } from '@/lib/format';
import { colors, spacing } from '@/theme';
import type { TrackLapRecord } from '@/types/models';

const podium = ['#FFC83D', '#C0C7D1', '#CD7F32'];
const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

const isImported = (r: TrackLapRecord) => r.source === 'timing_import';

/** Top des meilleurs tours d'un circuit. Un temps importé du circuit porte la mention « Importé » et peut être signalé. */
export function TrackLapRecords({ records, myId }: { records: TrackLapRecord[]; myId: string | undefined }) {
  const report = useReportTimingSession();

  function askReport(r: TrackLapRecord) {
    if (!r.source_id) return;
    const sessionId = r.source_id;
    confirmAction(
      'Signaler ce temps ?',
      `Tu penses que le temps de ${r.username} (${formatLapTime(r.lap_ms)}) est faux ? L’équipe le vérifiera. ${r.username} ne saura pas qui a signalé.`,
      'Signaler',
      () => report.mutate({ sessionId }),
    );
  }

  return (
    <View style={styles.list}>
      {records.map((r) => {
        const day = dayFormat.format(new Date(r.set_at));
        const imported = isImported(r);
        return (
          <View key={r.pilot_id} style={styles.item}>
            <PilotRow
              pilotId={r.pilot_id}
              username={r.username}
              avatarUrl={r.avatar_url}
              rank={r.rank}
              elo={0}
              highlighted={r.pilot_id === myId}
              subtitle={`${r.position === 1 ? `Record · ${day}` : day}${imported ? ' · Importé' : ''}`}
              leading={<Text style={[styles.position, { color: podium[r.position - 1] ?? colors.textMuted }]}>{r.position}</Text>}
              trailing={
                <Text style={[styles.lap, r.position === 1 && { color: podium[0] }]}>{formatLapTime(r.lap_ms)}</Text>
              }
            />
            {imported && r.pilot_id !== myId && r.source_id ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Signaler le temps de ${r.username}`}
                disabled={report.isPending}
                onPress={() => askReport(r)}
                style={styles.report}>
                <Text variant="caption" style={styles.reportText}>
                  {report.isSuccess && report.variables?.sessionId === r.source_id ? 'Signalement envoyé' : 'Signaler ce temps'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {records.some(isImported) ? (
        <Text variant="caption">
          « Importé » : chrono lu sur le chronométrage du circuit par le pilote, contrôlé par l’équipe, pas encore certifié.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  item: { gap: spacing.xs },
  position: { width: 28, textAlign: 'center', fontSize: 20, fontWeight: '900', fontStyle: 'italic' },
  lap: { fontSize: 18, fontWeight: '900', fontStyle: 'italic', color: colors.neon, fontVariant: ['tabular-nums'] },
  report: { alignSelf: 'flex-end', paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  reportText: { color: colors.textMuted, textDecorationLine: 'underline' },
});
