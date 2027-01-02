import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useChronoSessions } from '@/features/chronos/api';
import { formatSessionDay } from '@/features/timing/components/session-row';
import { formatLapTime } from '@/lib/format';
import { spacing } from '@/theme';

/** Carnet des séances importées depuis les mails de résultats. */
export default function ChronosScreen() {
  const sessions = useChronoSessions();
  return (
    <Screen
      safeTop={false}
      refreshing={sessions.isRefetching}
      onRefresh={() => {
        void sessions.refetch();
      }}>
      <Text variant="caption">
        Ton carnet personnel, pour analyser tes secteurs. Ces chronos ne comptent pas dans les classements.
      </Text>
      <Button title="Importer un mail de résultats" size="lg" onPress={() => router.push('/chronos/new')} />
      {sessions.isLoading ? <Loading /> : null}
      {sessions.error ? <ErrorState error={sessions.error} /> : null}
      {sessions.data?.length === 0 ? (
        <EmptyState title="Aucune séance" message="Importe la capture du mail que le circuit t’envoie après ta session." />
      ) : null}
      {sessions.data?.map((s) => (
        <Pressable key={s.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/chronos/[id]', params: { id: s.id } })}>
          <Card style={styles.row}>
            <View style={styles.text}>
              <Text variant="label">{formatSessionDay(s.session_date)}</Text>
              <Text variant="heading" numberOfLines={1}>{s.track?.name ?? 'Circuit'}</Text>
              <Text variant="caption" numberOfLines={1}>
                {[s.session_label, s.position ? `Position ${s.position}` : null, `${s.laps.length} tours`].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text variant="title">{formatLapTime(s.best_lap_ms)}</Text>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, gap: spacing.xs },
});
