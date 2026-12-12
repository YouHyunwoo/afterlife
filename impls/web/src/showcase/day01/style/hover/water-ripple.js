// [H3] 물결(HoverEffects.hlsl HoverWaveSurface): 자국마다 퍼지는 동심원(파장 2π/24, 반경 = 나이·.85).
//   기울기(slope) → 물 셰이더가 굴절·명암에 쓰고, 고리(rings) → 밝은 선 두 겹, 원점 주변은 거품을 잠깐 걷어 낸다.
import { chunk } from '../core/chunk.js';

export const HOVER_WATER = chunk('HOVER_WATER', [], /* glsl */`
uniform vec4 uWaves[32]; uniform float uRingFades[32]; uniform int uWaveCount;
// 반환: xy 기울기, z 고리 밝기. foamClearance: 거품 걷힘(0~1)
vec3 HoverWaveSurface(vec2 world, out float foamClearance) {
  float height = 0., rings = 0.;
  vec2 slope = vec2(0);
  foamClearance = 0.;
  for (int i = 0; i < 32; i++) {
    if (i >= uWaveCount) break;
    vec4 wave = uWaves[i];
    vec2 delta = world - wave.xy;
    float r2 = dot(delta, delta);
    float age = wave.z / .85;
    float clearing = smoothstep(0., .08, age) * (1. - smoothstep(.30, 1.20, age));
    float originMask = 1. - smoothstep(.16 * .16, .38 * .38, r2);
    foamClearance = max(foamClearance, originMask * clearing);
    float outer = wave.z + .5, inner = max(0., wave.z - .5);
    if (r2 > outer * outer || r2 < inner * inner) continue;
    float radius = sqrt(r2);
    float phase = radius - wave.z;
    float s = sin(phase * 24.), c = cos(phase * 24.);
    float envelope = exp(-phase * phase * 32.) * wave.w;
    height += s * envelope;
    slope += delta / max(radius, .0001) * envelope * (24. * c - 64. * phase * s);
    float first = phase / .045, second = (phase + .14) / .035;
    rings += (exp(-first * first) + .4 * exp(-second * second)) * uRingFades[i];
  }
  if (abs(height) >= .06) slope = vec2(0);
  return vec3(slope, clamp(rings, 0., 1.));
}
`);
