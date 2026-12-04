import { FunctionsHttpError } from '@supabase/supabase-js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ago, demo, later, logDemo } from '@/features/admin/panel/demo-store';
import { rpc, useInvalidate } from '@/features/admin/panel/shared';
import { socialError } from '@/features/social/errors';
import { demoProfile, isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';
import type { RankTier, ReportReason } from '@/types/models';

/** Panel admin : pilotes (liste, fiche, sanctions, avertissements, notes internes, réinitialisation, ELO). */

export type PilotFilter = 'all' | 'reported' | 'restricted' | 'recent';

export type AdminPilotRow = {
  id: string;
  username: string;
  avatar_url: string | null;
  elo: number;
  rank: RankTier;
  created_at: string;
  suspended_until: string | null;
  banned_at: string | null;
  open_reports: number;
  total_reports: number;
  is_admin: boolean;
};

export type AdminPilotDetail = {
  id: string;
  username: string;
  avatar_url: string | null;
  elo: number;
  rank: RankTier;
  created_at: string;
  kart_number: number | null;
  home_track: string | null;
  suspended_until: string | null;
  banned_at: string | null;
  moderation_reason: string | null;
  is_admin: boolean;
  verified_revoked: boolean;
  validated_sessions: number;
  matches: number;
  wins: number;
  races: number;
  posts: number;
  messages: number;
  last_activity: string | null;
  reports: { id: string; reason: ReportReason; details: string | null; status: string; created_at: string; reporter: string | null }[];
  actions: { action: string; details: Record<string, unknown> | null; created_at: string; admin: string | null }[];
  warnings?: { id: string; message: string; created_at: string; acknowledged_at: string | null; admin: string | null }[];
  /** Dates de toutes ses suspensions, la plus récente d'abord. */
  suspensions?: string[];
};

export type PendingWarning = { id: string; message: string; created_at: string; number: number };

export type ModerationAction = 'suspend' | 'unsuspend' | 'ban' | 'unban' | 'revoke_verified' | 'restore_verified';

export type AccountStatus = { suspended_until: string | null; banned_at: string | null; reason: string | null };

export function useAdminPilots(query: string, filter: PilotFilter) {
  return useQuery({
    queryKey: ['admin-pilots', query.trim(), filter],
    queryFn: async (): Promise<AdminPilotRow[]> => {
      if (isDemoMode) {
        const q = query.trim().toLowerCase();
        return demo.pilots
          .filter((p) => !q || p.username.toLowerCase().includes(q))
          .filter((p) =>
            filter === 'reported'
              ? p.open_reports > 0
              : filter === 'restricted'
                ? !!(p.banned_at || p.suspended_until)
                : filter === 'recent'
                  ? Date.now() - Date.parse(p.created_at) < 7 * 86_400_000
                  : true,
          )
          .map((p) => ({ ...p }));
      }
      return rpc<AdminPilotRow[]>('admin_search_pilots', { p_query: query.trim() || null, p_filter: filter });
    },
  });
}

export function useAdminPilot(id: string | undefined) {
  return useQuery({
    queryKey: ['admin-pilot', id],
    enabled: !!id,
    queryFn: async (): Promise<AdminPilotDetail> => {
      if (isDemoMode) {
        const p = demo.pilots.find((x) => x.id === id);
        if (!p) throw new Error('Pilote introuvable.');
        return {
          ...p,
          kart_number: 27,
          home_track: 'SpeedPark Angers',
          moderation_reason: demo.reasons[p.id] ?? null,
          verified_revoked: !!demo.revoked[p.id],
          validated_sessions: p.id === 'p3' ? 4 : 1,
          matches: 23,
          wins: 12,
          races: 6,
          posts: 18,
          messages: 140,
          last_activity: ago(90),
          reports:
            p.total_reports > 0
              ? [{ id: 'r1', reason: 'harassment', details: 'Insultes après la course de samedi.', status: 'open', created_at: ago(45), reporter: 'TurboLéa' }]
              : [],
          warnings: [...(demo.warnings[p.id] ?? [])],
          actions: demo.actions
            .filter((a) => a.pilot === p.username)
            .map((a) => ({ action: a.action, details: a.details, created_at: a.created_at, admin: a.admin })),
        };
      }
      return rpc<AdminPilotDetail>('admin_pilot_detail', { p_profile: id });
    },
  });
}

export function useModeratePilot() {
  const invalidate = useInvalidate('admin-pilots', 'admin-pilot', 'admin-stats', 'admin-actions', 'verified-pilots');
  return useMutation({
    mutationFn: async ({ pilotId, action, days, reason }: { pilotId: string; action: ModerationAction; days?: number; reason?: string }) => {
      if (isDemoMode) {
        const p = demo.pilots.find((x) => x.id === pilotId);
        if (!p) return;
        if ((action === 'suspend' || action === 'ban') && p.is_admin) throw new Error('Retire d’abord son rôle d’admin appli.');
        if (action === 'suspend') p.suspended_until = later(days ?? 1);
        if (action === 'unsuspend') p.suspended_until = null;
        if (action === 'ban') p.banned_at = new Date().toISOString();
        if (action === 'unban') {
          p.banned_at = null;
          p.suspended_until = null;
        }
        if (action === 'revoke_verified') demo.revoked[p.id] = true;
        if (action === 'restore_verified') demo.revoked[p.id] = false;
        if (action === 'suspend' || action === 'ban') demo.reasons[p.id] = reason?.trim() || null;
        logDemo(action, p.username, null, { days, reason });
        return;
      }
      await rpc('admin_moderate_pilot', { p_profile: pilotId, p_action: action, p_days: days ?? null, p_reason: reason?.trim() || null });
    },
    onSuccess: invalidate,
  });
}

export type ResetWhat = 'username' | 'avatar' | 'both';

export type ResetResult = { username: string | null; avatar_removed: boolean; files_ok: boolean };

const RESET_ERRORS: Record<string, string> = {
  UNAUTHORIZED: 'Ta session a expiré : reconnecte-toi puis réessaie.',
  FORBIDDEN: 'Tu ne peux pas modifier ce profil (le profil d’un admin appli est réservé aux admins).',
  NOT_FOUND: 'Pilote introuvable.',
  REASON_REQUIRED: 'Indique le motif (3 caractères minimum) : le pilote le reçoit.',
  BAD_REQUEST: 'Demande invalide.',
};

/**
 * Réinitialise le pseudo et/ou la photo d'un pilote (Edge Function admin-reset-profile : la base décide, trace et
 * prévient le pilote, puis la fonction efface les fichiers du stockage public). Ouvert à l'équipe.
 */
export function useResetPilotProfile() {
  const invalidate = useInvalidate('admin-pilot', 'admin-pilots', 'admin-actions', 'admin-journal', 'pilot', 'profile', 'leaderboard', 'nearby');
  return useMutation({
    mutationFn: async ({ pilotId, what, reason }: { pilotId: string; what: ResetWhat; reason: string }): Promise<ResetResult> => {
      if (reason.trim().length < 3) throw new Error(RESET_ERRORS.REASON_REQUIRED);
      if (isDemoMode) {
        const p = demo.pilots.find((x) => x.id === pilotId);
        if (!p) throw new Error(RESET_ERRORS.NOT_FOUND);
        if (p.is_admin && what !== 'avatar') throw new Error(RESET_ERRORS.FORBIDDEN);
        const before = p.username;
        let username: string | null = null;
        if (what !== 'avatar') {
          username = `Pilote${String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0')}`;
          p.username = username;
          logDemo('reset_username', username, null, { before, after: username, reason: reason.trim() });
        }
        if (what !== 'username') {
          logDemo('reset_avatar', p.username, null, { had_photo: !!p.avatar_url, reason: reason.trim() });
          p.avatar_url = null;
        }
        return { username, avatar_removed: what !== 'username', files_ok: true };
      }
      const { data, error } = await supabase.functions.invoke('admin-reset-profile', { body: { pilot_id: pilotId, what, reason: reason.trim() } });
      if (error instanceof FunctionsHttpError) {
        const body = (await (error.context as Response).json().catch(() => null)) as { code?: string } | null;
        throw new Error(RESET_ERRORS[body?.code ?? ''] ?? 'La réinitialisation a échoué, réessaie dans un instant.');
      }
      if (error) throw new Error('Connexion impossible, vérifie ton réseau puis réessaie.');
      return data as ResetResult;
    },
    onSuccess: invalidate,
  });
}

export function useSetElo() {
  const invalidate = useInvalidate('admin-pilots', 'admin-pilot', 'admin-actions', 'profile', 'leaderboard');
  return useMutation({
    mutationFn: async ({ pilotId, elo, reason }: { pilotId: string; elo: number; reason?: string }) => {
      if (!Number.isInteger(elo) || elo < 0 || elo > 4000) throw new Error('ELO invalide (entre 0 et 4000).');
      if (isDemoMode) {
        const p = demo.pilots.find((x) => x.id === pilotId);
        if (p) {
          logDemo('set_elo', p.username, null, { before: p.elo, after: elo, reason });
          p.elo = elo;
        }
        return;
      }
      await rpc('admin_set_elo', { p_profile: pilotId, p_elo: elo, p_reason: reason?.trim() || null });
    },
    onSuccess: invalidate,
  });
}

// Circuits

export function useWarnPilot() {
  const invalidate = useInvalidate('admin-pilot', 'admin-actions');
  return useMutation({
    mutationFn: async ({ pilotId, message }: { pilotId: string; message: string }): Promise<number> => {
      if (message.trim().length < 5) throw new Error('Écris le message de l’avertissement (5 caractères minimum).');
      if (isDemoMode) {
        const p = demo.pilots.find((x) => x.id === pilotId);
        const list = (demo.warnings[pilotId] ??= []);
        list.unshift({ id: `w-${Date.now()}`, message: message.trim(), created_at: new Date().toISOString(), acknowledged_at: null, admin: demoProfile.username });
        logDemo('warn', p?.username ?? null, null, { number: list.length, reason: message.trim() });
        return list.length;
      }
      return rpc<number>('admin_warn_pilot', { p_profile: pilotId, p_message: message.trim() });
    },
    onSuccess: invalidate,
  });
}

// Notes internes (jamais visibles du pilote)

export type PilotNote = { id: string; body: string; created_at: string; author: string | null; mine: boolean };

const demoNotes: Record<string, PilotNote[]> = {
  p4: [{ id: 'n1', body: 'Déjà prévenu oralement au circuit par le gérant de SpeedPark.', created_at: ago(60 * 24 * 5), author: 'Admin', mine: false }],
};

export function usePilotNotes(pilotId: string | undefined) {
  return useQuery({
    queryKey: ['admin-pilot-notes', pilotId],
    enabled: !!pilotId,
    queryFn: async (): Promise<PilotNote[]> => {
      if (isDemoMode) return [...(demoNotes[pilotId!] ?? [])];
      return rpc<PilotNote[]>('admin_pilot_notes', { p_profile: pilotId });
    },
  });
}

export function useAddPilotNote() {
  const invalidate = useInvalidate('admin-pilot-notes');
  return useMutation({
    mutationFn: async ({ pilotId, body }: { pilotId: string; body: string }) => {
      if (body.trim().length < 2) throw new Error('Écris la note (2 caractères minimum).');
      if (isDemoMode) {
        (demoNotes[pilotId] ??= []).unshift({
          id: `n-${Date.now()}`,
          body: body.trim(),
          created_at: new Date().toISOString(),
          author: demoProfile.username,
          mine: true,
        });
        return;
      }
      await rpc('admin_add_pilot_note', { p_profile: pilotId, p_body: body.trim() });
    },
    onSuccess: invalidate,
  });
}

export function useDeletePilotNote() {
  const invalidate = useInvalidate('admin-pilot-notes');
  return useMutation({
    mutationFn: async ({ pilotId, id }: { pilotId: string; id: string }) => {
      if (isDemoMode) {
        demoNotes[pilotId] = (demoNotes[pilotId] ?? []).filter((n) => n.id !== id);
        return;
      }
      await rpc('admin_delete_pilot_note', { p_id: id });
    },
    onSuccess: invalidate,
  });
}

/** Avertissement officiel pas encore lu par le pilote connecté (affiché à l'ouverture de l'appli). */
export function useMyPendingWarning(userId: string | null | undefined) {
  return useQuery({
    queryKey: ['pending-warning', userId],
    enabled: !!userId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<PendingWarning | null> => {
      if (isDemoMode) return null;
      const { data, error } = await supabase.rpc('my_pending_warning');
      if (error) throw error;
      return (data as PendingWarning | null) ?? null;
    },
  });
}

export function useAcknowledgeWarning() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) return;
      const { error } = await supabase.rpc('acknowledge_warning', { p_id: id });
      if (error) throw socialError(error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['pending-warning'] }),
  });
}

// Résultats : litiges, Time Attack suspects, annulations

export function useAccountStatus(userId: string | null | undefined) {
  return useQuery({
    queryKey: ['account-status', userId],
    enabled: !!userId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<AccountStatus | null> => {
      if (isDemoMode) return null;
      const { data, error } = await supabase.rpc('my_account_status');
      if (error) throw error;
      return data as AccountStatus | null;
    },
  });
}
