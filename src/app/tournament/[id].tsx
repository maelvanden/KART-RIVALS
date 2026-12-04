import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/features/auth/auth-provider';
import { useCancelTournament, useTournament } from '@/features/tournaments/api';
import { progress } from '@/features/tournaments/bracket';
import { Bracket } from '@/features/tournaments/components/bracket';
import { MyDuel } from '@/features/tournaments/components/my-duel';
import { OnSiteResults } from '@/features/tournaments/components/on-site-results';
import { Podium } from '@/features/tournaments/components/podium';
import { RefereePanel } from '@/features/tournaments/components/referee-panel';
import { TournamentEntrants } from '@/features/tournaments/components/tournament-entrants';
import { TournamentHeader } from '@/features/tournaments/components/tournament-header';
import { TournamentInfo } from '@/features/tournaments/components/tournament-info';
import { TournamentQuickActions } from '@/features/tournaments/components/tournament-quick-actions';
import { TournamentInvite, TournamentRegistration } from '@/features/tournaments/components/tournament-registration';
import { confirmAction } from '@/lib/confirm';
import { colors } from '@/theme';

/** Fiche d'un tournoi : chaque section vit dans src/features/tournaments/components. */
export default function TournamentScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useAuth();
  const tournament = useTournament(id);
  const cancel = useCancelTournament();

  const t = tournament.data;
  if (tournament.isPending) return <Screen safeTop={false}><Loading /></Screen>;
  if (tournament.error) return <Screen safeTop={false}><ErrorState error={tournament.error} /></Screen>;
  if (!t || !userId) return <Screen safeTop={false}><EmptyState title="Tournoi introuvable" /></Screen>;

  const isOrganizer = t.organizer_id === userId;
  const registered = t.entries.some((e) => e.pilot_id === userId);
  const editable = isOrganizer && (t.status === 'registration' || t.status === 'running');
  // Public : tout inscrit invite. Privé : l'organisateur seulement.
  const canInvite = t.status === 'registration' && (isOrganizer || (registered && !t.is_private));
  const duels = progress(t);

  return (
    <Screen safeTop={false} refreshing={tournament.isRefetching} onRefresh={tournament.refetch}>
      <Stack.Screen options={{ title: 'Tournoi' }} />

      <TournamentHeader tournament={t} />

      <TournamentQuickActions
        tournament={t}
        registered={registered}
        isOrganizer={isOrganizer}
        canInvite={canInvite}
        editable={editable}
      />

      <TournamentInvite tournament={t} />

      <TournamentInfo tournament={t} isOrganizer={isOrganizer} />

      {t.champion_id ? <Podium tournament={t} /> : null}

      {t.status === 'running' && duels.total > 0 ? (
        <View style={styles.progress}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${(duels.played / duels.total) * 100}%` }]} />
          </View>
          <Text variant="caption">
            {duels.played}/{duels.total} duels joués
          </Text>
        </View>
      ) : null}

      {t.status === 'running' ? <MyDuel tournament={t} myId={userId} /> : null}

      {t.status === 'registration' ? <TournamentRegistration tournament={t} /> : null}

      {t.matches.length > 0 ? (
        <>
          <Text variant="label">Tableau</Text>
          <Bracket tournament={t} myId={userId} />
        </>
      ) : null}

      {isOrganizer && t.on_site && t.status === 'running' ? <OnSiteResults tournament={t} myId={userId} /> : null}

      {isOrganizer && t.status === 'running' ? <RefereePanel tournament={t} myId={userId} /> : null}

      <TournamentEntrants tournament={t} myId={userId} />

      {isOrganizer && t.status === 'registration' ? (
        <Button
          title="Annuler le tournoi"
          variant="quiet"
          loading={cancel.isPending}
          onPress={() =>
            confirmAction('Annuler le tournoi ?', 'Les inscrits seront prévenus.', 'Annuler le tournoi', () =>
              cancel.mutate(t.id),
            )
          }
        />
      ) : null}
      {cancel.error ? <Text style={{ color: colors.danger }}>{cancel.error.message}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  progress: { gap: 6 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.neon },
});
