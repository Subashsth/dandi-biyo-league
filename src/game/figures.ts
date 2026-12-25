import type Phaser from 'phaser';
import { DANDI } from './physics';

/** A pose in local space: x to the right, y up, feet on y = 0. Angles in radians. */
export interface Pose {
  hipX: number; hipY: number;
  lean: number; // how far the shoulders sit in front of the hips
  handX: number; handY: number;
  bat: number;
  footL: number; footR: number;
  liftL: number; liftR: number;
}

export interface Look {
  skin: number; shirt: number; vest: number; trousers: number; topi: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
const feet = { footL: -92, footR: -46, liftL: 0, liftR: 0 };

/** Batter poses. The swing goes from `ready` under and up through `contact`. */
export const POSES = {
  address: { hipX: -78, hipY: 50, lean: 22, handX: -46, handY: 38, bat: rad(-38), ...feet },
  flick: { hipX: -76, hipY: 57, lean: 12, handX: -46, handY: 66, bat: rad(28), ...feet },
  ready: { hipX: -80, hipY: 59, lean: 2, handX: -92, handY: 88, bat: rad(-205), ...feet },
  contact: { hipX: -66, hipY: 58, lean: 6, handX: -34, handY: 90, bat: rad(2), ...feet },
  follow: { hipX: -58, hipY: 61, lean: 2, handX: -44, handY: 134, bat: rad(118), ...feet, liftL: 5 },
  cheer: { hipX: -66, hipY: 63, lean: 0, handX: -52, handY: 152, bat: rad(75), ...feet },
  slump: { hipX: -72, hipY: 56, lean: 13, handX: -46, handY: 52, bat: rad(-72), ...feet },
} satisfies Record<string, Pose>;

export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const out = { ...a };
  for (const key of Object.keys(a) as (keyof Pose)[]) out[key] = a[key] + (b[key] - a[key]) * t;
  return out;
}

/** Fielder pose. `run` blends from standing (0) to running (1). */
export function fielderPose(phase: number, run: number, reach: number): Pose {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  return {
    hipX: 0,
    hipY: 55 + Math.abs(c) * 5 * run + Math.sin(phase * 0.3) * (1 - run),
    lean: 4 + 9 * run,
    handX: 24 + s * 12 * run - 14 * reach,
    handY: 66 + 82 * reach,
    bat: 0,
    footL: -13 * (1 - run) + s * 26 * run,
    footR: 13 * (1 - run) - s * 26 * run,
    liftL: Math.max(0, c) * 17 * run,
    liftR: Math.max(0, -c) * 17 * run,
  };
}

/** Two-bone joint position (elbow or knee). */
function joint(ax: number, ay: number, bx: number, by: number, len: number, bend: number): [number, number] {
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.max(0.01, Math.hypot(dx, dy));
  const h = Math.sqrt(Math.max(0, len * len - (d * d) / 4)) * bend;
  return [(ax + bx) / 2 - (dy / d) * h, (ay + by) / 2 + (dx / d) * h];
}

/** Fills a closed shape. Points are in screen space (y down). */
export function fillShape(g: Phaser.GameObjects.Graphics, color: number, points: { x: number; y: number }[]): void {
  g.fillStyle(color, 1).beginPath();
  points.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath().fillPath();
}

export function drawFigure(
  g: Phaser.GameObjects.Graphics, x: number, facing: 1 | -1, p: Pose, look: Look, withBat: boolean,
): void {
  const X = (v: number) => x + v * facing;
  const limb = (width: number, color: number, ...pts: [number, number][]) => {
    g.lineStyle(width, color, 1).fillStyle(color, 1);
    pts.forEach(([px, py], i) => {
      g.fillCircle(X(px), -py, width / 2);
      const next = pts[i + 1];
      if (next) g.lineBetween(X(px), -py, X(next[0]), -next[1]);
    });
  };

  const shoulder: [number, number] = [p.hipX + p.lean, p.hipY + 42];
  const hip: [number, number] = [p.hipX, p.hipY];
  const hand: [number, number] = [p.handX, p.handY];
  const leg = (foot: number, lift: number, color: number) => {
    const ankle: [number, number] = [foot, 6 + lift];
    limb(12, color, hip, joint(...hip, ...ankle, 29, 1), ankle);
    limb(8, 0x2b2430, [foot, 4 + lift], [foot + 8, 4 + lift]);
  };
  const arm = (sleeve: number, offset: number) => {
    const elbow = joint(...shoulder, hand[0], hand[1], 25, -1);
    limb(9, sleeve, [shoulder[0] + offset, shoulder[1]], elbow, [(elbow[0] + hand[0] * 2) / 3, (elbow[1] + hand[1] * 2) / 3]);
    limb(7, look.skin, hand);
  };

  // Long shadow, because the sun is low on the left.
  g.fillStyle(0x1c1830, 0.2).fillEllipse(X((p.footL + p.footR) / 2) + 16, 3, 104, 11);

  arm(darker(look.shirt), -5);
  leg(p.footL, p.liftL, darker(look.trousers));
  leg(p.footR, p.liftR, look.trousers);

  // Daura (long shirt) that flares at the hem, a waistcoat, and a sash.
  limb(23, darker(look.shirt), [hip[0] + 1, hip[1] + 4], [shoulder[0] + 1, shoulder[1] - 5]);
  limb(20, look.shirt, [hip[0] - 1, hip[1] + 4], [shoulder[0] - 1, shoulder[1] - 5]);
  fillShape(g, darker(look.shirt), [
    { x: X(hip[0] - 11), y: -hip[1] - 8 }, { x: X(hip[0] + 11), y: -hip[1] - 8 },
    { x: X(hip[0] + 16), y: -hip[1] + 14 }, { x: X(hip[0] - 14), y: -hip[1] + 14 },
  ]);
  fillShape(g, look.shirt, [
    { x: X(hip[0] - 11), y: -hip[1] - 8 }, { x: X(hip[0] + 7), y: -hip[1] - 8 },
    { x: X(hip[0] + 8), y: -hip[1] + 14 }, { x: X(hip[0] - 14), y: -hip[1] + 14 },
  ]);
  limb(20, darker(look.vest), [hip[0] + 1, hip[1] + 11], [shoulder[0], shoulder[1] - 4]);
  limb(14, look.vest, [hip[0] - 2, hip[1] + 11], [shoulder[0] - 3, shoulder[1] - 4]);
  g.lineStyle(5, look.topi, 1).lineBetween(X(hip[0] - 11), -hip[1] - 5, X(hip[0] + 11), -hip[1] - 5);

  // Head: lit cheek, ear, hair, eye, brow and a small smile.
  const hx = shoulder[0] + 4;
  const hy = shoulder[1] + 21;
  limb(8, darker(look.skin), [shoulder[0] + 1, shoulder[1] + 3], [hx, hy - 6]);
  g.fillStyle(darker(look.skin), 1).fillCircle(X(hx), -hy, 12.5);
  g.fillStyle(look.skin, 1).fillCircle(X(hx + 1), -hy - 0.5, 11.3).fillCircle(X(hx + 12), -hy + 1, 3);
  g.fillStyle(0x2b2024, 1).fillEllipse(X(hx - 8), -hy - 2, 9, 13);
  g.fillStyle(darker(look.skin), 1).fillCircle(X(hx - 3), -hy + 1, 3);
  g.fillStyle(0xffffff, 1).fillEllipse(X(hx + 6), -hy - 1, 5, 4.6);
  g.fillStyle(0x2b2024, 1).fillCircle(X(hx + 7), -hy - 1, 1.7);
  g.lineStyle(1.7, 0x2b2024, 1).lineBetween(X(hx + 3), -hy - 5, X(hx + 9), -hy - 5.5);
  g.lineStyle(1.6, 0x7a3a2c, 1).lineBetween(X(hx + 5), -hy + 6, X(hx + 10), -hy + 4.5);

  // Dhaka topi with its woven zigzag.
  fillShape(g, darker(look.topi), [
    { x: X(hx - 13), y: -hy - 3 }, { x: X(hx + 12), y: -hy - 6 },
    { x: X(hx + 7), y: -hy - 22 }, { x: X(hx - 9), y: -hy - 17 },
  ]);
  fillShape(g, look.topi, [
    { x: X(hx - 13), y: -hy - 5 }, { x: X(hx + 12), y: -hy - 8 },
    { x: X(hx + 6), y: -hy - 22 }, { x: X(hx - 4), y: -hy - 19 },
  ]);
  for (let i = 0; i < 5; i++) {
    const zx = hx - 10 + i * 4.2;
    const zy = -hy - 8.5 - i * 0.55;
    g.lineStyle(1.7, i % 2 ? 0xf2a516 : 0xf3f6f8, 0.95).lineBetween(X(zx), zy, X(zx + 2.1), zy - 4).lineBetween(X(zx + 2.1), zy - 4, X(zx + 4.2), zy - 0.5);
  }

  if (withBat) {
    const reach = (len: number): [number, number] => [hand[0] + Math.cos(p.bat) * len, hand[1] + Math.sin(p.bat) * len];
    limb(9, 0x5d3517, reach(-8), reach(DANDI));
    limb(6, 0x9a6233, reach(-7), reach(DANDI - 1));
    g.lineStyle(2, 0xc58a4e, 1).lineBetween(X(reach(6)[0]), -reach(6)[1] - 1, X(reach(54)[0]), -reach(54)[1] - 1);
  }
  arm(look.shirt, 2);
}

function darker(color: number): number {
  const f = (shift: number) => Math.round(((color >> shift) & 255) * 0.78) << shift;
  return f(16) | f(8) | f(0);
}
