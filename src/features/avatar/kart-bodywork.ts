/**
 * Carrosserie avancée du kart : carénages avant moulés d'une pièce, écope de capot et décorations peintes dans la
 * carrosserie (texture calculée, sans <canvas>). Module pur, comme pilot-3d.
 */
import * as THREE from 'three';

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

export type NoseShape = 'round' | 'sharp';

const HALF = 0.95;
const BACK = 1.6;
const BOTTOM = 0.25;
const pow = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;

/** Profil (longueur, hauteur) du carénage à l'abscisse x : ligne de nez en plan, hauteur et fermeture des bouts. */
function station(shape: NoseShape, x: number) {
  const q = Math.min(1, Math.abs(x) / HALF);
  const end = (1 - q ** 8) ** 0.35; // les extrémités se referment en arrondi
  const front = shape === 'round' ? 2.3 + 0.34 * Math.sqrt(1 - q * q * 0.96) : 2.16 + 0.98 * (1 - Math.sqrt(q * q + 0.004));
  const top = shape === 'round' ? 0.78 - 0.04 * q * q : 0.76 - 0.03 * q;
  const drop = shape === 'round' ? 0.3 : 0.68; // plongée du dessus vers l'avant
  return {
    zc: (BACK + front) / 2,
    hz: ((front - BACK) / 2) * (0.55 + 0.45 * end),
    yc: (BOTTOM + top) / 2,
    hy: ((top - BOTTOM) / 2) * end,
    drop,
  };
}

/** Point de la surface du carénage (angle 0 = avant, π/2 = dessus). */
function nosePoint(shape: NoseShape, x: number, angle: number) {
  const s = station(shape, x);
  const c = Math.cos(angle);
  const sin = Math.sin(angle);
  const dip = sin > 0 ? 1 - s.drop * Math.max(0, c) ** 1.5 : 1;
  return new THREE.Vector3(x, s.yc + s.hy * pow(sin, 0.6) * dip, s.zc + s.hz * pow(c, 0.55));
}

export function noseShell(shape: NoseShape) {
  const sections: THREE.Vector3[][] = [];
  const uv: number[] = [];
  const across = 96;
  const around = 80;
  for (let i = 0; i <= across; i++) {
    // Sections resserrées aux bouts, là où la forme tourne vite.
    const x = -HALF * Math.cos((i / across) * Math.PI);
    sections.push(
      Array.from({ length: around + 1 }, (_, j) => {
        const angle = -Math.PI + (j / around) * Math.PI * 2; // la couture est à l'arrière, invisible
        // Texture déroulée selon la hauteur sur la face avant ; l'arrière reçoit une teinte unie (bords de l'image).
        const h = pow(Math.sin(angle), 0.6);
        uv.push((x / HALF + 1) / 2, Math.cos(angle) >= -1e-6 ? (h + 1) / 2 : h > 0 ? 1 : 0);
        return nosePoint(shape, x, angle);
      }),
    );
  }
  const geo = loft(sections, false);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/** Distance signée à un rectangle arrondi (négative à l'intérieur). */
function roundBox(x: number, y: number, hw: number, hh: number, r: number) {
  const dx = Math.abs(x) - hw + r;
  const dy = Math.abs(y) - hh + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

/** Peinture du carénage : entrées d'air grillagées cerclées, jonc de couleur, et la décoration choisie. */
export function noseTexture(color: string, accent: string, decal: Decal | null) {
  const base = hex(color);
  const trim = hex(accent);
  return paintTexture(`nose|${color}|${accent}|${decal}`, 384, 192, (u, v) => {
    const x = (u * 2 - 1) * HALF;
    const h = v * 2 - 1;
    const y = h * 0.26; // hauteur en unités du kart
    const intake = Math.min(
      roundBox(x, y + 0.065, 0.3, 0.078, 0.07),
      roundBox(Math.abs(x) - 0.57, y + 0.05 - (Math.abs(x) - 0.57) * 0.12, 0.15, 0.058, 0.055),
    );
    if (intake < 0) {
      // Grillage en losanges au fond de l'ouverture, plus sombre près du bord haut.
      const wire = Math.min(Math.abs((((x + y) / 0.055) % 1 + 1) % 1 - 0.5), Math.abs((((x - y) / 0.055) % 1 + 1) % 1 - 0.5));
      return wire < 0.09 && intake < -0.012 ? [70, 76, 88] : [7, 8, 11];
    }
    if (intake < 0.016) return trim;
    if (h > 0.62 && h < 0.7 && Math.abs(x) < 0.8) return trim;
    return decal && h > -0.9 && h < 0.98 ? paintAt(decal, base, decal === 'bolts' ? [-0.5, 0.5] : [-0.66, 0, 0.66], (h + 1) / 2, x / HALF) : base;
  });
}

/** Point posé sur le dessus ou l'avant du carénage (pour y fixer un phare). */
export const onNose = nosePoint;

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
