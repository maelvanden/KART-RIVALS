import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { PhotoMessage } from '@/features/social/components/radio/photo-message';
import { PollCard } from '@/features/social/components/radio/poll-card';
import { ShareCard } from '@/features/social/components/radio/share-card';
import { asImage, asPoll, asShare } from '@/features/social/messages';
import { formatMessageTime } from '@/lib/format';
import { colors, fonts, radius, spacing } from '@/theme';
import type { Message, PollVote } from '@/types/models';

type BubbleProps = {
  message: Message;
  mine: boolean;
  showSender: boolean;
  /** Nom à afficher à la place du pseudo (messages de l'équipe dans une conversation support). */
  senderName?: string;
  myId: string | null;
  votes: PollVote[];
  onVote: (option: number) => void;
  onLongPress?: () => void;
  pinned: boolean;
  /** Expéditeur que j'ai bloqué : contenu masqué. */
  blocked?: boolean;
};

export function MessageBubble({ message, mine, showSender, senderName, myId, votes, onVote, onLongPress, pinned, blocked }: BubbleProps) {
  const share = asShare(message);
  const poll = asPoll(message);
  const image = asImage(message);
  const sender = showSender ? (
    <Text style={styles.sender}>{senderName ?? message.sender?.username ?? 'Ancien pilote'}</Text>
  ) : null;
  const time = (
    <View style={[styles.timeRow, mine && styles.timeRowMine]}>
      {pinned ? <Icon name={icons.pinned} size={10} color={colors.textMuted} /> : null}
      <Text style={styles.timeLoose}>{formatMessageTime(message.created_at)}</Text>
    </View>
  );

  // Masqué après 3 signalements, ou envoyé par un pilote que j'ai bloqué.
  if (message.hidden_at || blocked) {
    return (
      <Pressable onLongPress={onLongPress} delayLongPress={350} style={[styles.bubbleRow, mine && styles.bubbleRowMine]}>
        <View style={styles.masked}>
          {sender}
          <View style={styles.maskedRow}>
            <Icon name={icons.hidden} size={14} color={colors.textMuted} />
            <Text style={styles.maskedText}>
              {message.hidden_at ? 'Message masqué après signalements' : 'Message d’un pilote bloqué'}
            </Text>
          </View>
        </View>
      </Pressable>
    );
  }

  // Cartes (partage, sondage, photo) : posées telles quelles, sans bulle.
  if (share || poll || image) {
    return (
      <Pressable onLongPress={onLongPress} delayLongPress={350} style={[styles.bubbleRow, mine && styles.bubbleRowMine]}>
        <View style={[styles.cardColumn, mine && styles.cardColumnMine]}>
          {sender}
          {share ? <ShareCard share={share} senderId={message.sender_id} myId={myId} mine={mine} /> : null}
          {poll ? <PollCard poll={poll} votes={votes} myId={myId} onVote={onVote} /> : null}
          {image ? <PhotoMessage image={image} /> : null}
          {image && message.body ? <Text style={styles.caption}>{message.body}</Text> : null}
          {time}
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable onLongPress={onLongPress} delayLongPress={350} style={[styles.bubbleRow, mine && styles.bubbleRowMine]}>
      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
        {sender}
        <Text style={[styles.body, mine && styles.bodyMine]}>{message.body}</Text>
        <View style={[styles.timeRow, styles.timeRowMine]}>
          {pinned ? <Icon name={icons.pinned} size={10} color={mine ? 'rgba(22, 25, 32, 0.6)' : colors.textMuted} /> : null}
          <Text style={[styles.time, mine && styles.timeMine]}>{formatMessageTime(message.created_at)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bubbleRow: { flexDirection: 'row' },
  bubbleRowMine: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '80%', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 2 },
  bubbleMine: { backgroundColor: colors.neon, borderRadius: radius.lg, borderBottomRightRadius: 2 },
  bubbleOther: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderBottomLeftRadius: 2,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: colors.neon,
  },
  cardColumn: { gap: 4, alignItems: 'flex-start' },
  cardColumnMine: { alignItems: 'flex-end' },
  caption: { maxWidth: 240, color: colors.text },
  sender: { fontFamily: fonts.display, fontSize: 12, letterSpacing: 1, color: colors.neon, textTransform: 'uppercase' },
  body: { fontSize: 15, lineHeight: 21, color: colors.text },
  bodyMine: { color: colors.onNeon, fontWeight: '600' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  timeRowMine: { alignSelf: 'flex-end' },
  time: { fontSize: 11, color: colors.textMuted },
  timeMine: { color: 'rgba(22, 25, 32, 0.6)' },
  timeLoose: { fontSize: 11, color: colors.textMuted },
  masked: {
    maxWidth: '80%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 2,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
  },
  maskedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  maskedText: { fontSize: 13, fontStyle: 'italic', color: colors.textMuted },
});
