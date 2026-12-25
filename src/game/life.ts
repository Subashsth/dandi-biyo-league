import Phaser from 'phaser';
import { random, TAU } from './art/brush';
import { WORLD } from './art/terrain';
import { fillShape } from './figures';
import type { Ground } from './grounds';

type G = Phaser.GameObjects.Graphics;

interface Villager { x: number; size: number; top: number; skirt: number; skin: number; sari: boolean; hat: number; phase: number; }
interface Ring { x: number; y: number; age: number; length: number; size: number; colour: number; flat: boolean; }

export interface View { left: number; top: number; width: number; height: number; }

const CLOTHES = [0xc3272b, 0xf2a516, 0x2f7f79, 0x8a3b6b, 0x3d6db0, 0xd2691e, 0x4f9a55, 0xe06b8b];
const SKIN = [0xc98b5e, 0xb97a50, 0xd9a074, 0xa86c45];

/** Everything that moves but does not affect the score: crowd, sky, smoke and hit effects. */
export class Life {
  private sky: G;
  private smoke: G;
  private rays: G;
  private crowd: G;
  private effects: G;
  private villagers: Villager[] = [];
  private rings: Ring[] = [];
  private petals: Phaser.GameObjects.Particles.ParticleEmitter;
  private excitement = 0;
  private time = 0;
  private ground?: Ground;

  constructor(scene: Phaser.Scene) {
    this.rays = scene.add.graphics().setDepth(-19.5);
    this.sky = scene.add.graphics().setDepth(-18.85);
    this.smoke = scene.add.graphics().setDepth(-18.75);
    this.crowd = scene.add.graphics().setDepth(-1);
    this.effects = scene.add.graphics().setDepth(4.5);

    const petal = scene.make.graphics({}, false);
    petal.fillStyle(0xffffff, 1).fillEllipse(8, 5, 16, 9).generateTexture('petal', 16, 10).destroy();
    this.petals = scene.add.particles(0, 0, 'petal', {
      emitting: false, lifespan: { min: 1100, max: 2300 }, speed: { min: 130, max: 430 }, angle: { min: 215, max: 325 },
      gravityY: 330, rotate: { start: 0, end: 540 }, scale: { start: 0.95, end: 0.35 }, alpha: { start: 1, end: 0 },
      tint: [0xf2a516, 0xe2711d, 0xffd36b, 0xc3272b, 0xf3f6f8],
    }).setDepth(6);
  }

  theme(ground: Ground): void {
    this.ground = ground;
    const r = random(ground.altitude + 7);
    const pick = (list: number[]) => list[Math.floor(r(0, list.length))];
    this.villagers = [];
    for (let group = 0; group < 9; group++) {
      const start = 330 + group * 330 + r(-30, 50);
      const count = Math.floor(r(3, 7));
      for (let i = 0; i < count; i++) {
        this.villagers.push({
          x: start + i * r(27, 36), size: r() < 0.3 ? r(0.5, 0.6) : r(0.72, 0.84), top: pick(CLOTHES), skirt: pick(CLOTHES),
          skin: pick(SKIN), sari: r() < 0.5, hat: r() < 0.55 ? pick(CLOTHES) : 0, phase: r(0, TAU),
        });
      }
    }
  }

  /** 1 is a big cheer. It fades away by itself. */
  cheer(level: number): void {
    this.excitement = Math.max(this.excitement, level);
  }

  hit(x: number, y: number, perfect: boolean): void {
    this.rings.push({ x, y, age: 0, length: perfect ? 0.5 : 0.3, size: perfect ? 190 : 80, colour: perfect ? 0xf2a516 : 0xffffff, flat: false });
    if (perfect) {
      this.rings.push({ x, y, age: -0.07, length: 0.5, size: 110, colour: 0xffffff, flat: false });
      this.petals.explode(34, x, y);
    }
  }

  land(x: number, big: boolean): void {
    this.rings.push({ x, y: 0, age: 0, length: 0.55, size: big ? 105 : 60, colour: 0xffffff, flat: true });
  }

  celebrate(x: number, y: number): void {
    this.petals.explode(46, x, y);
  }

  reset(): void {
    this.rings = [];
    this.excitement = 0;
  }

  update(view: View, dt: number, calm: boolean): void {
    this.time += dt;
    this.excitement = Math.max(0, this.excitement - dt * 0.5);
    if (!this.ground) return;
    this.drawRays(view, this.ground, calm);
    this.drawSky(view, this.ground);
    this.drawSmoke(view, this.ground);
    this.drawCrowd(view, calm);
    this.drawEffects(dt);
  }

  private drawRays(v: View, ground: Ground, calm: boolean): void {
    const g = this.rays.clear();
    const [r, gr, b] = ground.sunColour.split(',').map(Number);
    const x = v.left + v.width * ground.sun[0];
    const y = v.top + v.height * ground.sun[1];
    const turn = calm ? 0 : this.time * 0.025;
    for (let i = 0; i < 14; i++) {
      const a = turn + (i / 14) * TAU;
      const w = 0.07 + 0.035 * Math.sin(i * 2.3 + this.time * 0.5);
      for (const [length, alpha] of [[780, 0.016], [650, 0.018], [530, 0.02], [420, 0.022], [320, 0.024], [230, 0.026]]) {
        g.fillStyle(Phaser.Display.Color.GetColor(r, gr, b), alpha).fillTriangle(
          x, y, x + Math.cos(a - w) * length, y + Math.sin(a - w) * length, x + Math.cos(a + w) * length, y + Math.sin(a + w) * length,
        );
      }
    }
  }

  /** Position that drifts slowly across the view and comes back on the other side. */
  private drift(v: View, offset: number, speed: number, parallax: number): number {
    const span = v.width + 400;
    const p = offset * span + this.time * speed - v.left * parallax;
    return v.left - 200 + (((p % span) + span) % span);
  }

  private drawSky(v: View, ground: Ground): void {
    const g = this.sky.clear();
    const t = this.time;
    const at = (height: number) => v.top + v.height * height;

    if (ground.id === 'pokhara') { // paragliders above the lake
      [[0.35, 0.3, 1, 0xe2453a], [0.62, 0.22, 0.75, 0xf2a516], [0.9, 0.36, 0.6, 0x7a4fc0]].forEach(([o, h, s, colour], i) => {
        const x = this.drift(v, o, 13 + i * 4, 0.08);
        const y = at(h) + Math.sin(t * 0.6 + i * 2) * 14;
        const tip = Math.sin(t * 0.7 + i) * 5 * s;
        const arc = (r: number, k: number) => ({ x: x + Math.cos(k) * r * 1.25 * s, y: y - Math.sin(k) * r * 0.62 * s + Math.cos(k) * tip });
        for (let n = 0; n < 7; n++) {
          const a = 0.32 + (n / 7) * 2.5;
          const b = a + 2.5 / 7;
          fillShape(g, n % 2 ? 0xffffff : colour, [arc(44, a), arc(44, b), arc(31, b), arc(31, a)]);
        }
        g.lineStyle(1, 0x2b3850, 0.6);
        for (const k of [0.45, 1.1, 2.05, 2.7]) g.lineBetween(arc(32, k).x, arc(32, k).y, x, y + 26 * s);
        g.lineStyle(5 * s, 0x2b3850, 1).lineBetween(x, y + 26 * s, x + 2 * s, y + 38 * s);
        g.fillStyle(colour, 1).fillCircle(x, y + 23 * s, 4 * s);
      });
    } else if (ground.id === 'namche') { // supply helicopter
      const x = this.drift(v, 0.2, 42, 0.1);
      const y = at(0.27) + Math.sin(t * 1.1) * 6;
      g.lineStyle(5, 0xc3272b).lineBetween(x - 18, y, x - 58, y - 7);
      fillShape(g, 0xc3272b, [{ x: x - 52, y: y - 6 }, { x: x - 66, y: y - 22 }, { x: x - 59, y: y - 4 }]);
      g.fillStyle(0xc3272b).fillEllipse(x, y, 52, 27);
      g.fillStyle(0xf3f6f8).fillEllipse(x - 4, y + 5, 40, 8);
      g.fillStyle(0x9fd0ea).fillEllipse(x + 14, y - 3, 20, 15);
      g.lineStyle(2, 0x26344a).lineBetween(x - 17, y + 20, x + 21, y + 20).lineBetween(x - 9, y + 11, x - 11, y + 20).lineBetween(x + 10, y + 11, x + 13, y + 20).lineBetween(x, y - 13, x, y - 20);
      const blade = Math.cos(t * 26) * 48;
      g.lineStyle(3, 0x26344a, 0.75).lineBetween(x - blade, y - 20, x + blade, y - 20);
      g.fillStyle(0xffffff, 0.16).fillEllipse(x, y - 20, 100, 7);
    } else if (ground.id === 'mustang') { // circling eagles
      for (let i = 0; i < 3; i++) {
        const a = t * (0.35 + i * 0.07) + i * 2;
        const x = v.left + v.width * (0.42 + i * 0.13) - v.left * 0.04 * (i + 1) % 80 + Math.cos(a) * 90;
        const y = at(0.2 + i * 0.05) + Math.sin(a) * 22;
        const s = 1 - i * 0.2;
        const lift = Math.sin(t * 1.6 + i) * 4;
        fillShape(g, 0x4b3428, [{ x: x - 38 * s, y: y - (8 + lift) * s }, { x: x - 13 * s, y: y - 5 * s }, { x, y: y - 3 * s }, { x: x - 9 * s, y: y + 6 * s }, { x: x - 30 * s, y }]);
        fillShape(g, 0x5f4433, [{ x: x + 38 * s, y: y - (8 + lift) * s }, { x: x + 13 * s, y: y - 5 * s }, { x, y: y - 3 * s }, { x: x + 9 * s, y: y + 6 * s }, { x: x + 30 * s, y }]);
        g.fillStyle(0x3a271e).fillEllipse(x, y + 2, 8 * s, 17 * s);
      }
    } else { // Dashain kites
      [[0.3, 0.2, 1, 0xc3272b, 0xf3f6f8], [0.58, 0.28, 0.8, 0x3d6db0, 0xf2a516], [0.86, 0.17, 0.9, 0x4f9a55, 0xffffff]].forEach(([o, h, s, a, b], i) => {
        const x = v.left + (((o * v.width - v.left * 0.09) % v.width) + v.width) % v.width + Math.sin(t * 0.8 + i * 2) * 34;
        const y = at(h) + Math.cos(t * 1.1 + i) * 18;
        const lean = Math.sin(t * 1.3 + i) * 7;
        const w = 25 * s;
        g.lineStyle(1, 0xffffff, 0.55);
        const pull = { x: x - 150 + i * 90, y: at(0.62) };
        const mid = { x: (x + pull.x) / 2 + 26, y: (y + pull.y) / 2 + 36 };
        g.lineBetween(x, y, mid.x, mid.y).lineBetween(mid.x, mid.y, pull.x, pull.y);
        fillShape(g, a, [{ x: x + lean, y: y - w * 1.2 }, { x: x + w, y }, { x: x - lean, y: y + w * 1.2 }, { x: x - w, y }]);
        fillShape(g, b, [{ x: x + lean, y: y - w * 1.2 }, { x: x + w, y }, { x, y }]);
        fillShape(g, b, [{ x: x - lean, y: y + w * 1.2 }, { x: x - w, y }, { x, y }]);
        for (let k = 0; k < 6; k++) {
          const ty = y + w * 1.2 + k * 9 * s;
          g.lineStyle(3 * s, k % 2 ? a : b, 0.9).lineBetween(x - lean + Math.sin(t * 5 - k * 0.7) * (3 + k), ty, x - lean + Math.sin(t * 5 - (k + 1) * 0.7) * (4 + k), ty + 9 * s);
        }
      });
    }
  }

  private drawSmoke(v: View, ground: Ground): void {
    const g = this.smoke.clear();
    const restTop = -v.height * 0.74;
    const offset = (v.top - restTop) * 0.15;
    for (const [nx, ny] of ground.smoke) {
      const p = nx - (v.left - 40) * 0.42;
      const x = v.left - 40 + (((p % WORLD) + WORLD) % WORLD);
      if (x > v.left + v.width + 60) continue;
      for (let i = 0; i < 9; i++) {
        const k = (((this.time * 0.13 + i / 9) % 1) + 1) % 1;
        g.fillStyle(0xf6f3ee, 0.3 * (1 - k) * Math.min(1, k * 8)).fillCircle(
          x + Math.sin(this.time * 0.7 + k * 5 + nx) * 11 * k + k * 34, -400 + ny + offset - k * 125, 5 + k * 20,
        );
      }
    }
  }

  private drawCrowd(v: View, calm: boolean): void {
    const g = this.crowd.clear();
    const right = v.left + v.width + 60;
    const e = this.excitement;
    for (const p of this.villagers) {
      if (p.x < v.left - 60 || p.x > right) continue;
      const beat = Math.sin(this.time * 11 + p.phase);
      const jump = calm ? 0 : Math.max(0, beat) * 17 * Math.min(1, e * 1.4);
      this.drawVillager(g, p, jump, Math.min(1, e * 2), Math.sin(this.time * 1.7 + p.phase) * 1.4);
    }
    // Bamboo barrier between the crowd and the field.
    const step = 74;
    for (let x = Math.max(290, Math.floor(v.left / step) * step); x < Math.min(right, 3260); x += step) {
      g.lineStyle(6, 0x6b4a28).lineBetween(x, -1, x, -31);
      g.lineStyle(2.4, 0xd9b877).lineBetween(x - 1, -1, x - 1, -31);
      if (x + step < 3260) {
        g.lineStyle(5, 0x6b4a28).lineBetween(x, -25, x + step, -25);
        g.lineStyle(2, 0xd9b877).lineBetween(x, -26, x + step, -26);
      }
    }
  }

  private drawVillager(g: G, p: Villager, jump: number, arms: number, sway: number): void {
    const s = p.size;
    const { x } = p;
    const y = -5 - jump;
    const dark = Phaser.Display.Color.IntegerToColor(p.top).darken(16).color;
    g.fillStyle(0x1c1830, 0.2).fillEllipse(x + 7, -4, 42 * s, 7 * s);
    if (p.sari) {
      fillShape(g, p.skirt, [{ x: x - 9 * s, y: y - 58 * s }, { x: x + 9 * s, y: y - 58 * s }, { x: x + 17 * s, y }, { x: x - 17 * s, y }]);
      g.lineStyle(3 * s, 0xf2c14e).lineBetween(x - 16 * s, y - 3 * s, x + 16 * s, y - 3 * s);
    } else {
      g.lineStyle(9 * s, 0x3b4252).lineBetween(x - 5 * s, y - 45 * s, x - 7 * s, y).lineBetween(x + 5 * s, y - 45 * s, x + 7 * s, y);
    }
    // Arms rest at the side and go up for a cheer.
    for (const side of [-1, 1]) {
      const hx = x + side * (17 + arms * 3) * s + sway;
      const hy = y - (50 + arms * 78) * s;
      const ex = x + side * (17 + arms * 4) * s;
      const ey = y - (66 + arms * 24) * s;
      g.lineStyle(6.5 * s, dark).lineBetween(x + side * 9 * s, y - 80 * s, ex, ey);
      g.lineStyle(5.5 * s, p.skin).lineBetween(ex, ey, hx, hy);
      g.fillStyle(p.skin).fillCircle(hx, hy, 4 * s);
    }
    fillShape(g, p.top, [{ x: x - 12 * s, y: y - 86 * s }, { x: x + 12 * s, y: y - 86 * s }, { x: x + 11 * s, y: y - 44 * s }, { x: x - 11 * s, y: y - 44 * s }]);
    fillShape(g, dark, [{ x: x + 4 * s, y: y - 86 * s }, { x: x + 12 * s, y: y - 86 * s }, { x: x + 11 * s, y: y - 44 * s }, { x: x + 4 * s, y: y - 44 * s }]);
    if (p.sari) g.lineStyle(6 * s, p.skirt).lineBetween(x + 10 * s, y - 84 * s, x - 9 * s, y - 50 * s);

    const hx = x + sway * 0.6;
    const hy = y - 99 * s;
    if (p.sari) g.fillStyle(0x2b2024).fillCircle(hx + 1, hy - 1 * s, 13 * s).fillCircle(hx + 9 * s, hy + 7 * s, 5 * s);
    g.fillStyle(p.skin).fillCircle(hx, hy, 11 * s);
    if (!p.sari) g.fillStyle(0x2b2024).fillEllipse(hx, hy - 7 * s, 22 * s, 10 * s);
    if (p.hat && !p.sari) {
      fillShape(g, p.hat, [{ x: hx - 12 * s, y: hy - 5 * s }, { x: hx + 12 * s, y: hy - 7 * s }, { x: hx + 8 * s, y: hy - 19 * s }, { x: hx - 9 * s, y: hy - 16 * s }]);
    }
    g.fillStyle(0x2b2024).fillCircle(hx - 6 * s, hy, 1.6 * s).fillCircle(hx + 1 * s, hy, 1.6 * s);
    if (p.sari) g.fillStyle(0xc3272b).fillCircle(hx - 2.5 * s, hy - 4 * s, 1.5 * s);
    if (arms > 0.3) g.fillStyle(0x7a2a24).fillEllipse(hx - 2.5 * s, hy + 5 * s, 6 * s, 5 * s);
    else g.lineStyle(1.4, 0x7a3a2c).lineBetween(hx - 5 * s, hy + 5 * s, hx, hy + 5 * s);
  }

  private drawEffects(dt: number): void {
    const g = this.effects.clear();
    for (const r of this.rings) {
      r.age += dt;
      if (r.age < 0) continue;
      const k = Math.min(1, r.age / r.length);
      const size = r.size * (1 - (1 - k) ** 3);
      g.lineStyle((r.flat ? 5 : 11) * (1 - k) + 1, r.colour, (1 - k) * 0.9);
      if (r.flat) {
        g.strokeEllipse(r.x, r.y, size * 2, size * 0.36);
        continue;
      }
      g.strokeCircle(r.x, r.y, size);
      g.lineStyle(3 * (1 - k) + 0.5, r.colour, (1 - k) * 0.9);
      // Speed lines that shoot out from the strike.
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU + r.size;
        const from = size * (1.1 + (i % 2) * 0.08);
        const to = size * (1.32 + (i % 3) * 0.2);
        g.lineBetween(r.x + Math.cos(a) * from, r.y + Math.sin(a) * from, r.x + Math.cos(a) * to, r.y + Math.sin(a) * to);
      }
    }
    this.rings = this.rings.filter((r) => r.age < r.length);
  }
}
