import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { Oswald_600SemiBold } from '@expo-google-fonts/oswald/600SemiBold';
import { Oswald_700Bold } from '@expo-google-fonts/oswald/700Bold';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { DarkTheme, ThemeProvider, usePathname, type ErrorBoundaryProps } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';

import { OfflineBanner } from '@/components/offline-banner';
import { Button } from '@/components/ui/button';
import { ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { RestrictedAccount } from '@/features/admin/components/restricted-account';
import { WarningScreen } from '@/features/admin/components/warning-screen';
import { useAdminRoles } from '@/features/admin/api';
import { useAccountStatus, useAcknowledgeWarning, useMyPendingWarning } from '@/features/admin/panel/pilots';
import { AuthProvider, useAuth } from '@/features/auth/auth-provider';
import { useRegisterDevice } from '@/features/auth/device';
import { useChallengesRealtime } from '@/features/challenges/realtime';
import { usePushNotifications } from '@/features/notifications/push';
import { isOutdated, useAppSettings } from '@/features/settings/app-settings';
import { MaintenanceScreen, UpdateRequiredScreen } from '@/features/settings/components/app-gate';
import { useSocialRealtime } from '@/features/social/realtime';
import { TIME_ATTACK_ENABLED } from '@/features/time-attack/config';
import { useTimeAttackLiveActivity } from '@/features/time-attack/live-activity';
import { useWelcomeSeen } from '@/features/welcome/seen';
import { usePilotWidget } from '@/features/widgets/pilot-widget';
import { WelcomeTour } from '@/features/welcome/welcome-tour';
import { useMyProfile } from '@/features/profile/api';
import { installCrashReporting, reportError, setCrashRoute } from '@/lib/crash-reporting';
import { persistOptions, queryClient } from '@/lib/query-client';
import { colors } from '@/theme';

// L'écran de lancement reste affiché jusqu'au chargement des polices (pas de saut de typo).
SplashScreen.preventAutoHideAsync().catch(() => {});

// Suivi des plantages (panel admin > Plantages) : erreurs non gérées, et envoi de celles du lancement précédent.
installCrashReporting();

/** Un écran a planté : l'erreur part au suivi des plantages, le pilote peut réessayer sans relancer l'appli. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    reportError(error, 'render');
  }, [error]);
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
      <Text variant="title" style={{ textAlign: 'center' }}>
        L’appli a calé
      </Text>
      <Text style={{ textAlign: 'center', color: colors.textMuted }}>
        Le problème a été signalé automatiquement à l’équipe. Tu peux relancer l’écran.
      </Text>
      <Button title="Réessayer" size="lg" onPress={retry} />
    </View>
  );
}

const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.neon,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
  },
};

const detailHeader = {
  headerShown: true,
  headerStyle: { backgroundColor: colors.surface },
  headerTintColor: colors.text,
  // Titre en Oswald majuscules, comme le reste des titres de l'app.
  headerTitle: ({ children }: { children: string }) => (
    <Text variant="heading" numberOfLines={1}>
      {children}
    </Text>
  ),
  headerBackButtonDisplayMode: 'minimal' as const,
};

function RootNavigator() {
  const { isLoading, userId, signOut } = useAuth();
  // Écran ouvert, joint aux erreurs envoyées au suivi des plantages.
  const pathname = usePathname();
  useEffect(() => setCrashRoute(pathname), [pathname]);
  const profile = useMyProfile();
  const account = useAccountStatus(profile.data ? userId : null);
  const warning = useMyPendingWarning(profile.data ? userId : null);
  const acknowledge = useAcknowledgeWarning();
  const settings = useAppSettings();
  const roles = useAdminRoles();
  // Relie les comptes qui servent sur un même téléphone (repérer un banni qui revient). Y compris compte sanctionné.
  useRegisterDevice(userId, !!profile.data);
  useChallengesRealtime(userId);
  useSocialRealtime(userId);
  const welcome = useWelcomeSeen();
  const restricted = !!(account.data?.banned_at || account.data?.suspended_until);
  // Après la présentation : la demande d'autorisation du téléphone ne la recouvre pas.
  usePushNotifications(userId, !!profile.data && !restricted && !!welcome.seen);
  // Compte à rebours Time Attack sur l'écran verrouillé et la Dynamic Island (iOS).
  useTimeAttackLiveActivity((settings.data?.time_attack_enabled ?? TIME_ATTACK_ENABLED) && !!profile.data && !restricted);
  // Widget d'écran d'accueil : ELO, rang et prochain défi (iOS).
  usePilotWidget(!!profile.data && !restricted);

  if (isLoading || welcome.seen === null || (userId && profile.isPending)) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', backgroundColor: colors.background }}>
        <Loading />
      </View>
    );
  }

  // Profil impossible à charger (réseau…) : on ne renvoie surtout pas vers la création de licence.
  if (userId && profile.error && profile.data === undefined) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16, backgroundColor: colors.background }}>
        <ErrorState error={profile.error} />
        <Button title="Réessayer" loading={profile.isFetching} onPress={() => profile.refetch()} />
      </View>
    );
  }

  const hasProfile = !!profile.data;

  // Première ouverture sur cet appareil : présentation de l'appli.
  if (!welcome.seen) return <WelcomeTour onDone={welcome.markSeen} />;

  // Compte suspendu ou banni par un admin : on bloque l'appli et on affiche le motif.
  const restriction = account.data;
  if (hasProfile && restriction && (restriction.banned_at || restriction.suspended_until)) {
    return <RestrictedAccount status={restriction} onSignOut={signOut} onRetry={() => account.refetch()} />;
  }

  // Réglages à distance : mise à jour obligatoire, puis maintenance. Les admins appli passent toujours (ce sont eux
  // qui lèvent le blocage), et rien n'est bloqué tant que le rôle du pilote n'est pas connu.
  const gate = settings.data;
  if (hasProfile && gate && roles.data && !roles.data.is_app_admin) {
    if (isOutdated(gate.min_version)) {
      return <UpdateRequiredScreen settings={gate} checking={settings.isFetching} onRetry={() => settings.refetch()} />;
    }
    if (gate.maintenance) {
      return <MaintenanceScreen settings={gate} checking={settings.isFetching} onRetry={() => settings.refetch()} />;
    }
  }

  // Avertissement officiel non lu : le pilote doit le lire avant de continuer.
  if (hasProfile && warning.data) {
    const w = warning.data;
    return <WarningScreen warning={w} loading={acknowledge.isPending} onAcknowledge={() => acknowledge.mutate(w.id)} />;
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Protected guard={!userId}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={!!userId && !hasProfile}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={!!userId && hasProfile}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="challenge/new"
          options={{ ...detailHeader, presentation: 'modal', title: 'Lancer un défi' }}
        />
        <Stack.Screen name="challenge/[id]" options={{ ...detailHeader, title: 'Défi' }} />
        <Stack.Screen name="pilot/[id]" options={{ ...detailHeader, title: 'Pilote' }} />
        <Stack.Screen name="track/[id]" options={{ ...detailHeader, title: 'Circuit' }} />
        <Stack.Screen name="track/correction" options={{ ...detailHeader, presentation: 'modal', title: 'Signaler une erreur' }} />
        <Stack.Screen name="race/new" options={{ ...detailHeader, presentation: 'modal', title: 'Organiser une course' }} />
        <Stack.Screen name="race/[id]" options={{ ...detailHeader, title: 'Course' }} />
        <Stack.Screen name="tournament/new" options={{ ...detailHeader, presentation: 'modal', title: 'Organiser un tournoi' }} />
        <Stack.Screen name="tournament/[id]" options={{ ...detailHeader, title: 'Tournoi' }} />
        <Stack.Screen name="tournament/invite" options={{ ...detailHeader, presentation: 'modal', title: 'Inviter' }} />
        <Stack.Screen name="tournament/edit" options={{ ...detailHeader, presentation: 'modal', title: 'Modifier le tournoi' }} />
        <Stack.Screen name="time-attack" options={{ ...detailHeader, title: 'Time Attack' }} />
        <Stack.Screen name="shop" options={{ ...detailHeader, title: 'Boutique' }} />
        <Stack.Screen name="team/index" options={{ ...detailHeader, title: 'Mon Écurie' }} />
        <Stack.Screen name="team/new" options={{ ...detailHeader, presentation: 'modal', title: 'Fonder une écurie' }} />
        <Stack.Screen name="team/invite" options={{ ...detailHeader, presentation: 'modal', title: 'Recruter' }} />
        <Stack.Screen name="team/[id]" options={{ ...detailHeader, title: 'Écurie' }} />
        <Stack.Screen name="teams" options={{ ...detailHeader, title: 'Écuries' }} />
        <Stack.Screen name="friends" options={{ ...detailHeader, title: 'Coéquipiers' }} />
        <Stack.Screen name="feed/new" options={{ ...detailHeader, presentation: 'modal', title: 'Publier' }} />
        <Stack.Screen name="feed/[id]" options={{ ...detailHeader, title: 'Publication' }} />
        <Stack.Screen name="sessions/index" options={{ ...detailHeader, title: 'Sessions ouvertes' }} />
        <Stack.Screen name="sessions/new" options={{ ...detailHeader, presentation: 'modal', title: 'Je roule !' }} />
        <Stack.Screen name="sessions/[id]" options={{ ...detailHeader, title: 'Session ouverte' }} />
        <Stack.Screen name="events" options={{ ...detailHeader, title: 'Agenda des kartings' }} />
        <Stack.Screen name="event/[id]" options={{ ...detailHeader, title: 'Événement' }} />
        <Stack.Screen name="admin/event" options={{ ...detailHeader, presentation: 'modal', title: 'Publier' }} />
        <Stack.Screen name="bounty/[id]" options={{ ...detailHeader, title: 'Défi karting' }} />
        <Stack.Screen name="admin/bounty" options={{ ...detailHeader, presentation: 'modal', title: 'Lancer un défi' }} />
        <Stack.Screen name="admin/index" options={{ ...detailHeader, title: 'Administration' }} />
        <Stack.Screen name="admin/errors" options={{ ...detailHeader, title: 'Plantages' }} />
        <Stack.Screen name="admin/reports" options={{ ...detailHeader, title: 'Signalements' }} />
        <Stack.Screen name="admin/track/[id]" options={{ ...detailHeader, title: 'Gérer la fiche' }} />
        <Stack.Screen name="admin/track/reviews" options={{ ...detailHeader, title: 'Avis des pilotes' }} />
        <Stack.Screen name="admin/track/stats" options={{ ...detailHeader, title: 'Statistiques' }} />
        <Stack.Screen name="admin/track/new" options={{ ...detailHeader, presentation: 'modal', title: 'Nouveau circuit' }} />
        <Stack.Screen name="admin/pilots" options={{ ...detailHeader, title: 'Pilotes' }} />
        <Stack.Screen name="admin/pilot/wallet" options={{ ...detailHeader, title: 'Points et garage' }} />
        <Stack.Screen name="admin/shop" options={{ ...detailHeader, title: 'Boutique' }} />
        <Stack.Screen name="admin/pilot/[id]" options={{ ...detailHeader, title: 'Pilote' }} />
        <Stack.Screen name="admin/tracks" options={{ ...detailHeader, title: 'Circuits' }} />
        <Stack.Screen name="admin/tournaments" options={{ ...detailHeader, title: 'Tournois' }} />
        <Stack.Screen name="admin/tournament/[id]" options={{ ...detailHeader, title: 'Tournoi' }} />
        <Stack.Screen name="admin/teams" options={{ ...detailHeader, title: 'Écuries' }} />
        <Stack.Screen name="admin/team/[id]" options={{ ...detailHeader, title: 'Écurie' }} />
        <Stack.Screen name="admin/settings" options={{ ...detailHeader, title: 'Réglages de l’appli' }} />
        <Stack.Screen name="admin/appeals" options={{ ...detailHeader, title: 'Recours' }} />
        <Stack.Screen name="admin/announcements" options={{ ...detailHeader, title: 'Annonces' }} />
        <Stack.Screen name="admin/journal" options={{ ...detailHeader, title: 'Journal admin' }} />
        <Stack.Screen name="admin/content" options={{ ...detailHeader, title: 'Modération' }} />
        <Stack.Screen name="admin/results" options={{ ...detailHeader, title: 'Résultats' }} />
        <Stack.Screen name="admin/queue" options={{ ...detailHeader, title: 'À traiter' }} />
        <Stack.Screen name="admin/support" options={{ ...detailHeader, title: 'Support pilotes' }} />
        <Stack.Screen name="admin/corrections" options={{ ...detailHeader, title: 'Remontées des pilotes' }} />
        <Stack.Screen name="admin/officials" options={{ ...detailHeader, title: 'Kartings officiels' }} />
        <Stack.Screen name="admin/insights" options={{ ...detailHeader, title: 'Statistiques' }} />
        <Stack.Screen name="welcome" options={{ headerShown: false, presentation: 'fullScreenModal' }} />
        <Stack.Screen name="prl/index" options={{ ...detailHeader, title: 'Pace Racing League' }} />
        <Stack.Screen name="prl/driver" options={{ ...detailHeader, title: 'Pilote PRL' }} />
        <Stack.Screen name="prl/chat" options={{ ...detailHeader, title: 'Discussion PRL' }} />
        <Stack.Screen name="admin/prl" options={{ ...detailHeader, title: 'Gérer la PRL' }} />
        <Stack.Screen name="admin/prl-results" options={{ ...detailHeader, title: 'Résultats PRL' }} />
        <Stack.Screen name="admin/prl-round" options={{ ...detailHeader, presentation: 'modal', title: 'Manche PRL' }} />
        <Stack.Screen name="radio/index" options={{ ...detailHeader, title: 'Radio Paddock' }} />
        <Stack.Screen name="radio/[id]" options={{ ...detailHeader, title: 'Radio Paddock' }} />
        <Stack.Screen
          name="edit-profile"
          options={{ ...detailHeader, presentation: 'modal', title: 'Modifier ma licence' }}
        />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
    Oswald_600SemiBold,
    Oswald_700Bold,
  });
  // En cas d'échec, on continue avec les polices système plutôt que de bloquer l'app.
  const ready = fontsLoaded || !!fontError;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  if (!ready) return null;

  return (
    // Dernières données restaurées depuis le téléphone avant le premier rendu des écrans (mode hors ligne).
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <AuthProvider>
        <ThemeProvider value={navigationTheme}>
          <StatusBar style="light" />
          <RootNavigator />
          <OfflineBanner />
        </ThemeProvider>
      </AuthProvider>
    </PersistQueryClientProvider>
  );
}
