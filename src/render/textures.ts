import * as THREE from 'three';

export const DISPLAY = '"Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", Arial, sans-serif';

export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export interface LetteringOptions {
  /** 0 to 1: how much of the paint has flaked off. */
  readonly wear?: number;
  readonly border?: boolean;
  readonly resolution?: number;
  readonly clear?: boolean;
}

/** Hand-painted sign writing with a little age on it. */
export function lettering(text: string, w: number, h: number, back: string, front: string, o: LetteringOptions = {}): THREE.CanvasTexture {
  const res = o.resolution ?? 130;
  const map = canvasTexture(Math.round(w * res), Math.round(h * res), (c) => {
    const { width, height } = c.canvas;
    if (!o.clear) {
      c.fillStyle = back;
      c.fillRect(0, 0, width, height);
    }
    if (o.border) {
      c.strokeStyle = front;
      c.lineWidth = height * 0.045;
      const m = height * 0.09;
      c.beginPath();
      c.roundRect(m, m, width - m * 2, height - m * 2, height * 0.1);
      c.stroke();
    }
    c.fillStyle = front;
    c.font = `800 ${Math.round(height * (o.border ? 0.5 : 0.66))}px ${DISPLAY}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, width / 2, height * 0.54, width * (o.border ? 0.84 : 0.94));
    // Flakes and rain streaks, repeatable.
    const wear = o.wear ?? 0.35;
    if (o.clear) c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 420 * wear; i++) {
      const r = Math.abs(Math.sin(i * 91.7) * 9871) % 1;
      const s = Math.abs(Math.sin(i * 47.3) * 6137) % 1;
      const t = Math.abs(Math.sin(i * 13.9) * 3571) % 1;
      c.fillStyle = o.clear ? `rgba(0,0,0,${0.2 + t * 0.5})` : i % 3 ? `rgba(70,45,28,${0.08 + t * 0.2})` : `rgba(255,248,230,${0.05 + t * 0.12})`;
      const size = 1 + t * t * height * 0.045;
      if (i % 9 === 0) c.fillRect(r * width, s * height, Math.max(size * 0.4, 1), t * height * 0.35);
      else {
        c.beginPath();
        c.ellipse(r * width, s * height, size, size * 0.6, r * 3, 0, 7);
        c.fill();
      }
    }
  });
  map.anisotropy = 8;
  return map;
}
