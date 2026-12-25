import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { foliage, material, plain } from './materials';
import { random } from './noise';

type Mat = THREE.Material;

/** Texture coordinates measured in metres, so bricks are the same size on every wall. */
function worldUv(g: THREE.BufferGeometry, size: number): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.computeVertexNormals();
  const p = flat.getAttribute('position');
  const n = flat.getAttribute('normal');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const [nx, ny, nz] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    const flatTop = ny > 0.96;
    uv[i * 2] = (flatTop ? x : nx > nz ? z : x) / size;
    uv[i * 2 + 1] = (flatTop ? z : y / Math.max(0.35, Math.sqrt(1 - ny * ny))) / size;
  }
  flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return flat;
}

/** Four-sided block that can be narrower at the top: walls, plinths and roofs. */
function taper(w: number, d: number, tw: number, td: number, h: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const top = p.getY(i) > 0;
    p.setXYZ(i, p.getX(i) * (top ? tw : w), top ? h : 0, p.getZ(i) * (top ? td : d));
  }
  return g;
}

/** Collects many small parts and joins them, one mesh per material, so drawing stays fast. */
export class Builder {
  private parts = new Map<Mat, THREE.BufferGeometry[]>();
  private origin = new THREE.Matrix4();

  /** Everything added next is placed relative to this point. */
  at(x: number, y: number, z: number, turn = 0): this {
    this.origin.makeRotationY(turn).setPosition(x, y, z);
    return this;
  }

  add(mat: Mat, g: THREE.BufferGeometry, x = 0, y = 0, z = 0, size = 0): this {
    let part = size ? worldUv(g, size) : g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(part.attributes)) if (!['position', 'normal', 'uv'].includes(name)) part.deleteAttribute(name);
    part = part.translate(x, y, z).applyMatrix4(this.origin);
    const list = this.parts.get(mat);
    if (list) list.push(part);
    else this.parts.set(mat, [part]);
    return this;
  }

  block(mat: Mat, w: number, h: number, d: number, x: number, y: number, z: number, size = 2, tw = w, td = d): this {
    return this.add(mat, taper(w, d, tw, td, h), x, y, z, size);
  }

  round(mat: Mat, bottom: number, top: number, h: number, x: number, y: number, z: number, size = 0, sides = 16): this {
    return this.add(mat, new THREE.CylinderGeometry(top, bottom, h, sides).translate(0, h / 2, 0), x, y, z, size);
  }

  ball(mat: Mat, r: number, x: number, y: number, z: number, sy = 1): this {
    return this.add(mat, new THREE.SphereGeometry(r, 22, 14).scale(1, sy, 1), x, y, z);
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    for (const [mat, list] of this.parts) {
      const mesh = new THREE.Mesh(mergeGeometries(list), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      list.forEach((g) => g.dispose());
    }
    return group;
  }
}

const dark = () => plain(0x15100d, 0.35);
const lamp = () => plain(0xffb45a, 0.6, 0, 0.7);
const gold = () => plain(0xd79a33, 0.32, 0.9);

/** Window or door on a wall that faces +z. */
function opening(b: Builder, frame: Mat, x: number, y: number, z: number, w: number, h: number, lit = false): void {
  b.block(lit ? lamp() : dark(), w, h, 0.05, x, y, z + 0.01);
  for (const s of [-1, 1]) b.block(frame, 0.1, h + 0.1, 0.16, x + (s * w) / 2, y, z + 0.04, 1);
  b.block(frame, w + 0.5, 0.12, 0.24, x, y + h, z + 0.06, 1).block(frame, w + 0.42, 0.1, 0.24, x, y - 0.08, z + 0.06, 1);
  b.block(frame, 0.05, h, 0.08, x, y, z + 0.05, 1).block(frame, w, 0.05, 0.08, x, y + h / 2, z + 0.05, 1);
}

function hipRoof(b: Builder, mat: Mat, w: number, d: number, h: number, y: number, ridge: number, topD = 0.15): void {
  b.block(material('wood', 0x8a6a52), w, 0.12, d, 0, y - 0.1, 0, 1.4);
  b.block(mat, w + 0.1, h, d + 0.1, 0, y, 0, 2.2, ridge, topD);
}

export function newarHouse(b: Builder, w: number, d: number, floors: number, seed: number): void {
  const r = random(seed);
  const wood = material('wood', 0x9a7a62);
  const h = floors * 2.7 + 0.3;
  b.block(material('stone'), w + 0.25, 0.4, d + 0.25, 0, 0, 0);
  b.block(material('brick', [0xffffff, 0xf0ddd2, 0xe2cbbd][seed % 3]), w, h, d, 0, 0.3, 0, 2.1);
  const n = Math.max(2, Math.round(w / 2.3));
  for (let f = 0; f < floors; f++) {
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w * (i + 0.5)) / n;
      if (f === 0) opening(b, wood, x, 0.4, d / 2, 1.05, 2, r() < 0.2);
      else opening(b, wood, x, f * 2.7 + 0.95, d / 2, 0.85, 1.25, r() < 0.25);
    }
    if (f) b.block(wood, w + 0.12, 0.14, d + 0.12, 0, f * 2.7 + 0.3, 0, 1.4);
  }
  // Struts under the deep eaves.
  for (let i = 0; i <= n; i++) {
    const g = new THREE.BoxGeometry(0.1, 1.25, 0.1).rotateX(0.75);
    b.add(wood, g, -w / 2 + (w * i) / n, h - 0.25, d / 2 + 0.42);
  }
  hipRoof(b, material('roof'), w + 1.9, d + 1.9, 2, h + 0.3, w * 0.72);
}

export function pagoda(b: Builder, tiers: number, steps: number, base: number): void {
  const wood = material('wood', 0x9a6a4a);
  const brick = material('brick', 0xf2ddd0);
  const plinth = base + steps * 1.7;
  for (let i = 0; i < steps; i++) {
    const w = plinth - i * 1.7;
    b.block(material('brick', 0xdcc4b6), w, 0.95, w, 0, i, 0, 2.1).block(material('stone', 0xe5d2c0), w + 0.14, 0.12, w + 0.14, 0, i + 0.92, 0);
  }
  for (let i = 0; i < steps * 4; i++) b.block(material('stone', 0xd8c3b2), 2.3, 0.26, 0.5, 0, i * 0.25, plinth / 2 + 0.95 - (i * 0.85) / 4);
  for (let i = 0; i < steps; i++) for (const s of [-1, 1]) {
    b.block(material('stone'), 0.6, 1.05, 0.6, s * 1.7, i + 1, plinth / 2 - i * 0.85 - 0.5, 2, 0.42, 0.42).ball(material('stone'), 0.27, s * 1.7, i + 2.2, plinth / 2 - i * 0.85 - 0.5);
  }
  let y = steps;
  for (let i = 0; i < tiers; i++) {
    const k = 1 - i / (tiers + 1.3);
    const w = base * 0.68 * k;
    const h = i ? 1.9 : 3.4;
    b.block(brick, w, h, w, 0, y, 0, 2.1);
    if (!i) {
      for (const x of [-w * 0.3, 0, w * 0.3]) opening(b, wood, x, y + 0.2, w / 2, 1, 2.2, x === 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.block(wood, 0.28, h, 0.28, sx * (w / 2 + 1), y, sz * (w / 2 + 1), 1);
    } else opening(b, wood, 0, y + 0.45, w / 2, Math.min(1.4, w * 0.4), 0.9);
    const roof = w + 3.6 * k + 1.1;
    for (let q = 0; q < 4; q++) for (const x of [-0.42, -0.14, 0.14, 0.42]) {
      const g = new THREE.BoxGeometry(0.1, 1.45 * k + 0.25, 0.1).rotateX(0.85).translate(x * w, y + h - 0.42 * k - 0.1, w / 2 + 0.55 * k).rotateY((q * Math.PI) / 2);
      b.add(gold(), g);
    }
    hipRoof(b, material('roof'), roof, roof, 1.65 * k + 0.5, y + h, w * 0.72, w * 0.72);
    y += h + 1.65 * k + 0.4;
  }
  b.round(gold(), 0.5, 0.28, 0.6, 0, y, 0).ball(gold(), 0.36, 0, y + 0.85, 0).round(gold(), 0.17, 0.01, 1.7, 0, y + 1.1, 0);
}

export function thatchedHut(b: Builder, w: number, d: number, seed: number): void {
  const wood = material('wood', 0xb59a80);
  b.block(material('mud', 0xb99c80), w + 0.7, 0.28, d + 0.9, 0, 0, 0.1);
  b.block(material('mud'), w, 2.25, d, 0, 0.2, 0, 2.6);
  b.block(plain(0xe9dcc4, 0.95), w + 0.02, 0.16, d + 0.02, 0, 0.75, 0);
  opening(b, wood, 0, 0.28, d / 2, 0.95, 1.65);
  opening(b, wood, w * 0.32, 1.05, d / 2, 0.55, 0.55);
  opening(b, wood, -w * 0.32, 1.05, d / 2, 0.55, 0.55, seed % 2 === 0);
  // Tharu wall painting.
  for (let i = 0; i < 9; i++) b.add(plain(i % 2 ? 0x8c3322 : 0xe9dcc4, 0.95), new THREE.CircleGeometry(0.09, 10), -w * 0.44 + i * w * 0.11, 0.52, d / 2 + 0.012);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.round(wood, 0.07, 0.06, 2.1, sx * (w / 2 + 0.55), 0, sz * (d / 2 + 0.6));
  b.block(material('thatch', 0xc7b79a), w + 1.7, 0.3, d + 1.9, 0, 2, 0, 1.8, w + 1.6, d + 1.7);
  b.block(material('thatch'), w + 1.65, 1.95, d + 1.75, 0, 2.26, 0, 1.8, w * 0.62, 0.3);
  b.round(wood, 0.05, 0.05, w * 0.66, 0, 4.2, 0);
}

export function lodge(b: Builder, w: number, d: number, floors: number, roof: number, seed: number): void {
  const frame = plain(roof, 0.6);
  const h = floors * 2.6;
  b.block(material('stone', 0xf0ece6), w, h + 0.3, d, 0, -0.3, 0, 2.6);
  const n = Math.max(2, Math.round(w / 1.9));
  for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) {
    const x = -w / 2 + (w * (i + 0.5)) / n;
    if (f === 0 && i === Math.floor(n / 2)) opening(b, frame, x, 0.05, d / 2, 0.95, 2);
    else opening(b, frame, x, f * 2.6 + 0.8, d / 2, 0.95, 1.15, (seed + i * 3 + f) % 4 === 0);
  }
  b.block(material('metal', roof), w + 1.1, 1.7, d + 1.3, 0, h, 0, 3, w + 0.9, 0.2);
  b.block(plain(0xf2f6fb, 0.75), w + 1, 1.62, d + 1, 0, h + 0.22, 0, 3, w + 0.8, 0.4); // snow on the roof
  b.block(material('stone'), 0.5, 1.5, 0.5, w * 0.3, h + 0.8, 0);
}

export function flatHouse(b: Builder, w: number, d: number, floors: number, colour: number, seed: number): void {
  const wood = material('wood', 0x7a5844);
  const h = floors * 2.6 + 0.4;
  b.block(material('plaster', colour), w, h, d, 0, 0, 0, 3.4, w * 0.95, d * 0.95);
  const n = Math.max(1, Math.round(w / 2.4));
  for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) {
    const x = (-w / 2 + (w * (i + 0.5)) / n) * 0.96;
    const y = f * 2.6 + 0.9;
    const z = (d / 2) * (1 - (0.05 * y) / h);
    b.block(plain(0x1f1614, 0.8), 1.25, 1.55, 0.06, x, y - 0.12, z, 2, 1, 0.06);
    opening(b, wood, x, y, z + 0.03, 0.75, 1.1, (seed + i + f) % 4 === 0);
    b.block(plain(0x9c3b2e, 0.8), 1.25, 0.14, 0.32, x, y + 1.25, z + 0.08);
  }
  b.block(plain(0x4c2a22, 0.95), w * 0.97, 0.5, d * 0.97, 0, h - 0.05, 0);
  // Firewood stacked along the roof edge.
  const r = random(seed);
  for (let i = 0; i < w * 2.6; i++) {
    b.add(wood, new THREE.CylinderGeometry(0.07, 0.07, r(0.5, 0.8), 6).rotateX(Math.PI / 2), -w * 0.46 + i * 0.36, h + 0.5 + r(0, 0.13), d * 0.45);
  }
}

export function chorten(b: Builder, scale: number, striped: boolean): void {
  const white = material('plaster', 0xffffff);
  const red = material('plaster', 0xb2513a);
  const s = scale;
  for (let i = 0; i < 5; i++) b.block(striped && i % 2 === 0 ? red : white, (3.4 - i * 0.36) * s, 0.42 * s, (3.4 - i * 0.36) * s, 0, i * 0.42 * s, 0, 3);
  b.round(white, 0.9 * s, 1.08 * s, 0.8 * s, 0, 2.1 * s, 0, 0, 24).ball(white, 1.08 * s, 0, 2.9 * s, 0, 0.72);
  b.block(plain(0xc99136, 0.55, 0.4), 0.78 * s, 0.55 * s, 0.78 * s, 0, 3.55 * s, 0);
  for (let i = 0; i < 9; i++) b.round(gold(), (0.34 - i * 0.03) * s, (0.32 - i * 0.03) * s, 0.13 * s, 0, (4.1 + i * 0.16) * s, 0);
  b.round(gold(), 0.42 * s, 0.42 * s, 0.05 * s, 0, 5.55 * s, 0).ball(gold(), 0.13 * s, 0, 5.75 * s, 0);
}

/** Painted surfaces that need a drawing: the watching eyes and the saffron petals of the stupa. */
function drawn(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void, rough: number): THREE.MeshStandardMaterial {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map, roughness: rough });
}
let stupaPaint: { eyes: THREE.Material; dome: THREE.Material } | null = null;

function paintStupa(): { eyes: THREE.Material; dome: THREE.Material } {
  if (stupaPaint) return stupaPaint;
  const eyes = drawn(512, 384, (c) => {
    c.fillStyle = '#d9a336';
    c.fillRect(0, 0, 512, 384);
    c.fillStyle = 'rgba(120,70,10,.18)';
    for (let i = 0; i < 9; i++) c.fillRect(0, i * 44, 512, 3);
    for (const s of [-1, 1]) {
      const x = 256 + s * 118;
      const path = (draw: () => void, fill: string) => { c.fillStyle = fill; c.beginPath(); draw(); c.fill(); };
      // Long almond eye, half closed.
      path(() => { c.moveTo(x - 92, 178); c.quadraticCurveTo(x, 112, x + 92, 178); c.quadraticCurveTo(x, 226, x - 92, 178); }, '#fbf8f0');
      path(() => c.arc(x, 166, 31, 0, Math.PI * 2), '#1f4f9c');
      path(() => c.arc(x, 166, 14, 0, Math.PI * 2), '#0b0d14');
      c.lineCap = 'round';
      c.strokeStyle = '#16203a';
      c.lineWidth = 15;
      c.beginPath();
      c.moveTo(x - 98, 176);
      c.quadraticCurveTo(x, 104, x + 98, 176);
      c.stroke();
      c.strokeStyle = '#b2262b';
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(x - 86, 188);
      c.quadraticCurveTo(x, 238, x + 86, 188);
      c.stroke();
      c.strokeStyle = '#1f4f9c';
      c.lineWidth = 17;
      c.beginPath();
      c.moveTo(x - 98, 104);
      c.quadraticCurveTo(x, 30, x + 98, 104);
      c.stroke();
    }
    // The curl in the middle is the Nepali number one.
    c.strokeStyle = '#b2262b';
    c.lineWidth = 15;
    c.beginPath();
    c.arc(256, 246, 23, -0.4, Math.PI * 1.45);
    c.stroke();
    c.beginPath();
    c.moveTo(276, 236);
    c.quadraticCurveTo(296, 300, 238, 342);
    c.stroke();
    c.fillStyle = '#b2262b';
    c.beginPath();
    c.arc(256, 90, 12, 0, Math.PI * 2);
    c.fill();
  }, 0.5);
  const dome = drawn(2048, 512, (c) => {
    c.fillStyle = '#f3f0e8';
    c.fillRect(0, 0, 2048, 512);
    const r = random(8);
    for (let i = 0; i < 500; i++) {
      c.fillStyle = `rgba(110,100,84,${r(0.02, 0.08)})`;
      c.fillRect(r(0, 2048), r(0, 512), r(2, 7), r(30, 170));
    }
    c.strokeStyle = '#dd9f3a';
    for (let i = 0; i < 16; i++) for (const [size, width] of [[128, 15], [86, 9]]) {
      c.lineWidth = width;
      c.beginPath();
      c.arc(i * 128 + 64, 210, size * 0.52, 0, Math.PI);
      c.stroke();
    }
  }, 0.85);
  return (stupaPaint = { eyes, dome });
}

/** Great white stupa with watching eyes, a golden spire and lines of prayer flags. */
export function stupa(b: Builder, s: number): void {
  const white = material('plaster', 0xffffff);
  const paint = paintStupa();
  // Stepped base with corners cut in, like a mandala.
  for (let i = 0; i < 3; i++) {
    const w = (17 - i * 2.4) * s;
    const h = 1.15 * s;
    b.block(white, w, h, w * 0.72, 0, i * h, 0, 4).block(white, w * 0.72, h, w, 0, i * h, 0, 4);
    b.block(plain(0xc9743c, 0.85), w + 0.12, 0.14 * s, w * 0.72 + 0.12, 0, (i + 0.86) * h, 0).block(plain(0xc9743c, 0.85), w * 0.72 + 0.12, 0.14 * s, w + 0.12, 0, (i + 0.86) * h, 0);
  }
  const y = 3.45 * s;
  b.round(white, 5.5 * s, 5.4 * s, 0.7 * s, 0, y, 0, 4, 48);
  // Small niches with prayer wheels around the drum.
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    b.round(gold(), 0.17 * s, 0.17 * s, 0.42 * s, Math.cos(a) * 5.52 * s, y + 0.12 * s, Math.sin(a) * 5.52 * s, 0, 8);
  }
  b.add(paint.dome, new THREE.SphereGeometry(5.3 * s, 64, 26, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.8, 1), 0, y + 0.7 * s, 0);
  const top = y + 4.75 * s;
  const w = 2.3 * s;
  b.block(gold(), w, 1.75 * s, w, 0, top, 0);
  for (let i = 0; i < 4; i++) b.add(paint.eyes, new THREE.PlaneGeometry(w * 0.99, 1.72 * s).translate(0, top + 0.875 * s, w / 2 + 0.02).rotateY((i * Math.PI) / 2));
  b.block(gold(), w * 1.24, 0.16 * s, w * 1.24, 0, top + 1.75 * s, 0);
  for (let i = 0; i < 13; i++) b.block(gold(), (2.05 - i * 0.135) * s, 0.24 * s, (2.05 - i * 0.135) * s, 0, top + (1.92 + i * 0.255) * s, 0, 0, (1.98 - i * 0.135) * s, (1.98 - i * 0.135) * s);
  const tip = top + 5.25 * s;
  b.round(gold(), 0.85 * s, 0.75 * s, 0.13 * s, 0, tip, 0, 0, 24).round(gold(), 0.1 * s, 0.06 * s, 1.1 * s, 0, tip, 0).ball(gold(), 0.26 * s, 0, tip + 1.2 * s, 0, 1.4);
  const cloth = [0x2c62a8, 0xf0eee6, 0xb8322c, 0x2f7d4c, 0xe0a92c].map((colour) => {
    const m = new THREE.MeshStandardMaterial({ color: colour, side: THREE.DoubleSide, roughness: 0.9 });
    return m;
  });
  for (let line = 0; line < 12; line++) {
    const a = (line / 12) * Math.PI * 2 + 0.13;
    for (let i = 1; i < 34; i++) {
      const t = i / 34;
      const out = t * 11.5 * s;
      const h = tip * (1 - t) + 1.2 - Math.sin(t * Math.PI) * 2.1 * s;
      const g = new THREE.PlaneGeometry(0.36 * s, 0.3 * s).translate(0, -0.15 * s, 0).rotateX(((i * 37) % 11) * 0.05 - 0.25).rotateY(-a).translate(Math.cos(a) * out, h, Math.sin(a) * out);
      b.add(cloth[i % 5], g);
    }
  }
}

/** Dharahara, the tall white tower. */
export function tower(b: Builder, height: number): void {
  const white = material('plaster', 0xffffff);
  b.round(material('stone'), 4.4, 4.2, 0.6, 0, 0, 0, 3, 8).round(material('stone'), 3.6, 3.4, 0.6, 0, 0.6, 0, 3, 8);
  b.round(white, 2.5, 1.65, height, 0, 1.2, 0, 4, 28);
  for (let i = 1; i < 9; i++) {
    const t = i / 9;
    const r = 2.5 - 0.85 * t;
    b.round(white, r + 0.13, r + 0.13, 0.16, 0, 1.2 + height * t, 0, 4, 28);
    for (let k = 0; k < 4; k++) b.add(dark(), new THREE.BoxGeometry(0.42, 0.95, 0.12).translate(0, 1.2 + height * (t - 0.055), r + 0.02).rotateY((k * Math.PI) / 2 + 0.5));
  }
  const y = 1.2 + height;
  b.round(white, 2.3, 2.3, 0.25, 0, y, 0, 4, 28);
  for (let k = 0; k < 20; k++) b.round(white, 0.05, 0.05, 0.85, Math.cos(k * 0.314) * 2.15, y + 0.25, Math.sin(k * 0.314) * 2.15, 0, 6);
  b.round(white, 1.3, 1.25, 2.1, 0, y + 0.25, 0, 4, 24).ball(plain(0x9a7a4a, 0.4, 0.7), 1.42, 0, y + 2.35, 0, 0.85).round(gold(), 0.2, 0.02, 2.6, 0, y + 3.4, 0);
}

/** Painted concrete house of the modern city, with balconies and a water tank. */
export function cityHouse(b: Builder, w: number, d: number, floors: number, colour: number, seed: number): void {
  const r = random(seed + 50);
  const h = floors * 2.8;
  const trim = plain(0xe9e4da, 0.85);
  b.block(material('plaster', colour), w, h, d, 0, 0, 0, 4);
  const n = Math.max(2, Math.round(w / 2.4));
  for (let f = 0; f < floors; f++) {
    b.block(trim, w + 0.3, 0.16, d + 0.3, 0, f * 2.8 + 2.72, 0);
    if (f === 0) {
      // Shop shutters and signboards at street level.
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (w * (i + 0.5)) / n;
        b.block(material('metal', [0x4c7a9c, 0x5e8a6a, 0x9a9c9e][(seed + i) % 3]), (w / n) * 0.78, 2, 0.08, x, 0.08, d / 2 + 0.02, 1.6);
        b.block(plain([0xb8322c, 0x1f5c9c, 0xe0a92c, 0x2f7d4c][(seed * 3 + i) % 4], 0.6), (w / n) * 0.86, 0.46, 0.14, x, 2.16, d / 2 + 0.08);
      }
      continue;
    }
    for (let i = 0; i < n; i++) opening(b, trim, -w / 2 + (w * (i + 0.5)) / n, f * 2.8 + 0.75, d / 2, 1.15, 1.4, r() < 0.2);
    if ((f + seed) % 2) {
      b.block(trim, w * 0.62, 0.14, 1.1, 0, f * 2.8 - 0.04, d / 2 + 0.5);
      for (let i = 0; i <= 12; i++) b.round(plain(0x3a4148, 0.5, 0.5), 0.022, 0.022, 0.95, (i / 12 - 0.5) * w * 0.6, f * 2.8 + 0.1, d / 2 + 1, 0, 5);
      b.block(plain(0x3a4148, 0.5, 0.5), w * 0.61, 0.05, 0.05, 0, f * 2.8 + 1.03, d / 2 + 1);
    }
  }
  for (const s of [-1, 1]) b.block(trim, w + 0.3, 0.75, 0.16, 0, h + 0.05, s * (d / 2 + 0.05)).block(trim, 0.16, 0.75, d, s * (w / 2 + 0.05), h + 0.05, 0);
  b.block(material('plaster', colour), 2.4, 2.1, 2.4, -w * 0.22, h, -d * 0.15, 4);
  b.round(plain(0x17191c, 0.55), 0.62, 0.62, 1.25, w * 0.25, h + 0.65, 0, 0, 16).round(plain(0x17191c, 0.55), 0.62, 0.2, 0.2, w * 0.25, h + 1.9, 0, 0, 16);
  for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) b.round(plain(0x3a4148, 0.5, 0.5), 0.04, 0.04, 0.7, w * 0.25 + x, h, z, 0, 5);
}

/** Kathmandu microbus. */
export function microbus(b: Builder, colour: number): void {
  const body = plain(0xeef1f1, 0.28, 0.1);
  const glass = plain(0x141a20, 0.12, 0.3);
  b.block(plain(colour, 0.3, 0.1), 4.7, 0.62, 1.75, 0, 0.38, 0).block(body, 4.7, 0.35, 1.75, 0, 1, 0).block(body, 4.65, 0.78, 1.72, -0.02, 1.35, 0, 0, 4, 1.5);
  b.block(glass, 4.45, 0.6, 1.76, -0.05, 1.41, 0, 0, 3.98, 1.58).block(glass, 4.72, 0.56, 1.42, -0.02, 1.42, 0, 0, 4.12, 1.3);
  for (const x of [-1.15, -0.1, 0.95]) b.block(body, 0.09, 0.64, 1.79, x, 1.4, 0, 0, 0.09, 1.59);
  for (const x of [-1.45, 1.5]) for (const s of [-1, 1]) {
    b.add(plain(0x141414, 0.9), new THREE.CylinderGeometry(0.33, 0.33, 0.2, 20).rotateX(Math.PI / 2), x, 0.33, s * 0.82).add(plain(0xb4b8bb, 0.35, 0.8), new THREE.CylinderGeometry(0.18, 0.18, 0.22, 14).rotateX(Math.PI / 2), x, 0.33, s * 0.82);
  }
  for (const s of [-1, 1]) b.block(plain(0xfff3d0, 0.2), 0.05, 0.17, 0.32, 2.35, 0.78, s * 0.6).block(plain(0xa82020, 0.3), 0.05, 0.3, 0.14, -2.35, 0.9, s * 0.74);
  b.block(plain(0x23272b, 0.6), 4.86, 0.16, 1.6, 0, 0.34, 0);
}

export interface TreeKind { geometry: THREE.BufferGeometry; bark: THREE.BufferGeometry; leaves: THREE.Material; }

/** Trunk, branches and leaf cards. The leaf normals point outwards, so light wraps around the crown. */
export function treeKind(kind: 'broad' | 'sal' | 'poplar' | 'pine', colours: string[], seed: number): TreeKind {
  const r = random(seed);
  const wood: THREE.BufferGeometry[] = [];
  const cards: THREE.BufferGeometry[] = [];
  const branch = (from: THREE.Vector3, to: THREE.Vector3, a: number, b: number) => {
    const d = to.clone().sub(from);
    const g = new THREE.CylinderGeometry(b, a, d.length(), 7, 1, true).translate(0, d.length() / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(from.x, from.y, from.z);
    wood.push(g.toNonIndexed());
  };
  const card = (p: THREE.Vector3, size: number, normal: THREE.Vector3, turn: THREE.Euler, h = size) => {
    const g = new THREE.PlaneGeometry(size, h).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(turn)).translate(p.x, p.y, p.z).toNonIndexed();
    const n = g.getAttribute('normal');
    for (let i = 0; i < n.count; i++) n.setXYZ(i, normal.x, normal.y, normal.z);
    cards.push(g);
  };
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  if (kind === 'pine') {
    branch(v(0, 0, 0), v(0, 9.6, 0), 0.2, 0.03);
    for (let y = 1.2; y < 9.6; y += 0.42) {
      const long = (1 - y / 10.4) * 2.7 + 0.25;
      const n = Math.round(6 + long * 1.6);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + y * 2.4 + r(-0.2, 0.2);
        const g = new THREE.PlaneGeometry(long * 0.95, long).translate(0, long / 2, 0).rotateX(Math.PI / 2 + 0.3 + r(-0.1, 0.16)).rotateY(a).translate(0, y, 0).toNonIndexed();
        const nn = g.getAttribute('normal');
        for (let k = 0; k < nn.count; k++) nn.setXYZ(k, Math.sin(a) * 0.72, 0.7, Math.cos(a) * 0.72);
        cards.push(g);
      }
    }
  } else {
    const height = { broad: 3, sal: 7.5, poplar: 2 }[kind];
    const crown = { broad: v(2.9, 2.3, 2.9), sal: v(2.3, 2.6, 2.3), poplar: v(0.95, 4.6, 0.95) }[kind];
    const middle = v(0, height + crown.y * 0.85, 0);
    branch(v(0, 0, 0), v(r(-0.2, 0.2), height, r(-0.2, 0.2)), kind === 'poplar' ? 0.16 : 0.32, 0.17);
    if (kind === 'poplar') branch(v(0, height, 0), v(0, height + 6, 0), 0.13, 0.03);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + r(-0.3, 0.3);
      branch(v(0, height * r(0.78, 1), 0), v(Math.cos(a) * crown.x * 0.62, middle.y + r(-0.3, 0.6) * crown.y, Math.sin(a) * crown.z * 0.62), 0.12, 0.03);
    }
    const count = { broad: 300, sal: 240, poplar: 230 }[kind];
    for (let i = 0; i < count; i++) {
      const y = r(-1, 1);
      const a = r(0, Math.PI * 2);
      const ring = Math.sqrt(1 - y * y);
      const out = v(Math.cos(a) * ring, y, Math.sin(a) * ring);
      const lump = 0.76 + 0.3 * Math.sin(a * 3 + y * 5 + seed) * Math.cos(y * 4 + a * 2);
      const p = out.clone().multiply(crown).multiplyScalar(lump * r(0.62, 1) ** 0.5).add(middle);
      const normal = out.clone().add(v(0, 0.35, 0)).normalize();
      card(p, (kind === 'poplar' ? 0.95 : 1.5) * r(0.8, 1.25), normal, new THREE.Euler(r(0, 3.1), r(0, 3.1), r(0, 3.1)));
    }
  }
  return { geometry: mergeGeometries(cards), bark: mergeGeometries(wood), leaves: foliage(kind === 'pine' ? 'needle' : 'leaf', colours) };
}

/** Many copies of one tree, each turned and sized differently. */
export function plant(group: THREE.Group, kind: TreeKind, spots: [x: number, y: number, z: number, size: number][], shadows = true): void {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  for (const [geometry, mat] of [[kind.bark, material('bark')], [kind.geometry, kind.leaves]] as const) {
    const mesh = new THREE.InstancedMesh(geometry, mat, spots.length);
    spots.forEach(([x, y, z, s], i) => {
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y - 0.08, z), q.setFromAxisAngle(up, i * 2.4), new THREE.Vector3(s, s * (0.9 + ((i * 7) % 5) * 0.06), s)));
      mesh.setColorAt(i, new THREE.Color().setHSL(0.15, 0.12, 0.82 + ((i * 13) % 7) * 0.045));
    });
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
}

/** Grass made of real blades that bend in the wind. */
export function grass(spots: [x: number, y: number, z: number, size: number][], root: number, tip: number, wind: { value: number }): THREE.InstancedMesh {
  const r = random(6);
  const position: number[] = [];
  const colour: number[] = [];
  const [a, b] = [new THREE.Color(root), new THREE.Color(tip)];
  for (let i = 0; i < 9; i++) {
    const angle = r(0, 6.28);
    const [cx, cz] = [r(-0.13, 0.13), r(-0.13, 0.13)];
    const [dx, dz] = [Math.cos(angle) * 0.008, Math.sin(angle) * 0.008];
    const h = r(0.6, 1);
    const [bx, bz] = [r(-0.24, 0.24), r(-0.24, 0.24)];
    const low = [cx, 0, cz];
    const mid = [cx + bx * 0.35, h * 0.55, cz + bz * 0.35];
    const top = [cx + bx, h, cz + bz];
    const put = (p: number[], k: number, side: number) => {
      position.push(p[0] + dx * side, p[1], p[2] + dz * side);
      const c = a.clone().lerp(b, k);
      colour.push(c.r, c.g, c.b);
    };
    put(low, 0, -1); put(low, 0, 1); put(mid, 0.55, 0.8);
    put(low, 0, -1); put(mid, 0.55, 0.8); put(mid, 0.55, -0.8);
    put(mid, 0.55, -0.8); put(mid, 0.55, 0.8); put(top, 1, 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 root = instanceMatrix[3].xz;
        float sway = sin(uTime * 1.7 + root.x * 0.35 + root.y * 0.2) * 0.13 + sin(uTime * 4.1 + root.x * 1.7) * 0.045;
        transformed.xz += vec2(sway, sway * 0.4) * position.y * position.y;`);
    // Keep the normal pointing up on both sides of a blade.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  const mesh = new THREE.InstancedMesh(geometry, mat, spots.length);
  mesh.name = 'grass';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  spots.forEach(([x, y, z, s], i) => {
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y - 0.01, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7), new THREE.Vector3(0.7 + s * 0.6, s, 0.7 + s * 0.6)));
    const k = 0.72 + r() * 0.5;
    mesh.setColorAt(i, new THREE.Color(k, k, k * 0.92));
  });
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}
