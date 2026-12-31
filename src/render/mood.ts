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
};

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
    this.sun.fromArray(a.sun).lerp(new THREE.Vector3().fromArray(b.sun), t).normalize();
  }
}
