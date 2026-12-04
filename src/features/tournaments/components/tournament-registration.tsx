import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/features/auth/auth-provider';
import { useMyProfile } from '@/features/profile/api';
import {
  useDeclineTournamentInvite,
  useJoinTournament,
  useLeaveTournament,
  useStartTournament,
  useTournamentInvites,
} from '@/features/tournaments/api';
import { conditionsLabel, meetsConditions, minPilotsToStart } from '@/features/tournaments/bracket';
import { confirmAction } from '@/lib/confirm';
import { colors, spacing } from '@/theme';
import type { Tournament } from '@/types/models';

/** Où en est le pilote connecté vis-à-vis des inscriptions (inscrit, en attente, pas éligible, invité). */
function useRegistration(t: Tournament) {
  const { userId } = useAuth();
  const me = useMyProfile();
  const invites = useTournamentInvites(t.id);
  const registered = !!userId && t.entries.some((e) => e.pilot_id === userId);
  const full = t.entries.length >= t.size;
  const waitingIndex = t.waitlist.findIndex((w) => w.pilot_id === userId);
  return {
    me,
    registered,
    isOrganizer: t.organizer_id === userId,
    full,
    waitingIndex,
    waiting: waitingIndex >= 0,
    conditions: conditionsLabel(t),
    // Tant que mon ELO n'est pas chargé, on ne bloque pas : le serveur vérifie de toute façon.
    eligible: me.data ? meetsConditions(t, me.data.elo) : true,
    // Tableau plein lancé à la main : on peut s'inscrire en remplaçant.
    canWait: full && !t.auto_start,
    canStart: t.entries.length >= minPilotsToStart(t.size),
    myInvite: (invites.data ?? []).find((i) => i.pilot_id === userId && i.status === 'pending'),
  };
}

/** Invitation reçue pour ce tournoi : accepter ou refuser. */
export function TournamentInvite({ tournament: t }: { tournament: Tournament }) {
  const { full, canWait, eligible, myInvite } = useRegistration(t);
  const join = useJoinTournament();
  const decline = useDeclineTournamentInvite();
  const error = join.error ?? decline.error;
  if (!myInvite || t.status !== 'registration') return null;
  return (
    <>
      <Card style={styles.invite}>
        <Text style={styles.inviteText}>
          {myInvite.inviter?.username ?? 'Un pilote'} t’invite à ce tournoi{t.is_private ? ' privé' : ''}.
        </Text>
        <View style={styles.actions}>
          <Button
            title="Refuser"
            variant="secondary"
            style={styles.action}
            disabled={decline.isPending || join.isPending}
            onPress={() => decline.mutate(t.id)}
          />
          <Button
            title={full && canWait ? 'Liste d’attente' : 'Accepter'}
            style={styles.action}
            loading={join.isPending}
            disabled={(full && !canWait) || !eligible}
            onPress={() => join.mutate(t.id)}
          />
        </View>
        {full ? (
          <Text variant="caption">
            {canWait ? 'Le tableau est complet : tu peux t’inscrire en remplaçant.' : 'Le tableau est déjà complet.'}
          </Text>
        ) : null}
      </Card>
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
    </>
  );
}

/** Inscriptions ouvertes : places restantes, liste d'attente, inscription, désinscription et lancement du tableau. */
export function TournamentRegistration({ tournament: t }: { tournament: Tournament }) {
  const { me, registered, isOrganizer, full, waitingIndex, waiting, conditions, eligible, canWait, canStart, myInvite } = useRegistration(t);
  const join = useJoinTournament();
  const leave = useLeaveTournament();
  const start = useStartTournament();
  const error = join.error ?? leave.error ?? start.error;
  return (
    <>
      <View style={styles.progress}>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${(t.entries.length / t.size) * 100}%` }]} />
        </View>
        <Text variant="caption">
          {full ? 'Tableau complet' : `Encore ${t.size - t.entries.length} place${t.size - t.entries.length > 1 ? 's' : ''}`}
        </Text>
      </View>
      {waiting ? (
        <Card style={[styles.notice, { borderColor: colors.orange }]}>
          <Text style={{ color: colors.orange }}>
            Tu es {waitingIndex === 0 ? 'premier' : `${waitingIndex + 1}e`} sur la liste d’attente. Si un pilote se
            désiste, {waitingIndex === 0 ? 'tu prends sa place' : 'la liste avance'} et tu es prévenu.
          </Text>
        </Card>
      ) : null}
      {!registered && !waiting && !eligible ? (
        <Card style={styles.notice}>
          <Text style={{ color: colors.textMuted }}>
            Ce tournoi est réservé : {conditions}. Avec {me.data?.elo} ELO, tu ne peux pas t’y inscrire
            {isOrganizer ? ' : tu l’organises et l’arbitres' : ''}.
          </Text>
        </Card>
      ) : null}
      {!registered && !waiting && eligible && !myInvite && (!full || canWait) ? (
        <Button
          title={full ? 'Rejoindre la liste d’attente' : 'M’inscrire'}
          variant={full ? 'secondary' : 'primary'}
          loading={join.isPending}
          onPress={() => join.mutate(t.id)}
        />
      ) : null}
      {waiting ? (
        <Button title="Quitter la liste d’attente" variant="secondary" loading={leave.isPending} onPress={() => leave.mutate(t.id)} />
      ) : null}
      {registered && (!isOrganizer || t.is_official) ? (
        <Button
          title="Me désinscrire"
          variant="secondary"
          loading={leave.isPending}
          onPress={() =>
            t.waitlist.length > 0
              ? confirmAction(
                  'Te désinscrire ?',
                  `${t.waitlist[0].pilot.username}, premier sur la liste d’attente, prendra ta place.`,
                  'Me désinscrire',
                  () => leave.mutate(t.id),
                )
              : leave.mutate(t.id)
          }
        />
      ) : null}
      {isOrganizer ? (
        <Button
          title={canStart ? `Lancer le tableau · ${t.entries.length} pilotes` : `Lancer dès ${minPilotsToStart(t.size)} pilotes`}
          disabled={!canStart}
          loading={start.isPending}
          onPress={() =>
            confirmAction(
              'Lancer le tableau ?',
              `Les inscriptions seront closes et le tirage fait par ELO.${
                full ? '' : ` ${t.size - t.entries.length} place(s) vide(s) : les meilleurs ELO seront qualifiés d’office.`
              }`,
              'Lancer',
              () => start.mutate(t.id),
            )
          }
        />
      ) : null}
      <Text variant="caption">
        {t.auto_start
          ? `Le tirage se fait tout seul quand les ${t.size} places sont prises.`
          : 'L’organisateur lance le tableau lui-même ; une fois plein, on s’inscrit en liste d’attente.'}{' '}
        Têtes de série par ELO : les deux meilleurs ne peuvent se croiser qu’en finale.
      </Text>
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  invite: { gap: spacing.md, borderColor: colors.neon },
  inviteText: { fontWeight: '700' },
  progress: { gap: 6 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.neon },
  notice: { paddingVertical: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 },
  error: { color: colors.danger },
});
