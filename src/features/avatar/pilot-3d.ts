import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { type AvatarConfig, type KartSlot, visorColors } from './config';
import { decalTexture, hoodScoop, isKartNose, nassauPanel, noseHalf, noseShell, noseTexture, onNose, onPanel, projectUV } from './kart-bodywork';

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
/** Boîte aux arêtes arrondies (carrosserie, siège, pontons). */
const rbox = (w: number, h: number, d: number, r: number, m: THREE.Material, x = 0, y = 0, z = 0) =>
  mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)), m, x, y, z);
/** Tube suivant une courbe (arceau, arceaux avant). */
const tubeAlong = (pts: THREE.Vector3[], r: number, m: THREE.Material, tension = 0.5) =>
  new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', tension), 96, r, 12), m);
/** Oriente un objet (axe +Y) d'un point à un autre. */
function between<T extends THREE.Object3D>(o: T, a: THREE.Vector3, b: THREE.Vector3): T {
  o.position.copy(a);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(b, a).normalize());
  return o;
}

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
  const boot = paint(cfg.bootColor, { clearcoat: 0.3, roughness: 0.5 });
  const glove = paint(cfg.gloveColor, { clearcoat: 0.2, roughness: 0.6 });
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
  // Protège-côtes : coque sur le buste, lattes devant.
  const shellMat = paint(cfg.ribColor, { clearcoat: 0.3, roughness: 0.55 });
  const slat = paint(cfg.ribAccent, { clearcoat: 0.3, roughness: 0.5 });
  const vest = mesh(new THREE.CapsuleGeometry(0.32, 0.22, 8, 24), shellMat, 0, 0.48, 0);
  vest.scale.set(1.2, 1, 0.74);
  spine.add(vest);
  for (const s of [-1, 1]) for (const y of [0.34, 0.46, 0.58]) spine.add(box(0.17, 0.03, 0.02, slat, s * 0.16, y, 0.238));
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
  // Genoux relevés de part et d'autre de la colonne de direction, pieds sur les pédales (au-dessus du plancher).
  r.hip.forEach((h, i) => { h.rotation.x = -1.75; h.rotation.z = (i === 0 ? -1 : 1) * 0.08; });
  r.knee.forEach((k) => {
    k.rotation.x = 0.72;
    const foot = k.children[k.children.length - 1];
    foot.rotation.x = 0.7; // semelle face aux pédales
  });
  r.spine.rotation.x = -0.3;
  r.shoulder.forEach((s, i) => { s.rotation.x = -0.9; s.rotation.z = (i === 0 ? 1 : -1) * 0.12; });
  r.elbow.forEach((e) => { e.rotation.x = -0.55; });
  r.neck.rotation.x = 0.28;
  r.neck.scale.setScalar(1.22); // tête un peu plus grande, comme le kart d'arcade
}

// ---------------------------------------------------------------- Kart
/** Pneu ballon : flancs bombés, épaules très arrondies, sculptures en V sur toute la bande de roulement. */
function tire(radius: number, width: number, style: AvatarConfig['tires'], glow: string) {
  const hw = width / 2;
  const sh = Math.min(hw * 0.85, radius * 0.42);
  const inner = radius * 0.52;
  const prof: THREE.Vector2[] = [];
  const side = (from: number, to: number, y: number, dir: number) => {
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      prof.push(new THREE.Vector2(from + (to - from) * t, y + dir * Math.sin(Math.PI * t) * 0.035));
    }
  };
  side(inner, radius - sh, -hw, -1);
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    prof.push(new THREE.Vector2(radius - sh + Math.sin(a) * sh, -hw + sh - Math.cos(a) * sh));
  }
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    prof.push(new THREE.Vector2(radius - sh + Math.cos(a) * sh, hw - sh + Math.sin(a) * sh));
  }
  const back: THREE.Vector2[] = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    back.push(new THREE.Vector2(radius - sh + (inner - (radius - sh)) * t, hw + Math.sin(Math.PI * t) * 0.035));
  }
  prof.push(...back.slice(1));
  const geo = new THREE.LatheGeometry(prof, 56);
  geo.rotateZ(Math.PI / 2);
  // Sculptures en V : rainures qui épousent la bande de roulement et les épaules (fusionnées : léger pour le mobile).
  const blocks: THREE.BufferGeometry[] = [];
  const n = 32;
  const k = 6;
  const tanA = Math.tan(0.6);
  const rAt = (u: number) => (u <= hw - sh ? radius : radius - sh + Math.sqrt(Math.max(0, sh * sh - (u - (hw - sh)) ** 2)));
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    for (const s of [-1, 1]) {
      const P = (u: number) => {
        const r = rAt(u) - 0.003;
        const ang = a0 + (u * tanA) / radius;
        return new THREE.Vector3(s * u, r * Math.cos(ang), r * Math.sin(ang));
      };
      for (let j = 0; j < k; j++) {
        const u0 = (j / k) * hw * 0.93;
        const u1 = ((j + 1) / k) * hw * 0.93;
        const p0 = P(u0);
        const p1 = P(u1);
        const mid = p0.clone().add(p1).multiplyScalar(0.5);
        const xAxis = p1.clone().sub(p0);
        const len = xAxis.length();
        xAxis.normalize();
        const radial = new THREE.Vector3(0, mid.y, mid.z).normalize();
        const zAxis = new THREE.Vector3().crossVectors(xAxis, radial).normalize();
        const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis);
        const b = new THREE.BoxGeometry(len * 1.08, 0.018, 0.05);
        b.applyMatrix4(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis).setPosition(mid));
        blocks.push(b);
      }
    }
  }
  const tread = mergeGeometries(blocks);
  const g = new THREE.Group();
  // Gomme légèrement grise, rainures plus sombres : le V se lit comme sur un vrai pneu.
  const gum = new THREE.MeshStandardMaterial({ color: '#25262B', roughness: 0.88 });
  const groove = new THREE.MeshStandardMaterial({ color: '#08090B', roughness: 1 });
  g.add(new THREE.Mesh(geo, gum));
  if (style === 'slick') tread.dispose();
  else g.add(new THREE.Mesh(tread, groove));
  if (style === 'whitewall' || style === 'glow') {
    const band = style === 'whitewall' ? paint('#F4F6FA', { roughness: 0.5 }) : glowMat(glow, 1.8);
    for (const sx of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.7, style === 'whitewall' ? 0.05 : 0.026, 10, 56), band);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = sx * (hw + 0.03);
      g.add(ring);
    }
  }
  return g;
}

/** Roue complète : pneu ballon + jante creuse (couleur au choix), moyeu sombre, écrous. */
function wheel(radius: number, width: number, cfg: AvatarConfig) {
  const rimColor = cfg.kartRim;
  const g = tire(radius, width, cfg.tires, cfg.glow);
  const hw = width / 2;
  const rim = paint(rimColor, { clearcoat: 1, roughness: 0.22, metalness: 0.25 });
  const hubMat = paint('#16181D', { roughness: 0.4, clearcoat: 0.5 });
  const dish = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.53, radius * 0.53, width * 0.9, 36), rim);
  dish.rotation.z = Math.PI / 2;
  g.add(dish);
  const shade = new THREE.Color(rimColor).multiplyScalar(0.55);
  for (const sx of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.52, 0.04, 12, 44), rim);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = sx * hw * 0.9;
    // Fond de jante creux (plus sombre) : effet « deep dish ».
    const well = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.47, radius * 0.47, 0.02, 36), paint('#000000', { color: shade, roughness: 0.45, clearcoat: 0.4 }));
    well.rotation.z = Math.PI / 2;
    well.position.x = sx * hw * 0.92;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.2, radius * 0.24, 0.12, 24), hubMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.x = sx * hw * 0.92;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.08, radius * 0.08, 0.04, 16), rim);
    cap.rotation.z = Math.PI / 2;
    cap.position.x = sx * (hw * 0.92 + 0.07);
    g.add(lip, well, hub, cap);
    if (cfg.rims === 'star' || cfg.rims === 'turbine') {
      const n = cfg.rims === 'star' ? 5 : 11;
      const spoke = metal('#E3E7EE', 0.2);
      for (let i = 0; i < n; i++) {
        const arm = new THREE.Group();
        const bar = box(0.035, radius * 0.34, cfg.rims === 'star' ? 0.09 : 0.045, spoke, 0, radius * 0.31, 0);
        if (cfg.rims === 'turbine') bar.rotation.y = 0.6;
        arm.add(bar);
        arm.rotation.x = (i / n) * Math.PI * 2;
        arm.position.x = sx * (hw * 0.92 + 0.04);
        g.add(arm);
      }
    } else if (cfg.rims === 'neon') {
      for (const k of [0.45, 0.28]) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * k, 0.022, 8, 48), glowMat(cfg.glow, 2));
        ring.rotation.y = Math.PI / 2;
        ring.position.x = sx * (hw * 0.92 + 0.05);
        g.add(ring);
      }
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6), metal('#8C939E', 0.3));
      nut.rotation.z = Math.PI / 2;
      nut.position.set(sx * (hw * 0.92 + 0.06), Math.cos(a) * radius * 0.14, Math.sin(a) * radius * 0.14);
      g.add(nut);
    }
  }
  return g;
}

/** Ressort hélicoïdal épais (suspension apparente), amortisseur chromé au centre, coupelles sombres. */
class HelixCurve extends THREE.Curve<THREE.Vector3> {
  constructor(private r: number, private h: number, private turns: number) {
    super();
  }
  getPoint(t: number, target = new THREE.Vector3()) {
    const a = t * this.turns * Math.PI * 2;
    return target.set(Math.cos(a) * this.r, t * this.h, Math.sin(a) * this.r);
  }
}
function spring(h: number, color: string, r = 0.13) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new HelixCurve(r, h * 0.84, 6.5), 180, r * 0.27, 8), paint(color, { clearcoat: 0.8, roughness: 0.28, metalness: 0.2 })));
  g.children[0].position.y = h * 0.08;
  g.add(mesh(new THREE.CylinderGeometry(r * 0.32, r * 0.32, h, 12), metal('#D6DBE4', 0.15), 0, h / 2, 0));
  const capMat = metal('#3B414C', 0.35);
  g.add(mesh(new THREE.CylinderGeometry(r * 1.25, r * 1.25, h * 0.07, 18), capMat, 0, h * 0.04, 0), mesh(new THREE.CylinderGeometry(r * 1.25, r * 1.25, h * 0.07, 18), capMat, 0, h * 0.96, 0));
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

/** Échappement, à l'arrière du kart. */
function exhaust(style: AvatarConfig['exhaust'], steel: THREE.Material) {
  const g = new THREE.Group();
  const soot = new THREE.MeshStandardMaterial({ color: '#08090B', roughness: 1 });
  /** Tube d'un point à un autre, terminé par une bouche sombre. */
  const pipe = (from: THREE.Vector3, to: THREE.Vector3, r: number, m: THREE.Material) => {
    const dir = to.clone().sub(from).normalize();
    g.add(rod(from, to, r, m), rod(to.clone().addScaledVector(dir, -0.02), to.clone().addScaledVector(dir, 0.005), r * 0.7, soot));
  };
  if (style === 'origin') {
    pipe(v(-0.35, 0.5, -1.85), v(-0.35, 0.45, -2.15), 0.08, steel);
  } else if (style === 'twin') {
    for (const x of [-0.55, -0.25]) pipe(v(x, 0.55, -1.7), v(x, 0.62, -2.38), 0.11, steel);
  } else if (style === 'stacks') {
    const chrome = metal('#EEF1F6', 0.08);
    for (const x of [-0.55, -0.25]) {
      g.add(rod(v(x, 0.5, -1.6), v(x, 0.6, -1.95), 0.09, chrome));
      pipe(v(x, 0.6, -1.95), v(x * 1.25, 1.75, -2.2), 0.09, chrome);
    }
  } else {
    for (const x of [-0.55, -0.2]) {
      pipe(v(x, 0.6, -1.7), v(x, 0.68, -2.35), 0.12, steel);
      for (const [r, len, color] of [[0.11, 0.55, '#FF5A1F'], [0.065, 0.34, '#FFD23F']] as const) {
        const flame = mesh(new THREE.ConeGeometry(r, len, 16), glowMat(color, 2.2), x, 0.69, -2.37 - len / 2);
        flame.rotation.x = -Math.PI / 2;
        g.add(flame);
      }
    }
  }
  return g;
}

/** Aileron arrière. */
function spoiler(style: 'sport' | 'gt', body: THREE.Material, trim: THREE.Material, dark: THREE.Material) {
  const g = new THREE.Group();
  const gt = style === 'gt';
  const y = gt ? 1.75 : 1.2;
  const w = gt ? 2.5 : 1.9;
  for (const s of [-1, 1]) {
    g.add(rod(v(s * 0.6, 0.45, -2.1), v(s * 0.7, y, -2.3), 0.045, dark));
    g.add(rbox(0.06, gt ? 0.42 : 0.2, 0.55, 0.02, trim, (s * w) / 2, y + (gt ? 0.08 : 0.04), -2.33));
  }
  const blade = rbox(w, 0.07, 0.45, 0.03, body, 0, y, -2.33);
  blade.rotation.x = 0.16;
  g.add(blade);
  if (gt) g.add(rbox(w, 0.05, 0.2, 0.02, trim, 0, y + 0.22, -2.45));
  return g;
}

/**
 * Kart d'arcade : bloc avant à trois prises d'air, capot en T (col étroit, tableau de bord large), ressorts avant
 * apparents, pontons, baquet noir, arceau, moteur, pneus ballons. Nez vers +z, roues au sol (y = 0).
 */
function kart(cfg: AvatarConfig) {
  const g = new THREE.Group();
  const body = paint(cfg.kartBody, { clearcoat: 1, clearcoatRoughness: 0.08, roughness: 0.24, metalness: 0.1 });
  const cowlMat = paint(cfg.kartCowl, { clearcoat: 1, clearcoatRoughness: 0.08, roughness: 0.24, metalness: 0.1 });
  const trim = paint(cfg.kartAccent, { clearcoat: 1, roughness: 0.22 });
  const dark = paint('#121419', { roughness: 0.42, clearcoat: 0.5 });
  const leather =
    cfg.seat === 'carbon'
      ? paint('#2A2E37', { roughness: 0.25, metalness: 0.55, clearcoat: 1 })
      : new THREE.MeshStandardMaterial({ color: cfg.seat === 'red' ? '#B3121C' : cfg.seat === 'white' ? '#E8EAEF' : '#1C1E24', roughness: 0.62 });
  const lamp = cfg.lights === 'white' || cfg.lights === 'rally' ? '#EAF4FF' : cfg.lights === 'blue' ? '#2F8BFF' : '#FFB020';
  const steel = metal('#C9CEDA', 0.18);
  const grille = metal('#5B626E', 0.4);
  // Finition du châssis : plancher, arceau, arceaux avant et pare-chocs arrière.
  const finish =
    cfg.chassis === 'chrome' ? metal('#E8ECF3', 0.08) : cfg.chassis === 'gold' ? metal('#E8B422', 0.18) : cfg.chassis === 'black' ? new THREE.MeshStandardMaterial({ color: '#0B0C0F', roughness: 0.8 }) : null;
  const frame = finish ?? trim;
  const floor = finish ?? dark;

  // Chaque partie est étiquetée avec les catégories de l'atelier qu'elle montre (voir `buildPart`).
  let tagged = 0;
  const tag = (...slots: KartPiece[]) => {
    for (; tagged < g.children.length; tagged++) g.children[tagged].userData.slots = slots;
  };

  // --- Plancher.
  g.add(rbox(1.75, 0.1, 3.7, 0.04, floor, 0, 0.3, 0.0));

  tag('chassis', 'neon');

  // --- Bloc avant : spoiler de compétition, ou pare-chocs d'origine à trois prises d'air ; lame noire et feux.
  const shape = isKartNose(cfg.nose) ? cfg.nose : null;
  if (shape) {
    const fairing = paint('#FFFFFF', { clearcoat: 1, clearcoatRoughness: 0.08, roughness: 0.24, metalness: 0.1, side: THREE.DoubleSide });
    fairing.map = noseTexture(shape, cfg.kartBody, cfg.kartAccent, cfg.decal === 'none' ? null : cfg.decal);
    g.add(new THREE.Mesh(noseShell(shape), fairing));
    if (shape === 'vintage') {
      // Pare-chocs tubulaire apparent, comme sur les karts d'autrefois : un arceau qui contourne le museau.
      const bar = [v(-1.45, 0.34, 2.08), v(-1.3, 0.34, 2.5), v(-0.7, 0.34, 2.82), v(0, 0.34, 2.96), v(0.7, 0.34, 2.82), v(1.3, 0.34, 2.5), v(1.45, 0.34, 2.08)];
      g.add(tubeAlong(bar, 0.055, steel));
      for (const s of [-1, 1]) g.add(rod(v(s * 1.45, 0.34, 2.08), v(s * 0.45, 0.3, 1.8), 0.05, steel), rod(v(s * 0.75, 0.34, 2.8), v(s * 0.45, 0.3, 1.8), 0.04, steel));
    }
    // Supports tubulaires du spoiler et, en KZ, dérives aux extrémités.
    for (const s of [-1, 1]) {
      g.add(rod(v(s * 0.34, 0.3, 1.7), v(s * 0.42, 0.32, 2.2), 0.04, steel));
      if (shape === 'kz') {
        g.add(rbox(0.05, 0.3, 0.5, 0.02, dark, s * (noseHalf.kz + 0.02), 0.38, 2.34), box(0.055, 0.05, 0.34, trim, s * (noseHalf.kz + 0.02), 0.54, 2.32));
      }
    }
  } else {
    g.add(rbox(1.82, 0.5, 0.72, 0.15, body, 0, 0.5, 1.98));
  }
  for (const [x, w] of shape ? [] : ([[-0.57, 0.5], [0, 0.36], [0.57, 0.5]] as const)) {
    g.add(rbox(w, 0.28, 0.12, 0.08, dark, x, 0.47, 2.3));
    for (const dy of [-0.06, 0.0, 0.06]) g.add(box(w - 0.14, 0.02, 0.02, grille, x, 0.47 + dy, 2.355));
  }
  for (const s of shape ? [] : [-1, 1]) {
    // Pastille décorative (chevron blanc) sur le dessus du pare-chocs.
    const chev = new THREE.Group();
    for (const k of [-1, 1]) {
      const bar = box(0.2, 0.012, 0.05, trim, k * 0.07, 0, 0);
      bar.rotation.y = k * 0.6;
      chev.add(bar);
    }
    chev.position.set(s * 0.56, 0.755, 2.06);
    g.add(chev);
  }
  if (!shape) {
    g.add(rbox(1.78, 0.05, 0.66, 0.02, dark, 0, 0.22, 2.06));
    for (const x of [-0.7, -0.28, 0.28, 0.7]) g.add(box(0.1, 0.025, 0.02, glowMat(lamp, cfg.lights === 'origin' ? 1.6 : 2.2), x, 0.225, 2.395));
  }
  tag('nose', 'color', 'lights');
  // Optiques : sur le pare-chocs d'origine, ou fixées au spoiler (un kart de course n'en a que si on en ajoute).
  if (cfg.lights !== 'origin') {
    for (const s of [-1, 1]) {
      const p = shape ? onNose(shape, s * Math.min(0.78, noseHalf[shape] * 0.7)) : v(s * 0.74, 0.76, 2.22);
      g.add(ball(0.11, dark, p.x, p.y - 0.01, p.z - 0.02, 1.3, 0.6, 0.8), ball(0.085, glowMat(lamp, 2), p.x, p.y, p.z + 0.02, 1.3, 0.55, 0.7));
    }
  }
  if (cfg.lights === 'rally') {
    g.add(rod(v(-0.5, 0.86, 2.2), v(0.5, 0.86, 2.2), 0.03, dark));
    for (const x of [-0.39, -0.13, 0.13, 0.39]) {
      g.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 20), dark, x, 0.93, 2.19).rotateX(Math.PI / 2));
      g.add(ball(0.085, glowMat(lamp, 2), x, 0.93, 2.24, 1, 1, 0.45));
    }
  }
  tag('lights');
  // Néons : barres sous le plancher et halo au sol.
  if (cfg.neon !== 'none') {
    const color = { cyan: '#22E6FF', pink: '#FF3DAE', volt: '#DEFF00', violet: '#9B4DFF' }[cfg.neon];
    const tube = glowMat(color, 2.4);
    for (const s of [-1, 1]) g.add(box(0.07, 0.05, 2.9, tube, s * 0.9, 0.22, 0));
    g.add(box(1.8, 0.05, 0.07, tube, 0, 0.22, 1.5), box(1.8, 0.05, 0.07, tube, 0, 0.22, -1.5));
    for (const [w, d, opacity] of [[2.6, 4.2, 0.22], [1.8, 3.4, 0.28]] as const) {
      const halo = mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), 0, 0.02, 0);
      halo.rotation.x = -Math.PI / 2;
      halo.scale.set(w / 2 + 0.2, d / 2 + 0.2, 1);
      g.add(halo);
    }
  }

  tag('neon');

  // --- Capot en T : col étroit qui part du pare-chocs, tableau de bord large et plat devant le volant.
  const s2 = new THREE.Shape();
  s2.moveTo(-0.19, 0.82);
  s2.lineTo(0.19, 0.82);
  s2.lineTo(0.23, 0.08);
  s2.quadraticCurveTo(0.26, -0.1, 0.52, -0.18);
  s2.quadraticCurveTo(0.66, -0.24, 0.62, -0.5);
  s2.quadraticCurveTo(0.56, -0.78, 0, -0.76);
  s2.quadraticCurveTo(-0.56, -0.78, -0.62, -0.5);
  s2.quadraticCurveTo(-0.66, -0.24, -0.52, -0.18);
  s2.quadraticCurveTo(-0.26, -0.1, -0.23, 0.08);
  s2.lineTo(-0.19, 0.82);
  const cowlGeo = new THREE.ExtrudeGeometry(s2, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 6, curveSegments: 20 });
  cowlGeo.rotateX(Math.PI / 2); // forme → vue de dessus (vers +z), épaisseur vers le bas
  const cowl = new THREE.Group();
  /** Peinture d'une pièce avec la décoration choisie : même vernis, le motif fait partie de la carrosserie. */
  const decorated = (color: string, w0: number, w1: number, lanes: number[]) => {
    if (cfg.decal === 'none') return null;
    const m = paint('#FFFFFF', { clearcoat: 1, clearcoatRoughness: 0.08, roughness: 0.24, metalness: 0.1 });
    m.map = decalTexture(cfg.decal, color, w0, w1, lanes);
    return m;
  };
  const cowlPaint = decorated(cfg.kartCowl, -1, 1, cfg.decal === 'bolts' ? [-0.5, 0.5] : [-0.66, -0.22, 0.22, 0.66]);
  if (cowlPaint) projectUV(cowlGeo, (x, _y, z) => [(z + 0.84) / 1.74, (x / 0.68 + 1) / 2]);
  cowl.add(new THREE.Mesh(cowlGeo, cowlPaint ?? cowlMat));
  // Double bande de course (remplacée par la décoration) + rond de numéro.
  if (!cowlPaint) for (const x of [-0.075, 0.075]) cowl.add(box(0.09, 0.012, 1.5, trim, x, 0.083, 0.03));
  const roundel = new THREE.Group();
  roundel.add(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.014, 32), paint('#F4F6FA', { clearcoat: 0.5 })));
  roundel.add(mesh(new THREE.TorusGeometry(0.17, 0.018, 8, 32), dark).rotateX(Math.PI / 2));
  const num = digits(cfg.number, '#15171C', 0.17);
  num.rotation.x = -Math.PI / 2;
  num.position.y = 0.009;
  roundel.add(num);
  roundel.position.set(0, 0.086, -0.44);
  cowl.add(roundel);
  if (cfg.nose === 'scoop') {
    const scoop = hoodScoop();
    const shell = cowlMat.clone();
    shell.side = THREE.DoubleSide;
    cowl.add(new THREE.Mesh(scoop.shell, shell), new THREE.Mesh(scoop.mouth, new THREE.MeshStandardMaterial({ color: '#050608', roughness: 0.9 })));
  }
  cowl.scale.set(1.1, 1.05, 1.08);
  cowl.position.set(0, 0.97, 1.1);
  cowl.rotation.x = 0.32;
  if (!shape) g.add(cowl);
  else {
    // Panneau frontal : peint comme le capot, avec la plaque de numéro posée dessus.
    const panel = nassauPanel();
    const skin = decorated(cfg.kartCowl, -1, 1, cfg.decal === 'bolts' ? [-0.5, 0.5] : [-0.66, -0.22, 0.22, 0.66]);
    const shellMat = (skin ?? cowlMat).clone();
    shellMat.side = THREE.DoubleSide;
    g.add(new THREE.Mesh(panel.shell, shellMat), ...panel.caps.map((c) => new THREE.Mesh(c, dark)));
    const plate = new THREE.Group();
    plate.add(rbox(0.4, 0.03, 0.34, 0.012, paint('#F4F6FA', { clearcoat: 0.5 })));
    const big = digits(cfg.number, '#15171C', 0.22);
    big.rotation.x = -Math.PI / 2;
    big.position.y = 0.019;
    plate.add(big);
    const at = onPanel(0.62, 0, 0.012);
    const ahead = onPanel(0.55, 0, 0.012);
    plate.position.copy(at);
    plate.rotation.x = Math.atan2(at.y - ahead.y, ahead.z - at.z);
    g.add(plate);
    for (const s of [-1, 1]) g.add(rod(v(s * 0.2, 0.34, 1.75), v(s * 0.2, 0.92, 1.5), 0.035, steel));
  }
  tag('nose', 'color', 'decal');
  // Dessous du capot (sombre) : soutient le col et le tableau de bord.
  if (!shape) g.add(rbox(0.38, 0.42, 1.0, 0.1, dark, 0, 0.55, 1.35));
  g.add(rbox(1.0, 0.5, 0.45, 0.12, dark, 0, 0.7, 0.55));

  tag();

  // --- Suspension avant : ressorts épais de part et d'autre du col + arceaux de couleur.
  // Avec un spoiler de compétition : ni ressorts ni arceaux, seulement les biellettes de direction.
  if (shape) for (const s of [-1, 1]) g.add(rod(v(0, 0.62, 1.2), v(s * 1.0, 0.56, 1.5), 0.028, steel), rod(v(s * 0.3, 0.34, 1.45), v(s * 1.0, 0.55, 1.45), 0.05, steel));
  for (const s of shape ? [] : [-1, 1]) {
    const sp = between(spring(0.62, cfg.kartSpring, 0.13), v(s * 0.24, 0.66, 1.32), v(s * 0.94, 0.6, 1.42));
    g.add(sp);
    g.add(tubeAlong([v(s * 0.74, 0.72, 2.1), v(s * 0.8, 0.98, 1.82), v(s * 0.82, 1.06, 1.45), v(s * 0.8, 0.9, 1.05), v(s * 0.78, 0.7, 0.9)], 0.055, frame));
    g.add(rod(v(s * 0.3, 0.42, 1.45), v(s * 1.0, 0.58, 1.45), 0.05, steel)); // bras
  }

  tag('chassis');

  // --- Pontons latéraux : flanc plat, liseré, ouïe avant.
  // Décoration des pontons : flanc extérieur puis dessus, déroulés sur une même texture.
  const podPaint = decorated(cfg.kartBody, -1.2, 2.4, cfg.decal === 'bolts' ? [0] : [-0.55, 0.05, 0.65, 1.35, 1.95]);
  for (const s of [-1, 1]) {
    const pod = rbox(0.5, 0.48, 1.5, 0.13, podPaint ?? body, s * 1.05, 0.6, 0.08);
    if (podPaint) {
      projectUV(pod.geometry, (x, y, z) => {
        // Longueur parcourue autour de la section, depuis le milieu du flanc.
        const cx = Math.max(-0.12, Math.min(0.12, x));
        const cy = Math.max(-0.11, Math.min(0.11, y));
        const turn = Math.atan2(y - cy, s * (x - cx));
        const arc = cy + 0.13 * turn + (turn > 0 ? 0.12 - s * cx : 0);
        return [(z + 0.75) / 1.5, (arc / 0.2 + 1.2) / 3.6];
      });
    }
    pod.rotation.x = 0.04;
    g.add(pod);
    if (!podPaint) g.add(box(0.015, 0.08, 1.25, trim, s * 1.305, 0.7, 0.05), box(0.015, 0.03, 1.0, trim, s * 1.305, 0.58, 0.0));
    g.add(rbox(0.34, 0.18, 0.04, 0.04, dark, s * 1.05, 0.6, 0.84));
  }

  tag('color', 'decal');

  // --- Baquet noir : assise, dossier haut avec appui-tête, ailes latérales, surpiqûres.
  g.add(rbox(0.86, 0.16, 0.8, 0.07, leather, 0, 0.52, -0.42));
  const back = new THREE.Group();
  back.add(rbox(0.9, 1.15, 0.22, 0.1, leather, 0, 0.57, 0));
  for (const y of [0.25, 0.42, 0.59, 0.76]) back.add(box(0.62, 0.015, 0.02, dark, 0, y, 0.115));
  for (const x of [-0.17, 0.17]) back.add(rbox(0.1, 0.16, 0.05, 0.03, dark, x, 0.98, 0.1)); // passages de harnais
  back.position.set(0, 0.48, -0.92);
  back.rotation.x = -0.2;
  g.add(back);
  for (const s of [-1, 1]) {
    const wing = rbox(0.14, 0.62, 0.78, 0.06, leather, s * 0.47, 0.78, -0.62);
    wing.rotation.z = s * -0.08;
    g.add(wing);
  }

  tag('seat');

  // --- Arceau : U inversé aux coins arrondis derrière le baquet, deux jambes de force vers l'arrière.
  const cage = new THREE.CurvePath<THREE.Vector3>();
  const zc = -1.15;
  cage.add(new THREE.LineCurve3(v(-0.62, 0.4, zc), v(-0.62, 1.68, zc - 0.05)));
  cage.add(new THREE.QuadraticBezierCurve3(v(-0.62, 1.68, zc - 0.05), v(-0.62, 1.96, zc - 0.06), v(-0.36, 1.96, zc - 0.06)));
  cage.add(new THREE.LineCurve3(v(-0.36, 1.96, zc - 0.06), v(0.36, 1.96, zc - 0.06)));
  cage.add(new THREE.QuadraticBezierCurve3(v(0.36, 1.96, zc - 0.06), v(0.62, 1.96, zc - 0.06), v(0.62, 1.68, zc - 0.05)));
  cage.add(new THREE.LineCurve3(v(0.62, 1.68, zc - 0.05), v(0.62, 0.4, zc)));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(cage, 120, 0.075, 12), frame));
  for (const s of [-1, 1]) g.add(rod(v(s * 0.62, 1.55, zc - 0.05), v(s * 0.55, 0.5, -1.95), 0.05, frame));

  tag('chassis');

  // --- Arrière : moteur (côté droit), filtre à air, amortisseurs verticaux, échappement, pare-chocs.
  g.add(rbox(0.55, 0.45, 0.6, 0.06, metal('#4A505B', 0.45), 0.5, 0.62, -1.6));
  for (let i = 0; i < 5; i++) g.add(box(0.6, 0.02, 0.62, metal('#9AA1AD', 0.35), 0.5, 0.88 + i * 0.05, -1.6));
  const filter = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.36, 20), metal('#B9C0CB', 0.3), 0.55, 1.28, -1.55);
  g.add(filter, mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 20), paint(cfg.kartSpring, { clearcoat: 0.8 }), 0.55, 1.47, -1.55));
  for (const s of [-1, 1]) {
    const sh = spring(0.7, cfg.kartSpring, 0.09);
    sh.position.set(s * 0.82, 0.42, -1.6);
    g.add(sh);
  }
  g.add(exhaust(cfg.exhaust, steel));
  tag();
  g.add(rbox(2.1, 0.14, 0.14, 0.06, floor, 0, 0.42, -2.12));
  for (const s of [-1, 1]) g.add(rbox(0.12, 0.12, 0.3, 0.05, floor, s * 0.8, 0.42, -1.95));
  tag('chassis');
  if (cfg.spoiler !== 'none') g.add(spoiler(cfg.spoiler, body, trim, dark));
  g.add(box(0.9, 0.05, 0.03, glowMat('#FF2A3D', 1.8), 0, 0.5, -2.2));

  // --- Volant (au-dessus du tableau de bord).
  const sw = new THREE.Group();
  sw.add(mesh(new THREE.TorusGeometry(0.26, 0.045, 12, 36), dark));
  sw.add(box(0.5, 0.05, 0.04, dark), mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 18), trim).rotateX(Math.PI / 2));
  sw.position.set(0, 1.45, 0.12);
  sw.rotation.x = -0.95;
  g.add(sw, rod(v(0, 1.1, 0.5), v(0, 1.43, 0.14), 0.035, steel));

  // --- Roues : arrière plus grosses, jantes à la couleur choisie, essieux.
  for (const s of [-1, 1]) {
    const rear = wheel(0.66, 0.86, cfg);
    rear.position.set(s * 1.4, 0.66, -1.38);
    const front = wheel(0.58, 0.7, cfg);
    front.position.set(s * 1.3, 0.58, 1.45);
    g.add(rear, front);
  }
  g.add(rod(v(-1.3, 0.66, -1.38), v(1.3, 0.66, -1.38), 0.05, steel));
  return g;
}

/** Le kart seul, ou avec son pilote assis, mains sur le volant. */
function kartWithDriver(cfg: AvatarConfig) {
  const g = kart(cfg);
  if (!cfg.driver) return g;
  const r = pilot(cfg);
  poseSeated(r);
  r.root.position.set(0, -0.8, -0.66);
  r.root.scale.set(0.97, 0.88, 0.88); // un peu plus large d'épaules
  g.add(r.root);
  return g;
}

export type KartPiece = 'color' | KartSlot;

/** Une pièce seule, centrée et à la taille de la vitrine, pour la présenter après un achat. */
export function buildPart(cfg: AvatarConfig, piece: KartPiece) {
  const part = new THREE.Group();
  if (piece === 'rims' || piece === 'tires') {
    const w = wheel(0.66, 0.86, cfg);
    w.rotation.y = -0.6; // la jante de face plutôt que la bande de roulement
    part.add(w);
  } else if (piece === 'exhaust') {
    part.add(exhaust(cfg.exhaust, metal('#C9CEDA', 0.18)));
  } else if (piece === 'spoiler' && cfg.spoiler !== 'none') {
    const gloss = (color: string) => paint(color, { clearcoat: 1, roughness: 0.22 });
    part.add(spoiler(cfg.spoiler, gloss(cfg.kartBody), gloss(cfg.kartAccent), paint('#121419', { roughness: 0.42 })));
  } else {
    part.add(...kart(cfg).children.filter((c) => (c.userData.slots as KartPiece[] | undefined)?.includes(piece)));
  }
  const bounds = new THREE.Box3().setFromObject(part);
  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  const scale = 2.9 / sphere.radius;
  part.scale.setScalar(scale);
  part.position.copy(sphere.center).multiplyScalar(-scale).y += 0.85; // le point que vise la caméra
  const g = new THREE.Group();
  g.add(part);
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
export { kartWithDriver as buildKart, pilot as buildRig };
