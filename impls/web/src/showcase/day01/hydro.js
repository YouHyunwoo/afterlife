// 물길 계산: 웅덩이 채우기(Priority-Flood) → D8 흐름 방향 → 흐름 누적 → 강 마스크 → 하상 깎기.
// 입력: 높이 격자(N×N, 인덱스 = y*N + x). 출력: 하상 높이, 수면 높이(없으면 NONE), 강 마스크.

export const NONE = -1e9;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// 최소 힙(우선순위, 인덱스)
class MinHeap {
  constructor() { this.k = []; this.v = []; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= key) break;
      k[i] = k[p]; v[i] = v[p]; i = p;
    }
    k[i] = key; v[i] = val;
  }
  pop() {
    const k = this.k, v = this.v;
    const topV = v[0];
    const lastK = k.pop(), lastV = v.pop();
    if (k.length) {
      let i = 0;
      const n = k.length;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= lastK) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = lastK; v[i] = lastV;
    }
    return topV;
  }
  get size() { return this.k.length; }
}

// 웅덩이 채우기: 가장자리와 바다(해수면 아래)를 출구로 두고, 안쪽 웅덩이는 넘치는 높이까지 채운다.
export function fillDepressions(h, N, sea) {
  const filled = Float32Array.from(h);
  const closed = new Uint8Array(N * N);
  const heap = new MinHeap();
  const push = (i) => { closed[i] = 1; heap.push(filled[i], i); };
  for (let x = 0; x < N; x++) { push(x); push((N - 1) * N + x); }
  for (let y = 1; y < N - 1; y++) { push(y * N); push(y * N + N - 1); }
  for (let i = 0; i < N * N; i++) if (!closed[i] && h[i] <= sea) push(i);
  while (heap.size) {
    const c = heap.pop();
    const cx = c % N, cy = (c - cx) / N;
    for (const [dx, dy] of DIRS.slice(0, 4)) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const n = ny * N + nx;
      if (closed[n]) continue;
      closed[n] = 1;
      // 평평한 구간에 미세한 경사를 준다(흐름 방향이 한쪽으로 정해지도록)
      filled[n] = Math.max(h[n], filled[c] + 1e-4);
      heap.push(filled[n], n);
    }
  }
  return filled;
}

// D8: 가장 가파르게 내려가는 이웃. 없으면 -1(출구).
export function flowDirections(f, N) {
  const dir = new Int32Array(N * N).fill(-1);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      let best = 0, bj = -1;
      for (let j = 0; j < 8; j++) {
        const [dx, dy] = DIRS[j];
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
        const slope = (f[i] - f[ny * N + nx]) / (dx && dy ? Math.SQRT2 : 1);
        if (slope > best) { best = slope; bj = j; }
      }
      if (bj >= 0) dir[i] = (y + DIRS[bj][1]) * N + (x + DIRS[bj][0]);
    }
  }
  return dir;
}

// 흐름 누적: 높은 셀부터 아래 셀로 면적(셀 수)을 넘긴다.
export function flowAccumulation(f, dir, N) {
  const order = Array.from({ length: N * N }, (_, i) => i).sort((a, b) => f[b] - f[a]);
  const acc = new Float32Array(N * N).fill(1);
  for (const i of order) {
    const d = dir[i];
    if (d >= 0) acc[d] += acc[i];
  }
  return acc;
}

// 강 마스크와 수면, 하상 깎기.
// threshold: 누적이 이 값 이상이고 육지인 셀은 강. 깊이는 로그 누적에 비례(완만한 침식 근사).
export function extractRivers(h, N, sea, opt = {}) {
  const { threshold = 60, depth = 0.22, depthGain = 0.09 } = opt;
  const f = fillDepressions(h, N, sea);
  const dir = flowDirections(f, N);
  const acc = flowAccumulation(f, dir, N);
  const bed = Float32Array.from(h);
  const water = new Float32Array(N * N).fill(NONE);
  const river = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) {
    if (f[i] > sea && f[i] > h[i] + 1e-3) {
      // 웅덩이(호수): 채운 높이까지 물
      water[i] = f[i];
    }
    if (h[i] > sea && acc[i] >= threshold) {
      river[i] = 1;
      water[i] = f[i];
      const d = depth + depthGain * Math.log(acc[i] / threshold + 1);
      bed[i] = Math.min(h[i], f[i] - d);
    }
  }
  return { filled: f, dir, acc, bed, water, river };
}
