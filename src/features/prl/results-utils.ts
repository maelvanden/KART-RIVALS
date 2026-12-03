/** Fonctions pures des résultats PRL : temps au tour, points, import depuis Excel (texte copié-collé). */

export type ResultStatus = 'finished' | 'dnf' | 'dsq';

export const STATUS_LABELS: Record<ResultStatus, string> = { finished: 'Classé', dnf: 'Abandon', dsq: 'Disqualifié' };

/** Barème F1 par défaut (positions 1 à 10). */
export const DEFAULT_POINTS_SCALE = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

/** Une ligne de résultat telle qu'on l'édite ou l'importe : l'ordre de la liste est l'ordre d'arrivée. */
export type ResultRow = { driver_name: string; team: string; best_lap: string; status: ResultStatus };

/** « 1:23.456 », « 1:23,456 » ou « 83.456 » → millisecondes ; null si vide ou illisible. */
export function parseLapTime(text: string | null | undefined): number | null {
  const t = (text ?? '').trim().replace(',', '.');
  const m = /^(?:(\d{1,2}):)?(\d{1,3})(?:\.(\d{1,3}))?$/.exec(t);
  if (!m) return null;
  const ms = (Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000 + Number((m[3] ?? '').padEnd(3, '0') || 0);
  return ms >= 1000 && ms <= 1_200_000 ? ms : null;
}

/** Millisecondes → « 1:23.456 ». */
export function formatLapTime(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '—';
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  const millis = ms % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** Points d'une position (1 = premier) selon le barème ; 0 hors barème, pour un abandon ou une disqualification. */
export const pointsFor = (position: number, status: ResultStatus, scale: number[]) =>
  status === 'finished' ? (scale[position - 1] ?? 0) : 0;

/** « 25 18 15 12 » ou « 25,18,15 » → [25, 18, 15, 12] ; null si le texte est invalide ou vide. */
export function parsePointsScale(text: string): number[] | null {
  const parts = text.split(/[\s,;]+/).filter(Boolean);
  const nums = parts.map(Number);
  if (nums.length === 0 || nums.length > 30 || nums.some((n) => !Number.isInteger(n) || n < 0)) return null;
  return nums;
}

// ---------- Import depuis Excel (cellules copiées-collées) ----------

type Field = 'position' | 'driver' | 'team' | 'lap' | 'status';
const HEADERS: Record<Field, RegExp> = {
  position: /^(pos|position|place|classement|rang|#)\.?$/i,
  driver: /^(pilote|driver|nom|name|joueur|pseudo)$/i,
  team: /^([eé]curie|team|[eé]quipe|constructeur)$/i,
  lap: /^(meilleur tour|best lap|bt|tour|lap|temps|best|fastest lap|meilleur temps)$/i,
  status: /^(statut|status|etat|état|abandon|resultat|résultat)$/i,
};

const norm = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();

function statusOf(text: string): ResultStatus | null {
  const t = norm(text).toLowerCase();
  if (/^(dnf|abd|ab|abandon|ret|retired)$/.test(t)) return 'dnf';
  if (/^(dsq|dq|disq|disqualifi[eé])$/.test(t)) return 'dsq';
  if (/^(nc|dns|dnq)$/.test(t)) return 'dnf';
  return null;
}

export type ImportResult = { rows: ResultRow[]; warnings: string[] };

/**
 * Lit le texte copié depuis Excel (cellules séparées par des tabulations) ou un CSV (« ; » ou « , »).
 * Une première ligne d'en-têtes (Pos, Pilote, Écurie, Meilleur tour, Statut) fixe l'ordre des colonnes, dans le
 * désordre si besoin. Sans en-têtes : [Pos], Pilote, Écurie, Meilleur tour, Statut, dans cet ordre.
 */
export function parseResultsText(text: string): ImportResult {
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return { rows: [], warnings: ['Rien à importer : colle les cellules copiées depuis Excel.'] };
  const delimiter = lines.some((l) => l.includes('\t')) ? '\t' : lines.some((l) => l.includes(';')) ? ';' : ',';
  const grid = lines.map((l) => l.split(delimiter).map((c) => norm(c.replace(/^"|"$/g, ''))));

  // En-têtes : au moins une cellule de la première ligne reconnue.
  const map: Partial<Record<Field, number>> = {};
  const first = grid[0];
  first.forEach((cell, i) => {
    (Object.keys(HEADERS) as Field[]).forEach((f) => {
      if (map[f] === undefined && HEADERS[f].test(cell)) map[f] = i;
    });
  });
  let body = grid;
  if (Object.keys(map).length > 0 && map.driver !== undefined) {
    body = grid.slice(1);
  } else {
    // Pas d'en-têtes : colonne de position si la première colonne est numérique.
    const hasPos = grid.every((r) => /^\d+$/.test(r[0] ?? '') || statusOf(r[0] ?? '') !== null);
    const off = hasPos ? 1 : 0;
    Object.keys(map).forEach((k) => delete map[k as Field]);
    if (hasPos) map.position = 0;
    map.driver = off;
    map.team = off + 1;
    map.lap = off + 2;
    map.status = off + 3;
  }

  type Raw = ResultRow & { pos: number | null; order: number };
  const raws: Raw[] = [];
  body.forEach((r, order) => {
    const cell = (f: Field) => (map[f] === undefined ? '' : (r[map[f]!] ?? ''));
    const driver = cell('driver');
    if (!driver) return;
    let status: ResultStatus = statusOf(cell('status')) ?? 'finished';
    const posText = cell('position');
    const posStatus = statusOf(posText);
    if (posStatus) status = posStatus;
    const pos = /^\d+$/.test(posText) ? Number(posText) : null;
    const lapText = cell('lap');
    if (lapText && parseLapTime(lapText) === null) warnings.push(`Temps illisible pour ${driver} : « ${lapText} » (ignoré).`);
    raws.push({ driver_name: driver, team: cell('team'), best_lap: parseLapTime(lapText) ? lapText : '', status, pos, order });
  });

  // Classement : par position quand elle est donnée (les non-classés à la fin), sinon dans l'ordre du texte.
  const hasPositions = raws.some((r) => r.pos !== null);
  raws.sort((a, b) => {
    if (!hasPositions) return a.order - b.order;
    const pa = a.pos ?? Number.MAX_SAFE_INTEGER;
    const pb = b.pos ?? Number.MAX_SAFE_INTEGER;
    return pa - pb || a.order - b.order;
  });

  const seen = new Set<string>();
  const rows: ResultRow[] = [];
  for (const { pos: _pos, order: _order, ...row } of raws) {
    const key = row.driver_name.toLowerCase();
    if (seen.has(key)) {
      warnings.push(`${row.driver_name} apparaît deux fois : la deuxième ligne est ignorée.`);
      continue;
    }
    seen.add(key);
    rows.push(row);
  }
  if (rows.length === 0) warnings.push('Aucun pilote reconnu. Vérifie les colonnes (Pos, Pilote, Écurie, Meilleur tour, Statut).');
  if (rows.length > 60) {
    warnings.push('Plus de 60 pilotes : seuls les 60 premiers sont gardés.');
    rows.length = 60;
  }
  return { rows, warnings };
}
