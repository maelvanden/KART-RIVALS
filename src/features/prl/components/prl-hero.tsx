import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import { colors, fonts, radius, spacing } from '@/theme';

/** Logo de la PRL : image envoyée par les admins, sinon un écusson « PRL ». */
export function PrlLogo({ url, size }: { url: string | null; size: number }) {
  return (
    <View style={[styles.logo, { width: size, height: size }]} accessibilityLabel="Logo Pace Racing League">
      {url ? (
        <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
      ) : (
        <Text style={[styles.logoText, { fontSize: size * 0.38 }]}>PRL</Text>
      )}
    </View>
  );
}

/** En-tête de l'espace PRL : bannière plein cadre fondue vers le bas, logo et titre posés dessus. */
export function PrlHero({ bannerUrl, logoUrl, children }: { bannerUrl: string | null; logoUrl: string | null; children?: ReactNode }) {
  return (
    <View style={styles.hero}>
      {bannerUrl ? (
        <Image source={{ uri: bannerUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
      ) : (
        <LinearGradient
          colors={['#33221C', '#232B1C', '#2B321C']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <LinearGradient
        colors={['rgba(22,25,32,0.1)', 'rgba(22,25,32,0.4)', 'rgba(22,25,32,0.94)']}
        locations={[0, 0.4, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.content}>
        <PrlLogo url={logoUrl} size={64} />
        <View style={styles.text}>{children}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { height: 190, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface, justifyContent: 'flex-end' },
  content: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md, padding: spacing.lg },
  text: { flex: 1, gap: 2 },
  logo: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.orange,
    backgroundColor: colors.orangeDim,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: { fontFamily: fonts.display, color: colors.orange },
});
