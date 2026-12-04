import { useMutation, useQuery } from '@tanstack/react-query';

import { demo, logDemo } from '@/features/admin/panel/demo-store';
import { rpc, useInvalidate } from '@/features/admin/panel/shared';
import { socialError } from '@/features/social/errors';
import { demoProfile, isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';

/** Panel admin : annonces officielles et leur audience. */

export type Announcement = {
  id: string;
  title: string;
  body: string;
  link_url: string | null;
  created_at: string;
  ends_at: string;
  archived_at: string | null;
  /** Région ciblée ; null = toute la France. */
  region: string | null;
  /** Début d'affichage (dans le futur : annonce programmée). */
  starts_at: string;
  /** Circuit ciblé : pilotes dont c'est le favori ou qui y ont roulé ces 90 jours. */
  track_id: string | null;
  track_name: string | null;
};

/** Pilotes touchés par région (région null = pilotes sans circuit favori ni position). */
export type AnnouncementAudience = { region: string | null; pilots: number }[];

export function useAdminAnnouncements(enabled: boolean) {
  return useQuery({
    queryKey: ['announcements', 'admin'],
    enabled,
    queryFn: async (): Promise<Announcement[]> => {
      if (isDemoMode) return demo.announcements.map((a) => ({ ...a }));
      const { data, error } = await supabase
        .from('announcements')
        .select(ANNOUNCEMENT_COLUMNS)
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw socialError(error);
      return (data as unknown as AnnouncementRow[]).map(toAnnouncement);
    },
  });
}

const ANNOUNCEMENT_COLUMNS = 'id, title, body, link_url, created_at, starts_at, ends_at, archived_at, region, track_id, track:tracks (name)';

type AnnouncementRow = Omit<Announcement, 'track_name'> & { track: { name: string } | null };

const toAnnouncement = ({ track, ...a }: AnnouncementRow): Announcement => ({ ...a, track_name: track?.name ?? null });

/** Annonce en cours la plus récente qui concerne le pilote (nationale, de sa région ou de ses circuits). */
export function useLiveAnnouncement() {
  return useQuery({
    queryKey: ['announcements', 'live'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Announcement | null> => {
      if (isDemoMode) {
        // Le pilote de démo court en Pays de la Loire.
        return (
          demo.announcements.find(
            (a) =>
              !a.archived_at &&
              Date.parse(a.starts_at) <= Date.now() &&
              Date.parse(a.ends_at) > Date.now() &&
              (!a.region || a.region === 'Pays de la Loire') &&
              (!a.track_id || a.track_id === demoProfile.home_track_id),
          ) ?? null
        );
      }
      const now = new Date().toISOString();
      const { data, error } = await supabase
        .from('announcements')
        .select(ANNOUNCEMENT_COLUMNS)
        .is('archived_at', null)
        .lte('starts_at', now)
        .gt('ends_at', now)
        .order('starts_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data ? toAnnouncement(data as unknown as AnnouncementRow) : null;
    },
  });
}

export function usePublishAnnouncement() {
  const invalidate = useInvalidate('announcements', 'admin-actions');
  return useMutation({
    mutationFn: async ({
      title,
      body,
      link,
      days,
      region,
      track,
      startsAt,
      push,
    }: {
      title: string;
      body: string;
      link?: string;
      days: number;
      region?: string | null;
      track?: { id: string; name: string } | null;
      /** Null : tout de suite. */
      startsAt?: Date | null;
      /** Notification : information de service (tous les destinataires) ou promo (ceux qui ont accepté). */
      push?: 'important' | 'promo' | null;
    }) => {
      if (title.trim().length < 3) throw new Error('Le titre doit faire entre 3 et 80 caractères.');
      if (!body.trim()) throw new Error('Écris le message de l’annonce.');
      if (link?.trim() && !/^https:\/\//.test(link.trim())) throw new Error('Le lien doit commencer par https://');
      if (isDemoMode) {
        const start = startsAt && startsAt.getTime() > Date.now() ? startsAt : new Date();
        demo.announcements.unshift({
          id: `ann-${Date.now()}`,
          title: title.trim(),
          body: body.trim(),
          link_url: link?.trim() || null,
          created_at: new Date().toISOString(),
          starts_at: start.toISOString(),
          ends_at: new Date(start.getTime() + days * 86_400_000).toISOString(),
          archived_at: null,
          region: region ?? null,
          track_id: track?.id ?? null,
          track_name: track?.name ?? null,
        });
        logDemo('announcement', null, track?.name ?? null, { title: title.trim(), region: region ?? undefined });
        return;
      }
      await rpc('admin_publish_announcement', {
        p_title: title,
        p_body: body,
        p_link: link?.trim() || null,
        p_days: days,
        p_region: region ?? null,
        p_track_id: track?.id ?? null,
        p_starts_at: startsAt ? startsAt.toISOString() : null,
        p_push: push ?? null,
      });
    },
    onSuccess: invalidate,
  });
}

export function useAnnouncementAudience(enabled: boolean) {
  return useQuery({
    queryKey: ['announcement-audience'],
    enabled,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<AnnouncementAudience> => {
      if (isDemoMode) {
        return [
          { region: 'Pays de la Loire', pilots: 512 },
          { region: 'Bretagne', pilots: 236 },
          { region: null, pilots: 188 },
          { region: 'Île-de-France', pilots: 121 },
          { region: 'Hauts-de-France', pilots: 64 },
          { region: 'Normandie', pilots: 58 },
          { region: 'Nouvelle-Aquitaine', pilots: 41 },
        ];
      }
      return rpc<AnnouncementAudience>('admin_announcement_audience');
    },
  });
}

/** Pilotes touchés par une annonce sur ce circuit. */
export function useTrackAudience(trackId: string | null) {
  return useQuery({
    queryKey: ['announcement-audience', 'track', trackId],
    enabled: !!trackId,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<number> => {
      if (isDemoMode) return trackId === 't2' ? 87 : 34;
      return rpc<number>('admin_track_audience', { p_track: trackId });
    },
  });
}

export function useArchiveAnnouncement() {
  const invalidate = useInvalidate('announcements');
  return useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) {
        const a = demo.announcements.find((x) => x.id === id);
        if (a) a.archived_at = new Date().toISOString();
        return;
      }
      await rpc('admin_archive_announcement', { p_id: id });
    },
    onSuccess: invalidate,
  });
}

// Modération de l'Actu
