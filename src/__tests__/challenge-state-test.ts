import { describe, expect, it } from '@jest/globals';
import { challengeStep, isExpired, needsMe } from '@/features/challenges/state';
import { confirmationsNeeded, raceNeedsMe, raceStep } from '@/features/races/state';
import type { Challenge, Match, Race, RaceEntry } from '@/types/models';

const ME = 'me';
const THEM = 'them';
const future = new Date(Date.now() + 3_600_000).toISOString();
const past = new Date(Date.now() - 3_600_000).toISOString();

const match = (over: Partial<Match> = {}): Match => ({
  id: 'm1',
  submitted_by: THEM,
  status: 'awaiting_confirmation',
  winner_id: THEM,
  challenger_position: 2,
  opponent_position: 1,
  challenger_best_lap_ms: null,
  opponent_best_lap_ms: null,
  challenger_confirmed_at: null,
  opponent_confirmed_at: null,
  dispute_reason: null,
  ...over,
});

const challenge = (over: Partial<Challenge> = {}): Challenge =>
  ({
    id: 'c1',
    challenger_id: ME,
    opponent_id: THEM,
    status: 'pending',
    format: 'position',
    scheduled_at: null,
    message: null,
    created_at: past,
    expires_at: future,
    match: null,
    ...over,
  }) as Challenge;

describe('challengeStep', () => {
  it('attend la réponse de l’adversaire quand je lance le défi', () => {
    expect(challengeStep(challenge(), ME)).toBe('awaiting_their_answer');
    expect(challengeStep(challenge(), THEM)).toBe('awaiting_my_answer');
  });

  it('ferme un défi en attente dont l’échéance est passée, même avant le planificateur', () => {
    const c = challenge({ expires_at: past });
    expect(isExpired(c)).toBe(true);
    expect(challengeStep(c, THEM)).toBe('closed');
  });

  it('n’expire pas un défi accepté après l’échéance de réponse', () => {
    expect(challengeStep(challenge({ status: 'accepted', expires_at: past }), ME)).toBe('to_race');
  });

  it('demande de ressaisir un résultat contesté', () => {
    expect(challengeStep(challenge({ status: 'accepted', match: match({ status: 'disputed' }) }), ME)).toBe('to_race');
  });

  it('suit les validations de chaque côté', () => {
    const c = challenge({ status: 'accepted', match: match({ opponent_confirmed_at: past }) });
    expect(challengeStep(c, ME)).toBe('awaiting_my_validation');
    expect(challengeStep(c, THEM)).toBe('awaiting_their_validation');
  });

  it('est terminé dès que le match est confirmé', () => {
    expect(challengeStep(challenge({ status: 'accepted', match: match({ status: 'confirmed' }) }), ME)).toBe('done');
    expect(challengeStep(challenge({ status: 'completed' }), ME)).toBe('done');
  });

  it.each(['declined', 'cancelled', 'expired'] as const)('ferme un défi %s', (status) => {
    expect(challengeStep(challenge({ status }), ME)).toBe('closed');
  });

  it('ne compte que les étapes où j’ai la main', () => {
    expect(needsMe('awaiting_my_answer')).toBe(true);
    expect(needsMe('awaiting_my_validation')).toBe(true);
    expect(needsMe('to_race')).toBe(true);
    expect(needsMe('awaiting_their_answer')).toBe(false);
    expect(needsMe('awaiting_their_validation')).toBe(false);
    expect(needsMe('done')).toBe(false);
  });
});

const entry = (pilot_id: string, over: Partial<RaceEntry> = {}): RaceEntry =>
  ({ pilot_id, status: 'accepted', position: null, best_lap_ms: null, confirmed_at: null, ...over }) as RaceEntry;

const race = (over: Partial<Race> = {}): Race =>
  ({ id: 'r1', organizer_id: ME, status: 'open', entries: [entry(ME), entry(THEM)], ...over }) as Race;

describe('raceStep', () => {
  it('l’organisateur saisit, les autres attendent', () => {
    expect(raceStep(race(), ME)).toBe('to_submit');
    expect(raceStep(race(), THEM)).toBe('waiting_start');
  });

  it('une invitation attend une réponse', () => {
    expect(raceStep(race({ entries: [entry(ME), entry(THEM, { status: 'invited' })] }), THEM)).toBe('invited');
  });

  it('un pilote non inscrit ou qui a refusé ne voit qu’une course terminée', () => {
    expect(raceStep(race(), 'stranger')).toBe('closed');
    expect(raceStep(race({ entries: [entry(ME), entry(THEM, { status: 'declined' })] }), THEM)).toBe('closed');
  });

  it('suit la validation du résultat', () => {
    const r = race({ status: 'awaiting_confirmation', entries: [entry(ME, { confirmed_at: past }), entry(THEM)] });
    expect(raceStep(r, ME)).toBe('validated_by_me');
    expect(raceStep(r, THEM)).toBe('to_validate');
    expect(raceNeedsMe('to_validate')).toBe(true);
    expect(raceNeedsMe('validated_by_me')).toBe(false);
  });

  it('une course confirmée n’est « validée » que pour les participants acceptés', () => {
    const r = race({ status: 'confirmed', entries: [entry(ME), entry(THEM, { status: 'invited' })] });
    expect(raceStep(r, ME)).toBe('done');
    expect(raceStep(r, THEM)).toBe('closed');
  });

  it('demande une majorité stricte des participants acceptés', () => {
    const many = (n: number) => race({ entries: Array.from({ length: n }, (_, i) => entry(`p${i}`)) });
    expect(confirmationsNeeded(many(2))).toBe(2);
    expect(confirmationsNeeded(many(3))).toBe(2);
    expect(confirmationsNeeded(many(4))).toBe(3);
    expect(confirmationsNeeded(race({ entries: [entry('a'), entry('b'), entry('c', { status: 'declined' })] }))).toBe(2);
  });
});
