import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { demoConfig, demoRounds, demoSeason, type PrlStanding } from '@/features/prl/api';
import { socialError } from '@/features/social/errors';
import { TEAM_COLORS } from '@/features/social/colors';
import { isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';
import {
  parseLapTime,
  pointsFor,
  type ResultRow,
  type ResultStatus,
} from '@/features/prl/results-utils';

export type PrlTeam = { id: string; season_id: string; name: string; color: string };

/** Un résultat avec ses points et le contexte de la manche (vue prl_results_scored). */
export type PrlScoredResult = {
  id: string;
  round_id: string;
  season_id: string;
  season_name: string;
  round_no: number;
  round_title: string;
  circuit: string | null;
  starts_at: string;
  driver_name: string;
  profile_id: string | null;
  team_id: string | null;
  team_name: string | null;
  team_color: string | null;
  position: number;
  status: ResultStatus;
  best_lap_ms: number | null;
  points: number;
  fastest_lap: boolean;
};

export type PrlDriverRow = {
  season_id: string;
  driver_name: string;
  profile_id: string | null;
  team_name: string | null;
  team_color: string | null;
  points: number;
  wins: number;
  podiums: number;
  fastest_laps: number;
  rounds_played: number;
};

export type PrlTeamRow = {
  season_id: string;
  team_id: string;
  name: string;
  color: string;
  points: number;
  wins: number;
  podiums: number;
  drivers: number;
};

const KEY = ['prl'];

// ---------- Mode démo ----------
type DemoResult = { round_id: string; driver_name: string; team: string; best_lap_ms: number | null; status: ResultStatus };
const demoTeams: PrlTeam[] = [
  { id: 'tm-1', season_id: demoSeason.id, name: 'Red Bull', color: '#3D8BFF' },
  { id: 'tm-2', season_id: demoSeason.id, name: 'Ferrari', color: '#FF3B5C' },
  { id: 'tm-3', season_id: demoSeason.id, name: 'McLaren', color: '#FF6B1A' },
];
const demoResults: DemoResult[] = [
  { round_id: 'prl-r1', driver_name: 'Apex Hunter', team: 'Red Bull', best_lap_ms: 83456, status: 'finished' },
  { round_id: 'prl-r1', driver_name: 'Late Braker', team: 'Ferrari', best_lap_ms: 83210, status: 'finished' },
  { round_id: 'prl-r1', driver_name: 'Slipstream', team: 'McLaren', best_lap_ms: 84002, status: 'finished' },
  { round_id: 'prl-r1', driver_name: 'Kerb Rider', team: 'Ferrari', best_lap_ms: null, status: 'dnf' },
];

function demoScored(): PrlScoredResult[] {
  const out: PrlScoredResult[] = [];
  for (const round of demoRounds) {
    const rows = demoResults.filter((r) => r.round_id === round.id);
    const laps = rows.filter((r) => r.status === 'finished' && r.best_lap_ms).map((r) => r.best_lap_ms!);
    const fastest = laps.length ? Math.min(...laps) : null;
    rows.forEach((r, i) => {
      const team = demoTeams.find((t) => t.name.toLowerCase() === r.team.toLowerCase());
      out.push({
        id: `${r.round_id}-${i}`,
        round_id: r.round_id,
        season_id: round.season_id,
        season_name: demoSeason.name,
        round_no: round.round_no,
        round_title: round.title,
        circuit: round.circuit,
        starts_at: round.starts_at,
        driver_name: r.driver_name,
        profile_id: null,
        team_id: team?.id ?? null,
        team_name: team?.name ?? null,
        team_color: team?.color ?? null,
        position: i + 1,
        status: r.status,
        best_lap_ms: r.best_lap_ms,
        points: pointsFor(i + 1, r.status, demoConfig.points_scale),
        fastest_lap: r.status === 'finished' && !!r.best_lap_ms && r.best_lap_ms === fastest,
      });
    });
  }
  return out;
}

function aggregateDrivers(scored: PrlScoredResult[], seasonId: string): PrlDriverRow[] {
  const byName = new Map<string, PrlScoredResult[]>();
  scored.filter((r) => r.season_id === seasonId).forEach((r) => byName.set(r.driver_name, [...(byName.get(r.driver_name) ?? []), r]));
  return [...byName.entries()].map(([name, rows]) => {
    const latest = [...rows].sort((a, b) => b.starts_at.localeCompare(a.starts_at)).find((r) => r.team_name);
    return {
      season_id: seasonId,
      driver_name: name,
      profile_id: rows.find((r) => r.profile_id)?.profile_id ?? null,
      team_name: latest?.team_name ?? null,
      team_color: latest?.team_color ?? null,
      points: rows.reduce((n, r) => n + r.points, 0),
      wins: rows.filter((r) => r.status === 'finished' && r.position === 1).length,
      podiums: rows.filter((r) => r.status === 'finished' && r.position <= 3).length,
      fastest_laps: rows.filter((r) => r.fastest_lap).length,
      rounds_played: rows.length,
    };
  });
}

function aggregateTeams(scored: PrlScoredResult[], seasonId: string): PrlTeamRow[] {
  const byTeam = new Map<string, PrlScoredResult[]>();
  scored.filter((r) => r.season_id === seasonId && r.team_id).forEach((r) => byTeam.set(r.team_id!, [...(byTeam.get(r.team_id!) ?? []), r]));
  return [...byTeam.entries()].map(([id, rows]) => ({
    season_id: seasonId,
    team_id: id,
    name: rows[0].team_name!,
    color: rows[0].team_color!,
    points: rows.reduce((n, r) => n + r.points, 0),
    wins: rows.filter((r) => r.status === 'finished' && r.position === 1).length,
    podiums: rows.filter((r) => r.status === 'finished' && r.position <= 3).length,
    drivers: new Set(rows.map((r) => r.driver_name)).size,
  }));
}

const byPoints = <T extends { points: number; wins: number }>(a: T, b: T) => b.points - a.points || b.wins - a.wins;

// ---------- Lecture ----------
/** Classement pilotes calculé à partir des résultats ; à défaut, l'ancien classement saisi à la main. */
export function usePrlDriverStandings(seasonId: string | undefined) {
  return useQuery({
    queryKey: [...KEY, 'driver-standings', seasonId],
    enabled: !!seasonId,
    queryFn: async (): Promise<PrlDriverRow[]> => {
      if (isDemoMode) return aggregateDrivers(demoScored(), seasonId!).sort(byPoints);
      const { data, error } = await supabase
        .from('prl_driver_standings')
        .select('season_id, driver_name, profile_id, team_name, team_color, points, wins, podiums, fastest_laps, rounds_played')
        .eq('season_id', seasonId!)
        .order('points', { ascending: false })
        .order('wins', { ascending: false })
        .limit(200);
      if (error) throw error;
      if (data.length > 0) return data as PrlDriverRow[];
      // Saisons sans résultat : classement manuel d'avant.
      const manual = await supabase
        .from('prl_standings')
        .select('id, season_id, driver_name, profile_id, points, wins, podiums, rounds_played')
        .eq('season_id', seasonId!)
        .order('points', { ascending: false })
        .order('wins', { ascending: false })
        .limit(200);
      if (manual.error) throw manual.error;
      return (manual.data as PrlStanding[]).map((m) => ({
        season_id: m.season_id,
        driver_name: m.driver_name,
        profile_id: m.profile_id,
        team_name: null,
        team_color: null,
        points: m.points,
        wins: m.wins,
        podiums: m.podiums,
        fastest_laps: 0,
        rounds_played: m.rounds_played,
      }));
    },
  });
}

export function usePrlTeamStandings(seasonId: string | undefined) {
  return useQuery({
    queryKey: [...KEY, 'team-standings', seasonId],
    enabled: !!seasonId,
    queryFn: async (): Promise<PrlTeamRow[]> => {
      if (isDemoMode) return aggregateTeams(demoScored(), seasonId!).sort(byPoints);
      const { data, error } = await supabase
        .from('prl_team_standings')
        .select('season_id, team_id, name, color, points, wins, podiums, drivers')
        .eq('season_id', seasonId!)
        .order('points', { ascending: false })
        .order('wins', { ascending: false });
      if (error) throw error;
      return data as PrlTeamRow[];
    },
  });
}

export function usePrlTeams(seasonId: string | undefined) {
  return useQuery({
    queryKey: [...KEY, 'teams', seasonId],
    enabled: !!seasonId,
    queryFn: async (): Promise<PrlTeam[]> => {
      if (isDemoMode) return demoTeams.filter((t) => t.season_id === seasonId);
      const { data, error } = await supabase.from('prl_teams').select('id, season_id, name, color').eq('season_id', seasonId!).order('name');
      if (error) throw error;
      return data;
    },
  });
}

const SCORED_COLUMNS =
  'id, round_id, season_id, season_name, round_no, round_title, circuit, starts_at, driver_name, profile_id, team_id, team_name, team_color, position, status, best_lap_ms, points, fastest_lap';

/** Résultats d'une manche, dans l'ordre d'arrivée. */
export function usePrlRoundResults(roundId: string | undefined) {
  return useQuery({
    queryKey: [...KEY, 'round-results', roundId],
    enabled: !!roundId,
    queryFn: async (): Promise<PrlScoredResult[]> => {
      if (isDemoMode) return demoScored().filter((r) => r.round_id === roundId);
      const { data, error } = await supabase.from('prl_results_scored').select(SCORED_COLUMNS).eq('round_id', roundId!).order('position');
      if (error) throw error;
      return data as PrlScoredResult[];
    },
  });
}

/** Historique d'un pilote : tous ses résultats, toutes saisons, du plus récent au plus ancien. */
export function usePrlDriverHistory(driverName: string | undefined) {
  return useQuery({
    queryKey: [...KEY, 'driver-history', driverName],
    enabled: !!driverName,
    queryFn: async (): Promise<PrlScoredResult[]> => {
      if (isDemoMode) return demoScored().filter((r) => r.driver_name === driverName).sort((a, b) => b.starts_at.localeCompare(a.starts_at));
      const { data, error } = await supabase
        .from('prl_results_scored')
        .select(SCORED_COLUMNS)
        .ilike('driver_name', driverName!.replace(/[\\%_]/g, '\\$&'))
        .order('starts_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as PrlScoredResult[];
    },
  });
}

// ---------- Gestion (admins appli) ----------
function useInvalidate() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: KEY });
}

/** Remplace tous les résultats d'une manche (saisie ou import) ; les écuries inconnues sont créées. */
export function useReplaceRoundResults(roundId: string) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (rows: ResultRow[]) => {
      if (isDemoMode) {
        for (let i = demoResults.length - 1; i >= 0; i--) if (demoResults[i].round_id === roundId) demoResults.splice(i, 1);
        rows.forEach((r) => {
          const name = r.team.trim();
          if (name && !demoTeams.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
            demoTeams.push({ id: `tm-${demoTeams.length + 1}`, season_id: demoSeason.id, name, color: TEAM_COLORS[demoTeams.length % TEAM_COLORS.length].value });
          }
          demoResults.push({ round_id: roundId, driver_name: r.driver_name.trim(), team: name, best_lap_ms: parseLapTime(r.best_lap), status: r.status });
        });
        return;
      }
      const payload = rows.map((r) => ({
        driver_name: r.driver_name.trim(),
        team: r.team.trim(),
        best_lap_ms: parseLapTime(r.best_lap),
        status: r.status,
      }));
      const { error } = await supabase.rpc('prl_replace_results', { p_round_id: roundId, p_rows: payload });
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

export function useUpdatePrlTeam() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, name, color }: { id: string; name: string; color: string }) => {
      if (isDemoMode) {
        const t = demoTeams.find((x) => x.id === id);
        if (t) Object.assign(t, { name: name.trim(), color });
        return;
      }
      const { error } = await supabase.from('prl_teams').update({ name: name.trim(), color }).eq('id', id);
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

export function useDeletePrlTeam() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) {
        const i = demoTeams.findIndex((t) => t.id === id);
        if (i >= 0) demoTeams.splice(i, 1);
        return;
      }
      const { error } = await supabase.from('prl_teams').delete().eq('id', id);
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

export function useCreatePrlTeam(seasonId: string | undefined) {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ name, color }: { name: string; color: string }) => {
      if (!seasonId) throw new Error('Crée d’abord une saison.');
      if (isDemoMode) {
        demoTeams.push({ id: `tm-${Date.now()}`, season_id: seasonId, name: name.trim(), color });
        return;
      }
      const { error } = await supabase.from('prl_teams').insert({ season_id: seasonId, name: name.trim(), color });
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}
