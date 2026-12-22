import type { SkippedRow, TimingPage, TimingSession } from '../types.ts';

/**
 * Lecteur de la page « Mes résultats » d'Apex Timing (tableau `.my_results_table`).
 *
 * Il ne lit que le HTML que le pilote a lui-même devant les yeux, une fois connecté sur la page officielle : aucun mot de
 * passe n'est lu, aucune requête n'est faite ici. Écrit d'après le tableau réel d'un centre (Inwall Kart) ; une ligne
 * dont un champ est illisible est ignorée (et signalée), jamais complétée.
 */

const MONTHS: Record<string, number> = {
  janv: 1, janvier: 1, fevr: 2, fev: 2, fevrier: 2, mars: 3, avr: 4, avril: 4, mai: 5, juin: 6,
  juil: 7, juillet: 7, aout: 8, sept: 9, septembre: 9, oct: 10, octobre: 10, nov: 11, novembre: 11, dec: 12, decembre: 12,
};

const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.\s]+$/g, '');

/** « 17 oct 2026 », « 2 déc 2025 », « 12 sept. 2025 » → « 2026-10-17 ». */
export function parseApexDate(text: string): string | null {
  const m = text.trim().match(/^(\d{1,2})\s+([^\s\d]+)\s+(\d{4})$/);
  if (!m) return null;
  const month = MONTHS[strip(m[2])];
  const day = Number(m[1]);
  const year = Number(m[3]);
  if (!month || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  // Refuse « 31 nov » : la date doit exister.
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

/** « 43.522 » → 43522 ; « 1:02.345 » → 62345. */
export function parseApexLap(text: string): number | null {
  const m = text.trim().match(/^(?:(\d{1,2}):)?(\d{1,3})[.,](\d{1,3})$/);
  if (!m) return null;
  const ms = Number(m[3].padEnd(3, '0'));
  const total = (m[1] ? Number(m[1]) * 60 : 0) * 1000 + Number(m[2]) * 1000 + ms;
  return total > 0 ? total : null;
}

const decode = (s: string) =>
  s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ');
const text = (html: string) => decode(html.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

function cell(row: string, cls: string): string | null {
  const m = row.match(new RegExp(`<td[^>]*class="[^"]*\\b${cls}\\b[^"]*"[^>]*>([\\s\\S]*?)</td>`));
  return m ? m[1] : null;
}

/** Lit une page du tableau de résultats. `html` est l'`outerHTML` de `.my_results_table`. */
export function parseApexResultsPage(html: string): TimingPage {
  const sessions: TimingSession[] = [];
  const skipped: SkippedRow[] = [];
  const num = (name: string) => {
    const m = html.match(new RegExp(`data-${name}="(\\d+)"`));
    return m ? Number(m[1]) : null;
  };

  const rows = html.match(/<tr\b[^>]*\bdata-session_id="[^"]*"[\s\S]*?<\/tr>/g) ?? [];
  for (const row of rows) {
    const raw = text(row).slice(0, 120);
    const id = row.match(/data-session_id="([^"]+)"/)?.[1];
    const dateCell = cell(row, 'date');
    const valueCell = cell(row, 'value');
    const nameCell = cell(row, 'race');
    const nameText = nameCell ? text(nameCell) : '';
    if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) { skipped.push({ reason: 'identifiant de session absent', raw }); continue; }
    const date = dateCell ? parseApexDate(text(dateCell)) : null;
    if (!date) { skipped.push({ reason: 'date illisible', raw }); continue; }
    const bestLapMs = valueCell ? parseApexLap(text(valueCell)) : null;
    if (!bestLapMs) { skipped.push({ reason: 'meilleur temps illisible', raw }); continue; }
    if (!nameText) { skipped.push({ reason: 'nom de session absent', raw }); continue; }

    const rank = Number(row.match(/data-session_rank="(\d+)"/)?.[1]);
    const kartCell = cell(row, 'kart');
    const kart = kartCell ? text(kartCell) : '';
    sessions.push({
      key: id,
      label: nameText,
      date,
      ...(kart ? { kart } : {}),
      ...(Number.isInteger(rank) && rank > 0 ? { position: rank } : {}),
      bestLapMs,
    });
  }

  return { sessions, skipped, total: num('result_number'), firstResult: num('first_result'), lastResult: num('last_result') };
}

/** Reste-t-il des pages après celle-ci ? (Le circuit en affiche 10 à la fois.) */
export const hasMoreApexPages = (page: TimingPage) =>
  page.total !== null && page.lastResult !== null && page.lastResult < page.total;

/**
 * Tours de la dernière course : la page les embarque dans sa configuration (`member_config.last_race`).
 * Les sessions plus anciennes n'ont pas de détail des tours sur le portail : on n'en invente pas.
 */
export type ApexLastRace = { lapsMs: number[]; bestMs: number };

/** Valide l'objet `member_config.last_race` tel que la page le fournit. */
export function validateApexLastRace(data: unknown): ApexLastRace | null {
  const { laps, best_time_millisecond: best } = (data ?? {}) as { laps?: unknown; best_time_millisecond?: unknown };
  if (!Array.isArray(laps) || laps.length === 0 || laps.length > 500 || !Number.isInteger(best)) return null;
  const lapsMs: number[] = [];
  for (let i = 0; i < laps.length; i++) {
    const lap = laps[i];
    // Chaque entrée est [numéro, temps en ms], numérotées dans l'ordre : sinon la page a changé, on ne devine pas.
    if (!Array.isArray(lap) || lap[0] !== i + 1 || !Number.isInteger(lap[1]) || lap[1] < 10000 || lap[1] > 600000) return null;
    lapsMs.push(lap[1]);
  }
  return { lapsMs, bestMs: best as number };
}

export function parseApexLastRace(html: string): ApexLastRace | null {
  const m = html.match(/last_race:\s*(\{[^\n]*?\})\s*,?\s*(?:\n|share:)/);
  if (!m) return null;
  try { return validateApexLastRace(JSON.parse(m[1])); } catch { return null; }
}

/**
 * Rattache les tours de la dernière course à la session la plus récente (première ligne de la première page), et
 * seulement si le meilleur temps correspond exactement : sinon on ne sait pas de quelle session il s'agit.
 */
export function attachLastRaceLaps(sessions: TimingSession[], lastRace: ApexLastRace | null): TimingSession[] {
  const [first, ...rest] = sessions;
  if (!first || !lastRace) return sessions;
  if (first.bestLapMs !== lastRace.bestMs || Math.min(...lastRace.lapsMs) !== lastRace.bestMs) return sessions;
  return [{ ...first, lapCount: lastRace.lapsMs.length, lapsMs: lastRace.lapsMs }, ...rest];
}

export type ApexScan = {
  sessions: TimingSession[];
  skipped: SkippedRow[];
  /** Total annoncé par le circuit. */
  total: number | null;
  /** Toutes les sessions annoncées ont-elles été lues ? Sinon l'import reste partiel et le pilote en est prévenu. */
  complete: boolean;
};

/** Assemble les pages lues dans la WebView (de la plus récente à la plus ancienne) en une liste sans doublon. */
export function buildApexScan(pagesHtml: string[], lastRace: unknown): ApexScan {
  const seen = new Set<string>();
  const sessions: TimingSession[] = [];
  const skipped: SkippedRow[] = [];
  let total: number | null = null;
  pagesHtml.forEach((html) => {
    const page = parseApexResultsPage(html);
    total = page.total ?? total;
    skipped.push(...page.skipped);
    for (const s of page.sessions) {
      if (seen.has(s.key)) continue;
      seen.add(s.key);
      sessions.push(s);
    }
  });
  const withLaps = attachLastRaceLaps(sessions, validateApexLastRace(lastRace));
  return { sessions: withLaps, skipped, total, complete: total !== null && withLaps.length + skipped.length >= total };
}
