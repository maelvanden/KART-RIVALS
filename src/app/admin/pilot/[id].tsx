import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon, icons } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAdminRoles } from '@/features/admin/api';
import { ActionLine } from '@/features/admin/components/action-line';
import { ReportContext } from '@/features/admin/components/report-context';
import { useLinkedAccounts, type LinkedAccount } from '@/features/admin/linked';
import { useReportedMessages } from '@/features/admin/messages';
import { useAddPilotNote, useAdminPilot, useDeletePilotNote, useModeratePilot, usePilotNotes, useResetPilotProfile, useSetElo, useWarnPilot, type AdminPilotDetail, type ModerationAction, type ResetWhat } from '@/features/admin/panel/pilots';
import { useAdminPilotResults, useCancelResult, useReviewTimeAttack } from '@/features/admin/panel/results';
import { SectionTitle } from '@/features/social/components/section-title';
import { REPORT_REASONS } from '@/features/social/safety';
import { confirmAction } from '@/lib/confirm';
import { formatLapTime, formatMessageTime } from '@/lib/format';
import { colors, radius, rankMeta, spacing } from '@/theme';

const DURATIONS = [
  { value: '1', label: '1 j' },
  { value: '3', label: '3 j' },
  { value: '7', label: '7 j' },
  { value: '30', label: '30 j' },
];

/** Avertissements qui déclenchent la suggestion de suspension. */
const WARNINGS_BEFORE_SANCTION = 3;

type SanctionSuggestion = { kind: 'suspend'; days: number; previous: number } | { kind: 'ban'; previous: number };

/**
 * Escalade après 3 avertissements depuis la dernière sanction : 3 jours la première fois, puis 7, puis 30,
 * puis bannissement. Les avertissements reçus avant une suspension ne comptent plus ensuite.
 */
function sanctionLadder(p: AdminPilotDetail) {
  const suspensions = p.suspensions ?? p.actions.filter((a) => a.action === 'suspend').map((a) => a.created_at);
  const lastSanction = suspensions.reduce((max, at) => (at > max ? at : max), '');
  const pending = (p.warnings ?? []).filter((w) => w.created_at > lastSanction);
  const previous = suspensions.length;
  const suggestion: SanctionSuggestion | null =
    pending.length < WARNINGS_BEFORE_SANCTION || p.banned_at || p.suspended_until || p.is_admin
      ? null
      : previous >= 3
        ? { kind: 'ban', previous }
        : { kind: 'suspend', days: [3, 7, 30][previous], previous };
  return { pending, suggestion };
}

const short = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Fiche admin d'un pilote : activité, signalements reçus, sanctions, badge vérifié, ELO. */
export default function AdminPilotScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const pilot = useAdminPilot(id);
  const p = pilot.data;

  return (
    <Screen safeTop={false} refreshing={pilot.isRefetching} onRefresh={pilot.refetch}>
      <Stack.Screen options={{ title: p ? p.username : 'Pilote' }} />
      {pilot.isPending ? <Loading /> : null}
      {pilot.error ? <ErrorState error={pilot.error} /> : null}
      {p ? <PilotAdmin pilot={p} /> : null}
    </Screen>
  );
}

function PilotAdmin({ pilot: p }: { pilot: AdminPilotDetail }) {
  // Un modérateur consulte la fiche, avertit et tient les notes ; sanctions, badge, ELO et points restent aux admins appli.
  const isAppAdmin = !!useAdminRoles().data?.is_app_admin;
  const moderate = useModeratePilot();
  const setElo = useSetElo();
  const [days, setDays] = useState('7');
  const [reason, setReason] = useState('');
  const [elo, setEloInput] = useState(String(p.elo));
  const [eloReason, setEloReason] = useState('');

  const ladder = sanctionLadder(p);
  const suggestedReason = `${ladder.pending.length} avertissements sans changement de comportement.`;

  const act = (action: ModerationAction, title: string, message: string, label: string, extra?: { days?: number }) =>
    confirmAction(title, message, label, () =>
      moderate.mutate({ pilotId: p.id, action, reason, ...extra }, { onSuccess: () => setReason('') }),
    );

  return (
    <>
      <Card style={styles.header}>
        <View style={styles.headerRow}>
          <Avatar username={p.username} url={p.avatar_url} size={56} borderColor={rankMeta[p.rank].color} />
          <View style={styles.flex}>
            <Text variant="heading">{p.username}</Text>
            <Text variant="caption">
              {rankMeta[p.rank].label} · {p.elo} ELO{p.kart_number ? ` · n°${p.kart_number}` : ''}
            </Text>
            <Text variant="caption">Inscrit le {day(p.created_at)}</Text>
            <Text variant="caption">
              {p.last_activity ? `Dernière activité ${formatMessageTime(p.last_activity)}` : 'Aucune activité'}
              {p.home_track ? ` · ${p.home_track}` : ''}
            </Text>
          </View>
        </View>
        {p.banned_at ? (
          <Status color={colors.danger} title={`Banni depuis le ${day(p.banned_at)}`} reason={p.moderation_reason} />
        ) : p.suspended_until ? (
          <Status color={colors.orange} title={`Suspendu jusqu’au ${day(p.suspended_until)}`} reason={p.moderation_reason} />
        ) : null}
        {p.is_admin ? <Text style={styles.adminNote}>Admin appli : retire son rôle avant toute sanction.</Text> : null}
        <Button title="Voir sa licence" variant="ghost" onPress={() => router.push({ pathname: '/pilot/[id]', params: { id: p.id } })} />
        {isAppAdmin ? (
          <Button
            title="Points et garage"
            variant="secondary"
            icon={<Icon name={icons.coin} size={18} color={colors.text} />}
            onPress={() => router.push({ pathname: '/admin/pilot/wallet', params: { id: p.id } })}
          />
        ) : null}
      </Card>

      <Notes pilotId={p.id} />

      <View style={styles.grid}>
        <Stat label="Défis" value={`${p.matches}`} sub={`${p.wins} victoires`} />
        <Stat label="Courses" value={`${p.races}`} />
        <Stat label="Time Attack" value={`${p.validated_sessions}`} sub="validés" />
        <Stat label="Publications" value={`${p.posts}`} />
        <Stat label="Messages" value={`${p.messages}`} />
        <Stat label="Signalements" value={`${p.reports.length}`} alert={p.reports.some((r) => r.status === 'open')} />
      </View>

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

      <Warnings pilot={p} pending={ladder.pending.length} />

      <ProfileReset pilot={p} canEdit={isAppAdmin || !p.is_admin} />

      {isAppAdmin ? (
        <>
      <LinkedAccounts pilotId={p.id} />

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

      <RecentResults pilot={p} />
        </>
      ) : null}

      <ReportedMessages pilotId={p.id} />

      <SectionTitle title="Signalements reçus" detail={`${p.reports.length}`} />
      {p.reports.length === 0 ? <Text variant="caption">Aucun signalement.</Text> : null}
      {p.reports.map((r) => (
        <Card key={r.id} style={[styles.card, r.status === 'open' && styles.open]}>
          <Text style={styles.bold}>{REPORT_REASONS.find((x) => x.value === r.reason)?.label ?? r.reason}</Text>
          {r.details ? <Text variant="caption">« {r.details} »</Text> : null}
          <Text variant="caption">
            {r.reporter ?? 'pilote supprimé'} · {formatMessageTime(r.created_at)} ·{' '}
            {r.status === 'open' ? 'à traiter' : r.status === 'reviewed' ? 'traité' : 'rejeté'}
          </Text>
        </Card>
      ))}
      {p.reports.some((r) => r.status === 'open') ? (
        <Button title="Ouvrir les signalements" variant="ghost" onPress={() => router.push('/admin/reports')} />
      ) : null}

      {p.actions.length > 0 ? (
        <>
          <SectionTitle title="Historique admin" />
          <Card style={styles.card}>
            {p.actions.map((a) => (
              <ActionLine key={`${a.action}-${a.created_at}`} action={a} />
            ))}
          </Card>
        </>
      ) : null}
    </>
  );
}

/** Derniers résultats validés : un défi ou une course frauduleux s'annule (ELO rendu), un Time Attack se refuse. */
function RecentResults({ pilot: p }: { pilot: AdminPilotDetail }) {
  const results = useAdminPilotResults(p.id);
  const cancel = useCancelResult();
  const review = useReviewTimeAttack();
  const error = cancel.error ?? review.error;

  return (
    <>
      <SectionTitle title="Résultats récents" detail={results.data ? `${results.data.length}` : undefined} />
      {results.isPending ? <Loading /> : null}
      {results.data?.length === 0 ? <Text variant="caption">Aucun résultat validé.</Text> : null}
      {error ? <Text style={styles.error}>{error.message}</Text> : null}
      {results.data?.map((r) => (
        <Card key={`${r.kind}-${r.id}`} style={styles.resultRow}>
          <View style={styles.flex}>
            <Text style={styles.bold} numberOfLines={1}>{r.label}</Text>
            <Text variant="caption" numberOfLines={1}>
              {r.track} · {formatMessageTime(r.date)}
            </Text>
          </View>
          {r.kind === 'time_attack' ? (
            <Text style={styles.resultValue}>{r.lap_ms ? formatLapTime(r.lap_ms) : ''}</Text>
          ) : (
            <Text style={[styles.resultValue, { color: (r.delta ?? 0) >= 0 ? colors.neon : colors.danger }]}>
              {(r.delta ?? 0) >= 0 ? '+' : ''}
              {r.delta}
            </Text>
          )}
          <Button
            title={r.kind === 'time_attack' ? 'Refuser' : 'Annuler'}
            variant="quiet"
            disabled={cancel.isPending || review.isPending}
            onPress={() =>
              r.kind === 'time_attack'
                ? confirmAction(
                    'Refuser ce Time Attack ?',
                    'Le chrono sort des records et du badge vérifié, ses points sont repris.',
                    'Refuser',
                    () => review.mutate({ id: r.id, valid: false, reason: 'Refusé depuis la fiche pilote' }),
                  )
                : confirmAction(
                    r.kind === 'match' ? 'Annuler ce défi ?' : 'Annuler cette course ?',
                    'L’ELO gagné ou perdu est rendu à tous les pilotes concernés, les victoires et les points sont repris.',
                    'Annuler le résultat',
                    () => cancel.mutate({ kind: r.kind as 'match' | 'race', id: r.id, note: 'Annulé depuis la fiche pilote' }),
                  )
            }
          />
        </Card>
      ))}
    </>
  );
}

/**
 * Autres comptes qui ont servi sur le même téléphone, pour repérer un pilote banni qui revient. Un indice à vérifier,
 * pas une preuve : un téléphone partagé ou prêté lie aussi des comptes. Réservé aux admins appli.
 */
function LinkedAccounts({ pilotId }: { pilotId: string }) {
  const linked = useLinkedAccounts(pilotId, true);
  const data = linked.data;
  if (linked.isPending) return null;
  const banned = (data?.accounts ?? []).filter((a) => !!a.banned_at);
  return (
    <>
      <SectionTitle title="Comptes liés" detail={`${data?.accounts.length ?? 0}`} accent={banned.length > 0 ? colors.danger : undefined} />
      {linked.error ? <Text style={styles.error}>{linked.error.message}</Text> : null}
      {data && data.accounts.length === 0 ? (
        <Text variant="caption">
          {data.devices === 0
            ? 'Aucun appareil enregistré pour l’instant : il l’est à l’ouverture de la version à jour de l’appli.'
            : `Aucun autre compte sur ${data.devices > 1 ? 'ses appareils' : 'son appareil'}.`}
        </Text>
      ) : null}
      {banned.length > 0 ? (
        <Card style={[styles.card, styles.linkedWarn]}>
          <Text style={styles.linkedWarnTitle}>Même appareil qu’un compte banni</Text>
          <Text variant="caption">
            Un indice, pas une preuve : un téléphone prêté ou partagé en famille lie aussi des comptes. Vérifie les dates et
            les signalements avant de décider.
          </Text>
        </Card>
      ) : null}
      {data?.accounts.map((a) => <LinkedRow key={a.id} account={a} />)}
    </>
  );
}

function LinkedRow({ account: a }: { account: LinkedAccount }) {
  const status = a.banned_at
    ? { label: 'Banni', color: colors.danger }
    : a.suspended_until
      ? { label: 'Suspendu', color: colors.orange }
      : a.is_admin
        ? { label: 'Admin', color: colors.neon }
        : null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/admin/pilot/[id]', params: { id: a.id } })}
      style={({ pressed }) => [styles.linkedRow, pressed && { opacity: 0.8 }]}>
      <Avatar username={a.username} url={a.avatar_url} size={40} borderColor={rankMeta[a.rank].color} />
      <View style={styles.flex}>
        <Text style={styles.bold} numberOfLines={1}>{a.username}</Text>
        <Text variant="caption">
          {a.shared_devices} appareil{a.shared_devices > 1 ? 's' : ''} en commun · vu {a.first_seen === a.last_seen ? 'le' : 'du'} {short(a.first_seen)}
          {a.first_seen === a.last_seen ? '' : ` au ${short(a.last_seen)}`}
        </Text>
        <Text variant="caption">
          Inscrit le {short(a.created_at)}
          {a.banned_at ? ` · banni le ${short(a.banned_at)}` : ''}
        </Text>
      </View>
      {status ? <Text style={[styles.statusChip, { color: status.color, borderColor: status.color }]}>{status.label}</Text> : null}
    </Pressable>
  );
}

/**
 * Pseudo et photo inappropriés : réinitialisation en un geste, motif obligatoire envoyé au pilote. Ouvert aux
 * modérateurs, sauf sur le profil d'un admin appli.
 */
function ProfileReset({ pilot: p, canEdit }: { pilot: AdminPilotDetail; canEdit: boolean }) {
  const reset = useResetPilotProfile();
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  // Si la photo a bien été retirée du profil mais pas effacée du stockage, on laisse réessayer.
  const [retryFiles, setRetryFiles] = useState(false);
  const ready = reason.trim().length >= 3;
  const sent = ready ? `Motif envoyé au pilote : « ${reason.trim()} »` : '';

  function run(what: ResetWhat) {
    setNotice(null);
    reset.mutate(
      { pilotId: p.id, what, reason },
      {
        onSuccess: (r) => {
          setReason('');
          setRetryFiles(!r.files_ok);
          setNotice(
            [
              r.username ? `Pseudo remplacé par ${r.username} ✓` : null,
              r.avatar_removed ? (r.files_ok ? 'Photo retirée ✓' : 'Photo retirée du profil, mais le fichier n’a pas pu être effacé : réessaie.') : null,
            ]
              .filter(Boolean)
              .join(' · '),
          );
        },
      },
    );
  }

  return (
    <>
      <SectionTitle title="Pseudo et photo" />
      <Card style={styles.card}>
        <View style={styles.headerRow}>
          <Avatar username={p.username} url={p.avatar_url} size={48} borderColor={rankMeta[p.rank].color} />
          <View style={styles.flex}>
            <Text style={styles.bold}>{p.username}</Text>
            <Text variant="caption">{p.avatar_url ? 'Photo de profil définie' : 'Pas de photo de profil'}</Text>
          </View>
        </View>
        {canEdit ? (
          <>
            <Input
              label="Motif"
              value={reason}
              onChangeText={(v) => (setReason(v), setNotice(null))}
              placeholder="Pseudo injurieux, photo choquante…"
              maxLength={200}
            />
            <Text variant="caption">
              Le pseudo devient « Pilote » suivi de 6 chiffres, la photo est supprimée. Le pilote reçoit le motif et peut
              en choisir de nouveaux. Noté au journal.
            </Text>
            {reset.error ? <Text style={styles.error}>{reset.error.message}</Text> : null}
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            <View style={styles.row}>
              <Button
                title="Réinitialiser le pseudo"
                variant="secondary"
                style={styles.flex}
                disabled={!ready || reset.isPending}
                onPress={() =>
                  confirmAction(`Réinitialiser le pseudo de ${p.username} ?`, `Il devient « Pilote » suivi de 6 chiffres. ${sent}`, 'Réinitialiser', () => run('username'))
                }
              />
              <Button
                title={retryFiles && !p.avatar_url ? 'Effacer le fichier' : 'Retirer la photo'}
                variant="secondary"
                style={styles.flex}
                disabled={!ready || reset.isPending || (!p.avatar_url && !retryFiles)}
                onPress={() =>
                  confirmAction(`Retirer la photo de ${p.username} ?`, `La photo est supprimée définitivement. ${sent}`, 'Retirer', () => run('avatar'))
                }
              />
            </View>
          </>
        ) : (
          <Text variant="caption">Le profil d’un admin appli ne peut être modifié que par un admin appli.</Text>
        )}
      </Card>
    </>
  );
}

/** Messages Radio signalés contre ce pilote, avec le fil de la conversation à la demande. */
function ReportedMessages({ pilotId }: { pilotId: string }) {
  const messages = useReportedMessages(pilotId, true);
  const list = messages.data ?? [];
  if (messages.isPending || (list.length === 0 && !messages.error)) return null;
  return (
    <>
      <SectionTitle title="Messages signalés" detail={`${list.length}`} accent={list.some((m) => m.status === 'open') ? colors.orange : undefined} />
      {messages.error ? <Text style={styles.error}>{messages.error.message}</Text> : null}
      {list.map((m) => (
        <Card key={m.report_id} style={[styles.card, m.status === 'open' && styles.open]}>
          <Text style={styles.bold}>{REPORT_REASONS.find((x) => x.value === m.reason)?.label ?? m.reason}</Text>
          <View style={styles.reportedQuote}>
            <Text style={m.hidden ? styles.hiddenText : undefined}>{m.text ?? 'Message sans texte'}</Text>
          </View>
          {m.details ? <Text variant="caption">« {m.details} »</Text> : null}
          <Text variant="caption">
            Envoyé {formatMessageTime(m.sent_at)} · signalé par {m.reporter ?? 'pilote supprimé'} ·{' '}
            {m.status === 'open' ? 'à traiter' : m.status === 'reviewed' ? 'traité' : 'rejeté'}
            {m.hidden ? ' · masqué' : ''}
          </Text>
          <ReportContext reportId={m.report_id} />
        </Card>
      ))}
    </>
  );
}

const PRESETS = [
  {
    label: 'Insultes',
    text: 'Les insultes et le harcèlement sont interdits sur Kart Rivals (Radio, Actu, commentaires). Reste respectueux envers les autres pilotes.',
  },
  {
    label: 'Spam / pub',
    text: 'Les publicités et les messages répétés ne sont pas autorisés. Merci de garder l’Actu et la Radio pour le karting.',
  },
  {
    label: 'Triche',
    text: 'Un de tes résultats a été signalé comme suspect. Déclare uniquement des résultats réels : la triche entraîne une suspension.',
  },
  {
    label: 'Contenu',
    text: 'Un de tes contenus a été jugé inapproprié et a été masqué. Merci de respecter les règles de la communauté.',
  },
  {
    label: 'Pseudo / photo',
    text: 'Ton pseudo ou ta photo de profil ne respecte pas les règles de la communauté. Merci de les modifier depuis ton profil.',
  },
  {
    label: 'Sécurité',
    text: 'Un comportement dangereux ou antisportif a été signalé en piste. Respecte les consignes du circuit et la sécurité des autres pilotes.',
  },
];

/** Avertissement officiel avant sanction : le pilote le lit en plein écran à l'ouverture de l'appli. */
function Warnings({ pilot: p, pending }: { pilot: AdminPilotDetail; pending: number }) {
  const warn = useWarnPilot();
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState<number | null>(null);
  const list = p.warnings ?? [];

  return (
    <>
      <SectionTitle title="Avertissements" detail={`${list.length}`} accent={list.length > 0 ? colors.orange : undefined} />
      <Card style={styles.card}>
        <Text variant="caption">
          Un message officiel numéroté ({list.length === 0 ? '1er' : `${list.length + 1}e`} avertissement), affiché en plein
          écran à sa prochaine ouverture de l’appli. Il doit confirmer l’avoir lu.
        </Text>
        {!p.banned_at ? (
          <Text variant="caption" style={pending > 0 ? { color: colors.orange } : undefined}>
            {pending}/{WARNINGS_BEFORE_SANCTION} depuis la dernière sanction · une suspension est suggérée au{' '}
            {WARNINGS_BEFORE_SANCTION}e.
          </Text>
        ) : null}
        <View style={styles.presets}>
          {PRESETS.map((x) => (
            <Pressable key={x.label} accessibilityRole="button" onPress={() => (setMessage(x.text), setSent(null))} style={styles.preset}>
              <Text style={styles.presetText}>{x.label}</Text>
            </Pressable>
          ))}
        </View>
        <Input
          label={`Message (${message.length}/500)`}
          value={message}
          onChangeText={(v) => (setMessage(v), setSent(null))}
          multiline
          maxLength={500}
          style={styles.multiline}
          placeholder="Explique ce qui ne va pas et ce qu’on attend de lui…"
        />
        {warn.error ? <Text style={styles.error}>{warn.error.message}</Text> : null}
        {sent ? <Text style={styles.sent}>Avertissement n°{sent} envoyé ✓</Text> : null}
        <Button
          title="Envoyer l’avertissement"
          variant="secondary"
          disabled={p.is_admin}
          loading={warn.isPending}
          onPress={() =>
            confirmAction(
              `Avertir ${p.username} ?`,
              pending + 1 >= WARNINGS_BEFORE_SANCTION
                ? `Il verra ce message en plein écran. C’est son ${pending + 1}e avertissement : une suspension te sera suggérée.`
                : 'Il verra ce message en plein écran à l’ouverture de l’appli.',
              'Envoyer',
              () =>
              warn.mutate(
                { pilotId: p.id, message },
                {
                  onSuccess: (n) => {
                    setSent(n);
                    setMessage('');
                  },
                },
              ),
            )
          }
        />
        {list.map((w, i) => (
          <View key={w.id} style={styles.warning}>
            <Text style={styles.bold}>Avertissement n°{list.length - i}</Text>
            <Text variant="caption">« {w.message} »</Text>
            <Text variant="caption">
              {w.admin ?? 'admin'} · {formatMessageTime(w.created_at)} ·{' '}
              {w.acknowledged_at ? `lu ${formatMessageTime(w.acknowledged_at)}` : 'pas encore lu'}
            </Text>
          </View>
        ))}
      </Card>
    </>
  );
}

/** Notes internes : contexte partagé entre admins, jamais montré au pilote. */
function Notes({ pilotId }: { pilotId: string }) {
  const notes = usePilotNotes(pilotId);
  const add = useAddPilotNote();
  const remove = useDeletePilotNote();
  const [body, setBody] = useState('');
  const list = notes.data ?? [];

  return (
    <>
      <SectionTitle title="Notes internes" detail={list.length ? `${list.length}` : 'admins seulement'} />
      <Card style={[styles.card, styles.notes]}>
        {list.map((n) => (
          <View key={n.id} style={styles.note}>
            <Text>{n.body}</Text>
            <View style={styles.noteMeta}>
              <Text variant="caption" style={styles.flex}>
                {n.author ?? 'admin'} · {formatMessageTime(n.created_at)}
              </Text>
              {n.mine ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Supprimer la note"
                  hitSlop={8}
                  onPress={() => confirmAction('Supprimer cette note ?', n.body, 'Supprimer', () => remove.mutate({ pilotId, id: n.id }))}>
                  <Text style={styles.noteDelete}>Supprimer</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ))}
        <Input
          label={list.length ? 'Ajouter une note' : 'Première note'}
          value={body}
          onChangeText={setBody}
          maxLength={500}
          multiline
          placeholder="Déjà prévenu oralement, ami du gérant de SpeedPark…"
        />
        {add.error ? <Text style={styles.error}>{add.error.message}</Text> : null}
        {remove.error ? <Text style={styles.error}>{remove.error.message}</Text> : null}
        <Button
          title="Enregistrer la note"
          variant="secondary"
          disabled={body.trim().length < 2}
          loading={add.isPending}
          onPress={() => add.mutate({ pilotId, body }, { onSuccess: () => setBody('') })}
        />
        <Text variant="caption">Visible uniquement des admins appli, jamais du pilote.</Text>
      </Card>
    </>
  );
}

function Status({ color, title, reason }: { color: string; title: string; reason: string | null }) {
  return (
    <View style={[styles.status, { borderLeftColor: color }]}>
      <Text style={[styles.bold, { color }]}>{title}</Text>
      {reason ? <Text variant="caption">Motif : {reason}</Text> : null}
    </View>
  );
}

function Stat({ label, value, sub, alert }: { label: string; value: string; sub?: string; alert?: boolean }) {
  return (
    <View style={[styles.stat, alert && styles.statAlert]}>
      <Text style={styles.statValue}>{value}</Text>
      <Text variant="label" numberOfLines={1}>{label}</Text>
      {sub ? <Text variant="caption">{sub}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.md },
  headerRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: spacing.md },
  eloInput: { width: 110 },
  notes: { borderLeftWidth: 3, borderLeftColor: colors.borderStrong },
  note: { gap: 2, paddingBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  noteMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  noteDelete: { fontSize: 12, fontWeight: '800', color: colors.danger },
  suggestion: { borderWidth: 1, borderColor: colors.danger },
  kicker: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, textTransform: 'uppercase' },
  status: { gap: 2, padding: spacing.md, borderLeftWidth: 3, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  adminNote: { color: colors.neon, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stat: {
    width: '48%',
    flexGrow: 1,
    gap: 2,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  statAlert: { borderLeftWidth: 3, borderLeftColor: colors.danger },
  statValue: { fontSize: 22, fontWeight: '900' },
  card: { gap: spacing.sm },
  open: { borderLeftWidth: 3, borderLeftColor: colors.danger },
  bold: { fontWeight: '800' },
  error: { color: colors.danger },
  notice: { color: colors.neon, fontWeight: '700' },
  linkedWarn: { borderLeftWidth: 3, borderLeftColor: colors.danger },
  linkedWarnTitle: { fontWeight: '800', color: colors.danger },
  linkedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  statusChip: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 2 },
  reportedQuote: { padding: spacing.md, borderRadius: radius.md, borderLeftWidth: 3, borderLeftColor: colors.danger, backgroundColor: colors.surfaceAlt },
  hiddenText: { color: colors.textMuted, fontStyle: 'italic' },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  resultValue: { fontWeight: '900' },
  sent: { color: colors.neon, fontWeight: '700' },
  multiline: { minHeight: 100, paddingTop: 14, textAlignVertical: 'top' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  preset: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  presetText: { fontSize: 12, fontWeight: '800', color: colors.text },
  warning: { gap: 2, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
