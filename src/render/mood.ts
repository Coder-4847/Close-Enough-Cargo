import * as THREE from 'three';
import type { BiomeId } from '../sim/Route';

/** One time of day. Colours are display colours, blended in linear light. */
interface MoodDef {
  /** Direction towards the sun. */
  readonly sun: readonly [number, number, number];
  readonly sunColour: string;
  readonly sunPower: number;
  readonly skyTop: string;
  readonly skyMid: string;
  readonly skyLow: string;
  readonly haze: string;
  readonly hillTint: string;
  readonly bounce: string;
  readonly envPower: number;
  readonly cloud: string;
  readonly cloudShade: string;
  /** 0 to 1: headlights, windows and street lamps. */
  readonly lamps: number;
  readonly exposure: number;
}

const MOODS: readonly [MoodDef, MoodDef, MoodDef] = [
  {
    // Morning
    sun: [-0.5, 0.66, 0.56], sunColour: '#ffe6bd', sunPower: 5.6,
    skyTop: '#1f86b8', skyMid: '#7fcbd6', skyLow: '#ffeec4', haze: '#d5e6de', hillTint: '#3a8c98',
    bounce: '#b7a06c', envPower: 0.62, cloud: '#fffaf0', cloudShade: '#a9c3cc', lamps: 0, exposure: 1,
  },
  {
    // Golden hour
    sun: [-0.74, 0.36, 0.57], sunColour: '#ffc074', sunPower: 6.6,
    skyTop: '#2f8fab', skyMid: '#ffd58c', skyLow: '#ffae55', haze: '#f6cf94', hillTint: '#6d7fa0',
    bounce: '#c08a50', envPower: 0.56, cloud: '#fff0d2', cloudShade: '#d59f7c', lamps: 0.12, exposure: 1,
  },
  {
    // Dusk
    sun: [-0.86, 0.2, 0.46], sunColour: '#ff8f5e', sunPower: 2.1,
    skyTop: '#1c3a72', skyMid: '#b45f86', skyLow: '#ff8a48', haze: '#c48390', hillTint: '#5c5580',
    bounce: '#7a4c50', envPower: 0.26, cloud: '#ffb48c', cloudShade: '#6d5480', lamps: 1, exposure: 1.05,
  },
];

type Three = readonly [Partial<MoodDef>, Partial<MoodDef>, Partial<MoodDef>];
/** What each region changes about the valley's light. */
const REGIONS: Record<BiomeId, Three> = {
  valley: [{}, {}, {}],
  desert: [
    { sunColour: '#ffe0b0', sunPower: 6.2, skyTop: '#2b7fae', skyMid: '#9fd0cf', skyLow: '#ffe2b0', haze: '#f0cda0', hillTint: '#b0644a', bounce: '#d08850', cloudShade: '#d0ab94' },
    { sunColour: '#ffb060', skyTop: '#3a86a0', skyMid: '#ffc47c', skyLow: '#ff9448', haze: '#f5b67c', hillTint: '#a3583f', bounce: '#c8703c' },
    { sunColour: '#ff7a48', skyTop: '#2c2f68', skyMid: '#b8506e', skyLow: '#ff7038', haze: '#c26a62', hillTint: '#6d3a52' },
  ],
  frost: [
    { sunColour: '#fff0d8', sunPower: 4.1, skyTop: '#4a8fc0', skyMid: '#a9d3e6', skyLow: '#f3efe2', haze: '#d9e8f2', hillTint: '#5f86a8', bounce: '#b8c8da', envPower: 0.56, cloudShade: '#aebfd0', exposure: 0.88 },
    { sunColour: '#ffc592', sunPower: 4.8, skyTop: '#4d86b4', skyMid: '#f2cfae', skyLow: '#ffb98a', haze: '#ecd0c0', hillTint: '#6a7ba6', bounce: '#c0a8a8', envPower: 0.5, exposure: 0.9 },
    { sunColour: '#ff9a80', sunPower: 1.7, skyTop: '#152a5c', skyMid: '#7d5f98', skyLow: '#f08a78', haze: '#8f86ac', hillTint: '#454d7c', envPower: 0.28, exposure: 1 },
  ],
  coral: [
    { sunColour: '#fff0cc', sunPower: 5.8, skyTop: '#1a86c8', skyMid: '#74d0e4', skyLow: '#e6f6e4', haze: '#c4ebe8', hillTint: '#2f9a8c', bounce: '#8fc0a8', cloudShade: '#a4d0da' },
    { sunColour: '#ffc67c', skyTop: '#2a94b8', skyMid: '#ffd79a', skyLow: '#ffb468', haze: '#f7d6a4', hillTint: '#4c8a94', bounce: '#c09a68' },
    { sunColour: '#ff8a64', sunPower: 2.2, skyTop: '#23407e', skyMid: '#c0648c', skyLow: '#ff9658', haze: '#cc8a98', hillTint: '#5a5288' },
  ],
  storm: [
    { sun: [-0.45, 0.72, 0.53], sunColour: '#dfe6e2', sunPower: 2.9, skyTop: '#3f5662', skyMid: '#77909a', skyLow: '#c3cbbf', haze: '#a3b2b4', hillTint: '#4a5f68', bounce: '#6c7c7c', envPower: 0.5, cloud: '#a8b4b8', cloudShade: '#465760', lamps: 0.3, exposure: 0.98 },
    { sun: [-0.6, 0.55, 0.58], sunColour: '#e8d3ae', sunPower: 2.7, skyTop: '#34474f', skyMid: '#6b7d80', skyLow: '#d5b985', haze: '#93a0a0', hillTint: '#43545c', bounce: '#6c7068', envPower: 0.44, cloud: '#9aa3a2', cloudShade: '#3a4850', lamps: 0.5, exposure: 1 },
    { sunColour: '#d09a86', sunPower: 1.6, skyTop: '#1a2836', skyMid: '#465262', skyLow: '#a8746a', haze: '#5f6874', hillTint: '#2c3846', envPower: 0.3, cloud: '#6c7078', cloudShade: '#28323e', lamps: 1, exposure: 1.08 },
  ],
  cloud: [
    { sunColour: '#fff0d0', sunPower: 5.4, skyTop: '#2a7fc0', skyMid: '#8fd0e8', skyLow: '#fdf0dc', haze: '#dcecf0', hillTint: '#5f9ab4', bounce: '#b8c0b0', envPower: 0.66, cloud: '#ffffff', cloudShade: '#b4cfe0' },
    { sunColour: '#ffc684', sunPower: 6.2, skyTop: '#3a8cba', skyMid: '#ffd8a8', skyLow: '#ffb884', haze: '#f8dcc0', hillTint: '#8088b4', bounce: '#c8a084', envPower: 0.6, cloud: '#fff2e0', cloudShade: '#d8a8a0' },
    { sunColour: '#ff9470', skyTop: '#22407c', skyMid: '#b8649a', skyLow: '#ff9464', haze: '#cc92a8', hillTint: '#605c94', cloud: '#ffbca8', cloudShade: '#7a5c98' },
  ],
  peaks: [
    { sunColour: '#fff2e0', sunPower: 4, skyTop: '#2f6fae', skyMid: '#8fc4e2', skyLow: '#eef0e8', haze: '#cfe0ee', hillTint: '#4a6f98', bounce: '#b0c0d6', envPower: 0.54, cloudShade: '#a4b8cc', exposure: 0.88 },
    { sunColour: '#ffc08c', sunPower: 4.6, skyTop: '#3f74a8', skyMid: '#e8c0b0', skyLow: '#ffb090', haze: '#dfc4c4', hillTint: '#5c6a9c', bounce: '#b8a0a8', envPower: 0.48, exposure: 0.9 },
    { sunColour: '#ff8c78', sunPower: 1.6, skyTop: '#101f4c', skyMid: '#6a4f8c', skyLow: '#e87c78', haze: '#7f789f', hillTint: '#39416e', envPower: 0.28, exposure: 1 },
  ],
};

/** Moonlight, wherever you are. */
const NIGHT: MoodDef = {
  sun: [-0.5, 0.66, 0.56], sunColour: '#a9c0f0', sunPower: 1.15,
  skyTop: '#050b1f', skyMid: '#12234a', skyLow: '#2b3f66', haze: '#1d2b48', hillTint: '#141f3a',
  bounce: '#28344e', envPower: 0.16, cloud: '#33446a', cloudShade: '#101a33', lamps: 1, exposure: 1.12,
};
const MOON = new THREE.Vector3(...NIGHT.sun).normalize();

const COLOURS = ['sunColour', 'skyTop', 'skyMid', 'skyLow', 'haze', 'hillTint', 'bounce', 'cloud', 'cloudShade'] as const;
const NUMBERS = ['sunPower', 'envPower', 'lamps', 'exposure'] as const;

/** The blended sky, sun and light levels for this moment. Views read it, the renderer moves it. */
export class Mood {
  readonly sun = new THREE.Vector3();
  readonly sunColour = new THREE.Color();
  readonly skyTop = new THREE.Color();
  readonly skyMid = new THREE.Color();
  readonly skyLow = new THREE.Color();
  readonly haze = new THREE.Color();
  readonly hillTint = new THREE.Color();
  readonly bounce = new THREE.Color();
  readonly cloud = new THREE.Color();
  readonly cloudShade = new THREE.Color();
  sunPower = 1;
  envPower = 1;
  lamps = 0;
  exposure = 1;
  hour = -1;
  private place: BiomeId = 'valley';
  private storm = 0;
  private dark = 0;

  /** 0 to 1: how much of it is the middle of the night. */
  set night(k: number) {
    if (k === this.dark) return;
    this.dark = k;
    const { hour } = this;
    this.hour = -1;
    this.set(hour);
  }

  /** 0 to 1: a storm overhead, whatever the region. */
  set gloom(k: number) {
    if (Math.abs(k - this.storm) < 0.004 && (k > 0 || this.storm === 0)) return;
    this.storm = k;
    const { hour } = this;
    this.hour = -1;
    this.set(hour);
  }

  set biome(b: BiomeId) {
    if (b === this.place) return;
    this.place = b;
    const { hour } = this;
    this.hour = -1;
    this.set(hour);
  }

  /** 0 is morning, 1 golden hour, 2 dusk. */
  set(hour: number): void {
    const h = Math.min(Math.max(hour, 0), 2);
    if (Math.abs(h - this.hour) < 0.0005) return;
    this.hour = h;
    const i = h >= 1 ? 1 : 0;
    const t = h - i;
    const own = REGIONS[this.place];
    const next = (i + 1) as 1 | 2;
    const a = { ...MOODS[i], ...own[i] };
    const b = { ...MOODS[next], ...own[next] };
    const mix = new THREE.Color();
    for (const k of COLOURS) this[k].set(a[k]).lerp(mix.set(b[k]), t);
    for (const k of NUMBERS) this[k] = a[k] + (b[k] - a[k]) * t;
    if (this.storm > 0) {
      const c = { ...MOODS[i], ...REGIONS.storm[i] };
      const d = { ...MOODS[next], ...REGIONS.storm[next] };
      const dark = new THREE.Color();
      for (const k of COLOURS) this[k].lerp(dark.set(c[k]).lerp(mix.set(d[k]), t), this.storm);
      for (const k of NUMBERS) this[k] += (c[k] + (d[k] - c[k]) * t - this[k]) * this.storm;
    }
    this.sun.fromArray(a.sun).lerp(new THREE.Vector3().fromArray(b.sun), t).normalize();
    if (this.dark > 0) {
      for (const k of COLOURS) this[k].lerp(mix.set(NIGHT[k]), this.dark);
      for (const k of NUMBERS) this[k] += (NIGHT[k] - this[k]) * this.dark;
      this.sun.lerp(MOON, this.dark).normalize();
    }
  }
}
