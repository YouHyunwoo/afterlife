// Day01 6단계(After_PixelForest) 그래픽 스타일 모듈 모음.
// 항목별 설명·수치·의존 관계는 docs/showcase-day01/03-style-modules.md에 있다. [ID]는 그 문서의 번호다.
//
// 쓰는 법
//   1. core/는 늘 함께 가져간다(좌표·색공간·셰이더 전역·GLSL 조각 규칙).
//   2. 기법 모듈은 GLSL 조각(대문자 상수)과 런타임(클래스·함수)을 함께 내보낸다.
//      GLSL 조각은 의존 조각을 스스로 포함하고 #ifndef로 한 번만 정의되므로, 셰이더에는 쓰는 조각만 나열한다.
//   3. world/day01-map.js는 Day01 맵 규칙이다. 다른 맵에 옮길 때는 이 자리만 바꾼다.

// 기반
export * from './core/chunk.js'; // [C0]
export * from './core/math.js'; // [C1]
export * from './core/random.js'; // [C2]
export * from './core/space.js'; // [C3]
export * from './core/globals.js'; // [C4]
export * from './core/layers.js'; // [C5]
export * from './core/fullscreen.js'; // [C6]
export * from './core/pixels.js'; // [C7]
export * from './core/particles.js'; // [C8]
export * from './world/day01-map.js'; // [W1]
// 빛·색
export * from './light/toon.js'; // [L1]
export * from './light/sun-shadow.js'; // [L2]
export * from './light/night.js'; // [L3]
export * from './light/emission.js'; // [L4]
export * from './light/bloom.js'; // [L5]
// 화면
export * from './screen/pipeline.js'; // [S1]
export * from './screen/vision.js'; // [S2]
export * from './screen/vision-blur.js'; // [S3]
// 재질
export * from './material/surface.js'; // [M1]
// 환경
export * from './env/wind.js'; // [E1]
export * from './env/shoreline.js'; // [E2]
export * from './env/water.js'; // [E3]
export * from './env/grass.js'; // [E4]
export * from './env/leaves.js'; // [E5]
export * from './env/snow-cap.js'; // [E6]
export * from './env/smoke.js'; // [E7]
// 커서 반응
export * from './hover/stamps.js'; // [H0]
export * from './hover/sand-snow.js'; // [H1]
export * from './hover/grass-bend.js'; // [H2]
export * from './hover/water-ripple.js'; // [H3]
export * from './hover/dust.js'; // [H4]
export * from './hover/ground-cursor.js'; // [H5]
// 타격 반응
export * from './hit/hit-motion.js'; // [X1]
export * from './hit/damage-marks.js'; // [X2]
export * from './hit/debris.js'; // [X3]
export * from './hit/dissolve.js'; // [X4]
export * from './hit/destruction.js'; // [X5]
export * from './hit/pick-color.js'; // [X6]
export * from './hit/tool-swing.js'; // [X7]
export * from './hit/impact.js'; // [X8]
export * from './hit/target.js'; // [X9]
export * from './audio/output.js'; // [A0]
export * from './audio/world-audio.js'; // [A1]
export * from './audio/ambience.js'; // [A2]
