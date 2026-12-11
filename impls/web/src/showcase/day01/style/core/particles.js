// [C8] 빌보드 입자 묶음. 입자 전부를 사각형 하나씩 모아 한 번에 그린다(연기·흙먼지가 쓴다).
// 입자 색은 Unity 파티클처럼 선형 변환 없이 셰이더로 넘긴다(startColor 값 그대로).
import * as THREE from 'three';
import { chunk } from './chunk.js';
import { SPACE } from './space.js';
import { G } from './globals.js';
import { LAYER_TRANSPARENT } from './layers.js';

export const BILLBOARD_VERT = /* glsl */`
${chunk('BILLBOARD', [SPACE], '')}
attribute vec4 aParticle; // xyz 중심(three), w 크기
attribute vec4 aColor; attribute float aRotation;
varying vec2 vUv; varying vec3 vW; varying vec4 vColor;
void main() {
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec2 c = (uv - .5) * aParticle.w;
  float s = sin(aRotation), co = cos(aRotation);
  c = vec2(c.x * co - c.y * s, c.x * s + c.y * co);
  vec3 wt = aParticle.xyz + right * c.x + up * c.y;
  vW = toU(wt); vUv = uv; vColor = aColor;
  gl_Position = projectionMatrix * viewMatrix * vec4(wt, 1.);
}`;

// 조각 셰이더만 바꿔 입자 재질을 만든다(반투명, 깊이 쓰기 없음)
export function particleMaterial(fragmentShader, uniforms = {}) {
  return new THREE.ShaderMaterial({ uniforms: { ...G, ...uniforms }, vertexShader: BILLBOARD_VERT, fragmentShader, transparent: true, depthWrite: false });
}

// 곡선 키 보간(파티클 sizeOverLifetime·colorOverLifetime 대응)
export const curve = (keys) => (t) => {
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [a, va] = keys[i - 1], [b, vb] = keys[i]; return va + (vb - va) * ((t - a) / (b - a)); }
  return keys[keys.length - 1][1];
};

export class Particles {
  constructor(max, material) {
    this.max = max; this.items = [];
    const g = new THREE.BufferGeometry();
    this.aParticle = new Float32Array(max * 16); this.aColor = new Float32Array(max * 16); this.aRotation = new Float32Array(max * 4);
    const uv = new Float32Array(max * 8), pos = new Float32Array(max * 12), idx = [];
    for (let i = 0; i < max; i++) {
      uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8);
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aParticle', new THREE.BufferAttribute(this.aParticle, 4));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.aColor, 4));
    g.setAttribute('aRotation', new THREE.BufferAttribute(this.aRotation, 1));
    g.setIndex(idx); g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false; this.mesh.layers.set(LAYER_TRANSPARENT);
  }
  // p: { p: Vector3(three), v, life, size, color[4], rot, sizeCurve(k), alphaCurve(k) }
  emit(p) { if (this.items.length >= this.max) this.items.shift(); p.age = 0; this.items.push(p); }
  clear() { this.items = []; this.mesh.geometry.setDrawRange(0, 0); }
  update(dt, velocityAt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i]; p.age += dt;
      if (p.age >= p.life) { this.items.splice(i, 1); continue; }
      const v = velocityAt ? velocityAt(p) : p.v;
      p.p.addScaledVector(v, dt);
    }
    this.items.forEach((p, i) => {
      const k = p.age / p.life, size = p.size * p.sizeCurve(k), a = p.color[3] * p.alphaCurve(k);
      for (let c = 0; c < 4; c++) {
        this.aParticle.set([p.p.x, p.p.y, p.p.z, size], (i * 4 + c) * 4);
        this.aColor.set([p.color[0], p.color[1], p.color[2], a], (i * 4 + c) * 4);
        this.aRotation[i * 4 + c] = p.rot;
      }
    });
    const g = this.mesh.geometry;
    g.attributes.aParticle.needsUpdate = true; g.attributes.aColor.needsUpdate = true; g.attributes.aRotation.needsUpdate = true;
    g.setDrawRange(0, this.items.length * 6);
  }
}
