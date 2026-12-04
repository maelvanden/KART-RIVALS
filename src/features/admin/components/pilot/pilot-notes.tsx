import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { useAddPilotNote, useDeletePilotNote, usePilotNotes } from '@/features/admin/panel/pilots';
import { SectionTitle } from '@/features/social/components/section-title';
import { confirmAction } from '@/lib/confirm';
import { formatMessageTime } from '@/lib/format';
import { colors, spacing } from '@/theme';

/** Notes internes : contexte partagé entre admins, jamais montré au pilote. */
export function PilotNotes({ pilotId }: { pilotId: string }) {
  const notes = usePilotNotes(pilotId);
  const add = useAddPilotNote();
  const remove = useDeletePilotNote();
  const [body, setBody] = useState('');
  const list = notes.data ?? [];

  return (
    <>
      <SectionTitle title="Notes internes" detail={list.length ? `${list.length}` : 'admins seulement'} />
      <Card style={[styles.card, styles.notes]}>
        {list.map((n) => (
          <View key={n.id} style={styles.note}>
            <Text>{n.body}</Text>
            <View style={styles.noteMeta}>
              <Text variant="caption" style={styles.flex}>
                {n.author ?? 'admin'} · {formatMessageTime(n.created_at)}
              </Text>
              {n.mine ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Supprimer la note"
                  hitSlop={8}
                  onPress={() => confirmAction('Supprimer cette note ?', n.body, 'Supprimer', () => remove.mutate({ pilotId, id: n.id }))}>
                  <Text style={styles.noteDelete}>Supprimer</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ))}
        <Input
          label={list.length ? 'Ajouter une note' : 'Première note'}
          value={body}
          onChangeText={setBody}
          maxLength={500}
          multiline
          placeholder="Déjà prévenu oralement, ami du gérant de SpeedPark…"
        />
        {add.error ? <Text style={styles.error}>{add.error.message}</Text> : null}
        {remove.error ? <Text style={styles.error}>{remove.error.message}</Text> : null}
        <Button
          title="Enregistrer la note"
          variant="secondary"
          disabled={body.trim().length < 2}
          loading={add.isPending}
          onPress={() => add.mutate({ pilotId, body }, { onSuccess: () => setBody('') })}
        />
        <Text variant="caption">Visible uniquement des admins appli, jamais du pilote.</Text>
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  notes: { borderLeftWidth: 3, borderLeftColor: colors.borderStrong },
  note: { gap: 2, paddingBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  noteMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  noteDelete: { fontSize: 12, fontWeight: '800', color: colors.danger },
  card: { gap: spacing.sm },
  error: { color: colors.danger },
});
