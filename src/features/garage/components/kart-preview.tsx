import { router } from 'expo-router';
import { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';

import { Button } from '@/components/ui/button';
import { KartViewer } from '@/features/avatar/components/kart-viewer';
import { useKartWardrobe } from '@/features/garage/api';
import { kartConfig } from '@/features/garage/kart-config';
import { spacing } from '@/theme';

/** Mon kart tel qu'il est, avec l'accès à l'atelier. */
export function KartPreview() {
  const { data } = useKartWardrobe();
  const config = useMemo(() => kartConfig(data), [data]);
  return (
    <View style={styles.wrap}>
      <KartViewer config={config} />
      <Button title="Personnaliser mon kart" onPress={() => router.push('/kart')} />
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { gap: spacing.sm } });
