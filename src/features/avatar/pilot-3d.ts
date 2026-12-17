import * as THREE from 'three';

import type { AvatarConfig } from './config';

/**
 * Pilote 3D construit uniquement avec des formes de base (aucun modèle téléchargé) : tête XXL façon figurine,
 * casque à visière, combinaison, kart. Module pur three.js : testé hors de React Native, rendu par expo-gl.
 */
const mat = (color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.05, ...opts });
const gloss = (color: string) => mat(color, { roughness: 0.25, metalness: 0.15 });

function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
}

function eyes(cfg: AvatarConfig, radius: number) {
  const g = new THREE.Group();
  const white = mat('#FFFFFF', { roughness: 0.2 });
  const iris = mat(cfg.eyeColor, { roughness: 0.2 });
  const pupil = mat('#050507', { roughness: 0.1 });
  const shine = mat('#FFFFFF', { emissive: new THREE.Color('#FFFFFF'), roughness: 0.1 });
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    if (cfg.eyes === 'happy') {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.045, 10, 24, Math.PI), pupil);
      eye.add(arc);
    } else {
      const sx = cfg.eyes === 'cool' ? 1.15 : 1;
      const sy = cfg.eyes === 'cool' ? 0.6 : 1;
      const ball = mesh(new THREE.SphereGeometry(0.2, 24, 18), white);
      ball.scale.set(sx, sy, 0.55);
      const ir = mesh(new THREE.SphereGeometry(0.13, 20, 16), iris, 0, 0, 0.07);
      ir.scale.set(1, sy > 0.7 ? 1 : 0.8, 0.6);
      const pu = mesh(new THREE.SphereGeometry(0.075, 16, 12), pupil, 0, 0, 0.12);
      pu.scale.z = 0.5;
      const sh = mesh(new THREE.SphereGeometry(0.035, 10, 8), shine, 0.05, 0.05, 0.16);
      eye.add(ball, ir, pu, sh);
      if (cfg.eyes === 'sparkle') {
        eye.add(mesh(new THREE.SphereGeometry(0.02, 8, 6), shine, -0.05, -0.05, 0.17));
        ir.scale.set(1.15, 1.15, 0.6);
      }
    }
    eye.position.set(side * 0.28, 0.02, radius - 0.07);
    eye.rotation.y = side * 0.22;
    g.add(eye);
  }
  // Sourcils et sourire.
  const brow = mat('#2A1D14');
  for (const side of [-1, 1]) {
    const b = mesh(new THREE.CapsuleGeometry(0.035, 0.2, 4, 8), brow, side * 0.3, 0.28, radius - 0.04);
    b.rotation.z = Math.PI / 2 + side * -0.12;
    b.rotation.y = side * 0.22;
    g.add(b);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 8, 20, Math.PI), mat('#C4565A'));
  smile.rotation.z = Math.PI;
  smile.position.set(0, -0.3, radius - 0.02);
  const nose = mesh(new THREE.SphereGeometry(0.07, 12, 10), mat('#E5AE88', { color: new THREE.Color('#000').lerp(new THREE.Color(cfg.skin), 0.92) }), 0, -0.1, radius + 0.0);
  g.add(smile, nose);
  return g;
}

function hair(cfg: AvatarConfig, headR: number) {
  const g = new THREE.Group();
  if (cfg.hairStyle === 'none') return g;
  const m = mat(cfg.hairColor, { roughness: 0.7 });
  if (cfg.hairStyle === 'bun') {
    g.add(mesh(new THREE.SphereGeometry(0.34, 18, 14), m, 0, headR * 0.98, -0.25));
  }
  if (cfg.hairStyle === 'long' || cfg.hairStyle === 'braids') {
    for (const side of [-1, 1]) {
      const n = cfg.hairStyle === 'braids' ? 4 : 1;
      for (let i = 0; i < n; i++) {
        const geo = cfg.hairStyle === 'braids' ? new THREE.SphereGeometry(0.17, 14, 10) : new THREE.CapsuleGeometry(0.26, 0.9, 6, 12);
        g.add(mesh(geo, m, side * (headR * 0.86 - i * 0.03), cfg.hairStyle === 'braids' ? -0.25 - i * 0.26 : -0.45, -0.18 + i * 0.03));
      }
    }
    g.add(mesh(new THREE.SphereGeometry(headR * 0.96, 24, 18, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.44), m, 0, 0.05, -0.15));
  }
  return g;
}

function head(cfg: AvatarConfig) {
  const g = new THREE.Group();
  const R = 1;
  g.add(mesh(new THREE.SphereGeometry(R, 40, 30), mat(cfg.skin, { roughness: 0.6 })));
  // Oreilles.
  for (const side of [-1, 1]) {
    const ear = mesh(new THREE.SphereGeometry(0.2, 14, 10), mat(cfg.skin), side * (R - 0.02), -0.05, 0);
    ear.scale.set(0.5, 1, 0.8);
    g.add(ear);
  }
  const face = eyes(cfg, R);
  g.add(face);
  if (cfg.headwear === 'helmet') {
    const hr = R * 1.16;
    const shell = new THREE.Group();
    const base = gloss(cfg.helmetBase);
    const stripe = gloss(cfg.helmetStripe);
    // Coque : sphère entière, creusée devant par la fenêtre (la face reste visible grâce à la visière transparente).
    const dome = new THREE.Mesh(new THREE.SphereGeometry(hr, 48, 36), base);
    shell.add(dome);
    // Bande centrale.
    const band = new THREE.Mesh(new THREE.SphereGeometry(hr + 0.012, 40, 30, Math.PI / 2 - 0.13, 0.26 + 0, 0, Math.PI), stripe);
    band.rotation.y = 0;
    shell.add(band);
    const band2 = new THREE.Mesh(new THREE.SphereGeometry(hr + 0.012, 40, 30, -Math.PI / 2 - 0.13, 0.26, 0, Math.PI), stripe);
    shell.add(band2);
    // Fenêtre : on remplace la coque par le visage dans un cadre noir.
    const rim = new THREE.Mesh(new THREE.SphereGeometry(hr + 0.03, 40, 24, Math.PI / 2 - 1.0, 2.0, 0.7, 1.05), mat('#101114', { roughness: 0.4 }));
    shell.add(rim);
    const faceWin = new THREE.Mesh(new THREE.SphereGeometry(hr + 0.045, 40, 24, Math.PI / 2 - 0.88, 1.76, 0.8, 0.88), mat(cfg.skin, { roughness: 0.6 }));
    shell.add(faceWin);
    shell.add(eyes(cfg, hr + 0.045));
    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(hr + 0.12, 40, 24, Math.PI / 2 - 0.96, 1.92, 0.74, 1.0),
      new THREE.MeshPhysicalMaterial({ color: '#8CC7FF', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.3 }),
    );
    shell.add(visor);
    g.remove(face);
    g.add(shell);
  } else if (cfg.headwear === 'cap') {
    const cap = new THREE.Group();
    const c = gloss(cfg.helmetBase);
    cap.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.06, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.42), c));
    const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.08, 28, 1, false, -1.15, 2.3), gloss(cfg.helmetStripe));
    peak.position.set(0, R * 0.45, R * 0.85);
    peak.rotation.x = 0.35;
    cap.add(peak);
    cap.add(mesh(new THREE.SphereGeometry(0.09, 10, 8), gloss(cfg.helmetStripe), 0, R * 1.06, 0));
    g.add(cap);
    g.add(hair(cfg, R));
  } else {
    g.add(hair(cfg, R));
    g.add(mesh(new THREE.SphereGeometry(R * 1.03, 36, 20, 0, Math.PI * 2, 0, Math.PI * 0.4), mat(cfg.hairColor, { roughness: 0.7 }), 0, 0.03, -0.03));
  }
  return g;
}

function limb(r: number, len: number, material: THREE.Material) {
  const g = new THREE.Group();
  const m = mesh(new THREE.CapsuleGeometry(r, len, 6, 14), material);
  m.position.y = -len / 2;
  g.add(m);
  return g;
}

/** Corps de la figurine, origine au bassin. */
function body(cfg: AvatarConfig, pose: AvatarConfig['pose']) {
  const g = new THREE.Group();
  const suit = gloss(cfg.suitBase);
  const accent = gloss(cfg.suitAccent);
  const glove = mat('#17171B', { roughness: 0.5 });
  const torso = mesh(new THREE.CapsuleGeometry(0.62, 0.55, 8, 20), suit, 0, 0.55, 0);
  torso.scale.set(1, 1, 0.8);
  g.add(torso);
  g.add(mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.09, 24), accent, 0, 0.2, 0));
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.07, 10, 24), accent);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.18, 0);
  g.add(collar);
  g.add(mesh(new THREE.BoxGeometry(0.04, 0.6, 0.05), mat('#EDEDF0'), 0, 0.62, 0.5));
  // Bras (épaule → main) et jambes.
  const arms = [] as THREE.Group[];
  for (const side of [-1, 1]) {
    const arm = limb(0.2, 0.55, suit);
    arm.position.set(side * 0.76, 1.0, 0);
    arm.add(mesh(new THREE.SphereGeometry(0.22, 14, 10), accent, 0, 0.0, 0));
    arm.add(mesh(new THREE.SphereGeometry(0.2, 14, 10), glove, 0, -0.85, 0));
    g.add(arm);
    arms.push(arm);
  }
  const legs = [] as THREE.Group[];
  for (const side of [-1, 1]) {
    const leg = limb(0.24, 0.7, suit);
    leg.position.set(side * 0.32, 0.1, 0);
    leg.add(mesh(new THREE.BoxGeometry(0.4, 0.28, 0.62), glove, 0, -1.1, 0.12));
    g.add(leg);
    legs.push(leg);
  }
  if (pose === 'track') {
    arms.forEach((a, i) => { a.rotation.x = -1.15; a.rotation.z = (i === 0 ? 1 : -1) * 0.22; });
    legs.forEach((l) => { l.rotation.x = -1.35; });
  } else if (pose === 'podium') {
    arms.forEach((a, i) => { a.rotation.z = (i === 0 ? 1 : -1) * 2.35; a.rotation.x = -0.35; });
  } else {
    arms.forEach((a, i) => { a.rotation.z = (i === 0 ? 1 : -1) * 0.14; });
    arms[1].rotation.set(-2.0, 0, -0.5);
  }
  return g;
}

function wheel(radius: number, width: number, cfg: AvatarConfig) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 28), mat('#17181B', { roughness: 0.8 }));
  tire.rotation.z = Math.PI / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 20), gloss(cfg.kartBody));
  hub.rotation.z = Math.PI / 2;
  g.add(tire, hub);
  return g;
}

function kart(cfg: AvatarConfig) {
  const g = new THREE.Group();
  const body = gloss(cfg.kartBody);
  const trim = gloss(cfg.kartAccent);
  const metal = mat('#8A8F99', { metalness: 0.7, roughness: 0.3 });
  g.add(mesh(new THREE.BoxGeometry(1.9, 0.22, 3.4), mat('#2A2C31'), 0, 0.35, 0));
  // Nez et pontons.
  const nose = mesh(new THREE.CapsuleGeometry(0.42, 1.2, 8, 16), body, 0, 0.7, 1.55);
  nose.rotation.x = Math.PI / 2;
  nose.scale.set(1.6, 1, 0.8);
  g.add(nose);
  const plate = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 28), trim, 0, 1.08, 1.5);
  plate.rotation.x = Math.PI / 2 - 0.5;
  g.add(plate);
  for (const side of [-1, 1]) {
    const pod = mesh(new THREE.CapsuleGeometry(0.28, 1.5, 8, 14), body, side * 1.12, 0.62, 0.15);
    pod.rotation.x = Math.PI / 2;
    g.add(pod);
    const bumper = mesh(new THREE.CapsuleGeometry(0.09, 1.9, 6, 10), trim, side * 0, 0.45, 2.45);
    bumper.rotation.z = Math.PI / 2;
    if (side === 1) g.add(bumper);
  }
  // Siège et dossier.
  g.add(mesh(new THREE.BoxGeometry(1.15, 0.2, 1.1), mat('#202228'), 0, 0.6, -0.5));
  const backrest = mesh(new THREE.BoxGeometry(1.2, 1.0, 0.2), mat('#202228'), 0, 1.15, -1.1);
  backrest.rotation.x = -0.15;
  g.add(backrest);
  // Direction.
  const col = mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 10), metal, 0, 1.15, 0.85);
  col.rotation.x = -0.9;
  g.add(col);
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.06, 10, 28), mat('#17181B'));
  sw.position.set(0, 1.55, 0.55);
  sw.rotation.x = Math.PI / 2 - 0.9;
  g.add(sw);
  // Roues (arrière plus larges).
  for (const side of [-1, 1]) {
    const rear = wheel(0.58, 0.6, cfg);
    rear.position.set(side * 1.25, 0.58, -1.1);
    const front = wheel(0.42, 0.36, cfg);
    front.position.set(side * 1.15, 0.42, 1.6);
    g.add(rear, front);
  }
  // Numéro : disque + pastille (le chiffre lui-même est une texture).
  const tex = numberTexture(cfg.number);
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.34, 28), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  badge.position.set(0, 1.12, 1.54);
  badge.rotation.x = -0.5 + Math.PI * 0 - 0.0;
  badge.rotation.x = -(Math.PI / 2 - 0.5);
  badge.position.y = 1.115;
  badge.position.z = 1.52;
  g.add(badge);
  return g;
}

let canvasFactory: (() => HTMLCanvasElement | OffscreenCanvas | null) | null = null;
/** Sur mobile il n'y a pas de <canvas> : le numéro est alors simplement un disque coloré. */
export function setCanvasFactory(f: typeof canvasFactory) {
  canvasFactory = f;
}
function numberTexture(n: number): THREE.Texture | null {
  const c = (canvasFactory ?? (typeof document !== 'undefined' ? () => document.createElement('canvas') : () => null))();
  if (!c) return null;
  c.width = c.height = 128;
  const ctx = (c as HTMLCanvasElement).getContext('2d')!;
  ctx.fillStyle = '#FFD84A';
  ctx.beginPath(); ctx.arc(64, 64, 62, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#17181B';
  ctx.font = 'bold 72px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(n), 64, 70);
  const t = new THREE.CanvasTexture(c as HTMLCanvasElement);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Socle sous le pilote. */
function stage(radius: number, color: string) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(radius, radius * 1.05, 0.28, 64), mat('#2B2D33', { roughness: 0.5, metalness: 0.2 }), 0, -0.14, 0));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.045, 10, 80), new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 0.9 }));
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  return g;
}

/** Construit toute la scène du pilote (kart, figurine, socle) centrée en (0, 0, 0). */
export function buildPilot(cfg: AvatarConfig): THREE.Group {
  const root = new THREE.Group();
  const h = head(cfg);
  /** Pose le corps (bassin en `pelvis`) puis la tête juste au-dessus du cou. */
  const place = (b: THREE.Group, bodyScale: number, headScale: number, x: number, pelvisY: number, z: number) => {
    b.scale.setScalar(bodyScale);
    b.position.set(x, pelvisY, z);
    h.scale.setScalar(headScale);
    h.position.set(x, pelvisY + 1.18 * bodyScale + headScale * 0.92, z + 0.02);
    root.add(b, h);
  };
  root.add(stage(cfg.pose === 'podium' ? 3.0 : 3.1, cfg.suitAccent));
  if (cfg.pose === 'track') {
    root.add(kart(cfg));
    place(body(cfg, 'track'), 0.66, 0.9, 0, 1.38, -0.5);
  } else if (cfg.pose === 'paddock') {
    const k = kart(cfg);
    k.scale.setScalar(0.8);
    k.position.set(-1.0, 0, -1.0);
    k.rotation.y = 0.6;
    root.add(k);
    place(body(cfg, 'paddock'), 0.9, 1.05, 1.25, 1.1, 0.45);
    h.rotation.y = -0.3;
  } else {
    root.add(mesh(new THREE.BoxGeometry(1.6, 1.2, 1.6), mat('#E7B93C', { roughness: 0.35, metalness: 0.5 }), 0, 0.6, 0));
    root.add(mesh(new THREE.BoxGeometry(1.4, 0.8, 1.4), mat('#BFC5CF', { roughness: 0.35, metalness: 0.5 }), -1.55, 0.4, 0));
    root.add(mesh(new THREE.BoxGeometry(1.4, 0.55, 1.4), mat('#B07A47', { roughness: 0.35, metalness: 0.5 }), 1.55, 0.275, 0));
    place(body(cfg, 'podium'), 0.92, 1.1, 0, 2.3, 0);
  }
  return root;
}

/** Hauteur de la scène (pour cadrer la caméra). */
export const framing: Record<AvatarConfig['pose'], { target: [number, number, number]; distance: number }> = {
  track: { target: [0, 1.9, 0.2], distance: 15 },
  paddock: { target: [0.2, 2.2, 0], distance: 14 },
  podium: { target: [0, 2.9, 0], distance: 14 },
};
