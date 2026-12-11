import * as THREE from 'three';
import { BIO27 } from './content27.js';

// P27 바이옴: 땅 칸(2m)마다 종류(숲 · 바위밭)와 남은 생성 횟수(left)를 둔다.
// 단계 = ceil(left / perLevel). 단계가 높을수록 자원이 자주 나오고(나무 · 바위), 하나에 든 양이 많고, 땅 빛이 진하다.
// 자원이 하나 나올 때마다 left가 하나 줄고, 0이 되면 바이옴이 사라진다. 에테론으로 칠하고, 덧칠하면 단계가 쌓인다.
export const KINDS = ['', 'forest', 'rock'];

export class Biome27 {
  constructor(g) {
    this.g = g;
    this.T = g.terrain;
    this.n = this.T.n;
    this.kind = new Uint8Array(this.n * this.n);
    this.left = new Uint8Array(this.n * this.n);
    this.active = new Set();
    this.acc = 0;
    this.dirty = true;
    this.stat = { painted: 0, eter: 0, spawned: 0, gone: 0 };
  }

  lvl(k) { return Math.ceil(this.left[k] / BIO27.perLevel); }

  // 칠할 수 없는 땅: 지도 끝 · 산지 · 소굴 둘레
  why(i, j) {
    const T = this.T;
    if (!T.inside(i, j) || i < 2 || j < 2 || i >= this.n - 2 || j >= this.n - 2) return '지도 끝';
    if (T.block[T.idx(i, j)]) return '산지';
    const p = T.center(i, j);
    if (this.g.wild?.dens?.some((l) => Math.hypot(l.pos.x - p.x, l.pos.z - p.z) < BIO27.lairGap)) return '소굴 곁';
    return null;
  }

  set(k, kind, left) {
    this.kind[k] = left > 0 ? kind : 0;
    this.left[k] = left;
    if (left > 0) this.active.add(k); else this.active.delete(k);
    this.dirty = true;
  }

  // 처음 땅: 원래 숲 · 바위밭 자리는 1단계 바이옴(조금씩 다시 자라다 사라진다)
  seedNatural() {
    const T = this.T;
    const mark = (list, kind) => {
      for (const c of list || []) {
        const rc = Math.ceil(c.r / T.cell);
        const [ci, cj] = T.toCell(c.x, c.z);
        for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
          const i = ci + di, j = cj + dj;
          if (this.why(i, j)) continue;
          const p = T.center(i, j);
          if (Math.hypot(p.x - c.x, p.z - c.z) > c.r) continue;
          const k = j * this.n + i;
          if (!this.kind[k]) this.set(k, kind, BIO27.natural);
        }
      }
    };
    mark(this.g.forests, 1);
    mark(this.g.rockFields, 2);
  }

  // 붓 하나: kind(1 숲 · 2 바위밭)로 한 단계 덧칠. touched: 이번 끌기에서 이미 칠한 칸. budget: 칠할 수 있는 칸-단계 수
  paint(pos, radiusCells, kind, touched, budget) {
    const T = this.T;
    const [ci, cj] = T.toCell(pos.x, pos.z);
    const rc = Math.ceil(radiusCells);
    let n = 0;
    let why = null;
    for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
      if (di * di + dj * dj > radiusCells * radiusCells + 0.3) continue;
      if (n >= budget) return { n, why: why || 'eter' };
      const i = ci + di, j = cj + dj;
      const k = j * this.n + i;
      if (touched.has(k)) continue;
      const w = this.why(i, j);
      if (w) { why ||= w; continue; }
      if (this.kind[k] && this.kind[k] !== kind) { why ||= '다른 바이옴'; continue; }
      if (this.lvl(k) >= BIO27.max) { why ||= `${BIO27.max}단계(가장 진함)`; continue; }
      touched.add(k);
      this.set(k, kind, Math.min(255, this.left[k] + BIO27.perLevel));
      n++;
    }
    return { n, why };
  }

  // 자원 생성
  update(dt) {
    this.acc += dt;
    if (this.acc < 0.5) return;
    const step = this.acc;
    this.acc = 0;
    const g = this.g;
    for (const k of [...this.active]) {
      const L = this.lvl(k);
      if (g.rng() >= BIO27.rate * L * step) continue;
      this.spawn(k, L);
    }
    if (this.dirty) this.draw();
  }

  spawn(k, L) {
    const g = this.g;
    const T = this.T;
    const i = k % this.n, j = (k - i) / this.n;
    const c = T.center(i, j);
    const pos = { x: c.x + (g.rng() - 0.5) * T.cell * 0.8, z: c.z + (g.rng() - 0.5) * T.cell * 0.8 };
    if (T.blockedCircle(pos, 0.6)) return false;
    if (g.nodes.some((o) => Math.abs(o.pos.x - pos.x) < 1.5 && Math.abs(o.pos.z - pos.z) < 1.5)) return false;
    if (g.buildings.some((b) => Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) < b.r + 1)) return false;
    if (g.fence.segs.some((q) => Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z) < 1.2)) return false;
    const type = this.kind[k] === 1 ? 'tree' : 'rock';
    const nd = g.addNode(type, pos);
    nd.amount = Math.round(nd.amount * (BIO27.amount0 + BIO27.amountPer * L));
    nd.model.scale.multiplyScalar(0.75 + 0.1 * L);
    nd.bio = true;
    this.stat.spawned++;
    this.set(k, this.kind[k], this.left[k] - 1);
    if (!this.left[k]) this.stat.gone++;
    return true;
  }

  // ---------- 땅 빛 ----------
  ensureMesh() {
    if (this.mesh) return;
    const g = this.g;
    this.cv = document.createElement('canvas');
    this.cv.width = this.cv.height = this.n;
    this.cx = this.cv.getContext('2d');
    this.img = this.cx.createImageData(this.n, this.n);
    this.tex = new THREE.CanvasTexture(this.cv);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    const ms = g.p.mapSize;
    const geo = new THREE.PlaneGeometry(ms, ms, this.n, this.n);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let q = 0; q < pos.count; q++) pos.setY(q, g.hAt(pos.getX(q), pos.getZ(q)) + 0.12);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    this.mesh.renderOrder = 2;
    g.scene.add(this.mesh);
  }

  draw() {
    this.ensureMesh();
    this.dirty = false;
    const D = this.img.data;
    const n = this.n;
    D.fill(0);
    for (const k of this.active) {
      const L = this.lvl(k);
      const C = BIO27.color[this.kind[k]];
      const o = k * 4;
      D[o] = C[0]; D[o + 1] = C[1]; D[o + 2] = C[2]; D[o + 3] = Math.min(220, 12 + this.left[k] * 19); // 남은 횟수로 진하기: 처음 숲(1) 옅게 · 5단계(10) 진하게
    }
    this.cx.putImageData(this.img, 0, 0);
    this.tex.needsUpdate = true;
    void n;
  }

  // 붓 둘레
  showBrush(on, pos, radiusCells) {
    const g = this.g;
    if (on && !this.brush) {
      this.brush = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), new THREE.MeshBasicMaterial({ color: 0xc8ffb0, transparent: true, opacity: 0.9, depthTest: false, fog: false, side: THREE.DoubleSide }));
      this.brush.rotation.x = -Math.PI / 2;
      this.brush.renderOrder = 13;
      g.scene.add(this.brush);
    }
    if (!this.brush) return;
    this.brush.visible = on;
    if (on && pos) {
      this.brush.scale.setScalar((radiusCells + 0.5) * this.T.cell);
      this.brush.position.set(pos.x, g.hAt(pos.x, pos.z) + 0.6, pos.z);
    }
  }

  // 저장 · 되살리기
  save() { return [...this.active].map((k) => [k, this.kind[k], this.left[k]]); }
  load(list) {
    for (const k of [...this.active]) this.set(k, 0, 0);
    for (const [k, kind, left] of list) this.set(k, kind, left);
    this.draw();
  }

  dispose() {
    const g = this.g;
    if (this.mesh) { g.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.tex.dispose(); }
    if (this.brush) g.scene.remove(this.brush);
  }
}
