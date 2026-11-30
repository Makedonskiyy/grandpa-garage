import { describe, it, expect } from 'vitest';
import { rivalProfile } from '../src/systems/rival.js';
import { getTest } from '../src/systems/simulate.js';

describe('разгон Палыча', () => {
  const { rivalTime, formula } = getTest('race');
  const p = rivalProfile({ distance: formula.distance, time: rivalTime, reaction: 0.3 });

  it('финиширует ровно за заданное время', () => {
    expect(p.at(rivalTime)).toBeCloseTo(formula.distance, 8);
  });

  it('при переключении уменьшается ускорение, скорость растёт без провала', () => {
    const shift = 1.5 + 0.3;
    expect(p.accelAt(shift)).toBeLessThan(p.accelAt(shift - 0.25) * 0.15);
    for (let t = shift - 0.25; t < shift + 0.25; t += 0.005) {
      expect(p.speedAt(t + 0.005)).toBeGreaterThanOrEqual(p.speedAt(t));
      expect((p.at(t + 0.001) - p.at(t - 0.001)) / 0.002).toBeCloseTo(p.speedAt(t), 3);
    }
  });

  it('до реакции стоит, потом только едет вперёд', () => {
    expect(p.at(0.2)).toBe(0);
    let prev = 0;
    for (let t = 0.3; t < 14; t += 0.25) {
      const x = p.at(t);
      expect(x).toBeGreaterThanOrEqual(prev);
      prev = x;
    }
  });

  it('правдоподобная скорость на финише (как у быстрой машины на 400 м)', () => {
    const kmh = p.speedAt(rivalTime) * 3.6;
    expect(kmh).toBeGreaterThan(140);
    expect(kmh).toBeLessThan(220);
  });
});
