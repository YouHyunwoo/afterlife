// [H2] 풀 흔들림(HoverEffects.hlsl HoverGrass): 풀잎 끝을 커서 반대쪽으로 밀고 살짝 눕힌다.
//   커서 근처(.08~.7) 세기 × 풀 커서 세기, 지나간 자국은 sin(나이·17)·exp(−나이·4)로 1.2초 동안 출렁인다.
//   끝 높이(uv.y)에 비례해 휘므로 뿌리는 그대로다.
import { chunk } from '../core/chunk.js';
import { HOVER_TIME } from './stamps.js';

export const HOVER_GRASS = chunk('HOVER_GRASS', [HOVER_TIME], /* glsl */`
uniform vec4 uGrassCursor;
uniform vec4 uGrassStamps[96]; uniform int uGrassStampCount;
vec3 HoverGrass(vec3 anchor, float height, float tip) {
  vec2 offset = anchor.xz - uGrassCursor.xy;
  float dist = length(offset);
  vec2 direction = offset / max(.03, dist);
  float strength = (1. - smoothstep(.08, .7, dist)) * uGrassCursor.z;
  vec2 bend = vec2(0);
  if (uGrassCursor.w < .5) bend = direction * strength;
  else {
    for (int i = 0; i < 96; i++) {
      if (i >= uGrassStampCount) break;
      vec4 stamp = uGrassStamps[i]; float age = uHoverTime - stamp.z;
      if (stamp.w != 0. || age < 0. || age > 1.2) continue;
      vec2 delta = anchor.xz - stamp.xy;
      float weight = 1. - smoothstep(.05, .65, length(delta));
      bend += delta / max(.04, length(delta)) * weight * sin(age * 17.) * exp(-age * 4.) * .65;
    }
  }
  float magnitude = length(bend);
  bend /= max(1., magnitude);
  return vec3(bend.x, -min(1., magnitude) * .35, bend.y) * height * tip * .85;
}
`);
