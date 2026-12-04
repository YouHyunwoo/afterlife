import { mulberry32 } from '../game/rng.js';
import { genFloor, bfs, pathTo, W, H, idx } from './gen23.js';
import { UI23 } from './ui23.js';

// P23(101번): 던전 안. 플레이어는 길드에서 공략대(누구·대장·방침·물건)만 꾸리고, 안에서는 지켜본다.
// 공략대장은 방에 들어설 때마다 후보(안 밝힌 길·상자·성소·쉼터·계단·물러나기)에 점수를 매겨 고르고, 그 이유가 보인다.
// 안개는 3단계(지금 보임 · 밝혔음 · 모름). 물러나면 밝힌 지도는 길드에 남고, 마물 일부와 중간 보스는 다시 찬다.

export const CLS = {
  warrior: { name: '전사', icon: '⚔', color: '#e0904a', hp: 120, atk: 12, cd: 1.0, range: 1.25, armor: 0.05, vision: 4, speed: 3.8 },
  knight: { name: '기사', icon: '🛡', color: '#5f93e6', hp: 170, atk: 9, cd: 1.1, range: 1.25, armor: 0.25, vision: 3, speed: 3.6, taunt: true },
  archer: { name: '궁수', icon: '🏹', color: '#62c45c', hp: 80, atk: 10, cd: 1.15, range: 5, armor: 0, vision: 6, speed: 3.9, spot: 0.6 },
  priest: { name: '성직자', icon: '✚', color: '#f0e6c0', hp: 90, atk: 5, cd: 1.5, range: 4, armor: 0, vision: 4, speed: 3.6, heal: 10 },
};
// 이 직업이 공략대에 있으면 달라지는 것(길드 카드·공략대 판에 보임)
export const ROLE = {
  warrior: '싸움이 빨리 끝난다(공격 12)',
  knight: '마물을 끌어 다른 대원이 덜 다친다 · 대장이 위험을 −20% 작게 본다',
  archer: '함정을 먼저 찾아 해제(60%) · 멀리 봐서(6칸) 안개가 빨리 걷힌다',
  priest: '싸움 중 치유 · 저주 성소를 알아본다 · 성소에 더 들른다',
};
export const TRAIT = {
  reckless: { name: '무모함', desc: '계단·보스로 서두르고 잘 물러나지 않는다' },
  greedy: { name: '욕심쟁이', desc: '상자를 보면 들른다' },
  coward: { name: '겁쟁이', desc: '위험을 크게 보고 일찍 쉬거나 물러난다' },
  pious: { name: '신앙심', desc: '성소에 들른다' },
  calm: { name: '침착', desc: '치우치지 않는다' },
};
export const MON = {
  goblin: { name: '고블린', icon: '👺', hp: 30, atk: 5, cd: 1.0, range: 1.2, speed: 2.6, armor: 0, aggro: 4, gold: 1 },
  gArcher: { name: '고블린 궁수', icon: '🎯', hp: 24, atk: 6, cd: 1.4, range: 4, speed: 2.4, armor: 0, aggro: 5, gold: 2 },
  orc: { name: '오크', icon: '👹', hp: 90, atk: 10, cd: 1.2, range: 1.3, speed: 2.2, armor: 0.2, aggro: 4, gold: 4 },
  mimic: { name: '미믹', icon: '👅', hp: 60, atk: 9, cd: 1.1, range: 1.2, speed: 2.4, armor: 0.1, aggro: 9, gold: 8 },
  troll: { name: '트롤(중간 보스)', icon: '🧌', hp: 700, atk: 26, cd: 1.4, range: 1.5, speed: 2.0, armor: 0.1, regen: 2, guard: true, mid: true, gold: 20 },
  king: { name: '고블린 왕(보스)', icon: '👑', hp: 1100, atk: 24, cd: 1.5, range: 1.5, speed: 2.0, armor: 0.1, guard: true, boss: true, gold: 0 },
};
export const POLICY = {
  boss: { name: '보스 우선', icon: '⚔', desc: '계단·보스 쪽을 크게 본다' },
  careful: { name: '신중 탐색', icon: '🔦', desc: '안 밝힌 곳을 먼저, 위험은 크게' },
  treasure: { name: '보물 우선', icon: '💰', desc: '상자를 먼저 챙긴다' },
};
export const SHRINE = {
  might: { name: '힘의 성소', desc: '공격 +30%' },
  ward: { name: '수호의 성소', desc: '받는 피해 −25%' },
  mend: { name: '회복의 성소', desc: '모두 회복·일으켜 세움' },
};
export const PRICE = { potion: 15, scroll: 30 };
export const CARRY = { potion: 5, scroll: 2 }; // 한 원정에 들고 갈 수 있는 수

const ROSTER = [
  { name: '브란', cls: 'warrior', trait: 'reckless', rank: 2 },
  { name: '엘라', cls: 'archer', trait: 'greedy', rank: 2 },
  { name: '미라', cls: 'priest', trait: 'pious', rank: 1 },
  { name: '토린', cls: 'knight', trait: 'coward', rank: 3 },
  { name: '카엘', cls: 'archer', trait: 'calm', rank: 1 },
  { name: '세라', cls: 'warrior', trait: 'greedy', rank: 1 },
];

const DIRS = ['동', '남동', '남', '남서', '서', '북서', '북', '북동'];
const dirName = (dx, dy) => DIRS[((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// 조사: 받침 있으면 앞, 없으면 뒤(괄호 앞 글자 기준). jo('엘라', '이', '가') → '엘라가'
export const jo = (w, a, b) => {
  const s = String(w).replace(/\s*\(.*\)$/, '');
  const c = s.charCodeAt(s.length - 1) - 0xac00;
  const has = c >= 0 && c <= 11171 && c % 28 !== 0;
  return w + (has ? a : b);
};

export class Delve23 {
  constructor(root, protoId, proto, params, variant) {
    this.root = root;
    this.protoId = protoId;
    this.proto = proto;
    this.p = params;
    this.variant = variant;
    this.questions = proto.questions;
    this.seed = params.seed || 1;
    this.rng = mulberry32(this.seed * 7 + 3);
    this.t = 0;
    this.speed = 1;
    this.paused = false;
    this.ended = false;
    this.state = 'guild'; // guild · delve · end
    this.log = [];
    this.news = [];
    this.fx = [];
    this.gold = params.startGold ?? 40;
    this.stock = { potion: params.startPotions ?? 2, scroll: params.startScrolls ?? 0 };
    this.roster = ROSTER.map((r, i) => {
      const c = CLS[r.cls];
      return { id: i, ...r, gear: { atk: 0, hp: 0 }, maxHp: c.hp, hp: c.hp, x: 0, y: 0, cd: 0, down: false, kills: 0 };
    });
    this.pick = [3, 0, 1, 2]; // 처음 고른 공략대: 토린(대장)·브란·엘라·미라
    this.leaderId = 3;
    this.policy = 'careful';
    this.expeds = [];
    this.stats = { decisions: 0, kinds: {}, traps: { hit: 0, found: 0 }, chests: 0, shrines: 0, rests: 0, kills: 0, midKills: 0, think: 0 };
    // 층: 같은 씨앗이라 나왔다가 다시 들어가도 같은 구조(길드 지도가 맞아야 하므로)
    const gr = mulberry32(this.seed);
    const nF = params.floors ?? 2;
    this.floors = [];
    for (let f = 0; f < nF; f++) {
      const gen = genFloor(gr, { rooms: 10 + Math.floor(gr() * 3), depth: f, last: f === nF - 1 });
      const F = { ...gen, f, known: new Uint8Array(W * H), vis: new Uint8Array(W * H) };
      F.feats = gen.features.map((x, i) => ({ ...x, id: i, used: false, seen: false, found: false }));
      F.mons = gen.monsters.map((m, i) => this.makeMon(m, f, i));
      this.floors.push(F);
    }
    this.fi = 0;
    this.ui = new UI23(this);
    this.ui.openGuild(true);
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  makeMon(m, f, i) {
    const d = MON[m.kind];
    return { id: `${f}-${i}`, kind: m.kind, d, x: m.x, y: m.y, hx: m.x, hy: m.y, hp: d.hp, max: d.hp, room: m.room, alive: true, aggro: false, cd: 0, f, spotted: false, path: null, rp: 0 };
  }

  get F() { return this.floors[this.fi]; }
  get party() { return this.exp ? this.exp.party : []; }
  get alive() { return this.party.filter((m) => !m.down); }
  get leader() {
    const L = this.party.find((m) => m.id === this.exp?.leaderId);
    if (L && !L.down) return L;
    return [...this.alive].sort((a, b) => b.rank - a.rank)[0] || L;
  }
  logEvent(type, data = {}) { this.log.push({ t: Math.round(this.t * 10) / 10, type, ...data }); }
  addNews(text, kind = '', at = null) {
    this.news.unshift({ text, kind, t: this.t, at });
    if (this.news.length > 40) this.news.pop();
    this.ui.renderNews();
  }

  // ---------- 원정 ----------
  startExpedition() {
    const party = this.pick.map((i) => this.roster[i]);
    if (party.length < 2) return;
    for (const f of this.floors) for (let i = 0; i < W * H; i++) if (f.known[i] === 1) f.known[i] = 2;
    this.fi = 0;
    const take = { potion: Math.min(CARRY.potion, this.stock.potion), scroll: Math.min(CARRY.scroll, this.stock.scroll) };
    this.stock.potion -= take.potion; this.stock.scroll -= take.scroll;
    this.exp = {
      n: this.expeds.length + 1, party, leaderId: this.pick.includes(this.leaderId) ? this.leaderId : party[0].id, policy: this.policy,
      gold: 0, potion: take.potion, scroll: take.scroll, kills: 0, chests: 0, decisions: 0, floorMax: 1, start: this.t, buff: { atk: 1, def: 1, curse: false },
      result: null, known0: this.knownCount(),
    };
    for (const m of party) {
      const c = CLS[m.cls];
      m.maxHp = c.hp + m.gear.hp; m.hp = m.maxHp; m.down = false; m.cd = 0; m.path = null; m.bub = null; m.say = 0; m.potCd = 0;
    }
    this.placeParty(this.F.entry);
    this.plan = null; this.act = null; this.think = null; this.needDecide = true; this.potCd = 0; this.won = 0;
    this.state = 'delve';
    this.updateVision(true);
    this.logEvent('expedition', { n: this.exp.n, party: party.map((m) => m.name), leader: this.leader.name, policy: this.policy, potion: take.potion, scroll: take.scroll });
    this.addNews(`🌀 ${this.exp.n}번째 원정: ${party.map((m) => m.name).join('·')} (대장 ${this.leader.name}, ${POLICY[this.policy].name})`, 'info');
    this.ui.closeModal();
    this.ui.overview = false; this.ui.peek = false; this.ui.snapCam = true;
    this.ui.refresh();
  }

  placeParty(at) {
    const off = [[0, 0], [-1, 0], [0, 1], [-1, 1], [1, 0], [0, -1]];
    this.party.forEach((m, k) => {
      const [dx, dy] = off[k % off.length];
      const ok = this.F.tiles[idx(at.x + dx, at.y + dy)];
      m.x = (ok ? at.x + dx : at.x) + 0.5; m.y = (ok ? at.y + dy : at.y) + 0.5;
      m.path = null;
    });
    this.trail = [idx(at.x, at.y)];
  }

  knownCount() { let n = 0; for (const f of this.floors) for (let i = 0; i < W * H; i++) if (f.known[i]) n++; return n; }

  endExpedition(result) {
    const e = this.exp;
    e.result = result;
    const time = Math.round(this.t - e.start);
    const kept = result !== 'wipe';
    if (kept) { this.gold += e.gold; this.stock.potion += e.potion; this.stock.scroll += e.scroll; }
    const newTiles = this.knownCount() - e.known0;
    const rec = {
      n: e.n, result, time, party: e.party.map((m) => `${m.name}(${CLS[m.cls].name}·${TRAIT[m.trait].name})`), leader: this.party.find((m) => m.id === e.leaderId)?.name,
      policy: e.policy, floorMax: e.floorMax, gold: e.gold, goldKept: kept ? e.gold : 0, kills: e.kills, chests: e.chests, decisions: e.decisions, newTiles,
      down: e.party.filter((m) => m.down).length,
    };
    this.expeds.push(rec);
    this.logEvent('expeditionEnd', rec);
    if (result === 'boss') { this.finish('victory'); return; }
    // 다시 차오름: 정리한 방의 마물은 50%, 중간 보스는 늘. 쓴 구조물은 30%
    for (const F of this.floors) {
      for (const m of F.mons) {
        if (!m.alive && (m.d.mid || (!m.d.boss && m.kind !== 'mimic' && this.rng() < (this.p.respawn ?? 0.5)))) Object.assign(m, { alive: true, hp: m.max, x: m.hx, y: m.hy, aggro: false });
        if (m.alive) Object.assign(m, { hp: m.max, x: m.hx, y: m.hy, aggro: false });
      }
      for (const ft of F.feats) if (ft.used && ['chest', 'shrine', 'rest', 'trap'].includes(ft.type) && this.rng() < (this.p.restore ?? 0.3)) { ft.used = false; if (ft.type === 'chest') ft.mimic = false; }
    }
    for (const m of e.party) { m.down = false; m.hp = m.maxHp; }
    // 길드가 원정마다 물약을 조금 대 준다(금화가 바닥나도 다시 들어갈 수 있게)
    const free = this.p.freePotions ?? 2;
    this.stock.potion += free;
    rec.free = free;
    this.state = 'guild';
    this.exp = null;
    this.plan = null; this.think = null; this.act = null;
    this.ui.openGuild(false, rec);
    this.ui.refresh();
  }

  finish(result) {
    if (this.ended) return;
    this.ended = true;
    this.result = result;
    this.state = 'end';
    this.logEvent('finish', { result });
    this.ui.openSummary(result);
  }

  // ---------- 반복 ----------
  loop(now) {
    if (this.dead) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.state === 'delve' && !this.paused) {
      let left = dt * this.speed;
      while (left > 1e-4) { const s = Math.min(0.05, left); this.step(s); left -= s; if (this.state !== 'delve') break; }
    }
    this.ui.draw(dt);
    requestAnimationFrame(this.loop);
  }

  step(dt) {
    if (this.state !== 'delve') return;
    this.t += dt;
    const F = this.F;
    this.visT = (this.visT || 0) - dt;
    if (this.visT <= 0) { this.visT = 0.1; this.updateVision(); }
    for (const m of this.party) { m.cd -= dt; if (m.bub && (m.bub.t -= dt) <= 0) m.bub = null; }
    if (this.reply && this.t >= this.reply.t) { if (this.leader) this.say(this.leader, this.reply.text, 3); this.reply = null; }
    for (const x of this.fx) x.t -= dt;
    this.fx = this.fx.filter((x) => x.t > 0);
    if (this.won) { this.won -= dt; if (this.won <= 0) this.endExpedition('boss'); return; }
    this.monsters(dt);
    const fighting = F.mons.some((m) => m.alive && m.aggro);
    this.potions(dt, fighting);
    if (fighting && !this.wasFighting) this.fight = { heal: 0, tank: 0, dmg: {}, taunt: false, back: 0, t: this.t };
    if (fighting && !this.plan?.flee) {
      this.plan = null; this.act = null;
      this.combat(dt);
      this.wasFighting = true;
      this.fleeCheck(dt);
    } else {
      if (this.wasFighting && !fighting) {
        this.wasFighting = false; this.needDecide = true; this.afterFight();
        if (this.plan?.flee) this.plan = null; // 방을 빠져나왔으면 다시 생각한다(쉴지 나갈지)
      }
      this.travel(dt);
    }
    if (this.state !== 'delve') return; // 물러나기·두루마리로 이번 걸음에 원정이 끝났으면
    this.traps();
    if (!this.alive.length) { this.addNews('💀 공략대가 모두 쓰러졌다. 차원이 그들을 밖으로 밀어냈다(주운 금화와 물건을 잃음).', 'bad'); this.endExpedition('wipe'); }
  }

  // ---------- 시야·안개 ----------
  updateVision(first) {
    const F = this.F;
    F.vis.fill(0);
    const T = F.tiles;
    for (const m of this.party) {
      if (m.down) continue;
      const r = CLS[m.cls].vision + (this.p.torch ?? 0);
      const mx = Math.floor(m.x), my = Math.floor(m.y);
      const rm = F.room[idx(mx, my)];
      if (rm >= 0) {
        const R = F.rooms[rm];
        for (let y = R.y - 1; y <= R.y + R.h; y++) for (let x = R.x - 1; x <= R.x + R.w; x++) F.vis[idx(x, y)] = 1;
      }
      for (let y = my - r; y <= my + r; y++) for (let x = mx - r; x <= mx + r; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        if ((x - mx) ** 2 + (y - my) ** 2 > (r + 0.5) ** 2) continue;
        if (this.los(T, mx, my, x, y)) F.vis[idx(x, y)] = 1;
      }
    }
    let fresh = false;
    for (let i = 0; i < W * H; i++) if (F.vis[i] && !F.known[i]) F.known[i] = 1;
    for (const ft of F.feats) {
      if (ft.seen || ft.type === 'trap' || !F.vis[idx(ft.x, ft.y)]) continue;
      ft.seen = true;
      if (first) continue;
      if (['chest', 'shrine', 'rest', 'stairs', 'altar'].includes(ft.type) && !ft.used) {
        fresh = true;
        const nm = { chest: '📦 상자', shrine: '⛩ 성소', rest: '🛏 쉼터', stairs: '🔽 내려가는 계단', altar: '🕳 가장 깊은 방' }[ft.type];
        this.addNews(`${jo(nm, '을', '를')} 찾았다.`, '', { f: this.fi, x: ft.x, y: ft.y });
      }
      const pr = this.alive.find((m) => m.cls === 'priest');
      if (ft.type === 'shrine' && ft.cursed && pr && !ft.curseKnown) {
        ft.curseKnown = true;
        this.say(pr, '✚ 저 성소엔 저주가 서려 있어요', 2.6);
        this.addNews(`✚ 성직자 ${jo(pr.name, '이', '가')} 저주 서린 성소를 알아봤다(들르지 않는다).`, 'good', { f: this.fi, x: ft.x, y: ft.y });
      }
    }
    for (const m of F.mons) {
      if (!m.alive) continue;
      const v = !!F.vis[idx(Math.floor(m.x), Math.floor(m.y))];
      m.vis = v;
      if (v) { m.lx = m.x; m.ly = m.y; }
      if (v && !m.spotted) {
        m.spotted = true;
        if (m.d.guard) {
          fresh = true;
          const gf = F.feats.find((f) => f.type === 'stairs' || f.type === 'altar');
          if (gf) gf.seen = true; // 지키는 마물이 있는 방 = 계단(보스) 방
          this.addNews(`${m.d.icon} ${jo(m.d.name, '이', '가')} ${m.d.mid ? '계단을 지키고 있다' : '가장 깊은 방에 있다'}!`, 'warn', { f: this.fi, x: m.x, y: m.y });
          this.logEvent('spotGuard', { kind: m.kind, f: this.fi });
        }
      }
    }
    if (fresh && !first) this.needDecide = true;
  }

  los(T, x0, y0, x1, y1) {
    let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, x = x0, y = y0;
    for (;;) {
      if (x === x1 && y === y1) return true;
      if (!(x === x0 && y === y0) && !T[idx(x, y)]) return false;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }

  // ---------- 함정 ----------
  traps() {
    const F = this.F;
    for (const ft of F.feats) {
      if (ft.type !== 'trap' || ft.used) continue;
      for (const m of this.alive) {
        const d = Math.hypot(m.x - (ft.x + 0.5), m.y - (ft.y + 0.5));
        if (!ft.found && d < 4 && F.vis[idx(ft.x, ft.y)]) {
          ft.rolled ||= {};
          if (!ft.rolled[m.id]) {
            ft.rolled[m.id] = true;
            const chance = CLS[m.cls].spot ?? 0.12;
            if (this.rng() < chance) {
              ft.found = true; ft.seen = true; ft.used = true;
              this.stats.traps.found++;
              this.say(m, `${CLS[m.cls].icon} 함정이다! 해제할게`, 2);
              this.addNews(`⚠ ${CLS[m.cls].icon} ${CLS[m.cls].name} ${jo(m.name, "이", "가")} 함정을 먼저 찾아 해제했다${m.cls === 'archer' ? '(궁수는 함정을 잘 찾는다)' : ''}.`, 'good', { f: this.fi, x: ft.x, y: ft.y });
              this.logEvent('trapFound', { by: m.cls });
              this.act = { type: 'disarm', t: 0, dur: 1.0 };
              break;
            }
          }
        }
        if (!ft.used && d < 0.6) {
          ft.used = true; ft.seen = true; ft.hit = true;
          this.stats.traps.hit++;
          this.hurt(m, 18, null);
          this.fx.push({ type: 'text', x: ft.x + 0.5, y: ft.y + 0.2, text: '💥 함정', color: '#ff7b5a', t: 1.2, dur: 1.2 });
          this.addNews(`💥 ${jo(m.name, '이', '가')} 함정을 밟았다(−18).`, 'bad', { f: this.fi, x: ft.x, y: ft.y });
          this.logEvent('trapHit', { by: m.cls });
          break;
        }
      }
    }
  }

  // ---------- 마물 ----------
  monsters(dt) {
    const F = this.F;
    const al = this.alive;
    for (const m of F.mons) {
      if (!m.alive) continue;
      m.cd -= dt;
      if (m.d.guard) {
        // 지키는 마물: 방 안에서 가까이(3.5칸) 오면 붙는다. 방을 나가면 놓아준다
        const inRoom = al.some((p) => F.room[idx(Math.floor(p.x), Math.floor(p.y))] === m.room);
        const near = inRoom && al.some((p) => Math.hypot(p.x - m.x, p.y - m.y) <= (this.p.guardR ?? 3.5));
        if (near && !m.aggro) {
          m.aggro = true;
          this.addNews(`⚔ ${m.d.icon} ${jo(m.d.name, '과', '와')} 싸움이 붙었다!`, 'warn', { f: this.fi, x: m.x, y: m.y });
          this.logEvent('guardFight', { kind: m.kind, f: this.fi, hp: Math.round(this.hpFrac() * 100) });
          // 같은 방의 졸개도 함께
          for (const o of F.mons) if (o.alive && o.room === m.room) o.aggro = true;
        }
        if (!inRoom && m.aggro) {
          m.aggro = false;
          for (const o of F.mons) if (o.alive && o.room === m.room && o !== m) o.aggro = false;
        }
        if (!m.aggro) {
          m.hp = Math.min(m.max, m.hp + m.max * 0.05 * dt);
          if (Math.hypot(m.x - m.hx, m.y - m.hy) > 0.3) this.walk(m, Math.floor(m.hx), Math.floor(m.hy), m.d.speed, dt);
          continue;
        }
      } else if (!m.aggro) {
        if (m.vis && al.some((p) => Math.hypot(p.x - m.x, p.y - m.y) <= m.d.aggro)) {
          m.aggro = true;
          // 같은 방 무리도 깨어난다
          if (m.room >= 0) for (const o of F.mons) if (o.alive && o.room === m.room && !o.d.guard) o.aggro = true;
        } else continue;
      }
      if (m.d.regen) m.hp = Math.min(m.max, m.hp + m.d.regen * dt);
      // 과녁: 가까운 기사가 있으면 기사(도발), 아니면 가장 가까운 대원
      let tgt = null, bd = Infinity;
      for (const p of al) {
        let d = Math.hypot(p.x - m.x, p.y - m.y);
        if (CLS[p.cls].taunt && d < 3.5) { d -= 3; p.tauntHit = true; }
        if (d < bd) { bd = d; tgt = p; }
      }
      if (!tgt) continue;
      const d = Math.hypot(tgt.x - m.x, tgt.y - m.y);
      if (d > m.d.range) { this.chase(m, tgt, m.d.speed, dt); continue; }
      if (m.cd <= 0) {
        m.cd = m.d.cd;
        const dmg = m.d.atk * (1 - CLS[tgt.cls].armor) * this.exp.buff.def;
        if (this.fight && CLS[tgt.cls].taunt) {
          this.fight.tank += dmg;
          if (!this.fight.taunt && tgt.tauntHit) { this.fight.taunt = true; this.say(tgt, '🛡 이쪽이다!', 1.8); }
        }
        this.hurt(tgt, dmg, m);
        if (m.d.range > 2) this.fx.push({ type: 'shot', x0: m.x, y0: m.y, x1: tgt.x, y1: tgt.y, color: '#ff9a6a', t: 0.25, dur: 0.25 });
      }
    }
  }

  hurt(p, dmg, by) {
    if (p.down) return;
    p.hp -= dmg;
    this.fx.push({ type: 'text', x: p.x, y: p.y - 0.6, text: `-${Math.round(dmg)}`, color: '#ff6a5a', t: 0.8, dur: 0.8 });
    if (p.hp <= 0) {
      p.hp = 0; p.down = true; p.path = null;
      const L = this.party.find((m) => m.id === this.exp.leaderId);
      this.addNews(`💤 ${jo(p.name, '이', '가')} 쓰러졌다${this.alive.length ? '(동료들이 업고 다닌다)' : ''}.`, 'bad', { f: this.fi, x: p.x, y: p.y });
      this.logEvent('down', { name: p.name, by: by?.kind || 'trap' });
      if (p === L && this.alive.length) this.addNews(`👑 대장이 쓰러져 이제 ${this.leader.name}(${TRAIT[this.leader.trait].name})의 판단으로 간다.`, 'warn');
      this.needDecide = true;
    }
  }

  // ---------- 싸움 ----------
  combat(dt) {
    const F = this.F;
    const foes = F.mons.filter((m) => m.alive && m.aggro);
    for (const p of this.alive) {
      const c = CLS[p.cls];
      if (c.heal && p.cd <= 0) {
        const low = this.alive.filter((o) => o.hp / o.maxHp < 0.7 && Math.hypot(o.x - p.x, o.y - p.y) < 5).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (low) {
          p.cd = c.cd;
          const got = Math.min(low.maxHp - low.hp, c.heal);
          low.hp += got;
          this.fight.heal += got;
          this.fx.push({ type: 'text', x: low.x, y: low.y - 0.6, text: `+${c.heal}`, color: '#8affa0', t: 0.8, dur: 0.8 });
          this.fx.push({ type: 'shot', x0: p.x, y0: p.y, x1: low.x, y1: low.y, color: '#b8ffb0', t: 0.3, dur: 0.3 });
          continue;
        }
      }
      let tgt = null, bd = Infinity;
      for (const m of foes) { const d = Math.hypot(m.x - p.x, m.y - p.y); if (d < bd) { bd = d; tgt = m; } }
      if (!tgt) continue;
      // 체력이 30% 아래면(기사 빼고) 마물에게서 떨어져 기사 뒤로 빠진다. 45%가 넘거나 마물이 멀어지면 다시 싸운다
      const f = p.hp / p.maxHp;
      if (!c.taunt && (f < 0.3 || (p.backing && f < 0.45))) {
        if (bd < 3.5) {
          if (!p.backing) { p.backing = true; this.say(p, '뒤로 빠질게!', 1.8); this.fight.back++; }
          this.backOff(p, foes, dt);
          continue;
        }
        // 떨어진 채로: 닿으면 쏘고(궁수·성직자), 아니면 기다린다
        if (p.backing && bd > c.range) continue;
      } else p.backing = false;
      if (bd > c.range) { this.chase(p, tgt, c.speed, dt); continue; }
      if (p.cd <= 0) {
        p.cd = c.cd;
        const dmg = (c.atk + p.gear.atk) * this.exp.buff.atk * (1 - tgt.d.armor);
        tgt.hp -= dmg;
        if (this.fight) this.fight.dmg[p.id] = (this.fight.dmg[p.id] || 0) + dmg;
        this.fx.push({ type: 'text', x: tgt.x, y: tgt.y - 0.6, text: `-${Math.round(dmg)}`, color: '#ffe08a', t: 0.7, dur: 0.7 });
        if (c.range > 2) this.fx.push({ type: 'shot', x0: p.x, y0: p.y, x1: tgt.x, y1: tgt.y, color: p.cls === 'priest' ? '#fff3b0' : '#d8f0ff', t: 0.25, dur: 0.25 });
        if (tgt.hp <= 0) this.kill(tgt, p);
      }
    }
  }

  // 마물과 멀고 기사와 가까운 칸으로 물러선다
  backOff(p, foes, dt) {
    const F = this.F;
    const kn = this.alive.find((o) => CLS[o.cls].taunt && o !== p);
    const px = Math.floor(p.x), py = Math.floor(p.y);
    let best = null, bs = -Infinity;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const x = px + dx, y = py + dy;
      if (x < 0 || y < 0 || x >= W || y >= H || !F.tiles[idx(x, y)]) continue;
      const near = Math.min(...foes.map((m) => Math.hypot(m.x - x - 0.5, m.y - y - 0.5)));
      let sc = Math.min(near, 5) * 2 - Math.hypot(dx, dy) * 0.3;
      if (kn) sc -= Math.abs(Math.hypot(kn.x - x - 0.5, kn.y - y - 0.5) - 2) * 0.8;
      if (!this.los(F.tiles, px, py, x, y)) sc -= 5;
      if (sc > bs) { bs = sc; best = [x, y]; }
    }
    if (best) this.walk(p, best[0], best[1], CLS[p.cls].speed, dt);
  }

  kill(m, by) {
    m.alive = false; m.aggro = false; m.hp = 0;
    this.exp.kills++; this.stats.kills++;
    by.kills++;
    this.exp.gold += m.d.gold;
    if (m.d.mid) {
      this.stats.midKills++;
      this.addNews(`🏆 ${jo(m.d.name, '을', '를')} 쓰러뜨렸다! 계단이 열렸다(💰${m.d.gold}).`, 'good', { f: this.fi, x: m.x, y: m.y });
      this.logEvent('midKill', { f: this.fi, hp: Math.round(this.hpFrac() * 100) });
    }
    if (m.d.boss) {
      this.addNews(`👑 ${jo(m.d.name, '을', '를')} 쓰러뜨렸다! 던전이 무너진다…`, 'good', { f: this.fi, x: m.x, y: m.y });
      this.logEvent('bossKill', { hp: Math.round(this.hpFrac() * 100) });
      this.won = 2.5;
      this.ui.shake = 1;
    }
  }

  afterFight() {
    // 싸움 한 줄 정리: 직업마다 한 일
    const fg = this.fight;
    if (fg && this.t - fg.t > 3) {
      const bits = [];
      const kn = this.party.find((m) => CLS[m.cls].taunt);
      const pr = this.party.find((m) => CLS[m.cls].heal);
      if (kn && fg.tank > 0) bits.push(`🛡 ${kn.name} 막음 ${Math.round(fg.tank)}`);
      if (pr && fg.heal > 0) bits.push(`✚ ${pr.name} 치유 ${Math.round(fg.heal)}`);
      const top = this.party.filter((m) => fg.dmg[m.id]).sort((a, b) => fg.dmg[b.id] - fg.dmg[a.id])[0];
      if (top) bits.push(`${CLS[top.cls].icon} ${top.name} 피해 ${Math.round(fg.dmg[top.id])}(가장 많이)`);
      if (fg.back) bits.push(`↩ 뒤로 빠짐 ${fg.back}`);
      if (bits.length) this.addNews(`⚔ 싸움 끝: ${bits.join(' · ')}`, 'info');
      this.logEvent('fightSum', { sec: Math.round(this.t - fg.t), tank: Math.round(fg.tank), heal: Math.round(fg.heal), back: fg.back });
    }
    this.fight = null;
    for (const p of this.party) { p.tauntHit = false; p.backing = false; }
    // 싸움이 끝나면 쓰러진 대원을 물약으로 일으킨다
    for (const p of this.party) {
      if (!p.down || this.exp.potion <= 0) continue;
      this.exp.potion--;
      p.down = false; p.hp = 40;
      this.say(p, '고마워…', 2);
      this.addNews(`🧪 ${jo(p.name, '을', '를')} 물약으로 일으켜 세웠다.`, '');
    }
  }

  potions(dt) {
    this.potCd -= dt;
    if (this.potCd > 0 || this.exp.potion <= 0) return;
    const p = this.alive.filter((o) => o.hp / o.maxHp < 0.35).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (!p) return;
    this.exp.potion--;
    this.potCd = 1.5;
    p.hp = Math.min(p.maxHp, p.hp + 50);
    this.fx.push({ type: 'text', x: p.x, y: p.y - 0.8, text: '🧪+50', color: '#8affa0', t: 1, dur: 1 });
  }

  // 보스 싸움 중 물러날지: 성격마다 문턱이 다르다
  fleeCheck(dt) {
    this.fleeT = (this.fleeT || 0) - dt;
    if (this.fleeT > 0 || this.plan?.flee) return;
    this.fleeT = 1;
    const guard = this.F.mons.find((m) => m.alive && m.aggro && m.d.guard);
    if (!guard) return;
    const L = this.leader;
    const th = { coward: 0.45, calm: 0.3, pious: 0.3, greedy: 0.3, reckless: 0.12 }[L.trait];
    const hp = this.hpFrac();
    if (hp >= th || this.exp.potion > 0) return;
    const parts = [[`체력 ${Math.round(hp * 100)}%`, 40], [`${TRAIT[L.trait].name}: 물러날 문턱 ${Math.round(th * 100)}%`, 10], [`${guard.d.name} 체력 ${Math.round((guard.hp / guard.max) * 100)}%`, 0]];
    this.think = { t: this.t, leader: L, cands: [{ kind: 'retreat', label: this.exp.scroll ? '📜 귀환 두루마리로 빠지기' : '🏃 방 밖으로 물러나기', score: 50, parts }], chosen: 0, flee: true };
    this.say(L, '물러난다! 방 밖으로!', 2.5);
    this.addNews(`🏃 ${L.name}: "물러난다!" (${guard.d.name} 앞, 체력 ${Math.round(hp * 100)}%)`, 'warn');
    this.logEvent('flee', { kind: guard.kind, hp: Math.round(hp * 100) });
    if (this.exp.scroll > 0) { this.useScroll(); return; }
    this.startRetreat(true);
  }

  hpFrac() {
    let a = 0, b = 0;
    for (const p of this.party) { a += p.hp; b += p.maxHp; }
    return b ? a / b : 0;
  }

  // ---------- 움직임 ----------
  walk(e, tx, ty, speed, dt) {
    const F = this.F;
    const s = idx(Math.floor(e.x), Math.floor(e.y));
    const t = idx(tx, ty);
    e.rp = (e.rp || 0) - dt;
    if (!e.path || e.rp <= 0 || e.pt !== t) { e.path = pathTo(F.tiles, s, t) || []; e.pt = t; e.rp = 0.35; }
    return this.follow(e, speed, dt);
  }

  chase(e, tgt, speed, dt) { return this.walk(e, Math.floor(tgt.x), Math.floor(tgt.y), speed, dt); }

  // e.path(칸 번호)를 따라 걷는다. 남은 칸 수
  follow(e, speed, dt) {
    let step = speed * dt;
    while (step > 0 && e.path && e.path.length) {
      const j = e.path[0];
      const cx = (j % W) + 0.5, cy = ((j / W) | 0) + 0.5;
      const d = Math.hypot(cx - e.x, cy - e.y);
      if (d <= step) { e.x = cx; e.y = cy; step -= d; e.path.shift(); } else { e.x += ((cx - e.x) / d) * step; e.y += ((cy - e.y) / d) * step; step = 0; }
    }
    return e.path ? e.path.length : 0;
  }

  travel(dt) {
    const L = this.leader;
    if (!L) return;
    if (this.act) {
      this.act.t += dt;
      if (this.act.t >= this.act.dur) { const a = this.act; this.act = null; this.finishAct(a); }
      this.followers(dt);
      return;
    }
    if ((this.needDecide && this.plan?.kind !== 'retreat') || !this.plan) { this.needDecide = false; this.decide(); if (this.act) return; }
    const P = this.plan;
    if (!P) return;
    const tile = this.F.known[idx(Math.floor(L.x), Math.floor(L.y))];
    const carry = this.party.filter((m) => m.down).length;
    const base = Math.min(...this.alive.map((m) => CLS[m.cls].speed));
    const sp = base * (tile === 2 ? (this.p.knownSpeed ?? 1.8) : 1) * Math.max(0.5, 1 - 0.15 * carry);
    L.path = P.path;
    const before = idx(Math.floor(L.x), Math.floor(L.y));
    const left = this.follow(L, sp, dt);
    const now = idx(Math.floor(L.x), Math.floor(L.y));
    if (now !== before) { this.trail.push(now); if (this.trail.length > 60) this.trail.shift(); }
    this.followers(dt, sp);
    if (!left) this.arrive(P);
  }

  followers(dt, sp = 3) {
    const L = this.leader;
    const others = this.party.filter((m) => m !== L);
    others.forEach((m, k) => {
      const back = Math.min(this.trail.length - 1, k + 1);
      const j = this.trail[this.trail.length - 1 - back];
      if (j == null) return;
      const tx = j % W, ty = (j / W) | 0;
      if (Math.hypot(tx + 0.5 - m.x, ty + 0.5 - m.y) < 0.2) return;
      this.walk(m, tx, ty, sp * 1.15, dt);
    });
  }

  // ---------- 대장의 판단 ----------
  decide() {
    const F = this.F;
    const L = this.leader;
    const e = this.exp;
    const T = F.tiles;
    const li = idx(Math.floor(L.x), Math.floor(L.y));
    // 본 보스(지키는 마물) 둘레 4.5칸은 싸우러 갈 때만 지난다
    const guard = F.mons.find((m) => m.d.guard && m.room === F.goalRoom);
    const nearG = this.nearGuard(F);
    const dist = bfs(T, li, (j) => F.known[j] > 0 && !nearG(j));
    const distAll = bfs(T, li, (j) => F.known[j] > 0);
    const al = this.alive;
    const has = (c) => al.some((m) => m.cls === c);
    const hp = this.hpFrac();
    const down = this.party.filter((m) => m.down).length;
    const pol = e.policy;
    const tr = L.trait;
    const others = al.filter((m) => m !== L);
    const E = F.entry;
    const dE = (x, y) => Math.hypot(x - E.x, y - E.y);
    const myE = dE(L.x, L.y);
    const goalFeat = F.feats.find((f) => f.type === 'stairs' || f.type === 'altar');
    const goalSeen = goalFeat.seen;
    const partyPow = al.reduce((a, m) => a + m.hp * (CLS[m.cls].atk + m.gear.atk), 0) || 1;
    const cands = [];
    const add = (c) => { c.score = c.parts.reduce((a, [, v]) => a + v, 0); cands.push(c); };
    const distPart = (d) => ['거리 ' + d + '칸', -Math.round(d * 0.5)];
    // 본 마물의 위험(그 방에 살아 있는, 본 적 있는 마물)
    const danger = (room, x, y) => {
      const ms = F.mons.filter((m) => m.alive && m.spotted && !m.d.guard && (room >= 0 ? m.room === room : Math.hypot(m.lx - x, m.ly - y) < 4));
      if (!ms.length) return null;
      let v = (ms.reduce((a, m) => a + m.hp * m.d.atk, 0) / partyPow) * 40;
      let note = '';
      if (tr === 'reckless') { v *= 0.5; note = ' · 무모함'; } else if (tr === 'coward') { v *= 1.5; note = ' · 겁쟁이'; }
      if (pol === 'careful') v *= 1.3;
      if (has('knight')) { v *= 0.8; note += ' · 기사가 막아 줌'; }
      return [`마물 ${ms.length}${note}`, -Math.round(Math.min(60, v))];
    };
    const opinion = (kind) => {
      const fav = { chest: 'greedy', retreat: 'coward', shrine: 'pious', fight: 'reckless', stairs: 'reckless', boss: 'reckless' }[kind];
      const n = others.filter((m) => m.trait === fav).length;
      const nag = this.nag?.[kind] || 0;
      return n ? [`대원 의견(${TRAIT[fav].name} ${n}${nag ? ' · 거듭 청함' : ''})`, 8 * n + nag] : null;
    };
    const P = (arr) => arr.filter(Boolean);

    // 1) 안 밝힌 길: 아는 칸 중 모르는 칸과 닿은 칸들의 덩어리
    const front = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      if (!T[i] || !F.known[i] || dist[i] < 0) continue;
      const x = i % W, y = (i / W) | 0;
      for (const j of [x + 1 < W ? i + 1 : -1, x > 0 ? i - 1 : -1, i + W, i - W]) {
        if (j < 0 || j >= W * H || !T[j] || F.known[j]) continue;
        if (this.pocket(F, j, dist) >= 4) { front[i] = 1; break; }
      }
    }
    const seenF = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      if (!front[i] || seenF[i]) continue;
      const q = [i]; seenF[i] = 1; let best = i;
      for (let h = 0; h < q.length; h++) {
        const a = q[h]; const ax = a % W, ay = (a / W) | 0;
        if (dist[a] < dist[best]) best = a;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const b = idx(ax + dx, ay + dy);
          if (ax + dx < 0 || ax + dx >= W || ay + dy < 0 || ay + dy >= H || seenF[b] || !front[b]) continue;
          seenF[b] = 1; q.push(b);
        }
      }
      const tx = best % W, ty = (best / W) | 0;
      const rm = F.room[best];
      const dn = dirName(tx + 0.5 - L.x, ty + 0.5 - L.y);
      const g = goalSeen ? 0 : clamp((dE(tx, ty) - myE) * 0.8, -12, 14);
      add({
        kind: 'explore', tx, ty, label: `🌫 ${dn}쪽 안 밝힌 ${rm >= 0 ? '방' : '길'}`, say: `${dn}쪽으로 가 보자`,
        parts: P([
          ['모르는 곳', 30],
          g ? [g > 0 ? '입구에서 멀어짐(계단 짐작)' : '입구 쪽으로 되돌아감', Math.round(g)] : null,
          distPart(dist[best]),
          pol === 'careful' ? ['방침: 신중 탐색', 12] : null,
          pol === 'boss' && !goalSeen ? ['방침: 계단 찾기', 8] : null,
          pol === 'treasure' ? ['방침: 상자가 있을지도', 4] : null,
          !has('archer') && rm < 0 ? ['궁수 없음: 함정 걱정', -4] : null,
          danger(rm, tx, ty),
        ]),
      });
    }
    // 2) 본 구조물
    for (const ft of F.feats) {
      if (!ft.seen || ft.used) continue;
      const goalT = ft.type === 'stairs' || ft.type === 'altar';
      // 계단 칸을 아직 못 봤어도, 지키는 마물을 봤으면 그 자리로(싸우면 방이 다 보인다)
      const at = goalT && guard?.alive && guard.spotted ? { x: Math.floor(guard.hx), y: Math.floor(guard.hy) } : ft;
      const d = (goalT ? distAll : dist)[idx(at.x, at.y)];
      if (d < 0) continue;
      if (ft.type === 'chest') {
        add({
          kind: 'chest', ft, tx: ft.x, ty: ft.y, label: '📦 상자 열기', say: '상자를 열자',
          parts: P([
            ['상자', 25], tr === 'greedy' ? ['욕심쟁이 대장', 15] : null, opinion('chest'),
            pol === 'treasure' ? ['방침: 보물 우선', 18] : pol === 'boss' ? ['방침: 보스 우선', -8] : null,
            this.fi > 0 ? ['깊은 층', 5] : null, distPart(d), danger(ft.room, ft.x, ft.y),
          ]),
        });
      } else if (ft.type === 'shrine') {
        const cursedSeen = ft.cursed && has('priest');
        if (cursedSeen) ft.curseKnown = true;
        add({
          kind: 'shrine', ft, tx: ft.x, ty: ft.y, label: `⛩ ${cursedSeen ? '저주 서린 성소' : '성소'}에 기도`, say: '성소에 들르자',
          parts: P([
            ['성소', 22], tr === 'pious' ? ['신앙심 대장', 15] : null, opinion('shrine'),
            has('priest') ? ['성직자 동행', 6] : null, cursedSeen ? ['성직자: 저주가 서려 있다', -100] : null,
            distPart(d), danger(ft.room, ft.x, ft.y),
          ]),
        });
      } else if (ft.type === 'rest') {
        const need = (1 - hp) * 70 - 12;
        add({
          kind: 'rest', ft, tx: ft.x, ty: ft.y, label: '🛏 쉼터에서 쉬기', say: '여기서 숨을 돌리자',
          parts: P([
            hp > 0.85 ? ['쉴 필요 없음', -30] : [`체력 ${Math.round(hp * 100)}%`, Math.round(need)],
            down ? [`쓰러진 대원 ${down}`, 12 * down] : null,
            tr === 'coward' ? ['겁쟁이 대장', 10] : null,
            has('priest') ? ['성직자가 치료 중', -6] : null, distPart(d),
          ]),
        });
      } else if (ft.type === 'stairs' || ft.type === 'altar') {
        const boss = ft.type === 'altar';
        const gAlive = guard?.alive;
        if (!gAlive && boss) continue;
        let parts;
        if (gAlive) {
          const [margin, note] = this.powerCheck(F, guard);
          const thr = tr === 'coward' ? 0.15 : 0;
          const pv = margin >= 0.45 + thr ? 15 : margin >= 0.15 + thr ? 0 : tr === 'reckless' ? -15 : -45;
          parts = P([
            [boss ? '보스' : '계단(중간 보스)', boss ? 20 : 15],
            pol === 'boss' ? ['방침: 보스 우선', 25] : null,
            tr === 'reckless' ? ['무모함 대장', 18] : null, opinion('fight'),
            [pv > 0 ? `이길 만하다(${note})` : pv === 0 ? `아슬아슬(${note})` : `아직 버겁다(${note})`, pv],
            pol === 'treasure' && F.feats.some((f) => f.type === 'chest' && f.seen && !f.used) ? ['방침: 상자부터', -10] : null,
            pol === 'careful' && cands.some((c) => c.kind === 'explore') ? ['방침: 다 둘러본 뒤', -8] : null,
            distPart(d),
          ]);
          add({ kind: boss ? 'boss' : 'fight', ft, tx: at.x, ty: at.y, label: boss ? `👑 ${jo(guard.d.name, '과', '와')} 싸우기` : `⚔ ${jo(guard.d.name, '과', '와')} 싸우고 계단으로`, say: boss ? '보스다. 간다!' : '저 녀석을 넘어 계단으로!', parts, margin });
        } else {
          parts = P([
            ['계단 내려가기', 30], pol === 'boss' ? ['방침: 보스 우선', 20] : null, tr === 'reckless' ? ['무모함 대장', 10] : null,
            pol === 'careful' && cands.some((c) => c.kind === 'explore') ? ['방침: 다 둘러본 뒤', -8] : null,
            pol === 'treasure' && F.feats.some((f) => f.type === 'chest' && f.seen && !f.used) ? ['방침: 상자부터', -10] : null,
            hp < 0.5 ? [`체력 ${Math.round(hp * 100)}%`, -15] : null,
            distPart(d),
          ]);
          add({ kind: 'stairs', ft, tx: ft.x, ty: ft.y, label: '🔽 계단으로 내려가기', say: '아래층으로!', parts });
        }
      }
    }
    // 3) 물러나기
    const out = F.feats.find((f) => f.type === 'exit' || f.type === 'up');
    const od = dist[idx(out.x, out.y)];
    const nothing = !cands.some((c) => ['explore', 'chest', 'shrine', 'stairs'].includes(c.kind) || (c.kind === 'rest' && c.score > 0)) && !cands.some((c) => (c.kind === 'fight' || c.kind === 'boss') && c.score > 0);
    add({
      kind: 'retreat', tx: out.x, ty: out.y, label: e.scroll > 0 ? '📜 귀환 두루마리로 나가기' : `🚶 걸어서 나가기(${od + (this.fi > 0 ? 40 : 0)}칸)`, say: '돌아가자',
      parts: P([
        ['아직 할 만하다', -25],
        [`체력 ${Math.round(hp * 100)}%`, Math.round((1 - hp) * (e.potion > 0 ? 45 : 80))],
        down ? [`쓰러진 대원 ${down}`, 14 * down] : null,
        e.potion <= 0 && hp < 0.5 ? ['물약 없음', 10] : null,
        tr === 'coward' ? ['겁쟁이 대장', 18] : tr === 'reckless' ? ['무모함 대장', -20] : null,
        opinion('retreat'), pol === 'careful' ? ['방침: 신중 탐색', 6] : null,
        nothing ? ['더 할 게 없다', 40] : null,
        e.scroll > 0 ? null : ['걸어 나갈 길', -Math.round((od + (this.fi > 0 ? 40 : 0)) * 0.1)],
      ]),
    });
    // 하던 일은 조금 더 쳐준다(오락가락하지 않게)
    if (this.lastPick) for (const c of cands) if (c.kind === this.lastPick.kind && c.tx === this.lastPick.tx && c.ty === this.lastPick.ty && c.kind !== 'retreat') { c.parts.push(['하던 대로', 6]); c.score += 6; }
    cands.sort((a, b) => b.score - a.score);
    const ch = cands[0];
    e.decisions++;
    this.stats.decisions++;
    this.stats.kinds[ch.kind] = (this.stats.kinds[ch.kind] || 0) + 1;
    const changed = !this.lastPick || this.lastPick.kind !== ch.kind || this.lastPick.tx !== ch.tx || this.lastPick.ty !== ch.ty;
    this.lastPick = ch;
    this.think = { t: this.t, leader: L, cands: cands.slice(0, 5), chosen: 0, all: cands.length };
    this.logEvent('decide', { f: this.fi, kind: ch.kind, label: ch.label, score: ch.score, n: cands.length, alt: cands[1]?.kind, gap: cands[1] ? Math.round(ch.score - cands[1].score) : null, hp: Math.round(hp * 100) });
    if (changed) {
      const why = [...ch.parts].sort((a, b) => b[1] - a[1])[0];
      this.say(L, `${ch.say}${why && why[1] > 0 && why[0] !== '모르는 곳' ? ` — ${why[0]}` : ''}`, 2.6);
      this.opinions(ch, cands);
    }
    if (ch.kind === 'retreat') {
      if (e.scroll > 0) { this.act = { type: 'scroll', t: 0, dur: 1 }; return; }
      this.startRetreat(false);
      if (changed) this.act = { type: 'think', t: 0, dur: this.p.thinkSec ?? 0.8 };
      return;
    }
    const fightK = ['fight', 'boss', 'stairs'].includes(ch.kind);
    const path = pathTo(T, li, idx(ch.tx, ch.ty), (j) => F.known[j] > 0 && (fightK || !nearG(j)));
    this.plan = { kind: ch.kind, c: ch, path: path || [] };
    if (changed && cands.length > 1) { this.act = { type: 'think', t: 0, dur: this.p.thinkSec ?? 0.8 }; this.stats.think++; }
  }

  nearGuard(F) {
    const gd = F.mons.find((m) => m.d.guard && m.alive && m.spotted);
    if (!gd) return () => false;
    return (j) => Math.hypot((j % W) + 0.5 - gd.hx, ((j / W) | 0) + 0.5 - gd.hy) < 4.5;
  }

  // 막힌 모퉁이가 아닌지: 아직 닿지 못한 칸(모르거나, 알아도 길이 안 이어진 칸)으로 이어진 칸 수(최대 12)
  pocket(F, j, dist) {
    const seen = new Set([j]); const q = [j];
    for (let h = 0; h < q.length && q.length < 12; h++) {
      const a = q[h]; const x = a % W;
      for (const b of [x + 1 < W ? a + 1 : -1, x > 0 ? a - 1 : -1, a + W, a - W]) {
        if (b < 0 || b >= W * H || seen.has(b) || !F.tiles[b] || dist[b] >= 0) continue;
        seen.add(b); q.push(b);
      }
    }
    return q.length;
  }

  // 보스와 붙으면 남을 체력 비율(대충): 공략대 화력·치유·물약 대 보스와 졸개의 체력·화력
  powerCheck(F, guard) {
    const al = this.alive;
    const foes = F.mons.filter((m) => m.alive && m.room === guard.room);
    const dps = al.reduce((a, m) => a + ((CLS[m.cls].atk + m.gear.atk) / CLS[m.cls].cd) * (m.cls === 'priest' ? 0.4 : 1), 0) * this.exp.buff.atk;
    const ehp = foes.reduce((a, m) => a + m.hp / (1 - m.d.armor), 0);
    const T = ehp / Math.max(1, dps);
    const armor = al.some((m) => m.cls === 'knight') ? 0.2 : 0.05;
    const inc = foes.reduce((a, m) => a + m.d.atk / m.d.cd, 0) * (1 - armor) * this.exp.buff.def;
    const heal = al.some((m) => m.cls === 'priest') ? (CLS.priest.heal / CLS.priest.cd) * 0.6 : 0;
    const taken = Math.max(0, (inc - heal) * T * 0.75) - this.exp.potion * 50;
    const have = al.reduce((a, m) => a + m.hp, 0);
    const max = this.party.reduce((a, m) => a + m.maxHp, 0);
    const margin = (have - taken) / max;
    return [margin, `남을 체력 ${Math.max(0, Math.round(margin * 100))}%`];
  }

  opinions(ch, cands) {
    const L = this.leader;
    const best = (k) => cands.find((c) => c.kind === k);
    this.nag ||= {};
    // 고른 것은 청이 풀리고, 고르지 않은 대원의 청은 쌓인다(대장이 결국 들어준다)
    const ask = { greedy: 'chest', pious: 'shrine', reckless: 'fight', coward: 'retreat' };
    for (const k of Object.values(ask)) if (ch.kind === k || (k === 'fight' && ch.kind === 'boss')) this.nag[k] = 0;
    let reply = null;
    for (const m of this.alive) {
      if (m === L || this.t < (m.say || 0)) continue;
      let line = null;
      if (m.trait === 'greedy') line = ch.kind === 'chest' ? '좋아, 보물이다!' : best('chest') ? '상자부터 챙기자니까!' : null;
      else if (m.trait === 'coward') line = ch.kind === 'fight' || ch.kind === 'boss' ? '저걸 정말 싸워…?' : this.hpFrac() < 0.55 && ch.kind !== 'retreat' ? '돌아가는 게 어때…' : null;
      else if (m.trait === 'pious') line = ch.kind === 'shrine' ? '신께 감사를.' : best('shrine') && !best('shrine').ft.curseKnown ? '성소에 들렀다 가요.' : null;
      else if (m.trait === 'reckless') line = ch.kind === 'retreat' ? '벌써 돌아간다고?' : (best('fight') || best('boss')) && ch.kind !== 'fight' && ch.kind !== 'boss' ? '계단으로 바로 가자!' : null;
      if (line && this.rng() < 0.7) {
        this.say(m, line, 2.4); m.say = this.t + 7;
        const want = ask[m.trait];
        const req = want && (best(want) || (want === 'fight' && best('boss')));
        if (req && req !== ch && !reply) {
          this.nag[want] = Math.min(16, (this.nag[want] || 0) + 4);
          reply = this.replyTo(m, req, ch);
        }
      }
    }
    // 대장이 청을 받지 않을 때는 왜인지 대답한다
    if (reply) this.reply = { t: this.t + 1.4, text: reply };
  }

  // "성소는 나중에 — 안 밝힌 곳이 먼저(신중 탐색)" 같은 대답
  replyTo(m, req, ch) {
    const noun = { shrine: '성소는', chest: '상자는', fight: '계단은', boss: '보스는', retreat: '돌아가는 건' }[req.kind] || '그건';
    const neg = [...req.parts].sort((a, b) => a[1] - b[1])[0];
    const pos = [...ch.parts].sort((a, b) => b[1] - a[1]).find((p) => p[0] !== '모르는 곳') || ch.parts[0];
    const why = neg && neg[1] <= -10 ? neg[0] : `${jo(ch.label.replace(/^\S+\s/, ''), '이', '가')} 먼저(${pos[0]})`;
    return `${m.name}, ${noun} 나중에 — ${why}`;
  }

  say(m, text, sec = 2.4) { m.bub = { text, t: sec, dur: sec }; }

  startRetreat(flee) {
    const F = this.F;
    const L = this.leader;
    const out = F.feats.find((f) => f.type === 'exit' || f.type === 'up');
    const nearG = this.nearGuard(F);
    const path = pathTo(F.tiles, idx(Math.floor(L.x), Math.floor(L.y)), idx(out.x, out.y), (j) => F.known[j] > 0 && !nearG(j)) ||
      pathTo(F.tiles, idx(Math.floor(L.x), Math.floor(L.y)), idx(out.x, out.y), (j) => F.known[j] > 0) || pathTo(F.tiles, idx(Math.floor(L.x), Math.floor(L.y)), idx(out.x, out.y));
    this.plan = { kind: 'retreat', path: path || [], flee };
    this.lastPick = { kind: 'retreat' };
  }

  useScroll() {
    this.exp.scroll--;
    this.addNews('📜 귀환 두루마리를 찢었다. 빛에 싸여 길드로 돌아왔다.', 'info');
    this.logEvent('scroll', { f: this.fi, hp: Math.round(this.hpFrac() * 100) });
    this.endExpedition('scroll');
  }

  arrive(P) {
    const F = this.F;
    this.plan = null;
    if (P.kind === 'explore') { this.needDecide = true; return; }
    if (P.kind === 'retreat') {
      if (this.fi > 0) {
        this.changeFloor(this.fi - 1, this.floors[this.fi - 1].feats.find((f) => f.type === 'stairs'));
        this.addNews(`🔼 ${this.fi + 1}층으로 올라왔다.`, 'info');
        this.startRetreat(P.flee);
        return;
      }
      this.addNews('🚶 입구로 걸어 나왔다.', 'info');
      this.endExpedition('retreat');
      return;
    }
    const ft = P.c?.ft;
    if (P.kind === 'chest') { this.act = { type: 'open', t: 0, dur: 1.2, ft }; return; }
    if (P.kind === 'shrine') { this.act = { type: 'pray', t: 0, dur: 1.2, ft }; return; }
    if (P.kind === 'rest') { this.act = { type: 'rest', t: 0, dur: this.p.restSec ?? 4, ft }; this.say(this.leader, '잠깐 쉬어 가자', 2); return; }
    if (P.kind === 'stairs' || P.kind === 'fight') {
      const guard = F.mons.find((m) => m.d.guard && m.alive && m.room === F.goalRoom);
      if (guard) { this.needDecide = true; return; }
      this.changeFloor(this.fi + 1, null);
      return;
    }
    this.needDecide = true;
  }

  changeFloor(f, at) {
    for (const m of this.F.mons) m.aggro = false;
    this.fi = f;
    this.exp.floorMax = Math.max(this.exp.floorMax, f + 1);
    const F = this.F;
    const p = at || F.entry;
    this.placeParty(p);
    this.plan = null; this.lastPick = null;
    this.updateVision(true);
    this.needDecide = true;
    if (!at) {
      this.addNews(`🔽 ${f + 1}층으로 내려왔다.`, 'info');
      this.logEvent('floor', { f, hp: Math.round(this.hpFrac() * 100) });
    }
    this.ui.snapCam = true;
  }

  finishAct(a) {
    const L = this.leader;
    const e = this.exp;
    if (a.type === 'think') return;
    if (a.type === 'scroll') { this.useScroll(); return; }
    if (a.type === 'disarm') { this.needDecide = !this.plan; return; }
    const ft = a.ft;
    if (!ft || ft.used) { this.needDecide = true; return; }
    ft.used = true;
    if (a.type === 'open') {
      e.chests++; this.stats.chests++;
      if (ft.mimic) {
        const m = this.makeMon({ kind: 'mimic', x: ft.x + 0.5, y: ft.y + 0.5, room: ft.room }, this.fi, `x${this.t}`);
        m.aggro = true; m.spotted = true;
        this.F.mons.push(m);
        this.addNews('👅 상자가 미믹이었다!', 'bad', { f: this.fi, x: ft.x, y: ft.y });
        this.logEvent('mimic', {});
        return;
      }
      // 욕심쟁이 대원이 있으면 그가 연다(찾은 모험가 몫)
      const opener = this.alive.find((m) => m.trait === 'greedy') || L;
      const rich = ft.rich + this.fi * 0.6;
      const gold = Math.round(6 + rich * 12 + this.rng() * 8);
      e.gold += gold;
      const got = [`💰${gold}`];
      const r = this.rng();
      if (r < 0.3) { e.potion++; got.push('🧪 물약'); } else if (r < 0.42) { e.scroll++; got.push('📜 귀환 두루마리'); }
      if (this.rng() < 0.25 + rich * 0.2) {
        if (this.rng() < 0.5) { opener.gear.atk += 2; got.push(`🗡 ${opener.name} 무기 +2`); } else { opener.gear.hp += 15; opener.maxHp += 15; opener.hp += 15; got.push(`🥋 ${opener.name} 갑옷 +15`); }
      }
      this.say(opener, opener.trait === 'greedy' ? '내 거야!' : '좋은 게 나왔다', 2);
      this.addNews(`📦 ${jo(opener.name, '이', '가')} 상자를 열었다: ${got.join(' · ')}`, 'good', { f: this.fi, x: ft.x, y: ft.y });
      this.logEvent('chest', { got: got.join(' ') });
    } else if (a.type === 'pray') {
      this.stats.shrines++;
      if (ft.cursed) {
        e.buff.atk *= 0.75; e.buff.curse = true; e.gold += 40;
        this.addNews('☠ 저주 서린 성소였다! 공격 −25%(이번 원정) · 대신 💰40', 'bad', { f: this.fi, x: ft.x, y: ft.y });
        this.logEvent('shrine', { kind: 'curse' });
      } else {
        const k = ft.kind;
        if (k === 'might') e.buff.atk *= 1.3;
        if (k === 'ward') e.buff.def *= 0.75;
        if (k === 'mend') for (const p of this.party) { p.down = false; p.hp = p.maxHp; }
        this.addNews(`⛩ ${SHRINE[k].name}: ${SHRINE[k].desc}(이번 원정)`, 'good', { f: this.fi, x: ft.x, y: ft.y });
        this.logEvent('shrine', { kind: k });
      }
    } else if (a.type === 'rest') {
      this.stats.rests++;
      for (const p of this.party) { if (p.down) { p.down = false; p.hp = 0; } p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.6); }
      this.addNews('🛏 쉼터에서 쉬었다: 모두 체력 +60%, 쓰러진 대원도 일어남.', 'good');
      this.logEvent('rest', {});
    }
    this.needDecide = true;
  }

  // ---------- 길드 ----------
  buy(k, n) {
    const c = PRICE[k] * n;
    if (n > 0 && this.gold < c) return false;
    if (n < 0 && this.stock[k] <= 0) return false;
    this.gold -= c; this.stock[k] += n;
    return true;
  }

  dispose() { this.dead = true; this.ui.dispose(); }
}
