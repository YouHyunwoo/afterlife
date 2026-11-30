import * as M from './meshes.js';
import * as sfx from './sfx.js';

// 마을이 손을 앞지르는 순간과, 시민을 북돋우는 "신의 은총"(코드 이름은 frenzy).
// 손길이 시민에게 닿으면 잠시 빨라지고, 가까운 시민에게 번개처럼 번진다.
const WINDOW = 20; // 앞지름을 보는 구간(초)
const HOLD = 5; // 이어져야 하는 시간(초)

export class Frenzy {
  constructor(g) {
    this.g = g;
    this.open = false;
    this.overtake = null; // { t, day }
    this.held = 0;
    this.hops = []; // 번질 차례를 기다리는 것
    this.stats = { touches: 0, spreads: 0, boosted: 0, possible: 0, idle: 0, citizenSec: 0, maxSpread: 0 };
  }

  // 앞지름은 은총 없이도 알릴 수 있다.
  get on() { return !!(this.g.p.frenzy || this.g.p.overtake); }

  boost(c) { return c.frenzy > this.g.t ? this.g.hands.graceMult(this.g.p.frenzyMult) : 1; }

  show(c) {
    const on = c.frenzy > this.g.t;
    if (on !== !!c.glow) { c.glow = on; M.setCitizenGlow(c.mesh, on); }
    c.mesh.position.y = on ? Math.abs(Math.sin(this.g.t * 12)) * 0.25 : 0; // 땅 높이는 Game이 뒤에 더한다
  }

  dayStart(d) {
    if (this.g.p.frenzy && !this.open && this.g.p.frenzyDay && d >= this.g.p.frenzyDay) this.unlock('day');
  }

  unlock(why) {
    if (this.open) return;
    this.open = true;
    this.g.metrics.log(this.g.t, 'frenzyOpen', { why, day: this.g.day });
    const head = why === 'overtake' ? '마을이 손을 앞질렀다!' : '신의 은총이 열렸다!';
    this.g.ui?.banner(head, '손길로 시민을 쓸면 신의 은총이 번집니다 · 일하는 속도 2배');
  }

  // 손길 한 번: 반경 안 시민에게 은총
  touch(pos) {
    const g = this.g;
    if (!this.open || g.phase !== 'day') return;
    const near = g.citizens.filter((c) => c.mesh.visible && Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) <= g.s.radius);
    if (!near.length) return;
    const chain = { kind: 'frenzy', count: 0 };
    const left = g.hands.graceJumps(g.p.frenzyJumps || Math.max(1, g.chain.boltJumps()));
    const time = g.hands.graceTime(g.p.frenzyTime);
    for (const c of near) {
      const fresh = !(c.frenzy > g.t);
      c.frenzy = g.t + time;
      this.stats.touches++;
      if (!fresh) continue;
      g.juice.grace(c);
      chain.count++;
      if (left > 0) this.hops.push({ from: c, left, chain, at: g.t + 0.07 });
    }
    if (chain.count) sfx.pop(0, false);
  }

  hop(h) {
    const g = this.g;
    const { from } = h;
    const next = g.nearest(g.citizens, from.pos, (c) => c !== from && c.mesh.visible && !(c.frenzy > g.t) && Math.hypot(c.pos.x - from.pos.x, c.pos.z - from.pos.z) <= g.p.frenzyRange);
    if (!next) return;
    next.frenzy = g.t + g.hands.graceTime(g.p.frenzyTime);
    this.stats.spreads++;
    g.juice.grace(next);
    h.chain.count++;
    this.stats.maxSpread = Math.max(this.stats.maxSpread, h.chain.count);
    g.addEffect(M.bolt(from.pos, next.pos, 0xffd166), 0.3, 'bolt');
    sfx.pop(Math.min(12, h.chain.count - 1), false);
    g.ui.combo(h.chain);
    if (h.left > 1) this.hops.push({ from: next, left: h.left - 1, chain: h.chain, at: g.t + 0.07 });
  }

  update(dt) {
    const g = this.g;
    if (!this.on) return;
    if (this.hops.length) {
      const due = this.hops.filter((h) => h.at <= g.t);
      this.hops = this.hops.filter((h) => h.at > g.t);
      for (const h of due) this.hop(h);
    }
    if (g.phase !== 'day') { this.held = 0; return; }
    // 앞지름과 상관없이 시민이 모이면 열린다.
    if (g.p.frenzy && g.p.graceCitizens && !this.open && g.citizens.length >= g.p.graceCitizens) this.unlock('citizens');
    this.stats.citizenSec += g.citizens.length * dt;
    this.stats.idle += g.citizens.filter((c) => !c.task).length * dt;
    if (this.open) {
      this.stats.possible += g.citizens.length * dt;
      this.stats.boosted += g.citizens.filter((c) => c.frenzy > g.t).length * dt;
    }
    if (this.overtake) return;
    const dayStart = g.metrics.days[g.metrics.days.length - 1].start;
    const win = g.metrics.perSec.slice(-WINDOW);
    const sum = (k) => win.reduce((a, s) => a + s[k], 0) / WINDOW;
    // 첫날의 작은 수입이나 하루 시작 직후의 우연은 앞지름으로 보지 않는다.
    const ahead = g.day >= g.p.overtakeFromDay && g.t - dayStart > WINDOW && sum('citizen') >= g.p.frenzyMinRate && sum('citizen') > sum('direct');
    this.held = ahead ? this.held + dt : 0;
    if (this.held < HOLD) return;
    this.overtake = { t: Math.round(g.t), day: g.day };
    g.metrics.overtake = this.overtake;
    g.metrics.log(g.t, 'overtake', { day: g.day, hand: Math.round(sum('direct')), village: Math.round(sum('citizen')) });
    if (g.p.graceCitizens) return; // 기록만 하고 알리지 않는다
    if (this.open || !g.p.frenzy) g.ui.banner('마을이 손을 앞질렀다!', '이제 마을이 손보다 많이 법니다');
    else this.unlock('overtake');
  }
}
