import * as THREE from 'three';
import { mat } from '../v18/models18.js';
import { josa } from '../v21/content21.js';
import { SOLDIER, TRAITS, TRAIT_KEYS, Z } from './content24.js';
import { level } from '../v21/rise22.js';

// P24 병력: 깃발(영주관 깃발 + 땅 위 깃발), 병사, 무리 대장, 명령(정찰·근원지 공격), 쓰러짐·구조.
// 깃발은 한 가지. 명령이 없으면 깃발 8m 안에 무엇이 있느냐로 할 일이 정해진다(적 → 싸움, 굴 → 공격, 쓰러진 병사 → 영주관으로).
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Army {
  constructor(g) {
    this.g = g;
    this.flags = [];
    this.downed = [];
    this.target = 0; // 정한 전체 병력 수
    this.opened = false;
    this.fid = 0;
    this.stat = { converted: 0, released: 0, flagsMade: 0, flagsRemoved: 0, flagsMoved: 0, recounts: 0, totalSets: 0, orders: { scout: 0, den: 0 }, retreats: 0, downs: 0, rescued: 0, deaths: 0, densDown: 0, fights: 0, dialMoves: 0 };
    const lvl = (id) => level(id);
    this.S = {
      hp: Math.round(SOLDIER.hp * (1 + 0.25 * lvl('soldierHp'))),
      atk: SOLDIER.atk * (1 + 0.25 * lvl('soldierAtk')),
      armor: Math.max(1, Z.armorSec - 2 * lvl('armorFast')),
    };
    this.v = new THREE.Vector3();
    this.labels = new Map();
    this.markers = new Map();
  }

  // ---------- 병사 목록 ----------
  get manorFlag() { return this.flags.find((f) => f.manor); }
  soldiers() { return this.g.people.list.filter((c) => c.job === 'soldier'); }
  // 깃발에 딸린 병사(쓰러진 병사 포함 안 함)
  members(f) { return this.g.people.list.filter((c) => (c.job === 'soldier' || c.armorT > 0 && c.toSoldier) && c.flag === f); }
  // 지금 병력(갑옷 입는 중·쓰러짐 포함)
  total() { return this.g.people.list.filter((c) => c.job === 'soldier' || (c.armorT > 0 && c.toSoldier)).length + this.downed.length; }
  outCount() { return this.flags.filter((f) => !f.manor).reduce((a, f) => a + this.members(f).length, 0) + this.downed.filter((d) => d.c.flag && !d.c.flag.manor).length; }
  citizens() { return this.g.people.list.length + this.downed.length; }
  maxTotal() { return Math.max(0, this.citizens() - 1); }
  poolCount() { return this.manorFlag ? this.members(this.manorFlag).filter((c) => !c.carrying).length : 0; }

  // ---------- 병영이 서면 ----------
  open() {
    if (this.opened) return;
    this.opened = true;
    const m = this.g.manor.pos;
    const f = this.addFlag({ x: m.x + 2.6, z: m.z + 3.4 }, true);
    this.g.addNews('🛡 병영이 섰다. 영주관에 🛡 깃발이 섰다 — 깃발을 오른쪽으로 끌어 병력 수를 정하자.', 'good');
    this.g.ui?.alert?.('🛡 영주관 깃발을 오른쪽으로 끌어 병력 수를 정하세요');
    return f;
  }

  addFlag(pos, manor = false) {
    const f = { id: ++this.fid, pos: { x: pos.x, z: pos.z }, manor, order: null, think: null, fighting: false, leader: null, made: this.g.t };
    f.name = manor ? '영주관 깃발' : `깃발 ${f.id - 1}`;
    this.flags.push(f);
    this.makeFlagModel(f);
    return f;
  }

  removeFlag(f) {
    if (f.manor) return;
    const pool = this.manorFlag;
    for (const c of this.members(f)) { c.flag = pool; c.target = null; }
    for (const d of this.downed) if (d.c.flag === f) d.c.flag = pool;
    this.flags.splice(this.flags.indexOf(f), 1);
    this.g.scene.remove(f.model, f.zone);
    this.labels.get(f)?.remove();
    this.labels.delete(f);
    this.markers.get(f)?.remove();
    this.markers.delete(f);
    if (this.g.selected?.ref === f) this.g.select(null);
    this.stat.flagsRemoved++;
    this.g.logEvent('flagRemove', { id: f.id });
  }

  // ---------- 깃발 모양 · 구역 데칼 ----------
  makeFlagModel(f) {
    const g = this.g;
    const grp = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.2, 6), mat(0x6a4a2a));
    pole.position.y = 1.6;
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.8, 1.2), mat(f.manor ? 0x3a6ad0 : 0xd03a2a));
    cloth.position.set(0, 2.7, 0.62);
    grp.add(pole, cloth);
    grp.position.set(f.pos.x, g.hAt(f.pos.x, f.pos.z), f.pos.z);
    g.scene.add(grp);
    f.model = grp;
    f.cloth = cloth;
    if (f.manor) return;
    // 구역: ⚔ 전투(진함) · 🩸 떠남(흐림) · 바깥 테두리. 바깥으로 갈수록 투명
    const zone = new THREE.Group();
    const mk = (r0, r1, color, op) => {
      const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 11; // 지도(6~8)·안개(9) 위에도 보이게
      m.userData.op = op;
      zone.add(m);
      return m;
    };
    f.zFight = mk(0, Z.fight, 0xffc070, 0.07);
    f.zFightEdge = mk(Z.fight - 0.25, Z.fight, 0xffd090, 0.5);
    f.zLeave = mk(Z.fight, Z.leave, 0xff9070, 0.035);
    f.zLeaveEdge = mk(Z.leave - 0.2, Z.leave, 0xffa080, 0.22);
    zone.position.set(f.pos.x, g.hAt(f.pos.x, f.pos.z) + 0.25, f.pos.z);
    g.scene.add(zone);
    f.zone = zone;
  }

  setZoneLook(f, strong, warn) {
    if (!f.zone) return;
    for (const m of f.zone.children) m.material.opacity = m.userData.op * (strong ? 1.7 : 1);
    f.zFight.material.color.set(warn === 'den' ? 0xff4030 : warn === 'down' ? 0xff80c0 : 0xffc070);
  }

  placeFlag(f, pos) {
    f.pos = { x: pos.x, z: pos.z };
    const y = this.g.hAt(pos.x, pos.z);
    f.model.position.set(pos.x, y, pos.z);
    f.zone?.position.set(pos.x, y + 0.25, pos.z);
  }

  // ---------- 플레이어 손길 ----------
  // 새 깃발: 남은 병력(영주관 깃발)에서 n명
  createFlag(pos, n) {
    const pool = this.poolList();
    n = Math.min(n, pool.length);
    if (n <= 0) return null;
    const f = this.addFlag(pos);
    for (const c of pool.slice(0, n)) { c.flag = f; c.target = null; }
    this.stat.flagsMade++;
    this.g.logEvent('flag', { id: f.id, n, x: Math.round(pos.x), z: Math.round(pos.z), fog: !this.g.fog?.knownAt(pos) });
    const fogged = !this.g.fog?.knownAt(pos);
    this.g.addNews(`🚩 ${f.name}: 병사 ${n}명이 모이러 간다${fogged ? ' (안개 속 — 가는 길을 밝힌다)' : ''}.`, '');
    return f;
  }

  // 남은 병력: 영주관 깃발에서 쉬지 않는 사람, 건강한 순
  poolList() {
    const pool = this.manorFlag;
    if (!pool) return [];
    return this.members(pool).filter((c) => !c.carrying).sort((a, b) => (a.restT > 0) - (b.restT > 0) || b.hp / b.maxHp - a.hp / a.maxHp);
  }

  // 깃발 수 다시 정하기: 줄이면 가장 다친 병사부터 영주관으로
  recount(f, n) {
    const mem = this.members(f);
    this.stat.recounts++;
    if (n <= 0) { this.removeFlag(f); this.g.addNews(`🗑 ${f.name}(을) 지웠다. 병력은 영주관으로.`, ''); return; }
    if (n < mem.length) {
      const out = mem.filter((c) => !c.carrying).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp).slice(0, mem.length - n);
      for (const c of out) { c.flag = this.manorFlag; c.target = null; }
    } else if (n > mem.length) {
      for (const c of this.poolList().slice(0, n - mem.length)) { c.flag = f; c.target = null; }
    }
    this.g.logEvent('recount', { id: f.id, n });
  }

  moveFlag(f, pos) {
    if (f.manor) return;
    this.placeFlag(f, pos);
    f.order = null; // 옮기면 명령은 끝(새 자리에서 8m 규칙)
    this.stat.flagsMoved++;
    this.g.logEvent('flagMove', { id: f.id, x: Math.round(pos.x), z: Math.round(pos.z) });
  }

  setTotal(n) {
    this.target = Math.max(this.outCount(), Math.min(this.maxTotal(), n));
    this.stat.totalSets++;
    this.g.logEvent('total', { n: this.target });
    this.reconcile(true);
  }

  // 명령: 'scout' | { den }
  command(f, kind, den) {
    const L = this.leaderOf(f) || this.members(f)[0];
    if (!L) { this.g.ui.toast('모인 병사가 없습니다'); return; }
    f.order = { kind, den, t: this.g.t, goal: null };
    this.stat.orders[kind]++;
    f.noted = false;
    this.g.logEvent('order', { id: f.id, kind, den: den?.name });
    const who = this.leaderOf(f) ? `${TRAITS[L.trait].icon}${L.name} 무리` : `${L.name}`;
    this.g.addNews(kind === 'scout' ? `🔍 ${who}(이) ${f.name} 둘레를 정찰하러 나섰다.` : `⚔ ${who}(이) ${den.name}(을) 치러 간다 — 가는 길의 적과도 싸운다.`, '');
    this.say(L, kind === 'scout' ? '🔍 둘레를 살피러 간다' : `⚔ ${den.name}(으)로!`);
  }

  // ---------- 병력 수 맞추기: 모자라면 덜 급한 일꾼부터 병사로, 남으면 영주관 깃발에서 일꾼으로 ----------
  reconcile(now = false) {
    const g = this.g;
    const P = g.people;
    if (!this.opened) return;
    this.target = Math.min(this.target, this.maxTotal());
    let cur = this.total();
    while (cur < this.target) {
      const c = this.pickWorker();
      if (!c) break;
      this.enlist(c);
      cur++;
    }
    if (cur > this.target) {
      const pool = this.members(this.manorFlag).filter((c) => c.job === 'soldier' && !c.carrying).sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp);
      for (const c of pool.slice(0, cur - this.target)) this.release(c);
    }
    if (now) P.plan(true);
  }

  pickWorker() {
    const P = this.g.people;
    const W = P.workers();
    if (!W.length) return null;
    const cnt = { wood: 0, stone: 0, build: 0 };
    for (const c of W) cnt[c.job]++;
    const want = P.want || {};
    let best = null;
    let bs = -Infinity;
    for (const c of W) {
      const surplus = cnt[c.job] - (want[c.job] ?? 0);
      const s = surplus * 3 + (c.job === 'build' ? -4 : 0) + (c.carry ? -1 : 0) + (P.need?.[c.job] > 0 ? -2 : 0);
      if (s > bs) { bs = s; best = c; }
    }
    return best;
  }

  enlist(c) {
    const g = this.g;
    const P = g.people;
    const old = c.job;
    if (c.carry) { g.stock[c.carry.res] += c.carry.n; c.carry = null; }
    if (c.node) { c.node.busy = Math.max(0, c.node.busy - 1); c.node = null; }
    c.site = null; c.seg = null; c.tear = null;
    c.armorT = this.S.armor;
    c.toSoldier = true;
    c.flag = this.manorFlag;
    c.trait ||= TRAIT_KEYS[Math.floor(g.rng() * TRAIT_KEYS.length)];
    c.model.visible = true;
    this.stat.converted++;
    const J = { wood: '🪓나무꾼', stone: '⛏석공', build: '🔨목수' }[old] || old;
    P.think(c, `${J}에서 🛡병사로: 병력이 더 필요하다.`);
    if (!g.botUsed) g.ui?.flashCit?.(c, `${J} → 🛡병사 · 병력이 더 필요하다`, 'info', 4);
    g.logEvent('enlist', { name: c.name, from: old });
  }

  release(c) {
    const g = this.g;
    c.armorT = this.S.armor;
    c.toSoldier = false;
    c.job = 'wood';
    c.flag = null;
    c.target = null;
    g.people.setShirt(c);
    this.stat.released++;
    g.people.think(c, '🛡병사에서 일꾼으로: 병력을 줄였다.');
    if (!g.botUsed) g.ui?.flashCit?.(c, '🛡병사 → 🪓일꾼 · 병력을 줄였다', 'info', 3);
  }

  // ---------- 다침 · 쓰러짐 ----------
  hurt(c, dmg) {
    if (c.downT != null) return;
    c.hp -= dmg;
    c.hitT = 0.2;
    if (c.hp > 0) return;
    this.down(c);
  }

  down(c) {
    const g = this.g;
    const P = g.people;
    const i = P.list.indexOf(c);
    if (i >= 0) P.list.splice(i, 1); // 늑대가 더는 노리지 않게 목록에서 뺀다(잠자리는 그대로)
    if (c.node) { c.node.busy = Math.max(0, c.node.busy - 1); c.node = null; }
    if (c.carrying) { c.carrying.carrier = null; c.carrying = null; }
    c.hp = 0;
    c.target = null;
    c.armorT = 0;
    c.model.rotation.x = -Math.PI / 2;
    const d = { c, t: Z.downSec, carrier: null, warned: false };
    this.downed.push(d);
    this.stat.downs++;
    g.logEvent('down', { name: c.name });
    g.addNews(`💔 ${c.name}(이) 쓰러졌다 · ${Z.downSec}초 안에 데려와야 한다(깃발 8m 안이면 저절로).`, 'bad');
    if (g.selected?.ref === c) g.select(null);
  }

  updateDowned(dt) {
    const g = this.g;
    for (const d of [...this.downed]) {
      const c = d.c;
      if (d.carrier) {
        const s = d.carrier;
        c.pos.x = s.pos.x + 0.4; c.pos.z = s.pos.z + 0.2;
      } else d.t -= dt;
      c.model.position.set(c.pos.x, g.hAt(c.pos.x, c.pos.z) + (d.carrier ? 1.1 : 0.25), c.pos.z);
      if (!d.warned && d.t <= 20 && !d.carrier) { d.warned = true; g.addNews(`💔 ${c.name}: 20초 남았다!`, 'bad'); g.ui?.alert?.(`💔 ${c.name}(이) 쓰러져 있다 · 20초`); }
      if (d.t <= 0 && !d.carrier) this.die(d);
    }
  }

  die(d) {
    const g = this.g;
    const c = d.c;
    this.downed.splice(this.downed.indexOf(d), 1);
    g.scene.remove(c.model);
    if (c.home) c.home.residents = c.home.residents.filter((x) => x !== c);
    g.stats.died++;
    this.stat.deaths++;
    this.target = Math.max(0, this.target - 1);
    g.people.arriveT = Math.max(g.people.arriveT, Z.newCitSec);
    g.logEvent('death', { name: c.name });
    g.addNews(`☠ 병사 ${c.name}(이) 끝내 일어나지 못했다. 시민이 하나 줄었다(새 시민은 ${Z.newCitSec}초 뒤부터).`, 'bad');
    g.ui?.alert?.(`☠ ${c.name}(이) 죽었다`);
  }

  rescue(d) {
    const g = this.g;
    const c = d.c;
    this.downed.splice(this.downed.indexOf(d), 1);
    if (d.carrier) d.carrier.carrying = null;
    c.model.rotation.x = 0;
    c.hp = c.maxHp * 0.3;
    c.restT = Z.restSec;
    if (!this.flags.includes(c.flag)) c.flag = this.manorFlag;
    g.people.list.push(c);
    this.stat.rescued++;
    g.logEvent('rescued', { name: c.name });
    g.addNews(`🚑 ${d.carrier ? d.carrier.name : ''}(이) 쓰러진 ${c.name}(을) 영주관으로 데려왔다.`, 'good');
  }

  // ---------- 굴 ----------
  denInfo(den) {
    const W = this.g.wild;
    const ws = W.wolves.filter((w) => w.den === den && w.state !== 'raid');
    const n = ws.filter((w) => !w.elite).length;
    const e = ws.filter((w) => w.elite).length;
    const need = Math.max(2, Math.ceil((n * 28 + e * 110 + den.hp * 0.6) / (this.S.hp * 1.4)));
    return { n, e, need };
  }

  onDenDown(d, n, by) {
    const g = this.g;
    this.stat.densDown++;
    g.rise?.add(d.boss ? 50 : 20, true);
    g.logEvent('denDown', { name: d.name, boss: !!d.boss });
    g.terrKey = '';
    for (const f of this.flags) if (f.order?.den === d) { f.order = null; f.returning = true; }
    g.addNews(`💥 ${d.name}(을) 무너뜨렸다! 위협 범위가 걷혔다${n ? ` · 흩어진 늑대 ${n}마리가 마을로 달려든다` : ''}. ✨+${d.boss ? 50 : 20}`, 'good');
    if (d.boss) { g.ui?.alert?.('👑 우두머리 굴을 무너뜨렸다!'); setTimeout(() => g.finish('victory'), 1200); }
    else g.ui?.alert?.(`💥 ${d.name}(을) 무너뜨렸다 · 이제 그 둘레에 집을 지을 수 있다`);
  }

  // ---------- 대장 ----------
  leaderOf(f) {
    const m = this.members(f).filter((c) => c.job === 'soldier' && !(c.armorT > 0));
    if (m.length < 2 || f.manor) return null;
    if (f.leader && m.includes(f.leader)) return f.leader;
    const L = m.sort((a, b) => (a.since ?? 0) - (b.since ?? 0))[0];
    if (f.leader && f.leader !== L) this.g.addNews(`🧭 ${f.name}: ${L.name}(이) 대장을 이어받았다.`, '');
    f.leader = L;
    return L;
  }

  say(c, text) { if (!this.g.botUsed) this.g.ui?.flashCit?.(c, text, 'info', 3.5); }

  // 대장 판단(1초마다): 계속 · 물러나기. 후보·점수·이유 조각을 깃발 정보 창에 보인다
  decide(f) {
    const g = this.g;
    const L = this.leaderOf(f) || this.members(f)[0];
    if (!L || !f.order) { f.think = null; return; }
    const T = TRAITS[L.trait] || TRAITS.calm;
    const mem = this.members(f).filter((c) => c.job === 'soldier');
    const avgHp = mem.reduce((a, c) => a + c.hp / c.maxHp, 0) / Math.max(1, mem.length);
    const downs = this.downed.filter((d) => d.c.flag === f).length;
    const goParts = [];
    const backParts = [];
    let go = 40;
    let back = 0;
    if (f.order.kind === 'den') {
      const den = f.order.den;
      const info = this.denInfo(den);
      const ratio = mem.length / info.need;
      const v = Math.round((ratio - 1) * 40);
      go += v; goParts.push({ t: `무리 ${mem.length} / 필요 약 ${info.need}`, v });
      const dd = dist(L.pos, den.pos);
      if (dd < 30) { go += 10; goParts.push({ t: '굴이 가깝다', v: 10 }); }
      if (g.dark) { go += 8; goParts.push({ t: '밤: 무리가 굴을 비움', v: 8 }); }
      if (ratio < 0.7) { back += 25; backParts.push({ t: '아직 버겁다', v: 25 }); }
    } else {
      go += 10; goParts.push({ t: '안 밝힌 땅이 남았다', v: 10 });
    }
    const hpV = Math.round((1 - avgHp) * 90);
    if (hpV > 0) { back += hpV; backParts.push({ t: `무리 체력 ${Math.round(avgHp * 100)}%`, v: hpV }); }
    if (downs) { back += downs * 15; backParts.push({ t: `쓰러진 동료 ${downs}`, v: downs * 15 }); }
    if (T.push) { go += T.push; goParts.push({ t: `${T.icon}${T.name}`, v: T.push }); }
    if (T.retreat) { back += T.retreat; backParts.push({ t: `${T.icon}${T.name}`, v: T.retreat }); }
    const goLabel = f.order.kind === 'den' ? `⚔ ${f.order.den.name} 계속` : '🔍 정찰 계속';
    const cands = [{ id: 'go', label: goLabel, score: go, parts: goParts }, { id: 'back', label: '↩ 물러나기(깃발로)', score: back, parts: backParts }];
    const pick = cands[0].score >= cands[1].score ? cands[0] : cands[1];
    f.think = { cands, pick: pick.id, who: L };
    if (pick.id === 'back') {
      const why = [...backParts].sort((a, b) => b.v - a.v)[0]?.t || '';
      this.stat.retreats++;
      g.logEvent('retreat', { id: f.id, why });
      g.addNews(`🧭 ${L.name}: "물러난다 — ${why}" (${f.name}로 돌아감)`, 'warn');
      this.say(L, `↩ 물러난다 — ${why}`);
      f.order = null;
      f.returning = true;
    }
  }

  // 정찰 목표: 깃발 40m 안, 밝힌 칸과 닿은 모르는 칸 중 대장에게 가까운 곳
  scoutGoal(f, L) {
    const g = this.g;
    const F = g.fog;
    const T = g.terrain;
    if (!F) return null;
    const n = F.n;
    const [ci, cj] = T.toCell(f.pos.x, f.pos.z);
    const rc = Math.ceil(Z.scoutR / T.cell);
    let best = null;
    let bs = Infinity;
    for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
      const i = ci + di, j = cj + dj;
      if (!T.inside(i, j) || di * di + dj * dj > rc * rc) continue;
      const k = j * n + i;
      if (F.known[k] || T.block[T.idx(i, j)]) continue;
      // 밝힌 칸과 닿았나
      let edge = false;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + a, jj = j + b; if (T.inside(ii, jj) && F.known[jj * n + ii]) { edge = true; break; } }
      if (!edge) continue;
      const p = T.center(i, j);
      const s = dist(p, L.pos) + dist(p, f.pos) * 0.3;
      if (s < bs) { bs = s; best = p; }
    }
    return best;
  }

  // ---------- 매 프레임 ----------
  update(dt) {
    const g = this.g;
    if (!this.opened) return;
    this.recT = (this.recT || 0) - dt;
    if (this.recT <= 0) { this.recT = 1; this.reconcile(); }
    this.updateDowned(dt);
    this.thinkT = (this.thinkT || 0) - dt;
    const thinkNow = this.thinkT <= 0;
    if (thinkNow) this.thinkT = 1;
    for (const f of this.flags) {
      if (f.manor) continue;
      const L = this.leaderOf(f) || this.members(f).find((c) => c.job === 'soldier');
      f.leaderNow = L;
      if (f.order && L) {
        if (f.order.kind === 'den' && (f.order.den.dead || !g.wild.dens.includes(f.order.den))) { f.order = null; f.returning = true; }
        else if (thinkNow) this.decide(f);
      } else if (thinkNow) f.think = null;
      if (f.returning && this.members(f).every((c) => dist(c.pos, f.pos) < 6)) f.returning = false;
    }
    for (const c of [...g.people.list]) if (c.job === 'soldier' || c.armorT > 0) this.ai(c, dt);
    // 싸움 표시(명령으로 나간 무리·바깥 깃발)
    for (const f of this.flags) {
      if (f.manor) continue;
      const fighting = this.members(f).some((c) => c.target);
      if (fighting && !f.fighting) {
        this.stat.fights++;
        const L = f.leaderNow;
        const where = f.order?.kind === 'den' ? `${f.order.den.name} 가는 길에` : f.order?.kind === 'scout' ? '정찰하다' : `${f.name}에서`;
        if (g.t - (f.lastFightNews || -99) > 20) { g.addNews(`⚔ ${L ? `${L.name} 무리` : f.name}(이) ${where} 싸운다.`, 'warn'); f.lastFightNews = g.t; }
      }
      f.fighting = fighting;
    }
  }

  // 그 깃발의 구역 중심: 명령으로 나가면 대장, 아니면 깃발
  centerOf(f, c) {
    if (f.order && f.leaderNow && f.leaderNow !== c) return f.leaderNow.pos;
    if (f.order && f.leaderNow === c) return c.pos;
    return f.pos;
  }

  zone(f, pos, center) {
    const g = this.g;
    if (f.manor) {
      const T = g.territory();
      if (g.inCircles(T, pos, 0)) return 'fight';
      if (g.inCircles(T, pos, Z.manorPad)) return 'leave';
      return 'run';
    }
    const d = dist(pos, center);
    return d <= Z.fight ? 'fight' : d <= Z.leave ? 'leave' : 'run';
  }

  ai(c, dt) {
    const g = this.g;
    const P = g.people;
    const W = g.wild;
    c.moving = 0;
    if (c.act > 0) c.act = Math.max(0, c.act - dt * 2);
    if (c.hitT > 0) c.hitT -= dt;
    c.cd = (c.cd || 0) - dt;
    c.model.visible = true;
    const manor = g.manor;
    // 갑옷 입기·벗기
    if (c.armorT > 0) {
      c.armorT -= dt;
      P.moveTo(c, manor.pos.x, manor.pos.z, manor.r + 2.5, c.speed, dt);
      if (c.armorT <= 0) {
        c.armorT = 0;
        if (c.toSoldier) {
          c.job = 'soldier';
          c.toSoldier = false;
          c.since = g.t;
          c.maxHp = this.S.hp;
          c.hp = this.S.hp;
          c.speed = SOLDIER.speed;
          P.setShirt(c);
        } else {
          c.maxHp = 30;
          c.hp = Math.min(c.hp, 30);
          c.speed = g.p.citizenSpeed || 3.8;
          P.plan(true);
        }
      }
      return;
    }
    if (c.job !== 'soldier') return;
    const f = this.flags.includes(c.flag) ? c.flag : (c.flag = this.manorFlag);
    // 쉼(구조된 뒤)
    if (c.restT > 0) {
      c.restT -= dt;
      c.hp = Math.min(c.maxHp, c.hp + c.maxHp * Z.healPerSec * dt);
      P.moveTo(c, manor.pos.x, manor.pos.z, manor.r + 2, c.speed, dt);
      return;
    }
    // 업고 가는 중
    if (c.carrying) {
      if (P.moveTo(c, manor.pos.x, manor.pos.z, manor.r + 1.5, c.speed * Z.carrySpeed, dt) <= 0) this.rescue(c.carrying);
      return;
    }
    // 영주관 깃발: 영주관 곁이면 낫는다
    if (f.manor && dist(c.pos, manor.pos) < 9) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * Z.healPerSec * dt);
    const C = this.centerOf(f, c);
    // 8m 규칙: 쓰러진 동료 → 데려가기(먼저)
    for (const d of this.downed) {
      if (d.carrier) continue;
      const near = f.manor ? g.inCircles(g.territory(), d.c.pos, Z.manorPad) : dist(d.c.pos, C) <= Z.fight;
      if (!near) continue;
      const other = this.g.people.list.find((o) => o !== c && o.job === 'soldier' && o.flag === f && !o.carrying && !o.restT && dist(o.pos, d.c.pos) < dist(c.pos, d.c.pos) && !o.goingTo);
      if (other) continue;
      if (dist(c.pos, d.c.pos) > 1.4) { c.target = null; P.moveTo(c, d.c.pos.x, d.c.pos.z, 1.2, c.speed, dt); c.goingTo = d; return; }
      d.carrier = c;
      c.carrying = d;
      c.goingTo = null;
      this.say(c, `🚑 ${d.c.name}(을) 업었다`);
      return;
    }
    c.goingTo = null;
    // 지금 목표가 구역을 벗어났나
    const t = c.target;
    if (t) {
      const alive = t.den ? W.wolves.includes(t) : !t.dead && W.dens.includes(t);
      const z = alive ? this.zone(f, t.pos, C) : 'run';
      const z2 = this.zone(f, c.pos, C);
      if (!alive || z === 'run' || z2 === 'run' || ((z === 'leave' || z2 === 'leave') && c.hp < c.maxHp * Z.leaveHp)) {
        if (alive && c.hp < c.maxHp * Z.leaveHp && !c.leftNote) { c.leftNote = true; this.say(c, '🩸 물러선다'); }
        c.target = null;
      }
    }
    if (!c.target) {
      c.leftNote = false;
      // 적: 구역(⚔, 영주관 깃발은 영역 + 15m) 안의 가장 가까운 늑대
      const acq = f.manor ? (w) => g.inCircles(g.territory(), w.pos, Z.manorPad) : (w) => dist(w.pos, C) <= Z.fight;
      let best = null;
      let bd = Infinity;
      for (const w of W.wolves) {
        if (!acq(w)) continue;
        const d = dist(w.pos, c.pos) + this.g.people.list.filter((o) => o.target === w).length * 3;
        if (d < bd) { bd = d; best = w; }
      }
      if (best && (c.hp >= c.maxHp * Z.leaveHp || this.zone(f, best.pos, C) === 'fight')) c.target = best;
      // 굴: 8m 안이면 친다
      if (!c.target && !f.manor) {
        const den = W.dens.find((d) => dist(d.pos, C) <= Z.fight + 2.5);
        if (den) c.target = den;
      }
    }
    const tg = c.target;
    if (tg) {
      const isDen = !tg.den && tg.hp != null && W.dens.includes(tg);
      const reach = isDen ? 3.2 : SOLDIER.range;
      const d = dist(tg.pos, c.pos);
      if (d > reach) { P.moveTo(c, tg.pos.x, tg.pos.z, reach * 0.9, c.speed, dt); return; }
      c.face = Math.atan2(tg.pos.x - c.pos.x, tg.pos.z - c.pos.z);
      if (c.cd <= 0) {
        c.cd = SOLDIER.cd;
        c.act = 1;
        if (isDen) {
          tg.hp -= this.S.atk;
          tg.hitT = 0.2;
          if (tg.hp <= 0) { c.target = null; W.destroyDen(tg, c); }
        } else {
          const killed = W.hurtWolf(tg, this.S.atk);
          if (killed) { c.kills = (c.kills || 0) + 1; c.target = null; }
        }
      }
      return;
    }
    // 할 일 없음: 명령 중이면 대장을 따라 / 대장은 목표로, 아니면 깃발 자리로
    const L = f.leaderNow;
    if (f.order && L === c) { this.leaderMove(f, c, dt); return; }
    if (f.order && L && L !== c) {
      const i = this.members(f).indexOf(c);
      const a = (i * 2.4) % (Math.PI * 2);
      P.moveTo(c, L.pos.x - Math.cos(a) * 1.8, L.pos.z - Math.sin(a) * 1.8, 1.2, c.speed * 1.05, dt);
      return;
    }
    const home = f.manor ? { x: manor.pos.x + 2.6, z: manor.pos.z + 3.4 } : f.pos;
    const mem = this.members(f);
    const i = mem.indexOf(c);
    const a = (i / Math.max(1, mem.length)) * Math.PI * 2 + f.id;
    const r = mem.length > 1 ? (f.manor ? 3 : 2) : 0;
    P.moveTo(c, home.x + Math.cos(a) * r, home.z + Math.sin(a) * r, 0.8, c.speed, dt);
  }

  leaderMove(f, c, dt) {
    const P = this.g.people;
    const o = f.order;
    if (o.kind === 'den') {
      const den = o.den;
      P.moveTo(c, den.pos.x, den.pos.z, 5, c.speed * 0.95, dt);
      return;
    }
    // 정찰
    if (!o.goal || dist(c.pos, o.goal) < 3 || this.g.fog?.knownAt(o.goal) || (o.goalT = (o.goalT || 0) - dt) < 0) {
      o.goal = this.scoutGoal(f, c);
      o.goalT = 12;
      if (!o.goal) {
        f.order = null;
        f.returning = true;
        this.g.addNews(`🔍 ${c.name}: ${f.name} 둘레 ${Z.scoutR}m를 다 살폈다. 깃발로 돌아간다.`, 'good');
        this.say(c, '🔍 다 살폈다');
        this.g.logEvent('scoutDone', { id: f.id });
        return;
      }
    }
    P.moveTo(c, o.goal.x, o.goal.z, 2, c.speed * 0.9, dt);
  }

  // ---------- 화면: 깃발 이름표 · 싸움 표시 ----------
  updateLabels(box) {
    const g = this.g;
    const W = g.world;
    for (const f of this.flags) {
      let el = this.labels.get(f);
      if (!el) {
        el = document.createElement('div');
        el.className = `flag24${f.manor ? ' manor' : ''}`;
        box.appendChild(el);
        this.labels.set(f, el);
      }
      const mem = this.members(f);
      const coming = mem.filter((c) => c.armorT > 0 || dist(c.pos, f.manor ? g.manor.pos : f.pos) > (f.manor ? 7 : 4.5)).length;
      const ord = f.order ? (f.order.kind === 'scout' ? ' 🔍' : ` ⚔${f.order.den.boss ? '👑' : f.order.den.name.slice(-1)}`) : f.returning ? ' ↩' : '';
      const txt = f.manor ? `🛡${mem.length}${this.target !== this.total() ? ` → ${this.target}` : ''}` : `🚩${mem.length}${coming ? ` (오는 중 ${coming})` : ''}${ord}`;
      if (el.textContent !== txt) el.textContent = txt;
      el.classList.toggle('sel', g.selected?.ref === f);
      this.v.set(f.pos.x, (g.hAt(f.pos.x, f.pos.z) + 3.6) * (1 - (g.mapArt?.k ?? 0)), f.pos.z);
      const p = W.project(this.v);
      el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      el.style.display = p.visible ? '' : 'none';
      // 싸움 표시: 화면 밖이면 가장자리 화살표
      let mk = this.markers.get(f);
      if (f.fighting && !f.manor) {
        if (!mk) {
          mk = document.createElement('div');
          mk.className = 'fight24';
          mk.innerHTML = '<b>⚔</b><i></i>';
          mk.addEventListener('click', () => { const q = this.fightPos(f); if (q) g.focus(q); g.select({ kind: 'flag', ref: f }); });
          box.parentElement.appendChild(mk);
          this.markers.set(f, mk);
        }
        const q = this.fightPos(f);
        this.v.set(q.x, (g.hAt(q.x, q.z) + 2.5) * (1 - (g.mapArt?.k ?? 0)), q.z);
        const s = W.project(this.v);
        const w = W.width, h = W.height;
        const off = !s.visible || s.x < 30 || s.y < 30 || s.x > w - 30 || s.y > h - 30;
        let x = s.x, y = s.y;
        if (!s.visible) { x = w - x; y = h - y; }
        if (off) {
          const cx = w / 2, cy = h / 2;
          const dx = x - cx, dy = y - cy;
          const k = Math.min((w / 2 - 34) / Math.max(1e-3, Math.abs(dx)), (h / 2 - 34) / Math.max(1e-3, Math.abs(dy)));
          x = cx + dx * k; y = cy + dy * k;
          mk.querySelector('i').style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
        }
        mk.classList.toggle('edge', off);
        mk.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
        mk.style.display = '';
      } else if (mk) mk.style.display = 'none';
    }
  }

  fightPos(f) {
    const m = this.members(f).filter((c) => c.target);
    if (!m.length) return f.pos;
    return { x: m.reduce((a, c) => a + c.pos.x, 0) / m.length, z: m.reduce((a, c) => a + c.pos.z, 0) / m.length };
  }

  summary() {
    return { ...this.stat, flagsNow: this.flags.filter((f) => !f.manor).length, target: this.target, total: this.total(), downedNow: this.downed.length };
  }

  dispose() {
    for (const el of this.labels.values()) el.remove();
    for (const el of this.markers.values()) el.remove();
  }
}

export { josa };
