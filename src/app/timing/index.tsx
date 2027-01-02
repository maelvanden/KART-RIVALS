import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon, icons } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useMyProfile } from '@/features/profile/api';
import {
  PROVIDER_LABELS,
  summarize,
  useDisconnectTiming,
  useImportedSessions,
  useTimingConnections,
  useTimingTracks,
  type TimingConnection,
} from '@/features/timing/api';
import { ConnectionCard } from '@/features/timing/components/connection-card';
import { searchTimingTracks } from '@/features/timing/search';
import { colors, spacing } from '@/theme';

export default function TimingSyncScreen() {
  const tracks = useTimingTracks();
  const connections = useTimingConnections();
  const sessions = useImportedSessions();
  const disconnect = useDisconnectTiming();
  const homeTrackId = useMyProfile().data?.home_track_id ?? null;
  const [query, setQuery] = useState('');

  if (tracks.isLoading || connections.isLoading || sessions.isLoading) return <Screen safeTop={false}><Loading /></Screen>;
  const error = tracks.error ?? connections.error ?? sessions.error;
  if (error) return <Screen safeTop={false}><ErrorState error={error} /></Screen>;

  const linkedTrackIds = new Set((connections.data ?? []).map((c) => c.track_id));
  const available = (tracks.data ?? []).filter((t) => !linkedTrackIds.has(t.id));
  const shown = searchTimingTracks(available, query, homeTrackId);

  const openConnect = (trackId: string) => router.push({ pathname: '/timing/connect', params: { trackId } });

  function askDisconnect(c: TimingConnection) {
    const name = c.track?.name ?? 'ce circuit';
    const run = (deleteData: boolean) => disconnect.mutate({ connectionId: c.id, deleteData });
    if (Platform.OS === 'web') {
      if (window.confirm(`Déconnecter ${name} ?`)) run(window.confirm('Supprimer aussi les chronos importés ? (OK = supprimer, Annuler = les garder)'));
      return;
    }
    Alert.alert(`Déconnecter ${name} ?`, 'La synchronisation s’arrête. Que fait-on des chronos déjà importés ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Les garder', onPress: () => run(false) },
      { text: 'Tout supprimer', style: 'destructive', onPress: () => run(true) },
    ]);
  }

  return (
    <Screen safeTop={false}>
      <Card style={styles.intro}>
        <View style={styles.introHead}>
          <Icon name={icons.timer} size={22} color={colors.neon} />
          <Text variant="heading">Tes chronos, sans les saisir</Text>
        </View>
        <Text variant="caption">
          Relie ton compte client d’un circuit : tu te connectes sur la page officielle du circuit, Kart Rivals n’a jamais
          accès à ton mot de passe et ne lit que tes propres résultats. À chaque nouvelle sortie, appuie sur « Actualiser ».
        </Text>
      </Card>

      <Card style={styles.intro}>
        <Text variant="heading">Tu reçois tes chronos par mail ?</Text>
        <Text variant="caption">Importe la capture : chaque tour avec ses secteurs, et l’analyse de ta séance.</Text>
        <Button title="Mes chronos par mail" variant="secondary" onPress={() => router.push('/chronos')} />
      </Card>

      {(connections.data ?? []).length > 0 ? (
        <View style={styles.section}>
          <Text variant="label">Tes circuits reliés</Text>
          {(connections.data ?? []).map((c) => (
            <ConnectionCard
              key={c.id}
              connection={c}
              summary={summarize(sessions.data ?? [], c.id)}
              busy={disconnect.isPending}
              onRefresh={() => openConnect(c.track_id)}
              onSeeSessions={() => router.push({ pathname: '/timing/sessions', params: { connectionId: c.id } })}
              onDisconnect={() => askDisconnect(c)}
            />
          ))}
        </View>
      ) : null}

      <View style={styles.section}>
        <Text variant="label">Circuits compatibles</Text>
        {available.length > 0 ? (
          <Input
            label="Chercher un circuit"
            value={query}
            onChangeText={setQuery}
            placeholder="Nom, ville ou code postal"
            autoCorrect={false}
            returnKeyType="search"
          />
        ) : null}
        {available.length === 0 ? (
          <Card>
            <Text variant="caption">
              {(tracks.data ?? []).length === 0
                ? 'Aucun circuit compatible pour le moment.'
                : 'Tous les circuits compatibles sont déjà reliés.'}
            </Text>
          </Card>
        ) : shown.length === 0 ? (
          <Card>
            <Text variant="caption">Aucun circuit compatible ne correspond à ta recherche.</Text>
          </Card>
        ) : (
          shown.map((t) => (
            <Card key={t.id} style={styles.trackRow}>
              <View style={styles.trackText}>
                <Text variant="heading" numberOfLines={1}>{t.name}</Text>
                <Text variant="caption">
                  {PROVIDER_LABELS[t.timing_provider]}
                  {t.city ? ` · ${t.city}` : ''}
                  {t.id === homeTrackId ? ' · Favori' : ''}
                </Text>
              </View>
              <Button title="Relier" size="md" onPress={() => openConnect(t.id)} />
            </Card>
          ))
        )}
        <Text variant="caption">
          Ton circuit n’est pas dans la liste ? Il n’est pas encore compatible : ses chronos se saisissent avec le ticket
          (Time Attack). D’autres systèmes de chronométrage seront ajoutés plus tard.
        </Text>
      </View>

      {disconnect.error ? <Text style={styles.error}>Déconnexion impossible : {disconnect.error.message}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { gap: spacing.sm },
  introHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  section: { gap: spacing.md },
  trackRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  trackText: { flex: 1, gap: spacing.xs },
  error: { color: colors.danger },
});
