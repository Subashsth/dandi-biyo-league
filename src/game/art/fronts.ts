import { across, blob, grass, pine, random, shape, TAU, vertical, type Ctx } from './brush';
import { WORLD } from './terrain';

export const FRONT_HEIGHT = 190;
const B = FRONT_HEIGHT;

/** Large plants and objects very close to the camera. They leave gaps so the play stays visible. */
const clumps = (seed: number, gap: [number, number], draw: (x: number, r: ReturnType<typeof random>) => void) => {
  const r = random(seed);
  for (let x = 130; x < WORLD - 150; x += r(...gap)) draw(x, r);
};

const rock = (c: Ctx, x: number, w: number, h: number, light: string, dark: string, cap?: string) => {
  shape(c, across(c, x - w, x + w, light, dark), x - w, B, x - w * 0.8, B - h * 0.6, x - w * 0.25, B - h, x + w * 0.35, B - h * 0.86, x + w * 0.85, B - h * 0.4, x + w, B);
  shape(c, 'rgba(0,0,0,.16)', x - w * 0.25, B - h, x + w * 0.35, B - h * 0.86, x + w * 0.85, B - h * 0.4, x + w, B, x + w * 0.1, B);
  if (cap) shape(c, cap, x - w * 0.86, B - h * 0.55, x - w * 0.25, B - h * 1.08, x + w * 0.38, B - h * 0.94, x + w * 0.88, B - h * 0.4, x + w * 0.3, B - h * 0.62, x - w * 0.15, B - h * 0.74);
};

export const FRONTS: Record<string, (c: Ctx) => void> = {
  chitwan: (c) => clumps(1, [230, 420], (x, r) => {
    c.lineWidth = 4;
    for (let i = 0; i < 9; i++) {
      const gx = x + r(-75, 75);
      const h = r(65, 135);
      grass(c, gx, B, h, ['#3f5424', '#5b6f2c', '#7f8a38'][i % 3], r(-0.1, 0.25));
      c.fillStyle = '#e6d59a'; // feathery seed heads
      c.save();
      c.translate(gx + h * 0.15, B - h * 0.97);
      c.rotate(0.3);
      c.beginPath();
      c.ellipse(0, 0, 4, 17, 0, 0, TAU);
      c.fill();
      c.restore();
    }
  }),
  pokhara: (c) => clumps(2, [240, 430], (x, r) => {
    c.lineWidth = 4;
    for (let i = 0; i < 8; i++) grass(c, x + r(-80, 80), B, r(45, 92), ['#1f5a30', '#2f7a3a', '#4e9b45'][i % 3], r(-0.15, 0.2));
    for (let i = 0; i < 6; i++) {
      const fx = x + r(-70, 70);
      const fy = B - r(50, 110);
      c.strokeStyle = '#2f7a3a';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(fx + 5, B);
      c.quadraticCurveTo(fx - 4, B - 30, fx, fy);
      c.stroke();
      const petal = ['#f06a8a', '#ffffff', '#ffc93c'][i % 3];
      for (let k = 0; k < 6; k++) blob(c, petal, fx + Math.cos(k * 1.047) * 8, fy + Math.sin(k * 1.047) * 8, 5.5);
      blob(c, '#d98316', fx, fy, 4.5);
    }
  }),
  kathmandu: (c) => clumps(6, [250, 440], (x, r) => {
    c.lineWidth = 4;
    for (let i = 0; i < 8; i++) grass(c, x + r(-80, 80), B, r(40, 86), ['#4b5a26', '#6b7a35', '#8f9a48'][i % 3], r(-0.15, 0.2));
    for (let i = 0; i < 14; i++) blob(c, ['#f2a516', '#e2711d', '#ffcb52'][i % 3], x + r(-50, 50), B - r(20, 66), r(7, 11));
  }),
  bhaktapur: (c) => clumps(3, [260, 460], (x, r) => {
    // Clay pots, marigolds and an oil lamp.
    const pot = (px: number, s: number) => {
      const clay = across(c, px - 30 * s, px + 30 * s, '#d98a60', '#a85a3a', '#66301f');
      blob(c, clay, px, B - 24 * s, 31 * s, 27 * s);
      c.fillStyle = clay;
      c.fillRect(px - 15 * s, B - 60 * s, 30 * s, 16 * s);
      blob(c, '#4a2318', px, B - 61 * s, 20 * s, 5 * s);
      c.strokeStyle = 'rgba(255,220,180,.6)';
      c.lineWidth = 2.5 * s;
      c.beginPath();
      c.ellipse(px, B - 31 * s, 28 * s, 7 * s, 0, 0.2, Math.PI - 0.2);
      c.stroke();
    };
    pot(x, 1.25);
    pot(x + 62, 0.92);
    pot(x - 52, 0.72);
    for (let i = 0; i < 15; i++) blob(c, ['#f2a516', '#e2711d', '#ffcb52'][i % 3], x + r(-27, 27), B - r(66, 90), r(7, 11));
    const lx = x + 122;
    blob(c, 'rgba(255,200,90,.22)', lx, B - 32, 38);
    blob(c, '#b8792c', lx, B - 7, 23, 10);
    shape(c, '#ffb52e', lx - 7, B - 15, lx, B - 45, lx + 7, B - 15);
    shape(c, '#fff3c0', lx - 3, B - 15, lx, B - 31, lx + 3, B - 15);
  }),
  namche: (c) => clumps(4, [270, 460], (x, r) => {
    pine(c, x - 30, B + 12, r(110, 165), true);
    rock(c, x + 38, 58, r(48, 74), '#8e9bb2', '#4d5a76', '#ffffff');
    blob(c, vertical(c, B - 30, B, '#ffffff', '#c3d8ec'), x, B + 4, 140, 28);
  }),
  mustang: (c) => clumps(5, [250, 450], (x, r) => {
    rock(c, x, r(52, 80), r(52, 84), '#c98a62', '#713f2e');
    rock(c, x + 78, 36, 36, '#d69c74', '#824a36');
    c.lineWidth = 3;
    for (let i = 0; i < 6; i++) grass(c, x - 62 + r(-34, 34), B, r(35, 70), ['#8a6a32', '#c39a48', '#a5803c'][i % 3], r(-0.1, 0.35));
  }),
};
