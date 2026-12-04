import type { AdminAction } from '@/features/admin/panel/actions';
import type { Announcement } from '@/features/admin/panel/announcements';
import type { AdminPilotDetail, AdminPilotRow } from '@/features/admin/panel/pilots';
import type { AdminTrackRow } from '@/features/admin/panel/tracks';
import { demoPilots } from '@/features/social/demo';
import { demoProfile } from '@/lib/demo';

/** Données du panel admin en mode démo, partagées par les modules du panel (les actions s'y inscrivent). */

export const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
export const later = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

/** Petite image en ligne pour essayer « Retirer la photo » en démonstration. */
const DEMO_AVATAR =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#FF6B1A"/><circle cx="48" cy="38" r="18" fill="#161920"/><rect x="20" y="62" width="56" height="34" rx="17" fill="#161920"/></svg>');

export const demo = {
  pilots: [
    { ...demoPilots.p1, created_at: ago(60 * 24 * 40), suspended_until: null, banned_at: null, open_reports: 0, total_reports: 0, is_admin: false },
    { ...demoPilots.p2, created_at: ago(60 * 24 * 12), suspended_until: null, banned_at: null, open_reports: 1, total_reports: 2, is_admin: false },
    { ...demoPilots.p3, created_at: ago(60 * 24 * 3), suspended_until: null, banned_at: null, open_reports: 0, total_reports: 0, is_admin: false },
    { ...demoPilots.p4, avatar_url: DEMO_AVATAR, created_at: ago(60 * 20), suspended_until: null, banned_at: null, open_reports: 1, total_reports: 1, is_admin: false },
    {
      id: demoProfile.id,
      username: demoProfile.username,
      avatar_url: demoProfile.avatar_url,
      elo: demoProfile.elo,
      rank: demoProfile.rank,
      created_at: ago(60 * 24 * 90),
      suspended_until: null,
      banned_at: null,
      open_reports: 0,
      total_reports: 0,
      is_admin: true,
    },
  ] as AdminPilotRow[],
  reasons: {} as Record<string, string | null>,
  // KartiNono a déjà 2 avertissements : le 3e fait apparaître la suspension suggérée.
  warnings: {
    p4: [
      { id: 'w-2', message: 'Nouveaux propos insultants dans les commentaires de l’Actu.', created_at: ago(60 * 24 * 3), acknowledged_at: ago(60 * 24 * 2), admin: 'Admin' },
      { id: 'w-1', message: 'Merci de rester respectueux sur la Radio Paddock.', created_at: ago(60 * 24 * 12), acknowledged_at: ago(60 * 24 * 11), admin: 'Admin' },
    ],
  } as Record<string, NonNullable<AdminPilotDetail['warnings']>>,
  revoked: {} as Record<string, boolean>,
  hidden: {} as Record<string, boolean>,
  created: [] as AdminTrackRow[],
  announcements: [
    {
      id: 'ann-1',
      title: 'Nouveau : la carte regroupe les circuits',
      body: 'Plus de 350 circuits en France ! Zoome sur la carte pour voir les bulles se séparer, ou cherche ton département.',
      link_url: null,
      created_at: ago(60 * 5),
      ends_at: later(6),
      archived_at: null,
      region: null,
      starts_at: ago(60 * 5),
      track_id: null,
      track_name: null,
    },
  ] as Announcement[],
  actions: [
    { id: 2, action: 'announcement', created_at: ago(60 * 5), admin: demoProfile.username, pilot: null, track: null, details: { title: 'Nouveau : la carte regroupe les circuits' } },
    { id: 1, action: 'create_track', created_at: ago(60 * 26), admin: demoProfile.username, pilot: null, track: 'Kart Origins', details: null },
    // Quelques décisions plus anciennes, dont celles d'une modératrice, pour essayer les filtres du journal.
    { id: -1, action: 'warn', created_at: ago(60 * 30), admin: 'Modo_Lea', pilot: 'KartiNono', track: null, details: { number: 2, reason: 'Nouveaux propos insultants dans les commentaires de l’Actu.' } },
    { id: -2, action: 'resolve_report', created_at: ago(60 * 31), admin: 'Modo_Lea', pilot: 'KartiNono', track: null, details: { status: 'reviewed', hidden: true, report_reason: 'harassment' } },
    { id: -3, action: 'hide_content', created_at: ago(60 * 52), admin: 'Modo_Lea', pilot: 'Drift_Max', track: null, details: { kind: 'comment', excerpt: 'T’as triché c’est sûr' } },
    { id: -4, action: 'suspend', created_at: ago(60 * 24 * 3), admin: demoProfile.username, pilot: 'KartiNono', track: null, details: { days: 3, reason: '3 avertissements sans changement de comportement.' } },
    { id: -5, action: 'set_elo', created_at: ago(60 * 24 * 5), admin: demoProfile.username, pilot: 'ApexHunter', track: null, details: { before: 1520, after: 1467, reason: 'Résultat annulé après litige' } },
    { id: -6, action: 'hide_track', created_at: ago(60 * 24 * 9), admin: demoProfile.username, pilot: null, track: 'SpeedPark Angers', details: null },
    { id: -7, action: 'resolve_report', created_at: ago(60 * 24 * 12), admin: 'Modo_Lea', pilot: 'TurboLéa', track: null, details: { status: 'dismissed', hidden: null, report_reason: 'spam' } },
    { id: -8, action: 'cancel_tournament', created_at: ago(60 * 24 * 40), admin: demoProfile.username, pilot: 'ApexHunter', track: 'Inwall Kart', details: { name: 'Coupe de printemps', reason: 'Organisateur injoignable' } },
  ] as AdminAction[],
};

export const logDemo = (action: string, pilot: string | null, track: string | null, details: Record<string, unknown> | null = null) =>
  demo.actions.unshift({ id: Date.now(), action, created_at: new Date().toISOString(), admin: demoProfile.username, pilot, track, details });
