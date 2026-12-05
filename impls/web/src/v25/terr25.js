import * as THREE from 'three';
import { Z25 } from './content25.js';

// P25 마을 영역: 땅 칸(2m)을 칠한 모임. 넓이(칸 수)는 정해져 있고 강화로 늘어난다.
// 울타리 둘레는 칠한 칸의 가장자리를 마칭 스퀘어로 따서(곧은 2m · 비스듬한 1.4m 마디) 만든다.
// Town21의 원 기반 코드(울타리·지도·안쪽 판정)는 칸마다 작은 원 하나로 넘겨 그대로 쓴다(id = 칸 번호).
export class Territory {
  constructor(g) {
    this.g = g;
    this.T = g.terrain;
    this.n = this.T.n;
    this.cells = new Uint8Array(this.n * this.n);
    this.ver = 1;
    this.cache = null;
  }

  quota() { return this.g.terrQuota ? this.g.terrQuota() : Z25.cellsBase; }
  count(cells = this.cells) { let c = 0; for (let k = 0; k < cells.length; k++) c += cells[k]; return c; }
  idxOf(pos) { const [i, j] = this.T.toCell(pos.x, pos.z); return this.T.inside(i, j) ? j * this.n + i : -1; }
  has(pos) { const k = this.idxOf(pos); return k >= 0 && this.cells[k] === 1; }

  // 칠할 수 있는 칸인가: 막힌 땅(산) · 지도 가장자리 2칸 · 소굴 위협 범위 안은 안 됨
  why(i, j) {
    const T = this.T;
    if (!T.inside(i, j) || i < 2 || j < 2 || i >= this.n - 2 || j >= this.n - 2) return '지도 끝';
    if (T.block[T.idx(i, j)]) return '산지';
    const p = T.center(i, j);
    if (this.g.wild?.lairs?.some((l) => Math.hypot(l.pos.x - p.x, l.pos.z - p.z) < Z25.lairThreat)) return '소굴 25m 안';
    return null;
  }

  // 처음: 영주관 둘레 반경 r
  init(pos, r) {
    this.cells.fill(0);
    const T = this.T;
    const [ci, cj] = T.toCell(pos.x, pos.z);
    const rc = Math.ceil(r / T.cell);
    for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
      const i = ci + di, j = cj + dj;
      const p = T.center(i, j);
      if (Math.hypot(p.x - pos.x, p.z - pos.z) > r || this.why(i, j)) continue;
      this.cells[j * this.n + i] = 1;
    }
    this.keepConnected(this.cells, pos);
    this.bump();
  }

  bump() { this.ver++; this.cache = null; }

  // 영주관 칸과 이어진 덩어리만 남긴다(떨어진 섬은 뺀다). 뺀 칸 수를 돌려준다
  keepConnected(cells, pos) {
    const n = this.n;
    const k0 = this.idxOf(pos);
    const seen = new Uint8Array(n * n);
    const st = [];
    if (k0 >= 0 && cells[k0]) { seen[k0] = 1; st.push(k0); }
    while (st.length) {
      const k = st.pop();
      const i = k % n, j = (k - i) / n;
      for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const kk = b * n + a;
        if (!cells[kk] || seen[kk]) continue;
        seen[kk] = 1;
        st.push(kk);
      }
    }
    let cut = 0;
    for (let k = 0; k < n * n; k++) if (cells[k] && !seen[k]) { cells[k] = 0; cut++; }
    return cut;
  }

  // 칸마다 작은 원(Town21 원 기반 코드용). id = 칸 번호
  circles() {
    if (this.cache) return this.cache;
    const T = this.T;
    const out = [];
    for (let k = 0; k < this.cells.length; k++) {
      if (!this.cells[k]) continue;
      const i = k % this.n, j = (k - i) / this.n;
      const p = T.center(i, j);
      out.push({ x: p.x, z: p.z, R: T.cell * 0.72, id: k });
    }
    out.mask = this.cells.slice();
    this.cache = out;
    return out;
  }

  // pos 둘레 반경 r가 모두 영역 안인가(건물 자리)
  covers(pos, r, cells = this.cells) {
    const T = this.T;
    const rc = Math.ceil((r + T.cell) / T.cell);
    const [ci, cj] = T.toCell(pos.x, pos.z);
    for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
      const i = ci + di, j = cj + dj;
      const p = T.center(i, j);
      // 칸 사각형과 원이 겹치나
      const qx = Math.max(Math.abs(p.x - pos.x) - T.cell / 2, 0), qz = Math.max(Math.abs(p.z - pos.z) - T.cell / 2, 0);
      if (Math.hypot(qx, qz) > r) continue;
      if (!T.inside(i, j) || !cells[j * this.n + i]) return false;
    }
    return true;
  }

  // 원 목록(id = 칸 번호)에서 칸 마스크를 만들어 둘레를 딴다 → 울타리 현 목록
  boundaryOf(circles) {
    const n = this.n;
    const T = this.T;
    const M = circles.mask || (() => { const m = new Uint8Array(n * n); for (const c of circles) m[c.id] = 1; return m; })();
    const v = (i, j) => (i >= 0 && j >= 0 && i < n && j < n ? M[j * n + i] : 0);
    const P = (x, y) => ({ x: -T.half + (x + 0.5) * T.cell, z: -T.half + (y + 0.5) * T.cell }); // 칸 가운데 좌표계(x, y는 칸 번호, 0.5 단위)
    const out = [];
    const seg = (a, b) => out.push({ a, b, pos: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, ang: Math.atan2(b.z - a.z, b.x - a.x), len: Math.hypot(b.x - a.x, b.z - a.z) });
    for (let j = -1; j < n; j++) for (let i = -1; i < n; i++) {
      const tl = v(i, j), tr = v(i + 1, j), br = v(i + 1, j + 1), bl = v(i, j + 1);
      const c = tl | (tr << 1) | (br << 2) | (bl << 3);
      if (c === 0 || c === 15) continue;
      const top = P(i + 0.5, j), right = P(i + 1, j + 0.5), bottom = P(i + 0.5, j + 1), left = P(i, j + 0.5);
      switch (c) {
        case 1: case 14: seg(left, top); break;
        case 2: case 13: seg(top, right); break;
        case 3: case 12: seg(left, right); break;
        case 4: case 11: seg(right, bottom); break;
        case 6: case 9: seg(top, bottom); break;
        case 7: case 8: seg(left, bottom); break;
        case 5: seg(left, top); seg(right, bottom); break;
        case 10: seg(top, right); seg(left, bottom); break;
        default: break;
      }
    }
    return out;
  }

  // ---------- 편집 화면: 칠한 칸(금빛) · 못 칠하는 칸(붉게) ----------
  showEdit(on) {
    const g = this.g;
    if (on && !this.mesh) {
      this.cv = document.createElement('canvas');
      this.cv.width = this.cv.height = this.n;
      this.cx = this.cv.getContext('2d');
      this.img = this.cx.createImageData(this.n, this.n);
      this.tex = new THREE.CanvasTexture(this.cv);
      this.tex.magFilter = THREE.NearestFilter;
      this.tex.minFilter = THREE.NearestFilter;
      const ms = g.p.mapSize;
      const geo = new THREE.PlaneGeometry(ms, ms, this.n, this.n);
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setY(i, g.hAt(pos.getX(i), pos.getZ(i)) + 0.45);
      this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
      this.mesh.renderOrder = 12;
      g.scene.add(this.mesh);
      this.brush = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, fog: false, side: THREE.DoubleSide }));
      this.brush.rotation.x = -Math.PI / 2;
      this.brush.renderOrder = 13;
      g.scene.add(this.brush);
    }
    if (this.mesh) { this.mesh.visible = on; this.brush.visible = on; }
    if (on) this.drawEdit();
  }

  drawEdit(cells = this.edit || this.cells) {
    if (!this.img) return;
    const D = this.img.data;
    const n = this.n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const o = k * 4;
      if (cells[k]) { D[o] = 255; D[o + 1] = 214; D[o + 2] = 110; D[o + 3] = 120; }
      else if (this.why(i, j)) { D[o] = 200; D[o + 1] = 40; D[o + 2] = 40; D[o + 3] = 70; }
      else { D[o + 3] = 0; }
    }
    this.cx.putImageData(this.img, 0, 0);
    this.tex.needsUpdate = true;
  }

  // 붓 하나 칠하기(add) / 지우기. 넓이가 다 차면 더 칠하지 않는다. 바뀐 칸 수
  stroke(pos, radiusCells, add) {
    const cells = this.edit;
    const T = this.T;
    const [ci, cj] = T.toCell(pos.x, pos.z);
    const m = this.g.manor.pos;
    let left = this.quota() - this.count(cells);
    let changed = 0;
    const rc = Math.ceil(radiusCells);
    for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
      if (di * di + dj * dj > radiusCells * radiusCells + 0.3) continue;
      const i = ci + di, j = cj + dj;
      if (!T.inside(i, j)) continue;
      const k = j * this.n + i;
      if (add) {
        if (cells[k] || left <= 0 || this.why(i, j)) continue;
        cells[k] = 1; left--; changed++;
      } else {
        if (!cells[k]) continue;
        const p = T.center(i, j);
        if (Math.hypot(p.x - m.x, p.z - m.z) < this.g.manor.r + 2.5) continue; // 영주관 자리는 못 지움
        cells[k] = 0; changed++;
      }
    }
    if (changed) this.drawEdit();
    return changed;
  }

  moveBrush(pos, radiusCells) {
    if (!this.brush) return;
    const r = (radiusCells + 0.5) * this.T.cell;
    this.brush.scale.setScalar(r);
    this.brush.position.set(pos.x, this.g.hAt(pos.x, pos.z) + 0.6, pos.z);
  }

  dispose() {
    if (this.mesh) { this.g.scene.remove(this.mesh, this.brush); this.mesh.geometry.dispose(); this.tex.dispose(); }
  }
}
