// Day 24 — procedural canvas textures. No bitmap assets: every surface class in the
// garage gets its grain here (day-22 wood recipe, day-22 rust recipe, kraft paper, powder).
import * as THREE from 'three';

/** Tiny deterministic value noise + fbm (no deps, no allocations per call after init). */
function makeNoise(seed = 1) {
  const p = new Uint8Array(512);
  let s = seed >>> 0;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 256; i++) p[i] = p[i + 256] = Math.floor(rnd() * 256);
  const fade = (t: number) => t * t * (3 - 2 * t);
  const at = (i: number): number => p[i] ?? 0;
  const val = (x: number, y: number) => {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const a = at(at(xi) + yi) / 255;
    const b = at(at(xi + 1) + yi) / 255;
    const c = at(at(xi) + yi + 1) / 255;
    const d = at(at(xi + 1) + yi + 1) / 255;
    const u = fade(xf);
    const v = fade(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return {
    val,
    fbm(x: number, y: number, oct = 4) {
      let sum = 0;
      let amp = 0.5;
      let f = 1;
      for (let i = 0; i < oct; i++) {
        sum += amp * val(x * f, y * f);
        amp *= 0.5;
        f *= 2;
      }
      return sum;
    },
  };
}

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2d context unavailable');
  return [c, ctx];
}

function tex(c: HTMLCanvasElement, repeat = 1): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Aged bench wood: grain fbm stretched along X, growth rings, plank seams, worn edges. */
export function woodTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512);
  const n = makeNoise(7);
  const img = ctx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const gx = x * 0.9;
      const gy = y * 7.5; // stretch along grain
      const grain = n.fbm(gx * 0.02, gy * 0.02, 4);
      const ring = Math.sin((x * 0.012 + grain * 5) * 3.1);
      const ringLine = Math.pow(Math.abs(ring), 0.35);
      let r = 122 + grain * 46 - ringLine * 34;
      let g = 92 + grain * 34 - ringLine * 26;
      let b = 58 + grain * 22 - ringLine * 18;
      // plank seams every 128 px
      if (x % 128 < 2) {
        r *= 0.55;
        g *= 0.55;
        b *= 0.55;
      }
      const i = (y * 512 + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, 1);
}

/** Kraft paper casing: fiber noise + a few stains + fold shading. */
export function kraftTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256);
  const n = makeNoise(21);
  const img = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const f = n.fbm(x * 0.09, y * 0.09, 3);
      const stain = n.fbm(x * 0.012 + 40, y * 0.012, 3);
      let r = 176 + f * 30;
      let g = 142 + f * 26;
      let b = 100 + f * 20;
      if (stain > 0.62) {
        r -= 26;
        g -= 22;
        b -= 16;
      }
      const i = (y * 256 + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, 2);
}

/** Black-powder granular fill: dark speckle; `fine` = burst charge (darker, tighter). */
export function powderTexture(fine: boolean): THREE.CanvasTexture {
  const [c, ctx] = canvas(128);
  const n = makeNoise(fine ? 33 : 13);
  const img = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const v = n.fbm(x * (fine ? 0.5 : 0.3), y * (fine ? 0.5 : 0.3), 3);
      const base = fine ? 34 : 46;
      const g = base + v * (fine ? 22 : 34) + (Math.random() < 0.06 ? 40 : 0);
      const i = (y * 128 + x) * 4;
      img.data[i] = g;
      img.data[i + 1] = g;
      img.data[i + 2] = g * 1.05;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, 3);
}

/** Pegboard: warm board + drilled hole grid. */
export function pegboardTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(256);
  ctx.fillStyle = '#8a6f52';
  ctx.fillRect(0, 0, 256, 256);
  const n = makeNoise(5);
  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 2) {
      const v = n.fbm(x * 0.05, y * 0.05, 2);
      ctx.fillStyle = `rgba(0,0,0,${0.04 + v * 0.05})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.fillStyle = '#241c12';
  for (let y = 16; y < 256; y += 32) {
    for (let x = 16; x < 256; x += 32) {
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return tex(c, 3);
}

/** Rusted tin: tin base + rust blooms; metalness is carried by the material, not here. */
export function rustTexture(seed: number): THREE.CanvasTexture {
  const [c, ctx] = canvas(256);
  const n = makeNoise(seed);
  const img = ctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const bloom = n.fbm(x * 0.03, y * 0.03, 4);
      const spec = n.fbm(x * 0.2, y * 0.2, 2);
      let r = 112 + spec * 26;
      let g = 114 + spec * 26;
      let b = 118 + spec * 26;
      if (bloom > 0.55) {
        const k = (bloom - 0.55) / 0.45;
        r = r * (1 - k) + (122 + spec * 40) * k;
        g = g * (1 - k) + (69 + spec * 20) * k;
        b = b * (1 - k) + (38 + spec * 12) * k;
      }
      const i = (y * 256 + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, 1);
}

/** The wall chart: the diegetic tutorial — caliber → powder band → fuse seconds. */
export function chartTexture(): THREE.CanvasTexture {
  const [c, ctx] = canvas(512);
  ctx.fillStyle = '#e8e0c8';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = '#3a3226';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 492, 492);
  ctx.fillStyle = '#3a3226';
  ctx.font = '700 44px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('SHELL CHART', 256, 74);
  ctx.font = '400 26px Georgia, serif';
  ctx.fillText('powder  ·  fuse for apex', 256, 112);
  ctx.font = '700 30px Georgia, serif';
  const rows: Array<[string, string, string]> = [
    ['2"', '20–60 g', '≈ 2.1 s'],
    ['4"', '80–200 g', '≈ 4.3 s'],
    ['6"', '200–450 g', '≈ 6.1 s'],
  ];
  rows.forEach((row, i) => {
    const y = 190 + i * 74;
    ctx.fillText(row[0], 110, y);
    ctx.fillText(row[1], 268, y);
    ctx.fillText(row[2], 408, y);
    ctx.strokeStyle = 'rgba(58,50,38,.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(48, y + 22);
    ctx.lineTo(464, y + 22);
    ctx.stroke();
  });
  ctx.font = '400 22px Georgia, serif';
  ctx.fillText('green 30s/ft · yellow 20s/ft · pink 10s/ft', 256, 452);
  return tex(c, 1);
}

/** Soft round sprite (snow / glows), white with alpha falloff. */
export function softSprite(): THREE.CanvasTexture {
  const [c, ctx] = canvas(64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,.6)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}