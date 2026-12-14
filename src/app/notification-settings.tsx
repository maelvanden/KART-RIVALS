import { StyleSheet, Switch, View } from 'react-native';

import { Card } from '@/components/ui/card';
import { Screen } from '@/components/ui/screen';
import { Loading } from '@/components/ui/state-views';
import { Text } from '@/components/ui/text';
import { PUSH_CATEGORIES, usePushPrefs, useSetPushPref } from '@/features/notifications/prefs';
import { useMyProfile, useSetPromoPush } from '@/features/profile/api';
import { colors, spacing } from '@/theme';

const track = { true: colors.neon, false: colors.surfaceAlt };

export default function NotificationSettingsScreen() {
  const prefs = usePushPrefs();
  const setPref = useSetPushPref();
  const profile = useMyProfile();
  const setPromo = useSetPromoPush();

  if (prefs.isLoading || !profile.data) return <Screen safeTop={false}><Loading /></Screen>;

  return (
    <Screen safeTop={false}>
      <Text variant="caption">
        Choisis ce que tu veux recevoir. Les notifications importantes (support, sanctions, équipe, tournois) restent actives.
      </Text>

      {PUSH_CATEGORIES.map((c) => (
        <Card key={c.value} style={styles.row}>
          <View style={styles.text}>
            <Text variant="heading">{c.title}</Text>
            <Text variant="caption">{c.description}</Text>
          </View>
          <Switch
            value={prefs.data?.[c.value] ?? true}
            onValueChange={(enabled) => setPref.mutate({ category: c.value, enabled })}
            trackColor={track}
            thumbColor={colors.text}
            accessibilityLabel={c.title}
          />
        </Card>
      ))}

      <Card style={styles.row}>
        <View style={styles.text}>
          <Text variant="heading">Promos et événements</Text>
          <Text variant="caption">Réductions, Grand Prix et soirées des kartings de tes circuits.</Text>
        </View>
        <Switch
          value={!!profile.data.promo_push}
          disabled={setPromo.isPending}
          onValueChange={(v) => setPromo.mutate(v)}
          trackColor={track}
          thumbColor={colors.text}
          accessibilityLabel="Promos et événements des kartings"
        />
      </Card>

      {setPref.error ? <Text style={styles.error}>Réglage non enregistré : {setPref.error.message}</Text> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  text: { flex: 1, gap: spacing.xs },
  error: { color: colors.danger },
});
