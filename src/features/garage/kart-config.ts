import { defaultAvatar, kartLiveries, kartParts, kartSlots, type AvatarConfig, type KartSlot } from '@/features/avatar/config';
import type { KartWardrobe } from '@/features/garage/api';

export type KartTab = 'color' | 'number' | KartSlot;

/** Choix en vente (ou offerts) pour une catégorie ; les prix viennent de la base. */
export function kartChoices(tab: Exclude<KartTab, 'number'>, wardrobe: KartWardrobe | undefined) {
  const all: { id: string; name: string; price: number; kartBody?: string; kartCowl?: string }[] =
    tab === 'color' ? [...kartLiveries] : kartParts.filter((p) => p.slot === tab);
  return all.filter((i) => i.price === 0 || wardrobe?.prices[i.id] !== undefined);
}

export const ownsKartItem = (item: { id: string; price: number }, wardrobe: KartWardrobe | undefined) =>
  item.price === 0 || !!wardrobe?.owned.includes(item.id);

/** Kart à afficher : ce qui est enregistré, remplacé par les choix en cours (`picks`). */
export function kartConfig(
  wardrobe: KartWardrobe | undefined,
  picks: Partial<Record<KartTab, string>> = {},
  number = wardrobe?.number ?? defaultAvatar.number,
): Partial<AvatarConfig> {
  const colorId = picks.color ?? wardrobe?.color;
  const livery = kartChoices('color', wardrobe).find((l) => l.id === colorId) ?? kartLiveries[0];
  const parts = kartSlots.map(({ slot }) => {
    const id = picks[slot] ?? wardrobe?.parts[slot];
    const part = kartParts.find((p) => p.slot === slot && p.id === id && kartChoices(slot, wardrobe).some((c) => c.id === id));
    return [slot, part?.value ?? defaultAvatar[slot]];
  });
  return { ...defaultAvatar, ...livery, number, ...Object.fromEntries(parts) };
}
