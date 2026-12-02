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
  useDeletePrlRound,
  useDeletePrlStanding,
  usePrlConfig,
  usePrlNews,
  usePrlRounds,
  usePrlSeason,
  usePrlStandings,
  usePublishPrlNews,
  useSavePrlConfig,
  useSavePrlRound,
  useSavePrlStanding,
} from '@/features/prl/api';
import { ImageField } from '@/features/prl/components/image-field';
import { SectionTitle } from '@/features/social/components/section-title';
import { confirmAction } from '@/lib/confirm';
import { colors, spacing } from '@/theme';

/** Parse « 2026-12-20 21:00 » (heure locale) ; null si le format est faux. */
function parseWhen(text: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
  return Number.isNaN(d.getTime()) ? null : d;
}
const int = (s: string) => Math.max(0, Number.parseInt(s, 10) || 0);

/** Gestion de la Pace Racing League : textes et Discord, saison, calendrier, classement, actus (admins appli). */
export default function AdminPrlScreen() {
  const isAppAdmin = !!useAdminRoles().data?.is_app_admin;
  const config = usePrlConfig();
  const season = usePrlSeason();
  const rounds = usePrlRounds(season.data?.id);
  const standings = usePrlStandings(season.data?.id);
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
      <StandingsForm seasonId={season.data?.id} rows={standings.data} />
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
      <Feedback error={save.error} done={save.isSuccess} />
      <Button
        title="Enregistrer"
        loading={save.isPending}
        onPress={() => save.mutate(
            { tagline, description, rules, discord_invite_url: invite, logoUri: logo, bannerUri: banner },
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
  const save = useSavePrlRound(seasonId);
  const remove = useDeletePrlRound();
  const [no, setNo] = useState('');
  const [title, setTitle] = useState('');
  const [circuit, setCircuit] = useState('');
  const [carClass, setCarClass] = useState('');
  const [format, setFormat] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const date = parseWhen(startsAt);
  const valid = !!seasonId && int(no) > 0 && title.trim().length >= 2 && !!date;
  return (
    <Card style={styles.card}>
      <SectionTitle title="Calendrier" detail={`${rounds?.length ?? 0} manche${(rounds?.length ?? 0) > 1 ? 's' : ''}`} />
      {rounds?.map((r) => (
        <View key={r.id} style={styles.line}>
          <Text style={{ flex: 1 }} numberOfLines={2}>
            M{r.round_no} · {r.title} · {new Date(r.starts_at).toLocaleDateString('fr-FR')}
          </Text>
          <Button
            title="Suppr."
            variant="ghost"
            onPress={() => confirmAction('Supprimer la manche ?', `${r.title} et ses inscriptions seront supprimées.`, 'Supprimer', () => remove.mutate(r.id))}
          />
        </View>
      ))}
      <Input label="N° de manche" value={no} onChangeText={setNo} keyboardType="number-pad" maxLength={2} />
      <Input label="Titre" value={title} onChangeText={setTitle} maxLength={80} />
      <Input label="Circuit (virtuel)" value={circuit} onChangeText={setCircuit} maxLength={80} />
      <Input label="Classe / voiture" value={carClass} onChangeText={setCarClass} maxLength={60} />
      <Input label="Format (qualifs, durée…)" value={format} onChangeText={setFormat} maxLength={200} />
      <Input label="Date et heure (AAAA-MM-JJ HH:MM)" value={startsAt} onChangeText={setStartsAt} autoCapitalize="none" placeholder="2026-12-20 21:00" />
      <Feedback error={save.error ?? remove.error} done={save.isSuccess} />
      <Button
        title="Ajouter la manche"
        disabled={!valid}
        loading={save.isPending}
        onPress={() =>
          save.mutate(
            { round_no: int(no), title, circuit, car_class: carClass, format, starts_at: date!.toISOString() },
            { onSuccess: () => { setNo(''); setTitle(''); setCircuit(''); setCarClass(''); setFormat(''); setStartsAt(''); } },
          )
        }
      />
    </Card>
  );
}

function StandingsForm({ seasonId, rows }: { seasonId?: string; rows?: ReturnType<typeof usePrlStandings>['data'] }) {
  const save = useSavePrlStanding(seasonId);
  const remove = useDeletePrlStanding();
  const [name, setName] = useState('');
  const [points, setPoints] = useState('');
  const [wins, setWins] = useState('');
  const [podiums, setPodiums] = useState('');
  const [played, setPlayed] = useState('');
  return (
    <Card style={styles.card}>
      <SectionTitle title="Classement" detail={`${rows?.length ?? 0} pilote${(rows?.length ?? 0) > 1 ? 's' : ''}`} />
      <Text variant="caption">Saisis un nom déjà présent pour mettre à jour sa ligne.</Text>
      {rows?.map((s) => (
        <View key={s.id} style={styles.line}>
          <Text style={{ flex: 1 }} numberOfLines={1}>
            {s.driver_name} · {s.points} pts
          </Text>
          <Button
            title="Modifier"
            variant="ghost"
            onPress={() => {
              setName(s.driver_name);
              setPoints(String(s.points));
              setWins(String(s.wins));
              setPodiums(String(s.podiums));
              setPlayed(String(s.rounds_played));
            }}
          />
          <Button title="Suppr." variant="ghost" onPress={() => confirmAction('Retirer du classement ?', s.driver_name, 'Retirer', () => remove.mutate(s.id))} />
        </View>
      ))}
      <Input label="Pilote" value={name} onChangeText={setName} maxLength={40} />
      <View style={styles.grid}>
        <View style={styles.cell}><Input label="Points" value={points} onChangeText={setPoints} keyboardType="number-pad" /></View>
        <View style={styles.cell}><Input label="Victoires" value={wins} onChangeText={setWins} keyboardType="number-pad" /></View>
      </View>
      <View style={styles.grid}>
        <View style={styles.cell}><Input label="Podiums" value={podiums} onChangeText={setPodiums} keyboardType="number-pad" /></View>
        <View style={styles.cell}><Input label="Manches" value={played} onChangeText={setPlayed} keyboardType="number-pad" /></View>
      </View>
      <Feedback error={save.error ?? remove.error} done={save.isSuccess} />
      <Button
        title="Enregistrer la ligne"
        disabled={!seasonId || name.trim().length < 2}
        loading={save.isPending}
        onPress={() =>
          save.mutate(
            { driver_name: name, points: int(points), wins: int(wins), podiums: int(podiums), rounds_played: int(played) },
            { onSuccess: () => { setName(''); setPoints(''); setWins(''); setPodiums(''); setPlayed(''); } },
          )
        }
      />
    </Card>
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
});
