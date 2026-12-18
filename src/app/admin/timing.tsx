import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAdminRoles } from '@/features/admin/api';
import { useReviewTimingSession, useTimingReviewQueue, type TimingReviewItem } from '@/features/timing/review';
import { confirmAction } from '@/lib/confirm';
import { formatLapTime } from '@/lib/format';
import { colors, spacing } from '@/theme';

const REASONS = {
  top_rank: 'Entrerait dans le top 5 du circuit',
  reported: 'Signalé par des pilotes',
  implausible: 'Refusé d’office : plus de 10 % plus rapide que le record connu',
  admin: 'Refusé par un admin',
} as const;

/** Temps importés du chronométrage à valider avant qu'ils n'entrent au classement d'un circuit. */
export default function AdminTimingScreen() {
  const roles = useAdminRoles();
  const allowed = !!roles.data?.is_app_admin;
  const queue = useTimingReviewQueue(allowed);
  const review = useReviewTimingSession();

  if (roles.isSuccess && !allowed) return <Screen safeTop={false}><EmptyState title="Accès réservé" /></Screen>;

  return (
    <Screen safeTop={false} refreshing={queue.isRefetching} onRefresh={() => void queue.refetch()}>
      <Text variant="caption">
        Ces temps viennent du chronométrage du circuit, lus par l’app du pilote : le serveur ne peut pas les vérifier. Compare
        avec le record du circuit, puis accepte (le temps entre au classement) ou refuse. Accepter un temps accepte aussi les
        plus lents du même pilote sur ce circuit.
      </Text>
      {queue.isPending ? <Loading /> : null}
      {queue.error ? <ErrorState error={queue.error} /> : null}
      {review.error ? <Text style={styles.error}>{review.error.message}</Text> : null}
      {queue.data?.length === 0 ? <EmptyState title="Rien à valider" message="Aucun temps importé n’attend de décision." /> : null}
      {queue.data?.map((q) => (
        <ReviewCard key={q.session_id} item={q} busy={review.isPending} onDecide={(approve) => review.mutate({ sessionId: q.session_id, approve })} />
      ))}
    </Screen>
  );
}

function ReviewCard({ item: q, busy, onDecide }: { item: TimingReviewItem; busy: boolean; onDecide: (approve: boolean) => void }) {
  const gap = q.track_record_ms ? q.best_lap_ms - q.track_record_ms : null;
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={styles.grow}>
          <Text variant="heading" numberOfLines={1}>{q.username}</Text>
          <Text variant="caption" numberOfLines={1}>{q.track_name}</Text>
        </View>
        <Text variant="title">{formatLapTime(q.best_lap_ms)}</Text>
      </View>
      <Text style={[styles.reason, q.review_status === 'rejected' && { color: colors.danger }]}>
        {q.review_reason ? REASONS[q.review_reason] : 'À examiner'}
        {q.report_count > 0 ? ` · ${q.report_count} signalement${q.report_count > 1 ? 's' : ''}` : ''}
      </Text>
      <Text variant="caption">
        {q.session_label ?? 'Session'} · {q.session_date}
        {q.kart_category ? ` · ${q.kart_category}` : ''}
        {q.position ? ` · position ${q.position}` : ''}
      </Text>
      <Text variant="caption">
        {q.track_record_ms
          ? `Record des autres pilotes : ${formatLapTime(q.track_record_ms)}${gap !== null ? ` (${gap < 0 ? '−' : '+'}${formatLapTime(Math.abs(gap))})` : ''}`
          : 'Aucun autre chrono sur ce circuit : rien à comparer'}
        {` · ${q.pilot_sessions} session${q.pilot_sessions > 1 ? 's' : ''} importée${q.pilot_sessions > 1 ? 's' : ''}`}
      </Text>
      <View style={styles.actions}>
        <View style={styles.grow}>
          <Button title="Accepter" loading={busy} onPress={() => onDecide(true)} />
        </View>
        <Button
          title="Refuser"
          variant="secondary"
          disabled={busy || q.review_status === 'rejected'}
          onPress={() =>
            confirmAction('Refuser ce temps ?', `Le temps de ${q.username} ne comptera pas au classement.`, 'Refuser', () => onDecide(false))
          }
        />
      </View>
      <Button title="Voir le pilote" variant="quiet" onPress={() => router.push({ pathname: '/pilot/[id]', params: { id: q.pilot_id } })} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
  reason: { color: colors.orange, fontWeight: '700', fontSize: 13 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  error: { color: colors.danger },
});
