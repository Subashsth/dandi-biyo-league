import type { Hud } from '../ui/hud';
import { shout, sounds } from '../lib/audio';
import { GROUNDS, type Ground } from './grounds';
import { DANDI, idealTime, landingX, newBiyo, step, strike, toDandi, type Strike } from './physics';

export const TURNS = 5;
const STEP = 1 / 120;
const STREAK_BONUS = 5;

export type Phase = 'menu' | 'ready' | 'flicked' | 'flying' | 'result' | 'over';
export interface Fielder { x: number; phase: number; run: number; reach: number; facing: 1 | -1; holding: boolean; }

/** What the picture should show. The match itself knows nothing about graphics. */
export interface MatchView {
  onTurn(): void;
  onFlick(): void;
  onSwing(height: number): void;
  onHit(strike: Strike): void;
  onBounce(first: boolean): void;
  onResult(kind: 'landed' | 'caught' | 'miss', points: number): void;
  onOver(won: boolean): void;
}

const between = (a: number, b: number) => a + Math.random() * (b - a);
const ease = (from: number, to: number, k: number) => from + (to - from) * k;

/** Rules and turn flow for one innings. Distances are in physics pixels, as in physics.ts. */
export class Match {
  phase: Phase = 'menu';
  ground: Ground = GROUNDS[0];
  biyo = newBiyo();
  fielders: Fielder[] = [];
  scores: number[] = [];
  marks: number[] = [];
  wind = 0;
  clock = 0;
  hit: Strike | null = null;
  flickSpeed = 640;
  private streak = 0;
  private slow = 0;
  private carry = 0;
  private launchIn = -1;

  constructor(private hud: Hud, private view: MatchView, private calm: boolean) {}

  /** Seconds until the perfect moment. */
  get untilIdeal(): number {
    return idealTime(this.flickSpeed) - this.clock;
  }

  menu(): void {
    this.clear();
    this.fielders = [];
    this.marks = [];
    this.wind = 0;
    this.setPhase('menu');
  }

  start(ground: Ground): void {
    this.ground = ground;
    this.scores = [];
    this.marks = [];
    this.streak = 0;
    this.nextTurn();
  }

  action(): void {
    if (this.phase === 'ready' && this.clock > 0.25) this.flick();
    else if (this.phase === 'flicked' && !this.hit) this.swing();
    else if (this.phase === 'result' && this.clock > 0.5) this.finishTurn();
  }

  /** Returns the game time that passed, which is shorter during slow motion. */
  update(real: number): number {
    const dt = this.slow > 0 ? real * 0.12 : real;
    this.slow = Math.max(0, this.slow - real);
    this.clock += dt;
    if (this.launchIn >= 0 && this.hit) {
      this.launchIn -= dt;
      if (this.launchIn < 0) this.launch(this.hit);
    }
    this.carry += dt;
    while (this.carry >= STEP) {
      this.carry -= STEP;
      if (this.phase === 'flicked' || this.phase === 'flying') this.simulate();
    }
    if (this.phase === 'result' && this.clock > 2.2) this.finishTurn();
    for (const f of this.fielders) {
      if (this.phase === 'result' || this.phase === 'over') f.run *= Math.exp(-dt * 6);
      f.phase += dt * (1.2 + f.run * 11);
    }
    return dt;
  }

  private setPhase(phase: Phase): void {
    this.phase = phase;
    this.clock = 0;
  }

  private clear(): void {
    this.biyo = newBiyo();
    this.hit = null;
    this.launchIn = -1;
    this.slow = 0;
  }

  private nextTurn(): void {
    this.clear();
    this.wind = Math.round(between(-1, 1) * this.ground.wind);
    // Later turns change the flick height, so the rhythm cannot be memorised.
    this.flickSpeed = 640 * (1 + between(-0.03, 0.03) * this.scores.length);
    const n = this.ground.fielders;
    this.fielders = Array.from({ length: n }, (_, i) => ({
      x: (11 + (24 / n) * (i + between(0.15, 0.85))) * DANDI, phase: i * 2, run: 0, reach: 0, facing: -1 as const, holding: false,
    }));
    this.setPhase('ready');
    this.view.onTurn();
    this.hud.turn(this.scores, this.ground, this.wind);
    this.hud.hint(this.scores.length === 0 ? 'Tap to flick the biyo up' : 'Tap to flick');
  }

  private flick(): void {
    this.setPhase('flicked');
    Object.assign(this.biyo, { vy: this.flickSpeed, resting: false, spin: 9 });
    sounds.flick();
    shout('flick');
    this.view.onFlick();
    this.hud.hint(this.scores.length === 0 ? 'Tap again when the ring closes' : '');
  }

  private swing(): void {
    this.hit = strike(this.clock, this.flickSpeed);
    this.launchIn = 0.06;
    this.view.onSwing(this.biyo.y);
    sounds.swing();
    this.hud.hint('');
  }

  private launch(hit: Strike): void {
    this.launchIn = -1;
    if (hit.grade === 'miss') return; // The biyo keeps falling and ends the turn.
    Object.assign(this.biyo, { vx: hit.vx, vy: hit.vy, spin: -26, bounces: 0 });
    this.setPhase('flying');
    const perfect = hit.grade === 'perfect';
    if (!this.calm) this.slow = perfect ? 0.24 : 0.07;
    sounds.hit(perfect ? 1 : 0.7);
    if (perfect) shout('perfect', 0.09);
    else if (hit.grade === 'great') shout('good', 0.12);
    const early = hit.error < 0;
    const label = { perfect: 'Perfect!', great: 'Great hit', good: early ? 'A bit early' : 'A bit late', poor: early ? 'Too early' : 'Too late' };
    this.hud.call(label[hit.grade], perfect ? 'gold' : 'plain');
    this.view.onHit(hit);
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
      this.marks.push(this.biyo.x);
      this.hud.landed(points, extra);
      if (points >= 28) sounds.cheer();
    } else {
      this.hud.call(kind === 'caught' ? 'Caught!' : 'Missed', 'bad');
      sounds.out();
      shout(kind === 'caught' ? 'caught' : 'miss');
    }
    this.hud.score(this.scores, this.ground);
    this.view.onResult(kind, points);
  }

  private finishTurn(): void {
    this.hud.clearCall();
    if (this.scores.length < TURNS) return this.nextTurn();
    this.setPhase('over');
    const won = this.scores.reduce((a, b) => a + b, 0) >= this.ground.target;
    if (won) sounds.cheer();
    shout(won ? 'win' : 'lose', 0.35);
    this.view.onOver(won);
    this.hud.finish(this.ground, this.scores);
  }

  private simulate(): void {
    const b = this.biyo;
    const touched = step(b, STEP, this.phase === 'flying' ? this.wind : 0);
    if (this.phase === 'flicked') {
      if (touched && this.launchIn < 0) {
        b.resting = true;
        this.view.onBounce(false);
        this.endTurn('miss');
      }
      return;
    }
    if (touched) {
      sounds.land();
      this.view.onBounce(b.bounces === 1);
    }
    // Fielders chase the landing spot. A perfect hit is too fast to catch in the air.
    if (this.clock > 0.4) {
      const goal = b.bounces ? b.x : landingX(b, this.wind);
      const speed = this.ground.id === 'namche' ? 150 : 120;
      for (const f of this.fielders) {
        const gap = goal - f.x;
        const chase = Math.abs(gap) < 330 && Math.abs(gap) > 6 && !b.resting;
        f.run = ease(f.run, chase ? 1 : 0, 0.08);
        if (chase) {
          f.facing = gap > 0 ? 1 : -1;
          f.x += Math.sign(gap) * speed * STEP;
        }
        const close = Math.abs(b.x - f.x) < 30;
        const canCatch = b.bounces === 0 && b.vy < 0 && this.hit?.grade !== 'perfect';
        f.reach = ease(f.reach, canCatch && Math.abs(b.x - f.x) < 150 && b.y < 320 ? 1 : 0, 0.07);
        if (close && canCatch && b.y < 150) {
          f.holding = true;
          b.resting = true;
          return this.endTurn('caught');
        }
        if (close && b.bounces > 0 && b.y < 40) b.resting = true; // stopped along the ground
      }
    }
    if (b.resting) {
      b.y = 5;
      this.endTurn('landed');
    }
  }
}
