/** Hand-drawn (canvas) gold-work for the velvet embroidery and journal. */
type C = CanvasRenderingContext2D;
export function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })!] as const; }

const leafPath = (c: C, l: number, w: number) => { c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(l * 0.3, -w, l * 0.75, -w * 0.8, l, 0); c.bezierCurveTo(l * 0.75, w * 0.8, l * 0.3, w, 0, 0); };
/** Leaf filled with satin stitch: individual slanted threads inside the outline. */
export function leaf(c: C, x: number, y: number, a: number, l: number, w: number, stitch: number) {
  c.save(); c.translate(x, y); c.rotate(a); leafPath(c, l, w);
  if (stitch) {
    c.fillStyle = '#777'; c.fill(); c.save(); c.clip(); c.lineWidth = stitch * 0.8;
    for (let i = -w; i < l + w; i += stitch) { c.strokeStyle = `rgb(${185 + 70 * Math.random()},0,0)`.replace(/rgb\((\d+\.?\d*),0,0\)/, (_, v) => `rgb(${v | 0},${v | 0},${v | 0})`); c.beginPath(); c.moveTo(i, 0); c.lineTo(i + w * 0.7, -w); c.moveTo(i, 0); c.lineTo(i + w * 0.7, w); c.stroke(); }
    c.restore(); c.strokeStyle = '#555'; c.lineWidth = stitch * 0.5; c.beginPath(); c.moveTo(0, 0); c.lineTo(l * 0.94, 0); c.stroke();
  } else { c.fillStyle = '#fff'; c.fill(); }
  c.restore();
}
/** Rope-like couched cord following a point function. */
export function cord(c: C, f: (t: number) => [number, number], n: number, w: number, twist = true) {
  c.lineCap = 'round'; c.strokeStyle = '#8a8a8a'; c.lineWidth = w; c.beginPath(); for (let i = 0; i <= n; i++) { const [x, y] = f(i / n); if (i) c.lineTo(x, y); else c.moveTo(x, y); } c.stroke();
  if (!twist) return;
  let [px, py] = f(0), acc = 0; c.lineWidth = w * 0.42;
  for (let i = 1; i <= n * 4; i++) { const [x, y] = f(i / (n * 4)), d = Math.hypot(x - px, y - py); acc += d; if (acc > w * 0.62) { acc = 0; const a = Math.atan2(y - py, x - px) + 0.85, k = w * 0.5; c.strokeStyle = '#fff'; c.beginPath(); c.moveTo(x - Math.cos(a) * k, y - Math.sin(a) * k); c.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k); c.stroke(); } px = x; py = y; }
}
export function flower(c: C, x: number, y: number, R: number, st: number) {
  for (let i = 0; i < 8; i++) leaf(c, x, y, (i * Math.PI) / 4, R, R * 0.23, st);
  for (let i = 0; i < 8; i++) leaf(c, x, y, (i * Math.PI) / 4 + Math.PI / 8, R * 0.62, R * 0.13, st);
  c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, R * 0.15, 0, 7); c.fill(); c.strokeStyle = '#444'; c.lineWidth = R * 0.04; c.stroke();
}
export function scroll(c: C, x: number, y: number, a: number, s: number, flip: number, st: number) {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(1, flip);
  const f = (t: number): [number, number] => { const k = 1 - t * 0.86, th = t * 7.2; return [s * (0.95 - Math.cos(th) * k * 0.55 - 0.4 * (1 - t)), -s * Math.sin(th) * k * 0.55]; };
  cord(c, f, 60, s * 0.075);
  for (const [t, l] of [[0.1, 0.42], [0.24, 0.4], [0.38, 0.3]]) { const [px, py] = f(t), [qx, qy] = f(t + 0.02); leaf(c, px, py, Math.atan2(qy - py, qx - px) - 0.9, s * l, s * 0.11, st); }
  c.restore();
}
export function read(c: C, w: number, h: number) { const d = c.getImageData(0, 0, w, h).data, o = new Float32Array(w * h); for (let i = 0; i < o.length; i++) o[i] = (d[i * 4] / 255) * (d[i * 4 + 3] / 255); return o; }
