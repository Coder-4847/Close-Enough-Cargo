import { describe, expect, it } from 'vitest';
import { createProvingGround } from '../src/sim/Route';
import { createHaulLoop, createRoute } from '../src/sim/routes';
import { Simulation } from '../src/sim/Simulation';
import { createTuning } from '../src/config/tuning';

describe.each([
  ['Mill Lane', () => createRoute('mill-lane')],
  ['Proving Ground', createProvingGround],
  ['Haul Loop', createHaulLoop],
])('%s', (_name, make) => {
  it('has an end no truck can drive past', () => {
    const route = make();
    const s = new Simulation(route, createTuning());
    s.phase = 'driving';
    const chassis = s.truck.chassis.body;
    const from = chassis.getPosition().x;
    const dx = route.endX - 45 - from;
    const dy = route.heightAt(from + dx) - route.heightAt(from) + 0.1;
    for (let b = s.physics.world.getBodyList(); b; b = b.getNext()) {
      if (!b.isDynamic() || Math.abs(b.getPosition().x - from) > 3) continue;
      if (b === chassis) continue;
      b.setTransform({ x: b.getPosition().x + dx, y: b.getPosition().y + dy }, b.getAngle());
      b.setLinearVelocity({ x: 24, y: 0 });
    }
    chassis.setTransform({ x: from + dx, y: chassis.getPosition().y + dy }, 0);
    chassis.setLinearVelocity({ x: 24, y: 0 });
    let furthest = 0;
    for (let i = 0; i < 1200; i++) {
      s.step({ gas: 1, brake: 0, tilt: 0 });
      furthest = Math.max(furthest, chassis.getPosition().x);
    }
    expect(furthest).toBeGreaterThan(route.endX - 20);
    expect(furthest).toBeLessThan(route.endX - 8);
  });
});
