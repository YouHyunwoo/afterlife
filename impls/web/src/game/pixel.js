import * as THREE from 'three';

// 3D를 픽셀아트처럼 그린다(화면 기술 시험).
// 1) 낮은 해상도(화면의 1/px)로 색·깊이를 그리고, 2) 같은 해상도로 법선을 그린 뒤,
// 3) 깊이가 끊기는 곳은 어두운 외곽선, 법선이 꺾이는 모서리는 밝은 빛, 색은 몇 단계로 줄여 4) 최근접 확대로 화면에 올린다.
// 카메라는 낮은 해상도 픽셀 격자에 맞춰 움직여(스냅) 화면을 옮길 때 픽셀이 지글거리지 않게 한다.

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = `
#include <packing>
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tNormal;
uniform vec2 res;
uniform float cNear;
uniform float cFar;
uniform float levels;
uniform float outline;
uniform float highlight;
uniform float isOrtho;
varying vec2 vUv;

float viewZ(vec2 uv) {
  float z = texture2D(tDepth, uv).x;
  return isOrtho > 0.5 ? -orthographicDepthToViewZ(z, cNear, cFar) : -perspectiveDepthToViewZ(z, cNear, cFar);
}
// 원래 화면과 같은 색이 되게 정확한 sRGB 변환(처음엔 pow 2.2로 어림해 어두운 색이 더 어두웠다)
vec3 toSRGB(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 nrm(vec2 uv) { return texture2D(tNormal, uv).xyz * 2.0 - 1.0; }

void main() {
  vec2 px = 1.0 / res;
  vec4 col = texture2D(tColor, vUv);
  float d = viewZ(vUv);
  vec3 n = nrm(vUv);
  vec2 offs[4];
  offs[0] = vec2(px.x, 0.0); offs[1] = vec2(-px.x, 0.0); offs[2] = vec2(0.0, px.y); offs[3] = vec2(0.0, -px.y);
  float dEdge = 0.0;
  float nEdge = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vUv + offs[i];
    float dn = viewZ(o);
    // 이웃이 나보다 충분히 멀면, 나는 가까운 물체의 가장자리다 -> 외곽선
    dEdge += clamp((dn - d) / max(d, 1.0) * 14.0, 0.0, 1.0);
    // 깊이가 비슷한 이웃과 법선이 크게 다르고, 내가 더 앞(볼록한 모서리)이면 밝게
    vec3 nn = nrm(o);
    float bend = 1.0 - dot(n, nn);
    float front = step(dn, d + d * 0.02) * step(d, dn + d * 0.02);
    nEdge += bend * front * step(0.0, dot(n - nn, vec3(1.0, 1.0, 1.0)));
  }
  // 하늘(먼 곳)에는 선을 넣지 않는다
  float sky = step(0.9999, texture2D(tDepth, vUv).x);
  vec3 c = toSRGB(col.rgb);
  if (dEdge > 0.35 && sky < 0.5) c *= (1.0 - 0.55 * outline);
  else if (nEdge > 0.25 && sky < 0.5) c = c * (1.0 + 0.45 * highlight) + 0.03 * highlight;
  c = floor(c * levels + 0.5) / levels;
  gl_FragColor = vec4(c, 1.0);
}
`;

export class PixelPass {
  constructor(renderer) {
    this.renderer = renderer;
    this.px = 3;
    this.outline = 1;
    this.highlight = 1;
    this.levels = 24;
    this.colorRT = null;
    this.normalRT = null;
    this.normalMat = new THREE.MeshNormalMaterial();
    this.black = new THREE.Color(0x000000);
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        tColor: { value: null }, tDepth: { value: null }, tNormal: { value: null }, res: { value: new THREE.Vector2(1, 1) },
        cNear: { value: 0.5 }, cFar: { value: 400 }, isOrtho: { value: 0 }, levels: { value: 24 }, outline: { value: 1 }, highlight: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat));
    this.hidden = [];
  }

  ensure(w, h) {
    const lw = Math.max(1, Math.floor(w / this.px));
    const lh = Math.max(1, Math.floor(h / this.px));
    if (this.colorRT && this.colorRT.width === lw && this.colorRT.height === lh) return;
    this.colorRT?.dispose();
    this.normalRT?.dispose();
    const opt = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType };
    this.colorRT = new THREE.WebGLRenderTarget(lw, lh, opt);
    this.colorRT.depthTexture = new THREE.DepthTexture(lw, lh);
    this.colorRT.depthTexture.type = THREE.UnsignedIntType;
    this.normalRT = new THREE.WebGLRenderTarget(lw, lh, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.mat.uniforms.res.value.set(lw, lh);
  }

  // 카메라를 낮은 해상도 픽셀 격자에 맞춘다(되돌릴 위치를 돌려줌)
  snap(camera, lh) {
    const saved = camera.position.clone();
    let unit;
    if (camera.isOrthographicCamera) unit = (camera.top - camera.bottom) / camera.zoom / lh;
    else {
      const dist = camera.userData.snapDist;
      if (!dist) return saved;
      unit = (2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / lh;
    }
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const pr = camera.position.dot(right);
    const pu = camera.position.dot(up);
    camera.position.addScaledVector(right, Math.round(pr / unit) * unit - pr);
    camera.position.addScaledVector(up, Math.round(pu / unit) * unit - pu);
    camera.updateMatrixWorld();
    return saved;
  }

  render(scene, camera) {
    const r = this.renderer;
    const size = r.getSize(new THREE.Vector2());
    this.ensure(size.x, size.y);
    const saved = this.snap(camera, this.colorRT.height);
    // 1) 색과 깊이
    r.setRenderTarget(this.colorRT);
    r.render(scene, camera);
    // 2) 법선(반투명한 표시물·선은 빼고, 그림자 지도는 다시 그리지 않는다)
    this.hidden.length = 0;
    scene.traverseVisible((o) => {
      if (o.isLine || o.isPoints || (o.material && !Array.isArray(o.material) && o.material.transparent)) this.hidden.push(o);
    });
    for (const o of this.hidden) o.visible = false;
    const bg = scene.background;
    const fog = scene.fog;
    scene.background = this.black;
    scene.fog = null;
    scene.overrideMaterial = this.normalMat;
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.normalRT);
    r.render(scene, camera);
    r.shadowMap.autoUpdate = auto;
    scene.overrideMaterial = null;
    scene.background = bg;
    scene.fog = fog;
    for (const o of this.hidden) o.visible = true;
    // 3) 합성해서 화면으로
    const u = this.mat.uniforms;
    u.tColor.value = this.colorRT.texture;
    u.tDepth.value = this.colorRT.depthTexture;
    u.tNormal.value = this.normalRT.texture;
    u.cNear.value = camera.near;
    u.cFar.value = camera.far;
    u.isOrtho.value = camera.isOrthographicCamera ? 1 : 0;
    u.levels.value = this.levels;
    u.outline.value = this.outline;
    u.highlight.value = this.highlight;
    r.setRenderTarget(null);
    r.render(this.quadScene, this.quadCam);
    camera.position.copy(saved);
    camera.updateMatrixWorld();
  }

  dispose() {
    this.colorRT?.dispose();
    this.normalRT?.dispose();
    this.mat.dispose();
  }
}

// 원근 카메라와 같은 자리·방향·보이는 크기의 평행 투영 카메라로 맞춘다(픽셀아트는 원근 없이).
// dist: 카메라에서 보는 점까지 거리. 그 거리에서 원근 카메라가 보던 높이를 그대로 쓴다.
export function fitOrtho(ortho, persp, dist, aspect) {
  const h = dist * Math.tan(THREE.MathUtils.degToRad(persp.fov / 2));
  ortho.top = h;
  ortho.bottom = -h;
  ortho.left = -h * aspect;
  ortho.right = h * aspect;
  ortho.near = persp.near;
  ortho.far = persp.far;
  ortho.position.copy(persp.position);
  ortho.quaternion.copy(persp.quaternion);
  ortho.updateProjectionMatrix();
  ortho.updateMatrixWorld();
}
