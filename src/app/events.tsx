import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { bountyState, useTrackBounties } from '@/features/bounties/api';
import { BountyCard } from '@/features/bounties/components/bounty-card';
import { useMyInterests, useUpcomingEvents } from '@/features/events/api';
import { EventCard } from '@/features/events/components/event-card';
import { spacing } from '@/theme';

type Kind = 'all' | 'event' | 'promo' | 'bounty';

/** Agenda des kartings : défis chrono, événements à venir et promos réservées aux pilotes, tous circuits. */
export default function EventsScreen() {
  const events = useUpcomingEvents();
  const bounties = useTrackBounties();
  const interests = useMyInterests();
  const [kind, setKind] = useState<Kind>('all');
  const [dept, setDept] = useState('all');

  // Défis en cours ou à venir (les terminés restent sur leur page et sur la fiche du circuit).
  const liveBounties = useMemo(() => (bounties.data ?? []).filter((b) => bountyState(b) !== 'ended'), [bounties.data]);
  const departments = useMemo(
    () =>
      [
        ...new Set(
          [...(events.data ?? []).map((e) => e.track?.postal_code), ...liveBounties.map((b) => b.track_postal_code)]
            .map((c) => c?.slice(0, 2))
            .filter(Boolean) as string[],
        ),
      ].sort(),
    [events.data, liveBounties],
  );
  const list =
    kind === 'bounty'
      ? []
      : (events.data ?? []).filter(
          (e) => (kind === 'all' || e.kind === kind) && (dept === 'all' || e.track?.postal_code?.startsWith(dept)),
        );
  const bountyList =
    kind === 'all' || kind === 'bounty'
      ? liveBounties.filter((b) => dept === 'all' || b.track_postal_code?.startsWith(dept))
      : [];

  return (
    <Screen
      safeTop={false}
      refreshing={events.isRefetching || bounties.isRefetching}
      onRefresh={() => {
        events.refetch();
        bounties.refetch();
      }}>
      <Text variant="caption">
        Défis chrono avec lots, soirées endurance, Grands Prix, nocturnes et codes promo réservés aux pilotes Kart Rivals,
        publiés par les kartings.
      </Text>
      <Segmented
        options={[
          { value: 'all', label: 'Tout' },
          { value: 'bounty', label: 'Défis' },
          { value: 'event', label: 'Événements' },
          { value: 'promo', label: 'Promos' },
        ]}
        value={kind}
        onChange={setKind}
      />
      {departments.length > 1 ? (
        <Segmented
          options={[{ value: 'all', label: 'Partout' }, ...departments.map((d) => ({ value: d, label: d }))]}
          value={dept}
          onChange={setDept}
        />
      ) : null}
      {events.isPending ? <Loading /> : null}
      {events.error ? <ErrorState error={events.error} /> : null}
      {events.data && bounties.data && list.length === 0 && bountyList.length === 0 ? (
        <EmptyState
          title="Rien de prévu pour l’instant"
          message="Les kartings publient ici leurs défis, leurs événements et leurs promos. Reviens bientôt !"
        />
      ) : null}
      {bountyList.length > 0 ? (
        <View style={styles.list}>
          {bountyList.map((b) => (
            <BountyCard key={b.id} bounty={b} />
          ))}
        </View>
      ) : null}
      <View style={styles.list}>
        {list.map((e) => (
          <EventCard key={e.id} event={e} interested={interests.data?.has(e.id)} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
});
