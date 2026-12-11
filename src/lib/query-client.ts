import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { onlineManager, QueryClient, type Query } from '@tanstack/react-query';
import { removeOldestQuery, type PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import Constants from 'expo-constants';
import * as Network from 'expo-network';
import { Platform } from 'react-native';

/**
 * Cache des données conservé sur le téléphone : au lancement (ou sur un circuit sans réseau), l'appli affiche tout de
 * suite les dernières données chargées, puis les rafraîchit dès que le réseau le permet.
 */
const DAY = 24 * 60 * 60 * 1000;

export const queryClient = new QueryClient({
  defaultOptions: {
    // gcTime ≥ maxAge : une donnée encore en cache sur le téléphone n'est pas jetée de la mémoire avant.
    queries: { staleTime: 30_000, gcTime: DAY },
  },
});

/** Requêtes jamais gardées sur le téléphone : outils d'admin, liens signés qui expirent, recherches. */
const NOT_PERSISTED = ['ticket-url', 'radio-photo', 'search-pilots'];

export const shouldPersistQuery = (query: Pick<Query, 'queryKey' | 'state'>) => {
  const [root] = query.queryKey;
  return (
    query.state.status === 'success' &&
    typeof root === 'string' &&
    !root.startsWith('admin') &&
    !NOT_PERSISTED.includes(root)
  );
};

const persister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'kart-rivals-query-cache',
  throttleTime: 2000,
  // Cache trop gros pour le stockage du téléphone : on retire les plus anciennes requêtes plutôt que de tout perdre.
  retry: removeOldestQuery,
});

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: DAY,
  // Nouvelle version de l'appli : le format des données a pu changer, on repart d'un cache vide.
  buster: Constants.expoConfig?.version ?? '0',
  dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
};

/** Déconnexion : rien du compte précédent ne doit rester, ni en mémoire ni sur le téléphone. */
export async function clearQueryCache() {
  queryClient.clear();
  await persister.removeClient();
}

/** Le téléphone a-t-il accès à Internet ? (« inconnu » compte comme en ligne pour ne rien bloquer à tort). */
export const isOnline = (state: Network.NetworkState) => state.isConnected !== false && state.isInternetReachable !== false;

// Hors ligne, les requêtes et les envois attendent le retour du réseau au lieu d'échouer, puis repartent seuls.
// Sur le web, TanStack Query suit déjà les événements online/offline du navigateur.
if (Platform.OS !== 'web') {
  onlineManager.setEventListener((setOnline) => {
    Network.getNetworkStateAsync()
      .then((state) => setOnline(isOnline(state)))
      .catch(() => {});
    const subscription = Network.addNetworkStateListener((state) => setOnline(isOnline(state)));
    return () => subscription.remove();
  });
}
