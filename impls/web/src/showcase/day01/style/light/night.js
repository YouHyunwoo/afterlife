// [L3] 밤 조명: 밤이 되면 표면 색을 푸른 어둠(.018,.025,.045)으로, 집 둘레(반경 3×.65)는 등불 색(.56,.64,.80)으로 바꾼다.
// 해 색·배경색도 낮↔밤 사이를 초당 2배 속도로 옮긴다.
// SurfaceLighting은 모든 표면 셰이더가 마지막에 부르는 함수다: 시야 자르기 → 밤 색 → 시야 안 어둡기.
import * as THREE from 'three';
import { chunk } from '../core/chunk.js';
import { G } from '../core/globals.js';
import { moveTowards, srgbToLinear } from '../core/math.js';
import { VISION } from '../screen/vision.js';

export const NIGHT = chunk('NIGHT', [VISION], /* glsl */`
uniform float uNight;
// 조각 셰이더 전용(discard 사용)
vec3 SurfaceLighting(vec3 color, vec3 w, float ground) {
  if (VisionClipped(w, ground)) discard;
  vec4 lamp = uHouseVision; lamp.w *= .65;
  float houseLight = VisionInfluence(w, lamp);
  vec3 nightColor = color * mix(vec3(.018, .025, .045), vec3(.56, .64, .80), houseLight);
  vec3 lit = mix(color, nightColor, uNight);
  return VisionDim(lit, w);
}
`);

export class DayNight {
  constructor(env) {
    this.night = 0; this.nightTarget = 0;
    this.daySun = new THREE.Vector3(...env.sun.color.slice(0, 3).map(srgbToLinear)).multiplyScalar(env.sun.intensity);
    this.nightSun = new THREE.Vector3(srgbToLinear(0.38), srgbToLinear(0.48), srgbToLinear(0.78)).multiplyScalar(0.28);
    this.dayBg = new THREE.Color().setRGB(...env.camera.background.slice(0, 3), THREE.SRGBColorSpace);
    this.nightBg = new THREE.Color().setRGB(0.006, 0.009, 0.022, THREE.SRGBColorSpace);
    this.background = new THREE.Color();
  }
  update(dt) {
    this.night = moveTowards(this.night, this.nightTarget, dt * 2);
    G.uNight.value = this.night;
    G.uSunColor.value.copy(this.daySun).lerp(this.nightSun, this.night);
    this.background.copy(this.dayBg).lerp(this.nightBg, this.night);
  }
}
