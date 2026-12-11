// Suivi des erreurs et analytique produit (Sentry). Importé en premier par le layout racine.
//
// Actif seulement dans une build de production/préproduction ET si EXPO_PUBLIC_SENTRY_DSN est renseigné : en
// développement, en démo et sans DSN, tout est désactivé et chaque appel ne fait rien.
// Vie privée : pas de PII par défaut, pas de Session Replay (photos, messages), seul l'identifiant du compte est joint.
import { isRunningInExpoGo } from 'expo';
import * as Sentry from '@sentry/react-native';

import { setAnalyticsSink, type EventProps, type FunnelStep } from './analytics';
import { scrubEvent } from './scrub';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
export const monitoringEnabled = !!dsn && !__DEV__ && process.env.EXPO_PUBLIC_DEMO_MODE !== 'true';

Sentry.init({
  dsn,
  enabled: monitoringEnabled,
  // « production », « preview »… (défini par profil dans eas.json) pour ne pas mélanger les builds de test.
  environment: process.env.EXPO_PUBLIC_APP_ENV ?? 'production',
  sendDefaultPii: false,
  // Un échantillon suffit pour repérer les écrans lents ; les erreurs, elles, sont toutes envoyées.
  tracesSampleRate: 0.1,
  enableLogs: true,
  integrations: [Sentry.expoRouterIntegration({ enableTimeToInitialDisplay: !isRunningInExpoGo() })],
  enableNativeFramesTracking: !isRunningInExpoGo(),
  beforeSend: (event) => scrubEvent(event),
});

if (monitoringEnabled) {
  // Un compteur par étape (volume) et un journal par étape : le journal porte l'identifiant du pilote,
  // ce qui permet de compter les pilotes distincts à chaque étape dans Sentry (Explore → Logs).
  setAnalyticsSink((event: FunnelStep, props: EventProps) => {
    Sentry.metrics.count(`funnel.${event}`, 1);
    Sentry.logger.info(`funnel.${event}`, { step: event, ...props });
  });
}

/** Relie les erreurs au compte connecté (identifiant seulement), ou détache à la déconnexion. */
export function identifyUser(userId: string | null) {
  Sentry.setUser(userId ? { id: userId } : null);
}

export { Sentry };
