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

/** Ordre de superposition, du fond vers l'avant. Deux pièces pour les gants et les bottines. */
export const MANNEQUIN_PIECES: Piece[] = [
  { slot: 'suit', size: 76, x: 12, y: 30 },
  { slot: 'rib_protector', size: 38, x: 31, y: 43 },
  { slot: 'shoes', size: 30, x: 14, y: 100, mirrored: true },
  { slot: 'shoes', size: 30, x: 56, y: 100 },
  { slot: 'gloves', size: 22, x: 6, y: 66, mirrored: true },
  { slot: 'gloves', size: 22, x: 72, y: 66 },
  { slot: 'helmet', size: 44, x: 28, y: 2 },
];

/** Position en pixels d'une pièce dans un cadre de la largeur donnée. */
export function pieceRect(piece: Piece, width: number) {
  const px = (pct: number) => (pct / 100) * width;
  return { left: px(piece.x), top: px(piece.y), size: px(piece.size) };
}
