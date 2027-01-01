import type { Settings } from '../save/settings';
import { Effects } from './Effects';
import { Engine, type Running } from './Engine';
import { Mixer } from './Mixer';
import { Music, type ThemeId } from './Music';

/** Everything you can hear. Silent, and free, until the first key, tap or button. */
export class Sound {
  readonly fx = new Effects(() => (this.on && this.ctx?.state === 'running' ? this.desk : null));
  /** Browsers keep this suspended until the player touches something. */
  get state(): string {
    return this.ctx?.state ?? 'none';
  }
  private ctx: AudioContext | null = null;
  private desk: Mixer | null = null;
  private engine: Engine | null = null;
  private music: Music | null = null;
  private on = true;
  private settings: Settings | null = null;
  private time = 0;

  /** Browsers only allow audio after a user gesture. */
  unlock(): void {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.desk = new Mixer(this.ctx);
        this.engine = new Engine(this.desk);
        this.music = new Music(this.desk);
        if (this.settings) this.apply(this.settings);
      }
      if (this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume().catch(() => undefined);
    } catch {
      this.ctx = this.desk = this.engine = this.music = null;
    }
  }

  apply(s: Settings): void {
    this.settings = s;
    this.on = s.sound;
    for (const bus of ['effects', 'engine', 'music'] as const) this.desk?.level(bus, s[bus]);
    this.desk?.mute(!s.sound);
  }

  /** Another tab is in front. */
  hide(hidden: boolean): void {
    if (!this.ctx) return;
    void (hidden ? this.ctx.suspend() : this.ctx.resume()).catch(() => undefined);
  }

  update(r: Running, theme: ThemeId, danger: number, muffled: number, dt: number): void {
    if (this.ctx?.state !== 'running' || !this.desk) return;
    this.time += dt;
    this.desk.muffle(muffled);
    this.engine?.update(r, this.time);
    if (!this.on) return;
    this.music?.play(theme);
    this.music?.update(danger, dt);
  }

  flourish(stars: number): void {
    if (this.on && this.ctx?.state === 'running') this.music?.flourish(stars);
  }
}
