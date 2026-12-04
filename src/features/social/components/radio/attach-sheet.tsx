import { StyleSheet, View } from 'react-native';

import { BottomSheet } from '@/components/ui/bottom-sheet';
import { icons } from '@/components/ui/icon';
import { MenuItem } from '@/features/social/components/radio/menu-item';
import { spacing } from '@/theme';

/** Menu « + » de la Radio : photo (appareil ou galerie), et hors support, partage et sondage. */
export function AttachSheet({
  visible,
  isSupport,
  onClose,
  onPhoto,
  onShare,
  onPoll,
}: {
  visible: boolean;
  isSupport: boolean;
  onClose: () => void;
  onPhoto: (source: 'camera' | 'library') => void;
  onShare: () => void;
  onPoll: () => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Ajouter">
      <View style={styles.menu}>
        <MenuItem icon={icons.camera} label="Prendre une photo" onPress={() => onPhoto('camera')} />
        <MenuItem icon={icons.gallery} label="Photo de la galerie" onPress={() => onPhoto('library')} />
        {isSupport ? null : (
          <>
            <MenuItem icon={icons.share} label="Partager un défi, une course, un record…" onPress={onShare} />
            <MenuItem icon={icons.poll} label="Sondage rapide" onPress={onPoll} />
          </>
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  menu: { gap: spacing.sm, paddingBottom: spacing.sm },
});
