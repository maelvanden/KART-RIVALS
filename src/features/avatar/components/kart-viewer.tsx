import { requireOptionalNativeModule } from 'expo';
import type { GLView as GLViewType } from 'expo-gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui/text';
import type { AvatarConfig } from '@/features/avatar/config';
import type * as SceneModule from '@/features/avatar/kart-scene';
import { colors } from '@/theme';

/**
 * expo-gl est un module natif : présent dans Expo Go et dans les builds qui l'embarquent.
 * Sur un build plus ancien, on affiche un message au lieu de planter l'appli.
 */
let GLView: typeof GLViewType | null = null;
let Scene: typeof SceneModule | null = null;
let loadError: string | null = null;
try {
  if (requireOptionalNativeModule('ExpoGL')) {
    /* eslint-disable @typescript-eslint/no-require-imports -- chargement seulement si le module natif existe */
    GLView = (require('expo-gl') as typeof import('expo-gl')).GLView;
    Scene = require('@/features/avatar/kart-scene') as typeof SceneModule;
    /* eslint-enable @typescript-eslint/no-require-imports */
  }
} catch (e) {
  GLView = null;
  loadError = e instanceof Error ? e.message : String(e);
}

type Props = { config: Partial<AvatarConfig>; height?: number };

/** Angle du kart : tourne seul, sauf quand le doigt le fait tourner. */
export class Spin {
  angle = -0.6;
  private dragging = false;
  private last = 0;
  grab() {
    this.dragging = true;
    this.last = 0;
  }
  move(dx: number) {
    this.angle += (dx - this.last) * 0.012;
    this.last = dx;
  }
  release() {
    this.dragging = false;
  }
  tick(dt: number) {
    if (!this.dragging) this.angle += dt * 0.35;
    return this.angle;
  }
}

/** Kart 3D en rotation lente ; glisser le doigt le fait tourner. */
export function KartViewer({ config, height = 280 }: Props) {
  const [spin] = useState(() => new Spin());
  const [scene] = useState(() => (Scene ? new Scene.KartScene(spin) : null));
  const [error, setError] = useState<string | null>(loadError);
  const started = useRef(false);
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 4,
      onPanResponderGrant: () => spin.grab(),
      onPanResponderMove: (_e, g) => spin.move(g.dx),
      onPanResponderRelease: () => spin.release(),
      onPanResponderTerminate: () => spin.release(),
    }),
  );

  const built = useMemo(() => {
    try {
      return { kart: Scene ? Scene.makeKart(config) : null, error: null };
    } catch (e) {
      return { kart: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [config]);
  useEffect(() => {
    if (built.kart) scene?.setKart(built.kart);
  }, [scene, built]);
  useEffect(() => () => scene?.stop(), [scene]);

  const shownError = error ?? built.error;
  if (!GLView || !scene || shownError) {
    return (
      <View style={[styles.frame, styles.fallback, { height }]}>
        <Text variant="caption">
          {shownError ? `Aperçu 3D indisponible : ${shownError}` : "L'aperçu 3D arrive avec la prochaine version de l'appli."}
        </Text>
      </View>
    );
  }
  return (
    <View style={[styles.frame, { height }]} {...responder.panHandlers}>
      <GLView
        style={StyleSheet.absoluteFill}
        onContextCreate={(gl) => {
          if (started.current) return;
          started.current = true;
          try {
            scene.start(gl, colors.surfaceAlt);
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          }
        }}
      />
    </View>
  );
}

/** Choix de livrée sous l'aperçu (état local : rien n'est enregistré pour l'instant). */
export function useKartLivery<T extends { id: string }>(liveries: readonly T[]) {
  const [id, setId] = useState(liveries[0].id);
  return { current: liveries.find((l) => l.id === id) ?? liveries[0], setId };
}

const styles = StyleSheet.create({
  frame: { borderRadius: 16, overflow: 'hidden', backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border },
  fallback: { alignItems: 'center', justifyContent: 'center', padding: 16 },
});
