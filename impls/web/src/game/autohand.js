import * as sfx from './sfx.js';

// 클릭으로 시작해 쓸기로(P14): 처음에는 좌버튼을 누르고 있어야 손길이 닿는다(한 번이 더 세다).
// 첫 강화 "저절로 뻗는 손"을 사면 마우스만 움직여도 닿는 쓸기가 된다.
export class AutoHand {
  constructor(g) {
    this.g = g;
    this.bought = null;
    this.before = { time: 0, down: 0 };
    this.after = { time: 0 };
  }

  get on() { return !!this.g.p.startHold; }

  // 버튼은 건설 막대 맨 앞에 둔다.
  build() {
    if (!this.on) return;
    const g = this.g;
    const c = g.p.autoHandCost;
    const el = document.createElement('button');
    el.className = 'autohand';
    el.innerHTML = `<span class="k">Q</span><div class="n">저절로 뻗는 손</div><div class="c">${Object.entries(c).map(([k, v]) => `${k === 'wood' ? '나무' : '돌'} ${v}`).join(' · ')}</div><div class="c" style="color:var(--muted)">누르지 않아도 마우스만 움직이면 손길이 닿습니다</div>`;
    el.addEventListener('click', () => this.buy());
    g.ui.el.appendChild(el);
    this.el = el;
    this.onKey = (e) => { if (e.key.toLowerCase() === 'q') this.buy(); };
    window.addEventListener('keydown', this.onKey);
  }

  buy() {
    const g = this.g;
    if (this.bought != null || g.paused || g.ended) return;
    const c = g.p.autoHandCost;
    if (!g.canAfford(c)) { g.ui.toast('자원이 모자랍니다'); return; }
    for (const [k, v] of Object.entries(c)) g.res[k] -= v;
    this.bought = g.t;
    g.inputMode = 'sweep';
    g.recompute();
    g.metrics.purchase(g.t, 'autoHand', 'autoHand');
    g.metrics.log(g.t, 'autoHand', {});
    g.ui.banner('저절로 뻗는 손', '이제 누르지 않아도 마우스만 움직이면 손길이 닿습니다');
    g.ui.el.querySelector('.hint').innerHTML = g.ui.hintText();
    g.juice.burstAt(g.cursor.pos, 4, 40, 0xffd166);
    sfx.awaken();
    this.el?.remove();
    window.removeEventListener('keydown', this.onKey);
  }

  update(dt) {
    if (!this.on) return;
    const g = this.g;
    if (this.bought == null) {
      this.before.time += dt;
      if (g.cursor.down && g.world.pointerInside) this.before.down += dt;
      this.el?.classList.toggle('cant', !g.canAfford(g.p.autoHandCost));
    } else this.after.time += dt;
  }

  dispose() { if (this.onKey) window.removeEventListener('keydown', this.onKey); }

  report() {
    return { bought: this.bought == null ? null : Math.round(this.bought * 10) / 10, downShare: this.before.time ? Math.round((this.before.down / this.before.time) * 100) / 100 : 0 };
  }
}
