import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Chips } from '@/components/ui/chips';
import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { KartViewer } from '@/features/avatar/components/kart-viewer';
import { defaultAvatar, kartLiveries, kartParts, kartSlots, type AvatarConfig, type KartSlot } from '@/features/avatar/config';
import { useChooseKartItem, useKartWardrobe, useMyPoints } from '@/features/garage/api';
import { gearErrorMessage } from '@/features/garage/errors';
import { colors, radius, spacing } from '@/theme';

type Tab = 'color' | KartSlot;

const tabs: { value: Tab; label: string }[] = [{ value: 'color', label: 'Couleur' }, ...kartSlots.map((s) => ({ value: s.slot, label: s.label }))];

/**
 * Kart 3D, ses couleurs et ses pièces. Toucher un choix à soi le met sur le kart (enregistré) ; toucher un choix
 * à vendre l'essaie sur le kart, et le bouton l'achète avec les points.
 */
export function KartPicker() {
  const wardrobe = useKartWardrobe();
  const points = useMyPoints();
  const choose = useChooseKartItem();
  const [tab, setTab] = useState<Tab>('color');
  const [previewId, setPreviewId] = useState<string | null>(null);

  const data = wardrobe.data;
  const prices = data?.prices ?? {};
  const free = (i: { price: number }) => i.price === 0;
  const onSale = (i: { id: string; price: number }) => free(i) || prices[i.id] !== undefined;
  const owns = (i: { id: string; price: number }) => free(i) || !!data?.owned.includes(i.id);

  // Ce que montre le kart : la couleur et les pièces enregistrées, plus l'essai en cours.
  const colorId = (tab === 'color' && previewId) || data?.color;
  const livery = kartLiveries.find((l) => l.id === colorId && onSale(l)) ?? kartLiveries[0];
  const partIn = (slot: KartSlot) => {
    const id = (tab === slot && previewId) || data?.parts[slot];
    const ofSlot = kartParts.filter((p) => p.slot === slot);
    return ofSlot.find((p) => p.id === id && onSale(p)) ?? ofSlot[0];
  };
  const fitted = kartSlots.map((s) => partIn(s.slot));
  const key = [livery.id, ...fitted.map((p) => p.id)].join('|');
  // La scène 3D reconstruit le kart quand l'objet change : on le garde tant que les choix sont les mêmes.
  const config = useMemo<Partial<AvatarConfig>>(
    () => ({ ...defaultAvatar, ...livery, ...Object.fromEntries(fitted.map((p) => [p.slot, p.value])) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- « key » résume la couleur et les pièces
    [key],
  );

  const choices = (tab === 'color' ? kartLiveries : kartParts.filter((p) => p.slot === tab)).filter(onSale);
  const current = tab === 'color' ? livery : partIn(tab);
  const slot = tab === 'color' ? undefined : tab;
  const price = prices[current.id] ?? 0;
  const missing = Math.max(0, price - (points.data ?? 0));

  const pick = (item: (typeof choices)[number]) => {
    setPreviewId(item.id);
    choose.reset();
    // Sans ligne en base (base pas à jour), il n'y a rien à enregistrer.
    if (prices[item.id] !== undefined && owns(item)) choose.mutate({ id: item.id, slot, price: 0, buy: false });
  };

  const buy = () =>
    choose.mutate(
      { id: current.id, slot, price, buy: true },
      { onSuccess: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}) },
    );

  return (
    <View style={styles.wrap}>
      <KartViewer config={config} />
      <Chips<Tab>
        options={tabs}
        value={tab}
        onChange={(next) => {
          setTab(next);
          setPreviewId(null);
          choose.reset();
        }}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>
        {choices.map((item) => {
          const active = item.id === current.id;
          const locked = !owns(item);
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={locked ? `${item.name}, ${prices[item.id]} points` : item.name}
              accessibilityState={{ selected: active }}
              disabled={choose.isPending}
              onPress={() => pick(item)}
              style={[styles.choice, active && styles.choiceActive]}>
              {'kartBody' in item ? (
                <View style={[styles.swatch, { backgroundColor: item.kartBody }]}>
                  <View style={[styles.swatchCowl, { backgroundColor: item.kartCowl }]} />
                </View>
              ) : null}
              <Text style={styles.name}>{item.name}</Text>
              {locked ? (
                <View style={styles.price}>
                  <Icon name={icons.lock} size={10} color={colors.textMuted} />
                  <Text style={styles.priceText}>{prices[item.id]} pts</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
      {choose.error ? (
        <Text variant="caption" style={styles.error}>
          {gearErrorMessage(choose.error)}
        </Text>
      ) : null}
      {!owns(current) ? (
        <Button
          title={missing ? `${current.name} : encore ${missing} pts à gagner` : `Acheter ${current.name} pour ${price} pts`}
          onPress={buy}
          disabled={missing > 0 || points.data === undefined}
          loading={choose.isPending}
        />
      ) : null}
      <Text variant="caption">Glisse le doigt pour faire tourner le kart.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  choices: { gap: spacing.sm, paddingVertical: 2 },
  choice: { minWidth: 72, alignItems: 'center', justifyContent: 'center', gap: 4, padding: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  choiceActive: { borderColor: colors.neon, backgroundColor: colors.selected },
  swatch: { width: 34, height: 22, borderRadius: 6, overflow: 'hidden', alignItems: 'center' },
  swatchCowl: { width: 12, height: 22 },
  name: { fontSize: 12, fontWeight: '700' },
  price: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  priceText: { fontSize: 10, fontWeight: '800', color: colors.textMuted },
  error: { color: colors.danger, textAlign: 'center' },
});
