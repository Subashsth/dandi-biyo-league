import {
  across, blob, bricks, carvedWindow, grass, pine, random, shape, TAU, tiledRoof, tree, vertical, type Ctx,
} from './brush';
import { paintTerrain, WORLD, type Peak, type RGB, type TerrainOptions } from './terrain';

/** Each layer is painted once per ground. Sizes are in game pixels. */
export interface Place {
  far: (c: Ctx) => void; // 512 tall, ground line at 500
  mid: (c: Ctx) => void; // 512 tall, ground line at 330
  near: (c: Ctx) => void; // 420 tall, ground line at 400
  field: (c: Ctx) => void; // 512 tall, starts at the ground line
}

const G = 396; // where objects stand on the near layer

const terrain = (c: Ctx, options: TerrainOptions) => c.drawImage(paintTerrain(options), 0, 0, WORLD, options.height);

const blend = (a: RGB, b: RGB, t: number): RGB => {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
};

/** Snow lies on the flatter parts, rock shows on the steep parts. */
const snowy = (line: number, rock: RGB, low: RGB) => (h: number, flat: number, n: number): RGB => {
  const snow = (h - line) / 70 + (flat - 0.42) * 2.6 + (n - 0.5) * 1.5;
  return blend(blend(low, rock, h / Math.max(1, line)), [250, 252, 255], snow);
};

function strip(c: Ctx, colours: string[], top: (x: number) => number): void {
  c.fillStyle = vertical(c, 360, 420, ...colours);
  c.beginPath();
  c.moveTo(0, 420);
  for (let x = 0; x <= WORLD; x += 8) c.lineTo(x, top(x));
  c.lineTo(WORLD, 420);
  c.fill();
}

const roll = (base: number, size: number, cycles: number) => (x: number) =>
  base + Math.sin((x / WORLD) * TAU * cycles) * size + Math.sin((x / WORLD) * TAU * (cycles * 2 + 1) + 1) * size * 0.4;

function shadeField(c: Ctx, ...colours: string[]): void {
  c.fillStyle = vertical(c, 0, 512, ...colours);
  c.fillRect(0, 0, WORLD, 512);
}

/** Calls draw for marks spread over the ground, bigger and wider apart as they come closer. */
function scatter(seed: number, count: number, draw: (x: number, y: number, size: number, r: ReturnType<typeof random>) => void): void {
  const r = random(seed);
  const spots = Array.from({ length: count }, () => ({ x: r(30, WORLD - 30), t: r() ** 1.5 })).sort((a, b) => a.t - b.t);
  for (const { x, t } of spots) draw(x, 5 + t * 480, 0.45 + t * 1.9, r);
}

// ---- Chitwan: misty sal forest, tall grass, Tharu village, a rhino -----------

const chitwan: Place = {
  far: (c) => terrain(c, {
    height: 512, base: 400, seed: 3, detail: 5, rough: 50, carve: 0.9, tilt: 0.3,
    peaks: [[200, 300, 75, 420], [620, 320, 125, 420], [1080, 300, 85, 400], [1500, 330, 135, 430], [1900, 300, 80, 380]],
    colour: snowy(90, [150, 170, 190], [140, 170, 180]),
    sun: [255, 250, 238], shade: [165, 185, 212], haze: [206, 228, 230], hazeFar: 0.62, hazeLow: 1,
  }),
  mid: (c) => {
    terrain(c, {
      height: 512, base: 350, seed: 11, detail: 7, rough: 95, carve: 0.35, tilt: 0.45,
      peaks: [[350, 260, 60, 500], [1300, 280, 80, 600]],
      colour: (_h, _f, n) => blend([72, 118, 78], [126, 160, 92], n * 1.3 - 0.2),
      sun: [255, 250, 215], shade: [95, 135, 150], haze: [196, 219, 208], hazeFar: 0.75, hazeLow: 0.8,
    });
    // Forest edge fading into the mist.
    const r = random(5);
    for (const [y, colours, size] of [
      [318, ['#8fb39a', '#9cbfa1', '#adcbaa'], 34], [338, ['#4d7d5c', '#5f9164', '#7ba86d'], 42],
    ] as [number, string[], number][]) {
      for (let x = 45; x < WORLD - 40; x += r(26, 44)) tree(c, x, y + r(-5, 6), size * r(0.75, 1.15), colours, Math.floor(x + y));
    }
  },
  near: (c) => {
    const green = ['#25523a', '#3b7345', '#6a9c4e'];
    for (const [x, s] of [[110, 74], [540, 62], [905, 84], [1000, 56], [1480, 78], [1890, 66]]) {
      // Tall, straight sal trunks.
      c.fillStyle = across(c, x - 6, x + 7, '#a58a6b', '#5b4432');
      c.fillRect(x - 5, G - s * 3.1, 11, s * 3.1);
      tree(c, x, G - s * 1.7, s * 0.72, green, x);
    }
    strip(c, ['#7d9a48', '#a7ad55'], roll(388, 4, 2));

    const hut = (x: number, w: number) => {
      const h = w * 0.42;
      blob(c, 'rgba(30,40,20,.3)', x + w * 0.55, G + 1, w * 0.62, 6);
      c.fillStyle = across(c, x, x + w, '#e2b885', '#c08d5c', '#8f6340');
      c.fillRect(x, G - h, w, h);
      // Tharu wall paintings.
      c.fillStyle = '#f7ecd8';
      c.fillRect(x, G - h * 0.24, w, 3);
      for (let i = 0; i < w / 15 - 1; i++) {
        blob(c, '#f7ecd8', x + 12 + i * 15, G - h * 0.4, 3);
        shape(c, '#a63d27', x + 8 + i * 15, G - h * 0.03, x + 12 + i * 15, G - h * 0.18, x + 16 + i * 15, G - h * 0.03);
      }
      c.fillStyle = '#3f2717';
      c.fillRect(x + w * 0.42, G - h * 0.8, w * 0.15, h * 0.8);
      shape(c, vertical(c, G - h * 2.1, G - h * 0.75, '#e2c078', '#a27a3c'), x - 17, G - h * 0.76, x + w * 0.16, G - h * 2, x + w * 0.84, G - h * 2, x + w + 17, G - h * 0.76);
      c.strokeStyle = 'rgba(94,62,24,.45)';
      c.lineWidth = 1.3;
      c.beginPath();
      for (let i = 0; i <= w / 5; i++) {
        const t = i / (w / 5);
        c.moveTo(x + w * (0.16 + 0.68 * t), G - h * 2);
        c.lineTo(x - 17 + (w + 34) * t, G - h * 0.76 + (i % 2) * 5);
      }
      c.stroke();
    };
    hut(230, 118);
    hut(385, 92);
    hut(1230, 126);
    hut(1700, 104);

    // One-horned rhino grazing at the edge of the grass.
    const rhino = (x: number, s: number) => {
      const y = G + 1;
      const skin = vertical(c, y - 70 * s, y, '#98a09c', '#5f6865');
      blob(c, 'rgba(30,40,20,.35)', x, y, 66 * s, 7 * s);
      for (const lx of [-38, -22, 24, 38]) {
        c.fillStyle = lx % 4 ? '#565f5c' : '#6d7673';
        c.fillRect(x + lx * s - 7 * s, y - 30 * s, 14 * s, 30 * s);
      }
      blob(c, skin, x, y - 45 * s, 54 * s, 29 * s);
      blob(c, skin, x + 34 * s, y - 48 * s, 28 * s, 27 * s);
      shape(c, skin, x + 45 * s, y - 66 * s, x + 74 * s, y - 45 * s, x + 88 * s, y - 24 * s, x + 74 * s, y - 14 * s, x + 46 * s, y - 28 * s);
      shape(c, '#e9e3d2', x + 78 * s, y - 40 * s, x + 92 * s, y - 60 * s, x + 88 * s, y - 28 * s);
      shape(c, '#7c8581', x + 47 * s, y - 62 * s, x + 47 * s, y - 80 * s, x + 57 * s, y - 60 * s);
      blob(c, '#1d2320', x + 66 * s, y - 40 * s, 2.2 * s);
      c.strokeStyle = 'rgba(40,48,46,.55)';
      c.lineWidth = 2.4 * s;
      for (const ox of [-24, 14]) {
        c.beginPath();
        c.moveTo(x + ox * s, y - 71 * s);
        c.quadraticCurveTo(x + (ox + 13) * s, y - 45 * s, x + (ox - 2) * s, y - 18 * s);
        c.stroke();
      }
    };
    rhino(745, 1);
    rhino(1590, 0.72);

    const r = random(8);
    c.lineWidth = 2;
    for (let x = 25; x < WORLD - 25; x += r(5, 12)) {
      if ((x > 220 && x < 490) || (x > 655 && x < 850) || (x > 1215 && x < 1370) || (x > 1690 && x < 1815)) continue;
      grass(c, x, G + 8, r(24, 62), ['#8f9f45', '#bcae58', '#6c8a3e', '#d8c874'][Math.floor(r(0, 4))], r(-0.05, 0.2));
    }
  },
  field: (c) => {
    shadeField(c, '#c9b65a', '#a99a45', '#77732f');
    scatter(21, 210, (x, y, s, r) => blob(c, r() < 0.5 ? 'rgba(96,122,46,.18)' : 'rgba(240,218,130,.2)', x, y, 46 * s, 5 * s));
    scatter(22, 1000, (x, y, s, r) => {
      c.lineWidth = s;
      grass(c, x, y, 9 * s, ['#e6d483', '#8c9340', '#6d7c35', '#c2ab52'][Math.floor(r(0, 4))], r(-0.2, 0.3));
    });
  },
};

// ---- Pokhara: Machhapuchhre, Phewa lake, boats --------------------------------

const pokhara: Place = {
  far: (c) => terrain(c, {
    height: 512, base: 480, seed: 27, detail: 6, rough: 70, carve: 1, tilt: 0.3,
    // The twin tips of the "fishtail" peak stand close together.
    peaks: [
      [640, 250, 385, 300], [686, 262, 368, 270], [160, 300, 270, 430], [380, 330, 235, 330],
      [980, 310, 265, 390], [1300, 290, 330, 420], [1590, 320, 262, 380], [1870, 300, 305, 400],
    ] as Peak[],
    colour: snowy(120, [104, 124, 150], [112, 146, 158]),
    sun: [255, 252, 244], shade: [112, 146, 196], haze: [178, 212, 230], hazeFar: 0.22, hazeLow: 0.9,
  }),
  mid: (c) => {
    const water = 268;
    terrain(c, {
      height: 512, base: water + 4, seed: 33, detail: 5, rough: 105, carve: 0.35, tilt: 0.36,
      peaks: [[420, 240, 85, 520], [1500, 230, 110, 560]],
      colour: (h, _f, n) => (h % 15 < 3 && n > 0.42 ? [176, 192, 112] : blend([48, 106, 68], [112, 154, 78], n * 1.5 - 0.35)),
      sun: [255, 250, 215], shade: [70, 112, 128], haze: [150, 196, 206], hazeFar: 0.6, hazeLow: 0.15,
    });
    // World Peace Pagoda on the ridge.
    const px = 1500;
    const py = 72;
    blob(c, '#ffffff', px, py, 19, 17);
    c.fillStyle = '#e9eef2';
    c.fillRect(px - 27, py + 4, 54, 11);
    shape(c, '#e8b040', px - 4, py - 15, px, py - 36, px + 4, py - 15);

    // Lake with a mirrored, broken-up reflection of the hills.
    c.fillStyle = vertical(c, water, 345, '#a9d5e6', '#4d9cc0', '#2b7396');
    c.fillRect(0, water, WORLD, 250);
    for (let y = 0; y < 72; y += 1) {
      c.globalAlpha = 0.62 * (1 - y / 78);
      const shift = Math.sin(y * 1.1) * (1 + y * 0.05);
      const k = c.canvas.width / WORLD;
      c.drawImage(c.canvas, 0, (water - 3 - y * 2.2) * k, c.canvas.width, k, shift, water + y, WORLD, 1.2);
    }
    c.globalAlpha = 1;
    const r = random(4);
    for (let i = 0; i < 260; i++) {
      const t = r();
      c.fillStyle = `rgba(255,255,255,${r(0.08, 0.42)})`;
      c.fillRect(r(0, WORLD - 60), water + 3 + t * 66, r(8, 20) + t * 34, 0.8 + t * 1.1);
    }
    // Tal Barahi temple on its island.
    const ix = 930;
    const iy = water + 22;
    blob(c, 'rgba(18,56,70,.4)', ix, iy + 5, 92, 9);
    blob(c, '#5c8a4c', ix, iy, 84, 8);
    for (const [dx, s] of [[-62, 19], [-40, 24], [42, 25], [66, 18]]) tree(c, ix + dx, iy, s, ['#23533b', '#397a48', '#68a052'], dx + 90);
    bricks(c, ix - 14, iy - 26, 28, 26, '#a5492e', 2);
    tiledRoof(c, ix, iy - 24, 60, 15, 22);
    bricks(c, ix - 9, iy - 50, 18, 12, '#a5492e', 3);
    tiledRoof(c, ix, iy - 48, 40, 17, 4);
    shape(c, '#f2b63a', ix - 2, iy - 64, ix, iy - 78, ix + 2, iy - 64);
  },
  near: (c) => {
    const boat = (x: number, y: number, colour: string, s: number, rower: boolean) => {
      blob(c, 'rgba(14,56,78,.35)', x, y + 5 * s, 58 * s, 5 * s);
      if (rower) {
        c.strokeStyle = '#6d4a2c';
        c.lineWidth = 2.5 * s;
        c.beginPath();
        c.moveTo(x + 4 * s, y - 22 * s);
        c.lineTo(x + 34 * s, y + 8 * s);
        c.stroke();
        blob(c, '#d8543a', x, y - 14 * s, 8 * s, 13 * s);
        blob(c, '#b27a50', x + 1 * s, y - 32 * s, 6 * s);
        blob(c, '#e9cf8a', x + 1 * s, y - 36 * s, 11 * s, 3 * s);
      }
      shape(c, vertical(c, y - 12 * s, y + 6 * s, colour, '#26343f'), x - 60 * s, y - 14 * s, x - 38 * s, y - 5 * s, x + 38 * s, y - 5 * s, x + 60 * s, y - 14 * s, x + 40 * s, y + 6 * s, x - 40 * s, y + 6 * s);
      c.strokeStyle = 'rgba(255,255,255,.75)';
      c.lineWidth = 2 * s;
      c.beginPath();
      c.moveTo(x - 58 * s, y - 13 * s);
      c.lineTo(x - 38 * s, y - 4 * s);
      c.lineTo(x + 38 * s, y - 4 * s);
      c.lineTo(x + 58 * s, y - 13 * s);
      c.stroke();
    };
    boat(330, 358, '#e2b62f', 0.72, true);
    boat(860, 372, '#2f8fd0', 0.95, false);
    boat(985, 367, '#d6452f', 0.9, false);
    boat(1420, 352, '#3f9e5c', 0.66, true);
    boat(1800, 370, '#e2762f', 0.95, true);
    strip(c, ['#5e9a48', '#82b552'], roll(392, 3, 3));
    // Wooden jetty.
    c.fillStyle = '#7a5638';
    for (let i = 0; i < 6; i++) c.fillRect(1085 + i * 25, 376, 5, 22);
    c.fillStyle = vertical(c, 371, 379, '#c39a6c', '#8e6643');
    c.fillRect(1072, 371, 150, 8);
    const green = ['#1f5138', '#36774a', '#79ad54'];
    for (const [x, s] of [[95, 78], [185, 50], [600, 66], [1300, 84], [1585, 56], [1660, 72], [1960, 54]]) tree(c, x, G + 2, s, green, x);
    const r = random(12);
    c.lineWidth = 1.8;
    for (let x = 30; x < WORLD - 30; x += r(8, 26)) grass(c, x, G + 8, r(12, 30), ['#3f7d3e', '#8cbc55', '#5f9c48'][Math.floor(r(0, 3))], r(-0.1, 0.15));
  },
  field: (c) => {
    shadeField(c, '#8cbf58', '#5c9a45', '#2f6a37');
    scatter(31, 220, (x, y, s, r) => blob(c, r() < 0.5 ? 'rgba(28,92,48,.16)' : 'rgba(205,232,120,.18)', x, y, 50 * s, 6 * s));
    scatter(32, 1050, (x, y, s, r) => {
      c.lineWidth = s;
      grass(c, x, y, 9 * s, ['#b5da72', '#3f8340', '#2d6d3a', '#78b14e'][Math.floor(r(0, 4))], r(-0.2, 0.2));
    });
    scatter(33, 130, (x, y, s, r) => {
      const petal = ['#ffffff', '#ffd84d', '#f48fb1'][Math.floor(r(0, 3))];
      for (let i = 0; i < 5; i++) blob(c, petal, x + Math.cos(i * 1.257) * 2 * s, y - 7 * s + Math.sin(i * 1.257) * 1.6 * s, 1.4 * s);
      blob(c, '#e08a1e', x, y - 7 * s, 1.1 * s);
    });
  },
};

// ---- Bhaktapur: brick square, Nyatapola, evening light -------------------------

const kathmandu: Place = {
  far: (c) => terrain(c, {
    height: 512, base: 420, seed: 37, detail: 6, rough: 50, carve: 1, tilt: 0.28,
    peaks: [[180, 300, 160, 400], [640, 320, 205, 420], [1060, 300, 170, 380], [1480, 320, 220, 430], [1880, 300, 160, 380]],
    colour: snowy(75, [138, 150, 172], [140, 158, 166]),
    sun: [255, 248, 232], shade: [146, 164, 198], haze: [222, 226, 220], hazeFar: 0.35, hazeLow: 1,
  }),
  mid: (c) => {
    terrain(c, {
      height: 512, base: 350, seed: 39, detail: 5, rough: 110, carve: 0.35, tilt: 0.42, peaks: [[500, 250, 70, 600], [1500, 250, 85, 600]],
      colour: (_h, _f, n) => blend([74, 112, 74], [136, 156, 92], n * 1.4 - 0.2),
      sun: [255, 248, 220], shade: [100, 126, 140], haze: [206, 216, 204], hazeFar: 0.65, hazeLow: 0.7,
    });
    const r = random(19);
    for (let x = 8; x < WORLD - 70;) { // the wide city
      const w = r(44, 70);
      const h = r(44, 104);
      c.fillStyle = ['#d9a48e', '#dccb9b', '#a5bfc8', '#c98f7c', '#cfd6c0'][Math.floor(r(0, 5))];
      c.fillRect(x, 350 - h, w, h);
      c.fillStyle = 'rgba(40,52,70,.5)';
      for (let y = 350 - h + 10; y < 338; y += 18) for (let k = 0; k < 3; k++) c.fillRect(x + 8 + (k * (w - 12)) / 3, y, 8, 10);
      x += w + r(0, 6);
    }
  },
  near: (c) => {
    const r = random(29);
    const house = (x: number, w: number, floors: number, colour: string) => {
      const h = floors * 40;
      c.fillStyle = across(c, x, x + w, colour, colour, '#9a8a84');
      c.fillRect(x, G - h, w, h);
      for (let f = 0; f < floors; f++) {
        c.fillStyle = '#ece7dc';
        c.fillRect(x - 4, G - h + f * 40, w + 8, 4);
        const n = Math.floor(w / 32);
        for (let i = 0; i < n; i++) {
          const wx = x + (w * (i + 0.5)) / n;
          c.fillStyle = f === floors - 1 ? ['#4c7a9c', '#5e8a6a', '#8f9396'][i % 3] : r() < 0.2 ? '#ffd27d' : '#2b3846';
          c.fillRect(wx - 9, G - h + f * 40 + 12, 18, f === floors - 1 ? 28 : 18);
        }
      }
      c.fillStyle = '#1c1f23';
      c.fillRect(x + w * 0.62, G - h - 24, 22, 19);
    };
    house(30, 104, 4, '#f0b9a0');
    house(142, 92, 5, '#f3dc9e');
    house(242, 98, 4, '#a9cbd8');
    house(1010, 96, 5, '#d98a70');
    house(1112, 104, 4, '#c4d6a8');
    house(1500, 100, 5, '#f4ead8');
    house(1606, 92, 4, '#e3a9b4');
    house(1704, 104, 5, '#a9cbd8');
    house(1890, 110, 4, '#f3dc9e');
    // Dharahara.
    shape(c, across(c, 1310, 1370, '#ffffff', '#b9bfca'), 1312, G, 1322, G - 300, 1358, G - 300, 1368, G);
    for (let i = 1; i < 9; i++) {
      c.fillStyle = '#d5d9df';
      c.fillRect(1310 + i, G - i * 33, 60 - i * 2, 4);
      c.fillStyle = '#39424e';
      c.fillRect(1335, G - i * 33 + 10, 9, 14);
    }
    blob(c, '#a08250', 1340, G - 308, 20, 16);
    shape(c, '#f2b63a', 1337, G - 320, 1340, G - 356, 1343, G - 320);
    // The great stupa.
    const x = 640;
    for (const [w, up, h] of [[360, 0, 26], [304, 26, 24], [252, 50, 22]]) {
      c.fillStyle = across(c, x - w / 2, x + w / 2, '#ffffff', '#c3c9d2');
      c.fillRect(x - w / 2, G - up - h, w, h);
      c.fillStyle = '#d08a4a';
      c.fillRect(x - w / 2, G - up - h, w, 4);
    }
    c.fillStyle = across(c, x - 112, x + 112, '#ffffff', '#f1efe9', '#b9c0cc');
    c.beginPath();
    c.arc(x, G - 70, 112, Math.PI, 0);
    c.fill();
    c.strokeStyle = '#e0a53f';
    c.lineWidth = 5;
    for (let i = -2; i <= 2; i++) {
      c.beginPath();
      c.arc(x + i * 42, G - 118, 20, 0, Math.PI);
      c.stroke();
    }
    c.fillStyle = '#e3ab3c';
    c.fillRect(x - 30, G - 226, 60, 46);
    for (const s of [-1, 1]) {
      blob(c, '#ffffff', x + s * 14, G - 206, 11, 5);
      blob(c, '#1f4f9c', x + s * 14, G - 207, 4);
      c.strokeStyle = '#1f4f9c';
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(x + s * 14, G - 204, 13, Math.PI * 1.2, Math.PI * 1.8);
      c.stroke();
    }
    for (let i = 0; i < 13; i++) {
      c.fillStyle = i % 2 ? '#c98f2c' : '#f2b63a';
      c.fillRect(x - 26 + i * 1.8, G - 232 - i * 6, 52 - i * 3.6, 6);
    }
    shape(c, '#f2b63a', x - 5, G - 308, x, G - 340, x + 5, G - 308);
    for (const s of [-1, 1]) for (const reach of [150, 235]) for (let i = 1; i < 20; i++) {
      const t = i / 20;
      c.fillStyle = ['#2f6fb5', '#f3f6f8', '#c3272b', '#3a8f5c', '#f2a516'][i % 5];
      c.fillRect(x + s * reach * t - 4, G - 318 * (1 - t) - 8 + Math.sin(t * Math.PI) * 34, 8, 8);
    }
    for (const [tx, s] of [[395, 52], [905, 60], [1440, 56], [1840, 58]]) tree(c, tx, G + 2, s, ['#2c5a3c', '#457d48', '#7ba552'], tx);
    strip(c, ['#93a150', '#a6ad5a'], roll(393, 2, 3));
    for (let i = 0; i < 40; i++) { // pigeons
      const px = 480 + r(0, 480);
      blob(c, '#76828f', px, G + r(0, 6), 5, 3.4);
      blob(c, '#3f5a5c', px + 5, G - 4 + r(0, 3), 2.2);
    }
  },
  field: (c) => {
    shadeField(c, '#a7ad58', '#87944a', '#5f6a36');
    scatter(91, 220, (x, y, s, k) => blob(c, k() < 0.5 ? 'rgba(70,96,40,.17)' : 'rgba(214,200,130,.24)', x, y, 50 * s, 5 * s));
    scatter(92, 950, (x, y, s, k) => {
      c.lineWidth = s;
      grass(c, x, y, 8 * s, ['#c3c26a', '#6f8640', '#55702f', '#a3a955'][Math.floor(k(0, 4))], k(-0.2, 0.2));
    });
  },
};

const bhaktapur: Place = {
  far: (c) => terrain(c, {
    height: 512, base: 420, seed: 45, detail: 6, rough: 50, carve: 1, tilt: 0.28,
    peaks: [[260, 300, 170, 400], [700, 320, 215, 420], [1120, 300, 180, 380], [1540, 320, 230, 430], [1920, 300, 165, 380]],
    colour: snowy(70, [168, 132, 142], [160, 132, 140]),
    sun: [255, 224, 186], shade: [172, 146, 178], haze: [250, 208, 164], hazeFar: 0.35, hazeLow: 1,
  }),
  mid: (c) => {
    terrain(c, {
      height: 512, base: 350, seed: 51, detail: 5, rough: 100, carve: 0.3, tilt: 0.4, peaks: [[600, 250, 60, 600], [1600, 250, 75, 600]],
      colour: (_h, _f, n) => blend([112, 122, 92], [166, 146, 98], n * 1.4 - 0.2),
      sun: [255, 220, 170], shade: [128, 112, 142], haze: [240, 188, 144], hazeFar: 0.65, hazeLow: 0.75,
    });
    // Rooftops of the old city.
    const r = random(9);
    for (let row = 0; row < 2; row++) {
      for (let x = 10; x < WORLD - 80;) {
        const w = r(52, 86);
        const h = r(50, 92) - row * 14;
        const y = 350 - h;
        c.fillStyle = row ? '#b0664a' : '#c98d70';
        c.fillRect(x, y, w, h);
        shape(c, row ? '#7d4433' : '#a8705a', x - 7, y + 3, x + 8, y - 17, x + w - 8, y - 17, x + w + 7, y + 3);
        for (let i = 0; i < 3; i++) {
          c.fillStyle = r() < 0.35 ? '#ffd27d' : row ? '#5c2f26' : '#8d5747';
          c.fillRect(x + 9 + (i * (w - 12)) / 3, y + 17, 8, 13);
        }
        x += w + r(0, 8);
      }
    }
  },
  near: (c) => {
    const house = (x: number, w: number, floors: number, seed: number) => {
      const h = floors * 47 + 8;
      bricks(c, x, G - h, w, h, ['#b2583a', '#a94e35', '#bd6643'][seed % 3], seed);
      for (let f = 0; f < floors; f++) {
        const y = G - h + 15 + f * 47;
        const n = Math.max(2, Math.floor(w / 42));
        for (let i = 0; i < n; i++) {
          const wx = x + (w * (i + 0.5)) / n;
          if (f === floors - 1) {
            c.fillStyle = '#3a2115';
            c.fillRect(wx - 11, G - 37, 22, 37);
            c.fillStyle = '#6d4326';
            c.fillRect(wx - 14, G - 40, 28, 5);
          } else carvedWindow(c, wx, y, 17, 23, (seed + i + f) % 4 === 0);
        }
        c.fillStyle = 'rgba(60,26,16,.55)';
        c.fillRect(x, y + 33, w, 3);
      }
      tiledRoof(c, x + w / 2, G - h, w + 36, 27, w * 0.8, '#8c4c35');
    };
    house(20, 130, 3, 1);
    house(152, 104, 4, 2);
    house(258, 142, 3, 3);
    house(760, 118, 3, 4);
    house(880, 150, 4, 5);
    house(1245, 134, 3, 7);
    house(1381, 112, 4, 8);
    house(1495, 140, 3, 9);
    house(1880, 136, 3, 10);

    // Nyatapola: five roofs on five steps.
    const temple = (x: number, tiers: number, scale: number, plinth: number) => {
      for (let i = 0; i < plinth; i++) {
        const w = (232 - i * 27) * scale;
        const y = G - (i + 1) * 13 * scale;
        bricks(c, x - w / 2, y, w, 13 * scale + 1, '#a4553c', i + 20);
        c.fillStyle = '#d9a681';
        c.fillRect(x - w / 2, y, w, 2.5);
      }
      const base = G - plinth * 13 * scale;
      // Central stairs.
      for (let i = 0; i < plinth * 3; i++) {
        c.fillStyle = i % 2 ? '#c79072' : '#a8735a';
        c.fillRect(x - 17 * scale, G - ((i + 1) * 13 * scale) / 3, 34 * scale, (13 * scale) / 3 + 0.5);
      }
      let y = base;
      for (let i = 0; i < tiers; i++) {
        const k = (1 - i / (tiers + 1.2)) * scale;
        const h = (i ? 25 : 40) * scale;
        bricks(c, x - 47 * k, y - h, 94 * k, h, '#a14a31', i + 30);
        if (i === 0) for (const dx of [-29, 0, 29]) carvedWindow(c, x + dx * scale, y - 27 * scale, 16 * scale, 26 * scale, dx === 0);
        // Carved struts holding up the eaves.
        c.strokeStyle = '#d3923f';
        c.lineWidth = 2.6 * scale;
        c.beginPath();
        for (const s of [-1, -0.55, 0.55, 1]) {
          c.moveTo(x + s * 45 * k, y - h * 0.62);
          c.lineTo(x + s * 71 * k, y - h + 3);
        }
        c.stroke();
        tiledRoof(c, x, y - h + 2, 184 * k, 24 * scale, 84 * k, '#854532');
        y -= h + 14 * scale;
      }
      shape(c, '#f2b63a', x - 7 * scale, y - 5 * scale, x, y - 40 * scale, x + 7 * scale, y - 5 * scale);
      blob(c, '#ffd877', x, y - 12 * scale, 6 * scale);
    };
    temple(575, 5, 1.08, 5);
    temple(1140, 2, 0.98, 3);

    // Golden stone pillar and a white shikhara temple.
    c.fillStyle = across(c, 1690, 1706, '#d9cbb4', '#93816f');
    c.fillRect(1690, G - 146, 15, 146);
    c.fillStyle = '#a99683';
    c.fillRect(1674, G - 14, 47, 14);
    blob(c, '#f2b63a', 1697, G - 160, 13, 15);
    shape(c, across(c, 1744, 1850, '#f0dfc6', '#b79c8b'), 1750, G, 1754, G - 72, 1774, G - 142, 1797, G - 192, 1820, G - 142, 1840, G - 72, 1844, G);
    c.strokeStyle = 'rgba(110,80,70,.4)';
    c.lineWidth = 2;
    for (let i = 1; i < 8; i++) {
      c.beginPath();
      c.moveTo(1754 + i * 2.6, G - i * 21);
      c.lineTo(1840 - i * 2.6, G - i * 21);
      c.stroke();
    }
    shape(c, '#f2b63a', 1792, G - 188, 1797, G - 214, 1802, G - 188);
    c.fillStyle = '#5a3a2c';
    c.fillRect(1786, G - 40, 22, 40);
    // Clay pots drying, a Bhaktapur trade.
    for (let i = 0; i < 9; i++) {
      const x = 1036 - i * 13 + (i > 4 ? 60 : 0);
      blob(c, across(c, x - 7, x + 7, '#c97650', '#7d4029'), x - (i > 4 ? 0 : 0), G - (i > 4 ? 18 : 6), 7, 7);
    }
    c.fillStyle = vertical(c, 390, 420, '#cf8f6c', '#b06d4e');
    c.fillRect(0, G - 1, WORLD, 30);
  },
  field: (c) => {
    shadeField(c, '#c97f5c', '#ab5f43', '#74382d');
    // Brick paving, larger rows as they come closer.
    const r = random(41);
    let y = 5;
    for (let row = 0; y < 512; row++) {
      const h = 4 + row * 1.15;
      const w = 128 / Math.max(4, Math.round(128 / (12 + row * 3.2)));
      for (let x = row % 2 ? -w / 2 : 0; x < WORLD; x += w) {
        const a = r();
        c.fillStyle = a < 0.38 ? 'rgba(88,32,26,.2)' : a > 0.68 ? 'rgba(255,196,146,.17)' : 'rgba(0,0,0,.02)';
        c.fillRect(x, y, w - 1.4, h - 1);
        c.fillStyle = 'rgba(66,24,22,.3)';
        c.fillRect(x + w - 1.4, y, 1.4, h);
      }
      c.fillStyle = 'rgba(66,24,22,.32)';
      c.fillRect(0, y + h - 1, WORLD, 1.2 + row * 0.03);
      y += h;
    }
    c.fillStyle = '#e3bd9b';
    c.fillRect(0, 0, WORLD, 5);
    scatter(42, 90, (x, yy, s, k) => blob(c, 'rgba(242,150,30,.8)', x, yy, k(1.6, 2.6) * s, 1.1 * s));
  },
};

// ---- Namche: steep snow peaks, coloured roofs, pines ---------------------------

const namche: Place = {
  far: (c) => terrain(c, {
    height: 512, base: 510, seed: 63, detail: 7, rough: 90, carve: 1, tilt: 0.25,
    peaks: [
      [300, 220, 400, 330], [420, 250, 330, 300], [720, 240, 330, 360], [1040, 200, 412, 340],
      [1190, 240, 330, 320], [1520, 220, 380, 360], [1800, 240, 345, 340],
    ],
    colour: snowy(60, [78, 92, 120], [84, 102, 130]),
    sun: [255, 253, 248], shade: [88, 122, 184], haze: [172, 202, 232], hazeFar: 0.12, hazeLow: 0.75,
  }),
  mid: (c) => {
    terrain(c, {
      height: 512, base: 356, seed: 71, detail: 6, rough: 120, carve: 0.75, tilt: 0.4,
      peaks: [[250, 260, 130, 460], [1150, 250, 95, 500], [1750, 270, 150, 460]],
      colour: (h, flat, n) => blend([64, 80, 92], [238, 245, 252], (flat - 0.5) * 2.6 + n * 1.1 - 0.4 + h / 700),
      sun: [255, 252, 244], shade: [92, 124, 176], haze: [184, 210, 234], hazeFar: 0.45, hazeLow: 0.6,
    });
    const r = random(14);
    for (let x = 20; x < WORLD - 20; x += r(11, 26)) if (Math.sin((x / WORLD) * TAU * 3) > -0.4) pine(c, x, 346 + r(-14, 6), r(38, 66), true);
  },
  near: (c) => {
    // The village sits on snowy terraces.
    const lodge = (x: number, y: number, w: number, floors: number, roof: string, seed: number) => {
      const h = floors * 25 + 5;
      blob(c, 'rgba(50,76,122,.3)', x + w * 0.58, y + 1, w * 0.6, 5);
      c.fillStyle = across(c, x, x + w, '#f4efe4', '#d8d0c4', '#a5a0a6');
      c.fillRect(x, y - h, w, h);
      const r = random(seed);
      for (let i = 0; i < w * 0.5; i++) {
        c.fillStyle = `rgba(110,104,108,${r(0.1, 0.3)})`;
        c.fillRect(x + r(0, w - 9), y - r(3, h - 2), r(4, 9), r(2, 4));
      }
      const n = Math.floor(w / 21);
      for (let f = 0; f < floors; f++) {
        for (let i = 0; i < n; i++) {
          const wx = x + (w * (i + 0.5)) / n;
          c.fillStyle = roof;
          c.fillRect(wx - 7.5, y - h + 8 + f * 25, 15, 16);
          c.fillStyle = (seed + i + f) % 3 ? '#2c4a68' : '#ffd584';
          c.fillRect(wx - 5.5, y - h + 10 + f * 25, 11, 12);
          c.fillStyle = '#f7f4ee';
          c.fillRect(wx - 0.8, y - h + 10 + f * 25, 1.6, 12);
        }
      }
      shape(c, roof, x - 9, y - h + 2, x + 11, y - h - 21, x + w - 11, y - h - 21, x + w + 9, y - h + 2);
      shape(c, 'rgba(10,20,50,.22)', x + w * 0.55, y - h + 2, x + w * 0.55, y - h - 21, x + w - 11, y - h - 21, x + w + 9, y - h + 2);
      // Snow resting on the roof.
      c.fillStyle = '#f8fcff';
      c.beginPath();
      c.moveTo(x + 7, y - h - 17);
      c.lineTo(x + 13, y - h - 25);
      c.lineTo(x + w - 13, y - h - 25);
      c.lineTo(x + w - 7, y - h - 17);
      for (let i = 1; i <= 6; i++) c.quadraticCurveTo(x + w - 7 - ((i - 0.5) * (w - 14)) / 6, y - h - 8 - (i % 2) * 4, x + w - 7 - (i * (w - 14)) / 6, y - h - 16);
      c.fill();
    };
    const terrace = (y: number, x0: number, x1: number) => {
      c.fillStyle = vertical(c, y, 420, '#eef6fc', '#b9d0e6');
      c.beginPath();
      c.moveTo(x0 - 130, 420);
      c.quadraticCurveTo(x0 - 40, y, x0 + 60, y);
      c.lineTo(x1 - 60, y);
      c.quadraticCurveTo(x1 + 40, y, x1 + 130, 420);
      c.fill();
      c.fillStyle = 'rgba(96,104,124,.6)';
      for (let x = x0 + 40; x < x1 - 40; x += 13) c.fillRect(x, y + 5 + (x % 3), 11, 6);
    };
    const [blue, green, red, teal] = ['#2f6fb5', '#3a8f5c', '#c4473a', '#2f8a92'];
    for (const start of [150, 1180]) {
      terrace(268, start + 90, start + 600);
      [[170, 88, 2, green], [275, 70, 1, red], [362, 96, 2, blue], [476, 72, 2, teal]].forEach(([dx, w, f, roof], i) => lodge(start + Number(dx), 270, Number(w), Number(f), String(roof), i + start));
      terrace(330, start + 10, start + 690);
      [[60, 98, 2, blue], [180, 84, 2, red], [285, 112, 2, green], [420, 88, 1, blue], [530, 100, 2, red]].forEach(([dx, w, f, roof], i) => lodge(start + Number(dx), 332, Number(w), Number(f), String(roof), i + start + 7));
    }
    for (const [x, h] of [[45, 150], [98, 112], [870, 168], [925, 124], [1110, 142], [1900, 160], [1962, 118]]) pine(c, x, G + 2, h, true);
    c.fillStyle = vertical(c, 380, 420, '#f4f9fd', '#cfe0f0');
    c.beginPath();
    c.moveTo(0, 420);
    for (let x = 0; x <= WORLD; x += 8) c.lineTo(x, roll(388, 4, 3)(x));
    c.lineTo(WORLD, 420);
    c.fill();
    // Whitewashed chorten and a mani wall.
    const x = 1010;
    c.fillStyle = across(c, x - 46, x + 46, '#ffffff', '#b6c5da');
    c.fillRect(x - 46, G - 26, 92, 26);
    c.fillRect(x - 35, G - 40, 70, 15);
    blob(c, across(c, x - 30, x + 30, '#ffffff', '#b6c5da'), x, G - 56, 29, 25);
    c.fillStyle = '#e8b040';
    c.fillRect(x - 12, G - 95, 24, 17);
    for (const dx of [-5, 5]) blob(c, '#23406b', x + dx, G - 87, 2.6, 1.8);
    shape(c, '#e8b040', x - 10, G - 95, x, G - 138, x + 10, G - 95);
    const r = random(77);
    for (let i = 0; i < 26; i++) {
      c.fillStyle = ['#6e7688', '#858da0', '#59627a'][i % 3];
      c.fillRect(1660 + (i % 13) * 12, G - 10 - Math.floor(i / 13) * 11, r(9, 12), 10);
    }
    c.fillStyle = '#f8fcff';
    c.fillRect(1656, G - 26, 164, 6);
  },
  field: (c) => {
    shadeField(c, '#f3f8fc', '#d3e3f1', '#9fbcd9');
    scatter(61, 200, (x, y, s, r) => blob(c, r() < 0.5 ? 'rgba(104,146,196,.17)' : 'rgba(255,255,255,.6)', x, y, 62 * s, 5 * s));
    scatter(62, 80, (x, y, s) => { // trail of footprints
      blob(c, 'rgba(96,132,182,.42)', x, y, 5 * s, 1.8 * s);
      blob(c, 'rgba(96,132,182,.42)', x + 12 * s, y + 3 * s, 5 * s, 1.8 * s);
    });
    scatter(63, 66, (x, y, s) => {
      blob(c, 'rgba(70,104,156,.35)', x + 4 * s, y + 2 * s, 14 * s, 3 * s);
      shape(c, '#66718a', x - 10 * s, y + 2 * s, x - 6 * s, y - 7 * s, x + 4 * s, y - 9 * s, x + 11 * s, y + 2 * s);
      shape(c, '#ffffff', x - 7 * s, y - 5 * s, x - 5 * s, y - 9 * s, x + 4 * s, y - 11 * s, x + 7 * s, y - 5 * s);
    });
    scatter(64, 300, (x, y, s, r) => blob(c, '#ffffff', x, y, r(0.8, 1.6) * s));
  },
};

// ---- Lo Manthang: ochre cliffs with caves, walled city, desert -----------------

const strata: RGB[] = [[196, 104, 68], [226, 164, 112], [178, 82, 58], [234, 188, 138], [205, 126, 84], [160, 78, 62], [222, 172, 128]];

const mustang: Place = {
  far: (c) => terrain(c, {
    height: 512, base: 460, seed: 83, detail: 5, rough: 90, carve: 0.8, tilt: 0.3,
    peaks: [[250, 300, 200, 480], [820, 310, 250, 460], [1350, 300, 190, 470], [1800, 310, 265, 460]],
    colour: snowy(185, [150, 118, 116], [190, 140, 112]),
    sun: [255, 246, 228], shade: [126, 118, 158], haze: [216, 214, 214], hazeFar: 0.3, hazeLow: 0.75,
  }),
  mid: (c) => {
    // Flat-topped, wind-carved cliffs in coloured bands.
    terrain(c, {
      height: 512, base: 352, seed: 91, detail: 12, rough: 74, carve: 1, tilt: 0.42,
      peaks: [[180, 230, 300, 330], [420, 260, 220, 300], [900, 240, 270, 390], [1240, 260, 200, 260], [1600, 230, 310, 370], [1900, 260, 210, 260]],
      shape: (h, u) => {
        const top = 172 + Math.sin(u * TAU * 3) * 26 + Math.sin(u * TAU * 7) * 10;
        return h > top ? top + (h - top) * 0.1 : h;
      },
      colour: (h, _f, n) => {
        const k = h / 21 + n * 0.9;
        const i = Math.floor(k);
        return blend(strata[i % 7], strata[(i + 1) % 7], (k - i) ** 3);
      },
      sun: [255, 244, 220], shade: [132, 100, 126], haze: [226, 190, 162], hazeFar: 0.3, hazeLow: 0.35,
    });
    // Ancient sky caves.
    const r = random(17);
    for (const [cx, cy] of [[185, 228], [900, 236], [1600, 224]]) {
      for (let i = 0; i < 17; i++) {
        const x = cx + r(-95, 95);
        const y = cy + Math.floor(r(0, 4)) * 19;
        blob(c, 'rgba(255,220,180,.4)', x - 1, y + 1, 5.2, 6.6);
        blob(c, '#4a2320', x, y, 4.4, 5.8);
      }
    }
  },
  near: (c) => {
    const flat = (x: number, w: number, h: number, colour: string, seed: number) => {
      c.fillStyle = across(c, x, x + w, colour, colour, '#a08c86');
      c.fillRect(x, G - h, w, h);
      // Firewood stacked along the roof edge.
      c.fillStyle = '#6a4028';
      c.fillRect(x - 3, G - h - 7, w + 6, 8);
      c.fillStyle = '#a87045';
      for (let i = 0; i < w / 6; i++) c.fillRect(x - 2 + i * 6, G - h - 6, 3, 5);
      const n = Math.max(1, Math.floor(w / 33));
      for (let f = 0; f < Math.floor(h / 42); f++) {
        for (let i = 0; i < n; i++) {
          const wx = x + (w * (i + 0.5)) / n;
          const wy = G - h + 14 + f * 38;
          shape(c, '#2c1c1c', wx - 9, wy + 20, wx - 7, wy - 2, wx + 7, wy - 2, wx + 9, wy + 20);
          c.fillStyle = (seed + i) % 3 ? '#7d94a8' : '#f0b860';
          c.fillRect(wx - 5, wy + 1, 10, 15);
          c.fillStyle = '#c4473a';
          c.fillRect(wx - 9, wy - 5, 18, 3);
        }
      }
    };
    flat(330, 104, 116, '#f3e7d6', 1);
    flat(438, 82, 146, '#ead9c4', 2);
    flat(640, 96, 126, '#f5ebdc', 3);
    flat(740, 112, 100, '#e8d5be', 4);
    flat(1330, 92, 104, '#efe0cc', 6);
    flat(1426, 74, 84, '#f5ebdc', 7);
    // The red monastery.
    flat(520, 122, 186, '#a53c2e', 5);
    c.fillStyle = '#4d1f1c';
    c.fillRect(514, G - 198, 134, 13);
    for (let i = 0; i < 11; i++) blob(c, '#f3e7d6', 523 + i * 11.6, G - 191, 2.6);
    c.fillStyle = '#f2b63a';
    c.fillRect(577, G - 224, 9, 27);
    blob(c, '#ffd877', 581, G - 227, 8);
    // City wall.
    c.fillStyle = vertical(c, G - 52, G, '#dcb491', '#b98463');
    c.fillRect(280, G - 48, 610, 50);
    const r = random(23);
    for (let i = 0; i < 230; i++) {
      c.fillStyle = `rgba(120,70,48,${r(0.06, 0.2)})`;
      c.fillRect(r(280, 872), r(G - 46, G - 5), r(6, 18), 2);
    }
    for (let x = 280; x < 885; x += 22) {
      c.fillStyle = '#dcb491';
      c.fillRect(x, G - 57, 13, 10);
    }
    c.fillStyle = '#3a211d';
    c.fillRect(700, G - 38, 26, 40);

    // Striped chortens.
    for (const [x, s] of [[1010, 1], [1090, 0.8], [1155, 0.68], [1790, 0.95]]) {
      const w = 84 * s;
      for (let i = 0; i < 5; i++) {
        c.fillStyle = across(c, x - w / 2, x + w / 2, ...(i % 2 ? ['#f7eee0', '#c4b2a6'] : ['#c4593c', '#84382d']));
        c.fillRect(x - w / 2 + i * 4 * s, G - (i + 1) * 11 * s, w - i * 8 * s, 11.5 * s);
      }
      blob(c, across(c, x - 24 * s, x + 24 * s, '#fbf4e8', '#c4b2a6'), x, G - 70 * s, 25 * s, 22 * s);
      shape(c, '#e8a83a', x - 9 * s, G - 89 * s, x, G - 140 * s, x + 9 * s, G - 89 * s);
      blob(c, '#ffd877', x, G - 142 * s, 5 * s);
    }
    // Autumn poplars along the canal.
    for (const [x, h] of [[90, 190], [128, 160], [168, 204], [214, 150], [1545, 180], [1585, 208], [1628, 164], [1900, 196], [1942, 158]]) {
      c.fillStyle = '#6b5140';
      c.fillRect(x - 3, G - h * 0.3, 6, h * 0.3);
      const k = random(x);
      ['#a87722', '#d9a02e', '#f5cb58'].forEach((colour, layer) => {
        for (let i = 0; i < 38 - layer * 9; i++) {
          const t = k();
          blob(c, colour, x + (k() - 0.5) * h * 0.2 * Math.sin((t * 0.86 + 0.1) * Math.PI) - layer * 3.5, G - h * (0.16 + t * 0.84), k(3.5, 7.5) - layer);
        }
      });
    }
    strip(c, ['#dba878', '#d8a270'], roll(393, 2, 4));
    for (let i = 0; i < 120; i++) blob(c, ['#9c6a4c', '#c58b63', '#80543f'][i % 3], r(20, WORLD - 20), G + r(0, 8), r(2, 7), r(1.5, 4));
  },
  field: (c) => {
    shadeField(c, '#e2b182', '#c58655', '#865036');
    scatter(81, 230, (x, y, s, r) => blob(c, r() < 0.5 ? 'rgba(128,70,42,.15)' : 'rgba(255,220,176,.22)', x, y, 58 * s, 4 * s));
    // Dry cracks.
    scatter(82, 170, (x, y, s, r) => {
      c.strokeStyle = 'rgba(102,52,34,.42)';
      c.lineWidth = 0.9 * s;
      c.beginPath();
      c.moveTo(x, y);
      for (let i = 1; i < 5; i++) c.lineTo(x + i * 8 * s, y + r(-4, 4) * s);
      c.moveTo(x + 16 * s, y);
      c.lineTo(x + 20 * s, y + 8 * s);
      c.stroke();
    });
    scatter(83, 290, (x, y, s, r) => {
      const w = r(2, 6) * s;
      blob(c, 'rgba(90,46,32,.4)', x + w * 0.35, y + w * 0.35, w * 1.1, w * 0.4);
      blob(c, '#a06e50', x, y, w, w * 0.62);
      blob(c, 'rgba(255,226,190,.65)', x - w * 0.25, y - w * 0.2, w * 0.5, w * 0.24);
    });
  },
};

export const PLACES: Record<string, Place> = { chitwan, pokhara, kathmandu, bhaktapur, namche, mustang };
