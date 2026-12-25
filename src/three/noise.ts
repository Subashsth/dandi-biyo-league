export function random(seed: number): (from?: number, to?: number) => number {
  let s = seed >>> 0;
  return (from = 0, to = 1) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return from + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (to - from);
  };
}

function hash(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Smooth noise from 0 to 1. With a period it repeats, which textures need. */
export function noise(x: number, y: number, seed = 0, period = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const w = (v: number) => (period ? ((v % period) + period) % period : v);
  const [x0, x1, y0, y1] = [w(ix), w(ix + 1), w(iy), w(iy + 1)];
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
}

export function fbm(x: number, y: number, octaves: number, seed = 0, period = 0): number {
  let sum = 0;
  let size = 0.5;
  for (let i = 0; i < octaves; i++, size *= 0.5) {
    sum += noise(x, y, seed + i, period) * size;
    x *= 2;
    y *= 2;
    period *= 2;
  }
  return sum / (1 - 2 * size);
}

/** Sharp crests, each octave shaped by the one before. This is what makes noise look like mountains. */
export function ridged(x: number, y: number, octaves: number, seed = 0): number {
  let sum = 0;
  let size = 0.5;
  let previous = 1;
  let total = 0;
  for (let i = 0; i < octaves; i++, size *= 0.5) {
    const n = (1 - Math.abs(2 * noise(x, y, seed + i) - 1)) ** 2;
    sum += n * size * previous;
    total += size;
    previous = Math.min(1, n * 1.6);
    [x, y] = [x * 1.62 + y * 1.18, y * 1.62 - x * 1.18]; // turn each octave to hide the grid
  }
  return sum / total;
}

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
