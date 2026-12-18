import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAdminRoles } from '@/features/admin/api';
import {
  adminTimingError,
  useAdminTimingConnections,
  useAdminTimingProviders,
  useAdminTimingTracks,
  useSetTimingProvider,
  useSetTrackTiming,
  useSuspendTimingConnection,
  useTransferTimingConnection,
  type AdminTimingConnection,
  type AdminTimingTrack,
} from '@/features/timing/admin';
import { PROVIDER_LABELS } from '@/features/timing/api';
import { useTimingReviewQueue } from '@/features/timing/review';
import { useSearchPilots } from '@/features/nearby/api';
import { confirmAction } from '@/lib/confirm';
import { formatMessageTime } from '@/lib/format';
import { colors, spacing } from '@/theme';

const providerLabel = (p: string) => (PROVIDER_LABELS as Record<string, string>)[p] ?? p;
const STATUS_LABEL = { active: 'Relié', error: 'Erreur', suspended: 'Suspendu', disconnected: 'Coupé' } as const;

/** Synchronisation des chronos : fournisseurs, circuits, comptes reliés, échecs et temps à valider. */
export default function AdminTimingSyncScreen() {
  const roles = useAdminRoles();
  const allowed = !!roles.data?.is_app_admin;
  const providers = useAdminTimingProviders(allowed);
  const connections = useAdminTimingConnections(allowed);
  const review = useTimingReviewQueue(allowed);
  const setProvider = useSetTimingProvider();
  const [query, setQuery] = useState('');
  const tracks = useAdminTimingTracks(query, allowed);

  if (roles.isSuccess && !allowed) return <Screen safeTop={false}><EmptyState title="Accès réservé" /></Screen>;

  const failures = (connections.data ?? []).filter((c) => c.status === 'error');
  const mutationError = setProvider.error;

  return (
    <Screen
      safeTop={false}
      refreshing={connections.isRefetching}
      onRefresh={() => {
        void connections.refetch();
        void providers.refetch();
        void tracks.refetch();
      }}>
      <Text variant="caption">
        Les chronos sont lus par l’app du pilote, depuis la page officielle du circuit : aucune collecte automatique côté
        serveur. Les interrupteurs ci-dessous coupent liaison et import pour tout le monde.
      </Text>
      {mutationError ? <Text style={styles.error}>{adminTimingError(mutationError)}</Text> : null}

      <Text variant="label">Fournisseurs</Text>
      {providers.isPending ? <Loading /> : null}
      {providers.error ? <ErrorState error={providers.error} /> : null}
      {providers.data?.map((p) => (
        <Card key={p.provider} style={styles.row}>
          <View style={styles.grow}>
            <Text variant="heading">{providerLabel(p.provider)}</Text>
            <Text variant="caption">{p.enabled ? 'Activé : les pilotes peuvent relier leurs circuits.' : 'Coupé : plus de liaison ni d’import.'}</Text>
          </View>
          <Switch
            value={p.enabled}
            disabled={setProvider.isPending}
            onValueChange={(enabled) =>
              enabled
                ? setProvider.mutate({ provider: p.provider, enabled })
                : confirmAction('Couper ce fournisseur ?', 'Plus aucun pilote ne pourra relier ni actualiser ses chronos.', 'Couper', () =>
                    setProvider.mutate({ provider: p.provider, enabled }))
            }
            trackColor={{ true: colors.neon, false: colors.surfaceAlt }}
            thumbColor={colors.text}
            accessibilityLabel={`Fournisseur ${providerLabel(p.provider)}`}
          />
        </Card>
      ))}

      <Text variant="label">Temps à valider</Text>
      <Card style={styles.row}>
        <View style={styles.grow}>
          <Text variant="heading">{review.data?.length ?? 0} temps en attente</Text>
          <Text variant="caption">Top 5 du circuit, temps signalés, temps refusés d’office.</Text>
        </View>
        <Button title="Ouvrir" size="md" onPress={() => router.push('/admin/timing')} />
      </Card>

      <Text variant="label">Échecs de synchronisation</Text>
      {failures.length === 0 ? (
        <Card><Text variant="caption">Aucun échec en cours.</Text></Card>
      ) : (
        failures.map((c) => <ConnectionCard key={c.id} item={c} />)
      )}

      <Text variant="label">Circuits</Text>
      <Input label="Chercher un circuit à relier" value={query} onChangeText={setQuery} placeholder="Nom du circuit" autoCapitalize="none" />
      {tracks.isPending ? <Loading /> : null}
      {tracks.error ? <ErrorState error={tracks.error} /> : null}
      {tracks.data?.length === 0 ? <EmptyState title="Aucun circuit" message="Aucun circuit n’est encore relié à un fournisseur." /> : null}
      {tracks.data?.map((t) => <TrackCard key={`${t.id}-${t.timing_external_id}-${t.timing_sync_enabled}`} track={t} providers={(providers.data ?? []).map((p) => p.provider)} />)}

      <Text variant="label">Comptes reliés</Text>
      {connections.isPending ? <Loading /> : null}
      {connections.error ? <ErrorState error={connections.error} /> : null}
      {connections.data?.length === 0 ? <EmptyState title="Aucun compte relié" message="Personne n’a encore relié de circuit." /> : null}
      {connections.data?.map((c) => <ConnectionCard key={c.id} item={c} />)}
    </Screen>
  );
}

function TrackCard({ track: t, providers }: { track: AdminTimingTrack; providers: string[] }) {
  const set = useSetTrackTiming();
  const [externalId, setExternalId] = useState(t.timing_external_id ?? '');
  const provider = t.timing_provider ?? providers[0] ?? null;
  const dirty = externalId.trim() !== (t.timing_external_id ?? '');

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text variant="heading" numberOfLines={1}>{t.name}</Text>
          <Text variant="caption" numberOfLines={1}>
            {t.city ?? ''}{t.timing_provider ? ` · ${providerLabel(t.timing_provider)}` : ' · non relié à un fournisseur'}
          </Text>
        </View>
        {t.timing_provider ? (
          <Switch
            value={t.timing_sync_enabled}
            disabled={set.isPending}
            onValueChange={(syncEnabled) =>
              set.mutate({ trackId: t.id, provider: t.timing_provider, externalId: t.timing_external_id, syncEnabled })
            }
            trackColor={{ true: colors.neon, false: colors.surfaceAlt }}
            thumbColor={colors.text}
            accessibilityLabel={`Synchronisation de ${t.name}`}
          />
        ) : null}
      </View>
      <Input label="Identifiant du centre chez le fournisseur" value={externalId} onChangeText={setExternalId} keyboardType="default" autoCapitalize="none" />
      <Text variant="caption">{t.connections} compte{t.connections > 1 ? 's' : ''} relié{t.connections > 1 ? 's' : ''} · {t.sessions} session{t.sessions > 1 ? 's' : ''} importée{t.sessions > 1 ? 's' : ''}</Text>
      {set.error ? <Text style={styles.error}>{adminTimingError(set.error)}</Text> : null}
      <View style={styles.actions}>
        <View style={styles.grow}>
          <Button
            title={t.timing_provider ? 'Enregistrer' : 'Relier au fournisseur'}
            loading={set.isPending}
            disabled={!provider || externalId.trim() === '' || (!!t.timing_provider && !dirty)}
            onPress={() => set.mutate({ trackId: t.id, provider, externalId: externalId.trim(), syncEnabled: t.timing_sync_enabled })}
          />
        </View>
        {t.timing_provider ? (
          <Button
            title="Dissocier"
            variant="quiet"
            disabled={set.isPending}
            onPress={() =>
              confirmAction('Dissocier ce circuit ?', 'Il ne sera plus proposé pour la synchronisation.', 'Dissocier', () =>
                set.mutate({ trackId: t.id, provider: null, externalId: null, syncEnabled: false }))
            }
          />
        ) : null}
      </View>
    </Card>
  );
}

function ConnectionCard({ item: c }: { item: AdminTimingConnection }) {
  const suspend = useSuspendTimingConnection();
  const transfer = useTransferTimingConnection();
  const [transferring, setTransferring] = useState(false);
  const [search, setSearch] = useState('');
  const pilots = useSearchPilots(transferring ? search : '');
  const suspended = c.status === 'suspended';
  const error = suspend.error ?? transfer.error;

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Text variant="heading" numberOfLines={1}>{c.username}</Text>
          <Text variant="caption" numberOfLines={1}>{c.track_name} · {providerLabel(c.provider)} · membre {c.external_member_id}</Text>
        </View>
        <Text style={[styles.status, (c.status === 'error' || suspended) && { color: colors.danger }]}>{STATUS_LABEL[c.status]}</Text>
      </View>
      <Text variant="caption">
        {c.sessions} session{c.sessions > 1 ? 's' : ''} importée{c.sessions > 1 ? 's' : ''}
        {c.pending > 0 ? ` · ${c.pending} en attente` : ''}
        {c.last_synced_at ? ` · dernière synchro ${formatMessageTime(c.last_synced_at)}` : ' · jamais synchronisé'}
      </Text>
      {c.last_error ? <Text style={styles.error}>{c.last_error}</Text> : null}
      {error ? <Text style={styles.error}>{adminTimingError(error)}</Text> : null}
      <View style={styles.actions}>
        <View style={styles.grow}>
          <Button
            title={suspended ? 'Rétablir' : 'Suspendre'}
            variant={suspended ? 'primary' : 'secondary'}
            loading={suspend.isPending}
            onPress={() =>
              suspended
                ? suspend.mutate({ id: c.id, suspend: false })
                : confirmAction('Suspendre cette liaison ?', `Les temps de ${c.username} sur ${c.track_name} sortent des records et plus aucun import n’est possible.`, 'Suspendre', () =>
                    suspend.mutate({ id: c.id, suspend: true }))
            }
          />
        </View>
        <Button title={transferring ? 'Annuler' : 'Transférer'} variant="quiet" onPress={() => setTransferring((v) => !v)} />
      </View>
      {transferring ? (
        <View style={styles.card}>
          <Input label="Nouveau compte Kart Rivals (pseudo)" value={search} onChangeText={setSearch} autoCapitalize="none" />
          {pilots.data?.map((p) => (
            <Button
              key={p.id}
              title={p.username}
              variant="secondary"
              loading={transfer.isPending}
              onPress={() =>
                confirmAction('Transférer cette liaison ?', `Le compte ${c.external_member_id} et ses ${c.sessions} sessions passeront de ${c.username} à ${p.username}.`, 'Transférer', () =>
                  transfer.mutate({ id: c.id, toPilot: p.id }, { onSuccess: () => setTransferring(false) }))
              }
            />
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  status: { color: colors.neon, fontWeight: '800', fontSize: 11, letterSpacing: 1.2, textTransform: 'uppercase' },
  error: { color: colors.danger },
});
