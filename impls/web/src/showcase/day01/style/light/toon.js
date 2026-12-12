// [L1] 툰 조명: 3단 계조 + 고정 주변광 + 31단 색 양자화.
// 원본 ShowcaseSurface/GrassPass/LeafCardsPass의 조명 줄을 한 곳에 모았다.
//   계조    shade = mix(N·L, floor(N·L·3)/3, stylized)    표면 1, 풀 .25, 잎 0
//   조명    color = base · (주변광 (.48,.55,.63) + 해 색 · shade · .65 · 그림자)
//   양자화  화면(sRGB) 값을 31단으로 끊어 픽셀 화면에서 색 띠를 만든다(stylized 비율로 섞음)
import { chunk } from '../core/chunk.js';
import { SPACE } from '../core/space.js';

export const TOON = chunk('TOON', [SPACE], /* glsl */`
uniform vec3 uSunDir, uSunColor;
float ToonShade(vec3 n, float stylized) {
  float ndl = sat(dot(n, uSunDir));
  return mix(ndl, floor(ndl * 3. + .001) / 3., stylized);
}
vec3 ToonLit(vec3 base, float shade, float atten) { return base * (vec3(.48, .55, .63) + uSunColor * shade * .65 * atten); }
vec3 Posterize31(vec3 color, float amount) {
  vec3 display = LinearToSRGB(color);
  return mix(color, SRGBToLinear(floor(display * 31. + .5) / 31.), amount);
}
`);
