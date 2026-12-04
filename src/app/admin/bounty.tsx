import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { EmptyState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useCanManageTrack } from '@/features/admin/api';
import {
  bountyState,
  useDeleteBounty,
  useManagedBountyCode,
  useSaveBounty,
  useTrackBounty,
  type TrackBounty,
} from '@/features/bounties/api';
import { parseLocalDate, splitLocalDate } from '@/features/events/format';
import { useTrack } from '@/features/tracks/api';
import { confirmAction } from '@/lib/confirm';
import { formatLapTime, parseLapTime } from '@/lib/format';
import { colors, spacing } from '@/theme';

/** Lancer ou modifier un défi sponsorisé (admins du karting). */
export default function BountyFormScreen() {
  const { trackId, id } = useLocalSearchParams<{ trackId: string; id?: string }>();
  const track = useTrack(trackId);
  const canManage = useCanManageTrack(trackId);
  const existing = useTrackBounty(id);
  const code = useManagedBountyCode(id, canManage);

  const loading = track.isPending || (!!id && (existing.isPending || code.isPending));
  return (
    <Screen safeTop={false}>
      <Stack.Screen options={{ title: id ? 'Modifier le défi' : 'Lancer un défi', presentation: 'modal' }} />
      {loading ? <Loading /> : null}
      {!loading && !canManage ? <EmptyState title="Accès réservé" message="Seuls les admins de ce karting lancent des défis." /> : null}
      {!loading && canManage && track.data ? (
        <BountyForm key={id ?? 'new'} trackId={trackId} trackName={track.data.name} bounty={existing.data ?? null} prizeCode={code.data ?? ''} />
      ) : null}
    </Screen>
  );
}

type Winners = '1' | '3' | '5' | '10' | 'all';
const WINNERS: { value: Winners; label: string }[] = [
  { value: '1', label: '1' },
  { value: '3', label: '3' },
  { value: '5', label: '5' },
  { value: '10', label: '10' },
  { value: 'all', label: 'Tous' },
];

/** Fin du mois en cours (ou du suivant si on y est presque) : durée par défaut d'un défi. */
function defaultEnd() {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59);
  if (end.getTime() - now.getTime() < 7 * 86_400_000) end.setMonth(end.getMonth() + 1, 0);
  return end.toISOString();
}

function BountyForm({
  trackId,
  trackName,
  bounty,
  prizeCode,
}: {
  trackId: string;
  trackName: string;
  bounty: TrackBounty | null;
  prizeCode: string;
}) {
  const save = useSaveBounty(trackId);
  const remove = useDeleteBounty();
  // Défi commencé : temps cible, début et nombre de lots figés, la fin ne peut que reculer.
  const started = !!bounty && bountyState(bounty) !== 'upcoming';
  const start = splitLocalDate(bounty?.starts_at ?? null);
  const end = splitLocalDate(bounty?.ends_at ?? defaultEnd());
  const [title, setTitle] = useState(bounty?.title ?? '');
  const [target, setTarget] = useState(bounty ? formatLapTime(bounty.target_ms) : '');
  const [prize, setPrize] = useState(bounty?.prize ?? '');
  const [winners, setWinners] = useState<Winners>(
    bounty ? ((bounty.max_winners === null ? 'all' : String(bounty.max_winners)) as Winners) : '3',
  );
  const [description, setDescription] = useState(bounty?.description ?? '');
  const [startDate, setStartDate] = useState(start.date);
  const [startHour, setStartHour] = useState(start.hour);
  const [endDate, setEndDate] = useState(end.date);
  const [endHour, setEndHour] = useState(end.hour);
  const [code, setCode] = useState(prizeCode);
  const [formError, setFormError] = useState<string | null>(null);
  // Un nombre de lots hors des choix proposés (modifié ailleurs) reste affiché tel quel.
  const winnerOptions =
    bounty?.max_winners && !WINNERS.some((w) => w.value === String(bounty.max_winners))
      ? [...WINNERS, { value: String(bounty.max_winners) as Winners, label: String(bounty.max_winners) }]
      : WINNERS;

  function submit() {
    setFormError(null);
    const targetMs = parseLapTime(target);
    if (title.trim().length < 3) return setFormError('Donne un titre (3 caractères minimum).');
    if (!targetMs || targetMs < 10_000 || targetMs > 600_000) return setFormError('Temps à battre invalide : 42.500 ou 1:02.300.');
    if (prize.trim().length < 3) return setFormError('Décris le lot (3 caractères minimum).');
    const startsAt = startDate.trim() ? parseLocalDate(startDate, startHour || '00:00') : null;
    const endsAt = parseLocalDate(endDate, endHour || '23:59');
    if (startDate.trim() && !startsAt) return setFormError('Date de début invalide : JJ/MM/AAAA et HH:MM.');
    if (!endsAt) return setFormError('Date de fin invalide : JJ/MM/AAAA et HH:MM.');
    if (new Date(endsAt).getTime() <= Date.now()) return setFormError('La fin doit être dans le futur.');
    const from = startsAt ? new Date(startsAt).getTime() : Date.now();
    if (new Date(endsAt).getTime() <= from) return setFormError('La fin doit être après le début.');
    if (new Date(endsAt).getTime() - from > 92 * 86_400_000) return setFormError('Un défi dure au plus 3 mois.');
    if (bounty && started && endsAt < bounty.ends_at) return setFormError('Le défi a commencé : sa fin ne peut que reculer.');
    save.mutate(
      {
        id: bounty?.id,
        input: {
          title,
          description,
          target_ms: targetMs,
          starts_at: started ? bounty!.starts_at : startsAt,
          ends_at: endsAt,
          prize,
          prize_code: code,
          max_winners: winners === 'all' ? null : Number(winners),
        },
      },
      { onSuccess: (savedId) => router.replace({ pathname: '/bounty/[id]', params: { id: savedId } }) },
    );
  }

  return (
    <>
      <Text variant="caption">
        Publié sur la fiche de {trackName} et dans l’agenda des kartings. Seuls les meilleurs tours certifiés par ticket
        (Time Attack de l’appli) comptent : pas de chrono déclaratif.
      </Text>
      <Input label="Titre" value={title} onChangeText={setTitle} maxLength={80} placeholder="Passe sous les 42.500 s ce mois-ci" />
      <Input
        label="Temps à battre"
        value={target}
        onChangeText={setTarget}
        editable={!started}
        keyboardType="numbers-and-punctuation"
        maxLength={9}
        placeholder="42.500"
      />
      <Input label="Lot" value={prize} onChangeText={setPrize} maxLength={120} placeholder="Une session de 10 min offerte" />
      <Text variant="label">Nombre de gagnants</Text>
      {started ? (
        <Text variant="caption">
          {bounty!.max_winners === null ? 'Tous les pilotes qui battent le temps' : `${bounty!.max_winners} premier(s)`} (figé une fois le
          défi commencé).
        </Text>
      ) : (
        <>
          <Segmented options={winnerOptions} value={winners} onChange={setWinners} />
          <Text variant="caption">Les premiers à battre le temps gagnent, dans l’ordre de l’heure de leur ticket.</Text>
        </>
      )}
      <Input
        label="Description (facultatif)"
        value={description}
        onChangeText={setDescription}
        maxLength={1000}
        multiline
        style={styles.multiline}
        placeholder="Tracé, catégorie de kart, conditions du lot…"
      />

      <Text variant="label">Période</Text>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Input
            label="Début (vide : tout de suite)"
            value={startDate}
            onChangeText={setStartDate}
            editable={!started}
            placeholder="01/12/2026"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />
        </View>
        <View style={styles.hour}>
          <Input label="Heure" value={startHour} onChangeText={setStartHour} editable={!started} placeholder="00:00" keyboardType="numbers-and-punctuation" maxLength={5} />
        </View>
      </View>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Input label="Fin" value={endDate} onChangeText={setEndDate} placeholder="31/12/2026" keyboardType="numbers-and-punctuation" maxLength={10} />
        </View>
        <View style={styles.hour}>
          <Input label="Heure" value={endHour} onChangeText={setEndHour} placeholder="23:59" keyboardType="numbers-and-punctuation" maxLength={5} />
        </View>
      </View>

      <Input
        label="Code de retrait (facultatif)"
        value={code}
        onChangeText={(t) => setCode(t.toUpperCase())}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={40}
        placeholder="SUB425"
      />
      <Text variant="caption">
        Affiché aux seuls gagnants. Sans code, ils montrent leur écran à l’accueil. Tu notes ensuite chaque lot remis depuis la page du défi.
      </Text>

      {formError || save.error ? <Text style={styles.error}>{formError ?? save.error?.message}</Text> : null}
      <Button title={bounty ? 'Enregistrer' : 'Lancer le défi'} size="lg" loading={save.isPending} onPress={submit} />
      {bounty ? (
        <Button
          title="Supprimer"
          variant="quiet"
          disabled={remove.isPending}
          onPress={() =>
            confirmAction('Supprimer le défi ?', 'Impossible dès qu’un pilote a battu le temps.', 'Supprimer', () =>
              remove.mutate(bounty.id, { onSuccess: () => router.replace({ pathname: '/track/[id]', params: { id: trackId } }) }),
            )
          }
        />
      ) : null}
      {remove.error ? <Text style={styles.error}>{remove.error.message}</Text> : null}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  hour: { width: 110 },
  multiline: { minHeight: 100, paddingTop: 14, textAlignVertical: 'top' },
  error: { color: colors.danger },
});
