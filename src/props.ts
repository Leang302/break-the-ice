import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './util';
import type { Tex } from './table';
import { enchant } from './magic';
import type { World, Thing, Spec, Mat } from './world';
import { canvas } from './ornament';

export const find = (g: GLTF, n: RegExp) => { let r: THREE.Object3D | undefined; g.scene.traverse((o) => { if (!r && n.test(o.name)) r = o; }); return r!; };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), E = (x: number, y: number, z: number) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'YXZ'));
let uid = 0;
/** Clones materials (each object owns its gilding), turns on shadows and enchants. */
export function own(o: THREE.Object3D, key: string, f?: (m: THREE.MeshPhysicalMaterial, mesh: THREE.Mesh) => void, shadow = true) { const map = new Map<THREE.Material, THREE.Material>(), gild = { value: new THREE.Vector4() }; o.traverse((c) => { const m = c as THREE.Mesh; if (!m.isMesh) return; m.castShadow = m.receiveShadow = shadow; const s = m.material as THREE.MeshPhysicalMaterial; let k = map.get(s) as THREE.MeshPhysicalMaterial | undefined; if (!k) { k = s.clone(); k.onBeforeCompile = s.onBeforeCompile; f?.(k, m); enchant(k, key + (s.name || map.size), gild); map.set(s, k); } m.material = k; }); return o; }
/** Wraps scanned parts so the object's origin is its own middle, at scene scale. */
function wrap(parts: THREE.Object3D[], s: number, rot?: THREE.Euler) { const g = new THREE.Group(), i = new THREE.Group(); for (const p of parts) i.add(p); i.scale.setScalar(s); if (rot) i.rotation.copy(rot); g.add(i); g.updateMatrixWorld(true); const c = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3()); i.position.sub(c); g.updateMatrixWorld(true); return g; }
const height = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()).y;

const GLASS = () => new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 1, roughness: 0.02, ior: 1.5, thickness: 0.05, envMapIntensity: 1.8, specularIntensity: 1, side: THREE.DoubleSide, name: 'glass' });

/** A blown wine glass, with the pieces it will break into cut from the same surface. */
function wineGlass(w: World, p: THREE.Vector3, name: string, pieces: boolean) {
  const prof: [number, number][] = [[0.0, 0.015], [0.40, 0.02], [0.41, 0.035], [0.30, 0.06], [0.08, 0.11], [0.042, 0.2], [0.036, 0.5], [0.04, 0.80], [0.09, 0.88], [0.27, 1.0], [0.40, 1.18], [0.43, 1.40], [0.39, 1.68], [0.345, 1.9]]; const sp = new THREE.CatmullRomCurve3(prof.map(([x, y]) => V(x, y, 0)), false, 'centripetal').getPoints(72), out = sp.map((q) => [Math.max(0, q.x), q.y]), inner = out.filter((q) => q[1] > 0.9).map(([x, y]) => [Math.max(0, x - 0.016), y + (y < 1 ? 0.012 : 0)]).reverse();
  const lathe = new THREE.LatheGeometry([...out, [0.337, 1.905], ...inner, [0, inner[inner.length - 1][1]]].map(([x, y]) => new THREE.Vector2(x, y)), 64), g = new THREE.Group(), m = new THREE.Mesh(lathe, GLASS()); g.add(m);
  const bowl = inner.slice().reverse(), level = (f: number) => { const top = 0.95 + 0.50 * f, P = [[0, 0.925], ...bowl.filter((q) => q[1] < top).map(([x, y]) => [Math.max(0, x - 0.01), y])]; P.push([P[P.length - 1][0] + 0.004, top], [0, top]); return new THREE.LatheGeometry(P.map(([x, y]) => new THREE.Vector2(x, y)), 40); };
  const wine = new THREE.Mesh(level(1), new THREE.MeshPhysicalMaterial({ color: 0x2a5f78, roughness: 0.04, transparent: true, opacity: 0.72, envMapIntensity: 1.6, name: 'water' })); wine.name = 'liquid'; wine.visible = false; g.add(wine); own(g, 'wine', undefined, false); m.castShadow = true; wine.castShadow = false;
  let shown = 1; g.userData.fill = (f: number) => { wine.visible = f > 0.02; if (Math.abs(f - shown) > 0.02) { shown = f; wine.geometry.dispose(); wine.geometry = level(f); } };
  const t = w.add({ name, obj: g, mat: 'glass', mass: 0.45, p, shape: { boxes: [[V(-0.36, 0.01, -0.36), V(0.36, 0.07, 0.36)], [V(-0.05, 0.07, -0.05), V(0.05, 0.9, 0.05)], [V(-0.34, 0.9, -0.34), V(0.34, 1.9, 0.34)]] }, tags: ['glass', 'vessel'], thresh: 6.2, damp: 0.9 });
  if (pieces) { const r = rng(name.length * 31), mat = m.material as THREE.Material; const bands: [number, number, number][] = [[0, 0.2, 2], [0.2, 0.85, 1], [0.85, 1.22, 4], [1.22, 1.6, 5], [1.6, 1.92, 6]];
    for (const [y0, y1, n] of bands) for (let k = 0; k < n; k++) { const a0 = (k / n) * 6.2832 + r() * 0.3, a1 = a0 + 6.2832 / n, pos: number[] = [], idx: number[] = [], NA = 10, NY = 7; const jag = (a: number, s: number) => 0.05 * Math.sin(a * 7 + s) + 0.03 * Math.sin(a * 17 + s * 3);
      const R = (y: number) => { let q = out[0]; for (const o of out) if (o[1] <= y) q = o; return q[0]; };
      for (let sh = 0; sh < 2; sh++) for (let j = 0; j <= NY; j++) for (let i = 0; i <= NA; i++) { const u = i / NA, a = a0 + (a1 - a0) * u + (n > 1 ? jag((j / NY) * 3 + (i === NA ? k + 1 : k), 2) * (i === 0 || i === NA ? 1 : 0) : 0), y = y0 + (y1 - y0) * (j / NY) + (y0 > 0 && j === 0 ? jag(a, y0) : 0) + (y1 < 1.9 && j === NY ? jag(a, y1) : 0), rr = Math.max(0.004, R(Math.max(0.02, y)) - sh * 0.016); pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr); }
      const W = NA + 1, H = NY + 1; for (let sh = 0; sh < 2; sh++) for (let j = 0; j < NY; j++) for (let i = 0; i < NA; i++) { const b = sh * W * H + j * W + i; if (sh) idx.push(b, b + W, b + 1, b + 1, b + W, b + W + 1); else idx.push(b, b + 1, b + W, b + 1, b + W + 1, b + W); }
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setIndex(idx); pg.computeVertexNormals(); const pm = new THREE.Mesh(pg, mat); pm.castShadow = false; const po = new THREE.Group(); po.add(pm);
      t.pieces.push(w.add({ name: 'glass shard', obj: po, mat: 'glass', mass: 0.05, on: false, loose: false, tags: ['shard'] })); } }
  return t;
}

function bell(w: World) {
  const g = new THREE.Group(), pr = [[0.0, 0.62], [0.10, 0.61], [0.16, 0.56], [0.19, 0.42], [0.23, 0.24], [0.31, 0.09], [0.37, 0.02], [0.375, 0], [0.345, 0.0], [0.29, 0.08], [0.205, 0.25], [0.16, 0.45], [0, 0.55]].map(([x, y]) => new THREE.Vector2(x, y));
  const m = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pr).getPoints(80), 72), new THREE.MeshPhysicalMaterial({ color: 0xd09a48, metalness: 1, roughness: 0.2, envMapIntensity: 2, name: 'brass' }));
  const h = new THREE.Mesh(new THREE.LatheGeometry(new THREE.SplineCurve([[0, 1.32], [0.07, 1.3], [0.095, 1.22], [0.06, 1.1], [0.075, 0.95], [0.085, 0.8], [0.05, 0.68], [0.07, 0.62], [0, 0.6]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(50), 32), new THREE.MeshPhysicalMaterial({ color: 0x2b1208, roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2, name: 'handle' })); g.add(m, h); own(g, 'bell');
  return w.add({ name: 'bell', obj: g, mat: 'metal', mass: 0.9, p: V(2.95, 0.01, 0.62), tags: ['bell'], shape: { boxes: [[V(-0.3, 0, -0.3), V(0.3, 0.3, 0.3)], [V(-0.17, 0.3, -0.17), V(0.17, 0.62, 0.17)], [V(-0.08, 0.62, -0.08), V(0.08, 1.3, 0.08)]] }, damp: 1.5 });
}
function gear(teeth: number, R: number, th: number) { const s = new THREE.Shape(); for (let i = 0; i < teeth * 4; i++) { const a = (i / (teeth * 4)) * Math.PI * 2, r = i % 4 < 2 ? R : R * 0.84; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); const spokes = 5; for (let k = 0; k < spokes; k++) { const h = new THREE.Path(), a0 = (k / spokes) * 6.283 + 0.12, a1 = ((k + 1) / spokes) * 6.283 - 0.12; h.absarc(0, 0, R * 0.68, a0, a1, false); h.absarc(0, 0, R * 0.26, a1 - 0.05, a0 + 0.05, true); h.closePath(); s.holes.push(h); } const c = new THREE.Path(); c.absarc(0, 0, R * 0.1, 0, 6.283, true); s.holes.push(c); return new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 20 }).rotateX(-Math.PI / 2).center(); }

/** Celestial notes in iron-gall ink. */
function note(seed: number) {
  const [cv, c] = canvas(720, 960), r = rng(seed), g = c.createLinearGradient(0, 0, 720, 960); g.addColorStop(0, '#d9c498'); g.addColorStop(0.5, '#e6d6b0'); g.addColorStop(1, '#c6a976'); c.fillStyle = g; c.fillRect(0, 0, 720, 960); for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(110,72,28,${r() * 0.06})`; c.beginPath(); c.arc(r() * 720, r() * 960, r() * r() * 26, 0, 7); c.fill(); }
  c.strokeStyle = '#3a2412'; c.fillStyle = '#3a2412'; c.globalAlpha = 0.82; const X = 360, Y = 400; for (const [R, w] of [[270, 3], [258, 1], [190, 1.6], [120, 1.4], [44, 2.4]]) { c.lineWidth = w; c.beginPath(); c.arc(X, Y, R, 0, 7); c.stroke(); }
  for (let i = 0; i < 48; i++) { const a = (i / 48) * 6.283; c.lineWidth = i % 4 ? 1 : 2.4; c.beginPath(); c.moveTo(X + Math.cos(a) * 258, Y + Math.sin(a) * 258); c.lineTo(X + Math.cos(a) * (i % 4 ? 246 : 232), Y + Math.sin(a) * (i % 4 ? 246 : 232)); c.stroke(); } for (let i = 0; i < 6; i++) { const a = r() * 6.28, R = [190, 120][i % 2]; c.beginPath(); c.arc(X + Math.cos(a) * R, Y + Math.sin(a) * R, 6 + r() * 14, 0, 7); i % 3 ? c.fill() : c.stroke(); } for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283; c.lineWidth = 2; c.beginPath(); c.moveTo(X + Math.cos(a) * 50, Y + Math.sin(a) * 50); c.lineTo(X + Math.cos(a) * (i % 2 ? 66 : 84), Y + Math.sin(a) * (i % 2 ? 66 : 84)); c.stroke(); }
  c.lineWidth = 1.7; for (let l = 0; l < 8; l++) { let x = 80, y = 716 + l * 28; c.beginPath(); c.moveTo(x, y); const end = l === 7 ? 330 : 640 - r() * 40; while (x < end) { const w = 4 + r() * 7; if (r() < 0.16) { x += 12; c.moveTo(x, y); continue; } c.quadraticCurveTo(x + w * 0.3, y - 5 - r() * 13, x + w, y + (r() - 0.5) * 5); x += w; } c.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function sheet(seed: number) { const g = new THREE.PlaneGeometry(1.35, 1.8, 18, 24).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, 0.012 + 0.10 * Math.max(0, Math.hypot(x * 1.1, z) - 0.72) ** 1.6 + 0.006 * Math.sin(x * 4 + seed + z * 3)); } g.computeVertexNormals(); return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: note(seed), roughness: 0.92, side: THREE.DoubleSide, name: 'paper' })); }

export interface Models { ham: GLTF; goblet: GLTF; fir: GLTF; books: GLTF; chem: GLTF; clock: GLTF; compass: GLTF; loupe: GLTF; scope: GLTF; chest: GLTF }

export function hammer(g: GLTF, w: World) {
  const h = find(g, /hammer/).clone(true), root = new THREE.Group(), s = new THREE.Group(); s.add(h); s.scale.setScalar(10); root.add(s);
  own(root, 'hammer', (m) => { m.envMapIntensity = 2.1; m.onBeforeCompile = (sh) => {  // re-finish the scanned iron as polished steel, keeping its dents and wear
    sh.fragmentShader = sh.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      float mt=smoothstep(.25,.7,metalnessFactor); float wl=dot(diffuseColor.rgb,vec3(.33));
      diffuseColor.rgb=mix(pow(diffuseColor.rgb,vec3(1.12))*vec3(1.05,.86,.68), mix(vec3(.40,.39,.38),vec3(.84,.81,.76),smoothstep(.02,.22,wl)), mt);
      metalnessFactor=mix(metalnessFactor,1.,mt); roughnessFactor=mix(roughnessFactor*.72, clamp(roughnessFactor*.46,.13,.5), mt);`); }; });
  return w.add({ name: 'hammer', obj: root, mat: 'metal', mass: 2.4, shape: { boxes: [[V(-0.44, 1.45, -0.13), V(0.55, 1.77, 0.13)], [V(-0.1, -1.23, -0.1), V(0.1, 1.45, 0.1)]] }, tags: ['hammer'], damp: 1.4 });
}

export function furnish(w: World, m: Models, tex: Tex, q: number) {
  const add = (o: THREE.Object3D, name: string, mat: Mat, mass: number, x: number, z: number, y = 0, rot = new THREE.Quaternion(), x2: Partial<Spec> = {}) => w.add({ name, obj: o, mat, mass, p: V(x, y + height(o) / 2 + 0.004, z), q: rot, ...x2 });
  // brass goblets
  const gb = (n: RegExp, name: string, x: number, z: number, s: number) => { const o = wrap([find(m.goblet, n).clone(true)], s); own(o, 'goblet', (k) => { k.envMapIntensity = 3.2; k.roughness = 0.75; k.color.setRGB(1.35, 1.25, 1.1); }); add(o, name, 'metal', 1.3, x, z, 0, undefined, { tags: ['vessel'] }); };
  gb(/goblet_01/, 'goblet', 2.6, -1.5, 7); gb(/goblet_03/, 'goblet', -4.6, -2.6, 7.4);
  wineGlass(w, V(-1.95, 0.004, -1.75), 'wine glass', true); wineGlass(w, V(1.72, 0.004, -2.35), 'crystal glass', true); if (q > 1) wineGlass(w, V(4.25, 0.004, -1.35), 'cordial glass', true);
  bell(w);
  // antique books, with the compass resting on them
  const lay = new THREE.Euler(0, 0, Math.PI / 2), bk = (n: RegExp, s: number, tint: number) => own(wrap([find(m.books, n).clone(true)], s, lay), 'book', (k) => { k.envMapIntensity = 1.2; if (/cover/.test(k.name)) k.color.set(tint); });
  const b1 = bk(/book13$/, 8.2, 0xa86a58), h1 = height(b1), b2 = bk(/book14$/, 7.6, 0x7f8a86), h2 = height(b2); add(b1, 'book', 'wood', 1.6, 5.0, -1.0, 0, E(0, 0.35, 0), { shape: 'box', tags: ['book'] }); add(b2, 'book', 'wood', 1.5, 4.95, -1.05, h1 + 0.005, E(0, 0.62, 0), { shape: 'box', tags: ['book'] });
  const cp = own(wrap(['seadogs_compass', 'seadogs_compass_lid', 'seadogs_compass_needle'].map((n) => find(m.compass, new RegExp(`^${n}$`)).clone(true)), 8.5), 'compass', (k) => { k.envMapIntensity = 2.4; k.color.setRGB(1.3, 1.2, 1.05); }); add(cp, 'compass', 'metal', 0.8, 4.85, -0.95, h1 + h2 + 0.01, E(0, -0.35, 0));
  const lp = own(wrap([find(m.loupe, /magnifying_glass_01$/).clone(true)], 7.2, new THREE.Euler(-Math.PI / 2, 0, 0)), 'loupe', (k) => { if (/lens/.test(k.name)) Object.assign(k, { transmission: 1, roughness: 0.02, ior: 1.5, thickness: 0.4, opacity: 1, transparent: false, metalness: 0 }); else { k.envMapIntensity = 1.7; k.metalnessMap = null; k.metalness = 0.75; k.roughness = 0.6; k.map = null; k.color.setRGB(0.62, 0.40, 0.17); } }); add(lp, 'magnifying glass', 'metal', 0.5, -2.5, 2.35, 0.42, E(0, 0.9, 0), { shape: 'box' });
  // apothecary bottles
  const bt = (parts: RegExp[], dx: number[], name: string, x: number, z: number, s: number, liquid: number, glow: number) => { const P = parts.map((n, i) => { const o = find(m.chem, n).clone(true); o.position.x -= dx[i * 2]; o.position.z -= dx[i * 2 + 1]; if (/content/.test(n.source)) o.traverse((c) => { const me = c as THREE.Mesh; if (me.isMesh) { me.material = (me.material as THREE.Material).clone(); (me.material as THREE.Material).name = 'content'; } }); return o; }); const o = own(wrap(P, s), 'bottle' + name, (k) => { if (k.name === 'content') { k.transmission = 0; k.color.set(liquid); k.emissive.set(liquid); k.emissiveIntensity = glow; k.roughness = 0.1; k.map = null; k.metalness = 0; k.transparent = false; k.opacity = 1; } else if (/glass/.test(k.name)) { k.transmission = 0; k.transparent = true; k.opacity = 0.34; k.roughness = 0.03; k.metalness = 0; k.envMapIntensity = 3; k.depthWrite = false; } }); o.traverse((c) => { c.castShadow = false; }); const t = add(o, name, 'glass', 0.5, x, z, 0, undefined, { shape: 'cyl', tags: ['bottle'], damp: 1.2 }); void t; };
  // each liquid is swapped onto its own mesh material
  bt([/bottle_clear_d$/, /bottle_clear_d_cork$/, /content_d$/], [-0.4, 0, -0.4, 0, -0.5, -0.2], 'tall bottle', -1.0, -2.75, 11, 0x3a1a6e, 0.5); bt([/bottle_clear_b$/, /bottle_clear_b_cork$/, /content_a$/], [-0.4, 0.1, -0.4, 0.1, -0.5, -0.1], 'small bottle', -1.75, -2.75, 11, 0x0f6b52, 0.4); bt([/bottle_dark_c$/, /bottle_dark_c_lid$/], [-0.2, 0, -0.2, 0], 'dark bottle', 3.0, -3.1, 10, 0, 0);
  const ck = own(wrap(['mantel_clock_01', 'mantel_clock_01_glass'].map((n) => find(m.clock, new RegExp(`^${n}$`)).clone(true)), 10.5), 'clock', (k) => { k.envMapIntensity = 1.6; if (/glass/.test(k.name)) { k.transmission = 0; k.transparent = true; k.opacity = 0.16; k.roughness = 0.02; k.depthWrite = false; } }); add(ck, 'mantel clock', 'wood', 5, -5.6, -4.3, 0, E(0, 0.42, 0), { shape: 'box' });
  const sc = own(wrap(find(m.scope, /microscope_base$/).parent!.children.filter((c) => /microscope/.test(c.name)).map((c) => c.clone(true)), 8.6), 'scope', (k) => { k.envMapIntensity = 1.1; k.roughness = 1.6; if (!/glass/.test(k.name)) k.color.setRGB(1.25, 1.12, 0.95); }); add(sc, 'microscope', 'metal', 4, 0.85, -4.3, 0, E(0, -0.7, 0), { shape: 'box' });
  // gears, blocks and papers
  const br = (c: number) => new THREE.MeshPhysicalMaterial({ color: c, metalness: 1, roughness: 0.28, envMapIntensity: 2, name: 'brass' }); for (const [x, z, R, n, c] of [[1.28, 2.62, 0.26, 18, 0xcf9a4c], [1.72, 2.82, 0.17, 12, 0xb87a45], [3.35, 1.55, 0.21, 14, 0xd6a65c]]) { const o = new THREE.Group(); o.add(new THREE.Mesh(gear(n, R, 0.05), br(c))); own(o, 'gear'); add(o, 'gear', 'metal', 0.25, x, z, 0, E(0, x, 0), { shape: 'cyl', tags: ['small'] }); }
  const wd = tex('wood_planks_diff', true); for (const [x, z, y, a] of [[-4.35, -0.95, 0, 0.3], [-4.95, -1.15, 0, 1.0], [-4.62, -1.05, 0.5, 0.65]]) { const o = new THREE.Group(), g = new THREE.BoxGeometry(0.48, 0.48, 0.48, 1, 1, 1); o.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: wd, color: 0xb98a62, roughness: 0.62, name: 'block' }))); own(o, 'block'); add(o, 'wooden block', 'wood', 0.5, x, z, y, E(0, a, 0), { shape: 'box', tags: ['small'] }); }
  for (const [x, z, a, s] of [[3.75, 1.0, 0.3, 3], [4.45, 0.75, -0.3, 8]]) { const o = new THREE.Group(); o.add(sheet(s)); own(o, 'paper'); w.add({ name: 'paper', obj: o, mat: 'paper', mass: 0.05, shape: 'box', p: V(x, 0.02 + s * 0.002, z), q: E(0, a, 0), tags: ['paper', 'light'], damp: 2 }); }
  // pine cones and mercury-glass baubles
  const cone = pinecone(tex); for (const [x, y, z, s, a, b, d] of [[1.7, 0.36, -1.35, 0.9, 1.2, 0.5, 0.3], [-1.72, 0.36, -0.95, 0.8, 1.45, -0.8, 0.9], [2.3, 0.27, 0.05, 0.74, 1.35, -0.5, 1.25]]) { const c = cone.clone(); c.scale.setScalar(s); own(c, 'cone'); w.add({ name: 'pine cone', obj: c, mat: 'wood', mass: 0.22, shape: { hull: coneHull(s) }, p: V(x, y, z), q: E(a, b, d), tags: ['light', 'small'] }); }
  const brass = new THREE.MeshStandardMaterial({ color: 0xc89a50, metalness: 1, roughness: 0.32, envMapIntensity: 1.8, name: 'cap' }), cap = new THREE.LatheGeometry([[0, 0.12], [0.05, 0.12], [0.07, 0.1], [0.075, 0.02], [0.095, 0]].map(([x, y]) => new THREE.Vector2(x * 1.4, y * 1.2)), 28), ring = new THREE.TorusGeometry(0.05, 0.008, 8, 24);
  for (const [x, z, r, col, ro, rx, rz] of [[-1.2, -1.32, 0.34, 0x7a0a18, 0.12, 0.7, 0.9], [1.2, -1.34, 0.3, 0xd49a45, 0.22, 0.5, -1.1], [1.95, -0.62, 0.27, 0x7a0a18, 0.1, 1.2, -0.5], [-4.0, 2.1, 0.24, 0xd49a45, 0.16, 0.4, 0.8]]) { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.SphereGeometry(r, 64, 48), new THREE.MeshPhysicalMaterial({ color: col, metalness: 1, roughness: ro, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.7, name: 'bauble' })), c = new THREE.Mesh(cap, brass), o = new THREE.Mesh(ring, brass); c.position.y = r * 0.985; o.position.y = r + 0.18; g.add(b, c, o); own(g, 'bauble'); w.add({ name: 'bauble', obj: g, mat: 'glass', mass: 0.18, shape: { boxes: [] }, p: V(x, r + (x < -3 ? 0.4 : 0.01), z), q: E(rx, 0, rz), tags: ['light', 'small'], thresh: 99 }); ballFor(w, w.things[w.things.length - 1], r); }
}
import RAPIER from '@dimforge/rapier3d-compat';
function ballFor(w: World, t: Thing, r: number) { const c = w.R.createCollider(RAPIER.ColliderDesc.ball(r).setMass(t.mass).setFriction(0.6).setRestitution(0.3).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS).setCollisionGroups(0x0001ffff), t.body); (w as any).byCol.set(c.handle, t); t.center.set(0, 0, 0); }
const coneHull = (s: number) => { const o: number[] = []; for (let i = 0; i < 60; i++) { const y = 1 - (2 * (i + 0.5)) / 60, h = Math.sqrt(1 - y * y), a = i * 2.39996; o.push(Math.cos(a) * h * 0.44 * s, y * 0.66 * s, Math.sin(a) * h * 0.44 * s); } return new Float32Array(o); };

export function chest(g: GLTF, w: World) { const root = new THREE.Group(), i = new THREE.Group(), lid = new THREE.Group(); for (const n of ['bottom', 'handle_left', 'handle_right', 'lock']) i.add(find(g, new RegExp(`chest_${n}$`)).clone(true)); const l = find(g, /chest_lid$/).clone(true), pv = V(0, 0.421, -0.257); lid.position.copy(pv); l.position.sub(pv); lid.add(l); i.add(lid); i.scale.setScalar(2.1); root.add(i); own(root, 'chest', (k) => { k.envMapIntensity = 1.6; });
  const r = rng(6), N = 130, coin = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.085, 0.085, 0.018, 24), new THREE.MeshStandardMaterial({ color: 0xffc25a, metalness: 1, roughness: 0.22, envMapIntensity: 2.4 }), N), o = new THREE.Object3D(); for (let k = 0; k < N; k++) { const x = (r() - 0.5) * 1.6, z = (r() - 0.5) * 0.8; o.position.set(x, 0.74 + 0.16 * (1 - (x / 0.9) ** 2) * (1 - (z / 0.5) ** 2) + r() * 0.05, z); o.rotation.set((r() - 0.5) * 1.1, r() * 6, (r() - 0.5) * 1.1); o.updateMatrix(); coin.setMatrixAt(k, o.matrix); } root.add(coin); root.userData.lid = lid; root.visible = false; w.root.add(root); return root; }

export function greenery(g: GLTF, group: THREE.Group, quality: number) {
  const src = find(g, /sapling_c/).clone(true); own(src, 'fir', (m) => { m.envMapIntensity = 1.5; m.side = THREE.DoubleSide; m.color.setRGB(0.85, 1.35, 0.9); }); src.position.x -= 2;
  const put = (x: number, y: number, z: number, s: number, rx: number, ry: number, rz: number, sq = 0.42) => { const o = src.clone(true), a = new THREE.Group(), b = new THREE.Group(); a.add(o); a.rotation.set(rx, 0, rz); a.scale.setScalar(s); b.add(a); b.scale.y = sq; b.position.set(x, y, z); b.rotation.y = ry; group.add(b); };
  put(-0.5, 0.42, -1.5, 3.4, 0.4, 0.22, Math.PI / 2, 0.5); put(0.5, 0.42, -1.55, 3.4, 1.9, -0.2, -Math.PI / 2, 0.5); put(1.0, 0.34, -1.2, 2.9, 2.9, -0.42, -Math.PI / 2, 0.45); if (quality > 1) { put(-1.3, 0.3, -1.35, 2.8, 2.4, 0.5, Math.PI / 2, 0.45); put(2.4, 0.34, -1.9, 3.0, 1.4, 0.25, -Math.PI / 2, 0.5); }
  const r = rng(4), N = 34, b = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 14), new THREE.MeshPhysicalMaterial({ color: 0x8f0712, roughness: 0.28, clearcoat: 0.8, clearcoatRoughness: 0.12 }), N), o = new THREE.Object3D(), hubs = [[-0.7, 0.55, -1.35], [0.35, 0.62, -1.45], [-2.0, 0.42, -1.35], [1.5, 0.6, -1.75]];
  for (let i = 0; i < N; i++) { const h = hubs[i % hubs.length]; o.position.set(h[0] + (r() - 0.5) * 0.42, h[1] + (r() - 0.5) * 0.22, h[2] + (r() - 0.5) * 0.3); o.scale.setScalar(0.05 + r() * 0.025); o.updateMatrix(); b.setMatrixAt(i, o.matrix); } b.castShadow = b.receiveShadow = true; group.add(b);
}

/** Pine cone: woody scales in true phyllotaxis, merged to one mesh. */
function pinecone(tex: Tex) {
  const N = 84, prof = new THREE.SphereGeometry(1, 12, 8), p = prof.attributes.position, r = rng(9);
  const vc: number[] = []; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), t = (z + 1) / 2, k = 0.18 + 1.5 * t ** 5 + 0.4 * t; vc.push(k, k * 0.92, k * 0.84); p.setXYZ(i, x * (0.28 + 0.72 * Math.sin(Math.min(1, t * 1.12) * 1.75)), y * (0.32 + 0.35 * t * t) + 0.34 * t * t, z); }
  prof.setAttribute('color', new THREE.Float32BufferAttribute(vc, 3)); prof.computeVertexNormals(); const o = new THREE.Object3D(), G: THREE.BufferGeometry[] = [];
  for (let i = 0; i < N; i++) { const t = i / (N - 1), a = i * 2.39996, y = (t - 0.5) * 1.25, R = 0.33 * Math.sin(Math.PI * (0.1 + 0.86 * t) ** 0.78) + 0.02; o.position.set(Math.cos(a) * R, y, Math.sin(a) * R); o.lookAt(Math.cos(a) * 9, y + 1 + t * 9, Math.sin(a) * 9); const s = 0.55 + 0.6 * Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.85)); o.scale.set(0.115 * s, 0.05 * s, 0.24 * s); o.updateMatrix(); const g = prof.clone().applyMatrix4(o.matrix), c = g.attributes.color, k = 0.75 + 0.45 * r(); for (let j = 0; j < c.count; j++) c.setXYZ(j, c.getX(j) * k, c.getY(j) * k, c.getZ(j) * k); G.push(g); }
  const mat = new THREE.MeshStandardMaterial({ map: tex('wood_planks_diff', true), normalMap: tex('wood_table_worn_nor'), vertexColors: true, roughness: 0.7, envMapIntensity: 1.3, name: 'cone' }); mat.color.setRGB(1.35, 1.08, 0.8);
  const g = new THREE.Group(); g.add(new THREE.Mesh(mergeGeometries(G), mat), new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10).scale(1, 2.6, 1), new THREE.MeshStandardMaterial({ color: 0x1d0f08, roughness: 1, name: 'core' }))); void uid; return g;
}

export function backdrop(t: THREE.Texture) {
  t.colorSpace = THREE.NoColorSpace; const m = new THREE.ShaderMaterial({ depthWrite: false, uniforms: { t: { value: t }, uT: { value: 0 }, uG: { value: 1 }, uGhost: { value: 0 } },
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 v; uniform sampler2D t; uniform float uT,uG,uGhost; void main(){ vec3 c=texture2D(t,v).rgb; c=c*c*6.;
      float L=max(c.r,max(c.g,c.b)); float id=floor(v.x*30.)*7.+floor(v.y*19.); float tw=1.+.16*sin(uT*(.7+fract(id*.37))+id*2.4)*smoothstep(.12,.5,L);
      float fire=smoothstep(.2,.24,v.x)*smoothstep(.36,.3,v.x)*smoothstep(.27,.2,v.y); c*=tw*(1.+fire*(.35*sin(uT*6.3)+.25*sin(uT*10.7+1.)));
      c*=1.-.62*smoothstep(.9,3.,L);
      if(uGhost>0.){ float gx=mix(.34,.70,uGhost); vec2 p=(v-vec2(gx,.36+.004*sin(uGhost*60.)))*vec2(1.58,1.); float body=smoothstep(.095,.045,length(p*vec2(1.,.42)-vec2(0.,-.02))); float head=smoothstep(.052,.022,length(p-vec2(0.,.215))); float hat=smoothstep(.02,.0,abs(p.y-.245)-.004)*smoothstep(.09,.05,abs(p.x))+smoothstep(.045,.03,abs(p.x))*smoothstep(.33,.31,p.y)*step(.24,p.y); c*=1.-.93*clamp(max(max(body,head),hat),0.,1.)*smoothstep(0.,.08,uGhost)*smoothstep(1.,.92,uGhost); }
      c+=vec3(.012,.005,.002); gl_FragColor=vec4(c*vec3(1.05,.95,.86)*.5*uG,1.); }` });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(31.6, 20), m); p.position.set(1.2, 4.6, -17); p.renderOrder = -1; return p;
}
export function dust(n: number) {
  const r = rng(8), g = new THREE.BufferGeometry(), a = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) a[i] = r(); g.setAttribute('a', new THREE.BufferAttribute(a, 4)); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uP: { value: 1 }, uL: { value: 1 } },
    vertexShader: `attribute vec4 a; uniform float uT,uP,uL; varying float vA; void main(){ vec3 p=vec3((a.x-.5)*11., fract(a.y+uT*.006*(.5+a.w))*4.6, (a.z-.5)*7.-1.); p.x+=.3*sin(uT*.21+a.w*30.); p.z+=.25*cos(uT*.17+a.x*30.);
      vec4 q=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; float near=exp(-.12*dot(p-vec3(-3.,3.,-1.7),p-vec3(-3.,3.,-1.7)))+.5*exp(-.15*dot(p-vec3(3.4,3.,-2.3),p-vec3(3.4,3.,-2.3))); vA=uL*near*(.4+.6*sin(uT*.8+a.w*40.)); gl_PointSize=uP*(14.+30.*a.w*a.w)/-q.z*2.; }`,
    fragmentShader: 'varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vec3(1.,.66,.34)*max(vA,0.)*(1.-smoothstep(.5,1.,d))*.38,1.); }' });
  const p = new THREE.Points(g, m); p.frustumCulled = false; return p;
}
