/** Lift coefficient with the nose level, and how fast it grows with the angle. */
const LEVEL = 0.35;
const SLOPE = 4.2;
export const liftAt = (angle: number): number => LEVEL + SLOPE * angle;
/** The angle that gives this much lift. */
export const angleFor = (lift: number): number => (lift - LEVEL) / SLOPE;
