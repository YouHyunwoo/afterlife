// [X4] 사라지기(Dissolve.hlsl + 제거 클립): 부서진 대상을 지우는 두 방식.
//   Dissolve  대상 로컬 3D Perlin(굵은 .8 + 잔 .2) 값이 진행도보다 낮은 곳부터 잘라 낸다. 크기 3.5/메시 크기
//   Sink      땅속으로 가라앉히고 땅 높이 아래를 잘라 낸다
// 잎 카드도 같은 장을 정점에서 읽어 함께 사라진다.
import { chunk } from '../core/chunk.js';

export const DISSOLVE = chunk('DISSOLVE', [], /* glsl */`
uint DissolveHash(ivec3 cell) {
  uint h = uint(cell.x) * 73856093u ^ uint(cell.y) * 19349663u ^ uint(cell.z) * 83492791u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return h ^ (h >> 16u);
}
float DissolveGradient(ivec3 cell, vec3 o) {
  uint h = DissolveHash(cell) & 15u;
  float a = h < 8u ? o.x : o.y;
  float b = h < 4u ? o.y : (h == 12u || h == 14u ? o.x : o.z);
  return ((h & 1u) == 0u ? a : -a) + ((h & 2u) == 0u ? b : -b);
}
float DissolvePerlin(vec3 position) {
  ivec3 c = ivec3(floor(position)); vec3 p = fract(position);
  vec3 f = p * p * p * (p * (p * 6. - 15.) + 10.);
  float a = mix(DissolveGradient(c, p), DissolveGradient(c + ivec3(1, 0, 0), p - vec3(1, 0, 0)), f.x);
  float b = mix(DissolveGradient(c + ivec3(0, 1, 0), p - vec3(0, 1, 0)), DissolveGradient(c + ivec3(1, 1, 0), p - vec3(1, 1, 0)), f.x);
  float cc = mix(DissolveGradient(c + ivec3(0, 0, 1), p - vec3(0, 0, 1)), DissolveGradient(c + ivec3(1, 0, 1), p - vec3(1, 0, 1)), f.x);
  float d = mix(DissolveGradient(c + ivec3(0, 1, 1), p - vec3(0, 1, 1)), DissolveGradient(c + ivec3(1, 1, 1), p - vec3(1, 1, 1)), f.x);
  return mix(mix(a, b, f.y), mix(cc, d, f.y), f.z);
}
float DissolveField(vec3 local, float scale) {
  vec3 p = local * scale + vec3(13.17, 37.41, 7.83);
  float broad = DissolvePerlin(p);
  float detail = DissolvePerlin(p * 2.07 + vec3(31.6, 11.2, 47.9));
  return clamp(.5 + (broad * .8 + detail * .2) * 1.2, 0., 1.);
}
float DissolveVisibility(vec3 local, float scale, float progress) {
  return progress > 0. ? DissolveField(local, max(.01, scale)) - mix(-.001, 1.001, progress) : 1.;
}
`);

export const REMOVAL = chunk('REMOVAL', [DISSOLVE], /* glsl */`
uniform float uDissolve, uDissolveScale, uSinkClip, uRemovalFloor;
bool SinkClipped(float worldY) { return uSinkClip > .5 && worldY - uRemovalFloor < 0.; }
bool RemovalClipped(vec3 world, vec3 local) {
  if (SinkClipped(world.y)) return true;
  if (uDissolve > 0. && DissolveVisibility(local, uDissolveScale, uDissolve) < 0.) return true;
  return false;
}
`);

export const removalUniforms = () => ({ uDissolve: { value: 0 }, uSinkClip: { value: 0 }, uRemovalFloor: { value: 0 } });

// mode: 'dissolve' | 'sink', progress 0~1, floor: 땅 높이(three y)
export function applyRemoval(u, mode, progress, floor) {
  u.uDissolve.value = mode === 'dissolve' ? progress : 0;
  u.uSinkClip.value = mode === 'sink' ? 1 : 0;
  u.uRemovalFloor.value = floor;
}
