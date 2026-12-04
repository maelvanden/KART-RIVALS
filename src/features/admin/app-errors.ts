import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { socialError } from '@/features/social/errors';
import { isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';

/** Suivi des plantages (panel admin > Plantages) : erreurs envoyées par l'appli, regroupées par empreinte. */

export type AppErrorKind = 'fatal' | 'render' | 'error';

export type AppErrorGroup = {
  fingerprint: string;
  kind: AppErrorKind;
  message: string;
  occurrences: number;
  pilots: number;
  first_seen: string;
  last_seen: string;
  last_route: string | null;
  versions: string[] | null;
  platforms: string[] | null;
  resolved_at: string | null;
  /** Marqué corrigé, mais revenu depuis. */
  regressed: boolean;
};

export type AppErrorSample = {
  id: number;
  username: string | null;
  kind: AppErrorKind;
  message: string;
  stack: string | null;
  component_stack: string | null;
  route: string | null;
  app_version: string | null;
  update_id: string | null;
  platform: string | null;
  os_version: string | null;
  device: string | null;
  occurred_at: string;
};

export const KIND_LABELS: Record<AppErrorKind, string> = {
  fatal: 'Fermeture de l’appli',
  render: 'Écran planté',
  error: 'Erreur',
};

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

const demoGroups: AppErrorGroup[] = [
  {
    fingerprint: 'demo-1',
    kind: 'render',
    message: "TypeError: Cannot read property 'elo' of undefined",
    occurrences: 14,
    pilots: 6,
    first_seen: hoursAgo(50),
    last_seen: hoursAgo(1),
    last_route: '/pilot/3f2a',
    versions: ['1.4.0'],
    platforms: ['android', 'ios'],
    resolved_at: null,
    regressed: false,
  },
  {
    fingerprint: 'demo-2',
    kind: 'fatal',
    message: 'Error: Maximum update depth exceeded',
    occurrences: 3,
    pilots: 2,
    first_seen: hoursAgo(20),
    last_seen: hoursAgo(5),
    last_route: '/time-attack',
    versions: ['1.4.0'],
    platforms: ['ios'],
    resolved_at: hoursAgo(30),
    regressed: true,
  },
];

const demoSamples: AppErrorSample[] = [
  {
    id: 1,
    username: 'Lea_Apex',
    kind: 'render',
    message: "TypeError: Cannot read property 'elo' of undefined",
    stack: "TypeError: Cannot read property 'elo' of undefined\n    at PilotScreen (index.android.bundle:1:48211)\n    at renderWithHooks (index.android.bundle:1:20033)",
    component_stack: '\n    in PilotScreen\n    in Route\n    in Stack',
    route: '/pilot/3f2a',
    app_version: '1.4.0',
    update_id: null,
    platform: 'android',
    os_version: '15',
    device: 'Pixel 8',
    occurred_at: hoursAgo(1),
  },
];

export function useAppErrors(days: number, includeResolved: boolean, enabled = true) {
  return useQuery({
    queryKey: ['admin-app-errors', days, includeResolved],
    enabled,
    queryFn: async (): Promise<AppErrorGroup[]> => {
      if (isDemoMode) return includeResolved ? demoGroups : demoGroups.filter((g) => !g.resolved_at || g.regressed);
      const { data, error } = await supabase.rpc('admin_app_errors', { p_days: days, p_include_resolved: includeResolved });
      if (error) throw socialError(error);
      return (data ?? []) as AppErrorGroup[];
    },
  });
}

export function useAppErrorSamples(fingerprint: string | null) {
  return useQuery({
    queryKey: ['admin-app-error-samples', fingerprint],
    enabled: !!fingerprint,
    queryFn: async (): Promise<AppErrorSample[]> => {
      if (isDemoMode) return demoSamples;
      const { data, error } = await supabase.rpc('admin_app_error_samples', { p_fingerprint: fingerprint });
      if (error) throw socialError(error);
      return (data ?? []) as AppErrorSample[];
    },
  });
}

export function useResolveAppError() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ fingerprint, resolved }: { fingerprint: string; resolved: boolean }) => {
      if (isDemoMode) return;
      const { error } = await supabase.rpc('admin_resolve_app_error', { p_fingerprint: fingerprint, p_resolved: resolved });
      if (error) throw socialError(error);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-app-errors'] });
      qc.invalidateQueries({ queryKey: ['admin-journal'] });
    },
  });
}
