import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon, icons } from '@/components/ui/icon';
import { Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { PROVIDER_LABELS, useImportTiming, useTimingTracks, type ImportResult } from '@/features/timing/api';
import { buildApexScan, type ApexScan } from '@/features/timing/providers/apex';
import {
  APEX_PROBE_SCRIPT,
  APEX_SCAN_SCRIPT,
  apexLoginUrl,
  isAllowedApexUrl,
  parseApexMessage,
} from '@/features/timing/providers/apex-webview';
import { colors, radius, spacing } from '@/theme';

/** Les deux méthodes de la WebView utilisées ici. */
type WebViewHandle = { injectJavaScript: (script: string) => void; reload: () => void };

type Phase =
  | { name: 'login' }
  | { name: 'confirm'; memberId: string; pilotName: string }
  | { name: 'scanning'; pages: number }
  | { name: 'saving' }
  | { name: 'done'; result: ImportResult; scan: ApexScan }
  | { name: 'error'; message: string };

const SCAN_ERRORS = {
  table_missing: 'Le tableau de résultats ne s’est pas chargé. Vérifie que tu es bien sur ton profil, puis réessaie.',
  page_timeout: 'Le circuit met trop de temps à répondre. Réessaie dans un moment : tes chronos déjà importés sont conservés.',
  exception: 'La page du circuit n’a pas pu être lue (elle a peut-être changé). Réessaie plus tard.',
} as const;

/**
 * Relier un circuit : le pilote se connecte lui-même sur la page officielle du fournisseur (WebView privée, limitée à
 * son portail), ouvre son profil, confirme, puis l'app lit ses résultats et les envoie à son compte Kart Rivals.
 */
export default function TimingConnectScreen() {
  const { trackId } = useLocalSearchParams<{ trackId: string }>();
  const tracks = useTimingTracks();
  const importTiming = useImportTiming();
  const webRef = useRef<WebViewHandle | null>(null);
  const pagesRef = useRef<string[]>([]);
  const memberRef = useRef('');
  const [phase, setPhase] = useState<Phase>({ name: 'login' });

  const track = tracks.data?.find((t) => t.id === trackId);
  if (tracks.isLoading) return <View style={styles.root}><Loading /></View>;
  if (!track) {
    return (
      <View style={[styles.root, styles.center]}>
        <Text variant="heading">Circuit non compatible</Text>
        <Text variant="caption" style={styles.centerText}>Ce circuit ne fournit pas encore ses chronos à Kart Rivals.</Text>
        <Button title="Retour" variant="secondary" onPress={() => router.back()} />
      </View>
    );
  }

  const provider = PROVIDER_LABELS[track.timing_provider];

  function onMessage(event: WebViewMessageEvent) {
    const msg = parseApexMessage(event.nativeEvent.data);
    if (!msg || !track) return;
    if (msg.type === 'profile') {
      // N'importe quel autre centre Apex ouvert dans la WebView est refusé : on ne lit que le circuit choisi.
      if (msg.centerId !== track.timing_external_id) {
        setPhase({ name: 'error', message: 'Cette page ne correspond pas au circuit choisi.' });
        return;
      }
      setPhase((p) => (p.name === 'login' || p.name === 'confirm' ? { name: 'confirm', memberId: msg.memberId, pilotName: msg.name } : p));
    } else if (msg.type === 'page') {
      pagesRef.current.push(msg.html);
      setPhase((p) => (p.name === 'scanning' ? { name: 'scanning', pages: pagesRef.current.length } : p));
    } else if (msg.type === 'scan_error') {
      setPhase({ name: 'error', message: SCAN_ERRORS[msg.reason] });
    } else if (msg.type === 'done') {
      void save(msg.lastRace);
    }
  }

  function startScan(memberId: string) {
    pagesRef.current = [];
    setPhase({ name: 'scanning', pages: 0 });
    webRef.current?.injectJavaScript(APEX_SCAN_SCRIPT);
    // Garde le numéro de membre pour l'enregistrement.
    memberRef.current = memberId;
  }

  async function save(lastRace: unknown) {
    if (!track) return;
    const scan = buildApexScan(pagesRef.current, lastRace);
    if (scan.sessions.length === 0 && scan.skipped.length === 0) {
      setPhase({ name: 'error', message: 'Aucune session trouvée sur ton profil pour ce circuit.' });
      return;
    }
    setPhase({ name: 'saving' });
    try {
      const result = await importTiming.mutateAsync({
        provider: track.timing_provider,
        trackId: track.id,
        centerId: track.timing_external_id,
        memberId: memberRef.current,
        sessions: scan.sessions,
      });
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setPhase({ name: 'done', result, scan });
    } catch (e) {
      setPhase({ name: 'error', message: e instanceof Error ? `Enregistrement impossible : ${e.message}` : 'Enregistrement impossible.' });
    }
  }

  const covered = phase.name === 'scanning' || phase.name === 'saving' || phase.name === 'done' || phase.name === 'error';

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      {/* Mode privé : rien n'est conservé, fermer l'écran ferme la session sur le portail du circuit. */}
      <WebView
        ref={(node) => {
          // Les types de react-native-webview 14 ne s'accordent pas avec la ref de React 19 : on n'utilise que deux méthodes.
          webRef.current = node as unknown as WebViewHandle | null;
        }}
        style={styles.web}
        source={{ uri: apexLoginUrl(track.timing_external_id) }}
        incognito
        originWhitelist={['https://www.apex-timing.com']}
        onShouldStartLoadWithRequest={(req) => isAllowedApexUrl(req.url)}
        injectedJavaScript={APEX_PROBE_SCRIPT}
        onMessage={onMessage}
        setSupportMultipleWindows={false}
        thirdPartyCookiesEnabled={false}
        sharedCookiesEnabled={false}
        allowsLinkPreview={false}
        startInLoadingState
        renderLoading={() => <View style={styles.webLoading}><ActivityIndicator color={colors.neon} /></View>}
      />

      {phase.name === 'login' ? (
        <View style={styles.hint}>
          <Text variant="label">{provider} · {track.name}</Text>
          <Text variant="caption">
            1. Connecte-toi avec ton compte du circuit. Ton mot de passe reste sur le site du circuit.{'\n'}
            2. Ouvre ton profil (menu à ton nom, « Espace personnel »).
          </Text>
        </View>
      ) : null}

      {phase.name === 'confirm' ? (
        <Animated.View entering={FadeIn.duration(180)} style={styles.sheet}>
          <Card style={styles.sheetCard}>
            <Text variant="heading">Importer les chronos de {phase.pilotName || 'ce profil'} ?</Text>
            <Text variant="caption">
              Kart Rivals lit tes résultats de {track.name} (dates, positions, meilleurs temps) et les ajoute à ton compte.
              Rien d’autre : ni mot de passe, ni données des autres pilotes.
            </Text>
            <Button title="Importer mes chronos" size="lg" onPress={() => startScan(phase.memberId)} />
            <Button title="Annuler" variant="quiet" onPress={() => router.back()} />
          </Card>
        </Animated.View>
      ) : null}

      {covered ? (
        <Animated.View entering={FadeIn.duration(180)} style={styles.cover}>
          {phase.name === 'scanning' || phase.name === 'saving' ? (
            <>
              <ActivityIndicator size="large" color={colors.neon} />
              <Text variant="heading">{phase.name === 'saving' ? 'Enregistrement…' : 'Lecture de tes résultats…'}</Text>
              <Text variant="caption" style={styles.centerText}>
                {phase.name === 'scanning'
                  ? phase.pages > 0 ? `${phase.pages} page${phase.pages > 1 ? 's' : ''} lue${phase.pages > 1 ? 's' : ''}` : 'Ouverture du tableau'
                  : 'Ajout à ton historique'}
              </Text>
            </>
          ) : null}

          {phase.name === 'done' ? (
            <>
              <Animated.View entering={ZoomIn.springify()} style={styles.successBadge}>
                <Icon name={icons.check} size={34} color={colors.onNeon} />
              </Animated.View>
              <Text variant="title">Chronos importés</Text>
              <Text style={styles.centerText}>
                {phase.result.inserted} nouvelle{phase.result.inserted > 1 ? 's' : ''} session{phase.result.inserted > 1 ? 's' : ''}
                {phase.result.updated > 0 ? `, ${phase.result.updated} mise${phase.result.updated > 1 ? 's' : ''} à jour` : ''}
              </Text>
              {!phase.scan.complete || phase.scan.skipped.length > 0 || phase.result.skipped > 0 ? (
                <Text variant="caption" style={[styles.centerText, { color: colors.orange }]}>
                  Import partiel : {phase.scan.sessions.length} session{phase.scan.sessions.length > 1 ? 's' : ''} lue{phase.scan.sessions.length > 1 ? 's' : ''}
                  {phase.scan.total ? ` sur ${phase.scan.total}` : ''}. Relance « Actualiser » pour compléter.
                </Text>
              ) : null}
              <Button title="Terminer" onPress={() => router.back()} />
            </>
          ) : null}

          {phase.name === 'error' ? (
            <>
              <Text variant="heading">Import interrompu</Text>
              <Text variant="caption" style={styles.centerText}>{phase.message}</Text>
              <Button title="Réessayer" onPress={() => { pagesRef.current = []; setPhase({ name: 'login' }); webRef.current?.reload(); }} />
              <Button title="Fermer" variant="quiet" onPress={() => router.back()} />
            </>
          ) : null}
        </Animated.View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  centerText: { textAlign: 'center' },
  web: { flex: 1, backgroundColor: colors.background },
  webLoading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  hint: { gap: spacing.xs, padding: spacing.lg, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing.lg },
  sheetCard: { gap: spacing.md, borderColor: colors.borderStrong },
  cover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.xl,
  },
  successBadge: { width: 72, height: 72, borderRadius: radius.lg, backgroundColor: colors.neon, alignItems: 'center', justifyContent: 'center' },
});
