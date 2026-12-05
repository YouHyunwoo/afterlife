import { People } from '../v21/people21.js';
import { Wild } from '../v21/wild21.js';
import { settlementModel } from '../v18/models18.js';
import { DUSK, LIGHT } from '../v21/content21.js';

// P24 시민: 병사(job 'soldier')는 일 나누기에서 빠지고, 밤에도 집에 들어가지 않는다(Army가 움직인다).
export class People24 extends People {
  workers() { return this.list.filter((c) => c.job !== 'soldier' && !(c.armorT > 0)); }

  plan(now = false) {
    const all = this.list;
    this.list = this.workers();
    try { super.plan(now); } finally { this.list = all; }
  }

  hurt(c, dmg, by) {
    if (c.job === 'soldier' || c.armorT > 0) { this.g.army.hurt(c, dmg, by); return; }
    super.hurt(c, dmg, by);
  }

  onDawn() { for (const c of this.list) if (c.job !== 'soldier') c.hp = c.maxHp; }

  update(dt) {
    const g = this.g;
    this.planT -= dt;
    this.supplyT = (this.supplyT || 0) - dt;
    if (this.supplyT <= 0) { this.supplyT = 1; g.supplySites(); }
    this.plan();
    const tod = g.tod;
    if (tod < LIGHT - 20 && this.list.length + (g.army?.downed.length || 0) < (g.p.popCap ?? 40)) {
      this.arriveT -= dt;
      if (this.arriveT <= 0) { this.arriveT = g.p.arriveEvery ?? 12; if (this.freeBed()) this.arrive(); }
    }
    for (const c of [...this.list]) {
      if (c.job === 'soldier' || c.armorT > 0) continue; // 병사·갑옷 입고 벗는 중: Army
      c.moving = 0;
      if (c.act > 0) c.act = Math.max(0, c.act - dt * 2);
      if (c.fleeT > 0) { c.fleeT -= dt; this.goHome(c, dt); continue; }
      if (tod >= DUSK) { this.goHome(c, dt); continue; }
      c.model.visible = true;
      const w = g.wild.nearestWolf(c.pos, 6);
      if (w) { c.fleeT = 5; this.think(c, '늑대를 보고 집으로 달아났다.'); continue; }
      this.work(c, dt);
    }
  }

  summary() {
    const jobs = { wood: 0, stone: 0, build: 0, soldier: 0 };
    for (const c of this.list) jobs[c.armorT > 0 ? 'soldier' : c.job]++;
    jobs.soldier += this.g.army?.downed.length || 0;
    return { pop: this.list.length + (this.g.army?.downed.length || 0), beds: this.beds(), jobs, homeless: this.list.filter((c) => !c.home || c.home.ruined).length };
  }
}

// P24 늑대 굴: 체력이 있어 무너뜨릴 수 있다. 셋 + 가장 먼 곳에 우두머리 굴 하나.
export class Wild24 extends Wild {
  start() {
    const g = this.g;
    super.start();
    const L = 'ABCDEFG';
    this.dens.forEach((d, i) => { d.name = `굴 ${L[i]}`; d.hp = d.maxHp = g.p.denHp ?? 240; });
    // 우두머리 굴: 영주관에서 가장 먼 열린 땅(다른 굴과 30m 넘게)
    const home = g.home;
    let best = null;
    let bd = 0;
    const half = g.world.half - 8;
    for (let k = 0; k < 500; k++) {
      const p = g.terrain.nearestOpen((g.rng() * 2 - 1) * half, (g.rng() * 2 - 1) * half);
      if (Math.abs(p.x) > half || Math.abs(p.z) > half || g.terrain.blockedCircle(p, 2.5)) continue;
      if (this.dens.some((d) => Math.hypot(d.pos.x - p.x, d.pos.z - p.z) < 30)) continue;
      const d = Math.hypot(p.x - home.x, p.z - home.z);
      if (d > bd) { bd = d; best = p; }
    }
    if (best) {
      this.addDen(best);
      const b = this.dens[this.dens.length - 1];
      b.boss = true;
      b.name = '👑 우두머리 굴';
      b.hp = b.maxHp = g.p.bossHp ?? 650;
      b.model.scale.setScalar(1.05);
      for (let i = 0; i < (g.p.bossExtra ?? 2); i++) this.spawnWolf(b);
      for (let i = 0; i < (g.p.bossElites ?? 2); i++) this.spawnWolf(b, true);
    }
  }

  // 굴을 무너뜨림: 그 굴의 늑대는 흩어져 마을로 달려든다
  destroyDen(d, by) {
    const g = this.g;
    const i = this.dens.indexOf(d);
    if (i < 0) return;
    this.dens.splice(i, 1);
    g.scene.remove(d.model);
    const rub = settlementModel('den');
    rub.scale.setScalar(0.5);
    rub.position.set(d.pos.x, g.hAt(d.pos.x, d.pos.z) - 0.4, d.pos.z);
    rub.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.35); } });
    g.scene.add(rub);
    d.dead = true;
    let n = 0;
    for (const w of this.wolves) if (w.den === d) { w.state = 'raid'; n++; }
    g.army?.onDenDown(d, n, by);
  }
}
