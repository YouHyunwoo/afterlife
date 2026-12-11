// [E3] 물(WaterSurface.shader + WaterSurfacePass.hlsl).
//   깊이색   불투명 장면 깊이로 물 두께를 구해 얕은색↔깊은색·투명도를 섞는다(직교 카메라라 시선 방향이 하나).
//   너울     두 방향 사인파의 기울기만 쓴다(정점은 움직이지 않음). 해안 거품이 너울에 맞춰 밀려온다.
//   거품     셀(보로노이) 경계선 두 겹(아래 청록, 위 흰색)을 1/28 픽셀 격자에 맞춰 찍는다. 해안·접촉·군락에서 짙다.
//   굴절     물결([H3])·너울 기울기만큼 장면 복사본을 비틀어 읽는다. 물 밖 픽셀은 비틀지 않는다.
//   격자     타일 가장자리를 조금 어둡게 한다(그리드 세기).
// 파이프라인([S1])이 불투명을 그린 뒤 장면 색·깊이를 복사해 둬야 한다.
import * as THREE from 'three';
import { G } from '../core/globals.js';
import { SPACE } from '../core/space.js';
import { lin } from '../core/math.js';
import { NIGHT } from '../light/night.js';
import { HOVER_WATER } from '../hover/water-ripple.js';

const WATER_VERT = /* glsl */`
${SPACE}
attribute vec4 aShore;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vShore; varying vec3 vWT;
void main() {
  vec4 wt = modelMatrix * vec4(position, 1.);
  vWT = wt.xyz; vW = toU(wt.xyz);
  vN = dirU(normalize(transpose(inverse(mat3(modelMatrix))) * normal));
  vUv = uv; vShore = aShore;
  gl_Position = projectionMatrix * viewMatrix * wt;
}`;
const WATER_FRAG = /* glsl */`
${SPACE}
${NIGHT}
${HOVER_WATER}
uniform vec3 uShallowColor, uDeepColor, uFoamColor, uLowerFoamColor;
uniform float uUpperFoamSeed, uLowerFoamSeed, uRippleDistortion, uHoverRipples, uSwellStrength, uSwellSpeed, uSwellLength;
uniform float uFoamScale, uWhiteFoamMinimum, uWhiteFoamOpacity, uOpenSeaFoam, uDepthRange, uShallowAlpha, uDeepAlpha, uFoamWidth, uBottomY, uGridStrength;
uniform float uBottomWorldY;
uniform sampler2D uSceneColor, uSceneDepth; uniform vec2 uFrameSize; uniform mat4 uInvViewProj; uniform vec3 uCamForwardU; // 파이프라인이 넣는 장면 복사본
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec4 vShore; varying vec3 vWT;
vec2 FoamHash(vec2 p, float seed) { p += seed; return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
vec2 FoamNoise(vec2 p, float seed) {
  vec2 cell = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(FoamHash(cell, seed), FoamHash(cell + vec2(1, 0), seed), f.x), mix(FoamHash(cell + vec2(0, 1), seed), FoamHash(cell + 1., seed), f.x), f.y);
}
vec3 AmbientWave(vec2 world) {
  float frequency = 6.2831853 / max(.5, uSwellLength);
  float phase = dot(world, vec2(.8, .6)) * frequency - uTime * uSwellSpeed;
  float crossPhase = dot(world, vec2(-.6, .8)) * frequency * 1.37 - uTime * uSwellSpeed * .73;
  vec2 slope = (vec2(.8, .6) * cos(phase) + vec2(-.6, .8) * cos(crossPhase) * .35) * uSwellStrength * .32;
  return vec3(slope, phase);
}
float FoamLayer(vec2 p, float seed, vec2 drift, float shoreDistance, float contact, float minimumStrength, float surge) {
  vec2 moving = (p + drift * uTime) / max(.1, uFoamScale);
  vec2 warp = (FoamNoise(moving * .95, seed + 31.1) - .5) * 1.25 + (FoamNoise(moving * 2.1, seed + 57.4) - .5) * .35;
  vec2 domain = moving * 3.2 + warp;
  vec2 cell = floor(domain), local = fract(domain);
  float nearest = 8., second = 8.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 offset = vec2(x, y);
    vec2 delta = offset + .15 + .7 * FoamHash(cell + offset, seed) - local;
    float d2 = dot(delta, delta);
    if (d2 < nearest) { second = nearest; nearest = d2; } else second = min(second, d2);
  }
  float breakup = FoamNoise(moving * 1.8, seed + 113.2).x;
  float width = mix(.035, .12, breakup) + minimumStrength * .045;
  float cells = 1. - smoothstep(width, width + .075, sqrt(second) - sqrt(nearest));
  float shoreWidth = max(.001, uFoamWidth) * surge * mix(.45, 1.65, FoamNoise(moving * 2.7, seed + 7.).y);
  float shore = 1. - smoothstep(shoreWidth * .2, shoreWidth, shoreDistance);
  float foamCluster = smoothstep(.43, .72, FoamNoise(p * .55 + drift * uTime * .2, seed + 219.4).x);
  float coast = 1. - smoothstep(.08 * surge, .48 * surge, shoreDistance);
  float coverage = max(max(shore, contact), mix(.055 + .24 * foamCluster, .86, coast));
  float strength = max(minimumStrength, smoothstep(.24, .64, breakup));
  return sat(cells * coverage * strength);
}
vec3 behindWorld(vec2 uv, out bool hasOpaque) {
  float raw = texture2D(uSceneDepth, uv).r;
  hasOpaque = raw < .999999;
  vec4 ndc = vec4(uv * 2. - 1., raw * 2. - 1., 1.);
  vec4 w = uInvViewProj * ndc;
  return toU(w.xyz / w.w);
}
void main() {
  vec2 screenUV = gl_FragCoord.xy / uFrameSize;
  bool hasOpaque;
  vec3 behind = behindWorld(screenUV, hasOpaque);
  vec3 rayDirection = uCamForwardU; // 직교 카메라: 시선 방향이 화면 전체에서 같다
  float volumeDistance = max(.001, (vW.y - uBottomWorldY) / max(.05, -rayDirection.y));
  float depthGap = max(0., dot(behind - vW, rayDirection));
  float waterDistance = hasOpaque ? min(depthGap, volumeDistance) : volumeDistance;
  float depthBlend = sat(1. - exp(-waterDistance / max(.01, uDepthRange) * 2.));
  vec3 ocean = mix(uShallowColor, uDeepColor, depthBlend);
  float opacity = mix(uShallowAlpha, uDeepAlpha, depthBlend);
  float topFace = step(.5, normalize(vN).y);
  vec3 waveSurface = vec3(0);
  float foamClearance = 0.;
  if (topFace > 0. && uHoverRipples > .5 && uWaveCount > 0) waveSurface = HoverWaveSurface(vW.xz, foamClearance);
  vec3 swell = AmbientWave(vW.xz);
  waveSurface.xy += swell.xy * topFace;
  float shoreDistance = min(min(mix(10., vUv.x, vShore.x), mix(10., 1. - vUv.x, vShore.y)), min(mix(10., vUv.y, vShore.z), mix(10., 1. - vUv.y, vShore.w)));
  vec2 distortion = waveSurface.xy / max(1., length(waveSurface.xy)) * uRippleDistortion * smoothstep(0., .12, shoreDistance) * smoothstep(0., .08, depthGap);
  vec2 foamFlow = swell.xy * .22 * topFace;
  vec2 pixelWorld = floor((vW.xz + distortion + foamFlow) * 28.) / 28.;
  float contact = hasOpaque ? 1. - smoothstep(.025, .10, depthGap) : 0.;
  float upperSurge = 1. + sin(swell.z) * uSwellStrength * .65;
  float lowerSurge = 1. + sin(swell.z - .65) * uSwellStrength * .65;
  float lowerFoam = FoamLayer(pixelWorld - foamFlow * .35, uLowerFoamSeed, vec2(-.035, .024), shoreDistance, contact, 0., lowerSurge) * topFace;
  float upperFoam = FoamLayer(pixelWorld, uUpperFoamSeed, vec2(.027, -.018), shoreDistance, contact, uWhiteFoamMinimum, upperSurge) * topFace;
  upperFoam = min(upperFoam, .9) * uWhiteFoamOpacity;
  float offshore = smoothstep(.12, .72, shoreDistance);
  float offshoreFoam = mix(1., sat(uOpenSeaFoam), offshore);
  lowerFoam *= offshoreFoam; upperFoam *= offshoreFoam;
  float foamVisibility = 1. - sat(foamClearance);
  lowerFoam *= foamVisibility; upperFoam *= foamVisibility;
  vec2 edge = min(vUv, 1. - vUv);
  float gridBand = 1. - smoothstep(.01, .025, min(edge.x, edge.y));
  ocean *= 1. - gridBand * uGridStrength * topFace;
  ocean = mix(ocean, uLowerFoamColor, lowerFoam); opacity = mix(opacity, .96, lowerFoam);
  ocean = mix(ocean, uFoamColor, upperFoam); opacity = mix(opacity, .94, upperFoam);
  float contactHighlight = (1. - smoothstep(.018 * upperSurge, .075 * upperSurge, shoreDistance)) * topFace * foamVisibility;
  ocean = mix(ocean, vec3(.70, .94, 1), contactHighlight * .85); opacity = mix(opacity, .99, contactHighlight);
  ocean *= 1. + clamp((-waveSurface.x + waveSurface.y) * .35, -.18, .18) * topFace;
  float ripple = waveSurface.z * topFace;
  ocean = mix(ocean, vec3(.55, .85, .94), ripple * .16); opacity = mix(opacity, .95, ripple * .15);
  vec3 color = SurfaceLighting(ocean, vW, 1.);
  if (dot(distortion, distortion) > .00000001 && opacity < .999) {
    vec4 shiftedCS = uViewProj * vec4(fromU(vW + vec3(distortion.x, 0, distortion.y)), 1.);
    vec2 shiftedUV = shiftedCS.xy / shiftedCS.w * .5 + .5;
    vec2 border = min(screenUV, 1. - screenUV);
    shiftedUV = mix(screenUV, shiftedUV, sat(min(border.x, border.y) / .025));
    shiftedUV = clamp(shiftedUV, .001, .999);
    bool hs; vec3 shiftedBehind = behindWorld(shiftedUV, hs);
    float behindDistance = dot(shiftedBehind - vW, rayDirection);
    shiftedUV = mix(screenUV, shiftedUV, smoothstep(0., .08, behindDistance));
    vec3 background = texture2D(uSceneColor, screenUV).rgb;
    vec3 refracted = texture2D(uSceneColor, shiftedUV).rgb;
    color += (refracted - background) * (1. - opacity) / max(opacity, .001);
  }
  gl_FragColor = vec4(color, opacity);
}`;

export function waterMaterial(mat, bottomWorldY) {
  const f = mat.floats, c = mat.colors;
  const D = { _RippleDistortion: 0.065, _SwellStrength: 0.65, _SwellSpeed: 1.15, _SwellLength: 3.2, _HoverRipples: 1, _OpenSeaFoam: 1 };
  const g = (k) => (f[k] !== undefined && (f[k] !== 0 || !(k in D)) ? f[k] : D[k] ?? 0);
  return new THREE.ShaderMaterial({
    uniforms: {
      ...G,
      uShallowColor: { value: lin(c._ShallowColor) }, uDeepColor: { value: lin(c._DeepColor) }, uFoamColor: { value: lin(c._FoamColor) }, uLowerFoamColor: { value: lin(c._LowerFoamColor) },
      uUpperFoamSeed: { value: g('_UpperFoamSeed') }, uLowerFoamSeed: { value: g('_LowerFoamSeed') }, uRippleDistortion: { value: g('_RippleDistortion') }, uHoverRipples: { value: g('_HoverRipples') },
      uSwellStrength: { value: g('_SwellStrength') }, uSwellSpeed: { value: g('_SwellSpeed') }, uSwellLength: { value: g('_SwellLength') },
      uFoamScale: { value: g('_FoamScale') }, uWhiteFoamMinimum: { value: g('_WhiteFoamMinimum') }, uWhiteFoamOpacity: { value: g('_WhiteFoamOpacity') }, uOpenSeaFoam: { value: g('_OpenSeaFoam') },
      uDepthRange: { value: g('_DepthRange') }, uShallowAlpha: { value: g('_ShallowAlpha') }, uDeepAlpha: { value: g('_DeepAlpha') }, uFoamWidth: { value: g('_FoamWidth') },
      uBottomY: { value: g('_BottomY') }, uGridStrength: { value: g('_GridStrength') }, uBottomWorldY: { value: bottomWorldY },
    },
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false,
  });
}
