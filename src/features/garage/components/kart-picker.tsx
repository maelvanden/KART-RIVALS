import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { KartViewer } from '@/features/avatar/components/kart-viewer';
import { kartLiveries } from '@/features/avatar/config';
import { useChooseKartColor, useKartWardrobe, useMyPoints } from '@/features/garage/api';
import { gearErrorMessage } from '@/features/garage/errors';
import { colors, radius, spacing } from '@/theme';

/**
 * Kart 3D et ses couleurs. Toucher une couleur à soi la met sur le kart (enregistré) ; toucher une couleur
 * à vendre l'essaie sur le kart, et le bouton l'achète avec les points.
 */
export function KartPicker() {
  const wardrobe = useKartWardrobe();
  const points = useMyPoints();
  const choose = useChooseKartColor();
  const [previewId, setPreviewId] = useState<string | null>(null);

  const data = wardrobe.data;
  const prices = data?.prices ?? {};
  const liveries = kartLiveries.filter((l) => l.price === 0 || prices[l.id] !== undefined);
  const owns = (id: string) => kartLiveries.some((l) => l.id === id && l.price === 0) || !!data?.owned.includes(id);
  const currentId = previewId ?? data?.selected;
  const current = liveries.find((l) => l.id === currentId) ?? liveries[0];
  const price = prices[current.id] ?? 0;
  const missing = Math.max(0, price - (points.data ?? 0));

  const pick = (id: string) => {
    setPreviewId(id);
    choose.reset();
    if (data?.available && owns(id)) choose.mutate({ id, price: 0, buy: false });
  };

  const buy = () =>
    choose.mutate(
      { id: current.id, price, buy: true },
      { onSuccess: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}) },
    );

  return (
    <View style={styles.wrap}>
      <KartViewer config={current} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.liveries}>
        {liveries.map((l) => {
          const active = l.id === current.id;
          const locked = !owns(l.id);
          return (
            <Pressable
              key={l.id}
              accessibilityRole="button"
              accessibilityLabel={locked ? `${l.name}, ${prices[l.id]} points` : l.name}
              accessibilityState={{ selected: active }}
              disabled={choose.isPending}
              onPress={() => pick(l.id)}
              style={[styles.livery, active && styles.liveryActive]}>
              <View style={[styles.swatch, { backgroundColor: l.kartBody }]}>
                <View style={[styles.swatchCowl, { backgroundColor: l.kartCowl }]} />
              </View>
              <Text style={styles.name}>{l.name}</Text>
              {locked ? (
                <View style={styles.price}>
                  <Icon name={icons.lock} size={10} color={colors.textMuted} />
                  <Text style={styles.priceText}>{prices[l.id]} pts</Text>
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
      {!owns(current.id) ? (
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
  liveries: { gap: spacing.sm, paddingVertical: 2 },
  livery: { alignItems: 'center', gap: 4, padding: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  liveryActive: { borderColor: colors.neon, backgroundColor: colors.selected },
  swatch: { width: 34, height: 22, borderRadius: 6, overflow: 'hidden', alignItems: 'center' },
  swatchCowl: { width: 12, height: 22 },
  name: { fontSize: 12, fontWeight: '700' },
  price: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  priceText: { fontSize: 10, fontWeight: '800', color: colors.textMuted },
  error: { color: colors.danger, textAlign: 'center' },
});
