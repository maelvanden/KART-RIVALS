import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { analyzeLaps } from '@/features/timing/insights';
import { formatLapTime } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';

const seconds = (ms: number) => `${(ms / 1000).toFixed(3).replace('.', ',')} s`;

/** Lecture des tours d'une session : meilleur tour, moyenne, régularité et tours lents. */
export function LapAnalysisCard({ laps }: { laps: number[] }) {
  const a = analyzeLaps(laps);
  if (!a) return null;
  const rows = [
    ['Meilleur tour', `${formatLapTime(a.bestMs)} (tour ${a.bestLap})`],
    [`Moyenne (${a.cleanLaps} tours propres)`, formatLapTime(a.averageMs)],
    ['Écart moyen / meilleur', `+${seconds(a.averageMs - a.bestMs)}`],
    ['Régularité', `± ${seconds(a.spreadMs)}`],
    ['Tours lents', a.slowLaps.length ? a.slowLaps.join(', ') : 'Aucun'],
  ];
  return (
    <View style={styles.box}>
      <Text variant="label">Analyse</Text>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text variant="caption" style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
      <Text variant="caption">Un tour lent est à plus de 7 % du meilleur : sortie des stands, trafic ou erreur.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  label: { flex: 1 },
  value: { color: colors.text, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
