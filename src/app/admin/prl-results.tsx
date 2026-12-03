import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon, icons } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { EmptyState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAdminRoles } from '@/features/admin/api';
import { usePrlConfig, usePrlRounds, usePrlSeason } from '@/features/prl/api';
import { usePrlRoundResults, usePrlTeams, useReplaceRoundResults, type PrlScoredResult } from '@/features/prl/results';
import {
  DEFAULT_POINTS_SCALE,
  STATUS_LABELS,
  formatLapTime,
  parseResultsText,
  pointsFor,
  type ResultRow,
  type ResultStatus,
} from '@/features/prl/results-utils';
import { colors, fonts, radius, spacing } from '@/theme';

const NEXT_STATUS: Record<ResultStatus, ResultStatus> = { finished: 'dnf', dnf: 'dsq', dsq: 'finished' };

const toRows = (results: PrlScoredResult[]): ResultRow[] =>
  results.map((r) => ({ driver_name: r.driver_name, team: r.team_name ?? '', best_lap: r.best_lap_ms ? formatLapTime(r.best_lap_ms) : '', status: r.status }));

/** Résultats d'une manche de la PRL : saisie pilote par pilote, ou import de cellules copiées depuis Excel. */
export default function PrlResultsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isAppAdmin = !!useAdminRoles().data?.is_app_admin;
  const season = usePrlSeason();
  const rounds = usePrlRounds(season.data?.id);
  const results = usePrlRoundResults(id);
  const teams = usePrlTeams(season.data?.id);
  const config = usePrlConfig();

  if (!isAppAdmin) {
    return (
      <Screen safeTop={false}>
        <EmptyState title="Réservé aux admins appli" />
      </Screen>
    );
  }
  if (season.isPending || rounds.isPending || results.isPending || teams.isPending || config.isPending) {
    return (
      <Screen safeTop={false}>
        <Loading />
      </Screen>
    );
  }
  const round = rounds.data?.find((r) => r.id === id);
  if (!round) {
    return (
      <Screen safeTop={false}>
        <EmptyState title="Manche introuvable" />
      </Screen>
    );
  }
  return (
    <ResultsForm
      roundId={round.id}
      roundTitle={`Manche ${round.round_no} · ${round.title}`}
      initial={toRows(results.data ?? [])}
      teamNames={(teams.data ?? []).map((t) => t.name)}
      scale={config.data?.points_scale ?? DEFAULT_POINTS_SCALE}
    />
  );
}

function ResultsForm({ roundId, roundTitle, initial, teamNames, scale }: { roundId: string; roundTitle: string; initial: ResultRow[]; teamNames: string[]; scale: number[] }) {
  const save = useReplaceRoundResults(roundId);
  const [rows, setRows] = useState<ResultRow[]>(initial);
  const [paste, setPaste] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(initial.length === 0);

  const patch = (i: number, p: Partial<ResultRow>) => setRows((r) => r.map((row, j) => (j === i ? { ...row, ...p } : row)));
  const move = (i: number, d: -1 | 1) =>
    setRows((r) => {
      const j = i + d;
      if (j < 0 || j >= r.length) return r;
      const next = [...r];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  const names = rows.map((r) => r.driver_name.trim().toLowerCase());
  const duplicate = names.some((n, i) => n && names.indexOf(n) !== i);
  const invalid = rows.some((r) => r.driver_name.trim().length < 2);
  const canSave = rows.length > 0 && !duplicate && !invalid;

  function runImport() {
    const parsed = parseResultsText(paste);
    setWarnings(parsed.warnings);
    if (parsed.rows.length > 0) {
      setRows(parsed.rows);
      setPaste('');
      setImportOpen(false);
    }
  }

  return (
    <Screen safeTop={false}>
      <Card style={styles.card}>
        <Text variant="heading">{roundTitle}</Text>
        <Text variant="caption">
          Barème : {scale.slice(0, 10).join(' · ')}
          {scale.length > 10 ? ' …' : ''} points. Un abandon ou une disqualification ne marque pas.
        </Text>
      </Card>

      <Card style={styles.card}>
        <Pressable accessibilityRole="button" onPress={() => setImportOpen((o) => !o)} style={styles.importHead}>
          <Text variant="heading" style={{ flex: 1 }}>
            Importer depuis Excel
          </Text>
          <Icon name={icons.chevron} size={14} color={colors.textMuted} />
        </Pressable>
        {importOpen ? (
          <>
            <Text variant="caption">
              Dans Excel, sélectionne les cellules du classement (avec la ligne d’en-têtes si possible), copie-les, puis colle-les ci-dessous.
              Colonnes reconnues : Pos, Pilote, Écurie, Meilleur tour (1:23.456), Statut (DNF, DSQ). Elles peuvent être dans le désordre si
              la première ligne les nomme. Cela remplace la liste actuelle.
            </Text>
            <TextInput
              value={paste}
              onChangeText={setPaste}
              multiline
              placeholder={'Pos\tPilote\tÉcurie\tMeilleur tour\n1\tApex Hunter\tRed Bull\t1:23.456'}
              placeholderTextColor={colors.textMuted}
              style={styles.paste}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Cellules copiées depuis Excel"
            />
            <Button title="Analyser et remplir la liste" variant="secondary" disabled={!paste.trim()} onPress={runImport} />
          </>
        ) : null}
        {warnings.map((w) => (
          <Text key={w} variant="caption" style={{ color: colors.orange }}>
            {w}
          </Text>
        ))}
      </Card>

      <Card style={styles.card}>
        <Text variant="heading">Classement de la manche</Text>
        {teamNames.length > 0 ? <Text variant="caption">Écuries existantes : {teamNames.join(', ')}. Une écurie nouvelle est créée à l’enregistrement.</Text> : null}
        {rows.length === 0 ? <Text variant="caption">Aucun pilote. Importe depuis Excel ou ajoute-les un par un.</Text> : null}
        {rows.map((r, i) => (
          <View key={i} style={styles.row}>
            <View style={styles.rowTop}>
              <Text style={[styles.pos, i < 3 && r.status === 'finished' && { color: colors.neon }]}>{i + 1}</Text>
              <TextInput
                value={r.driver_name}
                onChangeText={(t) => patch(i, { driver_name: t })}
                placeholder="Pilote"
                placeholderTextColor={colors.textMuted}
                style={[styles.field, { flex: 1 }]}
                maxLength={40}
                accessibilityLabel={`Pilote ${i + 1}`}
              />
              <Text style={styles.pts}>{pointsFor(i + 1, r.status, scale)} pts</Text>
            </View>
            <View style={styles.rowBottom}>
              <TextInput
                value={r.team}
                onChangeText={(t) => patch(i, { team: t })}
                placeholder="Écurie"
                placeholderTextColor={colors.textMuted}
                style={[styles.field, { flex: 1.3 }]}
                maxLength={40}
                accessibilityLabel={`Écurie ${i + 1}`}
              />
              <TextInput
                value={r.best_lap}
                onChangeText={(t) => patch(i, { best_lap: t })}
                placeholder="1:23.456"
                placeholderTextColor={colors.textMuted}
                style={[styles.field, { flex: 1 }]}
                keyboardType="numbers-and-punctuation"
                maxLength={9}
                accessibilityLabel={`Meilleur tour ${i + 1}`}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Statut : ${STATUS_LABELS[r.status]}. Appuie pour changer.`}
                onPress={() => patch(i, { status: NEXT_STATUS[r.status] })}
                style={[styles.status, r.status !== 'finished' && styles.statusBad]}>
                <Text style={[styles.statusText, r.status !== 'finished' && { color: colors.orange }]}>{STATUS_LABELS[r.status]}</Text>
              </Pressable>
            </View>
            <View style={styles.tools}>
              <Pressable accessibilityLabel="Monter" hitSlop={8} onPress={() => move(i, -1)} disabled={i === 0} style={i === 0 && styles.dim}>
                <Text style={styles.tool}>▲</Text>
              </Pressable>
              <Pressable accessibilityLabel="Descendre" hitSlop={8} onPress={() => move(i, 1)} disabled={i === rows.length - 1} style={i === rows.length - 1 && styles.dim}>
                <Text style={styles.tool}>▼</Text>
              </Pressable>
              <Pressable accessibilityLabel="Retirer ce pilote" hitSlop={8} onPress={() => setRows((all) => all.filter((_, j) => j !== i))}>
                <Icon name={icons.trash} size={18} color={colors.danger} />
              </Pressable>
            </View>
          </View>
        ))}
        <Button
          title="Ajouter un pilote"
          variant="secondary"
          onPress={() => setRows((r) => [...r, { driver_name: '', team: '', best_lap: '', status: 'finished' }])}
        />
        {duplicate ? <Text style={{ color: colors.danger }}>Un pilote apparaît deux fois.</Text> : null}
        {invalid && rows.length > 0 ? <Text variant="caption">Chaque pilote a besoin d’un nom (2 caractères minimum).</Text> : null}
        {save.error ? <Text style={{ color: colors.danger }}>{save.error.message}</Text> : null}
        <Button
          title="Enregistrer les résultats"
          disabled={!canSave}
          loading={save.isPending}
          onPress={() => save.mutate(rows, { onSuccess: () => router.back() })}
        />
        <Text variant="caption">L’ordre de la liste est l’ordre d’arrivée. Les classements se mettent à jour tout seuls.</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  importHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  paste: {
    minHeight: 120,
    maxHeight: 220,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 14,
    padding: spacing.md,
    textAlignVertical: 'top',
  },
  row: { gap: spacing.sm, paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBottom: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: 30 },
  pos: { width: 22, fontFamily: fonts.display, fontSize: 18, color: colors.textMuted },
  pts: { width: 54, textAlign: 'right', fontFamily: fonts.display, fontSize: 14, color: colors.neon },
  field: {
    minHeight: 42,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 15,
    paddingHorizontal: spacing.md,
  },
  status: { minHeight: 42, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt },
  statusBad: { borderColor: colors.orange, backgroundColor: colors.orangeDim },
  statusText: { fontSize: 12, fontFamily: fonts.bold, textTransform: 'uppercase', color: colors.textMuted },
  tools: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: spacing.xl, paddingRight: spacing.sm },
  tool: { fontSize: 16, color: colors.textMuted },
  dim: { opacity: 0.3 },
});
