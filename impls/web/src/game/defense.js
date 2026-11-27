import { fmt } from './util.js';

// 방어 연구: 번 자원을 적에게 주는 피해로 바꾼다. 세 갈래이고 단계 제한이 없다.
export const LINES = [
  { id: 'soul', name: '영혼', key: 'z', desc: '손길·번개 피해' },
  { id: 'tower', name: '망루', key: 'x', desc: '망루 피해' },
  { id: 'troop', name: '병력', key: 'c', desc: '병사 공격·체력' },
];

export class Defense {
  constructor(g) {
    this.g = g;
    this.levels = { soul: 0, tower: 0, troop: 0 };
    this.spend = { soul: 0, tower: 0, troop: 0 };
  }

  get on() { return !!this.g.p.research; }

  mult(id) { return this.on ? Math.pow(this.g.p.researchMult, this.levels[id]) : 1; }

  cost(id) {
    const p = this.g.p;
    const k = Math.pow(p.researchGrowth, this.levels[id]);
    return { wood: Math.ceil(p.researchWood * k), stone: Math.ceil(p.researchStone * k) };
  }

  note(line, cost) { this.spend[line] += (cost.wood || 0) + (cost.stone || 0); }

  buy(id) {
    const g = this.g;
    if (!this.on || g.ended) return false;
    const cost = this.cost(id);
    if (!g.canAfford(cost)) { g.ui?.toast('자원이 부족합니다'); return false; }
    for (const [k, v] of Object.entries(cost)) g.res[k] -= v;
    this.levels[id]++;
    this.note(id, cost);
    g.recompute();
    g.troops.refresh();
    g.metrics.purchase(g.t, 'research', id);
    return true;
  }

  text(id) { return `${this.levels[id]}단계 · ${fmt(this.mult(id))}배`; }
}
