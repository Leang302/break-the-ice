import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { Gild } from './magic';
import { clamp } from './util';

export type Mat = 'ice' | 'glass' | 'metal' | 'wood' | 'paper' | 'stone' | 'soft' | 'gold';
export type Shape = 'hull' | 'box' | 'ball' | 'cyl' | { hull: Float32Array } | { boxes: [THREE.Vector3, THREE.Vector3][] };
/** One physical object. Every ability works on this shared state, which is also what time records. */
export interface Thing {
  i: number; name: string; obj: THREE.Object3D; body: RAPIER.RigidBody; mat: Mat; mass: number; on: boolean; scale: number; gold: number; goldO: THREE.Vector3; lit: number; fill: number;
  home: { p: THREE.Vector3; q: THREE.Quaternion }; r: number; tags: Set<string>; pieces: Thing[]; gild: Gild[]; pv: number; base: THREE.Vector3; loose: boolean; center: THREE.Vector3; thresh: number;
}
export interface Spec { name: string; obj: THREE.Object3D; mat: Mat; mass: number; shape?: Shape; p?: THREE.Vector3; q?: THREE.Quaternion; tags?: string[]; on?: boolean; loose?: boolean; ghost?: boolean; damp?: number; thresh?: number }
const FL = 18;                                                    // floats recorded per thing
const v = new THREE.Vector3(), q0 = new THREE.Quaternion();

export class World {
  R = new RAPIER.World({ x: 0, y: -22, z: 0 }); things: Thing[] = []; root = new THREE.Group(); gravity = new THREE.Vector3(0, -22, 0); time = 0; bounce = 0;
  private byCol = new Map<number, Thing>(); private evq = new RAPIER.EventQueue(true); blockCol!: RAPIER.Collider; private walls: RAPIER.Collider[] = [];
  forces: ((dt: number) => void)[] = []; env: { get: () => number; set: (v: number) => void }[] = []; onImpact: (a: Thing, b: Thing | null, speed: number, p: THREE.Vector3) => void = () => {}; onBreak: (t: Thing, p: THREE.Vector3) => void = () => {};
  constructor() { this.R.createCollider(RAPIER.ColliderDesc.cuboid(8.4, 0.5, 6.8).setTranslation(0, -0.5, -1.8).setFriction(0.62).setRestitution(0.1)); }
  add(s: Spec): Thing {
    const p = s.p ?? s.obj.position.clone(), q = s.q ?? s.obj.quaternion.clone(); s.obj.position.set(0, 0, 0); s.obj.quaternion.identity(); s.obj.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(s.obj), sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    const body = this.R.createRigidBody((s.ghost ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.dynamic()).setTranslation(p.x, p.y, p.z).setRotation(q).setLinearDamping(0.12).setAngularDamping(s.damp ?? 0.6));
    const t: Thing = { i: this.things.length, name: s.name, obj: s.obj, body, mat: s.mat, mass: s.mass, on: true, scale: 1, gold: 0, goldO: new THREE.Vector3(), lit: 0, fill: 0, home: { p: p.clone(), q: q.clone() }, r: Math.max(sz.x, sz.y, sz.z) / 2, tags: new Set(s.tags), pieces: [], gild: [], pv: 0, base: s.obj.scale.clone(), loose: s.loose ?? true, center: c, thresh: s.thresh ?? 6.5 };
    const D: RAPIER.ColliderDesc[] = [], sh = s.shape ?? 'hull';
    if (sh === 'ball') D.push(RAPIER.ColliderDesc.ball(Math.min(sz.x, sz.y, sz.z) / 2).setTranslation(c.x, c.y, c.z));
    else if (sh === 'cyl') D.push(RAPIER.ColliderDesc.cylinder(sz.y / 2, Math.max(sz.x, sz.z) / 2).setTranslation(c.x, c.y, c.z));
    else if (sh === 'box') D.push(RAPIER.ColliderDesc.cuboid(sz.x / 2, Math.max(sz.y / 2, 0.012), sz.z / 2).setTranslation(c.x, c.y, c.z));
    else if (typeof sh === 'object' && 'boxes' in sh) for (const [a, b] of sh.boxes) { const m = a.clone().add(b).multiplyScalar(0.5); D.push(RAPIER.ColliderDesc.cuboid((b.x - a.x) / 2, (b.y - a.y) / 2, (b.z - a.z) / 2).setTranslation(m.x, m.y, m.z)); }
    else { const pts = typeof sh === 'object' ? (sh as { hull: Float32Array }).hull : hullPoints(s.obj); D.push(RAPIER.ColliderDesc.convexHull(pts) ?? RAPIER.ColliderDesc.ball(t.r)); }
    for (const d of D) { const col = this.R.createCollider(d.setMass(s.mass / D.length).setFriction(s.mat === 'ice' ? 0.16 : s.mat === 'glass' ? 0.4 : 0.6).setRestitution(s.mat === 'ice' ? 0.2 : s.mat === 'metal' ? 0.16 : 0.1).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS).setCollisionGroups(s.ghost ? 0x00080000 : 0x0001ffff).setSensor(!!s.ghost), body); this.byCol.set(col.handle, t); }
    s.obj.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; const g = m?.userData?.gild as Gild | undefined; if (g && !t.gild.includes(g)) t.gild.push(g); });
    this.things.push(t); this.root.add(s.obj); if (s.on === false) this.set(t, false); this.sync(t); return t;
  }
  remove(list: Thing[]) { const kill = new Set(list); for (const t of list) { for (let i = 0; i < t.body.numColliders(); i++) this.byCol.delete(t.body.collider(i).handle); this.R.removeRigidBody(t.body); t.obj.removeFromParent(); } this.things = this.things.filter((t) => !kill.has(t)); this.things.forEach((t, i) => (t.i = i)); }
  set(t: Thing, on: boolean) { if (t.on !== on) { t.on = on; t.body.setEnabled(on); } t.obj.visible = on; }
  sync(t: Thing) { const p = t.body.translation(), q = t.body.rotation(); t.obj.position.set(p.x, p.y, p.z); t.obj.quaternion.set(q.x, q.y, q.z, q.w); this.dress(t); }
  dress(t: Thing) { t.obj.scale.copy(t.base).multiplyScalar(Math.max(t.scale, 1e-3)); if (t.gild.length) { v.copy(t.goldO).applyQuaternion(t.obj.quaternion).add(t.obj.position); for (const g of t.gild) g.value.set(v.x, v.y, v.z, t.gold); } }
  pos(t: Thing, out = new THREE.Vector3()) { return out.copy(t.center).multiplyScalar(t.scale).applyQuaternion(t.obj.quaternion).add(t.obj.position); }
  push(t: Thing, x: number, y: number, z: number) { const l = t.body.linvel(); t.body.setLinvel({ x: l.x + x, y: l.y + y, z: l.z + z }, true); }
  put(t: Thing, p: THREE.Vector3, q?: THREE.Quaternion) { t.body.setTranslation(p, true); if (q) t.body.setRotation(q, true); t.obj.position.copy(p); if (q) t.obj.quaternion.copy(q); }
  fixed(d: RAPIER.ColliderDesc) { const c = this.R.createCollider(d); this.walls.push(c); return c; }
  step(dt: number) {
    if (dt <= 0) return; this.time += dt; this.R.gravity = { x: this.gravity.x, y: this.gravity.y, z: this.gravity.z };
    const n = Math.min(4, Math.max(1, Math.ceil(dt / (1 / 75)))), h = dt / n;
    for (let k = 0; k < n; k++) {
      this.R.timestep = h; for (const f of this.forces) f(h);
      for (const t of this.things) if (t.on) { const l = t.body.linvel(), s = Math.hypot(l.x, l.y, l.z); t.pv = s; if (s > 24) { const c = 24 / s; t.body.setLinvel({ x: l.x * c, y: l.y * c, z: l.z * c }, true); } }
      this.R.step(this.evq); this.evq.drainCollisionEvents((a, b, st) => { if (!st) return; const A = this.byCol.get(a), B = this.byCol.get(b); if (!A && !B) return; const T = A ?? B!, U = A ? B ?? null : null; if (!T.on || (U && !U.on)) return;
        const s = Math.max(T.pv, U?.pv ?? 0); if (s > 0.7) this.onImpact(T, U, s, this.pos(T, new THREE.Vector3())); });
    }
    for (const t of this.things) if (t.on) { this.sync(t); if (t.obj.position.y < -9) this.set(t, false); }
  }
  pick(o: THREE.Vector3, d: THREE.Vector3): { t: Thing | null; p: THREE.Vector3; n: THREE.Vector3; block: boolean } | null {
    const h = this.R.castRayAndGetNormal(new RAPIER.Ray(o, d), 60, true, undefined, undefined, undefined, undefined, (c) => { const t = this.byCol.get(c.handle); return !(t && !t.on); }); if (!h) return null;
    return { t: this.byCol.get(h.collider.handle) ?? null, p: o.clone().addScaledVector(d, h.timeOfImpact), n: new THREE.Vector3(h.normal.x, h.normal.y, h.normal.z), block: h.collider.handle === this.blockCol?.handle };
  }
  break(t: Thing, at: THREE.Vector3, power = 1) {
    if (!t.pieces.length || !t.on) return; const l = t.body.linvel(); this.set(t, false);
    for (const s of t.pieces) { s.gold = t.gold; s.goldO.copy(t.goldO); this.set(s, true); s.scale = 1; this.put(s, t.obj.position, t.obj.quaternion); const c = this.pos(s), d = c.clone().sub(at).normalize(); s.body.setLinvel({ x: l.x * 0.4 + d.x * 2.6 * power, y: Math.abs(d.y) * 2.2 * power + 0.4, z: l.z * 0.4 + d.z * 2.6 * power }, true); s.body.setAngvel({ x: d.z * 7, y: d.x * 5, z: -d.x * 7 }, true); this.dress(s); }
    this.onBreak(t, at);
  }
  home(t: Thing) { t.scale = 1; t.gold = 0; t.fill = 0; this.set(t, true); t.body.setLinvel({ x: 0, y: 0, z: 0 }, true); t.body.setAngvel({ x: 0, y: 0, z: 0 }, true); this.put(t, t.home.p, t.home.q); this.dress(t); }

  // ---- state vectors for the time machine
  get stride() { return this.env.length + this.things.length * FL; }
  write(o: Float32Array, k: number) {
    for (const e of this.env) o[k++] = e.get();
    for (const t of this.things) { const p = t.obj.position, q = t.obj.quaternion, l = t.body.linvel(), a = t.body.angvel(); o[k] = p.x; o[k + 1] = p.y; o[k + 2] = p.z; o[k + 3] = q.x; o[k + 4] = q.y; o[k + 5] = q.z; o[k + 6] = q.w; o[k + 7] = l.x; o[k + 8] = l.y; o[k + 9] = l.z; o[k + 10] = a.x; o[k + 11] = a.y; o[k + 12] = a.z; o[k + 13] = t.on ? 1 : 0; o[k + 14] = t.scale; o[k + 15] = t.gold; o[k + 16] = t.lit; o[k + 17] = t.fill; k += FL; }
  }
  /** Shows the state between two recorded frames. Bodies follow only when `commit` is set. */
  read(o: Float32Array, a: number, b: number, f: number, skip: Set<Thing>, commit: boolean) {
    for (const e of this.env) { const x = o[a++], y = o[b++]; e.set(x + (y - x) * f); }
    for (const t of this.things) {
      if (!skip.has(t)) { const on = (f < 0.5 ? o[a + 13] : o[b + 13]) > 0.5, same = o[a + 13] === o[b + 13], g = same ? f : on === o[b + 13] > 0.5 ? 1 : 0; const L = (i: number) => o[a + i] + (o[b + i] - o[a + i]) * g;
        t.obj.visible = on; t.obj.position.set(L(0), L(1), L(2)); q0.set(o[b + 3], o[b + 4], o[b + 5], o[b + 6]); t.obj.quaternion.set(o[a + 3], o[a + 4], o[a + 5], o[a + 6]).slerp(q0, g); t.scale = L(14); t.gold = L(15); t.lit = L(16); t.fill = L(17); this.dress(t);
        if (commit) { this.set(t, on); t.body.setTranslation(t.obj.position, true); t.body.setRotation(t.obj.quaternion, true); t.body.setLinvel({ x: L(7), y: L(8), z: L(9) }, true); t.body.setAngvel({ x: L(10), y: L(11), z: L(12) }, true); } }
      a += FL; b += FL;
    }
  }
}
function hullPoints(o: THREE.Object3D) { const out: number[] = [], w = new THREE.Vector3(); let n = 0; o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && m.geometry.attributes.position) n += m.geometry.attributes.position.count; }); const st = Math.max(1, Math.floor(n / 500));
  o.traverse((c) => { const m = c as THREE.Mesh; if (!m.isMesh || m.userData.noHull) return; const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i += st) { w.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); out.push(w.x, w.y, w.z); } }); return new Float32Array(out); }

/** Rolling record of the last 24 seconds: 30 snapshots a second, interpolated on playback. */
export class Timeline {
  static HZ = 30; private cap = 24 * Timeline.HZ; private buf = new Float32Array(0); private grid = new Map<number, Float32Array>(); private stride = 0; start = 0; end = 0; head = 0; private acc = 0; scrubbing = false;
  constructor(private w: World, private surf: { save(): Float32Array; load(s: Float32Array): void }) {}
  clear() { this.stride = this.w.stride; if (this.buf.length !== this.cap * this.stride) this.buf = new Float32Array(this.cap * this.stride); this.grid.clear(); this.start = this.end = this.head = 0; this.acc = 0; this.scrubbing = false; }
  get seconds() { return (this.head - this.start) / Timeline.HZ; } get length() { return (this.end - this.start) / Timeline.HZ; }
  record(dt: number) { this.acc += dt; if (this.acc < 1 / Timeline.HZ) return; this.acc %= 1 / Timeline.HZ; if (this.stride !== this.w.stride) this.clear(); this.w.write(this.buf, (this.end % this.cap) * this.stride); if (this.end % 10 === 0) this.grid.set(this.end, this.surf.save()); this.end++; if (this.end - this.start > this.cap) { this.start = this.end - this.cap; for (const k of this.grid.keys()) if (k < this.start - 10) this.grid.delete(k); } this.head = this.end - 1; }
  seek(h: number, skip: Set<Thing>, commit = false) { if (this.end - this.start < 2) return; this.scrubbing = true; this.head = clamp(h, this.start, this.end - 1); const a = Math.floor(this.head), b = Math.min(this.end - 1, a + 1), g = Math.round(this.head / 10) * 10; this.w.read(this.buf, (a % this.cap) * this.stride, (b % this.cap) * this.stride, this.head - a, skip, commit); const s = this.grid.get(g) ?? this.grid.get(g - 10); if (s) this.surf.load(s); }
  /** Physics continues from the chosen moment; the old future is discarded. */
  commit(skip: Set<Thing>) { if (!this.scrubbing) return; this.seek(this.head, skip, true); this.end = Math.floor(this.head) + 1; for (const k of this.grid.keys()) if (k >= this.end) this.grid.delete(k); this.scrubbing = false; this.acc = 0; }
}
