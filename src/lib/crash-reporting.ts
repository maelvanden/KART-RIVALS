import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

import { isDemoMode } from '@/lib/demo';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

/**
 * Suivi des plantages, sans outil tiers : les erreurs partent dans la table app_errors (écran « Plantages » du panel).
 *
 * - Erreurs non gérées (ErrorUtils) et écrans qui plantent (ErrorBoundary du layout racine).
 * - Chaque erreur est d'abord gardée sur le téléphone : un plantage fatal ferme l'appli avant tout envoi, il part au
 *   lancement suivant. Sans réseau, elles attendent le prochain envoi réussi.
 * - Rien n'est envoyé en développement (__DEV__) ni en mode démo.
 */

export type CrashKind = 'fatal' | 'render' | 'error';

type Report = {
  kind: CrashKind;
  message: string;
  stack: string | null;
  component_stack: string | null;
  route: string | null;
  app_version: string | null;
  update_id: string | null;
  platform: string;
  os_version: string | null;
  device: string | null;
  occurred_at: string;
};

const QUEUE_KEY = 'kart-rivals.crash-queue';
const MAX_QUEUE = 20;
const enabled = !__DEV__ && !isDemoMode && isSupabaseConfigured;

let currentRoute: string | null = null;
let installed = false;
let flushing: Promise<void> | null = null;
const recent = new Map<string, number>();

/** Écran ouvert, joint à chaque erreur (mis à jour par le layout racine). */
export function setCrashRoute(route: string | null) {
  currentRoute = route;
}

function describe(error: unknown): { message: string; stack: string | null } {
  if (error instanceof Error) return { message: `${error.name}: ${error.message}`, stack: error.stack ?? null };
  if (typeof error === 'string') return { message: error, stack: null };
  try {
    return { message: JSON.stringify(error) ?? String(error), stack: null };
  } catch {
    return { message: String(error), stack: null };
  }
}

async function readQueue(): Promise<Report[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as Report[]) : [];
  } catch {
    return [];
  }
}

async function enqueue(report: Report) {
  const queue = await readQueue();
  queue.push(report);
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-MAX_QUEUE)));
}

/** Envoie les erreurs en attente ; celles qui n'ont pas pu partir restent sur le téléphone. */
export function flushCrashReports(): Promise<void> {
  if (!enabled) return Promise.resolve();
  flushing ??= (async () => {
    const queue = await readQueue();
    if (queue.length === 0) return;
    const { error } = await supabase.rpc('report_app_errors', { p_errors: queue });
    if (error) return; // Réseau ou serveur indisponible : nouvel essai au prochain lancement ou à la prochaine erreur.
    // Retire seulement ce qui vient de partir (une erreur a pu arriver pendant l'envoi).
    const after = await readQueue();
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(after.slice(queue.length)));
  })()
    .catch(() => {})
    .finally(() => {
      flushing = null;
    });
  return flushing;
}

/** Garde l'erreur sur le téléphone puis tente de l'envoyer. Résolue une fois l'erreur gardée. */
export async function reportError(error: unknown, kind: CrashKind = 'error', componentStack?: string | null): Promise<void> {
  if (!enabled) return;
  const { message, stack } = describe(error);
  // Même erreur en boucle (re-rendus, minuterie) : une seule fois toutes les 30 s.
  const key = `${kind}:${message}`;
  const now = Date.now();
  if (now - (recent.get(key) ?? 0) < 30_000) return;
  recent.set(key, now);

  try {
    await enqueue({
      kind,
      message: message.slice(0, 500),
      stack: stack?.slice(0, 8000) ?? null,
      component_stack: componentStack?.slice(0, 4000) ?? null,
      route: currentRoute,
      app_version: Constants.expoConfig?.version ?? null,
      update_id: Updates.updateId ?? null,
      platform: Platform.OS,
      os_version: Device.osVersion ?? String(Platform.Version ?? ''),
      device: Device.modelName ?? null,
      occurred_at: new Date().toISOString(),
    });
  } catch {
    return; // Stockage indisponible : on n'aggrave pas la situation.
  }
  if (kind !== 'fatal') flushCrashReports();
}

/** À appeler une fois au démarrage : capte les erreurs non gérées et envoie celles du lancement précédent. */
export function installCrashReporting() {
  if (!enabled || installed) return;
  installed = true;
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    if (!isFatal) {
      reportError(error, 'error');
      previous(error, isFatal);
      return;
    }
    // Fatal : l'appli va se fermer. On laisse au plus 1,5 s pour garder l'erreur sur le téléphone.
    const saved = reportError(error, 'fatal');
    const timeout = new Promise((resolve) => setTimeout(resolve, 1500));
    Promise.race([saved, timeout]).finally(() => previous(error, isFatal));
  });
  flushCrashReports();
}
