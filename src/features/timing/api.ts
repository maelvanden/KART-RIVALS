import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/auth-provider';
import { isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';

import { toImportRow, type TimingProviderId, type TimingSession } from './types';

/** Circuit relié à un fournisseur de chronométrage (colonnes `tracks.timing_*`). Les autres sont « incompatibles ». */
export type TimingTrack = {
  id: string;
  name: string;
  city: string | null;
  postal_code: string | null;
  timing_provider: TimingProviderId;
  timing_external_id: string;
};

export type TimingConnectionStatus = 'active' | 'error' | 'disconnected' | 'suspended';

export type TimingConnection = {
  id: string;
  provider: TimingProviderId;
  track_id: string;
  external_center_id: string;
  status: TimingConnectionStatus;
  last_synced_at: string | null;
  last_error: string | null;
  track: { name: string; city: string | null } | null;
};

/** Session importée, telle que l'app l'affiche. Toujours « non certifiée » tant que le serveur ne la contrôle pas. */
export type ImportedSession = {
  id: string;
  connection_id: string;
  session_label: string | null;
  session_date: string;
  best_lap_ms: number;
  position: number | null;
  lap_count: number | null;
  kart_category: string | null;
  /** Temps de chaque tour, seulement quand le circuit les donne (dernière course). */
  laps_ms: number[] | null;
  verification: 'self_reported' | 'provider_verified';
  /** Contrôle avant classement : accepté (compte), en attente d'un admin, ou refusé. */
  review_status: 'approved' | 'pending' | 'rejected';
  review_reason: 'top_rank' | 'implausible' | 'reported' | 'admin' | null;
  duplicate_of_time_attack_id: string | null;
};

export const PROVIDER_LABELS: Record<TimingProviderId, string> = { apex: 'Apex Timing' };

/** Circuits dont le fournisseur de chronométrage est connu, activé, et dont la synchronisation n'est pas coupée. */
export function useTimingTracks() {
  return useQuery({
    queryKey: ['timing', 'tracks'],
    staleTime: 60_000,
    queryFn: async (): Promise<TimingTrack[]> => {
      if (isDemoMode) return [];
      // Un fournisseur coupé par l'équipe n'a plus aucun circuit proposé.
      const providers = await supabase.from('timing_providers').select('provider').eq('enabled', true);
      if (providers.error) throw providers.error;
      const enabled = (providers.data ?? []).map((p) => p.provider);
      if (enabled.length === 0) return [];
      const { data, error } = await supabase
        .from('tracks')
        .select('id, name, city, postal_code, timing_provider, timing_external_id')
        .in('timing_provider', enabled)
        .eq('timing_sync_enabled', true)
        .order('name');
      if (error) throw error;
      return data as TimingTrack[];
    },
  });
}

/** Message lisible pour une erreur renvoyée par les fonctions de liaison et d'import. */
export function timingErrorMessage(e: unknown): string {
  const raw = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : '';
  if (raw.includes('Member already linked')) {
    return 'Ce compte du circuit est déjà relié à un autre compte Kart Rivals. Si c’est bien le tien, contacte le support : l’équipe peut transférer la liaison.';
  }
  if (raw.includes('Connection suspended')) return 'Cette liaison a été suspendue par l’équipe. Contacte le support.';
  if (raw.includes('Provider disabled') || raw.includes('Track sync disabled')) {
    return 'La synchronisation des chronos est momentanément coupée pour ce circuit. Réessaie plus tard.';
  }
  if (raw.includes('Track not compatible')) return 'Ce circuit n’est pas (ou plus) compatible avec la synchronisation.';
  return raw ? `Enregistrement impossible : ${raw}` : 'Enregistrement impossible.';
}

/** Circuits reliés du pilote (les liaisons coupées n'apparaissent plus). */
export function useTimingConnections() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['timing', 'connections', userId],
    enabled: !!userId,
    queryFn: async (): Promise<TimingConnection[]> => {
      if (isDemoMode) return [];
      const { data, error } = await supabase
        .from('timing_connections')
        .select('id, provider, track_id, external_center_id, status, last_synced_at, last_error, track:tracks (name, city)')
        .neq('status', 'disconnected')
        .order('created_at');
      if (error) throw error;
      return data as unknown as TimingConnection[];
    },
  });
}

/** Sessions importées (les plus récentes d'abord), pour les compteurs et le meilleur temps de chaque circuit. */
export function useImportedSessions() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['timing', 'sessions', userId],
    enabled: !!userId,
    queryFn: async (): Promise<ImportedSession[]> => {
      if (isDemoMode) return [];
      const { data, error } = await supabase
        .from('timing_sessions')
        .select('id, connection_id, session_label, session_date, best_lap_ms, position, lap_count, kart_category, laps_ms, verification, review_status, review_reason, duplicate_of_time_attack_id')
        .order('session_date', { ascending: false })
        .limit(1000);
      if (error) throw error;
      return data as ImportedSession[];
    },
  });
}

export type TimingSummary = { count: number; bestLapMs: number | null; lastSessionDate: string | null };

/** Compteurs d'une liaison : nombre de sessions, meilleur temps, session la plus récente. */
export function summarize(sessions: ImportedSession[], connectionId: string): TimingSummary {
  const mine = sessions.filter((s) => s.connection_id === connectionId);
  return {
    count: mine.length,
    bestLapMs: mine.length ? Math.min(...mine.map((s) => s.best_lap_ms)) : null,
    lastSessionDate: mine.reduce<string | null>((last, s) => (!last || s.session_date > last ? s.session_date : last), null),
  };
}

const CHUNK = 100;

export type ImportInput = {
  provider: TimingProviderId;
  trackId: string;
  centerId: string;
  memberId: string;
  sessions: TimingSession[];
};
export type ImportResult = { inserted: number; updated: number; skipped: number };

function useInvalidateTiming() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['timing'] });
}

/** Relie le circuit (si ce n'est pas déjà fait) puis importe les sessions, par lots. Relancer ne crée aucun doublon. */
export function useImportTiming() {
  const invalidate = useInvalidateTiming();
  return useMutation({
    mutationFn: async (input: ImportInput): Promise<ImportResult & { connectionId: string }> => {
      const link = await supabase.rpc('link_timing_provider', {
        p_provider: input.provider,
        p_track_id: input.trackId,
        p_center_id: input.centerId,
        p_member_id: input.memberId,
      });
      if (link.error) throw link.error;
      const connectionId = (link.data as { id: string }).id;
      const total: ImportResult = { inserted: 0, updated: 0, skipped: 0 };
      const rows = input.sessions.map(toImportRow);
      // Même sans session à importer, un appel est fait : il enregistre la synchronisation.
      for (let i = 0; i === 0 || i < rows.length; i += CHUNK) {
        const res = await supabase.rpc('import_timing_sessions', { p_connection_id: connectionId, p_sessions: rows.slice(i, i + CHUNK) });
        if (res.error) {
          await supabase.rpc('report_timing_error', { p_connection_id: connectionId, p_error: res.error.message.slice(0, 200) });
          throw res.error;
        }
        const r = res.data as ImportResult;
        total.inserted += r.inserted;
        total.updated += r.updated;
        total.skipped += r.skipped;
      }
      return { ...total, connectionId };
    },
    onSettled: invalidate,
  });
}

/** Enregistre un échec de lecture (page changée, délai dépassé…) sur la liaison, visible dans la liste des circuits. */
export function useReportTimingError() {
  const invalidate = useInvalidateTiming();
  return useMutation({
    mutationFn: async ({ connectionId, error }: { connectionId: string; error: string }) => {
      const { error: e } = await supabase.rpc('report_timing_error', { p_connection_id: connectionId, p_error: error.slice(0, 200) });
      if (e) throw e;
    },
    onSettled: invalidate,
  });
}

/** Coupe la liaison ; avec `deleteData`, supprime aussi les chronos importés. */
export function useDisconnectTiming() {
  const invalidate = useInvalidateTiming();
  return useMutation({
    mutationFn: async ({ connectionId, deleteData }: { connectionId: string; deleteData: boolean }) => {
      const { error } = await supabase.rpc('disconnect_timing', { p_connection_id: connectionId, p_delete_data: deleteData });
      if (error) throw error;
    },
    onSettled: invalidate,
  });
}
