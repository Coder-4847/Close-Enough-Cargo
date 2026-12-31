/** Turns uneven render frames into an exact number of fixed physics steps. */
export class FixedStepper {
  private accumulator = 0;

  constructor(
    private readonly dt: number,
    /** Longest frame that is simulated in full. Longer stalls slow the game instead of exploding it. */
    private readonly maxFrame = 0.1,
  ) {}

  /** Runs due steps and returns how far (0 to 1) rendering sits between the last two. */
  advance(frameSeconds: number, step: () => void): number {
    this.accumulator += Math.min(Math.max(frameSeconds, 0), this.maxFrame);
    // The epsilon stops rounding error from pushing a due step into the next frame.
    while (this.accumulator >= this.dt - 1e-9) {
      this.accumulator -= this.dt;
      step();
    }
    return Math.min(Math.max(this.accumulator / this.dt, 0), 1);
  }

  reset(): void {
    this.accumulator = 0;
  }
}
