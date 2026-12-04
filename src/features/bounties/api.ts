import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { socialError } from '@/features/social/errors';
import { demoProfile, demoTrackDetails, isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';
import type { RankTier } from '@/types/models';

/** Défi sponsorisé d'un karting : « Bats 42.500 s ce mois-ci » avec un lot à la clé. */
export type TrackBounty = {
  id: string;
  track_id: string;
  track_name: string;
  track_city: string;
  track_postal_code: string | null;
  title: string;
  description: string | null;
  target_ms: number;
  starts_at: string;
  ends_at: string;
  prize: string;
  /** null : tous les pilotes qui battent le temps gagnent. */
  max_winners: number | null;
  /** Le lot se retire avec un code (sinon le pilote montre l'écran à l'accueil). */
  has_code: boolean;
  created_at: string;
  qualifiers: number;
  winners: number;
  /** Mon meilleur tour certifié sur le circuit pendant le défi. */
  my_best_ms: number | null;
  my_position: number | null;
  i_won: boolean;
  i_claimed: boolean;
};

export type BountyQualifier = {
  position: number;
  pilot_id: string;
  username: string;
  avatar_url: string | null;
  rank: RankTier;
  lap_ms: number;
  qualified_at: string;
  is_winner: boolean;
  /** Visibles des seuls admins du karting. */
  claimed_at: string | null;
  handed_at: string | null;
};

export type BountyInput = {
  title: string;
  description: string;
  target_ms: number;
  starts_at: string | null;
  ends_at: string;
  prize: string;
  prize_code: string;
  max_winners: number | null;
};

export type BountyState = 'upcoming' | 'running' | 'ended';

export function bountyState(b: Pick<TrackBounty, 'starts_at' | 'ends_at'>, now = Date.now()): BountyState {
  if (new Date(b.starts_at).getTime() > now) return 'upcoming';
  return new Date(b.ends_at).getTime() > now ? 'running' : 'ended';
}

/** Un gagnant récupère son lot jusqu'à 30 jours après la fin du défi (même règle que claim_bounty_prize). */
export const prizeClaimable = (b: Pick<TrackBounty, 'ends_at'>, now = Date.now()) =>
  now - new Date(b.ends_at).getTime() < 30 * 86_400_000;

/** Lots encore disponibles (null : illimité). */
export const prizesLeft = (b: Pick<TrackBounty, 'max_winners' | 'winners'>) =>
  b.max_winners === null ? null : Math.max(0, b.max_winners - b.winners);

// ---------- Mode démo ----------
const inDays = (days: number, hour = 20) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
type DemoBounty = Omit<TrackBounty, 'track_name' | 'track_city' | 'track_postal_code' | 'qualifiers' | 'winners' | 'my_best_ms' | 'my_position' | 'i_won' | 'i_claimed' | 'has_code'> & {
  prize_code: string | null;
  board: Omit<BountyQualifier, 'position' | 'is_winner'>[];
};
let demoSeq = 0;
const demoBounties: DemoBounty[] = [
  {
    id: 'bo-1', track_id: 't1', title: 'Passe sous les 42.500 s', target_ms: 42_500,
    description: 'Sur le tracé principal en 270cc, chrono certifié par ticket via le Time Attack de l’appli.',
    starts_at: inDays(-6, 9), ends_at: inDays(24, 23), prize: 'Une session de 10 min offerte', max_winners: 5,
    created_at: inDays(-6, 9), prize_code: 'SUB425',
    board: [
      { pilot_id: 'p1', username: 'TurboLéa', avatar_url: null, rank: 'argent', lap_ms: 42_312, qualified_at: inDays(-4, 18), claimed_at: null, handed_at: null },
      { pilot_id: 'p3', username: 'ApexHunter', avatar_url: null, rank: 'or', lap_ms: 41_980, qualified_at: inDays(-2, 21), claimed_at: null, handed_at: null },
    ],
  },
  {
    id: 'bo-2', track_id: 't2', title: 'Record du mois : 58.900 s', target_ms: 58_900,
    description: null, starts_at: inDays(3, 10), ends_at: inDays(33, 23), prize: 'Un casque Kart Rivals', max_winners: 1,
    created_at: inDays(-1, 10), prize_code: null, board: [],
  },
];

function demoView(b: DemoBounty): TrackBounty {
  const track = demoTrackDetails.find((t) => t.id === b.track_id);
  const board = demoBoard(b);
  const me = board.find((q) => q.pilot_id === demoProfile.id);
  return {
    id: b.id, track_id: b.track_id, track_name: track?.name ?? 'Circuit', track_city: track?.city ?? '',
    track_postal_code: track?.postal_code ?? null, title: b.title, description: b.description, target_ms: b.target_ms,
    starts_at: b.starts_at, ends_at: b.ends_at, prize: b.prize, max_winners: b.max_winners, has_code: !!b.prize_code,
    created_at: b.created_at, qualifiers: board.length, winners: board.filter((q) => q.is_winner).length,
    my_best_ms: me?.lap_ms ?? null, my_position: me?.position ?? null, i_won: !!me?.is_winner, i_claimed: !!me?.claimed_at,
  };
}

function demoBoard(b: DemoBounty): BountyQualifier[] {
  return [...b.board]
    .sort((x, y) => x.qualified_at.localeCompare(y.qualified_at))
    .map((q, i) => ({ ...q, position: i + 1, is_winner: b.max_winners === null || i < b.max_winners }));
}

// ---------- Lecture ----------
/** Défis en cours, à venir et terminés depuis moins de 30 jours (tous circuits ou un seul). */
export function useTrackBounties(trackId?: string) {
  return useQuery({
    // Sous « elo-history » : rafraîchi à chaque chrono validé, comme les records.
    queryKey: ['elo-history', 'bounties', trackId ?? 'all'],
    queryFn: async (): Promise<TrackBounty[]> => {
      if (isDemoMode) {
        return demoBounties
          .filter((b) => !trackId || b.track_id === trackId)
          .map(demoView)
          .sort((a, b) => order(a) - order(b) || a.ends_at.localeCompare(b.ends_at));
      }
      const { data, error } = await supabase.rpc('track_bounties_list', { p_track_id: trackId ?? null });
      if (error) throw socialError(error);
      return data as TrackBounty[];
    },
  });
}
const order = (b: TrackBounty) => ({ running: 0, upcoming: 1, ended: 2 })[bountyState(b)];

export function useTrackBounty(id: string | undefined) {
  const all = useTrackBounties();
  return { ...all, data: all.data ? (all.data.find((b) => b.id === id) ?? null) : undefined };
}

export function useBountyQualifiers(id: string | undefined) {
  return useQuery({
    queryKey: ['elo-history', 'bounty-qualifiers', id],
    enabled: !!id,
    queryFn: async (): Promise<BountyQualifier[]> => {
      if (isDemoMode) {
        const b = demoBounties.find((x) => x.id === id);
        return b ? demoBoard(b) : [];
      }
      const { data, error } = await supabase.rpc('bounty_qualifiers', { p_id: id });
      if (error) throw socialError(error);
      return data as BountyQualifier[];
    },
  });
}

/** Code de retrait du lot, pour le formulaire (admins du karting). */
export function useManagedBountyCode(id: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['bounty-code', id],
    enabled: !!id && enabled,
    queryFn: async (): Promise<string> => {
      if (isDemoMode) return demoBounties.find((b) => b.id === id)?.prize_code ?? '';
      const { data, error } = await supabase.rpc('manage_track_bounty', { p_id: id });
      if (error) throw socialError(error);
      return (data as string | null) ?? '';
    },
  });
}

// ---------- Actions ----------
function useInvalidateBounties() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['elo-history', 'bounties'] }),
      queryClient.invalidateQueries({ queryKey: ['elo-history', 'bounty-qualifiers'] }),
      queryClient.invalidateQueries({ queryKey: ['bounty-code'] }),
    ]);
}

/** Gagnant : affiche le code de retrait (null : montrer l'écran à l'accueil). */
export function useClaimBountyPrize() {
  const invalidate = useInvalidateBounties();
  return useMutation({
    mutationFn: async (id: string): Promise<string | null> => {
      if (isDemoMode) {
        const b = demoBounties.find((x) => x.id === id);
        const me = b?.board.find((q) => q.pilot_id === demoProfile.id);
        if (!b || !me) throw new Error('Tu n’as pas gagné ce défi.');
        me.claimed_at ??= new Date().toISOString();
        return b.prize_code;
      }
      const { data, error } = await supabase.rpc('claim_bounty_prize', { p_id: id });
      if (error) throw socialError(error);
      return data as string | null;
    },
    onSuccess: invalidate,
  });
}

export function useSaveBounty(trackId: string) {
  const invalidate = useInvalidateBounties();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: BountyInput }): Promise<string> => {
      if (isDemoMode) {
        const now = new Date().toISOString();
        const fields = {
          title: input.title.trim(),
          description: input.description.trim() || null,
          target_ms: input.target_ms,
          ends_at: input.ends_at,
          prize: input.prize.trim(),
          prize_code: input.prize_code.trim().toUpperCase() || null,
          max_winners: input.max_winners,
        };
        const existing = demoBounties.find((b) => b.id === id);
        if (existing) {
          Object.assign(existing, fields);
          return existing.id;
        }
        const newId = `bo-new-${++demoSeq}`;
        const startsAt = input.starts_at && input.starts_at > now ? input.starts_at : now;
        demoBounties.push({ id: newId, track_id: trackId, starts_at: startsAt, created_at: now, board: [], ...fields });
        return newId;
      }
      const { data, error } = await supabase.rpc('save_track_bounty', { p_track_id: trackId, p_data: input, p_id: id ?? null });
      if (error) throw socialError(error);
      return data as string;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteBounty() {
  const invalidate = useInvalidateBounties();
  return useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) {
        const i = demoBounties.findIndex((b) => b.id === id);
        if (i >= 0 && demoBounties[i].board.length > 0) throw new Error('Des pilotes ont déjà battu le temps : ce défi ne peut plus être supprimé.');
        if (i >= 0) demoBounties.splice(i, 1);
        return;
      }
      const { error } = await supabase.rpc('delete_track_bounty', { p_id: id });
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

/** Le karting note qu'il a remis le lot (ou annule). */
export function useSetPrizeHanded() {
  const invalidate = useInvalidateBounties();
  return useMutation({
    mutationFn: async ({ id, pilotId, handed }: { id: string; pilotId: string; handed: boolean }) => {
      if (isDemoMode) {
        const q = demoBounties.find((b) => b.id === id)?.board.find((x) => x.pilot_id === pilotId);
        if (q) {
          q.claimed_at ??= new Date().toISOString();
          q.handed_at = handed ? new Date().toISOString() : null;
        }
        return;
      }
      const { error } = await supabase.rpc('set_bounty_prize_handed', { p_id: id, p_pilot: pilotId, p_handed: handed });
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}
