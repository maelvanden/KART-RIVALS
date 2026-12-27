/** Personnalisation du pilote 3D. Les identifiants sont stockés tels quels (jsonb) : ne pas les renommer. */
export type Pose = 'track' | 'paddock' | 'podium';
export type HelmetShape = 'aero' | 'classic' | 'blade';
export type VisorTint = 'volt' | 'ice' | 'red' | 'gold' | 'smoke';

export type RimStyle = 'origin' | 'star' | 'turbine' | 'neon';
export type TireStyle = 'balloon' | 'slick' | 'whitewall' | 'glow';
export type ExhaustStyle = 'origin' | 'twin' | 'stacks' | 'flames';
export type ChassisFinish = 'origin' | 'black' | 'chrome' | 'gold';
export type SpoilerStyle = 'none' | 'sport' | 'gt';
export type NoseStyle = 'origin' | 'sprint' | 'kz' | 'endurance' | 'aero' | 'mini' | 'vintage' | 'scoop';
export type DecalStyle = 'none' | 'checker' | 'bolts' | 'flames';
export type SeatStyle = 'origin' | 'red' | 'white' | 'carbon';
export type LightStyle = 'origin' | 'white' | 'blue' | 'rally';
export type NeonStyle = 'none' | 'cyan' | 'pink' | 'volt' | 'violet';
export type KartSlot = 'rims' | 'tires' | 'exhaust' | 'chassis' | 'spoiler' | 'nose' | 'decal' | 'seat' | 'lights' | 'neon';

export type AvatarConfig = {
  /** Pilote assis au volant du kart. */
  driver: boolean;
  gloveColor: string;
  bootColor: string;
  /** Protège-côtes porté par-dessus la combinaison. */
  ribColor: string;
  ribAccent: string;
  /** Pièces du kart. */
  rims: RimStyle;
  tires: TireStyle;
  exhaust: ExhaustStyle;
  chassis: ChassisFinish;
  spoiler: SpoilerStyle;
  nose: NoseStyle;
  decal: DecalStyle;
  seat: SeatStyle;
  lights: LightStyle;
  neon: NeonStyle;
  pose: Pose;
  helmetShape: HelmetShape;
  visor: VisorTint;
  helmetBase: string;
  helmetStripe: string;
  suitBase: string;
  suitAccent: string;
  /** Carrosserie (pare-chocs, pontons). */
  kartBody: string;
  /** Capot en T (peut différer de la carrosserie). */
  kartCowl: string;
  /** Arceau, arceaux avant, bandes de course. */
  kartAccent: string;
  /** Ressorts et amortisseurs. */
  kartSpring: string;
  /** Jantes. */
  kartRim: string;
  /** Couleur des néons (socle, jantes, traînée). */
  glow: string;
  /** Traînée lumineuse derrière le kart. */
  trail: boolean;
  number: number;
};

export const visorColors: Record<VisorTint, string> = {
  volt: '#DEFF00',
  ice: '#5ED3FF',
  red: '#FF3B5C',
  gold: '#FFC83D',
  smoke: '#8A95A5',
};

export const defaultAvatar: AvatarConfig = {
  driver: false,
  gloveColor: '#101216',
  bootColor: '#14161B',
  ribColor: '#1C1F25',
  ribAccent: '#F2F4F7',
  pose: 'track',
  helmetShape: 'aero',
  visor: 'volt',
  helmetBase: '#3A4256',
  helmetStripe: '#DEFF00',
  suitBase: '#2B3140',
  suitAccent: '#DEFF00',
  kartBody: '#3A4256',
  kartCowl: '#3A4256',
  kartAccent: '#DEFF00',
  kartSpring: '#F29A1D',
  kartRim: '#3A4256',
  glow: '#DEFF00',
  trail: true,
  number: 67,
  rims: 'origin',
  tires: 'balloon',
  exhaust: 'origin',
  chassis: 'origin',
  spoiler: 'none',
  nose: 'origin',
  decal: 'none',
  seat: 'origin',
  lights: 'origin',
  neon: 'none',
};

/** Livrées complètes (casque, combinaison, kart, néons) : un seul geste pour changer de look. */
export const livery = [
  { id: 'volt', name: 'Volt', helmetBase: '#232834', helmetStripe: '#DEFF00', suitBase: '#1B1F29', suitAccent: '#DEFF00', kartBody: '#2A3040', kartCowl: '#2A3040', kartSpring: '#F29A1D', kartRim: '#2A3040', kartAccent: '#DEFF00', glow: '#DEFF00', visor: 'volt' },
  { id: 'inferno', name: 'Inferno', helmetBase: '#1A1A1C', helmetStripe: '#FF6B1A', suitBase: '#1A1A1C', suitAccent: '#FF6B1A', kartBody: '#FF6B1A', kartCowl: '#FF6B1A', kartSpring: '#F29A1D', kartRim: '#FF6B1A', kartAccent: '#FFC83D', glow: '#FF6B1A', visor: 'gold' },
  { id: 'glacier', name: 'Glacier', helmetBase: '#EAF6FF', helmetStripe: '#5ED3FF', suitBase: '#1D2B3F', suitAccent: '#5ED3FF', kartBody: '#5ED3FF', kartCowl: '#5ED3FF', kartSpring: '#F29A1D', kartRim: '#5ED3FF', kartAccent: '#EAF6FF', glow: '#5ED3FF', visor: 'ice' },
  { id: 'crimson', name: 'Crimson', helmetBase: '#F2F4F7', helmetStripe: '#FF3B5C', suitBase: '#16181B', suitAccent: '#FF3B5C', kartBody: '#FF3B5C', kartCowl: '#FF3B5C', kartSpring: '#F29A1D', kartRim: '#FF3B5C', kartAccent: '#16181B', glow: '#FF3B5C', visor: 'red' },
  { id: 'violet', name: 'Ultraviolet', helmetBase: '#2A1250', helmetStripe: '#B26BFF', suitBase: '#2A1250', suitAccent: '#B26BFF', kartBody: '#B26BFF', kartCowl: '#B26BFF', kartSpring: '#F29A1D', kartRim: '#B26BFF', kartAccent: '#FFC83D', glow: '#B26BFF', visor: 'gold' },
  { id: 'gold', name: 'Or', helmetBase: '#F2B630', helmetStripe: '#16181B', suitBase: '#16181B', suitAccent: '#F2B630', kartBody: '#F2B630', kartCowl: '#F2B630', kartSpring: '#F29A1D', kartRim: '#F2B630', kartAccent: '#16181B', glow: '#FFC83D', visor: 'smoke' },
] as const;

/** Livrées du kart 3D (carrosserie, capot, arceau, ressorts, jantes).
 * `price` : prix affiché en démo ; en vrai, la table kart_colors fait foi (mêmes identifiants). 0 = offerte. */
export const kartLiveries = [
  { id: 'rosso', name: 'Rosso', price: 0, kartBody: '#C8141E', kartCowl: '#C8141E', kartAccent: '#F4F6FA', kartSpring: '#F29A1D', kartRim: '#C8141E', glow: '#FF3B5C' },
  { id: 'azur', name: 'Azur', price: 0, kartBody: '#1F6FE0', kartCowl: '#F5D90A', kartAccent: '#1F6FE0', kartSpring: '#F2B21D', kartRim: '#1B1D22', glow: '#5AA9FF' },
  { id: 'argent', name: 'Argent', price: 0, kartBody: '#B9BDC4', kartCowl: '#B9BDC4', kartAccent: '#D0111B', kartSpring: '#D0111B', kartRim: '#C9CDD4', glow: '#FF3B5C' },
  { id: 'volt', name: 'Volt', price: 0, kartBody: '#2A3040', kartCowl: '#2A3040', kartAccent: '#DEFF00', kartSpring: '#DEFF00', kartRim: '#2A3040', glow: '#DEFF00' },
  { id: 'inferno', name: 'Inferno', price: 0, kartBody: '#16181D', kartCowl: '#FF6B1A', kartAccent: '#FF6B1A', kartSpring: '#FFC83D', kartRim: '#FF6B1A', glow: '#FF6B1A' },
  { id: 'glacier', name: 'Glacier', price: 0, kartBody: '#F4F6FA', kartCowl: '#5ED3FF', kartAccent: '#5ED3FF', kartSpring: '#1B6FB5', kartRim: '#F4F6FA', glow: '#5ED3FF' },
  { id: 'emeraude', name: 'Émeraude', price: 150, kartBody: '#0E9F6E', kartCowl: '#0E9F6E', kartAccent: '#F4F6FA', kartSpring: '#F2B21D', kartRim: '#1B1D22', glow: '#34E0A1' },
  { id: 'soleil', name: 'Soleil', price: 150, kartBody: '#F5C400', kartCowl: '#F5C400', kartAccent: '#16181D', kartSpring: '#16181D', kartRim: '#16181D', glow: '#FFD93D' },
  { id: 'nuit', name: 'Nuit', price: 150, kartBody: '#1A2A6C', kartCowl: '#1A2A6C', kartAccent: '#5ED3FF', kartSpring: '#5ED3FF', kartRim: '#C9CDD4', glow: '#5ED3FF' },
  { id: 'bubblegum', name: 'Bubblegum', price: 250, kartBody: '#FF5FA2', kartCowl: '#F4F6FA', kartAccent: '#FF5FA2', kartSpring: '#FF5FA2', kartRim: '#FF5FA2', glow: '#FF8CC0' },
  { id: 'lagon', name: 'Lagon', price: 250, kartBody: '#00B8B0', kartCowl: '#F4F6FA', kartAccent: '#00B8B0', kartSpring: '#FF7A59', kartRim: '#F4F6FA', glow: '#3DF5EA' },
  { id: 'amethyste', name: 'Améthyste', price: 250, kartBody: '#7B3FE4', kartCowl: '#7B3FE4', kartAccent: '#F4F6FA', kartSpring: '#C9A2FF', kartRim: '#1B1D22', glow: '#B26BFF' },
  { id: 'crepuscule', name: 'Crépuscule', price: 400, kartBody: '#FF5E3A', kartCowl: '#8E2C8F', kartAccent: '#FFC83D', kartSpring: '#FFC83D', kartRim: '#8E2C8F', glow: '#FF5E8A' },
  { id: 'toxique', name: 'Toxique', price: 400, kartBody: '#16181D', kartCowl: '#7CFF2B', kartAccent: '#7CFF2B', kartSpring: '#B026FF', kartRim: '#7CFF2B', glow: '#7CFF2B' },
  { id: 'carbone', name: 'Carbone', price: 600, kartBody: '#14161A', kartCowl: '#3B404A', kartAccent: '#D0111B', kartSpring: '#D0111B', kartRim: '#14161A', glow: '#FF3B5C' },
  { id: 'or', name: 'Or massif', price: 900, kartBody: '#D4A017', kartCowl: '#D4A017', kartAccent: '#FFF1B8', kartSpring: '#FFF1B8', kartRim: '#D4A017', glow: '#FFC83D' },
] as const;

export const kartSlots: { slot: KartSlot; label: string }[] = [
  { slot: 'rims', label: 'Jantes' },
  { slot: 'tires', label: 'Pneus' },
  { slot: 'exhaust', label: 'Échappement' },
  { slot: 'chassis', label: 'Châssis' },
  { slot: 'spoiler', label: 'Aileron' },
  { slot: 'nose', label: 'Nez et capot' },
  { slot: 'decal', label: 'Décos' },
  { slot: 'seat', label: 'Siège' },
  { slot: 'lights', label: 'Phares' },
  { slot: 'neon', label: 'Néons' },
];

export type KartPart = { id: string; slot: KartSlot; value: string; name: string; price: number };

/** Pièces du kart. La première de chaque type est d'origine (offerte). La table kart_parts fait foi pour les prix. */
export const kartParts: KartPart[] = (
  [
    ['rims', 'origin', 'Origine', 0],
    ['rims', 'star', 'Étoile', 200],
    ['rims', 'turbine', 'Turbine', 400],
    ['rims', 'neon', 'Néon', 700],
    ['tires', 'balloon', 'Ballon', 0],
    ['tires', 'slick', 'Slick', 150],
    ['tires', 'whitewall', 'Flanc blanc', 300],
    ['tires', 'glow', 'Liseré néon', 600],
    ['exhaust', 'origin', 'Origine', 0],
    ['exhaust', 'twin', 'Double sortie', 250],
    ['exhaust', 'stacks', 'Cheminées', 400],
    ['exhaust', 'flames', 'Crache-feu', 800],
    ['chassis', 'origin', 'Origine', 0],
    ['chassis', 'black', 'Noir mat', 200],
    ['chassis', 'chrome', 'Chromé', 500],
    ['chassis', 'gold', 'Doré', 900],
    ['spoiler', 'none', 'Aucun', 0],
    ['spoiler', 'sport', 'Sport', 350],
    ['spoiler', 'gt', 'GT', 700],
    ['nose', 'origin', 'Origine', 0],
    ['nose', 'sprint', 'Sprint', 300],
    ['nose', 'kz', 'Compétition KZ', 500],
    ['nose', 'endurance', 'Endurance', 350],
    ['nose', 'aero', 'Aéro', 600],
    ['nose', 'mini', 'Cadet', 250],
    ['nose', 'vintage', 'Rétro', 450],
    ['nose', 'scoop', 'Prise d’air', 400],
    ['decal', 'none', 'Aucune', 0],
    ['decal', 'checker', 'Damier', 250],
    ['decal', 'bolts', 'Éclairs', 350],
    ['decal', 'flames', 'Flammes', 400],
    ['seat', 'origin', 'Cuir noir', 0],
    ['seat', 'red', 'Cuir rouge', 150],
    ['seat', 'white', 'Cuir blanc', 150],
    ['seat', 'carbon', 'Carbone', 400],
    ['lights', 'origin', 'Ambre', 0],
    ['lights', 'white', 'Blancs', 150],
    ['lights', 'blue', 'Bleus', 250],
    ['lights', 'rally', 'Rampe rallye', 500],
    ['neon', 'none', 'Aucun', 0],
    ['neon', 'cyan', 'Cyan', 200],
    ['neon', 'pink', 'Rose', 200],
    ['neon', 'volt', 'Volt', 200],
    ['neon', 'violet', 'Violet', 200],
  ] as const
).map(([slot, value, name, price]) => ({ id: `${slot}-${value}`, slot, value, name, price }));
