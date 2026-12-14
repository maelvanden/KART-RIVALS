import type { EloPoint } from '@/types/models';

export type EloPeriod = '30d' | '90d' | 'all';

const DAY = 24 * 60 * 60 * 1000;
const PERIOD_DAYS: Record<EloPeriod, number | null> = { '30d': 30, '90d': 90, all: null };

/** Points de la période, du plus ancien au plus récent (`now` est injectable pour les tests). */
export function pointsInPeriod(points: EloPoint[], period: EloPeriod, now = Date.now()): EloPoint[] {
  const days = PERIOD_DAYS[period];
  if (days === null) return points;
  const since = now - days * DAY;
  return points.filter((p) => new Date(p.created_at).getTime() >= since);
}

export type EloSummary = {
  current: number;
  peak: number;
  low: number;
  /** ELO gagné ou perdu sur la période (somme des deltas). */
  net: number;
  matches: number;
  firstAt: string;
  lastAt: string;
};

export function summarize(points: EloPoint[]): EloSummary | null {
  if (points.length === 0) return null;
  const values = points.map((p) => p.elo_after);
  return {
    current: points[points.length - 1].elo_after,
    peak: Math.max(...values),
    low: Math.min(...values),
    net: points.reduce((sum, p) => sum + p.delta, 0),
    matches: points.length,
    firstAt: points[0].created_at,
    lastAt: points[points.length - 1].created_at,
  };
}
