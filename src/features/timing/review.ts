import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';

/** Pourquoi un temps importé n'est pas encore (ou plus) au classement. */
export type TimingReviewReason = 'top_rank' | 'implausible' | 'reported' | 'admin';

/** Un temps importé à examiner : le plus rapide d'un pilote sur un circuit, avec le record des autres pour juger. */
export type TimingReviewItem = {
  session_id: string;
  pilot_id: string;
  username: string;
  track_id: string;
  track_name: string;
  session_label: string | null;
  session_date: string;
  best_lap_ms: number;
  position: number | null;
  lap_count: number | null;
  kart_category: string | null;
  review_status: 'pending' | 'rejected';
  review_reason: TimingReviewReason | null;
  report_count: number;
  track_record_ms: number | null;
  pilot_sessions: number;
};

/** File d'attente admin : temps importés à valider (top 5, signalés) ou refusés d'office. */
export function useTimingReviewQueue(enabled: boolean) {
  return useQuery({
    queryKey: ['timing', 'review-queue'],
    enabled: enabled && !isDemoMode,
    queryFn: async (): Promise<TimingReviewItem[]> => {
      const { data, error } = await supabase.rpc('admin_timing_review_queue');
      if (error) throw error;
      return (data ?? []) as unknown as TimingReviewItem[];
    },
  });
}

function useRefreshRecords() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['timing'] }),
      queryClient.invalidateQueries({ queryKey: ['leaderboard'] }),
      queryClient.invalidateQueries({ queryKey: ['tracks'] }),
    ]);
}

/** Accepter (le temps entre au classement) ou refuser un temps importé. */
export function useReviewTimingSession() {
  const refresh = useRefreshRecords();
  return useMutation({
    mutationFn: async ({ sessionId, approve, note }: { sessionId: string; approve: boolean; note?: string }) => {
      const { error } = await supabase.rpc('admin_review_timing_session', { p_id: sessionId, p_approve: approve, p_note: note });
      if (error) throw error;
    },
    onSettled: refresh,
  });
}

/** Signaler un temps importé qui compte au classement (le pilote ne sait pas qui a signalé). */
export function useReportTimingSession() {
  return useMutation({
    mutationFn: async ({ sessionId, details }: { sessionId: string; details?: string }) => {
      const { error } = await supabase.rpc('report_timing_session', { p_session_id: sessionId, p_details: details });
      if (error) throw error;
    },
  });
}
