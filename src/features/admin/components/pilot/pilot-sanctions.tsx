import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { Text } from '@/components/ui/text';
import type { sanctionLadder } from '@/features/admin/components/pilot/pilot-warnings';
import { useModeratePilot, useSetElo, type AdminPilotDetail, type ModerationAction } from '@/features/admin/panel/pilots';
import { SectionTitle } from '@/features/social/components/section-title';
import { confirmAction } from '@/lib/confirm';
import { colors, spacing } from '@/theme';

const DURATIONS = [
  { value: '1', label: '1 j' },
  { value: '3', label: '3 j' },
  { value: '7', label: '7 j' },
  { value: '30', label: '30 j' },
];

/** Sanction suggérée après 3 avertissements : un admin appli la prononce en un geste, un modérateur la lui signale. */
export function SuggestedSanction({
  pilot: p,
  ladder,
  isAppAdmin,
}: {
  pilot: AdminPilotDetail;
  ladder: ReturnType<typeof sanctionLadder>;
  isAppAdmin: boolean;
}) {
  const moderate = useModeratePilot();
  if (!ladder.suggestion) return null;
  const suggestedReason = `${ladder.pending.length} avertissements sans changement de comportement.`;
  return (
    <>
      {moderate.error ? <Text style={styles.error}>{moderate.error.message}</Text> : null}
      {ladder.suggestion && !isAppAdmin ? (
        <Card style={[styles.card, styles.suggestion]}>
          <Text style={[styles.kicker, { color: colors.danger }]}>À signaler à un admin</Text>
          <Text variant="caption">
            {ladder.pending.length} avertissements sans changement de comportement : l’étape suivante est une{' '}
            {ladder.suggestion.kind === 'ban' ? 'exclusion' : 'suspension'}, qu’un admin appli doit prononcer. Laisse une
            note interne pour lui.
          </Text>
        </Card>
      ) : null}

      {ladder.suggestion && isAppAdmin ? (
        <Card style={[styles.card, styles.suggestion]}>
          <Text style={[styles.kicker, { color: colors.danger }]}>Sanction suggérée</Text>
          <Text variant="heading">
            {ladder.pending.length} avertissements
            {ladder.suggestion.previous > 0 ? ' depuis sa dernière suspension' : ''}
          </Text>
          <Text variant="caption">
            {ladder.suggestion.kind === 'ban'
              ? `Déjà ${ladder.suggestion.previous} suspensions : le bannissement est l’étape suivante.`
              : ladder.suggestion.previous === 0
                ? 'Le pilote a été prévenu 3 fois : une première suspension courte est l’étape suivante.'
                : `Déjà ${ladder.suggestion.previous} suspension${ladder.suggestion.previous > 1 ? 's' : ''} : on passe à ${ladder.suggestion.days} jours.`}
          </Text>
          <Text variant="caption">Dernier avertissement : « {ladder.pending[0].message} »</Text>
          {ladder.suggestion.kind === 'ban' ? (
            <Button
              title="Bannir maintenant"
              loading={moderate.isPending}
              onPress={() =>
                confirmAction(
                  `Bannir ${p.username} ?`,
                  `Motif envoyé : « ${suggestedReason} »`,
                  'Bannir',
                  () => moderate.mutate({ pilotId: p.id, action: 'ban', reason: suggestedReason }),
                )
              }
            />
          ) : (
            <Button
              title={`Suspendre ${ladder.suggestion.days} jours`}
              loading={moderate.isPending}
              onPress={() =>
                ladder.suggestion?.kind === 'suspend' &&
                confirmAction(
                  `Suspendre ${p.username} ${ladder.suggestion.days} jours ?`,
                  `Motif affiché au pilote : « ${suggestedReason} »`,
                  'Suspendre',
                  () =>
                    moderate.mutate({
                      pilotId: p.id,
                      action: 'suspend',
                      reason: suggestedReason,
                      days: ladder.suggestion?.kind === 'suspend' ? ladder.suggestion.days : 3,
                    }),
                )
              }
            />
          )}
          <Text variant="caption">Tu peux aussi choisir une autre durée ou un autre motif dans Sanctions, plus bas.</Text>
        </Card>
      ) : null}
    </>
  );
}

/** Suspension, bannissement et badge vérifié (admins appli), avec un motif commun envoyé au pilote. */
export function Sanctions({ pilot: p }: { pilot: AdminPilotDetail }) {
  const moderate = useModeratePilot();
  const [days, setDays] = useState('7');
  const [reason, setReason] = useState('');

  const act = (action: ModerationAction, title: string, message: string, label: string, extra?: { days?: number }) =>
    confirmAction(title, message, label, () =>
      moderate.mutate({ pilotId: p.id, action, reason, ...extra }, { onSuccess: () => setReason('') }),
    );

  return (
    <>
      <SectionTitle title="Sanctions" />
      <Card style={styles.card}>
        <Input
          label="Motif (visible par le pilote)"
          value={reason}
          onChangeText={setReason}
          placeholder="Insultes répétées sur la Radio…"
          maxLength={300}
        />
        {p.suspended_until && !p.banned_at ? (
          <Button
            title="Lever la suspension"
            variant="secondary"
            loading={moderate.isPending}
            onPress={() => act('unsuspend', `Lever la suspension de ${p.username} ?`, 'Il pourra de nouveau tout utiliser.', 'Lever')}
          />
        ) : !p.banned_at ? (
          <>
            <Text variant="label">Suspendre pendant</Text>
            <Segmented options={DURATIONS} value={days} onChange={setDays} />
            <Button
              title={`Suspendre ${days} jour${days === '1' ? '' : 's'}`}
              variant="secondary"
              disabled={p.is_admin}
              loading={moderate.isPending}
              onPress={() =>
                act(
                  'suspend',
                  `Suspendre ${p.username} ${days} jour${days === '1' ? '' : 's'} ?`,
                  'Il ne pourra plus rien publier, lancer de défi ni écrire, et verra le motif à l’ouverture de l’appli.',
                  'Suspendre',
                  { days: Number(days) },
                )
              }
            />
          </>
        ) : null}
        {p.banned_at ? (
          <Button
            title="Lever le bannissement"
            variant="secondary"
            loading={moderate.isPending}
            onPress={() => act('unban', `Débannir ${p.username} ?`, 'Son compte redevient normal.', 'Débannir')}
          />
        ) : (
          <Button
            title="Bannir définitivement"
            variant="quiet"
            disabled={p.is_admin}
            loading={moderate.isPending}
            onPress={() =>
              act(
                'ban',
                `Bannir ${p.username} ?`,
                'Son compte est bloqué et il disparaît des classements et des recherches. Réversible depuis cette fiche.',
                'Bannir',
              )
            }
          />
        )}
      </Card>

      <SectionTitle title="Badge pilote vérifié" />
      <Card style={styles.card}>
        <Text variant="caption">
          {p.validated_sessions > 0
            ? `${p.validated_sessions} Time Attack validé${p.validated_sessions > 1 ? 's' : ''} par ticket.`
            : 'Aucun Time Attack validé : pas de badge.'}
          {p.verified_revoked ? ' Badge retiré par un admin.' : ''}
        </Text>
        {p.verified_revoked ? (
          <Button
            title="Rétablir le badge"
            variant="secondary"
            loading={moderate.isPending}
            onPress={() => moderate.mutate({ pilotId: p.id, action: 'restore_verified' })}
          />
        ) : (
          <Button
            title="Retirer le badge vérifié"
            variant="quiet"
            loading={moderate.isPending}
            onPress={() =>
              act('revoke_verified', `Retirer le badge de ${p.username} ?`, 'Ses Time Attack restent, mais le badge disparaît.', 'Retirer')
            }
          />
        )}
      </Card>
      {moderate.error ? <Text style={styles.error}>{moderate.error.message}</Text> : null}
    </>
  );
}

/** Correction manuelle de l'ELO, notée au journal. */
export function EloCorrection({ pilot: p }: { pilot: AdminPilotDetail }) {
  const setElo = useSetElo();
  const [elo, setEloInput] = useState(String(p.elo));
  const [eloReason, setEloReason] = useState('');

  return (
    <>
      <SectionTitle title="Corriger l’ELO" />
      <Card style={styles.card}>
        <View style={styles.row}>
          <View style={styles.eloInput}>
            <Input label="Nouvel ELO" value={elo} onChangeText={setEloInput} keyboardType="number-pad" maxLength={4} />
          </View>
          <View style={styles.flex}>
            <Input label="Raison" value={eloReason} onChangeText={setEloReason} placeholder="Résultat saisi par erreur" />
          </View>
        </View>
        {setElo.error ? <Text style={styles.error}>{setElo.error.message}</Text> : null}
        <Button
          title="Corriger l’ELO"
          variant="secondary"
          disabled={Number(elo) === p.elo}
          loading={setElo.isPending}
          onPress={() =>
            confirmAction(`Passer ${p.username} à ${elo} ELO ?`, `Actuellement ${p.elo}. La correction est notée dans le journal.`, 'Corriger', () =>
              setElo.mutate({ pilotId: p.id, elo: Number(elo), reason: eloReason }, { onSuccess: () => setEloReason('') }),
            )
          }
        />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.md },
  eloInput: { width: 110 },
  suggestion: { borderWidth: 1, borderColor: colors.danger },
  kicker: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, textTransform: 'uppercase' },
  card: { gap: spacing.sm },
  error: { color: colors.danger },
});
