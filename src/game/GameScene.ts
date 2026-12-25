import Phaser from 'phaser';
import type { Hud } from '../ui/hud';
import { shout, sounds } from '../lib/audio';
import { drawFigure, fielderPose, fillShape, mixPose, POSES, type Look, type Pose } from './figures';
import { GROUNDS, type Ground } from './grounds';
import {
  DANDI, IDEAL_HEIGHT, idealTime, landingX, newBiyo, step, strike, toDandi, type Grade, type Strike,
} from './physics';
import { Life } from './life';
import { Scenery } from './scenery';

export const TURNS = 5;
const STEP = 1 / 120;
const STREAK_BONUS = 5;

type Phase = 'menu' | 'ready' | 'flicked' | 'flying' | 'result' | 'over';
interface Fielder { x: number; phase: number; run: number; reach: number; facing: 1 | -1; look: Look; holding: boolean; }
interface Move { from: Pose; to: Pose; time: number; length: number; }

const BATTER: Look = { skin: 0xc98b5e, shirt: 0xf3f6f8, vest: 0x1d3a63, trousers: 0xe4e8ea, topi: 0xc3272b };
const GRADE_COLOR: Record<Grade, number> = { perfect: 0xf2a516, great: 0xffffff, good: 0xffffff, poor: 0xd8dde2, miss: 0xd8dde2 };

export class GameScene extends Phaser.Scene {
  phase: Phase = 'menu';
  whenReady = (): void => {};
  private ground: Ground = GROUNDS[0];
  private biyo = newBiyo();
  private fielders: Fielder[] = [];
  private scores: number[] = [];
  private streak = 0;
  private wind = 0;
  private flickSpeed = 640;
  private clock = 0; // seconds since the current phase started
  private slow = 0; // remaining slow-motion time, in real seconds
  private carry = 0; // left-over time for the fixed physics step
  private hit: Strike | null = null;
  private launchIn = -1;
  private pose: Pose = { ...POSES.address };
  private moves: Move[] = [];
  private trail: { x: number; y: number }[] = [];
  private flags: number[] = [];
  private userZoom = 1;
  private view = { x: 0, y: 0, zoom: 1 };
  private scenery!: Scenery;
  private life!: Life;
  private back!: Phaser.GameObjects.Graphics;
  private front!: Phaser.GameObjects.Graphics;
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private hud: Hud) {
    super('game');
  }

  create(): void {
    this.scenery = new Scenery(this);
    this.life = new Life(this);
    this.back = this.add.graphics().setDepth(0);
    this.front = this.add.graphics().setDepth(5);

    const dot = this.make.graphics({}, false);
    dot.fillStyle(0xffffff, 1).fillCircle(8, 8, 8).generateTexture('dot', 16, 16).destroy();
    this.dust = this.add.particles(0, 0, 'dot', {
      emitting: false, lifespan: { min: 350, max: 800 }, speed: { min: 30, max: 190 }, angle: { min: 195, max: 345 },
      gravityY: 260, scale: { start: 0.75, end: 0 }, alpha: { start: 0.8, end: 0 },
    }).setDepth(4);
    this.sparks = this.add.particles(0, 0, 'dot', {
      emitting: false, lifespan: { min: 250, max: 620 }, speed: { min: 140, max: 520 },
      scale: { start: 0.6, end: 0 }, tint: [0xf2a516, 0xffffff, 0xc3272b],
    }).setDepth(6);

    this.setGround(this.hud.featured);
    const goal = this.cameraGoal();
    this.view = goal;
    this.whenReady();
  }

  private setGround(ground: Ground): void {
    this.ground = ground;
    this.wind = 0;
    this.scenery.theme(ground);
    this.life.theme(ground);
    this.dust.setParticleTint(ground.dust);
  }

  preview(ground: Ground): void {
    this.flags = [];
    this.setGround(ground);
  }

  showMenu(): void {
    this.reset();
    this.flags = [];
    this.setPhase('menu');
  }

  startInnings(ground: Ground): void {
    this.setGround(ground);
    this.scores = [];
    this.flags = [];
    this.streak = 0;
    this.nextTurn();
  }

  /** Zoom chosen by the player. Above 1 is closer. Pass 0 to go back to normal. */
  zoomBy(factor: number): void {
    this.userZoom = factor === 0 ? 1 : Phaser.Math.Clamp(this.userZoom * factor, 0.65, 1.7);
  }

  /** The one control in the game: tap, click or press Space. */
  action(): void {
    if (this.phase === 'ready' && this.clock > 0.25) this.flick();
    else if (this.phase === 'flicked' && !this.hit) this.swing();
    else if (this.phase === 'result' && this.clock > 0.5) this.finishTurn();
  }

  // ---- Turn flow ---------------------------------------------------------

  private setPhase(phase: Phase): void {
    this.phase = phase;
    this.clock = 0;
  }

  private reset(): void {
    this.biyo = newBiyo();
    this.hit = null;
    this.launchIn = -1;
    this.trail = [];
    this.life.reset();
    this.slow = 0;
    this.carry = 0;
    this.moves = [];
    this.moveTo(POSES.address, 0.35);
  }

  private nextTurn(): void {
    this.reset();
    this.wind = Math.round(Phaser.Math.FloatBetween(-1, 1) * this.ground.wind);
    // Later turns change the flick height, so the rhythm cannot be memorised.
    this.flickSpeed = 640 * (1 + Phaser.Math.FloatBetween(-0.03, 0.03) * this.scores.length);
    this.placeFielders();
    this.setPhase('ready');
    this.hud.turn(this.scores, this.ground, this.wind);
    this.hud.hint(this.scores.length === 0 ? 'Tap to flick the biyo up' : 'Tap to flick');
  }

  private placeFielders(): void {
    const n = this.ground.fielders;
    this.fielders = Array.from({ length: n }, (_, i) => {
      const slot = 24 / n;
      return {
        x: (11 + slot * i + Phaser.Math.FloatBetween(0.15, 0.85) * slot) * DANDI,
        phase: i * 2, run: 0, reach: 0, facing: -1 as const, holding: false,
        look: { skin: 0xb97a50, shirt: 0xe9edf0, vest: this.ground.shirts[i % this.ground.shirts.length], trousers: 0x3b4252, topi: i % 2 ? 0xf2a516 : 0x2b2430 },
      };
    });
  }

  private flick(): void {
    this.setPhase('flicked');
    Object.assign(this.biyo, { vy: this.flickSpeed, resting: false, spin: 9 });
    this.moves = [];
    this.moveTo(POSES.flick, 0.08);
    this.moveTo(POSES.ready, 0.42);
    this.dust.explode(8, 0, -4);
    sounds.flick();
    shout('flick');
    this.hud.hint(this.scores.length === 0 ? 'Tap again when the ring closes' : '');
  }

  private swing(): void {
    this.hit = strike(this.clock, this.flickSpeed);
    this.launchIn = 0.045;
    const height = Phaser.Math.Clamp(this.biyo.y, 40, 150);
    this.moves = [];
    this.moveTo({ ...POSES.contact, handY: height - 4 }, 0.045);
    this.moveTo(POSES.follow, 0.2);
    sounds.swing();
    this.hud.hint('');
  }

  private launch(hit: Strike): void {
    this.launchIn = -1;
    if (hit.grade === 'miss') return; // The biyo keeps falling and ends the turn.
    Object.assign(this.biyo, { vx: hit.vx, vy: hit.vy, spin: -26, bounces: 0 });
    this.setPhase('flying');
    const { x, y } = this.biyo;
    const perfect = hit.grade === 'perfect';
    this.life.hit(x, -y, perfect);
    if (perfect || hit.grade === 'great') this.life.cheer(perfect ? 1 : 0.6);
    this.sparks.explode(perfect ? 34 : 12, x, -y);
    sounds.hit(perfect ? 1 : 0.7);
    if (perfect) shout('perfect', 0.09); // just after the crack of the stick
    else if (hit.grade === 'great') shout('good', 0.12);
    if (!this.calm) {
      this.slow = perfect ? 0.22 : 0.07;
      this.cameras.main.shake(perfect ? 190 : 90, perfect ? 0.009 : 0.004);
    }
    const early = hit.error < 0;
    const label: Record<Grade, string> = {
      perfect: 'Perfect!', great: 'Great hit', good: early ? 'A bit early' : 'A bit late', poor: early ? 'Too early' : 'Too late', miss: '',
    };
    this.hud.call(label[hit.grade], perfect ? 'gold' : 'plain');
  }

  private endTurn(kind: 'landed' | 'caught' | 'miss'): void {
    this.setPhase('result');
    let points = kind === 'landed' ? toDandi(this.biyo.x) : 0;
    let extra = '';
    if (kind === 'landed' && this.hit?.grade === 'perfect') {
      if (++this.streak > 1) {
        points += STREAK_BONUS;
        extra = `Includes +${STREAK_BONUS} for ${this.streak} perfects in a row`;
      }
    } else this.streak = 0;

    this.scores.push(points);
    if (kind === 'landed') {
      this.flags.push(this.biyo.x);
      this.hud.landed(points, extra);
      this.moveTo(points >= 28 ? POSES.cheer : POSES.address, 0.4);
      if (points >= 28) {
        sounds.cheer();
        this.life.cheer(1);
        this.life.celebrate(this.biyo.x, -20);
      }
    } else {
      this.hud.call(kind === 'caught' ? 'Caught!' : 'Missed', 'bad');
      this.moveTo(POSES.slump, 0.4);
      sounds.out();
      shout(kind === 'caught' ? 'caught' : 'miss');
    }
    this.hud.score(this.scores, this.ground);
  }

  private finishTurn(): void {
    this.hud.clearCall();
    if (this.scores.length < TURNS) return this.nextTurn();
    this.setPhase('over');
    const total = this.scores.reduce((a, b) => a + b, 0);
    this.moves = [];
    this.moveTo(total >= this.ground.target ? POSES.cheer : POSES.slump, 0.5);
    if (total >= this.ground.target) {
      sounds.cheer();
      this.life.cheer(1);
      this.life.celebrate(-60, -150);
    }
    shout(total >= this.ground.target ? 'win' : 'lose', 0.35);
    this.hud.finish(this.ground, this.scores);
  }

  // ---- Frame update ------------------------------------------------------

  update(_time: number, deltaMs: number): void {
    const real = Math.min(deltaMs / 1000, 0.05);
    const dt = this.slow > 0 ? real * 0.12 : real;
    this.slow = Math.max(0, this.slow - real);
    this.clock += dt;

    if (this.launchIn >= 0 && this.hit) {
      this.launchIn -= dt;
      if (this.launchIn < 0) this.launch(this.hit);
    }
    if (this.phase === 'flicked' || this.phase === 'flying') {
      this.carry += dt;
      while (this.carry >= STEP && (this.phase === 'flicked' || this.phase === 'flying')) {
        this.carry -= STEP;
        this.simulate();
      }
    }
    if (this.phase === 'result' && this.clock > 2) this.finishTurn();

    this.animatePose(dt);
    this.animateFielders(dt);
    this.moveCamera(real);
    this.draw();
    this.hud.radar(this.fielders.map((f) => f.x), this.phase === 'flying' || this.phase === 'result' ? this.biyo.x : 0, this.flags);
  }

  private simulate(): void {
    const b = this.biyo;
    const touched = step(b, STEP, this.phase === 'flying' ? this.wind : 0);
    if (this.phase === 'flicked') {
      if (touched && this.launchIn < 0) {
        b.resting = true;
        this.dust.explode(6, b.x, -4);
        this.endTurn('miss');
      }
      return;
    }

    this.trail.push({ x: b.x, y: b.y });
    if (this.trail.length > 34) this.trail.shift();
    if (touched) {
      this.dust.explode(b.bounces === 1 ? 22 : 8, b.x, -4);
      sounds.land();
      this.life.land(b.x, b.bounces === 1);
    }

    // Fielders chase the landing spot. A perfect hit is too fast to catch in the air.
    if (this.clock > 0.4) {
      const goal = b.bounces ? b.x : landingX(b, this.wind);
      const speed = this.ground.id === 'namche' ? 150 : 120;
      for (const f of this.fielders) {
        const gap = goal - f.x;
        const near = Math.abs(gap) < 330 && !b.resting;
        f.run = Phaser.Math.Linear(f.run, near && Math.abs(gap) > 6 ? 1 : 0, 0.08);
        if (near && Math.abs(gap) > 6) {
          f.facing = gap > 0 ? 1 : -1;
          f.x += Math.sign(gap) * speed * STEP;
        }
        const close = Math.abs(b.x - f.x) < 30;
        const canCatch = b.bounces === 0 && b.vy < 0 && this.hit?.grade !== 'perfect';
        f.reach = Phaser.Math.Linear(f.reach, canCatch && Math.abs(b.x - f.x) < 150 && b.y < 320 ? 1 : 0, 0.07);
        if (close && canCatch && b.y < 135) {
          f.holding = true;
          f.reach = 1;
          b.resting = true;
          return this.endTurn('caught');
        }
        if (close && b.bounces > 0 && b.y < 40 && !b.resting) b.resting = true; // stopped along the ground
      }
    }
    if (b.resting) {
      b.y = 5;
      this.endTurn('landed');
    }
  }

  private moveTo(to: Pose, length: number): void {
    this.moves.push({ from: this.pose, to, time: 0, length });
  }

  private animatePose(dt: number): void {
    const move = this.moves[0];
    if (!move) return;
    if (move.time === 0) move.from = { ...this.pose };
    move.time += dt;
    const t = Math.min(1, move.time / move.length);
    this.pose = mixPose(move.from, move.to, move.length < 0.1 ? t : 1 - (1 - t) ** 3);
    if (t === 1) this.moves.shift();
  }

  private animateFielders(dt: number): void {
    for (const f of this.fielders) {
      if (this.phase === 'result' || this.phase === 'over') f.run *= 0.9;
      f.phase += dt * (3 + f.run * 11);
    }
  }

  // ---- Camera ------------------------------------------------------------

  private cameraGoal(): { x: number; y: number; zoom: number } {
    const { width, height } = this.scale;
    const portrait = height > width;
    const zoom = Math.min(height / 720, width / 480);
    const flying = (this.phase === 'flying' || this.phase === 'result') && this.hit && this.hit.grade !== 'miss';
    const playing = this.phase !== 'menu' && this.phase !== 'over';
    const z = zoom * (flying ? 0.84 : 1) * (playing ? this.userZoom : 1);
    const w = width / z;
    const h = height / z;
    // y is the camera centre. Ground sits lower on the screen as this gets more negative.
    if (this.phase === 'menu' || this.phase === 'over') {
      return portrait ? { x: -36, y: this.phase === 'menu' ? -h * 0.02 : h * 0.06, zoom: z } : { x: -36 - w * 0.24, y: -h * 0.06, zoom: z };
    }
    const home = w * (portrait ? 0.14 : 0.2);
    if (!flying) return { x: home, y: -h * 0.24, zoom: z };
    const b = this.biyo;
    return {
      x: Math.max(home, b.x + Phaser.Math.Clamp(b.vx * 0.16, 0, w * 0.2)),
      y: Math.min(-h * 0.24, -b.y + h * 0.2),
      zoom: z,
    };
  }

  private moveCamera(dt: number): void {
    const goal = this.cameraGoal();
    const flying = this.phase === 'flying';
    const ease = 1 - Math.exp(-dt * (flying ? 7 : 4));
    this.view.x += (goal.x - this.view.x) * ease;
    this.view.y += (goal.y - this.view.y) * ease;
    this.view.zoom += (goal.zoom - this.view.zoom) * (1 - Math.exp(-dt * 6));
    const { width, height } = this.scale;
    const w = width / this.view.zoom;
    const h = height / this.view.zoom;
    this.cameras.main.setZoom(this.view.zoom).centerOn(this.view.x, this.view.y);
    this.scenery.update(this.view.x - w / 2, this.view.y - h / 2, w, h, -h * 0.74, dt);
    this.life.update({ left: this.view.x - w / 2, top: this.view.y - h / 2, width: w, height: h }, dt, this.calm);
  }

  // ---- Drawing -----------------------------------------------------------

  private draw(): void {
    const g = this.back.clear();
    const f = this.front.clear();
    const now = this.time.now / 1000;
    const left = this.view.x - this.scale.width / this.view.zoom / 2 - 120;
    const right = this.view.x + this.scale.width / this.view.zoom / 2 + 120;

    this.drawDistancePosts(g, left, right, now);
    this.drawProp(g, now);
    this.flags.forEach((x) => {
      g.lineStyle(3, 0x6b4526).lineBetween(x, 0, x, -46);
      const flap = Math.sin(now * 5 + x) * 3;
      g.fillStyle(0xc3272b).fillTriangle(x, -46, x + 24, -38 + flap, x, -29);
    });

    // The small hole (khopi) where each turn begins.
    g.fillStyle(0x5d3d1a).fillEllipse(0, 3, 40, 9);
    g.fillStyle(0xd9b469).fillEllipse(-19, 0, 12, 8).fillEllipse(19, 0, 12, 8);

    for (const p of this.fielders) {
      const pose = fielderPose(p.phase, p.run, p.reach);
      drawFigure(g, p.x, p.facing, pose, p.look, false);
      if (p.holding) Object.assign(this.biyo, { x: p.x + pose.handX * p.facing, y: pose.handY + 6 });
    }
    drawFigure(g, 0, 1, this.pose, BATTER, true);

    const hot = this.hit?.grade === 'perfect';
    this.trail.forEach((p, i) => {
      const next = this.trail[i + 1];
      if (!next || this.phase !== 'flying') return;
      const t = i / this.trail.length;
      f.lineStyle(1 + t * 11, hot ? 0xf2a516 : 0xffffff, t * 0.6).lineBetween(p.x, -p.y, next.x, -next.y);
    });
    this.drawBiyo(f);
    if (this.phase === 'flicked' && !this.hit) this.drawTimingRing(f);
  }

  private drawBiyo(f: Phaser.GameObjects.Graphics): void {
    const { x, y, rot } = this.biyo;
    f.fillStyle(0x3a2a14, Phaser.Math.Clamp(0.3 - y / 2400, 0.08, 0.3)).fillEllipse(x, 3, 30, 7);
    const dx = Math.cos(rot) * 13;
    const dy = Math.sin(rot) * 13;
    f.lineStyle(10, 0x5d3517).lineBetween(x - dx, -y + dy, x + dx, -y - dy);
    f.lineStyle(7, 0xe9b872).lineBetween(x - dx, -y + dy, x + dx, -y - dy);
    f.fillStyle(0xc3272b).fillCircle(x - dx, -y + dy, 4.5).fillCircle(x + dx, -y - dy, 4.5);
  }

  /** The outer ring shrinks onto the biyo and meets the inner ring at the perfect moment. */
  private drawTimingRing(f: Phaser.GameObjects.Graphics): void {
    const left = idealTime(this.flickSpeed) - this.clock;
    const { x, y } = this.biyo;
    const ready = Math.abs(left) < 0.05;
    const color = ready ? GRADE_COLOR.perfect : 0xffffff;
    f.lineStyle(ready ? 6 : 3, color, 1).strokeCircle(x, -y, 26);
    if (left > 0) f.lineStyle(5, color, Phaser.Math.Clamp(1.2 - left, 0.15, 1)).strokeCircle(x, -y, 26 + left * 130);
    f.lineStyle(2, 0xffffff, 0.45);
    for (let i = -3; i <= 3; i++) if (i) f.lineBetween(i * 22 - 6, -IDEAL_HEIGHT, i * 22 + 6, -IDEAL_HEIGHT);
  }

  private drawDistancePosts(g: Phaser.GameObjects.Graphics, left: number, right: number, now: number): void {
    for (let n = 5; n <= 60; n += 5) {
      const x = n * DANDI;
      if (x < left || x > right) continue;
      const major = n % 10 === 0;
      g.lineStyle(major ? 9 : 6, 0x10233f, 0.75).lineBetween(x, 0, x, major ? -59 : -27);
      g.lineStyle(major ? 5 : 3, 0xf3f6f8, 1).lineBetween(x, 0, x, major ? -58 : -26);
      if (!major) continue;
      // One marigold for every ten dandi.
      for (let i = 0; i < n / 10; i++) {
        g.fillStyle(i % 2 ? 0xe2711d : 0xf2a516).fillCircle(x + Math.sin(now * 2 + i) * 1.2, -58 + i * 9, 6);
      }
    }
  }

  /** Each ground has its own landmark behind the batter. */
  private drawProp(g: Phaser.GameObjects.Graphics, now: number): void {
    const colors = [0x2f6fb5, 0xf3f6f8, 0xc3272b, 0x3a8f5c, 0xf2a516];
    const [x0, x1, top] = [-340, -160, 250];
    const pole = (ax: number, ay: number, bx: number, by: number, width = 7) => {
      g.lineStyle(width, 0x5d3d24).lineBetween(ax, ay, bx, by);
      g.lineStyle(width * 0.4, 0xa87a4c).lineBetween(ax - width * 0.18, ay, bx - width * 0.18, by);
    };

    if (this.ground.prop === 'swing') {
      // Bamboo Dashain swing (ping).
      const mid = (x0 + x1) / 2;
      const sway = Math.sin(now * 1.5) * 0.34;
      const seat = { x: mid + Math.sin(sway) * 205, y: -262 + Math.cos(sway) * 205 };
      pole(x0 - 6, 0, mid + 14, -285);
      pole(x1 + 6, 0, mid - 14, -285);
      pole(x0 + 38, 0, mid + 4, -285, 6);
      pole(x1 - 38, 0, mid - 4, -285, 6);
      g.lineStyle(2.5, 0xe6cf9a).lineBetween(mid - 6, -264, seat.x - 13, seat.y).lineBetween(mid + 6, -264, seat.x + 13, seat.y);
      g.lineStyle(7, 0x7a4a22).lineBetween(seat.x - 18, seat.y, seat.x + 18, seat.y);
      return;
    }
    if (this.ground.prop === 'poles') {
      // Tall dharchok flags, pulled by the desert wind.
      [x0, x0 + 88, x1].forEach((x, k) => {
        pole(x, 0, x, -290 + k * 22, 6);
        for (let i = 0; i < 11; i++) {
          const y = -280 + k * 22 + i * 18;
          const wave = (n: number) => 34 + Math.sin(now * 6 - n * 0.55 + k) * 7;
          fillShape(g, colors[(k * 2) % 5], [{ x, y }, { x: x + wave(i), y: y + 5 }, { x: x + wave(i + 1), y: y + 23 }, { x, y: y + 18.5 }]);
        }
      });
      return;
    }

    pole(x0, 0, x0, -top);
    pole(x1, 0, x1, -top + 30);
    const at = (t: number) => ({ x: x0 + (x1 - x0) * t, y: -top + 30 * t + Math.sin(t * Math.PI) * 34 });
    if (this.ground.prop === 'garland') {
      for (let i = 0; i <= 30; i++) {
        const p = at(i / 30);
        const y = p.y + Math.sin(now * 2 + i * 0.4) * 1.5;
        g.fillStyle(i % 2 ? 0xe2711d : 0xf2a516).fillCircle(p.x, y, 6.5);
        g.fillStyle(0xffd36b).fillCircle(p.x - 1.5, y - 1.5, 2.6);
        if (i % 6 === 3) for (let k = 1; k < 6; k++) g.fillStyle(k % 2 ? 0xf2a516 : 0xe2711d).fillCircle(p.x + Math.sin(now * 2 + k * 0.3) * k * 0.7, y + k * 10, 5.5);
      }
      return;
    }
    for (let i = 0; i < 9; i++) {
      const a = at(i / 9);
      const b = at((i + 1) / 9);
      const push = Math.sin(now * 3.4 + i * 0.8) * 4 + this.wind * 0.05;
      g.lineStyle(1.5, 0xf3f6f8, 0.9).lineBetween(a.x, a.y, b.x, b.y);
      fillShape(g, colors[i % 5], [
        { x: a.x + 1, y: a.y }, { x: b.x - 2, y: b.y }, { x: b.x - 2 + push, y: b.y + 25 }, { x: a.x + 1 + push, y: a.y + 25 },
      ]);
    }
  }
}
