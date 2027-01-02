import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useReadScreenshots, useSaveChrono } from '@/features/chronos/api';
import { parseResults, sectorsMatch, type Lap, type ParsedResults } from '@/features/chronos/parse';
import { useMyProfile } from '@/features/profile/api';
import { searchTimingTracks } from '@/features/timing/search';
import { useTracksMap } from '@/features/tracks/api';
import { formatLapTime, parseLapTime } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';

/** Une ligne saisie : numéro du tour, puis S1, S2, S3 et temps tels qu'affichés. */
type Row = { n: number; values: string[] };

const show = (ms: number | null) => (ms === null ? '' : formatLapTime(ms));
const toRow = (l: Lap): Row => ({ n: l.n, values: [...l.s.map(show), show(l.ms)] });

/** Un temps laissé vide est la somme des trois secteurs. */
function toLap({ n, values }: Row): Lap {
  const [a, b, c, total] = values.map((v) => parseLapTime(v));
  return { n, s: [a, b, c], ms: total ?? (a !== null && b !== null && c !== null ? a + b + c : null) };
}

/** « 30/12/2026 » → « 2026-12-30 » ; null si la date n'existe pas ou n'est pas encore passée. */
function parseDay(input: string): string | null {
  const m = input.trim().match(/^(\d{1,2})\/(\d{1,2})\/(20\d{2})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso) return null;
  return date.getTime() <= Date.now() + 86_400_000 ? iso : null;
}

const HEADERS = ['S1', 'S2', 'S3', 'Temps'];

export default function NewChronoScreen() {
  const tracks = useTracksMap();
  const homeTrackId = useMyProfile().data?.home_track_id ?? null;
  const read = useReadScreenshots();
  const save = useSaveChrono();
  const [pasted, setPasted] = useState('');
  const [parsed, setParsed] = useState<ParsedResults | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [day, setDay] = useState('');
  const [label, setLabel] = useState('');
  const [query, setQuery] = useState('');
  const [trackId, setTrackId] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  function readText(text: string) {
    const result = parseResults(text);
    setNotFound(result.laps.length === 0);
    if (result.laps.length === 0) return;
    setParsed(result);
    setRows(result.laps.map(toRow));
    setDay(result.date ? result.date.split('-').reverse().join('/') : '');
    setLabel(result.label ?? '');
    setTrackId(homeTrackId);
  }

  const laps = rows.map(toLap);
  const times = laps.flatMap((l) => (l.ms !== null && l.ms >= 10_000 && l.ms <= 600_000 ? [l.ms] : []));
  const date = parseDay(day);
  const track = tracks.data?.find((t) => t.id === trackId);
  const matches = query.trim() ? searchTimingTracks(tracks.data ?? [], query, homeTrackId).slice(0, 6) : [];

  function submit() {
    if (!parsed || !track || !date || times.length === 0) return;
    const best = Math.min(...times);
    save.mutate(
      {
        track_id: track.id,
        trackName: track.name,
        session_date: date,
        session_label: label.trim().slice(0, 60),
        // La position lue ne vaut que pour le meilleur tour lu : corrigé, elle n'est plus sûre.
        position: Math.min(...parsed.laps.filter(sectorsMatch).map((l) => l.ms!)) === best ? parsed.position : null,
        laps: laps.filter((l) => l.ms !== null),
        best_lap_ms: best,
        reference: parsed.reference,
      },
      { onSuccess: (id) => router.replace({ pathname: '/chronos/[id]', params: { id } }) },
    );
  }

  if (!parsed) {
    return (
      <Screen safeTop={false}>
        <Card style={styles.block}>
          <Text variant="heading">Depuis une capture d’écran</Text>
          <Text variant="caption">
            Capture le mail, surtout le tableau « Vos temps au tour » avec S1, S2 et S3. Ajoute la capture du classement pour
            te comparer à la séance. Tu peux en choisir plusieurs.
          </Text>
          <Text variant="caption">
            L’image est envoyée à notre lecteur de texte (OCR.space) et n’est pas conservée par Kart Rivals. Recadre-la pour
            retirer ton adresse e-mail.
          </Text>
          <Button
            title="Choisir mes captures"
            loading={read.isPending}
            onPress={() => read.mutate(undefined, { onSuccess: (text) => text !== null && readText(text) })}
          />
        </Card>
        <Card style={styles.block}>
          <Text variant="heading">Ou colle le texte du mail</Text>
          <Input
            label="Texte du mail"
            value={pasted}
            onChangeText={setPasted}
            multiline
            autoCorrect={false}
            style={styles.paste}
          />
          <Button title="Lire le texte" variant="secondary" disabled={!pasted.trim()} onPress={() => readText(pasted)} />
        </Card>
        {read.error ? <Text style={styles.error}>{read.error.message}</Text> : null}
        {notFound ? (
          <Text style={styles.error}>
            Aucun tour avec ses trois secteurs n’a été trouvé. Essaie une capture plus nette du tableau « Vos temps au tour ».
          </Text>
        ) : null}
      </Screen>
    );
  }

  return (
    <Screen safeTop={false}>
      <Card style={styles.block}>
        <Text variant="heading">Vérifie tes tours</Text>
        <Text variant="caption">
          {rows.length} tours lus. Une ligne en orange : ses secteurs ne font pas le temps du tour, compare avec le mail.
        </Text>
        <View style={styles.line}>
          <Text variant="label" style={styles.num}>Tour</Text>
          {HEADERS.map((h) => (
            <Text key={h} variant="label" style={styles.cell}>{h}</Text>
          ))}
          <View style={styles.remove} />
        </View>
        {rows.map((row, i) => {
          const ok = sectorsMatch(laps[i]);
          return (
            <View key={row.n} style={styles.line}>
              <Text style={[styles.num, !ok && styles.warn]}>{row.n}</Text>
              {HEADERS.map((h, k) => (
                <TextInput
                  key={h}
                  accessibilityLabel={`Tour ${row.n}, ${h}`}
                  value={row.values[k]}
                  onChangeText={(v) =>
                    setRows((all) => all.map((r, j) => (j === i ? { ...r, values: r.values.map((old, x) => (x === k ? v : old)) } : r)))
                  }
                  keyboardType="numbers-and-punctuation"
                  style={[styles.cell, styles.input, !ok && styles.inputWarn]}
                />
              ))}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Retirer le tour ${row.n}`}
                hitSlop={8}
                style={styles.remove}
                onPress={() => setRows((all) => all.filter((_, j) => j !== i))}>
                <Text variant="caption">✕</Text>
              </Pressable>
            </View>
          );
        })}
      </Card>

      <Card style={styles.block}>
        <Input label="Date de la séance" value={day} onChangeText={setDay} placeholder="JJ/MM/AAAA" keyboardType="numbers-and-punctuation" />
        <Input label="Intitulé (facultatif)" value={label} onChangeText={setLabel} maxLength={60} />
        <Input label="Circuit" value={query} onChangeText={setQuery} placeholder="Nom, ville ou code postal" autoCorrect={false} />
        {matches.map((t) => (
          <Button
            key={t.id}
            title={`${t.name} · ${t.city}`}
            variant="ghost"
            onPress={() => {
              setTrackId(t.id);
              setQuery('');
            }}
          />
        ))}
        <Text style={track ? styles.picked : styles.warn}>{track ? `${track.name} · ${track.city}` : 'Choisis le circuit.'}</Text>
      </Card>

      {save.error ? <Text style={styles.error}>{save.error.message}</Text> : null}
      <Button title="Enregistrer et analyser" size="lg" loading={save.isPending} disabled={!track || !date || times.length === 0} onPress={submit} />
      <Button title="Recommencer" variant="quiet" onPress={() => setParsed(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  paste: { minHeight: 120, paddingTop: spacing.md, textAlignVertical: 'top' },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  num: { width: 40, fontWeight: '800' },
  // minWidth 0 : sur le web, un champ de saisie refuse sinon de rétrécir.
  cell: { flex: 1, minWidth: 0, textAlign: 'center' },
  input: {
    minHeight: 38,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
    padding: 0,
  },
  inputWarn: { borderColor: colors.orange },
  remove: { width: 20, alignItems: 'center' },
  warn: { color: colors.orange },
  picked: { color: colors.neon, fontWeight: '700' },
  error: { color: colors.danger },
});
