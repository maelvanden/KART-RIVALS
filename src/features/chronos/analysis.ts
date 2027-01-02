/** Analyse par secteur d'une séance. Sans import : lisible tel quel par les tests (`node --test`). */

type Lap = { n: number; s: (number | null)[]; ms: number | null };

/** Même seuil que l'analyse des sessions synchronisées : au-delà de 7 % du meilleur tour, le tour est « lent ». */
const SLOW_LAP_RATIO = 1.07;

export type SectorStats = {
  bestMs: number;
  /** Tour où le meilleur secteur a été signé. */
  bestLap: number;
  averageMs: number;
  /** Écart moyen à la moyenne : plus il est petit, plus le pilote est régulier. */
  spreadMs: number;
  /** Temps perdu en moyenne par rapport à ton propre meilleur secteur. */
  lossMs: number;
  /** Écart entre ton meilleur secteur et celui de la séance, quand le classement le donne. */
  gapMs: number | null;
};

export type SectorAnalysis = {
  bestLapMs: number;
  /** Somme de tes meilleurs secteurs : le tour à ta portée. */
  idealMs: number | null;
  sectors: (SectorStats | null)[];
  /** Secteur (0, 1 ou 2) où il y a le plus à gagner. */
  focus: number | null;
  /** Numéros des tours comptés dans les moyennes. */
  cleanLaps: number[];
};

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

export function analyzeSectors(laps: Lap[], reference: { s: number[] } | null = null): SectorAnalysis | null {
  const timed = laps.filter((l): l is Lap & { ms: number } => l.ms !== null);
  if (timed.length === 0) return null;
  const bestLapMs = Math.min(...timed.map((l) => l.ms));
  const clean = timed.filter((l) => l.ms <= bestLapMs * SLOW_LAP_RATIO);

  const sectors = [0, 1, 2].map((k): SectorStats | null => {
    const all = laps.filter((l) => l.s[k] !== null);
    if (all.length === 0) return null;
    const best = all.reduce((a, b) => (b.s[k]! < a.s[k]! ? b : a));
    const kept = clean.flatMap((l) => (l.s[k] === null ? [] : [l.s[k]!]));
    const values = kept.length ? kept : [best.s[k]!];
    const average = mean(values);
    return {
      bestMs: best.s[k]!,
      bestLap: best.n,
      averageMs: Math.round(average),
      spreadMs: Math.round(mean(values.map((v) => Math.abs(v - average)))),
      lossMs: Math.max(0, Math.round(average - best.s[k]!)),
      gapMs: reference ? best.s[k]! - reference.s[k] : null,
    };
  });

  const complete = sectors.every((s) => s !== null);
  // Le plus à gagner : face à la référence de la séance si on l'a, sinon sur ta propre régularité.
  const weight = (s: SectorStats) => s.lossMs + Math.max(0, s.gapMs ?? 0);
  const focus = complete ? sectors.reduce((top, s, i) => (weight(s!) > weight(sectors[top]!) ? i : top), 0) : null;

  return {
    bestLapMs,
    idealMs: complete ? sectors.reduce((sum, s) => sum + s!.bestMs, 0) : null,
    sectors,
    focus,
    cleanLaps: clean.map((l) => l.n),
  };
}
