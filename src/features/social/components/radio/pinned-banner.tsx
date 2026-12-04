import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { messagePreview } from '@/features/social/messages';
import { colors, fonts, spacing } from '@/theme';
import type { Message } from '@/types/models';

/** Message épinglé, en haut de la conversation ; la croix retire l'épingle (si on en a le droit). */
export function PinnedBanner({ message, onUnpin }: { message: Message; onUnpin?: () => void }) {
  return (
    <View style={styles.pinned}>
      <Icon name={icons.pinned} size={16} color={colors.neon} />
      <View style={styles.pinnedText}>
        <Text style={styles.pinnedLabel}>Épinglé</Text>
        <Text numberOfLines={1} style={styles.pinnedBody}>
          {messagePreview(message)}
        </Text>
      </View>
      {onUnpin ? (
        <Pressable accessibilityLabel="Retirer l’épingle" hitSlop={10} onPress={onUnpin}>
          <Icon name={icons.close} size={18} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pinned: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: colors.neon,
  },
  pinnedText: { flex: 1 },
  pinnedLabel: { fontFamily: fonts.display, fontSize: 11, letterSpacing: 1.2, color: colors.neon, textTransform: 'uppercase' },
  pinnedBody: { fontWeight: '600' },
});
