import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useTimingConnections, useTimingTracks } from '@/features/timing/api';
import { colors, spacing } from '@/theme';

/**
 * Propose, une seule fois par compte et par appareil, de synchroniser ses chronos. `busy` reste vrai tant que la
 * fenêtre a la priorité : les autres fenêtres du Paddock attendent, deux ne doivent pas se superposer.
 */
export function useTimingInvite(profileId: string | undefined, homeTrackId: string | null, enabled: boolean) {
  const tracks = useTimingTracks();
  const connections = useTimingConnections();
  const [state, setState] = useState<'unknown' | 'pending' | 'seen' | 'closed'>('unknown');
  const [ready, setReady] = useState(false);
  const storageKey = `timing-invite:${profileId}`;

  const loaded = tracks.isSuccess && connections.isSuccess;
  const eligible = loaded && tracks.data.length > 0 && connections.data.length === 0;

  useFocusEffect(useCallback(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (enabled && profileId) {
      void AsyncStorage.getItem(storageKey).then((value) => {
        if (!active) return;
        setState((s) => (s === 'closed' ? s : value ? 'seen' : 'pending'));
        if (!value) timer = setTimeout(() => { if (active) setReady(true); }, 1500);
      }).catch(() => {});
    }
    return () => {
      active = false;
      clearTimeout(timer);
      setReady(false);
    };
  }, [enabled, profileId, storageKey]));

  const close = () => {
    setState('closed');
    void AsyncStorage.setItem(storageKey, '1').catch(() => {});
  };
  const favorite = tracks.data?.find((t) => t.id === homeTrackId);
  const open = () => {
    close();
    if (favorite) router.push({ pathname: '/timing/connect', params: { trackId: favorite.id } });
    else router.push('/timing');
  };

  const sheet = (
    <BottomSheet visible={enabled && ready && eligible && state === 'pending'} onClose={close} title="Tes chronos, sans les saisir">
      <View style={styles.body}>
        <Text>
          {favorite
            ? `${favorite.name} est compatible : relie ton compte du circuit et tes temps arrivent dans Kart Rivals.`
            : 'Relie ton compte d’un circuit compatible et tes temps arrivent dans Kart Rivals.'}
        </Text>
        <Text variant="caption" style={{ color: colors.textMuted }}>
          Tu te connectes sur la page officielle du circuit : Kart Rivals ne voit pas ton mot de passe.
        </Text>
        <Button title="Synchroniser mes chronos" size="lg" onPress={open} />
        <Button title="Plus tard" variant="quiet" onPress={close} />
      </View>
    </BottomSheet>
  );

  // Après fermeture, les autres fenêtres attendent la prochaine ouverture de l'app.
  const done = state === 'seen' || (loaded && !eligible) || tracks.isError || connections.isError;
  return { sheet, busy: !done };
}

const styles = StyleSheet.create({ body: { gap: spacing.md, paddingBottom: spacing.md } });
