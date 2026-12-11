import { useQuery } from '@tanstack/react-query';

import { socialError } from '@/features/social/errors';
import { isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';

/** Un plantage de l'appli, regroupé par message et écran (fonction admin_client_error_groups). */
export type ClientErrorGroup = {
  message: string;
  context: string | null;
  occurrences: number;
  pilots: number;
  fatal: boolean;
  platforms: string[] | null;
  versions: string[] | null;
  first_seen: string;
  last_seen: string;
  last_stack: string | null;
};

export const ERROR_PERIODS = [
  { value: 1, label: '24 h' },
  { value: 7, label: '7 jours' },
  { value: 30, label: '30 jours' },
];

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

const demoGroups: ClientErrorGroup[] = [
  {
    message: "TypeError: Cannot read property 'username' of null",
    context: '/challenge/[id]',
    occurrences: 12,
    pilots: 4,
    fatal: true,
    platforms: ['android', 'ios'],
    versions: ['1.2.0'],
    first_seen: hoursAgo(30),
    last_seen: hoursAgo(1),
    last_stack: "TypeError: Cannot read property 'username' of null\n    at ChallengeScreen (challenge/[id].tsx)",
  },
];

/** Plantages des p_days derniers jours, les plus fréquents d'abord (admins appli). */
export function useClientErrorGroups(days: number, enabled: boolean) {
  return useQuery({
    queryKey: ['admin-client-errors', days],
    enabled,
    queryFn: async (): Promise<ClientErrorGroup[]> => {
      if (isDemoMode) return demoGroups;
      const { data, error } = await supabase.rpc('admin_client_error_groups', { p_days: days });
      if (error) throw socialError(error);
      return (data ?? []) as ClientErrorGroup[];
    },
  });
}

/** « android, ios · 1.2.0 » */
export function errorWhere(g: Pick<ClientErrorGroup, 'platforms' | 'versions'>): string {
  return [g.platforms?.join(', '), g.versions?.length ? `v${g.versions.join(', v')}` : null].filter(Boolean).join(' · ');
}
