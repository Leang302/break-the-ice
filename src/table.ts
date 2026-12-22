import * as THREE from 'three';
import { canvas, cord, flower, leaf, scroll, read } from './ornament';
import { clamp, heightToTexture, rng, smooth } from './util';
import { HALF } from './ice';
import { enchant, G, type Gild } from './magic';

export const BLOCK_YAW = -0.2;
export type Tex = (name: string, srgb?: boolean) => THREE.Texture;

/** Melt-water height field around the block (world xz in [-4,4]). */
function meltwater(N: number) {
  const h = new Float32Array(N * N), wet = new Float32Array(N * N), r = rng(21), S = 8 / N;
  const cs = Math.cos(BLOCK_YAW), sn = Math.sin(BLOCK_YAW);
  const beads = Array.from({ length: 520 }, () => { const a = r() * 6.28, d = 0.2 + r() ** 1.7 * 1.7; const ex = Math.cos(a) * (HALF.x + d), ez = Math.sin(a) * (HALF.z + d); const x = ex * cs + ez * sn, z = -ex * sn + ez * cs; return [x, z, 0.012 + 0.055 * r() ** 2.4, 0.8 + 0.5 * r()]; });
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * S - 4, z = (j + 0.5) * S - 4, lx = x * cs - z * sn, lz = x * sn + z * cs;
    const dx = Math.max(Math.abs(lx) - HALF.x, 0), dz = Math.max(Math.abs(lz) - HALF.z, 0), d = Math.hypot(dx, dz);
    const w = 0.14 * Math.sin(x * 2.1 + 1.3) + 0.12 * Math.sin(z * 2.9 + x) + 0.07 * Math.sin(x * 6.3 - z * 4.1) + 0.035 * Math.sin(x * 13 + z * 11) + 0.22 * smooth(0, 1.4, z) * Math.sin(x * 1.4 - 0.5);
    const e = 0.27 + w - d; h[j * N + i] = 0.62 * smooth(0, 0.075, e); wet[j * N + i] = smooth(-0.22, 0.03, e) * 0.75;
  }
  for (const [bx, bz, R, sq] of beads) {
    const i0 = Math.floor((bx - R * 1.6 + 4) / S), i1 = Math.ceil((bx + R * 1.6 + 4) / S), j0 = Math.floor((bz - R * 1.6 + 4) / S), j1 = Math.ceil((bz + R * 1.6 + 4) / S);
    for (let j = Math.max(0, j0); j <= Math.min(N - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(N - 1, i1); i++) { const d = Math.hypot((i + 0.5) * S - 4 - bx, ((j + 0.5) * S - 4 - bz) * sq) / R; if (d < 1) h[j * N + i] = Math.max(h[j * N + i], Math.sqrt(1 - d * d) * clamp(R * 13, 0.25, 0.9)); }
  }
  return heightToTexture(h, N, N, 5.5, wet);
}

export function table(tex: Tex, noise: THREE.Data3DTexture, N: number) {
  const geo = new THREE.PlaneGeometry(44, 26, 1, 1).rotateX(-Math.PI / 2); geo.translate(0, 0, -3);
  const rep = (t: THREE.Texture) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; return t; };
  const map = rep(tex('wood_planks_diff', true)), nor = rep(tex('wood_planks_nor')), arm = rep(tex('wood_planks_arm')), worn = rep(tex('wood_table_worn_arm'));
  const m = new THREE.MeshPhysicalMaterial({ map, normalMap: nor, roughnessMap: arm, aoMap: arm, roughness: 1, metalness: 0, envMapIntensity: 0.62, normalScale: new THREE.Vector2(1.9, 1.9) });
  const U = { uWater: { value: meltwater(N) }, uWorn: { value: worn }, uNoise3: { value: noise }, uYaw: { value: new THREE.Vector2(Math.cos(BLOCK_YAW), Math.sin(BLOCK_YAW)) }, uHalfB: { value: HALF }, uBlock: { value: 1 }, uTime: { value: 0 }, uFlick: { value: 1 }, uMelt: { value: 1 }, uSigil: { value: 0 }, uSigils: { value: sigils() }, uRain: { value: new THREE.Vector4(0, 0, 1, 0) }, uSurf: G.uSurf, uGildT: { value: new THREE.Vector4() } as Gild };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <uv_vertex>', `
      vW=(modelMatrix*vec4(position,1.)).xyz; vec2 tuv=vec2(vW.x,-vW.z)/7.2+vec2(.13,.31);
      vMapUv=tuv; vNormalMapUv=tuv; vRoughnessMapUv=tuv; vAoMapUv=tuv;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vW; uniform float uMelt,uSigil; uniform sampler2D uSigils; uniform vec4 uRain,uGildT;
      float hW(vec3 w){ float s=surfAt(w).r; vec4 n=texture(uSurfN,vec3(w.xz*.31,.7)); vec4 m=texture(uSurfN,vec3(w.xz*1.7,.2)); return smoothstep(.40,.60,s+.34*(n.r-.45)+.10*(m.b-.5))*.6+smoothstep(.55,.8,m.g)*smoothstep(.06,.25,s)*.5; }
      float h2(vec2 p){ return fract(sin(dot(p,vec2(41.7,289.3)))*43758.5); }
      uniform sampler2D uWater,uWorn; uniform highp sampler3D uNoise3; uniform vec2 uYaw; uniform vec3 uHalfB; uniform float uBlock,uTime,uFlick;
      float boxOcc(vec2 q, vec2 h, float s){ vec2 d=max(abs(q)-h,0.); return exp(-length(d)/s); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 wuv=vW.xz/8.+.5; vec4 wt=vec4(.5,.5,0.,0.); if(all(greaterThan(wuv,vec2(0.)))&&all(lessThan(wuv,vec2(1.)))) wt=texture2D(uWater,wuv);
        vec4 sf=surfAt(vW); float hw=hW(vW); wt.b*=smoothstep(0.,.3,uMelt-(1.-wt.b)*.4+.25*uMelt); float film=max(smoothstep(.02,.2,wt.b),smoothstep(.04,.3,hw)), damp=max(max(wt.a*uMelt,film),min(1.,sf.r*1.6));
        vec3 wd=diffuseColor.rgb; float lum=dot(wd,vec3(.3,.6,.1));
        // dark walnut stain that keeps the scanned grain contrast
        wd=pow(wd*1.32,vec3(2.0,2.02,2.08))*vec3(.90,.94,.60); wd*=mix(.62,1.2,texture(uNoise3,vec3(vW.xz*.06,.4)).r*1.0);
        diffuseColor.rgb=wd*mix(1.,.5,damp); { float fz=smoothstep(.12,.55,sf.b*1.2+(texture(uNoise3,vec3(vW.xz*1.3,.5)).r-.5)*.9*step(.01,sf.b)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.45,.52)*(.7+.6*texture(uNoise3,vec3(vW.xz*3.7,.1)).b),fz*.75); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec3 wr=texture2D(uWorn,vW.xz/5.1).rgb; roughnessFactor=clamp(roughnessFactor*.72+(wr.g-.5)*.8+.06,.26,1.); roughnessFactor=mix(mix(roughnessFactor,roughnessFactor*.6,damp),.025,film);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 sl=(wt.rg*2.-1.)*step(hw,wt.b); float e=.02; if(hw>wt.b||hw>.02) sl+=vec2(hW(vW-vec3(e,0.,0.))-hW(vW+vec3(e,0.,0.)), hW(vW-vec3(0.,0.,e))-hW(vW+vec3(0.,0.,e)))*1.5;
          if(uRain.w>.01){ float rk=smoothstep(uRain.z,uRain.z*.6,length(vW.xz-uRain.xy))*uRain.w; for(int k=0;k<2;k++){ vec2 g=vW.xz*(2.6+float(k)*1.3)+float(k)*7.; vec2 c=floor(g); float ph=h2(c), tt=fract(uTime*1.3+ph); vec2 o=g-c-.5-(vec2(h2(c+floor(uTime*1.3+ph)),h2(c+3.+floor(uTime*1.3+ph)))-.5)*.6; float l=length(o); sl+=o/max(l,.01)*sin((l-tt*.45)*60.)*exp(-abs(l-tt*.45)*26.)*(1.-tt)*rk*film*.9; } }
          vec3 wn=normalize(vec3(sl.x,1.,sl.y)); normal=normalize(mix(normal, normalize((viewMatrix*vec4(wn,0.)).xyz), film)); }`)
      .replace('#include <opaque_fragment>', `
        { vec2 q=vW.xz; q=vec2(q.x*uYaw.x-q.y*uYaw.y, q.x*uYaw.y+q.y*uYaw.x);
          float o=boxOcc(q,uHalfB.xz*.98,.16)*.62+boxOcc(q,uHalfB.xz,.55)*.24; outgoingLight*=1.-o*uBlock;
          // candlelight focused through the ice lands on the wood on the far side from the flame
          vec2 c=q-vec2(1.25,1.18); float m=exp(-dot(c*vec2(.62,1.25),c*vec2(.62,1.25))*1.5);
          vec3 u=vec3(vW.xz*.42,uTime*.006); float a=texture(uNoise3,u).a, b=texture(uNoise3,u*2.1+.4).a;
          float w=pow(1.-abs(a-.5)*2.,14.)*.8+pow(1.-abs(b-.5)*2.,18.)*.6;
          outgoingLight+=uBlock*m*(w*.55+.05)*vec3(1.,.60,.27)*uFlick*(diffuseColor.rgb*5.+.018); }
        outgoingLight=mix(outgoingLight,vec3(.030,.013,.006),smoothstep(3.,15.,-vW.z)*.88);
        { float sg=texture2D(uSigils,(vW.xz-vec2(0.,.55))/vec2(9.,5.4)+.5).r*step(abs(vW.x),4.5)*step(abs(vW.z-.55),2.7); outgoingLight+=sg*uSigil*vec3(.35,.62,1.)*(.8+.5*sin(uTime*1.7+vW.x*2.)); }
        #include <opaque_fragment>`);
  };
  enchant(m, 'table', U.uGildT);
  const mesh = new THREE.Mesh(geo, m); mesh.receiveShadow = true; mesh.name = 'table'; return { mesh, U };
}

/** The hidden celestial chart that shows itself only in the dark. */
function sigils() {
  const [cv, c] = canvas(1440, 864); c.fillStyle = '#000'; c.fillRect(0, 0, 1440, 864); c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineWidth = 2; const X = 720, Y = 470;
  for (const [r, w] of [[392, 3], [376, 1.4], [300, 1.6], [292, 1], [205, 2]]) { c.lineWidth = w; c.beginPath(); c.ellipse(X, Y, r * 1.55, r, 0, 0, 7); c.stroke(); }
  for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, l = i % 6 ? 0.965 : 0.86; c.lineWidth = i % 6 ? 1.2 : 2.4; c.beginPath(); c.moveTo(X + Math.cos(a) * 376 * 1.55, Y + Math.sin(a) * 376); c.lineTo(X + Math.cos(a) * 376 * 1.55 * l, Y + Math.sin(a) * 376 * l); c.stroke(); }
  const r = rng(12); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.26, x = X + Math.cos(a) * 338 * 1.5, y = Y + Math.sin(a) * 338; const pts = Array.from({ length: 5 }, () => [x + (r() - 0.5) * 90, y + (r() - 0.5) * 60]); c.lineWidth = 1.2; c.beginPath(); pts.forEach(([p, q], k) => (k ? c.lineTo(p, q) : c.moveTo(p, q))); c.stroke(); for (const [p, q] of pts) { c.beginPath(); c.arc(p, q, 2.5 + r() * 3, 0, 7); c.fill(); } }
  for (let i = 0; i < 9; i++) { const a = r() * 6.3, d = 210 + 80 * r(); c.beginPath(); c.arc(X + Math.cos(a) * d * 1.55, Y + Math.sin(a) * d, 5 + r() * 9, 0, 7); c.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 8; t.flipY = false; return t;
}

/** Embroidery drawn thread by thread, then turned into relief. */
function embroidery(W: number, H: number) {
  const [, c] = canvas(W, H); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); const u = W / 100, st = Math.max(1.6, W / 1100);
  const per = (inset: number, amp = 0, n = 0) => (t: number): [number, number] => { const w = W - 2 * inset, h = H - 2 * inset, P = 2 * (w + h); let d = t * P; const o = amp * Math.sin(t * n * Math.PI * 2);
    if (d < w) return [inset + d, inset + o]; d -= w; if (d < h) return [W - inset - o, inset + d]; d -= h; if (d < w) return [W - inset - d, H - inset - o]; d -= w; return [inset + o, H - inset - d]; };
  cord(c, per(u * 1.6), 900, u * 0.62); cord(c, per(u * 2.7), 900, u * 0.3); cord(c, per(u * 11.3), 900, u * 0.42);
  const vine = per(u * 7, u * 1.7, 34); cord(c, vine, 3000, u * 0.34);
  for (let i = 0; i < 68; i++) {
    const t = (i + 0.5) / 68, [x, y] = vine(t), [x2, y2] = vine(t + 0.0008), a = Math.atan2(y2 - y, x2 - x), s = i % 2 ? 1 : -1;
    if (i % 4 === 0) flower(c, x, y, u * 2.1, st);
    else { scroll(c, x, y, a + s * 0.25, u * 2.1, s, st); leaf(c, x, y, a - s * 1.0, u * 2.0, u * 0.55, st); }
  }
  for (let i = 0; i < 130; i++) { const [x, y] = per(u * 12.7)(i / 130); c.fillStyle = '#ddd'; c.beginPath(); c.arc(x, y, u * 0.24, 0, 7); c.fill(); }
  for (let y = 0; y < 5; y++) for (let x = 0; x < 9; x++) { const px = u * 20 + x * u * 7.5 + (y % 2 ? u * 3.7 : 0), py = u * 19 + (y * (H - u * 38)) / 4; if (px > W - u * 18) continue; flower(c, px, py, u * 0.95, st); }
  return heightToTexture(read(c, W, H), W, H, 1.5);
}

export async function velvet(tex: Tex, base: string, W: number, gild: Gild) {
  const NX = 260, NZ = 150, raw = new Int16Array(await (await fetch(base + 'cloth.bin')).arrayBuffer());
  const g = new THREE.PlaneGeometry(1, 1, NX - 1, NZ - 1), p = g.attributes.position as THREE.BufferAttribute;
  const place = new THREE.Matrix4().compose(new THREE.Vector3(-2.35, 0, 0.95), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.42), new THREE.Vector3(1.12, 1.0, 1.12));
  const v = new THREE.Vector3(), cs = Math.cos(BLOCK_YAW), sn = Math.sin(BLOCK_YAW);
  for (let i = 0; i < p.count; i++) {
    v.set(raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]).multiplyScalar(4 / 32767); v.y -= 0.012; v.applyMatrix4(place);
    const lx = v.x * cs - v.z * sn, lz = v.x * sn + v.z * cs, d = Math.hypot(Math.max(Math.abs(lx) - HALF.x - 0.06, 0), Math.max(Math.abs(lz) - HALF.z, 0));
    v.y = 0.012 + (v.y - 0.012) * smooth(0.0, 0.34, d); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  const rep = (t: THREE.Texture) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
  const U = { uEmb: { value: embroidery(W, Math.round(W * 0.625)) }, uVel: { value: rep(tex('velour_velvet_diff', true)) } };
  const m = new THREE.MeshPhysicalMaterial({ color: 0x3d0410, roughness: 0.88, metalness: 0, normalMap: rep(tex('velour_velvet_nor')), sheen: 1, sheenRoughness: 0.36, sheenColor: new THREE.Color(0.42, 0.035, 0.06), side: THREE.DoubleSide, envMapIntensity: 0.9 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vE;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvE=uv; vNormalMapUv=uv*vec2(5.6,3.5)*.8;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vE; uniform sampler2D uEmb,uVel;')
      .replace('#include <map_fragment>', `vec4 em=texture2D(uEmb,vE); float gd=smoothstep(.12,.34,em.b); vec3 vv=texture2D(uVel,vNormalMapUv).rgb; float vl=dot(vv,vec3(.4,.4,.2));
        diffuseColor.rgb*=mix(.55,1.6,smoothstep(.1,.7,vl)); diffuseColor.rgb=mix(diffuseColor.rgb, vec3(.66,.40,.13)*(.25+.75*em.b), gd);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.5,gd);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=gd*.9;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 sl=em.rg*2.-1.; normal=normalize(normal + (tbn[0]*sl.x + tbn[1]*sl.y)*1.25); }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.sheenColor*=1.-gd;');
  };
  enchant(m, 'velvet', gild); const mesh = new THREE.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'velvet';
  // gold piping sewn along the hem: gives the cloth a real edge thickness
  const E: THREE.Vector3[] = [], at = (i: number, j: number) => new THREE.Vector3().fromBufferAttribute(p, j * NX + i).setY(p.getY(j * NX + i) + 0.012);
  for (let i = 0; i < NX; i++) E.push(at(i, 0)); for (let j = 1; j < NZ; j++) E.push(at(NX - 1, j)); for (let i = NX - 2; i >= 0; i--) E.push(at(i, NZ - 1)); for (let j = NZ - 2; j > 0; j--) E.push(at(0, j));
  const curve = new THREE.CatmullRomCurve3(E, true), gold = new THREE.MeshStandardMaterial({ color: 0xc48a3c, metalness: 0.85, roughness: 0.38 }), group = new THREE.Group(); group.add(mesh);
  const M = 5200, P = curve.getPoints(M), strand = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), gold, M), o = new THREE.Object3D();
  for (let i = 0; i < M; i++) { o.position.copy(P[i]); o.lookAt(P[i + 1]); o.rotateY(0.72); o.scale.set(0.009, 0.017, 0.03); o.updateMatrix(); strand.setMatrixAt(i, o.matrix); }
  strand.castShadow = strand.receiveShadow = true; group.add(strand);
  // coarse copy of the folds for physics
  const st = 4, cx = Math.floor((NX - 1) / st), cz = Math.floor((NZ - 1) / st), V: number[] = [], I: number[] = [];
  for (let j = 0; j <= cz; j++) for (let i = 0; i <= cx; i++) { const k = j * st * NX + i * st; V.push(p.getX(k), p.getY(k) + 0.01, p.getZ(k)); }
  for (let j = 0; j < cz; j++) for (let i = 0; i < cx; i++) { const a = j * (cx + 1) + i; I.push(a, a + cx + 1, a + 1, a + 1, a + cx + 1, a + cx + 2); }
  return { group, V: new Float32Array(V), I: new Uint32Array(I) };
}
