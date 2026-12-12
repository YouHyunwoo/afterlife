// [L2] 태양 그림자: 직교 그림자 맵 2048² + 3x3 PCF (URP 메인 라이트 그림자 대응).
// 그림자 패스에서는 각 재질의 depth 짝(userData.depth, DEPTH_ONLY)으로 바꿔 그린다.
// 그래서 시야 밖으로 잘린 면·깎인 눈도 그림자에서 함께 빠진다.
import * as THREE from 'three';
import { chunk } from '../core/chunk.js';
import { G } from '../core/globals.js';
import { LAYER_CASTER } from '../core/layers.js';

export const SHADOW = chunk('SHADOW', [], /* glsl */`
uniform sampler2D uShadowMap; uniform mat4 uShadowMatrix; uniform vec2 uShadowTexel; uniform float uShadowOn;
float SunShadow(vec3 worldT, vec3 normalT) {
  if (uShadowOn < .5) return 1.;
  vec4 sc = uShadowMatrix * vec4(worldT + normalT * .02, 1.);
  vec3 p = sc.xyz / sc.w * .5 + .5;
  if (p.x < 0. || p.y < 0. || p.x > 1. || p.y > 1. || p.z > 1.) return 1.;
  float s = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    float d = texture2D(uShadowMap, p.xy + vec2(x, y) * uShadowTexel).r;
    s += p.z - .0015 > d ? 0. : 1.;
  }
  return s / 9.;
}
`);

export class SunShadowPass {
  // sunQuat: 원본 태양 회전(xyzw). 해가 비추는 방향과 셰이더의 '태양 쪽' 방향(uSunDir)을 함께 정한다.
  constructor(sunQuat, size = 2048) {
    this.size = size;
    this.target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
    this.target.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
    this.camera = new THREE.OrthographicCamera(-11, 11, 11, -11, 0.1, 60);
    this.camera.layers.set(LAYER_CASTER);
    const q = new THREE.Quaternion(...sunQuat);
    this.sunTravel = new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize();
    G.uSunDir.value.set(this.sunTravel.x, -this.sunTravel.y, -this.sunTravel.z); // Unity 공간의 '태양 쪽' 방향
    G.uShadowMap.value = this.target.depthTexture;
    G.uShadowTexel.value.set(1 / size, 1 / size);
    this.enabled = true;
  }
  updateCamera(center) {
    const c = this.camera;
    c.position.copy(center).addScaledVector(this.sunTravel, -30);
    c.up.set(0, 1, 0); c.lookAt(center);
    c.updateMatrixWorld(); c.updateProjectionMatrix();
    G.uShadowMatrix.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
  }
  render(renderer, scene, casters) {
    G.uShadowOn.value = this.enabled ? 1 : 0;
    if (!this.enabled) return false;
    const saved = casters.map((m) => m.material);
    for (const m of casters) m.material = Array.isArray(m.material) ? m.material.map((x) => x.userData.depth || x) : m.material.userData.depth || m.material;
    renderer.setRenderTarget(this.target); renderer.setClearColor(0xffffff, 1); renderer.clear();
    const shadow = G.uShadowMap.value; G.uShadowMap.value = null; // 그리는 중인 맵을 읽지 않게
    renderer.render(scene, this.camera);
    G.uShadowMap.value = shadow;
    casters.forEach((m, i) => { m.material = saved[i]; });
    return true;
  }
}
