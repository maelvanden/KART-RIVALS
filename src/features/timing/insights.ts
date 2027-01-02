// Sans import de valeur : le module reste lisible tel quel par les tests (`node --test`).

type Timed = { connection_id: string; best_lap_ms: number; review_status: 'approved' | 'pending' | 'rejected' };

const bestOf = (sessions: Timed[], connectionId: string) => {
  const laps = sessions.filter((s) => s.connection_id === connectionId && s.review_status !== 'rejected').map((s) => s.best_lap_ms);
  return laps.length ? Math.min(...laps) : null;
};

export type ImportRecord = { lapMs: number; previousMs: number | null };

/**
 * Record à fêter après un import : premier meilleur temps sur ce circuit, ou meilleur temps battu. Les temps refusés
 * ne comptent pas.
 */
export function recordAfterImport(before: Timed[], after: Timed[], connectionId: string): ImportRecord | null {
  const previousMs = bestOf(before, connectionId);
  const lapMs = bestOf(after, connectionId);
  if (lapMs === null || (previousMs !== null && lapMs >= previousMs)) return null;
  return { lapMs, previousMs };
}

/** Un tour à plus de 7 % du meilleur (sortie des stands, trafic, erreur) est compté « lent » et écarté des moyennes. */
export const SLOW_LAP_RATIO = 1.07;

export type LapAnalysis = {
  bestMs: number;
  bestLap: number;
  /** Moyenne des tours propres. */
  averageMs: number;
  /** Écart moyen des tours propres à leur moyenne : plus il est petit, plus le pilote est régulier. */
  spreadMs: number;
  cleanLaps: number;
  slowLaps: number[];
};

/** Analyse des tours d'une session (numéros de tour à partir de 1). Sous 3 tours propres, rien à dire. */
export function analyzeLaps(laps: number[]): LapAnalysis | null {
  if (laps.length === 0) return null;
  const bestMs = Math.min(...laps);
  const clean = laps.filter((ms) => ms <= bestMs * SLOW_LAP_RATIO);
  if (clean.length < 3) return null;
  const average = clean.reduce((sum, ms) => sum + ms, 0) / clean.length;
  return {
    bestMs,
    bestLap: laps.indexOf(bestMs) + 1,
    averageMs: Math.round(average),
    spreadMs: Math.round(clean.reduce((sum, ms) => sum + Math.abs(ms - average), 0) / clean.length),
    cleanLaps: clean.length,
    slowLaps: laps.flatMap((ms, i) => (ms > bestMs * SLOW_LAP_RATIO ? [i + 1] : [])),
  };
}
