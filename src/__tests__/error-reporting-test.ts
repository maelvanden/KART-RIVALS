import { describe, expect, it } from '@jest/globals';
import { errorMessage, shouldReport } from '@/lib/error-reporting';

describe('errorMessage', () => {
  it('garde le type d’erreur s’il est précis', () => {
    expect(errorMessage(new Error('boum'))).toBe('boum');
    expect(errorMessage(new TypeError('x is undefined'))).toBe('TypeError: x is undefined');
  });

  it('accepte n’importe quoi de lancé', () => {
    expect(errorMessage('texte')).toBe('texte');
    expect(errorMessage({ code: 42 })).toBe('{"code":42}');
    expect(errorMessage(undefined)).toBe('undefined');
  });
});

describe('shouldReport', () => {
  it('n’envoie un même plantage qu’une fois par minute', () => {
    expect(shouldReport('a', 0)).toBe(true);
    expect(shouldReport('a', 30_000)).toBe(false);
    expect(shouldReport('b', 30_000)).toBe(true);
    expect(shouldReport('a', 60_000)).toBe(true);
  });
});
