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
/** Pneu rebondi façon kart d'arcade (profil tourné), jante sombre à 5 branches, liseré de couleur sur le flanc. */
function wheel(radius: number, width: number, cfg: AvatarConfig, _slick = true) {
  const g = new THREE.Group();
  const hw = width / 2;
  const prof: THREE.Vector2[] = [];
  const bevel = Math.min(hw * 0.7, radius * 0.25);
  prof.push(new THREE.Vector2(radius * 0.55, -hw));
  prof.push(new THREE.Vector2(radius - bevel * 1.1, -hw));
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    prof.push(new THREE.Vector2(radius - bevel + Math.sin(a) * bevel, -hw + bevel - Math.cos(a) * bevel));
  }
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    prof.push(new THREE.Vector2(radius - bevel + Math.cos(a) * bevel, hw - bevel + Math.sin(a) * bevel));
  }
  prof.push(new THREE.Vector2(radius - bevel * 1.1, hw));
  prof.push(new THREE.Vector2(radius * 0.55, hw));
  const tire = new THREE.Mesh(new THREE.LatheGeometry(prof, 48), rubber());
  tire.rotation.z = Math.PI / 2;
  g.add(tire);
  // Bande de roulement : rainures.
  for (const k of [-0.5, 0, 0.5]) {
    const groove = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.005, 0.012, 6, 48), mesh(new THREE.BufferGeometry(), black0()).material);
    groove.rotation.y = Math.PI / 2;
    groove.position.x = k * hw * 0.9;
    g.add(groove);
  }
  const rimMat = paint('#20242D', { metalness: 0.6, roughness: 0.3, clearcoat: 0.6 });
  const accent = paint(cfg.kartAccent, { clearcoat: 0.7, roughness: 0.3 });
  for (const sx of [-1, 1]) {
    const face = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, 0.03, 32), rimMat);
    face.rotation.z = Math.PI / 2;
    face.position.x = sx * (hw + 0.005);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.56, 0.028, 8, 40), accent);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = sx * (hw + 0.012);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, 0.06, 16), metal('#D5DAE3', 0.25));
    hub.rotation.z = Math.PI / 2;
    hub.position.x = sx * (hw + 0.03);
    g.add(face, lip, hub);
    for (let i = 0; i < 5; i++) {
      const sp = box(0.025, radius * 0.4, radius * 0.1, metal('#B3BAC6', 0.3), sx * (hw + 0.025), 0, 0);
      const holder = new THREE.Group();
      holder.add(sp);
      sp.position.set(sx * (hw + 0.025), radius * 0.28, 0);
      holder.rotation.x = (i / 5) * Math.PI * 2;
      g.add(holder);
    }
    const sidewall = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.78, 0.016, 6, 48), accent);
    sidewall.rotation.y = Math.PI / 2;
    sidewall.position.x = sx * (hw - 0.012);
    g.add(sidewall);
  }
  return g;
}
const black0 = () => new THREE.MeshStandardMaterial({ color: '#07080A', roughness: 1 });

/** Ressort hélicoïdal visible (suspension), avec amortisseur chromé au centre. */
class HelixCurve extends THREE.Curve<THREE.Vector3> {
  constructor(private r: number, private h: number, private turns: number) {
    super();
  }
  getPoint(t: number, target = new THREE.Vector3()) {
    const a = t * this.turns * Math.PI * 2;
    return target.set(Math.cos(a) * this.r, t * this.h, Math.sin(a) * this.r);
  }
}
function spring(h: number, color: string) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new HelixCurve(0.11, h, 6), 140, 0.028, 8), paint(color, { clearcoat: 0.6, roughness: 0.35 })));
  g.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, h * 1.05, 10), metal('#D0D5DE', 0.2), 0, h / 2, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 16), metal('#4B515D', 0.4), 0, 0, 0), mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 16), metal('#4B515D', 0.4), 0, h, 0));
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

/** Kart d'arcade (carrosserie galbée, gros pneus, ressorts apparents, arceau). Roues au sol (y = 0), nez vers +z. */
function kart(cfg: AvatarConfig) {
  const g = new THREE.Group();
  const body = paint(cfg.kartBody, { clearcoat: 1, clearcoatRoughness: 0.1, roughness: 0.2 });
  const white = paint('#F4F6FA', { clearcoat: 1, roughness: 0.2 });
  const accent = paint(cfg.kartAccent, { clearcoat: 0.8, roughness: 0.25 });
  const dark = paint('#14171D', { roughness: 0.45, clearcoat: 0.4 });
  const steel = metal('#C9CEDA', 0.2);
  const springColor = cfg.glow;
  // --- Soubassement et pare-chocs avant.
  g.add(mesh(new THREE.BoxGeometry(1.9, 0.14, 3.3), dark, 0, 0.42, 0.1));
  const bumper = ball(1.0, body, 0, 0.5, 2.35, 1.0, 0.36, 0.42);
  g.add(bumper);
  for (const s of [-1, 0, 1]) g.add(box(0.28, 0.07, 0.05, dark, s * 0.36, 0.5, 2.74)); // prises d'air
  for (const s of [-1, 1]) {
    const lamp = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.04, 20), glowMat('#FFF3C4', 1.6), s * 0.62, 0.62, 2.7);
    lamp.rotation.x = Math.PI / 2;
    g.add(lamp);
  }
  // --- Capot galbé + double bande de course.
  const hood = shellSurface(1.9, (t) => 0.82 - 0.3 * t * t, (t) => 0.58 - 0.26 * t, body, 0.3);
  hood.position.set(0, 0.48, 0.65);
  g.add(hood);
  for (const s of [-1, 1]) {
    const band = shellSurface(1.86, (t) => 0.07, (t) => 0.585 - 0.26 * t, white, 0.3);
    band.position.set(s * 0.17, 0.485, 0.65);
    g.add(band);
  }
  const cap = new THREE.Group();
  cap.add(mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.025, 32), paint('#FFD84A', { clearcoat: 0.4 }), 0, 0, 0));
  const dg = digits(cfg.number, '#15171C', 0.3);
  dg.rotation.x = -Math.PI / 2;
  dg.position.y = 0.014;
  cap.add(dg);
  cap.position.set(0, 1.0, 1.62);
  cap.rotation.x = -0.42;
  g.add(cap);
  // --- Pontons bombés entre les roues + liseré.
  for (const s of [-1, 1]) {
    const pod = shellSurface(2.0, (t) => 0.3 + 0.12 * Math.sin(t * Math.PI), (t) => 0.38 + 0.14 * Math.sin(t * Math.PI), body, 0.2);
    pod.position.set(s * 1.0, 0.45, -0.85);
    g.add(pod);
    g.add(box(0.04, 0.07, 1.5, accent, s * 1.3, 0.62, -0.1), box(0.04, 0.05, 1.0, white, s * 1.31, 0.8, -0.1));
    const sp = new THREE.Group();
    sp.add(mesh(new THREE.CircleGeometry(0.22, 28), paint('#FFD84A', { clearcoat: 0.3 })));
    const d2 = digits(cfg.number, '#15171C', 0.26);
    d2.position.z = 0.004;
    sp.add(d2);
    sp.position.set(s * 1.33, 0.78, -0.55);
    sp.rotation.y = s * Math.PI / 2;
    g.add(sp);
  }
  // --- Pont arrière : capot moteur, feux, double échappement.
  const deck = shellSurface(1.3, (t) => 0.78 - 0.08 * t, (t) => 0.46 - 0.12 * t, body, 0.3);
  deck.position.set(0, 0.5, -1.95);
  g.add(deck);
  g.add(box(1.3, 0.06, 0.06, glowMat('#FF2A3D', 1.8), 0, 0.72, -2.04));
  for (const s of [-1, 1]) {
    const ex = mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.45, 18), steel, s * 0.38, 0.5, -2.18);
    ex.rotation.x = Math.PI / 2;
    g.add(ex, mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 18), dark, s * 0.38, 0.5, -2.4));
  }
  // --- Siège baquet noir à liseré, dossier galbé.
  g.add(box(0.95, 0.14, 0.9, dark, 0, 0.62, -0.7));
  const seatBack = ball(0.55, dark, 0, 1.1, -1.08, 0.95, 1.0, 0.28);
  seatBack.rotation.x = -0.18;
  g.add(seatBack);
  for (const s of [-1, 1]) {
    const bolster = ball(0.3, dark, s * 0.5, 0.82, -0.82, 0.3, 0.8, 1.5);
    g.add(bolster);
    g.add(box(0.03, 0.4, 0.04, accent, s * 0.54, 1.02, -1.0));
  }
  // --- Arceau de sécurité : arche tubulaire derrière le pilote + deux jambes de force.
  const cagePath = new THREE.CatmullRomCurve3(
    [v(-0.72, 0.5, -1.0), v(-0.72, 1.25, -1.15), v(-0.6, 1.72, -1.2), v(0, 1.82, -1.2), v(0.6, 1.72, -1.2), v(0.72, 1.25, -1.15), v(0.72, 0.5, -1.0)],
    false, 'catmullrom', 0.5,
  );
  g.add(new THREE.Mesh(new THREE.TubeGeometry(cagePath, 64, 0.065, 10), accent));
  for (const s of [-1, 1]) g.add(rod(v(s * 0.72, 1.35, -1.15), v(s * 0.68, 0.85, -2.0), 0.045, accent));
  g.add(rod(v(-0.66, 1.62, -1.2), v(0.66, 1.62, -1.2), 0.04, accent));
  // --- Direction : colonne et volant d'arcade.
  g.add(rod(v(0, 0.6, 1.05), v(0, 1.4, 0.32), 0.04, steel));
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 12, 36), paint('#14171D', { roughness: 0.5 }));
  wheelRim.position.set(0, 1.46, 0.27);
  wheelRim.rotation.x = Math.PI / 2 - 0.95;
  g.add(wheelRim);
  const hubW = mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 18), accent, 0, 1.46, 0.27);
  hubW.rotation.x = Math.PI / 2 - 0.95;
  g.add(hubW);
  g.add(rod(v(-0.28, 1.46, 0.28), v(0.28, 1.46, 0.28), 0.03, dark));
  // --- Suspensions : bras + ressorts apparents.
  for (const s of [-1, 1]) {
    const rear = wheel(0.62, 0.78, cfg);
    rear.position.set(s * 1.32, 0.62, -1.2);
    const front = wheel(0.5, 0.56, cfg);
    front.position.set(s * 1.18, 0.5, 1.6);
    g.add(rear, front);
    g.add(rod(v(s * 0.9, 0.5, -1.2), v(s * 1.32, 0.62, -1.2), 0.07, steel), rod(v(s * 0.8, 0.5, 1.6), v(s * 1.18, 0.5, 1.6), 0.06, steel));
    const sr = spring(0.62, springColor);
    sr.position.set(s * 0.98, 0.9, -1.25);
    sr.rotation.z = s * -0.12;
    g.add(sr);
    const sf = spring(0.5, springColor);
    sf.position.set(s * 0.96, 0.62, 1.62);
    sf.rotation.z = s * -0.12;
    g.add(sf);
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
