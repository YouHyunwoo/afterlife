// [E6] 눈 덮개와 눈 깎임(SnowCapRenderer + SnowErosion.hlsl).
//   덮개   대상 메시의 윗면(법선 y ≥ .25, 소나무 잎은 .05)만 4분할해 두께 .085의 닫힌 눈 덩어리를 만든다.
//   깎임   타격 지점마다 (x,y,z,세기)를 32개까지 남긴다. 거리장 + 노이즈 두 겹으로 둘레가 들쭉날쭉하게 녹고,
//          덮개 정점은 남은 양만큼 안으로 들어가며, 셰이더는 95칸 해시로 가장자리를 점점이 지운다.
//   표면   눈 바이옴의 나무·바위 표면 자체도 윗면 기울기만큼 눈색(.87,.94,1)으로 덮는다(uSnow).
// 파편 쪽에는 깎인 자리의 덮개 면에서 표본을 뽑아 눈 파편으로 쓴다([X3] 파편).
import * as THREE from 'three';
import { chunk } from '../core/chunk.js';
import { lerp, smooth01, inverseLerp, clamp01 } from '../core/math.js';
import { LAYER_OPAQUE, LAYER_CASTER } from '../core/layers.js';

export const SNOW = chunk('SNOW', [], /* glsl */`
uniform vec4 uSnowHits[32]; uniform int uSnowHitCount;
float SnowHash(ivec3 c) {
  uint h = uint(c.x) * 73856093u ^ uint(c.y) * 19349663u ^ uint(c.z) * 83492791u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float(h & 65535u) / 65535.0;
}
float SnowNoise(vec3 p) {
  ivec3 c = ivec3(floor(p)); vec3 f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(SnowHash(c), SnowHash(c + ivec3(1, 0, 0)), f.x), mix(SnowHash(c + ivec3(0, 1, 0)), SnowHash(c + ivec3(1, 1, 0)), f.x), f.y),
    mix(mix(SnowHash(c + ivec3(0, 0, 1)), SnowHash(c + ivec3(1, 0, 1)), f.x), mix(SnowHash(c + ivec3(0, 1, 1)), SnowHash(c + ivec3(1, 1, 1)), f.x), f.y), f.z);
}
float SnowInfluence(vec3 local, vec3 hit) {
  float d = length((local - hit) * vec3(1, .88, 1.08)) + (SnowNoise(local * 8. + hit * 3.) - .5) * .16 + (SnowNoise(local * 23.) - .5) * .045;
  return 1. - smoothstep(.08, .44, d);
}
bool SnowClipped(vec3 local, float remaining) {
  float coverage = smoothstep(.025, .40, remaining);
  return coverage - (.015 + .97 * SnowHash(ivec3(floor(local * 95.)))) < 0.;
}
// 타격으로 남은 눈의 비율(1 = 그대로)
float SnowRemaining(vec3 local) {
  float r = 1.;
  for (int h = 0; h < 32; h++) { if (h >= uSnowHitCount) break; r *= 1. - uSnowHits[h].w * SnowInfluence(local, uSnowHits[h].xyz); }
  return r;
}
`);

// 대상마다 따로 갖는 값(MaterialPropertyBlock)
export const snowUniforms = () => ({
  uSnowHits: { value: Array.from({ length: 32 }, () => new THREE.Vector4()) }, uSnowHitCount: { value: 0 },
  uSnowWorldToLocal: { value: new THREE.Matrix4() },
  uLeafSnow: { value: 0 }, uLeafSnowPine: { value: 0 }, // [E5] 잎 카드의 눈
});

// SnowErosion (C#과 같은 정수 해시) — CPU 쪽 판정(덮개 정점·파편 표본)
function snowHash(x, y, z) {
  let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
  h = Math.imul((h ^ (h >>> 13)) >>> 0, 1274126177) >>> 0;
  return (h & 65535) / 65535;
}
function snowNoise(px, py, pz) {
  const x = Math.floor(px), y = Math.floor(py), z = Math.floor(pz);
  let fx = px - x, fy = py - y, fz = pz - z;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const L = lerp;
  return L(L(L(snowHash(x, y, z), snowHash(x + 1, y, z), fx), L(snowHash(x, y + 1, z), snowHash(x + 1, y + 1, z), fx), fy),
    L(L(snowHash(x, y, z + 1), snowHash(x + 1, y, z + 1), fx), L(snowHash(x, y + 1, z + 1), snowHash(x + 1, y + 1, z + 1), fx), fy), fz);
}
export function snowInfluence(l, h) {
  const dx = l.x - h.x, dy = (l.y - h.y) * 0.88, dz = (l.z - h.z) * 1.08;
  const d = Math.hypot(dx, dy, dz) + (snowNoise(l.x * 8 + h.x * 3, l.y * 8 + h.y * 3, l.z * 8 + h.z * 3) - 0.5) * 0.16 + (snowNoise(l.x * 23, l.y * 23, l.z * 23) - 0.5) * 0.045;
  return 1 - smooth01(inverseLerp(0.08, 0.44, d));
}
export function snowVisible(l, remaining) {
  const coverage = smooth01(inverseLerp(0.025, 0.4, remaining));
  return coverage >= 0.015 + 0.97 * snowHash(Math.floor(l.x * 95), Math.floor(l.y * 95), Math.floor(l.z * 95));
}

// SnowCapRenderer: 윗면만 4분할해 두께 .085의 닫힌 눈 덩어리를 만든다.
// target: { root, hasSnow, snowRemaining(world), snowVisible(world) }, material: 눈 껍질 재질(snowShell)
export class SnowCap {
  constructor(source, target, pine, material) {
    this.target = target; this.source = source;
    const g = source.geometry, P = g.attributes.position, C = g.attributes.aColor, N = g.attributes.normal, I = g.index.array;
    const positions = [], normals = [], colors = [], indices = [], welded = new Map();
    const add = (p, n, c) => {
      const key = `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)},${Math.round(p.z * 1e5)}`;
      const old = welded.get(key);
      if (old !== undefined) { normals[old].add(n); return old; }
      const i = positions.length; welded.set(key, i); positions.push(p.clone()); normals.push(n.clone()); colors.push(c); return i;
    };
    const triangle = (a, b, c, ca, cb, cc) => {
      const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      if (n.lengthSq() < 0.5) return;
      indices.push(add(a, n, ca), add(b, n, cb), add(c, n, cc));
    };
    const nm = new THREE.Matrix3().getNormalMatrix(source.matrixWorld);
    const leaf = (c) => c[1] >= c[0] * 1.1 && c[1] >= c[2] * 1.05;
    const col = (i) => [C.getX(i), C.getY(i), C.getZ(i), C.getW(i)];
    const mid = (x, y) => x.map((_, k) => (x[k] + y[k]) * 0.5);
    for (let t = 0; t < I.length; t += 3) {
      const ia = I[t], ib = I[t + 1], ic = I[t + 2];
      const a = new THREE.Vector3().fromBufferAttribute(P, ia), b = new THREE.Vector3().fromBufferAttribute(P, ib), c = new THREE.Vector3().fromBufferAttribute(P, ic);
      const ca = col(ia), cb = col(ib), cc = col(ic);
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      if (N) { const s = new THREE.Vector3().fromBufferAttribute(N, ia).add(new THREE.Vector3().fromBufferAttribute(N, ib)).add(new THREE.Vector3().fromBufferAttribute(N, ic)); if (face.dot(s) < 0) face.negate(); }
      const wn = face.clone().applyMatrix3(nm).normalize();
      if (wn.y < (pine && leaf(ca) && leaf(cb) && leaf(cc) ? 0.05 : 0.25)) continue;
      const ab = a.clone().add(b).multiplyScalar(0.5), bc = b.clone().add(c).multiplyScalar(0.5), ac = a.clone().add(c).multiplyScalar(0.5);
      const cab = mid(ca, cb), cbc = mid(cb, cc), cac = mid(ca, cc);
      triangle(a, ab, ac, ca, cab, cac); triangle(ab, b, bc, cab, cb, cbc);
      triangle(ac, bc, c, cac, cbc, cc); triangle(ab, bc, ac, cab, cbc, cac);
    }
    if (!positions.length) return;
    const count = positions.length;
    this.base = positions; this.count = count;
    const inv = source.matrixWorld.clone().invert();
    const invLinear = new THREE.Matrix3().setFromMatrix4(inv);
    this.offset = normals.map((n) => n.clone().applyMatrix3(nm).normalize().multiplyScalar(0.085).applyMatrix3(invLinear));
    const edges = new Map();
    const edge = (a, b) => { const k = Math.min(a, b) + '_' + Math.max(a, b); const e = edges.get(k); edges.set(k, { a, b, n: (e ? e.n : 0) + 1 }); };
    this.topCount = indices.length;
    for (let i = 0; i < this.topCount; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      edge(a, b); edge(b, c); edge(c, a);
      indices.push(c + count, b + count, a + count);
    }
    for (const e of edges.values()) if (e.n === 1) indices.push(e.b, e.a, e.a + count, e.b, e.a + count, e.b + count);
    const geo = new THREE.BufferGeometry();
    this.positions = new Float32Array(count * 2 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 2 * 3), 3));
    const cArr = new Float32Array(count * 2 * 4);
    colors.forEach((c, i) => { cArr.set(c, i * 4); cArr.set(c, (i + count) * 4); });
    geo.setAttribute('aColor', new THREE.BufferAttribute(cArr, 4));
    geo.setIndex(indices);
    this.indices = indices;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.name = 'SnowCap'; this.mesh.userData.snowCap = true; this.mesh.userData.target = target;
    this.mesh.layers.set(LAYER_OPAQUE); this.mesh.layers.enable(LAYER_CASTER);
    source.add(this.mesh);
    this.refresh();
  }
  refresh() {
    if (!this.mesh) return;
    this.mesh.visible = this.target.hasSnow;
    const w = new THREE.Vector3();
    this.source.updateMatrixWorld(true);
    for (let i = 0; i < this.count; i++) {
      const b = this.base[i], o = this.offset[i];
      w.copy(b).applyMatrix4(this.source.matrixWorld);
      const r = this.target.snowRemaining(w);
      this.positions.set([b.x + o.x * r, b.y + o.y * r, b.z + o.z * r], i * 3);
      this.positions.set([b.x - o.x * 0.04, b.y - o.y * 0.04, b.z - o.z * 0.04], (i + this.count) * 3);
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true; g.computeVertexNormals(); g.computeBoundingSphere();
  }
  // 타격 지점 주변 윗면 표본(눈 파편 후보)
  collectSamples(hit, out, time) {
    if (!this.mesh || !this.mesh.visible) return;
    const visual = this.target.root;
    const localHit = visual.worldToLocal(hit.clone());
    const M = this.mesh.matrixWorld;
    const p = (i) => new THREE.Vector3(this.positions[i * 3], this.positions[i * 3 + 1], this.positions[i * 3 + 2]).applyMatrix4(M);
    for (let i = 0; i < this.topCount; i += 3) {
      const a = p(this.indices[i]), b = p(this.indices[i + 1]), c = p(this.indices[i + 2]);
      const area = b.clone().sub(a).cross(c.clone().sub(a)).length() * 0.5;
      if (area < 0.000001) continue;
      for (let s = 0; s < 12; s++) {
        const rep = (x) => x - Math.floor(x);
        const u = Math.sqrt(rep((s + 1) * 0.618034 + i * 0.137)), v = rep((s + 1) * 0.414214 + i * 0.071);
        const point = a.clone().multiplyScalar(1 - u).add(b.clone().multiplyScalar(u * (1 - v))).add(c.clone().multiplyScalar(u * v));
        if (visual.worldToLocal(point.clone()).distanceToSquared(localHit) > 0.49) continue;
        const before = this.target.snowRemaining(point);
        if (!this.target.snowVisible(point)) continue;
        const rendered = point.clone();
        rendered.x += Math.sin(time * 1.6 + point.z * 1.7 + point.x) * 0.025 * clamp01(point.y * 2);
        out.push({ position: rendered, mask: point, before, weight: area / 12 });
      }
    }
  }
}
