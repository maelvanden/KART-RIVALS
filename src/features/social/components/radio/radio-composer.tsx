import { useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { colors, fonts, radius, spacing } from '@/theme';

/** Champ de saisie de la Radio : bouton « + » (photo, partage, sondage), texte, envoi. */
export function RadioComposer({
  isSupport,
  sending,
  onSend,
  onTyping,
  onOpenMenu,
}: {
  isSupport: boolean;
  sending: boolean;
  /** Envoie le texte ; done vide le champ une fois le message parti. */
  onSend: (body: string, done: () => void) => void;
  onTyping: () => void;
  onOpenMenu: () => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  const canSend = draft.trim().length > 0 && !sending;

  function submit() {
    const body = draft.trim();
    if (!body) return;
    onSend(body, () => setDraft(''));
  }

  return (
    <View style={[styles.composer, { paddingBottom: Math.max(bottom, spacing.md) }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isSupport ? 'Ajouter une photo' : 'Ajouter une photo, un partage ou un sondage'}
        onPress={onOpenMenu}
        style={({ pressed }) => [styles.plus, pressed && styles.pressed]}>
        <Icon name={icons.plus} size={22} color={colors.neon} />
      </Pressable>
      <TextInput
        value={draft}
        onChangeText={(t) => {
          setDraft(t);
          if (t.trim()) onTyping();
        }}
        placeholder={isSupport ? 'Message à l’équipe…' : 'Message radio…'}
        placeholderTextColor={colors.textMuted}
        style={styles.input}
        multiline
        maxLength={1000}
        onSubmitEditing={submit}
        submitBehavior={Platform.OS === 'web' ? 'submit' : undefined}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Envoyer"
        disabled={!canSend}
        onPress={submit}
        style={({ pressed }) => [styles.send, !canSend && styles.sendDisabled, pressed && styles.pressed]}>
        <Icon name={icons.send} size={20} color={colors.onNeon} />
      </Pressable>
    </View>
  );
}

/** 1v1 avec un pilote bloqué : la radio est coupée, on peut le débloquer. */
export function FrozenBar({ name, loading, onUnblock }: { name: string; loading: boolean; onUnblock: () => void }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[styles.frozen, { paddingBottom: Math.max(bottom, spacing.md) }]}>
      <View style={styles.frozenRow}>
        <Icon name={icons.block} size={18} color={colors.danger} />
        <Text style={styles.frozenText}>Tu as bloqué {name}. La radio est coupée.</Text>
      </View>
      <Button
        title="Débloquer"
        variant="secondary"
        loading={loading}
        onPress={onUnblock}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  plus: {
    width: 46,
    height: 46,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 15,
    fontFamily: fonts.medium,
    ...(Platform.OS === 'web' ? { outlineWidth: 0 } : {}),
  },
  send: { width: 46, height: 46, borderRadius: radius.sm, backgroundColor: colors.neon, alignItems: 'center', justifyContent: 'center' },
  sendDisabled: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
  frozen: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  frozenRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  frozenText: { flex: 1, fontWeight: '700' },
});
