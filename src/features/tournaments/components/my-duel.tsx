import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useForfeitTournamentMatch } from '@/features/tournaments/api';
import { eliminatedIn, isOverdue, isStillIn, matchLabel, myCurrentMatch, pilotName, roundCount } from '@/features/tournaments/bracket';
import { confirmAction } from '@/lib/confirm';
import { dateTimeFormat } from '@/lib/format';
import { colors, spacing } from '@/theme';
import type { Tournament, TournamentMatch } from '@/types/models';

/** Tableau en cours : situation du pilote connecté et, s'il a un duel à jouer, accès au duel ou abandon. */
export function MyDuel({ tournament: t, myId }: { tournament: Tournament; myId: string }) {
  const forfeit = useForfeitTournamentMatch();
  const current = myCurrentMatch(t, myId);
  return (
    <>
      <MyRun tournament={t} myId={myId} current={current} />

      {current ? (
        <View style={styles.actions}>
          <Button
            title="Abandonner"
            variant="secondary"
            style={styles.action}
            loading={forfeit.isPending}
            onPress={() =>
              confirmAction(
                'Abandonner ce duel ?',
                `${pilotName(t, current.pilot_a === myId ? current.pilot_b : current.pilot_a)} sera qualifié pour le tour suivant.`,
                'Abandonner',
                () => forfeit.mutate(current.id),
              )
            }
          />
          <Button
            title="Mon duel"
            style={styles.action}
            onPress={() => router.push({ pathname: '/challenge/[id]', params: { id: current.challenge_id! } })}
          />
        </View>
      ) : null}
      {forfeit.error ? <Text style={styles.error}>{forfeit.error.message}</Text> : null}
    </>
  );
}

/** Situation du pilote connecté dans un tableau en cours. */
function MyRun({ tournament: t, myId, current }: { tournament: Tournament; myId: string; current: TournamentMatch | null }) {
  if (!t.entries.some((e) => e.pilot_id === myId)) return null;
  const rounds = roundCount(t.size);
  let text: string;
  let tone: string = colors.textMuted;
  if (current) {
    text = `${matchLabel(current.round, rounds, current.slot)} : tu affrontes ${
      t.entries.find((e) => e.pilot_id === (current.pilot_a === myId ? current.pilot_b : current.pilot_a))?.pilot.username ?? 'ton adversaire'
    }. ${
      t.on_site
        ? 'L’organisateur saisit le résultat à l’arrivée.'
        : 'Courez, saisissez le résultat et validez-le comme un défi.'
    }${current.deadline_at ? ` À jouer avant le ${dateTimeFormat.format(new Date(current.deadline_at))}.` : ''}`;
    if (isOverdue(current)) text += ' Le délai est dépassé : l’organisateur peut prononcer un forfait.';
    tone = colors.orange;
  } else if (isStillIn(t, myId)) {
    text = 'Qualifié ! Ton prochain adversaire sera connu à la fin du duel en cours.';
    tone = colors.neon;
  } else {
    const out = eliminatedIn(t, myId);
    text = out ? `Éliminé en ${matchLabel(out.round, rounds).toLowerCase()}. Suis la suite du tableau !` : '';
  }
  if (!text) return null;
  return (
    <Card style={[styles.notice, { borderColor: tone === colors.textMuted ? colors.border : tone }]}>
      <Text style={{ color: tone }}>{text}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  notice: { paddingVertical: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 },
  error: { color: colors.danger },
});
