/** Phrase affichée sous un rival suggéré. */
export function rivalReasonText(reason: string, trackName: string | null, elo: number, myElo?: number): string {
  const gap = myElo === undefined ? null : Math.abs(elo - myElo);
  const level = gap === null ? `${elo} ELO` : gap <= 25 ? `${elo} ELO · ton niveau` : `${elo} ELO · ±${gap}`;
  if (reason === 'same_track') return `${trackName ? `Roule aussi à ${trackName}` : 'Même circuit favori'} · ${level}`;
  if (reason === 'near') return `Près de chez toi · ${level}`;
  return level;
}
