/**
 * Pure game rules: no Phaser, no DOM. Units are pixels and seconds, y points UP.
 * Everything you need for tuning how the game feels is in this file.
 */
export const DANDI = 60; // one dandi (stick) length in pixels
export const GRAVITY = 1000;
export const IDEAL_HEIGHT = 95; // best height to strike the falling biyo
const FULL_POWER = 1380;

export type Grade = 'perfect' | 'great' | 'good' | 'poor' | 'miss';

export interface Biyo {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  bounces: number;
  resting: boolean;
}

export interface Strike {
  grade: Grade;
  /** Seconds from the ideal moment. Negative is early, positive is late. */
  error: number;
  vx: number;
  vy: number;
}

export const newBiyo = (): Biyo => ({
  x: 0, y: 5, vx: 0, vy: 0, rot: 0, spin: 0, bounces: 0, resting: true,
});

/** Time after the flick when the biyo falls through the ideal height. */
export function idealTime(flickSpeed: number): number {
  const drop = flickSpeed ** 2 - 2 * GRAVITY * (IDEAL_HEIGHT - 5);
  return (flickSpeed + Math.sqrt(Math.max(0, drop))) / GRAVITY;
}

export function gradeFor(error: number): Grade {
  if (error < -0.24 || error > 0.125) return 'miss';
  const e = Math.abs(error);
  if (e <= 0.032) return 'perfect';
  if (e <= 0.07) return 'great';
  if (e <= 0.12) return 'good';
  return 'poor';
}

const POWER: Record<Grade, number> = { perfect: 1, great: 0.9, good: 0.77, poor: 0.6, miss: 0 };

/** Early hits go high and are easy to catch. Late hits stay low. */
export function strike(timeSinceFlick: number, flickSpeed: number): Strike {
  const error = timeSinceFlick - idealTime(flickSpeed);
  const grade = gradeFor(error);
  const degrees = error < 0 ? 43 - error * 120 : 43 - error * 210;
  const angle = (degrees * Math.PI) / 180;
  const speed = FULL_POWER * POWER[grade];
  return { grade, error, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
}

/** Moves the biyo one step. Returns true on the step where it touches the ground. */
export function step(b: Biyo, dt: number, wind: number): boolean {
  if (b.resting) return false;
  if (b.y > 5 || b.vy > 0) {
    b.vx += wind * dt;
    b.vy -= GRAVITY * dt;
  }
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.rot += b.spin * dt;
  if (b.y > 5 || b.vy > 0) return false;

  b.y = 5;
  b.bounces++;
  b.vy = -b.vy * 0.32;
  b.vx *= 0.52;
  b.spin *= 0.55;
  if (b.vy < 60) {
    b.vy = 0;
    b.vx = 0;
    b.resting = true;
  }
  return true;
}

/** Where the biyo will first touch the ground. Fielders use this to run. */
export function landingX(b: Biyo, wind: number): number {
  const t = (b.vy + Math.sqrt(b.vy ** 2 + 2 * GRAVITY * Math.max(0, b.y - 5))) / GRAVITY;
  return b.x + b.vx * t + 0.5 * wind * t * t;
}

export const toDandi = (x: number): number => Math.max(0, Math.round(x / DANDI));
