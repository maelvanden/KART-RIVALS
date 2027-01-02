import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { summarize, useImportedSessions, useTimingConnections } from '@/features/timing/api';
import { SessionRow } from '@/features/timing/components/session-row';
import { formatLapTime } from '@/lib/format';
import { spacing } from '@/theme';

/** Toutes les sessions importées d'un circuit relié, les plus récentes d'abord. */
export default function TimingSessionsScreen() {
  const { connectionId } = useLocalSearchParams<{ connectionId: string }>();
  const connections = useTimingConnections();
  const sessions = useImportedSessions();

  if (connections.isLoading || sessions.isLoading) return <Screen safeTop={false}><Loading /></Screen>;
  const error = connections.error ?? sessions.error;
  if (error) return <Screen safeTop={false}><ErrorState error={error} /></Screen>;

  const connection = (connections.data ?? []).find((c) => c.id === connectionId);
  const mine = (sessions.data ?? []).filter((s) => s.connection_id === connectionId);
  const summary = summarize(sessions.data ?? [], connectionId);

  return (
    <Screen
      safeTop={false}
      refreshing={sessions.isRefetching}
      onRefresh={() => {
        void sessions.refetch();
      }}>
      <View style={styles.head}>
        <Text variant="title">{connection?.track?.name ?? 'Circuit'}</Text>
        <Text variant="caption">Importées depuis le chronométrage du circuit. Elles comptent au classement du circuit après un contrôle automatique, puis une validation de l’équipe pour les meilleures places.</Text>
      </View>

      {mine.length === 0 ? (
        <EmptyState title="Aucune session importée" message="Reviens sur la liste des circuits et appuie sur « Actualiser »." />
      ) : (
        <>
          <View style={styles.stats}>
            <Card style={styles.stat}>
              <Text variant="label">Sessions</Text>
              <Text variant="title">{summary.count}</Text>
            </Card>
            <Card style={styles.stat}>
              <Text variant="label">Meilleur tour</Text>
              <Text variant="title">{summary.bestLapMs ? formatLapTime(summary.bestLapMs) : '–'}</Text>
            </Card>
          </View>
          {mine.map((s) => (
            <SessionRow key={s.id} session={s} isPersonalBest={s.best_lap_ms === summary.bestLapMs}
              track={connection?.track ? { id: connection.track_id, name: connection.track.name } : undefined}
            />
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs },
  stats: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1, gap: spacing.xs },
});
