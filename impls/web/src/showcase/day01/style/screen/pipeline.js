// [S1] 픽셀 화면 파이프라인: 16:9 레터박스 안에서 높이 360(정수배 축소)으로 그리고 Point로 키운다.
// 순서: [L2] 그림자 → 불투명(HDR) → 장면 색·깊이 복사([E3] 물 굴절용) → 투명 → [L5] Bloom → [S3] 시야 블러 → 출력(선형→sRGB)
// 각 단계 모듈은 따로 켜고 끌 수 있다(options).
import * as THREE from 'three';
import { G } from '../core/globals.js';
import { LAYER_OPAQUE, LAYER_TRANSPARENT } from '../core/layers.js';
import { Blitter, pass, rt, COPY, DEPTH_COPY } from '../core/fullscreen.js';
import { SunShadowPass } from '../light/sun-shadow.js';
import { Bloom } from '../light/bloom.js';
import { VisionBlur, VISION_BLUR_MIX } from './vision-blur.js';

const OUTPUT = /* glsl */`uniform sampler2D tSrc; varying vec2 vUv;
${VISION_BLUR_MIX}
vec3 LinearToSRGB(vec3 c) { c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(vec3(.0031308), c)); }
void main() {
  vec3 color = VisionBlurMix(texture2D(tSrc, vUv).rgb, vUv);
  gl_FragColor = vec4(LinearToSRGB(color), 1);
}`;

export const PIXEL_HEIGHT = 360;

export class Pipeline {
  constructor(renderer, scene, camera, env) {
    this.renderer = renderer; this.scene = scene; this.camera = camera;
    renderer.autoClear = false;
    this.blitter = new Blitter(renderer);
    this.shadow = new SunShadowPass(env.sun.q);
    this.bloom = new Bloom();
    this.visionBlur = new VisionBlur();
    this.m = {
      copy: pass(COPY, { tSrc: { value: null } }), depth: pass(DEPTH_COPY, { tDepth: { value: null } }),
      output: pass(OUTPUT, { tSrc: { value: null }, ...this.visionBlur.uniforms }),
    };
    this.casters = [];
    this.options = { pixel: true, bloom: true, shadows: true, visionBlur: false };
    this.size = { w: 0, h: 0 };
    this.stats = { calls: 0, triangles: 0 };
  }
  get calls() { return this.blitter.calls; }
  setCasters(list) { this.casters = list; }
  resize(displayW, displayH, pixel) {
    // 16:9 레터박스 영역
    let vw = displayW, vh = Math.round(displayW * 9 / 16);
    if (vh > displayH) { vh = displayH; vw = Math.round(displayH * 16 / 9); }
    this.viewport = { x: Math.floor((displayW - vw) / 2), y: Math.floor((displayH - vh) / 2), w: vw, h: vh };
    const scale = pixel ? Math.max(1, Math.round(vh / PIXEL_HEIGHT)) : 1;
    const w = Math.max(1, Math.round(vw / scale)), h = Math.max(1, Math.round(vh / scale));
    if (w === this.size.w && h === this.size.h) return;
    this.size = { w, h };
    this.dispose();
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
    this.sceneRT.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.colorCopy = rt(w, h, THREE.HalfFloatType, THREE.LinearFilter);
    this.depthCopy = rt(w, h, THREE.FloatType, THREE.NearestFilter);
    this.frameRT = rt(w, h, THREE.HalfFloatType, THREE.NearestFilter); // Point 확대
    this.bloom.resize(w, h);
    this.visionBlur.resize(w, h);
    G.uFrameSize.value.set(w, h);
  }
  dispose() {
    for (const k of ['sceneRT', 'colorCopy', 'depthCopy', 'frameRT']) this[k]?.dispose();
    this.bloom.dispose(); this.visionBlur.dispose();
  }
  updateShadowCamera(center) { this.shadow.updateCamera(center); }
  render(vision) {
    const r = this.renderer, cam = this.camera, b = this.blitter;
    b.calls = 0;
    let tris = 0;
    const count = () => { b.calls += r.info.render.calls; tris += r.info.render.triangles; };
    r.info.autoReset = false;
    // 1. 그림자
    this.shadow.enabled = this.options.shadows;
    r.info.reset();
    if (this.shadow.render(r, this.scene, this.casters)) count();
    // 2. 불투명
    cam.layers.set(LAYER_OPAQUE);
    r.setRenderTarget(this.sceneRT); r.setClearColor(this.clearColor, 1); r.clear();
    r.info.reset(); r.render(this.scene, cam); count();
    // 3. 장면 색·깊이 복사
    this.m.copy.uniforms.tSrc.value = this.sceneRT.texture; b.blit(this.m.copy, this.colorCopy);
    this.m.depth.uniforms.tDepth.value = this.sceneRT.depthTexture; b.blit(this.m.depth, this.depthCopy);
    G.uSceneColor.value = this.colorCopy.texture; G.uSceneDepth.value = this.depthCopy.texture;
    // 4. 투명
    cam.layers.set(LAYER_TRANSPARENT);
    r.setRenderTarget(this.sceneRT);
    r.info.reset(); r.render(this.scene, cam); count();
    cam.layers.set(LAYER_OPAQUE);
    // 5. Bloom
    if (this.options.bloom) this.bloom.render(b, this.sceneRT.texture, this.frameRT);
    else { this.m.copy.uniforms.tSrc.value = this.sceneRT.texture; b.blit(this.m.copy, this.frameRT); }
    // 6. 시야 블러
    this.visionBlur.enabled = this.options.visionBlur;
    this.visionBlur.render(b, this.frameRT.texture, cam, vision);
    // 7. 화면
    const v = this.viewport;
    r.setRenderTarget(null);
    r.setViewport(0, 0, r.domElement.width, r.domElement.height);
    r.setScissorTest(false); r.setClearColor(0x000000, 1); r.clear();
    r.setViewport(v.x, v.y, v.w, v.h);
    this.m.output.uniforms.tSrc.value = this.frameRT.texture;
    b.quad.material = this.m.output; r.render(b.scene, b.camera); b.calls++;
    r.setViewport(0, 0, r.domElement.width, r.domElement.height);
    this.stats = { calls: b.calls, triangles: tris };
  }
}
