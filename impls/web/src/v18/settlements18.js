import * as THREE from 'three';
import { SETTLEMENTS, MONSTERS, BUILDINGS, LORE } from './content18.js';
import { settlementModel, scorchModel, ruinModel } from './models18.js';

// P19 마물 거점(90번 5·7절): 커지는 거점, 밤 공격대와 오는 길, 낮의 싸움, 거점별 현상금, 무너지면 폐허.
// 거점의 중심(굴·천막·성문)은 움직이지 않는 마물(role 'core')로 둔다. 그래야 모험가·망루가 그대로 칠 수 있다.

const PARTY_CAP = [0, 3, 4, 4];
const JOIN = ['내가 가지!', '그 현상금, 내 몫이다.', '같이 가자고.', '드디어 제대로 된 일이야.'];

export class Settlements {
  constructor(g) {
    this.g = g;
    this.list = [];
    this.ruins = [];
    this.loreI = 0;
    this.skirmishT = 0;
    this.place();
  }

  // ---------- 놓기 ----------
  place() {
    const g = this.g;
    const ring = g.p.terrainRing || 30;
    const half = g.world.half;
    const plan = [];
    const n = g.p.settlementCounts || { den: 2, village: 3, fort: 2 };
    // 가까운 순서: 늑대 굴 → 고블린 촌락 → 오크 요새. 거리 띠 안에서 서로 떨어지게.
    const bands = { den: [ring + 16, ring + 46], village: [ring + 28, ring + 80], fort: [ring + 70, half - 16] };
    for (const type of ['den', 'village', 'fort']) for (let i = 0; i < n[type]; i++) plan.push(type);
    const avoid = g.dungeons.list.map((d) => d.pos);
    for (const type of plan) {
      const [r0, r1] = bands[type];
      let pos = null;
      for (let tries = 0; tries < 300 && !pos; tries++) {
        const a = g.rng() * Math.PI * 2;
        const r = r0 + g.rng() * (r1 - r0);
        let q = { x: Math.cos(a) * r, z: Math.sin(a) * r };
        if (Math.abs(q.x) > half - 10 || Math.abs(q.z) > half - 10) continue;
        q = g.terrain.nearestOpen(q.x, q.z);
        if (!q || g.terrain.blockedCircle(q, type === 'fort' ? 6 : 4)) continue;
        const minD = tries < 200 ? 40 : 28;
        if (this.list.some((s) => Math.hypot(s.pos.x - q.x, s.pos.z - q.z) < minD)) continue;
        if (avoid.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 30)) continue;
        pos = q;
      }
      if (pos) this.add(type, pos, (SETTLEMENTS[type].start ?? (type === 'den' ? 10 : type === 'village' ? 8 : 20)) + Math.floor(g.rng() * 10), true);
    }
  }

  add(type, pos, power, rich) {
    const g = this.g;
    const def = SETTLEMENTS[type];
    for (const nd of [...g.nodes]) if (Math.hypot(nd.pos.x - pos.x, nd.pos.z - pos.z) < (type === 'fort' ? 8 : 6)) g.removeNode(nd);
    const s = { id: `s${this.list.length}`, type, def, pos: { x: pos.x, z: pos.z }, power, state: 'active', bounty: null, core: null, guards: [], born: g.day };
    // 위험과 보상: 거점 둘레의 들판은 나무·돌이 많다
    if (rich) {
      for (const [kind, cnt, spread] of [['tree', 22, 5], ['rock', 12, 3.5], ['tree', 14, 4]]) {
        const a = g.rng() * Math.PI * 2;
        const r = 11 + g.rng() * 9;
        const cx = pos.x + Math.cos(a) * r;
        const cz = pos.z + Math.sin(a) * r;
        for (let i = 0; i < cnt; i++) {
          const q = { x: cx + (g.rng() - 0.5) * spread * 2, z: cz + (g.rng() - 0.5) * spread * 2 };
          if (Math.abs(q.x) > g.world.half - 4 || Math.abs(q.z) > g.world.half - 4) continue;
          if (Math.hypot(q.x - pos.x, q.z - pos.z) < 8 || g.terrain.blockedCircle(q, 0.7)) continue;
          if (g.nodes.some((o) => Math.hypot(o.pos.x - q.x, o.pos.z - q.z) < 1.5)) continue;
          g.addNode(kind, q);
        }
      }
    }
    const model = settlementModel(type);
    model.rotation.y = Math.atan2(-pos.x, -pos.z);
    const core = g.spawnMonster(def.core, 'world', pos, 'core', { settle: s, model, mult: 1 + power / 150, static: true });
    core.armor = MONSTERS[def.core].armor;
    s.core = core;
    s.model = model;
    this.list.push(s);
    this.topUp(s);
    return s;
  }

  active() { return this.list.filter((s) => s.state === 'active'); }

  guardsAlive(s) { return this.g.monsters.some((m) => m.settle === s && m.role === 'guard' && !m.dead); }

  // 지키는 무리를 세력에 맞게 채운다(새벽마다)
  topUp(s) {
    const g = this.g;
    const k = 1 + s.power / 100;
    const have = {};
    for (const m of g.monsters) if (m.settle === s && m.role === 'guard') have[m.type] = (have[m.type] || 0) + 1;
    for (const [type, v] of Object.entries(s.def.guard)) {
      let want = v * k;
      want = Math.floor(want) + (g.rng() < want % 1 ? 1 : 0);
      for (let i = have[type] || 0; i < want; i++) {
        const a = g.rng() * Math.PI * 2;
        const r = 2.5 + g.rng() * 3.5;
        const q = { x: s.pos.x + Math.cos(a) * r, z: s.pos.z + Math.sin(a) * r };
        if (g.terrain.blocked(q.x, q.z)) continue;
        g.spawnMonster(type, 'world', q, 'guard', { camp: s.pos, settle: s, mult: s.def.mult * (1 + s.power / 300) });
      }
    }
  }

  // ---------- 새벽 ----------
  onDayStart() {
    const g = this.g;
    this.clearRoutes();
    for (const s of this.active()) {
      s.power = Math.min(100, s.power + s.def.grow * (0.8 + g.rng() * 0.4));
      s.core.maxHp = MONSTERS[s.def.core].hp * (1 + s.power / 150);
      s.core.hp = Math.min(s.core.maxHp, s.core.hp + s.core.maxHp * 0.25);
      this.topUp(s);
    }
    // 세력이 가득 찬 고블린 촌락은 근처에 새 촌락을 세운다
    const villages = () => this.active().filter((s) => s.def.spread).length;
    for (const s of this.active()) {
      if (!s.def.spread || s.power < 85 || villages() >= (g.p.maxVillages || 5)) continue;
      let pos = null;
      for (let tries = 0; tries < 60 && !pos; tries++) {
        const a = g.rng() * Math.PI * 2;
        const r = 26 + g.rng() * 16;
        let q = { x: s.pos.x + Math.cos(a) * r, z: s.pos.z + Math.sin(a) * r };
        if (Math.abs(q.x) > g.world.half - 10 || Math.abs(q.z) > g.world.half - 10) continue;
        if (Math.hypot(q.x, q.z) < (g.p.terrainRing || 30) + 12) continue;
        q = g.terrain.nearestOpen(q.x, q.z);
        if (!q || g.terrain.blockedCircle(q, 4)) continue;
        if (this.list.some((o) => o.state === 'active' && Math.hypot(o.pos.x - q.x, o.pos.z - q.z) < 22)) continue;
        if (g.buildings.some((b) => Math.hypot(b.pos.x - q.x, b.pos.z - q.z) < 18)) continue;
        pos = q;
      }
      if (!pos) continue;
      s.power = 60;
      const ns = this.add('village', pos, 20, false);
      g.stats.newVillages = (g.stats.newVillages || 0) + 1;
      g.addNews(`${s.def.name}이(가) 넘쳐 근처에 새 ${ns.def.name}을(를) 세웠다. 오래 두면 거점이 늘어난다.`, 'bad');
      g.logEvent('settleSpread', { from: s.id, to: ns.id });
    }
    // 내 영역이 가까운 거점을 알린다
    for (const s of this.active()) {
      const d = this.nearBuilding(s);
      if (d < 30 && s.warnDay !== g.day) { s.warnDay = g.day; g.addNews(`${s.def.name}이(가) 마을 영역 가까이 있다(${Math.round(d)}). 낮에도 마물이 덤빈다.`, 'warn'); }
    }
  }

  nearBuilding(s) {
    let best = Infinity;
    for (const b of this.g.buildings) best = Math.min(best, Math.hypot(b.pos.x - s.pos.x, b.pos.z - s.pos.z));
    return best;
  }

  // ---------- 밤 공격대 ----------
  // 해질녘에 거점마다 공격대를 보낸다. 세력이 클수록 크다. 마을이 클수록 불빛을 보고 더 몰려온다.
  raids(n, glow) {
    const g = this.g;
    const out = [];
    if (n < (g.p.firstRaidNight || 2)) return out;
    for (const s of this.active()) {
      const k = (0.35 + s.power / 75) * s.def.raidK * glow * (n <= 2 ? 0.6 : 1);
      // 멀리 있는 거점은 내 영역이 가까워지거나 세력이 커져야 움직인다
      const near = this.nearBuilding(s);
      if (near > 95 && s.power < 45) continue;
      let i = 0;
      s.raidSize = 0;
      for (const [type, v] of Object.entries(s.def.raid)) {
        let cnt = v * k;
        cnt = Math.floor(cnt) + (g.rng() < cnt % 1 ? 1 : 0);
        for (let c = 0; c < cnt; c++) {
          const a = g.rng() * Math.PI * 2;
          out.push({ type, pos: { x: s.pos.x + Math.cos(a) * 3, z: s.pos.z + Math.sin(a) * 3 }, t: 1 + (i++) * 1.6 + g.rng(), mult: s.def.mult * (1 + s.power / 250), from: s.id });
          s.raidSize++;
        }
      }
      if (s.raidSize) this.showRoute(s);
    }
    return out;
  }

  // 오는 길: 마물이 실제로 따르는 흐름(가까운 건물로)을 그대로 따라가 붉게 그린다
  showRoute(s) {
    const g = this.g;
    if (g.flowDirty) { g.flowDirty = false; g.terrain.buildFlow(g.flowTargets()); }
    const pts = [];
    let p = { x: s.pos.x, z: s.pos.z };
    for (let i = 0; i < 500; i++) {
      pts.push(new THREE.Vector3(p.x, g.hAt(p.x, p.z) + 0.5, p.z));
      if (g.buildings.some((b) => Math.hypot(b.pos.x - p.x, b.pos.z - p.z) < b.r + 2)) break;
      const nx = g.terrain.flowNext(p.x, p.z);
      if (!nx || (Math.abs(nx.x - p.x) < 0.01 && Math.abs(nx.z - p.z) < 0.01)) break;
      p = nx;
    }
    if (pts.length < 2) return;
    // 굵은 붉은 화살표를 길을 따라 늘어놓는다(1픽셀 선은 멀리서 안 보였다)
    const marks = [];
    let acc = 0;
    for (let i = 1; i < pts.length; i++) {
      acc += pts[i].distanceTo(pts[i - 1]);
      if (acc < 4) continue;
      acc = 0;
      marks.push([pts[i], Math.atan2(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z)]);
    }
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.9); shape.lineTo(0.75, -0.5); shape.lineTo(0, -0.1); shape.lineTo(-0.75, -0.5); shape.lineTo(0, 0.9);
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(Math.PI);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff3a28, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide });
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, marks.length));
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const sc = new THREE.Vector3(2.3, 1, 2.3);
    marks.forEach(([p, a], i) => { q.setFromAxisAngle(up, a); m4.compose(p, q, sc); mesh.setMatrixAt(i, m4); });
    mesh.count = marks.length;
    mesh.renderOrder = 5;
    // 멀리서도 이어져 보이게 밝은 선을 함께
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xff6a50, transparent: true, opacity: 0.9, depthTest: false }));
    line.renderOrder = 5;
    mesh.add(line);
    g.scene.add(mesh);
    s.route = mesh;
  }

  clearRoutes() {
    for (const s of this.list) if (s.route) { this.g.scene.remove(s.route); s.route.geometry.dispose(); s.route.material.dispose(); s.route.children[0]?.geometry.dispose(); s.route = null; }
  }

  // ---------- 매 프레임 ----------
  update(dt) {
    const g = this.g;
    for (const s of this.list) if (s.bounty) this.updateBounty(s, dt);
    // 낮의 싸움: 내 건물이 거점 가까이(26 안) 있으면 작은 무리가 나와 가까운 건물을 친다
    if (g.phase === 'day') {
      this.skirmishT += dt;
      if (this.skirmishT >= 35) {
        this.skirmishT = 0;
        for (const s of this.active()) {
          const d = this.nearBuilding(s);
          if (d > 26) continue;
          const types = Object.keys(s.def.raid);
          const cnt = 1 + Math.floor(s.power / 45);
          for (let i = 0; i < cnt; i++) g.spawnMonster(types[i % types.length], 'world', { x: s.pos.x + (g.rng() - 0.5) * 3, z: s.pos.z + (g.rng() - 0.5) * 3 }, 'night', { mult: s.def.mult, from: s.id });
          if (s.skirmishSaid !== g.day) { s.skirmishSaid = g.day; g.addNews(`${s.def.name}에서 마물이 나와 가까운 건물을 친다.`, 'bad'); }
          g.stats.skirmishes = (g.stats.skirmishes || 0) + 1;
        }
      }
    }
  }

  visuals() {
    const g = this.g;
    const k = 1 - g.dayF;
    for (const s of this.list) {
      if (s.state !== 'active') continue;
      s.model.userData.fire.emissiveIntensity = 0.5 + k * 2.6 + Math.sin(g.t * 9 + s.pos.x) * 0.25 * k;
      if (s.route) s.route.material.opacity = 0.55 + Math.sin(g.t * 4) * 0.35;
    }
  }

  // ---------- 무너짐 ----------
  onCoreDown(s, killer) {
    const g = this.g;
    if (s.state !== 'active') return;
    s.state = 'cleared';
    s.clearedDay = g.day;
    for (const m of [...g.monsters]) if (m.settle === s) g.removeMonster(m);
    if (s.route) { g.scene.remove(s.route); s.route = null; }
    const sc = scorchModel(s.type === 'fort' ? 6 : 4);
    sc.position.set(s.pos.x, g.hAt(s.pos.x, s.pos.z) + 0.04, s.pos.z);
    g.scene.add(sc);
    g.world.addShake(0.5);
    // 현상금 나누기
    const b = s.bounty;
    const party = b ? b.party.filter((a) => a.state === 'alive') : [];
    const winners = party.length ? party : g.adv.list.filter((a) => a.state === 'alive' && a.space === 'world' && Math.hypot(a.pos.x - s.pos.x, a.pos.z - s.pos.z) < 25);
    const share = b && winners.length ? Math.floor(b.reward / winners.length) : 0;
    for (const a of winners) {
      a.wallet += share;
      a.fame += 3;
      a.discontent = Math.max(0, a.discontent - 0.4);
      g.adv.remember(a, `${s.def.name}을(를) 무너뜨렸다${share ? `(+${share}금화)` : ''}`);
      g.adv.say(a, share ? `무너뜨렸다! 현상금은 우리 거야.` : '무너뜨렸다!', 3);
    }
    for (const a of g.adv.list) if (a.bounty === s) { a.bounty = null; if (a.goal === 'quest' || a.goal === 'assault') { a.goal = 'idle'; a.decT = 0; } }
    if (b && !winners.length) g.res.gold += b.reward; // 받을 사람이 없으면 돌려받는다
    s.bounty = null;
    g.stats.settleCleared = g.stats.settleCleared || [];
    g.stats.settleCleared.push({ type: s.type, day: g.day, t: Math.round(g.t), bounty: !!b });
    g.addNews(`${winners.map((a) => a.name).join(', ') || '마을'}이(가) ${s.def.name}을(를) 무너뜨렸다! 그 자리에 옛 마을의 폐허가 드러났다. 🏚 표시를 눌러 되살린다.`, 'good');
    g.ui.toast(`${s.def.name}이(가) 무너졌다 · 폐허(🏚)를 눌러 싸게 되살리세요`);
    g.logEvent('settleCleared', { id: s.id, type: s.type, party: winners.map((a) => a.name), share });
    this.spawnRuins(s);
    this.checkLock();
    g.checkVictory();
    g.ui.refresh();
  }

  // ---------- 폐허 ----------
  spawnRuins(s) {
    const g = this.g;
    const types = s.def.ruins;
    types.forEach((type, i) => {
      let pos = null;
      for (let tries = 0; tries < 40 && !pos; tries++) {
        const a = (i / types.length) * Math.PI * 2 + g.rng() * 0.8;
        const r = 5 + g.rng() * 5;
        const q = { x: s.pos.x + Math.cos(a) * r, z: s.pos.z + Math.sin(a) * r };
        const br = BUILDINGS[type].r;
        if (g.terrain.blockedCircle(q, br + 0.4)) continue;
        if (this.ruins.some((o) => Math.hypot(o.pos.x - q.x, o.pos.z - q.z) < 4)) continue;
        if (g.buildings.some((o) => Math.hypot(o.pos.x - q.x, o.pos.z - q.z) < o.r + br + 1)) continue;
        pos = q;
      }
      if (!pos) return;
      for (const nd of [...g.nodes]) if (Math.hypot(nd.pos.x - pos.x, nd.pos.z - pos.z) < BUILDINGS[type].r + 1) g.removeNode(nd);
      const model = ruinModel(type);
      model.position.set(pos.x, g.hAt(pos.x, pos.z), pos.z);
      model.rotation.y = g.rng() * 6;
      g.scene.add(model);
      this.ruins.push({ id: `r${this.ruins.length}-${s.id}`, type, pos, model, from: s.id });
    });
  }

  restoreCost(r) {
    const c = this.g.costAt(r.type, r.pos);
    const out = {};
    for (const [k, v] of Object.entries(c)) out[k] = Math.ceil(v * 0.4);
    return out;
  }

  restore(r) {
    const g = this.g;
    if (g.phase === 'night') { g.ui.toast('밤에는 되살릴 수 없습니다'); return; }
    const cost = this.restoreCost(r);
    if (!g.canAfford(cost)) { g.ui.toast('자원이 모자랍니다'); return; }
    g.pay(cost);
    g.scene.remove(r.model);
    this.ruins.splice(this.ruins.indexOf(r), 1);
    const b = g.addBuilding(r.type, r.pos, false);
    b.progress = 0.4;
    b.restored = true;
    g.stats.ruinsRestored = (g.stats.ruinsRestored || 0) + 1;
    g.logEvent('restore', { type: r.type });
    g.addNews(`옛 마을의 ${BUILDINGS[r.type].name}을(를) 되살리기 시작했다.`, 'build');
    // 흔적: 가끔 옛 사람의 기록이 나온다
    const first = !g.stats.lore;
    if (this.loreI < LORE.length && (first || g.rng() < 0.45)) {
      const text = LORE[this.loreI++];
      g.stats.lore = (g.stats.lore || 0) + 1;
      g.addNews(`폐허에서 옛 사람의 기록이 나왔다. ${text}`, 'good');
      g.logEvent('lore', { i: this.loreI });
      g.ui.loreModal(text, this.lockText());
      this.checkLock();
    }
    if (g.selected?.ref === r) g.select(null);
    g.ui.refresh();
  }

  // ---------- 던전 잠금 ----------
  // 거점을 무너뜨리거나 옛 기록을 찾을 때마다 잠금이 약해진다. 다 약해지면 던전이 열린다(마지막 거점).
  lockProgress() { return this.list.filter((s) => s.state === 'cleared').length + (this.g.stats.lore || 0); }
  lockNeed() { return this.g.p.lockNeed || 5; }
  lockText() { return `던전 잠금 ${Math.min(this.lockNeed(), this.lockProgress())}/${this.lockNeed()} 약해짐`; }

  checkLock() {
    const g = this.g;
    for (const d of g.dungeons.list) {
      if (d.state !== 'locked' || d.openNight != null) continue;
      if (this.lockProgress() >= this.lockNeed()) {
        d.openNight = g.nightCount + 2;
        g.addNews(`${d.def.name}의 쇠사슬이 거의 끊어졌다. 이틀 밤 뒤 잠금이 풀린다. 이 땅의 마지막 거점이다.`, 'warn');
      }
    }
  }

  // ---------- 현상금 ----------
  canPost(s) {
    const g = this.g;
    if (!g.get('guild')) return { ok: false, why: '길드가 필요합니다' };
    if (s.state !== 'active') return { ok: false, why: '이미 무너졌습니다' };
    if (s.bounty) return { ok: false, why: '이미 현상금이 걸려 있습니다' };
    return { ok: true };
  }

  post(s, reward) {
    const g = this.g;
    const c = this.canPost(s);
    if (!c.ok) { g.ui.toast(c.why); return; }
    if (g.res.gold < reward) { g.ui.toast('금화가 모자랍니다'); return; }
    g.res.gold -= reward;
    s.bounty = { reward, party: [], state: 'recruit', t: 0, evalT: 0, asked: new Set() };
    g.stats.bounties = (g.stats.bounties || 0) + 1;
    g.addNews(`길드 게시판: "${s.def.name} 토벌, 현상금 ${reward}금화." 모험가들이 수군거린다.`, 'quest');
    g.logEvent('bountyPost', { id: s.id, type: s.type, reward });
    g.ui.refresh();
  }

  cancel(s) {
    const g = this.g;
    const b = s.bounty;
    if (!b || b.state !== 'recruit') return;
    g.res.gold += b.reward;
    for (const a of b.party) { a.goal = 'idle'; a.bounty = null; }
    s.bounty = null;
    g.addNews(`${s.def.name} 현상금을 거두었다.`, 'quest');
    g.ui.refresh();
  }

  willing(a, s, b) {
    const A = this.g.adv;
    let w = (b.reward / s.def.bounty) * 0.6;
    if (A.has(a, 'greedy')) w += 0.25;
    if (A.has(a, 'reckless')) w += 0.3;
    if (A.has(a, 'coward')) w -= 0.35;
    w += (a.lv - s.def.recLv) * 0.18;
    w -= (s.power / 100) * 0.25;
    w += b.party.filter((p) => (a.friends[p.id] || 0) >= 0.5).length * 0.25;
    if (a.fearOf === s.type) w -= 0.4;
    w -= a.fear * 0.5;
    w += a.fame * 0.02;
    return w;
  }

  free(a) {
    if (a.state !== 'alive' || a.space !== 'world' || a.bounty) return false;
    if (['leave', 'arrive', 'quest', 'assault', 'flee', 'inside', 'exit'].includes(a.goal)) return false;
    return a.hp / a.maxHp >= 0.6;
  }

  updateBounty(s, dt) {
    const g = this.g;
    const b = s.bounty;
    b.t += dt;
    for (const a of b.party) if (a.state !== 'alive' || a.bounty !== s || !['quest', 'assault'].includes(a.goal)) { if (a.bounty === s) a.bounty = null; }
    b.party = b.party.filter((a) => a.bounty === s);
    if (b.state === 'recruit') {
      b.evalT -= dt;
      if (b.evalT > 0) return;
      b.evalT = 1.5;
      const cap = PARTY_CAP[g.get('guild')?.lv || 1] || 3;
      for (const a of g.adv.list) {
        if (b.party.length >= cap) break;
        if (!this.free(a)) continue;
        const w = this.willing(a, s, b);
        if (w > 0.5) {
          b.party.push(a);
          if (a.inInn) g.adv.leaveInn(a);
          a.goal = 'quest';
          a.bounty = s;
          a.target = null;
          const tj = g.adv.has(a, 'reckless') ? 'reckless' : g.adv.has(a, 'greedy') && b.reward >= s.def.bounty ? 'greedy' : b.party.some((p) => p !== a && (a.friends[p.id] || 0) >= 0.5) ? '우정' : null;
          g.adv.say(a, tj === '우정' ? '친구가 간다면 나도 간다.' : JOIN[Math.floor(Math.random() * JOIN.length)], 2.6, tj);
        } else if (!b.asked.has(a.id)) {
          b.asked.add(a.id);
          const why = a.fearOf === s.type ? ['거긴 다시 안 가.', '기억'] : g.adv.has(a, 'coward') ? ['그런 데는 무서워서 못 가.', 'coward'] : a.lv < s.def.recLv ? [`나(Lv ${a.lv})한텐 아직 일러.`, null] : s.power > 60 ? [`${s.def.name}이(가) 너무 커졌어. 그 값엔 안 가.`, null] : w > 0.2 ? ['그 돈이면… 좀 더 생각해 보지.', null] : ['그 값엔 목숨 못 걸어.', null];
          g.adv.say(a, why[0], 2.8, why[1]);
        }
      }
      if (b.party.length === 1 && b.t > 40 && !b.aloneSaid) {
        b.aloneSaid = true;
        g.adv.say(b.party[0], '혼자서는 무리야. 누구 같이 갈 사람?', 3.5);
        g.addNews(`${s.def.name} 토벌대가 모이지 않는다(${b.party[0].name} 혼자). 현상금을 올리거나 모험가를 더 모아야 한다.`, 'warn');
      }
      if (b.party.length >= cap || (b.t > 25 && b.party.length >= 2)) {
        b.state = 'go';
        g.addNews(`토벌대(${b.party.map((a) => a.name).join(', ')})가 ${s.def.name}(으)로 떠난다.`, 'quest');
        g.logEvent('bountyGo', { id: s.id, party: b.party.map((a) => ({ n: a.name, c: a.cls, lv: a.lv })) });
      }
      return;
    }
    // 떠난 뒤: 모두 빠지면(쓰러지거나 도망) 물러난 것
    if (!b.party.length) {
      g.stats.bountyFails = (g.stats.bountyFails || 0) + 1;
      b.state = 'recruit';
      b.t = 0;
      b.asked = new Set();
      b.aloneSaid = false;
      g.addNews(`토벌대가 ${s.def.name}에서 물러났다. 현상금(${b.reward}금화)은 아직 걸려 있다.`, 'warn');
      g.logEvent('bountyRetreat', { id: s.id });
    }
  }

  status(s) {
    if (s.state === 'cleared') return '무너짐';
    const b = s.bounty;
    const pw = `세력 ${Math.round(s.power)}`;
    if (!b) return pw;
    if (b.state === 'recruit') return `${pw} · 현상금 ${b.reward} 모집 ${b.party.length}명`;
    return `${pw} · 토벌대 ${b.party.length}명 ${b.party.some((a) => a.goal === 'assault') ? '싸우는 중' : '가는 중'}`;
  }
}
