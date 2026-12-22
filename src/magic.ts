import * as THREE from 'three';
import { clamp } from './util';

/** Weather lying on the table: R water, G snow, B frost. Shared by every enchanted surface. */
export class Surface {
  static NX = 112; static NZ = 80; static X = 8.5; static Z0 = -6.5; static Z1 = 5;
  d = new Uint8Array(Surface.NX * Surface.NZ * 4); private f = new Float32Array(Surface.NX * Surface.NZ * 3); tex: THREE.DataTexture; dirty = true;
  constructor() { this.tex = new THREE.DataTexture(this.d, Surface.NX, Surface.NZ); this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.needsUpdate = true; }
  private cell(x: number, z: number) { return [((x + Surface.X) / (2 * Surface.X)) * Surface.NX - 0.5, ((z - Surface.Z0) / (Surface.Z1 - Surface.Z0)) * Surface.NZ - 0.5]; }
  add(x: number, z: number, R: number, ch: 0 | 1 | 2, a: number, max = 1) {
    const [cx, cz] = this.cell(x, z), rx = (R / (2 * Surface.X)) * Surface.NX, rz = (R / (Surface.Z1 - Surface.Z0)) * Surface.NZ;
    for (let j = Math.max(0, Math.floor(cz - rz)); j <= Math.min(Surface.NZ - 1, Math.ceil(cz + rz)); j++) for (let i = Math.max(0, Math.floor(cx - rx)); i <= Math.min(Surface.NX - 1, Math.ceil(cx + rx)); i++) {
      const k = 1 - Math.hypot((i - cx) / rx, (j - cz) / rz); if (k <= 0) continue; const o = (j * Surface.NX + i) * 3 + ch, v = this.f[o]; if (a < 0 || v < max) this.f[o] = clamp(v + a * Math.min(1, k * 1.8), 0, a > 0 ? max : 1);
    } this.dirty = true;
  }
  at(x: number, z: number, ch: number) { const [a, b] = this.cell(x, z), i = Math.round(a), j = Math.round(b); return i < 0 || j < 0 || i >= Surface.NX || j >= Surface.NZ ? 0 : this.f[(j * Surface.NX + i) * 3 + ch]; }
  age(dt: number) { const f = this.f; for (let i = 0; i < f.length; i += 3) { if (f[i + 1] > 0) { const m = Math.min(f[i + 1], dt * 0.006); f[i + 1] -= m; f[i] = Math.min(0.62, f[i] + m * 0.5); } if (f[i + 2] > 0) f[i + 2] = Math.max(0, f[i + 2] - dt * 0.012); if (f[i] > 0) f[i] = Math.max(0, f[i] - dt * 0.0035); } this.dirty = true; }
  save() { return this.f.slice(); } load(s: Float32Array) { this.f.set(s); this.dirty = true; } clear() { this.f.fill(0); this.dirty = true; }
  flush() { if (!this.dirty) return; this.dirty = false; for (let i = 0, j = 0; i < this.f.length; i += 3, j += 4) { this.d[j] = this.f[i] * 255; this.d[j + 1] = this.f[i + 1] * 255; this.d[j + 2] = this.f[i + 2] * 255; } this.tex.needsUpdate = true; }
}
export const G: Record<string, { value: any }> = { uSurf: { value: null }, uSurfN: { value: null }, uWarp: { value: 0 } };
export const SURF_GLSL = `uniform sampler2D uSurf; uniform highp sampler3D uSurfN; vec4 surfAt(vec3 w){ vec2 u=vec2((w.x+${Surface.X.toFixed(1)})/${(2 * Surface.X).toFixed(1)},(w.z-(${Surface.Z0.toFixed(1)}))/${(Surface.Z1 - Surface.Z0).toFixed(1)}); return all(greaterThan(u,vec2(0.)))&&all(lessThan(u,vec2(1.)))?texture2D(uSurf,u):vec4(0.); }`;
export type Gild = { value: THREE.Vector4 };

/** Lets any PBR material collect snow and be turned to gold from a touch point outward. */
export function enchant<T extends THREE.MeshStandardMaterial>(m: T, key: string, gild: Gild = { value: new THREE.Vector4(0, 0, 0, 0) }): T {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r); s.uniforms.uSurf = G.uSurf; s.uniforms.uSurfN = G.uSurfN; s.uniforms.uGild = gild;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEW;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 ew=vec4(position,1.);
      #ifdef USE_INSTANCING
        ew=instanceMatrix*ew;
      #endif
      vEW=(modelMatrix*ew).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vEW; uniform vec4 uGild; ${SURF_GLSL}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec4 en=texture(uSurfN,vEW*.55); 
        if(uGild.w>0.){ float gd=uGild.w-distance(vEW,uGild.xyz)-(en.r-.4)*.7; float gk=smoothstep(0.,.10,gd); float lm=dot(diffuseColor.rgb,vec3(.33));
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.69,.27)*(.72+.45*smoothstep(0.,.3,lm)),gk); metalnessFactor=mix(metalnessFactor,1.,gk); roughnessFactor=mix(roughnessFactor,.13+.3*roughnessFactor,gk);
          totalEmissiveRadiance=mix(totalEmissiveRadiance,vec3(0.),gk)+vec3(1.,.55,.13)*3.2*exp(-abs(gd)*22.)*step(-.3,gd); }
        vec3 wn=inverseTransformDirection(normal,viewMatrix); float sn=surfAt(vEW).g; float sk=smoothstep(.30,.62,sn*1.25*smoothstep(.1,.75,wn.y)+(en.b-.5)*.35);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.86,.93),sk); metalnessFactor*=1.-sk; roughnessFactor=mix(roughnessFactor,.82,sk); totalEmissiveRadiance*=1.-sk*.8; }`);
  };
  m.customProgramCacheKey = () => 'en-' + key; m.userData.gild = gild; return m;
}
