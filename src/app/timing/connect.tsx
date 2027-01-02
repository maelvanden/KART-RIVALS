import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { Button } from '@/components/ui/button';
import { Icon, icons } from '@/components/ui/icon';
import { Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { PROVIDER_LABELS, timingErrorMessage, useImportedSessions, useImportTiming, useTimingTracks, type ImportResult } from '@/features/timing/api';
import { recordAfterImport, type ImportRecord } from '@/features/timing/insights';
import { buildApexScan, type ApexScan } from '@/features/timing/providers/apex';
import {
  APEX_OPEN_STATS_SCRIPT,
  APEX_PROBE_SCRIPT,
  APEX_SCAN_SCRIPT,
  apexLoginUrl,
  isAllowedApexUrl,
  parseApexMessage,
} from '@/features/timing/providers/apex-webview';
import { shareLapHref } from '@/features/timing/share';
import { formatLapTime } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';

/** Les deux méthodes de la WebView utilisées ici. */
type WebViewHandle = { injectJavaScript: (script: string) => void; reload: () => void };

type Phase =
  | { name: 'login' }
  | { name: 'scanning'; pages: number }
  | { name: 'saving' }
  | { name: 'done'; result: ImportResult; scan: ApexScan; connectionId: string; record: ImportRecord | null }
  | { name: 'error'; message: string };

const SCAN_ERRORS = {
  table_missing: 'Le tableau de résultats ne s’est pas chargé. Vérifie que tu es bien sur ton profil, puis réessaie.',
  page_timeout: 'Le circuit met trop de temps à répondre. Réessaie dans un moment : tes chronos déjà importés sont conservés.',
  exception: 'La page du circuit n’a pas pu être lue (elle a peut-être changé). Réessaie plus tard.',
} as const;

/**
 * Relier un circuit : le pilote se connecte lui-même sur la page officielle du fournisseur (WebView privée, limitée à
 * son portail). Dès que la page confirme qu'il est sur SON profil (`own_profile`), l'app lit ses résultats sans autre
 * étape, referme la fenêtre de connexion (écran de progression) et les envoie à son compte Kart Rivals.
 * Le consentement est donné avant, par le texte affiché sous la page de connexion.
 */
export default function TimingConnectScreen() {
  const { trackId } = useLocalSearchParams<{ trackId: string }>();
  const tracks = useTimingTracks();
  const importTiming = useImportTiming();
  const sessions = useImportedSessions();
  const webRef = useRef<WebViewHandle | null>(null);
  const pagesRef = useRef<string[]>([]);
  const memberRef = useRef('');
  /** La page de profil peut se recharger : la lecture ne démarre qu'une fois par tentative. */
  const startedRef = useRef(false);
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
      if (!startedRef.current) startScan(msg.memberId);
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
    startedRef.current = true;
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
    // Les chronos d'avant l'import, pour savoir si un record vient de tomber.
    const before = sessions.data;
    try {
      const result = await importTiming.mutateAsync({
        provider: track.timing_provider,
        trackId: track.id,
        centerId: track.timing_external_id,
        memberId: memberRef.current,
        sessions: scan.sessions,
      });
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      // Un échec de relecture ne gâche pas l'import : on n'annonce simplement pas de record.
      const after = (await sessions.refetch()).data;
      const record = before && after ? recordAfterImport(before, after, result.connectionId) : null;
      setPhase({ name: 'done', result, scan, connectionId: result.connectionId, record });
    } catch (e) {
      setPhase({ name: 'error', message: timingErrorMessage(e) });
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
        injectedJavaScript={APEX_PROBE_SCRIPT + APEX_OPEN_STATS_SCRIPT}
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
            Connecte-toi avec ton compte du circuit : ton mot de passe reste sur le site du circuit. Kart Rivals ouvre
            ensuite ton profil tout seul (si besoin, touche « Statistiques pilote »), lit tes résultats (dates, positions, meilleurs temps), rien d’autre, et les ajoute à ton
            compte. Aucune donnée des autres pilotes.
          </Text>
        </View>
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
              {phase.record ? (
                <>
                  <Text variant="heading" style={styles.centerText}>
                    {phase.record.previousMs === null ? 'Ton meilleur temps ici' : 'Nouveau record perso'} : {formatLapTime(phase.record.lapMs)}
                  </Text>
                  <Button
                    title="Partager dans l’Actu"
                    onPress={() => router.replace(shareLapHref(track.id, track.name, phase.record!.lapMs))}
                  />
                </>
              ) : null}
              <Button
                title="Voir mes sessions"
                variant="secondary"
                onPress={() => router.replace({ pathname: '/timing/sessions', params: { connectionId: phase.connectionId } })}
              />
              <Button title="Terminer" variant={phase.record ? 'quiet' : 'primary'} onPress={() => router.back()} />
            </>
          ) : null}

          {phase.name === 'error' ? (
            <>
              <Text variant="heading">Import interrompu</Text>
              <Text variant="caption" style={styles.centerText}>{phase.message}</Text>
              <Button title="Réessayer" onPress={() => { pagesRef.current = []; startedRef.current = false; setPhase({ name: 'login' }); webRef.current?.reload(); }} />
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
