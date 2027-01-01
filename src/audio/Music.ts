import type { BiomeId } from '../sim/Route';
import type { Mixer } from './Mixer';

export type ThemeId = BiomeId | 'base';
type Voice = 'pluck' | 'keys' | 'bell' | 'pan' | 'reed' | 'whistle';

interface Theme {
  readonly bpm: number;
  /** MIDI note of the home chord. */
  readonly root: number;
  readonly minor: boolean;
  /** Steps of the scale the chords are built on, one a bar. */
  readonly bars: readonly number[];
  readonly lead: Voice;
  readonly comp: Voice;
  /** Sixteenths on which the chords are played. */
  readonly strum: readonly number[];
  /** Pushes every other eighth late, 0 to 0.3. */
  readonly swing: number;
  readonly drums: number;
  /** Changes the tune without changing anything else. */
  readonly seed: number;
}

export const THEMES: Record<ThemeId, Theme> = {
  base: { bpm: 88, root: 55, minor: false, bars: [0, 5, 1, 4, 0, 5, 3, 4], lead: 'keys', comp: 'keys', strum: [0, 6, 10], swing: 0.2, drums: 0.5, seed: 3 },
  valley: { bpm: 104, root: 48, minor: false, bars: [0, 0, 3, 0, 5, 3, 4, 0], lead: 'whistle', comp: 'pluck', strum: [0, 4, 6, 10, 12], swing: 0.12, drums: 0.6, seed: 11 },
  desert: { bpm: 96, root: 50, minor: true, bars: [0, 0, 6, 0, 3, 0, 6, 4], lead: 'pluck', comp: 'pluck', strum: [0, 3, 6, 8, 11, 14], swing: 0, drums: 0.5, seed: 29 },
  frost: { bpm: 78, root: 52, minor: true, bars: [0, 5, 2, 6, 0, 3, 5, 4], lead: 'bell', comp: 'keys', strum: [0, 8], swing: 0, drums: 0.25, seed: 41 },
  coral: { bpm: 102, root: 53, minor: false, bars: [0, 3, 4, 0, 0, 3, 4, 4], lead: 'pan', comp: 'pluck', strum: [2, 6, 10, 14], swing: 0.06, drums: 0.7, seed: 7 },
  storm: { bpm: 84, root: 45, minor: true, bars: [0, 0, 5, 6, 0, 3, 4, 0], lead: 'reed', comp: 'reed', strum: [0, 6, 12], swing: 0, drums: 0.5, seed: 17 },
  cloud: { bpm: 110, root: 46, minor: false, bars: [0, 4, 5, 3, 0, 4, 3, 3], lead: 'whistle', comp: 'keys', strum: [0, 3, 6, 9, 12], swing: 0, drums: 0.45, seed: 23 },
  peaks: { bpm: 80, root: 49, minor: true, bars: [0, 2, 5, 6, 0, 2, 3, 4], lead: 'bell', comp: 'pluck', strum: [0, 3, 8, 11], swing: 0, drums: 0.35, seed: 37 },
};

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

/** Semitones above the root for a step of the scale, over as many octaves as needed. */
export function scaleNote(minor: boolean, step: number): number {
  const scale = minor ? MINOR : MAJOR;
  const octave = Math.floor(step / 7);
  return (scale[step - octave * 7] as number) + octave * 12;
}

const roll = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * The tune for one bar, as [sixteenth, step of the scale, length in sixteenths].
 * Eight bars make a verse: an idea, the same idea over the next chord, an answer, and a rest to breathe.
 */
export function phrase(theme: Theme, bar: number): [number, number, number][] {
  const verse = Math.floor(bar / 8) % 4;
  const at = bar % 8;
  // Every fourth verse the lead sits out.
  if (verse === 3) return [];
  const idea = at % 4 === 3 ? (at === 7 ? 9 : 5) : at % 2;
  const seed = theme.seed * 13 + idea * 7 + (verse === 2 ? 50 : 0);
  const rhythm = [[0, 4, 6, 8], [0, 3, 6, 10], [0, 6, 8, 12], [2, 4, 8, 11]][Math.floor(roll(seed) * 4)] as number[];
  const chord = theme.bars[at] as number;
  let step = 7 + [0, 2, 4][Math.floor(roll(seed + 1) * 3)]!;
  const out: [number, number, number][] = [];
  if (at === 7) return [[0, chord + 7, 8]];
  rhythm.forEach((s, i) => {
    const next = rhythm[i + 1] ?? 16;
    // Strong beats land on the chord, the rest walk.
    if (i > 0) step += [-2, -1, -1, 1, 1, 2][Math.floor(roll(seed + 2 + i) * 6)]!;
    const settle = s % 8 === 0 ? chord + [0, 2, 4, 7, 9, 11].reduce((a, b) => (Math.abs(chord + b - step) < Math.abs(chord + a - step) ? b : a)) : step;
    out.push([s, Math.min(Math.max(settle, 4), 15), Math.min(next - s, 5)]);
    step = settle;
  });
  return out;
}

/** Plays tunes written on the spot from a few rules, so nothing has to be downloaded. */
export class Music {
  private theme: ThemeId = 'base';
  private wanted: ThemeId | null = null;
  private step = 0;
  private next = 0;
  private danger = 0;
  private readonly out: GainNode;
  private readonly string: AudioBuffer;
  private quietUntil = 0;

  constructor(private readonly desk: Mixer) {
    const { ctx } = desk;
    this.out = ctx.createGain();
    this.out.connect(desk.out('music'));
    // One plucked string: a burst of noise going round a short loop, losing its edge each time.
    const rate = ctx.sampleRate;
    const period = Math.round(rate / 220);
    this.string = ctx.createBuffer(1, rate * 1.6, rate);
    const d = this.string.getChannelData(0);
    for (let i = 0; i < d.length; i++) {
      d[i] = i < period ? (roll(i) * 2 - 1) * 0.8 : 0.497 * ((d[i - period] as number) + (d[Math.max(i - period - 1, 0)] as number));
    }
  }

  /** Changes tune at the next bar, after a short fade. */
  play(theme: ThemeId): void {
    if (theme === this.theme) this.wanted = null;
    else this.wanted = theme;
  }

  /** Call often. Notes are booked a moment ahead, so an uneven frame rate can't be heard. */
  update(danger: number, dt: number, ahead = 0.28): void {
    const { now } = this.desk;
    this.danger += (danger - this.danger) * (1 - Math.exp(-dt * (danger > this.danger ? 3 : 0.7)));
    if (this.next < now - 0.5) this.next = now + 0.05;
    while (this.next < now + ahead) this.sixteenth();
  }

  private sixteenth(): void {
    let t = THEMES[this.theme];
    if (this.wanted && this.step % 4 === 0) {
      this.theme = this.wanted;
      this.wanted = null;
      this.step = 0;
      const g = this.out.gain;
      g.setTargetAtTime(0.0001, Math.max(this.next - 0.2, this.desk.now), 0.12);
      g.setTargetAtTime(1, this.next + 0.55, 0.25);
      this.next += 0.6;
      t = THEMES[this.theme];
    }
    const length = 60 / t.bpm / 4;
    const s = this.step % 16;
    const bar = Math.floor(this.step / 16);
    const at = this.next + (s % 4 === 2 ? t.swing * length * 2 : 0);
    const chord = t.bars[bar % 8] as number;
    const note = (step: number): number => t.root + scaleNote(t.minor, step);
    const d = this.danger;
    const calm = 1 - Math.min(d * 1.4, 1);

    // Bass: root and fifth when calm, a steady push when it isn't.
    if (s === 0 || s === 8) this.bass(at, note(chord + (s === 8 ? 4 : 0)) - 12, length * 6, 0.3);
    if (d > 0.3 && s % 2 === 0 && s % 8 !== 0) this.bass(at, note(chord) - 12, length * 1.4, 0.26 * Math.min((d - 0.3) * 2.2, 1));
    if (t.strum.includes(s)) [0, 2, 4].forEach((k, i) => this.voice(t.comp, at + i * 0.012, note(chord + k) + (t.root < 50 ? 12 : 0), length * 4, 0.055 + 0.02 * (s === 0 ? 1 : 0)));
    if (calm > 0.1) for (const [when, step, len] of phrase(t, bar)) if (when === s) this.voice(t.lead, at, note(step) + 12, length * len, 0.1 * calm);
    // A held, uneasy note high above it all.
    if (d > 0.55 && s === 0) this.voice('reed', at, note(chord + 1) + 12, length * 14, 0.035 * d);

    if (s % 8 === 4) this.brush(at, 0.05 * t.drums, 0.11, 2600);
    if (s % 4 === 2) this.brush(at, 0.025 * t.drums, 0.04, 6500);
    if (s === 0 || (d > 0.45 && s % 8 === 6) || (d > 0.7 && s % 4 === 3)) this.drum(at, (0.16 + 0.2 * d) * t.drums);
    if (d > 0.35) this.brush(at, 0.022 * d, 0.03, 7600);
    this.step++;
    this.next += length;
  }

  private envelope(at: number, level: number, attack: number, length: number): GainNode {
    const g = this.desk.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(level, 0.0002), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + length);
    g.connect(this.out);
    return g;
  }

  private tone(at: number, hz: number, type: OscillatorType, level: number, attack: number, length: number, vibrato = 0): void {
    const { ctx } = this.desk;
    const g = this.envelope(at, level, attack, length);
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(hz, at);
    if (vibrato) {
      const end = at + length;
      for (let t = at + 0.12, i = 0; t < end; t += 0.09, i++) o.frequency.linearRampToValueAtTime(hz * (1 + (i % 2 ? -1 : 1) * vibrato), t);
    }
    o.connect(g);
    o.start(at);
    o.stop(at + attack + length + 0.05);
    o.onended = () => g.disconnect();
  }

  private voice(v: Voice, at: number, midi: number, length: number, level: number): void {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    if (v === 'pluck') {
      const g = this.envelope(at, level * 2.4, 0.003, Math.max(length, 0.5));
      const s = this.desk.ctx.createBufferSource();
      s.buffer = this.string;
      s.playbackRate.value = hz / 220;
      s.connect(g);
      s.start(at);
      s.stop(at + Math.max(length, 0.5) + 0.05);
      s.onended = () => g.disconnect();
    } else if (v === 'keys') {
      this.tone(at, hz, 'sine', level * 1.2, 0.006, length + 0.5);
      this.tone(at, hz * 2, 'sine', level * 0.3, 0.004, length * 0.6);
    } else if (v === 'bell') {
      this.tone(at, hz * 2, 'sine', level * 0.9, 0.003, 1.5);
      this.tone(at, hz * 5.4, 'sine', level * 0.16, 0.002, 0.4);
    } else if (v === 'pan') {
      this.tone(at, hz, 'sine', level * 1.3, 0.004, 0.42);
      this.tone(at, hz * 2.01, 'triangle', level * 0.5, 0.003, 0.2);
    } else if (v === 'reed') {
      this.tone(at, hz, 'triangle', level * 1.1, 0.05, length, 0.004);
      this.tone(at, hz * 1.004, 'sawtooth', level * 0.16, 0.06, length);
    } else {
      this.tone(at, hz, 'sine', level, 0.045, length, 0.006);
      this.tone(at, hz * 2, 'sine', level * 0.07, 0.04, length);
    }
  }

  private bass(at: number, midi: number, length: number, level: number): void {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    this.tone(at, hz, 'triangle', level, 0.008, length);
    this.tone(at, hz * 2, 'sine', level * 0.25, 0.005, length * 0.4);
  }

  private drum(at: number, level: number): void {
    const { ctx } = this.desk;
    const g = this.envelope(at, level, 0.003, 0.2);
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(120, at);
    o.frequency.exponentialRampToValueAtTime(44, at + 0.1);
    o.connect(g);
    o.start(at);
    o.stop(at + 0.3);
    o.onended = () => g.disconnect();
  }

  private brush(at: number, level: number, length: number, pitch: number): void {
    const { ctx } = this.desk;
    const g = this.envelope(at, level, 0.003, length);
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = pitch;
    const s = this.desk.loop();
    s.connect(f).connect(g);
    s.start(at, roll(this.step) * 1.5);
    s.stop(at + length + 0.05);
    s.onended = () => g.disconnect();
  }

  /** Three notes up for a good result, two down for a poor one. The band waits for it. */
  flourish(stars: number): void {
    const at = this.desk.now + 0.05;
    if (at < this.quietUntil) return;
    this.quietUntil = at + 2;
    const steps = stars === 3 ? [0, 2, 4, 7, 9] : stars > 0 ? [0, 2, 4] : [2, 1];
    steps.forEach((s, i) => this.voice('keys', at + i * 0.13, 67 + scaleNote(stars === 0, s), 0.5, 0.15));
  }
}
