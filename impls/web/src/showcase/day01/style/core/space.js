// [C3] 좌표·색공간 기반.
// 원본은 Unity(왼손) 좌표다. three 월드는 X 거울이고 스테이지 루트가 원점이다.
//   Unity 스테이지 로컬 x = -three x, Unity 월드 x = STAGE_X - three x (After 스테이지 루트 (100,0,0)).
// 모든 셰이더 공식은 Unity 월드(U)에서 계산하고, 정점만 three 좌표로 돌려 투영한다(수치를 원본 그대로 쓰기 위해).
// 색은 선형 HDR로 계산하고 마지막 화면 출력에서만 sRGB로 바꾼다.
import { chunk } from './chunk.js';

export const STAGE_X = 100;
export const toLocalU = (v) => ({ x: -v.x, y: v.y, z: v.z }); // three → Unity 스테이지 로컬
export const toWorldU = (p) => ({ x: STAGE_X - p.x, y: p.y, z: p.z }); // three → Unity 월드

export const SPACE = chunk('SPACE', [], /* glsl */`
uniform float uTime;
uniform mat4 uViewProj;
uniform vec3 uCamRightU, uCamUpU;
const float STAGE_X = 100.0;
vec3 toU(vec3 p) { return vec3(STAGE_X - p.x, p.y, p.z); }
vec3 fromU(vec3 p) { return vec3(STAGE_X - p.x, p.y, p.z); }
vec3 dirU(vec3 d) { return vec3(-d.x, d.y, d.z); }
float sat(float x) { return clamp(x, 0.0, 1.0); }
vec3 SRGBToLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 LinearToSRGB(vec3 c) { c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
float frac1(float x) { return x - floor(x); }
`);
