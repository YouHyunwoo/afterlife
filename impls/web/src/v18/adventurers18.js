import { CLASSES, TRAITS, NAMES, GEAR, POTION_PRICE, LOOT, MONSTERS, josa } from './content18.js';
import { humanoid, graveModel, setGearColor } from './models18.js';

// 모험가 AI(89번 5.2절): 욕구(돈·체력·장비·두려움·피로) × 성격 → 가장 급한 일.
// 조종하지 않는다. 건물·공략 의뢰·기적으로만 영향을 준다. 속마음은 머리 위 아이콘과 말풍선으로 보인다.

export const GOAL = {
  arrive: { icon: '🚶', why: '마을로 오는 중' },
  defend: { icon: '⚔️', why: '마을을 지키는 중' },
  hunt: { icon: '🗡️', why: '들판으로 사냥하러' },
  sell: { icon: '💰', why: '전리품을 팔러 상점으로' },
  shop: { icon: '🛒', why: '장비를 사러 상점으로' },
  heal: { icon: '✚', why: '다쳐서 치료받으러' },
  rest: { icon: '🍺', why: '지쳐서 여관에서 쉬는 중' },
  idle: { icon: '💭', why: '할 일을 찾는 중' },
  flee: { icon: '💦', why: '겁에 질려 물러나는 중' },
  quest: { icon: '🏰', why: '공략·토벌에 나섬' },
  assault: { icon: '⚑', why: '현상금 걸린 거점을 치는 중' },
  inside: { icon: '🏰', why: '던전 안에서 싸우는 중' },
  exit: { icon: '🚪', why: '던전에서 빠져나오는 중' },
  leave: { icon: '👋', why: '마을을 떠나는 중' },
  dead: { icon: '🪦', why: '쓰러짐' },
};

const ROOMS = [0, 4, 7, 10];

export class Adventurers {
  constructor(g) {
    this.g = g;
    this.list = [];
    this.arrivalT = 999;
    this.used = new Set();
    this.decT = 0;
    this.bondT = 0;
  }

  // 모험가가 오가는 길 끝. 큰 땅(P19)에서는 고리 바깥 조금까지만(맵 끝까지 걸으면 너무 오래 걸린다)
  pathEnds() {
    const g = this.g;
    const far = g.p19 ? (g.p.terrainRing || 30) + 26 : Infinity;
    return (g.terrain.paths || []).map((p) => (p.find((q) => Math.hypot(q.x, q.z) > far) || p[p.length - 1])).filter(Boolean).map((q) => (g.p19 ? q : { x: q.x * 0.92, z: q.z * 0.92 }));
  }

  alive() { return this.list.filter((a) => a.state !== 'dead' && a.state !== 'gone' && a.goal !== 'leave'); }
  rooms() { const inn = this.g.get('inn'); return inn ? ROOMS[inn.lv] : 0; }

  // ---------- 찾아옴 ----------
  updateArrival(dt) {
    const g = this.g;
    const guild = g.get('guild');
    if (!guild || g.phase !== 'day') return;
    this.arrivalT -= dt;
    if (this.arrivalT > 0) return;
    const taxK = g.taxRate >= 0.4 ? 0.7 : g.taxRate <= 0.1 ? 1.25 : 1;
    const attract = (1 + (g.get('shop') ? 0.45 : 0) + (g.get('church') ? 0.25 : 0) + 0.3 * (guild.lv - 1)) * (g.get('shop') ? taxK : 1);
    this.arrivalT = g.p.arrivalInterval / attract * (0.7 + Math.random() * 0.6);
    const count = this.list.filter((a) => a.state !== 'gone').length; // 쓰러진 사람도 방을 차지한다(되살릴 수 있으므로)
    if (count >= this.rooms()) {
      if (!this.rooms() && !this.warnedInn) { this.warnedInn = true; g.addNews('길드에 모험가가 들렀지만 묵을 곳이 없어 돌아갔다. 여관이 필요하다.', 'warn'); }
      else if (this.rooms() && this.fullWarnDay !== g.day && g.get('inn').lv < 3) { this.fullWarnDay = g.day; g.addNews(`모험가가 찾아왔지만 여관 방(${this.rooms()})이 꽉 차 돌아갔다. 여관 등급을 올리면 방이 늘어난다.`, 'warn'); }
      return;
    }
    const pool = ['warrior', 'archer'];
    if (g.get('church')) pool.push('priest');
    if (guild.lv >= 2) pool.push('knight');
    // 부족한 직업을 조금 더 자주
    const have = (c) => this.alive().filter((a) => a.cls === c).length;
    pool.sort((a, b) => have(a) - have(b));
    let cls = Math.random() < 0.55 ? pool[0] : pool[Math.floor(Math.random() * pool.length)];
    // 길드 모집 공고(P19): 고른 직업이 더 자주 온다
    if (g.recruitCls && pool.includes(g.recruitCls) && Math.random() < 0.65) cls = g.recruitCls;
    const lv = 1 + (guild.lv - 1) + (Math.random() < 0.3 ? 1 : 0);
    const ends = this.pathEnds();
    const from = ends.length ? ends[Math.floor(Math.random() * ends.length)] : { x: g.world.half - 3, z: 0 };
    const a = this.create(cls, lv, { x: from.x, z: from.z });
    g.stats.advArrived++;
    g.addNews(`${CLASSES[cls].name} ${a.name}(${a.traits.map((t) => TRAITS[t].name).join('·')})이(가) 소문을 듣고 마을로 온다.`, 'adv');
  }

  create(cls, lv, pos, carry) {
    const g = this.g;
    const C = CLASSES[cls];
    let name = NAMES.find((n) => !this.used.has(n)) || `${NAMES[Math.floor(Math.random() * NAMES.length)]} ${this.list.length}`;
    if (carry) name = carry.name;
    this.used.add(name);
    let traits;
    // 지금 명부에 적은 성격일수록 잘 뽑힌다(첫 P19 판: 12명 중 9명이 욕심쟁이, 겁쟁이·무모함 0)
    const have = {};
    for (const o of this.list) if (o.state !== 'gone') for (const t of o.traits) have[t] = (have[t] || 0) + 1;
    const keys = Object.keys(TRAITS);
    const pickT = () => {
      const w = keys.map((k) => 1 / (1 + (have[k] || 0)));
      let r = Math.random() * w.reduce((a, b) => a + b, 0);
      for (let i = 0; i < keys.length; i++) { r -= w[i]; if (r <= 0) return keys[i]; }
      return keys[keys.length - 1];
    };
    for (;;) {
      const t1 = pickT();
      let t2 = pickT();
      if (t1 === t2) continue;
      if ((t1 === 'coward' && t2 === 'reckless') || (t1 === 'reckless' && t2 === 'coward')) continue;
      if (cls === 'priest' && Math.random() < 0.5) t2 = 'pious';
      if (t1 === t2) continue;
      traits = [t1, t2];
      break;
    }
    const model = humanoid({ ...C.look, skin: [0xe0b090, 0xc89870, 0xa87858, 0xf0c8a0][Math.floor(Math.random() * 4)] });
    model.position.set(pos.x, g.hAt(pos.x, pos.z), pos.z);
    g.scene.add(model);
    const a = {
      kind: 'adv', id: Math.random().toString(36).slice(2, 8), name, cls, lv, xp: 0, traits, space: 'world', pos: { ...pos }, model,
      hp: 1, maxHp: 1, atkBase: 1, wallet: 15, bag: [], potions: 1, weapon: 0, armor: 0,
      fear: 0, fatigue: 0, discontent: 0, fame: 0, kills: 0, friends: {}, grudge: null, memory: [], walletAtDawn: 15,
      goal: 'arrive', state: 'alive', cdT: 0, healCd: 0, blessT: 0, healT: 0, healRate: 0, act: 0, moving: 0, decT: Math.random(),
      bubble: null, joined: g.day, bestKill: null, saved: 0,
    };
    if (carry) Object.assign(a, { lv: carry.lv, traits: carry.traits, weapon: Math.max(0, carry.weapon - 1), armor: Math.max(0, carry.armor - 1), memory: carry.memory || [] });
    this.recalc(a);
    a.hp = a.maxHp;
    this.list.push(a);
    return a;
  }

  recalc(a) {
    const C = CLASSES[a.cls];
    const k = 1 + 0.14 * (a.lv - 1);
    const ratio = a.maxHp > 1 ? a.hp / a.maxHp : 1;
    a.maxHp = Math.round(C.hp * k);
    a.hp = a.maxHp * ratio;
    a.atkBase = C.atk * k;
    setGearColor(a.model, a.weapon ? GEAR[a.weapon].color : 0x9aa2ae);
  }

  atk(a) {
    let v = a.atkBase * (1 + (a.weapon ? GEAR[a.weapon].atk : 0));
    if (a.blessT > 0) v *= 1.6;
    return v;
  }
  armorOf(a) { return Math.min(0.7, CLASSES[a.cls].armor + (a.armor ? GEAR[a.armor].armor : 0)); }
  has(a, t) { return a.traits.includes(t); }
  bagValue(a) { return a.bag.reduce((s, i) => s + i.value, 0); }

  // trait: 성격이 이 행동을 만들었으면 말풍선 앞에 성격 이름을 붙인다
  say(a, text, t = 3.2, trait = null) {
    a.bubble = { text: josa(text), t, trait };
    if (trait) a.traitMoments = (a.traitMoments || 0) + 1;
    this.g.ui?.bubble(a);
  }

  remember(a, text) {
    a.memory.unshift(josa(`${this.g.day}일: ${text}`));
    if (a.memory.length > 6) a.memory.length = 6;
  }

  // ---------- 매 프레임 ----------
  update(dt) {
    const g = this.g;
    this.updateArrival(dt);
    this.bondT -= dt;
    const bond = this.bondT <= 0;
    if (bond) this.bondT = 1;
    for (const a of [...this.list]) {
      if (a.state === 'gone') continue;
      if (a.bubble) { a.bubble.t -= dt; if (a.bubble.t <= 0) a.bubble = null; }
      if (a.state === 'dead') {
        a.deadT -= dt;
        if (a.deadT <= 0) this.lose(a);
        continue;
      }
      a.moving = 0;
      a.inCombat = Math.max(0, (a.inCombat || 0) - dt);
      if (a.act > 0) a.act = Math.max(0, a.act - dt * 2.5);
      a.cdT -= dt;
      a.healCd -= dt;
      if (a.blessT > 0) a.blessT -= dt;
      if (a.healT > 0) { a.healT -= dt; a.hp = Math.min(a.maxHp, a.hp + a.healRate * dt); }
      // 두려움: 체력이 낮을수록 차오르고, 안전하면 가라앉는다
      const hpR = a.hp / a.maxHp;
      const fearK = (this.has(a, 'coward') ? 1.4 : this.has(a, 'reckless') ? 0.5 : 1) * (g.blessing === 'courage' ? 0.5 : 1);
      if (a.blessT > 0) a.fear = 0;
      else if (a.inCombat > 0) a.fear = Math.min(1, Math.max(a.fear, (1 - hpR) * fearK));
      else a.fear = Math.max(0, a.fear - dt * 0.04);
      a.fatigue = Math.min(1, a.fatigue + dt * (a.inCombat > 0 ? 0.006 : a.moving ? 0.002 : 0.0005));
      // 물약
      if (hpR < 0.4 && a.potions > 0 && a.inCombat > 0) {
        a.potions--;
        a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.5);
        this.say(a, '물약…!', 1.6);
      }
      if (a.space !== 'world') { this.updateInside(a, dt); continue; }
      a.decT -= dt;
      if (a.decT <= 0) { a.decT = 0.9 + Math.random() * 0.3; this.decide(a); }
      this.act(a, dt);
    }
    if (bond) this.updateBonds();
  }

  // ---------- 결정 ----------
  // 결정: 할 수 있는 일마다 점수를 요인(이유)별로 더하고 가장 높은 것을 고른다.
  // 요인을 그대로 남겨 패널에 "왜"를 보여 준다(설문 "왜 그렇게 움직이는지" 2점 → 고침).
  decide(a) {
    const g = this.g;
    if (['arrive', 'quest', 'assault', 'leave', 'exit'].includes(a.goal)) return;
    if (a.goal === 'flee' && a.hp / a.maxHp < 0.6 && a.fear > 0.2) return;
    const hpR = a.hp / a.maxHp;
    const night = g.phase === 'night';
    const shop = g.get('shop');
    const church = g.get('church');
    const inn = g.get('inn');
    const T = (t) => TRAITS[t].name;
    const opts = [];
    const notes = [];
    const opt = (k, f) => { const fs = f.filter((x) => x && Math.abs(x[1]) >= 0.01); opts.push({ k, s: fs.reduce((q, x) => q + x[1], 0), f: fs }); };
    const pct = (v) => `${Math.round(v * 100)}%`;
    if (night) {
      opt('defend', [['밤이다, 마을을 지킨다', 1.2], a.fear > 0 && [this.has(a, 'coward') ? `${T('coward')}: 두려움 ${pct(a.fear)}` : `두려움 ${pct(a.fear)}`, -a.fear * (this.has(a, 'coward') ? 1.2 : 0.6)], hpR < 0.3 && ['체력 30% 미만', -0.6]]);
      if ((church || inn) && hpR < 0.45) opt('heal', [['체력 45% 미만', 1.0], [`다친 정도 ${pct(1 - hpR)}`, 1 - hpR]]);
      if (a.fear > 0.75) opt('flee', [[`두려움 ${pct(a.fear)}`, a.fear]]);
    } else {
      // 낮에도 마물이 마을 건물을 치면(P19: 거점 가까이 지었을 때) 막으러 간다
      const raider = g.p19 && g.monsters.some((m) => m.role === 'night' && !m.dead && g.buildings.some((b) => Math.hypot(b.pos.x - m.pos.x, b.pos.z - m.pos.z) < 14));
      if (raider) opt('defend', [['마물이 마을 건물을 친다', 1.05], a.fear > 0 && [`두려움 ${pct(a.fear)}`, -a.fear * 0.6], hpR < 0.4 && ['다쳐 있음', -0.5], this.has(a, 'reckless') && [T('reckless'), 0.15]]);
      if (hpR < 0.75) { if (church || inn) opt('heal', [[`다친 정도 ${pct(1 - hpR)}`, (1 - hpR) * 1.9]]); else notes.push('다쳤지만 치료할 곳(교회·여관)이 없다'); }
      // 쉰 지 얼마 안 됐거나 거의 안 지쳤으면 쉬지 않는다(술꾼이 1초마다 여관을 들락날락하며 돈을 쓰던 문제)
      const rested = g.t - (a.restedAt ?? -999) < 45;
      if (inn && !rested && a.fatigue > (this.has(a, 'drinker') ? 0.15 : 0.25)) opt('rest', [[`피로 ${pct(a.fatigue)}`, a.fatigue * 1.1], this.has(a, 'drinker') && [T('drinker'), 0.28]]);
      else if (a.fatigue > 0.4) notes.push('지쳤지만 쉴 곳(여관)이 없다');
      const bv = this.bagValue(a);
      if (bv > 0) {
        if (shop) { const v = Math.min(1.3, bv / 28); opt('sell', [[`전리품 ${bv}금화어치`, v], this.has(a, 'greedy') && [T('greedy'), v * 0.25]]); }
        else notes.push('전리품이 있지만 팔 곳(상점)이 없다');
      }
      if (shop && this.wantToBuy(a, shop)) opt('shop', [['살 만한 장비·물약이 있다', 0.85], this.has(a, 'greedy') && [T('greedy'), 0.1]]);
      else if (shop && a.weapon < shop.lv && a.wallet < GEAR[a.weapon + 1].price) notes.push(`다음 무기(${GEAR[a.weapon + 1].price}금화)를 사려면 돈을 더 모아야 한다`);
      if (g.monsters.some((m) => m.role === 'camp')) {
        opt('hunt', [['들판에 사냥감이 있다', 0.6], a.wallet < 30 && [`주머니가 빔(${Math.floor(a.wallet)}금화)`, 0.25], this.has(a, 'greedy') && [T('greedy'), 0.15], this.has(a, 'reckless') && [T('reckless'), 0.15],
          a.fear > 0 && [`두려움 ${pct(a.fear)}`, -a.fear * 0.6], a.fatigue > 0 && [`피로 ${pct(a.fatigue)}`, -a.fatigue * 0.6], hpR < 0.6 && ['다쳐 있음', -0.4]]);
      } else notes.push('들판에 사냥감이 없다');
      opt('idle', [['딱히 할 일이 없다', 0.15]]);
    }
    opts.sort((x, y) => y.s - x.s);
    const top = opts[0] || { k: 'idle', s: 0, f: [] };
    const second = opts[1];
    // 성격이 결정을 뒤집었나: 성격 요인을 빼면 두 번째 후보보다 낮아지는가
    const traitNames = Object.values(TRAITS).map((t) => t.name);
    const tf = top.f.filter((x) => traitNames.some((n) => x[0].startsWith(n)));
    const tSum = tf.reduce((q, x) => q + x[1], 0);
    const traitDecided = second && tf.length && top.s - tSum < second.s ? Object.keys(TRAITS).find((k) => tf[0][0].startsWith(TRAITS[k].name)) : null;
    a.mind = { t: g.t, best: top.k, opts: opts.slice(0, 4), notes, trait: traitDecided };
    const best = top.k;
    if (best !== a.goal) {
      const why = this.reason(a, best, hpR);
      if (why && (best === 'flee' || traitDecided || g.t - (a.saidAt || -99) > 7)) { this.say(a, why, 2.8, traitDecided); a.saidAt = g.t; }
      a.target = null;
    }
    a.goal = best;
  }

  reason(a, goal, hpR) {
    const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];
    switch (goal) {
      case 'flee': return pick(['다리가 떨려…', '못 하겠어!', '살려줘!']);
      case 'defend': return this.has(a, 'coward') ? '무섭지만… 마을은 지켜야지.' : pick(['밤이다. 마을을 지킨다!', '마물이 온다, 자리 잡아!']);
      case 'hunt': return a.wallet < 30 ? pick(['주머니가 비었어. 사냥 가자.', '돈이 떨어졌군. 들판으로.']) : this.has(a, 'greedy') ? '더 벌어야지. 사냥이다!' : '몸이 근질거려. 사냥이나 갈까.';
      case 'sell': return this.bagValue(a) >= 25 ? '가방이 묵직해. 상점에 팔러 가자.' : '전리품 좀 팔고 오지.';
      case 'shop': return '돈이 모였어. 장비 좀 볼까.';
      case 'heal': return hpR < 0.4 ? '상처가 깊어… 교회로 가야 해.' : '좀 다쳤군. 치료받고 오지.';
      case 'rest': return this.has(a, 'drinker') ? '한 잔 하고 하자고.' : '너무 지쳤어. 여관에서 좀 쉬자.';
      default: return null;
    }
  }

  wantToBuy(a, shop) {
    const tier = shop.lv;
    const next = (cur) => (cur < tier ? GEAR[cur + 1].price : Infinity);
    if (a.potions < 2 && a.wallet >= POTION_PRICE + 5) return true;
    return a.wallet >= Math.min(next(a.weapon), next(a.armor));
  }

  // ---------- 행동 ----------
  act(a, dt) {
    const g = this.g;
    const sp = CLASSES[a.cls].speed * (a.blessT > 0 ? 1.3 : 1) * (a.fatigue > 0.8 ? 0.8 : 1);
    switch (a.goal) {
      case 'arrive': {
        const guild = g.get('guild') || g.townhall;
        if (!guild) return;
        if (g.moveTo(a, guild.pos.x, guild.pos.z + guild.r + 1, 1.2, sp, dt) <= 0) {
          a.goal = 'idle';
          g.addNews(`${a.name}이(가) 길드에 이름을 올렸다.`, 'adv');
          this.say(a, ['이 마을, 냄새가 좋은데.', '일거리 있소?', '여기가 그 마을이군.'][Math.floor(Math.random() * 3)]);
        }
        return;
      }
      case 'defend': {
        const m = this.pickTarget(a, g.p19 ? 55 : 28, (m) => m.role === 'night' || (m.role === 'camp' && Math.hypot(m.pos.x, m.pos.z) < 32));
        if (m) { this.fight(a, m, dt, sp); return; }
        // 지킬 자리: 회관 둘레를 돈다(P19: 회관·망루·전초 중 하나)
        const posts = g.p19 ? g.buildings.filter((b) => b.done && ['townhall', 'tower', 'outpost'].includes(b.type)) : [g.townhall];
        const th = posts[Math.floor(Math.random() * posts.length)] || g.townhall;
        if (!th) return;
        if (!a.post || Math.random() < 0.002) { const ang = Math.random() * 6.28; a.post = { x: th.pos.x + Math.cos(ang) * 7, z: th.pos.z + Math.sin(ang) * 7 }; }
        g.moveTo(a, a.post.x, a.post.z, 1, sp * 0.7, dt);
        return;
      }
      case 'hunt': {
        const m = this.pickTarget(a, 80, (m) => m.role === 'camp');
        if (m) this.fight(a, m, dt, sp);
        else a.goal = 'idle';
        return;
      }
      case 'sell': case 'shop': {
        const shop = g.get('shop');
        if (!shop) { a.goal = 'idle'; return; }
        if (g.moveTo(a, shop.pos.x, shop.pos.z, shop.r + 1.2, sp, dt) <= 0) {
          if (a.goal === 'sell') this.sell(a);
          else this.buy(a, shop);
          a.goal = 'idle';
          a.decT = 0.3;
        }
        return;
      }
      case 'heal': case 'flee': {
        const church = g.get('church');
        const place = church || g.get('inn') || g.townhall;
        if (!place) return;
        if (g.moveTo(a, place.pos.x, place.pos.z, place.r + 1.2, sp * (a.goal === 'flee' ? 1.15 : 1), dt) <= 0) {
          const rate = (church ? 0.12 + 0.04 * church.lv : 0.05) * (g.blessing === 'mend' ? 1.7 : 1);
          a.hp = Math.min(a.maxHp, a.hp + a.maxHp * rate * dt);
          if (church && !a.paidHeal) {
            a.paidHeal = true;
            const fee = Math.min(a.wallet, 4);
            a.wallet -= fee; g.res.gold += fee; g.stats.taxes += fee;
            if (this.has(a, 'pious')) { g.addFaith(4); this.say(a, '신께 감사를. (영력 +4)', 3, 'pious'); }
          }
          a.fear = Math.max(0, a.fear - dt * 0.15);
          if (a.hp >= a.maxHp * 0.95) { a.goal = 'idle'; a.paidHeal = false; a.decT = 0; }
        }
        return;
      }
      case 'rest': {
        const inn = g.get('inn');
        if (!inn) { a.goal = 'idle'; return; }
        const d = g.moveTo(a, inn.pos.x, inn.pos.z, inn.r + 0.3, sp, dt);
        if (d <= 0) {
          if (!a.inInn) {
            a.inInn = true; a.model.visible = false; a.hidden = true;
            const fee = Math.min(a.wallet, this.has(a, 'drinker') ? 5 : 2);
            a.wallet -= fee; g.res.gold += fee; g.stats.taxes += fee;
          }
          a.fatigue = Math.max(0, a.fatigue - dt * (0.06 + 0.02 * inn.lv));
          a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.03 * (g.blessing === 'mend' ? 1.7 : 1) * dt);
          if (a.fatigue <= 0.05) this.leaveInn(a);
        }
        return;
      }
      case 'quest': {
        // 던전 공략은 던전 쪽이 움직인다. 거점 현상금(P19): 모집 중이면 길드 앞에서 기다리고, 떠나면 거점으로.
        const st = a.bounty;
        if (!st) return;
        if (st.state !== 'active' || !st.bounty) { a.bounty = null; a.goal = 'idle'; return; }
        if (st.bounty.state === 'recruit') { const gd = g.get('guild') || g.townhall; g.moveTo(a, gd.pos.x + (a.pos.x > gd.pos.x ? 2.5 : -2.5), gd.pos.z + gd.r + 1.5, 1.2, sp * 0.6, dt); return; }
        if (g.moveTo(a, st.pos.x, st.pos.z, 15, sp, dt) <= 0) { a.goal = 'assault'; this.say(a, `${st.def.name}이다. 친다!`, 2.4); }
        return;
      }
      case 'assault': {
        const st = a.bounty;
        if (!st || st.state !== 'active') { a.bounty = null; a.goal = 'idle'; return; }
        const m = this.pickTarget(a, 30, (x) => x.settle === st);
        if (m) this.fight(a, m, dt, sp);
        else g.moveTo(a, st.pos.x, st.pos.z, 3, sp, dt);
        return;
      }
      case 'leave': {
        const ends = this.pathEnds();
        if (!a.exitTo) a.exitTo = ends.sort((p, q) => Math.hypot(p.x - a.pos.x, p.z - a.pos.z) - Math.hypot(q.x - a.pos.x, q.z - a.pos.z))[0] || { x: g.world.half, z: 0 };
        if (g.moveTo(a, a.exitTo.x, a.exitTo.z, 1.5, sp, dt) <= 0) {
          a.state = 'gone';
          g.scene.remove(a.model);
        }
        return;
      }
      default: {
        // 어슬렁: 길드·여관 둘레
        const home = g.get('inn') || g.get('guild') || g.townhall;
        if (!home) return;
        if (!a.wander || Math.random() < 0.01) a.wander = { x: home.pos.x + (Math.random() - 0.5) * 10, z: home.pos.z + (Math.random() - 0.5) * 10 };
        g.moveTo(a, a.wander.x, a.wander.z, 0.6, sp * 0.45, dt);
      }
    }
  }

  leaveInn(a) {
    if (!a.inInn) return;
    a.restedAt = this.g.t;
    a.inInn = false; a.hidden = false; a.model.visible = true;
    a.goal = 'idle';
    a.decT = 0;
  }

  // 대상 고르기: 복수할 마물 → 무모하면 센 놈 → 아니면 가까운 놈. 의리파는 다친 동료를 때리는 놈부터.
  pickTarget(a, range, filter) {
    const g = this.g;
    if (a.target && !a.target.dead && a.target.space === a.space && filter(a.target) && Math.hypot(a.target.pos.x - a.pos.x, a.target.pos.z - a.pos.z) < range * 1.2 && g.t < (a.retT || 0)) return a.target;
    a.retT = g.t + 1.2;
    if (this.has(a, 'loyal')) {
      for (const f of this.list) {
        if (f === a || f.space !== a.space || f.state !== 'alive' || f.hp / f.maxHp > 0.5) continue;
        const foe = g.monsters.find((m) => m.target === f && !m.dead && filter(m));
        if (foe && Math.hypot(foe.pos.x - a.pos.x, foe.pos.z - a.pos.z) < 14) { if (a.target !== foe) this.say(a, `${f.name}, 버텨! 내가 간다!`, 2.4, 'loyal'); a.target = foe; return foe; }
      }
    }
    let best = null;
    let bs = -Infinity;
    for (const m of g.monsters) {
      if (m.dead || m.space !== a.space || !filter(m)) continue;
      const d = Math.hypot(m.pos.x - a.pos.x, m.pos.z - a.pos.z);
      if (d > range) continue;
      let s = -d;
      if (a.grudge && m.type === a.grudge) s += 25;
      if (this.has(a, 'reckless')) s += m.maxHp / 20;
      if (this.has(a, 'coward')) s -= m.maxHp / 25;
      if (m.role === 'core') s -= this.has(a, 'reckless') ? m.maxHp / 20 + 12 : 18; // 거점 중심은 지키는 무리를 잡은 뒤에
      if (s > bs) { bs = s; best = m; }
    }
    if (best && this.has(a, 'reckless') && a.target !== best && best.maxHp >= 80 && !a.bubble) this.say(a, `${MONSTERS[best.type].name}부터 잡는다!`, 2, 'reckless');
    if (best && a.grudge === best.type && a.target !== best) this.say(a, `${MONSTERS[best.type].name}… 너희는 용서 못 해!`, 2.4, '원한');
    a.target = best;
    return best;
  }

  fight(a, m, dt, sp) {
    const g = this.g;
    const C = CLASSES[a.cls];
    // 성직자: 다친 동료가 있으면 먼저 고친다
    if (C.heal && a.healCd <= 0) {
      let hurt = null;
      let hr = 0.8;
      for (const f of this.list) {
        if (f.state !== 'alive' || f.space !== a.space || f.hidden) continue;
        const r = f.hp / f.maxHp;
        if (r < hr && Math.hypot(f.pos.x - a.pos.x, f.pos.z - a.pos.z) < 8) { hr = r; hurt = f; }
      }
      if (hurt) {
        a.healCd = 2.2;
        a.act = 1;
        hurt.hp = Math.min(hurt.maxHp, hurt.hp + C.heal * (1 + 0.14 * (a.lv - 1)) * (this.has(hurt, 'pious') ? 1.2 : 1));
        g.shot(g.eye(a), hurt, 0xfff0a0);
        a.inCombat = 2;
        if (hurt !== a) this.bondPair(a, hurt, 0.03);
        return;
      }
    }
    const d = Math.hypot(m.pos.x - a.pos.x, m.pos.z - a.pos.z);
    a.inCombat = 2;
    if (d > C.range) { g.moveTo(a, m.pos.x, m.pos.z, C.range * 0.85, sp, dt); return; }
    a.face = Math.atan2(m.pos.x - a.pos.x, m.pos.z - a.pos.z);
    if (a.cdT > 0) return;
    a.cdT = C.cd;
    a.act = 1;
    let dmg = this.atk(a);
    if (a.grudge === m.type) dmg *= 1.25;
    if (C.range > 3) g.shot(g.eye(a), m, a.cls === 'priest' ? 0xfff0a0 : 0xe0d0a0);
    g.damageMonster(m, dmg, a);
  }

  // ---------- 던전 안 ----------
  updateInside(a, dt) {
    const g = this.g;
    const d = g.dungeons.list[a.space];
    const sp = CLASSES[a.cls].speed * (a.blessT > 0 ? 1.3 : 1);
    if (a.goal === 'exit') {
      if (g.moveTo(a, -8, 0, 0.8, sp * 1.1, dt) <= 0) g.dungeons.exit(a);
      return;
    }
    // 물러날 때
    const hpR = a.hp / a.maxHp;
    const lim = this.has(a, 'coward') ? 0.5 : this.has(a, 'reckless') ? 0.12 : 0.25;
    if (hpR < lim && a.potions <= 0 && a.blessT <= 0) {
      a.goal = 'exit';
      this.say(a, this.has(a, 'coward') ? `체력 ${Math.round(hpR * 100)}%… 난 빠지겠어!` : '더는 무리야, 물러난다!', 3, this.has(a, 'coward') ? 'coward' : null);
      this.remember(a, `${d.def.name}에서 겨우 빠져나왔다`);
      a.fearOf = d.def.id;
      return;
    }
    a.goal = 'inside';
    const m = this.pickTarget(a, 10, (m) => m.role === 'room' && m.pos.x > a.pos.x - 6);
    if (m) { this.fight(a, m, dt, sp); return; }
    // 다음 방으로(뒤처진 동료를 조금 기다린다)
    const tx = g.dungeons.nextRoomX(d);
    const lead = Math.max(...this.list.filter((o) => o.space === a.space && o.state === 'alive').map((o) => o.pos.x));
    if (a.pos.x >= lead - 0.5 && this.list.some((o) => o.space === a.space && o.state === 'alive' && o.pos.x < a.pos.x - 6)) return;
    const slot = (this.list.filter((o) => o.space === a.space).indexOf(a) % 4) - 1.5;
    g.moveTo(a, tx, slot * 1.4, 1.0, sp * 0.9, dt);
  }

  // ---------- 피해·죽음 ----------
  damage(a, amt, src) {
    const g = this.g;
    if (a.state !== 'alive') return;
    let d = amt * (1 - this.armorOf(a));
    if (g.miracles.inWard(a)) d *= 0.5;
    a.hp -= d;
    a.inCombat = 2;
    a.hitT = 0.15;
    if (a.hidden) this.leaveInn(a);
    if (a.space === 'world' && a.goal !== 'flee' && a.goal !== 'leave' && a.goal !== 'quest') {
      const hpR = a.hp / a.maxHp;
      const lim = this.has(a, 'coward') ? 0.5 : this.has(a, 'reckless') ? 0.12 : 0.25;
      if (hpR < lim && a.potions <= 0 && a.blessT <= 0) {
        if (a.goal === 'assault' && a.bounty) { a.fearOf = a.bounty.type; this.remember(a, `${a.bounty.def.name}에서 겨우 물러났다`); a.bounty = null; }
        a.goal = 'flee'; this.say(a, `${['물러난다!', '안 돼, 너무 세!', '다리가 떨려…'][Math.floor(Math.random() * 3)]} (체력 ${Math.round(hpR * 100)}%)`, 2.8, this.has(a, 'coward') && hpR >= 0.25 ? 'coward' : null); }
    }
    if (a.hp <= 0) this.die(a, src);
  }

  die(a, src) {
    const g = this.g;
    const where0 = a.bounty ? a.bounty.def.name : null;
    a.bounty = null;
    a.state = 'dead';
    a.hp = 0;
    a.goal = 'dead';
    a.deadT = g.p.reviveWindow;
    a.killedBy = src?.type || null;
    a.bag = [];
    a.model.visible = false;
    const where = a.space === 'world' ? a.pos : g.dungeons.list[a.space].pos;
    const inDungeon = a.space !== 'world';
    if (inDungeon) g.dungeons.onAdvDown(a);
    a.space = 'world';
    a.pos = { x: where.x + (inDungeon ? (Math.random() - 0.5) * 4 : 0), z: where.z + (inDungeon ? 4 + Math.random() * 2 : 0) };
    a.grave = graveModel();
    a.grave.position.set(a.pos.x, g.hAt(a.pos.x, a.pos.z), a.pos.z);
    g.scene.add(a.grave);
    g.stats.advDied++;
    const foe = src ? MONSTERS[src.type]?.name : '';
    g.addNews(`${CLASSES[a.cls].name} ${a.name}이(가) ${inDungeon ? g.dungeons.list[a.dungeonIdx ?? 0]?.def.name + '에서 ' : where0 ? where0 + '에서 ' : ''}${foe ? foe + '에게 ' : ''}쓰러졌다. ${g.get('church') ? `교회에서 ${Math.round(g.p.reviveWindow)}초 안에 되살릴 수 있다.` : ''}`, 'bad');
    g.logEvent('advDie', { name: a.name, cls: a.cls, lv: a.lv, by: src?.type, inDungeon });
    // 친구들의 슬픔과 복수
    for (const f of this.list) {
      if (f === a || f.state !== 'alive') continue;
      const aff = f.friends[a.id] || 0;
      if (aff >= 0.5) {
        f.discontent += 0.3;
        f.fear = Math.min(1, f.fear + 0.2);
        if (src?.type) f.grudge = src.type;
        this.say(f, `${a.name}…! ${foe ? foe + ', 내가 갚아 주마.' : ''}`, 3.5);
        this.remember(f, `친구 ${a.name}을(를) 잃었다${foe ? ` (${foe})` : ''}`);
      }
    }
    if (g.selected?.ref === a) g.ui.renderSelection();
  }

  reviveCost(a) { return 20 + 10 * a.lv; }

  revive(a, byMiracle) {
    const g = this.g;
    if (a.state !== 'dead') return false;
    if (!byMiracle) {
      const cost = this.reviveCost(a);
      if (!g.get('church') || g.res.gold < cost) return false;
      g.res.gold -= cost;
    }
    a.state = 'alive';
    a.hp = a.maxHp * (byMiracle ? 0.8 : 0.5);
    a.goal = 'idle';
    a.fear = 0;
    a.model.visible = true;
    a.hidden = false;
    if (a.grave) { g.scene.remove(a.grave); a.grave = null; }
    g.stats.advRevived++;
    this.remember(a, byMiracle ? '기적으로 다시 일어났다' : '교회에서 되살아났다');
    if (byMiracle) { a.saved++; this.say(a, '빛이… 나를 불렀어.', 3); if (this.has(a, 'pious')) a.discontent = Math.max(0, a.discontent - 0.5); }
    else this.say(a, '…살았다. 고맙소.', 3);
    g.addNews(`${a.name}이(가) ${byMiracle ? '기적으로' : '교회에서'} 다시 일어났다.`, 'good');
    g.logEvent('advRevive', { name: a.name, byMiracle });
    return true;
  }

  lose(a) {
    const g = this.g;
    a.state = 'gone';
    if (a.grave) { g.scene.remove(a.grave); a.grave = null; }
    g.scene.remove(a.model);
    g.stats.advLost++;
    g.addNews(`${a.name}을(를) 끝내 잃었다. 길드 명부에서 이름이 지워졌다.`, 'bad');
    if (g.selected?.ref === a) g.select(null);
  }

  // ---------- 처치·성장 ----------
  onKill(a, m) {
    const g = this.g;
    a.kills++;
    a.fame += m.value / 20;
    a.xp += m.value * 4;
    if (!a.bestKill || m.value > MONSTERS[a.bestKill].value) a.bestKill = m.type;
    if (a.grudge === m.type) { a.grudge = null; this.say(a, '복수했다…!', 2.5); this.remember(a, `${MONSTERS[m.type].name}에게 원수를 갚았다`); a.discontent = Math.max(0, a.discontent - 0.3); }
    // 전리품: 들고 와서 상점에 판다
    const chance = m.def.boss ? 1 : this.has(a, 'greedy') ? 0.8 : 0.62;
    if (Math.random() < chance) {
      const names = LOOT[m.type] || ['잡동사니'];
      const item = { name: names[Math.floor(Math.random() * names.length)], value: Math.round(m.value * (1.4 + Math.random() * 0.8)) };
      a.bag.push(item);
      if (item.value >= 20) this.say(a, `${item.name}! 이건 비싸겠는데.`, 2.5, this.has(a, 'greedy') ? 'greedy' : null);
    }
    // 같이 싸운 동료와 가까워진다
    for (const f of this.list) if (f !== a && f.state === 'alive' && f.space === a.space && Math.hypot(f.pos.x - a.pos.x, f.pos.z - a.pos.z) < 8) this.bondPair(a, f, 0.012);
    const need = Math.round(40 * Math.pow(a.lv, 1.6));
    if (a.xp >= need && a.lv < 10) {
      a.xp -= need;
      a.lv++;
      this.recalc(a);
      a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.3);
      this.say(a, `강해졌다! (Lv ${a.lv})`, 2.5);
      if (a.lv >= 3) g.addNews(`${a.name}이(가) ${a.lv}레벨이 되었다.`, 'adv');
      if (a.lv === 5) this.remember(a, '이름난 모험가가 되었다');
    }
    if (m.def.boss) { a.fame += 5; this.remember(a, `${MONSTERS[m.type].name}을(를) 쓰러뜨렸다`); }
  }

  bondPair(a, b, v) {
    const before = a.friends[b.id] || 0;
    a.friends[b.id] = Math.min(1, before + v);
    b.friends[a.id] = Math.min(1, (b.friends[a.id] || 0) + v);
    if (before < 0.5 && a.friends[b.id] >= 0.5) {
      this.g.addNews(`${a.name}와(과) ${b.name}이(가) 함께 싸우며 친구가 되었다.`, 'adv');
      this.remember(a, `${b.name}와(과) 친구가 되었다`);
      this.remember(b, `${a.name}와(과) 친구가 되었다`);
    }
  }

  updateBonds() {
    const fighting = this.list.filter((a) => a.state === 'alive' && a.inCombat > 0);
    for (let i = 0; i < fighting.length; i++) for (let j = i + 1; j < fighting.length; j++) {
      const a = fighting[i];
      const b = fighting[j];
      if (a.space === b.space && Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) < 7) this.bondPair(a, b, 0.0015);
    }
  }

  // ---------- 상점 ----------
  sell(a) {
    const g = this.g;
    const v = this.bagValue(a);
    if (!v) return;
    const shop = g.get('shop');
    const taxRate = g.taxRate ?? 0.25;
    const tax = Math.round(v * taxRate);
    a.wallet += v - tax;
    g.res.gold += tax;
    g.stats.taxes += tax;
    g.stats.sales += v;
    const top = a.bag.reduce((p, q) => (q.value > p.value ? q : p));
    if (v >= 25) this.say(a, `${top.name}까지 팔았다. 짭짤하군!`, 2.5);
    a.bag = [];
    g.popText(shop.pos, `세금 +${tax}`, '#ffd166');
    g.logEvent('sell', { name: a.name, v, tax });
  }

  buy(a, shop) {
    const g = this.g;
    const tier = shop.lv;
    const order = a.cls === 'knight' ? ['armor', 'weapon'] : ['weapon', 'armor'];
    let bought = '';
    for (const slot of order) {
      const cur = a[slot];
      if (cur >= tier) continue;
      const item = GEAR[cur + 1];
      if (a.wallet < item.price) continue;
      a.wallet -= item.price;
      a[slot] = cur + 1;
      const profit = Math.round(item.price * 0.5);
      g.res.gold += profit;
      g.stats.taxes += profit;
      g.stats.gearSold++;
      bought = `${item.name} ${slot === 'weapon' ? '무기' : '갑옷'}`;
      g.popText(shop.pos, `+${profit}`, '#ffd166');
      break;
    }
    while (a.potions < 3 && a.wallet >= POTION_PRICE + 4) { a.potions++; a.wallet -= POTION_PRICE; g.res.gold += 4; g.stats.taxes += 4; }
    if (bought) {
      this.recalc(a);
      this.say(a, `새 ${bought}다! 이제 해볼 만하겠어.`, 2.8);
      this.remember(a, `${bought}을(를) 샀다`);
      a.discontent = Math.max(0, a.discontent - 0.15);
      g.logEvent('buy', { name: a.name, item: bought });
    }
  }

  // ---------- 새벽 ----------
  onDawn() {
    const g = this.g;
    const guild = g.get('guild');
    let unpaid = 0;
    for (const a of this.list) {
      if (a.state !== 'alive' || a.goal === 'leave') continue;
      if (a.inInn) this.leaveInn(a);
      a.fatigue = Math.max(0, a.fatigue - 0.25);
      if (guild) {
        if (g.res.gold >= g.p.wage) { g.res.gold -= g.p.wage; a.wallet += g.p.wage; g.stats.wages += g.p.wage; }
        else { unpaid++; a.discontent += 0.35; this.say(a, '일당이 밀렸잖아…', 3); }
      }
      if (g.get('inn') && a.wallet >= 2) { a.wallet -= 2; g.res.gold += 2; g.stats.taxes += 2; }
      if (this.has(a, 'pious') && g.get('church')) g.addFaith(3);
      // 불만: 벌이가 없거나, 무섭거나, 굶주리면 쌓이고, 잘 벌면 풀린다
      const earned = a.wallet - a.walletAtDawn;
      if (earned < 2 && a.wallet < 12) { a.discontent += this.has(a, 'greedy') ? 0.22 : 0.12; }
      else if (earned >= 6) a.discontent = Math.max(0, a.discontent - 0.2);
      else a.discontent = Math.max(0, a.discontent - 0.05);
      if (a.fear > 0.5) a.discontent += 0.12;
      if (g.starving) a.discontent += 0.25;
      // 상점 세율(P19): 높으면 불만이 쌓이고, 낮으면 조금 풀린다
      if (g.get('shop') && g.taxRate >= 0.4) a.discontent += this.has(a, 'greedy') ? 0.14 : 0.08;
      else if (g.get('shop') && g.taxRate <= 0.1) a.discontent = Math.max(0, a.discontent - 0.05);
      a.walletAtDawn = a.wallet;
      if (a.discontent >= 1) this.startLeave(a);
      else if (a.discontent >= 0.6) this.say(a, earned < 4 ? '여긴 벌이가 영 시원찮군…' : '이 마을, 계속 있어도 될까…', 3.5);
    }
    if (unpaid) g.addNews(`금화가 모자라 모험가 ${unpaid}명의 일당을 주지 못했다.`, 'warn');
  }

  startLeave(a) {
    const g = this.g;
    if (g.dungeons.quest?.party.includes(a) || a.bounty) return; // 공략·토벌 중에는 떠나지 않는다
    a.goal = 'leave';
    g.stats.advLeft++;
    const why = a.wallet < 20 ? '벌이가 시원찮다며' : a.fear > 0.5 ? '겁에 질려' : '마음이 떠나';
    this.say(a, '이만 가 보겠소.', 3);
    g.addNews(`${a.name}이(가) ${why} 마을을 떠난다.`, 'bad');
    g.logEvent('advLeave', { name: a.name, discontent: a.discontent, wallet: a.wallet });
  }
}
