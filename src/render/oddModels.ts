import * as THREE from 'three';
import { hash, rbox, slabOf, tube, type Baker, type Vec3 } from './Baker';
import { surface, type Build } from './itemSurface';
import { PALETTE } from './palette';
import { chrome } from './shading';
import { canvasTexture, DISPLAY, lettering } from './textures';

const ball = (r: number, detail = 20): THREE.BufferGeometry => new THREE.SphereGeometry(r, detail, Math.round(detail * 0.7));

/** A rounded shape with a soft, uneven outline, like something with a thick coat. */
function furry(rough = 0.035): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 72, 48);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Overlapping locks, pointing down and back
    const lock = Math.abs(Math.sin(v.y * 11 + Math.sin(v.x * 9 + v.z * 4) * 1.3)) * Math.abs(Math.cos((v.x + v.y * 0.35) * 8 + v.z * 7));
    v.multiplyScalar(1 + (lock - 0.4) * rough * Math.sqrt(Math.max(1 - v.y * v.y, 0)));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function bear(): Build {
  const coat = surface('#6d4a30', { rough: 1, grain: 0.35, sheen: 0.5, scale: 1.4 });
  const pale = surface('#a67c55', { rough: 1, grain: 0.25, sheen: 0.4 });
  const nose = surface('#1d1512', { rough: 0.25, coat: 0.7 });
  const eye = surface('#0e0b09', { rough: 0.08, coat: 1 });
  const white = surface('#f4ecdc', { rough: 0.4 });
  const cap = surface(PALETTE.paint, { rough: 0.95, weave: 1 });
  const wool = surface('#f3ead6', { rough: 1, weave: 1 });
  const pad = surface('#38261b', { rough: 0.9 });
  const claw = surface('#d9cbb0', { rough: 0.35 });
  return (b, stage, look) => {
    const up = look === 'awake';
    const pelt = furry();
    const blob = (at: Vec3, size: Vec3, turn = 0): void => void b.add(pelt, coat, at, [0, 0, turn], size);
    // Curled up on its front, chin on its paws
    blob([-0.3, -0.06, 0], [0.48, 0.42, 0.42]);
    blob([0.08, -0.08, 0], [0.42, 0.37, 0.38]);
    for (const s of [-1, 1]) {
      blob([-0.42, -0.23, s * 0.29], [0.29, 0.19, 0.15], 0.2);
      b.add(ball(1, 16), coat, [-0.17, -0.36, s * 0.32], [0, 0, 0], [0.15, 0.07, 0.1]);
    }
    b.add(ball(0.075, 14), coat, [-0.76, 0.0, 0]);
    const hx = 0.5;
    const hy = up ? 0.2 : -0.13;
    blob([hx, hy, 0], [0.24, 0.225, 0.24]);
    b.add(ball(1, 20), pale, [hx + 0.2, hy - 0.055, 0], [0, 0, -0.12], [0.145, 0.1, 0.115]);
    b.add(ball(1, 16), nose, [hx + 0.325, hy - 0.015, 0], [0, 0, 0], [0.036, 0.03, 0.045]);
    b.add(rbox(0.12, 0.01, 0.13, 0.004), nose, [hx + 0.24, hy - 0.105, 0], [0, 0, up ? 0.2 : 0.02]);
    for (const s of [-1, 1]) {
      b.add(ball(1, 16), coat, [hx - 0.06, hy + 0.2, s * 0.17], [0, 0, 0], [0.04, 0.085, 0.08]);
      b.add(ball(1, 14), pale, [hx - 0.035, hy + 0.2, s * 0.17], [0, 0, 0], [0.026, 0.058, 0.054]);
      if (up) {
        b.add(ball(0.038, 14), white, [hx + 0.17, hy + 0.075, s * 0.115]);
        b.add(ball(0.026, 12), eye, [hx + 0.193, hy + 0.073, s * 0.128]);
        b.add(rbox(0.09, 0.018, 0.06, 0.008), pad, [hx + 0.17, hy + 0.13, s * 0.12], [0, 0, 0.3]);
      } else {
        // Two contented lines
        b.add(new THREE.TorusGeometry(0.036, 0.008, 6, 14, Math.PI), nose, [hx + 0.16, hy + 0.055, s * 0.165], [0, s > 0 ? 0.7 : Math.PI - 0.7, Math.PI]);
      }
      // Arms: folded under the chin, or held out for whoever is nearest
      if (up) {
        blob([0.46, -0.1 + (s > 0 ? 0.03 : 0), s * 0.31], [0.27, 0.105, 0.105], 0.35);
        b.add(ball(1, 16), coat, [0.71, 0.0, s * 0.31], [0, 0, 0.3], [0.1, 0.1, 0.09]);
        b.add(ball(1, 14), pad, [0.76, 0.0, s * 0.31], [0, 0, 0.3], [0.06, 0.06, 0.055]);
        for (let i = -1; i < 2; i++) b.add(new THREE.ConeGeometry(0.013, 0.06, 6), claw, [0.79, 0.075, s * 0.31 + i * 0.042], [0, 0, -0.7]);
      } else {
        blob([0.44, -0.335, s * 0.18], [0.28, 0.085, 0.095]);
        for (let i = -1; i < 2; i++) b.add(new THREE.ConeGeometry(0.012, 0.055, 6), claw, [0.735, -0.36, s * 0.18 + i * 0.04], [0, 0, -1.75]);
      }
    }
    // Nightcap. Nobody knows who put it there.
    const [cx, cy, tilt] = up ? [hx - 0.05, hy + 0.2, 0.62] : [hx - 0.05, hy + 0.17, 0.34];
    b.add(new THREE.TorusGeometry(0.15, 0.042, 10, 28), wool, [cx, cy, 0], [Math.PI / 2, tilt * 0.8, 0]);
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(cx, cy, 0), new THREE.Vector3(cx - 0.12, cy + 0.32, 0), new THREE.Vector3(cx - 0.4, cy + 0.12, 0.16));
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const p = curve.getPoint(t);
      b.add(ball(1, 14), i % 4 < 2 ? cap : wool, [p.x, p.y, p.z], [0, 0, 0], [0.145 * (1 - t) + 0.02, 0.1 * (1 - t) + 0.02, 0.145 * (1 - t) + 0.02]);
    }
    const tip = curve.getPoint(1);
    b.add(ball(0.055, 14), wool, [tip.x, tip.y, tip.z]);
    if (stage) {
      // A plaster, for morale
      for (const a of [0.6, -0.6]) b.add(rbox(0.2, 0.05, 0.01, 0.004), wool, [-0.28, 0.17, 0.39], [-0.5, 0, a]);
      if (stage === 2) for (const a of [0.6, -0.6]) b.add(rbox(0.15, 0.04, 0.01, 0.004), wool, [hx + 0.02, hy + 0.03, 0.25], [0, 0, a]);
    }
  };
}

/** One piece of popcorn: a few lobes that disagree. */
function kernel(b: Baker, m: THREE.Material, husk: THREE.Material, at: Vec3, r: number, seed: number): void {
  for (let k = 0; k < 4; k++) {
    const a = hash(seed + k * 0.31) * 6.3;
    const e = hash(seed + k * 0.17) * 2 - 1;
    b.add(new THREE.IcosahedronGeometry(1, 1), m, [at[0] + Math.cos(a) * r * 0.55, at[1] + e * r * 0.5, at[2] + Math.sin(a) * r * 0.55], [a, e, 0], [r * 0.62, r * (0.5 + hash(seed + k) * 0.2), r * 0.6]);
  }
  b.add(ball(r * 0.3, 6), husk, [at[0], at[1] - r * 0.3, at[2] + r * 0.4]);
}

export function popcorn(): Build {
  const stripes = canvasTexture(1024, 768, (c) => {
    const { width: w, height: h } = c.canvas;
    for (let i = 0; i < 9; i++) {
      c.fillStyle = i % 2 ? '#f3ead6' : '#b93427';
      c.fillRect((i * w) / 9, 0, w / 9 + 1, h);
    }
    c.fillStyle = '#f3ead6';
    c.beginPath();
    c.ellipse(w / 2, h * 0.5, w * 0.4, h * 0.3, 0, 0, 7);
    c.fill();
    c.strokeStyle = '#b93427';
    c.lineWidth = 12;
    c.stroke();
    c.fillStyle = '#b93427';
    c.textAlign = 'center';
    c.font = `800 168px ${DISPLAY}`;
    c.fillText('POPCORN', w / 2, h * 0.53, w * 0.66);
    c.fillStyle = '#2a2622';
    c.font = `800 74px ${DISPLAY}`;
    c.fillText('KEEP COOL', w / 2, h * 0.66, w * 0.5);
  });
  stripes.anisotropy = 8;
  const face = surface('#ffffff', { map: stripes, rough: 0.75, under: '#c9a877' });
  const card = surface('#b93427', { rough: 0.8, under: '#c9a877' });
  const inner = surface('#d8c09a', { rough: 0.95 });
  const corn = surface('#fff3d2', { rough: 0.95, sheen: 0.4 });
  const butter = surface('#f7d98c', { rough: 0.85, sheen: 0.3 });
  const husk = surface('#a8662a', { rough: 0.6 });
  const grain = surface('#e0a02e', { rough: 0.3, coat: 0.5 });
  return (b, stage, look) => {
    if (look !== 'popped') {
      b.add(rbox(0.74, 0.66, 0.64, 0.015), card, [0, -0.03, 0]);
      for (const s of [-1, 1]) b.add(new THREE.PlaneGeometry(0.74, 0.65), face, [0, -0.03, s * 0.324], [0, s < 0 ? Math.PI : 0, 0]);
      for (const s of [-1, 1]) b.add(new THREE.PlaneGeometry(0.62, 0.65), face, [s * 0.374, -0.03, 0], [0, (s * Math.PI) / 2, 0]);
      // Lid flaps, with kernels showing
      b.add(rbox(0.7, 0.02, 0.6, 0.006), inner, [0, 0.302, 0]);
      for (let i = 0; i < 60; i++) b.add(ball(0.022, 6), grain, [(hash(i) - 0.5) * 0.5, 0.315, (hash(i + 0.4) - 0.5) * 0.44], [0, 0, hash(i + 0.8) * 3], [1, 0.7, 0.8]);
      const open = stage === 2 ? 0.95 : stage ? 0.55 : 0.32;
      for (const s of [-1, 1]) b.add(rbox(0.74, 0.012, 0.2, 0.004), card, [0, 0.31 + Math.sin(open) * 0.06, s * (0.31 - (1 - Math.cos(open)) * 0.1)], [s * open, 0, 0]);
      return;
    }
    // The box did its best.
    for (const [i, a] of [0.12, -0.16, 0.1, -0.12].entries()) {
      const turn = (i * Math.PI) / 2;
      const [x, z] = [Math.sin(turn), Math.cos(turn)];
      const wide = i % 2 ? 0.64 : 0.76;
      b.add(new THREE.PlaneGeometry(wide, 0.6), face, [x * 0.45, -0.24, z * 0.42], [Math.cos(turn) * 0.24, turn, a * 0.4]);
      b.add(rbox(wide, 0.6, 0.012, 0.004), inner, [x * 0.442, -0.24, z * 0.412], [Math.cos(turn) * 0.24, turn, a * 0.4]);
    }
    const count = stage === 2 ? 150 : stage ? 190 : 220;
    for (let i = 0; i < count; i++) {
      const t = 1 - (1.35 * (i + 0.5)) / count;
      const a = i * 2.39996;
      const r = Math.sqrt(Math.max(1 - t * t, 0));
      const out = 0.93 + hash(i) * 0.09;
      kernel(b, i % 5 ? corn : butter, husk, [r * Math.cos(a) * 0.55 * out, -0.1 + t * 0.56 * out, r * Math.sin(a) * 0.47 * out], 0.058 + hash(i + 0.6) * 0.022, i);
    }
    b.add(ball(1, 20), butter, [0, -0.1, 0], [0, 0, 0], [0.53, 0.52, 0.45]);
    for (let i = 0; i < 16; i++) kernel(b, corn, husk, [(hash(i + 0.7) - 0.5) * 1.05, -0.49, 0.42 + hash(i + 0.2) * 0.12], 0.05, i + 400);
  };
}

export function balloons(): Build {
  const wicker = surface('#b98a4e', { rough: 0.95, weave: 0.6, grain: 0.3, under: '#6e4b24' });
  const dark = surface('#8a6233', { rough: 0.95 });
  const cloth = surface('#f1e8d2', { rough: 1, weave: 1 });
  const rope = surface('#cbb487', { rough: 1 });
  return (b, stage) => {
    for (let i = 0; i < 9; i++) {
      const y = -0.185 + i * 0.044;
      const k = 0.92 + Math.sin(i * 0.36) * 0.08;
      for (const s of [-1, 1]) {
        b.add(tube(0.024, 0.5 * k, 'x', 8), i % 2 ? wicker : dark, [0, y, s * 0.23 * k]);
        b.add(tube(0.024, 0.46 * k, 'z', 8), i % 2 ? dark : wicker, [s * 0.25 * k, y, 0]);
      }
    }
    for (let i = 0; i < 7; i++) for (const s of [-1, 1]) b.add(tube(0.013, 0.4, 'y', 6), wicker, [-0.24 + i * 0.08, 0, s * 0.25]);
    b.add(rbox(0.5, 0.03, 0.46, 0.01), dark, [0, -0.19, 0]);
    // Sandbags, for the look of the thing
    for (const [i, x] of [-0.14, 0.14].entries()) {
      if (stage === 2 && i) continue;
      b.add(ball(1, 14), cloth, [x, -0.05, 0.285], [0, 0, 0], [0.075, 0.095, 0.05]);
      b.add(tube(0.02, 0.05, 'y', 8), rope, [x, 0.055, 0.28]);
      b.add(new THREE.TorusGeometry(0.02, 0.008, 6, 12), rope, [x, 0.04, 0.28], [Math.PI / 2, 0, 0]);
    }
    b.add(rbox(0.42, 0.1, 0.38, 0.04), cloth, [0, 0.13, 0], [0, 0, stage * 0.06]);
  };
}

const HUES = ['#c23a2c', '#e0a83a', '#3f7f8c', '#f1e8d2', '#c23a2c', '#5d8a56', '#e0a83a', '#3f7f8c'] as const;
/** The balloons themselves, drawn apart from the basket so they can lag behind it. */
export function bunch(b: Baker): void {
  const string = surface('#e8dcc0', { rough: 1 });
  const skins = new Map([...new Set(HUES)].map((h) => [h, surface(h, { rough: 0.16, coat: 1, sheen: 0.2 })]));
  const body = new THREE.LatheGeometry(
    [[0, -0.31], [0.03, -0.3], [0.09, -0.24], [0.17, -0.13], [0.225, 0], [0.235, 0.09], [0.2, 0.19], [0.12, 0.26], [0, 0.285]].map(([r, y]) => new THREE.Vector2(r, y)), 28,
  );
  HUES.forEach((h, i) => {
    const ring = i < 5 ? i : i - 5;
    const a = (ring / (i < 5 ? 5 : 3)) * Math.PI * 2 + (i < 5 ? 0.3 : 0.9);
    const r = i < 5 ? 0.33 : 0.18;
    const at = new THREE.Vector3(Math.cos(a) * r, (i < 5 ? 1.35 : 1.74) + hash(i) * 0.12, Math.sin(a) * r * 0.85);
    const m = skins.get(h) as THREE.Material;
    b.add(body, m, [at.x, at.y, at.z], [at.z * 0.7, 0, -at.x * 0.7]);
    b.add(new THREE.ConeGeometry(0.03, 0.04, 8), m, [at.x * 0.72, at.y - 0.32, at.z * 0.72]);
    const line = new THREE.QuadraticBezierCurve3(new THREE.Vector3(at.x * 0.3, 0.12, at.z * 0.3), new THREE.Vector3(at.x * 0.3, 0.6, at.z * 0.3), new THREE.Vector3(at.x * 0.72, at.y - 0.33, at.z * 0.72));
    b.add(new THREE.TubeGeometry(line, 10, 0.005, 4), string);
  });
}

export function cat(): Build {
  const coat = surface('#cf8238', { rough: 1, sheen: 0.5, scale: 2.5 });
  const dark = surface('#a55d22', { rough: 1, sheen: 0.3 });
  const pale = surface('#f3e4ca', { rough: 1, sheen: 0.4 });
  const pink = surface('#d98a80', { rough: 0.6 });
  const eye = surface('#b9c84a', { rough: 0.1, coat: 1 });
  const black = surface('#14100d', { rough: 0.2, coat: 1 });
  const collar = surface(PALETTE.teal, { rough: 0.5 });
  const brass = chrome('#d8b25a', 0.25);
  return (b, _stage, look) => {
    const nap = look === 'nap';
    const paw = look === 'paw';
    const body: Vec3 = nap ? [0.27, 0.155, 0.17] : [0.215, 0.17, 0.14];
    const by = nap ? -0.09 : -0.07;
    b.add(furry(0.03), coat, [-0.05, by, 0], [0, 0, nap ? 0 : 0.35], body);
    // Stripes
    for (let i = 0; i < 4; i++) {
      const x = -0.17 + i * 0.075;
      const k = Math.sqrt(Math.max(1 - ((x + 0.05) / body[0]) ** 2, 0.1));
      b.add(new THREE.TorusGeometry(1, 0.06, 6, 24, Math.PI), dark, [x, by + (nap ? 0 : x * 0.35), 0], [0, Math.PI / 2, 0], [body[2] * k * 1.05, body[1] * k * 1.07, 0.25]);
    }
    const [hx, hy] = nap ? [0.17, -0.08] : [0.155, 0.09];
    b.add(furry(0.02), coat, [hx, hy, 0], [0, 0, 0], [0.112, 0.102, 0.12]);
    b.add(ball(1, 14), pale, [hx + 0.085, hy - 0.032, 0], [0, 0, 0], [0.042, 0.034, 0.058]);
    b.add(ball(1, 8), pink, [hx + 0.127, hy - 0.012, 0], [0, 0, 0], [0.01, 0.01, 0.015]);
    for (const s of [-1, 1]) {
      const flat = paw ? 0.5 : 0;
      b.add(new THREE.ConeGeometry(0.043, 0.085, 4), coat, [hx - 0.015, hy + 0.115, s * 0.068], [s * (0.22 + flat * 0.5), 0.78, 0], [1, 1, 1]);
      b.add(new THREE.ConeGeometry(0.026, 0.056, 4), pink, [hx + 0.004, hy + 0.11, s * 0.067], [s * (0.22 + flat * 0.5), 0.78, 0]);
      if (nap) b.add(new THREE.TorusGeometry(0.02, 0.0045, 5, 10, Math.PI), black, [hx + 0.09, hy + 0.022, s * 0.058], [0, s > 0 ? 0.9 : Math.PI - 0.9, Math.PI]);
      else {
        b.add(ball(0.0235, 12), eye, [hx + 0.088, hy + 0.024, s * 0.05]);
        b.add(ball(1, 10), black, [hx + 0.103, hy + 0.024, s * 0.055], [0, 0, 0], [0.01, 0.02, paw ? 0.014 : 0.006]);
      }
      for (let i = -1; i < 2; i++) b.add(tube(0.0014, 0.12, 'z', 3), pale, [hx + 0.1, hy - 0.03 + i * 0.012, s * 0.1], [i * 0.15, s * 0.5, 0]);
      // Front legs, one of them occupied
      if (nap) b.add(ball(1, 12), pale, [hx + 0.02, -0.205, s * 0.06], [0, 0, 0], [0.075, 0.03, 0.034]);
      else if (paw && s > 0) {
        b.add(tube(0.03, 0.2, 'x', 12), coat, [0.2, 0.0, 0.07], [0, 0, 0.35]);
        b.add(ball(0.037, 12), pale, [0.29, 0.035, 0.07]);
      } else {
        b.add(tube(0.034, 0.2, 'y', 12), coat, [0.115, -0.115, s * 0.065], [0, 0, 0.06]);
        b.add(ball(1, 12), pale, [0.135, -0.215, s * 0.065], [0, 0, 0], [0.05, 0.027, 0.034]);
      }
      if (!nap) b.add(ball(1, 14), coat, [-0.1, -0.155, s * 0.1], [0, 0, 0.2], [0.11, 0.085, 0.06]);
    }
    b.add(new THREE.TorusGeometry(0.075, 0.011, 8, 24), collar, [hx - 0.045, hy - 0.085, 0], [Math.PI / 2, 0.5, 0], [1, 1.15, 1]);
    b.add(ball(0.016, 10), brass, [hx + 0.03, hy - 0.122, 0]);
    const tail = nap
      ? [[-0.27, -0.17, 0], [-0.24, -0.2, 0.17], [0, -0.21, 0.2], [0.14, -0.2, 0.16]]
      : [[-0.2, -0.18, 0], [-0.3, -0.16, 0.04], [-0.27, 0.05, 0.06], [-0.24, 0.2, 0.02]];
    b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(tail.map((p) => new THREE.Vector3(...p))), 24, 0.028, 10), coat);
    const end = tail[3] as number[];
    b.add(ball(0.035, 12), pale, [end[0]!, end[1]!, end[2]!]);
  };
}

export function fishbowl(): Build {
  const pane = new THREE.MeshPhysicalMaterial({ color: '#e6f4f2', roughness: 0.03, transparent: true, opacity: 0.1, clearcoat: 0.6, depthWrite: false, envMapIntensity: 0.9 });
  const water = new THREE.MeshPhysicalMaterial({ color: '#7cc4cc', roughness: 0.05, transparent: true, opacity: 0.2, depthWrite: false, envMapIntensity: 0.5 });
  const rim = surface('#cfe6e4', { rough: 0.08, coat: 1 });
  const stones = ['#c9b38a', '#a98f68', '#d8896a'].map((c) => surface(c, { rough: 0.9 }));
  const weed = surface('#4f8a4a', { rough: 0.7 });
  const castle = surface('#b8a690', { rough: 0.9 });
  const roof = surface(PALETTE.paint, { rough: 0.8 });
  const crack = surface('#ffffff', { rough: 0.4 });
  const profile = [[0.0, -0.245], [0.15, -0.245], [0.22, -0.19], [0.272, -0.07], [0.276, 0.04], [0.235, 0.15], [0.175, 0.215], [0.19, 0.245]] as const;
  return (b, stage) => {
    const line = profile.map(([r, y]) => new THREE.Vector2(r, y));
    b.add(new THREE.LatheGeometry(line, 40), pane);
    const level = stage === 2 ? 0.0 : stage ? 0.08 : 0.14;
    const inside = profile.filter(([, y]) => y < level).map(([r, y]) => new THREE.Vector2(Math.max(r - 0.012, 0), y + 0.01));
    inside.push(new THREE.Vector2(0.252, level), new THREE.Vector2(0, level));
    b.add(new THREE.LatheGeometry(inside, 36), water);
    b.add(new THREE.TorusGeometry(0.187, 0.011, 8, 40), rim, [0, 0.243, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 90; i++) {
      const a = i * 2.39996;
      const r = Math.sqrt(i / 90) * 0.2;
      b.add(new THREE.IcosahedronGeometry(0.02, 0), stones[i % 3] as THREE.Material, [Math.cos(a) * r, -0.218 + hash(i) * 0.012, Math.sin(a) * r], [i, i * 2, 0]);
    }
    b.add(tube(0.04, 0.12, 'y', 12), castle, [-0.1, -0.15, -0.05]);
    b.add(new THREE.ConeGeometry(0.052, 0.06, 12), roof, [-0.1, -0.06, -0.05]);
    for (let i = 0; i < 4; i++) {
      const curve = new THREE.CatmullRomCurve3([0, 1, 2, 3].map((k) => new THREE.Vector3(0.09 + i * 0.022 + Math.sin(k * 1.4 + i) * 0.015, -0.21 + k * (0.06 + hash(i) * 0.03), -0.07 + i * 0.02)));
      b.add(new THREE.TubeGeometry(curve, 10, 0.007, 5), weed);
    }
    for (let i = 0; i < stage * 5; i++) {
      const a = 1.1 + hash(i) * 0.9;
      const y = -0.08 + hash(i + 0.4) * 0.17;
      b.add(rbox(0.07 + hash(i + 0.7) * 0.05, 0.003, 0.002, 0.001), crack, [Math.cos(a) * 0.279, y, Math.sin(a) * 0.279], [0, Math.PI / 2 - a, hash(i + 0.9) * 3]);
    }
  };
}

/** Swims, so it's drawn apart from its bowl. Faces +x. */
export function fish(b: Baker): void {
  const gold = surface('#e8792b', { rough: 0.25, coat: 0.8 });
  const fin = surface('#f3a45a', { rough: 0.4 });
  const white = surface('#ffffff', { rough: 0.2 });
  const black = surface('#120d0a', { rough: 0.1 });
  b.add(ball(1, 18), gold, [0, 0, 0], [0, 0, 0], [0.072, 0.045, 0.03]);
  for (const s of [-1, 1]) {
    b.add(new THREE.ConeGeometry(0.03, 0.07, 8), fin, [-0.092, s * 0.018, 0], [0, 0, -Math.PI / 2 + s * 0.5], [1, 1, 0.25]);
    b.add(ball(0.014, 10), white, [0.044, 0.014, s * 0.021]);
    b.add(ball(0.0075, 8), black, [0.053, 0.015, s * 0.029]);
  }
  b.add(new THREE.ConeGeometry(0.024, 0.05, 6), fin, [-0.012, 0.05, 0], [0, 0, 0.5], [1, 1, 0.25]);
}

export function magnet(): Build {
  const red = surface(PALETTE.paint, { rough: 0.35, coat: 0.8, under: '#6e6a64', scale: 1.3 });
  const steel = surface('#c6c8c6', { rough: 0.28, metal: 0.95 });
  const wood = surface('#a87d4a', { rough: 0.9, grain: 0.9 });
  const bolt = surface('#4b4d4f', { rough: 0.5, metal: 0.8 });
  const coil = surface('#b8713a', { rough: 0.35, metal: 0.85 });
  const sign = surface('#ffffff', { map: lettering('ATTRACTIVE', 0.52, 0.12, '#b32a1e', PALETTE.cream, { wear: 0.5, resolution: 420 }), rough: 0.5 });
  return (b, stage) => {
    // Open end up, the way that picks things up
    const u = new THREE.Shape();
    u.moveTo(-0.52, 0.2).lineTo(-0.52, 0.06).absarc(0, 0.06, 0.52, Math.PI, Math.PI * 2, false).lineTo(0.52, 0.2).lineTo(0.25, 0.2).lineTo(0.25, 0.06).absarc(0, 0.06, 0.25, Math.PI * 2, Math.PI, true).lineTo(-0.25, 0.2).closePath();
    b.add(slabOf(u, 0.36, 0.025, 32), red);
    for (const s of [-1, 1]) {
      b.add(rbox(0.275, 0.25, 0.366, 0.018), steel, [s * 0.385, 0.33, 0], [0, 0, stage === 2 && s > 0 ? 0.05 : 0]);
      for (let i = 0; i < 5; i++) b.add(rbox(0.31, 0.022, 0.4, 0.01), coil, [s * 0.385, 0.1 + i * 0.026, 0]);
      // Cradle
      const wedge = new THREE.Shape();
      wedge.moveTo(s * 0.12, -0.475).lineTo(s * 0.54, -0.475).lineTo(s * 0.54, -0.2).quadraticCurveTo(s * 0.4, -0.36, s * 0.12, -0.45).closePath();
      for (const z of [-0.14, 0.14]) b.add(slabOf(wedge, 0.07, 0.008), wood, [0, 0, z]);
      for (const z of [-0.14, 0.14]) b.add(tube(0.02, 0.05, 'z', 8), bolt, [s * 0.46, -0.4, z + 0.02]);
    }
    b.add(rbox(1.08, 0.05, 0.44, 0.012), wood, [0, -0.45, 0]);
    b.add(new THREE.PlaneGeometry(0.46, 0.106), sign, [0, -0.33, 0.184], [0, 0, stage ? -0.05 : 0]);
  };
}

export function cake(): Build {
  const icing = surface('#fdf6ea', { rough: 0.5, coat: 0.25, sheen: 0.4, under: '#dcae6a' });
  const cream = surface('#fffaf0', { rough: 0.4, coat: 0.4 });
  const blush = surface('#e5a79d', { rough: 0.6 });
  const deep = surface('#c9766c', { rough: 0.6 });
  const leaf = surface('#7d9b6a', { rough: 0.7 });
  const sponge = surface('#dcae6a', { rough: 1 });
  const board = surface('#d9b25c', { rough: 0.35, metal: 0.6 });
  const suit = surface('#23222a', { rough: 0.7 });
  const dress = surface('#ffffff', { rough: 0.8, sheen: 0.6 });
  const skin = surface('#d9a07a', { rough: 0.8 });
  const hair = surface('#4a2c1a', { rough: 0.9 });
  const rose = (b: Baker, at: Vec3, r: number, seed: number): void => {
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4 + seed;
      const k = 0.25 + i * 0.13;
      b.add(ball(1, 8), i % 2 ? blush : deep, [at[0] + Math.cos(a) * r * k, at[1] + r * (0.55 - k * 0.55), at[2] + Math.sin(a) * r * k], [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6], [r * 0.5, r * 0.28, r * 0.5]);
    }
    b.add(ball(1, 6), leaf, [at[0] + r * 0.9, at[1] - r * 0.1, at[2] + r * 0.4], [0, 0.6, 0.4], [r * 0.6, r * 0.12, r * 0.25]);
  };
  return (b, stage) => {
    b.add(tube(0.45, 0.025, 'y', 48), board, [0, -0.607, 0]);
    const tiers = [[0.425, 0.37, -0.41, 0], [0.3, 0.34, -0.02, stage ? 0.03 : 0], [0.18, 0.24, 0.27, stage * 0.045]] as const;
    tiers.forEach(([r, h, y, off], t) => {
      const lean = stage === 2 ? t * -0.07 : 0;
      b.add(new THREE.CylinderGeometry(r - 0.012, r, h, 56, 1), icing, [off, y, 0], [0, 0, lean]);
      const put = (x: number, py: number, z: number): Vec3 => [off + x - py * Math.sin(lean), y + py + x * Math.sin(lean), z];
      const beads = Math.round(r * 90);
      for (let i = 0; i < beads; i++) {
        const a = (i / beads) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        b.add(ball(1, 7), cream, put(c * r, -h / 2 + 0.018, s * r), [0, 0, 0], [0.025, 0.025, 0.025]);
        if (stage < 2 || i % 3) b.add(ball(1, 7), cream, put(c * (r - 0.015), h / 2, s * (r - 0.015)), [0, 0, 0], [0.019, 0.022, 0.019]);
      }
      // Swags
      const loops = t === 2 ? 6 : 8;
      for (let i = 0; i < loops; i++) {
        const from = (i / loops) * Math.PI * 2;
        const points = Array.from({ length: 7 }, (_, k) => {
          const a = from + (k / 6) * ((Math.PI * 2) / loops);
          return new THREE.Vector3(...put(Math.cos(a) * (r + 0.004), h * 0.36 - Math.sin((k / 6) * Math.PI) * h * 0.3, Math.sin(a) * (r + 0.004)));
        });
        b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 14, 0.011, 6), cream);
        const p = put(Math.cos(from) * (r + 0.006), h * 0.36, Math.sin(from) * (r + 0.006));
        b.add(ball(0.02, 8), blush, p);
      }
      const flowers = 5 - t * 2;
      for (let i = 0; i < flowers; i++) {
        const a = 0.5 + i * 0.55 + t * 0.9;
        const inner = tiers[t + 1]?.[0] ?? 0.05;
        const d = (r + inner) / 2;
        rose(b, put(Math.cos(a) * d, h / 2 + 0.02, Math.sin(a) * d), t === 0 ? 0.06 : 0.045, i + t);
      }
      // Knocks show what's inside
      if (stage && t < stage) b.add(ball(1, 14), sponge, put(r * 0.72, h * 0.22, r * 0.62), [0, 0, 0], [0.1, 0.07, 0.06]);
    });
    // The happy couple
    const top = 0.39;
    const x = stage * 0.045;
    const fall = stage === 2 ? 1.35 : stage ? 0.18 : 0;
    const figure = (dx: number, m: THREE.Material, wide: number, lean: number): void => {
      const at = (h: number, s = 0): Vec3 => [x + dx - Math.sin(lean) * h, top + Math.cos(lean) * h + (lean > 1 ? 0.03 : 0), s];
      b.add(new THREE.CylinderGeometry(0.022, wide, 0.13, 14), m, at(0.065), [0, 0, lean]);
      b.add(ball(0.027, 12), skin, at(0.155));
      b.add(ball(1, 10), hair, at(0.168), [0, 0, lean], [0.029, 0.022, 0.029]);
      if (m === dress) b.add(new THREE.ConeGeometry(0.05, 0.12, 12, 1, true), dress, at(0.11, -0.022), [0.2, 0, lean]);
    };
    figure(-0.042, suit, 0.03, fall * 0.3);
    figure(0.046, dress, 0.058, -fall);
  };
}

export function scrap(): Build {
  const rust = surface('#8a4e2c', { rough: 0.85, metal: 0.5, grain: 0.3 });
  const steel = surface('#8f9698', { rough: 0.42, metal: 0.85 });
  const teal = surface(PALETTE.teal, { rough: 0.5, coat: 0.3, under: '#7a4022' });
  const sign = surface('#ffffff', { map: lettering('SLOW', 0.3, 0.2, '#d59a2e', '#2a2622', { wear: 0.8, border: true, resolution: 500 }), rough: 0.6 });
  return (b) => {
    b.add(rbox(0.56, 0.03, 0.4, 0.008), rust, [0, -0.19, 0], [0.04, 0.1, 0.02]);
    b.add(tube(0.045, 0.6, 'x', 14), steel, [0, -0.13, 0.12], [0, 0.18, 0.05]);
    b.add(new THREE.TorusGeometry(0.1, 0.03, 8, 12), rust, [-0.16, -0.05, -0.04], [0.5, 0.3, 0]);
    for (let i = 0; i < 10; i++) b.add(rbox(0.04, 0.05, 0.05, 0.006), rust, [-0.16 + Math.cos(i * 0.628) * 0.135, -0.05 + Math.sin(i * 0.628) * 0.125, -0.04], [0.5, 0.3, i * 0.628]);
    b.add(rbox(0.34, 0.24, 0.014, 0.004), steel, [0.09, 0.04, 0.05], [-0.25, 0.12, -0.2]);
    b.add(new THREE.PlaneGeometry(0.32, 0.21), sign, [0.091, 0.044, 0.0595], [-0.25, 0.12, -0.2]);
    b.add(rbox(0.4, 0.2, 0.02, 0.006), teal, [0.0, 0.05, -0.12], [0.3, -0.2, 0.25]);
    const coil = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => new THREE.Vector3(Math.cos(i * 0.8) * 0.04, i * 0.0065, Math.sin(i * 0.8) * 0.04)));
    b.add(new THREE.TubeGeometry(coil, 90, 0.008, 5), steel, [-0.2, -0.05, 0.13], [0, 0, 0.3]);
  };
}

export function mystery(): Build {
  const kraft = surface('#b98a55', { rough: 0.92, under: '#6e4b24', weave: 0.2 });
  const tape = surface('#e2cfa0', { rough: 0.45, coat: 0.3 });
  const string = surface('#f1e8d2', { rough: 1 });
  const mark = surface('#ffffff', { map: canvasTexture(384, 384, (c) => {
    c.fillStyle = '#efe2c4';
    c.fillRect(0, 0, 384, 384);
    c.strokeStyle = c.fillStyle = '#b32a1e';
    c.lineWidth = 12;
    c.strokeRect(20, 20, 344, 344);
    c.font = `800 280px ${DISPLAY}`;
    c.textAlign = 'center';
    c.fillText('?', 192, 262);
    c.fillStyle = '#2a2622';
    c.font = `800 42px ${DISPLAY}`;
    c.fillText('DO NOT GUESS', 192, 326, 300);
  }), rough: 0.8 });
  return (b, stage) => {
    b.add(rbox(0.94, 0.94, 0.94, 0.02), kraft);
    for (const s of [-1, 1]) {
      b.add(rbox(0.95, 0.014, 0.1, 0.004), tape, [0, s * 0.47, 0]);
      b.add(rbox(0.014, 0.2, 0.1, 0.004), tape, [s * 0.47, 0.38, 0]);
    }
    for (const at of [0.27, -0.3]) b.add(rbox(0.012, 0.96, 0.96, 0.005), string, [at, 0, 0]);
    b.add(rbox(0.96, 0.012, 0.96, 0.005), string, [0, 0.2, 0], [0, 0, stage * 0.03]);
    for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(0.055, 0.009, 6, 18), string, [0.27 + s * 0.06, 0.49, 0.3], [Math.PI / 2 - 0.4, 0, s * 0.4], [1.3, 0.7, 1]);
    b.add(new THREE.PlaneGeometry(0.46, 0.46), mark, [-0.015, -0.16, 0.485], [0, 0, -0.05 - stage * 0.04]);
    if (stage) b.add(rbox(0.3, 0.2, 0.02, 0.006), kraft, [0.33, 0.36, 0.47], [0, 0.4, -0.35 * stage]);
  };
}
