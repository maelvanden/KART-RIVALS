import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/auth-provider';
import { kartLiveries, kartParts, type KartSlot } from '@/features/avatar/config';
import type { Garage, GearItem, GearSlot } from '@/features/garage/catalog';
import {
  demoBuyGearItem,
  demoChooseKartItem,
  demoEquipGearItem,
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
  /** Prix en base des couleurs et des pièces, par identifiant. */
  prices: Record<string, number>;
  owned: string[];
  /** Couleur portée ; null = celle d'origine. */
  color: string | null;
  /** Pièce montée par type ; type absent = d'origine. */
  parts: Partial<Record<KartSlot, string>>;
  /** Numéro de course choisi ; null = celui par défaut. */
  number: number | null;
  /** Faux sur une base sans le choix du numéro. */
  canSetNumber: boolean;
};

// Table absente : base pas encore à jour, le garage reste utilisable avec ce qui est offert.
const missingTable = (code: string | undefined) => code === 'PGRST205' || code === '42P01';

async function loadColors(userId: string) {
  const [colors, mine, worn] = await Promise.all([
    supabase.from('kart_colors').select('id, price'),
    supabase.from('user_kart_colors').select('color_id').eq('profile_id', userId),
    supabase.from('user_kart').select('color_id').eq('profile_id', userId).maybeSingle(),
  ]);
  const error = colors.error ?? mine.error ?? worn.error;
  if (missingTable(error?.code)) return { prices: [], owned: [], color: null };
  if (error) throw error;
  return {
    prices: colors.data!.map((r) => [r.id as string, r.price as number] as const),
    owned: mine.data!.map((r) => r.color_id as string),
    color: (worn.data?.color_id as string | undefined) ?? null,
  };
}

async function loadParts(userId: string) {
  const [catalog, mine, setup] = await Promise.all([
    supabase.from('kart_parts').select('id, price'),
    supabase.from('user_kart_parts').select('part_id').eq('profile_id', userId),
    supabase.from('user_kart_setup').select('slot, part_id').eq('profile_id', userId),
  ]);
  const error = catalog.error ?? mine.error ?? setup.error;
  if (missingTable(error?.code)) return { prices: [], owned: [], parts: {} };
  if (error) throw error;
  return {
    prices: catalog.data!.map((r) => [r.id as string, r.price as number] as const),
    owned: mine.data!.map((r) => r.part_id as string),
    parts: Object.fromEntries(setup.data!.map((r) => [r.slot as KartSlot, r.part_id as string])),
  };
}

async function loadNumber(userId: string) {
  const { data, error } = await supabase.from('user_kart_number').select('number').eq('profile_id', userId).maybeSingle();
  if (missingTable(error?.code)) return { number: null, canSetNumber: false };
  if (error) throw error;
  return { number: (data?.number as number | undefined) ?? null, canSetNumber: true };
}

/** Kart du pilote connecté : prix, achats, couleur, pièces montées et numéro. */
export function useKartWardrobe() {
  const { userId } = useAuth();
  return useQuery({
    queryKey: ['kart-colors', userId],
    enabled: !!userId,
    queryFn: async (): Promise<KartWardrobe> => {
      if (isDemoMode) {
        return {
          prices: Object.fromEntries([...kartLiveries, ...kartParts].map((l) => [l.id, l.price])),
          owned: [...demoKart.owned],
          color: demoKart.color,
          parts: { ...demoKart.parts },
          number: demoKart.number,
          canSetNumber: true,
        };
      }
      const [colors, parts, plate] = await Promise.all([loadColors(userId!), loadParts(userId!), loadNumber(userId!)]);
      return {
        ...plate,
        prices: Object.fromEntries([...colors.prices, ...parts.prices]),
        owned: [...colors.owned, ...parts.owned],
        color: colors.color,
        parts: parts.parts,
      };
    },
  });
}

/** Achète (buy = true) ou monte une couleur de kart (slot absent) ou une pièce. */
export function useChooseKartItem() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    // Les choix faits en rafale avec les flèches s'enregistrent dans l'ordre.
    scope: { id: 'kart' },
    mutationFn: async ({ id, slot, price, buy }: { id: string; slot?: KartSlot; price: number; buy: boolean }) => {
      if (isDemoMode) return demoChooseKartItem(id, slot, price, buy);
      const verb = buy ? 'buy' : 'equip';
      const { error } = slot
        ? await supabase.rpc(`${verb}_kart_part`, { p_part_id: id })
        : await supabase.rpc(`${verb}_kart_color`, { p_color_id: id });
      if (error) throw error;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['kart-colors', userId] }),
        queryClient.invalidateQueries({ queryKey: ['points', userId] }),
      ]),
  });
}

/** Choisit le numéro de course (0 à 99, gratuit). */
export function useSetKartNumber() {
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (number: number) => {
      if (isDemoMode) {
        demoKart.number = number;
        return;
      }
      const { error } = await supabase.rpc('set_kart_number', { p_number: number });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['kart-colors', userId] }),
  });
}
