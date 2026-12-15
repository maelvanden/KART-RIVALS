import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { PilotRow } from '@/components/pilot-row';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useCreateChallenge, useMyChallenges } from '@/features/challenges/api';
import { defaultFirstSlot, firstChallengeMode, pickFirstTrack, slotLabel } from '@/features/challenges/first-challenge';
import { type SuggestedRival, useSuggestedRivals } from '@/features/nearby/api';
import { rivalReasonText } from '@/features/nearby/rival-reason';
import { InviteButton } from '@/features/profile/components/invite-button';
import { useTracks } from '@/features/tracks/api';
import { colors, spacing } from '@/theme';
import type { Profile } from '@/types/models';

/**
 * Premier défi guidé : un nouveau pilote sans match ni défi voit 3 rivaux de son niveau.
 * Touche 1 : « Défier » ouvre le récapitulatif (circuit, créneau). Touche 2 : « Envoyer le défi ».
 */
export function FirstChallengeCard({ profile }: { profile: Profile }) {
  const rivals = useSuggestedRivals(3);
  const challenges = useMyChallenges();
  const tracks = useTracks();
  const create = useCreateChallenge();
  const [chosen, setChosen] = useState<SuggestedRival | null>(null);

  const list = rivals.data ?? [];
  const mode = firstChallengeMode({
    matchesPlayed: profile.matches_played,
    openChallenges: challenges.data?.length,
    rivals: list.length,
    rivalsLoaded: rivals.isSuccess,
  });
  if (!mode) return null;

  // Personne de son niveau à proposer : on l'invite à faire venir un ami, son premier adversaire.
  if (mode === 'invite') {
    return (
      <Card style={styles.card}>
        <View style={styles.header}>
          <Text variant="label" style={styles.kicker}>
            Premier défi
          </Text>
          <Text variant="heading">Personne près de toi pour l’instant</Text>
          <Text variant="caption">Invite un ami : dès qu’il a créé sa licence, tu peux le défier.</Text>
        </View>
        <InviteButton title="Inviter un ami" variant="primary" />
      </Card>
    );
  }

  const trackId = pickFirstTrack(profile.home_track_id, tracks.data);
  const track = tracks.data?.find((t) => t.id === trackId);
  const slot = defaultFirstSlot();

  function send() {
    if (!chosen || !trackId) return;
    create.mutate(
      { opponentId: chosen.id, trackId, scheduledAt: new Date(slot).toISOString(), format: 'position', message: null },
      {
        onSuccess: (id) => {
          setChosen(null);
          router.push({ pathname: '/challenge/[id]', params: { id } });
        },
      },
    );
  }

  function customize() {
    if (!chosen) return;
    const { id, username } = chosen;
    setChosen(null);
    router.push({ pathname: '/challenge/new', params: { opponentId: id, username, ...(trackId ? { trackId } : {}) } });
  }

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Text variant="label" style={styles.kicker}>
          Premier défi
        </Text>
        <Text variant="heading">Qui veux-tu affronter ?</Text>
        <Text variant="caption">Des pilotes de ton niveau. Choisis-en un, on prépare le défi pour toi.</Text>
      </View>

      {list.map((r) => (
        <PilotRow
          key={r.id}
          pilotId={r.id}
          username={r.username}
          avatarUrl={r.avatar_url}
          rank={r.rank}
          elo={r.elo}
          subtitle={rivalReasonText(r.reason, r.track_name, r.elo, profile.elo)}
          trailing={<Button title="Défier" style={styles.button} disabled={!trackId} onPress={() => setChosen(r)} />}
        />
      ))}

      <InviteButton title="Ou invite un ami" variant="quiet" />

      <BottomSheet visible={!!chosen} onClose={() => setChosen(null)} title={`Défi à ${chosen?.username ?? ''}`}>
        <View style={styles.sheet}>
          <Text>
            {track ? `${track.name} · ${track.city}` : 'Circuit'}, {slotLabel(slot)}, position à l’arrivée.
          </Text>
          <Text variant="caption">Ton adversaire a 72 h pour accepter. Tu pourras tout changer avant l’envoi.</Text>
          {create.error ? <Text style={styles.error}>{create.error.message}</Text> : null}
          <Button title="Envoyer le défi" size="lg" loading={create.isPending} onPress={send} />
          <Button title="Modifier les détails" variant="quiet" disabled={create.isPending} onPress={customize} />
        </View>
      </BottomSheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  header: { gap: spacing.xs },
  kicker: { color: colors.neon },
  button: { paddingHorizontal: spacing.md, minHeight: 36 },
  sheet: { gap: spacing.md },
  error: { color: colors.danger },
});
