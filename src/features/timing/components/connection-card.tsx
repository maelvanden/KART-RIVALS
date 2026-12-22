import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { formatLapTime } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';

import { PROVIDER_LABELS, type TimingConnection, type TimingSummary } from '../api';

const syncFormat = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const STATUS = {
  active: { label: 'Relié', color: colors.neon, background: colors.neonDim },
  error: { label: 'Erreur', color: colors.danger, background: 'rgba(255, 59, 92, 0.14)' },
  disconnected: { label: 'Coupé', color: colors.textMuted, background: colors.surfaceAlt },
  suspended: { label: 'Suspendu', color: colors.danger, background: 'rgba(255, 59, 92, 0.14)' },
} as const;

type Props = {
  connection: TimingConnection;
  summary: TimingSummary;
  onRefresh: () => void;
  onSeeSessions: () => void;
  onDisconnect: () => void;
  busy?: boolean;
};

/** Un circuit relié : statut, sessions importées, dernière synchronisation et gestion de la liaison. */
export function ConnectionCard({ connection, summary, onRefresh, onSeeSessions, onDisconnect, busy }: Props) {
  const status = STATUS[connection.status];
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={styles.title}>
          <Text variant="heading" numberOfLines={1}>{connection.track?.name ?? 'Circuit'}</Text>
          <Text variant="caption">
            {PROVIDER_LABELS[connection.provider]}
            {connection.track?.city ? ` · ${connection.track.city}` : ''}
          </Text>
        </View>
        <View style={[styles.chip, { backgroundColor: status.background }]}>
          <Text style={[styles.chipText, { color: status.color }]}>{status.label}</Text>
        </View>
      </View>

      <View style={styles.stats}>
        <Stat label="Sessions importées" value={String(summary.count)} />
        <Stat label="Meilleur tour" value={summary.bestLapMs ? formatLapTime(summary.bestLapMs) : '–'} />
      </View>

      <View style={styles.sync}>
        <Icon name={icons.clock} size={14} color={colors.textMuted} />
        <Text variant="caption">
          {connection.last_synced_at ? `Dernière synchronisation : ${syncFormat.format(new Date(connection.last_synced_at))}` : 'Jamais synchronisé'}
        </Text>
      </View>

      {connection.status === 'error' ? (
        <Text style={styles.error}>
          {connection.last_error ?? 'La dernière synchronisation a échoué.'} Réessaie : tes chronos déjà importés sont conservés.
        </Text>
      ) : null}

      <Text variant="caption">Importés depuis le chronométrage du circuit : ils comptent au classement du circuit après un contrôle, avec la mention « Importé ».</Text>

      {summary.count > 0 ? (
        <Button title={`Voir mes ${summary.count} sessions`} variant="secondary" onPress={onSeeSessions} />
      ) : null}

      {connection.status === 'suspended' ? (
        <Text style={styles.error}>Cette liaison a été suspendue par l’équipe : plus d’actualisation, et ses temps ne comptent plus au classement. Contacte le support.</Text>
      ) : null}

      <View style={styles.actions}>
        <View style={styles.grow}>
          {connection.status !== 'suspended' ? (
            <Button title="Actualiser" onPress={onRefresh} disabled={busy} icon={<Icon name={icons.link} size={16} color={colors.onNeon} />} />
          ) : null}
        </View>
        <Button title="Déconnecter" variant="quiet" onPress={onDisconnect} disabled={busy} />
      </View>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text variant="label">{label}</Text>
      <Text variant="title">{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { flex: 1, gap: spacing.xs },
  chip: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2 },
  chipText: { fontSize: 11, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' },
  stats: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1, gap: spacing.xs, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.md },
  sync: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  error: { color: colors.danger },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
});
