import { Army25 } from '../v25/army25.js';
import { level } from '../v21/rise22.js';
import { SOLDIER25 } from '../v25/content25.js';
import { Z26 } from './content26.js';
import { S } from './sound26.js';

// P26 병력: 깃발을 꽂아도 '마을에 남길 병사'(keep)만큼은 영주관 곁에 남는다(덜 다친 병사가 나가고 다친 병사가 남는다).
// 남길 수는 들판 깃발을 오른쪽으로 끌어(다이얼) 또는 깃발 창의 −/+로 정한다. 훈련장 · 노련한 병사.
export class Army26 extends Army25 {
  constructor(g) {
    super(g);
    const vet = 1 + 0.1 * level('veteran');
    this.baseS.hp *= vet;
    this.baseS.atk *= vet;
    this.keep = 0;
    this.stat = { ...this.stat, keepSets: 0, keepMax: 0 };
  }

  soldierList() { return this.g.people.list.filter((c) => c.job === 'soldier' || (c.armorT > 0 && c.toSoldier)); }
  homeCount() { return this.soldierList().filter((c) => c.flag === this.manorFlag).length; }

  setKeep(n, log = true) {
    this.keep = Math.max(0, Math.min(this.total(), Math.round(n)));
    if (log) {
      this.stat.keepSets++;
      this.stat.keepMax = Math.max(this.stat.keepMax, this.keep);
      this.g.logEvent('keep', { n: this.keep, total: this.total() });
    }
    this.assign();
  }

  // 깃발이 있으면: 남길 수만큼(가장 다친 병사부터) 영주관, 나머지는 깃발로
  assign() {
    const f = this.field;
    const L = this.soldierList();
    if (!f) { for (const c of L) if (c.flag !== this.manorFlag) { c.flag = this.manorFlag; c.target = null; } return; }
    const k = Math.min(this.keep, L.length);
    const sorted = [...L].sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
    sorted.forEach((c, i) => {
      const to = i < k ? this.manorFlag : f;
      if (c.flag !== to) { c.flag = to; c.target = null; c.waitT = 0; }
    });
  }

  plant(pos) {
    const f = super.plant(pos);
    S.horn(this.g.sp ? this.g.sp(pos).p : 0);
    this.assign();
    const out = this.members(f).length;
    if (this.keep && out) this.g.ui?.toast(`🚩 병사 ${out}명 행군 · 🏛 마을에 ${Math.min(this.keep, this.total())}명 남김`);
    return f;
  }

  update(dt) {
    const g = this.g;
    if (!this.opened) return;
    // 훈련장: 공격 간격 −20%
    SOLDIER25.cd = g.get('yard') ? Z26.yardCd : 1.0;
    this.recT = (this.recT || 0) - dt;
    if (this.recT <= 0) {
      this.recT = 1;
      this.reconcile();
      // 새 병사: 집에 남길 자리가 비면 집, 아니면 깃발로
      const f = this.field;
      if (f) {
        let home = this.homeCount();
        for (const c of this.soldierList()) {
          if (c.job !== 'soldier' || c.armorT > 0 || c.flag !== this.manorFlag || c.placed26) continue;
          c.placed26 = true;
          if (home > this.keep) { c.flag = f; c.target = null; home--; }
        }
      }
      if (this.keep > this.total()) this.keep = this.total();
    }
    const f = this.field;
    for (const c of [...g.people.list]) {
      if (c.job !== 'soldier' && !(c.armorT > 0)) continue;
      const hp0 = c.hp;
      this.ai(c, dt);
      // 훈련장: 영주관 곁에서 쉬는 병사는 두 배 빨리 낫는다
      if (g.get('yard') && c.flag === this.manorFlag && c.hp > hp0 && !c.healing) c.hp = Math.min(c.maxHp, c.hp + (c.hp - hp0) * (Z26.yardHeal - 1));
    }
    for (const fl of this.flags) {
      if (fl.manor) continue;
      const fighting = this.members(fl).some((c) => c.target);
      if (fighting && !fl.fighting) {
        this.stat.fights++;
        if (g.t - (fl.lastFightNews || -99) > 20) { g.addNews('⚔ 병사들이 행군하다 적과 맞붙었다.', 'warn'); fl.lastFightNews = g.t; }
      }
      fl.fighting = fighting;
    }
    if (!f) for (const c of this.soldierList()) c.placed26 = true;
  }

  pull() {
    if (this.field) S.pull();
    super.pull();
  }

  hurt(c, dmg, by) {
    super.hurt(c, dmg, by);
    const s = this.g.sp ? this.g.sp(c.pos, true) : { v: 1, p: 0, ok: true };
    if (c.hp <= 0) S.soldierDie(s.p);
    else if (s.ok) S.hurtSoldier(s.v, s.p);
  }

  summary() {
    return { ...super.summary(), keep: this.keep, keepSets: this.stat.keepSets, keepMax: this.stat.keepMax };
  }

  dispose() {
    SOLDIER25.cd = 1.0;
    super.dispose?.();
  }
}
