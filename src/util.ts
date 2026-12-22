import * as THREE from 'three';
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export function rng(seed: number) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Tiling 3D noise. R: fbm, G: distance to trapped bubbles, B: fine grain, A: low ripple. */
export function noise3D(N = 64) {
  const r = rng(11), out = new Uint8Array(N * N * N * 4);
  const lat = (P: number) => { const g = new Float32Array(P * P * P).map(() => r()); const s = (t: number) => t * t * (3 - 2 * t);
    return (x: number, y: number, z: number) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = s(x - X), fy = s(y - Y), fz = s(z - Z);
      const a = (i: number, j: number, k: number) => g[((X + i) % P) + P * (((Y + j) % P) + P * ((Z + k) % P))];
      const m = (p: number, q: number, t: number) => p + (q - p) * t;
      return m(m(m(a(0,0,0), a(1,0,0), fx), m(a(0,1,0), a(1,1,0), fx), fy), m(m(a(0,0,1), a(1,0,1), fx), m(a(0,1,1), a(1,1,1), fx), fy), fz); }; };
  const l4 = lat(4), l8 = lat(8), l16 = lat(16), l32 = lat(32);
  const C = 10, pts = Array.from({ length: C ** 3 }, () => [r(), r(), r(), r()]);
  let o = 0;
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, w = z / N;
    const a = l4(u * 4, v * 4, w * 4), b = l8(u * 8, v * 8, w * 8), c = l16(u * 16, v * 16, w * 16), d = l32(u * 32, v * 32, w * 32);
    let bub = 0; const cx = Math.floor(u * C), cy = Math.floor(v * C), cz = Math.floor(w * C);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) {
      const p = pts[((cx + i + C) % C) + C * (((cy + j + C) % C) + C * ((cz + k + C) % C))];
      const rad = p[3] > 0.45 ? 0.1 + 0.32 * (p[3] - 0.45) : 0; if (!rad) continue;
      const D = Math.hypot(u * C - cx - i - p[0], (v * C - cy - j - p[1]), w * C - cz - k - p[2]);
      bub = Math.max(bub, clamp(1.35 - D / rad));
    }
    out[o++] = 255 * clamp(a * 0.5 + b * 0.27 + c * 0.15 + d * 0.08); out[o++] = 255 * clamp(bub); out[o++] = 255 * (c * 0.4 + d * 0.6); out[o++] = 255 * (a * 0.7 + b * 0.3);
  }
  const t = new THREE.Data3DTexture(out, N, N, N); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

/** Height field to RGBA texture: RG = slope normal, B = height, A = extra mask. */
export function heightToTexture(h: Float32Array, W: number, H: number, strength: number, mask?: Float32Array, wrap = false) {
  const d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, at = (X: number, Y: number) => h[(wrap ? (Y + H) % H : clamp(Y, 0, H - 1)) * W + (wrap ? (X + W) % W : clamp(X, 0, W - 1))];
    const nx = (at(x - 1, y) - at(x + 1, y)) * strength, ny = (at(x, y - 1) - at(x, y + 1)) * strength, l = 1 / Math.hypot(nx, ny, 1);
    d[i * 4] = 127.5 + 127.5 * nx * l; d[i * 4 + 1] = 127.5 + 127.5 * ny * l; d[i * 4 + 2] = 255 * clamp(h[i]); d[i * 4 + 3] = 255 * clamp(mask ? mask[i] : h[i]);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;
  if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}

/** CPU lookup into the same noise the shaders use, so geometry and shading agree. */
export function sampler(t: THREE.Data3DTexture) {
  const d = t.image.data as Uint8Array, N = 64, m = (v: number) => ((v % N) + N) % N;
  return (x: number, y: number, z: number, c = 0) => { x *= N; y *= N; z *= N; const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z; let s = 0;
    for (let i = 0; i < 8; i++) { const a = i & 1, b = (i >> 1) & 1, e = i >> 2; s += (a ? fx : 1 - fx) * (b ? fy : 1 - fy) * (e ? fz : 1 - fz) * d[(m(X + a) + N * (m(Y + b) + N * m(Z + e))) * 4 + c]; } return s / 255; };
}
