import { describe, expect, it } from 'vitest';
import { GRAVITY, IDEAL_HEIGHT, gradeFor, idealTime, landingX, newBiyo, step, strike, toDandi } from '../src/game/physics';

const FLICK = 640;

function distance(error: number, wind = 0): number {
  const hit = strike(idealTime(FLICK) + error, FLICK);
  const b = { ...newBiyo(), y: IDEAL_HEIGHT, vx: hit.vx, vy: hit.vy, resting: false };
  for (let i = 0; i < 5000 && !b.resting; i++) step(b, 1 / 120, wind);
  expect(b.resting).toBe(true);
  return toDandi(b.x);
}

describe('timing', () => {
  it('puts the ideal moment at the ideal height', () => {
    const t = idealTime(FLICK);
    expect(5 + FLICK * t - 0.5 * GRAVITY * t * t).toBeCloseTo(IDEAL_HEIGHT, 5);
  });

  it('grades by distance from the ideal moment', () => {
    expect([0, 0.05, 0.1, -0.2, -0.3, 0.2].map(gradeFor)).toEqual(['perfect', 'great', 'good', 'poor', 'miss', 'miss']);
  });
});

describe('flight', () => {
  it('sends better timed hits further', () => {
    expect(distance(0)).toBeGreaterThan(distance(0.05));
    expect(distance(0.05)).toBeGreaterThan(distance(0.1));
    expect(distance(0)).toBeGreaterThan(distance(-0.05));
    expect(distance(-0.05)).toBeGreaterThan(distance(-0.2));
  });

  it('is pushed by the wind', () => {
    expect(distance(0, 200)).toBeGreaterThan(distance(0));
    expect(distance(0, -200)).toBeLessThan(distance(0));
  });

  it('predicts the first landing point', () => {
    const hit = strike(idealTime(FLICK) - 0.05, FLICK);
    const b = { ...newBiyo(), y: IDEAL_HEIGHT, vx: hit.vx, vy: hit.vy, resting: false };
    const guess = landingX(b, 60);
    while (!step(b, 1 / 120, 60));
    expect(Math.abs(b.x - guess)).toBeLessThan(25);
  });
});
