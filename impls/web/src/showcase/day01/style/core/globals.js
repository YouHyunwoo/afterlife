// [C4] 셰이더 전역(Shader.SetGlobal* 대응). 모든 재질이 같은 {value} 객체를 공유한다.
// 모듈을 골라 쓸 때는 그 모듈 칸의 값만 있으면 된다(없는 값은 셰이더에서 0으로 읽힌다).
import * as THREE from 'three';

const v4 = () => new THREE.Vector4();
export const G = {
  // [C3] 좌표·카메라
  uTime: { value: 0 },
  uViewProj: { value: new THREE.Matrix4() },
  uInvViewProj: { value: new THREE.Matrix4() },
  uCamRightU: { value: new THREE.Vector3(1, 0, 0) },
  uCamUpU: { value: new THREE.Vector3(0, 1, 0) },
  uCamForwardU: { value: new THREE.Vector3(0, 0, 1) },
  // [E1] 바람장
  uWind: { value: new THREE.Vector4(0.84, -0.54, 0, 1) },
  // [L1] 툰 조명
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Vector3(1, 1, 1) },
  // [L2] 태양 그림자
  uShadowMap: { value: null },
  uShadowMatrix: { value: new THREE.Matrix4() },
  uShadowTexel: { value: new THREE.Vector2(1 / 2048, 1 / 2048) },
  uShadowOn: { value: 1 },
  // [L3] 밤 조명
  uNight: { value: 0 },
  // [S2] 시야 테스트
  uVisionTest: { value: 0 },
  uCursorFade: { value: 0 },
  uCursorVision: { value: v4() },
  uHouseVision: { value: v4() },
  uTrail: { value: Array.from({ length: 32 }, v4) },
  uTrailCount: { value: 0 },
  // [H0~H3] 커서 반응
  uHoverTime: { value: 0 },
  uHoverOrigin: { value: new THREE.Vector4(100, 0, 0, 0) },
  uGrassCursor: { value: v4() },
  uHoverBounds: { value: new THREE.Vector4(-6, -5, 12, 10) },
  uHoverBiomes: { value: null },
  uGrassStamps: { value: Array.from({ length: 96 }, v4) },
  uGrassStampCount: { value: 0 },
  uTerrainStamps: { value: Array.from({ length: 96 }, v4) },
  uTerrainWeights: { value: new Float32Array(96) },
  uTerrainStampCount: { value: 0 },
  uWaves: { value: Array.from({ length: 32 }, v4) },
  uRingFades: { value: new Float32Array(32) },
  uWaveCount: { value: 0 },
  // [E3] 물: 불투명 장면 복사본
  uSceneColor: { value: null },
  uSceneDepth: { value: null },
  uFrameSize: { value: new THREE.Vector2(640, 360) },
};
