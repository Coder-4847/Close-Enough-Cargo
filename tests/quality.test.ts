import { describe, expect, it } from 'vitest';
import { AutoQuality } from '../src/render/quality';

const run = (a: AutoQuality, dt: number, seconds: number): void => {
  for (let t = 0; t < seconds; t += dt) a.sample(dt);
};

describe('automatic quality', () => {
  it('steps down when frames are slow, as far as low', () => {
    const a = new AutoQuality('high');
    run(a, 1 / 20, 8);
    expect(a.level).toBe('medium');
    run(a, 1 / 20, 30);
    expect(a.level).toBe('low');
  });

  it('climbs when there is room, and never above high', () => {
    const a = new AutoQuality('low');
    run(a, 1 / 60, 90);
    expect(a.level).toBe('high');
  });

  it('does not bounce back to a level that was too slow', () => {
    const a = new AutoQuality('high');
    run(a, 1 / 25, 5);
    run(a, 1 / 60, 90);
    expect(a.level).toBe('medium');
  });

  it('ignores loading hitches', () => {
    const a = new AutoQuality('high');
    for (let i = 0; i < 20; i++) {
      a.sample(0.9);
      run(a, 1 / 60, 0.5);
    }
    expect(a.level).toBe('high');
  });

  it('still steps down when every frame is dreadful', () => {
    const a = new AutoQuality('high');
    for (let i = 0; i < 30; i++) a.sample(0.8);
    expect(a.level).toBe('low');
  });
});
