// [E1] 바람장(WindField.hlsl / WindFieldController): 방향 (.84,-.54) 고정, 세기만 공간·시간에 따라 출렁인다.
//   위상 = 점·방향, 돌풍 = smoothstep(.68, 1, sin(t·.55 − 위상·.65))
//   세기 = .55 + .32·sin(t·1.6 − 위상·.8) + .65·돌풍
// 풀·잎·나무 흔들림(셰이더)과 연기 흐름(CPU)이 같은 장을 읽어 함께 움직인다.
import { chunk } from '../core/chunk.js';
import { smooth01, inverseLerp } from '../core/math.js';

export const WIND = chunk('WIND', [], /* glsl */`
uniform vec4 uWind; // xy 방향(Unity XZ), z 시간, w 세기(0이면 바람 없음)
vec2 WindAt(vec3 world) {
  float phase = dot(world.xz, uWind.xy);
  float gust = smoothstep(.68, 1., sin(uWind.z * .55 - phase * .65));
  float strength = .55 + .32 * sin(uWind.z * 1.6 - phase * .8) + .65 * gust;
  return uWind.xy * strength * uWind.w;
}
`);

export const WIND_DIR = (() => { const x = 0.84, y = -0.54, l = Math.hypot(x, y); return [x / l, y / l]; })();
// Unity 월드 (px, pz)의 바람 벡터(Unity XZ)
export function windSampleU(px, pz, time, strength = 1) {
  const phase = px * WIND_DIR[0] + pz * WIND_DIR[1];
  const gust = smooth01(inverseLerp(0.68, 1, Math.sin(time * 0.55 - phase * 0.65)));
  const s = 0.55 + 0.32 * Math.sin(time * 1.6 - phase * 0.8) + 0.65 * gust;
  return [WIND_DIR[0] * s * strength, WIND_DIR[1] * s * strength];
}
