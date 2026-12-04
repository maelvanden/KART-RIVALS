import { useQuery } from '@tanstack/react-query';

import { demo } from '@/features/admin/panel/demo-store';
import { rpc } from '@/features/admin/panel/shared';
import { demoTrackRows } from '@/features/admin/panel/tracks';
import { demoTrackDetails, isDemoMode } from '@/lib/demo';

/** Panel admin : chiffres clés, carte d'activité par département et fidélité des pilotes. */

export type AdminStats = {
  pilots_total: number;
  pilots_new_7d: number;
  pilots_new_30d: number;
  active_7d: number;
  matches_7d: number;
  races_7d: number;
  time_attacks_7d: number;
  posts_7d: number;
  sessions_7d: number;
  reviews_7d: number;
  reports_open: number;
  requests_pending: number;
  restricted: number;
  tracks_total: number;
  tracks_official: number;
  tracks_hidden: number;
  tracks_approx: number;
  signups: { week: string; count: number }[];
  top_tracks: { id: string; name: string; city: string; count: number }[];
};

export type ActivityDept = {
  dept: string | null;
  pilots: number;
  active_30d: number;
  new_30d: number;
  far_pilots: number;
  tracks: number;
  lat: number | null;
  lng: number | null;
};

export type RetentionCohort = {
  month: string;
  signups: number;
  eligible_7d: number;
  returned_7d: number;
  eligible_30d: number;
  returned_30d: number;
  with_challenge: number;
  median_hours_to_challenge: number | null;
};

export type Retention = {
  pilots: number;
  eligible_7d: number;
  returned_7d: number;
  eligible_30d: number;
  returned_30d: number;
  with_challenge: number;
  avg_hours_to_challenge: number | null;
  median_hours_to_challenge: number | null;
  cohorts: RetentionCohort[];
};

export function useAdminStats(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-stats'],
    enabled,
    queryFn: async (): Promise<AdminStats> => {
      if (isDemoMode) {
        const week = (n: number) => new Date(Date.now() - n * 7 * 86_400_000).toISOString();
        return {
          pilots_total: 1284,
          pilots_new_7d: 96,
          pilots_new_30d: 341,
          active_7d: 512,
          matches_7d: 143,
          races_7d: 37,
          time_attacks_7d: 58,
          posts_7d: 221,
          sessions_7d: 44,
          reviews_7d: 31,
          reports_open: demo.pilots.reduce((a, p) => a + p.open_reports, 0),
          requests_pending: 1,
          restricted: demo.pilots.filter((p) => p.banned_at || p.suspended_until).length,
          tracks_total: demoTrackRows().filter((t) => !t.hidden).length,
          tracks_official: demoTrackDetails.filter((t) => t.is_official).length,
          tracks_hidden: demoTrackRows().filter((t) => t.hidden).length,
          tracks_approx: demoTrackRows().filter((t) => t.location_approx).length,
          signups: [41, 58, 63, 52, 77, 89, 104, 96].map((count, i) => ({ week: week(7 - i), count })),
          top_tracks: [
            { id: 't2', name: 'SpeedPark Angers', city: 'Beaucouzé', count: 87 },
            { id: 't3', name: 'Inwall Kart', city: 'Les Ponts-de-Cé', count: 64 },
            { id: 't1', name: 'MK Racing', city: 'Angers', count: 41 },
          ],
        };
      }
      return rpc<AdminStats>('admin_stats');
    },
  });
}

export function useActivityMap(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-activity-map'],
    enabled,
    queryFn: async (): Promise<ActivityDept[]> => {
      if (isDemoMode) {
        // Démo : pilotes répartis autour des circuits de démonstration.
        const byDept = new Map<string, { n: number; lat: number; lng: number }>();
        for (const t of demoTrackDetails) {
          const d = t.postal_code?.slice(0, 2);
          if (!d) continue;
          const cur = byDept.get(d) ?? { n: 0, lat: 0, lng: 0 };
          byDept.set(d, { n: cur.n + 1, lat: cur.lat + t.lat, lng: cur.lng + t.lng });
        }
        const weight: Record<string, number> = { '49': 420, '44': 260, '35': 140, '72': 90, '85': 75, '53': 30, '33': 120, '69': 150, '75': 0 };
        return [...byDept.entries()]
          .map(([dept, v]): ActivityDept => {
            const pilots = weight[dept] ?? Math.round((v.n * 7 + dept.charCodeAt(1)) % 40);
            return {
              dept,
              pilots,
              active_30d: Math.round(pilots * 0.45),
              new_30d: Math.round(pilots * 0.12),
              far_pilots: dept === '53' || dept === '35' ? Math.round(pilots * 0.4) : Math.round(pilots * 0.05),
              tracks: v.n,
              lat: v.lat / v.n,
              lng: v.lng / v.n,
            };
          })
          .concat([{ dept: null, pilots: 64, active_30d: 10, new_30d: 8, far_pilots: 0, tracks: 0, lat: null, lng: null }])
          .sort((a, b) => b.pilots - a.pilots);
      }
      return rpc<ActivityDept[]>('admin_activity_map');
    },
  });
}

/** Département où il manque des kartings : beaucoup de pilotes par circuit, ou beaucoup de pilotes loin d'un circuit. */
export const isShortage = (d: ActivityDept) =>
  d.pilots >= 20 && (d.pilots / Math.max(1, d.tracks) >= 60 || d.far_pilots / d.pilots >= 0.25);

export function useRetention(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-retention'],
    enabled,
    queryFn: async (): Promise<Retention> => {
      if (isDemoMode) {
        const months = ['2026-10', '2026-09', '2026-08', '2026-07', '2026-06', '2026-05'];
        const cohorts = months.map((month, i) => {
          const signups = [212, 341, 298, 187, 164, 82][i];
          return {
            month,
            signups,
            eligible_7d: i === 0 ? 150 : signups,
            returned_7d: Math.round((i === 0 ? 150 : signups) * (0.58 - i * 0.02)),
            eligible_30d: i === 0 ? 0 : signups,
            returned_30d: i === 0 ? 0 : Math.round(signups * (0.36 - i * 0.015)),
            with_challenge: Math.round(signups * (0.41 + i * 0.02)),
            median_hours_to_challenge: [30, 42, 51, 60, 66, 72][i],
          };
        });
        return {
          pilots: 1284,
          eligible_7d: 1222,
          returned_7d: 668,
          eligible_30d: 1072,
          returned_30d: 351,
          with_challenge: 571,
          avg_hours_to_challenge: 94.5,
          median_hours_to_challenge: 41,
          cohorts,
        };
      }
      return rpc<Retention>('admin_retention');
    },
  });
}

// Compte du pilote connecté
