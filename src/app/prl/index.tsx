import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chips } from '@/components/ui/chips';
import { Segmented } from '@/components/ui/segmented';
import { Screen } from '@/components/ui/screen';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAdminRoles } from '@/features/admin/api';
import {
  hasStarted,
  useMyPrlRegistrations,
  usePrlConfig,
  usePrlNews,
  usePrlRounds,
  usePrlSeason,
  useToggleRegistration,
  type PrlNews,
  type PrlRound,
} from '@/features/prl/api';
import { usePrlChat } from '@/features/prl/chat';
import { usePrlDriverStandings, usePrlTeamStandings, type PrlDriverRow, type PrlTeamRow } from '@/features/prl/results';
import { roundSummary } from '@/features/prl/formats';
import { PrlHero } from '@/features/prl/components/prl-hero';
import { DiscordLinkCard } from '@/features/profile/components/discord-link-card';
import { useMyProfile } from '@/features/profile/api';
import { router } from 'expo-router';
import { colors, fonts, radius, spacing } from '@/theme';

type Tab = 'home' | 'calendar' | 'standings' | 'news' | 'chat';

const when = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

/** Espace Pace Racing League : présentation et Discord, calendrier des manches, classement, actus. */
export default function PrlScreen() {
  const config = usePrlConfig();
  const season = usePrlSeason();
  const rounds = usePrlRounds(season.data?.id);
  const standings = usePrlDriverStandings(season.data?.id);
  const teamStandings = usePrlTeamStandings(season.data?.id);
  const news = usePrlNews();
  const mine = useMyPrlRegistrations();
  const profile = useMyProfile();
  const isAdmin = !!useAdminRoles().data?.is_app_admin;
  const [tab, setTab] = useState<Tab>('home');

  const refetch = () => {
    void config.refetch();
    void season.refetch();
    void rounds.refetch();
    void standings.refetch();
    void teamStandings.refetch();
    void news.refetch();
  };
  const loading = config.isPending || season.isPending;
  const error = config.error ?? season.error;

  return (
    <Screen safeTop={false} refreshing={config.isRefetching || season.isRefetching} onRefresh={refetch}>
      <PrlHero bannerUrl={config.data?.banner_url ?? null} logoUrl={config.data?.logo_url ?? null}>
        <Text variant="label" style={{ color: colors.orange }}>
          LIGUE SIM RACING
        </Text>
        <Text variant="title" numberOfLines={1} adjustsFontSizeToFit>
          Pace Racing League
        </Text>
        {config.data?.tagline ? (
          <Text variant="caption" numberOfLines={2}>
            {config.data.tagline}
          </Text>
        ) : null}
        {season.data ? (
          <Text variant="caption">
            {season.data.name}
            {season.data.game ? ` · ${season.data.game}` : ''}
          </Text>
        ) : null}
      </PrlHero>

      <Chips
        options={[
          { value: 'home', label: 'Ligue' },
          { value: 'calendar', label: 'Calendrier' },
          { value: 'standings', label: 'Classement' },
          { value: 'news', label: 'Actus' },
          { value: 'chat', label: 'Discussion' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {loading ? <Loading /> : null}
      {error ? <ErrorState error={error} /> : null}

      {tab === 'home' && !loading ? (
        <>
          <DiscordCard url={config.data?.discord_invite_url ?? null} />
          <Card style={styles.card}>
            <Text variant="heading">Discussion de la ligue</Text>
            <Text variant="caption">Un salon dans l’app pour parler avec les autres pilotes de la PRL, en direct.</Text>
            <Button title="Ouvrir la discussion" variant="secondary" onPress={() => router.push('/prl/chat')} />
          </Card>
          {profile.data ? <DiscordLinkCard profileId={profile.data.id} /> : null}
          {config.data?.description ? (
            <Card style={styles.card}>
              <Text variant="heading">À propos</Text>
              <Text>{config.data.description}</Text>
            </Card>
          ) : null}
          {config.data?.rules ? (
            <Card style={styles.card}>
              <Text variant="heading">Règlement</Text>
              <Text>{config.data.rules}</Text>
            </Card>
          ) : null}
          {isAdmin ? <Button title="Gérer la ligue" variant="secondary" onPress={() => router.push('/admin/prl')} /> : null}
        </>
      ) : null}

      {tab === 'calendar' ? <Calendar rounds={rounds.data} loading={rounds.isPending && !!season.data} mine={mine.data} hasSeason={!!season.data} /> : null}
      {tab === 'standings' ? (
        <Standings
          drivers={standings.data}
          teams={teamStandings.data}
          loading={(standings.isPending || teamStandings.isPending) && !!season.data}
          myId={profile.data?.id}
        />
      ) : null}
      {tab === 'chat' ? <ChatPreview /> : null}
      {tab === 'news' ? <News items={news.data} loading={news.isPending} /> : null}
    </Screen>
  );
}

/** Onglet Discussion : les derniers messages du salon et l'accès à l'écran complet. */
function ChatPreview() {
  const chat = usePrlChat();
  const last = (chat.data ?? []).slice(0, 4);
  return (
    <Card style={styles.card}>
      <Text variant="heading">Discussion de la ligue</Text>
      {chat.isPending ? <Loading /> : null}
      {chat.error ? <ErrorState error={chat.error} /> : null}
      {chat.data && last.length === 0 ? <Text variant="caption">Personne n’a encore parlé. Lance la discussion !</Text> : null}
      {last.map((m) => (
        <View key={m.id} style={{ gap: 2 }}>
          <Text variant="label" style={{ color: colors.neon }}>
            {m.author?.username ?? 'Pilote'}
          </Text>
          <Text numberOfLines={2}>{m.body}</Text>
        </View>
      ))}
      <Button title="Ouvrir la discussion" onPress={() => router.push('/prl/chat')} />
    </Card>
  );
}

function DiscordCard({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  return (
    <Card style={[styles.card, { borderTopWidth: 3, borderColor: colors.orange }]}>
      <Text variant="heading">Rejoins la ligue sur Discord</Text>
      <Text variant="caption">
        Briefings, inscriptions, résultats et ambiance se passent sur le Discord de la ligue. L’app te sert de tableau de bord.
      </Text>
      {url ? (
        <Button
          title="Ouvrir le Discord PRL"
          onPress={() => {
            setFailed(false);
            void Linking.openURL(url).catch(() => setFailed(true));
          }}
        />
      ) : (
        <Text variant="caption">Le lien d’invitation sera bientôt disponible ici.</Text>
      )}
      {failed ? <Text style={{ color: colors.danger }}>Impossible d’ouvrir le lien.</Text> : null}
    </Card>
  );
}

function Calendar({ rounds, loading, mine, hasSeason }: { rounds?: PrlRound[]; loading: boolean; mine?: Set<string>; hasSeason: boolean }) {
  const toggle = useToggleRegistration();
  if (loading) return <Loading />;
  if (!hasSeason || !rounds || rounds.length === 0) {
    return <EmptyState title="Calendrier à venir" message="Les manches de la saison seront publiées ici." />;
  }
  return (
    <View style={styles.list}>
      {toggle.error ? <Text style={{ color: colors.danger }}>{toggle.error.message}</Text> : null}
      {rounds.map((r) => {
        const past = hasStarted(r.starts_at);
        const registered = !!mine?.has(r.id);
        const { setup, format } = roundSummary(r);
        return (
          <Card key={r.id} style={[styles.card, past && { opacity: 0.6 }]}>
            <Text variant="label" style={{ color: colors.neon }}>
              MANCHE {r.round_no}
              {past ? ' · TERMINÉE' : ''}
            </Text>
            <Text variant="heading">{r.title}</Text>
            <Text variant="caption">{when(r.starts_at)}</Text>
            {setup ? <Text>{setup}</Text> : null}
            {format ? <Text variant="caption">{format}</Text> : null}
            <Text variant="caption">
              {r.registered} inscrit{r.registered > 1 ? 's' : ''}
            </Text>
            {!past ? (
              <Button
                title={registered ? 'Se désinscrire' : 'Je participe'}
                variant={registered ? 'secondary' : 'primary'}
                loading={toggle.isPending && toggle.variables?.roundId === r.id}
                onPress={() => toggle.mutate({ roundId: r.id, registered })}
              />
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}

function Standings({ drivers, teams, loading, myId }: { drivers?: PrlDriverRow[]; teams?: PrlTeamRow[]; loading: boolean; myId?: string }) {
  const [view, setView] = useState<'drivers' | 'teams'>('drivers');
  if (loading) return <Loading />;
  if (!drivers || drivers.length === 0) {
    return <EmptyState title="Classement vide" message="Il apparaîtra après la première manche." />;
  }
  return (
    <View style={styles.list}>
      <Segmented
        options={[
          { value: 'drivers', label: 'Pilotes' },
          { value: 'teams', label: 'Écuries' },
        ]}
        value={view}
        onChange={setView}
      />
      {view === 'drivers' ? (
        <Card style={styles.table}>
          <View style={styles.row}>
            <Text variant="label" style={styles.pos}>#</Text>
            <Text variant="label" style={styles.name}>Pilote</Text>
            <Text variant="label" style={styles.num}>V</Text>
            <Text variant="label" style={styles.num}>Pod.</Text>
            <Text variant="label" style={styles.pts}>Pts</Text>
          </View>
          {drivers.map((s, i) => {
            const me = !!myId && s.profile_id === myId;
            return (
              <Pressable
                key={s.driver_name}
                accessibilityRole="button"
                accessibilityLabel={`Fiche de ${s.driver_name}`}
                onPress={() => router.push({ pathname: '/prl/driver', params: { name: s.driver_name } })}
                style={({ pressed }) => [styles.row, me && styles.me, pressed && { opacity: 0.8 }]}>
                <Text style={[styles.pos, i < 3 && { color: colors.neon }]}>{i + 1}</Text>
                <View style={styles.name}>
                  <Text numberOfLines={1}>{s.driver_name}</Text>
                  {s.team_name ? (
                    <View style={styles.teamLine}>
                      <View style={[styles.dot, { backgroundColor: s.team_color ?? colors.textMuted }]} />
                      <Text variant="caption" numberOfLines={1}>
                        {s.team_name}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.num}>{s.wins}</Text>
                <Text style={styles.num}>{s.podiums}</Text>
                <Text style={[styles.pts, { color: colors.neon }]}>{s.points}</Text>
              </Pressable>
            );
          })}
        </Card>
      ) : !teams || teams.length === 0 ? (
        <EmptyState title="Pas encore d’écuries" message="Le classement des écuries apparaît quand les résultats indiquent l’écurie de chaque pilote." />
      ) : (
        <Card style={styles.table}>
          <View style={styles.row}>
            <Text variant="label" style={styles.pos}>#</Text>
            <Text variant="label" style={styles.name}>Écurie</Text>
            <Text variant="label" style={styles.num}>V</Text>
            <Text variant="label" style={styles.num}>Pod.</Text>
            <Text variant="label" style={styles.pts}>Pts</Text>
          </View>
          {teams.map((t, i) => (
            <View key={t.team_id} style={styles.row}>
              <Text style={[styles.pos, i < 3 && { color: colors.neon }]}>{i + 1}</Text>
              <View style={styles.name}>
                <View style={styles.teamLine}>
                  <View style={[styles.dot, { backgroundColor: t.color }]} />
                  <Text numberOfLines={1} style={{ flexShrink: 1 }}>
                    {t.name}
                  </Text>
                </View>
                <Text variant="caption">
                  {t.drivers} pilote{t.drivers > 1 ? 's' : ''}
                </Text>
              </View>
              <Text style={styles.num}>{t.wins}</Text>
              <Text style={styles.num}>{t.podiums}</Text>
              <Text style={[styles.pts, { color: colors.neon }]}>{t.points}</Text>
            </View>
          ))}
        </Card>
      )}
    </View>
  );
}

function News({ items, loading }: { items?: PrlNews[]; loading: boolean }) {
  const [failed, setFailed] = useState(false);
  if (loading) return <Loading />;
  if (!items || items.length === 0) return <EmptyState title="Pas d’actu" message="Les annonces de la ligue apparaîtront ici." />;
  return (
    <View style={styles.list}>
      {items.map((n) => (
        <Card key={n.id} style={styles.card}>
          {n.pinned ? (
            <Text variant="label" style={{ color: colors.orange }}>
              ÉPINGLÉ
            </Text>
          ) : null}
          <Text variant="heading">{n.title}</Text>
          <Text variant="caption">{new Date(n.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</Text>
          <Text>{n.body}</Text>
          {n.link_url ? (
            <Button
              title="Ouvrir le lien"
              variant="secondary"
              onPress={() => {
                setFailed(false);
                void Linking.openURL(n.link_url!).catch(() => setFailed(true));
              }}
            />
          ) : null}
        </Card>
      ))}
      {failed ? <Text style={{ color: colors.danger }}>Impossible d’ouvrir le lien.</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  list: { gap: spacing.md },
  table: { paddingVertical: spacing.sm, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, paddingHorizontal: spacing.xs, borderRadius: radius.sm },
  me: { backgroundColor: colors.selected },
  pos: { width: 28, fontFamily: fonts.display, fontSize: 16 },
  name: { flex: 1, gap: 2 },
  teamLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  num: { width: 40, textAlign: 'center' },
  pts: { width: 48, textAlign: 'right', fontFamily: fonts.display, fontSize: 16 },
});
