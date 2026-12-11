// [S3] 시야 밖 블러(VisionBlurRenderer + VisionBlurGaussian/VisionBlur.shader).
// 픽셀 프레임을 가로(폭×높이)·세로(폭×min(높이,360))로 가우스 블러하고(σ = 1.6·높이/150, 최대 8배),
// 화면 출력 패스에서 화면 픽셀마다 커서와의 지면 거리 d(커서 반경 단위)로 섞는다: blur = smoothstep(1, 3, d).
// 원본 프레임은 Point, 흐린 프레임은 Bilinear로 읽으므로 경계가 부드럽다(픽셀 해상도에서 섞으면 각진다).
import * as THREE from 'three';
import { pass, rt } from '../core/fullscreen.js';
import { chunk } from '../core/chunk.js';

const GAUSS = /* glsl */`uniform sampler2D tSrc; uniform vec2 uDir; uniform float uSigma; uniform int uRadius; varying vec2 vUv;
void main() {
  vec3 sum = vec3(0); float weight = 0.;
  for (int i = -32; i <= 32; i++) {
    if (i < -uRadius || i > uRadius) continue;
    float w = exp(-float(i * i) / (2. * uSigma * uSigma));
    sum += texture2D(tSrc, vUv + uDir * float(i)).rgb * w; weight += w;
  }
  gl_FragColor = vec4(sum / weight, 1);
}`;

// 화면 출력 셰이더에 넣는 합성 조각
export const VISION_BLUR_MIX = chunk('VISION_BLUR_MIX', [], /* glsl */`
uniform sampler2D tBlur; uniform vec2 uCenter, uAxisX, uAxisZ; uniform float uHasCursor, uVision;
vec3 VisionBlurMix(vec3 color, vec2 uv) {
  if (uVision < .5) return color;
  vec2 q = uv - uCenter;
  float det = uAxisX.x * uAxisZ.y - uAxisX.y * uAxisZ.x;
  det = abs(det) < .000001 ? (det < 0. ? -.000001 : .000001) : det;
  vec2 ground = vec2(q.x * uAxisZ.y - q.y * uAxisZ.x, uAxisX.x * q.y - uAxisX.y * q.x) / det;
  float d = uHasCursor > .5 ? length(ground) : 1000.;
  return mix(color, texture2D(tBlur, uv).rgb, smoothstep(1., 3., d));
}
`);

export class VisionBlur {
  constructor() {
    this.gauss = pass(GAUSS, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() }, uSigma: { value: 1 }, uRadius: { value: 1 } });
    // 출력 재질이 함께 쓰는 값(VISION_BLUR_MIX)
    this.uniforms = { tBlur: { value: null }, uCenter: { value: new THREE.Vector2() }, uAxisX: { value: new THREE.Vector2() }, uAxisZ: { value: new THREE.Vector2() }, uHasCursor: { value: 0 }, uVision: { value: 0 } };
    this.enabled = false;
  }
  resize(w, h) {
    this.dispose();
    this.blurH = rt(w, h); this.blurV = rt(w, Math.min(h, 360));
    this.w = w; this.h = h;
  }
  // frame: 픽셀 프레임 텍스처, vision: { center(three 지면점), radius } | null
  render(blitter, frame, camera, vision) {
    this.uniforms.uVision.value = this.enabled ? 1 : 0;
    if (!this.enabled) return;
    const g = this.gauss.uniforms;
    const scale = Math.min(8, Math.max(1, this.h / 150));
    g.uSigma.value = 1.6 * scale; g.uRadius.value = Math.min(32, Math.ceil(4 * scale));
    g.tSrc.value = frame; g.uDir.value.set(1 / this.w, 0); blitter.blit(this.gauss, this.blurH);
    g.tSrc.value = this.blurH.texture; g.uDir.value.set(0, 1 / this.blurH.height); blitter.blit(this.gauss, this.blurV);
    const u = this.uniforms;
    u.tBlur.value = this.blurV.texture;
    u.uHasCursor.value = vision ? 1 : 0;
    if (vision) {
      // 커서 지면 원의 화면 중심과 x·z 반경 축(화면 UV)
      const p = (v) => { const s = v.clone().project(camera); return new THREE.Vector2(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5); };
      const c = p(vision.center);
      u.uCenter.value.copy(c);
      u.uAxisX.value.copy(p(vision.center.clone().add(new THREE.Vector3(vision.radius, 0, 0)))).sub(c);
      u.uAxisZ.value.copy(p(vision.center.clone().add(new THREE.Vector3(0, 0, vision.radius)))).sub(c);
    }
  }
  dispose() { this.blurH?.dispose(); this.blurV?.dispose(); }
}
