/**
 * Draws lit, detailed mountains from a generated height map.
 * The result repeats every WORLD pixels, so it can scroll forever.
 */
export const WORLD = 2048; // width of one repeat, in game pixels
export const RES = 2; // texture pixels per game pixel

export type RGB = [number, number, number];
/** x position, depth (how far back), height and radius of one mountain. */
export type Peak = [x: number, depth: number, height: number, radius: number];

export interface TerrainOptions {
  height: number; // canvas height in game pixels
  base: number; // y of the nearest edge
  seed: number;
  peaks: Peak[];
  rough: number; // height of the smaller hills
  detail: number; // how many bumps across one repeat
  carve: number; // 0 smooth, 1 sharp ridges
  tilt?: number; // how much further land rises on screen
  shape?: (height: number, u: number) => number;
  /** height, flatness (1 is flat), noise 0..1 */
  colour: (height: number, flat: number, noise: number) => RGB;
  sun: RGB;
  shade: RGB;
  haze: RGB;
  hazeFar: number;
  hazeLow: number; // mist along the bottom
}

const CELLS = 1024;
const DEPTH = 120;
const CELL = WORLD / CELLS;
const STEP = 4;

function hash(x: number, z: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function noise(x: number, z: number, period: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const x0 = ix % period;
  const x1 = (ix + 1) % period;
  const top = hash(x0, iz, seed) * (1 - sx) + hash(x1, iz, seed) * sx;
  const bottom = hash(x0, iz + 1, seed) * (1 - sx) + hash(x1, iz + 1, seed) * sx;
  return top * (1 - sz) + bottom * sz;
}

function layered(u: number, v: number, period: number, seed: number, octaves: number, ridged: boolean): number {
  let sum = 0;
  let size = 0.5;
  let total = 0;
  for (let o = 0; o < octaves; o++, period *= 2, size *= 0.5) {
    const n = noise(u * period, v * period, period, seed + o);
    sum += (ridged ? 1 - Math.abs(2 * n - 1) : n) * size;
    total += size;
  }
  return sum / total;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function paintTerrain(o: TerrainOptions): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const W = (canvas.width = WORLD * RES);
  const H = (canvas.height = o.height * RES);
  const ctx = canvas.getContext('2d')!;
  const tilt = o.tilt ?? 0.35;

  // 1. Height map.
  const land = new Float32Array(CELLS * DEPTH);
  const grain = new Float32Array(CELLS * DEPTH);
  for (let z = 0; z < DEPTH; z++) {
    const zw = z * STEP;
    for (let i = 0; i < CELLS; i++) {
      const u = i / CELLS;
      const v = zw / WORLD;
      const ridge = layered(u, v, o.detail, o.seed, 6, true);
      const soft = layered(u, v, o.detail, o.seed + 40, 4, false);
      let h = 0;
      for (const [px, pz, ph, pr] of o.peaks) {
        let dx = Math.abs(i * CELL - px);
        dx = Math.min(dx, WORLD - dx);
        const d = (Math.hypot(dx, (zw - pz) * 1.5) / pr) * (1 + (ridge - 0.6) * -0.9 * o.carve);
        if (d < 1) h = Math.max(h, ph * (1 - d) ** 1.12);
      }
      const n = mix(soft, ridge, o.carve);
      h = h * (0.86 + 0.2 * n) + o.rough * n;
      // Bring the land down to the base line at the front, so it never ends in a wall.
      const f = Math.min(1, z / 22);
      land[z * CELLS + i] = (o.shape ? o.shape(h, u) : h) * f * f * (3 - 2 * f);
      grain[z * CELLS + i] = layered(u, v, o.detail * 6, o.seed + 80, 3, false);
    }
  }

  // 2. Colour every point, lit by a sun on the left.
  const colours = new Float32Array(CELLS * DEPTH * 3);
  for (let z = 0; z < DEPTH; z++) {
    for (let i = 0; i < CELLS; i++) {
      const k = z * CELLS + i;
      const left = land[z * CELLS + ((i + CELLS - 1) % CELLS)];
      const right = land[z * CELLS + ((i + 1) % CELLS)];
      const front = land[Math.max(0, z - 1) * CELLS + i];
      const back = land[Math.min(DEPTH - 1, z + 1) * CELLS + i];
      const hx = (right - left) / (2 * CELL);
      const hz = (back - front) / (2 * STEP);
      const up = 1 / Math.hypot(hx, hz, 1);
      const light = Math.max(0, Math.min(1, (hx * 0.66 + hz * 0.3 + 0.62) * up * 0.95 + 0.08));
      const base = o.colour(land[k], up, grain[k]);
      const far = (z / DEPTH) * o.hazeFar;
      for (let c = 0; c < 3; c++) {
        const lit = base[c] * mix(o.shade[c] / 255, o.sun[c] / 255, light);
        colours[k * 3 + c] = mix(lit, o.haze[c], far);
      }
    }
  }

  // 3. Project it column by column, nearest land first.
  const image = ctx.createImageData(W, H);
  const px = image.data;
  for (let x = 0; x < W; x++) {
    const fx = (x / W) * CELLS;
    const i0 = Math.floor(fx);
    const i1 = (i0 + 1) % CELLS;
    const t = fx - i0;
    let filled = H;
    let previous = -1;
    let previousY = H;
    for (let z = 0; z < DEPTH; z++) {
      const a = z * CELLS + i0;
      const b = z * CELLS + i1;
      const y = (o.base - z * tilt - mix(land[a], land[b], t)) * RES;
      const from = Math.max(0, Math.ceil(y));
      if (from < filled) {
        const p = previous < 0 ? z : previous;
        for (let yy = filled - 1; yy >= from; yy--) {
          const s = previousY === y ? 1 : Math.min(1, Math.max(0, (previousY - yy) / (previousY - y)));
          const at = (yy * W + x) * 4;
          const low = Math.max(0, 1 - (o.base * RES - yy) / (150 * RES)) * o.hazeLow;
          for (let c = 0; c < 3; c++) {
            const near = mix(colours[(p * CELLS + i0) * 3 + c], colours[(p * CELLS + i1) * 3 + c], t);
            const here = mix(colours[a * 3 + c], colours[b * 3 + c], t);
            px[at + c] = mix(mix(near, here, s), o.haze[c], low);
          }
          px[at + 3] = 255;
        }
        filled = from;
        if (from > 0) { // soften the skyline
          const at = ((from - 1) * W + x) * 4;
          for (let c = 0; c < 3; c++) px[at + c] = mix(colours[a * 3 + c], colours[b * 3 + c], t);
          px[at + 3] = (from - y) * 255;
        }
      }
      previous = z;
      previousY = y;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
