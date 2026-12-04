import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { useWarnPilot, type AdminPilotDetail } from '@/features/admin/panel/pilots';
import { SectionTitle } from '@/features/social/components/section-title';
import { confirmAction } from '@/lib/confirm';
import { formatMessageTime } from '@/lib/format';
import { colors, radius, spacing } from '@/theme';

/** Avertissements qui déclenchent la suggestion de suspension. */
const WARNINGS_BEFORE_SANCTION = 3;

type SanctionSuggestion = { kind: 'suspend'; days: number; previous: number } | { kind: 'ban'; previous: number };

/**
 * Escalade après 3 avertissements depuis la dernière sanction : 3 jours la première fois, puis 7, puis 30,
 * puis bannissement. Les avertissements reçus avant une suspension ne comptent plus ensuite.
 */
export function sanctionLadder(p: AdminPilotDetail) {
  const suspensions = p.suspensions ?? p.actions.filter((a) => a.action === 'suspend').map((a) => a.created_at);
  const lastSanction = suspensions.reduce((max, at) => (at > max ? at : max), '');
  const pending = (p.warnings ?? []).filter((w) => w.created_at > lastSanction);
  const previous = suspensions.length;
  const suggestion: SanctionSuggestion | null =
    pending.length < WARNINGS_BEFORE_SANCTION || p.banned_at || p.suspended_until || p.is_admin
      ? null
      : previous >= 3
        ? { kind: 'ban', previous }
        : { kind: 'suspend', days: [3, 7, 30][previous], previous };
  return { pending, suggestion };
}

const PRESETS = [
  {
    label: 'Insultes',
    text: 'Les insultes et le harcèlement sont interdits sur Kart Rivals (Radio, Actu, commentaires). Reste respectueux envers les autres pilotes.',
  },
  {
    label: 'Spam / pub',
    text: 'Les publicités et les messages répétés ne sont pas autorisés. Merci de garder l’Actu et la Radio pour le karting.',
  },
  {
    label: 'Triche',
    text: 'Un de tes résultats a été signalé comme suspect. Déclare uniquement des résultats réels : la triche entraîne une suspension.',
  },
  {
    label: 'Contenu',
    text: 'Un de tes contenus a été jugé inapproprié et a été masqué. Merci de respecter les règles de la communauté.',
  },
  {
    label: 'Pseudo / photo',
    text: 'Ton pseudo ou ta photo de profil ne respecte pas les règles de la communauté. Merci de les modifier depuis ton profil.',
  },
  {
    label: 'Sécurité',
    text: 'Un comportement dangereux ou antisportif a été signalé en piste. Respecte les consignes du circuit et la sécurité des autres pilotes.',
  },
];

/** Avertissement officiel avant sanction : le pilote le lit en plein écran à l'ouverture de l'appli. */
export function PilotWarnings({ pilot: p, pending }: { pilot: AdminPilotDetail; pending: number }) {
  const warn = useWarnPilot();
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState<number | null>(null);
  const list = p.warnings ?? [];

  return (
    <>
      <SectionTitle title="Avertissements" detail={`${list.length}`} accent={list.length > 0 ? colors.orange : undefined} />
      <Card style={styles.card}>
        <Text variant="caption">
          Un message officiel numéroté ({list.length === 0 ? '1er' : `${list.length + 1}e`} avertissement), affiché en plein
          écran à sa prochaine ouverture de l’appli. Il doit confirmer l’avoir lu.
        </Text>
        {!p.banned_at ? (
          <Text variant="caption" style={pending > 0 ? { color: colors.orange } : undefined}>
            {pending}/{WARNINGS_BEFORE_SANCTION} depuis la dernière sanction · une suspension est suggérée au{' '}
            {WARNINGS_BEFORE_SANCTION}e.
          </Text>
        ) : null}
        <View style={styles.presets}>
          {PRESETS.map((x) => (
            <Pressable key={x.label} accessibilityRole="button" onPress={() => (setMessage(x.text), setSent(null))} style={styles.preset}>
              <Text style={styles.presetText}>{x.label}</Text>
            </Pressable>
          ))}
        </View>
        <Input
          label={`Message (${message.length}/500)`}
          value={message}
          onChangeText={(v) => (setMessage(v), setSent(null))}
          multiline
          maxLength={500}
          style={styles.multiline}
          placeholder="Explique ce qui ne va pas et ce qu’on attend de lui…"
        />
        {warn.error ? <Text style={styles.error}>{warn.error.message}</Text> : null}
        {sent ? <Text style={styles.sent}>Avertissement n°{sent} envoyé ✓</Text> : null}
        <Button
          title="Envoyer l’avertissement"
          variant="secondary"
          disabled={p.is_admin}
          loading={warn.isPending}
          onPress={() =>
            confirmAction(
              `Avertir ${p.username} ?`,
              pending + 1 >= WARNINGS_BEFORE_SANCTION
                ? `Il verra ce message en plein écran. C’est son ${pending + 1}e avertissement : une suspension te sera suggérée.`
                : 'Il verra ce message en plein écran à l’ouverture de l’appli.',
              'Envoyer',
              () =>
              warn.mutate(
                { pilotId: p.id, message },
                {
                  onSuccess: (n) => {
                    setSent(n);
                    setMessage('');
                  },
                },
              ),
            )
          }
        />
        {list.map((w, i) => (
          <View key={w.id} style={styles.warning}>
            <Text style={styles.bold}>Avertissement n°{list.length - i}</Text>
            <Text variant="caption">« {w.message} »</Text>
            <Text variant="caption">
              {w.admin ?? 'admin'} · {formatMessageTime(w.created_at)} ·{' '}
              {w.acknowledged_at ? `lu ${formatMessageTime(w.acknowledged_at)}` : 'pas encore lu'}
            </Text>
          </View>
        ))}
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  bold: { fontWeight: '800' },
  error: { color: colors.danger },
  sent: { color: colors.neon, fontWeight: '700' },
  multiline: { minHeight: 100, paddingTop: 14, textAlignVertical: 'top' },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  preset: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  presetText: { fontSize: 12, fontWeight: '800', color: colors.text },
  warning: { gap: 2, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
