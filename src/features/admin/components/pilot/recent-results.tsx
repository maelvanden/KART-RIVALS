import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import type { AdminPilotDetail } from '@/features/admin/panel/pilots';
import { useAdminPilotResults, useCancelResult, useReviewTimeAttack } from '@/features/admin/panel/results';
import { SectionTitle } from '@/features/social/components/section-title';
import { confirmAction } from '@/lib/confirm';
import { formatLapTime, formatMessageTime } from '@/lib/format';
import { colors, spacing } from '@/theme';

/** Derniers résultats validés : un défi ou une course frauduleux s'annule (ELO rendu), un Time Attack se refuse. */
export function RecentResults({ pilot: p }: { pilot: AdminPilotDetail }) {
  const results = useAdminPilotResults(p.id);
  const cancel = useCancelResult();
  const review = useReviewTimeAttack();
  const error = cancel.error ?? review.error;

  return (
    <>
      <SectionTitle title="Résultats récents" detail={results.data ? `${results.data.length}` : undefined} />
      {results.isPending ? <Loading /> : null}
      {results.data?.length === 0 ? <Text variant="caption">Aucun résultat validé.</Text> : null}
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
      {results.data?.map((r) => (
        <Card key={`${r.kind}-${r.id}`} style={styles.resultRow}>
          <View style={styles.flex}>
            <Text style={styles.bold} numberOfLines={1}>{r.label}</Text>
            <Text variant="caption" numberOfLines={1}>
              {r.track} · {formatMessageTime(r.date)}
            </Text>
          </View>
          {r.kind === 'time_attack' ? (
            <Text style={styles.resultValue}>{r.lap_ms ? formatLapTime(r.lap_ms) : ''}</Text>
          ) : (
            <Text style={[styles.resultValue, { color: (r.delta ?? 0) >= 0 ? colors.neon : colors.danger }]}>
              {(r.delta ?? 0) >= 0 ? '+' : ''}
              {r.delta}
            </Text>
          )}
          <Button
            title={r.kind === 'time_attack' ? 'Refuser' : 'Annuler'}
            variant="quiet"
            disabled={cancel.isPending || review.isPending}
            onPress={() =>
              r.kind === 'time_attack'
                ? confirmAction(
                    'Refuser ce Time Attack ?',
                    'Le chrono sort des records et du badge vérifié, ses points sont repris.',
                    'Refuser',
                    () => review.mutate({ id: r.id, valid: false, reason: 'Refusé depuis la fiche pilote' }),
                  )
                : confirmAction(
                    r.kind === 'match' ? 'Annuler ce défi ?' : 'Annuler cette course ?',
                    'L’ELO gagné ou perdu est rendu à tous les pilotes concernés, les victoires et les points sont repris.',
                    'Annuler le résultat',
                    () => cancel.mutate({ kind: r.kind as 'match' | 'race', id: r.id, note: 'Annulé depuis la fiche pilote' }),
                  )
            }
          />
        </Card>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '800' },
  error: { color: colors.danger },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  resultValue: { fontWeight: '900' },
});
