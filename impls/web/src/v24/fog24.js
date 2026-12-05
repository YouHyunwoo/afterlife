import * as THREE from 'three';
import { riseSession } from '../v21/rise22.js';

// P24 월드 안개: 모름(검정) · 밝혔음(어둡게) · 지금 보임.
// 땅 칸마다 known(한 번이라도 봄)과 vis(지금 보임). 땅 높이를 따라 덮는 얇은 판에 그려 3D와 2D 지도 위에 함께 덮는다.
export class Fog {
  constructor(g) {
    this.g = g;
    const T = g.terrain;
    this.T = T;
    this.n = T.n;
    this.known = new Uint8Array(this.n * this.n);
    this.vis = new Uint8Array(this.n * this.n);
    // 되돌림: 앞 도전에서 밝힌 지도는 남는다(같은 땅)
    const S = riseSession();
    if (S?.fogKnown?.length === this.known.length) this.known.set(S.fogKnown);
    this.t = 0;
    this.c = document.createElement('canvas');
    this.c.width = this.c.height = this.n;
    this.x = this.c.getContext('2d');
    this.img = this.x.createImageData(this.n, this.n);
    this.tex = new THREE.CanvasTexture(this.c);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearFilter;
    const ms = g.p.mapSize;
    const seg = this.n;
    const geo = new THREE.PlaneGeometry(ms, ms, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, g.hAt(pos.getX(i), pos.getZ(i)) + 0.4);
    geo.computeBoundingSphere();
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, fog: false }));
    this.mesh.renderOrder = 9; // 땅·건물·지도(6~8) 위, 점(10) 아래
    g.scene.add(this.mesh);
    this.dirty = true;
  }

  cellOf(p) { const [i, j] = this.T.toCell(p.x, p.z); return this.T.inside(i, j) ? j * this.n + i : -1; }
  knownAt(p) { const k = this.cellOf(p); return k >= 0 && this.known[k] > 0; }
  visAt(p) { const k = this.cellOf(p); return k >= 0 && this.vis[k] > 0; }

  // 원 하나를 밝힌다
  light(p, r) {
    const T = this.T;
    const [ci, cj] = T.toCell(p.x, p.z);
    const rc = Math.ceil(r / T.cell);
    const r2 = (r / T.cell) ** 2;
    for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
      if (di * di + dj * dj > r2) continue;
      const i = ci + di, j = cj + dj;
      if (!T.inside(i, j)) continue;
      const k = j * this.n + i;
      this.vis[k] = 1;
      if (!this.known[k]) { this.known[k] = 1; this.newly = (this.newly || 0) + 1; }
    }
  }

  update(dt) {
    const g = this.g;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.25;
    this.vis.fill(0);
    if (g.manor) this.light(g.manor.pos, 24);
    for (const b of g.buildings) if (!b.ruined && b.type !== 'manor') this.light(b.pos, b.type === 'tower' ? 18 : 12);
    for (const c of g.people.list) {
      if (!c.model.visible) continue;
      this.light(c.pos, c.job === 'soldier' ? 14 : 8);
    }
    for (const d of g.army?.downed || []) this.light(d.c.pos, 5);
    this.draw();
  }

  draw() {
    const D = this.img.data;
    for (let k = 0; k < this.n * this.n; k++) {
      const a = this.vis[k] ? 0 : this.known[k] ? 120 : 236;
      D[k * 4] = 6; D[k * 4 + 1] = 8; D[k * 4 + 2] = 14; D[k * 4 + 3] = a;
    }
    this.x.putImageData(this.img, 0, 0);
    this.tex.needsUpdate = true;
  }

  dispose() {
    this.g.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.tex.dispose();
  }
}
