import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon, icons } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useCanManageTrack } from '@/features/admin/api';
import { useAuth } from '@/features/auth/auth-provider';
import {
  bountyState,
  prizeClaimable,
  useBountyQualifiers,
  useClaimBountyPrize,
  useSetPrizeHanded,
  useTrackBounty,
  type BountyQualifier,
  type TrackBounty,
} from '@/features/bounties/api';
import { bountyWhen, prizesText } from '@/features/bounties/components/bounty-card';
import { formatLapTime } from '@/lib/format';
import { colors, fonts, radius, rankMeta, spacing } from '@/theme';

const shortDate = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Un défi sponsorisé : temps à battre, lot, pilotes qui ont réussi, retrait du lot. */
export default function BountyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const bounty = useTrackBounty(id);
  const qualifiers = useBountyQualifiers(id);
  const b = bounty.data;
  const canManage = useCanManageTrack(b?.track_id);

  return (
    <Screen
      safeTop={false}
      refreshing={bounty.isRefetching || qualifiers.isRefetching}
      onRefresh={() => {
        bounty.refetch();
        qualifiers.refetch();
      }}>
      <Stack.Screen options={{ title: 'Défi karting' }} />
      {bounty.isPending ? <Loading /> : null}
      {bounty.error ? <ErrorState error={bounty.error} /> : null}
      {bounty.data === null ? (
        <EmptyState title="Défi introuvable" message="Il a peut-être été retiré par le karting, ou il est terminé depuis plus de 30 jours." />
      ) : null}
      {b ? (
        <>
          <Hero bounty={b} />
          <MyStatus bounty={b} />
          <Qualifiers bounty={b} list={qualifiers.data} loading={qualifiers.isPending} canManage={canManage} />
          {canManage ? (
            <Card style={styles.block}>
              <Text variant="label">Gestion</Text>
              <Text style={styles.stats}>
                {b.qualifiers} pilote{b.qualifiers > 1 ? 's ont' : ' a'} battu le temps · {b.winners} lot{b.winners > 1 ? 's' : ''} gagné
                {b.winners > 1 ? 's' : ''}
              </Text>
              {bountyState(b) !== 'ended' ? (
                <Button
                  title="Modifier"
                  variant="secondary"
                  icon={<Icon name={icons.edit} size={18} color={colors.text} />}
                  onPress={() => router.push({ pathname: '/admin/bounty', params: { trackId: b.track_id, id: b.id } })}
                />
              ) : null}
            </Card>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function Hero({ bounty: b }: { bounty: TrackBounty }) {
  const state = bountyState(b);
  return (
    <Card style={styles.hero}>
      <Text variant="label" style={{ color: colors.orange }}>
        {state === 'upcoming' ? 'Défi à venir' : state === 'ended' ? 'Défi terminé' : 'Défi en cours'}
      </Text>
      <Text variant="title" style={styles.title}>
        {b.title}
      </Text>
      <View style={styles.targetBox}>
        <Text variant="caption">Temps à battre</Text>
        <Text style={styles.target}>{formatLapTime(b.target_ms)}</Text>
      </View>
      <View style={styles.line}>
        <Icon name={icons.gift} size={16} color={colors.neon} />
        <Text style={styles.prize}>{b.prize}</Text>
      </View>
      <Text variant="caption">{prizesText(b)}</Text>
      <View style={styles.line}>
        <Icon name={icons.clock} size={16} color={colors.textMuted} />
        <Text style={styles.when}>{bountyWhen(b)}</Text>
      </View>
      <View style={styles.line}>
        <Icon name={icons.pin} size={16} color={colors.textMuted} />
        <Text style={styles.link} onPress={() => router.push({ pathname: '/track/[id]', params: { id: b.track_id } })}>
          {b.track_name} · {b.track_city}
        </Text>
      </View>
      {b.description ? <Text style={styles.description}>{b.description}</Text> : null}
      <Button
        title="Partager le défi"
        variant="quiet"
        icon={<Icon name={icons.share} size={16} color={colors.textMuted} />}
        onPress={() =>
          Share.share({
            message: `Défi chez ${b.track_name} : passe sous les ${formatLapTime(b.target_ms)} s et gagne ${b.prize}. Chrono certifié sur Kart Rivals !`,
          })
        }
      />
    </Card>
  );
}

/** Ce que le pilote peut faire : rouler, voir son écart, récupérer son lot. */
function MyStatus({ bounty: b }: { bounty: TrackBounty }) {
  const claim = useClaimBountyPrize();
  const [code, setCode] = useState<string | null | undefined>(undefined);
  const state = bountyState(b);
  const claimable = prizeClaimable(b);

  if (b.i_won) {
    const revealed = code !== undefined;
    return (
      <Card style={[styles.block, styles.won]}>
        <Text variant="label" style={{ color: colors.neon }}>
          Défi réussi · {b.my_position}
          {b.my_position === 1 ? 'er' : 'e'}
        </Text>
        <Text variant="heading">Tu as gagné : {b.prize}</Text>
        {revealed ? (
          code ? (
            <>
              <Text variant="caption">Ton code de retrait, à donner à l’accueil de {b.track_name} :</Text>
              <Text selectable style={styles.code}>
                {code}
              </Text>
            </>
          ) : (
            <Text>
              Montre cet écran à l’accueil de {b.track_name} : ton pseudo et ton chrono certifié
              {b.my_best_ms ? ` (${formatLapTime(b.my_best_ms)})` : ''} suffisent.
            </Text>
          )
        ) : claimable ? (
          <Button
            title={b.has_code ? 'Afficher mon code de retrait' : 'Récupérer mon lot'}
            size="lg"
            icon={<Icon name={icons.gift} size={20} color={colors.onNeon} />}
            loading={claim.isPending}
            onPress={() => claim.mutate(b.id, { onSuccess: setCode })}
          />
        ) : (
          <Text variant="caption">Le retrait du lot était possible jusqu’à 30 jours après la fin du défi.</Text>
        )}
        {claim.error ? <Text style={styles.error}>{claim.error.message}</Text> : null}
        {b.i_claimed && !revealed && claimable ? <Text variant="caption">Tu as déjà affiché ton code : appuie à nouveau pour le revoir.</Text> : null}
      </Card>
    );
  }

  if (b.my_position) {
    return (
      <Card style={styles.block}>
        <Text variant="label">Défi réussi · {b.my_position}e</Text>
        <Text>Tu as battu le temps, mais tous les lots étaient déjà partis. Bravo quand même !</Text>
      </Card>
    );
  }

  return (
    <Card style={styles.block}>
      <Text variant="label">Comment participer</Text>
      <Step n={1} text={`Lance un Time Attack sur ${b.track_name} pendant le défi (« Je pars rouler » avant ta session).`} />
      <Step n={2} text="Prends ton ticket de chronométrage en photo depuis l’appli : ton meilleur tour est certifié." />
      <Step n={3} text={`Sous les ${formatLapTime(b.target_ms)} s, tu as réussi le défi : les premiers à y arriver gagnent le lot.`} />
      {b.my_best_ms ? (
        <Text style={styles.gap}>
          Ton meilleur tour pendant le défi : {formatLapTime(b.my_best_ms)} · encore {((b.my_best_ms - b.target_ms) / 1000).toFixed(3).replace('.', ',')} s à gagner
        </Text>
      ) : null}
      {state === 'running' ? (
        <Button
          title="Je pars rouler"
          size="lg"
          icon={<Icon name={icons.timer} size={20} color={colors.onNeon} />}
          onPress={() => router.push({ pathname: '/time-attack', params: { trackId: b.track_id } })}
        />
      ) : null}
    </Card>
  );
}

function Step({ n, text }: { n: number; text: string }) {
  return (
    <View style={styles.step}>
      <Text style={styles.stepN}>{n}</Text>
      <Text style={styles.stepText}>{text}</Text>
    </View>
  );
}

function Qualifiers({
  bounty: b,
  list,
  loading,
  canManage,
}: {
  bounty: TrackBounty;
  list: BountyQualifier[] | undefined;
  loading: boolean;
  canManage: boolean;
}) {
  const handed = useSetPrizeHanded();
  const { userId } = useAuth();
  return (
    <View style={styles.block}>
      <Text variant="label">Pilotes qui ont battu le temps</Text>
      {loading ? <Loading /> : null}
      {list?.length === 0 ? (
        <Text variant="caption">Personne pour l’instant. Le premier à passer sous {formatLapTime(b.target_ms)} s ouvre le bal !</Text>
      ) : null}
      {list?.map((q) => (
        <View key={q.pilot_id} style={[styles.row, q.pilot_id === userId && styles.me]}>
          <Text style={[styles.pos, q.is_winner && { color: colors.neon }]}>{q.position}</Text>
          <Avatar username={q.username} url={q.avatar_url} size={36} borderColor={rankMeta[q.rank].color} />
          <View style={styles.flex}>
            <Text
              style={styles.name}
              numberOfLines={1}
              onPress={() => router.push({ pathname: '/pilot/[id]', params: { id: q.pilot_id } })}>
              {q.username}
            </Text>
            <Text variant="caption">
              {shortDate.format(new Date(q.qualified_at))}
              {q.is_winner ? ' · lot gagné' : ''}
              {canManage && q.is_winner ? (q.handed_at ? ' · remis' : q.claimed_at ? ' · code affiché' : '') : ''}
            </Text>
          </View>
          <Text style={styles.lap}>{formatLapTime(q.lap_ms)}</Text>
          {canManage && q.is_winner ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={q.handed_at ? `Annuler la remise du lot à ${q.username}` : `Noter le lot remis à ${q.username}`}
              disabled={handed.isPending}
              onPress={() => handed.mutate({ id: b.id, pilotId: q.pilot_id, handed: !q.handed_at })}
              style={({ pressed }) => [styles.handed, !!q.handed_at && styles.handedOn, pressed && styles.pressed]}>
              <Icon name={q.handed_at ? icons.check : icons.gift} size={16} color={q.handed_at ? colors.onNeon : colors.text} />
            </Pressable>
          ) : null}
        </View>
      ))}
      {canManage && list?.some((q) => q.is_winner) ? (
        <Text variant="caption">Touche 🎁 quand tu as remis son lot à un gagnant.</Text>
      ) : null}
      {handed.error ? <Text style={styles.error}>{handed.error.message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { gap: spacing.sm, borderLeftWidth: 3, borderLeftColor: colors.orange },
  title: { fontSize: 24 },
  targetBox: {
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.orange,
  },
  target: { fontFamily: fonts.display, fontSize: 44, lineHeight: 52, color: colors.orange, letterSpacing: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  prize: { flex: 1, fontSize: 17, fontWeight: '900', color: colors.neon },
  when: { fontWeight: '700' },
  link: { color: colors.neon, fontWeight: '700' },
  description: { color: colors.textMuted, lineHeight: 21 },
  block: { gap: spacing.sm },
  won: { borderWidth: 1, borderColor: colors.neon },
  code: {
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 42,
    letterSpacing: 4,
    textAlign: 'center',
    color: colors.neon,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  step: { flexDirection: 'row', gap: spacing.sm },
  stepN: { width: 20, fontWeight: '900', color: colors.orange },
  stepText: { flex: 1, color: colors.textMuted, lineHeight: 20 },
  gap: { fontWeight: '800', color: colors.orange },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  me: { borderWidth: 1, borderColor: colors.neon },
  pos: { width: 22, textAlign: 'center', fontWeight: '900', color: colors.textMuted },
  flex: { flex: 1 },
  name: { fontWeight: '800' },
  lap: { fontFamily: fonts.display, fontSize: 16, color: colors.text },
  stats: { fontWeight: '800', color: colors.orange },
  handed: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handedOn: { backgroundColor: colors.neon, borderColor: colors.neon },
  pressed: { opacity: 0.7 },
  error: { color: colors.danger },
});
