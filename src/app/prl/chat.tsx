import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/avatar';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { CarbonBackdrop } from '@/components/ui/carbon-backdrop';
import { Icon, icons } from '@/components/ui/icon';
import { EmptyState, ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { isStaff, useAdminRoles } from '@/features/admin/api';
import { useAuth } from '@/features/auth/auth-provider';
import {
  CHAT_MAX,
  useDeletePrlMessage,
  usePrlChat,
  usePrlChatRealtime,
  useSendPrlMessage,
  type PrlChatMessage,
} from '@/features/prl/chat';
import { ReportSheet } from '@/features/social/components/report-sheet';
import { useBlockPilot } from '@/features/social/safety';
import { confirmAction } from '@/lib/confirm';
import { colors, fonts, radius, rankMeta, spacing } from '@/theme';

const time = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  return sameDay
    ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) +
        ' ' +
        d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

/** Discussion de la ligue : un salon ouvert à tous les pilotes, en direct. */
export default function PrlChatScreen() {
  const { userId } = useAuth();
  const insets = useSafeAreaInsets();
  const chat = usePrlChat();
  usePrlChatRealtime();
  const send = useSendPrlMessage();
  const remove = useDeletePrlMessage();
  const block = useBlockPilot();
  const staff = isStaff(useAdminRoles().data);
  const [draft, setDraft] = useState('');
  const [selected, setSelected] = useState<PrlChatMessage | null>(null);
  const [report, setReport] = useState<PrlChatMessage | null>(null);

  const canSend = draft.trim().length > 0 && !send.isPending;
  const mine = selected?.author_id === userId;
  const error = (send.error ?? remove.error ?? block.error) as Error | null;

  function submit() {
    if (!canSend) return;
    send.mutate(draft, { onSuccess: () => setDraft('') });
  }

  function askDelete(m: PrlChatMessage) {
    setSelected(null);
    confirmAction('Supprimer ce message ?', m.body.length > 80 ? `${m.body.slice(0, 80)}…` : m.body, 'Supprimer', () => remove.mutate(m.id));
  }

  function askBlock(m: PrlChatMessage) {
    setSelected(null);
    const name = m.author?.username ?? 'ce pilote';
    confirmAction(
      `Bloquer ${name} ?`,
      'Vous ne serez plus coéquipiers, sa Radio 1v1 est gelée et ses messages disparaissent de la discussion pour toi. Il ne sera pas prévenu.',
      'Bloquer',
      () => block.mutate({ id: m.author_id, username: m.author?.username }),
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <CarbonBackdrop />

      {chat.isPending ? <Loading /> : null}
      {chat.error ? <ErrorState error={chat.error} /> : null}
      {/* Liste inversée : le plus récent en bas, collé au champ de saisie. */}
      <FlatList
        inverted
        data={chat.data ?? []}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.messages}
        ListEmptyComponent={
          <View style={styles.empty}>
            {chat.data ? <EmptyState title="Personne n’a encore parlé" message="Lance la discussion de la ligue !" /> : null}
          </View>
        }
        renderItem={({ item, index }) => {
          // Liste inversée : le message « plus ancien » est l'élément suivant.
          const older = chat.data?.[index + 1];
          const sameAuthor = older?.author_id === item.author_id;
          return <Message message={item} mine={item.author_id === userId} showHeader={!sameAuthor} onLongPress={() => setSelected(item)} />;
        }}
      />

      {error ? <Text style={styles.error}>{error.message}</Text> : null}
      <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Écris à la ligue…"
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          multiline
          maxLength={CHAT_MAX}
          accessibilityLabel="Message"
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

      <BottomSheet visible={!!selected} onClose={() => setSelected(null)} title={selected?.author?.username ?? 'Message'}>
        <View style={styles.menu}>
          {selected && !mine ? (
            <>
              <MenuItem
                icon={icons.license}
                label="Voir le profil"
                onPress={() => {
                  const id = selected.author_id;
                  setSelected(null);
                  router.push({ pathname: '/pilot/[id]', params: { id } });
                }}
              />
              <MenuItem
                icon={icons.report}
                label="Signaler"
                onPress={() => {
                  setReport(selected);
                  setSelected(null);
                }}
              />
              <MenuItem icon={icons.block} label="Bloquer" danger onPress={() => askBlock(selected)} />
            </>
          ) : null}
          {selected && (mine || staff) ? (
            <MenuItem icon={icons.trash} label={mine ? 'Supprimer' : 'Supprimer (modération)'} danger onPress={() => askDelete(selected)} />
          ) : null}
        </View>
      </BottomSheet>

      <ReportSheet
        target={report ? { pilotId: report.author_id, username: report.author?.username ?? 'Pilote', preview: report.body } : null}
        onClose={() => setReport(null)}
      />
    </KeyboardAvoidingView>
  );
}

function Message({ message, mine, showHeader, onLongPress }: { message: PrlChatMessage; mine: boolean; showHeader: boolean; onLongPress: () => void }) {
  const a = message.author;
  const color = a ? rankMeta[a.rank].color : colors.textMuted;
  return (
    <Pressable onLongPress={onLongPress} delayLongPress={300} style={[styles.row, showHeader && styles.rowStart]}>
      <View style={styles.avatarSlot}>{showHeader ? <Avatar username={a?.username ?? '?'} url={a?.avatar_url ?? null} size={34} borderColor={color} /> : null}</View>
      <View style={styles.body}>
        {showHeader ? (
          <View style={styles.meta}>
            <Text style={[styles.name, mine && { color: colors.neon }]} numberOfLines={1}>
              {a?.username ?? 'Pilote'}
            </Text>
            <Text variant="caption">{time(message.created_at)}</Text>
          </View>
        ) : null}
        <Text selectable>{message.body}</Text>
      </View>
    </Pressable>
  );
}

function MenuItem({ icon, label, onPress, danger }: { icon: (typeof icons)[keyof typeof icons]; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.menuItem, pressed && styles.pressed]}>
      <Icon name={icon} size={20} color={danger ? colors.danger : colors.text} />
      <Text style={danger ? { color: colors.danger } : undefined}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  messages: { padding: spacing.lg, gap: 2 },
  empty: { transform: [{ scaleY: -1 }] },
  row: { flexDirection: 'row', gap: spacing.md, paddingVertical: 2 },
  rowStart: { marginTop: spacing.md },
  avatarSlot: { width: 34 },
  body: { flex: 1, gap: 2 },
  meta: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  name: { fontFamily: fonts.bold, flexShrink: 1 },
  error: { color: colors.danger, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    fontFamily: fonts.medium,
    fontSize: 16,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm + 2,
    paddingBottom: spacing.sm + 2,
  },
  send: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.neon, alignItems: 'center', justifyContent: 'center' },
  sendDisabled: { opacity: 0.4 },
  menu: { gap: spacing.xs },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radius.md },
  pressed: { opacity: 0.85 },
});
