import { describe, expect, it } from '@jest/globals';

import { isOnline, shouldPersistQuery } from '@/lib/query-client';

const query = (key: unknown[], status: 'success' | 'error' | 'pending' = 'success') =>
  ({ queryKey: key, state: { status } }) as unknown as Parameters<typeof shouldPersistQuery>[0];

describe('shouldPersistQuery', () => {
  it('garde les données chargées des écrans pilotes', () => {
    expect(shouldPersistQuery(query(['profile', 'me']))).toBe(true);
    expect(shouldPersistQuery(query(['challenges']))).toBe(true);
  });

  it('ne garde ni les erreurs, ni les outils d’admin, ni les liens signés', () => {
    expect(shouldPersistQuery(query(['profile', 'me'], 'error'))).toBe(false);
    expect(shouldPersistQuery(query(['admin-reports']))).toBe(false);
    expect(shouldPersistQuery(query(['ticket-url', 'x']))).toBe(false);
  });
});

describe('isOnline', () => {
  it('ne se déclare hors ligne que sur un « non » explicite', () => {
    expect(isOnline({ isConnected: true, isInternetReachable: true })).toBe(true);
    expect(isOnline({})).toBe(true);
    expect(isOnline({ isConnected: false })).toBe(false);
    expect(isOnline({ isConnected: true, isInternetReachable: false })).toBe(false);
  });
});
