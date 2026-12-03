import * as THREE from 'three';
import { wolfModel, settlementModel, mat } from '../v18/models18.js';
import { LIGHT, GOODS } from './content20.js';

// 위협(92번 9절, P20a): 들짐승(숲의 늑대 굴, 날마다 커지고 어두우면 마을로)과
// 유랑자(반감으로 떠난 시민: 숲에 야영하고 어두우면 장터를 턴다. 일부는 돌아오고, 오래 두면 정착민·산적으로 굳는다).
export class Wild {
  constructor(g) {
    this.g = g;
    this.dens = [];
    this.wolves = [];
    this.camps = [];
    this.vagrants = [];
    this.settlers = 0;
    this.vagrantsEver = 0;
  }

  start() {
    const g = this.g;
    const home = g.home;
    const cand = g.forests.filter((f) => { const d = Math.hypot(f.x - home.x, f.z - home.z); return d > 45 && d < 115; }).sort(() => g.rng() - 0.5);
    const n = g.p.dens ?? 3;
    for (const f of cand) {
      if (this.dens.length >= n) break;
      if (this.dens.some((d) => Math.hypot(d.pos.x - f.x, d.pos.z - f.z) < 40)) continue;
      const pos = g.terrain.nearestOpen(f.x, f.z);
      if (g.terrain.blockedCircle(pos, 2.5)) continue;
      this.addDen(pos);
    }
    for (let k = 0; this.dens.length < n && k < 60; k++) {
      const a = g.rng() * Math.PI * 2;
      const r = 55 + g.rng() * 50;
      const pos = g.terrain.nearestOpen(home.x + Math.cos(a) * r, home.z + Math.sin(a) * r);
      if (Math.abs(pos.x) > g.world.half - 6 || Math.abs(pos.z) > g.world.half - 6) continue;
      this.addDen(pos);
    }
  }

  addDen(pos) {
    const g = this.g;
    const model = settlementModel('den');
    model.scale.setScalar(0.7);
    model.position.set(pos.x, g.hAt(pos.x, pos.z), pos.z);
    g.scene.add(model);
    for (const n of [...g.nodes]) if (Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < 3.5) g.removeNode(n);
    const d = { pos, model, id: this.dens.length + 1 };
    this.dens.push(d);
    for (let i = 0; i < (g.p.denStart ?? 3); i++) this.spawnWolf(d);
  }

  spawnWolf(den) {
    const g = this.g;
    const model = wolfModel({ color: 0x6a6a72, scale: 0.95 });
    const pos = { x: den.pos.x + (g.rng() - 0.5) * 4, z: den.pos.z + 3 + g.rng() * 2 };
    model.position.set(pos.x, g.hAt(pos.x, pos.z), pos.z);
    g.scene.add(model);
    const w = { pos, model, den, hp: 28, maxHp: 28, state: 'roam', cd: 0, moving: 0, act: 0, speed: 4.6 };
    this.wolves.push(w);
  }

  wolvesNear(pos, r) { return this.wolves.filter((w) => Math.hypot(w.pos.x - pos.x, w.pos.z - pos.z) < r).length; }

  nearestWolf(pos, r, ok) {
    let best = null;
    let bd = r;
    for (const w of this.wolves) { if (ok && !ok(w)) continue; const d = Math.hypot(w.pos.x - pos.x, w.pos.z - pos.z); if (d < bd) { bd = d; best = w; } }
    return best;
  }

  hurtWolf(w, dmg) {
    w.hp -= dmg;
    w.hitT = 0.15;
    if (w.state === 'roam') { w.state = 'hunt'; w.huntT = 8; }
    if (w.hp > 0) return false;
    this.g.scene.remove(w.model);
    this.wolves.splice(this.wolves.indexOf(w), 1);
    this.g.stats.wolvesKilled++;
    return true;
  }

  // 새벽: 굴마다 무리가 자란다. 유랑자는 돌아오거나, 오래되면 굳는다.
  onDawn() {
    const g = this.g;
    for (const d of this.dens) {
      const n = this.wolves.filter((w) => w.den === d).length;
      const grow = g.p.denGrow ?? 1;
      for (let i = 0; i < grow && n + i < (g.p.denMax ?? 8); i++) this.spawnWolf(d);
    }
    for (const w of this.wolves) if (w.state === 'raid') w.state = 'return';
    // 유랑자
    const th = g.threads;
    const lowTax = !th.has('tax') || (th.dial('tax', 'head') <= 1 && th.dial('tax', 'income') <= 1);
    const cheapFood = g.market.price.food < GOODS.food.base * 1.1 && g.market.stock.food > 8;
    const back = [];
    for (const v of [...this.vagrants]) {
      if (v.kind !== 'vagrant') continue;
      v.vdays++;
      const chance = 0.08 + (lowTax ? 0.2 : 0) + (cheapFood ? 0.15 : 0) + (th.has('ration') ? 0.08 : 0) - (g.threads.levyRecent > 0 ? 0.15 : 0);
      if (g.rng() < chance) { this.returnHome(v); back.push(v.name); continue; }
      if (v.vdays >= 2 && g.rng() < 0.5) this.harden(v);
    }
    if (back.length) g.addNews(`유랑자 ${back.join(', ')}(이) 마을로 돌아왔다${lowTax ? '(세금이 가벼워졌다는 소문)' : cheapFood ? '(먹을 게 넘친다는 소문)' : ''}.`, 'good');
  }

  // ---------- 유랑자 ----------
  makeVagrant(c) {
    const g = this.g;
    const camp = this.campFor();
    c.kind = 'vagrant';
    c.camp = camp;
    c.vdays = 0;
    c.stolen = 0;
    c.task = 'camp';
    c.model.visible = true;
    g.people.setShirt(c, 0x5a5a5a);
    this.vagrants.push(c);
    this.vagrantsEver++;
    camp.members.push(c);
  }

  campFor() {
    const g = this.g;
    const live = this.camps.find((c) => c.members.length < 6);
    if (live) return live;
    const home = g.manor.pos;
    const cand = g.forests.filter((f) => { const d = Math.hypot(f.x - home.x, f.z - home.z); return d > 28 && d < 60; });
    const f = cand.length ? cand[Math.floor(g.rng() * cand.length)] : { x: home.x + 35, z: home.z + 20 };
    const pos = g.terrain.nearestOpen(f.x + (g.rng() - 0.5) * 6, f.z + (g.rng() - 0.5) * 6);
    const model = new THREE.Group();
    const hide = mat(0x6a5a48);
    for (const [x, z] of [[-1.2, 0], [1.1, -0.6]]) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.5, 5), hide); t.position.set(x, 0.75, z); t.castShadow = true; model.add(t); }
    const fire = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 5), new THREE.MeshStandardMaterial({ color: 0x401000, emissive: 0xff7a30, emissiveIntensity: 0.8 }));
    fire.position.set(0, 0.3, 1);
    model.add(fire);
    model.position.set(pos.x, g.hAt(pos.x, pos.z), pos.z);
    g.scene.add(model);
    for (const n of [...g.nodes]) if (Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < 2.5) g.removeNode(n);
    const camp = { pos, model, members: [], id: this.camps.length + 1 };
    this.camps.push(camp);
    g.addNews('숲에 유랑자들의 야영지가 생겼다.', 'bad');
    return camp;
  }

  returnHome(v) {
    const g = this.g;
    this.vagrants.splice(this.vagrants.indexOf(v), 1);
    v.camp.members = v.camp.members.filter((o) => o !== v);
    delete v.kind;
    v.resent = 50;
    v.hunger = 0;
    v.fed = true;
    v.home = null;
    const bed = g.people.findBed(v);
    if (bed) g.people.moveIn(v, bed);
    v.job = null;
    v.friends = [];
    g.people.list.push(v);
    g.people.chooseJob(v, true);
    g.people.think(v, '숲에서 돌아왔다. 아직 마음이 다 풀리진 않았다.');
    g.stats.returned++;
    g.logEvent('return', { name: v.name });
  }

  harden(v) {
    const g = this.g;
    if (v.stolen > 8 || g.rng() < 0.45) {
      v.kind = 'bandit';
      g.people.setShirt(v, 0x3a2020);
      g.addNews(`유랑자 ${v.name}(이) 산적이 되었다. 다시는 시민으로 돌아오지 않는다. 낮에도 캐러 나간 시민을 턴다.`, 'bad');
      g.logEvent('bandit', { name: v.name });
    } else {
      v.kind = 'settler';
      this.vagrants.splice(this.vagrants.indexOf(v), 1);
      v.camp.members = v.camp.members.filter((o) => o !== v);
      g.scene.remove(v.model);
      this.settlers++;
      g.addNews(`유랑자 ${v.name}(이) 숲 밖에 터를 잡았다. 다시는 시민으로 돌아오지 않는다.`, 'warn');
      g.logEvent('settler', { name: v.name });
    }
  }

  vagrantCount() { return this.vagrants.filter((v) => v.kind === 'vagrant').length; }
  banditCount() { return this.vagrants.filter((v) => v.kind === 'bandit').length; }

  // ---------- 매 프레임 ----------
  update(dt) {
    const g = this.g;
    const P = g.people;
    const tod = g.tod;
    const dark = tod >= LIGHT;
    // 어두워지면 굴마다 무리의 절반이 마을로
    if (dark && !this.raidSent) {
      this.raidSent = true;
      let sent = 0;
      // 첫날 밤은 조용하다. 둘째 밤부터 가까운 굴(90 안)에서 무리의 일부가 온다.
      for (const d of g.day >= (g.p.firstRaidDay ?? 2) ? this.dens : []) {
        if (Math.hypot(d.pos.x - g.manor.pos.x, d.pos.z - g.manor.pos.z) > 90) continue;
        const pack = this.wolves.filter((w) => w.den === d && w.state !== 'raid');
        const k = Math.floor(pack.length * (g.p.raidShare ?? 0.4));
        for (const w of pack.slice(0, k)) { w.state = 'raid'; sent++; }
      }
      if (sent) { g.stats.raids++; g.addNews(`어둠이 내렸다. 늑대 ${sent}마리가 마을로 온다.`, 'bad'); }
      this.nightSteal = { goods: 0, coin: 0 };
      for (const v of this.vagrants) v.task = 'steal';
    }
    if (!dark && this.raidSent) {
      this.raidSent = false;
      if (this.nightSteal && (this.nightSteal.goods || this.nightSteal.coin)) g.addNews(`밤사이 유랑자가 장터를 털어 갔다(물건 ${this.nightSteal.goods} · 금화 ${Math.round(this.nightSteal.coin)}).`, 'bad');
      for (const v of this.vagrants) v.task = 'camp';
    }
    // 영주관 지킴이(집사의 쇠뇌): 가까운 늑대를 쏜다
    const m = g.manor;
    this.manorCd = (this.manorCd || 0) - dt;
    if (m && this.manorCd <= 0) {
      const w = this.nearestWolf(m.pos, 12);
      if (w) { this.manorCd = 1.3; g.shot({ x: m.pos.x, z: m.pos.z }, w.pos, 0xffe0a0); this.hurtWolf(w, 12); }
    }
    // 망루: 다 지은 망루는 다가오는 늑대를 쏜다
    for (const t of g.buildings) {
      if (t.type !== 'tower' || !t.done || t.ruined) continue;
      t.cd = (t.cd || 0) - dt;
      if (t.cd > 0) continue;
      const w = this.nearestWolf(t.pos, 16);
      if (w) { t.cd = 1.4; g.shot({ x: t.pos.x, z: t.pos.z }, w.pos, 0xffd0a0); this.hurtWolf(w, 10); }
    }
    for (const w of [...this.wolves]) this.wolfAI(w, dt, dark);
    for (const v of [...this.vagrants]) this.vagrantAI(v, dt, dark);
    // 들고 있는 것
    for (const w of this.wolves) { w.moving = w.moving > 0 ? w.moving : 0; if (w.hitT > 0) w.hitT -= dt; }
    void P;
  }

  wolfAI(w, dt, dark) {
    const g = this.g;
    const P = g.people;
    w.moving = 0;
    if (w.act > 0) w.act = Math.max(0, w.act - dt * 2);
    w.cd -= dt;
    const bite = (target, isCit) => {
      const d = Math.hypot(target.pos.x - w.pos.x, target.pos.z - w.pos.z);
      if (d > (isCit ? 1.3 : target.r + 1)) { P.moveTo(w, target.pos.x, target.pos.z, isCit ? 1.1 : target.r + 0.8, w.speed, dt); return; }
      w.face = Math.atan2(target.pos.x - w.pos.x, target.pos.z - w.pos.z);
      if (w.cd <= 0) { w.cd = 1; w.act = 1; if (isCit) P.hurt(target, 6, '늑대'); else g.damage(target, g.p.wolfBite ?? 3); }
    };
    // 가까운 시민(밖에 나와 있는)을 노린다
    const prey = () => {
      let best = null;
      let bd = w.state === 'raid' ? 12 : 9;
      for (const c of P.list) { if (!c.model.visible) continue; const d = Math.hypot(c.pos.x - w.pos.x, c.pos.z - w.pos.z); if (d < bd) { bd = d; best = c; } }
      return best;
    };
    // 울타리: 밖에서 안쪽 목표로 가려면 그 자리 울타리를 먼저 부숴야 한다(부서진 칸·빈틈으로는 들어온다)
    const fenceBlock = (target) => {
      const F = g.fence;
      if (!F.r) return false;
      const m = g.manor.pos;
      const dw = Math.hypot(w.pos.x - m.x, w.pos.z - m.z);
      const dtg = Math.hypot(target.pos.x - m.x, target.pos.z - m.z);
      if (dw < F.r + 0.4 || dtg > F.r) return false;
      const q = g.segAt(w.pos);
      if (!q || !q.built || q.hp <= 0) return false;
      if (Math.hypot(q.pos.x - w.pos.x, q.pos.z - w.pos.z) > 1.6) { P.moveTo(w, q.pos.x, q.pos.z, 1.3, w.speed, dt); return true; }
      w.face = Math.atan2(q.pos.x - w.pos.x, q.pos.z - w.pos.z);
      if (w.cd <= 0) { w.cd = 1; w.act = 1; g.damageSeg(q, (g.p.wolfBite ?? 3) * 3); }
      return true;
    };
    if (w.state === 'raid') {
      const c = prey();
      if (c) { if (!fenceBlock(c)) bite(c, true); return; }
      // 가장 가까운 건물을 친다
      let tb = null;
      let bd = Infinity;
      for (const b of g.buildings) { if (b.ruined || !b.done) continue; const d = Math.hypot(b.pos.x - w.pos.x, b.pos.z - w.pos.z); if (d < bd) { bd = d; tb = b; } }
      if (tb && !fenceBlock(tb)) bite(tb, false);
      return;
    }
    if (w.state === 'return') {
      if (P.moveTo(w, w.den.pos.x, w.den.pos.z + 3, 3, w.speed * 0.8, dt) <= 0) w.state = 'roam';
      return;
    }
    // 굴 둘레를 돌아다니다 사람이 가까우면 쫓는다
    const c = prey();
    if (c && Math.hypot(c.pos.x - w.den.pos.x, c.pos.z - w.den.pos.z) < 18) { bite(c, true); return; }
    if (!w.wander || Math.hypot(w.wander.x - w.pos.x, w.wander.z - w.pos.z) < 1 || g.rng() < dt * 0.05) {
      const a = g.rng() * Math.PI * 2;
      const r = 3 + g.rng() * 12;
      w.wander = g.terrain.nearestOpen(w.den.pos.x + Math.cos(a) * r, w.den.pos.z + Math.sin(a) * r);
    }
    P.moveTo(w, w.wander.x, w.wander.z, 0.8, w.speed * 0.4, dt);
    void dark;
  }

  vagrantAI(v, dt, dark) {
    const g = this.g;
    const P = g.people;
    v.moving = 0;
    if (v.act > 0) v.act = Math.max(0, v.act - dt * 2);
    v.model.visible = true;
    if (dark && v.task === 'steal') {
      const m = g.marketAt;
      if (P.moveTo(v, m.pos.x, m.pos.z, m.r + 1, v.speed, dt) > 0) return;
      const mult = v.kind === 'bandit' ? 2 : 1;
      let goods = 0;
      for (const k of ['food', 'wood', 'stone']) { const n = Math.min(g.market.stock[k], 2 * mult); g.market.stock[k] -= n; goods += n; }
      let coin = Math.min(g.market.purse, 5 * mult);
      g.market.purse -= coin;
      if (coin < 2 && g.treasury > 0) { const t = Math.min(g.treasury, 4 * mult); g.treasury -= t; coin += t; }
      v.stolen += goods + coin;
      g.stats.stolen += goods + coin;
      if (this.nightSteal) { this.nightSteal.goods += goods; this.nightSteal.coin += coin; }
      v.task = 'camp';
      return;
    }
    // 산적: 낮에 캐러 나간 시민을 턴다
    if (!dark && v.kind === 'bandit') {
      let prey = null;
      let bd = 22;
      for (const c of P.list) { if (!c.model.visible || c.robbedDay === g.day || c.wallet < 3) continue; const d = Math.hypot(c.pos.x - v.camp.pos.x, c.pos.z - v.camp.pos.z); if (d < bd) { bd = d; prey = c; } }
      if (prey) {
        if (P.moveTo(v, prey.pos.x, prey.pos.z, 1.2, v.speed * 1.1, dt) > 0) return;
        const take = prey.wallet * 0.4;
        prey.wallet -= take;
        prey.robbedDay = g.day;
        prey.resent += 4;
        prey.fleeT = 5;
        P.think(prey, `산적 ${v.name}에게 ${take.toFixed(1)}금화를 털렸다.`);
        v.stolen += take;
        g.stats.stolen += take;
        g.addNews(`산적 ${v.name}(이) ${prey.name}의 돈을 털었다(${take.toFixed(1)}금화).`, 'bad');
        return;
      }
    }
    // 야영지 둘레
    if (!v.wander || Math.hypot(v.wander.x - v.pos.x, v.wander.z - v.pos.z) < 1 || g.rng() < dt * 0.04) {
      const a = g.rng() * Math.PI * 2;
      v.wander = g.terrain.nearestOpen(v.camp.pos.x + Math.cos(a) * 3, v.camp.pos.z + Math.sin(a) * 3);
    }
    P.moveTo(v, v.wander.x, v.wander.z, 0.6, v.speed * 0.5, dt);
  }
}
