import * as THREE from 'three';

import { type AvatarConfig, visorColors } from './config';

/**
 * Pilote 3D « Kart Rivals », style réaliste : proportions d'un vrai pilote (≈ 7,5 têtes), combinaison à panneaux,
 * casque intégral verni, kart de compétition (châssis tubulaire, moteur, carénage, slicks). Aucune marque réelle.
 * Uniquement des formes de base three.js (aucun modèle téléchargé) ; module pur, rendu par expo-gl.
 * Unités : 1 mètre ≈ 2 unités.
 */
const paint = (color: string, o: Partial<THREE.MeshPhysicalMaterialParameters> = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, metalness: 0.05, clearcoat: 0.6, clearcoatRoughness: 0.25, ...o });
const fabric = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0 });
const metal = (color: string, r = 0.3) => new THREE.MeshStandardMaterial({ color, roughness: r, metalness: 0.85 });
const rubber = () => new THREE.MeshStandardMaterial({ color: '#0D0E11', roughness: 0.92, metalness: 0 });
const glowMat = (color: string, k = 1.3) => new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: k, roughness: 0.4 });

function at<T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T {
  o.position.set(x, y, z);
  return o;
}
const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => at(new THREE.Mesh(geo, m), x, y, z);
const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);
const ball = (r: number, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
  const b = mesh(new THREE.SphereGeometry(r, 28, 20), m, x, y, z);
  b.scale.set(sx, sy, sz);
  return b;
};
/** Barre cylindrique entre deux points (tube du châssis, bumper…). */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const geo = new THREE.CylinderGeometry(r, r, dir.length(), 10);
  const me = new THREE.Mesh(geo, m);
  me.position.copy(a).addScaledVector(dir, 0.5);
  me.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return me;
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- Casque
function helmet(cfg: AvatarConfig) {
  const g = new THREE.Group();
  const shell = paint(cfg.helmetBase, { clearcoat: 1, clearcoatRoughness: 0.08, roughness: 0.25 });
  const stripe = paint(cfg.helmetStripe, { clearcoat: 1, roughness: 0.3 });
  const R = 1;
  const dome = ball(R, shell, 0, 0, 0, 0.9, 0.98, 1.1);
  g.add(dome);
  // Mentonnière avancée et grille d'aération.
  const chin = ball(0.62, shell, 0, -0.55, 0.62, 0.95, 0.62, 0.9);
  g.add(chin, box(0.5, 0.07, 0.1, rubber(), 0, -0.7, 1.12));
  // Peinture : bande centrale, deux flammes latérales et liseré autour de la visière.
  g.add(ball(R + 0.012, stripe, 0, 0.02, 0, 0.06, 1.0, 1.1));
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.SphereGeometry(R + 0.012, 32, 16, Math.PI / 2 + s * 0.55, 0.42 * s * -1 || 0.42, 0.5, 1.0), stripe);
    side.scale.set(0.9, 0.98, 1.1);
    g.add(side);
    const swoosh = new THREE.Mesh(new THREE.SphereGeometry(R + 0.01, 32, 16, s > 0 ? -0.3 : Math.PI - 0.3 - 0.0, 0.6, 1.25, 0.9), stripe);
    swoosh.scale.set(0.9, 0.98, 1.1);
    g.add(swoosh);
  }
  // Visière : verre sombre + cadre.
  const tint = visorColors[cfg.visor];
  const frame = new THREE.Mesh(new THREE.SphereGeometry(R + 0.02, 40, 20, Math.PI / 2 - 1.05, 2.1, 0.82, 0.78), paint('#0A0B0E', { roughness: 0.3 }));
  frame.scale.set(0.9, 0.98, 1.1);
  const glass = new THREE.Mesh(
    new THREE.SphereGeometry(R + 0.045, 40, 20, Math.PI / 2 - 0.95, 1.9, 0.88, 0.62),
    new THREE.MeshPhysicalMaterial({ color: '#05070B', roughness: 0.05, metalness: 0.6, clearcoat: 1, emissive: new THREE.Color(tint), emissiveIntensity: 0 }),
  );
  glass.scale.set(0.9, 0.98, 1.1);
  g.add(frame, glass);
  // Reflet coloré de la visière (liseré fin).
  const edge = new THREE.Mesh(new THREE.SphereGeometry(R + 0.05, 40, 4, Math.PI / 2 - 0.95, 1.9, 0.88, 0.035), glowMat(tint, 0.9));
  edge.scale.set(0.9, 0.98, 1.1);
  g.add(edge);
  if (cfg.helmetShape === 'aero') {
    const wing = box(0.95, 0.05, 0.4, shell, 0, 0.35, -1.15);
    wing.rotation.x = 0.4;
    g.add(wing);
  } else if (cfg.helmetShape === 'blade') {
    const fin = box(0.05, 0.3, 1.1, stripe, 0, 1.0, -0.2);
    fin.rotation.x = -0.12;
    g.add(fin);
  }
  g.add(mesh(new THREE.TorusGeometry(0.75, 0.05, 8, 28, Math.PI), rubber(), 0, -0.15, 0.55)); // joint bas de visière
  g.children[g.children.length - 1].rotation.set(Math.PI / 2 + 0.2, 0, 0);
  return g;
}

// ---------------------------------------------------------------- Pilote
type Rig = { root: THREE.Group; hip: THREE.Group[]; knee: THREE.Group[]; shoulder: THREE.Group[]; elbow: THREE.Group[]; spine: THREE.Group; neck: THREE.Group };

/** Pilote debout, 3,5 unités de haut, origine entre les pieds. Les articulations sont des groupes à tourner pour poser. */
function pilot(cfg: AvatarConfig): Rig {
  const root = new THREE.Group();
  const suit = fabric(cfg.suitBase);
  const panel = paint(cfg.suitAccent, { clearcoat: 0, roughness: 0.7 });
  const white = fabric('#ECEFF4');
  const boot = paint('#14161B', { clearcoat: 0.3, roughness: 0.5 });
  const glove = paint('#101216', { clearcoat: 0.2, roughness: 0.6 });
  const rig: Rig = { root, hip: [], knee: [], shoulder: [], elbow: [], spine: new THREE.Group(), neck: new THREE.Group() };

  // Jambes.
  for (const s of [-1, 1]) {
    const hip = at(new THREE.Group(), s * 0.17, 1.72, 0);
    hip.add(mesh(new THREE.CapsuleGeometry(0.155, 0.62, 8, 16), suit, 0, -0.4, 0));
    hip.add(mesh(new THREE.CapsuleGeometry(0.03, 0.62, 4, 8), panel, s * 0.15, -0.4, 0)); // bande latérale
    const knee = at(new THREE.Group(), 0, -0.8, 0);
    knee.add(mesh(new THREE.CapsuleGeometry(0.115, 0.6, 8, 16), suit, 0, -0.37, 0));
    knee.add(mesh(new THREE.CapsuleGeometry(0.026, 0.6, 4, 8), panel, s * 0.11, -0.37, 0));
    knee.add(ball(0.125, suit, 0, 0, 0.0));
    const foot = at(new THREE.Group(), 0, -0.82, 0);
    foot.add(box(0.2, 0.17, 0.52, boot, 0, -0.04, 0.12));
    foot.add(box(0.215, 0.05, 0.54, white, 0, -0.14, 0.12)); // semelle
    foot.add(mesh(new THREE.CylinderGeometry(0.115, 0.125, 0.22, 16), boot, 0, 0.09, -0.02));
    knee.add(foot);
    hip.add(knee);
    root.add(hip);
    rig.hip.push(hip);
    rig.knee.push(knee);
  }
  // Colonne : bassin + torse.
  const spine = at(rig.spine, 0, 1.75, 0);
  const pelvis = ball(0.3, suit, 0, 0, 0, 1.1, 0.7, 0.75);
  const torso = mesh(new THREE.CapsuleGeometry(0.3, 0.55, 10, 20), suit, 0, 0.55, 0);
  torso.scale.set(1.18, 1, 0.68);
  spine.add(pelvis, torso);
  spine.add(box(0.7, 0.07, 0.4, white, 0, 0.12, 0.0)); // ceinture
  spine.add(box(0.045, 0.85, 0.02, white, 0, 0.62, 0.215)); // fermeture
  for (const s of [-1, 1]) {
    spine.add(mesh(new THREE.CapsuleGeometry(0.03, 0.7, 4, 8), panel, s * 0.33, 0.5, 0)); // bande côté buste
    const shoulderPanel = ball(0.24, panel, s * 0.34, 0.98, 0, 1.0, 0.75, 0.9);
    spine.add(shoulderPanel);
  }
  spine.add(box(0.5, 0.16, 0.05, panel, 0, 0.9, 0.2)); // bandeau poitrine
  // Cou, tête (casque).
  const neck = at(rig.neck, 0, 1.38, 0);
  neck.add(mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.22, 14), suit, 0, 0.0, 0));
  const collar = mesh(new THREE.TorusGeometry(0.15, 0.045, 8, 20), panel, 0, 0.06, 0);
  collar.rotation.x = Math.PI / 2;
  neck.add(collar);
  const h = helmet(cfg);
  h.scale.setScalar(0.37);
  h.position.set(0, 0.36, 0.02);
  neck.add(h);
  spine.add(neck);
  // Bras.
  for (const s of [-1, 1]) {
    const shoulder = at(new THREE.Group(), s * 0.43, 1.28, 0);
    shoulder.add(mesh(new THREE.CapsuleGeometry(0.11, 0.42, 8, 16), suit, 0, -0.28, 0));
    shoulder.add(mesh(new THREE.CapsuleGeometry(0.024, 0.42, 4, 8), panel, s * 0.085, -0.28, 0));
    const elbow = at(new THREE.Group(), 0, -0.58, 0);
    elbow.add(ball(0.105, suit));
    elbow.add(mesh(new THREE.CapsuleGeometry(0.095, 0.38, 8, 16), suit, 0, -0.27, 0));
    elbow.add(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 14), panel, 0, -0.5, 0)); // manchette
    const hand = at(new THREE.Group(), 0, -0.64, 0);
    hand.add(box(0.14, 0.16, 0.09, glove, 0, -0.05, 0), mesh(new THREE.CapsuleGeometry(0.035, 0.1, 4, 8), glove, s * -0.09, -0.02, 0.04));
    for (let i = 0; i < 4; i++) hand.add(mesh(new THREE.CapsuleGeometry(0.02, 0.07, 4, 6), glove, -0.052 + i * 0.035, -0.16, 0.0));
    elbow.add(hand);
    shoulder.add(elbow);
    spine.add(at(shoulder, s * 0.43, 1.28 - 0.0, 0));
    shoulder.position.set(s * 0.43, 0.98, 0);
    rig.shoulder.push(shoulder);
    rig.elbow.push(elbow);
  }
  root.add(spine);
  return rig;
}

function poseStanding(r: Rig, kind: 'podium' | 'paddock') {
  r.hip.forEach((h, i) => { h.rotation.z = (i === 0 ? 1 : -1) * (kind === 'podium' ? 0.05 : 0.08); });
  if (kind === 'podium') {
    r.shoulder.forEach((s, i) => { s.rotation.z = (i === 0 ? 1 : -1) * 2.05; s.rotation.x = 0; });
    r.elbow.forEach((e, i) => { e.rotation.z = (i === 0 ? 1 : -1) * -0.35; });
  } else {
    // Mains sur les hanches.
    r.shoulder.forEach((s, i) => { s.rotation.z = (i === 0 ? 1 : -1) * 0.5; });
    r.elbow.forEach((e, i) => { e.rotation.z = (i === 0 ? -1 : 1) * 1.25; e.rotation.x = -0.35; });
    r.neck.rotation.y = -0.25;
  }
}

/** Pilote assis dans le kart : dos incliné, jambes tendues vers les pédales, mains sur le volant. */
function poseSeated(r: Rig) {
  r.hip.forEach((h) => { h.rotation.x = -1.3; });
  r.knee.forEach((k) => { k.rotation.x = 1.05; });
  r.spine.rotation.x = -0.3;
  r.shoulder.forEach((s, i) => { s.rotation.x = -1.3; s.rotation.z = (i === 0 ? 1 : -1) * 0.12; });
  r.elbow.forEach((e) => { e.rotation.x = -0.4; });
  r.neck.rotation.x = 0.28;
}

// ---------------------------------------------------------------- Kart
function wheel(radius: number, width: number, cfg: AvatarConfig, slick = true) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 40), rubber());
  tire.rotation.z = Math.PI / 2;
  const sidewall = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.93, radius * 0.1, 10, 40), rubber());
  const rimMat = paint(slick ? '#D7A63A' : '#9AA3B2', { metalness: 0.8, roughness: 0.3, clearcoat: 0.2 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.03, 24), rimMat);
  rim.rotation.z = Math.PI / 2;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, width + 0.08, 12), metal('#C9CED8'));
  hub.rotation.z = Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.6, 0.012, 6, 40), glowMat(cfg.glow, 1.2));
  ring.rotation.y = Math.PI / 2;
  const sides = [width / 2, -width / 2];
  g.add(tire, rim, hub);
  for (const sx of sides) {
    const s1 = sidewall.clone();
    s1.rotation.y = Math.PI / 2;
    s1.position.x = sx;
    g.add(s1);
    const r1 = ring.clone();
    r1.position.x = sx * 1.02;
    g.add(r1);
  }
  return g;
}

/** Chiffre à 7 segments (pas de <canvas> sur mobile) : plaques de numéro lisibles sans texture. */
const SEGMENTS: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg' };
function digits(n: number, color: string, height: number) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color });
  const t = height * 0.16;
  const w = height * 0.55;
  const str = String(Math.max(0, Math.min(99, Math.floor(n))));
  str.split('').forEach((ch, i) => {
    const d = new THREE.Group();
    const seg: Record<string, [number, number, number, number]> = {
      a: [0, height / 2 - t / 2, w, t], b: [w / 2 - t / 2, height / 4, t, height / 2 - t], c: [w / 2 - t / 2, -height / 4, t, height / 2 - t],
      d: [0, -height / 2 + t / 2, w, t], e: [-w / 2 + t / 2, -height / 4, t, height / 2 - t], f: [-w / 2 + t / 2, height / 4, t, height / 2 - t], g: [0, 0, w, t],
    };
    for (const k of SEGMENTS[ch]) d.add(mesh(new THREE.PlaneGeometry(seg[k][2], seg[k][3]), m, seg[k][0], seg[k][1], 0));
    d.position.x = (i - (str.length - 1) / 2) * (w + t * 1.6);
    g.add(d);
  });
  return g;
}

/** Forme galbée (carénage, pontons) : surface paramétrée, section en arche, vue de dessus définie par `halfWidth(v)`. */
function shellSurface(length: number, halfWidth: (v: number) => number, height: (v: number) => number, m: THREE.Material, flat = 0.25) {
  const nu = 24;
  const nv = 28;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nv; j++) {
    const vv = j / nv;
    for (let i = 0; i <= nu; i++) {
      const a = (i / nu) * Math.PI; // 0..π : bord gauche → bord droit en passant par le dessus
      const x = -Math.cos(a) * halfWidth(vv);
      const y = Math.pow(Math.sin(a), 0.7 + flat) * height(vv);
      pos.push(x, y, vv * length);
    }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i;
    idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const me = new THREE.Mesh(geo, m);
  (m as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
  return me;
}

/** Kart de compétition : châssis tubulaire, carénage avant galbé, pontons, moteur, siège, volant, slicks. Roues au sol (y = 0). */
function kart(cfg: AvatarConfig) {
  const g = new THREE.Group();
  const body = paint(cfg.kartBody, { clearcoat: 1, clearcoatRoughness: 0.12, roughness: 0.22 });
  const white = paint('#F2F4F8', { clearcoat: 0.8, roughness: 0.25 });
  const trim = paint(cfg.kartAccent, { clearcoat: 0.5, roughness: 0.35 });
  const frame = paint(cfg.kartAccent, { metalness: 0.35, roughness: 0.3, clearcoat: 0.6 });
  const black = paint('#0F1115', { roughness: 0.5, clearcoat: 0.3 });
  const steel = metal('#C2C8D2', 0.22);
  const alu = metal('#8E96A3', 0.4);
  const y = 0.3;
  // --- Châssis tubulaire (symétrique).
  const tube = (a: THREE.Vector3, b: THREE.Vector3, r = 0.042) => g.add(rod(a, b, r, frame));
  for (const s of [-1, 1]) {
    tube(v(s * 0.8, y, -1.55), v(s * 0.8, y, 1.35));
    tube(v(s * 0.8, y, 1.35), v(s * 0.4, y + 0.04, 2.2));
    tube(v(s * 0.8, y + 0.28, -1.0), v(s * 0.8, y + 0.28, 0.5), 0.032);
    tube(v(s * 0.8, y, -1.0), v(s * 0.8, y + 0.28, -1.0), 0.03);
    tube(v(s * 0.8, y, 0.5), v(s * 0.8, y + 0.28, 0.5), 0.03);
    tube(v(s * 0.55, y, 1.0), v(s * 0.3, y + 0.62, 0.78));
  }
  tube(v(-0.4, y + 0.04, 2.2), v(0.4, y + 0.04, 2.2));
  for (const z of [-1.55, -0.5, 0.2, 1.35]) tube(v(-0.8, y, z), v(0.8, y, z));
  g.add(box(1.5, 0.04, 2.7, black, 0, y + 0.04, -0.1)); // plancher
  // --- Siège coque, dossier incliné, ailes latérales.
  const seatMat = paint('#2C313C', { roughness: 0.5, clearcoat: 0.3 });
  g.add(box(0.9, 0.08, 0.85, seatMat, 0, y + 0.18, -0.62));
  const back = box(0.95, 0.95, 0.09, seatMat, 0, y + 0.7, -1.1);
  back.rotation.x = -0.3;
  g.add(back);
  for (const s of [-1, 1]) {
    const wing = box(0.09, 0.5, 0.75, seatMat, s * 0.5, y + 0.48, -0.75);
    wing.rotation.z = s * -0.1;
    g.add(wing);
  }
  g.add(box(0.1, 0.55, 0.06, black, 0, y + 0.35, -1.35)); // fixation du dossier
  // --- Moteur (côté droit) : cylindre à ailettes, pot, boîte d'embrayage, radiateur.
  const cyl = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.38, 20), alu, 0.62, y + 0.45, -1.1);
  cyl.rotation.z = 0.25;
  g.add(cyl);
  for (let i = 0; i < 6; i++) {
    const fin = mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.02, 20), alu, 0.62 + i * 0.012, y + 0.3 + i * 0.065, -1.1);
    fin.rotation.z = 0.25;
    g.add(fin);
  }
  g.add(box(0.34, 0.3, 0.42, metal('#59606C', 0.5), 0.62, y + 0.2, -1.1), box(0.2, 0.22, 0.3, black, 0.5, y + 0.3, -0.7));
  g.add(rod(v(0.62, y + 0.6, -1.05), v(0.3, y + 0.9, -1.55), 0.04, steel), rod(v(0.3, y + 0.9, -1.55), v(0.3, y + 0.55, -1.8), 0.075, steel)); // pot d'échappement
  g.add(box(0.5, 0.32, 0.05, black, -0.55, y + 0.5, -1.45)); // radiateur
  for (let i = 0; i < 5; i++) g.add(box(0.5, 0.012, 0.055, steel, -0.55, y + 0.4 + i * 0.06, -1.45));
  // --- Essieu arrière, disque de frein, couronne de chaîne.
  g.add(rod(v(-1.45, 0.5, -1.4), v(1.45, 0.5, -1.4), 0.05, steel));
  const disc = mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 28), steel, -0.35, 0.5, -1.4);
  disc.rotation.z = Math.PI / 2;
  g.add(disc);
  // --- Pare-chocs : avant (tubes noirs), arrière.
  const bf = [v(-1.1, y + 0.26, 1.7), v(-0.95, y + 0.26, 2.35), v(0.95, y + 0.26, 2.35), v(1.1, y + 0.26, 1.7)];
  for (let i = 0; i < 3; i++) g.add(rod(bf[i], bf[i + 1], 0.05, black));
  g.add(rod(v(-1.1, y + 0.26, 1.7), v(-1.12, y + 0.26, 0.8), 0.05, black), rod(v(1.1, y + 0.26, 1.7), v(1.12, y + 0.26, 0.8), 0.05, black));
  g.add(rod(v(-1.3, y + 0.28, -1.95), v(1.3, y + 0.28, -1.95), 0.06, black), rod(v(-1.3, y + 0.28, -1.95), v(-1.3, y + 0.28, -1.5), 0.05, black), rod(v(1.3, y + 0.28, -1.95), v(1.3, y + 0.28, -1.5), 0.05, black));
  // --- Carénage avant galbé : nez + ailes latérales relevées (comme un vrai kart).
  const nose = shellSurface(1.6, (t) => 0.62 + 0.28 * Math.sin(Math.min(1, t * 1.4) * Math.PI * 0.6) - 0.34 * t * t, (t) => 0.5 - 0.3 * t, body, 0.3);
  nose.position.set(0, y + 0.42, 1.0);
  nose.rotation.x = -0.05;
  g.add(nose);
  const bandMat = paint('#F2F4F8', { clearcoat: 1, roughness: 0.2 });
  const stripe = shellSurface(1.55, (t) => 0.1 + 0.02 * t, (t) => 0.505 - 0.3 * t, bandMat, 0.3);
  stripe.position.set(0, y + 0.425, 1.0);
  stripe.rotation.x = -0.05;
  g.add(stripe);
  const vent = box(0.34, 0.03, 0.4, black, 0, y + 0.9, 1.45);
  vent.rotation.x = -0.35;
  g.add(vent);
  for (const s of [-1, 1]) {
    const flare = box(0.07, 0.34, 0.85, body, s * 1.2, y + 0.4, 2.05);
    flare.rotation.set(0.1, s * -0.35, s * 0.18);
    g.add(flare, box(0.075, 0.05, 0.85, trim, s * 1.2, y + 0.58, 2.05));
  }
  g.children[g.children.length - 1].rotation.copy(g.children[g.children.length - 2].rotation);
  // --- Plaque numéro avant (disque jaune + chiffres).
  const plate = new THREE.Group();
  plate.add(mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.02, 32), paint('#FFD84A', { clearcoat: 0.3 }), 0, 0, 0));
  const dg = digits(cfg.number, '#15171C', 0.36);
  dg.rotation.x = -Math.PI / 2;
  dg.position.y = 0.013;
  plate.add(dg);
  plate.position.set(0, y + 0.88, 1.58);
  plate.rotation.x = -0.45;
  g.add(plate);
  // --- Pontons latéraux : galbés, bande blanche, plaque de numéro sur le flanc.
  for (const s of [-1, 1]) {
    const pod = shellSurface(1.9, (t) => 0.2 + 0.14 * Math.sin(t * Math.PI), (t) => 0.2 + 0.1 * Math.sin(t * Math.PI), body, 0.2);
    pod.position.set(s * 1.1, y + 0.1, -0.5);
    pod.scale.set(1.0, 1.15, 1);
    g.add(pod);
    g.add(box(0.03, 0.12, 1.2, white, s * 1.27, y + 0.3, 0.05), box(0.035, 0.03, 1.5, trim, s * 1.28, y + 0.2, 0.0));
    const sidePlate = new THREE.Group();
    sidePlate.add(mesh(new THREE.CircleGeometry(0.26, 28), paint('#FFD84A', { clearcoat: 0.3 }), 0, 0, 0));
    const dg2 = digits(cfg.number, '#15171C', 0.3);
    dg2.position.z = 0.005;
    sidePlate.add(dg2);
    sidePlate.position.set(s * 1.3, y + 0.35, -0.3);
    sidePlate.rotation.y = s * Math.PI / 2;
    g.add(sidePlate);
  }
  // --- Direction : colonne, volant à méplat, boutons.
  g.add(rod(v(0, y + 0.3, 1.05), v(0, y + 1.42, 0.3), 0.034, steel));
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.036, 10, 32), rubber());
  wheelRim.scale.set(1.2, 0.8, 1);
  wheelRim.position.set(0, y + 1.47, 0.24);
  wheelRim.rotation.x = Math.PI / 2 - 1.0;
  g.add(wheelRim);
  g.add(rod(v(-0.3, y + 1.44, 0.26), v(0.3, y + 1.44, 0.26), 0.028, black), box(0.12, 0.04, 0.1, trim, 0, y + 1.5, 0.18));
  g.add(box(0.2, 0.26, 0.04, black, -0.22, y + 0.22, 1.7), box(0.2, 0.26, 0.04, black, 0.22, y + 0.22, 1.7)); // pédales
  // --- Roues : slicks arrière larges, avant plus fines, jantes or.
  for (const s of [-1, 1]) {
    const rear = wheel(0.5, 0.68, cfg);
    rear.position.set(s * 1.5, 0.5, -1.4);
    const frontW = wheel(0.34, 0.34, cfg, false);
    frontW.position.set(s * 1.28, 0.34, 1.75);
    g.add(rear, frontW);
    g.add(rod(v(s * 0.8, y, 1.35), v(s * 1.2, 0.34, 1.75), 0.03, steel)); // bras de suspension
  }
  return g;
}

/** Plateau tournant sombre, liseré Volt fin. */
function stage(radius: number, color: string) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(radius, radius * 1.03, 0.26, 72), paint('#161920', { roughness: 0.5, clearcoat: 0.4 }), 0, -0.13, 0));
  g.add(mesh(new THREE.CylinderGeometry(radius * 0.97, radius * 0.97, 0.02, 72), paint('#1E232D', { roughness: 0.35, clearcoat: 0.6 }), 0, 0.005, 0));
  const edge = mesh(new THREE.TorusGeometry(radius, 0.03, 8, 96), glowMat(color, 1.6));
  edge.rotation.x = Math.PI / 2;
  g.add(edge);
  const inner = mesh(new THREE.TorusGeometry(radius * 0.8, 0.012, 6, 96), glowMat(color, 0.7));
  inner.rotation.x = Math.PI / 2;
  inner.position.y = 0.015;
  g.add(inner);
  return g;
}

function shadow(w: number, d: number, x = 0, z = 0) {
  const m = mesh(new THREE.CircleGeometry(1, 40), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.38 }), x, 0.02, z);
  m.rotation.x = -Math.PI / 2;
  m.scale.set(w, d, 1);
  return m;
}

/** Construit toute la scène du pilote (kart, pilote, socle) centrée en (0, 0, 0). */
export function buildPilot(cfg: AvatarConfig): THREE.Group {
  const root = new THREE.Group();
  const r = pilot(cfg);
  if (cfg.pose === 'track') {
    root.add(stage(3.6, cfg.glow), shadow(1.9, 2.9, 0, 0.2));
    root.add(kart(cfg));
    poseSeated(r);
    r.root.position.set(0, -0.8, -0.66);
    r.root.scale.setScalar(0.88);
    root.add(r.root);
  } else if (cfg.pose === 'paddock') {
    root.add(stage(3.3, cfg.glow), shadow(1.0, 0.7, 1.1, 0.5));
    const k = kart(cfg);
    k.scale.setScalar(0.78);
    k.position.set(-1.0, 0, -0.8);
    k.rotation.y = 0.65;
    root.add(k);
    poseStanding(r, 'paddock');
    r.root.position.set(1.15, 0, 0.55);
    r.root.rotation.y = -0.45;
    root.add(r.root);
  } else {
    root.add(stage(3.2, cfg.glow));
    const step = paint('#262B36', { roughness: 0.4, clearcoat: 0.6 });
    root.add(box(1.5, 1.1, 1.5, step, 0, 0.55, 0), box(1.5, 0.04, 1.5, glowMat(cfg.glow, 1.3), 0, 1.11, 0));
    root.add(box(1.4, 0.75, 1.4, paint('#202530', { roughness: 0.4 }), -1.5, 0.375, 0), box(1.4, 0.03, 1.4, glowMat('#8A95A5', 0.7), -1.5, 0.76, 0));
    root.add(box(1.4, 0.5, 1.4, paint('#1B1F28', { roughness: 0.4 }), 1.5, 0.25, 0), box(1.4, 0.03, 1.4, glowMat('#FF6B1A', 0.7), 1.5, 0.51, 0));
    poseStanding(r, 'podium');
    r.root.position.set(0, 1.13, 0);
    root.add(r.root);
  }
  return root;
}

export const framing: Record<AvatarConfig['pose'], { target: [number, number, number]; distance: number }> = {
  track: { target: [0, 1.2, 0.1], distance: 12.5 },
  paddock: { target: [0.3, 1.7, 0.2], distance: 13 },
  podium: { target: [0, 2.6, 0], distance: 12.5 },
};
export { kart as buildKart, pilot as buildRig };
