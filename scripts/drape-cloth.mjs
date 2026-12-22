// Drapes the velvet runner: meandering gathers are raised out of a flat sheet and the sheet is
// drawn in along its length by exactly the arc length each gather consumes.
import fs from 'node:fs';
const NX = 260, NZ = 150, W = 6.2, D = 3.3, n = NX * NZ, p = new Float32Array(n * 3);
let s = 19; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// [centre along the length, slant, height, half width, start, end across the width]
const G = [[-2.35, .35, .26, .15, -.3, 1.2], [-1.75, -.25, .34, .17, -.2, 1.3], [-1.2, .5, .20, .12, -.3, .62], [-.72, .18, .36, .18, -.4, 1.2], [-.1, -.4, .22, .13, .25, 1.3], [.42, .3, .30, .16, -.3, 1.05], [1.05, -.2, .24, .15, .1, 1.3], [1.7, .3, .28, .16, -.3, .8], [2.4, -.1, .2, .15, -.2, 1.3]];
const M = G.map(() => [rnd() * 6.3, rnd() * 6.3, 1.6 + rnd() * 2]);
const height = (x, v) => {
  let h = 0; const z = (v - .5) * D;
  G.forEach(([c, sl, a, w, v0, v1], i) => {
    const [p1, p2, f] = M[i], cx = c + sl * z + .10 * Math.sin(z * f + p1) + .04 * Math.sin(z * 5.1 + p2), e = sm(v0 - .05, v0 + .4, v) * (1 - sm(v1 - .45, v1 + .05, v));
    const ww = w * (1.25 - .35 * e), d = (x - cx) / ww, A = a * e * (.82 + .18 * Math.sin(z * 2.3 + p2));
    h += A * Math.exp(-Math.pow(Math.abs(d), 2.3)) + A * .16 * Math.exp(-((d - 2.1) ** 2) * 1.3) * Math.sin(z * 3 + p1);
  });
  return h + .012 * Math.sin(x * 5.3 + z * 3.1) * Math.sin(z * 4.7 - x * 1.9) + .012;
};
for (let j = 0; j < NZ; j++) {
  const v = j / (NZ - 1), K = 6, ds = W / (NX - 1) / K; let x = -W / 2, X = 0; const xs = [], hs = [];
  for (let i = 0; i < NX; i++) { xs.push(X); hs.push(Math.max(.014, height(x, v))); for (let k = 0; k < K; k++) { const g = (height(x + ds, v) - height(x, v)) / ds; X += ds / Math.sqrt(1 + g * g); x += ds; } }
  const mid = xs[NX - 1] * .5; for (let i = 0; i < NX; i++) { const k = (j * NX + i) * 3; p[k] = xs[i] - mid; p[k + 1] = hs[i]; p[k + 2] = (v - .5) * D + .03 * Math.sin(xs[i] * 2.1); }
}
const out = new Int16Array(n * 3); for (let k = 0; k < n * 3; k++) out[k] = Math.round((p[k] / 4) * 32767);
fs.writeFileSync('public/assets/cloth.bin', Buffer.from(out.buffer)); console.log('cloth ok');
