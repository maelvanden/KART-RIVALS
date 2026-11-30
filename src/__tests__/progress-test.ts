import { describe, expect, it } from '@jest/globals';
import { formatGap, formatSpan, groupByTrack, headline, subline } from '@/features/lap-progress/progress';
import { compareVersions, isOutdated } from '@/features/settings/app-settings';
import { rankAtLeast, rankForElo } from '@/theme';
import type { LapProgressPoint } from '@/types/models';

const lap = (track: string, lap_ms: number, driven_at: string): LapProgressPoint => ({
  track_id: track,
  track_name: track === 't1' ? 'Inwall Kart' : 'Kart Lyon',
  lap_ms,
  driven_at,
  source: 'time_attack',
});

describe('groupByTrack', () => {
  const points = [
    lap('t1', 52_000, '2026-09-01T10:00:00Z'),
    lap('t2', 40_000, '2026-10-20T10:00:00Z'),
    lap('t1', 50_800, '2026-11-01T10:00:00Z'),
    lap('t1', 51_200, '2026-11-15T10:00:00Z'),
    lap('t1', 50_800, '2026-11-20T10:00:00Z'),
  ];

  it('regroupe par circuit, le plus récent en premier, chronos dans l’ordre', () => {
    const groups = groupByTrack(points);
    expect(groups.map((g) => g.trackId)).toEqual(['t1', 't2']);
    expect(groups[0].laps.map((l) => l.lap_ms)).toEqual([52_000, 50_800, 51_200, 50_800]);
  });

  it('garde le record le plus ancien en cas d’égalité et calcule le gain', () => {
    const [t1] = groupByTrack(points);
    expect(t1.best.driven_at).toBe('2026-11-01T10:00:00Z');
    expect(t1.gainMs).toBe(1200);
    expect(headline(t1)).toBe('−1,2 s en 2 mois sur Inwall Kart');
    // Dernière sortie au même temps que le record (plus ancien) : record égalé, pas « +0,000 s ».
    expect(subline(t1)).toBe('4 chronos · record égalé à ta dernière sortie !');
  });

  it('indique l’écart de la dernière sortie au record', () => {
    const [t1] = groupByTrack([...points, lap('t1', 51_500, '2026-11-25T10:00:00Z')]);
    expect(subline(t1)).toBe('5 chronos · dernière sortie à +0,70 s de ton record');
  });

  it('accueille un premier chrono', () => {
    const [, t2] = groupByTrack(points);
    expect(headline(t2)).toBe('Premier chrono sur Kart Lyon : 40.000');
    expect(subline(t2)).toBe('Reviens rouler pour voir ta courbe se dessiner.');
  });
});

describe('formatGap et formatSpan', () => {
  it('adapte le nombre de décimales', () => {
    expect(formatGap(1234)).toBe('1,2 s');
    expect(formatGap(456)).toBe('0,46 s');
    expect(formatGap(-45)).toBe('0,045 s');
  });

  it('arrondit la durée à l’unité lisible', () => {
    expect(formatSpan('2026-01-01T00:00:00Z', '2026-01-01T05:00:00Z')).toBe('dans la journée');
    expect(formatSpan('2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z')).toBe('en 1 jour');
    expect(formatSpan('2026-01-01T00:00:00Z', '2026-01-22T00:00:00Z')).toBe('en 3 semaines');
    expect(formatSpan('2024-01-01T00:00:00Z', '2026-01-01T00:00:00Z')).toBe('en 2 ans');
  });
});

describe('version minimale', () => {
  it('compare les versions numériquement', () => {
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareVersions('1.2', '1.2.0')).toBe(0);
    expect(compareVersions('1.2.0', '1.2.1')).toBeLessThan(0);
  });

  it('ne bloque que si la version minimale est valide et plus récente', () => {
    expect(isOutdated('1.3.0', '1.2.9')).toBe(true);
    expect(isOutdated('1.2.0', '1.2.0')).toBe(false);
    expect(isOutdated(null, '1.0.0')).toBe(false);
    expect(isOutdated('n’importe quoi', '1.0.0')).toBe(false);
  });
});

describe('rangs', () => {
  it('suit les seuils de profiles.rank', () => {
    expect(rankForElo(0)).toBe('novice');
    expect(rankForElo(1099)).toBe('novice');
    expect(rankForElo(1100)).toBe('bronze');
    expect(rankForElo(1849)).toBe('diamant');
    expect(rankForElo(2400)).toBe('legende');
  });

  it('ordonne les rangs', () => {
    expect(rankAtLeast('or', 'argent')).toBe(true);
    expect(rankAtLeast('argent', 'or')).toBe(false);
  });
});
