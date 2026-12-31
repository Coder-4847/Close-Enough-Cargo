import * as THREE from 'three';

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

  /** 0 is morning, 1 golden hour, 2 dusk. */
  set(hour: number): void {
    const h = Math.min(Math.max(hour, 0), 2);
    if (Math.abs(h - this.hour) < 0.0005) return;
    this.hour = h;
    const i = h >= 1 ? 1 : 0;
    const t = h - i;
    const a = MOODS[i];
    const b = MOODS[(i + 1) as 1 | 2];
    const mix = new THREE.Color();
    for (const k of COLOURS) this[k].set(a[k]).lerp(mix.set(b[k]), t);
    for (const k of NUMBERS) this[k] = a[k] + (b[k] - a[k]) * t;
    this.sun.fromArray(a.sun).lerp(new THREE.Vector3().fromArray(b.sun), t).normalize();
  }
}
