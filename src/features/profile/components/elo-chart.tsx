import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Segmented } from '@/components/ui/segmented';
import { Text } from '@/components/ui/text';
import { type EloPeriod, pointsInPeriod, summarize } from '@/features/profile/elo-stats';
import { eloShareText } from '@/features/profile/share-text';
import { useShare } from '@/features/profile/use-share';
import { colors, spacing } from '@/theme';
import type { EloPoint } from '@/types/models';

const HEIGHT = 90;
/** Au-delà, les barres deviennent illisibles : on garde les plus récentes. */
const MAX_BARS = 40;
const dayFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const PERIODS: { value: EloPeriod; label: string }[] = [
  { value: '30d', label: '30 jours' },
  { value: '90d', label: '90 jours' },
  { value: 'all', label: 'Tout' },
];

/** Évolution ELO : barres par match, dates de début et de fin, record et bilan de la période. */
/** `shareable` est faux sur la fiche d'un autre pilote : le texte partagé parle à la première personne. */
export function EloChart({ points, shareable = true }: { points: EloPoint[]; shareable?: boolean }) {
  const [period, setPeriod] = useState<EloPeriod>('all');
  const share = useShare();
  if (points.length === 0) return null;

  const inPeriod = pointsInPeriod(points, period);
  const summary = summarize(inPeriod);
  const bars = inPeriod.slice(-MAX_BARS);
  const values = bars.map((p) => p.elo_after);
  const min = Math.min(...values, Infinity) - 20;
  const max = Math.max(...values, -Infinity) + 20;

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Text variant="label">Progression ELO</Text>
        {summary ? (
          <Text style={[styles.delta, { color: summary.net >= 0 ? colors.neon : colors.danger }]}>
            {summary.net >= 0 ? '+' : ''}
            {summary.net} ELO · {summary.matches} match{summary.matches > 1 ? 's' : ''}
          </Text>
        ) : null}
      </View>

      <Segmented options={PERIODS} value={period} onChange={setPeriod} />

      {summary ? (
        <>
          <View style={styles.chart} accessibilityLabel={`ELO de ${summary.low} à ${summary.peak}`}>
            {bars.map((p, i) => (
              <View
                key={`${p.created_at}-${i}`}
                style={[
                  styles.bar,
                  {
                    height: ((p.elo_after - min) / (max - min)) * HEIGHT,
                    backgroundColor: p.delta >= 0 ? colors.neon : colors.danger,
                    opacity: 0.35 + (0.65 * (i + 1)) / bars.length,
                  },
                ]}
              />
            ))}
          </View>
          <View style={styles.dates}>
            <Text variant="caption">{dayFormat.format(new Date(bars[0].created_at))}</Text>
            <Text variant="caption">{dayFormat.format(new Date(summary.lastAt))}</Text>
          </View>
          <View style={styles.stats}>
            <Stat label="Actuel" value={summary.current} />
            <Stat label="Record" value={summary.peak} />
            <Stat label="Plus bas" value={summary.low} />
          </View>
          {shareable ? (
            <Button
              title="Partager ma progression"
              variant="quiet"
              onPress={() => share(eloShareText(summary, PERIODS.find((p) => p.value === period)!.label))}
            />
          ) : null}
        </>
      ) : (
        <Text variant="caption">Aucun match sur cette période.</Text>
      )}
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text variant="label">{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  delta: { fontSize: 13, fontWeight: '800' },
  chart: { height: HEIGHT, flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  bar: { flex: 1, borderRadius: 3, minHeight: 4 },
  dates: { flexDirection: 'row', justifyContent: 'space-between' },
  stats: { flexDirection: 'row', justifyContent: 'space-around' },
  stat: { alignItems: 'center', gap: 2 },
  statValue: { fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
});
