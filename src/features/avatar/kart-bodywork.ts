/**
 * Carrosserie avancée du kart : carénages avant moulés d'une pièce, écope de capot et décorations peintes dans la
 * carrosserie (texture calculée, sans <canvas>). Module pur, comme pilot-3d.
 */
import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import type { DecalStyle } from './config';

// ---------------------------------------------------------------- Surfaces lissées
/** Surface reliant des sections fermées (ou ouvertes) successives, aux normales lissées. */
function loft(sections: THREE.Vector3[][], closed: boolean) {
  const n = sections[0].length;
  const positions = sections.flat().flatMap((p) => [p.x, p.y, p.z]);
  const index: number[] = [];
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < (closed ? n : n - 1); j++) {
      const a = i * n + j;
      const b = i * n + ((j + 1) % n);
      index.push(a, a + n, b, b, a + n, b + n);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

export type NoseShape = 'sprint' | 'kz' | 'endurance' | 'aero' | 'mini' | 'vintage';

export const isKartNose = (nose: string): nose is NoseShape => Object.prototype.hasOwnProperty.call(noseHalf, nose);

const pow = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bump = (v: number, at: number, width: number) => Math.exp(-(((v - at) / width) ** 2));

/** Demi-largeur de chaque spoiler : il passe devant les roues avant, comme sur un kart de compétition. */
export const noseHalf: Record<NoseShape, number> = { sprint: 1.5, kz: 1.56, endurance: 1.62, aero: 1.55, mini: 1.12, vintage: 0.86 };

/** Cotes du spoiler à l'abscisse x : bord arrière, bord avant et hauteur. */
function station(shape: NoseShape, x: number) {
  const ax = Math.abs(x);
  const q = Math.min(1, ax / noseHalf[shape]);
  // Au centre il revient vers le châssis ; devant les roues, il reste en avant des pneus.
  const back = 1.98 + 0.16 * smooth(0.55, 0.95, ax);
  const front =
    shape === 'endurance'
      ? 2.72 - 0.2 * q ** 6
      : shape === 'aero' // museau central avancé, pans coupés vers les extrémités
        ? 2.9 - 0.12 * smooth(0.3, 0.42, ax) - 0.24 * Math.max(0, ax - 0.95)
        : shape === 'mini'
          ? 2.7 - 0.24 * q * q
          : shape === 'vintage'
            ? 2.82 - 0.42 * q * q
            : 2.8 - 0.07 * q * q - 0.2 * q ** 6 - (shape === 'kz' ? 0.06 * bump(ax, 0, 0.22) : 0);
  const height =
    shape === 'sprint'
      ? 0.34 + 0.1 * bump(ax, 0.58, 0.34) - 0.06 * smooth(0.95, 1.45, ax)
      : shape === 'kz'
        ? 0.28 + 0.16 * smooth(0.22, 0.48, ax) * (1 - smooth(0.66, 0.92, ax))
        : shape === 'aero'
          ? 0.26 + 0.2 * smooth(0.3, 0.44, ax) * (1 - smooth(0.82, 1.3, ax))
          : shape === 'mini'
            ? 0.46 - 0.14 * q * q
            : shape === 'vintage'
              ? 0.44 - 0.2 * q * q
              : 0.5;
  return { back, front, height, end: Math.max(0, 1 - q ** 24) ** 0.3 };
}

const BASE = 0.19;
/** Profil du spoiler (avancement 0 = arrière, 1 = avant ; hauteur 0 à 1) : dessous plat, lèvre, face bombée, crête. */
const PROFILE = new THREE.CatmullRomCurve3(
  [[0, 0], [0.92, 0], [1, 0.12], [0.96, 0.34], [0.72, 0.66], [0.38, 0.95], [0.08, 0.94], [0, 0.55]].map(([z, y]) => new THREE.Vector3(z, y, 0)),
  true,
  'centripetal',
);

/** Profil du spoiler Aéro : des pans droits, pour des arêtes franches. */
const facets = [[0, 0], [0.9, 0], [1, 0.1], [0.98, 0.34], [0.7, 0.52], [0.42, 0.96], [0.08, 0.92], [0, 0.55]].map(([z, y]) => new THREE.Vector3(z, y, 0));

/** Point du profil à la fraction t ; pour l'Aéro, chaque pan reçoit un huitième du parcours. */
function profileAt(shape: NoseShape, t: number) {
  if (shape !== 'aero') return PROFILE.getPoint(t % 1);
  const i = Math.floor((t % 1) * facets.length);
  return new THREE.Vector3().lerpVectors(facets[i], facets[(i + 1) % facets.length], (t % 1) * facets.length - i);
}

/** Point du spoiler ; t parcourt le profil (0,25 = lèvre, 0,5 = haut de la face avant). */
function nosePoint(shape: NoseShape, x: number, t: number) {
  const s = station(shape, x);
  const p = profileAt(shape, t);
  // Aux extrémités, la section se resserre sur son milieu pour fermer la coque en arrondi.
  const z = 0.5 + (p.x - 0.5) * s.end;
  const y = 0.4 + (p.y - 0.4) * s.end;
  return new THREE.Vector3(x, BASE + y * s.height, s.back + z * (s.front - s.back));
}

export function noseShell(shape: NoseShape) {
  const sections: THREE.Vector3[][] = [];
  const uv: number[] = [];
  const half = noseHalf[shape];
  const across = 112;
  const around = 64;
  for (let i = 0; i <= across; i++) {
    const x = -half * Math.cos((i / across) * Math.PI);
    sections.push(
      Array.from({ length: around + 1 }, (_, j) => {
        uv.push((x / half + 1) / 2, j / around);
        return nosePoint(shape, x, j / around);
      }),
    );
  }
  const geo = loft(sections, false);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return shape === 'aero' ? toCreasedNormals(geo, Math.PI / 9) : geo;
}

/** Distance signée à un rectangle arrondi (négative à l'intérieur). */
function roundBox(x: number, y: number, hw: number, hh: number, r: number) {
  const dx = Math.abs(x) - hw + r;
  const dy = Math.abs(y) - hh + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

/**
 * Peinture du spoiler : dessous et lame noirs, entrées d'air grillagées, joncs de couleur et décoration choisie.
 * v suit le profil (voir PROFILE) : la face avant va de 0,25 (lèvre) à 0,6.
 */
export function noseTexture(shape: NoseShape, color: string, accent: string, decal: Decal | null) {
  const base = hex(color);
  const trim = hex(accent);
  const half = noseHalf[shape];
  return paintTexture(`nose|${shape}|${color}|${accent}|${decal}`, 448, 160, (u, v) => {
    const x = (u * 2 - 1) * half;
    const ax = Math.abs(x);
    const y = (v - 0.4) * 0.9; // hauteur le long de la face, en unités du kart
    if (v < 0.27 || v > 0.93) return [11, 12, 15]; // fond plat, lame et dos en plastique noir
    if (shape === 'endurance' && v < 0.39) return v > 0.375 ? trim : [17, 18, 22]; // large bande de choc en gomme
    const vent =
      shape === 'sprint'
        ? Math.min(roundBox(x, y + 0.035, 0.3, 0.05, 0.045), roundBox(ax - 1.06, y + 0.03 - (ax - 1.06) * 0.1, 0.17, 0.038, 0.035))
        : shape === 'kz'
          ? Math.min(
              roundBox(ax - 0.21, y + 0.02 + (ax - 0.21) * 0.25, 0.15, 0.062, 0.03),
              roundBox(ax - 0.95, y + 0.045, 0.12, 0.034, 0.03),
              roundBox(ax - 1.27, y + 0.01, 0.1, 0.034, 0.03),
            )
          : shape === 'aero'
            ? Math.min(
                roundBox(x, y + 0.04 + ax * 0.05, 0.24, 0.055, 0.012),
                roundBox(ax - 0.68, y + 0.02 - (ax - 0.68) * 0.22, 0.2, 0.048 - (ax - 0.68) * 0.1, 0.01),
                roundBox(ax - 1.24, y + 0.04, 0.15, 0.024, 0.008),
              )
            : shape === 'mini'
              ? roundBox(ax - 0.34, y - 0.02, 0.2, 0.06, 0.06)
              : shape === 'vintage'
                ? Math.min(...[-0.05, 0.02, 0.09].map((line) => roundBox(x, y - line, 0.3, 0.018, 0.016)))
                : roundBox(x, y - 0.075, 0.42, 0.05, 0.048);
    if (vent < 0) {
      const wire = Math.min(Math.abs(((((x + y) / 0.05) % 1) + 1) % 1 - 0.5), Math.abs(((((x - y) / 0.05) % 1) + 1) % 1 - 0.5));
      return wire < 0.09 && vent < -0.01 ? [70, 76, 88] : [6, 7, 10];
    }
    if (vent < 0.016) return trim;
    if (shape !== 'endurance' && shape !== 'vintage') {
      // Plis de la carrosserie : deux nervures foncées encadrent le panneau central, un jonc court sous la crête.
      if (Math.abs(ax - (0.44 + (0.6 - v) * 0.3)) < 0.012 && v < 0.62) return mix(base, [0, 0, 0], 0.45);
      if (v > 0.585 && v < 0.615 && ax > 0.5) return trim;
    }
    if (decal === 'checker') {
      // Damier à cases carrées aux deux extrémités, qui s'émiette vers le centre.
      const cx = x / 0.11;
      const cy = y / 0.11;
      const size = smooth(0.35, 0.95, ax);
      const inside = Math.max(Math.abs(cx - Math.floor(cx) - 0.5), Math.abs(cy - Math.floor(cy) - 0.5)) * 2 <= size;
      return inside ? ((Math.floor(cx) + Math.floor(cy)) & 1 ? [244, 246, 250] : [12, 13, 16]) : base;
    }
    if (!decal) return base;
    // Flammes et éclairs partent des extrémités vers le centre.
    return paintAt(decal, base, decal === 'bolts' ? [0] : [-0.55, 0.05, 0.65], Math.min(1, Math.max(0, (ax / half - 0.2) / 0.8)), (v - 0.56) / 0.3);
  });
}

/** Point posé sur la face avant du spoiler (pour y fixer un phare). */
export const onNose = (shape: NoseShape, x: number) => nosePoint(shape, x, 0.47);

/** Trajectoire du panneau frontal (Nassau) : du spoiler jusque sous le volant. */
const PANEL = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.56, 2.14), new THREE.Vector3(0, 0.84, 1.78), new THREE.Vector3(0, 1.04, 1.28), new THREE.Vector3(0, 1.17, 0.74)]);
const panelWidth = (t: number) => 0.31 + 0.15 * smooth(0.25, 1, t) - 0.04 * bump(t, 0.3, 0.25);

/** Point du dessus du panneau : t le long de la montée, q en travers (-1 à 1). */
export function onPanel(t: number, q: number, lift = 0) {
  const c = PANEL.getPoint(t);
  const d = PANEL.getTangent(t);
  const up = new THREE.Vector3(0, -d.z, d.y).normalize();
  if (up.y < 0) up.negate();
  const arch = 0.1 * (1 - q * q) + 0.022 * bump(Math.abs(q), 0.55, 0.12) + lift; // bombé, avec deux nervures
  return c.addScaledVector(up, arch).setX(q * panelWidth(t));
}

/** Panneau frontal : coque fine, bombée, évasée vers le haut. */
export function nassauPanel() {
  const sections: THREE.Vector3[][] = [];
  const uv: number[] = [];
  for (let i = 0; i <= 32; i++) {
    const t = i / 32;
    const top = Array.from({ length: 25 }, (_, j) => onPanel(t, -1 + (2 * j) / 24));
    const under = Array.from({ length: 25 }, (_, j) => onPanel(t, 1 - (2 * j) / 24, -0.055));
    sections.push([...top, ...under]);
    for (let j = 0; j < 25; j++) uv.push(t, j / 24);
    for (let j = 0; j < 25; j++) uv.push(t, 1 - j / 24);
  }
  const geo = loft(sections, true);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // Bouts fermés.
  const caps = [sections[0], sections[sections.length - 1]].map((ring) => {
    const positions: number[] = [];
    for (let j = 0; j < 24; j++) {
      for (const p of [ring[j], ring[j + 1], ring[49 - j], ring[j + 1], ring[48 - j], ring[49 - j]]) positions.push(p.x, p.y, p.z);
    }
    const cap = new THREE.BufferGeometry();
    cap.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    cap.computeVertexNormals();
    return cap;
  });
  return { shell: geo, caps };
}

/** Écope de capot : bosse qui monte en douceur vers sa bouche, dans le repère du capot. */
export function hoodScoop() {
  const sections: THREE.Vector3[][] = [];
  const arc = (z: number, w: number, h: number) =>
    Array.from({ length: 24 }, (_, j) => {
      const a = (j / 23) * Math.PI;
      return new THREE.Vector3(-w * pow(Math.cos(a), 0.7), 0.075 + h * pow(Math.sin(a), 0.75), z);
    });
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    sections.push(arc(-0.12 + 0.58 * t, 0.09 + 0.13 * Math.sin((t * Math.PI) / 2), 0.17 * (t * t * (3 - 2 * t))));
  }
  const lip = sections[sections.length - 1];
  const mouth = new THREE.ShapeGeometry(new THREE.Shape(lip.map((p) => new THREE.Vector2(p.x * 0.84, 0.075 + (p.y - 0.075) * 0.78))));
  mouth.translate(0, 0, lip[0].z - 0.012);
  return { shell: loft(sections, false), mouth };
}

// ---------------------------------------------------------------- Décorations peintes
export type Decal = Exclude<DecalStyle, 'none'>;

type RGB = [number, number, number];
const hex = (c: string): RGB => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => {
  const k = Math.min(1, Math.max(0, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};

/**
 * Couleur de la peinture au point (u, w) : u de l'arrière (0) vers l'avant (1), w en travers de la pièce
 * (-1 à 1 sur la face principale). `lanes` : positions des langues de flammes ou des éclairs.
 */
function paintAt(style: Decal, base: RGB, lanes: number[], u: number, w: number): RGB {
  if (style === 'flames') {
    const back = 1 - u;
    let d = back - 0.1; // fond plein à l'avant (négatif = dans la flamme)
    lanes.forEach((lane, i) => {
      const length = [0.8, 0.95, 0.66, 0.74, 0.58][i % 5];
      const t = back / length;
      if (t > 1) return;
      const centre = lane + Math.sin(t * Math.PI * 1.7 + i) * 0.26 * t;
      const half = 0.36 * (1 - t) ** 1.25;
      d = Math.min(d, (Math.abs(w - centre) - half) * 0.22);
    });
    if (d > 0.012) return base;
    if (d > -0.004) return [255, 236, 170]; // filet clair
    const fill = mix(hex('#FFE23A'), hex('#FF7A0F'), back / 0.34);
    return mix(fill, hex('#C90F12'), (back - 0.34) / 0.4);
  }
  if (style === 'checker') {
    const wave = w + Math.sin(u * 8) * 0.16;
    const x = u * 13;
    const y = wave * 2.6;
    const size = Math.min(1, Math.max(0, (0.82 - u) / 0.5)); // damier plein à l'arrière, qui s'émiette vers l'avant
    const fx = Math.abs(x - Math.floor(x) - 0.5) * 2;
    const fy = Math.abs(y - Math.floor(y) - 0.5) * 2;
    if (Math.max(fx, fy) > size) return base;
    return (Math.floor(x) + Math.floor(y)) & 1 ? [244, 246, 250] : [12, 13, 16];
  }
  // Éclairs : grand zigzag effilé vers l'arrière, cerné de noir puis de blanc.
  const points: [number, number][] = [[0.98, 0.42], [0.66, -0.3], [0.62, 0.2], [0.36, -0.34], [0.33, 0.1], [0.05, -0.22]];
  let d = 9;
  for (const lane of lanes) {
    if (Math.abs(w - lane) > 0.78) continue; // trop loin de cet éclair : rien à calculer
    for (let i = 0; i < points.length - 1; i++) {
      const [au, aw] = points[i];
      const [bu, bw] = points[i + 1];
      const ex = bu - au;
      const ey = (bw - aw) * 0.22;
      const px = u - au;
      const py = (w - lane - aw) * 0.22;
      const t = Math.min(1, Math.max(0, (px * ex + py * ey) / (ex * ex + ey * ey)));
      const width = 0.004 + 0.042 * Math.min(1, au + (bu - au) * t);
      d = Math.min(d, Math.hypot(px - ex * t, py - ey * t) - width);
    }
  }
  if (d > 0.026) return base;
  if (d > 0.012) return [12, 13, 16];
  if (d > -0.002) return [255, 255, 255];
  return mix(hex('#FFD400'), hex('#FFF27A'), u);
}

/** Dernières peintures calculées : revenir sur un choix déjà vu est immédiat. */
const painted = new Map<string, THREE.DataTexture>();

/** Texture calculée point par point (u, v de 0 à 1), chaque pixel lissé sur deux échantillons. */
function paintTexture(key: string, width: number, height: number, at: (u: number, v: number) => RGB) {
  const known = painted.get(key);
  if (known) return known; // three la renvoie à la carte graphique si elle a été libérée entre-temps
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = at((x + 0.25) / width, (y + 0.25) / height);
      const b = at((x + 0.75) / width, (y + 0.75) / height);
      const i = (y * width + x) * 4;
      data[i] = (a[0] + b[0]) / 2;
      data[i + 1] = (a[1] + b[1]) / 2;
      data[i + 2] = (a[2] + b[2]) / 2;
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, width, height);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  painted.set(key, texture);
  if (painted.size > 9) painted.delete(painted.keys().next().value!);
  return texture;
}

/** Texture de carrosserie décorée couvrant w ∈ [w0, w1]. */
export function decalTexture(style: Decal, color: string, w0: number, w1: number, lanes: number[]) {
  const base = hex(color);
  return paintTexture(`${style}|${color}|${w0}|${w1}|${lanes}`, 320, 160, (u, v) => paintAt(style, base, lanes, u, w0 + v * (w1 - w0)));
}

/** Remplace les coordonnées de texture d'une pièce par une projection calculée sur ses sommets. */
export function projectUV(geo: THREE.BufferGeometry, uv: (x: number, y: number, z: number) => [number, number]) {
  const p = geo.getAttribute('position');
  const out = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) out.set(uv(p.getX(i), p.getY(i), p.getZ(i)), i * 2);
  geo.setAttribute('uv', new THREE.BufferAttribute(out, 2));
}
