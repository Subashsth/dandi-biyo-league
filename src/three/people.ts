import * as THREE from 'three';
import { noiseTexture } from './materials';
import { clamp, mix, noise, random, smooth } from './noise';

/**
 * People are sculpted from soft shapes, turned into one smooth mesh, and moved by bones.
 * Local space: metres, y up, facing +x, right hand on +z.
 */
type V = [number, number, number];
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const JOINTS = {
  hip: [0, 0.93, 0], waist: [0, 1.1, 0], neck: [0, 1.45, 0], crown: [0.01, 1.72, 0],
  shoulder: [0, 1.385, 0.165], elbow: [-0.01, 1.165, 0.335], wrist: [0.01, 0.98, 0.5], palm: [0.015, 0.905, 0.565],
  thigh: [0, 0.9, 0.085], knee: [0.012, 0.49, 0.1], ankle: [0, 0.085, 0.108], toe: [0.17, 0.035, 0.122],
} satisfies Record<string, V>;
const flip = (p: V, s: number): V => [p[0], p[1], p[2] * s];
const length = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const UPPER_ARM = length(JOINTS.shoulder, JOINTS.elbow);
const LOWER_ARM = length(JOINTS.elbow, JOINTS.wrist);
const THIGH = length(JOINTS.thigh, JOINTS.knee);
const SHIN = length(JOINTS.knee, JOINTS.ankle);

/** Bones: each is a segment. Side -1 is left, 1 is right. */
const BONES: { a: V; b: V; side: number }[] = [
  { a: JOINTS.hip, b: JOINTS.waist, side: 0 }, { a: JOINTS.waist, b: JOINTS.neck, side: 0 }, { a: JOINTS.neck, b: JOINTS.crown, side: 0 },
  ...[-1, 1].flatMap((s) => [
    { a: flip(JOINTS.shoulder, s), b: flip(JOINTS.elbow, s), side: s }, { a: flip(JOINTS.elbow, s), b: flip(JOINTS.wrist, s), side: s },
    { a: flip(JOINTS.wrist, s), b: flip(JOINTS.palm, s), side: s }, { a: flip(JOINTS.thigh, s), b: flip(JOINTS.knee, s), side: s },
    { a: flip(JOINTS.knee, s), b: flip(JOINTS.ankle, s), side: s }, { a: flip(JOINTS.ankle, s), b: flip(JOINTS.toe, s), side: s },
  ]),
];

type Part = 'skin' | 'shirt' | 'vest' | 'trousers' | 'shoe' | 'topi' | 'hair' | 'sash' | 'sari' | 'lip' | 'eye' | 'iris' | 'brow';
export interface Lump { d: (x: number, y: number, z: number) => number; part: Part; }

/** Distance to a cone with round ends. squash flattens it from front to back. */
export function cone(a: V, b: V, ra: number, rb: number, part: Part, squash = 1): Lump {
  const [ax, ay, az] = a;
  const [dx, dy, dz] = [b[0] - ax, b[1] - ay, b[2] - az];
  const l = dx * dx + dy * dy + dz * dz;
  return { part, d: (x, y, z) => {
    const px = (x - ax) * squash;
    const t = clamp((px * dx + (y - ay) * dy + (z - az) * dz) / l);
    return Math.hypot(px - dx * t, y - ay - dy * t, z - az - dz * t) - mix(ra, rb, t);
  } };
}

export function egg(c: V, r: V, part: Part): Lump {
  return { part, d: (x, y, z) => {
    const [px, py, pz] = [x - c[0], y - c[1], z - c[2]];
    const k0 = Math.hypot(px / r[0], py / r[1], pz / r[2]);
    const k1 = Math.hypot(px / r[0] ** 2, py / r[1] ** 2, pz / r[2] ** 2);
    return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(...r);
  } };
}

const softMin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

export interface Sculpt { lumps: Lump[]; soft: number; min: V; max: V; cell: number; carve?: (x: number, y: number, z: number) => number; detail?: (x: number, y: number, z: number) => number; repaint?: (x: number, y: number, z: number, part: Part) => Part; }
export interface Mesh { position: number[]; normal: number[]; index: number[]; part: Part[]; }

/** Turns the soft shapes into triangles ("surface nets"). */
export function sculpt(s: Sculpt): Mesh {
  const field = (x: number, y: number, z: number) => {
    let d = 9;
    for (const l of s.lumps) d = softMin(d, l.d(x, y, z), s.soft);
    if (s.carve) d = -softMin(-d, s.carve(x, y, z), 0.008);
    return s.detail ? d + s.detail(x, y, z) : d;
  };
  const [nx, ny, nz] = [0, 1, 2].map((i) => Math.ceil((s.max[i] - s.min[i]) / s.cell) + 1);
  const grid = new Float32Array(nx * ny * nz);
  const id = (x: number, y: number, z: number) => x + nx * (y + ny * z);
  // Work in blocks, and skip the ones that are clearly inside or outside.
  const B = 6;
  const margin = s.cell * B * 0.87 * 1.15 + s.soft + 0.012;
  for (let bz = 0; bz < nz; bz += B) for (let by = 0; by < ny; by += B) for (let bx = 0; bx < nx; bx += B) {
    const middle = field(s.min[0] + (bx + B / 2) * s.cell, s.min[1] + (by + B / 2) * s.cell, s.min[2] + (bz + B / 2) * s.cell);
    const skip = Math.abs(middle) > margin;
    for (let z = bz; z < Math.min(nz, bz + B); z++) for (let y = by; y < Math.min(ny, by + B); y++) for (let x = bx; x < Math.min(nx, bx + B); x++) {
      grid[id(x, y, z)] = skip ? middle : field(s.min[0] + x * s.cell, s.min[1] + y * s.cell, s.min[2] + z * s.cell);
    }
  }
  const out: Mesh = { position: [], normal: [], index: [], part: [] };
  const vertex = new Int32Array(grid.length).fill(-1);
  const e = s.cell * 0.6;
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    let [sx, sy, sz, n] = [0, 0, 0, 0];
    const corner = (i: number) => grid[id(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2))];
    for (let i = 0; i < 8; i++) for (const bit of [1, 2, 4]) {
      if (i & bit) continue;
      const a = corner(i);
      const b = corner(i | bit);
      if (a < 0 === b < 0) continue;
      const t = a / (a - b);
      sx += (i & 1) + (bit === 1 ? t : 0);
      sy += ((i >> 1) & 1) + (bit === 2 ? t : 0);
      sz += (i >> 2) + (bit === 4 ? t : 0);
      n++;
    }
    if (!n) continue;
    const p: V = [s.min[0] + (x + sx / n) * s.cell, s.min[1] + (y + sy / n) * s.cell, s.min[2] + (z + sz / n) * s.cell];
    vertex[id(x, y, z)] = out.part.length;
    out.position.push(...p);
    const g = v3(
      field(p[0] + e, p[1], p[2]) - field(p[0] - e, p[1], p[2]), field(p[0], p[1] + e, p[2]) - field(p[0], p[1] - e, p[2]),
      field(p[0], p[1], p[2] + e) - field(p[0], p[1], p[2] - e),
    ).normalize();
    out.normal.push(g.x, g.y, g.z);
    let best = 9;
    let part: Part = 'skin';
    for (const l of s.lumps) {
      const d = l.d(...p);
      if (d < best) [best, part] = [d, l.part];
    }
    out.part.push(s.repaint ? s.repaint(...p, part) : part);
  }
  const step = [1, nx, nx * ny];
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const i = id(x, y, z);
    for (let axis = 0; axis < 3; axis++) {
      const inside = grid[i] < 0;
      if (inside === grid[i + step[axis]] < 0) continue;
      const u = step[(axis + 1) % 3];
      const w = step[(axis + 2) % 3];
      const q = [vertex[i], vertex[i - u], vertex[i - u - w], vertex[i - w]];
      if (inside) out.index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
      else out.index.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  return out;
}

function headSculpt(woman: boolean): Sculpt {
  const y = 1.585;
  const lumps: Lump[] = [
    egg([0, y + 0.02, 0], [0.098, 0.112, 0.079], 'skin'), // skull
    egg([0.032, y - 0.045, 0], [0.062, 0.07, 0.056], 'skin'), // face and jaw
    egg([0.068, y - 0.102, 0], [0.022, 0.018, 0.024], 'skin'), // chin
    cone([0, y - 0.21, 0], [0.004, y - 0.06, 0], 0.057, 0.05, 'skin'),
    cone([0.09, y + 0.012, 0], [0.113, y - 0.03, 0], 0.008, 0.0125, 'skin'), // nose
    egg([0.1, y - 0.034, 0.011], [0.01, 0.007, 0.008], 'skin'), egg([0.1, y - 0.034, -0.011], [0.01, 0.007, 0.008], 'skin'),
    egg([0.083, y - 0.063, 0], [0.012, 0.0042, 0.021], 'lip'), egg([0.082, y - 0.071, 0], [0.012, 0.0048, 0.017], 'lip'),
  ];
  for (const s of [-1, 1]) {
    lumps.push(
      egg([0.006, y - 0.012, 0.082 * s], [0.018, 0.031, 0.009], 'skin'), // ear
      egg([0.07, y - 0.035, 0.036 * s], [0.026, 0.024, 0.02], 'skin'), // cheek
      cone([0.0905, y + 0.029, 0.014 * s], [0.075, y + 0.031, 0.05 * s], 0.0068, 0.005, 'brow'),
      cone([0.0885, y + 0.0165, 0.019 * s], [0.082, y + 0.0165, 0.043 * s], 0.0062, 0.0055, 'skin'), // upper eyelid
      cone([0.086, y - 0.0025, 0.021 * s], [0.081, y - 0.0015, 0.041 * s], 0.0045, 0.004, 'skin'), // lower eyelid
    );
  }
  if (woman) {
    lumps.push(egg([-0.022, y + 0.035, 0], [0.098, 0.113, 0.089], 'hair'), egg([-0.118, y - 0.03, 0], [0.045, 0.045, 0.05], 'hair'));
  } else {
    lumps.push(egg([-0.024, y + 0.012, 0], [0.089, 0.098, 0.084], 'hair'));
    // Dhaka topi: a soft cap, a little higher at the front.
    lumps.push({ part: 'topi', d: (x, yy, z) => {
      const h = yy - (y + 0.062) - x * 0.1;
      const r = 0.103 - clamp(h / 0.1) * 0.024;
      const side = (Math.hypot(x * 0.94, z * 1.17) - r) * 0.92;
      return Math.max(side, h - 0.088 - x * 0.16, -h);
    } });
  }
  return {
    lumps, soft: 0.0165, cell: 0.0047, min: [-0.18, y - 0.21, -0.12], max: [0.14, y + 0.19, 0.12],
    carve: (x, yy, z) => Math.hypot((x - 0.098) * 1.1, yy - (y + 0.008), (Math.abs(z) - 0.031) * 0.75) - 0.0125, // eye sockets
    repaint: (x, yy, _z, part) => (part === 'hair' && x > (woman ? 0.045 : 0.03) && yy < y + (woman ? 0.075 : 0.06) ? 'skin' : part),
  };
}

function bodySculpt(woman: boolean): Sculpt {
  const J = JOINTS;
  const lumps: Lump[] = [
    cone([0, 1.02, 0], [0, 1.3, 0], woman ? 0.122 : 0.138, woman ? 0.135 : 0.156, woman ? 'shirt' : 'vest', 1.32),
    cone([-0.006, 1.382, -0.115], [-0.006, 1.382, 0.115], 0.054, 0.054, 'shirt'),
    cone([-0.012, 1.4, -0.09], [-0.008, 1.45, 0], 0.036, 0.05, 'shirt'), cone([-0.012, 1.4, 0.09], [-0.008, 1.45, 0], 0.036, 0.05, 'shirt'),
    cone([-0.005, 1.38, 0], [0, 1.5, 0], 0.07, 0.052, 'skin'),
  ];
  if (woman) {
    lumps.push(
      cone([0, 0.96, 0], [0, 0.1, 0], 0.14, 0.215, 'sari', 1.15), // long skirt
      egg([0.05, 1.25, 0], [0.075, 0.075, 0.115], 'shirt'),
    );
  } else lumps.push(cone([0, 1, 0], [0, 0.66, 0], 0.142, 0.19, 'shirt', 1.12)); // daura hem
  for (const s of [-1, 1]) {
    lumps.push(
      cone(flip(J.shoulder, s), flip(J.elbow, s), 0.057, 0.046, 'shirt'),
      cone(flip(J.elbow, s), flip(J.wrist, s), 0.046, woman ? 0.028 : 0.036, woman ? 'skin' : 'shirt'),
      cone(flip(J.wrist, s), [0.012, 0.955, 0.52 * s], 0.026, 0.024, 'skin'),
      cone(flip([0, 0.075, 0.11], s), flip(J.toe, s), 0.046, 0.04, 'shoe'),
    );
    if (!woman) lumps.push(cone(flip(J.thigh, s), flip(J.knee, s), 0.093, 0.066, 'trousers'), cone(flip(J.knee, s), flip(J.ankle, s), 0.067, 0.043, 'trousers'));
  }
  return {
    lumps, soft: 0.024, cell: 0.0108, min: [-0.27, -0.03, -0.66], max: [0.28, 1.53, 0.66],
    // Folds in the cloth.
    detail: (x, y, z) => (y < 1.3 && y > 0.12 && Math.abs(z) < 0.3
      ? Math.sin(Math.atan2(z, x) * (woman ? 13 : 9) + y * 3) * 0.0062 * smooth(woman ? 1 : 0.98, 0.6, y) + (noise(x * 24, y * 15 + z * 24, 3) - 0.5) * 0.008 : 0),
    repaint: (x, y, z, part) => {
      if (woman) return part === 'shirt' && y > 1 && Math.abs(z) < 0.19 && z * 0.9 + (y - 1.2) * 0.75 > -0.035 && z * 0.9 + (y - 1.2) * 0.75 < 0.15 ? 'sari' : part;
      if (y > 0.965 && y < 1.03 && Math.abs(z) < 0.19) return 'sash';
      if (part === 'vest' && x > 0.06 && y > 1.12 && Math.abs(z) < (y - 1.12) * 0.24) return 'shirt'; // open collar
      if (part === 'trousers' && y > 0.655) return 'shirt';
      if (part === 'shirt' && y > 1.03 && Math.abs(z) < 0.165) return 'vest';
      return part;
    },
  };
}

/** A half-closed hand with separate fingers, ready to hold a stick. */
function handSculpt(s: number): Sculpt {
  const wrist = v3(...flip(JOINTS.wrist, s));
  const along = v3(...flip(JOINTS.palm, s)).sub(wrist).normalize();
  const grip = v3(1, 0, 0).addScaledVector(along, -along.x).normalize(); // the way the fingers curl
  const wide = v3().crossVectors(along, grip);
  const at = (a: number, w: number, g: number): V => {
    const p = wrist.clone().addScaledVector(along, a).addScaledVector(wide, w * s).addScaledVector(grip, g);
    return [p.x, p.y, p.z];
  };
  const lumps: Lump[] = [cone(at(-0.02, 0, 0), at(0.02, 0, 0), 0.024, 0.024, 'skin')];
  for (const w of [-0.022, -0.008, 0.008, 0.022]) {
    const long = 0.034 - Math.abs(w - 0.004) * 0.35;
    lumps.push(
      cone(at(0.02, w * 0.75, 0), at(0.082, w, 0), 0.0165, 0.0125, 'skin'), cone(at(0.082, w, 0), at(0.082 + long * 0.75, w, 0.02), 0.0108, 0.0098, 'skin'),
      cone(at(0.082 + long * 0.75, w, 0.02), at(0.082 + long * 0.35, w, 0.046), 0.0098, 0.0082, 'skin'),
    );
  }
  lumps.push(cone(at(0.022, -0.02, 0.006), at(0.052, -0.036, 0.026), 0.0145, 0.0112, 'skin'), cone(at(0.052, -0.036, 0.026), at(0.074, -0.026, 0.046), 0.0112, 0.0088, 'skin'));
  const c = at(0.05, 0, 0.015);
  return { lumps, soft: 0.0085, cell: 0.0052, min: [c[0] - 0.09, c[1] - 0.1, c[2] - 0.1], max: [c[0] + 0.1, c[1] + 0.1, c[2] + 0.1] };
}

interface Shape { geometry: THREE.BufferGeometry; part: Part[]; body: number; }
const shapes = new Map<string, Shape>();

/** simple uses larger triangles, for people who stand further away. */
function personShape(woman: boolean, simple: boolean): Shape {
  const key = `${woman}-${simple}`;
  const known = shapes.get(key);
  if (known) return known;
  const body = sculpt({ ...bodySculpt(woman), ...(simple ? { cell: 0.025 } : {}) });
  const head = sculpt({ ...headSculpt(woman), ...(simple ? { cell: 0.0105 } : {}) });
  const all: Mesh = { position: [...body.position], normal: [...body.normal], index: [...body.index], part: [...body.part] };
  const append = (m: Mesh) => {
    const base = all.part.length;
    for (const v of m.position) all.position.push(v);
    for (const v of m.normal) all.normal.push(v);
    for (const v of m.index) all.index.push(v + base);
    all.part.push(...m.part);
  };
  append(head);
  const handsFrom = all.part.length;
  for (const s of [-1, 1]) append(sculpt({ ...handSculpt(s), ...(simple ? { cell: 0.0105 } : {}) }));
  const handsTo = all.part.length;
  // Eyes are small balls inside the sockets.
  for (const s of [-1, 1]) {
    const ball = new THREE.SphereGeometry(0.0135, 20, 14).rotateZ(-Math.PI / 2);
    const p = ball.getAttribute('position');
    const part = Array.from({ length: p.count }, (_, i): Part => (p.getX(i) > 0.0088 ? 'iris' : 'eye'));
    ball.translate(0.0775, 1.5915, 0.031 * s);
    append({ position: [...p.array], normal: [...ball.getAttribute('normal').array], index: [...ball.getIndex()!.array], part });
  }

  const count = all.part.length;
  const bones = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [all.position[i * 3], all.position[i * 3 + 1], all.position[i * 3 + 2]];
    if (i >= handsFrom && i < handsTo) {
      const side = z > 0 ? 1 : 0;
      const k = smooth(0.985, 0.955, y);
      bones.set([5 + side * 6, 4 + side * 6, 0, 0], i * 4);
      weights.set([k, 1 - k, 0, 0], i * 4);
      continue;
    }
    if (i >= body.part.length) {
      const k = smooth(1.41, 1.47, y);
      bones.set([2, 1, 0, 0], i * 4);
      weights.set([k, 1 - k, 0, 0], i * 4);
      continue;
    }
    const hem = (all.part[i] === 'shirt' || all.part[i] === 'sari') && y < 1 && Math.abs(z) < 0.27;
    const list = BONES.map((b, id) => {
      if (b.side && Math.sign(z) !== b.side && Math.abs(z) > 0.05) return { id, w: 0 };
      if (hem && id > 2 && ![6, 7, 12, 13].includes(id)) return { id, w: 0 };
      const l: V = [b.b[0] - b.a[0], b.b[1] - b.a[1], b.b[2] - b.a[2]];
      const t = clamp(((x - b.a[0]) * l[0] + (y - b.a[1]) * l[1] + (z - b.a[2]) * l[2]) / (l[0] ** 2 + l[1] ** 2 + l[2] ** 2));
      const d = Math.hypot(x - b.a[0] - l[0] * t, y - b.a[1] - l[1] * t, z - b.a[2] - l[2] * t);
      const reach = id < 2 ? 0.62 : 1; // the torso is thick, so its bones reach further
      return { id, w: 1 / (d * reach + 0.012) ** (hem ? 2.4 : 6) };
    }).sort((a, b) => b.w - a.w).slice(0, 4);
    const total = list.reduce((sum, b) => sum + b.w, 0);
    list.forEach((b, k) => {
      bones[i * 4 + k] = b.id;
      weights[i * 4 + k] = b.w / total;
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(all.position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(all.normal, 3));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  geometry.setIndex(all.index);
  const shape = { geometry, part: all.part, body: body.part.length };
  shapes.set(key, shape);
  return shape;
}

export interface Look { woman?: boolean; skin: number; shirt: number; vest: number; trousers: number; topi: number; }

const CLOTH_PARTS = new Set<Part>(['shirt', 'vest', 'trousers', 'sash', 'sari', 'topi']);

/** Skin, woven cloth and hair each catch the light differently. The outfit is drawn per pixel, so its edges are clean. */
function personMaterial(look: Look): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const colours = { uShirt: { value: new THREE.Color(look.shirt) }, uVest: { value: new THREE.Color(look.vest) }, uSash: { value: new THREE.Color(look.topi) }, uSkin: { value: new THREE.Color(look.skin) } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, colours, { tNoise: { value: noiseTexture() } });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 kind; varying vec3 vKind; varying vec3 vRest; varying vec3 vRestN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = kind; vRest = position; vRestN = normal;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vKind; varying vec3 vRest; varying vec3 vRestN; uniform sampler2D tNoise; uniform vec3 uShirt, uVest, uSash, uSkin;
        vec4 around(float k) { vec3 w = pow(abs(normalize(vRestN)), vec3(4.0)); w /= w.x + w.y + w.z;
          return texture2D(tNoise, vRest.zy * k) * w.x + texture2D(tNoise, vRest.xz * k) * w.y + texture2D(tNoise, vRest.xy * k) * w.z; }
        float edge(float d) { return clamp(d / max(fwidth(d), 1e-5) + 0.5, 0.0, 1.0); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float cloth = smoothstep(0.35, 0.65, vKind.x), hair = smoothstep(0.35, 0.65, vKind.y);
        float across = abs(vRest.z);
        if (vKind.z > 0.5 && vKind.z < 1.5) { // daura, waistcoat and sash
          float v = (vRest.y - 1.12) * 0.24 - across;
          float vest = edge(vRest.y - 1.03) * edge(0.163 - across) * (1.0 - edge(v) * step(0.0, vRest.x) * step(1.12, vRest.y));
          diffuseColor.rgb = mix(uShirt, uVest, vest);
          float seam = max(smoothstep(0.006, 0.002, abs(v + 0.006)) * step(0.0, vRest.x) * step(1.1, vRest.y), smoothstep(0.005, 0.002, abs(across - 0.158)));
          diffuseColor.rgb = mix(diffuseColor.rgb, uSash, seam * vest * 0.8);
          diffuseColor.rgb = mix(diffuseColor.rgb, uSash, edge(vRest.y - 0.965) * edge(1.03 - vRest.y) * edge(0.19 - across));
        } else if (vKind.z > 1.5) { // blouse and sari
          float d = vRest.z * 0.9 + (vRest.y - 1.2) * 0.75;
          float band = max(edge(1.0 - vRest.y), edge(d + 0.035) * edge(0.15 - d) * edge(0.19 - across));
          vec3 gold = vec3(0.74, 0.5, 0.16);
          float border = max(edge(0.16 - vRest.y), step(1.0, vRest.y) * max(smoothstep(0.012, 0.009, abs(d + 0.024)), smoothstep(0.012, 0.009, abs(d - 0.139))));
          diffuseColor.rgb = mix(uShirt, mix(uVest, gold, border * 0.85), band);
        }
        float bare = edge(vRest.y - 1.448 + max(vRest.x, 0.0) * 0.42) * step(0.5, vKind.z) * edge(0.1 - across);
        diffuseColor.rgb = mix(diffuseColor.rgb, uSkin * 0.86, bare);
        cloth *= 1.0 - bare;
        vec4 folds = around(0.55), weave = around(8.0);
        diffuseColor.rgb *= mix(1.0, 0.8 + folds.b * 0.24 + weave.a * 0.14, cloth);
        diffuseColor.rgb *= mix(0.94 + around(2.6).r * 0.12, 1.0, max(cloth, hair));
        diffuseColor.rgb *= mix(1.0, 0.55 + texture2D(tNoise, vec2(atan(vRest.z, vRest.x) * 1.9, vRest.y * 0.4)).a * 0.95, hair);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(0.55, 0.92, cloth), 0.45, hair);')
      .replace('#include <normal_fragment_maps>', `
        float bump = folds.b * 0.0042 + folds.r * 0.003 + weave.a * 0.00022;
        vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
        vec3 r1 = cross(py, normal), r2 = cross(normal, px);
        float det = dot(px, r1) * faceDirection;
        vec3 bent = normalize(abs(det) * normal - sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2));
        normal = normalize(mix(normal, bent, cloth));`);
  };
  return m;
}

function paint(shape: Shape, look: Look): THREE.BufferAttribute {
  const p = shape.geometry.getAttribute('position');
  const colour = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  const base: Record<Part, number> = {
    skin: look.skin, shirt: look.shirt, vest: look.vest, trousers: look.trousers, shoe: 0x2a211e, topi: look.topi, hair: 0x14100f,
    sash: look.topi, sari: look.vest, lip: look.skin, eye: 0xe9e4dc, iris: 0x1b100b, brow: 0x17110f,
  };
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const part = shape.part[i];
    c.setHex(base[part]);
    if (part === 'lip') c.lerp(new THREE.Color(0x8c3b35), 0.5);
    if (part === 'topi') { // woven Dhaka pattern
      const a = Math.atan2(z, x) * 7;
      const zigzag = Math.abs(((a % 1) + 1) % 1 - 0.5) * 0.035;
      const h = (y - 1.63 + zigzag) / 0.021;
      if (Math.abs(((h % 1) + 1) % 1 - 0.5) < 0.16) c.lerp(new THREE.Color(Math.floor(h) % 2 ? 0xf0b23a : 0xf4f0e6), 0.85);
    }
    if (part === 'sari' && y < 0.16) c.lerp(new THREE.Color(0xe2b04a), 0.85); // gold border
    // Darker in folds and under the clothes, with a little natural variation.
    const k = 0.9 + noise(x * 40, y * 40 + z * 31, 5) * 0.2;
    const under = part === 'trousers' ? mix(0.45, 0.86, smooth(0.62, 0.45, y)) : part === 'skin' && y < 1.49 && y > 1.38 ? 0.72 : 1;
    colour.set([c.r * k * under, c.g * k * under, c.b * k * under], i * 3);
  }
  return new THREE.BufferAttribute(colour, 3);
}

/** Position of hands, feet and body in the person's own space. */
export interface Pose {
  hip: THREE.Vector3;
  lean: THREE.Vector3; // direction the spine points
  twist: number; // shoulders turned around the spine
  hand: [THREE.Vector3, THREE.Vector3]; // left, right
  foot: [THREE.Vector3, THREE.Vector3];
  look: THREE.Vector3; // point the face turns to
}

export const pose = (hip: V, lean: V, twist: number, left: V, right: V, footL: V, footR: V, look: V): Pose => ({
  hip: v3(...hip), lean: v3(...lean), twist, hand: [v3(...left), v3(...right)], foot: [v3(...footL), v3(...footR)], look: v3(...look),
});

export function mixPose(out: Pose, a: Pose, b: Pose, t: number): void {
  out.hip.lerpVectors(a.hip, b.hip, t);
  out.lean.lerpVectors(a.lean, b.lean, t);
  out.twist = mix(a.twist, b.twist, t);
  out.look.lerpVectors(a.look, b.look, t);
  for (const i of [0, 1]) {
    out.hand[i].lerpVectors(a.hand[i], b.hand[i], t);
    out.foot[i].lerpVectors(a.foot[i], b.foot[i], t);
  }
}

const basis = (from: THREE.Vector3, to: THREE.Vector3, hint: THREE.Vector3) => {
  const x = to.clone().sub(from).normalize();
  const z = v3().crossVectors(x, hint).normalize();
  return new THREE.Matrix4().makeBasis(x, v3().crossVectors(z, x), z);
};
const FORWARD = v3(1, 0, 0);
const UP = v3(0, 1, 0);
const REST = BONES.map((b, i) => basis(v3(...b.a), v3(...b.b), i === 8 || i === 14 ? UP : FORWARD).transpose());

export class Person {
  readonly mesh: THREE.SkinnedMesh;
  private bones = BONES.map(() => new THREE.Bone());

  constructor(look: Look, scale = 1, simple = false) {
    const shape = personShape(!!look.woman, simple);
    const geometry = shape.geometry.clone();
    geometry.setAttribute('color', paint(shape, look));
    geometry.setAttribute('kind', new THREE.Float32BufferAttribute(shape.part.flatMap((p, i) => {
      // The skin at the base of the neck joins the outfit, so the shader can draw a clean neckline.
      const collar = p === 'skin' && i < shape.body && shape.geometry.getAttribute('position').getY(i) > 1.3;
      const outfit = collar || p === 'shirt' || (look.woman ? p === 'sari' : p === 'vest' || p === 'sash');
      return [CLOTH_PARTS.has(p) || collar ? 1 : 0, p === 'hair' || p === 'brow' ? 1 : 0, outfit ? (look.woman ? 2 : 1) : 0];
    }), 3));
    this.mesh = new THREE.SkinnedMesh(geometry, personMaterial(look));
    this.mesh.add(...this.bones);
    this.mesh.bind(new THREE.Skeleton(this.bones, BONES.map((b) => new THREE.Matrix4().makeTranslation(-b.a[0], -b.a[1], -b.a[2]))), new THREE.Matrix4());
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.scale.setScalar(scale);
  }

  private set(i: number, from: THREE.Vector3, to: THREE.Vector3, hint: THREE.Vector3): void {
    this.bones[i].position.copy(from);
    this.bones[i].quaternion.setFromRotationMatrix(basis(from, to, hint).multiply(REST[i]));
  }

  apply(p: Pose): void {
    const up = p.lean.clone().normalize();
    const turned = v3(Math.cos(p.twist), 0, -Math.sin(p.twist));
    const side = v3().crossVectors(turned, up).normalize();
    const front = v3().crossVectors(up, side);
    const waist = p.hip.clone().addScaledVector(UP, 0.17 * 0.6).addScaledVector(up, 0.17 * 0.4);
    const neck = waist.clone().addScaledVector(up, 0.35);
    this.set(0, p.hip, waist, FORWARD.clone().lerp(front, 0.35));
    this.set(1, waist, neck, front);

    const gaze = p.look.clone().sub(neck).normalize();
    gaze.y = clamp(gaze.y, -0.55, 0.75);
    const headUp = UP.clone().addScaledVector(up, 0.5).addScaledVector(v3(gaze.x, 0, gaze.z).normalize(), -gaze.y * 0.9).normalize();
    this.set(2, neck, neck.clone().addScaledVector(headUp, 0.27), gaze);

    [-1, 1].forEach((s, k) => {
      const at = 3 + k * 6;
      const shoulder = neck.clone().addScaledVector(up, -0.065).addScaledVector(side, 0.165 * s);
      const hand = p.hand[k];
      const wristGoal = hand.clone().addScaledVector(hand.clone().sub(shoulder).normalize(), -0.07);
      const [elbow, wrist] = bend(shoulder, wristGoal, UPPER_ARM, LOWER_ARM, v3(-0.45, -0.75, 0).addScaledVector(side, 0.55 * s));
      const out = side.clone().multiplyScalar(s).add(front);
      this.set(at, shoulder, elbow, out);
      this.set(at + 1, elbow, wrist, out);
      this.set(at + 2, wrist, wrist.clone().add(wrist.clone().sub(elbow)), out);

      const thigh = p.hip.clone().add(v3(0, -0.03, 0.085 * s));
      const [knee, ankle] = bend(thigh, p.foot[k].clone().add(v3(0, 0.085, 0)), THIGH, SHIN, v3(1, 0.1, 0.22 * s));
      this.set(at + 3, thigh, knee, FORWARD);
      this.set(at + 4, knee, ankle, FORWARD);
      const drop = clamp(p.foot[k].y * 1.6, 0, 0.6);
      this.set(at + 5, ankle, ankle.clone().add(v3(0.17 * (1 - drop * 0.4), -0.05 - drop * 0.12, 0.014 * s)), UP);
    });
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.skeleton.dispose();
  }
}

/** Two-bone reach: where the middle joint goes, and how far the end really gets. */
function bend(a: THREE.Vector3, goal: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
  const dir = goal.clone().sub(a);
  const d = clamp(dir.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.996);
  dir.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  return [
    a.clone().addScaledVector(dir, along).addScaledVector(out, Math.sqrt(Math.max(0, l1 * l1 - along * along))),
    a.clone().addScaledVector(dir, d),
  ];
}

const SKIN = [0xa86f4a, 0x8f5a3a, 0xb98058, 0x7d4d32];
const CLOTH = [0x9c2f2c, 0xc98a2a, 0x2f6f6a, 0x7a3560, 0x37598f, 0xb05a24, 0x4a7a48, 0xb5526d];

export function villager(seed: number): Person {
  const r = random(seed * 977 + 5);
  const pick = (list: number[]) => list[Math.floor(r(0, list.length))];
  const woman = r() < 0.5;
  return new Person({
    woman, skin: pick(SKIN), shirt: woman ? pick(CLOTH) : pick([0xd8d2c4, 0xb9c3c9, 0xcdbf9f]), vest: pick(CLOTH),
    trousers: pick([0xcfc8b8, 0x4a4a4f, 0x6b6257]), topi: pick([0x9c2f2c, 0x37598f, 0x3a3a40, 0x4a7a48]),
  }, r() < 0.25 ? r(0.66, 0.78) : r(0.94, 1.04), true);
}

/** Relaxed standing pose. arms: 0 at the side, 1 in the air. */
export function standing(out: Pose, time: number, arms: number, jump: number): void {
  const s = Math.sin(time * 1.3) * 0.012;
  const wave = Math.sin(time * 9) * 0.07 * arms;
  out.hip.set(0, 0.915 + jump + s * 0.3, s);
  out.lean.set(0.02, 1, s * 1.4);
  out.twist = s * 2;
  out.look.set(6, 1.55 + arms * 0.5, 0.6);
  [-1, 1].forEach((side, i) => {
    out.hand[i].set(mix(0.1, 0.16, arms), mix(0.83, 1.93, arms) + jump + wave * side, side * mix(0.25, 0.3, arms));
    out.foot[i].set(side * 0.03, jump * 0.85, side * 0.11);
  });
}

/** Running and catching, for fielders. */
export function fielding(out: Pose, phase: number, run: number, reach: number): void {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const breathe = Math.sin(phase * 0.8) * 0.012 * (1 - run);
  out.hip.set(0, mix(0.8, 0.89, run) + Math.abs(c) * 0.05 * run + reach * 0.09 + breathe, 0);
  out.lean.set(mix(0.4, 0.26, run) * (1 - reach), 1, 0);
  out.twist = s * 0.3 * run;
  out.look.set(5, 1.2 + reach * 3.5, 0);
  [-1, 1].forEach((side, i) => {
    const k = side * s;
    const ready = v3(0.36, 0.98, side * 0.17);
    const swing = v3(0.14 - k * 0.3, 1.04 + Math.max(0, -k) * 0.17, side * 0.23);
    out.hand[i].copy(ready).lerp(swing, run).lerp(v3(0.3, 1.86, side * 0.065), reach);
    out.foot[i].set(mix(0.02, k * 0.44, run), Math.max(0, side * c) * 0.3 * run, side * mix(0.21, 0.09, run));
  });
}
