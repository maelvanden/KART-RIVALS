// Analytique produit : le parcours d'un pilote, de l'inscription à son premier résultat confirmé.
// Aucune dépendance : le module est testable hors de React Native. Le destinataire des événements est branché
// dans monitoring.ts (Sentry) ; sans lui (démo, développement, DSN absent), `track` ne fait rien.

/** Étapes du parcours, dans l'ordre. Un événement par action réussie, jamais de donnée personnelle. */
export const FUNNEL_STEPS = [
  'signup_completed', // licence créée
  'challenge_created', // premier défi lancé
  'challenge_accepted', // défi accepté par l'adversaire
  'result_submitted', // résultat saisi
  'match_confirmed', // résultat confirmé par l'autre pilote : l'ELO bouge
] as const;

export type FunnelStep = (typeof FUNNEL_STEPS)[number];
export type EventProps = Record<string, string | number | boolean>;
export type AnalyticsSink = (event: FunnelStep, props: EventProps) => void;

let sink: AnalyticsSink | null = null;

export function setAnalyticsSink(next: AnalyticsSink | null) {
  sink = next;
}

/** Enregistre une étape du parcours. N'échoue jamais : l'analytique ne doit pas casser une action du pilote. */
export function track(event: FunnelStep, props: EventProps = {}) {
  try {
    sink?.(event, props);
  } catch {
    // ignoré
  }
}
