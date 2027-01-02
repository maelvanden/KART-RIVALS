/**
 * Lecture du mail de résultats d'un circuit (texte collé ou lu par OCR sur une capture) : tes tours avec leurs secteurs.
 * Le garde-fou : sur une ligne juste, S1 + S2 + S3 = temps du tour. Des autres pilotes, on ne garde que les meilleurs
 * secteurs de la séance, sans aucun nom. Sans import : lisible tel quel par les tests (`node --test`).
 */

/** Temps en millisecondes. `null` : la valeur n'a pas été lue. */
export type Lap = { n: number; s: [number | null, number | null, number | null]; ms: number | null };

/** Meilleurs secteurs et meilleur tour relevés au classement de la séance (anonymes). */
export type Reference = { s: [number, number, number]; ms: number };

export type ParsedResults = {
  date: string | null;
  label: string | null;
  position: number | null;
  laps: Lap[];
  reference: Reference | null;
};

/** Écart toléré entre la somme des secteurs et le temps du tour (arrondis du chronométrage). */
export const SUM_TOLERANCE_MS = 3;

export const sectorsMatch = (lap: Lap): boolean =>
  lap.ms !== null && lap.s.every((v) => v !== null) && Math.abs(lap.s[0]! + lap.s[1]! + lap.s[2]! - lap.ms) <= SUM_TOLERANCE_MS;

type Time = { ms: number; at: number };

/** « 23.890 », « 23,890 » ou « 1:10.125 ». Trois décimales : une date ou une heure n'est pas prise pour un temps. */
function timesIn(line: string): Time[] {
  const found: Time[] = [];
  for (const m of line.matchAll(/(?<![\d.,:])(?:(\d{1,2})\s?:\s?)?(\d{1,3})\s?[.,]\s?(\d{3})(?![\d:])/g)) {
    found.push({ ms: Number(m[1] ?? 0) * 60_000 + Number(m[2]) * 1000 + Number(m[3]), at: m.index });
  }
  return found;
}

/** Premier groupe « S1 S2 S3 Temps » dont la somme tombe juste. */
function quadrupleAt(times: Time[], from = 0): number {
  for (let i = from; i + 3 < times.length; i++) {
    if (Math.abs(times[i].ms + times[i + 1].ms + times[i + 2].ms - times[i + 3].ms) <= SUM_TOLERANCE_MS) return i;
  }
  return -1;
}

const toLap = (n: number, t: Time[]): Lap => ({ n, s: [t[0].ms, t[1].ms, t[2].ms], ms: t[3].ms });

export function parseResults(text: string): ParsedResults {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const laps: Lap[] = [];
  const ranked: { clt: number | null; lap: Lap }[] = [];

  for (const line of lines) {
    const times = timesIn(line);
    if (times.length < 4) continue;
    const i = quadrupleAt(times);
    const prefix = line.slice(0, times[Math.max(i, 0)].at).replace(/\bOUT\b/gi, '').trim();
    // Une ligne de tour ne commence que par son numéro ; une ligne du classement porte un nom.
    const lapNumber = /^(\d{1,3})?\W*$/.exec(prefix);
    if (lapNumber) {
      // Somme fausse : un chiffre mal lu. La ligne est gardée pour que le pilote la corrige.
      if (i < 0 && (!lapNumber[1] || times.length !== 4)) continue;
      const n = lapNumber[1] ? Number(lapNumber[1]) : (laps.at(-1)?.n ?? 0) + 1;
      laps.push(toLap(n, times.slice(Math.max(i, 0))));
    } else if (i >= 0 && /\p{L}/u.test(prefix)) {
      const clt = /^(\d{1,3})\s/.exec(prefix);
      ranked.push({ clt: clt ? Number(clt[1]) : null, lap: toLap(0, times.slice(i)) });
    }
  }

  // Texte collé « une case par ligne » : on ne lit alors que le bloc « Vos temps au tour ».
  if (laps.length === 0) {
    const block = /temps au tour([\s\S]*?)(?:derni[eè]res sessions|meilleurs temps|records de|$)/i.exec(text)?.[1] ?? '';
    const times = timesIn(block.replace(/\s+/g, ' '));
    for (let i = quadrupleAt(times); i >= 0; i = quadrupleAt(times, i + 4)) {
      laps.push(toLap(laps.length + 1, times.slice(i)));
    }
  }

  const all = lines.join('\n');
  const day = /(?<!\d)(\d{1,2})\/(\d{1,2})\/(20\d{2})(?!\d)/.exec(all);
  const label = /\b(session|manche|course)\s*(?:n[°o]\s*)?(\d{1,4})\b/i.exec(all);
  const best = Math.min(...laps.filter(sectorsMatch).map((l) => l.ms!));

  return {
    date: day ? `${day[3]}-${day[2].padStart(2, '0')}-${day[1].padStart(2, '0')}` : null,
    label: label ? `${label[1][0].toUpperCase()}${label[1].slice(1).toLowerCase()} ${label[2]}` : null,
    position: ranked.find((r) => r.lap.ms === best)?.clt ?? null,
    laps: mergeLaps(laps),
    reference: ranked.length
      ? {
          s: [0, 1, 2].map((k) => Math.min(...ranked.map((r) => r.lap.s[k]!))) as Reference['s'],
          ms: Math.min(...ranked.map((r) => r.lap.ms!)),
        }
      : null,
  };
}

/** Un tour par numéro (captures qui se recouvrent) : la lecture dont la somme tombe juste l'emporte. */
function mergeLaps(laps: Lap[]): Lap[] {
  const byNumber = new Map<number, Lap>();
  for (const lap of laps) {
    const kept = byNumber.get(lap.n);
    if (!kept || (!sectorsMatch(kept) && sectorsMatch(lap))) byNumber.set(lap.n, lap);
  }
  return [...byNumber.values()].sort((a, b) => a.n - b.n);
}
