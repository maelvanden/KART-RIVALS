import { describe, expect, it } from '@jest/globals';
import { formatKm, formatLapTime, parseLapTime } from '@/lib/format';
import { distanceKm } from '@/lib/geo';
import { toCsv } from '@/lib/csv';

describe('parseLapTime', () => {
  it.each([
    ['1:02.345', 62_345],
    ['62.345', 62_345],
    ['62,3', 62_300],
    ['45', 45_000],
    [' 0:59.9 ', 59_900],
    ['1:02.34', 62_340],
  ])('lit « %s »', (input, ms) => {
    expect(parseLapTime(input)).toBe(ms);
  });

  it.each(['', 'abc', '1:60.000', '0', '0.000', '1:2:3', '62.3456', '-12.3'])('refuse « %s »', (input) => {
    expect(parseLapTime(input)).toBeNull();
  });
});

describe('formatLapTime', () => {
  it('ajoute les minutes au-delà de 60 s', () => {
    expect(formatLapTime(62_345)).toBe('1:02.345');
    expect(formatLapTime(600_005)).toBe('10:00.005');
  });

  it('reste en secondes sous la minute', () => {
    expect(formatLapTime(45_007)).toBe('45.007');
  });

  it('est l’inverse de parseLapTime', () => {
    for (const ms of [31_000, 59_999, 60_000, 62_345, 125_010]) {
      expect(parseLapTime(formatLapTime(ms))).toBe(ms);
    }
  });
});

describe('formatKm', () => {
  it('garde une décimale sous 10 km, à la française', () => {
    expect(formatKm(2.44)).toBe('2,4 km');
    expect(formatKm(12.6)).toBe('13 km');
  });
});

describe('distanceKm', () => {
  it('vaut 0 pour un même point', () => {
    expect(distanceKm({ lat: 48.85, lng: 2.35 }, { lat: 48.85, lng: 2.35 })).toBe(0);
  });

  it('donne Paris–Lyon à environ 392 km', () => {
    const d = distanceKm({ lat: 48.8566, lng: 2.3522 }, { lat: 45.764, lng: 4.8357 });
    expect(d).toBeGreaterThan(388);
    expect(d).toBeLessThan(396);
  });
});

describe('toCsv', () => {
  it('sépare par « ; » et met une virgule décimale', () => {
    expect(toCsv([['Circuit', 'Note'], ['Inwall', 4.5]])).toBe('Circuit;Note\r\nInwall;4,5');
  });

  it('protège les guillemets, points-virgules et retours à la ligne', () => {
    expect(toCsv([['a;b', 'dit "salut"', 'l1\nl2', null, undefined]])).toBe('"a;b";"dit ""salut""";"l1\nl2";;');
  });
});
