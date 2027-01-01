import type { ExpoWebGLRenderingContext } from 'expo-gl';
import * as THREE from 'three';

import { type AvatarConfig, defaultAvatar } from '@/features/avatar/config';
import { buildKart, buildPart, type KartPiece } from '@/features/avatar/pilot-3d';

/** Construit le kart 3D d'une livrée, ou une seule de ses pièces. */
export function makeKart(config: Partial<AvatarConfig>, piece?: KartPiece) {
  const full = { ...defaultAvatar, ...config };
  return piece ? buildPart(full, piece) : buildKart(full);
}

/** Scène three.js dessinée dans un GLView ; le kart est remplacé quand la livrée change. */
export class KartScene {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  private holder = new THREE.Group();
  private kart: THREE.Object3D | null = null;
  private frame = 0;
  private stopped = false;

  constructor(private spin: { tick(dt: number): number }) {
    this.scene.add(new THREE.HemisphereLight('#DCE6FF', '#3A4560', 1.6));
    const key = new THREE.DirectionalLight('#FFFFFF', 2.4);
    key.position.set(5, 9, 7);
    const fill = new THREE.DirectionalLight('#BFD3FF', 0.9);
    fill.position.set(-7, 3, 5);
    const rim = new THREE.DirectionalLight('#9FB8FF', 0.7);
    rim.position.set(-3, 5, -7);
    this.scene.add(key, fill, rim, this.holder);
    this.camera.position.set(5.2, 3.6, 6.6);
    this.camera.lookAt(0, 0.85, 0); // un peu haut : le casque du pilote reste dans le cadre
  }

  setKart(kart: THREE.Object3D) {
    if (this.kart === kart) return;
    if (this.kart) {
      this.holder.remove(this.kart);
      this.kart.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        (m.material as THREE.MeshStandardMaterial | undefined)?.map?.dispose();
      });
    }
    this.kart = kart;
    this.holder.add(kart);
  }

  start(gl: ExpoWebGLRenderingContext, background: string) {
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const canvas = {
      style: {},
      width: w,
      height: h,
      clientWidth: w,
      clientHeight: h,
      getContext: () => gl,
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
    };
    // expo-gl fournit un contexte WebGL 2, mais sa classe hérite de WebGLRenderingContext : three (>= r163) le prend alors
    // pour du WebGL 1 et refuse de démarrer. Ce test n'a lieu qu'à la construction : on masque la classe le temps de la créer.
    const g = globalThis as { WebGLRenderingContext?: unknown };
    const webgl1Class = g.WebGLRenderingContext;
    g.WebGLRenderingContext = undefined;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas as unknown as HTMLCanvasElement, context: gl, antialias: false });
    } finally {
      g.WebGLRenderingContext = webgl1Class;
    }
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);
    renderer.setClearColor(background, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer = renderer;
    this.camera.aspect = w / h;
    // Cadre étroit ou haut : on élargit le champ pour que les spoilers les plus larges restent entiers.
    this.camera.fov = 34 * Math.max(1, 1.35 / this.camera.aspect);
    this.camera.updateProjectionMatrix();

    let last = Date.now();
    const loop = () => {
      if (this.stopped) return;
      const now = Date.now();
      this.holder.rotation.y = this.spin.tick(Math.min(0.1, (now - last) / 1000));
      last = now;
      renderer.render(this.scene, this.camera);
      gl.endFrameEXP();
      this.frame = requestAnimationFrame(loop);
    };
    loop();
  }

  stop() {
    this.stopped = true;
    cancelAnimationFrame(this.frame);
    this.renderer?.dispose();
  }
}

