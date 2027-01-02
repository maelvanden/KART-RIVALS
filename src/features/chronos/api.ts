import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { useAuth } from '@/features/auth/auth-provider';
import { isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';

import type { Lap, Reference } from './parse';

export type ChronoSession = {
  id: string;
  track_id: string;
  session_date: string;
  session_label: string;
  position: number | null;
  laps: Lap[];
  best_lap_ms: number;
  reference: Reference | null;
  track: { name: string; city: string | null } | null;
};

export type NewChronoSession = Omit<ChronoSession, 'id' | 'track'>;

/** Séances du carnet, les plus récentes d'abord. */
export function useChronoSessions() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['chronos', userId],
    enabled: !!userId,
    queryFn: async (): Promise<ChronoSession[]> => {
      if (isDemoMode) return [...demoSessions];
      const { data, error } = await supabase
        .from('chrono_sessions')
        .select('id, track_id, session_date, session_label, position, laps, best_lap_ms, reference, track:tracks (name, city)')
        .order('session_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as unknown as ChronoSession[];
    },
  });
}

const demoSessions: ChronoSession[] = [];

export function useSaveChrono() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: NewChronoSession & { trackName: string }): Promise<string> => {
      const { trackName, ...row } = input;
      if (isDemoMode) {
        const id = `chrono-${Date.now()}`;
        demoSessions.unshift({ ...row, id, track: { name: trackName, city: null } });
        return id;
      }
      const { data, error } = await supabase.from('chrono_sessions').insert(row).select('id').single();
      if (error) {
        throw new Error(error.code === '23505' ? 'Cette séance est déjà dans ton carnet.' : `Enregistrement impossible : ${error.message}`);
      }
      return data.id as string;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['chronos'] }),
  });
}

export function useDeleteChrono() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      if (isDemoMode) {
        demoSessions.splice(demoSessions.findIndex((s) => s.id === id), 1);
        return;
      }
      const { error } = await supabase.from('chrono_sessions').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['chronos'] }),
  });
}

/** Les captures sont hautes et étroites : on garde assez de pixels pour lire les petits chiffres, sous 1 Mo. */
const MAX_WIDTH = 1400;

async function toJpegBase64({ uri, width }: { uri: string; width: number }): Promise<string> {
  const context = ImageManipulator.manipulate(uri);
  if (width > MAX_WIDTH) context.resize({ width: MAX_WIDTH });
  const image = await context.renderAsync();
  for (const compress of [0.8, 0.5, 0.3]) {
    const saved = await image.saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
    if (saved.base64 && saved.base64.length * 0.75 <= 1_000_000) return saved.base64;
  }
  throw new Error('Image trop lourde : recadre la capture sur le tableau « Vos temps au tour ».');
}

const OCR_ERRORS: Record<string, string> = {
  TOO_MANY_SCANS: 'Tu as atteint la limite de lectures pour aujourd’hui. Colle le texte du mail, ou réessaie demain.',
  OCR_UNAVAILABLE: 'La lecture des images est momentanément indisponible. Colle le texte du mail à la place.',
  BAD_IMAGE: 'Cette image n’a pas pu être lue.',
};

/** Choisit une ou deux captures du mail et renvoie le texte qui y est lu ; null si le pilote annule. */
export function useReadScreenshots() {
  return useMutation({
    mutationFn: async (): Promise<string | null> => {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: 3,
        quality: 1,
      });
      if (picked.canceled) return null;
      if (isDemoMode) throw new Error('En mode démo, colle le texte du mail.');
      const texts: string[] = [];
      for (const asset of picked.assets.slice(0, 3)) {
        const { data, error } = await supabase.functions.invoke('timing-email-ocr', { body: { image: await toJpegBase64(asset) } });
        if (error instanceof FunctionsHttpError) {
          const body = (await (error.context as Response).json().catch(() => null)) as { code?: string } | null;
          throw new Error(OCR_ERRORS[body?.code ?? ''] ?? OCR_ERRORS.OCR_UNAVAILABLE);
        }
        if (error) throw error;
        texts.push((data as { text: string }).text);
      }
      return texts.join('\n');
    },
  });
}
