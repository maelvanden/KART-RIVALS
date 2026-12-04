import { Pressable, StyleSheet, View } from 'react-native';

import { PilotRow } from '@/components/pilot-row';
import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useRevokeTournamentInvite, useTournamentInvites } from '@/features/tournaments/api';
import { eliminatedIn, roundCount, roundLabel } from '@/features/tournaments/bracket';
import { colors, spacing } from '@/theme';
import type { Tournament } from '@/types/models';

/** Inscrits (têtes de série une fois le tableau lancé), liste d'attente et invitations en attente. */
export function TournamentEntrants({ tournament: t, myId }: { tournament: Tournament; myId: string }) {
  const invites = useTournamentInvites(t.id);
  const revoke = useRevokeTournamentInvite();
  // Invitations en attente que je peux retirer (toutes pour l'organisateur, sinon les miennes).
  const pendingInvites = (invites.data ?? []).filter((i) => i.status === 'pending' && i.pilot_id !== myId);
  return (
    <>
      <Text variant="label">{t.status === 'registration' ? `Inscrits · ${t.entries.length}` : 'Têtes de série'}</Text>
      <View style={styles.list}>
        {t.entries.map((e) => (
          <PilotRow
            key={e.pilot_id}
            pilotId={e.pilot_id}
            username={e.pilot.username}
            avatarUrl={e.pilot.avatar_url}
            rank={e.pilot.rank}
            elo={e.pilot.elo}
            highlighted={e.pilot_id === myId}
            subtitle={entryStatus(t, e.pilot_id)}
            leading={e.seed ? <Text style={styles.seed}>{e.seed}</Text> : undefined}
          />
        ))}
      </View>

      {t.waitlist.length > 0 && t.status === 'registration' ? (
        <>
          <Text variant="label">Liste d’attente · {t.waitlist.length}</Text>
          <View style={styles.list}>
            {t.waitlist.map((w, i) => (
              <PilotRow
                key={w.pilot_id}
                pilotId={w.pilot_id}
                username={w.pilot.username}
                avatarUrl={w.pilot.avatar_url}
                rank={w.pilot.rank}
                elo={w.pilot.elo}
                highlighted={w.pilot_id === myId}
                subtitle={i === 0 ? '1er remplaçant' : `${i + 1}e remplaçant`}
                leading={<Text style={styles.seed}>{i + 1}</Text>}
              />
            ))}
          </View>
        </>
      ) : null}

      {pendingInvites.length > 0 && t.status === 'registration' ? (
        <>
          <Text variant="label">Invitations en attente · {pendingInvites.length}</Text>
          <View style={styles.list}>
            {pendingInvites.map((i) => (
              <PilotRow
                key={i.pilot_id}
                pilotId={i.pilot_id}
                username={i.pilot.username}
                avatarUrl={i.pilot.avatar_url}
                rank={i.pilot.rank}
                elo={i.pilot.elo}
                subtitle={i.invited_by === myId ? 'Invité par toi' : `Invité par ${i.inviter?.username ?? 'un pilote'}`}
                trailing={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Retirer l’invitation de ${i.pilot.username}`}
                    hitSlop={10}
                    disabled={revoke.isPending}
                    onPress={() => revoke.mutate({ tournamentId: t.id, pilotId: i.pilot_id })}>
                    <Icon name={icons.close} size={18} color={colors.textMuted} />
                  </Pressable>
                }
              />
            ))}
          </View>
        </>
      ) : null}
      {revoke.error ? <Text style={styles.error}>{revoke.error.message}</Text> : null}
    </>
  );
}

/** Sous-titre d'un inscrit : où il en est dans le tableau. */
function entryStatus(t: Tournament, pilotId: string): string {
  const organizer = pilotId === t.organizer_id ? ' · organisateur' : '';
  if (t.status === 'registration' || t.status === 'cancelled') return `Inscrit${organizer}`;
  if (t.champion_id === pilotId) return `Vainqueur${organizer}`;
  if (t.runner_up_id === pilotId) return `Finaliste${organizer}`;
  if (t.third_place_id === pilotId) return `3e place${organizer}`;
  const out = eliminatedIn(t, pilotId);
  if (out) return `Éliminé · ${roundLabel(out.round, roundCount(t.size), true).toLowerCase()}${organizer}`;
  return `En lice${organizer}`;
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  seed: { width: 22, textAlign: 'center', fontWeight: '900', color: colors.textMuted },
  error: { color: colors.danger },
});
