// [M1] 표면 재질(ShowcaseSurface.shader): 지형·나무·바위·집·도구·파편이 함께 쓰는 하나의 셰이더.
// 이 재질 자체의 기법은 셋이다. 나머지는 각 모듈 조각을 불러 순서대로 쌓는다.
//   정점 팔레트  텍스처 없이 정점색(sRGB → 선형) × 기본색으로 칠한다(_VertexPalette로 끔).
//   지형 색 맵   지형 타일은 정점색 대신 맵 크기(_TerrainMapBounds)로 펼친 바이옴 섞임 텍스처를 읽는다.
//   격자·물무늬  타일 가장자리 .30 어둡게(_Grid), 물 칸 표면에 사인 물결 밝기(_Water).
// 쌓는 순서(조각 셰이더):
//   [X4] 사라짐 클립 → 툰 계조 → 기본색 → [X2] 피해 마크 → 지형 맵 → 격자·물무늬 → [E6] 눈
//   → [L1][L2] 툰 조명·그림자 → 31단 양자화 → [X1] 강조·번쩍임 → [L3] 밤·[S2] 시야 → [L4] 발광
// 정점 셰이더: [E1] 바람 흔들림(높이 비례 .025) → [H1] 모래·눈 골
import * as THREE from 'three';
import { G } from '../core/globals.js';
import { SPACE } from '../core/space.js';
import { lin } from '../core/math.js';
import { WIND } from '../env/wind.js';
import { HOVER_SAND_SNOW } from '../hover/sand-snow.js';
import { TOON } from '../light/toon.js';
import { SHADOW } from '../light/sun-shadow.js';
import { NIGHT } from '../light/night.js';
import { EMISSION } from '../light/emission.js';
import { SNOW, snowUniforms } from '../env/snow-cap.js';
import { REMOVAL, removalUniforms } from '../hit/dissolve.js';
import { DAMAGE, damageUniforms } from '../hit/damage-marks.js';
import { HIT_TINT, hitUniforms } from '../hit/hit-motion.js';

const SURFACE_VERT = /* glsl */`
${SPACE}
${WIND}
${HOVER_SAND_SNOW}
attribute vec4 aColor;
uniform float uVertexPalette, uWindAmt, uHoverTerrain;
uniform mat4 uSnowWorldToLocal, uDamageWorldToLocal;
varying vec3 vW; varying vec3 vN; varying vec4 vColor; varying vec3 vSnowLocal; varying vec3 vDissolveLocal; varying vec3 vDamageLocal; varying vec3 vWT; varying vec3 vNT;
#ifdef INSTANCE_TINT
varying vec3 vInstanceColor;
#endif
void main() {
  vDissolveLocal = position;
  mat4 model = modelMatrix;
  #ifdef USE_INSTANCING
  model = modelMatrix * instanceMatrix;
  #endif
  vec4 wt = model * vec4(position, 1.);
  vec3 nT = normalize(transpose(inverse(mat3(model))) * normal);
  vSnowLocal = (uSnowWorldToLocal * wt).xyz;
  vDamageLocal = (uDamageWorldToLocal * wt).xyz;
  vec3 W = toU(wt.xyz);
  W.xz += WindAt(W) * .025 * uWindAmt * sat(W.y * 2.);
  vec3 N = dirU(nT);
  vColor = mix(vec4(1), aColor, uVertexPalette);
  if (uHoverTerrain > .5) HoverTerrainDisplace(W, N);
  vColor.rgb = SRGBToLinear(vColor.rgb);
  #ifdef INSTANCE_TINT
  vInstanceColor = instanceColor;
  #endif
  vW = W; vN = N; vWT = fromU(W); vNT = dirU(N);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWT, 1.);
}`;

const SURFACE_FRAG = /* glsl */`
${SPACE}
${TOON}
${SHADOW}
${NIGHT}
${SNOW}
${REMOVAL}
${DAMAGE}
${EMISSION}
${HIT_TINT}
uniform vec3 uBaseColor;
uniform float uStylized, uGround, uVisionGround, uGrid, uTerrainBlend, uWater, uSnow, uSnowShell, uCrystalGlow, uHouseWindows;
uniform sampler2D uTerrainMap; uniform vec4 uMapBounds;
varying vec3 vW; varying vec3 vN; varying vec4 vColor; varying vec3 vSnowLocal; varying vec3 vDissolveLocal; varying vec3 vDamageLocal; varying vec3 vWT; varying vec3 vNT;
#ifdef INSTANCE_TINT
varying vec3 vInstanceColor;
#endif
float Hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// 눈 덮임: 윗면 기울기(소나무 잎은 전부) × 타격으로 남은 양
float SnowMask(vec3 local, vec3 normal, float pine) {
  return uSnow * mix(smoothstep(.22, .66, normal.y), 1., pine) * SnowRemaining(local);
}
void main() {
  float groundFlag = max(uVisionGround, max(uGround, max(uTerrainBlend, uWater)));
  if (RemovalClipped(vW, vDissolveLocal)) discard;
#ifdef DEPTH_ONLY
  if (VisionClipped(vW, groundFlag)) discard;
  if (uSnowShell > .5 && SnowClipped(vSnowLocal, SnowMask(vSnowLocal, normalize(vN), 1.))) discard;
  gl_FragColor = vec4(1);
#else
  float shade = ToonShade(normalize(vN), uStylized);
  vec3 tint = uBaseColor;
  #ifdef INSTANCE_TINT
  tint = vInstanceColor;
  #endif
  vec3 baseColor = tint * vColor.rgb;
  baseColor = DamageSurface(baseColor, vDamageLocal);
  if (uTerrainBlend > .5) baseColor = texture2D(uTerrainMap, (vW.xz - uMapBounds.xy) / uMapBounds.zw).rgb;
  float wave = sin(vW.x * 2.1 + vW.z * 3.4 + uTime * .8) * sin(vW.z * 2. - uTime * .5);
  baseColor += uWater * (wave * .022 + step(.91, sin(vW.z * 7. + sin(vW.x * 2.) + uTime)) * .035);
  vec2 e2 = min(fract(vW.xz), 1. - fract(vW.xz));
  float gridLine = 1. - smoothstep(.015, .035, min(e2.x, e2.y));
  baseColor *= 1. - uGrid * gridLine * .30;
  float snowGrain = Hash(floor(vW.xz * 13.));
  float snowMask = SnowMask(vSnowLocal, normalize(vN), uSnowShell);
  if (uSnowShell > .5) { if (SnowClipped(vSnowLocal, snowMask)) discard; snowMask = smoothstep(.025, .5, snowMask); }
  baseColor = mix(baseColor, vec3(.87, .94, 1) * (.94 + snowGrain * .06), snowMask);
  vec3 color = ToonLit(baseColor, shade, SunShadow(vWT, normalize(vNT)));
  color = Posterize31(color, uStylized);
  color = HoverHighlight(color);
  color = SurfaceLighting(HitFlash(color), vW, groundFlag);
  color = SurfaceEmission(color, vColor.rgb, tint, uCrystalGlow, uHouseWindows, uNight, uTime);
  gl_FragColor = vec4(color, 1);
#endif
}`;

export const SURFACE_DEFAULTS = { _BaseColor: [1, 1, 1, 1], _VertexPalette: 1, _Stylized: 1, _Ground: 0, _VisionGround: 0, _Grid: 0, _TerrainBlend: 0, _TerrainMapBounds: [94, -5, 12, 10], _Water: 0, _Wind: 0, _Snow: 0, _SnowShell: 0, _DissolveScale: 3.5 };

// 대상(나무·바위 등)이 메시 여러 개에 함께 쓰는 값(MaterialPropertyBlock 대응)
export function makeTargetUniforms() {
  return { ...hitUniforms(), ...snowUniforms(), ...damageUniforms(), ...removalUniforms() };
}

// mat: 원본 재질 정의({floats, colors}), opts: { target, snowShell, crystalGlow, houseWindows, hoverTerrain, dissolveScale, terrainMap }
// 반환 재질의 userData.depth는 그림자 패스용 짝이다(DEPTH_ONLY).
export function surfaceMaterial(mat, opts = {}) {
  const f = { ...SURFACE_DEFAULTS, ...(mat?.floats || {}) };
  const c = { ...SURFACE_DEFAULTS, ...(mat?.colors || {}) };
  const tu = opts.target || makeTargetUniforms();
  const uniforms = {
    ...G,
    uBaseColor: { value: lin(c._BaseColor) },
    uVertexPalette: { value: f._VertexPalette }, uStylized: { value: f._Stylized }, uGround: { value: f._Ground }, uVisionGround: { value: f._VisionGround },
    uGrid: { value: f._Grid }, uTerrainBlend: { value: f._TerrainBlend }, uWater: { value: f._Water }, uWindAmt: { value: f._Wind },
    uSnow: { value: opts.snowShell ? 1 : 0 }, uSnowShell: { value: opts.snowShell ? 1 : 0 },
    uCrystalGlow: { value: opts.crystalGlow || 0 }, uHouseWindows: { value: opts.houseWindows || 0 },
    uHoverTerrain: { value: opts.hoverTerrain || 0 },
    uDissolveScale: { value: opts.dissolveScale ?? f._DissolveScale ?? 3.5 },
    uTerrainMap: { value: opts.terrainMap || null }, uMapBounds: { value: new THREE.Vector4(...c._TerrainMapBounds) },
    ...tu,
  };
  const common = { uniforms, vertexShader: SURFACE_VERT, fragmentShader: SURFACE_FRAG, side: THREE.FrontSide };
  const m = new THREE.ShaderMaterial(common);
  const depth = new THREE.ShaderMaterial({ ...common, defines: { DEPTH_ONLY: 1 } });
  m.userData.depth = depth; m.userData.target = tu;
  return m;
}
