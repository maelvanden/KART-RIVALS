// Données personnelles : on n'envoie à Sentry que l'identifiant du compte (un UUID), jamais le pseudo, l'e-mail ni l'IP.
// Sans dépendance : testable hors de React Native.

type Scrubbable = {
  user?: { id?: string | number } | undefined;
  request?: { cookies?: unknown; headers?: unknown } | undefined;
};

export function scrubEvent<T extends Scrubbable>(event: T): T {
  const e: Scrubbable = event;
  if (e.user) e.user = e.user.id !== undefined ? { id: e.user.id } : undefined;
  if (e.request) {
    delete e.request.cookies;
    delete e.request.headers;
  }
  return event;
}
