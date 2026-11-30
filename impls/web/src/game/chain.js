import * as M from './meshes.js';
import * as sfx from './sfx.js';

// 연쇄: 자원이 고갈되거나 적이 죽으면 파동이 퍼지고, 파동에 또 고갈·처치되면 다시 퍼진다.
// 확률이 아니라 손길의 힘이 커질수록 저절로 더 멀리 이어진다.
export class ChainSystem {
  constructor(game) {
    this.g = game;
    this.waves = [];
    this.live = new Set();
  }

  // 하나씩 여는 판에서는 '파동의 눈뜸'을 사야 연쇄가 시작된다.
  active() { return this.g.p.chain && !this.g.awaken?.replaces && (!this.g.p.chainGate || this.g.lv('awaken') > 0); }

  // 하나씩 여는 판에서는 '긴 메아리'가 이어지는 단계 수를 정한다.
  maxDepth() {
    const { p } = this.g;
    return p.chainGate ? Math.min(p.chainMaxDepth, 1 + 2 * this.g.lv('echo')) : p.chainMaxDepth;
  }

  // 첫 파동의 위력
  base(kind) {
    const { p, s, bonus } = this.g;
    const surge = 1 + 0.25 * this.g.lv('surge') + bonus.wave;
    return kind === 'resource'
      ? s.power * s.gatherMult * p.chainMult * surge
      : s.power * s.attackMult * p.chainEnemyMult * surge;
  }

  // 넓은 손길이 파동 반경도 키운다.
  radius() {
    const { p, s } = this.g;
    return p.chainRadius * (s.radius / p.radius) * (1 + 0.15 * this.g.lv('ripple'));
  }

  // 번개 판: 일차에 따라 튀는 횟수와 갈래가 늘고, '긴 메아리'가 횟수를 더한다.
  boltJumps() {
    const { p, day } = this.g;
    const base = p.boltJumps[Math.min(day, p.boltJumps.length) - 1] || 0;
    return base ? base + this.g.lv('echo') : 0;
  }

  boltBranches() {
    const { p, day } = this.g;
    return p.boltBranches[Math.min(day, p.boltBranches.length) - 1] || 1;
  }

  boltRange() {
    const { p, s } = this.g;
    return p.boltRange * (s.radius / p.radius) * (1 + 0.15 * this.g.lv('ripple'));
  }

  decay() { return Math.min(0.85, this.g.p.chainDecay + 0.06 * this.g.lv('echo')); }

  // 고갈·처치가 일어날 때마다 호출된다. wave가 있으면 이어진 연쇄다.
  onPop(e, kind, source, wave) {
    const g = this.g;
    if (kind === 'resource' && g.p.noHandGather) return; // P15: 자원은 시민 몫이라 연쇄가 숲을 캐지 않는다
    const big = !!(e.core || e.elite) && !g.p.hand; // 손을 비교하는 판에서는 대장도 번개로만 잇는다
    if (!this.active()) {
      if (source === 'player') sfx.pop(0, false);
      return;
    }
    const byVillage = source === 'citizen' || source === 'tower' || source === 'troop';
    if (!wave && byVillage && !g.lv('villageEcho')) return;

    let chain = wave?.chain;
    if (!chain) {
      chain = { t: g.t, day: g.day, phase: g.phase, kind, source, count: 0, gained: 0, kills: 0, cores: 0, depth: 0, open: 0 };
      this.live.add(chain);
    }
    chain.count++;
    chain.last = e.pos.clone();
    if (kind === 'enemy') chain.kills++;
    if (big) chain.cores++;
    sfx.pop(chain.count - 1, big);
    g.ui.combo(chain);

    if (g.p.lightning) {
      this.popLightning(e, kind, wave, chain, big);
      return;
    }

    const depth = big ? 1 : (wave?.depth || 0) + 1;
    if (depth > this.maxDepth()) return;
    chain.depth = Math.max(chain.depth, depth);
    let dmg = wave ? wave.dmg * this.decay() : this.base(kind);
    let radius = this.radius();
    if (big) {
      dmg = Math.max(dmg, this.base(kind)) * g.p.coreMult;
      radius *= g.p.coreRadius;
    }
    chain.open++;
    this.waves.push({ pos: e.pos.clone(), kind, dmg, depth, radius, chain, big, at: g.t + g.p.chainDelay });
  }

  // 공명석·대장은 범위로 폭발하고, 나머지는 번개가 된다.
  // 번개에 맞아 고갈·처치된 것은 그 번개가 이어 가므로 새 번개를 만들지 않는다.
  popLightning(e, kind, wave, chain, big) {
    const g = this.g;
    if (big) {
      chain.open++;
      this.waves.push({ pos: e.pos.clone(), kind, dmg: this.base(kind) * g.p.coreMult, depth: 1, radius: this.radius() * g.p.coreRadius, chain, big, at: g.t + g.p.chainDelay });
      return;
    }
    if (wave?.bolt) return;
    const left = wave ? Math.max(1, this.boltJumps() - 1) : this.boltJumps();
    if (left < 1) return;
    chain.open++;
    this.waves.push({ bolt: true, pos: e.pos.clone(), kind, dmg: this.base(kind), depth: 1, left, hit: new Set([e]), chain, at: g.t + g.p.chainDelay });
  }

  // 아직 맞지 않은 가장 가까운 대상으로 튄다. 대상이 살아남아도 다음으로 이어진다.
  strike(w) {
    const g = this.g;
    const range = this.boltRange();
    const list = w.kind === 'resource' ? g.resources : g.enemies;
    const near = list
      .map((e) => ({ e, d: Math.hypot(e.pos.x - w.pos.x, e.pos.z - w.pos.z) - e.radius }))
      .filter((o) => o.d <= range && !o.e.dead && !w.hit.has(o.e))
      .sort((a, b) => a.d - b.d)
      .slice(0, this.boltBranches());
    for (const { e } of near) w.hit.add(e);
    if (!near.length) g.awaken.onBoltEnd(w.pos, w);
    for (const { e } of near) {
      if (e.dead) continue;
      const to = e.pos.clone();
      g.addEffect(M.bolt(w.pos, to, w.kind === 'enemy' ? 0xffc2a8 : 0xbfe9ff), 0.3, 'bolt');
      w.chain.depth = Math.max(w.chain.depth, w.depth);
      if (w.kind === 'resource') this.hitResource(e, w);
      else this.hitEnemy(e, w);
      g.awaken.onBolt();
      if (w.left <= 1) g.awaken.onBoltEnd(to, w);
      if (w.left > 1) {
        w.chain.open++;
        this.waves.push({ ...w, pos: to, dmg: w.dmg * this.decay(), depth: w.depth + 1, left: w.left - 1, at: g.t + g.p.chainDelay });
      }
    }
  }

  update() {
    if (!this.waves.length) return;
    const g = this.g;
    const due = this.waves.filter((w) => w.at <= g.t);
    if (!due.length) return;
    this.waves = this.waves.filter((w) => w.at > g.t);
    for (const w of due) {
      if (w.bolt) {
        this.strike(w);
        w.chain.open--;
        continue;
      }
      const ring = M.pulseRing();
      ring.position.x = w.pos.x;
      ring.position.z = w.pos.z;
      ring.material.color.set(w.big ? 0xffd166 : w.kind === 'enemy' ? 0xff9f7a : 0x9dffb0);
      ring.userData.radius = w.radius;
      g.addEffect(ring, w.big ? 0.5 : 0.28, 'wave');
      if (w.big) g.world.addShake(0.5);

      const list = w.kind === 'resource' ? g.resources : g.enemies;
      for (const e of [...list]) {
        if (e.dead || Math.hypot(e.pos.x - w.pos.x, e.pos.z - w.pos.z) - e.radius > w.radius) continue;
        if (w.kind === 'resource') this.hitResource(e, w);
        else this.hitEnemy(e, w);
      }
      w.chain.open--;
    }
    for (const c of [...this.live]) if (c.open <= 0) this.close(c);
  }

  hitResource(e, w) {
    const g = this.g;
    const amt = Math.min(e.remaining, w.dmg);
    e.remaining -= amt;
    e.pulse = 1;
    const gained = amt * g.s.handYield;
    g.addRes(e.type, gained, 'chain');
    g.hands.noteAdd('resource', gained);
    if (g.p.hand) { g.juice.gain(e, e.pos, 1.6, gained, e.type, true); g.juice.hit(e, 'citizen'); }
    w.chain.gained += gained;
    g.gainXp(g.p.xpPerInteract * g.p.chainXp);
    if (e.remaining <= 0.001) g.depleteResource(e, 'chain', w);
  }

  hitEnemy(e, w) {
    // 마지막 밤에는 번개 한 번에 일반 적이 죽지 않게 한다(폭발은 제외).
    const { p, day } = this.g;
    const cap = w.bolt && p.boltCrisisCap && p.crisis && day === p.days ? e.maxHp * p.boltCrisisCap : Infinity;
    this.g.hands.noteAdd('enemy', Math.min(e.hp, w.dmg, cap));
    e.hp -= Math.min(w.dmg, cap);
    e.pulse = 1;
    if (e.hp <= 0) this.g.killEnemy(e, 'chain', w);
  }

  close(c) {
    const g = this.g;
    // 권능 '연쇄의 끝': 큰 연쇄는 끝난 자리에서 한 번 더 터진다.
    if (g.powers.has('finale') && c.count >= 10 && !c.finale && !g.ended) {
      c.finale = true;
      c.open++;
      g.powers.use('finale');
      this.waves.push({ pos: c.last, kind: c.kind, dmg: this.base(c.kind) * g.p.coreMult, depth: 1, radius: this.radius() * g.p.coreRadius * 1.3, chain: c, big: true, at: g.t + 0.1 });
      return;
    }
    this.live.delete(c);
    if (c.count < 2) return;
    g.metrics.chain({ t: Math.round(c.t * 10) / 10, day: c.day, kind: c.kind, source: c.source, count: c.count, gained: Math.round(c.gained), kills: c.kills, cores: c.cores, depth: c.depth });
    if (c.count >= 8) g.world.addShake(Math.min(0.6, 0.15 + c.count * 0.015));
  }

  // 판이 끝날 때 진행 중이던 연쇄도 기록에 남긴다.
  flush() {
    for (const c of [...this.live]) this.close(c);
    this.waves = [];
  }
}
