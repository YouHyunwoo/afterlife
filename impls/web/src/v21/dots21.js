import * as THREE from 'three';

// 멀리서 보면 사람·늑대가 점으로(지도처럼). 카메라가 near보다 멀어지면 몸이 작아지며 점이 짙어지고, far에서 점만 남는다.
// 점은 3D 장면이 아니라 화면 위 2D 캔버스에 찍는다(P22):
//  픽셀아트는 1/px 해상도로 그려 키우므로, 장면 안의 작은 점은 움직일 때마다 칸에 걸치는 모양이 달라져 찌그러져 보였다.
//  이제 정해 둔 원 모양 도장(STAMP)을 화면 칸(U px)에 맞춰 찍어서, 어디로 움직여도 모양이 같다.
// 점 색: 시민은 일마다 밝은 색(바위·흙과 안 섞이게), 모험가 파랑, 늑대 빨강
const COLORS = { wood: '#f5a142', stone: '#d9c2ff', build: '#ffe14d', adv: '#4fa3ff', wolf: '#e8342a', elite: '#c0141c' };

// 원 모양 도장(칸 단위). 4칸은 모서리를 깎은 원, 5칸은 조금 큰 원
const STAMP = {
  4: ['.##.', '####', '####', '.##.'],
  5: ['.###.', '#####', '#####', '#####', '.###.'],
};
const U_CSS = 2; // 도장 한 칸 = 화면 2px(4칸 = 지름 8px). 실제로는 기기 픽셀 정수로 맞춘다

export class Dots {
  constructor(g) {
    this.g = g;
    this.near = 64;
    this.far = 110;
    this.on = true;
    this.v = new THREE.Vector3();
  }

  colorOf(e, kind) {
    if (kind === 'cit') return COLORS[e.job] || COLORS.build;
    if (kind === 'wolf') return e.elite ? COLORS.elite : COLORS.wolf;
    return COLORS.adv;
  }

  canvas() {
    if (this.cv) return this.cv;
    const host = this.g.ui?.$('bubbles');
    if (!host) return null;
    const cv = (this.cv = document.createElement('canvas'));
    cv.className = 'dots22';
    cv.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;image-rendering:pixelated;';
    host.prepend(cv); // 굴 표시 등 다른 화면 표시보다 아래
    this.x = cv.getContext('2d');
    return cv;
  }

  update() {
    const g = this.g;
    const W = g.world;
    const d = W.distance;
    const k = this.on ? Math.max(0, Math.min(1, (d - this.near) / (this.far - this.near))) : 0;
    this.k = k;
    const flat = g.mapArt?.k ?? 0;
    const cv = this.canvas();
    // 캔버스 크기를 화면에 맞춘다(기기 픽셀 비율까지)
    if (cv) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(W.width * dpr);
      const h = Math.round(W.height * dpr);
      if (cv.width !== w || cv.height !== h) {
        cv.width = w; cv.height = h;
        cv.style.width = `${W.width}px`; cv.style.height = `${W.height}px`;
      }
      this.dpr = dpr;
      this.x.setTransform(1, 0, 0, 1, 0, 0);
      this.x.clearRect(0, 0, w, h);
      cv.style.display = k > 0.01 ? '' : 'none';
    }
    const each = (e, kind, big) => {
      const base = (e.model.userData.baseS ??= e.model.scale.x);
      // 지도 보기에서는 몸을 아주 작게(점만): 픽셀아트 외곽선이 지도 위에 비치지 않게
      e.model.scale.setScalar(base * (1 - 0.75 * k) * (flat > 0.85 ? 0.001 : 1));
      if (k <= 0.01 || !e.model.visible || !cv) return;
      this.v.set(e.pos.x, (g.hAt(e.pos.x, e.pos.z) + 1.2) * (1 - flat), e.pos.z);
      const p = W.project(this.v);
      if (!p.visible) return;
      const st = STAMP[big ? 5 : 4];
      const n = st.length;
      // 기기 픽셀로: 한 칸 U는 정수 픽셀(배율이 1.25여도 칸 경계가 흐려지지 않게), 도장 왼쪽 위도 U 칸에 맞춘다
      const U = Math.max(2, Math.round(U_CSS * this.dpr));
      const ox = Math.round((p.x * this.dpr) / U - n / 2) * U;
      const oy = Math.round((p.y * this.dpr) / U - n / 2) * U;
      const x = this.x;
      x.globalAlpha = Math.min(1, k * 1.4);
      x.fillStyle = this.colorOf(e, kind);
      for (let r = 0; r < n; r++) {
        const row = st[r];
        // 한 줄에서 이어진 칸은 사각형 하나로
        let s = -1;
        for (let c = 0; c <= n; c++) {
          const on = c < n && row[c] === '#';
          if (on && s < 0) s = c;
          if (!on && s >= 0) { x.fillRect(ox + s * U, oy + r * U, (c - s) * U, U); s = -1; }
        }
      }
    };
    for (const c of g.people.list) each(c, 'cit', false);
    for (const a of g.advs.list) each(a, 'adv', false);
    for (const w of g.wild.wolves) each(w, 'wolf', !!w.elite);
    if (this.x) this.x.globalAlpha = 1;
  }

  dispose() { this.cv?.remove(); }
}
