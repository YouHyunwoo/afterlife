// 월드 생성: 높이 노이즈 + 섬 마스크 → 물길 계산 → 바이옴 색·속성 격자.
// 격자 값은 hydro.js의 extractRivers 결과를 그대로 쓴다.
import * as THREE from 'three';
import { Perlin, smoothstep, clamp01, mulberry32 } from './noise.js';
import { extractRivers, NONE } from './hydro.js';

export const WORLD = { size: 120, n: 200, sea: 0 };

// 팔레트: Day01 After 캡처(C-after-hero)의 톤을 따른다. 채도 높은 풀녹색, 모래, 흙 절벽, 남색 바탕.
export const PAL = {
  sand: new THREE.Color(0xd9b77a),
  mud: new THREE.Color(0x7a5a3a),
  meadow: new THREE.Color(0x5f9a3a),
  forest: new THREE.Color(0x3f7a33),
  marsh: new THREE.Color(0x4f6e3a),
  dry: new THREE.Color(0x9a8a4e),
  rock: new THREE.Color(0x7d8794),
  snow: new THREE.Color(0xf2f6fa),
  bed: new THREE.Color(0x2f4a5a),
  soil: new THREE.Color(0x6a4029),
};

// 높이 함수: 도메인 워프 fBm(산지·구릉) + ridged(능선) → 섬 마스크로 가장자리를 바다로 덮는다.
export function heightAt(perlin, x, y, p) {
  const R = WORLD.size / 2;
  const r = Math.hypot(x, y) / R;
  const wob = perlin.fbm(x * 0.03 + 9.1, y * 0.03 - 3.7, 3) * 0.22;
  const mask = 1 - smoothstep(0.62, 0.98, r + wob); // 1 = 육지, 0 = 바다
  const base = perlin.warped(x * p.freq, y * p.freq, 1.8, 5) * 1.5;
  const ridge = perlin.ridged(x * p.freq * 1.7 + 30, y * p.freq * 1.7 - 12, 4) * p.ridge;
  let h = (base + ridge) - 0.25;
  h = h * mask - (1 - mask) * 1.6 + 0.0;
  return h * p.amp;
}

export function buildWorld(seed = 7, p = {}) {
  const params = { freq: 0.045, amp: 4.2, ridge: 0.9, threshold: 70, ...p };
  const { n, size, sea } = WORLD;
  const perlin = new Perlin(seed);
  const h = new Float32Array(n * n);
  const moist = new Float32Array(n * n);
  const mp = new Perlin(seed + 101);
  const half = size / 2;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = -half + (i / (n - 1)) * size;
      const y = -half + (j / (n - 1)) * size;
      h[j * n + i] = heightAt(perlin, x, y, params);
      moist[j * n + i] = mp.fbm(x * 0.05, y * 0.05, 4) * 0.5 + 0.5;
    }
  }
  const hy = extractRivers(h, n, sea, { threshold: params.threshold });
  return { params, perlin, mp, h, moist, ...hy, n, size, sea, rnd: mulberry32(seed * 13 + 1) };
}

// 셀 하나의 바이옴 색 (높이·습도·강 거리 기준)
export function biomeColor(w, i, out) {
  const { h, bed, water, river, moist, n } = w;
  const hh = bed[i];
  const x = i % n, y = (i - x) / n;
  const near = nearRiver(w, x, y);
  const m = moist[i];
  const wet = clamp01((m - 0.45) * 2.2 + near * 0.8);
  if (water[i] > NONE && water[i] - hh > 0.04) {
    out.copy(PAL.bed);
    return out;
  }
  if (hh < 0.18) out.copy(PAL.sand).lerp(PAL.mud, clamp01((0.18 - hh) * 2));
  else if (hh > 2.6) out.copy(PAL.rock);
  else if (hh > 1.6) out.copy(PAL.rock).lerp(PAL.dry, 0.3);
  else out.copy(PAL.meadow).lerp(PAL.forest, smoothstep(0.5, 0.85, wet));
  if (river[i]) out.lerp(PAL.mud, 0.5);
  if (wet > 0.7 && hh < 0.9 && hh > 0.2) out.lerp(PAL.marsh, 0.5);
  return out;
}

// 근처 강 여부 0~1 (격자 반경 3셀 안에 강 셀이 있는 비율)
function nearRiver(w, x, y) {
  let c = 0, t = 0;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= w.n || ny >= w.n) continue;
    t++; if (w.river[ny * w.n + nx]) c++;
  }
  return t ? c / t : 0;
}

// 쉐이더용 데이터 텍스처: R=하상, G=수면(없으면 -1e9), B=강 마스크, A=습도
export function worldDataTexture(w) {
  const data = new Float32Array(w.n * w.n * 4);
  for (let i = 0; i < w.n * w.n; i++) {
    data[i * 4] = w.bed[i];
    data[i * 4 + 1] = w.water[i] > NONE ? w.water[i] : NONE;
    data[i * 4 + 2] = w.river[i];
    data[i * 4 + 3] = w.moist[i];
  }
  const tex = new THREE.DataTexture(data, w.n, w.n, THREE.RGBAFormat, THREE.FloatType);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

// 지형 메시: 격자 정점에 하상 높이·바이옴 색·눈 마스크(경사·높이)를 넣는다.
export function buildTerrainGeometry(w) {
  const { n, size } = w;
  const geo = new THREE.PlaneGeometry(size, size, n - 1, n - 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const snow = new Float32Array(pos.count);
  const c = new THREE.Color();
  // PlaneGeometry 정점 순서는 rotateX 후에도 (i, j) 격자 순서가 같다(행 우선)
  for (let k = 0; k < pos.count; k++) {
    pos.setY(k, w.bed[k]);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal;
  for (let k = 0; k < pos.count; k++) {
    biomeColor(w, k, c);
    const v = 0.92 + (w.perlin.noise(pos.getX(k) * 0.4, pos.getZ(k) * 0.4) * 0.5 + 0.5) * 0.14;
    col[k * 3] = c.r * v; col[k * 3 + 1] = c.g * v; col[k * 3 + 2] = c.b * v;
    const up = nrm.getY(k);
    snow[k] = smoothstep(2.1, 2.7, w.bed[k]) * smoothstep(0.55, 0.85, up);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('snowMask', new THREE.BufferAttribute(snow, 1));
  return geo;
}

// 물 메시: 격자와 같은 정점에 수면 높이(wl)와 하상(bed)을 넣는다. 깊이는 프래그먼트에서 wl - bed.
export function buildWaterGeometry(w) {
  const { n, size } = w;
  const geo = new THREE.PlaneGeometry(size, size, n - 1, n - 1);
  geo.rotateX(-Math.PI / 2);
  const wl = new Float32Array(geo.attributes.position.count);
  const bed = new Float32Array(geo.attributes.position.count);
  const pos = geo.attributes.position;
  for (let k = 0; k < pos.count; k++) {
    const isWater = w.water[k] > NONE || w.h[k] <= w.sea;
    const level = isWater ? Math.max(w.water[k] > NONE ? w.water[k] : w.sea, w.sea) : -1000;
    // 물이 없는 정점은 하상 높이에 두고 wl을 낮게 해 프래그먼트에서 버린다(긴 세로 면이 생기지 않게).
    wl[k] = isWater ? level : -1000;
    bed[k] = w.bed[k];
    pos.setY(k, isWater ? level : w.bed[k]);
  }
  geo.setAttribute('wl', new THREE.BufferAttribute(wl, 1));
  geo.setAttribute('bed', new THREE.BufferAttribute(bed, 1));
  return geo;
}
