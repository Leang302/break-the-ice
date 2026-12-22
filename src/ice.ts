import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, rng } from './util';

export const HALF = new THREE.Vector3(1.36, 0.86, 0.88);
const MAXC = 22;

export type IceUniforms = ReturnType<typeof makeUniforms>;
function makeUniforms(noise: THREE.Data3DTexture) {
  return {
    uNoise: { value: noise }, uHalf: { value: HALF },
    uCrackP: { value: Array.from({ length: MAXC }, () => new THREE.Vector4(0, 0, 0, 0)) },   // origin, radius
    uCrackN: { value: Array.from({ length: MAXC }, () => new THREE.Vector4(0, 1, 0, 0)) },   // normal, seed
    uCracks: { value: 0 }, uTime: { value: 0 }, uFlick: { value: 1 },
    uKey: { value: new THREE.Vector3(-0.72, 0.42, -0.5) }, uGlow: { value: new THREE.Color(0, 0, 0) },
  };
}

const HEAD = /* glsl */`
uniform mat3 normalMatrix; uniform highp sampler3D uNoise; uniform vec3 uHalf; uniform vec4 uCrackP[${MAXC}]; uniform vec4 uCrackN[${MAXC}]; uniform int uCracks; uniform float uTime, uFlick; uniform vec3 uKey, uGlow;
#ifdef SHARD
  varying vec3 vSh;
#endif
varying vec3 vL; varying vec3 vLN; varying vec3 vLV;
float hash1(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
vec3 warm(){ return vec3(1.0,.60,.27)*uFlick; }
// condensation: a bead per jittered cell, returned as (slope.xy, coverage)
vec3 beads(vec2 p, float dens){
  vec2 c=floor(p), f=fract(p); float r=hash1(c+3.7); if(r>dens) return vec3(0.);
  vec2 o=vec2(hash1(c),hash1(c+9.1))*.5+.25; float R=.08+.16*fract(r*37.); vec2 d=(f-o)*vec2(1.,.86); float l=length(d)/R; if(l>1.) return vec3(0.);
  return vec3(d/R*(.55+l*.9), smoothstep(1.,.86,l)); }
vec3 surfaceBeads(vec3 p, vec3 n, float dens){
  vec3 a=abs(n); vec2 q = a.z>a.x&&a.z>a.y ? p.xy : (a.y>a.x ? p.xz : p.zy);
  vec3 b=beads(q*9.,dens); vec3 s=beads(q*21.+4.,dens*.9); vec3 t = b.z>0.?b:s;
  vec3 g = a.z>a.x&&a.z>a.y ? vec3(t.xy,0.) : (a.y>a.x ? vec3(t.x,0.,t.y) : vec3(0.,t.y,t.x)); return g; }
`;

export function iceMaterial(U: IceUniforms, shard: boolean, quality: number) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, transmission: 1, roughness: 0.045, ior: 1.31, thickness: shard ? 0.35 : 1.0, metalness: 0,
    attenuationColor: new THREE.Color(0.72, 0.89, 0.95), attenuationDistance: shard ? 3 : 4.2, specularIntensity: 1, envMapIntensity: 1.5, dispersion: quality > 1 ? 0.35 : 0,
    flatShading: false,
  });
  m.defines = { ...(m.defines || {}), STEPS: quality > 1 ? 26 : 14, ...(shard ? { SHARD: 1 } : {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL; varying vec3 vLN; varying vec3 vLV;\n#ifdef SHARD\n attribute float aFresh,aS,aV; varying vec3 vSh;\n#endif')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef SHARD
          vSh=vec3(aFresh,aS,aV);
        #endif
        vL=position; vLN=normal; vLV=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz-position;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        vec3 LN=normalize(vLN);
        vec4 nz=texture(uNoise, vL*.55), nf=texture(uNoise, vL*2.3+.3);
        float frost=smoothstep(.50,.68,nz.r+ .10*LN.y + .12*(nf.b-.5));
        #ifdef SHARD
          frost=mix(frost*.25, .22+.6*smoothstep(.40,.60,nf.r), vSh.x*mix(.25,1.,vSh.z));
        #endif
        roughnessFactor = mix(.03, .34, frost) + .05*nf.b;
        #ifdef SHARD
          roughnessFactor+=.03;
        #endif`)
      .replace('#include <normal_fragment_maps>', `
        float e=.012; vec3 q1=vL*.8, q2=vL*3.1;
        vec3 g1=vec3(texture(uNoise,q1+vec3(e,0,0)).a-texture(uNoise,q1-vec3(e,0,0)).a, texture(uNoise,q1+vec3(0,e,0)).a-texture(uNoise,q1-vec3(0,e,0)).a, texture(uNoise,q1+vec3(0,0,e)).a-texture(uNoise,q1-vec3(0,0,e)).a);
        vec3 g2=vec3(texture(uNoise,q2+vec3(e,0,0)).r-texture(uNoise,q2-vec3(e,0,0)).r, texture(uNoise,q2+vec3(0,e,0)).r-texture(uNoise,q2-vec3(0,e,0)).r, texture(uNoise,q2+vec3(0,0,e)).r-texture(uNoise,q2-vec3(0,0,e)).r);
        vec3 bd=vec3(0.);
        #ifndef SHARD
          bd=surfaceBeads(vL,LN,.46);
        #endif
        #ifdef SHARD
          float cn=texture(uNoise,vL*5.2+vSh.z).r-texture(uNoise,vL*5.2+vSh.z+vec3(.015,.01,.02)).r;
          vec3 pN=normalize(LN - g1*2.2 - g2*(.6+1.7*vSh.x) - cn*1.6*vSh.x);
        #else
          vec3 pN=normalize(LN - g1*1.5 - g2*(.35+1.1*frost) + bd*.9);
        #endif
        normal=normalize(normalMatrix*pN)*(gl_FrontFacing?1.:-1.);
        if(dot(bd,bd)>0.) roughnessFactor=.02;`)
      .replace('#include <transmission_fragment>', `#include <transmission_fragment>
      {
        vec3 rd=refract(-normalize(vLV), normalize(mix(LN,pN,.45)), 1./1.31), ro=vL; float jit=hash1(gl_FragCoord.xy);
        #ifdef SHARD
          float tE=vSh.y*1.5*(.35+.65*abs(dot(normalize(vLV),LN)));
        #else
          vec3 inv=1./(rd+1e-5), ta=(-uHalf-ro)*inv, tb=(uHalf-ro)*inv, tm=max(ta,tb); float tE=max(min(tm.x,min(tm.y,tm.z)),0.);
          // whatever is frozen in the middle stops the ray
          { float B=dot(ro,rd), C=dot(ro,ro)-.20, D=B*B-C; if(D>0.){ float t=-B-sqrt(D); if(t>0.) tE=min(tE,t);} }
        #endif
        float dt=tE/float(STEPS), T=1.; vec3 acc=vec3(0.);
        vec3 cool=vec3(.30,.42,.52)*.55;
        for(int i=0;i<STEPS;i++){
          vec3 p=ro+rd*dt*(float(i)+jit); vec3 u=p/uHalf;
          vec4 a=texture(uNoise,p*.42+vec3(.1,.0,.3)); vec4 b=texture(uNoise,p*vec3(.95,.42,.95)+.2);
          float core=smoothstep(1.02,.2,length(u*vec3(.88,.95,.95)))*smoothstep(.35,-.5,u.z*.6-abs(u.y)*.7+.25*a.b);
          float cloud=smoothstep(.49,.74,a.r+.16*(b.r-.5))*core*1.15;
          float bub=smoothstep(.35,.75,b.g)*(.25+core)*smoothstep(.38,.62,a.a);
          #ifdef SHARD
            cloud=smoothstep(.50,.68,a.r+.22*(b.r-.5))*(.2+3.2*vSh.z*vSh.z); bub=smoothstep(.45,.8,texture(uNoise,p*vec3(2.1,1.5,2.1)+.2).g)*.8;
          #endif
          float d=(cloud*1.0+bub*4.2+.012);
          #ifdef SHARD
            d+=.10+.34*vSh.x*vSh.z;
          #endif
          float key=exp(-1.05*max(0.,dot(uHalf,abs(uKey))-dot(p,uKey)));
          vec3 L=warm()*key*1.7 + cool*(.45+.55*smoothstep(-1.,1.,u.y));
          #ifndef SHARD
            L+=uGlow*(1.6*exp(-2.1*length(p)));
          #endif
          float al=1.-exp(-d*dt); acc+=T*al*L; T*=1.-al*.9;
        }
        vec3 col=totalDiffuse*T+acc; float surf=0.;
        #ifdef SHARD
          { float rim=pow(1.-abs(dot(normalize(vLV),LN)),3.); col=mix(col, warm()*.38+cool*1.5, rim*.6); col=mix(col, (warm()*.40*(.3+max(0.,dot(LN,normalize(uKey))))+vec3(.30,.40,.50)*.55), vSh.x*(.05+.30*vSh.z*vSh.z)*(.4+1.2*smoothstep(.4,.6,nf.r))); col*=mix(vec3(1.),vec3(.60,.86,.98),min(1.,vSh.y*1.5)); }
        #endif
        #ifndef SHARD
        for(int i=0;i<uCracks;i++){
          vec3 c=uCrackP[i].xyz, n=uCrackN[i].xyz; float R=uCrackP[i].w, sd=uCrackN[i].w;
          vec4 w0=texture(uNoise,vL*.7+sd);
          float h=dot(vL-c,n)+.26*(w0.a-.5); float r0=length(vL-c);
          float fall=1.-smoothstep(R*.55,R*1.05,r0+.5*(w0.r-.5));
          surf=max(surf, (1.-smoothstep(.0,.002+.007*fall,abs(h)))*fall*(.45+.55*w0.b));
          float dn=dot(rd,n); float t=-(dot(ro-c,n))/(abs(dn)<.04?.04*sign(dn+1e-5):dn);
          if(t>0.&&t<tE){ vec3 p=ro+rd*t; vec4 w=texture(uNoise,p*.7+sd), v=texture(uNoise,p*2.4+sd);
            t-= (.26*(w.a-.5))/(max(abs(dn),.32)*sign(dn+1e-5)); p=ro+rd*t; float r=length(p-c);
            float in_=1.-smoothstep(R*.72,R,r+.7*(w.r-.5)); if(in_>0.){
              float rip=.5+.5*sin(r*34.+w.a*22.); vec3 nn=normalize(n+(vec3(v.r,v.b,v.a)-.5)*1.1+.10*rip);
              float gl=pow(max(0.,dot(reflect(rd,nn*sign(-dn)),normalize(uKey))),5.), gc=pow(max(0.,reflect(rd,nn).y),3.);
              float F=.16+.5*pow(1.-min(abs(dn),1.),2.5);
              float edge=smoothstep(R*.45,R*.95,r+.7*(w.r-.5))*in_;
              float k=in_*F*(.22+1.2*smoothstep(.38,.72,v.r*.6+w.b*.4)); vec3 g=warm()*(gl*3.2+.20)+cool*(gc*2.2+.5);
              col=mix(col, col*.72+g, clamp(k*.9,0.,.8))+edge*F*(warm()*.10+cool*.22); } }
        }
        // crushed white ice around each strike
        for(int i=0;i<uCracks;i+=4){ float R=uCrackP[i].w; if(R<=0.) continue; float r=length(vL-uCrackP[i].xyz)+.16*(nf.r-.5)+.08*(nf.b-.5); surf=max(surf,(1.-smoothstep(.03,.17,r))*step(.5,uCrackN[i].w)*.9); }
        #endif
        vec3 white=warm()*.50*(.35+.65*max(0.,dot(LN,normalize(uKey))+.3))+vec3(.30,.36,.42)*.6;
        col=mix(col, white, clamp(frost*.12+surf*.62,0.,.85));
        totalDiffuse=col;
      }`);
  };
  m.customProgramCacheKey = () => `ice${shard}${quality}`;
  return m;
}

export function blockGeometry(seg = 56) {
  let g: THREE.BufferGeometry = new THREE.BoxGeometry(2, 2, 2, seg, Math.round(seg * 0.6), Math.round(seg * 0.6));
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3(), R = 0.13;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiply(HALF);
    c.set(clamp(v.x, -HALF.x + R, HALF.x - R), clamp(v.y, -HALF.y + R, HALF.y - R), clamp(v.z, -HALF.z + R, HALF.z - R));
    const d = v.clone().sub(c); if (d.lengthSq() > 1e-9) v.copy(c).add(d.normalize().multiplyScalar(R));
    const { x, y, z } = v, top = clamp((y + HALF.y) / (2 * HALF.y));
    const w = 0.030 * Math.sin(x * 2.3 + z * 1.7 + 1) + 0.022 * Math.sin(x * 4.7 - y * 3.1) + 0.018 * Math.sin(z * 5.3 + y * 4.2 + 2) + 0.008 * Math.sin(x * 11 + y * 9 + z * 7);
    v.x *= 1 + w * 0.55 - 0.035 * top; v.z *= 1 + w - 0.06 * top + 0.02 * Math.sin(x * 3); v.y += (top > 0.5 ? 1 : 0) * (w * 0.9 - 0.03 * x * x * 0.4);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}

export class Ice {
  U: IceUniforms; group = new THREE.Group(); block: THREE.Mesh; shardMat: THREE.Material; private r = rng(5); damage = 0;
  constructor(noise: THREE.Data3DTexture, quality: number) {
    this.U = makeUniforms(noise);
    this.block = new THREE.Mesh(blockGeometry(quality > 1 ? 64 : 40), iceMaterial(this.U, false, quality));
    this.block.name = 'ice'; this.shardMat = iceMaterial(this.U, true, quality); this.group.add(this.block); this.reset();
  }
  private put(i: number, p: THREE.Vector3, n: THREE.Vector3, R: number, seed: number) { this.U.uCrackP.value[i].set(p.x, p.y, p.z, R); this.U.uCrackN.value[i].set(n.x, n.y, n.z, seed); }
  targets: number[] = [];
  reset() {
    this.damage = 0; this.targets = new Array(MAXC).fill(0);
    for (let i = 0; i < MAXC; i++) this.put(i, new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 0, 0);
    // two natural freezing cracks (seed < .5 marks them as having no strike point)
    this.put(0, new THREE.Vector3(0.98, -0.3, 0.1), new THREE.Vector3(0.75, 0.35, 0.55).normalize(), 0.62, 0.2);
    this.put(1, new THREE.Vector3(-1.0, 0.34, -0.2), new THREE.Vector3(-0.5, 0.62, 0.6).normalize(), 0.5, 0.31);
    this.targets[0] = 0.62; this.targets[1] = 0.5; this.U.uCracks.value = 4;
  }
  strike(local: THREE.Vector3, normal: THREE.Vector3) {
    const r = this.r, base = 4 + (this.damage % 4) * 4; this.damage++;
    for (let i = 0; i < 4; i++) {
      const n = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); n.addScaledVector(normal, -n.dot(normal) * (0.75 + 0.25 * r())).normalize();
      this.put(base + i, local, n, 0.02, 0.55 + r() * 5); this.targets[base + i] = (i === 0 ? 1.5 : 0.65 + r() * 0.75) * (0.8 + this.damage * 0.12);
    }
    this.U.uCracks.value = Math.min(MAXC, Math.max(this.U.uCracks.value, base + 4));
    for (let i = 4; i < base; i++) if (this.targets[i]) this.targets[i] *= 1.16;
  }
  update(dt: number, t: number, flick: number) {
    this.U.uTime.value = t; this.U.uFlick.value = flick;
    this.U.uCrackP.value.forEach((c, i) => { if (this.targets[i]) c.w += (this.targets[i] - c.w) * (1 - Math.exp(-dt * 26)); });
  }
}

export interface Chunk { geo: THREE.BufferGeometry; hull: Float32Array; c: THREE.Vector3; r: number; kind: 'medium' | 'small' }
/**
 * Volumetric fracture. The block is split by a size-weighted Voronoi (power) diagram, so the pieces fill it exactly;
 * each cell is then re-surfaced from an icosphere with a smooth minimum over its planes, which rounds the arrises,
 * and chipped with the shader's own noise. aFresh marks newly broken faces, aS the piece's size, aV its clarity.
 */
export function chunks(seed: number, medium: number, small: number, noise: (x: number, y: number, z: number, c?: number) => number): Chunk[] {
  const r = rng(seed), S: { p: THREE.Vector3; w: number; kind: 'medium' | 'small' }[] = [];
  const sow = (n: number, w: number, gap: number, kind: 'medium' | 'small', edge: boolean) => { for (let i = 0; i < n; i++) { let best: THREE.Vector3 | null = null, bd = -1; for (let k = 0; k < 24; k++) { const p = new THREE.Vector3((r() * 2 - 1) * HALF.x * 0.92, (r() * 2 - 1) * HALF.y * 0.9, (r() * 2 - 1) * HALF.z * 0.9); if (edge && Math.abs(p.x) < HALF.x * 0.5) continue; if (edge && p.z > HALF.z * 0.45) continue; let d = gap * 3; for (const s of S) d = Math.min(d, s.p.distanceTo(p) - Math.sqrt(s.w)); if (d > bd) { bd = d; best = p; } } if (best) S.push({ p: best, w, kind }); } };
  sow(medium, 0.085, 0.5, 'medium', true); sow(small, 0.0, 0.25, 'small', false); for (const s of S) if (s.kind === 'small') s.w = r() ** 2 * 0.05;
  const out: Chunk[] = [];
  for (const a of S) {
    const P: { n: THREE.Vector3; d: number; fresh: number }[] = [], H = HALF;
    for (const [x, y, z, d] of [[1, 0, 0, H.x], [-1, 0, 0, H.x], [0, 1, 0, H.y], [0, -1, 0, H.y], [0, 0, 1, H.z], [0, 0, -1, H.z]]) { const n = new THREE.Vector3(x, y, z); P.push({ n, d: d * 0.985 - n.dot(a.p), fresh: 0 }); }
    for (const b of S) if (b !== a) { const n = b.p.clone().sub(a.p), L = n.length(); n.divideScalar(L); P.push({ n, d: (L * L + a.w - b.w) / (2 * L) - 0.006, fresh: 1 }); }
    if (P.some((q) => q.d < 0.015)) continue;
    // recentre so the icosphere sees every face evenly
    const c = new THREE.Vector3(), dir = new THREE.Vector3(); let R = 0; const cast = (d: THREE.Vector3) => { let m = 9; for (const q of P) { const k = q.n.dot(d); if (k > 1e-4) m = Math.min(m, (q.d - q.n.dot(c)) / k); } return m; };
    for (let it = 0; it < 6; it++) { const s = new THREE.Vector3(); let W = 0; for (let k = 0; k < 90; k++) { const y = 1 - (2 * (k + 0.5)) / 90, h = Math.sqrt(1 - y * y), f = k * 2.39996; dir.set(Math.cos(f) * h, y, Math.sin(f) * h); const d = cast(dir), w = d * d * d; s.addScaledVector(dir, d * w * 0.75); W += w; } c.addScaledVector(s, 0.8 / W); }
    let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, a.kind === 'medium' ? 11 : 6); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
    const p = g.attributes.position, fr = new Float32Array(p.count), hull: number[] = [], off = r() * 5, K = a.kind === 'medium' ? 0.016 : 0.010;
    for (let i = 0; i < p.count; i++) {
      dir.fromBufferAttribute(p, i).normalize(); let m = 9, f = 0; const T: number[] = []; for (const q of P) { const k = q.n.dot(dir); if (k < 1e-4) continue; const d = (q.d - q.n.dot(c)) / k; T.push(d); if (d < m) { m = d; f = q.fresh; } }
      let s = 0; for (const d of T) if (d - m < K * 8) s += Math.exp(-(d - m) / K); let d = m - K * Math.log(s);
      const x = a.p.x + c.x + dir.x * d, y = a.p.y + c.y + dir.y * d, z = a.p.z + c.z + dir.z * d, n1 = noise(x * 0.62 + off, y * 0.62, z * 0.62), n2 = noise(x * 1.9, y * 1.9 + off, z * 1.9);
      d *= 1 - (f ? 0.20 * Math.max(0, n1 - 0.40) + 0.09 * Math.abs(n2 - 0.5) : 0.05 * (n1 - 0.4)); R = Math.max(R, d); fr[i] = f; p.setXYZ(i, dir.x * d, dir.y * d, dir.z * d); if (i % (a.kind === 'medium' ? 9 : 4) === 0) hull.push(dir.x * d, dir.y * d, dir.z * d);
    }
    if (R < 0.06) continue; g.computeVertexNormals(); g.setAttribute('aFresh', new THREE.BufferAttribute(fr, 1)); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(p.count).fill(R), 1)); g.setAttribute('aV', new THREE.BufferAttribute(new Float32Array(p.count).fill(r()), 1));
    out.push({ geo: g, hull: new Float32Array(hull), c: a.p.clone().add(c), r: R, kind: a.kind });
  }
  return out;
}
/** Tiny chips: a few irregular splinters, reused. */
export function chipGeometries(noise: (x: number, y: number, z: number, c?: number) => number) {
  const r = rng(77); return Array.from({ length: 6 }, () => { let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 1); const p = g.attributes.position, sx = 0.5 + r() * 0.7, sy = 0.35 + r() * 0.4, o = r() * 4; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.65 + 0.7 * noise(x * 0.4 + o, y * 0.4, z * 0.4); p.setXYZ(i, x * sx * k, y * sy * k, z * k); } g.deleteAttribute('uv'); g.computeVertexNormals(); return g; });
}
/** Cheap look for chips: no refraction pass, just frosted skin and hot edges. */
export function chipMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xcfe3ee, roughness: 0.22, metalness: 0, transparent: true, opacity: 0.62, envMapIntensity: 2.2, clearcoat: 1, clearcoatRoughness: 0.08, flatShading: true, emissive: 0x27424f, emissiveIntensity: 0.35 });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a=mix(.38,.95,pow(1.-abs(dot(normalize(vViewPosition),normal)),2.));\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'chip'; return m;
}
