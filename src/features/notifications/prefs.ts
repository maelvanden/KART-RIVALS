import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';

export type PushCategory = 'reminders' | 'duels' | 'messages' | 'seasons';
export type PushPrefs = Record<PushCategory, boolean>;

export const ALL_ON: PushPrefs = { reminders: true, duels: true, messages: true, seasons: true };

/** Les catégories coupables, dans l'ordre d'affichage. */
export const PUSH_CATEGORIES: { value: PushCategory; title: string; description: string }[] = [
  { value: 'reminders', title: 'Rappels de défi', description: 'Ton défi commence bientôt, un résultat attend ta confirmation, un défi reçu va expirer.' },
  { value: 'duels', title: 'Défis et résultats', description: 'Défi reçu, accepté ou refusé, résultat à confirmer ou validé, courses.' },
  { value: 'messages', title: 'Messages', description: 'Radio Paddock et réactions à tes publications.' },
  { value: 'seasons', title: 'Fin de saison', description: 'Ton classement quand une saison se termine.' },
];

const demoPrefs: PushPrefs = { ...ALL_ON };
const KEY = ['push-prefs'];

/** Réglages de notifications du pilote. Base pas encore à jour : tout reste actif. */
export function usePushPrefs() {
  return useQuery({
    queryKey: KEY,
    queryFn: async (): Promise<PushPrefs> => {
      if (isDemoMode) return { ...demoPrefs };
      const { data, error } = await supabase.rpc('my_push_prefs').single();
      if (error) return ALL_ON;
      return data as PushPrefs;
    },
  });
}

/** Active ou coupe une catégorie ; l'interrupteur bouge tout de suite, puis revient en arrière si l'enregistrement échoue. */
export function useSetPushPref() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ category, enabled }: { category: PushCategory; enabled: boolean }) => {
      if (isDemoMode) {
        demoPrefs[category] = enabled;
        return;
      }
      const { error } = await supabase.rpc('set_push_pref', { p_category: category, p_enabled: enabled });
      if (error) throw error;
    },
    onMutate: async ({ category, enabled }) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const previous = queryClient.getQueryData<PushPrefs>(KEY);
      queryClient.setQueryData<PushPrefs>(KEY, { ...(previous ?? ALL_ON), [category]: enabled });
      return { previous };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(KEY, ctx.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
}
