import { wolfModel, settlementModel } from '../v18/models18.js';
import { LIGHT, WOLF, ELITE } from './content21.js';

// 늑대(P21): 낮에는 굴 둘레에 계속 늘어나 쌓이고, 어두워지면 쌓인 무리가 마을로 온다.
// 둘째 밤부터 엘리트(크고 단단함)가 섞인다. 영주관·망루가 쏘고, 모험가가 싸운다.
export class Wild {
  constructor(g) {
    this.g = g;
    this.dens = [];
    this.wolves = [];
    this.spawnT = 0;
  }

  start() {
    const g = this.g;
    const home = g.home;
    const near = g.p.denNear ?? 42;
    const far = g.p.denFar ?? 75;
    const cand = g.forests.filter((f) => { const d = Math.hypot(f.x - home.x, f.z - home.z); return d > near && d < far; }).sort(() => g.rng() - 0.5);
    const n = g.p.dens ?? 2;
    for (const f of cand) {
      if (this.dens.length >= n) break;
      if (this.dens.some((d) => Math.hypot(d.pos.x - f.x, d.pos.z - f.z) < 35)) continue;
      const pos = g.terrain.nearestOpen(f.x, f.z);
      if (g.terrain.blockedCircle(pos, 2.5)) continue;
      this.addDen(pos);
    }
    for (let k = 0; this.dens.length < n && k < 80; k++) {
      const a = g.rng() * Math.PI * 2;
      const r = near + g.rng() * (far - near);
      const pos = g.terrain.nearestOpen(home.x + Math.cos(a) * r, home.z + Math.sin(a) * r);
      if (Math.abs(pos.x) > g.world.half - 6 || Math.abs(pos.z) > g.world.half - 6) continue;
      if (this.dens.some((d) => Math.hypot(d.pos.x - pos.x, d.pos.z - pos.z) < 30)) continue;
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
    for (let i = 0; i < (g.p.denStart ?? 2); i++) this.spawnWolf(d);
  }

  spawnWolf(den, elite = false) {
    const g = this.g;
    const S = elite ? ELITE : WOLF;
    const model = wolfModel({ color: elite ? 0x3a2a2a : 0x6a6a72, scale: elite ? 1.5 : 0.95 });
    const pos = g.terrain.nearestOpen(den.pos.x + (g.rng() - 0.5) * 5, den.pos.z + 3 + g.rng() * 2);
    model.position.set(pos.x, g.hAt(pos.x, pos.z), pos.z);
    g.scene.add(model);
    const w = { pos, model, den, elite, hp: S.hp, maxHp: S.hp, bite: S.bite, bldBite: S.bldBite, state: 'roam', cd: 0, moving: 0, act: 0, speed: S.speed };
    this.wolves.push(w);
    return w;
  }

  // 굴의 무리 한도: 날마다 커진다
  cap() { return (this.g.p.denCap ?? 3) + this.g.day * (this.g.p.denCapDay ?? 2); }

  wolvesNear(pos, r) { return this.wolves.filter((w) => Math.hypot(w.pos.x - pos.x, w.pos.z - pos.z) < r).length; }

  nearestDen(pos) {
    let best = null;
    let bd = Infinity;
    for (const d of this.dens) { const k = Math.hypot(d.pos.x - pos.x, d.pos.z - pos.z); if (k < bd) { bd = k; best = d; } }
    return best;
  }

  nearestWolf(pos, r, ok) {
    let best = null;
    let bd = r;
    for (const w of this.wolves) { if (ok && !ok(w)) continue; const d = Math.hypot(w.pos.x - pos.x, w.pos.z - pos.z); if (d < bd) { bd = d; best = w; } }
    return best;
  }

  hurtWolf(w, dmg, by) {
    if (!this.wolves.includes(w)) return false;
    w.hp -= dmg;
    w.hitT = 0.15;
    if (by && by.kind === 'adv') w.foe = by;
    if (w.state === 'roam') { w.state = 'hunt'; w.huntT = 8; }
    if (w.hp > 0) return false;
    const g = this.g;
    g.scene.remove(w.model);
    this.wolves.splice(this.wolves.indexOf(w), 1);
    g.stats.wolvesKilled++;
    g.rise?.onKill(w);
    if (by?.kind === 'adv') by.kills = (by.kills || 0) + 1;
    if (w.elite) { g.stats.elitesKilled++; g.addNews(`엘리트 늑대를 쓰러뜨렸다${by?.name ? `(${by.name})` : ''}.`, 'good'); }
    if (g.selected?.ref === w) g.select(null);
    return true;
  }

  onDawn() {
    for (const w of this.wolves) if (w.state === 'raid') { w.state = 'return'; w.dayPack = false; }
  }

  // ---------- 매 프레임 ----------
  update(dt) {
    const g = this.g;
    const tod = g.tod;
    const dark = tod >= LIGHT;
    // 밝을 때: 굴마다 무리가 조금씩 늘어난다
    if (!dark) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) {
        this.spawnT = g.p.wolfEvery ?? 22;
        for (const d of this.dens) if (this.wolves.filter((w) => w.den === d && !w.elite).length < this.cap()) this.spawnWolf(d);
      }
    }
    // 어두워지면 쌓인 무리가 마을로(날이 갈수록 더 많이), 둘째 밤부터 엘리트
    if (dark && !this.raidSent) {
      this.raidSent = true;
      const share = Math.min(0.9, (g.p.raidShare ?? 0.45) + (g.day - 1) * 0.1);
      let sent = 0;
      let elites = 0;
      for (const d of this.dens) {
        const pack = this.wolves.filter((w) => w.den === d && w.state !== 'raid');
        const k = Math.ceil(pack.length * share);
        for (const w of pack.slice(0, k)) { w.state = 'raid'; sent++; }
      }
      const eN = g.day >= (g.p.eliteDay ?? 2) ? Math.min(4, g.day - 1) : 0;
      for (let i = 0; i < eN; i++) {
        const d = this.dens[i % this.dens.length];
        if (!d) break;
        const w = this.spawnWolf(d, true);
        w.state = 'raid';
        elites++;
        sent++;
      }
      g.stats.raids++;
      g.logEvent('raid', { day: g.day, wolves: sent, elites });
      if (sent) {
        g.addNews(`🌙 ${g.day}일째 밤: 늑대 ${sent}마리${elites ? `(엘리트 ${elites})` : ''}가 마을로 온다.`, 'bad');
        g.ui?.alert?.(`🌙 늑대 ${sent}마리${elites ? ` · 엘리트 ${elites}` : ''}가 쳐들어온다!`);
      }
    }
    if (!dark && this.raidSent) this.raidSent = false;
    // 영주관의 쇠뇌: 가까운 늑대를 쏜다
    const m = g.manor;
    this.manorCd = (this.manorCd || 0) - dt;
    if (m && this.manorCd <= 0) {
      const w = this.nearestWolf(m.pos, g.p.manorRange ?? 12);
      if (w) { this.manorCd = 1.3; g.shot({ x: m.pos.x, z: m.pos.z }, w.pos, 0xffe0a0); this.hurtWolf(w, g.p.manorDmg ?? 12); }
    }
    // 망루
    for (const t of g.buildings) {
      if (t.type !== 'tower' || !t.done || t.ruined) continue;
      t.cd = (t.cd || 0) - dt;
      if (t.cd > 0) continue;
      const w = this.nearestWolf(t.pos, 16);
      if (w) { t.cd = 1.2; g.shot({ x: t.pos.x, z: t.pos.z }, w.pos, 0xffd0a0); this.hurtWolf(w, g.p.towerDmg ?? 11); }
    }
    for (const w of [...this.wolves]) this.wolfAI(w, dt);
    for (const w of this.wolves) if (w.hitT > 0) w.hitT -= dt;
  }

  wolfAI(w, dt) {
    const g = this.g;
    const P = g.people;
    w.moving = 0;
    if (w.act > 0) w.act = Math.max(0, w.act - dt * 2);
    w.cd -= dt;
    const bite = (target, kind) => {
      const d = Math.hypot(target.pos.x - w.pos.x, target.pos.z - w.pos.z);
      const reach = kind === 'bld' ? target.r + 1 : 1.3;
      if (d > reach) { P.moveTo(w, target.pos.x, target.pos.z, reach - 0.2, w.speed, dt); return; }
      w.face = Math.atan2(target.pos.x - w.pos.x, target.pos.z - w.pos.z);
      if (w.cd > 0) return;
      w.cd = 1;
      w.act = 1;
      if (kind === 'cit') P.hurt(target, w.bite, w.elite ? '엘리트 늑대' : '늑대');
      else if (kind === 'adv') g.advs.hurt(target, w.bite, w.elite ? '엘리트 늑대' : '늑대');
      else g.damage(target, w.bldBite);
    };
    // 울타리: 영역 밖에서 안쪽 목표로 가려면 가장 가까운 울타리 칸을 먼저 부숴야 한다(부서진 칸·안 세운 칸으로는 들어온다)
    const fenceBlock = (target) => {
      const F = g.fence;
      if (!F.segs.length || !F.circles) return false;
      if (g.insideFence(w.pos, 0.4) || !g.insideFence(target.pos)) return false;
      const q = g.segAt(w.pos);
      if (!q || !q.built || q.hp <= 0) return false;
      if (Math.hypot(q.pos.x - w.pos.x, q.pos.z - w.pos.z) > 1.6) { P.moveTo(w, q.pos.x, q.pos.z, 1.3, w.speed, dt); return true; }
      w.face = Math.atan2(q.pos.x - w.pos.x, q.pos.z - w.pos.z);
      if (w.cd <= 0) { w.cd = 1; w.act = 1; g.damageSeg(q, w.bldBite * 3); }
      return true;
    };
    const go = (target, kind) => { if (!fenceBlock(target)) bite(target, kind); };
    // 모험가에게 맞으면 그 모험가에게 덤빈다
    if (w.foe && (!g.advs.list.includes(w.foe) || !w.foe.model.visible || Math.hypot(w.foe.pos.x - w.pos.x, w.foe.pos.z - w.pos.z) > 14)) w.foe = null;
    if (w.foe) { go(w.foe, 'adv'); return; }
    const prey = (r) => {
      let best = null;
      let bd = r;
      for (const c of P.list) { if (!c.model.visible) continue; const d = Math.hypot(c.pos.x - w.pos.x, c.pos.z - w.pos.z); if (d < bd) { bd = d; best = { t: c, k: 'cit' }; } }
      for (const a of g.advs.list) { if (!a.model.visible) continue; const d = Math.hypot(a.pos.x - w.pos.x, a.pos.z - w.pos.z) + 1; if (d < bd) { bd = d; best = { t: a, k: 'adv' }; } }
      return best;
    };
    if (w.state === 'raid') {
      const p = prey(10);
      if (p) { go(p.t, p.k); return; }
      let tb = null;
      let bd = Infinity;
      for (const b of g.buildings) { if (b.ruined || !b.done) continue; const d = Math.hypot(b.pos.x - w.pos.x, b.pos.z - w.pos.z); if (d < bd) { bd = d; tb = b; } }
      if (tb) go(tb, 'bld');
      return;
    }
    if (w.state === 'return') {
      if (P.moveTo(w, w.den.pos.x, w.den.pos.z + 3, 3, w.speed * 0.8, dt) <= 0) w.state = 'roam';
      return;
    }
    if (w.state === 'hunt') {
      w.huntT -= dt;
      const p = prey(16);
      if (p && w.huntT > 0) { go(p.t, p.k); return; }
      w.state = 'return';
      return;
    }
    // 굴 둘레를 돌아다니다 사람이 가까우면 쫓는다
    const p = prey(9);
    if (p && Math.hypot(p.t.pos.x - w.den.pos.x, p.t.pos.z - w.den.pos.z) < 20) { go(p.t, p.k); return; }
    if (!w.wander || Math.hypot(w.wander.x - w.pos.x, w.wander.z - w.pos.z) < 1 || g.rng() < dt * 0.05) {
      const a = g.rng() * Math.PI * 2;
      const r = 3 + g.rng() * 11;
      w.wander = g.terrain.nearestOpen(w.den.pos.x + Math.cos(a) * r, w.den.pos.z + Math.sin(a) * r);
    }
    P.moveTo(w, w.wander.x, w.wander.z, 0.8, w.speed * 0.4, dt);
  }
}
