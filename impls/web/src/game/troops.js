import * as THREE from 'three';
import * as M from './meshes.js';

// 병력: 병영마다 정원이 있고 자원으로 뽑는다. 밤에 가까운 적에게 달려가 막아 선다.
export class Troops {
  constructor(g) {
    this.g = g;
    this.list = [];
    this.trained = 0;
    this.lost = 0;
  }

  get on() { return this.g.f.buildings.includes('barracks'); }

  cap() { return this.g.count('barracks') * (this.g.p.barracksCap + this.g.lv('dCap') + [0, 2, 5][Math.min(2, this.g.powers?.rank('rally') || 0)]); }

  // 정원에 드는 병사 수(유령 제외)
  size() { return this.list.filter((s) => !s.ghost).length; }

  cost() {
    const p = this.g.p;
    const k = Math.pow(p.soldierGrowth, this.size());
    return { wood: Math.ceil(p.soldierWood * k), stone: Math.ceil(p.soldierStone * k) };
  }

  stats() {
    const g = this.g;
    const m = g.defense.mult('troop') * (1 + 0.3 * g.lv('drill')) * (1 + 0.5 * g.lv('dCharge'));
    return { hp: g.p.soldierHp * m, dmg: g.p.soldierDmg * m };
  }

  // 강화하면 이미 뽑은 병사도 강해진다.
  refresh() {
    const { hp } = this.stats();
    for (const s of this.list) {
      s.hp *= hp / s.maxHp;
      s.maxHp = hp;
    }
  }

  train() {
    const g = this.g;
    if (g.ended || this.size() >= this.cap()) return false;
    const cost = this.cost();
    if (!g.canAfford(cost)) return false;
    for (const [k, v] of Object.entries(cost)) g.res[k] -= v;
    g.defense.note('troop', cost);
    const homes = g.buildings.filter((b) => b.built && b.type === 'barracks');
    const home = homes[this.size() % homes.length];
    this.add(home, false);
    this.trained++;
    g.metrics.purchase(g.t, 'soldier', 'soldier');
    return true;
  }

  add(home, ghost) {
    const g = this.g;
    const a = g.rng() * Math.PI * 2;
    const pos = home.pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.8, 0, Math.sin(a) * 1.8));
    const mesh = M.soldierMesh(ghost);
    const bar = M.makeBar(0.8);
    g.scene.add(mesh, bar);
    const { hp } = this.stats();
    this.list.push({ kind: 'soldier', pos, radius: 0.3, hp, maxHp: hp, mesh, bar, rest: pos.clone(), timer: 0, pulse: 0, ghost });
  }

  addGhosts(n) { for (let i = 0; i < n; i++) this.add(this.g.townhall, true); }

  dropGhosts() {
    for (const s of this.list) if (s.ghost) this.g.scene.remove(s.mesh, s.bar);
    this.list = this.list.filter((s) => !s.ghost);
  }

  // 83번: 병영이 병사를 저절로 채운다(값 없음). 병영 하나가 soldierFill초에 한 명.
  autoFill(dt) {
    const g = this.g;
    if (!g.p.autoSoldiers || g.ended || this.size() >= this.cap()) { this.fillT = 0; return; }
    const homes = g.buildings.filter((b) => b.built && b.type === 'barracks');
    if (!homes.length) return;
    this.fillT = (this.fillT || 0) + dt * homes.length * (1 + 0.3 * g.lv('dTrain')) * [1, 3, 5][Math.min(2, g.powers.rank('rally'))] / (g.p.soldierFill || 8);
    while (this.fillT >= 1 && this.size() < this.cap()) {
      this.fillT -= 1;
      this.add(homes[this.size() % homes.length], false);
      this.trained++;
    }
  }

  trainMax() {
    let n = 0;
    while (this.train()) n++;
    return n;
  }

  // 적이 물 만큼 가까이 있는 병사
  near(pos, r) { return this.g.nearest(this.list, pos, (s) => Math.hypot(s.pos.x - pos.x, s.pos.z - pos.z) <= r); }

  hurt(s, dmg) {
    s.hp -= dmg;
    s.pulse = 1;
    if (s.hp > 0) return;
    s.dead = true;
    this.g.scene.remove(s.mesh, s.bar);
    this.list.splice(this.list.indexOf(s), 1);
    if (s.ghost) return;
    this.lost++;
    if (this.g.night) this.g.night.troopLost++;
  }

  dayStart() {
    for (const s of this.list) s.hp = s.maxHp;
    // 병사를 정해진 수로 시작하는 판
    const home = this.g.p.soldierStart && this.g.buildings.find((b) => b.built && b.type === 'barracks');
    while (home && this.size() < this.g.p.soldierStart) this.add(home, false);
  }

  update(dt) {
    const g = this.g;
    if (!this.list.length) return;
    const { dmg } = this.stats();
    const claims = new Map();
    for (const s of this.list) {
      if (g.phase !== 'night' && !g.enemies.length) { g.moveTo(s, s.rest, 0.2, g.p.soldierSpeed, dt); s.target = null; continue; }
      s.retarget = (s.retarget || 0) - dt;
      if (!s.target || s.target.dead || s.retarget <= 0) {
        s.retarget = 0.5;
        // 한 마리에 너무 몰리지 않게 가까운 적부터 나눠 맡는다.
        let best = null;
        let bd = Infinity;
        for (const e of g.enemies) {
          if (e.thief) continue; // 보물 진 적은 손으로만 잡는다
          // 마을 가까이만 지키는 판
          if (g.p.soldierLeash && Math.hypot(e.pos.x, e.pos.z) > g.p.soldierLeash) continue;
          const d = Math.hypot(e.pos.x - s.pos.x, e.pos.z - s.pos.z) + (claims.get(e) || 0) * 3;
          if (d < bd) { bd = d; best = e; }
        }
        s.target = best;
      }
      if (!s.target) { g.moveTo(s, s.rest, 0.2, g.p.soldierSpeed, dt); continue; }
      claims.set(s.target, (claims.get(s.target) || 0) + 1);
      s.timer += dt * g.hands.rate(s);
      if (!g.moveTo(s, s.target.pos, s.target.radius + 0.6, g.p.soldierSpeed * Math.min(1.6, g.hands.rate(s)), dt)) continue;
      if (s.timer < 1) continue;
      s.timer = 0;
      const e = s.target;
      g.hands.noteAlly(s, Math.min(e.hp, dmg));
      e.hp -= dmg * g.powers.blessing(s);
      e.pulse = 1;
      if (e.hp <= 0) g.killEnemy(e, 'troop');
    }
  }

  visuals(dt, camQ) {
    for (const s of this.list) {
      s.pulse = Math.max(0, s.pulse - dt * 6);
      s.mesh.position.copy(s.pos);
      const sh = this.g.hAt(s.pos.x, s.pos.z);
      s.mesh.position.y += sh;
      s.mesh.scale.setScalar(1 + 0.2 * s.pulse);
      s.bar.visible = s.hp < s.maxHp - 0.01;
      s.bar.position.set(s.pos.x, 1.4 + sh, s.pos.z);
      s.bar.quaternion.copy(camQ);
      M.setBar(s.bar, s.hp / s.maxHp, 0x7fb6ff);
    }
  }
}
