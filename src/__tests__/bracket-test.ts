import { describe, expect, it } from '@jest/globals';
import {
  bracketRounds,
  conditionsLabel,
  currentRound,
  eliminatedIn,
  isStillIn,
  matchLabel,
  meetsConditions,
  minPilotsToStart,
  progress,
  rankRange,
  roundCount,
  roundLabel,
  semiFinalLosers,
  thirdPlaces,
} from '@/features/tournaments/bracket';
import type { Tournament, TournamentMatch } from '@/types/models';

const done = '2026-11-01T10:00:00Z';

const m = (round: number, slot: number, over: Partial<TournamentMatch> = {}): TournamentMatch => ({
  id: `${round}-${slot}`,
  round,
  slot,
  pilot_a: null,
  pilot_b: null,
  challenge_id: null,
  winner_id: null,
  outcome: null,
  decided_at: null,
  a_position: null,
  b_position: null,
  a_best_lap_ms: null,
  b_best_lap_ms: null,
  deadline_at: null,
  ...over,
});

const won = (round: number, slot: number, a: string, b: string, winner: string, outcome: TournamentMatch['outcome'] = 'race') =>
  m(round, slot, { pilot_a: a, pilot_b: b, winner_id: winner, decided_at: done, outcome, challenge_id: `c-${round}-${slot}` });

/** Tableau de 4 : demies A-B (A gagne) et C-D (D gagne), finale A-D en cours, petite finale B-C. */
const tournament = (over: Partial<Tournament> = {}): Tournament =>
  ({
    id: 't1',
    size: 4,
    status: 'running',
    champion_id: null,
    third_place: false,
    third_place_id: null,
    entries: ['A', 'B', 'C', 'D'].map((pilot_id) => ({ pilot_id })),
    matches: [
      won(1, 0, 'A', 'B', 'A'),
      won(1, 1, 'C', 'D', 'D'),
      m(2, 0, { pilot_a: 'A', pilot_b: 'D', challenge_id: 'c-final' }),
      m(2, 1, { pilot_a: 'B', pilot_b: 'C' }),
    ],
    ...over,
  }) as Tournament;

describe('tailles de tableau', () => {
  it('compte les tours de 4 à 32 pilotes', () => {
    expect([4, 8, 16, 32].map((s) => roundCount(s as 4))).toEqual([2, 3, 4, 5]);
  });

  it('exige assez de pilotes pour ne pas tomber au tableau du dessous', () => {
    expect(minPilotsToStart(16)).toBe(9);
    expect(minPilotsToStart(32)).toBe(17);
  });

  it('nomme les tours depuis la finale', () => {
    expect(roundLabel(5, 5)).toBe('Finale');
    expect(roundLabel(4, 5)).toBe('Demi-finales');
    expect(roundLabel(3, 5, true)).toBe('Quarts');
    expect(roundLabel(1, 5)).toBe('Seizièmes de finale');
    expect(matchLabel(2, 2, 1)).toBe('Petite finale');
  });
});

describe('déroulé du tableau', () => {
  it('met la petite finale à part du tableau', () => {
    const rounds = bracketRounds(tournament());
    expect(rounds.map((r) => r.map((x) => x.id))).toEqual([['1-0', '1-1'], ['2-0']]);
  });

  it('trouve le tour en cours et l’avancement', () => {
    const t = tournament();
    expect(currentRound(t)).toBe(2);
    expect(progress(t)).toEqual({ played: 2, total: 4 });
  });

  it('ne compte pas les qualifiés d’office dans l’avancement', () => {
    const t = tournament({ matches: [won(1, 0, 'A', 'B', 'A'), won(1, 1, 'C', 'C', 'C', 'bye'), m(2, 0)] });
    expect(progress(t)).toEqual({ played: 1, total: 2 });
  });

  it('suit qui est encore en lice et où chacun a été éliminé', () => {
    const t = tournament();
    expect(isStillIn(t, 'A')).toBe(true);
    expect(isStillIn(t, 'B')).toBe(false);
    expect(isStillIn(t, 'Z')).toBe(false);
    expect(eliminatedIn(t, 'C')?.id).toBe('1-1');
    expect(eliminatedIn(t, 'A')).toBeNull();
  });

  it('la petite finale n’élimine personne', () => {
    const t = tournament({ third_place: true });
    t.matches[3] = won(2, 1, 'B', 'C', 'B');
    expect(eliminatedIn(t, 'C')?.id).toBe('1-1');
  });

  it('une fois terminé, seul le champion est encore en lice', () => {
    const t = tournament({ status: 'completed', champion_id: 'D' });
    expect(isStillIn(t, 'A')).toBe(false);
    expect(isStillIn(t, 'D')).toBe(true);
  });

  it('donne deux 3es ex æquo sans petite finale, sinon son vainqueur', () => {
    expect(semiFinalLosers(tournament()).sort()).toEqual(['B', 'C']);
    expect(thirdPlaces(tournament()).sort()).toEqual(['B', 'C']);
    expect(thirdPlaces(tournament({ third_place: true, third_place_id: 'C' }))).toEqual(['C']);
    expect(thirdPlaces(tournament({ third_place: true, third_place_id: null }))).toEqual([]);
  });
});

describe('conditions d’entrée', () => {
  it('convertit des rangs en fourchette d’ELO, sans borne aux extrémités', () => {
    expect(rankRange('bronze', 'or')).toEqual({ minElo: 1100, maxElo: 1549 });
    expect(rankRange('or', 'bronze')).toEqual({ minElo: 1100, maxElo: 1549 });
    expect(rankRange('novice', 'argent')).toEqual({ minElo: null, maxElo: 1399 });
    expect(rankRange('diamant', 'legende')).toEqual({ minElo: 1700, maxElo: null });
  });

  it('décrit la fourchette avec des rangs quand c’est possible', () => {
    const label = (r: ReturnType<typeof rankRange>) => conditionsLabel({ min_elo: r.minElo, max_elo: r.maxElo });
    expect(label(rankRange('bronze', 'or'))).toBe('Bronze à Or');
    expect(label(rankRange('or', 'or'))).toBe('Rang Or');
    expect(label(rankRange('novice', 'argent'))).toBe('Jusqu’à Argent');
    expect(label(rankRange('platine', 'legende'))).toBe('Platine et plus');
    expect(conditionsLabel({ min_elo: null, max_elo: null })).toBeNull();
  });

  it('retombe sur des ELO pour une fourchette libre', () => {
    expect(conditionsLabel({ min_elo: 1200, max_elo: 1500 })).toBe('1200 à 1500 ELO');
    expect(conditionsLabel({ min_elo: 1200, max_elo: null })).toBe('1200 ELO minimum');
    expect(conditionsLabel({ min_elo: null, max_elo: 1500 })).toBe('1500 ELO maximum');
  });

  it('vérifie l’ELO bornes comprises', () => {
    const t = { min_elo: 1100, max_elo: 1549 };
    expect(meetsConditions(t, 1100)).toBe(true);
    expect(meetsConditions(t, 1549)).toBe(true);
    expect(meetsConditions(t, 1550)).toBe(false);
    expect(meetsConditions({ min_elo: null, max_elo: null }, 3000)).toBe(true);
  });
});
