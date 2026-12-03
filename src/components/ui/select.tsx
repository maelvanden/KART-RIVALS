import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { colors, radius, spacing } from '@/theme';

type Props<T> = {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Titre du panneau de choix (par défaut le libellé du champ). */
  title?: string;
};

/** Menu déroulant : un champ qui affiche le choix courant et ouvre la liste des options dans un panneau. */
export function Select<T extends string | number>({ label, options, value, onChange, title }: Props<T>) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={styles.wrapper}>
      <Text variant="label">{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${current?.label ?? 'choisir'}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.field, pressed && styles.pressed]}>
        <Text style={styles.value} numberOfLines={1}>
          {current?.label ?? 'Choisir…'}
        </Text>
        <View style={styles.caret}>
          <Icon name={icons.chevron} size={14} color={colors.textMuted} />
        </View>
      </Pressable>
      <BottomSheet visible={open} onClose={() => setOpen(false)} title={title ?? label}>
        <ScrollView contentContainerStyle={styles.list}>
          {options.map((o) => {
            const active = o.value === value;
            return (
              <Pressable
                key={String(o.value)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
                style={({ pressed }) => [styles.option, active && styles.optionActive, pressed && styles.pressed]}>
                <Text style={[styles.optionText, active && { color: colors.neon }]}>{o.label}</Text>
                {active ? <Icon name={icons.check} size={16} color={colors.neon} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.sm },
  field: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    paddingHorizontal: spacing.lg,
  },
  value: { flex: 1, fontSize: 16 },
  caret: { transform: [{ rotate: '90deg' }] },
  list: { gap: spacing.xs, paddingBottom: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  optionActive: { backgroundColor: colors.selected },
  optionText: { fontSize: 16, flexShrink: 1 },
  pressed: { opacity: 0.85 },
});
