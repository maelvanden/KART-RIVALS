/** Personnalisation du pilote 3D. Les identifiants sont stockés tels quels (jsonb) : ne pas les renommer. */
export type Pose = 'track' | 'paddock' | 'podium';
export type HelmetShape = 'aero' | 'classic' | 'blade';
export type VisorTint = 'volt' | 'ice' | 'red' | 'gold' | 'smoke';

export type AvatarConfig = {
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
