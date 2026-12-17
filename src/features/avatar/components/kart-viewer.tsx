/* eslint-disable react/no-unknown-property -- les éléments three.js (lumières, groupes) ont leurs propres props */
import { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import type * as THREE from 'three';

import { Text } from '@/components/ui/text';
import { type AvatarConfig, defaultAvatar } from '@/features/avatar/config';
import { buildKart } from '@/features/avatar/pilot-3d';
import { colors } from '@/theme';

/**
 * Moteur 3D chargé à la demande : expo-gl est un module natif présent dans Expo Go et dans les builds qui l'embarquent.
 * Sur un build plus ancien (sans expo-gl), on affiche un message au lieu de planter l'appli.
 */
type Fiber = typeof import('@react-three/fiber/native');
let fiber: Fiber | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- chargement optionnel du module natif
  fiber = require('@react-three/fiber/native') as Fiber;
} catch {
  fiber = null;
}

type Props = { config: Partial<AvatarConfig>; height?: number };

/** Angle du kart : tourne seul, sauf quand le doigt le fait tourner. */
class Spin {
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

  if (!fiber) {
    return (
      <View style={[styles.frame, styles.fallback, { height }]}>
        <Text variant="caption">L&apos;aperçu 3D arrive avec la prochaine version de l&apos;appli.</Text>
      </View>
    );
  }
  const { Canvas } = fiber;
  return (
    <View style={[styles.frame, { height }]} {...responder.panHandlers}>
      <Canvas camera={{ position: [5.2, 3.6, 6.6], fov: 34 }} onCreated={({ camera }) => camera.lookAt(0, 0.7, 0)}>
        <hemisphereLight args={['#DCE6FF', '#3A4560', 1.6]} />
        <directionalLight position={[5, 9, 7]} intensity={2.4} />
        <directionalLight position={[-7, 3, 5]} intensity={0.9} color="#BFD3FF" />
        <directionalLight position={[-3, 5, -7]} intensity={0.7} color="#9FB8FF" />
        <Spinner config={config} spin={spin} />
      </Canvas>
    </View>
  );
}

function Spinner({ config, spin }: { config: Partial<AvatarConfig>; spin: Spin }) {
  const ref = useRef<THREE.Group>(null);
  const kart = useMemo(() => buildKart({ ...defaultAvatar, ...config }), [config]);
  fiber!.useFrame((_s, dt) => {
    const angle = spin.tick(dt);
    if (ref.current) ref.current.rotation.y = angle;
  });
  return (
    <group ref={ref}>
      <primitive object={kart} />
    </group>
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
