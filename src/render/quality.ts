export type QualityName = 'low' | 'medium' | 'high' | 'ultra';
export type QualitySetting = 'auto' | QualityName;

export interface Quality {
  readonly name: QualityName;
  readonly maxPixelRatio: number;
  /** Bloom, vignette and grain. Off, the picture keeps the same tone and colour. */
  readonly post: boolean;
  readonly msaa: number;
  readonly shadowMap: number;
  /** Share of grass and flowers drawn, 0 to 1. */
  readonly grass: number;
  /** Share of leaves on each tree. */
  readonly leaves: number;
  readonly anisotropy: number;
  /** Size of the reflections in the sea, as a share of the picture. 0 reflects the sky alone. */
  readonly mirror: number;
  /** Multiplies particle counts. */
  readonly particles: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { name: 'low', maxPixelRatio: 1, post: false, msaa: 0, shadowMap: 1024, grass: 0.16, leaves: 0.55, anisotropy: 4, particles: 0.5, mirror: 0 },
  medium: { name: 'medium', maxPixelRatio: 1.25, post: true, msaa: 2, shadowMap: 2048, grass: 0.4, leaves: 0.8, anisotropy: 8, particles: 0.8, mirror: 0 },
  high: { name: 'high', maxPixelRatio: 1.5, post: true, msaa: 4, shadowMap: 2048, grass: 0.7, leaves: 1, anisotropy: 16, particles: 1, mirror: 0.4 },
  ultra: { name: 'ultra', maxPixelRatio: 2, post: true, msaa: 4, shadowMap: 4096, grass: 1, leaves: 1, anisotropy: 16, particles: 1.3, mirror: 0.6 },
};

const ORDER: readonly QualityName[] = ['low', 'medium', 'high', 'ultra'];
export const QUALITY_SETTINGS: readonly QualitySetting[] = ['auto', ...ORDER];

/**
 * Watches frame times and moves between presets. It drops quickly when the game
 * struggles, climbs slowly, and never returns to a level that already failed.
 */
export class AutoQuality {
  private samples: number[] = [];
  private smoothFor = 0;
  private stalls = 0;
  private wait = 2;
  private ceiling: number;

  constructor(
    public level: QualityName,
    ceiling: QualityName = 'high',
  ) {
    this.ceiling = ORDER.indexOf(ceiling);
  }

  static guess(touch: boolean, cores: number): QualityName {
    if (touch) return cores >= 8 ? 'medium' : 'low';
    return cores >= 8 ? 'high' : 'medium';
  }

  /** Feed one frame time in seconds. Returns the new level when it changes. */
  sample(dt: number): QualityName | null {
    // A lone long frame is loading or a tab switch. Several in a row means it's really this slow.
    this.stalls = dt > 0.5 ? this.stalls + 1 : 0;
    if (dt <= 0 || (dt > 0.5 && this.stalls < 4)) return null;
    if (this.wait > 0) {
      this.wait -= dt;
      return null;
    }
    this.samples.push(dt);
    if (this.samples.length < 90 && this.samples.reduce((a, b) => a + b, 0) < 2.5) return null;
    const sorted = this.samples.sort((a, b) => a - b);
    const typical = sorted[Math.floor(sorted.length * 0.6)] ?? 0;
    const time = sorted.reduce((a, b) => a + b, 0);
    this.samples = [];
    const at = ORDER.indexOf(this.level);
    if (typical > 1 / 47 && at > 0) {
      this.ceiling = at - 1;
      return this.move(at - 1);
    }
    this.smoothFor = typical < 1 / 56 ? this.smoothFor + time : 0;
    if (this.smoothFor > 12 && at < this.ceiling) return this.move(at + 1);
    return null;
  }

  private move(to: number): QualityName {
    this.level = ORDER[to] ?? 'low';
    this.smoothFor = 0;
    this.wait = 1.5;
    return this.level;
  }
}
