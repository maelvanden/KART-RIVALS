import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/auth-provider';
import { kartLiveries } from '@/features/avatar/config';
import type { Garage, GearItem, GearSlot } from '@/features/garage/catalog';
import {
  demoBuyGearItem,
  demoBuyKartColor,
  demoEquipGearItem,
  demoEquipKartColor,
  demoGarageFor,
  demoGearCatalog,
  demoKart,
  demoWallet,
  isDemoMode,
} from '@/lib/demo';
import { supabase } from '@/lib/supabase';

/** Catalogue de la boutique (la base fait foi pour les prix et les conditions). */
export function useGearCatalog() {
  return useQuery({
    queryKey: ['gear-catalog'],
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<GearItem[]> => {
      if (isDemoMode) return demoGearCatalog;
      const columns = 'id, slot, name, rarity, price, unlock_rank, sort';
      // reward_text n'existe qu'après la migration des collections : sans elle, on relit le catalogue sans cette colonne.
      const withRewards = await supabase.from('gear_items').select(`${columns}, reward_text`).order('sort');
      if (!withRewards.error) return withRewards.data as GearItem[];
      const { data, error } = await supabase.from('gear_items').select(columns).order('sort');
      if (error) throw error;
      return data as GearItem[];
    },
  });
}

/** Collection et équipement porté d'un pilote. */
export function useGarage(profileId: string | undefined) {
  return useQuery({
    queryKey: ['garage', profileId],
    enabled: !!profileId,
    queryFn: async (): Promise<Garage> => {
      if (isDemoMode) {
        const g = demoGarageFor(profileId!);
        return { owned: [...g.owned], equipped: { ...g.equipped } };
      }
      const [items, gear] = await Promise.all([
        supabase.from('user_items').select('item_id').eq('profile_id', profileId!),
        supabase.from('user_gear').select('slot, item_id').eq('profile_id', profileId!),
      ]);
      if (items.error) throw items.error;
      if (gear.error) throw gear.error;
      return {
        owned: items.data.map((r) => r.item_id as string),
        equipped: Object.fromEntries(gear.data.map((r) => [r.slot as GearSlot, r.item_id as string])),
      };
    },
  });
}

/** Solde de points du pilote connecté. */
export function useMyPoints() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['points', userId],
    enabled: !!userId,
    queryFn: async (): Promise<number> => {
      if (isDemoMode) return demoWallet.points;
      const { data, error } = await supabase.from('profiles').select('points').eq('id', userId!).single();
      if (error) throw error;
      return data.points as number;
    },
  });
}

function useInvalidateGarage() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['garage', userId] }),
      queryClient.invalidateQueries({ queryKey: ['points', userId] }),
      queryClient.invalidateQueries({ queryKey: ['worn-helmets'] }),
    ]);
}

/** Achète un objet (ou récupère une récompense de rang) ; il est équipé aussitôt. */
export function useBuyGearItem() {
  const { userId } = useAuth();
  const onSuccess = useInvalidateGarage();
  return useMutation({
    mutationFn: async (item: GearItem) => {
      if (isDemoMode) return demoBuyGearItem(userId!, item);
      const { error } = await supabase.rpc('buy_gear_item', { p_item_id: item.id });
      if (error) throw error;
    },
    onSuccess,
  });
}

/** Porte un objet de sa collection (l'objet de location remet le slot à zéro). */
export function useEquipGearItem() {
  const { userId } = useAuth();
  const onSuccess = useInvalidateGarage();
  return useMutation({
    mutationFn: async (item: GearItem) => {
      if (isDemoMode) return demoEquipGearItem(userId!, item);
      const { error } = await supabase.rpc('equip_gear_item', { p_item_id: item.id });
      if (error) throw error;
    },
    onSuccess,
  });
}

/** Récupère les objets gagnés en jouant (10 duels, série de victoires…) ; renvoie les nouveaux. Sans effet en démo. */
export function useClaimEarnedGear() {
  const onSuccess = useInvalidateGarage();
  return useMutation({
    mutationFn: async (): Promise<string[]> => {
      if (isDemoMode) return [];
      const { data, error } = await supabase.rpc('claim_earned_gear');
      // Base pas encore à jour : on ignore, le garage reste utilisable.
      if (error) return [];
      return (data as string[] | null) ?? [];
    },
    onSuccess: (ids) => (ids.length > 0 ? onSuccess() : undefined),
  });
}

export type KartWardrobe = {
  /** Prix des couleurs payantes en vente, par identifiant. */
  prices: Record<string, number>;
  owned: string[];
  /** Couleur portée ; null = celle d'origine. */
  selected: string | null;
  /** Faux sur une base sans les couleurs payantes : seules les couleurs offertes sont proposées. */
  available: boolean;
};

/** Couleurs de kart du pilote connecté : prix, achats et couleur portée. */
export function useKartWardrobe() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['kart-colors', userId],
    enabled: !!userId,
    queryFn: async (): Promise<KartWardrobe> => {
      if (isDemoMode) {
        return {
          prices: Object.fromEntries(kartLiveries.map((l) => [l.id, l.price])),
          owned: [...demoKart.owned],
          selected: demoKart.selected,
          available: true,
        };
      }
      const [colors, mine, worn] = await Promise.all([
        supabase.from('kart_colors').select('id, price'),
        supabase.from('user_kart_colors').select('color_id').eq('profile_id', userId!),
        supabase.from('user_kart').select('color_id').eq('profile_id', userId!).maybeSingle(),
      ]);
      const error = colors.error ?? mine.error ?? worn.error;
      // Table absente : base pas encore à jour, le garage reste utilisable avec les couleurs offertes.
      if (error?.code === 'PGRST205' || error?.code === '42P01') return { prices: {}, owned: [], selected: null, available: false };
      if (error) throw error;
      return {
        prices: Object.fromEntries(colors.data!.map((r) => [r.id as string, r.price as number])),
        owned: mine.data!.map((r) => r.color_id as string),
        selected: (worn.data?.color_id as string | undefined) ?? null,
        available: true,
      };
    },
  });
}

/** Achète une couleur de kart (buy = true) ou porte une couleur déjà à soi. */
export function useChooseKartColor() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, price, buy }: { id: string; price: number; buy: boolean }) => {
      if (isDemoMode) return buy ? demoBuyKartColor(id, price) : demoEquipKartColor(id);
      const { error } = await supabase.rpc(buy ? 'buy_kart_color' : 'equip_kart_color', { p_color_id: id });
      if (error) throw error;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['kart-colors', userId] }),
        queryClient.invalidateQueries({ queryKey: ['points', userId] }),
      ]),
  });
}
