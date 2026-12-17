import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, View } from 'react-native';

import { gearArtFlat } from '@/features/garage/art';
import { type GearItem, type GearSlot, rarityMeta } from '@/features/garage/catalog';
import { MANNEQUIN_PIECES, MANNEQUIN_RATIO, pieceRect } from '@/features/garage/mannequin';
import { colors, radius } from '@/theme';

const RARITY_ORDER = ['starter', 'common', 'rare', 'epic', 'legendary'] as const;

type Props = {
  /** L'objet porté dans chaque emplacement (location comprise). */
  worn: Record<GearSlot, GearItem>;
  width: number;
  /** Sur son propre profil : toucher une pièce ouvre le choix de cet emplacement. */
  onSlotPress?: (slot: GearSlot) => void;
};

/** Le pilote équipé : les cinq objets superposés, sur un fond à la couleur de son objet le plus rare. */
export function GarageDoll({ worn, width, onSlotPress }: Props) {
  const rarest = Object.values(worn).reduce((best, item) => (RARITY_ORDER.indexOf(item.rarity) > RARITY_ORDER.indexOf(best.rarity) ? item : best));
  const glow = rarityMeta[rarest.rarity].color;

  return (
    <LinearGradient
      colors={[`${glow}40`, `${glow}10`, colors.surfaceAlt]}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={[styles.stage, { width, height: width * MANNEQUIN_RATIO, borderColor: `${glow}55` }]}>
      {/* Socle : un disque lumineux à la couleur de la rareté, puis l'ombre des bottines. */}
      <View style={[styles.pedestal, { width: width * 0.86, height: width * 0.16, bottom: width * 0.02, backgroundColor: `${glow}30`, borderColor: `${glow}66` }]} />
      <View style={[styles.floor, { width: width * 0.62, bottom: width * 0.07 }]} />
      {MANNEQUIN_PIECES.map((piece, i) => {
        const item = worn[piece.slot];
        const { left, top, size } = pieceRect(piece, width);
        const art = (
          <Image
            source={gearArtFlat[item.id] ?? gearArtFlat[`${piece.slot === 'rib_protector' ? 'rib' : piece.slot}-rental`]}
            style={[{ width: size, height: size }, piece.mirrored && styles.mirrored]}
            contentFit="contain"
            accessibilityLabel={item.name}
          />
        );
        const place = { position: 'absolute' as const, left, top, width: size, height: size };
        return onSlotPress ? (
          <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Changer : ${item.name}`} onPress={() => onSlotPress(piece.slot)} style={place}>
            {art}
          </Pressable>
        ) : (
          <View key={i} style={place}>
            {art}
          </View>
        );
      })}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  stage: { alignSelf: 'center', borderRadius: radius.md, borderWidth: 1, overflow: 'hidden' },
  pedestal: { position: 'absolute', alignSelf: 'center', borderRadius: 999, borderWidth: 1 },
  floor: { position: 'absolute', alignSelf: 'center', height: 10, borderRadius: 999, backgroundColor: '#000000', opacity: 0.35 },
  mirrored: { transform: [{ scaleX: -1 }] },
});
