// [C6] 화면 전체 패스 도구(블릿). 후처리 모듈(Bloom·시야 블러·출력)이 함께 쓴다.
import * as THREE from 'three';

export const FS_VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
export function pass(frag, uniforms = {}) {
  return new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });
}
export const rt = (w, h, type = THREE.HalfFloatType, filter = THREE.LinearFilter) => new THREE.WebGLRenderTarget(w, h, { type, minFilter: filter, magFilter: filter, depthBuffer: false, generateMipmaps: false });

export const COPY = /* glsl */`uniform sampler2D tSrc; varying vec2 vUv; void main() { gl_FragColor = texture2D(tSrc, vUv); }`;
export const DEPTH_COPY = /* glsl */`uniform sampler2D tDepth; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tDepth, vUv).r); }`;

// 화면 사각형 하나로 재질을 그린다. calls는 그리기 횟수(성능 표시용).
export class Blitter {
  constructor(renderer) {
    this.renderer = renderer; this.calls = 0;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  blit(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
    this.calls++;
  }
}
