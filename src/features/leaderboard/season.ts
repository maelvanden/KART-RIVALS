/** « 2026-Q4 » → « T4 2026 ». */
export function seasonLabel(code: string): string {
  const m = /^(\d{4})-Q([1-4])$/.exec(code);
  return m ? `T${m[2]} ${m[1]}` : code;
}

/** Jours restants avant la fin de la saison (0 le dernier jour, jamais négatif). */
export function seasonDaysLeft(endsAt: string, now = Date.now()): number {
  return Math.max(0, Math.ceil((new Date(endsAt).getTime() - now) / 86_400_000));
}

/** Phrase d'en-tête : « Saison T4 2026 · se termine dans 12 jours ». */
export function seasonHeadline(code: string, endsAt: string, now = Date.now()): string {
  const d = seasonDaysLeft(endsAt, now);
  const when = d === 0 ? 'se termine aujourd’hui' : d === 1 ? 'se termine demain' : `se termine dans ${d} jours`;
  return `Saison ${seasonLabel(code)} · ${when}`;
}
