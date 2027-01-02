import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useTimingConnections, useTimingTracks } from '@/features/timing/api';
import { colors, spacing } from '@/theme';

/** Sur la fiche d'un circuit compatible : relier son compte, ou actualiser ses chronos s'il l'est déjà. */
export function TrackTimingCard({ trackId }: { trackId: string }) {
  const tracks = useTimingTracks();
  const connections = useTimingConnections();
  if (!tracks.data?.some((t) => t.id === trackId) || !connections.data) return null;

  const link = connections.data.find((c) => c.track_id === trackId);
  // Liaison suspendue par l'équipe : rien à proposer ici, l'écran de synchronisation l'explique.
  if (link?.status === 'suspended') return null;

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Icon name={icons.timer} size={22} color={colors.neon} />
        <Text variant="heading">{link ? 'Chronos synchronisés' : 'Synchronise tes chronos'}</Text>
      </View>
      <Text variant="caption">
        {link
          ? 'Tu as roulé depuis ? Actualise pour importer tes nouveaux temps.'
          : 'Relie ton compte de ce circuit : tes temps arrivent dans Kart Rivals, sans les saisir.'}
      </Text>
      <Button
        title={link ? 'Actualiser mes chronos' : 'Relier mon compte'}
        variant="secondary"
        onPress={() => router.push({ pathname: '/timing/connect', params: { trackId } })}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
