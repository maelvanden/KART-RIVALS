import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { pickPrlImage, type PrlImageKind } from '@/features/prl/api';
import { colors, radius, spacing } from '@/theme';

type Props = {
  kind: PrlImageKind;
  label: string;
  /** Image affichée : URI locale choisie, ou image déjà en ligne ; null = aucune. */
  uri: string | null;
  onChange: (localUri: string | null) => void;
};

/** Aperçu d'une image de la ligue (logo carré ou bannière 2:1) avec « Choisir » et « Retirer ». */
export function ImageField({ kind, label, uri, onChange }: Props) {
  const [error, setError] = useState<string | null>(null);
  const logo = kind === 'logo';

  async function choose() {
    setError(null);
    try {
      const picked = await pickPrlImage(kind);
      if (picked) onChange(picked);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible d’ouvrir la galerie.');
    }
  }

  return (
    <View style={styles.field}>
      <Text variant="label">{label}</Text>
      <View style={[styles.preview, logo ? styles.square : styles.wide]}>
        {uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <Text variant="caption">Aucune image</Text>
        )}
      </View>
      <View style={styles.actions}>
        <Button title={uri ? 'Changer l’image' : 'Choisir une image'} variant="secondary" style={styles.action} onPress={choose} />
        {uri ? <Button title="Retirer" variant="quiet" onPress={() => onChange(null)} /> : null}
      </View>
      <Text variant="caption">{logo ? 'Format carré, recadré à l’envoi (PNG, transparence conservée).' : 'Format large (2:1), recadré à l’envoi.'}</Text>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  preview: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  square: { width: 120, height: 120 },
  wide: { width: '100%', aspectRatio: 2 },
  actions: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  action: { flex: 1 },
});
