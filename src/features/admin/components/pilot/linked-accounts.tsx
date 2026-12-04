import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useLinkedAccounts, type LinkedAccount } from '@/features/admin/linked';
import { SectionTitle } from '@/features/social/components/section-title';
import { colors, radius, rankMeta, spacing } from '@/theme';

const short = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

/**
 * Autres comptes qui ont servi sur le même téléphone, pour repérer un pilote banni qui revient. Un indice à vérifier,
 * pas une preuve : un téléphone partagé ou prêté lie aussi des comptes. Réservé aux admins appli.
 */
export function LinkedAccounts({ pilotId }: { pilotId: string }) {
  const linked = useLinkedAccounts(pilotId, true);
  const data = linked.data;
  if (linked.isPending) return null;
  const banned = (data?.accounts ?? []).filter((a) => !!a.banned_at);
  return (
    <>
      <SectionTitle title="Comptes liés" detail={`${data?.accounts.length ?? 0}`} accent={banned.length > 0 ? colors.danger : undefined} />
      {linked.error ? <Text style={styles.error}>{linked.error.message}</Text> : null}
      {data && data.accounts.length === 0 ? (
        <Text variant="caption">
          {data.devices === 0
            ? 'Aucun appareil enregistré pour l’instant : il l’est à l’ouverture de la version à jour de l’appli.'
            : `Aucun autre compte sur ${data.devices > 1 ? 'ses appareils' : 'son appareil'}.`}
        </Text>
      ) : null}
      {banned.length > 0 ? (
        <Card style={[styles.card, styles.linkedWarn]}>
          <Text style={styles.linkedWarnTitle}>Même appareil qu’un compte banni</Text>
          <Text variant="caption">
            Un indice, pas une preuve : un téléphone prêté ou partagé en famille lie aussi des comptes. Vérifie les dates et
            les signalements avant de décider.
          </Text>
        </Card>
      ) : null}
      {data?.accounts.map((a) => <LinkedRow key={a.id} account={a} />)}
    </>
  );
}

function LinkedRow({ account: a }: { account: LinkedAccount }) {
  const status = a.banned_at
    ? { label: 'Banni', color: colors.danger }
    : a.suspended_until
      ? { label: 'Suspendu', color: colors.orange }
      : a.is_admin
        ? { label: 'Admin', color: colors.neon }
        : null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/admin/pilot/[id]', params: { id: a.id } })}
      style={({ pressed }) => [styles.linkedRow, pressed && { opacity: 0.8 }]}>
      <Avatar username={a.username} url={a.avatar_url} size={40} borderColor={rankMeta[a.rank].color} />
      <View style={styles.flex}>
        <Text style={styles.bold} numberOfLines={1}>{a.username}</Text>
        <Text variant="caption">
          {a.shared_devices} appareil{a.shared_devices > 1 ? 's' : ''} en commun · vu {a.first_seen === a.last_seen ? 'le' : 'du'} {short(a.first_seen)}
          {a.first_seen === a.last_seen ? '' : ` au ${short(a.last_seen)}`}
        </Text>
        <Text variant="caption">
          Inscrit le {short(a.created_at)}
          {a.banned_at ? ` · banni le ${short(a.banned_at)}` : ''}
        </Text>
      </View>
      {status ? <Text style={[styles.statusChip, { color: status.color, borderColor: status.color }]}>{status.label}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: spacing.sm },
  bold: { fontWeight: '800' },
  error: { color: colors.danger },
  linkedWarn: { borderLeftWidth: 3, borderLeftColor: colors.danger },
  linkedWarnTitle: { fontWeight: '800', color: colors.danger },
  linkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  statusChip: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 2 },
});
