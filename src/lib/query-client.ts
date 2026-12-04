import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { focusManager, MutationCache, onlineManager, QueryCache, QueryClient, type Query } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { AppState, Platform } from 'react-native';

import { isDemoMode } from '@/lib/demo';
import { isNetworkError, isPersistableKey, OFFLINE_MESSAGE } from '@/lib/offline-rules';

/**
 * Cache des requêtes gardé sur le téléphone (mode hors ligne) et détection du réseau, sans module natif : la
 * fonctionnalité part en mise à jour OTA (runtimeVersion « fingerprint » : un module natif imposerait un build).
 *
 * - Au lancement, les dernières données affichées sont restaurées depuis AsyncStorage, puis rafraîchies si le réseau
 *   répond. Sans réseau, l'appli s'ouvre quand même sur ces données.
 * - Une requête qui échoue faute de réseau fait passer l'appli « hors ligne » : TanStack Query met alors les requêtes
 *   en pause au lieu d'afficher une erreur, et garde les données affichées. Une sonde vérifie le réseau toutes les
 *   15 s et au retour au premier plan ; dès qu'il revient, tout se rafraîchit.
 * - Les actions (mutations) ne sont jamais mises en file d'attente : sans réseau elles échouent tout de suite avec un
 *   message clair (un check-in Time Attack envoyé une heure plus tard fausserait l'heure du serveur).
 */

/** Durée de conservation des données sur le téléphone. */
const MAX_AGE = 3 * 24 * 60 * 60 * 1000;
const STORAGE_KEY = 'kart-rivals.query-cache';

// ---------- Détection du réseau (sans module natif) ----------
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
let probeTimer: ReturnType<typeof setInterval> | null = null;

/** Le serveur répond-il ? N'importe quelle réponse HTTP (même 401) prouve que le réseau passe. */
async function probe(): Promise<boolean> {
  if (!SUPABASE_URL) return true;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    await fetch(`${SUPABASE_URL}/auth/v1/health`, { method: 'GET', signal: controller.signal, cache: 'no-store' });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function checkNetwork() {
  if (await probe()) markOnline();
}

export function markOffline() {
  if (!onlineManager.isOnline()) return;
  onlineManager.setOnline(false);
  probeTimer ??= setInterval(checkNetwork, 15_000);
}

function markOnline() {
  if (probeTimer) clearInterval(probeTimer);
  probeTimer = null;
  onlineManager.setOnline(true);
}

if (Platform.OS !== 'web') {
  // Pas d'évènement « online » du navigateur en React Native : l'état est piloté par markOffline et la sonde.
  onlineManager.setEventListener(() => () => {});
  AppState.addEventListener('change', (state) => {
    // Rafraîchit les données au retour au premier plan, et revérifie le réseau si l'appli se croyait hors ligne.
    focusManager.setFocused(state === 'active');
    if (state === 'active' && !onlineManager.isOnline()) checkNetwork();
  });
}

/** Message clair à la place de « TypeError: Network request failed ». */
function friendlyNetworkError(error: unknown) {
  if (isNetworkError(error) && error && typeof error === 'object') {
    try {
      (error as { message: string }).message = OFFLINE_MESSAGE;
    } catch {
      // Erreur figée : le message d'origine reste.
    }
  }
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: friendlyNetworkError }),
  mutationCache: new MutationCache({
    onError: (error) => {
      if (isNetworkError(error)) markOffline();
      friendlyNetworkError(error);
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Gardées en mémoire aussi longtemps que sur le téléphone, sinon la restauration les jetterait.
      gcTime: MAX_AGE,
      retry: (failureCount, error) => {
        // Hors ligne : la requête se met en pause (données conservées) au lieu de s'acharner puis d'échouer.
        if (isNetworkError(error)) markOffline();
        return failureCount < 3;
      },
    },
    mutations: { networkMode: 'always' },
  },
});

// ---------- Persistance ----------
export const queryPersister = createAsyncStoragePersister({ storage: AsyncStorage, key: STORAGE_KEY, throttleTime: 2000 });

function shouldPersist(query: Query) {
  // Mode démo : les données vivent en mémoire, rien à garder.
  if (isDemoMode) return false;
  return query.state.status === 'success' && isPersistableKey(query.queryKey);
}

export const persistOptions = {
  persister: queryPersister,
  maxAge: MAX_AGE,
  // Nouvelle version de l'appli ou mise à jour OTA : le format des données a pu changer, on repart à vide.
  buster: `${Constants.expoConfig?.version ?? '0'}-${Updates.updateId ?? 'embedded'}`,
  dehydrateOptions: { shouldDehydrateQuery: shouldPersist },
};

/** À la déconnexion : rien du compte précédent ne doit rester en mémoire ni sur le téléphone. */
export async function clearQueryCache() {
  queryClient.clear();
  try {
    await queryPersister.removeClient();
  } catch {
    // Stockage indisponible : le cache restera vide en mémoire, et sera écrasé à la prochaine sauvegarde.
  }
}
