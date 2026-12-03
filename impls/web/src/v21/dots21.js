import * as THREE from 'three';

// 멀리서 보면 사람·늑대가 점으로(지도처럼). 카메라가 near보다 멀어지면 몸이 작아지며 점이 짙어지고, far에서 점만 남는다.
// 점은 화면에서 늘 같은 픽셀 크기(작은 원)로 보이게 한다(P22: 너무 커서 줄임). 지도 보기면 지도 면(높이 0)에 붙인다.
// 점 색: 시민은 일마다 밝은 색(바위·흙과 안 섞이게), 모험가 파랑, 늑대 빨강
const COLORS = { wood: 0xf5a142, stone: 0xd9c2ff, build: 0xffe14d, adv: 0x4fa3ff, wolf: 0xe0453a, elite: 0x8a1020 };

let tex = null;
function circleTex() {
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.beginPath(); x.arc(16, 16, 15, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#fff';
  x.beginPath(); x.arc(16, 16, 11.5, 0, Math.PI * 2); x.fill();
  tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

export class Dots {
  constructor(g) {
    this.g = g;
    this.map = new Map();
    this.near = 64;
    this.far = 110;
    this.on = true;
  }

  colorOf(e, kind) {
    if (kind === 'cit') return COLORS[e.job];
    if (kind === 'wolf') return e.elite ? COLORS.elite : COLORS.wolf;
    return COLORS.adv;
  }

  sprite(e, kind) {
    let s = this.map.get(e);
    if (!s) {
      s = new THREE.Sprite(new THREE.SpriteMaterial({ map: circleTex(), transparent: true, depthTest: false, depthWrite: false }));
      s.renderOrder = 10;
      this.g.scene.add(s);
      this.map.set(e, s);
    }
    s.material.color.setHex(this.colorOf(e, kind));
    return s;
  }

  update() {
    const g = this.g;
    const d = g.world.distance;
    const k = this.on ? Math.max(0, Math.min(1, (d - this.near) / (this.far - this.near))) : 0;
    this.k = k;
    const seen = new Set();
    const unit = g.screenUnit();
    const minPx = g.world.pixelOn ? g.pixelPx * 2 : 0; // 픽셀아트에서 칸보다 작으면 사라진다
    const flat = g.mapArt?.k ?? 0;
    const each = (e, kind, size) => {
      const base = (e.model.userData.baseS ??= e.model.scale.x);
      // 지도 보기에서는 몸을 아주 작게(점만): 픽셀아트 외곽선이 지도 위에 비치지 않게
      e.model.scale.setScalar(base * (1 - 0.75 * k) * (flat > 0.85 ? 0.001 : 1));
      if (k <= 0.01 || !e.model.visible) return;
      const s = this.sprite(e, kind);
      seen.add(e);
      const w = unit * Math.max(minPx, 5 * size) * (0.6 + 0.4 * k);
      s.scale.set(w, w, 1);
      s.position.set(e.pos.x, (g.hAt(e.pos.x, e.pos.z) + 1.2) * (1 - flat), e.pos.z);
      s.material.opacity = Math.min(1, k * 1.4);
      s.visible = true;
    };
    for (const c of g.people.list) each(c, 'cit', 1);
    for (const a of g.advs.list) each(a, 'adv', 1.3);
    for (const w of g.wild.wolves) each(w, 'wolf', w.elite ? 1.6 : 1.1);
    for (const [e, s] of this.map) {
      if (seen.has(e)) continue;
      if (g.people.list.includes(e) || g.advs.list.includes(e) || g.wild.wolves.includes(e)) { s.visible = false; continue; }
      g.scene.remove(s);
      s.material.dispose();
      this.map.delete(e);
    }
  }
}
