import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Icon, icons, type IconName } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { conditionsLabel, sizeSummary } from '@/features/tournaments/bracket';
import { dateTimeFormat } from '@/lib/format';
import { colors, spacing } from '@/theme';
import type { Tournament } from '@/types/models';

/** Lot à gagner et fiche pratique d'un tournoi (date, format, conditions, délais, organisateur). */
export function TournamentInfo({ tournament: t, isOrganizer }: { tournament: Tournament; isOrganizer: boolean }) {
  const conditions = conditionsLabel(t);
  const organizer = t.entries.find((e) => e.pilot_id === t.organizer_id)?.pilot;
  return (
    <>
      {t.prize ? (
        <Card style={styles.prize}>
          <Icon name={icons.gift} size={26} color={colors.neon} />
          <View style={styles.prizeBody}>
            <Text variant="label">À gagner</Text>
            <Text style={styles.prizeText}>{t.prize}</Text>
          </View>
        </Card>
      ) : null}
      <Card style={styles.info}>
        {t.starts_at ? <Meta icon={icons.clock} text={dateTimeFormat.format(new Date(t.starts_at))} /> : <Meta icon={icons.clock} text="Date à définir" />}
        <Meta icon={icons.bolt} text={`${sizeSummary(t.size)} · ${t.format === 'lap_time' ? 'duels au meilleur tour' : 'duels à la position'}`} />
        <Meta icon={icons.medal} text={conditions ? `Réservé : ${conditions}` : 'Ouvert à tous les niveaux'} />
        {t.on_site ? (
          <Meta icon={icons.pin} text={`Sur place : l’organisateur saisit les résultats${t.is_official ? '' : ' (hors ELO)'}`} />
        ) : t.round_days ? (
          <Meta icon={icons.timer} text={`${t.round_days} jour${t.round_days > 1 ? 's' : ''} pour jouer chaque duel`} />
        ) : null}
        {t.third_place ? <Meta icon={icons.trophy} text="Petite finale pour la 3e place" /> : null}
        {t.status === 'registration' && t.registration_closes_at ? (
          <Meta icon={icons.lock} text={`Clôture des inscriptions : ${dateTimeFormat.format(new Date(t.registration_closes_at))}`} />
        ) : null}
        {t.is_official ? (
          <Meta icon={icons.verified} text={`Tournoi officiel de ${t.track.name}${isOrganizer ? ' · tu l’organises' : ''}`} />
        ) : organizer ? (
          <Meta icon={icons.helmet} text={`Organisé par ${isOrganizer ? 'toi' : organizer.username}`} />
        ) : null}
        {t.message ? <Text style={styles.message}>« {t.message} »</Text> : null}
      </Card>
    </>
  );
}

function Meta({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.metaRow}>
      <Icon name={icon} size={16} color={colors.textMuted} />
      <Text variant="caption" style={styles.metaText}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  info: { gap: spacing.sm },
  prize: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderColor: colors.neon },
  prizeBody: { flex: 1, gap: 2 },
  prizeText: { fontSize: 17, fontWeight: '800', color: colors.neon },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  metaText: { flex: 1 },
  message: { fontStyle: 'italic', color: colors.textMuted },
});
