import * as THREE from 'three';
import { Builder, chorten, cityHouse, flatHouse, grass, lodge, microbus, newarHouse, pagoda, plant, stupa, thatchedHut, tower, treeKind } from './builder';
import { heightAt, type Land, type SkyLook } from './landscape';
import { material, plain } from './materials';
import { random } from './noise';
import { cone, egg, sculpt, type Lump } from './people';

export interface Place {
  land: Land;
  sky: SkyLook;
  sunLight: { colour: number; power: number };
  ambient: number;
  fog: { colour: number; density: number };
  exposure: number;
  weather?: 'snow' | 'sand' | 'motes';
  flyers?: 'kites' | 'gliders';
  dust: number;
  build(c: Context): void;
}

export interface Context { group: THREE.Group; land: Land; quality: number; wind: { value: number }; }
type Spot = [x: number, y: number, z: number, size: number];

/** Random points in a rectangle that sit on the land. */
function spread(c: Context, seed: number, count: number, x: [number, number], z: [number, number], size: [number, number], skip?: (x: number, z: number) => boolean): Spot[] {
  const r = random(seed);
  const list: Spot[] = [];
  for (let i = 0; i < count * 3 && list.length < count; i++) {
    const px = r(...x);
    const pz = r(...z);
    if (skip?.(px, pz)) continue;
    list.push([px, heightAt(c.land, px, pz), pz, r(...size)]);
  }
  return list;
}

const FIELD = { x: [-10, 48] as [number, number], z: [-4.6, 8.5] as [number, number] };
const nearHole = (x: number, z: number) => Math.hypot(x, z) < 0.42 || (Math.abs(x) < 0.45 && Math.abs(z + 0.85) < 0.28);

function turf(c: Context, seed: number, root: number, tip: number, short: [number, number], tall: [number, number], amount = 1): void {
  c.group.add(grass(spread(c, seed, Math.round(17000 * c.quality * amount), FIELD.x, FIELD.z, short, nearHole), root, tip, c.wind));
  // Extra blades close to the camera, where you can see each one.
  c.group.add(grass(spread(c, seed + 2, Math.round(9000 * c.quality * amount), [-4.5, 8], [-4.2, 4.4], short, nearHole), root, tip, c.wind));
  c.group.add(grass(spread(c, seed + 1, Math.round(6500 * c.quality * amount), [-16, 58], [-13, -7.6], tall), root, tip, c.wind));
}

const direction = (heading: number, height: number) => {
  const a = (heading * Math.PI) / 180;
  const e = (height * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
};

const chitwan: Place = {
  land: {
    ground: 'straw', scale: 4.2, flat: 36, seed: 3, snowLine: 285,
    hills: { from: 120, to: 420, height: 80, size: 210 }, mountains: { from: 800, to: 1350, height: 190, size: 420 },
    peaks: [{ angle: -38, distance: 1250, height: 330, radius: 420 }, { angle: -8, distance: 1300, height: 290, radius: 380 }],
    colours: { hill: 0x4f6d33, hillDark: 0x22391f, rock: 0x8f9aa6, rockDark: 0x56616e },
  },
  sky: { zenith: 0x2a70b4, horizon: 0xe8e0c8, sun: 0xffe2ae, sunDirection: direction(140, 34), cloud: 0xffffff, cloudCover: 0.38, glow: 1 },
  sunLight: { colour: 0xffe6c0, power: 3.5 }, ambient: 1.05, fog: { colour: 0xd9dcd0, density: 0.00085 }, exposure: 1.12,
  weather: 'motes', flyers: 'kites', dust: 0xcdb985,
  build(c) {
    const b = new Builder();
    ([[2, -21, 6.2, 4.4, 0.1], [13, -24, 5.2, 4, -0.2], [29, -20, 6.6, 4.4, 0.12], [-9, -22, 5.4, 4, 0.3], [42, -23, 5.8, 4.2, -0.2]] as const)
      .forEach(([x, z, w, d, turn], i) => thatchedHut(b.at(x, heightAt(c.land, x, z), z, turn), w, d, i));
    // Straw stacks and a bamboo swing.
    for (const [x, z] of [[7.6, -17], [22.5, -19], [36.5, -17]]) {
      b.at(x, 0, z).round(material('thatch'), 1.25, 1.5, 1.7, 0, 0, 0, 1.8, 20).round(material('thatch'), 1.6, 0.08, 1.5, 0, 1.65, 0, 1.8, 20).round(material('wood'), 0.05, 0.04, 3.6, 0, 0, 0);
    }
    b.at(-6.2, 0, -6.5);
    const pole = (x: number, z: number) => {
      const top = new THREE.Vector3(-x * 0.12, 5.4, -z * 0.12);
      const from = new THREE.Vector3(x, 0, z);
      const d = top.clone().sub(from);
      b.add(plain(0xa88b4c, 0.6), new THREE.CylinderGeometry(0.045, 0.07, d.length(), 9).translate(0, d.length() / 2, 0)
        .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(x, 0, z));
    };
    [[-1.7, -1.1], [1.7, -1.1], [-1.7, 1.1], [1.7, 1.1]].forEach(([x, z]) => pole(x, z));
    for (const s of [-1, 1]) b.round(plain(0xc9b27c, 0.9), 0.014, 0.014, 4.2, s * 0.2, 0.8, 0);
    b.block(material('wood'), 0.62, 0.05, 0.24, 0, 0.78, 0, 1);
    c.group.add(b.build());

    const clear = (x: number, z: number) => (z > -29 && x > -13 && x < 50) || (x > 16 && x < 60 && z > -48); // a gap shows the mountains
    const sal = treeKind('sal', ['#2f4f22', '#41662b', '#587c36', '#73913f'], 4);
    const broad = treeKind('broad', ['#2a4a20', '#3d6129', '#567a33', '#7b9443'], 9);
    plant(c.group, sal, [...spread(c, 5, Math.round(95 * c.quality), [-50, 95], [-66, -23], [0.75, 1.2], clear), [-13, 0, -13, 1.1], [47, 0, -13, 1.2]]);
    plant(c.group, broad, spread(c, 6, Math.round(80 * c.quality), [-50, 100], [-72, -23], [0.8, 1.5], clear));
    plant(c.group, broad, spread(c, 7, Math.round(60 * c.quality), [54, 105], [-40, 45], [0.9, 1.6]), false);
    turf(c, 20, 0x5b5226, 0xcbb468, [0.04, 0.12], [0.35, 1.05]);

    // One-horned rhino.
    const hide: Lump[] = [
      cone([-0.75, 1, 0], [0.55, 1.02, 0], 0.62, 0.6, 'skin'), egg([-0.8, 1.05, 0], [0.62, 0.66, 0.56], 'skin'), egg([0.62, 1.08, 0], [0.5, 0.62, 0.52], 'skin'),
      cone([1, 1.05, 0], [1.42, 0.78, 0], 0.4, 0.3, 'skin'), cone([1.45, 0.8, 0], [1.95, 0.42, 0], 0.27, 0.19, 'skin'), cone([1.92, 0.6, 0], [1.98, 0.94, 0], 0.1, 0.015, 'eye'),
      cone([-1.38, 1.15, 0], [-1.46, 0.6, 0], 0.05, 0.025, 'skin'),
    ];
    for (const s of [-1, 1]) hide.push(
      cone([0.62, 0.75, 0.3 * s], [0.62, 0.1, 0.32 * s], 0.24, 0.17, 'skin'), cone([-0.95, 0.8, 0.3 * s], [-1, 0.1, 0.32 * s], 0.28, 0.17, 'skin'),
      cone([1.38, 1.05, 0.17 * s], [1.34, 1.3, 0.25 * s], 0.07, 0.05, 'skin'), egg([1.7, 0.72, 0.21 * s], [0.035, 0.03, 0.02], 'iris'),
    );
    const mesh = sculpt({
      lumps: hide, soft: 0.13, cell: 0.045, min: [-1.7, -0.1, -0.85], max: [2.3, 1.9, 0.85],
      detail: (x, y, z) => { // armour folds
        const fold = (at: number, lean: number) => Math.exp(-(((x - at - (y - 1) * lean) / 0.035) ** 2)) * 0.05;
        return y > 0.45 ? fold(0.22, 0.15) + fold(-0.55, -0.12) + fold(1.02, 0.3) + Math.sin(x * 31) * Math.sin(y * 29) * Math.sin(z * 30) * 0.006 : 0;
      },
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(mesh.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(mesh.normal, 3));
    const colour = mesh.part.flatMap((p) => ({ eye: [0.62, 0.56, 0.45], iris: [0.02, 0.02, 0.02] } as Record<string, number[]>)[p] ?? [0.2, 0.19, 0.18]);
    g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    g.setIndex(mesh.index);
    const rhino = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    rhino.position.set(15.5, 0, -11.6);
    rhino.rotation.y = -0.25;
    rhino.castShadow = rhino.receiveShadow = true;
    c.group.add(rhino);
  },
};

const pokhara: Place = {
  land: {
    ground: 'grass', scale: 3.8, flat: 30, seed: 27, snowLine: 135, lake: true,
    hills: { from: 150, to: 430, height: 100, size: 230 }, mountains: { from: 560, to: 1050, height: 140, size: 360 },
    // Machhapuchhre with its twin summit, and the Annapurna range beside it.
    peaks: [
      { angle: -36, distance: 1080, height: 374, radius: 400 }, { angle: -32.6, distance: 1105, height: 354, radius: 360 }, { angle: -66, distance: 1200, height: 310, radius: 470 },
      { angle: -14, distance: 1220, height: 288, radius: 450 }, { angle: 6, distance: 1250, height: 302, radius: 420 }, { angle: -52, distance: 1240, height: 252, radius: 360 },
    ],
    colours: { hill: 0x557c35, hillDark: 0x1d3f22, rock: 0x7b7a80, rockDark: 0x3d4048 },
  },
  sky: { zenith: 0x0f56a8, horizon: 0xb4d6ec, sun: 0xfff1d6, sunDirection: direction(118, 42), cloud: 0xffffff, cloudCover: 0.41, glow: 0.8 },
  sunLight: { colour: 0xfff1dc, power: 3.7 }, ambient: 1.05, fog: { colour: 0xbdd6e4, density: 0.00062 }, exposure: 1.08,
  weather: 'motes', flyers: 'gliders', dust: 0x9aa86a,
  build(c) {
    const b = new Builder();
    // Tal Barahi temple on its island.
    const [ix, iz] = [42, -62];
    b.at(ix, -0.9, iz).round(material('stone'), 11, 9.6, 1.3, 0, 0, 0, 3, 36).round(plain(0x4f7034, 1), 9.6, 9.2, 0.25, 0, 1.3, 0, 0, 36);
    b.at(ix, 0.55, iz, 0.5);
    pagoda(b, 2, 1, 5.2);
    const boats = [[9, -31, 0.4, 0xc9a227], [16, -38, -0.5, 0x2b7fb8], [25, -30, 1.2, 0xb8432f], [2, -44, 0.1, 0x3f8a55], [34, -41, 0.9, 0xd0752c], [-6, -33, -0.2, 0x2b7fb8]] as const;
    for (const [x, z, turn, colour] of boats) {
      b.at(x, -0.68, z, turn);
      b.block(plain(colour, 0.5), 4, 0.5, 0.75, 0, 0, 0, 2, 5.4, 1.35).block(material('wood', 0x8f7a66), 4.7, 0.04, 1.02, 0, 0.42, 0, 1.4);
      for (const s of [-1.1, 0.4, 1.6]) b.block(material('wood'), 0.28, 0.06, 1.28, s, 0.5, 0, 1);
    }
    // Wooden jetty.
    b.at(12, 0, -20.5);
    b.block(material('wood', 0xcdb49c), 2, 0.12, 11, 0, -0.05, 0, 1.6);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.round(material('wood'), 0.09, 0.08, 3.4, s * 0.95, -2.7, -5 + i * 2);
    c.group.add(b.build());

    const broad = treeKind('broad', ['#234a1f', '#35652a', '#4f8034', '#7fa047'], 12);
    const land = (x: number, z: number) => heightAt(c.land, x, z) < 0.1;
    plant(c.group, broad, [[-9, 0, -11, 1.15], [3.5, 0, -13.2, 0.85], [36, 0, -14, 1.1], [47, 0, -10, 1.3], [-17, 0, -12, 1.3]]);
    plant(c.group, broad, [[-7.4, 0.6, 2, 0.75], [7.2, 0.6, 1.5, 0.8], [-5.6, 0.6, -5.5, 0.9], [5.5, 0.6, -5.8, 0.8], [0, 0.6, -8, 0.7]].map(([x, y, z, s]): Spot => [x + ix, y, z + iz, s]));
    plant(c.group, broad, spread(c, 8, Math.round(190 * c.quality), [52, 220], [-60, 90], [0.9, 1.6], land), false);
    plant(c.group, broad, spread(c, 9, Math.round(230 * c.quality), [-120, 260], [-330, -205], [1.6, 2.8], land), false);
    turf(c, 30, 0x24491c, 0x86b03f, [0.04, 0.11], [0.12, 0.42]);
    // Small wild flowers.
    const r = random(44);
    for (const colour of [0xfff6e6, 0xf2c230, 0xd8587c]) {
      const spots = spread(c, colour, Math.round(170 * c.quality), FIELD.x, [-12, 8], [0.7, 1.2], nearHole);
      const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(0.028, 6).rotateX(-1.2), new THREE.MeshStandardMaterial({ color: colour, side: THREE.DoubleSide, roughness: 0.8 }), spots.length);
      spots.forEach(([x, , z, s], i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeRotationY(r(0, 6)).scale(new THREE.Vector3(s, s, s)).setPosition(x, 0.11 * s, z)));
      c.group.add(mesh);
    }
  },
};

const kathmandu: Place = {
  land: {
    ground: 'grass', scale: 4.4, flat: 74, seed: 37, snowLine: 215,
    hills: { from: 170, to: 470, height: 135, size: 270 }, mountains: { from: 800, to: 1300, height: 170, size: 400 },
    peaks: [{ angle: -34, distance: 1280, height: 350, radius: 430 }, { angle: -58, distance: 1300, height: 320, radius: 400 }, { angle: -6, distance: 1320, height: 340, radius: 420 }],
    colours: { hill: 0x5c7a40, hillDark: 0x2b4229, rock: 0x8a8c94, rockDark: 0x4c5058 },
  },
  sky: { zenith: 0x2a68ae, horizon: 0xe2dccb, sun: 0xffeac4, sunDirection: direction(128, 36), cloud: 0xffffff, cloudCover: 0.41, glow: 1 },
  sunLight: { colour: 0xffeed4, power: 3.6 }, ambient: 1.05, fog: { colour: 0xd3d3ca, density: 0.0011 }, exposure: 1.02,
  weather: 'motes', flyers: 'kites', dust: 0xb9ab76,
  build(c) {
    const b = new Builder();
    stupa(b.at(23, 0, -37, 0.36), 1.35);
    tower(b.at(47.5, 0, -30), 25);
    const paint = [0xf0b9a0, 0xf3dc9e, 0xa9cbd8, 0xd98a70, 0xc4d6a8, 0xf4ead8, 0xe3a9b4];
    ([[-20, -22, 8, 4, 0.25], [-10.5, -24, 8, 5, 0.1], [-1.6, -25, 7.4, 4, 0], [-15, -36, 9, 5, 0.1], [-4, -40, 8, 6, 0], [4, -58, 9, 5, 0], [14, -62, 9, 6, 0], [25, -64, 9, 5, 0], [36, -61, 9, 6, 0], [46, -55, 8, 5, -0.2],
      [57, -42, 8, 5, -0.6], [62, -30, 8, 4, -1], [64, -18, 8, 5, -1.35], [65, -7, 8, 4, -1.57], [65, 4, 8, 6, -1.57], [64, 15, 8, 4, -1.75], [76, -10, 9, 6, -1.57], [75, -26, 9, 6, -1.2]] as const)
      .forEach(([x, z, w, floors, turn], i) => cityHouse(b.at(x, 0, z, turn), w, 7, floors, paint[i % 7], i));
    microbus(b.at(2.4, 0, -13.2, 0.12), 0x2f7d8c);
    microbus(b.at(37.5, 0, -14, -0.2), 0xb8322c);
    // Pigeons pecking on the grass.
    const r = random(61);
    const [grey, neck] = [plain(0x7d8896, 0.7), plain(0x3f5a5c, 0.4, 0.2)];
    for (let i = 0; i < 46; i++) {
      b.at(r(8, 30), 0, r(-13.5, -9), r(0, 6.3));
      const down = r() < 0.5;
      b.add(grey, new THREE.SphereGeometry(0.09, 10, 7).scale(1.5, 0.9, 0.85), 0, 0.14, 0).add(neck, new THREE.SphereGeometry(0.045, 8, 6), 0.14, down ? 0.09 : 0.25, 0);
      b.add(neck, new THREE.CylinderGeometry(0.03, 0.05, 0.12, 7), 0.11, down ? 0.12 : 0.2, 0).add(grey, new THREE.BoxGeometry(0.13, 0.015, 0.07), -0.17, 0.14, 0);
    }
    c.group.add(b.build());

    const broad = treeKind('broad', ['#2f4f24', '#446a30', '#5f8639', '#86a24a'], 17);
    plant(c.group, broad, [[8.5, 0, -19, 0.95], [37, 0, -21, 0.9], [-9, 0, -14, 1], [56, 0, -14, 1.1], [58, 0, 9, 1.1], [41, 0, -40, 1.1], [6, 0, -44, 1.1]]);
    plant(c.group, broad, spread(c, 13, Math.round(230 * c.quality), [-140, 280], [-300, -90], [1.4, 2.4]), false);
    turf(c, 40, 0x46501f, 0xa9ad56, [0.03, 0.09], [0.05, 0.16], 0.9);
  },
};

const bhaktapur: Place = {
  land: {
    ground: 'paving', scale: 2.6, flat: 62, seed: 45, snowLine: 210,
    hills: { from: 170, to: 460, height: 110, size: 260 }, mountains: { from: 750, to: 1250, height: 190, size: 400 },
    peaks: [{ angle: -40, distance: 1250, height: 380, radius: 420 }, { angle: -10, distance: 1300, height: 350, radius: 420 }, { angle: 14, distance: 1300, height: 320, radius: 380 }],
    colours: { hill: 0x7b7443, hillDark: 0x3d4228, rock: 0x8f7d72, rockDark: 0x4d4340 },
  },
  sky: { zenith: 0x3f64a4, horizon: 0xf4c08a, sun: 0xffb765, sunDirection: direction(158, 17), cloud: 0xffd9b8, cloudCover: 0.42, glow: 1.5 },
  sunLight: { colour: 0xffd0a0, power: 3.6 }, ambient: 1.05, fog: { colour: 0xe2b28c, density: 0.0009 }, exposure: 1.15,
  weather: 'motes', flyers: 'kites', dust: 0xc09a80,
  build(c) {
    const b = new Builder();
    pagoda(b.at(27, 0, -37), 5, 5, 9.4);
    pagoda(b.at(46, 0, -24, -0.4), 2, 2, 6.4);
    ([[-15, -20, 9, 6, 3, 0.12], [-5.2, -23, 8.4, 6, 3, 0], [3.4, -25, 7.4, 6, 4, 0], [11.4, -27, 7.6, 6, 3, 0], [40.5, -42, 9, 6, 3, -0.1],
      [58, -8, 9, 6, 3, -1.35], [59, 3, 9.6, 6, 4, -1.57], [58, 14, 9, 6, 3, -1.7], [-24, -14, 9, 6, 3, 0.8], [5, -44, 9, 6, 4, 0], [-8, -38, 9, 6, 4, 0], [64, -34, 9, 6, 3, -0.8]] as const)
      .forEach(([x, z, w, d, floors, turn], i) => newarHouse(b.at(x, 0, z, turn), w, d, floors, i));
    // Stone pillar with a golden king, and a stone water tap platform.
    b.at(17.5, 0, -15).block(material('stone'), 2.4, 0.5, 2.4, 0, 0, 0).block(material('stone'), 1.6, 0.5, 1.6, 0, 0.5, 0).round(material('stone', 0xd9cdbf), 0.42, 0.34, 6, 0, 1, 0, 2);
    b.ball(plain(0xd79a33, 0.32, 0.9), 0.62, 0, 7.1, 0, 0.45).round(plain(0xd79a33, 0.32, 0.9), 0.3, 0.16, 1, 0, 7.2, 0).ball(plain(0xd79a33, 0.32, 0.9), 0.17, 0, 8.4, 0);
    // Rows of clay pots drying in the sun.
    const clay = plain(0xa5573a, 0.75);
    const pot = [[0.02, 0], [0.13, 0.02], [0.2, 0.12], [0.19, 0.23], [0.1, 0.31], [0.13, 0.36], [0.1, 0.35]].map(([x, y]) => new THREE.Vector2(x, y));
    for (let i = 0; i < 46; i++) b.at(5 + (i % 12) * 0.5 + (i % 5) * 0.03, 0, -10.6 - Math.floor(i / 12) * 0.55).add(clay, new THREE.LatheGeometry(pot, 16));
    c.group.add(b.build());
    plant(c.group, treeKind('broad', ['#4a4a1e', '#626028', '#7d7431', '#94843b'], 21), spread(c, 12, Math.round(150 * c.quality), [-120, 260], [-260, -70], [1.2, 2.2]), false);
  },
};

const namche: Place = {
  land: {
    ground: 'snow', scale: 5.5, flat: 30, seed: 63, snowLine: 40, snowEverywhere: true,
    hills: { from: 60, to: 260, height: 95, size: 150 }, mountains: { from: 260, to: 760, height: 165, size: 300 },
    peaks: [
      { angle: -44, distance: 760, height: 322, radius: 330 }, { angle: -21, distance: 900, height: 372, radius: 360 }, { angle: -66, distance: 860, height: 291, radius: 360 },
      { angle: 2, distance: 860, height: 316, radius: 340 }, { angle: 24, distance: 900, height: 298, radius: 340 },
    ],
    colours: { hill: 0x8f9691, hillDark: 0x4f5a55, rock: 0x6c6a6c, rockDark: 0x2f3036 },
  },
  sky: { zenith: 0x0c4a9c, horizon: 0xa9cdea, sun: 0xfffaf0, sunDirection: direction(128, 32), cloud: 0xffffff, cloudCover: 0.41, glow: 0.8 },
  sunLight: { colour: 0xfff4e4, power: 3.5 }, ambient: 0.95, fog: { colour: 0xbcd3e6, density: 0.0009 }, exposure: 0.8,
  weather: 'snow', dust: 0xf4f8fc,
  build(c) {
    const b = new Builder();
    const roofs = [0x2f6a96, 0x3b7a52, 0xa2402f, 0x2c7f86];
    const r = random(9);
    // The village climbs the slope in rows.
    ([[-15, 9, -24], [-19, 11, -33], [-14, 11, -43], [-18, 12, -54]] as const).forEach(([from, count, z], row) => {
      for (let i = 0; i < count; i++) {
        if (r() < 0.14) continue;
        const x = from + i * 6.6 + r(-0.7, 0.7);
        const pz = z + r(-1.2, 1.2);
        const y = heightAt(c.land, x, pz);
        const w = r(4.4, 5.7);
        b.at(x, y - 0.1, pz, r(-0.12, 0.12)).block(material('stone', 0xcfd2d6), w + 1.6, 2, 5.6, 0, -1.95, 0.4);
        lodge(b, w, 3.8, r() < 0.65 ? 2 : 1, roofs[(i + row) % 4], i + row * 5);
      }
    });
    chorten(b.at(29, 0, -9.8), 0.95, false);
    // Mani wall of carved stones.
    b.at(38, 0, -9.6).block(material('stone', 0xb9bcc4), 7, 1.1, 1.1, 0, 0, 0).block(plain(0xf2f6fb, 0.75), 7.2, 0.2, 1.3, 0, 1.08, 0);
    c.group.add(b.build());

    const rock = new THREE.DodecahedronGeometry(0.5, 1);
    const p = rock.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.3 * Math.sin(p.getX(i) * 9 + p.getY(i) * 7 + p.getZ(i) * 8); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k); }
    rock.computeVertexNormals();
    const spots = spread(c, 15, 110, [-22, 60], [-13, 13], [0.15, 0.8], (_x, z) => z > -5.5 && z < 6.5);
    const rocks = new THREE.InstancedMesh(rock, material('stone', 0x9a9ca4), spots.length);
    spots.forEach(([x, y, z, s], i) => rocks.setMatrixAt(i, new THREE.Matrix4().makeRotationY(i).scale(new THREE.Vector3(s * 1.5, s, s * 1.2)).setPosition(x, y, z)));
    rocks.castShadow = rocks.receiveShadow = true;
    c.group.add(rocks);
    const pine = treeKind('pine', ['#1d3a2c', '#28493a', '#345a45', '#bccdd4'], 5);
    plant(c.group, pine, [...spread(c, 16, Math.round(30 * c.quality), [-32, 62], [-14, -10], [0.45, 0.85], (x) => x > -6 && x < 44), [-8.5, 0, -10, 0.8], [46, 0, -8, 0.95], [50, 0, -4, 0.8]]);
    plant(c.group, pine, spread(c, 17, Math.round(330 * c.quality), [-90, 190], [-160, -66], [0.8, 1.5]), false);
    plant(c.group, pine, spread(c, 18, Math.round(120 * c.quality), [56, 170], [-52, 70], [0.8, 1.4]), false);
  },
};

const mustang: Place = {
  land: {
    ground: 'dirt', scale: 5, flat: 40, seed: 91, snowLine: 330, cliffs: true,
    hills: { from: 95, to: 230, height: 62, size: 160 }, mountains: { from: 600, to: 1150, height: 210, size: 380 },
    peaks: [{ angle: -30, distance: 1150, height: 442, radius: 430 }, { angle: -3, distance: 1250, height: 382, radius: 430 }, { angle: -58, distance: 1200, height: 366, radius: 420 }],
    colours: { hill: 0xb98a5e, hillDark: 0x8a5c3c, rock: 0xb4603c, rockDark: 0x7c3a2a },
  },
  sky: { zenith: 0x0c4a9c, horizon: 0xc0d8e8, sun: 0xfff0d2, sunDirection: direction(130, 36), cloud: 0xffffff, cloudCover: 0.38, glow: 0.8 },
  sunLight: { colour: 0xffedd0, power: 3.9 }, ambient: 0.95, fog: { colour: 0xd6cdbf, density: 0.0008 }, exposure: 1.02,
  weather: 'sand', dust: 0xd9ad80,
  build(c) {
    const b = new Builder();
    const colours = [0xfff6ea, 0xf0dfc8, 0xffffff, 0xe6cfb2];
    ([[-14, -27, 7, 2], [-6, -30, 6, 3], [1.5, -28, 7, 2], [9, -31, 7, 2], [27, -30, 7, 2], [34.5, -28, 6.6, 2], [42, -31, 7, 1], [4, -39, 8, 3], [31, -41, 8, 3], [15, -44, 9, 3], [-8, -40, 8, 3], [49, -26, 6, 1]] as const)
      .forEach(([x, z, w, f], i) => flatHouse(b.at(x, 0, z), w, 6.4, f, colours[i % 4], i));
    // Red monastery with golden roof ornaments.
    flatHouse(b.at(18, 0, -33), 10, 8, 3, 0xa8432f, 20);
    const gold = plain(0xd79a33, 0.32, 0.9);
    b.at(18, 8.6, -29.4).round(gold, 0.5, 0.42, 1.2, -3.4, 0, 0).round(gold, 0.5, 0.42, 1.2, 3.4, 0, 0).add(gold, new THREE.TorusGeometry(0.62, 0.11, 10, 28), 0, 0.95, 0);
    for (let i = 0; i < 4; i++) b.add(gold, new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6).rotateZ((i * Math.PI) / 4), 0, 0.95, 0);
    // City wall.
    b.at(14, 0, -21).block(material('mud', 0xe9c7a4), 62, 2.7, 0.9, 0, 0, 0, 3.4, 62, 0.55);
    for (let i = 0; i < 30; i++) b.block(material('mud', 0xe9c7a4), 1.2, 0.6, 0.55, -30 + i * 2.07, 2.65, 0, 3.4);
    b.block(plain(0x241612, 0.9), 2, 2.1, 1, 6, 0, 0.03).block(material('wood'), 2.7, 0.24, 1.15, 6, 2.1, 0.02, 1.4);
    ([[-7.5, -11.5, 0.9], [36, -11, 1.05], [41, -11.5, 0.85], [45.3, -11.8, 0.7]] as const).forEach(([x, z, s]) => chorten(b.at(x, 0, z), s, true));
    c.group.add(b.build());

    const poplar = treeKind('poplar', ['#a8741c', '#c8902a', '#deaa3a', '#8f8a34'], 7);
    plant(c.group, poplar, [[-11.5, 0, -13, 1], [-13.4, 0, -12.4, 0.9], [-15.3, 0, -13.2, 1.1], [23.4, 0, -14.4, 0.9], [25, 0, -14.6, 1.05], [51, 0, -13, 1.1], [53, 0, -12, 1], [55, 0, -13.4, 1.15], [57, 0, -10, 0.95]]);
    plant(c.group, poplar, spread(c, 19, Math.round(70 * c.quality), [-40, 90], [-56, -44], [0.8, 1.2]), false);
    const stone = new THREE.DodecahedronGeometry(0.5, 0);
    const spots = [...spread(c, 23, 260, [-14, 56], [-14, 9], [0.03, 0.12], nearHole), ...spread(c, 24, 70, [-20, 60], [-14, -8], [0.15, 0.6])];
    const stones = new THREE.InstancedMesh(stone, material('stone', 0xd9b697), spots.length);
    spots.forEach(([x, y, z, s], i) => stones.setMatrixAt(i, new THREE.Matrix4().makeRotationY(i * 1.3).scale(new THREE.Vector3(s * 1.4, s * 0.8, s)).setPosition(x, y, z)));
    stones.castShadow = stones.receiveShadow = true;
    c.group.add(stones);
    turf(c, 50, 0x6b5227, 0xc9a45a, [0.05, 0.14], [0.12, 0.34], 0.06);
  },
};

export const PLACES3D: Record<string, Place> = { chitwan, pokhara, kathmandu, bhaktapur, namche, mustang };
