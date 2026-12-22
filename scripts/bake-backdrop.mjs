// Bakes a genuinely defocused photographic backdrop: the HDR room is convolved, in
// linear light, with a slightly polygonal lens aperture so highlights open into bokeh.
import sharp from 'sharp';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const URL = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/christmas_photo_studio_01_4k.hdr';
const CACHE = path.join(os.tmpdir(), 'bti-room-4k.hdr');
if (!fs.existsSync(CACHE)) fs.writeFileSync(CACHE, Buffer.from(await (await fetch(URL, { headers: { 'User-Agent': 'asset-fetch/1.0' } })).arrayBuffer()));
const buf = fs.readFileSync(CACHE);
let o = 0; const line = () => { const e = buf.indexOf(10, o), s = buf.toString('latin1', o, e); o = e + 1; return s; };
let l; while ((l = line()) !== '') if (o > 4000) throw new Error('bad header');
const [, H, , W] = line().split(' ').map(Number);
const X0 = 1790, Y0 = 640, w = 1200, h = 760, src = new Float32Array(w * h * 3), row = new Uint8Array(W * 4);
for (let y = 0; y < Y0 + h; y++) {
  o += 4;
  for (let c = 0; c < 4; c++) for (let x = 0; x < W;) {
    let n = buf[o++]; if (n > 128) { n -= 128; const v = buf[o++]; while (n--) row[c * W + x++] = v; } else while (n--) row[c * W + x++] = buf[o++];
  }
  if (y < Y0) continue;
  for (let x = 0; x < w; x++) {
    const f = 2 ** (row[3 * W + x + X0] - 136), k = ((y - Y0) * w + x) * 3;
    let r = row[x + X0] * f, g = row[W + x + X0] * f, b = row[2 * W + x + X0] * f;
    const L = Math.max(r, g, b), gain = L > 1.2 ? Math.min(1 + (L - 1.2) * 1.6, 9) : 1;
    // the two fluorescent tubes on the ceiling are studio fixtures, not part of the story
    const tube = y - Y0 < 190 && x > 480 && L > 0.3 ? 0.03 / L : 1;
    src[k] = Math.min(r * gain, 90) * tube; src[k + 1] = Math.min(g * gain, 90) * tube; src[k + 2] = Math.min(b * gain, 90) * tube;
  }
}
const R = 19, taps = [];
for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
  const a = Math.atan2(y, x), seg = Math.PI / 4.5, edge = R * (0.985 + 0.015 * Math.cos(((((a % seg) + seg) % seg) - seg / 2) * 9));
  const d = Math.hypot(x, y); if (d <= edge) taps.push([x, y, 0.82 + 0.35 * (d / R) ** 4]);
}
const sum = taps.reduce((a, t) => a + t[2], 0), out = new Float32Array(w * h * 3);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  let r = 0, g = 0, b = 0;
  for (const [dx, dy, wt] of taps) {
    const k = (Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx))) * 3;
    r += src[k] * wt; g += src[k + 1] * wt; b += src[k + 2] * wt;
  }
  const k = (y * w + x) * 3; out[k] = r / sum; out[k + 1] = g / sum; out[k + 2] = b / sum;
}
// stored as sqrt(v / 6); the shader squares it back into linear HDR
const px = Buffer.alloc(w * h * 3); for (let k = 0; k < px.length; k++) px[k] = Math.min(255, Math.sqrt(out[k] / 6) * 255 + Math.random());
await sharp(px, { raw: { width: w, height: h, channels: 3 } }).webp({ quality: 92 }).toFile('public/assets/backdrop.webp');
console.log('backdrop', W, H, 'max', out.reduce((a, b) => Math.max(a, b), 0).toFixed(2));
