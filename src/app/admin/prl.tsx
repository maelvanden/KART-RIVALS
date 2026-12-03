import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { EmptyState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAdminRoles } from '@/features/admin/api';
import {
  useCreatePrlSeason,
  useDeletePrlNews,
  usePrlConfig,
  usePrlNews,
  usePrlRounds,
  usePrlSeason,
  usePublishPrlNews,
  useSavePrlConfig,
} from '@/features/prl/api';
import { usePrlTeams, useCreatePrlTeam, useDeletePrlTeam, useUpdatePrlTeam, type PrlTeam } from '@/features/prl/results';
import { DEFAULT_POINTS_SCALE, parsePointsScale } from '@/features/prl/results-utils';
import { TEAM_COLORS } from '@/features/social/colors';
import { Select } from '@/components/ui/select';
import { ImageField } from '@/features/prl/components/image-field';
import { roundSummary } from '@/features/prl/formats';
import { SectionTitle } from '@/features/social/components/section-title';
import { confirmAction } from '@/lib/confirm';
import { colors, spacing } from '@/theme';

/** Gestion de la Pace Racing League : textes et Discord, saison, calendrier et résultats, écuries, actus (admins appli). */
export default function AdminPrlScreen() {
  const isAppAdmin = !!useAdminRoles().data?.is_app_admin;
  const config = usePrlConfig();
  const season = usePrlSeason();
  const rounds = usePrlRounds(season.data?.id);
  const news = usePrlNews();

  if (!isAppAdmin) {
    return (
      <Screen safeTop={false}>
        <EmptyState title="Réservé aux admins appli" />
      </Screen>
    );
  }
  if (config.isPending || season.isPending) {
    return (
      <Screen safeTop={false}>
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen safeTop={false}>
      <ConfigForm initial={config.data} />
      <SeasonForm current={season.data ? `${season.data.name}${season.data.game ? ` · ${season.data.game}` : ''}` : null} />
      <RoundsForm seasonId={season.data?.id} rounds={rounds.data} />
      <TeamsForm seasonId={season.data?.id} />
      <NewsForm items={news.data} />
    </Screen>
  );
}

function Feedback({ error, done }: { error: Error | null; done: boolean }) {
  if (error) return <Text style={{ color: colors.danger }}>{error.message}</Text>;
  return done ? <Text style={{ color: colors.neon }}>✓ Enregistré</Text> : null;
}

function ConfigForm({ initial }: { initial: ReturnType<typeof usePrlConfig>['data'] }) {
  const save = useSavePrlConfig();
  // Le formulaire n'est monté qu'une fois la fiche chargée : les valeurs de départ suffisent.
  const [tagline, setTagline] = useState(initial?.tagline ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [rules, setRules] = useState(initial?.rules ?? '');
  const [invite, setInvite] = useState(initial?.discord_invite_url ?? '');
  const [scale, setScale] = useState((initial?.points_scale ?? DEFAULT_POINTS_SCALE).join(' '));
  const parsedScale = parsePointsScale(scale);
  // undefined = image inchangée ; null = retirée ; texte = nouvelle image choisie (URI locale).
  const [logo, setLogo] = useState<string | null | undefined>(undefined);
  const [banner, setBanner] = useState<string | null | undefined>(undefined);
  return (
    <Card style={styles.card}>
      <SectionTitle title="Présentation et Discord" />
      <ImageField kind="banner" label="Bannière" uri={banner === undefined ? (initial?.banner_url ?? null) : banner} onChange={setBanner} />
      <ImageField kind="logo" label="Logo" uri={logo === undefined ? (initial?.logo_url ?? null) : logo} onChange={setLogo} />
      <Input label="Accroche" value={tagline} onChangeText={setTagline} maxLength={140} />
      <Input label="Lien d’invitation Discord (https://…)" value={invite} onChangeText={setInvite} autoCapitalize="none" keyboardType="url" />
      <Input label="À propos" value={description} onChangeText={setDescription} multiline maxLength={1500} style={styles.multi} />
      <Input label="Règlement" value={rules} onChangeText={setRules} multiline maxLength={6000} style={[styles.multi, { minHeight: 140 }]} />
      <Input label="Barème des points (1er, 2e, 3e… séparés par des espaces)" value={scale} onChangeText={setScale} keyboardType="numbers-and-punctuation" />
      {!parsedScale ? <Text style={{ color: colors.danger }}>Barème invalide : des nombres entiers positifs séparés par des espaces.</Text> : null}
      <Feedback error={save.error} done={save.isSuccess} />
      <Button
        title="Enregistrer"
        disabled={!parsedScale}
        loading={save.isPending}
        onPress={() => save.mutate(
            { tagline, description, rules, discord_invite_url: invite, points_scale: parsedScale!, logoUri: logo, bannerUri: banner },
            { onSuccess: () => { setLogo(undefined); setBanner(undefined); } },
          )}
      />
    </Card>
  );
}

function SeasonForm({ current }: { current: string | null }) {
  const create = useCreatePrlSeason();
  const [name, setName] = useState('');
  const [game, setGame] = useState('');
  return (
    <Card style={styles.card}>
      <SectionTitle title="Saison" detail={current ?? 'aucune'} />
      <Text variant="caption">Une nouvelle saison devient la saison active : calendrier et classement repartent de zéro.</Text>
      <Input label="Nom (ex. Saison 2)" value={name} onChangeText={setName} maxLength={60} />
      <Input label="Jeu / simulateur" value={game} onChangeText={setGame} maxLength={60} />
      <Feedback error={create.error} done={create.isSuccess} />
      <Button
        title="Démarrer une nouvelle saison"
        variant="secondary"
        disabled={name.trim().length < 2}
        loading={create.isPending}
        onPress={() =>
          confirmAction('Nouvelle saison ?', 'Elle remplacera la saison active à l’écran des pilotes.', 'Démarrer', () =>
            create.mutate({ name, game }, { onSuccess: () => { setName(''); setGame(''); } }),
          )
        }
      />
    </Card>
  );
}

function RoundsForm({ seasonId, rounds }: { seasonId?: string; rounds?: ReturnType<typeof usePrlRounds>['data'] }) {
  return (
    <Card style={styles.card}>
      <SectionTitle title="Calendrier" detail={`${rounds?.length ?? 0} manche${(rounds?.length ?? 0) > 1 ? 's' : ''}`} />
      {rounds?.map((r) => {
        const { setup, format } = roundSummary(r);
        return (
          <View key={r.id} style={styles.line}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={1}>
                M{r.round_no} · {r.title}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {new Date(r.starts_at).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                {setup ? ` · ${setup}` : ''}
              </Text>
              {format ? (
                <Text variant="caption" numberOfLines={1}>
                  {format}
                </Text>
              ) : null}
            </View>
            <View style={{ gap: spacing.sm }}>
              <Button title="Résultats" onPress={() => router.push({ pathname: '/admin/prl-results', params: { id: r.id } })} />
              <Button title="Modifier" variant="secondary" onPress={() => router.push({ pathname: '/admin/prl-round', params: { id: r.id } })} />
            </View>
          </View>
        );
      })}
      <Button
        title="Ajouter une manche"
        disabled={!seasonId}
        onPress={() => router.push('/admin/prl-round')}
      />
      {!seasonId ? <Text variant="caption">Crée d’abord une saison.</Text> : null}
    </Card>
  );
}

function TeamsForm({ seasonId }: { seasonId?: string }) {
  const teams = usePrlTeams(seasonId);
  const create = useCreatePrlTeam(seasonId);
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(TEAM_COLORS[0].value);
  return (
    <Card style={styles.card}>
      <SectionTitle title="Écuries" detail={`${teams.data?.length ?? 0}`} />
      <Text variant="caption">Les écuries se créent aussi toutes seules à l’import des résultats. Ici, change leur nom ou leur couleur.</Text>
      {teams.data?.map((t) => <TeamRow key={t.id} team={t} />)}
      <Input label="Nouvelle écurie" value={name} onChangeText={setName} maxLength={40} />
      <Select label="Couleur" options={TEAM_COLORS.map((c) => ({ value: c.value as string, label: c.label }))} value={color} onChange={setColor} />
      <Feedback error={create.error} done={create.isSuccess} />
      <Button
        title="Ajouter l’écurie"
        variant="secondary"
        disabled={!seasonId || name.trim().length < 2}
        loading={create.isPending}
        onPress={() => create.mutate({ name, color }, { onSuccess: () => setName('') })}
      />
    </Card>
  );
}

function TeamRow({ team }: { team: PrlTeam }) {
  const update = useUpdatePrlTeam();
  const remove = useDeletePrlTeam();
  const [name, setName] = useState(team.name);
  const dirty = name.trim() !== team.name && name.trim().length >= 2;
  const colorOptions = TEAM_COLORS.some((c) => c.value === team.color)
    ? TEAM_COLORS.map((c) => ({ value: c.value as string, label: c.label }))
    : [...TEAM_COLORS.map((c) => ({ value: c.value as string, label: c.label })), { value: team.color, label: team.color }];
  return (
    <View style={styles.teamRow}>
      <View style={[styles.dot, { backgroundColor: team.color }]} />
      <View style={{ flex: 1, gap: spacing.sm }}>
        <Input label="Nom" value={name} onChangeText={setName} maxLength={40} />
        <Select label="Couleur" options={colorOptions} value={team.color} onChange={(c) => update.mutate({ id: team.id, name: team.name, color: c })} />
        {update.error || remove.error ? <Text style={{ color: colors.danger }}>{(update.error ?? remove.error)!.message}</Text> : null}
        <View style={styles.line}>
          {dirty ? <Button title="Renommer" variant="secondary" loading={update.isPending} onPress={() => update.mutate({ id: team.id, name, color: team.color })} /> : null}
          <Button
            title="Supprimer"
            variant="ghost"
            onPress={() =>
              confirmAction('Supprimer l’écurie ?', `${team.name} : ses résultats restent mais n’ont plus d’écurie.`, 'Supprimer', () => remove.mutate(team.id))
            }
          />
        </View>
      </View>
    </View>
  );
}

function NewsForm({ items }: { items?: ReturnType<typeof usePrlNews>['data'] }) {
  const publish = usePublishPrlNews();
  const remove = useDeletePrlNews();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [link, setLink] = useState('');
  const [pinned, setPinned] = useState(false);
  return (
    <Card style={styles.card}>
      <SectionTitle title="Actus" detail={`${items?.length ?? 0}`} />
      {items?.map((n) => (
        <View key={n.id} style={styles.line}>
          <Text style={{ flex: 1 }} numberOfLines={1}>
            {n.pinned ? '📌 ' : ''}
            {n.title}
          </Text>
          <Button title="Suppr." variant="ghost" onPress={() => confirmAction('Supprimer l’actu ?', n.title, 'Supprimer', () => remove.mutate(n.id))} />
        </View>
      ))}
      <Input label="Titre" value={title} onChangeText={setTitle} maxLength={100} />
      <Input label="Message" value={body} onChangeText={setBody} multiline maxLength={1500} style={styles.multi} />
      <Input label="Lien (https://…, facultatif)" value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" />
      <View style={styles.line}>
        <Text style={{ flex: 1 }}>Épingler en haut</Text>
        <Switch value={pinned} onValueChange={setPinned} trackColor={{ true: colors.neon }} />
      </View>
      <Feedback error={publish.error ?? remove.error} done={publish.isSuccess} />
      <Button
        title="Publier"
        disabled={title.trim().length < 3 || body.trim().length < 3}
        loading={publish.isPending}
        onPress={() =>
          publish.mutate(
            { title, body, link_url: link, pinned },
            { onSuccess: () => { setTitle(''); setBody(''); setLink(''); setPinned(false); } },
          )
        }
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  multi: { minHeight: 90, paddingTop: spacing.md, textAlignVertical: 'top' },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grid: { flexDirection: 'row', gap: spacing.md },
  cell: { flex: 1 },
  teamRow: { flexDirection: 'row', gap: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  dot: { width: 12, height: 12, borderRadius: 6, marginTop: 6 },
});
