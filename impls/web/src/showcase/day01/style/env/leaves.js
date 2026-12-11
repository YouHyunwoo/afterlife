// [E5] 잎 카드(LeafGeometry + LeafCardsPass.hlsl): 나무 수관의 초록 면 위에 작은 잎 스프라이트 카드를 뿌린다.
//   배치   초록 정점색 면의 넓이에 비례해 1m²당 200장(대상마다 최대 2000), 같은 자리 겹침은 버린다.
//   모양   카메라를 보는 카드(.12~.22)를 개체마다 회전(G로 끔)하고, 면 법선 쪽으로 .018 띄운다.
//   흔들림 [E1] 바람 + 개체 위상 사인. 끝(uv.y)이 더 많이 움직인다.
//   눈     눈 바이옴에서는 위를 보는 카드 끝에 눈을 얹고, [E6] 깎임을 그대로 따른다.
//   대상 값([X1] 강조·번쩍임, [X4] 사라짐)을 나무 메시와 함께 쓴다.
import * as THREE from 'three';
import { G } from '../core/globals.js';
import { SPACE } from '../core/space.js';
import { NetRandom } from '../core/random.js';
import { LAYER_OPAQUE } from '../core/layers.js';
import { WIND } from './wind.js';
import { SNOW } from './snow-cap.js';
import { TOON } from '../light/toon.js';
import { NIGHT } from '../light/night.js';
import { REMOVAL } from '../hit/dissolve.js';
import { HIT_TINT } from '../hit/hit-motion.js';

const LEAF_VERT = /* glsl */`
${SPACE}
${WIND}
${REMOVAL}
attribute vec4 aSize; attribute vec4 aColor;
uniform float uLeafRotationVariation;
uniform mat4 uSnowWorldToLocal;
varying vec3 vW; varying vec3 vWT; varying vec2 vUv; varying vec3 vN; varying vec3 vColor; varying vec3 vSnowLocal; varying float vExposure; varying float vRemoval;
void main() {
  vRemoval = DissolveVisibility(position, uDissolveScale, uDissolve);
  vec4 at = modelMatrix * vec4(position, 1.);
  vec3 anchor = toU(at.xyz);
  vec3 n = dirU(normalize(transpose(inverse(mat3(modelMatrix))) * normal));
  vec3 right = normalize(uCamRightU), up = normalize(uCamUpU);
  float angle = aSize.z;
  float rotation = angle * uLeafRotationVariation;
  vec3 rr = right * cos(rotation) + up * sin(rotation);
  up = -right * sin(rotation) + up * cos(rotation); right = rr;
  float wave = sin(uWind.z * 2.7 + angle * 2.) * .014;
  vec2 flow = WindAt(anchor);
  vec3 W = anchor + n * .018 + right * ((uv.x - .5) * aSize.x + wave * uv.y) + up * (uv.y * aSize.y + wave * uv.y * .3);
  W.xz += flow * (.025 * sat(anchor.y * 2.) + .06 * uv.y);
  vExposure = aSize.w;
  vSnowLocal = (uSnowWorldToLocal * at).xyz;
  vW = W; vWT = fromU(W); vUv = uv; vN = n; vColor = SRGBToLinear(aColor.rgb);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWT, 1.);
}`;
const LEAF_FRAG = /* glsl */`
${SPACE}
${TOON}
${NIGHT}
${SNOW}
${REMOVAL}
${HIT_TINT}
uniform sampler2D uLeaf; uniform float uLeafSnow, uLeafSnowPine;
varying vec3 vW; varying vec3 vWT; varying vec2 vUv; varying vec3 vN; varying vec3 vColor; varying vec3 vSnowLocal; varying float vExposure; varying float vRemoval;
void main() {
  if (vRemoval < 0.) discard;
  if (SinkClipped(vW.y)) discard;
  float snow = uLeafSnow * vExposure * SnowRemaining(vSnowLocal);
  float leafAlpha = texture2D(uLeaf, (vec2(1, 4) + vUv * vec2(14, 9)) / 16.).a;
  vec2 snowUV = vUv - vec2(0, .10 * snow);
  float snowAlpha = texture2D(uLeaf, (vec2(1, 4) + snowUV * vec2(14, 9)) / 16.).a;
  float coverage = smoothstep(.05, .45, snow) * mix(smoothstep(.12, .55, vUv.y), 1., uLeafSnowPine);
  if (max(leafAlpha, snowAlpha * coverage) - .5 < 0.) discard;
  vec3 tint = mix(vColor, vec3(.87, .94, 1), coverage * sat(snowAlpha + leafAlpha));
  vec3 color = ToonLit(tint, ToonShade(normalize(vN), 0.), 1.);
  color = HitFlash(HoverHighlight(color));
  gl_FragColor = vec4(SurfaceLighting(color, vW, 0.), 1);
}`;
export function leafMaterial(texture, target) {
  return new THREE.ShaderMaterial({
    uniforms: { ...G, uLeaf: { value: texture }, uLeafRotationVariation: { value: 1 }, uDissolveScale: { value: 3.5 }, ...target },
    vertexShader: LEAF_VERT, fragmentShader: LEAF_FRAG, side: THREE.DoubleSide,
  });
}


// LeafGeometry.Calculate: 대상 하나의 초록 수관 면에서 카드 위치를 뽑는다(대상마다 Random(91823) 새로 시작)
export function buildLeaves(target, texture, maxCards = 2000) {
  const surfaces = target.meshes.filter((m) => !m.userData.snowCap && m.geometry.attributes.aColor);
  const green = (c) => !(c[1] < c[0] * 1.08 || c[1] < c[2] * 1.05);
  const random = new NetRandom(91823);
  const tri = (m, t) => { const I = m.geometry.index.array; return [I[t], I[t + 1], I[t + 2]]; };
  const P = (m, i) => new THREE.Vector3().fromBufferAttribute(m.geometry.attributes.position, i);
  const Cl = (m, i) => { const a = m.geometry.attributes.aColor; return [a.getX(i), a.getY(i), a.getZ(i), a.getW(i)]; };
  const avg = (a, b, c) => a.map((_, k) => (a[k] + b[k] + c[k]) / 3);
  target.root.updateMatrixWorld(true);
  let totalArea = 0;
  const worldArea = (m, a, b, c) => { const M = m.matrixWorld; const A = a.clone().applyMatrix4(M), B = b.clone().applyMatrix4(M), C = c.clone().applyMatrix4(M); return B.sub(A).cross(C.sub(A)).length() * 0.5; };
  for (const m of surfaces) { const I = m.geometry.index.array; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = tri(m, t); if (!green(avg(Cl(m, a), Cl(m, b), Cl(m, c)))) continue; totalArea += worldArea(m, P(m, a), P(m, b), P(m, c)); } }
  const budget = Math.min(Math.max(0, maxCards), Math.round(totalArea * 200));
  let cumulative = 0, allocated = 0, count = 0;
  const occupied = [];
  const meshes = [];
  const material = leafMaterial(texture, target.uniforms);
  for (const m of surfaces) {
    const pos = [], nrm = [], col = [], uv = [], size = [], idx = [];
    const I = m.geometry.index.array, N = m.geometry.attributes.normal;
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = tri(m, t);
      const ca = Cl(m, a), cb = Cl(m, b), cc = Cl(m, c);
      if (!green(avg(ca, cb, cc))) continue;
      const va = P(m, a), vb = P(m, b), vc = P(m, c);
      cumulative += worldArea(m, va, vb, vc);
      const through = totalArea > 0 ? Math.min(budget, Math.round(cumulative / totalArea * budget)) : 0;
      const n = through - allocated; allocated = through;
      const normal = vb.clone().sub(va).cross(vc.clone().sub(va)).normalize();
      if (N) { const imp = new THREE.Vector3().fromBufferAttribute(N, a).add(new THREE.Vector3().fromBufferAttribute(N, b)).add(new THREE.Vector3().fromBufferAttribute(N, c)); if (normal.dot(imp) < 0) normal.negate(); }
      for (let j = 0; j < n; j++) {
        const u = Math.sqrt(random.nextFloat()), v = random.nextFloat();
        const anchor = va.clone().multiplyScalar(1 - u).add(vb.clone().multiplyScalar(u * (1 - v))).add(vc.clone().multiplyScalar(u * v));
        const wa = anchor.clone().applyMatrix4(m.matrixWorld);
        if (occupied.some((o) => o.distanceToSquared(wa) < 0.000001)) continue;
        occupied.push(wa);
        const color = ca.map((_, k) => ca[k] * (1 - u) + cb[k] * (u * (1 - v)) + cc[k] * (u * v));
        const s = 0.12 + random.nextFloat() * 0.10, phase = random.nextFloat() * 6.283;
        const snow = normal.clone().applyMatrix3(normalMatrix).normalize().y > 0.05 ? 1 : 0;
        const start = pos.length / 3;
        for (let k = 0; k < 4; k++) {
          pos.push(anchor.x, anchor.y, anchor.z); nrm.push(normal.x, normal.y, normal.z); col.push(...color);
          uv.push(k === 1 || k === 2 ? 1 : 0, k >= 2 ? 1 : 0); size.push(s, s * 0.8, phase, snow);
        }
        idx.push(start, start + 1, start + 2, start, start + 2, start + 3); count++;
      }
    }
    if (!pos.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 4));
    g.setIndex(idx);
    g.computeBoundingSphere(); g.boundingSphere.radius += 1;
    const mesh = new THREE.Mesh(g, material);
    mesh.name = 'SurfaceLeafCards'; mesh.layers.set(LAYER_OPAQUE); mesh.userData.leafSource = m;
    m.add(mesh);
    meshes.push(mesh);
  }
  return { meshes, count, material };
}
