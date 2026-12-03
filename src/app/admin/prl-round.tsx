import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chips } from '@/components/ui/chips';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { EmptyState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAdminRoles } from '@/features/admin/api';
import {
  useDeletePrlRound,
  usePrlRounds,
  usePrlSeason,
  useSavePrlRound,
  type PrlRound,
} from '@/features/prl/api';
import { DateTimeField, defaultRoundStart } from '@/features/prl/components/date-time-field';
import {
  CAR_CLASSES,
  F1_QUALIFYING,
  F1_RACE_LENGTHS,
  GAMES,
  OTHER,
  codeNumber,
  isF1Game,
} from '@/features/prl/formats';
import { confirmAction } from '@/lib/confirm';
import { colors, spacing } from '@/theme';

const int = (s: string) => Number.parseInt(s.replace(/\D/g, ''), 10) || 0;

/** Valeur du sélecteur pour un texte enregistré : l'entrée de la liste, « Autre » si elle n'y est pas, vide si aucun. */
const choiceOf = (value: string | null | undefined, list: readonly string[]) =>
  !value ? '' : list.includes(value) ? value : OTHER;

/** Création et modification d'une manche de la PRL (admins appli). */
export default function PrlRoundScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const isAppAdmin = !!useAdminRoles().data?.is_app_admin;
  const season = usePrlSeason();
  const rounds = usePrlRounds(season.data?.id);

  if (!isAppAdmin) {
    return (
      <Screen safeTop={false}>
        <EmptyState title="Réservé aux admins appli" />
      </Screen>
    );
  }
  if (season.isPending || (season.data && rounds.isPending)) {
    return (
      <Screen safeTop={false}>
        <Loading />
      </Screen>
    );
  }
  if (!season.data) {
    return (
      <Screen safeTop={false}>
        <EmptyState title="Aucune saison" message="Crée d’abord une saison dans l’administration de la PRL." />
      </Screen>
    );
  }
  const existing = id ? rounds.data?.find((r) => r.id === id) : undefined;
  if (id && !existing) {
    return (
      <Screen safeTop={false}>
        <EmptyState title="Manche introuvable" />
      </Screen>
    );
  }
  const nextNo = Math.max(0, ...(rounds.data ?? []).map((r) => r.round_no)) + 1;
  return <RoundForm seasonId={season.data.id} seasonGame={season.data.game} existing={existing} nextNo={nextNo} />;
}

function RoundForm({ seasonId, seasonGame, existing, nextNo }: { seasonId: string; seasonGame: string | null; existing?: PrlRound; nextNo: number }) {
  const save = useSavePrlRound(seasonId);
  const remove = useDeletePrlRound();

  // Nouvelle manche : le jeu de la saison est proposé d'office.
  const initialGame = existing ? existing.game : seasonGame;
  const [gameChoice, setGameChoice] = useState(choiceOf(initialGame, GAMES) || GAMES[0]);
  const [gameOther, setGameOther] = useState(initialGame && !GAMES.includes(initialGame as (typeof GAMES)[number]) ? initialGame : '');
  const [classChoice, setClassChoice] = useState(choiceOf(existing?.car_class, CAR_CLASSES) || CAR_CLASSES[3]);
  const [classOther, setClassOther] = useState(
    existing?.car_class && !CAR_CLASSES.includes(existing.car_class as (typeof CAR_CLASSES)[number]) ? existing.car_class : '',
  );
  const [no, setNo] = useState(String(existing?.round_no ?? nextNo));
  const [title, setTitle] = useState(existing?.title ?? '');
  const [circuit, setCircuit] = useState(existing?.circuit ?? '');
  const [startsAt, setStartsAt] = useState(() => (existing ? new Date(existing.starts_at) : defaultRoundStart()));
  const [f1Race, setF1Race] = useState(existing?.race_format ?? F1_RACE_LENGTHS[1].value);
  const [f1Quali, setF1Quali] = useState(existing?.quali_format ?? F1_QUALIFYING[0].value);
  const [laps, setLaps] = useState(codeNumber(existing?.race_format, 'laps'));
  const [minutes, setMinutes] = useState(codeNumber(existing?.quali_format, 'min'));

  const game = gameChoice === OTHER ? gameOther.trim() : gameChoice;
  const carClass = classChoice === OTHER ? classOther.trim() : classChoice;
  const f1 = isF1Game(game);
  const raceFormat = f1 ? f1Race : laps ? `laps:${int(laps)}` : '';
  const qualiFormat = f1 ? f1Quali : minutes ? `min:${int(minutes)}` : '';
  const valid = int(no) > 0 && game.length >= 2 && int(laps) <= 999 && int(minutes) <= 999;

  const submit = () =>
    save.mutate(
      {
        id: existing?.id,
        input: {
          round_no: int(no),
          // Sans titre, la manche s'appelle « Manche N ».
          title: title.trim() || `Manche ${int(no)}`,
          circuit,
          car_class: carClass,
          game,
          race_format: raceFormat,
          quali_format: qualiFormat,
          starts_at: startsAt.toISOString(),
        },
      },
      { onSuccess: () => router.back() },
    );

  return (
    <Screen safeTop={false}>
      <Card style={styles.card}>
        <Text variant="heading">{existing ? `Modifier la manche ${existing.round_no}` : 'Nouvelle manche'}</Text>

        <View style={styles.field}>
          <Text variant="label">Jeu</Text>
          <Chips
            options={[...GAMES.map((g) => ({ value: g as string, label: g })), { value: OTHER, label: 'Autre…' }]}
            value={gameChoice}
            onChange={setGameChoice}
          />
          {gameChoice === OTHER ? <Input label="Nom du jeu" value={gameOther} onChangeText={setGameOther} maxLength={60} /> : null}
        </View>

        <View style={styles.field}>
          <Text variant="label">Classe de voiture</Text>
          <Chips
            options={[...CAR_CLASSES.map((c) => ({ value: c as string, label: c })), { value: OTHER, label: 'Autre…' }]}
            value={classChoice}
            onChange={setClassChoice}
          />
          {classChoice === OTHER ? <Input label="Classe" value={classOther} onChangeText={setClassOther} maxLength={60} /> : null}
        </View>

        <Input label="Circuit" value={circuit} onChangeText={setCircuit} maxLength={80} placeholder="Spa-Francorchamps" />
        <DateTimeField value={startsAt} onChange={setStartsAt} />

        {f1 ? (
          <>
            <View style={styles.field}>
              <Text variant="label">Course</Text>
              <Chips options={F1_RACE_LENGTHS} value={f1Race} onChange={setF1Race} />
            </View>
            <View style={styles.field}>
              <Text variant="label">Qualifications</Text>
              <Chips options={F1_QUALIFYING} value={f1Quali} onChange={setF1Quali} />
            </View>
          </>
        ) : (
          <View style={styles.grid}>
            <View style={styles.cell}>
              <Input label="Course (nombre de tours)" value={laps} onChangeText={setLaps} keyboardType="number-pad" maxLength={3} placeholder="25" />
            </View>
            <View style={styles.cell}>
              <Input label="Qualifs (durée en min)" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" maxLength={3} placeholder="15" />
            </View>
          </View>
        )}

        <View style={styles.grid}>
          <View style={styles.cellSmall}>
            <Input label="N°" value={no} onChangeText={setNo} keyboardType="number-pad" maxLength={2} />
          </View>
          <View style={styles.cell}>
            <Input label="Titre (facultatif)" value={title} onChangeText={setTitle} maxLength={80} placeholder={`Manche ${int(no) || nextNo}`} />
          </View>
        </View>

        {save.error ? <Text style={{ color: colors.danger }}>{save.error.message}</Text> : null}
        <Button title={existing ? 'Enregistrer' : 'Ajouter la manche'} disabled={!valid} loading={save.isPending} onPress={submit} />
        {existing ? (
          <Button
            title="Supprimer la manche"
            variant="ghost"
            loading={remove.isPending}
            onPress={() =>
              confirmAction('Supprimer la manche ?', `${existing.title} et ses inscriptions seront supprimées.`, 'Supprimer', () =>
                remove.mutate(existing.id, { onSuccess: () => router.back() }),
              )
            }
          />
        ) : null}
        {remove.error ? <Text style={{ color: colors.danger }}>{remove.error.message}</Text> : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.lg },
  field: { gap: spacing.sm },
  grid: { flexDirection: 'row', gap: spacing.md },
  cell: { flex: 1 },
  cellSmall: { width: 80 },
});
