import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { useAuth } from '@/features/auth/auth-provider';
import { socialError } from '@/features/social/errors';
import { isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';

export type PrlConfig = {
  tagline: string | null;
  description: string | null;
  rules: string | null;
  discord_invite_url: string | null;
  logo_url: string | null;
  banner_url: string | null;
};
/** Champs texte du formulaire de la fiche ligue. */
export type PrlConfigInput = {
  tagline: string;
  description: string;
  rules: string;
  discord_invite_url: string;
  /** Image choisie dans la galerie : undefined = inchangée, null = retirée, texte = nouvelle image (URI locale). */
  logoUri?: string | null;
  bannerUri?: string | null;
};
export type PrlSeason = { id: string; name: string; game: string | null; is_active: boolean };
export type PrlRound = {
  id: string;
  season_id: string;
  round_no: number;
  title: string;
  circuit: string | null;
  car_class: string | null;
  /** Ancien texte libre, lu pour les manches créées avant les formats structurés. */
  format: string | null;
  game: string | null;
  race_format: string | null;
  quali_format: string | null;
  starts_at: string;
  registered: number;
};
export type PrlStanding = {
  id: string;
  season_id: string;
  driver_name: string;
  profile_id: string | null;
  points: number;
  wins: number;
  podiums: number;
  rounds_played: number;
};
export type PrlNews = { id: string; title: string; body: string; link_url: string | null; pinned: boolean; created_at: string };

export type PrlRoundInput = {
  round_no: number;
  title: string;
  circuit: string;
  car_class: string;
  game: string;
  race_format: string;
  quali_format: string;
  starts_at: string;
};
export type PrlStandingInput = {
  driver_name: string;
  points: number;
  wins: number;
  podiums: number;
  rounds_played: number;
};

const PRL_KEYS = ['prl'];

// ---------- Mode démo ----------
const inDays = (days: number, hour = 21) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const demoConfig: PrlConfig = {
  tagline: 'La ligue sim racing qui vit sur Discord',
  description: 'Pace Racing League : championnats sim racing, courses en ligne et communauté sur Discord.',
  rules: '1. Respect avant tout : pas d’insultes, pas de conduite dangereuse.\n2. Présence au briefing 15 min avant le départ.\n3. Les décisions des commissaires sont définitives.',
  discord_invite_url: null,
  logo_url: null,
  banner_url: null,
};
const demoSeason: PrlSeason = { id: 'prl-s1', name: 'Saison 1', game: 'Assetto Corsa Competizione', is_active: true };
const demoRounds: PrlRound[] = [
  { id: 'prl-r1', season_id: 'prl-s1', round_no: 1, title: 'Manche d’ouverture', circuit: 'Monza', car_class: 'GT3', format: null, game: 'Assetto Corsa Competizione', race_format: 'laps:25', quali_format: 'min:15', starts_at: inDays(-14), registered: 18 },
  { id: 'prl-r2', season_id: 'prl-s1', round_no: 2, title: 'Grand Prix de Spa', circuit: 'Spa-Francorchamps', car_class: 'GT3', format: null, game: 'Assetto Corsa Competizione', race_format: 'laps:30', quali_format: 'min:15', starts_at: inDays(4), registered: 14 },
  { id: 'prl-r3', season_id: 'prl-s1', round_no: 3, title: 'Nocturne F1 à Monaco', circuit: 'Monaco', car_class: 'F1', format: null, game: 'F1 25', race_format: 'pct:35', quali_format: 'f1-q123', starts_at: inDays(18), registered: 6 },
];
const demoStandings: PrlStanding[] = [
  { id: 'prl-p1', season_id: 'prl-s1', driver_name: 'Apex Hunter', profile_id: null, points: 25, wins: 1, podiums: 1, rounds_played: 1 },
  { id: 'prl-p2', season_id: 'prl-s1', driver_name: 'Late Braker', profile_id: null, points: 18, wins: 0, podiums: 1, rounds_played: 1 },
  { id: 'prl-p3', season_id: 'prl-s1', driver_name: 'Slipstream', profile_id: null, points: 15, wins: 0, podiums: 1, rounds_played: 1 },
];
const demoNews: PrlNews[] = [
  { id: 'prl-n1', title: 'Inscriptions ouvertes pour Spa', body: 'La manche 2 se court sur le circuit de Spa-Francorchamps. Inscris-toi dans l’appli et confirme ta présence sur Discord.', link_url: null, pinned: true, created_at: inDays(-2, 12) },
];
const demoRegistered = new Set<string>();

// ---------- Lecture ----------
export function usePrlConfig() {
  return useQuery({
    queryKey: [...PRL_KEYS, 'config'],
    queryFn: async (): Promise<PrlConfig | null> => {
      if (isDemoMode) return demoConfig;
      const { data, error } = await supabase
        .from('prl_config')
        .select('tagline, description, rules, discord_invite_url, logo_url, banner_url')
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** Saison active, ou la plus récente à défaut. */
export function usePrlSeason() {
  return useQuery({
    queryKey: [...PRL_KEYS, 'season'],
    queryFn: async (): Promise<PrlSeason | null> => {
      if (isDemoMode) return demoSeason;
      const { data, error } = await supabase
        .from('prl_seasons')
        .select('id, name, game, is_active')
        .order('is_active', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function usePrlRounds(seasonId: string | undefined) {
  return useQuery({
    queryKey: [...PRL_KEYS, 'rounds', seasonId],
    enabled: !!seasonId,
    queryFn: async (): Promise<PrlRound[]> => {
      if (isDemoMode) {
        return demoRounds.map((r) => ({ ...r, registered: r.registered + (demoRegistered.has(r.id) ? 1 : 0) }));
      }
      const { data, error } = await supabase
        .from('prl_rounds')
        .select(
          'id, season_id, round_no, title, circuit, car_class, format, game, race_format, quali_format, starts_at, registrations:prl_registrations (count)',
        )
        .eq('season_id', seasonId!)
        .order('starts_at');
      if (error) throw error;
      return (data as unknown as (Omit<PrlRound, 'registered'> & { registrations: { count: number }[] })[]).map(
        ({ registrations, ...r }) => ({ ...r, registered: registrations[0]?.count ?? 0 }),
      );
    },
  });
}

/** Manches auxquelles je suis inscrit (ids). */
export function useMyPrlRegistrations() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: [...PRL_KEYS, 'mine', userId],
    enabled: !!userId,
    queryFn: async (): Promise<Set<string>> => {
      if (isDemoMode) return new Set(demoRegistered);
      const { data, error } = await supabase.from('prl_registrations').select('round_id').eq('profile_id', userId!);
      if (error) throw error;
      return new Set(data.map((r) => r.round_id as string));
    },
  });
}

export function usePrlStandings(seasonId: string | undefined) {
  return useQuery({
    queryKey: [...PRL_KEYS, 'standings', seasonId],
    enabled: !!seasonId,
    queryFn: async (): Promise<PrlStanding[]> => {
      if (isDemoMode) return [...demoStandings].sort((a, b) => b.points - a.points || b.wins - a.wins);
      const { data, error } = await supabase
        .from('prl_standings')
        .select('id, season_id, driver_name, profile_id, points, wins, podiums, rounds_played')
        .eq('season_id', seasonId!)
        .order('points', { ascending: false })
        .order('wins', { ascending: false })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });
}

export function usePrlNews() {
  return useQuery({
    queryKey: [...PRL_KEYS, 'news'],
    queryFn: async (): Promise<PrlNews[]> => {
      if (isDemoMode) return demoNews;
      const { data, error } = await supabase
        .from('prl_news')
        .select('id, title, body, link_url, pinned, created_at')
        .order('pinned', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      return data;
    },
  });
}

// ---------- Actions des pilotes ----------
function useInvalidatePrl() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: PRL_KEYS });
}

/** S'inscrire à une manche, ou se désinscrire. */
export function useToggleRegistration() {
  const { userId } = useAuth();
  const invalidate = useInvalidatePrl();
  return useMutation({
    mutationFn: async ({ roundId, registered }: { roundId: string; registered: boolean }) => {
      if (isDemoMode) {
        if (registered) demoRegistered.delete(roundId);
        else demoRegistered.add(roundId);
        return;
      }
      const query = registered
        ? supabase.from('prl_registrations').delete().eq('round_id', roundId).eq('profile_id', userId!)
        : supabase.from('prl_registrations').insert({ round_id: roundId, profile_id: userId! });
      const { error } = await query;
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

// ---------- Gestion (admins appli) ----------
const clean = (s: string) => s.trim() || null;

// ---------- Logo et bannière ----------
export type PrlImageKind = 'logo' | 'banner';

/** Logo carré (1:1) ou bannière large (2:1) : dimensions d'arrivée après recadrage. */
const IMAGE_SPEC = {
  logo: { aspect: [1, 1] as [number, number], width: 512, format: SaveFormat.PNG, ext: 'png', mime: 'image/png' },
  banner: { aspect: [2, 1] as [number, number], width: 1280, format: SaveFormat.JPEG, ext: 'jpg', mime: 'image/jpeg' },
};

/** Ouvre la galerie avec le bon recadrage. Renvoie l'URI locale, ou null si annulé. */
export async function pickPrlImage(kind: PrlImageKind): Promise<string | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error('Autorise l’accès à tes photos pour choisir une image.');
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: IMAGE_SPEC[kind].aspect,
    quality: 0.8,
  });
  return result.canceled ? null : result.assets[0].uri;
}

/** Redimensionne et envoie dans prl-assets/logo.png ou banner.jpg ; renvoie le lien public. */
async function uploadPrlImage(kind: PrlImageKind, localUri: string): Promise<string> {
  const spec = IMAGE_SPEC[kind];
  const context = ImageManipulator.manipulate(localUri);
  context.resize({ width: spec.width });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.8, format: spec.format });
  const bytes = await (await fetch(saved.uri)).arrayBuffer();
  const path = `${kind === 'logo' ? 'logo' : 'banner'}.${spec.ext}`;
  const { error } = await supabase.storage.from('prl-assets').upload(path, bytes, { contentType: spec.mime, upsert: true });
  if (error) throw socialError(error);
  const { data } = supabase.storage.from('prl-assets').getPublicUrl(path);
  // Même chemin à chaque envoi : le paramètre de version force le rafraîchissement des caches.
  return `${data.publicUrl}?v=${Date.now()}`;
}

export function useSavePrlConfig() {
  const invalidate = useInvalidatePrl();
  return useMutation({
    mutationFn: async (input: PrlConfigInput) => {
      if (isDemoMode) {
        // Pas de stockage en démo : l'image locale sert directement.
        Object.assign(demoConfig, {
          tagline: clean(input.tagline),
          description: clean(input.description),
          rules: clean(input.rules),
          discord_invite_url: clean(input.discord_invite_url),
          ...(input.logoUri !== undefined ? { logo_url: input.logoUri } : {}),
          ...(input.bannerUri !== undefined ? { banner_url: input.bannerUri } : {}),
        });
        return;
      }
      const images: Partial<Pick<PrlConfig, 'logo_url' | 'banner_url'>> = {};
      if (input.logoUri !== undefined) images.logo_url = input.logoUri ? await uploadPrlImage('logo', input.logoUri) : null;
      if (input.bannerUri !== undefined) images.banner_url = input.bannerUri ? await uploadPrlImage('banner', input.bannerUri) : null;
      const { error } = await supabase
        .from('prl_config')
        .update({
          tagline: clean(input.tagline),
          description: clean(input.description),
          rules: clean(input.rules),
          discord_invite_url: clean(input.discord_invite_url),
          ...images,
          updated_at: new Date().toISOString(),
        })
        .eq('id', true);
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

export function useCreatePrlSeason() {
  const invalidate = useInvalidatePrl();
  return useMutation({
    mutationFn: async (input: { name: string; game: string }) => {
      if (isDemoMode) return;
      // L'index unique n'autorise qu'une saison active : on désactive l'ancienne avant d'activer la nouvelle.
      const off = await supabase.from('prl_seasons').update({ is_active: false }).eq('is_active', true);
      if (off.error) throw socialError(off.error);
      const { error } = await supabase
        .from('prl_seasons')
        .insert({ name: input.name.trim(), game: clean(input.game), is_active: true });
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

/** Crée une manche, ou modifie celle dont l'id est donné. */
export function useSavePrlRound(seasonId: string | undefined) {
  const invalidate = useInvalidatePrl();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: PrlRoundInput }) => {
      if (!seasonId) throw new Error('Crée d’abord une saison.');
      const fields = {
        round_no: input.round_no,
        title: input.title.trim(),
        circuit: clean(input.circuit),
        car_class: clean(input.car_class),
        game: clean(input.game),
        race_format: clean(input.race_format),
        quali_format: clean(input.quali_format),
        starts_at: input.starts_at,
      };
      if (isDemoMode) {
        const existing = demoRounds.find((r) => r.id === id);
        if (existing) Object.assign(existing, fields);
        else demoRounds.push({ id: `prl-r-${Date.now()}`, season_id: seasonId, format: null, registered: 0, ...fields });
        demoRounds.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
        return;
      }
      const { error } = id
        ? await supabase.from('prl_rounds').update(fields).eq('id', id)
        : await supabase.from('prl_rounds').insert({ season_id: seasonId, ...fields });
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

export function useDeletePrlRound() {
  const invalidate = useInvalidatePrl();
  return useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) {
        const i = demoRounds.findIndex((r) => r.id === id);
        if (i >= 0) demoRounds.splice(i, 1);
        return;
      }
      const { error } = await supabase.from('prl_rounds').delete().eq('id', id);
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

/** Ajoute ou met à jour la ligne d'un pilote au classement (clé : saison + nom). */
export function useSavePrlStanding(seasonId: string | undefined) {
  const invalidate = useInvalidatePrl();
  return useMutation({
    mutationFn: async (input: PrlStandingInput) => {
      if (!seasonId) throw new Error('Crée d’abord une saison.');
      if (isDemoMode) return;
      const { error } = await supabase
        .from('prl_standings')
        .upsert({ season_id: seasonId, ...input, driver_name: input.driver_name.trim() }, { onConflict: 'season_id,driver_name' });
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

export function useDeletePrlStanding() {
  const invalidate = useInvalidatePrl();
  return useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) return;
      const { error } = await supabase.from('prl_standings').delete().eq('id', id);
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

export function usePublishPrlNews() {
  const { userId } = useAuth();
  const invalidate = useInvalidatePrl();
  return useMutation({
    mutationFn: async (input: { title: string; body: string; link_url: string; pinned: boolean }) => {
      if (isDemoMode) return;
      const { error } = await supabase.from('prl_news').insert({
        title: input.title.trim(),
        body: input.body.trim(),
        link_url: clean(input.link_url),
        pinned: input.pinned,
        author_id: userId,
      });
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}

export function useDeletePrlNews() {
  const invalidate = useInvalidatePrl();
  return useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) return;
      const { error } = await supabase.from('prl_news').delete().eq('id', id);
      if (error) throw socialError(error);
    },
    onSuccess: invalidate,
  });
}


/** Manche pas encore commencée (hors composant : le lint interdit Date.now() au rendu). */
export const hasStarted = (iso: string) => Date.parse(iso) <= Date.now();
