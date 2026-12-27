import type { AvatarConfig } from '@/features/avatar/config';
import type { Garage } from '@/features/garage/catalog';

/** Teintes (principale, secondaire) de chaque équipement, reprises de scripts/generate-gear-art.mjs. */
const tones: Record<string, [string, string]> = {
  'helmet-rental': ['#7D838D', '#555B64'],
  'helmet-street': ['#F2F4F7', '#1C1F25'],
  'helmet-neon': ['#1B1E26', '#DEFF00'],
  'helmet-thunder': ['#1D3B8F', '#5AA9FF'],
  'helmet-inferno': ['#1A1A1C', '#FF6B1A'],
  'helmet-crown': ['#F2B630', '#9C6B0E'],
  'helmet-ice': ['#EAF6FF', '#5ED3FF'],
  'helmet-sunset': ['#4B1F7A', '#FF7A59'],
  'helmet-laurel': ['#0E3B2E', '#F2B630'],
  'helmet-duelist': ['#D7263D', '#F2F4F7'],
  'helmet-record': ['#101216', '#FFC83D'],
  'suit-rental': ['#56627A', '#3B4456'],
  'suit-classic': ['#D7263D', '#F2F4F7'],
  'suit-neon': ['#1B1E26', '#DEFF00'],
  'suit-thunder': ['#1D3B8F', '#5AA9FF'],
  'suit-carbon': ['#2B2E34', '#16181B'],
  'suit-champion': ['#F2F4F7', '#C9961F'],
  'suit-camo': ['#3E4A2F', '#6B7B4A'],
  'suit-sunset': ['#4B1F7A', '#FF7A59'],
  'suit-laurel': ['#0E3B2E', '#F2B630'],
  'suit-tournament': ['#2A1250', '#B26BFF'],
  'gloves-rental': ['#7D838D', '#555B64'],
  'gloves-grip': ['#F2F4F7', '#1C1F25'],
  'gloves-neon': ['#1B1E26', '#DEFF00'],
  'gloves-inferno': ['#1A1A1C', '#FF6B1A'],
  'gloves-gold': ['#F2B630', '#9C6B0E'],
  'gloves-ice': ['#EAF6FF', '#5ED3FF'],
  'gloves-sunset': ['#4B1F7A', '#FF7A59'],
  'gloves-victor': ['#C9CED6', '#6B7380'],
  'shoes-rental': ['#7D838D', '#555B64'],
  'shoes-sprint': ['#D7263D', '#F2F4F7'],
  'shoes-neon': ['#1B1E26', '#DEFF00'],
  'shoes-thunder': ['#1D3B8F', '#5AA9FF'],
  'shoes-carbon': ['#2B2E34', '#16181B'],
  'shoes-camo': ['#3E4A2F', '#6B7B4A'],
  'shoes-sunset': ['#4B1F7A', '#FF7A59'],
  'shoes-explorer': ['#0F5A4B', '#7DE3C3'],
  'rib-rental': ['#7D838D', '#555B64'],
  'rib-shield': ['#1C1F25', '#F2F4F7'],
  'rib-neon': ['#1B1E26', '#DEFF00'],
  'rib-titan': ['#2B2E34', '#16181B'],
  'rib-legend': ['#FF6B1A', '#7A2600'],
  'rib-ice': ['#EAF6FF', '#5ED3FF'],
  'rib-camo': ['#3E4A2F', '#6B7B4A'],
  'rib-unbeaten': ['#0B2A4A', '#00E5FF'],
};

/** Habille le pilote 3D avec l'équipement porté (location pour un emplacement vide). */
export function driverLook(equipped: Garage['equipped'] = {}): Partial<AvatarConfig> {
  const of = (id: string | undefined, rental: string) => tones[id ?? rental] ?? tones[rental];
  const [helmetBase, helmetStripe] = of(equipped.helmet, 'helmet-rental');
  const [suitBase, suitAccent] = of(equipped.suit, 'suit-rental');
  const [gloveColor] = of(equipped.gloves, 'gloves-rental');
  const [bootColor] = of(equipped.shoes, 'shoes-rental');
  const [ribColor, ribAccent] = of(equipped.rib_protector, 'rib-rental');
  return { driver: true, helmetBase, helmetStripe, suitBase, suitAccent, gloveColor, bootColor, ribColor, ribAccent };
}
