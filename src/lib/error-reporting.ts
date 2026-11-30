import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';

import { isDemoMode } from '@/lib/demo';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';

/**
 * Remontée des plantages vers la base (table client_errors, écran Administration > Plantages de l'appli).
 * Jamais en développement ni en démo ; un même plantage n'est envoyé qu'une fois par minute ; un échec d'envoi est
 * ignoré (le rapport ne doit jamais faire planter l'appli à son tour).
 */
const enabled = !__DEV__ && !isDemoMode && isSupabaseConfigured;

const DEDUPE_MS = 60_000;
const recent = new Map<string, number>();

/** Écran affiché (« /challenge/[id] », sans identifiants, pour regrouper les plantages d'un même écran). */
let currentScreen = 'global';
export function setErrorScreen(screen: string) {
  currentScreen = screen || '/';
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return `${error.name !== 'Error' ? `${error.name}: ` : ''}${error.message}`;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}

/** Faut-il envoyer ce plantage ? Vrai la première fois, puis faux pendant une minute pour le même message et écran. */
export function shouldReport(key: string, now = Date.now()): boolean {
  const last = recent.get(key);
  if (last !== undefined && now - last < DEDUPE_MS) return false;
  recent.set(key, now);
  if (recent.size > 100) {
    for (const [k, t] of recent) if (now - t >= DEDUPE_MS) recent.delete(k);
  }
  return true;
}

export function reportError(error: unknown, options: { fatal?: boolean; context?: string } = {}) {
  const message = errorMessage(error).slice(0, 500);
  const context = options.context ?? currentScreen;
  if (!enabled || !message.trim() || !shouldReport(`${context}|${message}`)) return;
  const stack = error instanceof Error && error.stack ? error.stack.slice(0, 4000) : null;
  supabase
    .rpc('report_client_error', {
      p_message: message,
      p_stack: stack,
      p_context: context,
      p_fatal: options.fatal ?? false,
      p_platform: Platform.OS,
      p_app_version: Constants.expoConfig?.version ?? null,
      p_update_id: Updates.updateId ?? null,
    })
    .then(
      () => {},
      () => {},
    );
}

let installed = false;

/** Rattrape les exceptions non gérées (JS natif, et erreurs + promesses rejetées sur le web). */
export function installGlobalErrorHandler() {
  if (installed || !enabled) return;
  installed = true;
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return;
    window.addEventListener('error', (e) => reportError(e.error ?? e.message, { fatal: false }));
    window.addEventListener('unhandledrejection', (e) => reportError(e.reason, { fatal: false }));
    return;
  }
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    reportError(error, { fatal: !!isFatal });
    previous(error, isFatal);
  });
}
