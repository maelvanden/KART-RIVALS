import * as ImagePicker from 'expo-image-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';

import { CarbonBackdrop } from '@/components/ui/carbon-backdrop';
import { Icon, icons } from '@/components/ui/icon';
import { ErrorState, Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/features/auth/auth-provider';
import { useMyProfile } from '@/features/profile/api';
import { AttachSheet } from '@/features/social/components/radio/attach-sheet';
import { MessageActionsSheet } from '@/features/social/components/radio/message-actions-sheet';
import { MessageBubble } from '@/features/social/components/radio/message-bubble';
import { PinnedBanner } from '@/features/social/components/radio/pinned-banner';
import { PollComposer } from '@/features/social/components/radio/poll-composer';
import { FrozenBar, RadioComposer } from '@/features/social/components/radio/radio-composer';
import { SharePicker } from '@/features/social/components/radio/share-picker';
import { ReportSheet } from '@/features/social/components/report-sheet';
import { messagePreview } from '@/features/social/messages';
import {
  useConversationMeta,
  useConversations,
  useMarkRead,
  useMessage,
  useMessages,
  usePinMessage,
  usePollVotes,
  useRadioRealtime,
  useSendMessage,
  useVotePoll,
  type OutgoingMessage,
} from '@/features/social/radio';
import { isStaff } from '@/features/social/roles';
import { useBlockedIds, useBlockPilot, useUnblockPilot } from '@/features/social/safety';
import { useMyTeam } from '@/features/social/teams';
import { useDemoTyping } from '@/features/social/use-demo-typing';
import { confirmAction } from '@/lib/confirm';
import { colors, spacing } from '@/theme';
import type { Message } from '@/types/models';

type Sheet = 'menu' | 'share' | 'poll' | null;

/** Nom affiché pour les messages de l'équipe dans une conversation support. */
const TEAM_NAME = 'Équipe Kart Rivals';

/**
 * Conversation Radio Paddock, en temps réel : texte, photos, partages, sondages, épingle, « Vu » et frappe.
 * Conversation support (« Contacter l'équipe ») : texte et photos, messages de l'équipe signés « Équipe Kart Rivals ».
 */
export default function RadioScreen() {
  // title : nom du pilote, passé par la boîte de réception de l'équipe (les admins ne sont pas membres).
  const { id, title: titleParam } = useLocalSearchParams<{ id: string; title?: string }>();
  const { userId } = useAuth();
  const profile = useMyProfile();
  const conversation = useConversations().data?.find((c) => c.id === id);
  const messages = useMessages(id);
  const meta = useConversationMeta(id);
  const team = useMyTeam();
  const send = useSendMessage(id);
  const vote = useVotePoll(id);
  const pin = usePinMessage(id);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [selected, setSelected] = useState<Message | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [reporting, setReporting] = useState<Message | null>(null);
  const isTeam = conversation?.kind === 'team';
  const isSupport = conversation?.kind === 'support' || meta.data?.kind === 'support';
  const tournament = meta.data?.tournament ?? null;
  // Discussion à plusieurs : on affiche qui parle, comme dans le canal d'écurie.
  const isGroup = isTeam || conversation?.kind === 'tournament' || !!tournament;
  const supportPilotId = meta.data?.supportPilotId ?? null;
  // Admin qui répond au nom de l'équipe.
  const amStaff = isSupport && !!supportPilotId && supportPilotId !== userId;
  const fromTeam = (m: Message) => isSupport && !!supportPilotId && m.sender_id !== supportPilotId;
  const blockedIds = useBlockedIds();
  const block = useBlockPilot();
  const unblock = useUnblockPilot();
  // 1v1 gelé : j'ai bloqué ce pilote (s'il m'a bloqué, l'envoi est refusé par le serveur).
  const frozen = conversation?.kind === 'direct' && blockedIds.has(conversation.other_id ?? '');

  const { typing, notifyTyping, showTyping, stopTyping } = useRadioRealtime(id);
  useMarkRead(id, messages.data?.at(-1)?.id);
  useDemoTyping(id, showTyping, stopTyping);

  const pollIds = useMemo(() => (messages.data ?? []).filter((m) => m.kind === 'poll').map((m) => m.id), [messages.data]);
  const votes = usePollVotes(id, pollIds);
  const pinned = useMessage(meta.data?.pinnedMessageId, messages.data);
  // Canal d'écurie : seul le staff épingle. 1v1 : l'un ou l'autre.
  // Tournoi : seul l'organisateur.
  const canPin =
    !isSupport &&
    (tournament
      ? tournament.organizer_id === userId
      : !isTeam || isStaff(team.data?.members.find((m) => m.pilot.id === userId)?.role));

  const title = isSupport ? (amStaff ? `Support · ${titleParam ?? 'pilote'}` : TEAM_NAME) : (conversation?.title ?? titleParam ?? 'Radio Paddock');
  const myLast = [...(messages.data ?? [])].reverse().find((m) => m.sender_id === userId);
  const seenBy = myLast ? (meta.data?.readers ?? []).filter((r) => r.last_read_at >= myLast.created_at) : [];

  function post(outgoing: OutgoingMessage, onSuccess?: () => void) {
    send.mutate(outgoing, { onSuccess });
  }

  async function addPhoto(source: 'camera' | 'library') {
    setSheet(null);
    setPickError(null);
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new Error('Autorise l’accès à l’appareil photo dans les réglages.');
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
      const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const { uri, width, height } = result.assets[0];
      post({ kind: 'image', localUri: uri, width, height });
    } catch (e) {
      setPickError(e instanceof Error ? e.message : 'Impossible d’ajouter la photo.');
    }
  }

  // Liste inversée : le plus récent en bas, collé au champ de saisie.
  const items = [...(messages.data ?? [])].reverse();
  const error = (send.error ?? vote.error ?? pin.error ?? block.error ?? unblock.error) as Error | null;

  function askBlock(message: Message) {
    const name = message.sender?.username ?? 'ce pilote';
    confirmAction(
      `Bloquer ${name} ?`,
      'Vous ne serez plus coéquipiers, sa Radio 1v1 est gelée et ses messages sont masqués pour toi. Il ne sera pas prévenu.',
      'Bloquer',
      () => block.mutate({ id: message.sender_id, username: message.sender?.username }),
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
      <Stack.Screen
        options={{
          title,
          // Discussion d'un tournoi : raccourci vers le tableau.
          headerRight: tournament
            ? () => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Voir le tournoi"
                  hitSlop={10}
                  onPress={() => router.push({ pathname: '/tournament/[id]', params: { id: tournament.id } })}>
                  <Icon name={icons.trophy} size={22} color={colors.neon} />
                </Pressable>
              )
            : undefined,
        }}
      />
      <CarbonBackdrop />

      {pinned ? <PinnedBanner message={pinned} onUnpin={canPin ? () => pin.mutate(null) : undefined} /> : null}

      {messages.isPending ? <Loading /> : null}
      {messages.error ? <ErrorState error={messages.error} /> : null}
      <FlatList
        inverted
        data={items}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.messages}
        renderItem={({ item, index }) => {
          const older = items[index + 1];
          const mine = item.sender_id === userId;
          return (
            <View>
              <MessageBubble
                message={item}
                mine={mine}
                // Nom de l'expéditeur au début d'une série, dans le canal d'écurie et la conversation support.
                showSender={(isGroup || isSupport) && !mine && older?.sender_id !== item.sender_id}
                senderName={fromTeam(item) ? TEAM_NAME : undefined}
                myId={userId}
                votes={(votes.data ?? []).filter((v) => v.message_id === item.id)}
                onVote={(option) => vote.mutate({ messageId: item.id, option })}
                blocked={!isSupport && !mine && blockedIds.has(item.sender_id)}
                // Support : ni épingle, ni signalement, ni blocage.
                onLongPress={!isSupport && (canPin || !mine) ? () => setSelected(item) : undefined}
                pinned={item.id === meta.data?.pinnedMessageId}
              />
              {item.id === myLast?.id && seenBy.length > 0 ? (
                <View style={styles.seen}>
                  <Icon name={icons.seen} size={12} color={colors.neon} />
                  <Text style={styles.seenText}>
                    {isGroup ? `Vu par ${seenBy.length === 1 ? seenBy[0].username : `${seenBy.length} pilotes`}` : 'Vu'}
                  </Text>
                </View>
              ) : null}
            </View>
          );
        }}
        ListEmptyComponent={
          messages.data ? (
            <View style={styles.empty}>
              <Icon name={isSupport ? icons.support : icons.radio} size={28} color={colors.neon} />
              <Text variant="caption" style={styles.emptyText}>
                {isSupport
                  ? 'Une question, un bug, une erreur sur un circuit ou une sanction à contester ? Écris-nous ici, l’équipe Kart Rivals te répond sous 24 h.'
                  : 'Canal ouvert. Premier message radio ?'}
              </Text>
            </View>
          ) : undefined
        }
      />

      {typing.length > 0 ? (
        <Text style={styles.typing}>
          {typing.length === 1 ? `${typing[0]} écrit…` : `${typing.length} pilotes écrivent…`}
        </Text>
      ) : null}
      {error || pickError ? <Text style={styles.error}>{pickError ?? error?.message}</Text> : null}

      {frozen ? (
        <FrozenBar
          name={title}
          loading={unblock.isPending}
          onUnblock={() => conversation?.other_id && unblock.mutate(conversation.other_id)}
        />
      ) : (
        <RadioComposer
          isSupport={isSupport}
          sending={send.isPending}
          onSend={(body, done) => post({ kind: 'text', body }, done)}
          onTyping={() => profile.data && notifyTyping(amStaff ? 'L’équipe' : profile.data.username)}
          onOpenMenu={() => setSheet('menu')}
        />
      )}

      <AttachSheet
        visible={sheet === 'menu'}
        isSupport={isSupport}
        onClose={() => setSheet(null)}
        onPhoto={addPhoto}
        onShare={() => setSheet('share')}
        onPoll={() => setSheet('poll')}
      />
      <SharePicker
        visible={sheet === 'share'}
        onClose={() => setSheet(null)}
        onShare={(payload) => post({ kind: 'share', payload }, () => setSheet(null))}
      />
      <PollComposer
        visible={sheet === 'poll'}
        sending={send.isPending}
        onClose={() => setSheet(null)}
        onSend={(payload) => post({ kind: 'poll', payload }, () => setSheet(null))}
      />
      <MessageActionsSheet
        message={selected}
        myId={userId}
        canPin={canPin}
        isPinned={selected?.id === meta.data?.pinnedMessageId}
        pinLabel={isTeam ? 'Épingler pour toute l’écurie' : tournament ? 'Épingler pour tout le tournoi' : 'Épingler'}
        blocked={!!selected && blockedIds.has(selected.sender_id)}
        onClose={() => setSelected(null)}
        onPin={(id) => pin.mutate(id)}
        onReport={setReporting}
        onBlock={askBlock}
        onUnblock={(pilotId) => unblock.mutate(pilotId)}
      />
      <ReportSheet
        target={
          reporting
            ? {
                pilotId: reporting.sender_id,
                username: reporting.sender?.username ?? 'ce pilote',
                messageId: reporting.id,
                preview: messagePreview(reporting) ?? undefined,
              }
            : null
        }
        onClose={() => setReporting(null)}
        onBlock={
          reporting && !blockedIds.has(reporting.sender_id)
            ? () => block.mutate({ id: reporting.sender_id, username: reporting.sender?.username })
            : undefined
        }
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  messages: { padding: spacing.lg, gap: spacing.sm, flexGrow: 1 },
  empty: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl, transform: [{ scaleY: -1 }] },
  emptyText: { textAlign: 'center' },
  seen: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 2 },
  seenText: { fontSize: 11, color: colors.neon, fontWeight: '700' },
  typing: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs, color: colors.neon, fontStyle: 'italic', fontSize: 13 },
  error: { color: colors.danger, paddingHorizontal: spacing.lg },
});
