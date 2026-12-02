import * as THREE from 'three';
import { DUNGEONS, MONSTERS, CLASSES } from './content18.js';
import { dungeonModel, interiorScene, ROOM_GAP, discMesh } from './models18.js';
import { fitOrtho } from '../game/pixel.js';

// 던전(89번 5.3절): 잠김 → 열림(밤마다 마물) → 공략 의뢰 → 던전 안(방을 하나씩) → 우두머리 → 무너져 사라짐 → 정비 → 다음.
// 잠금은 옛 마을 사람들과 모험가들이 목숨으로 건 것. 약한 던전의 잠금부터 풀린다.

const PARTY_CAP = [0, 3, 4, 4];

export class Dungeons {
  constructor(g) {
    this.g = g;
    this.list = [];
    this.quest = null;
    this.place();
  }

  place() {
    const g = this.g;
    const paths = [...(g.terrain.paths || [])];
    const ring = g.p.terrainRing || 30;
    const radii = g.p.dungeonRadii || [ring + 16, ring + 32];
    (g.p.dungeonIds ? DUNGEONS.filter((x) => g.p.dungeonIds.includes(x.id)) : DUNGEONS.slice(0, g.p.dungeonCount)).forEach((def0, i) => {
      const def = g.p.dungeonNames?.[def0.id] ? { ...def0, name: g.p.dungeonNames[def0.id] } : def0;
      let pos = null;
      // 서로 다른 길 위, 마을에서 정해진 거리
      const path = paths.splice(Math.floor(g.rng() * paths.length), 1)[0];
      if (path) {
        const want = radii[i] ?? ring + 16 + i * 14;
        pos = path.find((q) => Math.hypot(q.x, q.z) >= want) || path[path.length - 1];
      }
      if (!pos) { const a = g.rng() * 6.28; pos = { x: Math.cos(a) * radii[i], z: Math.sin(a) * radii[i] }; }
      pos = g.terrain.nearestOpen(pos.x, pos.z);
      const len = Math.hypot(pos.x, pos.z) || 1;
      const dir = { x: -pos.x / len, z: -pos.z / len };
      // 입구를 길 밖으로 조금 비켜, 입구 앞이 길이 되게
      const body = { x: pos.x - dir.x * 3, z: pos.z - dir.z * 3 };
      const model = dungeonModel(def);
      model.position.set(body.x, g.hAt(body.x, body.z) - 0.3, body.z);
      model.rotation.y = Math.atan2(dir.x, dir.z);
      g.scene.add(model);
      for (const n of [...g.nodes]) if (Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < 7) g.removeNode(n);
      this.list.push({
        i, def, pos: { x: pos.x, z: pos.z }, body, dir, state: 'locked', openNight: i === 0 ? g.p.firstOpenNight : null, nightsOpen: 0,
        model, scene: null, cam: null, rooms: def.rooms.length, cleared: false, collapseT: 0, warned: false,
      });
    });
  }

  front(d) { return { x: d.pos.x + d.dir.x * 1.5, z: d.pos.z + d.dir.z * 1.5 }; }

  // ---------- 밤 ----------
  onNightStart(n = this.g.nightCount) {
    const g = this.g;
    for (const d of this.list) {
      if (d.state === 'locked' && d.openNight != null && n >= d.openNight) {
        d.state = 'open';
        d.model.userData.lock.visible = false;
        g.world.addShake(0.6);
        g.addNews(`${d.def.name}의 잠금이 풀렸다. 옛 사람들이 목숨으로 건 쇠사슬이 끊어졌다. 이제 밤마다 마물이 나온다.`, 'bad');
        g.logEvent('dungeonOpen', { id: d.def.id, night: n });
        g.ui.toast(`${d.def.name}이(가) 열렸습니다`);
      } else if (d.state === 'open') d.nightsOpen++;
    }
    for (const d of this.list) if (d.state === 'open' && !d.nightsOpen) d.nightsOpen = 1;
  }

  nightSpawns(n) {
    const g = this.g;
    const out = [];
    const open = this.list.filter((d) => d.state === 'open');
    const add = (type, pos, t, mult) => out.push({ type, pos: { x: pos.x + (Math.random() - 0.5) * 2, z: pos.z + (Math.random() - 0.5) * 2 }, t, mult });
    // 마을이 클수록 불빛이 밝아 마물이 더 몰려온다(시민·모험가 수)
    const glow = Math.min(1.8, 1 + 0.01 * g.citizens.length + 0.03 * g.adv.alive().length);
    if (!open.length && !g.p.settlements) {
      // 던전이 잠긴 동안에는 밖에 남은 마물만 온다(약함)
      const ends = (g.terrain.paths || []).map((p) => p.find((q) => Math.hypot(q.x, q.z) > (g.p.terrainRing || 30) + 14)).filter(Boolean);
      const cleared = this.list.some((d) => d.state === 'cleared');
      const k = cleared ? 0.6 : 1;
      const gob = Math.round((2 + n * 1.2) * k);
      const wolf = Math.floor(n / 2 * k);
      for (let i = 0; i < gob + wolf; i++) {
        const from = ends[i % Math.max(1, Math.min(2, ends.length))] || { x: g.world.half - 6, z: 0 };
        add(i < gob ? 'goblin' : 'wolf', from, 2 + i * 2.5, 1);
      }
    }
    for (const d of open) {
      const k = d.nightsOpen;
      const f = this.front(d);
      let i = 0;
      for (const [type, v] of Object.entries(d.def.night)) {
        let cnt = v * (1 + 0.35 * (k - 1)) * glow;
        cnt = Math.floor(cnt) + (Math.random() < cnt % 1 ? 1 : 0);
        for (let c = 0; c < cnt; c++) add(type, f, 1 + (i++) * 2.2 + Math.random(), 1.15 + 0.1 * (k - 1));
      }
    }
    // 던전이 열려 있으면 다른 길로도 떠도는 무리가 온다(여러 방향)
    if (open.length && !g.p.settlements) {
      const ends = (g.terrain.paths || []).map((p) => p.find((q) => Math.hypot(q.x, q.z) > (g.p.terrainRing || 30) + 14)).filter(Boolean);
      const far = ends.filter((e) => open.every((d) => Math.hypot(e.x - d.pos.x, e.z - d.pos.z) > 25));
      const from = far[n % Math.max(1, far.length)];
      const types = open[0].def.field;
      const cnt = Math.round((2 + n * 0.7) * glow * 0.6);
      if (from) for (let i = 0; i < cnt; i++) add(types[i % types.length], from, 12 + i * 2.5, 1);
    }
    return out.sort((a, b) => a.t - b.t);
  }

  // ---------- 낮 ----------
  onDayStart() {
    this.spawnCamps(Math.min(6, 2 + Math.floor(this.g.adv.alive().length / 2)));
    this.warnLocks();
  }

  // 낮 동안 사냥감이 다 떨어지면 40초마다 진영 하나를 더 놓는다(두 번째 판: 낮 대부분 모험가가 할 일 없이 어슬렁거림)
  updateCamps(dt) {
    const g = this.g;
    if (g.phase !== 'day') return;
    this.campT = (this.campT || 0) + dt;
    if (this.campT < 40) return;
    this.campT = 0;
    const camps = new Set(g.monsters.filter((m) => m.role === 'camp').map((m) => m.camp));
    const want = Math.max(1, Math.floor(g.adv.alive().length / 3));
    if (camps.size < want) this.spawnCamps(Math.min(2, want - camps.size));
  }

  spawnCamps(want) {
    const g = this.g;
    // 들판의 마물 진영(사냥감). 지금 열린(또는 다음) 던전의 마물
    const camps = g.monsters.filter((m) => m.role === 'camp').length;
    const cur = this.list.find((d) => d.state !== 'cleared');
    const types = g.p.settlements ? ['goblin', 'wolf', 'goblin'] : cur ? cur.def.field : ['goblin'];
    const ring = g.p.terrainRing || 30;
    for (let k = 0; k < want && camps + k * 3 < 24; k++) {
      let pos = null;
      for (let tries = 0; tries < 30 && !pos; tries++) {
        const a = Math.random() * 6.28;
        const r = ring + 5 + Math.random() * 26;
        const q = { x: Math.cos(a) * r, z: Math.sin(a) * r };
        if (Math.abs(q.x) > g.world.half - 5 || Math.abs(q.z) > g.world.half - 5) continue;
        if (g.terrain.blockedCircle(q, 1.5)) continue;
        if (this.list.some((d) => Math.hypot(d.pos.x - q.x, d.pos.z - q.z) < 12)) continue;
        if (g.settlements?.list.some((st) => st.state === 'active' && Math.hypot(st.pos.x - q.x, st.pos.z - q.z) < 22)) continue;
        pos = q;
      }
      if (!pos) continue;
      const tier = g.p.settlements ? 0.8 : cur && cur.i > 0 ? 1.1 : 0.8;
      for (let i = 0; i < 3; i++) {
        const type = types[Math.floor(Math.random() * types.length)];
        g.spawnMonster(type, 'world', { x: pos.x + (Math.random() - 0.5) * 3, z: pos.z + (Math.random() - 0.5) * 3 }, 'camp', { camp: pos, mult: tier });
      }
    }
  }

  warnLocks() {
    const g = this.g;
    for (const d of this.list) {
      if (d.state !== 'locked' || d.openNight == null) continue;
      const left = d.openNight - g.nightCount;
      if (left <= 2 && left >= 1) g.addNews(`${d.def.name}의 쇠사슬에 금이 간다. ${left === 1 ? '오늘 밤' : `${left}밤 뒤`} 잠금이 풀린다.`, 'warn');
    }
  }

  // ---------- 공략 의뢰 ----------
  canPost(d) {
    const g = this.g;
    if (!g.get('guild')) return { ok: false, why: '길드가 필요합니다' };
    if (d.state !== 'open') return { ok: false, why: d.state === 'locked' ? '아직 잠겨 있습니다' : '이미 사라졌습니다' };
    if (this.quest) return { ok: false, why: '이미 의뢰가 걸려 있습니다' };
    return { ok: true };
  }

  post(d, reward) {
    const g = this.g;
    const c = this.canPost(d);
    if (!c.ok) { g.ui.toast(c.why); return; }
    if (g.res.gold < reward) { g.ui.toast('금화가 모자랍니다'); return; }
    g.res.gold -= reward;
    this.quest = { d, reward, party: [], state: 'recruit', t: 0, evalT: 0, asked: new Set() };
    g.stats.quests++;
    g.addNews(`길드 게시판: "${d.def.name} 공략, 보상 ${reward}금화." 모험가들이 수군거린다.`, 'quest');
    g.logEvent('questPost', { id: d.def.id, reward });
    g.ui.refresh();
  }

  cancel() {
    const q = this.quest;
    if (!q || q.state !== 'recruit') return;
    this.g.res.gold += q.reward;
    for (const a of q.party) { a.goal = 'idle'; }
    this.quest = null;
    this.g.addNews('공략 의뢰를 거두었다.', 'quest');
    this.g.ui.refresh();
  }

  willing(a, q) {
    const g = this.g;
    const A = g.adv;
    let w = (q.reward / q.d.def.reward) * 0.6;
    if (A.has(a, 'greedy')) w += 0.25;
    if (A.has(a, 'reckless')) w += 0.3;
    if (A.has(a, 'coward')) w -= 0.35;
    w += (a.lv - q.d.def.recLv) * 0.18;
    w += q.party.filter((p) => (a.friends[p.id] || 0) >= 0.5).length * 0.25;
    if (a.fearOf === q.d.def.id) w -= 0.4;
    w -= a.fear * 0.5;
    w += a.fame * 0.02;
    return w;
  }

  updateQuest(dt) {
    const g = this.g;
    const q = this.quest;
    if (!q) return;
    q.t += dt;
    q.party = q.party.filter((a) => a.state === 'alive');
    const d = q.d;
    if (q.state === 'recruit') {
      q.evalT -= dt;
      if (q.evalT > 0) return;
      q.evalT = 1.5;
      const cap = PARTY_CAP[g.get('guild')?.lv || 1];
      for (const a of g.adv.list) {
        if (q.party.length >= cap) break;
        if (a.state !== 'alive' || a.space !== 'world' || q.party.includes(a)) continue;
        if (['leave', 'arrive', 'quest', 'assault', 'flee'].includes(a.goal) || a.bounty || a.hp / a.maxHp < 0.6) continue;
        const w = this.willing(a, q);
        if (w > 0.5) {
          q.party.push(a);
          a.goal = 'quest';
          if (a.inInn) g.adv.leaveInn(a), (a.goal = 'quest');
          const tj = g.adv.has(a, 'reckless') ? 'reckless' : g.adv.has(a, 'greedy') && q.reward >= d.def.reward ? 'greedy' : q.party.some((p) => p !== a && (a.friends[p.id] || 0) >= 0.5) ? '우정' : null;
          g.adv.say(a, tj === '우정' ? '친구가 간다면 나도 간다.' : A_JOIN[Math.floor(Math.random() * A_JOIN.length)], 2.6, tj);
        } else if (!q.asked.has(a.id)) {
          q.asked.add(a.id);
          const why = a.fearOf === d.def.id ? ['거긴 다시 안 가.', '기억'] : g.adv.has(a, 'coward') ? ['그런 데는 무서워서 못 가.', 'coward'] : a.lv < d.def.recLv ? [`나(Lv ${a.lv})한텐 아직 일러.`, null] : w > 0.2 ? ['그 돈이면… 좀 더 생각해 보지.', null] : ['그 값엔 목숨 못 걸어.', null];
          g.adv.say(a, why[0], 2.8, why[1]);
        }
      }
      // 혼자서는 가지 않는다(첫 판: 한 명씩 들어가 일곱 번 물러남)
      if (q.party.length === 1 && q.t > 40 && !q.aloneSaid) {
        q.aloneSaid = true;
        g.adv.say(q.party[0], '혼자서는 무리야. 누구 같이 갈 사람?', 3.5);
        g.addNews(`공략대가 모이지 않는다(${q.party[0].name} 혼자). 보상금을 올리거나 모험가를 더 모아야 한다.`, 'warn');
      }
      const go = q.party.length >= cap || (q.t > 25 && q.party.length >= 2);
      if (go) {
        q.state = 'travel';
        g.addNews(`공략대(${q.party.map((a) => a.name).join(', ')})가 ${d.def.name}(으)로 떠난다.`, 'quest');
        g.logEvent('questGo', { id: d.def.id, party: q.party.map((a) => ({ n: a.name, c: a.cls, lv: a.lv })) });
      }
      return;
    }
    if (q.state === 'travel') {
      const f = this.front(d);
      for (const a of q.party) {
        if (a.space !== 'world') continue;
        if (a.inInn) g.adv.leaveInn(a);
        a.goal = 'quest';
        const sp = CLASSES[a.cls].speed;
        if (g.moveTo(a, f.x, f.z, 1.6, sp, dt) <= 0) this.enter(d, a);
      }
      if (q.party.length && q.party.every((a) => a.space !== 'world')) {
        q.state = 'inside';
        g.addNews(`공략대가 ${d.def.name}에 들어갔다. 던전을 누르면 안을 볼 수 있다.`, 'quest');
      }
      if (!q.party.length) this.retreat(q);
      return;
    }
    if (q.state === 'inside') {
      const inside = q.party.filter((a) => a.space === d.i);
      if (!inside.length) this.retreat(q);
    }
  }

  retreat(q) {
    const g = this.g;
    if (!q || this.quest !== q) return;
    g.stats.questFails++;
    for (const a of q.party) if (a.goal === 'quest') a.goal = 'idle';
    q.party = [];
    q.state = 'recruit';
    q.t = 0;
    q.asked = new Set();
    g.addNews(`공략대가 ${q.d.def.name}에서 물러났다. 의뢰(보상 ${q.reward}금화)는 아직 걸려 있다. 정리한 방은 그대로다.`, 'warn');
    g.logEvent('questRetreat', { id: q.d.def.id });
    if (g.view.mode === 'interior') g.setView({ mode: 'world' });
  }

  // ---------- 던전 안 ----------
  ensureInterior(d) {
    if (d.scene) return;
    const g = this.g;
    d.scene = interiorScene(d.def, d.rooms);
    d.cam = new THREE.PerspectiveCamera(42, 1, 0.5, 200);
    d.ocam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.5, 200);
    d.camX = -4;
    d.def.rooms.forEach((room, ri) => {
      const cx = ri * ROOM_GAP;
      let k = 0;
      for (const [type, cnt] of Object.entries(room)) {
        for (let c = 0; c < cnt; c++) {
          const ang = (k++ / 6) * Math.PI * 2;
          const boss = MONSTERS[type].boss;
          const home = boss ? { x: cx + 2, z: 0 } : { x: cx + 1 + Math.cos(ang) * 2.8, z: Math.sin(ang) * 2.8 };
          g.spawnMonster(type, d.i, home, 'room', { room: ri, home, boss, mult: boss ? 1 : 2.1 + 0.4 * d.i });
        }
      }
    });
  }

  enter(d, a) {
    const g = this.g;
    this.ensureInterior(d);
    g.scene.remove(a.model);
    d.scene.add(a.model);
    a.space = d.i;
    a.dungeonIdx = d.i;
    const idx = this.quest ? this.quest.party.indexOf(a) : 0;
    a.pos = { x: -7, z: (idx - 1.5) * 1.2 };
    a.path = null;
    a.goal = 'inside';
    a.target = null;
  }

  exit(a) {
    const g = this.g;
    const d = this.list[a.space];
    if (!d) return;
    d.scene.remove(a.model);
    g.scene.add(a.model);
    const f = this.front(d);
    a.space = 'world';
    a.pos = { x: f.x + (Math.random() - 0.5) * 2, z: f.z + (Math.random() - 0.5) * 2 };
    a.path = null;
    a.goal = 'idle';
    a.target = null;
    if (this.quest) this.quest.party = this.quest.party.filter((p) => p !== a);
  }

  onAdvDown(a) {
    if (this.quest) this.quest.party = this.quest.party.filter((p) => p !== a);
    this.list[a.space]?.scene?.remove(a.model);
    this.g.scene.add(a.model);
  }

  roomAlive(d, ri) { return this.g.monsters.some((m) => m.space === d.i && m.room === ri); }

  nextRoomX(d) {
    for (let ri = 0; ri < d.rooms; ri++) if (this.roomAlive(d, ri)) return ri * ROOM_GAP;
    return (d.rooms - 1) * ROOM_GAP;
  }

  progress(d) {
    let done = 0;
    for (let ri = 0; ri < d.rooms; ri++) if (d.scene && !this.roomAlive(d, ri)) done++;
    return done;
  }

  onRoomKill(m) {
    const g = this.g;
    const d = this.list[m.space];
    if (!d) return;
    if (!this.roomAlive(d, m.room) && m.room < d.rooms - 1) g.addNews(`공략대가 ${d.def.name}의 ${m.room + 1}번째 방을 정리했다.`, 'quest');
    if (m.boss) this.clear(d, m);
  }

  clear(d, boss) {
    const g = this.g;
    const q = this.quest;
    const inside = g.adv.list.filter((a) => a.state === 'alive' && a.space === d.i);
    const share = q && inside.length ? Math.floor(q.reward / inside.length) : 0;
    for (const a of inside) {
      a.wallet += share;
      a.fame += 4;
      a.discontent = Math.max(0, a.discontent - 0.5);
      g.adv.remember(a, `${d.def.name} 공략에 성공했다(+${share}금화)`);
      g.adv.say(a, '해냈다!', 3);
    }
    g.addNews(`공략대(${inside.map((a) => a.name).join(', ') || '…'})가 ${MONSTERS[boss.type].name}을(를) 쓰러뜨렸다! ${d.def.name}이(가) 무너져 사라진다.`, 'good');
    g.logEvent('dungeonClear', { id: d.def.id, party: inside.map((a) => a.name), share });
    d.state = 'cleared';
    d.collapseT = 0.001;
    d.exitT = 2.5;
    this.quest = null;
    for (const m of [...g.monsters]) if (m.space === d.i) g.removeMonster(m);
    const next = this.list.find((x) => x.state === 'locked');
    if (next) {
      next.openNight = g.nightCount + 1 + g.p.restDays;
      g.addNews(`정비할 시간이다. ${g.p.restDays + (g.phase === 'night' ? 0 : 1)}밤 뒤 ${next.def.name}의 잠금이 풀린다.`, 'warn');
    }
    g.checkVictory();
    g.ui.refresh();
  }

  update(dt) {
    const g = this.g;
    this.updateQuest(dt);
    this.updateCamps(dt);
    for (const d of this.list) {
      if (d.exitT > 0) {
        d.exitT -= dt;
        if (d.exitT <= 0) {
          for (const a of g.adv.list) if (a.state === 'alive' && a.space === d.i) this.exit(a);
          if (g.view.mode === 'interior' && g.view.d === d.i) g.setView({ mode: 'world' });
        }
      }
    }
  }

  // ---------- 그리기 ----------
  visuals(dt) {
    const g = this.g;
    for (const d of this.list) {
      const u = d.model.userData;
      if (d.state === 'locked') {
        const left = d.openNight == null ? 9 : d.openNight - g.nightCount;
        const urg = Math.max(0, Math.min(1, 1 - (left - 1) / 3));
        u.chainMat.emissiveIntensity = (0.95 - urg * 0.6) * (1 - urg * 0.5 * (Math.random() < urg * 0.3 ? 1 : 0));
      } else if (d.state === 'open') {
        u.glowMat.emissiveIntensity = 0.9 + Math.sin(g.t * 3) * 0.4 + (g.phase === 'night' ? 0.6 : 0);
      } else if (d.collapseT > 0 && d.collapseT < 4) {
        d.collapseT += dt * g.speed;
        const k = Math.min(1, d.collapseT / 3);
        d.model.position.y = g.hAt(d.body.x, d.body.z) - 0.3 - k * 3.2;
        d.model.rotation.z = Math.sin(d.collapseT * 30) * 0.03 * (1 - k);
        u.glowMat.emissiveIntensity = 1 - k;
        if (d.collapseT >= 3 && !d.grass) {
          d.grass = discMesh(5, 0x5a8a3e, 0.85);
          d.grass.position.set(d.body.x, g.hAt(d.body.x, d.body.z) + 0.05, d.body.z);
          g.scene.add(d.grass);
          g.world.addShake(0.5);
        }
      }
    }
  }

  camFor(d) {
    const g = this.g;
    const inside = g.adv.list.filter((a) => a.state === 'alive' && a.space === d.i);
    const tx = inside.length ? inside.reduce((s, a) => s + a.pos.x, 0) / inside.length + 2 : 0;
    d.camX += (tx - d.camX) * 0.05;
    const cam = d.cam;
    cam.aspect = g.world.width / g.world.height;
    cam.updateProjectionMatrix();
    cam.position.set(d.camX, 25, 20);
    cam.lookAt(d.camX, 0, 0);
    cam.updateMatrixWorld();
    // 픽셀아트를 켜면 원근 없이
    d.active = cam;
    if (g.world.pixelOn) { fitOrtho(d.ocam, cam, Math.hypot(25, 20), cam.aspect); d.active = d.ocam; }
    return d.active;
  }

  render(i) {
    const g = this.g;
    const d = this.list[i];
    if (!d?.scene) { g.world.render(); return; }
    const cam = this.camFor(d);
    cam.userData.snapDist = 32;
    g.world.renderScene(d.scene, cam);
  }

  mouse(i) {
    const g = this.g;
    const d = this.list[i];
    if (!d?.cam) return null;
    const rc = new THREE.Raycaster();
    rc.setFromCamera(g.world.ndc, d.active || d.cam);
    const p = new THREE.Vector3();
    if (!rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p)) return null;
    return { x: p.x, z: p.z };
  }

  project(i, pos, y = 1) {
    const g = this.g;
    const d = this.list[i];
    if (!d?.cam) return { visible: false };
    const v = new THREE.Vector3(pos.x, y, pos.z).project(d.active || d.cam);
    return { x: ((v.x + 1) / 2) * g.world.width, y: ((1 - v.y) / 2) * g.world.height, visible: v.z < 1 };
  }

  status(d) {
    const g = this.g;
    if (d.state === 'locked') return d.openNight == null ? (g.settlements ? `잠김 · ${g.settlements.lockText()}` : '잠김') : `잠김 · ${Math.max(0, d.openNight - g.nightCount)}밤 뒤 열림`;
    if (d.state === 'cleared') return '사라짐';
    if (this.quest?.d === d) return this.quest.state === 'recruit' ? `열림 · 의뢰 모집 중 (${this.quest.party.length}명)` : this.quest.state === 'travel' ? '열림 · 공략대 이동 중' : `공략 중 · 방 ${this.progress(d)}/${d.rooms}`;
    return d.scene ? `열림 · 방 ${this.progress(d)}/${d.rooms} 정리` : '열림 · 밤마다 마물';
  }
}

const A_JOIN = ['내가 가지!', '보상이 괜찮군. 끼워 줘.', '드디어 제대로 된 일이야.', '같이 가자고.'];
