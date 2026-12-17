/** Personnalisation du pilote 3D. Les identifiants sont stockés tels quels (jsonb) : ne pas les renommer. */
export type Pose = 'track' | 'paddock' | 'podium';
export type HairStyle = 'short' | 'long' | 'braids' | 'bun' | 'none';
export type EyeStyle = 'round' | 'happy' | 'cool' | 'sparkle';
export type Headwear = 'helmet' | 'cap' | 'none';

export type AvatarConfig = {
  pose: Pose;
  skin: string;
  hairStyle: HairStyle;
  hairColor: string;
  eyes: EyeStyle;
  eyeColor: string;
  headwear: Headwear;
  /** Couleurs du casque (ou de la casquette). */
  helmetBase: string;
  helmetStripe: string;
  suitBase: string;
  suitAccent: string;
  kartBody: string;
  kartAccent: string;
  number: number;
};

export const defaultAvatar: AvatarConfig = {
  pose: 'track',
  skin: '#F1C7A5',
  hairStyle: 'short',
  hairColor: '#4A3020',
  eyes: 'round',
  eyeColor: '#1B1B1F',
  headwear: 'helmet',
  helmetBase: '#F6F6F8',
  helmetStripe: '#E5412D',
  suitBase: '#1D1D22',
  suitAccent: '#E5412D',
  kartBody: '#2B4FD8',
  kartAccent: '#F6F6F8',
  number: 67,
};

export const skinTones = ['#FBDCC3', '#F1C7A5', '#D9A079', '#B87B54', '#8A5A3A', '#5E3B26'];
export const hairColors = ['#16120F', '#4A3020', '#8B5A2B', '#C9A24A', '#D9532B', '#7A4BD1', '#3FA9F5', '#E96BA8'];
export const eyeColors = ['#1B1B1F', '#3D2A1B', '#2E6FD1', '#2A8F5B', '#7A4BD1'];
export const livery = [
  { id: 'racing', name: 'Racing', helmetBase: '#F6F6F8', helmetStripe: '#E5412D', suitBase: '#1D1D22', suitAccent: '#E5412D', kartBody: '#2B4FD8', kartAccent: '#F6F6F8' },
  { id: 'neon', name: 'Néon', helmetBase: '#1B1E26', helmetStripe: '#DEFF00', suitBase: '#1B1E26', suitAccent: '#DEFF00', kartBody: '#DEFF00', kartAccent: '#1B1E26' },
  { id: 'thunder', name: 'Thunder', helmetBase: '#1D3B8F', helmetStripe: '#FFC83D', suitBase: '#1D3B8F', suitAccent: '#5AA9FF', kartBody: '#5AA9FF', kartAccent: '#FFC83D' },
  { id: 'inferno', name: 'Inferno', helmetBase: '#1A1A1C', helmetStripe: '#FF6B1A', suitBase: '#1A1A1C', suitAccent: '#FF6B1A', kartBody: '#FF6B1A', kartAccent: '#FFC83D' },
  { id: 'sunset', name: 'Sunset', helmetBase: '#4B1F7A', helmetStripe: '#FF7A59', suitBase: '#4B1F7A', suitAccent: '#FFC83D', kartBody: '#FF7A59', kartAccent: '#4B1F7A' },
  { id: 'gold', name: 'Or', helmetBase: '#F2B630', helmetStripe: '#F6F6F8', suitBase: '#F6F6F8', suitAccent: '#F2B630', kartBody: '#F2B630', kartAccent: '#1D1D22' },
] as const;
