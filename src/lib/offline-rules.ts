// Règles du mode hors ligne, sans dépendance : testables avec `npm test` (voir src/lib/query-client.ts).

export const OFFLINE_MESSAGE = 'Pas de réseau : réessaie quand tu captes.';

const NETWORK_ERROR = /network request failed|failed to fetch|load failed|network ?error|fetch failed|internet connection appears to be offline/i;

/** L'erreur vient-elle du réseau (et pas du serveur) ? Erreurs de fetch, de Supabase ou déjà traduites. */
export function isNetworkError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const { message, details } = error as { message?: unknown; details?: unknown };
  return [message, details].some((m) => typeof m === 'string' && (NETWORK_ERROR.test(m) || m === OFFLINE_MESSAGE));
}

/** Requêtes jamais gardées sur le téléphone : outils d'administration, liens signés qui expirent, codes, recherches. */
const NOT_PERSISTED = [
  /^admin-(?!roles$)/,
  /^app-(admins|moderators)$/,
  /^(announcement-audience|support-inbox|track-admins|search-pilots|ticket-url|radio-photo|bounty-code|track-corrections)$/,
];

/** Une requête réussie de cette clé peut-elle être gardée sur le téléphone ? */
export function isPersistableKey(queryKey: readonly unknown[]): boolean {
  const root = queryKey[0];
  return typeof root === 'string' && !NOT_PERSISTED.some((re) => re.test(root));
}
