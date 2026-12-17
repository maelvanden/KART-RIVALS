import * as THREE from 'three';

import { type AvatarConfig, visorColors } from './config';

/**
 * Pilote 3D « Kart Rivals » : un pilote athlétique aux facettes vives (flat shading), casque intégral à visière
 * lumineuse, kart aérodynamique, néons Volt sur socle sombre. Uniquement des formes de base, aucun modèle téléchargé.
 * Module pur three.js : testé hors de React Native, rendu par expo-gl.
 */
const dark = (color: string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.12, flatShading: true, ...o });
const glow = (color: string, intensity = 1.4) =>
  new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: intensity, roughness: 0.4, flatShading: true });

function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
}
const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);
/** Prisme à n faces (n = 6 : hexagonal), pour les membres facettés. */
const prism = (rt: number, rb: number, h: number, m: THREE.Material, n = 6) => mesh(new THREE.CylinderGeometry(rt, rb, h, n), m);

function helmet(cfg: AvatarConfig) {
  const g = new THREE.Group();
  const shell = dark(cfg.helmetBase, { roughness: 0.35, metalness: 0.15 });
  const stripe = glow(cfg.helmetStripe, 0.9);
  // Coque : sphère très facettée, étirée vers l'avant (profil de casque intégral).
  const dome = mesh(new THREE.IcosahedronGeometry(1, 1), shell);
  dome.scale.set(0.92, 0.95, 1.12);
  g.add(dome);
  // Mentonnière.
  const chin = box(0.78, 0.4, 0.55, shell, 0, -0.58, 0.72);
  chin.rotation.x = -0.25;
  g.add(chin);
  g.add(box(0.5, 0.09, 0.14, dark('#0C0E12'), 0, -0.62, 1.03)); // grille d'aération
  // Visière : bande lumineuse en V, très lisible de loin.
  const tint = visorColors[cfg.visor];
  const visor = mesh(new THREE.SphereGeometry(1.04, 10, 6, Math.PI / 2 - 0.9, 1.8, 1.08, 0.56), glow(tint, 1.6));
  visor.scale.set(0.95, 0.99, 1.17);
  g.add(visor);
  const rim = mesh(new THREE.SphereGeometry(1.02, 10, 6, Math.PI / 2 - 1.02, 2.04, 1.0, 0.7), dark('#07080B', { roughness: 0.3 }));
  rim.scale.set(0.95, 0.99, 1.17);
  g.add(rim);
  // Bande centrale + détails selon la forme.
  g.add(box(0.12, 0.05, 1.7, stripe, 0, 0.93, -0.05));
  if (cfg.helmetShape === 'aero') {
    const wing = box(0.95, 0.07, 0.42, shell, 0, 0.38, -1.15);
    wing.rotation.x = 0.35;
    g.add(wing);
    for (const s of [-1, 1]) g.add(box(0.05, 0.3, 0.42, stripe, s * 0.47, 0.5, -1.1));
  } else if (cfg.helmetShape === 'blade') {
    const fin = box(0.07, 0.5, 1.3, shell, 0, 1.05, -0.1);
    fin.rotation.x = -0.12;
    g.add(fin, box(0.075, 0.06, 1.3, stripe, 0, 1.32, -0.14));
  } else {
    for (const s of [-1, 1]) g.add(box(0.06, 0.34, 0.34, stripe, s * 0.9, -0.05, 0.1));
  }
  // Oreilles lumineuses (écouteurs).
  for (const s of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 8), glow(cfg.glow, 1.2), s * 0.95, -0.12, 0.05)).children;
  g.children.slice(-2).forEach((c) => (c.rotation.z = Math.PI / 2));
  return g;
}

function limb(topR: number, botR: number, len: number, m: THREE.Material) {
  const g = new THREE.Group();
  const p = prism(topR, botR, len, m, 6);
  p.position.y = -len / 2;
  g.add(p);
  return g;
}

/** Corps athlétique, origine au bassin. */
function body(cfg: AvatarConfig, pose: AvatarConfig['pose']) {
  const g = new THREE.Group();
  const suit = dark(cfg.suitBase, { roughness: 0.6, metalness: 0.08 });
  const accent = glow(cfg.suitAccent, 0.8);
  const pad = dark(cfg.helmetBase, { roughness: 0.35, metalness: 0.5 });
  const glove = dark('#0E1015', { roughness: 0.6 });
  // Torse en V : épaules larges, taille fine.
  const chest = prism(0.78, 0.52, 1.25, suit, 6);
  chest.scale.z = 0.62;
  chest.rotation.y = Math.PI / 6;
  chest.position.y = 0.72;
  g.add(chest);
  const hips = prism(0.52, 0.56, 0.38, suit, 6);
  hips.scale.z = 0.7;
  hips.rotation.y = Math.PI / 6;
  g.add(hips);
  g.add(box(0.07, 1.1, 0.04, accent, -0.2, 0.76, 0.4), box(0.07, 1.1, 0.04, accent, 0.2, 0.76, 0.4)); // liserés néon
  g.add(box(1.0, 0.08, 0.5, accent, 0, 0.18, 0.02)); // ceinture
  g.add(box(0.62, 0.5, 0.18, pad, 0, 0.86, 0.34)); // plastron
  g.add(mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.2, 6), suit, 0, 1.42, 0)); // cou
  const arms: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const arm = limb(0.2, 0.15, 0.62, suit);
    arm.position.set(s * 0.98, 1.2, 0);
    arm.add(mesh(new THREE.IcosahedronGeometry(0.3, 0), pad, 0, 0.04, 0)); // épaulette
    const fore = limb(0.15, 0.12, 0.6, suit);
    fore.position.y = -0.62;
    fore.add(box(0.28, 0.08, 0.28, accent, 0, -0.3, 0));
    fore.add(mesh(new THREE.IcosahedronGeometry(0.17, 0), glove, 0, -0.68, 0));
    arm.add(fore);
    g.add(arm);
    arms.push(arm);
  }
  const legs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const leg = limb(0.28, 0.2, 0.9, suit);
    leg.position.set(s * 0.32, -0.05, 0);
    const shin = limb(0.2, 0.17, 0.85, suit);
    shin.position.y = -0.9;
    shin.add(box(0.36, 0.2, 0.6, dark('#0E1015'), 0, -0.9, 0.12));
    shin.add(box(0.37, 0.05, 0.62, accent, 0, -1.02, 0.12));
    leg.add(shin);
    g.add(leg);
    legs.push(leg);
  }
  if (pose === 'track') {
    arms.forEach((a, i) => { a.rotation.x = -0.95; a.rotation.z = (i === 0 ? 1 : -1) * 0.25; (a.children[a.children.length - 1] as THREE.Group).rotation.x = -0.7; });
    legs.forEach((l) => { l.rotation.x = -1.35; (l.children[l.children.length - 1] as THREE.Group).rotation.x = 0.55; });
    g.rotation.x = 0.12;
  } else if (pose === 'podium') {
    arms.forEach((a, i) => { a.rotation.z = (i === 0 ? 1 : -1) * 2.5; a.rotation.x = -0.15; (a.children[a.children.length - 1] as THREE.Group).rotation.z = (i === 0 ? 1 : -1) * 0.25; });
    legs.forEach((l, i) => { l.rotation.z = (i === 0 ? 1 : -1) * 0.06; });
  } else {
    // Paddock : bras croisés, jambes légèrement écartées, assuré.
    arms.forEach((a, i) => { a.rotation.x = -0.55; a.rotation.z = (i === 0 ? -1 : 1) * 0.45; (a.children[a.children.length - 1] as THREE.Group).rotation.x = -1.7; (a.children[a.children.length - 1] as THREE.Group).rotation.z = (i === 0 ? -1 : 1) * 0.5; });
    legs.forEach((l, i) => { l.rotation.z = (i === 0 ? 1 : -1) * 0.1; });
  }
  return g;
}

function wheel(radius: number, width: number, cfg: AvatarConfig) {
  const g = new THREE.Group();
  const tire = mesh(new THREE.CylinderGeometry(radius, radius, width, 12), dark('#0B0C0F', { roughness: 0.9, metalness: 0.05 }));
  const rim = mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.04, 8), dark('#3A4152', { metalness: 0.8, roughness: 0.25 }));
  const ring = mesh(new THREE.CylinderGeometry(radius * 0.7, radius * 0.7, width + 0.02, 12), glow(cfg.glow, 1.2));
  ring.scale.set(1, 0.7, 1);
  for (const m of [tire, ring, rim]) m.rotation.z = Math.PI / 2;
  g.add(tire, ring, rim);
  return g;
}

/** Kart aérodynamique : châssis en flèche (silhouette extrudée), ailerons, pontons, néons. */
function kart(cfg: AvatarConfig) {
  const g = new THREE.Group();
  const body = dark(cfg.kartBody, { roughness: 0.4, metalness: 0.15 });
  const trim = glow(cfg.kartAccent, 1.0);
  const carbon = dark('#101217', { roughness: 0.5, metalness: 0.3 });
  // Silhouette vue de dessus : nez pointu, taille étroite, arrière large.
  const s = new THREE.Shape();
  s.moveTo(0, 3.1); s.lineTo(0.55, 2.2); s.lineTo(0.62, 1.2); s.lineTo(1.2, 0.5); s.lineTo(1.2, -1.3); s.lineTo(0.8, -1.9);
  s.lineTo(-0.8, -1.9); s.lineTo(-1.2, -1.3); s.lineTo(-1.2, 0.5); s.lineTo(-0.62, 1.2); s.lineTo(-0.55, 2.2); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1 });
  geo.rotateX(-Math.PI / 2);
  g.add(mesh(geo, body, 0, 0.3, 0));
  // Capot avant incliné + prise d'air.
  const hood = box(0.9, 0.12, 1.7, carbon, 0, 0.86, 1.65);
  hood.rotation.x = 0.18;
  g.add(hood, box(0.1, 0.05, 1.3, trim, 0, 0.94, 1.7));
  // Aileron avant (avec néon), aileron arrière.
  g.add(box(2.6, 0.08, 0.45, carbon, 0, 0.42, 3.05), box(2.6, 0.03, 0.06, trim, 0, 0.48, 3.28));
  for (const s2 of [-1, 1]) g.add(box(0.06, 0.28, 0.5, body, s2 * 1.3, 0.5, 3.05));
  g.add(box(2.1, 0.08, 0.55, carbon, 0, 1.55, -2.0));
  g.add(box(2.1, 0.03, 0.06, trim, 0, 1.6, -2.27));
  for (const s2 of [-1, 1]) g.add(box(0.07, 0.9, 0.45, body, s2 * 1.0, 1.1, -2.0));
  // Pontons latéraux.
  for (const s2 of [-1, 1]) {
    const pod = box(0.5, 0.42, 2.2, body, s2 * 1.15, 0.78, -0.1);
    pod.rotation.y = s2 * -0.04;
    g.add(pod, box(0.06, 0.06, 2.0, trim, s2 * 1.42, 0.82, -0.1));
  }
  // Siège coque + dossier.
  g.add(box(1.1, 0.16, 1.1, carbon, 0, 0.78, -0.55));
  const back = box(1.2, 1.1, 0.2, carbon, 0, 1.3, -1.15);
  back.rotation.x = -0.18;
  g.add(back);
  // Colonne de direction + volant méplat.
  const col = prism(0.05, 0.05, 1.1, dark('#8A95A5', { metalness: 0.8 }), 6);
  col.position.set(0, 1.35, 0.85);
  col.rotation.x = -0.85;
  g.add(col);
  const sw = box(0.78, 0.46, 0.08, dark('#0B0C0F'), 0, 1.78, 0.46);
  sw.rotation.x = -0.85;
  g.add(sw);
  // Roues.
  for (const s2 of [-1, 1]) {
    const rear = wheel(0.62, 0.7, cfg);
    rear.position.set(s2 * 1.42, 0.62, -1.35);
    const front = wheel(0.46, 0.4, cfg);
    front.position.set(s2 * 1.32, 0.46, 2.45);
    g.add(rear, front);
  }
  // Numéro : plaque sur le capot.
  const plate = box(0.55, 0.04, 0.4, glow('#FFFFFF', 0.25), 0, 1.04, 2.15);
  plate.rotation.x = 0.18;
  g.add(plate);
  // Néon sous le châssis (halo au sol).
  const halo = mesh(new THREE.PlaneGeometry(2.4, 6.2), new THREE.MeshBasicMaterial({ color: cfg.glow, transparent: true, opacity: 0.12 }), 0, 0.03, 0.4);
  halo.rotation.x = -Math.PI / 2;
  g.add(halo);
  if (cfg.trail) {
    for (const s2 of [-1, 0, 1]) {
      const t = box(0.08, 0.05, 3.2 - Math.abs(s2) * 0.9, new THREE.MeshBasicMaterial({ color: cfg.glow, transparent: true, opacity: 0.55 - Math.abs(s2) * 0.15 }), s2 * 0.5, 0.9 + s2 * 0.0, -3.9 - (1 - Math.abs(s2)) * 0.4);
      g.add(t);
    }
  }
  return g;
}

/** Socle octogonal sombre, liseré néon et lignes de piste. */
function stage(radius: number, color: string) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(radius, radius * 1.04, 0.3, 8), dark('#161920', { roughness: 0.6, metalness: 0.3 }), 0, -0.15, 0));
  const top = mesh(new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, 0.02, 8), dark('#1D212B', { roughness: 0.4, metalness: 0.5 }), 0, 0.005, 0);
  g.add(top);
  const edge = mesh(new THREE.TorusGeometry(radius, 0.05, 4, 8), glow(color, 1.6));
  edge.rotation.x = Math.PI / 2;
  edge.rotation.z = Math.PI / 8;
  g.add(edge);
  const inner = mesh(new THREE.TorusGeometry(radius * 0.68, 0.018, 4, 8), glow(color, 0.9));
  inner.rotation.x = Math.PI / 2;
  inner.rotation.z = Math.PI / 8;
  inner.position.y = 0.02;
  g.add(inner);
  for (let i = 0; i < 4; i++) {
    const l = box(0.04, 0.02, radius * 1.9, glow(color, 0.5), 0, 0.02, 0);
    l.rotation.y = (i * Math.PI) / 4;
    g.add(l);
  }
  return g;
}

/** Construit toute la scène du pilote (kart, pilote, socle) centrée en (0, 0, 0). */
export function buildPilot(cfg: AvatarConfig): THREE.Group {
  const root = new THREE.Group();
  const h = helmet(cfg);
  /** Pose le corps (bassin en `pelvisY`) puis le casque juste au-dessus du cou. */
  const place = (b: THREE.Group, bodyScale: number, headScale: number, x: number, pelvisY: number, z: number, lean = 0) => {
    b.scale.setScalar(bodyScale);
    b.position.set(x, pelvisY, z);
    h.scale.setScalar(headScale);
    h.position.set(x, pelvisY + (1.55 * bodyScale) + headScale * 0.85, z + lean);
    root.add(b, h);
  };
  root.add(stage(cfg.pose === 'track' ? 4.0 : 3.6, cfg.glow));
  if (cfg.pose === 'track') {
    root.add(kart(cfg));
    place(body(cfg, 'track'), 0.74, 0.64, 0, 1.2, -0.45, 0.32);
    h.rotation.x = 0.1;
  } else if (cfg.pose === 'paddock') {
    const k = kart(cfg);
    k.scale.setScalar(0.6);
    k.position.set(-1.2, 0, -0.9);
    k.rotation.y = 0.7;
    root.add(k);
    place(body(cfg, 'paddock'), 0.85, 0.7, 1.15, 1.35, 0.4);
    h.rotation.y = -0.35;
  } else {
    root.add(box(1.7, 1.3, 1.7, dark('#2A3040', { metalness: 0.15 }), 0, 0.65, 0), box(1.7, 0.05, 1.7, glow(cfg.glow, 1.4), 0, 1.31, 0));
    root.add(box(1.5, 0.85, 1.5, dark('#222733', { metalness: 0.15 }), -1.65, 0.425, 0), box(1.5, 0.04, 1.5, glow('#8A95A5', 0.8), -1.65, 0.86, 0));
    root.add(box(1.5, 0.55, 1.5, dark('#1C2029', { metalness: 0.15 }), 1.65, 0.275, 0), box(1.5, 0.04, 1.5, glow('#FF6B1A', 0.8), 1.65, 0.56, 0));
    place(body(cfg, 'podium'), 0.88, 0.7, 0, 1.3 + 1.45 * 0.88, 0);
  }
  return root;
}

export const framing: Record<AvatarConfig['pose'], { target: [number, number, number]; distance: number }> = {
  track: { target: [0, 1.6, 0.2], distance: 17 },
  paddock: { target: [0.1, 2.1, 0], distance: 14 },
  podium: { target: [0, 2.9, 0], distance: 14 },
};
