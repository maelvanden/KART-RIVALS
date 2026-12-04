import { useMutation, useQuery } from '@tanstack/react-query';

import { ago, demo, logDemo } from '@/features/admin/panel/demo-store';
import { rpc, useInvalidate } from '@/features/admin/panel/shared';
import { demoProfile, demoTrackDetails, isDemoMode } from '@/lib/demo';

/** Panel admin : circuits (liste, création, masquage, fusion, corrections proposées, circuits officiels). */

export type AdminTrackRow = {
  id: string;
  name: string;
  city: string;
  postal_code: string | null;
  region: string | null;
  is_indoor: boolean;
  is_official: boolean;
  hidden: boolean;
  location_approx: boolean;
  has_contact: boolean;
  has_length: boolean;
  has_description: boolean;
  has_cover: boolean;
  created_at: string;
};

export type NewTrackInput = {
  name: string;
  city: string;
  postal_code?: string;
  address?: string;
  region?: string;
  is_indoor: boolean;
  length_m?: string;
  kart_power?: string;
  website?: string;
  phone?: string;
  description?: string;
  lat: number;
  lng: number;
};

export type TrackCorrection = {
  id: string;
  track_id: string;
  track_name: string;
  track_city: string;
  kind: 'hours' | 'closed' | 'position' | 'contact' | 'info' | 'other';
  message: string | null;
  suggested_lat: number | null;
  suggested_lng: number | null;
  current_lat: number | null;
  current_lng: number | null;
  status: 'open' | 'applied' | 'dismissed';
  created_at: string;
  author_id: string | null;
  author: string | null;
  handled_by: string | null;
  handled_at: string | null;
};

export type OfficialTrack = {
  id: string;
  name: string;
  city: string;
  postal_code: string | null;
  admins: string[] | null;
  admins_since: string | null;
  page_updated_at: string | null;
  page_updated_by: string | null;
  last_event_at: string | null;
  events_total: number;
  events_upcoming: number;
  promos_active: number;
  promo_reveals: number;
  interests: number;
  photos: number;
  corrections_open: number;
  last_activity: string | null;
};

const demoCorrections: TrackCorrection[] = [
  { id: 'tc1', track_id: 't3', track_name: 'Inwall Kart', track_city: 'Les Ponts-de-Cé', kind: 'hours', message: 'Maintenant fermé le lundi, ouvert jusqu’à 23 h le samedi.', suggested_lat: null, suggested_lng: null, current_lat: 47.4284, current_lng: -0.5434, status: 'open', created_at: ago(90), author_id: 'p1', author: 'TurboLéa', handled_by: null, handled_at: null },
  { id: 'tc2', track_id: 't2', track_name: 'SpeedPark Angers', track_city: 'Beaucouzé', kind: 'position', message: 'L’entrée est de l’autre côté du centre commercial.', suggested_lat: 47.4752, suggested_lng: -0.6265, current_lat: 47.4742, current_lng: -0.6301, status: 'open', created_at: ago(300), author_id: 'p3', author: 'ApexHunter', handled_by: null, handled_at: null },
];

export const demoTrackRows = (): AdminTrackRow[] => [
  ...demoTrackDetails.map((t) => ({
    id: t.id,
    name: t.name,
    city: t.city,
    postal_code: t.postal_code,
    region: t.region,
    is_indoor: t.is_indoor,
    is_official: !!t.is_official,
    hidden: !!demo.hidden[t.id],
    location_approx: ['Kids Racing Land', 'SpeedPark Rennes', 'Défis Parc', 'Weekart', 'Karrousel'].includes(t.name),
    has_contact: !!(t.website || t.phone),
    has_length: t.length_m != null,
    has_description: !!t.description,
    has_cover: !!t.cover_url,
    created_at: ago(60 * 24 * 30),
  })),
  ...demo.created,
];

export function useAdminTracks(enabled = true) {
  return useQuery({
    queryKey: ['admin-tracks'],
    enabled,
    queryFn: async (): Promise<AdminTrackRow[]> => {
      if (isDemoMode) return demoTrackRows();
      return rpc<AdminTrackRow[]>('admin_tracks');
    },
  });
}

export function useCreateTrack() {
  const invalidate = useInvalidate('admin-tracks', 'tracks-map', 'admin-stats', 'admin-actions');
  return useMutation({
    mutationFn: async (input: NewTrackInput): Promise<string> => {
      if (!input.name.trim() || !input.city.trim()) throw new Error('Le nom et la ville sont obligatoires.');
      if (isDemoMode) {
        const id = `new-${Date.now()}`;
        demo.created.push({
          id,
          name: input.name.trim(),
          city: input.city.trim(),
          postal_code: input.postal_code ?? null,
          region: input.region ?? null,
          is_indoor: input.is_indoor,
          is_official: false,
          hidden: false,
          location_approx: false,
          has_contact: !!(input.website || input.phone),
          has_length: !!input.length_m,
          has_description: !!input.description,
          has_cover: false,
          created_at: new Date().toISOString(),
        });
        logDemo('create_track', null, input.name.trim());
        return id;
      }
      return rpc<string>('admin_create_track', { p_data: input });
    },
    onSuccess: invalidate,
  });
}

export function useSetTrackHidden() {
  const invalidate = useInvalidate('admin-tracks', 'tracks-map', 'tracks', 'admin-stats', 'admin-actions');
  return useMutation({
    mutationFn: async ({ trackId, hidden }: { trackId: string; hidden: boolean }) => {
      if (isDemoMode) {
        demo.hidden[trackId] = hidden;
        logDemo(hidden ? 'hide_track' : 'show_track', null, demoTrackRows().find((t) => t.id === trackId)?.name ?? null);
        return;
      }
      await rpc('admin_set_track_hidden', { p_track_id: trackId, p_hidden: hidden });
    },
    onSuccess: invalidate,
  });
}

export function useMergeTracks() {
  const invalidate = useInvalidate('admin-tracks', 'tracks-map', 'tracks', 'admin-stats', 'admin-actions');
  return useMutation({
    mutationFn: async ({ fromId, intoId }: { fromId: string; intoId: string }) => {
      if (fromId === intoId) throw new Error('Choisis deux circuits différents.');
      if (isDemoMode) {
        demo.hidden[fromId] = true;
        logDemo('merge_track', null, demoTrackRows().find((t) => t.id === intoId)?.name ?? null);
        return;
      }
      await rpc('admin_merge_tracks', { p_from: fromId, p_into: intoId });
    },
    onSuccess: invalidate,
  });
}

// Annonces

export function useTrackCorrections(status: 'open' | 'done', enabled: boolean) {
  return useQuery({
    queryKey: ['track-corrections', status],
    enabled,
    queryFn: async (): Promise<TrackCorrection[]> => {
      if (isDemoMode) return demoCorrections.filter((c) => (status === 'open') === (c.status === 'open')).map((c) => ({ ...c }));
      return rpc<TrackCorrection[]>('admin_track_corrections', { p_status: status });
    },
  });
}

export function useResolveTrackCorrection() {
  const invalidate = useInvalidate('track-corrections', 'admin-tracks', 'tracks-map', 'admin-actions', 'admin-officials');
  return useMutation({
    mutationFn: async ({ id, status, applyPosition }: { id: string; status: 'applied' | 'dismissed'; applyPosition?: boolean }) => {
      if (isDemoMode) {
        const c = demoCorrections.find((x) => x.id === id);
        if (c) {
          c.status = status;
          c.handled_by = demoProfile.username;
          c.handled_at = new Date().toISOString();
          logDemo('track_correction', c.author, c.track_name, { decision: status, kind: c.kind });
        }
        return;
      }
      await rpc('resolve_track_correction', { p_id: id, p_status: status, p_apply_position: !!applyPosition });
    },
    onSuccess: invalidate,
  });
}

export function useOfficialTracks(enabled: boolean) {
  return useQuery({
    queryKey: ['admin-officials'],
    enabled,
    queryFn: async (): Promise<OfficialTrack[]> => {
      if (isDemoMode) {
        return demoTrackDetails
          .filter((t) => t.is_official)
          .map((t, i) => ({
            id: t.id,
            name: t.name,
            city: t.city,
            postal_code: t.postal_code,
            admins: i === 0 ? [demoProfile.username] : ['KartiNono', 'Gérant_SP'],
            admins_since: ago(60 * 24 * (40 + i * 20)),
            page_updated_at: i === 0 ? ago(60 * 24 * 2) : ago(60 * 24 * 75),
            page_updated_by: i === 0 ? demoProfile.username : 'KartiNono',
            last_event_at: i === 0 ? ago(60 * 24 * 5) : null,
            events_total: i === 0 ? 6 : 0,
            events_upcoming: i === 0 ? 2 : 0,
            promos_active: i === 0 ? 1 : 0,
            promo_reveals: i === 0 ? 37 : 0,
            interests: i === 0 ? 54 : 0,
            photos: 8 - i * 5,
            corrections_open: demoCorrections.filter((c) => c.track_id === t.id && c.status === 'open').length,
            last_activity: i === 0 ? ago(60 * 24 * 2) : ago(60 * 24 * 75),
          }));
      }
      return rpc<OfficialTrack[]>('admin_official_tracks');
    },
  });
}

// Statistiques avancées
