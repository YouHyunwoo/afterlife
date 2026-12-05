import { Army } from '../v24/army24.js';
import { level } from '../v21/rise22.js';
import { SOLDIER25, Z25 } from './content25.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// P25 병력: 깃발은 하나. 꽂으면 병사 전부가 그리로 행군하고 가는 길(시야 10m)의 적과 싸운다.
// 깃발이 소굴 곁(6m)이면 소굴을 친다. 뽑으면 영주관 곁으로. 대장·명령·쓰러짐 없음: 체력 0이면 바로 죽는다.
// 가만히 있으면 천천히 낫는다(교회가 영역 안에 있으면 ×3).
export class Army25 extends Army {
  constructor(g) {
    super(g);
    const smith = () => (g.get('smithy') ? 1 : 0);
    this.baseS = { hp: SOLDIER25.hp * (1 + 0.25 * level('soldierHp')), atk: SOLDIER25.atk * (1 + 0.25 * level('soldierAtk')) };
    this.S = { armor: 2, get hp() { return Math.round(this.base.hp * (1 + 0.2 * smith())); }, get atk() { return this.base.atk * (1 + 0.3 * smith()); }, base: this.baseS };
    this.stat = { ...this.stat, plants: 0, pulls: 0, moves: 0, marches: 0, lairHits: 0, deaths: 0, regen: 0 };
  }

  get field() { return this.flags.find((f) => !f.manor) || null; }

  makeFlagModel(f) {
    super.makeFlagModel(f);
    if (f.zone) { this.g.scene.remove(f.zone); f.zone = null; }
  }

  members(f) { return this.g.people.list.filter((c) => (c.job === 'soldier' || (c.armorT > 0 && c.toSoldier)) && c.flag === f); }
  outCount() { return 0; }
  leaderOf() { return null; }

  // 오른쪽 클릭: 깃발 꽂기(있으면 옮기기)
  plant(pos) {
    const g = this.g;
    let f = this.field;
    if (f) { this.placeFlag(f, pos); this.stat.moves++; }
    else { f = this.addFlag(pos); f.name = '깃발'; this.stat.plants++; }
    f.made = g.t;
    for (const c of g.people.list) if (c.job === 'soldier' || (c.armorT > 0 && c.toSoldier)) { c.flag = f; c.target = null; c.waitT = 0; }
    this.stat.marches++;
    const n = this.members(f).length;
    const lair = g.wild.dens.find((d) => dist(d.pos, pos) <= Z25.flagReach + 2);
    g.logEvent('flag', { x: Math.round(pos.x), z: Math.round(pos.z), n, lair: lair?.id });
    if (!n) g.ui?.toast(this.target ? '🚩 깃발을 꽂았다 · 병사가 갑옷을 입으면 행군한다' : '🚩 깃발을 꽂았다 · 병력이 0 — 🛡 영주관 깃발을 오른쪽으로 끌어 병력 수를 정하세요');
    else g.ui?.toast(`🚩 병사 ${n}명 행군${lair ? ` · ${lair.name}(을) 친다` : ''}`);
    return f;
  }

  pull() {
    const f = this.field;
    if (!f) return;
    this.removeFlag(f);
    this.stat.pulls++;
    this.g.ui?.toast('🚩 깃발을 뽑았다 · 병사는 영주관 곁으로');
  }

  // ---------- 다침: 바로 죽음 ----------
  hurt(c, dmg) {
    c.hp -= dmg;
    c.hitT = 0.2;
    c.calmT = 4;
    if (c.hp > 0) return;
    const g = this.g;
    g.people.remove(c);
    g.scene.remove(c.model);
    g.stats.died++;
    this.stat.deaths++;
    this.target = Math.max(0, this.target - 1);
    g.logEvent('death', { name: c.name, soldier: true });
    g.addNews(`☠ 병사 ${c.name}(이) 쓰러졌다. 시민이 하나 줄었다.`, 'bad');
    g.ui?.alert?.(`☠ 병사 ${c.name}(이) 죽었다`);
  }

  lairInfo(d) {
    const I = this.g.wild.lairInfo(d);
    const need = Math.max(2, Math.ceil((I.n * 28 * this.g.stage.k + I.e * 110 * this.g.stage.k + d.hp * 0.5) / (this.S.hp * 1.4)));
    return { ...I, need };
  }

  // ---------- 매 프레임 ----------
  update(dt) {
    const g = this.g;
    if (!this.opened) return;
    this.recT = (this.recT || 0) - dt;
    if (this.recT <= 0) { this.recT = 1; this.reconcile(); }
    const f = this.field;
    for (const c of [...g.people.list]) {
      if (c.job !== 'soldier' && !(c.armorT > 0)) continue;
      if (f && c.job === 'soldier' && c.flag !== f && !c.armorT) c.flag = f; // 새 병사도 깃발로
      this.ai(c, dt);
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
  }

  foeOk(w, c, f) {
    const g = this.g;
    if (dist(w.pos, c.pos) <= SOLDIER25.sight) return true;
    if (f.manor) return g.inCircles(g.territory(), w.pos, 6);
    return dist(w.pos, f.pos) <= SOLDIER25.sight * 0.8;
  }

  ai(c, dt) {
    const g = this.g;
    const P = g.people;
    const W = g.wild;
    c.moving = 0;
    if (c.act > 0) c.act = Math.max(0, c.act - dt * 2);
    if (c.hitT > 0) c.hitT -= dt;
    if (c.calmT > 0) c.calmT -= dt;
    c.cd = (c.cd || 0) - dt;
    c.model.visible = true;
    const manor = g.manor;
    if (c.armorT > 0) {
      c.armorT -= dt;
      P.moveTo(c, manor.pos.x, manor.pos.z, manor.r + 2.5, c.speed, dt);
      if (c.armorT <= 0) {
        c.armorT = 0;
        if (c.toSoldier) {
          c.job = 'soldier'; c.toSoldier = false; c.since = g.t;
          c.maxHp = this.S.hp; c.hp = this.S.hp; c.speed = SOLDIER25.speed * (1 + 0.1 * level('soldierSpd'));
          c.body = 0.45;
          P.setShirt(c);
        } else {
          c.maxHp = 30; c.hp = Math.min(c.hp, 30); c.speed = g.p.citizenSpeed || 3.8; c.body = 0.35;
          P.plan(true);
        }
      }
      return;
    }
    if (c.job !== 'soldier') return;
    if (c.maxHp !== this.S.hp) { const k = c.hp / c.maxHp; c.maxHp = this.S.hp; c.hp = c.maxHp * k; } // 대장간이 서거나 무너지면
    const f = this.flags.includes(c.flag) ? c.flag : (c.flag = this.manorFlag);
    // 마을(영주관 깃발) 병사: 체력이 35% 아래면 싸움을 놓고 영주관(교회가 있으면 교회)으로 가서 빨리 낫는다(95%까지).
    // 집결지(들판 깃발) 병사는 물러서지 않는다: 깃발 곁에서 쉴 때만 천천히 낫는다.
    if (f.manor && !c.healing && c.hp < c.maxHp * Z25.healAt) { c.healing = true; c.target = null; this.say(c, '🩸 치료하러'); }
    if (c.healing) {
      if (!f.manor || c.hp >= c.maxHp * Z25.healDone) { c.healing = false; }
      else {
        const spot = g.get('church') || manor;
        const left = P.moveTo(c, spot.pos.x + 1.5, spot.pos.z + spot.r + 1.2, 1.2, c.speed, dt);
        if (left <= 0) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * Z25.regen * Z25.healK * (g.churchOn() ? Z25.churchRegen : 1) * dt);
        return;
      }
    }
    // 목표 유지: 죽었거나 너무 멀어지면 놓는다
    const t = c.target;
    if (t) {
      const alive = t.lair ? !t.dead && W.dens.includes(t) : W.wolves.includes(t);
      if (!alive || (!t.lair && dist(t.pos, c.pos) > SOLDIER25.sight * 1.6)) c.target = null;
    }
    if (!c.target) {
      let best = null;
      let bd = Infinity;
      for (const w of W.wolves) {
        if (!this.foeOk(w, c, f)) continue;
        const d = dist(w.pos, c.pos) + P.list.filter((o) => o.target === w).length * 2;
        if (d < bd) { bd = d; best = w; }
      }
      c.target = best;
      if (!c.target && !f.manor) {
        const lair = W.dens.find((d) => dist(d.pos, f.pos) <= Z25.flagReach + 2);
        if (lair && dist(c.pos, lair.pos) < 14) c.target = lair;
      }
    }
    const tg = c.target;
    if (tg) {
      const reach = tg.lair ? 3.2 : Math.max(SOLDIER25.range + (tg.body || 0.5) * 0.5, (tg.body || 0.5) + (c.body || 0.45) + 0.7); // 큰 몸(보스)도 닿게
      const d = dist(tg.pos, c.pos);
      if (d > reach) { P.moveTo(c, tg.pos.x, tg.pos.z, reach * 0.9, c.speed, dt); return; }
      c.face = Math.atan2(tg.pos.x - c.pos.x, tg.pos.z - c.pos.z);
      if (c.cd <= 0) {
        c.cd = SOLDIER25.cd;
        c.act = 1;
        c.calmT = 4;
        if (tg.lair) { this.stat.lairHits++; W.hurtLair(tg, this.S.atk, c); if (tg.dead) c.target = null; }
        else if (W.hurtWolf(tg, this.S.atk)) { c.kills = (c.kills || 0) + 1; c.target = null; }
      }
      return;
    }
    // 할 일 없음: 깃발(또는 영주관 곁)로. 부피로 둘러선다(밀어내기는 Town25.separate)
    const home = f.manor ? { x: manor.pos.x + 2.6, z: manor.pos.z + 3.4 } : f.pos;
    const mem = this.members(f);
    const i = Math.max(0, mem.indexOf(c));
    const reach = 0.6 + Math.sqrt(i) * 0.95;
    const left = P.moveTo(c, home.x, home.z, reach, c.speed, dt);
    // 가만히 있으면 낫는다
    if ((left <= 0 || c.waitT > 0) && !(c.calmT > 0) && c.hp < c.maxHp) {
      const k = Z25.regen * (g.churchOn() ? Z25.churchRegen : 1);
      c.hp = Math.min(c.maxHp, c.hp + c.maxHp * k * dt);
      this.stat.regen += k * dt;
    }
  }

  summary() {
    const s = this.stat;
    return { totalSets: s.totalSets, converted: s.converted, released: s.released, plants: s.plants, moves: s.moves, pulls: s.pulls, marches: s.marches, fights: s.fights, lairHits: s.lairHits, deaths: s.deaths, dialMoves: s.dialMoves, target: this.target, total: this.total(), flagNow: !!this.field };
  }
}
