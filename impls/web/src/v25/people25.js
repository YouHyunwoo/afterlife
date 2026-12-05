import { People24 } from '../v24/people24.js';
import { DUSK } from '../v21/content21.js';
import { Z25 } from './content25.js';

// P25 시민: 병사는 Army25가 움직인다. 막혀서 기다리는 중(waitT)이면 제자리. 쉬면 천천히 낫는다(교회 ×3).
export class People25 extends People24 {
  hurt(c, dmg, by) {
    if (c.job === 'soldier' || c.armorT > 0) { this.g.army.hurt(c, dmg, by); return; }
    c.calmT = 5;
    super.hurt(c, dmg, by);
  }

  onDawn() { /* 새벽에 다 낫지 않는다: 쉬면 천천히 낫는다 */ }

  moveTo(e, tx, tz, reach, speed, dt) {
    if (e.waitT > 0) {
      e.waitT -= dt;
      const d = Math.hypot(tx - e.pos.x, tz - e.pos.z);
      return d <= reach ? 0 : Math.max(0.0001, d - reach);
    }
    return super.moveTo(e, tx, tz, reach, speed, dt);
  }

  // 울타리도 큐 순서를 지킨다: 새 칸(🪵1씩)은 울타리가 큐 앞의 둘 안에 있고, 그 앞 항목에 모자란 재료가 없을 때만 세운다.
  // (전에는 앞 건물의 재료가 덜 모이면 목수가 울타리로 넘어가 창고 나무를 먼저 써서, 아래에 있는 울타리가 먼저 올라갔다.)
  // 옛 칸 철거 · 부서진 칸 고치기는 나무가 들지 않으니 언제나 한다.
  fenceTurn() {
    const Q = this.g.queue;
    const i = Q.findIndex((q) => q.type === 'fence');
    if (i < 0) return true;
    if (i >= 2) return false;
    return Q.slice(0, i).every((q) => { const n = this.g.queueNeed(q); return n.wood <= 0 && n.stone <= 0; });
  }

  fenceWork(c, dt) {
    if (this.fenceTurn()) return super.fenceWork(c, dt);
    const g = this.g;
    const w = g.stock.wood;
    g.stock.wood = 0; // 차례가 아니면 새 칸에 나무를 쓰지 않는다(철거·수리만)
    try { return super.fenceWork(c, dt); } finally { g.stock.wood = w; }
  }

  // 재료가 다 들어온 수리 항목
  repairsReady() { return this.g.queue.filter((q) => q.repair && q.b.rp && q.b.rp.wood >= q.b.rp.needWood && this.g.buildings.includes(q.b)); }

  // 일 나누기: 다 모인 수리도 공사장처럼 센다(목수를 둔다)
  plan(now = false) {
    const R = this.repairsReady().map((q) => q.b).filter((b) => !b.site);
    const FAKE = { wood: 1, needWood: 1, stone: 0, needStone: 0 };
    for (const b of R) b.site = FAKE;
    try { super.plan(now); } finally { for (const b of R) if (b.site === FAKE) b.site = null; }
  }

  buildWork(c, dt) {
    const g = this.g;
    const ready = this.repairsReady();
    let b = c.site && ready.some((q) => q.b === c.site) ? c.site : null;
    if (!b && !(c.site && (c.site.site || c.site.rb))) {
      let bd = Infinity;
      for (const q of ready) {
        const n = this.list.filter((o) => o !== c && o.site === q.b).length;
        if (n >= 2) continue;
        const d = Math.hypot(q.b.pos.x - c.pos.x, q.b.pos.z - c.pos.z) + n * 12;
        if (d < bd) { bd = d; b = q.b; }
      }
      if (b) c.site = b;
    }
    if (b) {
      if (this.moveTo(c, b.pos.x, b.pos.z, b.r + 0.8, c.speed, dt) > 0) return true;
      c.act = 1;
      b.hp = Math.min(b.maxHp, b.hp + 12 * dt * (g.p.buildMult ?? 1));
      if (b.hp >= b.maxHp) g.repaired(b);
      return true;
    }
    return super.buildWork(c, dt);
  }

  update(dt) {
    super.update(dt);
    const g = this.g;
    const k = Z25.regen * (g.churchOn() ? Z25.churchRegen : 1);
    for (const c of this.list) {
      if (c.job === 'soldier' || c.armorT > 0) continue;
      if (c.calmT > 0) { c.calmT -= dt; continue; }
      if (c.hp < c.maxHp && (c.fleeT || 0) <= 0) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * k * dt * (g.tod >= DUSK ? 2 : 1));
    }
  }
}
