// [L4] 발광: 정점 팔레트 색으로 발광 부위를 고른다(텍스처·마스크 없음).
//   수정   palette가 청록(g,b > r+.12, g,b ≥ .35)인 면 → (.12,1,.78) × crystalGlow(유적 3.5), 1.5Hz로 4% 깜빡임
//   창문   palette가 노랑(r ≥ .85, g ≥ .6, b < .4)인 면 → 밤에만 정점색 비율 그대로 2.8배 밝기
// 1 넘는 HDR 값이라 [L5] Bloom이 이 부분만 번지게 한다. (SurfaceEmission.hlsl)
import { chunk } from '../core/chunk.js';
import { SPACE } from '../core/space.js';

export const EMISSION = chunk('EMISSION', [SPACE], /* glsl */`
vec3 SurfaceEmission(vec3 color, vec3 vertexColor, vec3 baseTint, float crystalGlow, float houseWindows, float night, float t) {
  vec3 palette = LinearToSRGB(vertexColor);
  float crystal = step(palette.r + .12, min(palette.g, palette.b)) * step(.35, min(palette.g, palette.b));
  color += vec3(.12, 1, .78) * crystalGlow * mix(1., .78, night) * crystal * (.96 + .04 * sin(t * 1.5));
  float glazing = houseWindows * step(.85, palette.r) * step(.6, palette.g) * (1. - step(.4, palette.b));
  vec3 windowTint = max(vec3(0), vertexColor * baseTint);
  windowTint /= max(.001, max(windowTint.r, max(windowTint.g, windowTint.b)));
  return mix(color, windowTint * 2.8 * (.985 + .015 * sin(t * 2.3)), glazing * night);
}
`);
