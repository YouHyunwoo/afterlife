// [H1] 모래·눈 골(HoverEffects.hlsl HoverHeight + ShowcaseHoverTerrain).
// 자국마다 반경 .28의 오목 골(−.09 · exp(−r²·4))과 둘레 둑(+.018 · exp(−(r−.9)²·25))을 정점 높이에 더하고,
// 높이 기울기로 법선을 다시 구해 툰 계조가 골을 그린다. 다른 종류 칸과 만나는 경계 .10은 서서히 줄인다.
// 타일이 듬성하면 골이 안 보이므로, 모래·눈 타일 윗면을 4분할로 다시 만든다(정점 2000개 넘으면 그대로).
import { chunk } from '../core/chunk.js';
import { HOVER_TIME } from './stamps.js';
import { shorelineBuild } from '../env/shoreline.js';

export const HOVER_SAND_SNOW = chunk('HOVER_SAND_SNOW', [HOVER_TIME], /* glsl */`
uniform vec4 uHoverOrigin, uHoverBounds;
uniform sampler2D uHoverBiomes;
uniform vec4 uTerrainStamps[96]; uniform float uTerrainWeights[96]; uniform int uTerrainStampCount;
float HoverKind(vec2 cell) { return floor(texture2D(uHoverBiomes, (cell - uHoverBounds.xy + .5) / max(uHoverBounds.zw, vec2(1))).r * 3. + .5); }
float HoverHeight(vec3 world) {
  if (uTerrainStampCount == 0) return 0.;
  vec3 p = world - uHoverOrigin.xyz;
  vec2 cell = floor(p.xz), f = fract(p.xz);
  if (any(lessThan(p.xz, uHoverBounds.xy)) || any(greaterThanEqual(p.xz, uHoverBounds.xy + uHoverBounds.zw))) return 0.;
  float kind = HoverKind(cell);
  if (kind < 1.5) return 0.;
  float mask = 1.;
  if (HoverKind(cell - vec2(1, 0)) != kind) mask = min(mask, smoothstep(0., .10, f.x));
  if (HoverKind(cell + vec2(1, 0)) != kind) mask = min(mask, smoothstep(0., .10, 1. - f.x));
  if (HoverKind(cell - vec2(0, 1)) != kind) mask = min(mask, smoothstep(0., .10, f.y));
  if (HoverKind(cell + vec2(0, 1)) != kind) mask = min(mask, smoothstep(0., .10, 1. - f.y));
  float depression = 0., ridge = 0.;
  for (int i = 0; i < 96; i++) {
    if (i >= uTerrainStampCount) break;
    vec4 stamp = uTerrainStamps[i];
    float age = uHoverTime - stamp.z;
    if (stamp.w != kind || age < 0. || age > 2.5) continue;
    vec2 delta = world.xz - stamp.xy;
    if (dot(delta, delta) > .25) continue;
    float r = length(delta) / .28;
    float fade = uTerrainWeights[i];
    depression = max(depression, exp(-r * r * 4.) * fade);
    ridge = max(ridge, exp(-(r - .9) * (r - .9) * 25.) * fade);
  }
  return (-.09 * depression + .018 * ridge) * mask * clamp((p.y + .8) / .4, 0., 1.);
}
// 정점 셰이더에서: 높이를 더하고 중앙 차분(±.008)으로 법선을 기울인다
void HoverTerrainDisplace(inout vec3 W, inout vec3 N) {
  float offset = HoverHeight(W);
  float dx = (HoverHeight(W + vec3(.008, 0, 0)) - HoverHeight(W - vec3(.008, 0, 0))) / .016;
  float dz = (HoverHeight(W + vec3(0, 0, .008)) - HoverHeight(W - vec3(0, 0, .008))) / .016;
  N = normalize(N - vec3(dx, 0, dz) * N.y);
  W.y += offset;
}
`);

// ShowcaseHoverTerrain: 모래·눈 타일(해안 타일 포함)을 촘촘히 만들고 uHoverTerrain을 켠다.
// 원본은 해안 모양을 고른 뒤 만들고, 해안 모양을 바꾸면 지우고 다시 만든다(Day01StageEffects.SelectShoreline).
// 그래서 현재 메시(해안 가공 결과)를 바탕으로 쓴다. 정점이 2000개 넘으면 그대로, 아니면 Square·4분할로 세분한다.
export function enableHoverTerrain(tiles) {
  for (const tile of tiles) {
    if (!tile.visible || !(tile.name.endsWith('_Sand') || tile.name.endsWith('_Snow'))) continue;
    const cache = tile.userData.hoverCache || (tile.userData.hoverCache = new Map());
    if ([...cache.values()].includes(tile.geometry)) continue; // 이미 세분한 메시
    const base = tile.geometry;
    if (!cache.has(base)) cache.set(base, base.attributes.position.count > 2000 ? base : shorelineBuild(base, tile.matrixWorld, 0, () => false, 4));
    tile.geometry = cache.get(base);
    for (const m of [].concat(tile.material)) if (m.uniforms?.uHoverTerrain) m.uniforms.uHoverTerrain.value = 1;
  }
}
