import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';

import type { TimingConnectionStatus } from './api';

export type AdminTimingProvider = { provider: string; enabled: boolean; note: string | null };

export type AdminTimingTrack = {
  id: string;
  name: string;
  city: string | null;
  timing_provider: string | null;
  timing_external_id: string | null;
  timing_sync_enabled: boolean;
  connections: number;
  sessions: number;
};

export type AdminTimingConnection = {
  id: string;
  pilot_id: string;
  username: string;
  track_id: string;
  track_name: string;
  provider: string;
  external_member_id: string;
  status: TimingConnectionStatus;
  last_synced_at: string | null;
  last_error: string | null;
  sessions: number;
  pending: number;
  created_at: string;
};

/** Fournisseurs de chronométrage et leur interrupteur. */
export function useAdminTimingProviders(enabled: boolean) {
  return useQuery({
    queryKey: ['timing', 'admin', 'providers'],
    enabled: enabled && !isDemoMode,
    queryFn: async (): Promise<AdminTimingProvider[]> => {
      const { data, error } = await supabase.from('timing_providers').select('provider, enabled, note').order('provider');
      if (error) throw error;
      return data as AdminTimingProvider[];
    },
  });
}

/** Circuits reliés à un fournisseur, ou trouvés par leur nom pour en relier un. */
export function useAdminTimingTracks(query: string, enabled: boolean) {
  const q = query.trim();
  return useQuery({
    queryKey: ['timing', 'admin', 'tracks', q],
    enabled: enabled && !isDemoMode,
    queryFn: async (): Promise<AdminTimingTrack[]> => {
      const { data, error } = await supabase.rpc('admin_timing_tracks', { p_query: q || undefined });
      if (error) throw error;
      return (data ?? []) as unknown as AdminTimingTrack[];
    },
  });
}

/** Comptes reliés (échecs et suspensions d'abord). */
export function useAdminTimingConnections(enabled: boolean) {
  return useQuery({
    queryKey: ['timing', 'admin', 'connections'],
    enabled: enabled && !isDemoMode,
    queryFn: async (): Promise<AdminTimingConnection[]> => {
      const { data, error } = await supabase.rpc('admin_timing_connections');
      if (error) throw error;
      return (data ?? []) as unknown as AdminTimingConnection[];
    },
  });
}

function useAdminTimingMutation<V>(run: (v: V) => PromiseLike<{ error: { message: string } | null }>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: V) => {
      const { error } = await run(v);
      if (error) throw new Error(error.message);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['timing'] }),
        queryClient.invalidateQueries({ queryKey: ['admin'] }),
        queryClient.invalidateQueries({ queryKey: ['leaderboard'] }),
      ]),
  });
}

export const useSetTimingProvider = () =>
  useAdminTimingMutation(({ provider, enabled }: { provider: string; enabled: boolean }) =>
    supabase.rpc('admin_set_timing_provider', { p_provider: provider, p_enabled: enabled }));

export const useSetTrackTiming = () =>
  useAdminTimingMutation(
    ({ trackId, provider, externalId, syncEnabled }: { trackId: string; provider: string | null; externalId: string | null; syncEnabled: boolean }) =>
      supabase.rpc('admin_set_track_timing', {
        p_track_id: trackId,
        p_provider: provider ?? undefined,
        p_external_id: externalId ?? undefined,
        p_sync_enabled: syncEnabled,
      }));

export const useSuspendTimingConnection = () =>
  useAdminTimingMutation(({ id, suspend }: { id: string; suspend: boolean }) =>
    supabase.rpc('admin_set_timing_connection_suspended', { p_id: id, p_suspend: suspend }));

export const useTransferTimingConnection = () =>
  useAdminTimingMutation(({ id, toPilot }: { id: string; toPilot: string }) =>
    supabase.rpc('admin_transfer_timing_connection', { p_id: id, p_to_pilot: toPilot }));

/** Messages lisibles pour les refus des fonctions admin. */
export function adminTimingError(e: Error): string {
  const m = e.message;
  if (m.includes('External id already used')) return 'Cet identifiant est déjà utilisé par un autre circuit.';
  if (m.includes('Track has connections')) return 'Des pilotes sont reliés à ce circuit : suspends ou coupe leurs liaisons d’abord.';
  if (m.includes('Target pilot already linked')) return 'Ce pilote a déjà une liaison sur ce circuit.';
  if (m.includes('Invalid target pilot')) return 'Pilote cible invalide.';
  return m;
}
