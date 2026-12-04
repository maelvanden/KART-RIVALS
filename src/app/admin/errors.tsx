import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chips } from '@/components/ui/chips';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAdminRoles } from '@/features/admin/api';
import {
  KIND_LABELS,
  useAppErrorSamples,
  useAppErrors,
  useResolveAppError,
  type AppErrorGroup,
} from '@/features/admin/app-errors';
import { dateTimeFormat } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';

const PERIODS = [
  { value: '1', label: '24 h' },
  { value: '7', label: '7 jours' },
  { value: '30', label: '30 jours' },
];

/** Plantages : erreurs JavaScript envoyées par l'appli, regroupées, les plus fréquentes d'abord. */
export default function AdminErrorsScreen() {
  const isAppAdmin = !!useAdminRoles().data?.is_app_admin;
  const [days, setDays] = useState('7');
  const [includeResolved, setIncludeResolved] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const groups = useAppErrors(Number(days), includeResolved, isAppAdmin);

  if (!isAppAdmin) return <Screen safeTop={false}><EmptyState title="Réservé aux admins appli" /></Screen>;

  return (
    <Screen safeTop={false} refreshing={groups.isRefetching} onRefresh={() => groups.refetch()}>
      <Segmented options={PERIODS} value={days} onChange={setDays} />
      <Chips
        options={[
          { value: false, label: 'À traiter' },
          { value: true, label: 'Y compris corrigés' },
        ]}
        value={includeResolved}
        onChange={setIncludeResolved}
      />
      <Text variant="caption">
        Erreurs des versions publiées (rien en développement ni en mode démo). Les piles d’appels pointent vers le code
        compilé : le nom de l’écran et la route aident à retrouver la source.
      </Text>

      {groups.isPending ? <Loading /> : null}
      {groups.error ? <ErrorState error={groups.error} /> : null}
      {groups.data && groups.data.length === 0 ? (
        <EmptyState title="Aucun plantage" message="Rien à signaler sur la période. 🏁" />
      ) : null}
      {groups.data?.map((g) => (
        <ErrorGroupCard
          key={g.fingerprint}
          group={g}
          expanded={open === g.fingerprint}
          onToggle={() => setOpen(open === g.fingerprint ? null : g.fingerprint)}
        />
      ))}
    </Screen>
  );
}

function ErrorGroupCard({ group: g, expanded, onToggle }: { group: AppErrorGroup; expanded: boolean; onToggle: () => void }) {
  const resolve = useResolveAppError();
  const resolved = !!g.resolved_at && !g.regressed;
  return (
    <Card style={styles.card}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded }} style={styles.gap}>
        <View style={styles.badges}>
          <Badge label={KIND_LABELS[g.kind]} color={g.kind === 'fatal' ? colors.danger : colors.orange} />
          {g.regressed ? <Badge label="Revenu" color={colors.danger} /> : null}
          {resolved ? <Badge label="Corrigé" color={colors.neon} /> : null}
        </View>
        <Text style={styles.message} numberOfLines={expanded ? undefined : 3}>
          {g.message}
        </Text>
        <Text variant="caption">
          {g.occurrences} fois · {g.pilots} pilote{g.pilots > 1 ? 's' : ''} · dernière le {dateTimeFormat.format(new Date(g.last_seen))}
        </Text>
        <Text variant="caption">
          {[g.last_route, g.versions?.length ? `v${g.versions.join(', v')}` : null, g.platforms?.join(', ')]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </Pressable>
      {expanded ? <Samples fingerprint={g.fingerprint} /> : null}
      <Button
        title={resolved ? 'Rouvrir' : 'Marquer comme corrigé'}
        variant={resolved ? 'quiet' : 'secondary'}
        loading={resolve.isPending}
        onPress={() => resolve.mutate({ fingerprint: g.fingerprint, resolved: !resolved })}
      />
      {resolve.error ? <Text style={styles.error}>{resolve.error.message}</Text> : null}
    </Card>
  );
}

function Samples({ fingerprint }: { fingerprint: string }) {
  const samples = useAppErrorSamples(fingerprint);
  if (samples.isPending) return <Loading />;
  if (samples.error) return <ErrorState error={samples.error} />;
  return (
    <View style={styles.gap}>
      <Text variant="label">Dernières occurrences</Text>
      {samples.data.map((s) => (
        <View key={s.id} style={styles.sample}>
          <Text variant="caption">
            {dateTimeFormat.format(new Date(s.occurred_at))} · {s.username ? `@${s.username}` : 'non connecté'}
          </Text>
          <Text variant="caption">
            {[s.route, s.app_version && `v${s.app_version}`, s.update_id && `OTA ${s.update_id.slice(0, 8)}`,
              [s.platform, s.os_version].filter(Boolean).join(' '), s.device]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {s.stack ? (
            <Text selectable style={styles.stack}>
              {s.stack}
            </Text>
          ) : null}
          {s.component_stack ? (
            <Text selectable style={styles.stack}>
              {s.component_stack.trim()}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <View style={[styles.badge, { borderColor: color }]}>
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  gap: { gap: spacing.sm },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  badge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  badgeText: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.8 },
  message: { fontWeight: '700' },
  sample: { gap: spacing.xs, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  stack: { fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), fontSize: 11, lineHeight: 15, color: colors.textMuted },
  error: { color: colors.danger },
});
