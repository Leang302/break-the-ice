import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { World, Thing } from './world';
import { enchant } from './magic';

const flameVS = `varying vec2 vP; uniform float uH,uLit; uniform vec2 uWind; void main(){ vP=vec2(position.x*2., position.y);
  vec3 o=(modelMatrix*vec4(0.,0.,0.,1.)).xyz; vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0])); float h=uH*(.35+.65*uLit); vec3 w=o+r*position.x*h*.8+vec3(0.,(position.y-.09)*h,0.); w.xz+=uWind*position.y*position.y*h; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
const flameFS = `varying vec2 vP; uniform float uT,uS,uI,uLit;
  float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  void main(){ if(uLit<.03) discard; float y=vP.y; float t=uT+uS*17.;
    float sway=(n(vec2(t*.8,uS))-.5)*.5+(n(vec2(t*2.7-y*1.4,uS+3.))-.5)*.28; float x=vP.x-sway*y*y*1.1;
    float len=.80+.16*(n(vec2(t*1.9,9.+uS))-.5)+.05*(n(vec2(t*7.,2.+uS))-.5); float v=(y-.07)/len;
    float w=.40*pow(clamp(v,0.,1.),.42)*pow(clamp(1.-v,0.,1.),.82)*1.45; float d=abs(x)/max(w,1e-3); float a=(1.-smoothstep(.55,1.02,d))*step(0.,v)*step(v,1.);
    float core=1.-smoothstep(.0,.85,d); vec3 c=mix(vec3(1.,.36,.06),vec3(1.,.74,.32),core); c=mix(c,vec3(1.,.90,.66),core*smoothstep(.12,.45,v)*(1.-smoothstep(.62,1.,v)));
    float b=smoothstep(.02,.34,v); c*=mix(.22,1.,b); c+=vec3(.05,.14,.55)*(1.-smoothstep(0.,.24,v))*(1.-core*.6);
    float wick=(1.-smoothstep(.02,.05,abs(x)))*(1.-smoothstep(.10,.17,v)); c*=1.-.9*wick;
    float al=a*mix(.45,1.,smoothstep(.0,.3,v)); al=max(al,wick*step(0.,v)); if(al<.03) discard; gl_FragColor=vec4(c*uI*5.2,al); }`;

export interface Candle { t: Thing; tip: THREE.Vector3; light: THREE.PointLight; power: number; seed: number; flames: THREE.ShaderMaterial[]; lit: { value: number }; top: { value: THREE.Vector3 }; count: number }
export class Candles {
  list: Candle[] = []; flick = 1; wind = new THREE.Vector2(); private n = 0;
  constructor(gltf: GLTF, private world: World, shadow: number) {
    const src: Record<string, THREE.Object3D> = {}; gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => { if (/^brass_candleholder_0\d$/.test(o.name)) src[o.name.slice(-1)] = o; });
    this.make(src['2'], 0, -3.05, -1.75, 8.6, 0.45, 62, shadow, 7); this.make(src['1'], -0.4, 3.45, -2.3, 8.4, -0.4, 34, 0, 3); this.make(src['1'], -0.4, 4.7, -3.7, 9.6, 0.9, 16, 0, 3.4);
  }
  private make(src: THREE.Object3D, ox: number, x: number, z: number, s: number, ry: number, power: number, shadow: number, mass: number) {
    const n = src.clone(true), root = new THREE.Group(), body = new THREE.Group(); n.position.x -= ox; body.add(n); body.scale.setScalar(s); root.add(body); root.updateMatrixWorld(true);
    const tips: THREE.Vector3[] = [], kill: THREE.Object3D[] = [], lit = { value: 1 }, top = { value: new THREE.Vector3() }, id = this.n;
    n.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; const mat = m.material as THREE.MeshStandardMaterial;
      if (/flame/.test(mat.name)) {
        const p = m.geometry.attributes.position, v = new THREE.Vector3(), cl: THREE.Box3[] = [];
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); let c = cl.find((q) => { const e = q.getCenter(new THREE.Vector3()); return Math.hypot(e.x - v.x, e.z - v.z) < 0.028 * s; }); if (!c) cl.push((c = new THREE.Box3())); c.expandByPoint(v); }
        cl.forEach((c) => tips.push(new THREE.Vector3((c.min.x + c.max.x) / 2, c.min.y, (c.min.z + c.max.z) / 2))); kill.push(m);
      } else {
        m.castShadow = m.receiveShadow = true; const q = mat.clone(); m.material = q; q.envMapIntensity = 1.7; const hasWax = /candles/.test(mat.name) || !/_02$/.test(mat.name);
        q.onBeforeCompile = (sh) => {                                // wax glows from inside near the flame; brass gets a hand-polished sheen
          sh.uniforms.uTop = top; sh.uniforms.uLitW = lit; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(position,1.)).xyz;');
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform vec3 uTop; uniform float uLitW;')
            .replace('#include <emissivemap_fragment>', `float isWax=(1.-smoothstep(.2,.6,metalnessFactor))*${hasWax ? '1.' : '0.'}; totalEmissiveRadiance+=isWax*uLitW*vec3(1.,.50,.19)*(1.35*exp(-max(abs(uTop.y-vWp.y)-.05,0.)*3.6)+.06); roughnessFactor=mix(roughnessFactor*.72,roughnessFactor,isWax); diffuseColor.rgb*=mix(1.35,1.,isWax);\n#include <emissivemap_fragment>`);
        };
        enchant(q, 'candle' + id + (hasWax ? 'w' : 'b'));
      }
    });
    kill.forEach((m) => m.removeFromParent()); const flames: THREE.ShaderMaterial[] = [], geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const c = tips.reduce((a, t) => a.add(t), new THREE.Vector3()).divideScalar(tips.length);
    const t = this.world.add({ name: tips.length > 1 ? 'candelabra' : 'candlestick', obj: root, mat: 'metal', mass, shape: { boxes: this.boxes(tips, s) }, p: new THREE.Vector3(x, 0.005, z), q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), tags: ['candle'], damp: 1.2 });
    tips.forEach((tp, i) => { const m = new THREE.ShaderMaterial({ vertexShader: flameVS, fragmentShader: flameFS, transparent: true, depthWrite: true, uniforms: { uT: { value: 0 }, uS: { value: id * 2.37 + i }, uI: { value: 1 }, uH: { value: 0.056 * s }, uLit: lit, uWind: { value: this.wind } } }); const f = new THREE.Mesh(geo, m); f.position.copy(tp); f.frustumCulled = false; f.renderOrder = 3; root.add(f); flames.push(m); });
    const l = new THREE.PointLight(0xff9440, power, 0, 2); l.position.set(c.x, c.y + 0.25, c.z); if (shadow) { l.castShadow = true; l.shadow.mapSize.set(shadow, shadow); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.025; l.shadow.radius = 7; l.shadow.camera.near = 0.4; l.shadow.camera.far = 26; } root.add(l);
    t.lit = 1; this.list.push({ t, tip: c, light: l, power, seed: id * 5.1 + 1, flames, lit, top, count: tips.length }); this.n++;
  }
  private boxes(tips: THREE.Vector3[], s: number): [THREE.Vector3, THREE.Vector3][] { const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), h = Math.max(...tips.map((t) => t.y)), b: [THREE.Vector3, THREE.Vector3][] = [[V(-0.048 * s, 0, -0.048 * s), V(0.048 * s, 0.05 * s, 0.048 * s)], [V(-0.018 * s, 0.05 * s, -0.018 * s), V(0.018 * s, h * 0.7, 0.018 * s)]]; for (const t of tips) b.push([V(t.x - 0.02 * s, t.y - 0.14 * s, t.z - 0.02 * s), V(t.x + 0.02 * s, t.y, t.z + 0.02 * s)]); return b; }
  /** Upright frames bring the candles in behind the ice. */
  layout(portrait: boolean) { [[-1.3, -2.65], [1.5, -2.8], [1.6, -4.1]].forEach(([x, z], i) => { const h = this.list[i].t.home; if (portrait) h.p.set(x, 0.005, z); else h.p.set([-3.05, 3.45, 4.7][i], 0.005, [-1.75, -2.3, -3.7][i]); }); }
  allOut() { return this.list.every((c) => c.t.lit < 0.1); }
  update(t: number, gust: number) {
    const n = (x: number) => Math.sin(x) * 0.5 + Math.sin(x * 2.13 + 1.1) * 0.3 + Math.sin(x * 4.71 + 2.3) * 0.2; let s = 0, w = 0;
    for (const c of this.list) { const up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.t.obj.quaternion).y; if (up < 0.35 && this.world.gravity.y < -5) c.t.lit = Math.max(0, c.t.lit - 0.03); const L = c.t.on ? c.t.lit : 0; c.lit.value = L;
      const f = 1 + 0.055 * n(t * 3.1 + c.seed) + 0.035 * n(t * 9.7 + c.seed * 2) - gust * 0.35 * (0.6 + 0.4 * n(t * 31 + c.seed)); c.light.intensity = c.power * f * L; c.light.position.set(c.tip.x + 0.035 * n(t * 2.3 + c.seed), c.tip.y + 0.25 + 0.03 * n(t * 3.7 + c.seed), c.tip.z + 0.03 * n(t * 1.9 + c.seed)); s += f * L * c.power; w += c.power; c.top.value.copy(c.tip).applyQuaternion(c.t.obj.quaternion).add(c.t.obj.position); for (const m of c.flames) { m.uniforms.uT.value = t; m.uniforms.uI.value = 1 - gust * 0.3; } }
    this.flick = s / w;
  }
}
