import type { Device } from '../input/InputManager';
import type { Simulation } from '../sim/Simulation';

/** Loading this many is enough to have learned it. */
const ENOUGH = 2;

export interface Lesson {
  readonly text: string;
  /** Where the arrow points, in metres. */
  readonly at: { readonly x: number; readonly y: number } | null;
}

const GRAB: Record<Device, string> = {
  keyboard: 'Move the hook over it, then click or press {grab}',
  gamepad: 'Left stick moves the hook. Press A to grab',
  touch: 'Drag anywhere to move the hook, then tap Grab',
};
const DROP: Record<Device, string> = { keyboard: 'Click to let go', gamepad: 'Press A to let go', touch: 'Tap Let go' };
const LEAVE: Record<Device, string> = { keyboard: 'Good enough. Press Enter to drive off', gamepad: 'Good enough. Press X to drive off', touch: 'Good enough. Tap Drive off' };
const TILT: Record<Device, string> = { keyboard: '{noseUp} and {noseDown} tilt it in the air', gamepad: 'The left stick tilts it in the air', touch: 'The arrows tilt it in the air' };

/** What to say in the yard on the first delivery, and what to point at. */
export function yardLesson(sim: Simulation, device: Device): Lesson | null {
  const { crane, truck, route } = sim;
  if (!crane) return null;
  const { bed } = truck.spec;
  const middle = truck.deck.body.getWorldPoint({ x: (bed.from + bed.to) / 2, y: 0 });
  if (crane.held) {
    const x = crane.held.body.getPosition().x - truck.deck.body.getPosition().x;
    const over = x > bed.from + 0.3 && x < bed.to - 0.2;
    return { text: over ? DROP[device] : 'Swing it over the truck', at: over ? null : { x: middle.x, y: middle.y + 1.4 } };
  }
  const aboard = new Set(sim.load);
  if (aboard.size >= ENOUGH) return { text: LEAVE[device], at: null };
  // The nearest thing with nothing on top of it.
  const loose = sim.cargo.filter((c) => !aboard.has(c)).map((c) => ({ c, p: c.body.getPosition() }));
  const free = loose.filter(({ c, p }) => !loose.some((o) => o.c !== c && o.p.y > p.y + 0.3 && Math.abs(o.p.x - p.x) < 0.7));
  const next = free.sort((a, b) => b.p.x - a.p.x)[0];
  if (!next) return { text: LEAVE[device], at: null };
  return { text: aboard.size ? 'One more. Heavy things go low' : GRAB[device], at: { x: next.p.x, y: Math.max(next.p.y + next.c.def.size[1] / 2, route.yardY + 0.6) } };
}

/** On the road, only what the ordinary hints leave out. */
export function roadLesson(sim: Simulation, device: Device): Lesson | null {
  const { delivery } = sim.route;
  if (!delivery) return null;
  if (sim.airTime > 0.2) return { text: TILT[device], at: null };
  const x = sim.truck.chassis.body.getPosition().x;
  const at = { x: (delivery.bay.from + delivery.bay.to) / 2, y: sim.route.heightAt(delivery.bay.from) + 1.6 };
  return x > delivery.bay.from - 45 && !sim.inBay ? { text: '', at } : null;
}
