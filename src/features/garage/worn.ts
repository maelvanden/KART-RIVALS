import { useQuery } from '@tanstack/react-query';

import { demoGarageFor, isDemoMode } from '@/lib/demo';
import { supabase } from '@/lib/supabase';

/** Casque porté par pilote (hors location). Une seule requête pour toute l'appli, comme les pilotes vérifiés. */
export function useWornHelmets() {
  return useQuery({
    queryKey: ['worn-helmets'],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Record<string, string>> => {
      if (isDemoMode) {
        return Object.fromEntries(['demo-me', 'p1', 'p3'].flatMap((id) => {
          const helmet = demoGarageFor(id).equipped.helmet;
          return helmet ? [[id, helmet]] : [];
        }));
      }
      const { data, error } = await supabase.from('user_gear').select('profile_id, item_id').eq('slot', 'helmet');
      if (error) throw error;
      return Object.fromEntries((data as { profile_id: string; item_id: string }[]).map((r) => [r.profile_id, r.item_id]));
    },
  });
}

/** Identifiant du casque porté par ce pilote, ou null s'il garde celui de location. */
export function useWornHelmet(pilotId: string | null | undefined): string | null {
  const helmets = useWornHelmets();
  return pilotId ? (helmets.data?.[pilotId] ?? null) : null;
}
