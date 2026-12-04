import { router, Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon, icons } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAdminRoles } from '@/features/admin/api';
import { ActionLine } from '@/features/admin/components/action-line';
import { LinkedAccounts } from '@/features/admin/components/pilot/linked-accounts';
import { PilotNotes } from '@/features/admin/components/pilot/pilot-notes';
import { PilotWarnings, sanctionLadder } from '@/features/admin/components/pilot/pilot-warnings';
import { ProfileReset } from '@/features/admin/components/pilot/profile-reset';
import { RecentResults } from '@/features/admin/components/pilot/recent-results';
import { EloCorrection, Sanctions, SuggestedSanction } from '@/features/admin/components/pilot/pilot-sanctions';
import { ReportedMessages } from '@/features/admin/components/pilot/reported-messages';
import { useAdminPilot, type AdminPilotDetail } from '@/features/admin/panel/pilots';
import { SectionTitle } from '@/features/social/components/section-title';
import { REPORT_REASONS } from '@/features/social/safety';
import { formatMessageTime } from '@/lib/format';
import { colors, radius, rankMeta, spacing } from '@/theme';

const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Fiche admin d'un pilote : activité, signalements reçus, sanctions, badge vérifié, ELO. */
export default function AdminPilotScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pilot = useAdminPilot(id);
  const p = pilot.data;

  return (
    <Screen safeTop={false} refreshing={pilot.isRefetching} onRefresh={pilot.refetch}>
      <Stack.Screen options={{ title: p ? p.username : 'Pilote' }} />
      {pilot.isPending ? <Loading /> : null}
      {pilot.error ? <ErrorState error={pilot.error} /> : null}
      {p ? <PilotAdmin pilot={p} /> : null}
    </Screen>
  );
}

function PilotAdmin({ pilot: p }: { pilot: AdminPilotDetail }) {
  // Un modérateur consulte la fiche, avertit et tient les notes ; sanctions, badge, ELO et points restent aux admins appli.
  const isAppAdmin = !!useAdminRoles().data?.is_app_admin;
  const ladder = sanctionLadder(p);

  return (
    <>
      <Card style={styles.header}>
        <View style={styles.headerRow}>
          <Avatar username={p.username} url={p.avatar_url} size={56} borderColor={rankMeta[p.rank].color} />
          <View style={styles.flex}>
            <Text variant="heading">{p.username}</Text>
            <Text variant="caption">
              {rankMeta[p.rank].label} · {p.elo} ELO{p.kart_number ? ` · n°${p.kart_number}` : ''}
            </Text>
            <Text variant="caption">Inscrit le {day(p.created_at)}</Text>
            <Text variant="caption">
              {p.last_activity ? `Dernière activité ${formatMessageTime(p.last_activity)}` : 'Aucune activité'}
              {p.home_track ? ` · ${p.home_track}` : ''}
            </Text>
          </View>
        </View>
        {p.banned_at ? (
          <Status color={colors.danger} title={`Banni depuis le ${day(p.banned_at)}`} reason={p.moderation_reason} />
        ) : p.suspended_until ? (
          <Status color={colors.orange} title={`Suspendu jusqu’au ${day(p.suspended_until)}`} reason={p.moderation_reason} />
        ) : null}
        {p.is_admin ? <Text style={styles.adminNote}>Admin appli : retire son rôle avant toute sanction.</Text> : null}
        <Button title="Voir sa licence" variant="ghost" onPress={() => router.push({ pathname: '/pilot/[id]', params: { id: p.id } })} />
        {isAppAdmin ? (
          <Button
            title="Points et garage"
            variant="secondary"
            icon={<Icon name={icons.coin} size={18} color={colors.text} />}
            onPress={() => router.push({ pathname: '/admin/pilot/wallet', params: { id: p.id } })}
          />
        ) : null}
      </Card>

      <PilotNotes pilotId={p.id} />

      <View style={styles.grid}>
        <Stat label="Défis" value={`${p.matches}`} sub={`${p.wins} victoires`} />
        <Stat label="Courses" value={`${p.races}`} />
        <Stat label="Time Attack" value={`${p.validated_sessions}`} sub="validés" />
        <Stat label="Publications" value={`${p.posts}`} />
        <Stat label="Messages" value={`${p.messages}`} />
        <Stat label="Signalements" value={`${p.reports.length}`} alert={p.reports.some((r) => r.status === 'open')} />
      </View>

      <SuggestedSanction pilot={p} ladder={ladder} isAppAdmin={isAppAdmin} />

      <PilotWarnings pilot={p} pending={ladder.pending.length} />

      <ProfileReset pilot={p} canEdit={isAppAdmin || !p.is_admin} />

      {isAppAdmin ? (
        <>
          <LinkedAccounts pilotId={p.id} />
          <Sanctions pilot={p} />
          <EloCorrection pilot={p} />
          <RecentResults pilot={p} />
        </>
      ) : null}

      <ReportedMessages pilotId={p.id} />

      <SectionTitle title="Signalements reçus" detail={`${p.reports.length}`} />
      {p.reports.length === 0 ? <Text variant="caption">Aucun signalement.</Text> : null}
      {p.reports.map((r) => (
        <Card key={r.id} style={[styles.card, r.status === 'open' && styles.open]}>
          <Text style={styles.bold}>{REPORT_REASONS.find((x) => x.value === r.reason)?.label ?? r.reason}</Text>
          {r.details ? <Text variant="caption">« {r.details} »</Text> : null}
          <Text variant="caption">
            {r.reporter ?? 'pilote supprimé'} · {formatMessageTime(r.created_at)} ·{' '}
            {r.status === 'open' ? 'à traiter' : r.status === 'reviewed' ? 'traité' : 'rejeté'}
          </Text>
        </Card>
      ))}
      {p.reports.some((r) => r.status === 'open') ? (
        <Button title="Ouvrir les signalements" variant="ghost" onPress={() => router.push('/admin/reports')} />
      ) : null}

      {p.actions.length > 0 ? (
        <>
          <SectionTitle title="Historique admin" />
          <Card style={styles.card}>
            {p.actions.map((a) => (
              <ActionLine key={`${a.action}-${a.created_at}`} action={a} />
            ))}
          </Card>
        </>
      ) : null}
    </>
  );
}

function Status({ color, title, reason }: { color: string; title: string; reason: string | null }) {
  return (
    <View style={[styles.status, { borderLeftColor: color }]}>
      <Text style={[styles.bold, { color }]}>{title}</Text>
      {reason ? <Text variant="caption">Motif : {reason}</Text> : null}
    </View>
  );
}

function Stat({ label, value, sub, alert }: { label: string; value: string; sub?: string; alert?: boolean }) {
  return (
    <View style={[styles.stat, alert && styles.statAlert]}>
      <Text style={styles.statValue}>{value}</Text>
      <Text variant="label" numberOfLines={1}>{label}</Text>
      {sub ? <Text variant="caption">{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.md },
  headerRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  flex: { flex: 1 },
  status: { gap: 2, padding: spacing.md, borderLeftWidth: 3, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  adminNote: { color: colors.neon, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stat: {
    width: '48%',
    flexGrow: 1,
    gap: 2,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  statAlert: { borderLeftWidth: 3, borderLeftColor: colors.danger },
  statValue: { fontSize: 22, fontWeight: '900' },
  card: { gap: spacing.sm },
  open: { borderLeftWidth: 3, borderLeftColor: colors.danger },
  bold: { fontWeight: '800' },
});
