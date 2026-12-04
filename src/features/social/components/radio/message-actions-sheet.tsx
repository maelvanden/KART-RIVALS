import { StyleSheet, View } from 'react-native';

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { MenuItem } from '@/features/social/components/radio/menu-item';
import { messagePreview } from '@/features/social/messages';
import { spacing } from '@/theme';
import type { Message } from '@/types/models';

/** Appui long sur un message : épingler ou retirer l'épingle, signaler, bloquer ou débloquer l'expéditeur. */
export function MessageActionsSheet({
  message: selected,
  myId,
  canPin,
  isPinned,
  pinLabel,
  blocked,
  onClose,
  onPin,
  onReport,
  onBlock,
  onUnblock,
}: {
  message: Message | null;
  myId: string | null;
  canPin: boolean;
  isPinned: boolean;
  pinLabel: string;
  /** L'expéditeur est bloqué par moi. */
  blocked: boolean;
  onClose: () => void;
  onPin: (messageId: string | null) => void;
  onReport: (message: Message) => void;
  onBlock: (message: Message) => void;
  onUnblock: (pilotId: string) => void;
}) {
  return (
    <BottomSheet visible={!!selected} onClose={onClose} title="Message">
      <View style={styles.menu}>
        {selected ? (
          <Text variant="caption" numberOfLines={2}>
            {messagePreview(selected)}
          </Text>
        ) : null}
        {!canPin || selected?.hidden_at ? null : isPinned ? (
          <MenuItem icon={icons.pinned} label="Retirer l’épingle" onPress={() => (onPin(null), onClose())} />
        ) : (
          <MenuItem
            icon={icons.pinned}
            label={pinLabel}
            onPress={() => (selected && onPin(selected.id), onClose())}
          />
        )}
        {selected && selected.sender_id !== myId ? (
          <>
            <MenuItem
              icon={icons.report}
              label="Signaler le message"
              danger
              onPress={() => (onReport(selected), onClose())}
            />
            {blocked ? (
              <MenuItem
                icon={icons.block}
                label={`Débloquer ${selected.sender?.username ?? 'ce pilote'}`}
                onPress={() => (onUnblock(selected.sender_id), onClose())}
              />
            ) : (
              <MenuItem
                icon={icons.block}
                label={`Bloquer ${selected.sender?.username ?? 'ce pilote'}`}
                danger
                onPress={() => (onBlock(selected), onClose())}
              />
            )}
          </>
        ) : null}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  menu: { gap: spacing.sm, paddingBottom: spacing.sm },
});
