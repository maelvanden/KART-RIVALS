import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Icon, icons, type IconName } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { KartViewer } from '@/features/avatar/components/kart-viewer';
import { defaultAvatar, type AvatarConfig } from '@/features/avatar/config';
import type { KartPiece } from '@/features/avatar/pilot-3d';
import { useChooseKartItem, useKartWardrobe, useMyPoints, useSetKartNumber } from '@/features/garage/api';
import { PointsChip } from '@/features/garage/components/points-chip';
import { PurchasePopup } from '@/features/garage/components/purchase-popup';
import { gearErrorMessage } from '@/features/garage/errors';
import { kartChoices, kartConfig, ownsKartItem, type KartTab } from '@/features/garage/kart-config';
import { useDriverLook } from '@/features/garage/use-driver-look';
import { colors, radius, spacing } from '@/theme';

/** Catégories de l'atelier. `angle` : orientation du kart qui montre le mieux la pièce. */
const categories: { tab: KartTab; label: string; icon: IconName; angle: number }[] = [
  { tab: 'color', label: 'Couleur', icon: { ios: 'paintpalette.fill', material: 'palette' }, angle: -0.2 },
  { tab: 'number', label: 'Numéro', icon: { ios: 'number', material: 'tag' }, angle: 0.67 },
  { tab: 'nose', label: 'Nez', icon: { ios: 'car.fill', material: 'directions_car' }, angle: 0.2 },
  { tab: 'decal', label: 'Décos', icon: { ios: 'flame.fill', material: 'local_fire_department' }, angle: -0.5 },
  { tab: 'rims', label: 'Jantes', icon: { ios: 'steeringwheel', material: 'album' }, angle: -0.9 },
  { tab: 'tires', label: 'Pneus', icon: { ios: 'circle.circle.fill', material: 'trip_origin' }, angle: -0.6 },
  { tab: 'exhaust', label: 'Échappt', icon: { ios: 'smoke.fill', material: 'air' }, angle: 3.4 },
  { tab: 'spoiler', label: 'Aileron', icon: { ios: 'wind', material: 'flight' }, angle: 2.9 },
  { tab: 'chassis', label: 'Châssis', icon: { ios: 'square.grid.3x3.fill', material: 'grid_on' }, angle: -0.3 },
  { tab: 'seat', label: 'Siège', icon: { ios: 'carseat.left.fill', material: 'airline_seat_recline_normal' }, angle: 0.4 },
  { tab: 'lights', label: 'Phares', icon: { ios: 'headlight.high.beam.fill', material: 'highlight' }, angle: 0.5 },
  { tab: 'neon', label: 'Néons', icon: { ios: 'lightbulb.fill', material: 'lightbulb' }, angle: -0.9 },
];

const tick = () => Haptics.selectionAsync().catch(() => {});
const celebrate = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

/**
 * Atelier du kart, comme dans un jeu : une catégorie (icônes), des flèches pour faire défiler les pièces sur le
 * kart en grand, qui se tourne vers ce qu'on change. Une pièce à soi est montée aussitôt ; sinon on l'achète.
 */
export function KartWorkshop() {
  const wardrobe = useKartWardrobe();
  const points = useMyPoints();
  const choose = useChooseKartItem();
  const saveNumber = useSetKartNumber();
  const [tab, setTab] = useState<KartTab>('color');
  const [picks, setPicks] = useState<Partial<Record<KartTab, string>>>({});
  const [draft, setDraft] = useState<number | null>(null);
  const [bought, setBought] = useState<{ piece: KartPiece; label: string; name: string; config: Partial<AvatarConfig> } | null>(null);

  const data = wardrobe.data;
  const savedNumber = data?.number ?? defaultAvatar.number;
  const number = draft ?? savedNumber;
  const driver = useDriverLook();
  const [withDriver, setWithDriver] = useState(true);
  // Le pilote descend quand on change ce qu'il cache.
  const seated = withDriver && tab !== 'seat' && tab !== 'chassis';
  // La scène 3D reconstruit le kart quand l'objet change : on le garde tant que rien ne bouge.
  const config = useMemo(
    () => ({ ...kartConfig(data, picks, number), ...(seated ? driver : null) }),
    [data, picks, number, seated, driver],
  );

  const category = categories.find((c) => c.tab === tab)!;
  const choices = tab === 'number' ? [] : kartChoices(tab, data);
  const savedId = tab === 'number' ? undefined : tab === 'color' ? data?.color : data?.parts[tab];
  const index = Math.max(0, choices.findIndex((c) => c.id === (picks[tab] ?? savedId)));
  const current = choices[index];
  const owned = !!current && ownsKartItem(current, data);
  const price = current ? (data?.prices[current.id] ?? current.price) : 0;
  const missing = Math.max(0, price - (points.data ?? 0));
  const slot = tab === 'color' || tab === 'number' ? undefined : tab;
  const error = choose.error ?? saveNumber.error ?? wardrobe.error;

  const show = (i: number) => {
    const item = choices[(i + choices.length) % choices.length];
    tick();
    choose.reset();
    setPicks((p) => ({ ...p, [tab]: item.id }));
    // Sans prix en base (base pas à jour), il n'y a rien à enregistrer.
    if (data?.prices[item.id] !== undefined && ownsKartItem(item, data)) choose.mutate({ id: item.id, slot, price: 0, buy: false });
  };

  const open = (next: KartTab) => {
    tick();
    choose.reset();
    saveNumber.reset();
    // Un essai non acheté et un numéro non validé ne restent pas sur le kart.
    if (current && !owned) setPicks((p) => ({ ...p, [tab]: undefined }));
    setDraft(null);
    setTab(next);
  };

  const buy = () => {
    const { id, name } = current!;
    const item = { piece: tab as KartPiece, label: category.label, name, config: kartConfig(data, { ...picks, [tab]: id }, number) };
    choose.mutate(
      { id, slot, price, buy: true },
      {
        onSuccess: () => {
          celebrate();
          setBought(item);
        },
      },
    );
  };

  const step = (by: number) => {
    tick();
    setDraft((number + by + 100) % 100);
  };

  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <View style={styles.stage}>
        <KartViewer config={config} height="100%" angle={category.angle} />
        <View style={styles.points} pointerEvents="none">
          {points.data !== undefined ? <PointsChip points={points.data} /> : null}
        </View>
        {tab !== 'seat' && tab !== 'chassis' ? (
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: withDriver }}
            accessibilityLabel="Afficher le pilote"
            onPress={() => {
              tick();
              setWithDriver((v) => !v);
            }}
            style={[styles.driver, withDriver && styles.driverOn]}>
            <Icon name={icons.helmet} size={18} color={withDriver ? colors.onNeon : colors.text} />
            <Text style={[styles.tileText, withDriver && styles.tileTextOn]}>Pilote</Text>
          </Pressable>
        ) : null}
        {tab !== 'number' || data?.canSetNumber ? (
          <>
            <Arrow side="left" onPress={() => (tab === 'number' ? step(-1) : show(index - 1))} />
            <Arrow side="right" onPress={() => (tab === 'number' ? step(1) : show(index + 1))} />
          </>
        ) : null}
      </View>

      <View style={styles.info}>
        <Text variant="heading" style={styles.name}>
          {tab === 'number' ? `N° ${number}` : (current?.name ?? '…')}
        </Text>
        {tab === 'number' ? (
          <View style={styles.tens}>
            {[-10, 10].map((by) => (
              <Pressable key={by} accessibilityRole="button" onPress={() => step(by)} style={styles.ten}>
                <Text style={styles.tenText}>{by > 0 ? `+${by}` : by}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <View style={styles.dots}>
            {choices.map((c, i) => (
              <View
                key={c.id}
                style={[styles.dot, c.kartBody ? { backgroundColor: c.kartBody } : null, i === index && styles.dotOn]}
              />
            ))}
          </View>
        )}
      </View>

      {error ? (
        <Text variant="caption" style={styles.error}>
          {gearErrorMessage(error)}
        </Text>
      ) : null}
      {tab === 'number' ? (
        <Button
          title={number === savedNumber ? '✓ Sur mon kart' : 'Mettre ce numéro'}
          disabled={number === savedNumber || !data?.canSetNumber}
          loading={saveNumber.isPending}
          onPress={() => saveNumber.mutate(number, { onSuccess: celebrate })}
        />
      ) : (
        <Button
          title={!current || owned ? '✓ Sur mon kart' : missing ? `🔒 Encore ${missing} pts à gagner` : `Acheter pour ${price} pts`}
          disabled={!current || owned || missing > 0 || points.data === undefined}
          loading={!owned && choose.isPending}
          onPress={buy}
        />
      )}

      <View style={styles.grid}>
        {categories.map((c) => {
          const on = c.tab === tab;
          return (
            <Pressable
              key={c.tab}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={c.label}
              onPress={() => open(c.tab)}
              style={[styles.tile, on && styles.tileOn]}>
              <Icon name={c.icon} size={22} color={on ? colors.onNeon : colors.text} />
              <Text style={[styles.tileText, on && styles.tileTextOn]} numberOfLines={1}>
                {c.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {bought ? <PurchasePopup {...bought} onClose={() => setBought(null)} /> : null}
    </SafeAreaView>
  );
}

function Arrow({ side, onPress }: { side: 'left' | 'right'; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={side === 'left' ? 'Précédent' : 'Suivant'}
      hitSlop={12}
      onPress={onPress}
      style={({ pressed }) => [styles.arrow, side === 'left' ? styles.left : styles.right, pressed && styles.pressed]}>
      <Text style={styles.arrowText}>{side === 'left' ? '‹' : '›'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: spacing.md, gap: spacing.md, backgroundColor: colors.background },
  stage: { flex: 1, minHeight: 180, justifyContent: 'center' },
  points: { position: 'absolute', top: spacing.sm, right: spacing.sm },
  driver: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: 'rgba(22, 25, 32, 0.75)',
  },
  driverOn: { backgroundColor: colors.neon, borderColor: colors.neon },
  arrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -28,
    width: 48,
    height: 56,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(22, 25, 32, 0.75)',
    borderWidth: 1,
    borderColor: colors.neon,
  },
  left: { left: spacing.sm },
  right: { right: spacing.sm },
  arrowText: { fontSize: 34, lineHeight: 40, fontWeight: '800', color: colors.neon },
  pressed: { opacity: 0.6, transform: [{ scale: 0.92 }] },
  info: { alignItems: 'center', gap: spacing.xs },
  name: { textAlign: 'center' },
  dots: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, alignItems: 'center', minHeight: 14 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.borderStrong },
  dotOn: { width: 13, height: 13, borderRadius: 7, borderWidth: 2, borderColor: colors.neon },
  tens: { flexDirection: 'row', gap: spacing.md },
  ten: { paddingHorizontal: spacing.lg, paddingVertical: spacing.xs, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderStrong },
  tenText: { fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    flexGrow: 1,
    flexBasis: '22%',
    alignItems: 'center',
    gap: 2,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tileOn: { backgroundColor: colors.neon, borderColor: colors.neon },
  tileText: { fontSize: 11, fontWeight: '800', color: colors.textMuted },
  tileTextOn: { color: colors.onNeon },
  error: { color: colors.danger, textAlign: 'center' },
});
