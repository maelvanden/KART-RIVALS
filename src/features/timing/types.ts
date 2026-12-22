/**
 * Synchronisation des chronos du circuit : format commun à tous les fournisseurs de chronométrage.
 * Un fournisseur (Apex Timing, puis d'autres) ne fait que produire des `TimingSession` ; l'import, les doublons et
 * l'affichage sont communs (voir la migration `…_timing_sync.sql`).
 */

/** Session normalisée. Une donnée que le fournisseur ne donne pas reste absente : on ne la devine jamais. */
export type TimingSession = {
  /** Identifiant stable de la session chez le fournisseur (sert à ne jamais importer deux fois). */
  key: string;
  /** Intitulé tel qu'affiché par le circuit, ex. « Session 42 - 18:12 ». */
  label: string;
  /** Jour de la session, AAAA-MM-JJ. */
  date: string;
  kart?: string;
  position?: number;
  bestLapMs: number;
  lapCount?: number;
  lapsMs?: number[];
};

export type TimingProviderId = 'apex';

/** Une ligne que le lecteur n'a pas su interpréter : elle est ignorée, jamais complétée au hasard. */
export type SkippedRow = { reason: string; raw: string };

export type TimingPage = {
  sessions: TimingSession[];
  skipped: SkippedRow[];
  /** Nombre total de résultats annoncé par le fournisseur, pour savoir s'il reste des pages à lire. */
  total: number | null;
  firstResult: number | null;
  lastResult: number | null;
};

/** Ligne envoyée à la fonction SQL `import_timing_sessions`. */
export type TimingImportRow = {
  key: string;
  label: string;
  date: string;
  kart?: string;
  position?: number;
  best_lap_ms: number;
  lap_count?: number;
  laps_ms?: number[];
};

export function toImportRow(s: TimingSession): TimingImportRow {
  return {
    key: s.key,
    label: s.label,
    date: s.date,
    kart: s.kart,
    position: s.position,
    best_lap_ms: s.bestLapMs,
    lap_count: s.lapCount,
    laps_ms: s.lapsMs,
  };
}
