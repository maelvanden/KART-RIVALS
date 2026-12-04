import { router } from 'expo-router';
import { Pressable, Share, StyleSheet, View } from 'react-native';

import { Icon, icons, type IconName } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useConversations } from '@/features/social/radio';
import { useTournamentConversation } from '@/features/tournaments/api';
import { colors, radius, spacing } from '@/theme';
import type { Tournament } from '@/types/models';

/** Raccourcis d'un tournoi : discussion des inscrits, invitations, partage, circuit, modification. */
export function TournamentQuickActions({
  tournament: t,
  registered,
  isOrganizer,
  canInvite,
  editable,
}: {
  tournament: Tournament;
  registered: boolean;
  isOrganizer: boolean;
  canInvite: boolean;
  editable: boolean;
}) {
  // L'organisateur d'un tournoi officiel suit la discussion sans forcément être inscrit.
  const chat = useTournamentConversation(t.id, registered || isOrganizer);
  const unread = useConversations().data?.find((c) => c.id === chat.data)?.unread ?? 0;

  const share = () =>
    Share.share({
      message: `🏆 ${t.name} : tournoi à élimination directe, ${t.size} pilotes à ${t.track.name} (${t.track.city}), sur Kart Rivals.${
        t.is_private ? ' Sur invitation :' : t.status === 'registration' ? ' Inscris-toi :' : ' Suis le tableau :'
      } kartrivals://tournament/${t.id}`,
    });

  return (
    <>
      <View style={styles.quick}>
        <Quick
          icon={icons.radio}
          label="Chat"
          badge={unread}
          disabled={!chat.data}
          onPress={() => router.push({ pathname: '/radio/[id]', params: { id: chat.data!, title: t.name } })}
        />
        {canInvite ? (
          <Quick icon={icons.recruit} label="Inviter" onPress={() => router.push({ pathname: '/tournament/invite', params: { id: t.id } })} />
        ) : null}
        <Quick icon={icons.share} label="Partager" onPress={share} />
        <Quick icon={icons.pin} label="Circuit" onPress={() => router.push({ pathname: '/track/[id]', params: { id: t.track.id } })} />
        {editable ? (
          <Quick icon={icons.edit} label="Modifier" onPress={() => router.push({ pathname: '/tournament/edit', params: { id: t.id } })} />
        ) : null}
      </View>
      {!registered && !isOrganizer ? (
        <Text variant="caption">La discussion du tournoi est réservée aux inscrits.</Text>
      ) : null}
    </>
  );
}

function Quick({
  icon,
  label,
  badge = 0,
  disabled,
  onPress,
}: {
  icon: IconName;
  label: string;
  badge?: number;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge > 0 ? `${label}, ${badge} non lus` : label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.quickItem, disabled && styles.disabled, pressed && { opacity: 0.8 }]}>
      <View>
        <Icon name={icon} size={22} color={colors.text} />
        {badge > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : null}
      </View>
      <Text variant="caption" numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  quick: { flexDirection: 'row', gap: spacing.sm },
  quickItem: {
    flex: 1,
    alignItems: 'center',
    gap: 6,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceAlt,
  },
  disabled: { opacity: 0.4 },
  badge: {
    position: 'absolute',
    top: -6,
    right: -12,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.orange,
  },
  badgeText: { fontSize: 11, fontWeight: '900', color: colors.onNeon },
});
