import * as THREE from 'three';

// P22: 2D 지도. 지형(높낮이·산)·바이옴(숲·바위밭)·자원·건물·굴을 단계마다 간소화해 그린다.
//  0 자세히: 칸마다 높이 음영, 나무·바위 하나하나, 건물 모양, 울타리
//  1 간단히: 같은 종류끼리 뭉친 색 덩어리(작은 조각은 주변에 묻힘), 높이 4층 + 등고선, 건물은 작은 네모
//  2 아주 간단히: 땅·산·숲 세 가지, 높이 3층 + 등고선, 마을은 금빛 덩어리와 영주관 하나
// 어느 단계든 높낮이(음영·높이 층)는 남긴다.
// 시작 자리 고르기(Chooser)와, 멀어질수록 3D 위에 겹치는 지도 보기(MapArt.update)가 같은 그림을 쓴다.

const PX = 6; // 땅 한 칸(2m)을 지도 몇 픽셀로
const C = { plain: 0, hill: 1, high: 2, mount: 3, snow: 4, forest: 5, rock: 6 };
const COL = [
  // 자세히
  { 0: '#5b7b45', 1: '#728a50', 2: '#8d965f', 3: '#615a74', 4: '#b6bacd', 5: '#2f5b30', 6: '#7f8189' },
  // 간단히
  { 0: '#67884d', 1: '#67884d', 2: '#879a5e', 3: '#5c566f', 4: '#5c566f', 5: '#336238', 6: '#8a8c93' },
  // 아주 간단히
  { 0: '#6a8a52', 1: '#6a8a52', 2: '#6a8a52', 3: '#57516a', 4: '#57516a', 5: '#3a6640', 6: '#6a8a52' },
];
const BCOL = { manor: '#ffd36a', house: '#e9a77a', tower: '#cfd8e6', guild: '#b48cff' };
export const LEGEND = [
  ['#5b7b45', '평지'], ['#8d965f', '언덕·높은 땅'], ['#615a74', '산·절벽(못 지나감)'], ['#2f5b30', '숲(🌲 나무)'], ['#7f8189', '바위밭(🪨 돌)'],
];
const ss = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
// 높이 층(간단히·아주 간단히): 경계 높이와 층마다 땅 색(낮음 → 높음)
const BANDS = [null, [1.2, 3, 5.5], [1.6, 4.2]];
const BAND_COL = [null, ['#62844a', '#78904f', '#919a5e', '#aaa56f'], ['#66884f', '#869758', '#a6a16b']];
// 지도 단계가 바뀌는 카메라 거리(이 거리를 넘으면 다음 단계, 0.9배 아래로 오면 앞 단계)
const STAGE_AT = [95, 165, 240];
const STAGE_SEC = 0.45; // 한 단계 넘어가는 애니메이션 시간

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
    // 간단한 단계: 고른 높이로 음영과 높이 층을 낸다
    const hs = l === 0 ? this.hm : this.blur(this.hm, l === 1 ? 1 : 2);
    const at = (i, j) => hs[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
    const bands = BANDS[l];
    const band = (h) => { let b = 0; while (b < bands.length && h > bands[b]) b++; return b; };
    const land = (v) => v === C.plain || v === C.hill || v === C.high;
    const bandOf = l === 0 ? null : new Uint8Array(n * n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const v = cls[k];
        if (l === 0) {
          col.set(COL[l][v]);
          // 높을수록 조금 밝게 + 비탈 음영
          col.offsetHSL(0, 0, Math.min(0.08, this.hm[k] * 0.008) + this.shade[k] * 0.35);
        } else {
          const b = band(hs[k]);
          bandOf[k] = b;
          col.set(land(v) ? BAND_COL[l][b] : COL[l][v]);
          // 왼쪽 위에서 빛: 오른쪽 아래로 높아지는 비탈은 밝고, 반대는 어둡다
          const sh = Math.max(-0.3, Math.min(0.3, ((at(i + 1, j) - at(i - 1, j)) + (at(i, j + 1) - at(i, j - 1))) * (l === 1 ? 0.1 : 0.13)));
          col.offsetHSL(0, 0, sh * (v === C.mount || v === C.snow ? 0.55 : 0.4) + Math.min(0.06, hs[k] * 0.006));
        }
        x.fillStyle = `#${col.getHexString()}`;
        x.fillRect(i * PX, j * PX, PX, PX);
      }
    }
    // 등고선(간단한 단계): 높이 층이 바뀌는 곳에 얇은 선
    if (l > 0) {
      x.strokeStyle = l === 1 ? 'rgba(40,32,18,0.35)' : 'rgba(40,32,18,0.45)';
      x.lineWidth = 1;
      x.beginPath();
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (i + 1 < n && bandOf[k] !== bandOf[k + 1]) { x.moveTo((i + 1) * PX, j * PX); x.lineTo((i + 1) * PX, (j + 1) * PX); }
        if (j + 1 < n && bandOf[k] !== bandOf[k + n]) { x.moveTo(i * PX, (j + 1) * PX); x.lineTo((i + 1) * PX, (j + 1) * PX); }
      }
      x.stroke();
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

  // 멀어지면 단계가 딱딱 나뉜다: 3D → 자세히 → 간단히 → 아주 간단히.
  //  확대·축소(거리)는 그대로 부드럽고, 단계는 거리 경계를 넘을 때만 바뀐다(되돌아올 때는 0.9배 아래에서).
  //  단계가 바뀌면 STAGE_SEC 동안 전환 애니메이션: 카메라가 위로 돌고(56° → 88°) 지도가 겹쳐진다.
  update(dt) {
    const g = this.g;
    const W = g.world;
    const d = W.distance;
    let st = g.started ? this.stage : 0;
    if (g.started) {
      while (st < 3 && d > STAGE_AT[st]) st++;
      while (st > 0 && d < STAGE_AT[st - 1] * 0.9) st--;
    }
    this.stage = st;
    const gap = st - this.sv;
    // 전환은 실제 시간으로(프레임 dt는 0.05초로 잘려서 프레임이 드문 때 느려진다)
    const now = performance.now();
    const rdt = Math.min(0.25, (now - (this.lastNow ?? now)) / 1000);
    this.lastNow = now;
    const step = (rdt / STAGE_SEC) * Math.max(1, Math.abs(gap));
    this.sv += Math.max(-step, Math.min(step, gap));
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
  }
}

// 시작 자리 고르기: 월드를 줄인 화면 대신 2D 지도(지형·바이옴·높낮이·자원)에서 고른다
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
        <div class="muted small">노란 원 안의 평평한 땅을 누르세요. 금빛 원은 처음 마을 영역(반지름 ${R}m)입니다.</div>
        <div class="ch-legend">${LEGEND.map(([c, t]) => `<div><i style="background:${c}"></i>${t}</div>`).join('')}
          <div><i class="dot t"></i>나무 하나 · <i class="dot r"></i>바위 하나</div></div>
        <div class="ch-info" data-k="info">지도 위에 마우스를 올려 보세요</div>
        <button class="btn primary" data-k="go" disabled>여기에 영주관 세우기</button>
        <div class="muted small">더블클릭 · Enter로도 세웁니다</div>
      </div>`;
    g.ui.root.appendChild(el);
    this.cv = el.querySelector('canvas');
    this.cv.width = this.cv.height = art.size * this.Z;
    this.x = this.cv.getContext('2d');
    this.info = el.querySelector('[data-k="info"]');
    this.btn = el.querySelector('[data-k="go"]');
    const at = (e) => {
      const r = this.cv.getBoundingClientRect();
      return art.fromPx(((e.clientX - r.left) / r.width) * art.size, ((e.clientY - r.top) / r.height) * art.size);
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
    const { x, art, g } = this;
    const Z = this.Z;
    const s = art.s * Z;
    x.imageSmoothingEnabled = false;
    x.drawImage(art.base[0], 0, 0, art.size * Z, art.size * Z);
    art.drawNodes(x, Z);
    // 노란 원 바깥은 어둡게
    const [cx, cy] = art.toPx(0, 0);
    x.fillStyle = 'rgba(6,8,14,0.45)';
    x.beginPath(); x.rect(0, 0, art.size * Z, art.size * Z); x.arc(cx * Z, cy * Z, g.startR * s, 0, Math.PI * 2, true); x.fill();
    x.strokeStyle = '#ffe08a'; x.lineWidth = 3; x.setLineDash([10, 6]);
    x.beginPath(); x.arc(cx * Z, cy * Z, g.startR * s, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
    const ring = (p, col, fill) => {
      const [px, py] = art.toPx(p.x, p.z);
      x.beginPath(); x.arc(px * Z, py * Z, g.terrR('manor') * s, 0, Math.PI * 2);
      if (fill) { x.fillStyle = fill; x.fill(); }
      x.strokeStyle = col; x.lineWidth = 3; x.stroke();
      return [px * Z, py * Z];
    };
    if (this.sel) {
      const [px, py] = ring(this.sel, '#ffd36a', 'rgba(255,211,106,0.22)');
      x.font = `${Math.round(13 * Z)}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('🏛', px, py);
    }
    if (this.hover && this.hover !== this.sel) ring(this.hover, g.startOk(this.hover).ok ? '#7fe9ff' : '#ff5050');
  }

  close() {
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
  }
}
