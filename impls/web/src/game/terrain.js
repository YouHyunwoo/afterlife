import * as THREE from 'three';

// 값 잡음(value noise)과 겹친 잡음(fBm). 씨앗 rng로 만들어 같은 씨앗이면 같은 땅
function makeNoise(rnd) {
  const P = new Uint8Array(512);
  const V = new Float32Array(256);
  const perm = [];
  for (let i = 0; i < 256; i++) perm.push(i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) P[i] = perm[i & 255];
  for (let i = 0; i < 256; i++) V[i] = rnd() * 2 - 1;
  const at = (x, y) => V[P[P[x & 255] + (y & 255)]];
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const noise = (x, y) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const u = fade(x - xi);
    const v = fade(y - yi);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
    return a + (b - a) * v;
  };
  const fbm = (x, y, oct = 4) => {
    let s = 0;
    let amp = 1;
    let norm = 0;
    let f = 1;
    for (let o = 0; o < oct; o++) { s += noise(x * f + o * 17.3, y * f + o * 9.1) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
    return s / norm;
  };
  return { noise, fbm };
}

// 무작위 지형(P15): 칸마다 평지(지나감) 또는 산·절벽(못 지나감). 적·시민·병사는 칸 길찾기로 돌아간다.
// 손길은 영혼이라 지형과 상관없이 떠다닌다.
export class Terrain {
  constructor(g) {
    this.g = g;
    const p = g.p;
    this.cell = p.terrainCell || 2;
    this.n = Math.round(g.world.mapSize / this.cell);
    this.half = g.world.half;
    this.block = new Uint8Array(this.n * this.n);
    // 84번: 높낮이 땅(평면을 구부림). 완만한 언덕은 지나가고 건물·바이옴도 놓는다. 가파른 곳(절벽)만 막힌다.
    this.heightOn = !!p.terrainHeight;
    if (this.heightOn) { if (p.terrainNatural) this.generateNatural(); else this.generateHeight(); this.buildHeight(); }
    else { this.generate(); this.build(); }
  }

  hIdx(i, j) { return j * (this.n + 1) + i; }

  // 땅 높이: 그려진 삼각형 면 그대로(이중 선형으로 섞으면 비탈에서 몸이 땅에 묻히거나 뜬다)
  heightAt(x, z) {
    if (!this.H) return 0;
    const n = this.n;
    const u = Math.min(n - 1e-4, Math.max(0, (x + this.half) / this.cell));
    const v = Math.min(n - 1e-4, Math.max(0, (z + this.half) / this.cell));
    const i = Math.floor(u);
    const j = Math.floor(v);
    const fu = u - i;
    const fv = v - j;
    const H = this.H;
    const h10 = H[this.hIdx(i + 1, j)];
    const h01 = H[this.hIdx(i, j + 1)];
    // buildHeight의 두 삼각형: (00,01,10)과 (10,01,11), 대각선은 10-01
    if (fu + fv <= 1) { const h00 = H[this.hIdx(i, j)]; return h00 + (h10 - h00) * fu + (h01 - h00) * fv; }
    const h11 = H[this.hIdx(i + 1, j + 1)];
    return h11 + (h01 - h11) * (1 - fu) + (h10 - h11) * (1 - fv);
  }

  generateHeight() {
    const g = this.g;
    const p = g.p;
    const n = this.n;
    const rnd = () => g.rng();
    const H = (this.H = new Float32Array((n + 1) * (n + 1)));
    const mid = n / 2;
    const clear = (p.terrainClear || 10) / this.cell;
    const ss = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
    const hIn = (i, j) => i >= 0 && j >= 0 && i <= n && j <= n;
    // bump: 가운데가 평평하고 가장자리가 비탈인 둔덕. sharp가 클수록 비탈이 가파르다(절벽)
    const bump = (ci, cj, r, h, sharp, rough = 0) => {
      for (let j = Math.max(0, Math.floor(cj - r - 1)); j <= Math.min(n, Math.ceil(cj + r + 1)); j++) {
        for (let i = Math.max(0, Math.floor(ci - r - 1)); i <= Math.min(n, Math.ceil(ci + r + 1)); i++) {
          const d = Math.hypot(i - ci, j - cj);
          let v = h * ss((1 - d / r) * sharp);
          if (rough && v > 1.5) v += (rnd() - 0.3) * rough; // 산은 울퉁불퉁해서 어디도 오를 수 없다
          const k = this.hIdx(i, j);
          if (v > H[k]) H[k] = v;
        }
      }
    };
    const away = (minD) => {
      const a = rnd() * Math.PI * 2;
      const dist = minD + rnd() * (mid - minD - 2);
      return [mid + Math.cos(a) * dist, mid + Math.sin(a) * dist, a];
    };
    // 1) 완만한 언덕(오르내림, 낮음)
    for (let k = 0; k < (p.terrainHills ?? 8); k++) { const [ci, cj] = away(clear + 3); bump(ci, cj, 4 + rnd() * 4, 1 + rnd() * 1.2, 1.4); }
    // 2) 산맥: 높은 산이 줄지어 이어진 완전한 산악(못 오름)
    for (let k = 0; k < (p.terrainRanges ?? 3); k++) {
      let [ci, cj, a] = away(clear + 7);
      a += Math.PI / 2 + (rnd() - 0.5);
      const len = 4 + Math.floor(rnd() * 4);
      for (let t = 0; t < len; t++) {
        bump(ci, cj, 3.5 + rnd() * 3, 7 + rnd() * 3, 2.6, 1.8);
        a += (rnd() - 0.5) * 0.7;
        ci += Math.cos(a) * 3.2;
        cj += Math.sin(a) * 3.2;
      }
    }
    // 홀로 선 높은 산
    for (let k = 0; k < (p.terrainBlobs ?? 3); k++) { const [ci, cj] = away(clear + 6); bump(ci, cj, 3 + rnd() * 2.5, 6 + rnd() * 3, 2.6, 1.8); }
    // 3) 높은 대지: 둘레는 절벽, 비탈길(1~2개)로만 오른다
    this.ramps = [];
    this.rampCell = new Uint8Array(n * n);
    for (let k = 0; k < (p.terrainPlateaus ?? 5); k++) {
      const [ci, cj] = away(clear + 5);
      const r = 4 + rnd() * 3;
      const h = 3.2 + rnd() * 2.3;
      bump(ci, cj, r, h, 5);
      const nr = rnd() < 0.5 ? 1 : 2;
      const a0 = Math.atan2(mid - cj, mid - ci) + (rnd() - 0.5) * 1.2; // 첫 비탈길은 마을 쪽으로
      for (let q = 0; q < nr; q++) {
        const a = a0 + q * (Math.PI * (0.7 + rnd() * 0.6));
        const t0 = r * 0.55;
        const t1 = r + Math.ceil(h / 0.7) + 1;
        const w = 1.4;
        const dx = Math.cos(a);
        const dz = Math.sin(a);
        for (let jj = Math.floor(cj - t1 - 3); jj <= cj + t1 + 3; jj++) {
          for (let ii = Math.floor(ci - t1 - 3); ii <= ci + t1 + 3; ii++) {
            if (!hIn(ii, jj)) continue;
            const ox = ii - ci;
            const oz = jj - cj;
            const t = ox * dx + oz * dz;
            const perp = Math.abs(-ox * dz + oz * dx);
            if (t < t0 || t > t1 || perp > w) continue;
            H[this.hIdx(ii, jj)] = h * ((t1 - t) / (t1 - t0));
            if (ii < n && jj < n) this.rampCell[this.idx(ii, jj)] = 1;
          }
        }
        this.ramps.push({ ci, cj, a, t0, t1 });
      }
    }
    // 4) 마을을 두른 산맥 고리와, 고리를 뚫고 바깥까지 이어지는 길 여러 갈래(84번 8절)
    //    길목(고리의 틈)이 막는 자리가 되고, 길 바깥은 자원이 많은 들판이다.
    this.paths = [];
    this.pathCell = new Uint8Array(n * n);
    const np = p.terrainPaths || 0;
    if (np) {
      const ringR = (p.terrainRing || 34) / this.cell;
      this.ringR = ringR * this.cell;
      const base = rnd() * Math.PI * 2;
      const angs = [];
      for (let k = 0; k < np; k++) angs.push(base + (k / np) * Math.PI * 2 + (rnd() - 0.5) * (Math.PI / np) * 0.6);
      const gap = 3.2 / ringR; // 틈의 반너비(라디안)
      const steps = Math.ceil(Math.PI * 2 * ringR / 2.2);
      for (let s = 0; s < steps; s++) {
        const a = (s / steps) * Math.PI * 2;
        if (angs.some((q) => Math.abs(Math.atan2(Math.sin(a - q), Math.cos(a - q))) < gap)) continue;
        const rr = ringR + (rnd() - 0.5) * 2.5;
        bump(mid + Math.cos(a) * rr, mid + Math.sin(a) * rr, 2.6 + rnd() * 1.4, 7 + rnd() * 2.5, 2.6, 1.8);
      }
      // 길: 마을에서 맵 끝까지 구불구불, 너비 약 4칸을 낮게 편다
      for (const a0 of angs) {
        let a = a0;
        let ci = mid;
        let cj = mid;
        const pts = [];
        while (ci > 1 && cj > 1 && ci < n - 1 && cj < n - 1) {
          for (let jj = Math.floor(cj - 3); jj <= cj + 3; jj++) {
            for (let ii = Math.floor(ci - 3); ii <= ci + 3; ii++) {
              if (!hIn(ii, jj)) continue;
              const d = Math.hypot(ii - ci, jj - cj);
              if (d > 2.6) continue;
              const k = this.hIdx(ii, jj);
              H[k] = Math.min(H[k], 0.25 + d * 0.15);
              if (d <= 1.6 && ii < n && jj < n) this.pathCell[this.idx(ii, jj)] = 1;
            }
          }
          pts.push({ x: -this.half + ci * this.cell, z: -this.half + cj * this.cell });
          const r = Math.hypot(ci - mid, cj - mid);
          // 고리를 지날 때는 곧게(틈과 맞게), 바깥에서는 조금 구불구불
          if (r > ringR + 4) a += (rnd() - 0.5) * 0.5;
          a += Math.atan2(Math.sin(a0 - a), Math.cos(a0 - a)) * 0.15;
          ci += Math.cos(a);
          cj += Math.sin(a);
        }
        this.paths.push(pts);
      }
    }
    // 마을 둘레는 평평하게
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) H[this.hIdx(i, j)] *= ss((Math.hypot(i - mid, j - mid) - clear) / 3);
    this.markSteep();
    // 마을에서 닿지 않는 곳은 막는다(산 꼭대기 등)
    const c0 = Math.floor(mid);
    const seen = this.bfs([[c0, c0]]);
    this.unreach = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) if (seen[k] === Infinity) { if (!this.block[k]) this.unreach[k] = 1; this.block[k] = 1; }
    // 네 변마다 적이 나올 평지가 있게(없으면 길을 파고 땅을 낮춘다)
    for (const side of [0, 1, 2, 3]) {
      const cells = [];
      for (let t = 0; t < n; t++) cells.push(side === 0 ? [0, t] : side === 1 ? [n - 1, t] : side === 2 ? [t, 0] : [t, n - 1]);
      if (cells.some(([i, j]) => !this.blockedCell(i, j))) continue;
      let [i, j] = cells[Math.floor(n / 2)];
      while (Math.hypot(i - mid, j - mid) > 1) {
        this.block[this.idx(i, j)] = 0;
        for (const [a, b] of [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]]) H[this.hIdx(a, b)] = 0;
        i += Math.sign(Math.floor(mid) - i);
        j += Math.sign(Math.floor(mid) - j);
      }
    }
  }

  // P22 자연 지형: 동그란 둔덕을 찍어 겹치는 대신 잡음(fBm)으로 높이를 만든다.
  //  비틀린 좌표(domain warp)라 모양이 구불구불하고, 산맥은 능선 잡음이라 길게 이어진다.
  //  대지는 등고선 모양 그대로 솟고, 둘레가 곳곳에서 완만해져(비탈) 따로 길을 파지 않아도 오를 수 있다.
  generateNatural() {
    const g = this.g;
    const p = g.p;
    const n = this.n;
    const rnd = () => g.rng();
    const N = makeNoise(rnd);
    const ss = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
    const H = (this.H = new Float32Array((n + 1) * (n + 1)));
    const edge = new Uint8Array((n + 1) * (n + 1));
    this.ramps = [];
    this.rampCell = new Uint8Array(n * n);
    this.paths = [];
    this.pathCell = new Uint8Array(n * n);
    const mtn = p.terrainMountains ?? 1; // 산이 얼마나 많은지
    const mesa = p.terrainMesas ?? 1; // 대지가 얼마나 많은지
    // 1) 잡음 값을 모은다(비틀린 좌표에서)
    const V = (n + 1) * (n + 1);
    const base = new Float32Array(V);
    const rid = new Float32Array(V);
    const qv = new Float32Array(V);
    const WX = new Float32Array(V);
    const WZ = new Float32Array(V);
    const mid = n / 2;
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const k = this.hIdx(i, j);
        const wx = (WX[k] = i + N.fbm(i / 30 + 11.3, j / 30 + 3.7, 3) * 10);
        const wz = (WZ[k] = j + N.fbm(i / 30 + 7.1, j / 30 + 19.9, 3) * 10);
        base[k] = (N.fbm(wx / 24, wz / 24, 4) * 0.55 + 0.5) * 3; // 완만한 들판의 오르내림(0~3)
        // 산맥: 능선 잡음(1-|f|)이 1에 가까운 곳이 길게 이어진다. 큰 잡음으로 산이 몰린 지역을 정하고, 가운데(시작 자리)는 조금 덜
        const center = 1 - ss((Math.hypot(i - mid, j - mid) - 12) / 18);
        rid[k] = 1 - Math.abs(N.fbm(wx / 42 + 50.5, wz / 42 + 50.5, 3)) + N.fbm(wx / 70 + 90.1, wz / 70 + 90.1, 2) * 0.35 - center * 0.2;
        qv[k] = N.fbm(wx / 19 + 130.3, wz / 19 + 130.3, 3) - center * 0.1;
      }
    }
    // 씨앗마다 산·대지 넓이가 들쭉날쭉하지 않게, 넓이 비율로 기준을 정한다
    const quant = (a, f) => { const s = Float32Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor(s.length * f))]; };
    const mThr = quant(rid, 1 - 0.2 * mtn);
    const qThr = quant(qv, 1 - 0.17 * mesa);
    // 2) 높이
    for (let k = 0; k < V; k++) {
      const wx = WX[k];
      const wz = WZ[k];
      let h = base[k];
      const m = ss((rid[k] - mThr) / 0.08);
      if (m > 0) h += m * (7 + N.fbm(wx / 5 + 33, wz / 5 + 33, 3) * 4 + (rnd() - 0.5) * 1.4);
      // 대지: 잡음의 등고선을 따라 한 단 솟는다. 둘레의 가파름도 잡음이라 어떤 곳은 절벽, 어떤 곳은 비탈
      const steep = ss((N.fbm(wx / 10 + 170.7, wz / 10 + 170.7, 2) + 0.02) / 0.35);
      const w = 0.03 + (1 - steep) * 0.3;
      const t = ss((qv[k] - qThr) / w);
      h += t * (3.2 + N.noise(wx / 15 + 210, wz / 15 + 210) * 1.2) * (1 - m);
      if (t > 0.05 && t < 0.95 && steep < 0.45) edge[k] = 1;
      H[k] = Math.max(0, h);
    }
    if (p.edgeGates) this.carveGates(p.edgeGates, base, rnd, N);
    this.markSteep();
    // 대지로 오르는 완만한 둘레는 비탈길 색으로
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (this.block[this.idx(i, j)] || this.slope[this.idx(i, j)] < 0.5) continue;
      if (edge[this.hIdx(i, j)] || edge[this.hIdx(i + 1, j + 1)]) this.rampCell[this.idx(i, j)] = 1;
    }
    // 가장 큰 뚫린 땅만 남기고, 거기서 닿지 않는 곳(산 위 평지, 둘러싸인 분지)은 막는다
    const lab = new Int32Array(n * n).fill(-1);
    let best = -1;
    let bestN = 0;
    let id = 0;
    const st = [];
    for (let k0 = 0; k0 < n * n; k0++) {
      if (this.block[k0] || lab[k0] >= 0) continue;
      let cnt = 0;
      lab[k0] = id;
      st.push(k0);
      while (st.length) {
        const k = st.pop();
        cnt++;
        const i = k % n;
        const j = (k - i) / n;
        for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
          if (!this.inside(a, b)) continue;
          const kk = this.idx(a, b);
          if (this.block[kk] || lab[kk] >= 0) continue;
          lab[kk] = id;
          st.push(kk);
        }
      }
      if (cnt > bestN) { bestN = cnt; best = id; }
      id++;
    }
    this.unreach = new Uint8Array(n * n);
    for (let k = 0; k < n * n; k++) if (!this.block[k] && lab[k] !== best) { this.unreach[k] = 1; this.block[k] = 1; }
  }

  // P25: 가장자리 길목 G곳(서로 다른 변, 고르게)에서 가운데까지 완만한 골짜기를 판다.
  //  골짜기 둘레는 산·대지를 걷어 들판 높이(base)로 낮춘다 → 길목이 막히지 않고 가운데와 이어진다(고립 땅은 아래에서 막힘).
  carveGates(G, base, rnd, N) {
    const n = this.n;
    const H = this.H;
    const mid = n / 2;
    const a0 = rnd() * Math.PI * 2;
    this.gates = [];
    for (let gi = 0; gi < G; gi++) {
      // 고르게 나눈 각도 + 흔들림 → 그 방향의 지도 가장자리 점
      const a = a0 + (gi / G) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
      const dx = Math.cos(a), dz = Math.sin(a);
      const t = (mid - 1) / Math.max(Math.abs(dx), Math.abs(dz));
      const ex = mid + dx * t, ez = mid + dz * t;
      // 가장자리 → 가운데: 잡음으로 구불구불한 선
      const pts = [];
      const L = Math.hypot(ex - mid, ez - mid);
      for (let s = 0; s <= L; s += 1) {
        const f = s / L;
        const wob = N.fbm(gi * 17.3 + f * 3, 5.1, 2) * 6 * Math.sin(f * Math.PI);
        pts.push([ex + (mid - ex) * f - dz * wob, ez + (mid - ez) * f + dx * wob]);
      }
      const R = 3.2;
      for (const [px, pz] of pts) {
        for (let j = Math.floor(pz - R - 1); j <= Math.ceil(pz + R + 1); j++) {
          for (let i = Math.floor(px - R - 1); i <= Math.ceil(px + R + 1); i++) {
            if (i < 0 || j < 0 || i > n || j > n) continue;
            const d = Math.hypot(i - px, j - pz);
            if (d > R + 1) continue;
            const k = this.hIdx(i, j);
            const w = d <= R ? 1 : R + 1 - d;
            H[k] = H[k] + (Math.min(H[k], base[k] * 0.6) - H[k]) * w;
          }
        }
        const ci = Math.floor(px), cj = Math.floor(pz);
        if (ci >= 0 && cj >= 0 && ci < n && cj < n) this.pathCell[this.idx(ci, cj)] = 1;
      }
      const ci = Math.min(n - 1, Math.max(0, Math.floor(ex))), cj = Math.min(n - 1, Math.max(0, Math.floor(ez)));
      const c = this.center(ci, cj);
      this.gates.push({ x: c.x, z: c.z, a });
    }
  }

  // 칸의 네 꼭짓점 높이 차이가 크면 절벽(막힘)
  markSteep() {
    const n = this.n;
    const lim = this.g.p.cliffSlope ?? 1.25;
    const H = this.H;
    this.slope = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const a = H[this.hIdx(i, j)];
        const b = H[this.hIdx(i + 1, j)];
        const c = H[this.hIdx(i, j + 1)];
        const d = H[this.hIdx(i + 1, j + 1)];
        const s = Math.max(a, b, c, d) - Math.min(a, b, c, d);
        this.slope[this.idx(i, j)] = s;
        this.block[this.idx(i, j)] = s > lim ? 1 : 0;
      }
    }
  }

  // 구부린 평면. 칸마다 한 색이라 막힘과 뚫림이 칸 단위로 또렷하다.
  //  평지(풀빛, 높을수록 밝음) · 비탈길(모래빛, 오르내림) · 절벽·산(바위빛, 못 지나감, 높으면 눈)
  //  막힌 칸과 뚫린 칸 사이에는 주황 경계선. 건물을 지을 때는 막힌 칸이 빨갛게 덮인다.
  buildHeight() {
    const n = this.n;
    const H = this.H;
    const lim = this.g.p.cliffSlope ?? 1.25;
    const pos = new Float32Array(n * n * 18);
    const col = new Float32Array(n * n * 18);
    const P = { low: 0x4f6a3e, hill: 0x7d8a52, ramp: 0xc29a5c, road: 0x9a8a6a, rock: 0x3d3850, peak: 0x6a6480, snow: 0xd8dcea, ...(this.g.p.terrainPal || {}) }; // P25: 스테이지 테마 색
    const C = Object.fromEntries(Object.entries(P).map(([k, v]) => [k, new THREE.Color(v)]));
    const c = new THREE.Color();
    const bad = [];
    let v = 0;
    const X = (i) => -this.half + i * this.cell;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = this.idx(i, j);
        const h00 = H[this.hIdx(i, j)];
        const h10 = H[this.hIdx(i + 1, j)];
        const h01 = H[this.hIdx(i, j + 1)];
        const h11 = H[this.hIdx(i + 1, j + 1)];
        const hm = (h00 + h10 + h01 + h11) / 4;
        const sl = this.slope[k];
        if (this.block[k]) {
          // 산: 높을수록 밝고 꼭대기는 눈
          c.copy(C.rock).lerp(C.peak, Math.min(1, hm / 7));
          if (hm > 8) c.lerp(C.snow, Math.min(1, (hm - 8) / 2));
          bad.push(i, j);
        } else if (this.pathCell?.[k] && Math.hypot(i + 0.5 - n / 2, j + 0.5 - n / 2) > (this.g.p.terrainClear || 10) / this.cell + 2) {
          // 마을로 오는 길: 흙길(적이 오는 길이자 막을 길목)
          c.copy(C.road);
        } else if (this.rampCell[k] && sl > 0.2) {
          // 대지로 오르는 비탈길: 모래빛
          c.copy(C.ramp);
        } else if (sl > 0.75) {
          // 그 밖의 가파른(그래도 지나가는) 비탈: 조금 어둡게(모래빛은 비탈길에만)
          c.copy(C.low).lerp(C.hill, Math.min(1, hm / 5)).multiplyScalar(0.82);
        } else {
          c.copy(C.low).lerp(C.hill, Math.min(1, hm / 5));
        }
        c.offsetHSL(0, 0, ((i * 7 + j * 13) % 5 - 2) * 0.006);
        const quad = [[i, j, h00], [i, j + 1, h01], [i + 1, j, h10], [i + 1, j, h10], [i, j + 1, h01], [i + 1, j + 1, h11]];
        for (const [a, b, h] of quad) {
          pos[v * 3] = X(a); pos[v * 3 + 1] = h; pos[v * 3 + 2] = X(b);
          col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
          v++;
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, flatShading: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.mesh = mesh;
    this.g.scene.add(mesh);

    // 막힘 경계선
    const seg = [];
    const lift = 0.07;
    const edge = (a1, b1, a2, b2) => seg.push(X(a1), H[this.hIdx(a1, b1)] + lift, X(b1), X(a2), H[this.hIdx(a2, b2)] + lift, X(b2));
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const b = this.block[this.idx(i, j)];
        if (i + 1 < n && b !== this.block[this.idx(i + 1, j)]) edge(i + 1, j, i + 1, j + 1);
        if (j + 1 < n && b !== this.block[this.idx(i, j + 1)]) edge(i, j + 1, i + 1, j + 1);
      }
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seg), 3));
    this.edges = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xffa860, transparent: true, opacity: 0.8 }));
    this.g.scene.add(this.edges);

    // 지을 때만 보이는 빨간 막힘 칸
    const bp = new Float32Array((bad.length / 2) * 18);
    let w = 0;
    for (let q = 0; q < bad.length; q += 2) {
      const i = bad[q];
      const j = bad[q + 1];
      const quad = [[i, j], [i, j + 1], [i + 1, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]];
      for (const [a, b] of quad) { bp[w++] = X(a); bp[w++] = H[this.hIdx(a, b)] + 0.1; bp[w++] = X(b); }
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(bp, 3));
    this.badMesh = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xff3a3a, transparent: true, opacity: 0.32, depthWrite: false }));
    this.badMesh.visible = false;
    this.g.scene.add(this.badMesh);

    // 세계의 평평한 땅 대신 이 땅을 쓴다(낮밤 색은 곱해서)
    const wd = this.g.world;
    wd.ground.visible = false;
    wd.ground = mesh;
    wd.groundDay.set(0xffffff);
    wd.groundNight.set(0x5a6480);
    wd.heightAt = (x, z) => this.heightAt(x, z);
  }

  idx(i, j) { return j * this.n + i; }

  toCell(x, z) { return [Math.floor((x + this.half) / this.cell), Math.floor((z + this.half) / this.cell)]; }

  center(i, j) { return { x: -this.half + (i + 0.5) * this.cell, z: -this.half + (j + 0.5) * this.cell }; }

  inside(i, j) { return i >= 0 && j >= 0 && i < this.n && j < this.n; }

  blockedCell(i, j) { return !this.inside(i, j) || this.block[this.idx(i, j)] === 1; }

  blocked(x, z) { const [i, j] = this.toCell(x, z); return this.blockedCell(i, j); }

  // 원이 막힌 칸에 걸치는가(건물·자원 자리)
  blockedCircle(pos, r) {
    for (let a = 0; a < 8; a++) {
      const t = (a / 8) * Math.PI * 2;
      if (this.blocked(pos.x + Math.cos(t) * r, pos.z + Math.sin(t) * r)) return true;
    }
    return this.blocked(pos.x, pos.z);
  }

  // 산 덩어리 몇 개와 가는 절벽 줄기. 마을 둘레는 비우고, 갇힌 평지는 산으로 메운다.
  generate() {
    const g = this.g;
    const p = g.p;
    const n = this.n;
    const rnd = () => g.rng();
    const clear = (p.terrainClear || 10) / this.cell; // 마을 둘레 반지름(칸)
    const mid = n / 2;
    const mark = (ci, cj, r) => {
      for (let j = Math.floor(cj - r - 1); j <= cj + r + 1; j++) {
        for (let i = Math.floor(ci - r - 1); i <= ci + r + 1; i++) {
          if (!this.inside(i, j)) continue;
          const d = Math.hypot(i + 0.5 - ci, j + 0.5 - cj) + (rnd() - 0.5) * 0.9;
          if (d <= r && Math.hypot(i + 0.5 - mid, j + 0.5 - mid) > clear) this.block[this.idx(i, j)] = 1;
        }
      }
    };
    const blobs = p.terrainBlobs ?? 6;
    for (let k = 0; k < blobs; k++) {
      const a = rnd() * Math.PI * 2;
      const dist = clear + 2 + rnd() * (mid - clear - 3);
      mark(mid + Math.cos(a) * dist, mid + Math.sin(a) * dist, 1.6 + rnd() * 2.2);
    }
    const ridges = p.terrainRidges ?? 3;
    for (let k = 0; k < ridges; k++) {
      let a = rnd() * Math.PI * 2;
      let ci = mid + Math.cos(a) * (clear + 2);
      let cj = mid + Math.sin(a) * (clear + 2);
      const len = 6 + Math.floor(rnd() * 8);
      for (let s = 0; s < len; s++) {
        mark(ci, cj, 0.8);
        a += (rnd() - 0.5) * 0.9;
        ci += Math.cos(a);
        cj += Math.sin(a);
      }
    }
    // 마을에서 닿지 않는 평지는 산으로(적이 갇히거나 시민이 못 가는 곳을 없앤다)
    const [ci, cj] = [Math.floor(mid), Math.floor(mid)];
    const seen = this.bfs([[ci, cj]]);
    for (let k = 0; k < n * n; k++) if (seen[k] === Infinity) this.block[k] = 1;
    // 네 변마다 적이 나올 수 있는 평지가 있게 한다(없으면 마을까지 길을 판다)
    for (const side of [0, 1, 2, 3]) {
      const cells = [];
      for (let t = 0; t < n; t++) cells.push(side === 0 ? [0, t] : side === 1 ? [n - 1, t] : side === 2 ? [t, 0] : [t, n - 1]);
      if (cells.some(([i, j]) => !this.blockedCell(i, j))) continue;
      let [i, j] = cells[Math.floor(n / 2)];
      while (Math.hypot(i - mid, j - mid) > 1) {
        this.block[this.idx(i, j)] = 0;
        i += Math.sign(Math.floor(mid) - i);
        j += Math.sign(Math.floor(mid) - j);
      }
    }
  }

  // 여러 칸에서 시작하는 너비 우선 거리
  bfs(starts) {
    const n = this.n;
    const dist = new Float32Array(n * n).fill(Infinity);
    const q = [];
    for (const [i, j] of starts) {
      if (this.blockedCell(i, j)) continue;
      dist[this.idx(i, j)] = 0;
      q.push(i, j);
    }
    for (let h = 0; h < q.length; h += 2) {
      const i = q[h];
      const j = q[h + 1];
      const d = dist[this.idx(i, j)] + 1;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di;
        const b = j + dj;
        if (this.blockedCell(a, b) || dist[this.idx(a, b)] <= d) continue;
        dist[this.idx(a, b)] = d;
        q.push(a, b);
      }
    }
    return dist;
  }

  // 막힌 칸이면 가장 가까운 평지의 가운데로
  nearestOpen(x, z) {
    const [i0, j0] = this.toCell(x, z);
    if (!this.blockedCell(i0, j0)) return { x, z };
    for (let r = 1; r < this.n; r++) {
      for (let j = j0 - r; j <= j0 + r; j++) {
        for (let i = i0 - r; i <= i0 + r; i++) {
          if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r || this.blockedCell(i, j)) continue;
          return this.center(i, j);
        }
      }
    }
    return { x, z };
  }

  // 두 점 사이가 트였는가
  clear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(d / (this.cell * 0.35));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      if (this.blocked(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }

  // 칸 A*(8방향, 모서리 끼기 없음). 지나갈 칸 가운데들의 목록
  path(ax, az, bx, bz) {
    const n = this.n;
    const [si, sj] = this.toCell(ax, az);
    let [ti, tj] = this.toCell(bx, bz);
    if (this.blockedCell(ti, tj)) { const o = this.nearestOpen(bx, bz); [ti, tj] = this.toCell(o.x, o.z); }
    const start = this.idx(si, sj);
    const goal = this.idx(ti, tj);
    const gs = new Float32Array(n * n).fill(Infinity);
    const from = new Int32Array(n * n).fill(-1);
    // 열린 목록은 이진 힙(f 값이 작은 칸부터). 같은 칸이 여러 번 들어가면 오래된 것은 건너뛴다.
    const heap = [];
    const push = (k, f) => {
      heap.push([f, k]);
      let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    gs[start] = 0;
    const hfn = (k) => Math.hypot((k % n) - ti, Math.floor(k / n) - tj);
    push(start, hfn(start));
    let guard = 0;
    while (heap.length && guard++ < 4000) {
      const [f, cur] = pop();
      if (f > gs[cur] + hfn(cur) + 1e-6) { guard--; continue; }
      if (cur === goal) break;
      const ci = cur % n;
      const cj = Math.floor(cur / n);
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const a = ci + di;
          const b = cj + dj;
          if (this.blockedCell(a, b)) continue;
          if (di && dj && (this.blockedCell(ci + di, cj) || this.blockedCell(ci, cj + dj))) continue;
          const k = this.idx(a, b);
          const ng = gs[cur] + (di && dj ? 1.414 : 1);
          if (ng >= gs[k]) continue;
          gs[k] = ng;
          from[k] = cur;
          push(k, ng + hfn(k));
        }
      }
    }
    if (from[goal] === -1 && goal !== start) return null;
    const out = [];
    for (let k = goal; k !== start && k !== -1; k = from[k]) out.push(this.center(k % n, Math.floor(k / n)));
    return out.reverse();
  }

  // 흐름장(83번): 건물들까지의 칸 거리를 한 번 재 두고, 적은 거리가 줄어드는 이웃 칸으로 간다.
  // 적이 수백이어도 길찾기는 건물이 바뀔 때 한 번뿐이다.
  buildFlow(targets) {
    const n = this.n;
    const dist = new Float32Array(n * n).fill(Infinity);
    const q = [];
    for (const t of targets) {
      const r = t.r + 0.5;
      const [i0, j0] = this.toCell(t.x - r, t.z - r);
      const [i1, j1] = this.toCell(t.x + r, t.z + r);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          if (this.blockedCell(i, j) || dist[this.idx(i, j)] === 0) continue;
          dist[this.idx(i, j)] = 0;
          q.push(i, j);
        }
      }
    }
    for (let h = 0; h < q.length; h += 2) {
      const i = q[h];
      const j = q[h + 1];
      const d = dist[this.idx(i, j)];
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const a = i + di;
          const b = j + dj;
          if (this.blockedCell(a, b)) continue;
          if (di && dj && (this.blockedCell(i + di, j) || this.blockedCell(i, j + dj))) continue;
          const k = this.idx(a, b);
          const nd = d + (di && dj ? 1.414 : 1);
          if (nd >= dist[k]) continue;
          dist[k] = nd;
          q.push(a, b);
        }
      }
    }
    this.flow = dist;
  }

  // 흐름장을 따라 다음에 향할 점(없으면 null)
  flowNext(x, z) {
    const dist = this.flow;
    if (!dist) return null;
    const [i, j] = this.toCell(x, z);
    if (this.blockedCell(i, j)) return this.nearestOpen(x, z);
    let best = dist[this.idx(i, j)];
    let bi = -1;
    let bj = -1;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = i + di;
        const b = j + dj;
        if (this.blockedCell(a, b)) continue;
        if (di && dj && (this.blockedCell(i + di, j) || this.blockedCell(i, j + dj))) continue;
        const v = dist[this.idx(a, b)];
        if (v < best) { best = v; bi = a; bj = b; }
      }
    }
    return bi < 0 ? null : this.center(bi, bj);
  }

  // 산은 칸마다 높이가 조금씩 다른 바위 기둥으로 그린다.
  build() {
    const n = this.n;
    let count = 0;
    for (let k = 0; k < n * n; k++) if (this.block[k]) count++;
    if (!count) return;
    const geo = new THREE.BoxGeometry(this.cell, 1, this.cell);
    const mat = new THREE.MeshStandardMaterial({ color: this.g.p.terrainColor || 0x3b3650, roughness: 0.95, flatShading: true });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    let c = 0;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        if (!this.block[this.idx(i, j)]) continue;
        // 둘레가 산일수록 높게
        let around = 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.blockedCell(i + di, j + dj)) around++;
        const h = 1.4 + around * 0.6 + this.g.rng() * 0.8;
        const q = this.center(i, j);
        m.makeScale(1, h, 1).setPosition(q.x, h / 2, q.z);
        mesh.setMatrixAt(c, m);
        col.setHSL(0.7, 0.1, 0.34 + around * 0.04 + this.g.rng() * 0.05);
        mesh.setColorAt(c, col);
        c++;
      }
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.mesh = mesh;
    this.g.scene.add(mesh);
  }
}
