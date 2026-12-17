import type { GearSlot } from '@/features/garage/catalog';

/**
 * Le pilote équipé : les cinq équipements superposés sur une silhouette. Disposition en pourcentages du cadre
 * (largeur 100, hauteur 150), pour s'adapter à toutes les tailles. Logique pure, testée hors de React Native.
 */
export type Piece = {
  slot: GearSlot;
  /** Côté du carré dans lequel l'équipement est dessiné, en % de la largeur du cadre. */
  size: number;
  /** Coin haut-gauche, en % de la largeur (x) et de la largeur aussi pour y (le cadre fait 1,5 fois sa largeur). */
  x: number;
  y: number;
  /** Retourné horizontalement (pied ou gant gauche). */
  mirrored?: boolean;
};

export const MANNEQUIN_RATIO = 1.5; // hauteur / largeur du cadre

/** Disposition de base (cadre 100 × 150), avant l'agrandissement. */
const BASE_PIECES: Piece[] = [
  { slot: 'suit', size: 76, x: 12, y: 30 },
  { slot: 'rib_protector', size: 38, x: 31, y: 43 },
  // Bottines remontées : elles chevauchent le bas de la combinaison (plus de trou entre les jambes et les pieds).
  { slot: 'shoes', size: 30, x: 14, y: 93, mirrored: true },
  { slot: 'shoes', size: 30, x: 56, y: 93 },
  { slot: 'gloves', size: 22, x: 6, y: 66, mirrored: true },
  { slot: 'gloves', size: 22, x: 72, y: 66 },
  { slot: 'helmet', size: 44, x: 28, y: 2 },
];

/** Le pilote occupe tout le cadre : agrandi autour de l'axe central, légèrement descendu pour laisser de l'air au casque. */
const SCALE = 1.1;
const OFFSET_Y = 4;

/** Ordre de superposition, du fond vers l'avant. Deux pièces pour les gants et les bottines. */
export const MANNEQUIN_PIECES: Piece[] = BASE_PIECES.map((p) => ({
  ...p,
  size: p.size * SCALE,
  x: 50 + (p.x - 50) * SCALE,
  y: p.y * SCALE + OFFSET_Y,
}));

/** Position en pixels d'une pièce dans un cadre de la largeur donnée. */
export function pieceRect(piece: Piece, width: number) {
  const px = (pct: number) => (pct / 100) * width;
  return { left: px(piece.x), top: px(piece.y), size: px(piece.size) };
}
