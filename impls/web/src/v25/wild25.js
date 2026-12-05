import * as THREE from 'three';
import { Wild } from '../v21/wild21.js';
import { wolfModel, humanoid, settlementModel, mat } from '../v18/models18.js';
import { LIGHT, DAY, WOLF, ELITE } from '../v21/content21.js';
import { Z25, ETER25, WAVE25 } from './content25.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const DIR = ['동', '남동', '남', '남서', '서', '북서', '북', '북동'];
const dirName = (from, to) => DIR[((Math.round(Math.atan2(to.z - from.z, to.x - from.x) / (Math.PI / 4)) % 8) + 8) % 8];

// P25 적: 처음엔 굴이 없다. ① 지도 가장자리 길목에서 계속 온다(낮 작은 무리 · 밤 큰 무리, 날마다 커짐)
// ② 2일째부터 소굴이 아무 데나 생겨 30초마다 무리를 마을로 보낸다. 병력으로 무너뜨리면 보상.
// this.dens = 소굴 목록(Town21 코드가 dens를 그대로 쓴다).
export class Wild25 extends Wild {
  constructor(g) {
    super(g);
    this.st = g.stage;
    this.packT = 8;
    this.darkT = 10;
    this.darkPacks = 0;
    this.packs = 0;
    this.nightSent = false;
    this.lairNext = DAY; // 2일째 새벽부터
    this.lairId = 0;
    this.stat = { packs: 0, darkPacks: 0, nightPacks: 0, foesCame: 0, lairsMade: 0, lairsDown: 0, lairRaids: 0, reward: { wood: 0, stone: 0, eteron: 0 } };
  }

  get lairs() { return this.dens; }
  start() { /* 처음엔 굴이 없다 */ }

  // ---------- 적 하나 ----------
  spawnFoe(at, elite = false, state = 'raid', den = null) {
    const g = this.g;
    const st = this.st;
    const spec = elite ? st.elite : st.foe;
    const base = elite ? ELITE : WOLF;
    const grow = 1 + 0.06 * (g.day - 1);
    let model;
    if (spec.kind === 'wolf') model = wolfModel({ color: spec.color, scale: elite ? 1.5 : 0.95 });
    else model = humanoid({ skin: spec.skin, shirt: spec.shirt, pants: spec.pants, weapon: spec.weapon === 'none' ? null : spec.weapon, scale: spec.scale });
    const pos = g.terrain.nearestOpen(at.x + (g.rng() - 0.5) * 4, at.z + (g.rng() - 0.5) * 4);
    model.position.set(pos.x, g.hAt(pos.x, pos.z), pos.z);
    g.scene.add(model);
    const hp = Math.round(base.hp * st.k * grow * (spec.slow ? 1.5 : 1));
    const w = {
      pos, model, den, elite, hp, maxHp: hp, bite: base.bite * st.k, bldBite: base.bldBite * st.k * (spec.fenceK || 1),
      state, cd: 0, moving: 0, act: 0, speed: base.speed * (spec.slow || 1), name: spec.name, icon: spec.icon, body: elite ? 0.75 : 0.5,
    };
    if (spec.kind !== 'wolf') model.userData.humanoid = true;
    // 지역 특성
    const tr = st.trait || {};
    if (tr.kind === 'fast') w.speed *= tr.speed;
    if (tr.kind === 'sapper' && !elite && g.rng() < tr.share) {
      w.sapper = true;
      w.bldBite *= tr.bld;
      w.name = `횃불 ${spec.name}`;
      w.icon = '🔥';
      const torch = new THREE.Group();
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 5), mat(0x5a3a20));
      stick.position.y = 0.45;
      const fire = new THREE.Mesh(new THREE.SphereGeometry(0.16, 7, 5), new THREE.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff6a10, emissiveIntensity: 1.6 }));
      fire.position.y = 0.95;
      torch.add(stick, fire);
      torch.position.set(0.45, 0.6, 0);
      model.add(torch);
    }
    this.wolves.push(w);
    return w;
  }

  // ---------- 보스(지역 마지막 날 해 질 녘) ----------
  spawnBoss() {
    const g = this.g;
    const B = this.st.boss;
    if (!B || this.boss) return null;
    const gi = Math.floor(g.rng() * 99);
    const at = this.gateAt(gi);
    const model = B.kind === 'wolf' ? wolfModel({ color: B.color, scale: B.scale }) : humanoid({ skin: B.skin, shirt: B.shirt, pants: B.pants, weapon: B.weapon, scale: B.scale });
    const pos = g.terrain.nearestOpen(at.x, at.z);
    model.position.set(pos.x, g.hAt(pos.x, pos.z), pos.z);
    g.scene.add(model);
    if (B.kind !== 'wolf') model.userData.humanoid = true;
    const w = { pos, model, den: null, elite: false, boss: true, hp: B.hp, maxHp: B.hp, bite: B.slam, bldBite: B.bld, state: 'raid', cd: 2, moving: 0, act: 0, speed: B.speed, name: B.name, icon: B.icon, body: B.body };
    this.wolves.push(w);
    this.boss = w;
    // 호위
    for (let i = 0; i < 4 + this.g.day; i++) this.spawnFoe(at, i < 2);
    const where = dirName(g.manor.pos, at);
    g.logEvent('boss', { stage: this.st.id, hp: B.hp, gate: where });
    g.addNews(`${B.icon} ${B.name}(이) ${where}쪽 길목에 나타났다! 쓰러뜨리면 지역 클리어.`, 'bad');
    g.ui?.alert?.(`${B.icon} 보스 ${B.name} · ${where}쪽에서 온다 · 쓰러뜨리면 클리어`);
    return w;
  }

  // 보스: 영주관으로 걸어가되 곁의 병사·시민에게 돌아서 덤비고, 2초마다 둘레(몸 + 2m)를 내리친다(사람 · 건물 · 울타리)
  bossAI(w, dt) {
    const g = this.g;
    const P = g.people;
    w.moving = 0;
    if (w.act > 0) w.act = Math.max(0, w.act - dt * 1.5);
    w.cd -= dt;
    const m = g.manor;
    if (!m) return;
    const R = (w.body || 3) + 2; // 내리치는 둘레(몸 둘레 + 2m)
    // 곁(몸 + 6m)에 병사·시민이 있으면 그쪽으로 돌아서 덤빈다
    let prey = null;
    let pd = (w.body || 3) + 6;
    for (const c of P.list) { if (!c.model.visible) continue; const d = dist(c.pos, w.pos); if (d < pd) { pd = d; prey = c; } }
    const near = P.list.some((c) => c.model.visible && dist(c.pos, w.pos) < R) || g.buildings.some((b) => !b.ruined && b.done && dist(b.pos, w.pos) < b.r + R) || g.fence.segs.some((q) => q.built && q.hp > 0 && dist(q.pos, w.pos) < R);
    if (near && w.cd <= 0) {
      w.cd = 2.5;
      w.act = 1;
      // 한 번 내리치면 가장 가까운 셋까지만 맞는다(병사 무리를 한꺼번에 쓸지 않게)
      const hit = P.list.filter((c) => c.model.visible && dist(c.pos, w.pos) < R).sort((x, y) => dist(x.pos, w.pos) - dist(y.pos, w.pos)).slice(0, 3);
      for (const c of hit) P.hurt(c, w.bite, w.name);
      for (const b of g.buildings) if (!b.ruined && b.done && dist(b.pos, w.pos) < b.r + R) g.damage(b, w.bldBite);
      for (const q of g.fence.segs) if (q.built && q.hp > 0 && dist(q.pos, w.pos) < R) g.damageSeg(q, w.bldBite);
      g.shake?.(0.4);
    }
    if (prey) {
      if (pd > R - 1) P.moveTo(w, prey.pos.x, prey.pos.z, R - 1.2, w.speed, dt);
      w.face = Math.atan2(prey.pos.x - w.pos.x, prey.pos.z - w.pos.z);
    } else if (dist(m.pos, w.pos) > m.r + R - 1) P.moveTo(w, m.pos.x, m.pos.z, m.r + R - 1.5, w.speed, dt);
    else w.face = Math.atan2(m.pos.x - w.pos.x, m.pos.z - w.pos.z);
  }

  wolfAI(w, dt) {
    if (w.boss) { this.bossAI(w, dt); return; }
    if (!w.sapper || w.state !== 'raid') return super.wolfAI(w, dt);
    // 횃불 고블린: 사람을 노리지 않고 건물(울타리를 뚫고)로 간다
    const P = this.g.people;
    const L = P.list;
    P.list = [];
    try { return super.wolfAI(w, dt); } finally { P.list = L; }
  }

  // 길목(지도 가장자리)에서 조금 안쪽
  gateAt(i) {
    const G = this.g.terrain.gates || [];
    if (!G.length) { const h = this.g.world.half - 4; return { x: h, z: 0 }; }
    const q = G[((i % G.length) + G.length) % G.length];
    const half = this.g.world.half;
    const k = (half - 5) / Math.max(Math.abs(q.x), Math.abs(q.z), 1);
    return this.g.terrain.nearestOpen(q.x * k, q.z * k);
  }

  // 날이 갈수록 계속 커진다(낮 무리는 그날 온 수만큼도 조금씩)
  packSize(night) {
    const g = this.g;
    const st = this.st;
    if (night) return Math.round((3 + g.day * 1.4) * (0.8 + 0.2 * st.k));
    return Math.min(16, 1 + Math.floor((g.day - 1) * 0.6 + (this.packsToday || 0) * 0.12));
  }

  // 무리 간격도 날마다 짧아진다
  dayEvery() { return Math.max(WAVE25.dayMin, (this.g.p.packEvery ?? 10) - (this.g.day - 1) * WAVE25.dayShrink); }
  darkEvery() { return Math.max(WAVE25.darkMin, (this.g.p.darkEvery ?? 7) - (this.g.day - 1) * WAVE25.darkShrink); }

  // 쉬는 때: 새벽 뒤 정비 시간 · 4일마다 고요한 낮(낮 무리 없음, 밤은 온다)
  calm() {
    const g = this.g;
    if (g.tod >= LIGHT) return null;
    if (g.day % WAVE25.quietEvery === 0) return { kind: 'quiet', left: LIGHT - g.tod };
    if (g.tod < WAVE25.dawnCalm) return { kind: 'dawn', left: WAVE25.dawnCalm - g.tod };
    return null;
  }

  // night: 해질녘 큰 무리(엘리트 함께) · dark: 밤 동안 이어지는 무리(낮보다 많고 두 번에 한 번 엘리트) · 아니면 낮 무리
  sendPack(night, dark = false) {
    const g = this.g;
    const G = g.terrain.gates || [];
    const quiet = night && g.day % WAVE25.quietEvery === 0;
    const n = Math.round((dark ? this.packSize(false) + 1 : this.packSize(night)) * (quiet ? WAVE25.quietNight : 1));
    const gates = night ? [Math.floor(g.rng() * 99), Math.floor(g.rng() * 99) + 1] : [Math.floor(g.rng() * 99)];
    const elites = night ? Math.min(4, 1 + Math.floor((g.day - 1) / 2)) : dark ? (this.darkPacks++ % 2 === 1 ? 1 : 0) : this.packs > 0 && this.packs % 6 === 0 ? 1 : 0;
    const where = [];
    for (let k = 0; k < gates.length; k++) {
      const at = this.gateAt(gates[k]);
      where.push(dirName(g.manor.pos, at));
      const m = Math.ceil(n / gates.length);
      for (let i = 0; i < m; i++) this.spawnFoe(at, false);
      for (let i = 0; i < Math.ceil(elites / gates.length) && k * Math.ceil(elites / gates.length) + i < elites; i++) this.spawnFoe(at, true);
    }
    this.stat.foesCame += n + elites;
    const st = this.st;
    const who = `${st.foe.icon}${st.foe.name} ${n}${elites ? ` · ${st.elite.icon}${st.elite.name} ${elites}` : ''}`;
    if (night) {
      this.stat.nightPacks++;
      g.stats.raids++;
      g.addNews(`🌙 ${g.day}일째 밤: ${[...new Set(where)].join(' · ')}쪽 길목에서 ${who}(이) 몰려온다.`, 'bad');
      g.ui?.alert?.(`🌙 ${who} · ${[...new Set(where)].join('·')}쪽에서`);
    } else {
      this.packs++;
      if (!dark) this.packsToday = (this.packsToday || 0) + 1;
      this.stat[dark ? 'darkPacks' : 'packs']++;
      // 자주 오므로 소식은 20초에 한 번만
      if (g.t - (this.packNewsT ?? -99) >= 20 || elites) { this.packNewsT = g.t; g.addNews(`${dark ? '🌙' : '☀'} ${where[0]}쪽 길목에서 ${who}(이) 온다.`, 'bad'); }
      if (this.packs === 1) g.ui?.alert?.(`☀ 가장자리 길목에서 적이 온다 · ${G.length}곳`);
    }
    g.logEvent('pack', { night, n, elites, gates: where });
  }

  // ---------- 소굴 ----------
  lairModel() {
    const t = this.st.lair.model;
    if (t !== 'grave') return settlementModel(t);
    const grp = new THREE.Group();
    const stone = mat(0x8a8a90);
    const dirt = mat(0x3a3428);
    const rnd = this.g.rng;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rnd();
      const r = 1.2 + rnd() * 2.6;
      const h = 0.7 + rnd() * 0.6;
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.6, h, 0.18), stone);
      s.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
      s.rotation.y = rnd() * 0.6;
      s.rotation.z = (rnd() - 0.5) * 0.4;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 1.2), dirt);
      m.position.set(s.position.x + Math.sin(a) * 0.6, 0.06, s.position.z - Math.cos(a) * 0.6);
      grp.add(s, m);
    }
    const tree = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 3.2, 5), mat(0x2a2420));
    tree.position.set(0, 1.6, 0);
    tree.rotation.z = 0.15;
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.1, 1.6, 4), mat(0x2a2420));
    br.position.set(0.5, 2.6, 0);
    br.rotation.z = -0.9;
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshStandardMaterial({ color: 0x103020, emissive: 0x60ffa0, emissiveIntensity: 0.7 }));
    glow.position.set(-0.6, 0.4, 0.8);
    grp.add(tree, br, glow);
    return grp;
  }

  lairSpot() {
    const g = this.g;
    const m = g.manor.pos;
    const half = g.world.half - 7;
    const T = g.terr;
    for (let k = 0; k < 300; k++) {
      const p = g.terrain.nearestOpen((g.rng() * 2 - 1) * half, (g.rng() * 2 - 1) * half);
      if (Math.abs(p.x) > half || Math.abs(p.z) > half || g.terrain.blockedCircle(p, 3)) continue;
      if (dist(p, m) < 30 + Math.min(10, k * 0.1)) continue;
      if (T && g.inCircles(g.territory(), p, 10)) continue;
      if (this.dens.some((d) => dist(d.pos, p) < 22)) continue;
      return p;
    }
    return null;
  }

  addLair() {
    const g = this.g;
    const pos = this.lairSpot();
    if (!pos) return null;
    const model = this.lairModel();
    model.scale.setScalar(0.75);
    model.position.set(pos.x, g.hAt(pos.x, pos.z), pos.z);
    g.scene.add(model);
    for (const n of [...g.nodes]) if (dist(n.pos, pos) < 3.5) g.removeNode(n);
    const L = this.st.lair;
    const id = ++this.lairId;
    const hp = Math.round(200 * this.st.k * (1 + 0.08 * (g.day - 1)));
    const d = { id, pos, model, name: `${L.name} ${id}`, icon: L.icon, hp, maxHp: hp, sendT: 20 + g.rng() * 10, lair: true, born: g.day };
    this.dens.push(d);
    const guards = 2 + Math.floor(g.day / 3);
    for (let i = 0; i < guards; i++) this.spawnFoe(pos, false, 'roam', d);
    if (g.day >= 4) this.spawnFoe(pos, true, 'roam', d);
    this.stat.lairsMade++;
    g.terrKey = '';
    const where = dirName(g.manor.pos, pos);
    g.addNews(`${L.icon} ${where}쪽에 ${L.name}(이) 생겼다(${Math.round(dist(pos, g.manor.pos))}m). ${Math.round((g.p.lairEvery ?? 30) / (g.tempo || 1))}초마다 무리를 보낸다 · 무너뜨리면 보상.`, 'bad');
    g.ui?.alert?.(`${L.icon} ${where}쪽에 ${L.name}(이) 생겼다`);
    g.logEvent('lair', { id, x: Math.round(pos.x), z: Math.round(pos.z), day: g.day });
    return d;
  }

  reward() {
    const s = this.g.stageI + 1;
    return { wood: 40 * s, stone: 25 * s, eteron: ETER25.lair * s };
  }

  destroyLair(d, by) {
    const g = this.g;
    const i = this.dens.indexOf(d);
    if (i < 0) return;
    this.dens.splice(i, 1);
    g.scene.remove(d.model);
    const rub = this.st.lair.model === 'grave' ? this.lairModel() : settlementModel(this.st.lair.model);
    rub.scale.setScalar(0.45);
    rub.position.set(d.pos.x, g.hAt(d.pos.x, d.pos.z) - 0.4, d.pos.z);
    rub.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.35); if (o.material.emissive) o.material.emissiveIntensity = 0; } });
    g.scene.add(rub);
    d.dead = true;
    for (const w of this.wolves) if (w.den === d) { w.state = 'raid'; w.den = null; }
    const R = this.reward();
    g.stock.wood += R.wood;
    g.stock.stone += R.stone;
    g.rise?.add(R.eteron);
    g.ui?.popAt?.(d.pos, `💥 ✨+${R.eteron}`, "eter big");
    this.stat.lairsDown++;
    this.stat.reward.wood += R.wood; this.stat.reward.stone += R.stone; this.stat.reward.eteron += R.eteron;
    g.terrKey = '';
    g.logEvent('lairDown', { id: d.id, by: by?.name });
    g.addNews(`💥 ${d.name}(을) 무너뜨렸다! 보상 🪵${R.wood} 🪨${R.stone} ✨${R.eteron}`, 'good');
    g.ui?.alert?.(`💥 ${d.name} 무너뜨림 · 🪵${R.wood} 🪨${R.stone} ✨${R.eteron}`);
    g.ui?.refresh();
  }

  hurtLair(d, dmg, by) {
    if (d.dead) return;
    d.hp -= dmg;
    d.hitT = 0.2;
    // 맞으면 지키던 무리가 덤빈다
    for (const w of this.wolves) if (w.den === d && w.state === 'roam') { w.state = 'hunt'; w.huntT = 10; }
    if (d.hp <= 0) this.destroyLair(d, by);
  }

  hurtWolf(w, dmg, by) {
    if (!this.wolves.includes(w)) return false;
    w.hp -= dmg;
    w.hitT = 0.15;
    if (w.state === 'roam') { w.state = 'hunt'; w.huntT = 8; }
    if (w.hp > 0) return false;
    const g = this.g;
    g.scene.remove(w.model);
    this.wolves.splice(this.wolves.indexOf(w), 1);
    if (w.boss) {
      this.boss = null;
      g.stats.bossKilled = (g.stats.bossKilled || 0) + 1;
      g.logEvent('bossDown', { stage: this.st.id, by: by?.name });
      g.addNews(`👑 ${w.name}(을) 쓰러뜨렸다!`, 'good');
      g.ui?.popAt?.(w.pos, `👑 ${w.name} 쓰러짐`, 'eter big');
      g.bossDown?.();
      return true;
    }
    // 망자: 절반은 뼈로 남았다가 다시 선다(한 번)
    const tr = this.st.trait || {};
    if (tr.kind === 'revive' && !w.revived && !w.elite && g.rng() < tr.chance) {
      const bones = new THREE.Group();
      for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 4), mat(0xe8e0c8)); b.position.set((g.rng() - 0.5) * 0.5, 0.06, (g.rng() - 0.5) * 0.5); b.rotation.set(Math.PI / 2, g.rng() * 3, 0); bones.add(b); }
      bones.position.set(w.pos.x, g.hAt(w.pos.x, w.pos.z), w.pos.z);
      g.scene.add(bones);
      (this.rises ||= []).push({ pos: { ...w.pos }, t: tr.delay, bones });
    }
    g.stats.wolvesKilled++;
    g.rise?.onKill(w);
    if (w.elite) { g.stats.elitesKilled++; g.addNews(`${w.icon} ${w.name}(을) 쓰러뜨렸다${by?.name ? `(${by.name})` : ''}.`, 'good'); }
    if (g.selected?.ref === w) g.select(null);
    return true;
  }

  onDawn() {
    // 가장자리 무리는 돌아갈 곳이 없다: 계속 친다. 소굴 무리만 돌아간다
    for (const w of this.wolves) if (w.state === 'raid' && w.den && !w.den.dead && w.lairRaid) w.state = 'return';
    this.nightSent = false;
    this.packsToday = 0;
    this.packT = Math.min(this.packT, 3);
  }

  // ---------- 매 프레임 ----------
  update(dt) {
    const g = this.g;
    const tod = g.tod;
    const dark = tod >= LIGHT;
    // 낮: 쉬지 않고 작은 무리(packEvery초마다) · 해 지면 큰 무리(엘리트 함께) · 밤 동안: 더 자주, 더 많이
    const calm = this.calm();
    if (!dark && !calm) {
      this.packT -= dt;
      if (this.packT <= 0) { this.packT = this.dayEvery(); this.sendPack(false); }
    }
    if (calm && calm.kind !== this.calmKind) {
      this.calmKind = calm.kind;
      if (calm.kind === 'quiet') { g.addNews(`🕊 ${g.day}일째는 고요한 낮: 길목이 조용하다. 밤엔 더 크게 온다 · 정비하거나 소굴을 치자.`, 'good'); g.ui?.alert?.('🕊 고요한 낮 · 밤까지 길목이 조용하다'); }
      else g.addNews('☕ 정비 시간: 잠깐 길목이 조용하다.', 'good');
    }
    if (!calm) this.calmKind = null;
    if (dark && !this.nightSent) {
      this.nightSent = true;
      this.darkT = this.darkEvery();
      this.sendPack(true);
      if (g.day >= (g.p.daysToWin || 5) && !this.bossSent) { this.bossSent = true; this.spawnBoss(); }
    }
    if (dark && this.nightSent) {
      this.darkT -= dt;
      if (this.darkT <= 0) { this.darkT = this.darkEvery(); this.sendPack(false, true); }
    }
    // 소굴: 2일째부터 하루 반마다 하나(최대 3)
    if (g.t >= this.lairNext) {
      this.lairNext = g.t + DAY * 1.5;
      if (this.dens.length < 3) this.addLair();
    }
    // 다시 일어나는 해골
    if (this.rises?.length) {
      for (const r of this.rises) {
        r.t -= dt;
        if (r.t > 0) continue;
        g.scene.remove(r.bones);
        const w = this.spawnFoe(r.pos, false);
        w.hp = w.maxHp = Math.round(w.maxHp * 0.5);
        w.revived = true;
        w.name = `일어난 ${w.name}`;
        this.stat.revived = (this.stat.revived || 0) + 1;
      }
      this.rises = this.rises.filter((r) => r.t > 0);
    }
    for (const d of this.dens) {
      if (d.hitT > 0) d.hitT -= dt;
      d.sendT -= dt;
      if (d.sendT > 0) continue;
      d.sendT = g.p.lairEvery ?? 30;
      const n = 1 + Math.floor(g.day / 3);
      for (let i = 0; i < n; i++) { const w = this.spawnFoe(d.pos, false, 'raid', d); w.lairRaid = true; }
      this.stat.lairRaids++;
      if (g.t - (this.lastLairNews || -99) > 30) { this.lastLairNews = g.t; g.addNews(`${d.icon} ${d.name}에서 ${this.st.foe.icon}${n}(이) 마을로 나왔다.`, 'warn'); }
    }
    // 영주관 쇠뇌 · 망루
    const m = g.manor;
    this.manorCd = (this.manorCd || 0) - dt;
    if (m && this.manorCd <= 0) {
      const w = this.nearestWolf(m.pos, g.p.manorRange ?? 12);
      if (w) { this.manorCd = 1.3; g.shot({ x: m.pos.x, z: m.pos.z }, w.pos, 0xffe0a0); this.hurtWolf(w, g.p.manorDmg ?? 12); }
    }
    for (const t of g.buildings) {
      if (t.type !== 'tower' || !t.done || t.ruined) continue;
      t.cd = (t.cd || 0) - dt;
      if (t.cd > 0) continue;
      const w = this.nearestWolf(t.pos, 16);
      if (w) { t.cd = g.p.towerCd25 ?? 1.2; g.shot({ x: t.pos.x, z: t.pos.z }, w.pos, 0xffd0a0); this.hurtWolf(w, g.p.towerDmg ?? 11); }
    }
    for (const w of [...this.wolves]) {
      if ((w.state === 'return' || w.state === 'roam') && (!w.den || w.den.dead)) { w.state = 'raid'; w.den = null; }
      if (w.state === 'hunt' && !w.den) w.state = 'raid';
      this.wolfAI(w, dt);
    }
    for (const w of this.wolves) if (w.hitT > 0) w.hitT -= dt;
  }

  // 소굴 이름표 정보
  lairInfo(d) {
    const ws = this.wolves.filter((w) => w.den === d && w.state !== 'raid');
    return { n: ws.filter((w) => !w.elite).length, e: ws.filter((w) => w.elite).length };
  }

  nextPackIn() { return Math.max(0, this.packT); }
  nextLairIn() { return this.dens.length >= 3 ? null : Math.max(0, this.lairNext - this.g.t); }
}
