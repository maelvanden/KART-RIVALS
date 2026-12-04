import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useAwardWalkover } from '@/features/tournaments/api';
import { isOverdue, matchLabel, pilotName, roundCount } from '@/features/tournaments/bracket';
import { confirmAction } from '@/lib/confirm';
import { dateTimeFormat } from '@/lib/format';
import { colors, spacing } from '@/theme';
import type { Tournament, TournamentMatch } from '@/types/models';

/** Arbitrage par l'organisateur : forfait prononcé sur un duel qui ne se joue pas (l'adversaire passe, sans ELO). */
export function RefereePanel({ tournament: t, myId }: { tournament: Tournament; myId: string }) {
  const walkover = useAwardWalkover();
  const rounds = roundCount(t.size);
  const name = (pilotId: string | null) => pilotName(t, pilotId);
  // Duels que l'organisateur peut arbitrer (il ne les joue pas).
  const refereeable = t.matches
    .filter((m) => !m.decided_at && m.challenge_id && m.pilot_a !== myId && m.pilot_b !== myId)
    // Les duels en retard d'abord.
    .sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || a.round - b.round || a.slot - b.slot);
  if (refereeable.length === 0) return null;
  return (
    <>
      <Text variant="label">Arbitrage</Text>
      <Text variant="caption">
        Un pilote ne se présente pas ? Prononce un forfait : son adversaire passe au tour suivant (sans ELO).
      </Text>
      {refereeable.map((m) => (
        <Walkover
          key={m.id}
          match={m}
          rounds={rounds}
          name={name}
          loading={walkover.isPending}
          onAward={(winnerId) =>
            confirmAction(
              `Qualifier ${name(winnerId)} ?`,
              `${name(winnerId === m.pilot_a ? m.pilot_b : m.pilot_a)} sera déclaré forfait.`,
              'Confirmer',
              () => walkover.mutate({ matchId: m.id, winnerId }),
            )
          }
        />
      ))}
      {walkover.error ? <Text style={styles.error}>{walkover.error.message}</Text> : null}
    </>
  );
}

function Walkover({
  match,
  rounds,
  name,
  loading,
  onAward,
}: {
  match: TournamentMatch;
  rounds: number;
  name: (id: string | null) => string;
  loading: boolean;
  onAward: (winnerId: string) => void;
}) {
  return (
    <Card style={styles.walkover}>
      <Text variant="caption">
        {matchLabel(match.round, rounds, match.slot)} · {name(match.pilot_a)} contre {name(match.pilot_b)}
      </Text>
      {match.deadline_at ? (
        <Text variant="caption" style={isOverdue(match) ? { color: colors.orange, fontWeight: '800' } : undefined}>
          {isOverdue(match) ? 'Délai dépassé depuis le ' : 'À jouer avant le '}
          {dateTimeFormat.format(new Date(match.deadline_at))}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          title={`Qualifier ${name(match.pilot_a)}`}
          variant="secondary"
          style={styles.action}
          disabled={loading}
          onPress={() => onAward(match.pilot_a!)}
        />
        <Button
          title={`Qualifier ${name(match.pilot_b)}`}
          variant="secondary"
          style={styles.action}
          disabled={loading}
          onPress={() => onAward(match.pilot_b!)}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 },
  walkover: { gap: spacing.sm },
  error: { color: colors.danger },
});
