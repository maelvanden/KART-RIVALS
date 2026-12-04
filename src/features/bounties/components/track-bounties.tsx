import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useCanManageTrack } from '@/features/admin/api';
import { bountyState, useTrackBounties } from '@/features/bounties/api';
import { BountyCard } from '@/features/bounties/components/bounty-card';
import { colors, spacing } from '@/theme';

/** Fiche circuit : défis sponsorisés du karting ; ses admins en lancent d'ici. */
export function TrackBounties({ trackId }: { trackId: string }) {
  const bounties = useTrackBounties(trackId);
  const canManage = useCanManageTrack(trackId);
  // Les pilotes voient les défis en cours et à venir ; le karting garde aussi les terminés (lots à remettre).
  const list = (bounties.data ?? []).filter((b) => canManage || bountyState(b) !== 'ended');
  if (!canManage && list.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text variant="label" style={styles.title}>
          Défis du karting
        </Text>
        {list.length > 0 ? <Text variant="label">{list.length}</Text> : null}
      </View>
      {list.map((b) => (
        <BountyCard key={b.id} bounty={b} hideTrack />
      ))}
      {canManage ? (
        <>
          {list.length === 0 ? (
            <Text variant="caption">
              Lance un défi chrono avec un lot à la clé : seuls les tours certifiés par ticket (Time Attack) comptent.
            </Text>
          ) : null}
          <Button
            title="Lancer un défi"
            variant="secondary"
            icon={<Icon name={icons.trophy} size={18} color={colors.text} />}
            onPress={() => router.push({ pathname: '/admin/bounty', params: { trackId } })}
          />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1 },
});
