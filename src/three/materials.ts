import * as THREE from 'three';
import { clamp, fbm, mix, noise, random } from './noise';

/** One texel: colour 0..1, height 0..1 and roughness 0..1. */
type Texel = [r: number, g: number, b: number, height: number, rough: number];
type Paint = (u: number, v: number) => Texel;

const SIZE = 512;
let anisotropy = 4;
export const setAnisotropy = (v: number) => { anisotropy = v; };

function toTexture(data: Uint8Array<ArrayBuffer>, colour: boolean, size = SIZE): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export interface Surface { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; }

/** Builds matching colour, normal and roughness maps from one paint function. */
function surface(paint: Paint, depth: number, SIZE = 512): Surface {
  const n = SIZE * SIZE;
  const colour = new Uint8Array(n * 4);
  const normal = new Uint8Array(n * 4);
  const rough = new Uint8Array(n * 4);
  const height = new Float32Array(n);
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i++) {
      const [r, g, b, h, k] = paint(x / SIZE, y / SIZE);
      colour.set([clamp(r) * 255, clamp(g) * 255, clamp(b) * 255, 255], i * 4);
      rough.set([255, clamp(k) * 255, 0, 255], i * 4);
      height[i] = h;
    }
  }
  const at = (x: number, y: number) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * depth * (SIZE / 512);
      const dy = (at(x, y - 1) - at(x, y + 1)) * depth * (SIZE / 512);
      const l = 1 / Math.hypot(dx, dy, 1);
      normal.set([(dx * l * 0.5 + 0.5) * 255, (dy * l * 0.5 + 0.5) * 255, (l * 0.5 + 0.5) * 255, 255], i * 4);
    }
  }
  return { map: toTexture(colour, true, SIZE), normalMap: toTexture(normal, false, SIZE), roughnessMap: toTexture(rough, false, SIZE) };
}

const shade = (c: number[], k: number, h: number, rough: number): Texel => [c[0] * k, c[1] * k, c[2] * k, h, rough];
const lerp3 = (a: number[], b: number[], t: number) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Rows of blocks with mortar. Returns block id noise, edge distance and position in the block. */
function blocks(u: number, v: number, columns: number, rows: number, shift: number) {
  const row = Math.floor(v * rows);
  const x = u * columns + (row % 2) * shift;
  const column = Math.floor(x) % columns;
  const fx = x - Math.floor(x);
  const fy = v * rows - row;
  return { id: noise(column * 7.3 + 0.5, row * 3.7 + 0.5, 5), edge: Math.min(Math.min(fx, 1 - fx) / columns, Math.min(fy, 1 - fy) / rows), fx, fy };
}

const PAINT: Record<string, { paint: Paint; depth: number }> = {
  brick: { depth: 5, paint: (u, v) => {
    const b = blocks(u, v, 8, 24, 0.5);
    const grain = fbm(u * 48, v * 48, 3, 1, 48);
    const stain = fbm(u * 4, v * 4, 4, 9, 4);
    const joint = clamp((b.edge - 0.0025 - grain * 0.002) / 0.0035);
    const c = lerp3([0.58, 0.5, 0.43], lerp3([0.62, 0.37, 0.28], [0.8, 0.54, 0.42], b.id), joint);
    return shade(c, 0.6 + grain * 0.35 + stain * 0.35, joint * 0.75 + grain * 0.25, 0.88);
  } },
  paving: { depth: 4, paint: (u, v) => {
    const b = blocks(u, v, 8, 16, 0.5);
    const grain = fbm(u * 40, v * 40, 4, 2, 40);
    const worn = fbm(u * 5, v * 5, 4, 19, 5);
    const joint = clamp((b.edge - 0.0022) / 0.004);
    const c = lerp3([0.45, 0.36, 0.3], lerp3([0.63, 0.45, 0.37], [0.82, 0.62, 0.51], b.id * 0.6 + worn * 0.4), joint);
    return shade(c, 0.7 + grain * 0.4, joint * 0.7 + grain * 0.3 + b.id * 0.1, 0.95 - worn * 0.4);
  } },
  roof: { depth: 7, paint: (u, v) => {
    const b = blocks(u, v, 16, 14, 0.5);
    const round = Math.sin(b.fx * Math.PI);
    const grain = fbm(u * 32, v * 32, 4, 3, 32);
    const moss = clamp((fbm(u * 5, v * 5, 4, 29, 5) - 0.52) * 4);
    const c = lerp3(lerp3([0.56, 0.37, 0.29], [0.76, 0.52, 0.4], b.id), [0.47, 0.46, 0.33], moss * 0.55);
    return shade(c, (0.5 + round * 0.45) * (0.65 + b.fy * 0.4) * (0.75 + grain * 0.5), round * 0.5 + (1 - b.fy) * 0.5, 0.92);
  } },
  plaster: { depth: 2.2, paint: (u, v) => {
    const g = fbm(u * 24, v * 24, 5, 4, 24);
    const stain = fbm(u * 6, v * 2, 5, 14, 2 * 3);
    return shade([0.88, 0.84, 0.77], 0.7 + g * 0.22 + stain * 0.2, g, 0.93);
  } },
  mud: { depth: 3, paint: (u, v) => {
    const g = fbm(u * 20, v * 20, 5, 5, 20);
    const fibre = noise(u * 90, v * 16, 6, 0);
    return shade([0.82, 0.64, 0.48], 0.6 + g * 0.5 + fibre * 0.12, g + fibre * 0.15, 0.97);
  } },
  stone: { depth: 6, paint: (u, v) => {
    const row = Math.floor(v * 9);
    const n = 5 + (row % 2);
    const x = u * n + noise(row + 0.5, 3.5, 6) * 0.7;
    const fx = x - Math.floor(x);
    const fy = v * 9 - row;
    const id = noise((Math.floor(x) % n) * 5.1 + 0.5, row * 9.3 + 0.5, 8);
    const g = fbm(u * 30, v * 30, 5, 6, 30);
    const joint = clamp((Math.min(fx * 1.8, (1 - fx) * 1.8, fy, 1 - fy) - 0.03 - g * 0.06) / 0.09);
    return shade(lerp3([0.44, 0.42, 0.4], lerp3([0.6, 0.59, 0.57], [0.82, 0.79, 0.73], id), joint), 0.6 + g * 0.6, joint * 0.75 + g * 0.35, 0.92);
  } },
  wood: { depth: 3, paint: (u, v) => {
    const wave = fbm(u * 4, v * 2, 3, 7, 2);
    const grain = noise(u * 64 + wave * 5, v * 4, 8, 0);
    const fine = noise(u * 180, v * 12, 9, 0);
    return shade(lerp3([0.4, 0.28, 0.19], [0.66, 0.48, 0.33], grain * 0.7 + wave * 0.3), 0.75 + fine * 0.35, grain * 0.7 + fine * 0.3, 0.75);
  } },
  bark: { depth: 8, paint: (u, v) => {
    const crack = Math.abs(2 * fbm(u * 14 + fbm(u * 5, v * 5, 3, 3, 5) * 2, v * 4, 4, 17) - 1);
    const g = fbm(u * 40, v * 40, 3, 10, 40);
    return shade(lerp3([0.14, 0.1, 0.075], [0.44, 0.35, 0.27], clamp(crack * 3)), 0.7 + g * 0.5, clamp(crack * 2.5), 0.96);
  } },
  thatch: { depth: 5, paint: (u, v) => {
    const s = noise(u * 150, v * 7, 11, 0);
    const layer = v * 7 - Math.floor(v * 7);
    const g = fbm(u * 8, v * 8, 4, 12, 8);
    return shade(lerp3([0.52, 0.42, 0.26], [0.86, 0.74, 0.5], s), (0.55 + layer * 0.45) * (0.7 + g * 0.5), s * 0.6 + layer * 0.4, 1);
  } },
  metal: { depth: 6, paint: (u, v) => {
    const rib = Math.sin(u * Math.PI * 32) * 0.5 + 0.5;
    const g = fbm(u * 10, v * 10, 5, 13, 10);
    return shade([0.9, 0.9, 0.9], 0.62 + rib * 0.2 + g * 0.3, rib, 0.4 + g * 0.35);
  } },
  grass: { depth: 2.6, paint: () => [0, 0, 0, 0, 1] }, // painted blade by blade below
  straw: { depth: 2.4, paint: () => [0, 0, 0, 0, 1] },
  snow: { depth: 2.4, paint: (u, v) => {
    const a = fbm(u * 5, v * 5, 6, 41, 5);
    const s = noise(u * 256, v * 256, 42, 256);
    return [0.86 + a * 0.12, 0.89 + a * 0.1, 0.95 + a * 0.05, a + s * 0.04, 0.72 + s * 0.2];
  } },
  dirt: { depth: 3.2, paint: (u, v) => {
    const a = fbm(u * 6, v * 6, 6, 51, 6);
    const p = noise(u * 44, v * 44, 52, 44);
    const pebble = clamp((p - 0.74) * 9);
    const crack = clamp(1 - Math.abs(2 * fbm(u * 9, v * 9, 3, 53, 9) - 1) * 14) * 0.45;
    const c = lerp3(lerp3([0.7, 0.55, 0.42], [0.86, 0.71, 0.56], a), [0.66, 0.58, 0.51], pebble);
    return shade(c, 0.72 + a * 0.4 - crack * 0.6, a * 0.4 + pebble * 0.7 - crack * 0.5, 0.97);
  } },
};

/** Thousands of single blades painted on top of each other. The later ones lie higher. */
function blades(name: string, count: number, long: [number, number], soil: string, colours: string[]): Paint {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const r = random(name.length * 31);
  c.fillStyle = soil;
  c.fillRect(0, 0, size, size);
  c.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const x = r(0, size);
    const y = r(0, size);
    const a = r(0, Math.PI * 2);
    const l = r(...long);
    const bend = r(-0.5, 0.5) * l;
    const dx = Math.cos(a) * l;
    const dy = Math.sin(a) * l;
    c.lineWidth = r(1.1, 2.7);
    c.strokeStyle = colours[Math.floor(r(0, colours.length))];
    c.globalAlpha = 0.55 + t * 0.45;
    for (const ox of x + l > size ? [0, -size] : x - l < 0 ? [0, size] : [0]) for (const oy of y + l > size ? [0, -size] : y - l < 0 ? [0, size] : [0]) {
      c.beginPath();
      c.moveTo(x + ox, y + oy);
      c.quadraticCurveTo(x + ox + dx * 0.5 - dy * 0.2 + bend * 0.3, y + oy + dy * 0.5 + dx * 0.2, x + ox + dx, y + oy + dy);
      c.stroke();
    }
  }
  const data = c.getImageData(0, 0, size, size).data;
  return (u, v) => {
    const i = (Math.floor(v * size) * size + Math.floor(u * size)) * 4;
    const [red, green, blue] = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
    const light = (red + green + blue) / 3;
    const k = 0.72 + light * 0.75;
    return [red * k, green * k, blue * k, light * 1.3, 0.95 - light * 0.2];
  };
}

const PAINTED: Record<string, () => Paint> = {
  grass: () => blades('grass', 21000, [18, 52], '#33401c', ['#4c6326', '#5d7a2e', '#6f8c38', '#86a047', '#9aa957', '#53702b', '#b0a765']),
  straw: () => blades('straw', 15000, [26, 95], '#6a5734', ['#8c7443', '#a58b52', '#bfa566', '#d6bf80', '#977d49', '#e2d09a', '#7f7440']),
};
const LARGE = new Set(['grass', 'straw', 'paving', 'dirt', 'snow']);

const surfaces = new Map<string, Surface>();
export function getSurface(name: string): Surface {
  let s = surfaces.get(name);
  if (!s) surfaces.set(name, (s = surface(PAINTED[name]?.() ?? PAINT[name].paint, PAINT[name].depth, LARGE.has(name) ? 1024 : SIZE)));
  return s;
}

const cache = new Map<string, THREE.MeshStandardMaterial>();

/** Shared material: a painted surface with an optional tint. */
export function material(name: string, tint = 0xffffff): THREE.MeshStandardMaterial {
  const key = `${name}-${tint}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ ...getSurface(name), color: tint, metalness: name === 'metal' ? 0.15 : 0 });
    cache.set(key, m);
  }
  return m;
}

export function plain(colour: number, rough = 0.8, metal = 0, glow = 0): THREE.MeshStandardMaterial {
  const key = `plain-${colour}-${rough}-${metal}-${glow}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal, emissive: colour, emissiveIntensity: glow });
    cache.set(key, m);
  }
  return m;
}

let noiseMap: THREE.DataTexture | null = null;
/** Tiling noise for shaders: four different patterns, one in each channel. */
export function noiseTexture(): THREE.DataTexture {
  if (noiseMap) return noiseMap;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0, i = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++, i += 4) {
      const u = x / SIZE;
      const v = y / SIZE;
      data[i] = fbm(u * 8, v * 8, 6, 61, 8) * 255;
      data[i + 1] = fbm(u * 8, v * 8, 6, 71, 8) * 255;
      data[i + 2] = Math.abs(2 * fbm(u * 8, v * 8, 6, 81, 8) - 1) * 255;
      data[i + 3] = noise(u * 128, v * 128, 91, 128) * 255;
    }
  }
  return (noiseMap = toTexture(data, false));
}

/** Leaf, needle and grass cut-outs, drawn on a transparent canvas. */
export function foliage(kind: 'leaf' | 'needle', colours: string[]): THREE.MeshStandardMaterial {
  const key = `${kind}-${colours.join()}`;
  let m = cache.get(key);
  if (m) return m;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const c = canvas.getContext('2d')!;
  const r = random(kind === 'leaf' ? 3 : 4);
  if (kind === 'leaf') {
    for (let i = 0; i < 190; i++) {
      const a = r(0, Math.PI * 2);
      const d = Math.sqrt(r()) * 100;
      c.save();
      c.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d);
      c.rotate(r(0, Math.PI * 2));
      c.fillStyle = colours[Math.floor(r(0, colours.length))];
      c.globalAlpha = 1;
      c.beginPath();
      c.moveTo(-15, 0);
      c.quadraticCurveTo(0, -10, 16, 0);
      c.quadraticCurveTo(0, 10, -15, 0);
      c.fill();
      c.strokeStyle = 'rgba(255,255,210,.22)';
      c.beginPath();
      c.moveTo(-13, 0);
      c.lineTo(14, 0);
      c.stroke();
      c.restore();
    }
  } else {
    c.lineCap = 'round';
    c.strokeStyle = '#3a2a1c';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(128, 254);
    c.lineTo(128, 20);
    c.stroke();
    for (let i = 0; i < 1100; i++) {
      const y = r(12, 246);
      const spread = 24 + (y / 256) * 92;
      const side = r() < 0.5 ? -1 : 1;
      const from = 128 + side * r(0, spread * 0.75);
      c.strokeStyle = colours[Math.floor(r(0, colours.length))];
      c.lineWidth = r(1.6, 3);
      c.beginPath();
      c.moveTo(from, y);
      c.lineTo(from + side * r(10, 25), y + r(3, 20) - 14);
      c.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85 });
  cache.set(key, m);
  return m;
}
