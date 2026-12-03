import { humanoid } from '../v18/models18.js';
import { ADV, ADV_ORDER, ADV_NAMES, LIGHT } from './content21.js';

// 모험가(P21): 길드가 서면 둘이 오고, 🪵🪨로 더 모집한다. 낮에는 울타리 바깥(늑대 굴 쪽)을 돌고,
// 밤에는 쳐들어온 늑대와 싸운다. 많이 다치면 길드로 물러나 쉬고, 성직자는 동료를 고친다.
export class Advs {
  constructor(g) {
    this.g = g;
    this.list = [];
    this.coming = 0;
    this.waits = [];
    this.n = 0;
  }

  onGuild() {
    this.call(this.g.p.guildAdvs ?? 2, true);
  }

  call(n, free = false) {
    const g = this.g;
    for (let i = 0; i < n; i++) this.waits.push(4 + i * 3 + g.rng() * 2);
    this.coming += n;
    g.addNews(free ? `모험가 ${n}명이 길드의 깃발을 보고 길을 나섰다.` : `모집 공고를 붙였다. 모험가 ${n}명이 온다.`, 'good');
  }

  spawn() {
    const g = this.g;
    const cls = ADV_ORDER[this.n % ADV_ORDER.length];
    const C = ADV[cls];
    const name = ADV_NAMES[this.n % ADV_NAMES.length];
    this.n++;
    const m = g.manor.pos;
    const den = g.wild.nearestDen(m);
    // 굴 반대쪽 길에서 온다
    const base = den ? Math.atan2(den.pos.z - m.z, den.pos.x - m.x) + Math.PI : g.rng() * Math.PI * 2;
    const a = base + (g.rng() - 0.5) * 1.2;
    const from = g.terrain.nearestOpen(m.x + Math.cos(a) * 34, m.z + Math.sin(a) * 34);
    const model = humanoid({ ...C.look, skin: [0xe0b090, 0xc89870, 0xa87858, 0xf0c8a0][Math.floor(g.rng() * 4)] });
    model.position.set(from.x, g.hAt(from.x, from.z), from.z);
    g.scene.add(model);
    const v = {
      kind: 'adv', id: this.n, name, cls, icon: C.icon, hp: C.hp, maxHp: C.hp, atk: C.atk, range: C.range, cdMax: C.cd, cd: 0, speed: C.speed,
      armor: C.armor || 0, heal: C.heal || 0, pos: from, model, state: 'arrive', kills: 0, thoughts: [], moving: 0, act: 0, healCd: 0,
    };
    this.list.push(v);
    g.stats.advCame++;
    this.think(v, `길드의 부름을 듣고 ${g.day}일째에 마을에 왔다.`);
    g.addNews(`${C.icon} ${C.name} ${name}(이) 마을에 도착했다.`, 'good');
    g.ui?.flashAdv?.(v, `${C.icon} 도착`, 'gold', 5);
    g.logEvent('advCame', { name, cls });
    g.ui?.refresh();
  }

  think(v, text) {
    v.thoughts.unshift({ day: this.g.day, text });
    if (v.thoughts.length > 6) v.thoughts.length = 6;
  }

  hurt(v, dmg, by) {
    if (!this.list.includes(v)) return;
    v.hp -= dmg * (1 - v.armor);
    v.hitT = 0.2;
    if (v.hp > 0) return;
    const g = this.g;
    g.scene.remove(v.model);
    this.list.splice(this.list.indexOf(v), 1);
    g.stats.advDied++;
    g.addNews(`${v.icon} ${v.name}(이) ${by}에게 쓰러졌다(쓰러뜨린 늑대 ${v.kills}).`, 'bad');
    g.ui?.alert?.(`💀 모험가 ${v.name}(이) 쓰러졌다.`);
    g.logEvent('advDied', { name: v.name, kills: v.kills });
    if (g.selected?.ref === v) g.select(null);
    g.ui?.refresh();
  }

  onDawn() {
    for (const v of this.list) v.hp = Math.min(v.maxHp, v.hp + v.maxHp * 0.4);
  }

  update(dt) {
    const g = this.g;
    for (let i = this.waits.length - 1; i >= 0; i--) {
      this.waits[i] -= dt;
      if (this.waits[i] <= 0) { this.waits.splice(i, 1); this.coming--; this.spawn(); }
    }
    for (const v of [...this.list]) this.ai(v, dt);
  }

  ai(v, dt) {
    const g = this.g;
    const P = g.people;
    const W = g.wild;
    v.moving = 0;
    if (v.act > 0) v.act = Math.max(0, v.act - dt * 2);
    if (v.hitT > 0) v.hitT -= dt;
    v.cd -= dt;
    v.healCd -= dt;
    const guild = g.get('guild');
    const m = g.manor.pos;
    // 쉬기: 많이 다치면 길드(없으면 영주관)로
    if (v.state === 'rest') {
      const h = guild || g.manor;
      const d = P.moveTo(v, h.pos.x, h.pos.z, h.r + 0.3, v.speed, dt);
      v.model.visible = d > 0.1;
      if (d <= 0.1) v.hp = Math.min(v.maxHp, v.hp + (guild ? 9 : 5) * dt);
      if (v.hp >= v.maxHp * 0.9) { v.state = 'patrol'; v.model.visible = true; this.think(v, '상처를 다 고치고 다시 나섰다.'); }
      return;
    }
    v.model.visible = true;
    if (v.hp < v.maxHp * 0.35) { v.state = 'rest'; v.target = null; this.think(v, `많이 다쳐 ${guild ? '길드' : '영주관'}로 물러났다.`); return; }
    // 성직자: 가까운 다친 동료를 고친다
    if (v.heal && v.healCd <= 0) {
      const hurt = this.list.filter((o) => o.model.visible && o.hp < o.maxHp * 0.8 && Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z) < 8).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (hurt) { v.healCd = 2; hurt.hp = Math.min(hurt.maxHp, hurt.hp + v.heal); g.shot(v.pos, hurt.pos, 0x90ffb0); v.act = 1; }
    }
    if (v.state === 'arrive') {
      const h = guild || g.manor;
      if (P.moveTo(v, h.pos.x, h.pos.z, h.r + 2, v.speed, dt) <= 0) v.state = 'patrol';
      return;
    }
    const dark = g.tod >= LIGHT;
    const F = g.fence.r || g.terrR('manor');
    // 지킬 범위: 마을 둘레(밤에는 마을 안까지 넓게)
    const guard = F + (dark ? 10 : 16);
    if (v.target && (!W.wolves.includes(v.target) || Math.hypot(v.target.pos.x - m.x, v.target.pos.z - m.z) > guard + 8)) v.target = null;
    if (!v.target) {
      let best = null;
      let bd = Infinity;
      for (const w of W.wolves) {
        const dm = Math.hypot(w.pos.x - m.x, w.pos.z - m.z);
        if (dm > guard && Math.hypot(w.pos.x - v.pos.x, w.pos.z - v.pos.z) > 8) continue;
        const d = Math.hypot(w.pos.x - v.pos.x, w.pos.z - v.pos.z) + (w.state === 'raid' ? -6 : 0) + this.list.filter((o) => o.target === w).length * 4;
        if (d < bd) { bd = d; best = w; }
      }
      v.target = best;
      if (best && !v.fightNoted) { v.fightNoted = true; this.think(v, `${best.elite ? '엘리트 늑대' : '늑대'}에게 달려들었다.`); }
    }
    const w = v.target;
    if (w) {
      const d = Math.hypot(w.pos.x - v.pos.x, w.pos.z - v.pos.z);
      if (d > v.range) { P.moveTo(v, w.pos.x, w.pos.z, v.range * 0.9, v.speed, dt); return; }
      v.face = Math.atan2(w.pos.x - v.pos.x, w.pos.z - v.pos.z);
      if (v.cd <= 0) {
        v.cd = v.cdMax;
        v.act = 1;
        if (v.range > 3) g.shot(v.pos, w.pos, v.cls === 'priest' ? 0xfff0a0 : 0xe0d0a0);
        W.hurtWolf(w, v.atk, v);
        if (!W.wolves.includes(w)) { v.target = null; v.fightNoted = false; }
      }
      return;
    }
    v.fightNoted = false;
    // 순찰: 울타리 바깥, 굴 쪽 호를 돈다(밤에는 울타리 안쪽)
    const den = W.nearestDen(m);
    const base = den ? Math.atan2(den.pos.z - m.z, den.pos.x - m.x) : 0;
    if (!v.post || Math.hypot(v.post.x - v.pos.x, v.post.z - v.pos.z) < 1.2 || (v.postT = (v.postT || 0) - dt) < 0) {
      const i = this.list.indexOf(v);
      const a = base + (i - (this.list.length - 1) / 2) * 0.5 + (g.rng() - 0.5) * 0.6;
      const r = g.extentAt(a) + (dark ? -2 : 5); // 영역 둘레 바로 안쪽(밤) / 바깥(낮)
      v.post = g.terrain.nearestOpen(m.x + Math.cos(a) * r, m.z + Math.sin(a) * r);
      v.postT = 8 + g.rng() * 6;
    }
    P.moveTo(v, v.post.x, v.post.z, 1, v.speed * 0.6, dt);
  }
}
