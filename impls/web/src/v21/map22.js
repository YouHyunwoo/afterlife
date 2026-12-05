import * as THREE from 'three';

// P22: 2D 지도. 지형(높낮이·산)·바이옴(숲·바위밭)·자원·건물·굴을 단계마다 간소화해 그린다.
//  0 자세히: 칸마다 높이 음영, 나무·바위 하나하나, 건물 모양, 울타리
//  1 간단히: 같은 종류끼리 뭉친 색 덩어리(작은 조각은 주변에 묻힘), 높이 4층 + 등고선, 건물은 작은 네모
//  2 아주 간단히: 땅·산·숲 세 가지, 높이 3층 + 등고선, 마을은 금빛 덩어리와 영주관 하나
// 어느 단계든 높낮이(음영·높이 층)는 남긴다.
// 시작 자리 고르기(Chooser)와, 멀어질수록 3D 위에 겹치는 지도 보기(MapArt.update)가 같은 그림을 쓴다.

const PX = 6; // 땅 한 칸(2m)을 지도 몇 픽셀로
const C = { plain: 0, hill: 1, high: 2, mount: 3, snow: 4, forest: 5, rock: 6 };
// 바이옴 색은 세 단계 모두 하나(평지·언덕·높은 땅은 같은 풀빛, 눈 덮인 산도 산 색). 높이는 밝기로만 나타낸다.
const BIOME = { 0: '#5f8048', 1: '#5f8048', 2: '#5f8048', 3: '#615a74', 4: '#615a74', 5: '#2f5b30', 6: '#7f8189' };
// 높을수록 밝게: 땅 0m → -0.07, 6m(대지) → +0.05, 산 12m → +0.17
const lift = (h) => Math.min(h, 12) * 0.02 - 0.07;
// 산은 높이 폭(1~11m)이 넓어 같은 기울기면 밝기 차이가 작게 보였다: 산기슭 -0.12 → 꼭대기 +0.30(눈처럼 밝게)
const liftM = (h) => -0.12 + 0.42 * Math.min(1, Math.max(0, (h - 1) / 10));
const BCOL = { manor: '#ffd36a', house: '#e9a77a', tower: '#cfd8e6', guild: '#b48cff' };
export const LEGEND = [
  ['#5f8048', '땅(밝을수록 높음)'], ['#615a74', '산·절벽(못 지나감)'], ['#2f5b30', '숲(🌲 나무)'], ['#7f8189', '바위밭(🪨 돌)'],
];
const ss = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
// 3D에서 이 거리를 넘어 멀어지려 하면 지도(자세히)로. 지도에서는 휠 한 번에 한 단계씩, 카메라는 단계마다 정한 거리로
const MAP_AT = 95;
const STAGE_DIST = [0, 130, 200, 290];
const STAGE_SEC = 0.45; // 한 단계 넘어가는 애니메이션 시간
const WHEEL_GAP = 350; // 휠(트랙패드) 연속 입력에 여러 단계를 건너뛰지 않게(ms)

export class MapArt {
  constructor(g) {
    this.g = g;
    const T = g.terrain;
    this.n = T.n;
    this.size = T.n * PX;
    this.k = 0;
    this.classify();
    this.base = [0, 1, 2].map((l) => this.drawBase(l));
    this.layers = [0, 1, 2].map((l) => this.makeLayer(l));
    this.elev0 = g.world.elev;
    this.redrawT = 0;
    this.stage = 0; // 지금 단계(0 3D · 1 자세히 · 2 간단히 · 3 아주 간단히)
    this.from = null; // 전환 애니메이션 시작 상태
    this.lastWheel = 0;
    g.world.wheelHook = (dir) => this.wheel(dir);
    this.sv = 0; // 화면에 보이는 단계(애니메이션 중에는 둘 사이)
  }

  // 지도 좌표
  toPx(x, z) { const T = this.g.terrain; return [((x + T.half) / T.cell) * PX, ((z + T.half) / T.cell) * PX]; }
  fromPx(px, py) { const T = this.g.terrain; return { x: (px / PX) * T.cell - T.half, z: (py / PX) * T.cell - T.half }; }
  get s() { return PX / this.g.terrain.cell; } // 땅 1m가 몇 픽셀

  classify() {
    const g = this.g;
    const T = g.terrain;
    const n = T.n;
    const H = T.H;
    this.cls = new Uint8Array(n * n);
    this.hm = new Float32Array(n * n);
    this.shade = new Float32Array(n * n);
    const inAny = (list, x, z, k) => list.some((f) => Math.hypot(x - f.x, z - f.z) < f.r * k);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = T.idx(i, j);
        const a = H ? H[T.hIdx(i, j)] : 0, b = H ? H[T.hIdx(i + 1, j)] : 0, c = H ? H[T.hIdx(i, j + 1)] : 0, d = H ? H[T.hIdx(i + 1, j + 1)] : 0;
        const h = (a + b + c + d) / 4;
        this.hm[k] = h;
        // 빛은 왼쪽 위에서: 왼쪽 위가 높으면 어둡고, 오른쪽 아래가 높으면 밝다
        this.shade[k] = Math.max(-0.35, Math.min(0.35, ((d - a) + (b - c) * 0.3) * 0.16));
        const { x, z } = T.center(i, j);
        let v;
        if (T.block[k]) v = h > 9.5 ? C.snow : C.mount;
        else if (inAny(g.forests, x, z, 0.85)) v = C.forest;
        else if (inAny(g.rockFields, x, z, 0.85)) v = C.rock;
        else v = h > 3 ? C.high : h > 1.2 ? C.hill : C.plain;
        this.cls[k] = v;
      }
    }
  }

  // 반지름 r 안에서 가장 많은 종류로 바꾼다(작은 조각이 주변에 묻혀 모양이 단순해진다)
  majority(src, r, merge) {
    const n = this.n;
    const out = new Uint8Array(n * n);
    const cnt = new Uint16Array(8);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        cnt.fill(0);
        for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
          const a = i + di, b = j + dj;
          if (a < 0 || b < 0 || a >= n || b >= n || di * di + dj * dj > r * r + 1) continue;
          cnt[merge(src[b * n + a])]++;
        }
        let best = merge(src[j * n + i]);
        for (let v = 0; v < 8; v++) if (cnt[v] > cnt[best]) best = v;
        out[j * n + i] = best;
      }
    }
    return out;
  }

  // 높이를 반지름 r로 고르게(간단한 단계일수록 작은 굴곡은 사라지고 큰 높낮이만 남는다)
  blur(src, r) {
    const n = this.n;
    const out = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let s = 0;
      let c = 0;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        s += src[b * n + a]; c++;
      }
      out[j * n + i] = s / c;
    }
    return out;
  }

  drawBase(l) {
    const n = this.n;
    const c = document.createElement('canvas');
    c.width = c.height = this.size;
    const x = c.getContext('2d');
    const same = (v) => v;
    const cls = l === 0 ? this.cls
      : l === 1 ? this.majority(this.cls, 1, (v) => (v === C.snow ? C.mount : v === C.hill ? C.plain : v))
      : this.majority(this.majority(this.cls, 2, (v) => (v === C.snow ? C.mount : v === C.forest || v === C.mount ? v : C.plain)), 2, same);
    const col = new THREE.Color();
    // 모든 단계가 같은 바이옴 색 + 높이 밝기. 간단한 단계는 높이를 고르게 해서(작은 굴곡은 사라짐) 큰 높낮이만 남긴다
    const hs = l === 0 ? this.hm : this.blur(this.hm, l === 1 ? 1 : 2);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        col.set(BIOME[cls[k]]);
        col.offsetHSL(0, 0, cls[k] === C.mount || cls[k] === C.snow ? liftM(hs[k]) : lift(hs[k]));
        x.fillStyle = `#${col.getHexString()}`;
        x.fillRect(i * PX, j * PX, PX, PX);
      }
    }
    // 산 둘레 선(자세히·간단히)
    if (l < 2) {
      x.strokeStyle = l === 0 ? 'rgba(30,24,40,0.75)' : 'rgba(30,24,40,0.5)';
      x.lineWidth = l === 0 ? 1.5 : 2;
      x.beginPath();
      const m = (v) => v === C.mount || v === C.snow;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const a = m(cls[j * n + i]);
        if (i + 1 < n && a !== m(cls[j * n + i + 1])) { x.moveTo((i + 1) * PX, j * PX); x.lineTo((i + 1) * PX, (j + 1) * PX); }
        if (j + 1 < n && a !== m(cls[(j + 1) * n + i])) { x.moveTo(i * PX, (j + 1) * PX); x.lineTo((i + 1) * PX, (j + 1) * PX); }
      }
      x.stroke();
    }
    return c;
  }

  // 나무·바위 하나하나(자세히에서만)
  drawNodes(x, f = 1) {
    for (const nd of this.g.nodes) {
      const [px, py] = this.toPx(nd.pos.x, nd.pos.z);
      if (nd.type === 'tree') { x.fillStyle = '#173a1b'; x.beginPath(); x.arc(px * f, py * f, 1.7 * f, 0, Math.PI * 2); x.fill(); }
      else { x.fillStyle = '#c4c7d0'; x.fillRect((px - 1.5) * f, (py - 1.5) * f, 3 * f, 3 * f); }
    }
  }

  // 움직이는 것들: 마을 영역·울타리·건물·굴
  drawDyn(x, l) {
    const g = this.g;
    const s = this.s;
    if (l === 0) this.drawNodes(x);
    if (!g.started) return;
    const circles = g.territory();
    // 마을 영역(합집합 채움 + 둘레)
    x.fillStyle = l === 0 ? 'rgba(255,214,110,0.10)' : l === 1 ? 'rgba(255,214,110,0.22)' : 'rgba(255,210,100,0.55)';
    x.beginPath();
    for (const c of circles) { const [px, py] = this.toPx(c.x, c.z); x.moveTo(px + c.R * s, py); x.arc(px, py, c.R * s, 0, Math.PI * 2); }
    x.fill();
    if (l < 2) {
      x.strokeStyle = 'rgba(255,224,138,0.9)';
      x.lineWidth = 1.5;
      x.beginPath();
      for (const ch of g.boundary(circles)) { const [ax, ay] = this.toPx(ch.a.x, ch.a.z); const [bx, by] = this.toPx(ch.b.x, ch.b.z); x.moveTo(ax, ay); x.lineTo(bx, by); }
      x.stroke();
      // 울타리(선 칸만)
      x.strokeStyle = '#7a4a24';
      x.lineWidth = l === 0 ? 3 : 2.5;
      x.beginPath();
      for (const q of g.fence.segs) {
        if (!q.built) continue;
        const dx = Math.cos(q.ang) * q.len / 2, dz = Math.sin(q.ang) * q.len / 2;
        const [ax, ay] = this.toPx(q.pos.x - dx, q.pos.z - dz); const [bx, by] = this.toPx(q.pos.x + dx, q.pos.z + dz);
        x.moveTo(ax, ay); x.lineTo(bx, by);
      }
      x.stroke();
    }
    // 건물
    for (const b of g.buildings) {
      const [px, py] = this.toPx(b.pos.x, b.pos.z);
      if (l === 2 && b.type !== 'manor') continue;
      if (l === 0) {
        const r = Math.max(3, b.r * s);
        x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2);
        if (b.ruined) { x.fillStyle = '#4a3b30'; x.fill(); continue; }
        if (b.planned) { x.setLineDash([3, 3]); x.strokeStyle = BCOL[b.type] || '#fff'; x.lineWidth = 1.5; x.stroke(); x.setLineDash([]); continue; }
        x.fillStyle = BCOL[b.type] || '#fff'; x.globalAlpha = b.done ? 1 : 0.55; x.fill(); x.globalAlpha = 1;
        x.strokeStyle = '#1b1610'; x.lineWidth = 1.5; x.stroke();
      } else {
        if (b.planned) continue;
        const w = b.type === 'manor' ? (l === 2 ? 14 : 10) : 6;
        x.fillStyle = b.ruined ? '#4a3b30' : BCOL[b.type] || '#fff';
        x.fillRect(px - w / 2, py - w / 2, w, w);
        x.strokeStyle = '#1b1610'; x.lineWidth = 1.5; x.strokeRect(px - w / 2, py - w / 2, w, w);
      }
    }
    // 늑대 굴
    for (const d of g.wild.dens) {
      if (g.fog && !g.fog.knownAt(d.pos)) continue; // P24: 안개 속 굴은 안 그린다
      const [px, py] = this.toPx(d.pos.x, d.pos.z);
      x.beginPath(); x.arc(px, py, l === 0 ? 6 : 7, 0, Math.PI * 2);
      x.fillStyle = '#6e1a1a'; x.fill(); x.strokeStyle = '#ff7a6a'; x.lineWidth = 2; x.stroke();
    }
  }

  makeLayer(l) {
    const c = document.createElement('canvas');
    c.width = c.height = this.size;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const ms = this.g.p.mapSize;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(ms, ms), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }));
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 6 + l; // 땅·건물 위, 점(10) 아래
    m.visible = false;
    this.g.scene.add(m);
    return { c, x: c.getContext('2d'), tex, m, l };
  }

  redraw(L) {
    L.x.drawImage(this.base[L.l], 0, 0);
    this.drawDyn(L.x, L.l);
    L.tex.needsUpdate = true;
  }

  // 휠: 3D(거리 MAP_AT 아래)에서는 그대로 확대·축소. MAP_AT을 넘으려 하면 지도(자세히)로,
  //  지도에서는 휠 한 번에 한 단계(자세히 → 간단히 → 아주 간단히, 거꾸로 하면 3D까지). true면 휠을 여기서 처리했다
  wheel(dir) {
    const g = this.g;
    const W = g.world;
    if (!g.started) return false;
    if (this.stage === 0 && !this.from) {
      if (dir < 0 || W.distance * 1.1 <= MAP_AT) return false;
      this.dist3d = W.distance;
      this.go(1);
      return true;
    }
    if (performance.now() - this.lastWheel < WHEEL_GAP) return true;
    this.go(Math.max(0, Math.min(3, this.stage + dir)));
    return true;
  }

  go(st) {
    if (st === this.stage) return;
    const now = performance.now();
    this.lastWheel = now;
    this.from = { sv: this.sv, d: this.g.world.distance, t: now };
    this.stage = st;
    // 3D로 돌아올 때는 떠나기 전 거리로: 그 거리는 휠 한 번(×1.1)이면 MAP_AT을 넘으므로 다시 휠 한 번에 지도로 간다
    //  (전에는 MAP_AT×0.9=85.5로 돌아와서 85.5×1.1=94 < 95라 지도로 가려면 휠을 두 번 돌려야 했다)
    this.toD = st === 0 ? this.dist3d ?? (MAP_AT / 1.1 + 0.5) : STAGE_DIST[st];
  }

  // 단계가 바뀌면 STAGE_SEC 동안 전환 애니메이션: 카메라가 그 단계의 거리로 가며 위로 돌고(56° → 88°), 지도가 겹쳐진다
  update(dt) {
    const g = this.g;
    const W = g.world;
    if (!g.started && (this.stage || this.sv)) { this.stage = 0; this.sv = 0; this.from = null; }
    if (this.from) {
      // 실제 시간으로(프레임 dt는 0.05초로 잘려서 프레임이 드문 때 느려진다)
      const p = Math.min(1, (performance.now() - this.from.t) / 1000 / STAGE_SEC);
      this.sv = this.from.sv + (this.stage - this.from.sv) * p;
      W.distance = this.from.d + (this.toD - this.from.d) * ss(p);
      if (p >= 1) this.from = null;
    }
    const s = this.sv;
    const k = (this.k = ss(s));
    W.elev = this.elev0 + (THREE.MathUtils.degToRad(88) - this.elev0) * k;
    const op = [k, ss(s - 1), ss(s - 2)];
    const dim = 0.62 + 0.38 * (g.dayF ?? 1);
    this.redrawT -= dt;
    const due = this.redrawT <= 0;
    if (due) this.redrawT = 0.5;
    for (const L of this.layers) {
      const o = op[L.l];
      const vis = o > 0.01;
      if (vis && (!L.m.visible || due)) this.redraw(L);
      L.m.visible = vis;
      L.m.material.opacity = Math.min(1, o);
      L.m.material.color.setScalar(dim);
    }
    if (g.terrLine) g.terrLine.visible = k < 0.6;
    // 지도가 거의 다 덮으면 3D를 숨긴다(픽셀아트의 외곽선은 깊이로 구해서, 숨기지 않으면 지도 위에 산 모서리가 비친다)
    const hide = k > 0.85;
    if (hide !== this.hidden || (hide && due)) this.hide3D(hide);
    this.updateMark();
  }

  hide3D(on) {
    const g = this.g;
    this.hidden = on;
    const v = !on;
    const T = g.terrain;
    for (const o of [T.mesh, T.edges]) if (o) o.visible = v;
    for (const n of g.nodes) n.model.visible = v;
    for (const b of g.buildings) b.group.visible = v;
    for (const d of g.wild.dens) d.model.visible = v;
    for (const q of g.fence.segs) if (q.model) q.model.visible = v && !(q.built && q.hp <= 0);
  }

  // 아주 멀면 영주관 자리에 화면 표시(늘 같은 크기)
  updateMark() {
    const g = this.g;
    const m = g.manor;
    if (!this.mark) {
      if (!m || !g.ui) return;
      this.mark = document.createElement('div');
      this.mark.className = 'mark22';
      this.mark.textContent = '🏛';
      g.ui.$('bubbles').appendChild(this.mark);
      this.v = new THREE.Vector3();
    }
    const show = m && this.k > 0.6;
    this.mark.style.display = show ? '' : 'none';
    if (!show) return;
    this.v.set(m.pos.x, 0, m.pos.z);
    const p = g.world.project(this.v);
    this.mark.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
  }

  dispose() {
    for (const L of this.layers) { this.g.scene.remove(L.m); L.tex.dispose(); L.m.material.dispose(); L.m.geometry.dispose(); }
    this.mark?.remove();
    if (this.g.world.wheelHook) this.g.world.wheelHook = null;
  }
}

// 시작 자리 고르기: 월드를 줄인 화면 대신 2D 지도(지형·바이옴·높낮이·자원)에서 고른다.
// 게임 카메라(yaw 45°)와 같은 방향으로 보이게 지도를 45° 돌려 마름모로 그린다: 화면 위 = 월드 (-x,-z) 쪽
const R2 = Math.SQRT1_2;
export class Chooser {
  constructor(g, art) {
    this.g = g;
    this.art = art;
    this.Z = 2; // 지도를 몇 배 해상도로 그릴지(선이 또렷하게)
    const el = (this.el = document.createElement('div'));
    el.className = 'choose22';
    const R = g.terrR('manor');
    el.innerHTML = `
      <div class="ch-map"><canvas></canvas></div>
      <div class="ch-side">
        <h3>🏛 영주관 자리 고르기</h3>
        <div class="muted small">${g.startHalf != null ? `노란 테두리 안의 평평한 땅을 누르세요(가장자리 ${g.p.startMargin}m는 여백).` : '노란 원 안의 평평한 땅을 누르세요.'} 금빛 원은 처음 마을 영역(반지름 ${R}m)입니다.</div>
        <div class="ch-legend">${LEGEND.map(([c, t]) => `<div><i style="background:${c}"></i>${t}</div>`).join('')}
          <div><i class="dot t"></i>나무 하나 · <i class="dot r"></i>바위 하나</div></div>
        <div class="ch-info" data-k="info">지도 위에 마우스를 올려 보세요</div>
        <button class="btn primary" data-k="go" disabled>여기에 영주관 세우기</button>
        <div class="muted small">더블클릭 · Enter로도 세웁니다</div>
      </div>`;
    g.ui.root.appendChild(el);
    this.cv = el.querySelector('canvas');
    this.S = art.size * this.Z; // 돌리기 전 지도 한 변(픽셀)
    this.D = Math.ceil(this.S / R2); // 마름모를 담는 캔버스 한 변
    this.cv.width = this.cv.height = this.D;
    this.x = this.cv.getContext('2d');
    this.info = el.querySelector('[data-k="info"]');
    this.btn = el.querySelector('[data-k="go"]');
    // 화면(마름모) → 지도 픽셀: 45° 되돌리기
    const at = (e) => {
      const r = this.cv.getBoundingClientRect();
      const dx = ((e.clientX - r.left) / r.width) * this.D - this.D / 2;
      const dy = ((e.clientY - r.top) / r.height) * this.D - this.D / 2;
      const mx = (dx + dy) * R2 + this.S / 2;
      const my = (dy - dx) * R2 + this.S / 2;
      return art.fromPx(mx / this.Z, my / this.Z);
    };
    this.cv.addEventListener('pointermove', (e) => { this.hover = at(e); this.draw(); this.showInfo(this.hover); });
    this.cv.addEventListener('pointerleave', () => { this.hover = null; this.draw(); if (this.sel) this.showInfo(this.sel); });
    this.cv.addEventListener('click', (e) => {
      const p = at(e);
      const ok = g.startOk(p);
      if (!ok.ok) { g.ui.toast(ok.why); return; }
      this.sel = p;
      this.btn.disabled = false;
      this.draw();
      this.showInfo(p);
    });
    this.cv.addEventListener('dblclick', (e) => { const p = at(e); if (g.startOk(p).ok) g.chooseStart(p); });
    this.btn.addEventListener('click', () => { if (this.sel) g.chooseStart(this.sel); });
    this.onKey = (e) => { if (e.key === 'Enter' && this.sel) g.chooseStart(this.sel); };
    window.addEventListener('keydown', this.onKey);
    this.draw();
  }

  near(p, r) {
    let t = 0, k = 0;
    for (const n of this.g.nodes) if (Math.hypot(n.pos.x - p.x, n.pos.z - p.z) < r) { if (n.type === 'tree') t++; else k++; }
    return { t, k };
  }

  showInfo(p) {
    if (!p) return;
    const g = this.g;
    const ok = g.startOk(p);
    const R = g.terrR('manor');
    const a = this.near(p, R);
    const b = this.near(p, R * 2.5);
    this.info.innerHTML = `<div class="${ok.ok ? 'ok' : 'bad'}">${ok.ok ? '✔ 지을 수 있음' : `✖ ${ok.why}`}</div>
      <table><tr><th></th><th>마을 영역 안</th><th>가까이(${Math.round(R * 2.5)}m)</th></tr>
      <tr><td>🌲 나무</td><td>${a.t}</td><td>${b.t}</td></tr><tr><td>🪨 바위</td><td>${a.k}</td><td>${b.k}</td></tr></table>
      ${this.sel === p ? '<div class="muted small">고른 자리</div>' : ''}`;
  }

  draw() {
    const { x, art, g, S, D } = this;
    const Z = this.Z;
    const s = art.s * Z;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, D, D);
    // 지도 좌표로 그리되 가운데를 축으로 45° 돌린다(마름모)
    x.translate(D / 2, D / 2);
    x.rotate(Math.PI / 4);
    x.translate(-S / 2, -S / 2);
    x.imageSmoothingEnabled = false;
    x.drawImage(art.base[0], 0, 0, S, S);
    art.drawNodes(x, Z);
    const [cx, cy] = art.toPx(0, 0);
    x.fillStyle = 'rgba(6,8,14,0.5)';
    x.strokeStyle = '#ffe08a'; x.lineWidth = 3; x.setLineDash([10, 6]);
    if (g.startHalf != null) {
      // 가장자리 여백(사각 영역 바깥)은 어둡게
      const h = g.startHalf * s;
      x.beginPath(); x.rect(0, 0, S, S); x.rect(cx * Z - h, cy * Z - h, 2 * h, 2 * h); x.fill('evenodd');
      x.strokeRect(cx * Z - h, cy * Z - h, 2 * h, 2 * h);
    } else {
      x.beginPath(); x.rect(0, 0, S, S); x.arc(cx * Z, cy * Z, g.startR * s, 0, Math.PI * 2, true); x.fill();
      x.beginPath(); x.arc(cx * Z, cy * Z, g.startR * s, 0, Math.PI * 2); x.stroke();
    }
    x.setLineDash([]);
    const ring = (p, col, fill) => {
      const [px, py] = art.toPx(p.x, p.z);
      x.beginPath(); x.arc(px * Z, py * Z, g.terrR('manor') * s, 0, Math.PI * 2);
      if (fill) { x.fillStyle = fill; x.fill(); }
      x.strokeStyle = col; x.lineWidth = 3; x.stroke();
      return [px * Z, py * Z];
    };
    let mark = null;
    if (this.sel) mark = ring(this.sel, '#ffd36a', 'rgba(255,211,106,0.22)');
    if (this.hover && this.hover !== this.sel) ring(this.hover, g.startOk(this.hover).ok ? '#7fe9ff' : '#ff5050');
    // 영주관 표시는 돌리지 않고 똑바로
    if (mark) {
      const dx = mark[0] - S / 2, dy = mark[1] - S / 2;
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.font = `${Math.round(13 * Z)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('🏛', D / 2 + (dx - dy) * R2, D / 2 + (dx + dy) * R2);
    }
  }

  close() {
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
  }
}
