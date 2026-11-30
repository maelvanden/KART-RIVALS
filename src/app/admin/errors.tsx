import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Chips } from '@/components/ui/chips';
import { Screen } from '@/components/ui/screen';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAdminRoles } from '@/features/admin/api';
import { ERROR_PERIODS, errorWhere, useClientErrorGroups, type ClientErrorGroup } from '@/features/admin/client-errors';
import { dateTimeFormat } from '@/lib/format';
import { colors, fonts, spacing } from '@/theme';

/** Plantages de l'appli remontés par les téléphones des pilotes, regroupés et triés par fréquence. */
export default function AdminErrorsScreen() {
  const isAppAdmin = !!useAdminRoles().data?.is_app_admin;
  const [days, setDays] = useState(7);
  const groups = useClientErrorGroups(days, isAppAdmin);

  if (!isAppAdmin) return <Screen safeTop={false}><EmptyState title="Réservé aux admins appli" /></Screen>;

  return (
    <Screen safeTop={false} refreshing={groups.isRefetching} onRefresh={() => groups.refetch()}>
      <Text variant="caption">
        Erreurs inattendues sur les téléphones des pilotes (hors mode développement), conservées 30 jours. Touche une
        ligne pour voir où le code a planté.
      </Text>
      <Chips options={ERROR_PERIODS} value={days} onChange={setDays} />
      {groups.isPending ? <Loading /> : null}
      {groups.error ? <ErrorState error={groups.error} /> : null}
      {groups.data && groups.data.length === 0 ? <EmptyState title="Aucun plantage" message="Rien à signaler sur cette période." /> : null}
      {groups.data?.map((g) => <ErrorGroup key={`${g.context}|${g.message}`} group={g} />)}
    </Screen>
  );
}

function ErrorGroup({ group: g }: { group: ClientErrorGroup }) {
  const [open, setOpen] = useState(false);
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)}>
      <Card style={styles.card}>
        <View style={styles.head}>
          <Text style={[styles.count, g.fatal && styles.fatal]}>×{g.occurrences}</Text>
          <Text style={styles.message} numberOfLines={open ? undefined : 2}>{g.message}</Text>
        </View>
        <Text variant="caption">
          {g.context ?? 'global'} · {g.pilots} pilote{g.pilots > 1 ? 's' : ''}
          {g.fatal ? ' · écran planté' : ''}
        </Text>
        <Text variant="caption">
          {[errorWhere(g), `dernier ${dateTimeFormat.format(new Date(g.last_seen))}`].filter(Boolean).join(' · ')}
        </Text>
        {open && g.last_stack ? <Text style={styles.stack} selectable>{g.last_stack}</Text> : null}
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs },
  head: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  count: { color: colors.neon, fontFamily: fonts.extrabold, minWidth: 40 },
  fatal: { color: colors.orange },
  message: { flex: 1, color: colors.text, fontFamily: fonts.semibold },
  stack: { marginTop: spacing.sm, color: colors.textMuted, fontSize: 11, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
});
