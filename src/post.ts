import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, DepthOfFieldEffect, Effect, SMAAEffect, ToneMappingEffect, ToneMappingMode, KernelSize } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

/** Print grade: warm highlights, faintly cool shadows, soft vignette and fine grain. */
class Grade extends Effect {
  constructor() { super('Grade', `uniform float uT; uniform float uFlash; uniform float uDark; uniform float uStill;
    float gh(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+uT)*43758.5453); }
    void mainImage(const in vec4 i, const in vec2 uv, out vec4 o){ vec3 c=i.rgb; float L=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(L),c,.94); c+=vec3(-.004,.001,.005)*(1.-smoothstep(0.,.3,L)); c*=mix(vec3(1.),vec3(1.03,1.,.95),smoothstep(.3,.9,L));
      c=mix(c,c*c*(3.-2.*c),.22); vec2 q=(uv-vec2(.5,.47))*vec2(1.05,1.); c*=mix(1.,.38,smoothstep(.32,.92,length(q)*1.18));
      c+=(gh(uv*vec2(1920.,1080.))-.5)*.006*(1.-L*.6); c=mix(c,vec3(dot(c,vec3(.3,.6,.1)))*vec3(.90,.97,1.12),uStill*.42); c*=1.-uDark; c+=vec3(1.,.90,.74)*uFlash; o=vec4(c,i.a); }`, { uniforms: new Map<string, THREE.Uniform>([['uT', new THREE.Uniform(0)], ['uFlash', new THREE.Uniform(0)], ['uDark', new THREE.Uniform(0)], ['uStill', new THREE.Uniform(0)]]) }); }
}
/** Bends light around the singularity, and folds the frame inward when it wins. */
class Lens extends Effect {
  constructor() { super('Lens', `uniform vec2 uC; uniform float uM,uAsp,uPull; void mainUv(inout vec2 uv){ vec2 d=(uv-uC)*vec2(uAsp,1.); float r=length(d)+1e-4; float b=uM*uM/r*smoothstep(uM*9.,uM*1.5,r); b=min(b,r*.92); vec2 n=d/r; uv-=n*b/vec2(uAsp,1.); if(uPull>0.){ vec2 e=(uv-uC)*vec2(uAsp,1.); float q=length(e); float a=uPull*2.6*exp(-q*2.2); float cs=cos(a), sn=sin(a); e=mat2(cs,-sn,sn,cs)*e*(1.+uPull*uPull*7.); uv=uC+e/vec2(uAsp,1.); } } void mainImage(const in vec4 i, const in vec2 uv, out vec4 o){ vec2 a=abs(uv-.5); o=vec4(i.rgb*step(max(a.x,a.y),.5),i.a); }`, { uniforms: new Map<string, THREE.Uniform>([['uC', new THREE.Uniform(new THREE.Vector2(0.5, 0.5))], ['uM', new THREE.Uniform(0)], ['uAsp', new THREE.Uniform(1)], ['uPull', new THREE.Uniform(0)]]) }); }
}
export function post(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, quality: number) {
  const c = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: 0 }); c.addPass(new RenderPass(scene, cam));
  if (quality > 0) { const ao = new N8AOPostPass(scene, cam, 1, 1) as any; Object.assign(ao.configuration, { aoRadius: 0.42, distanceFalloff: 0.5, intensity: 1.9, halfRes: quality < 2, gammaCorrection: false, transparencyAware: false }); ao.configuration.color = new THREE.Color(0.02, 0.006, 0.003); ao.setQualityMode(quality > 1 ? 'Medium' : 'Low'); c.addPass(ao); }
  const dof = new DepthOfFieldEffect(cam, { worldFocusDistance: 10, worldFocusRange: 4.2, bokehScale: quality > 1 ? 4.2 : 2.6, resolutionScale: quality > 1 ? 0.75 : 0.5 } as any);
  c.addPass(new EffectPass(cam, dof));
  const bloom = new BloomEffect({ intensity: 0.55, luminanceThreshold: 1.5, luminanceSmoothing: 0.6, mipmapBlur: true, radius: 0.78, kernelSize: KernelSize.LARGE } as any), grade = new Grade(), lens = new Lens();
  c.addPass(new EffectPass(cam, lens)); c.addPass(new EffectPass(cam, bloom, new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), grade)); c.addPass(new EffectPass(cam, new SMAAEffect()));
  return { c, dof, grade, bloom, lens };
}
