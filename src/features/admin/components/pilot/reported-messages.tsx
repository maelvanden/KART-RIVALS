import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { ReportContext } from '@/features/admin/components/report-context';
import { useReportedMessages } from '@/features/admin/messages';
import { SectionTitle } from '@/features/social/components/section-title';
import { REPORT_REASONS } from '@/features/social/safety';
import { formatMessageTime } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';

/** Messages Radio signalés contre ce pilote, avec le fil de la conversation à la demande. */
export function ReportedMessages({ pilotId }: { pilotId: string }) {
  const messages = useReportedMessages(pilotId, true);
  const list = messages.data ?? [];
  if (messages.isPending || (list.length === 0 && !messages.error)) return null;
  return (
    <>
      <SectionTitle title="Messages signalés" detail={`${list.length}`} accent={list.some((m) => m.status === 'open') ? colors.orange : undefined} />
      {messages.error ? <Text style={styles.error}>{messages.error.message}</Text> : null}
      {list.map((m) => (
        <Card key={m.report_id} style={[styles.card, m.status === 'open' && styles.open]}>
          <Text style={styles.bold}>{REPORT_REASONS.find((x) => x.value === m.reason)?.label ?? m.reason}</Text>
          <View style={styles.reportedQuote}>
            <Text style={m.hidden ? styles.hiddenText : undefined}>{m.text ?? 'Message sans texte'}</Text>
          </View>
          {m.details ? <Text variant="caption">« {m.details} »</Text> : null}
          <Text variant="caption">
            Envoyé {formatMessageTime(m.sent_at)} · signalé par {m.reporter ?? 'pilote supprimé'} ·{' '}
            {m.status === 'open' ? 'à traiter' : m.status === 'reviewed' ? 'traité' : 'rejeté'}
            {m.hidden ? ' · masqué' : ''}
          </Text>
          <ReportContext reportId={m.report_id} />
        </Card>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  open: { borderLeftWidth: 3, borderLeftColor: colors.danger },
  bold: { fontWeight: '800' },
  error: { color: colors.danger },
  reportedQuote: { padding: spacing.md, borderRadius: radius.md, borderLeftWidth: 3, borderLeftColor: colors.danger, backgroundColor: colors.surfaceAlt },
  hiddenText: { color: colors.textMuted, fontStyle: 'italic' },
});
