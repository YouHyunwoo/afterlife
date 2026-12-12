// [L5] Bloom (URP Bloom.shader 이식, CrystalGlowEffect 설정): 임계 1.15(감마) · 세기 .48 · 퍼짐 .52.
// 반 해상도부터 밉 체인으로 내려가며 9탭/5탭 가우스로 흐리고, 올라오며 섞는다. 1 넘는 발광([L4])만 번진다.
import * as THREE from 'three';
import { pass, rt } from '../core/fullscreen.js';

const PREFILTER = /* glsl */`uniform sampler2D tSrc; uniform vec4 uThreshold; varying vec2 vUv;
void main() {
  vec3 color = min(vec3(65472.), texture2D(tSrc, vUv).rgb);
  float brightness = max(color.r, max(color.g, color.b));
  float softness = clamp(brightness - uThreshold.x + uThreshold.y, 0., uThreshold.z);
  softness = softness * softness / (uThreshold.w + 1e-4);
  float multiplier = max(brightness - uThreshold.x, softness) / max(brightness, 1e-4);
  gl_FragColor = vec4(color * multiplier, 1);
}`;
const BLUR_H = /* glsl */`uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  float t = uTexel.x * 2.;
  vec3 c = texture2D(tSrc, vUv - vec2(t * 4., 0)).rgb * .01621622 + texture2D(tSrc, vUv - vec2(t * 3., 0)).rgb * .05405405
    + texture2D(tSrc, vUv - vec2(t * 2., 0)).rgb * .12162162 + texture2D(tSrc, vUv - vec2(t, 0)).rgb * .19459459
    + texture2D(tSrc, vUv).rgb * .22702703
    + texture2D(tSrc, vUv + vec2(t, 0)).rgb * .19459459 + texture2D(tSrc, vUv + vec2(t * 2., 0)).rgb * .12162162
    + texture2D(tSrc, vUv + vec2(t * 3., 0)).rgb * .05405405 + texture2D(tSrc, vUv + vec2(t * 4., 0)).rgb * .01621622;
  gl_FragColor = vec4(c, 1);
}`;
const BLUR_V = /* glsl */`uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main() {
  float t = uTexel.y;
  vec3 c = texture2D(tSrc, vUv - vec2(0, t * 3.23076923)).rgb * .07027027 + texture2D(tSrc, vUv - vec2(0, t * 1.38461538)).rgb * .31621622
    + texture2D(tSrc, vUv).rgb * .22702703
    + texture2D(tSrc, vUv + vec2(0, t * 1.38461538)).rgb * .31621622 + texture2D(tSrc, vUv + vec2(0, t * 3.23076923)).rgb * .07027027;
  gl_FragColor = vec4(c, 1);
}`;
const UPSAMPLE = /* glsl */`uniform sampler2D tHigh, tLow; uniform float uScatter; varying vec2 vUv;
void main() { gl_FragColor = vec4(mix(texture2D(tHigh, vUv).rgb, texture2D(tLow, vUv).rgb, uScatter), 1); }`;
const COMBINE = /* glsl */`uniform sampler2D tSrc, tBloom; uniform float uBloom; varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(tSrc, vUv).rgb + texture2D(tBloom, vUv).rgb * uBloom, 1); }`;

export class Bloom {
  constructor({ threshold = 1.15, intensity = 0.48, scatter = 0.52 } = {}) {
    this.m = {
      prefilter: pass(PREFILTER, { tSrc: { value: null }, uThreshold: { value: new THREE.Vector4() } }),
      blurH: pass(BLUR_H, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }),
      blurV: pass(BLUR_V, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }),
      up: pass(UPSAMPLE, { tHigh: { value: null }, tLow: { value: null }, uScatter: { value: 0 } }),
      combine: pass(COMBINE, { tSrc: { value: null }, tBloom: { value: null }, uBloom: { value: intensity } }),
    };
    const t = Math.pow(threshold, 2.2); // Mathf.GammaToLinearSpace 근사(1 초과 구간)
    const knee = t * 0.5;
    this.m.prefilter.uniforms.uThreshold.value.set(t, knee, knee * 2, knee * 4);
    this.m.up.uniforms.uScatter.value = 0.05 + 0.9 * scatter;
    this.down = []; this.up = []; this.tmp = [];
  }
  // w,h: 장면 렌더 해상도. 밉은 반 해상도에서 시작한다.
  resize(w, h) {
    this.dispose();
    const bw = Math.max(1, w >> 1), bh = Math.max(1, h >> 1);
    const count = Math.max(1, Math.min(16, Math.floor(Math.log2(Math.max(bw, bh)) - 1)));
    for (let i = 0, mw = bw, mh = bh; i < count; i++, mw = Math.max(1, mw >> 1), mh = Math.max(1, mh >> 1)) {
      this.down.push(rt(mw, mh)); this.up.push(rt(mw, mh)); this.tmp.push(rt(mw, mh));
    }
  }
  // src 장면 텍스처 → target에 장면+번짐을 쓴다
  render(blitter, src, target) {
    const m = this.m;
    m.prefilter.uniforms.tSrc.value = src; blitter.blit(m.prefilter, this.down[0]);
    for (let i = 1; i < this.down.length; i++) {
      const s = this.down[i - 1];
      m.blurH.uniforms.tSrc.value = s.texture; m.blurH.uniforms.uTexel.value.set(1 / s.width, 1 / s.height); blitter.blit(m.blurH, this.tmp[i]);
      m.blurV.uniforms.tSrc.value = this.tmp[i].texture; m.blurV.uniforms.uTexel.value.set(1 / this.tmp[i].width, 1 / this.tmp[i].height); blitter.blit(m.blurV, this.down[i]);
    }
    let low = this.down[this.down.length - 1];
    for (let i = this.down.length - 2; i >= 0; i--) {
      m.up.uniforms.tHigh.value = this.down[i].texture; m.up.uniforms.tLow.value = low.texture; blitter.blit(m.up, this.up[i]);
      low = this.up[i];
    }
    m.combine.uniforms.tSrc.value = src; m.combine.uniforms.tBloom.value = low.texture; blitter.blit(m.combine, target);
  }
  dispose() {
    for (const a of [this.down, this.up, this.tmp]) a.forEach((r) => r.dispose());
    this.down = []; this.up = []; this.tmp = [];
  }
}
