import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon, icons } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { LapAnalysisCard } from '@/features/timing/components/lap-analysis';
import { shareLapHref } from '@/features/timing/share';
import { formatLapTime } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';

import type { ImportedSession } from '../api';

const dayFormat = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** « 2026-12-18 » → « ven. 18 décembre 2026 » (la date du circuit, sans décalage de fuseau). */
export function formatSessionDay(date: string): string {
  return dayFormat.format(new Date(`${date}T00:00:00Z`));
}

/** Où en est le temps : compté au classement, en attente de l'équipe, ou refusé. */
function reviewLine(s: ImportedSession): { text: string; color: string } | null {
  if (s.duplicate_of_time_attack_id) return null;
  if (s.review_status === 'approved') return { text: 'Compté au classement du circuit', color: colors.neon };
  if (s.review_status === 'pending') {
    return {
      text:
        s.review_reason === 'reported'
          ? 'En cours de vérification : des pilotes ont signalé ce temps. Il est retiré du classement le temps de l’examen.'
          : 'En attente de validation : ce temps entrerait dans le top 5 du circuit, l’équipe le vérifie avant de l’afficher.',
      color: colors.orange,
    };
  }
  return {
    text:
      s.review_reason === 'implausible'
        ? 'Refusé : ce temps est trop éloigné du record connu du circuit. Si c’est un vrai chrono, écris au support, il sera relu.'
        : 'Refusé par l’équipe : ce temps ne compte pas au classement.',
    color: colors.danger,
  };
}

type Props = {
  session: ImportedSession;
  /** Meilleur tour de tous les chronos affichés : repéré d'un badge « Record ». */
  isPersonalBest: boolean;
  /** Circuit de la session : permet de partager le record. */
  track?: { id: string; name: string };
};

/** Une session importée : jour, meilleur tour, position. Touche pour voir les tours quand le circuit les a donnés. */
export function SessionRow({ session, isPersonalBest, track }: Props) {
  const [open, setOpen] = useState(false);
  const laps = session.laps_ms ?? [];
  const hasLaps = laps.length > 0;
  const fastest = hasLaps ? Math.min(...laps) : null;
  const review = reviewLine(session);

  return (
    <Card style={styles.card}>
      <Pressable
        accessibilityRole={hasLaps ? 'button' : undefined}
        accessibilityLabel={hasLaps ? 'Afficher les tours de la session' : undefined}
        disabled={!hasLaps}
        onPress={() => setOpen((v) => !v)}
        style={styles.head}>
        <View style={styles.text}>
          <Text variant="label">{formatSessionDay(session.session_date)}</Text>
          <Text variant="heading" numberOfLines={1}>{session.session_label ?? 'Session'}</Text>
          <Text variant="caption" numberOfLines={1}>
            {[session.kart_category, session.position ? `Position ${session.position}` : null, session.lap_count ? `${session.lap_count} tours` : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <View style={styles.time}>
          <Text variant="title">{formatLapTime(session.best_lap_ms)}</Text>
          {isPersonalBest ? <Text style={styles.record}>Record</Text> : null}
        </View>
        {hasLaps ? <Icon name={icons.chevron} size={16} color={colors.textMuted} /> : null}
      </Pressable>

      {review ? <Text style={[styles.review, { color: review.color }]}>{review.text}</Text> : null}

      {session.duplicate_of_time_attack_id ? (
        <Text variant="caption">Déjà saisi avec un ticket Time Attack : compté une seule fois dans tes stats.</Text>
      ) : null}

      {hasLaps && !open ? <Text variant="caption">Touche pour voir tes tours et leur analyse.</Text> : null}
      {open && hasLaps ? <LapAnalysisCard laps={laps} /> : null}

      {isPersonalBest && track && session.review_status !== 'rejected' ? (
        <Button title="Partager mon record" variant="ghost" onPress={() => router.push(shareLapHref(track.id, track.name, session.best_lap_ms))} />
      ) : null}

      {open && hasLaps ? (
        <View style={styles.laps}>
          {laps.map((ms, i) => (
            <View key={i} style={styles.lap}>
              <Text variant="caption">Tour {i + 1}</Text>
              <Text style={[styles.lapTime, ms === fastest && styles.lapBest]}>{formatLapTime(ms)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  text: { flex: 1, gap: spacing.xs },
  time: { alignItems: 'flex-end', gap: spacing.xs },
  record: {
    color: colors.onNeon,
    backgroundColor: colors.neon,
    borderRadius: radius.pill,
    overflow: 'hidden',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  review: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  laps: { gap: spacing.xs, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.md },
  lap: { flexDirection: 'row', justifyContent: 'space-between' },
  lapTime: { color: colors.text, fontVariant: ['tabular-nums'] },
  lapBest: { color: colors.neon, fontWeight: '800' },
});
