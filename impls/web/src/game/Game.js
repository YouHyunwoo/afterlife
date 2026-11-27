import * as THREE from 'three';
import { World } from './world.js';
import * as M from './meshes.js';
import { BUILDINGS, TREE, REWARDS } from './content.js';
import { Metrics } from './metrics.js';
import { UI } from './ui.js';
import { ChainSystem } from './chain.js';
import { Frenzy } from './frenzy.js';
import { Hands } from './hands.js';
import { Awaken } from './awaken.js';
import { DayEvents } from './events.js';
import { Thieves } from './thief.js';
import { AutoHand } from './autohand.js';
import { Juice } from './juice.js';
import { Defense, LINES } from './defense.js';
import { Troops } from './troops.js';
import { Powers } from './powers.js';
import * as sfx from './sfx.js';
import { mulberry32 } from './rng.js';
import { fmt } from './util.js';

const PRIORITY = { enemy: 0, repair: 1, build: 2, resource: 3 };

export class Game {
  constructor(root, protoId, proto, params, variant) {
    this.root = root;
    this.protoId = protoId;
    this.proto = proto;
    this.f = proto.features;
    this.p = params;
    this.variant = variant;
    this.questions = proto.questionsBy?.[variant] || proto.questions;
    this.rng = mulberry32(this.p.seed);
    this.world = new World(root, this.p.mapSize);
    this.scene = this.world.scene;

    this.t = 0;
    this.secTimer = 0;
    this.phase = 'day';
    this.day = 1;
    this.dayTimer = this.p.dayLength;
    this.dayFactor = 1;
    this.dayTarget = 1;
    this.paused = false;
    this.ended = false;

    this.res = { wood: this.p.startWood, stone: this.p.startStone, ether: this.p.startEther };
    this.xp = 0;
    this.level = 0;
    this.levels = {};
    this.bonus = { power: 0, radius: 0, multi: 0, wave: 0, cores: 0 };

    this.resources = [];
    this.buildings = [];
    this.enemies = [];
    this.citizens = [];
    this.effects = [];
    this.respawnQueue = [];
    this.nodeCount = 0;
    this.townhall = null;
    this.placing = null;
    this.night = null;

    this.inputMode = this.p.startHold ? 'hold' : this.p.inputMode || 'sweep';
    this.cursor = { pos: new THREE.Vector3(), timer: this.p.interval, last: null, down: false, clickQueued: false, chargeStep: -1 };

    this.metrics = new Metrics();
    if (this.p.days) this.metrics.lastDay = this.p.days;
    this.chain = new ChainSystem(this);
    this.frenzy = new Frenzy(this);
    this.juice = new Juice(this);
    this.hands = new Hands(this);
    this.awaken = new Awaken(this);
    this.events = new DayEvents(this);
    this.thieves = new Thieves(this);
    this.autoHand = new AutoHand(this);
    this.defense = new Defense(this);
    this.troops = new Troops(this);
    this.powers = new Powers(this);
    this.raidTimes = [];
    this.recompute();
    this.buildCursor();
    this.spawnInitialResources();
    this.spawnPreset();
    this.ui = new UI(this);
    this.autoHand.build();
    this.bindInput();
    this.hands.start();

    if (this.f.night && this.f.startAtNight) {
      this.metrics.days.push({ day: 1, start: 0 });
      this.startNight();
      this.dayFactor = 0;
    } else {
      this.startDay(1);
    }
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ---------- 수치 ----------
  lv(id) { return this.levels[id] || 0; }

  count(type) { return this.buildings.filter((b) => b.built && b.type === type).length; }

  // 같은 건물의 효과는 완공된 수만큼 더해진다.
  stackMult(type) { return 1 + this.perOf(type) * this.count(type); }

  perOf(type) { return type === 'altar' && this.p.altarPer ? this.p.altarPer : BUILDINGS[type].per; }

  recompute() {
    const p = this.p;
    // 생산 건물을 쓰는 판에서는 손의 채집량이 생산 건물 수에 조금만 따라간다.
    const prodN = this.count('lumber') + this.count('quarry');
    const workshopMult = p.prod ? 1 + p.handWorkPer * prodN : this.stackMult('workshop');
    this.s = {
      radius: p.radius * (1 + 0.12 * this.lv('radius') + this.bonus.radius),
      interval: Math.max(0.25, p.interval * (1 - 0.08 * this.lv('speed'))),
      power: (p.power + this.lv('power') + this.bonus.power) * (p.startHold && this.inputMode === 'hold' ? p.holdMult : 1),
      maxTargets: p.maxTargets + this.lv('multi') + this.bonus.multi,
      gatherMult: workshopMult * (1 + 0.15 * this.lv('bounty')) * (this.events?.gatherMult() ?? 1),
      // 켜면 채집 강화가 자원 한 개의 총량과 재생성도 늘린다.
      yieldMult: p.prod ? 1 : p.yieldScale ? workshopMult * (1 + 0.15 * this.lv('bounty')) : 1,
      // 손과 연쇄의 수입 배율. handWorkPer를 주면 작업장은 주로 시민을 돕는다.
      handYield: p.prod ? 1 : p.handWorkPer != null ? (1 + p.handWorkPer * this.count('workshop')) * (1 + 0.15 * this.lv('bounty')) : (p.yieldScale ? workshopMult * (1 + 0.15 * this.lv('bounty')) : 1),
      respawn: p.respawnTime / (p.yieldScale ? 1 + 0.1 * this.lv('bounty') : 1),
      xpMult: this.stackMult('altar'),
      attackMult: p.attackMult * (1 + 0.3 * this.lv('strike')) * this.defense.mult('soul'),
      autoBuild: p.autoBuildRate * (1 + 0.5 * this.lv('blessing')),
      citizenMult: (1 + 0.2 * this.lv('diligence')) * (this.events?.citizenMult() ?? 1),
      hpMult: 1 + 0.2 * this.lv('sturdy'),
      towerDamage: p.towerDamage * (1 + 0.3 * this.lv('towerUp')) * this.defense.mult('tower'),
    };
    for (const b of this.buildings || []) {
      if (!b.built) continue;
      const newMax = BUILDINGS[b.type].hp * this.s.hpMult;
      if (Math.abs(newMax - b.maxHp) > 0.01) {
        b.hp *= newMax / b.maxHp;
        b.maxHp = newMax;
      }
    }
  }

  featureOn(name) {
    if (!name) return true;
    if (name === 'buildings') return this.f.buildings.length > 0;
    if (name === 'troops') return this.troops.on;
    if (name === 'chain') return !!this.p.chain;
    if (name === 'chainGate') return !!this.p.chain && !!this.p.chainGate;
    return !!this.f[name];
  }

  treeNodes() { return TREE.filter((n) => this.featureOn(n.needs)); }

  // ---------- 생성 ----------
  buildCursor() {
    const c = M.cursorMeshes();
    this.cursorMesh = c;
    this.scene.add(c.disk, c.ring, c.charge);
  }

  randomPoint(margin = 2) {
    const h = this.world.half - margin;
    return new THREE.Vector3((this.rng() * 2 - 1) * h, 0, (this.rng() * 2 - 1) * h);
  }

  isFree(pos, r, ignore) {
    if (Math.abs(pos.x) > this.world.half - 1.5 || Math.abs(pos.z) > this.world.half - 1.5) return false;
    for (const b of this.buildings) {
      if (b === ignore) continue;
      if (Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) < b.radius + r + 0.3) return false;
    }
    for (const e of this.resources) {
      if (Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) < e.radius + r + 0.2) return false;
    }
    return true;
  }

  spawnInitialResources() {
    const clusters = [];
    const addClusters = (type, n) => {
      for (let i = 0; i < n; i++) {
        const ang = this.rng() * Math.PI * 2;
        const dist = 9 + this.rng() * (this.world.half - 13);
        clusters.push({ type, x: Math.cos(ang) * dist, z: Math.sin(ang) * dist });
      }
    };
    addClusters('wood', this.p.woodClusters);
    addClusters('stone', this.p.stoneClusters);
    this.clusters = clusters;
    const place = (type, count) => {
      const own = clusters.filter((c) => c.type === type);
      let placed = 0;
      let guard = 0;
      while (placed < count && guard++ < count * 60) {
        const c = own[placed % own.length];
        const pos = new THREE.Vector3(c.x + (this.rng() * 2 - 1) * 4, 0, c.z + (this.rng() * 2 - 1) * 4);
        if (pos.length() < 6) continue;
        if (!this.isFree(pos, 0.5)) continue;
        this.addResource(type, pos);
        placed++;
      }
    };
    place('wood', this.p.woodCount);
    place('stone', this.p.stoneCount);
  }

  nodeMult() { return this.p.nodeFollow ? Math.pow(Math.max(1, this.s.power * this.s.gatherMult), this.p.nodeFollow) : 1; }

  addResource(type, pos) {
    const mesh = type === 'wood' ? M.treeMesh(this.rng) : M.rockMesh(this.rng);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    // 손이 강해진 만큼 새로 돋는 자원도 커진다.
    const follow = this.nodeMult();
    const max = (type === 'wood' ? this.p.treeAmount : this.p.rockAmount) * follow;
    if (follow > 1) mesh.scale.multiplyScalar(Math.min(1.8, 1 + 0.16 * Math.log2(follow)));
    const big = this.p.bigNodeEvery && ++this.nodeCount % this.p.bigNodeEvery === 0;
    if (big) mesh.scale.multiplyScalar(1.6);
    const e = { kind: 'resource', type, pos: pos.clone(), radius: big ? 0.8 : 0.5, remaining: max * (big ? this.p.bigNodeMult : 1), max: max * (big ? this.p.bigNodeMult : 1), mesh, pulse: 0, baseScale: mesh.scale.x };
    this.resources.push(e);
    return e;
  }

  spawnPreset() {
    const needTownhall = this.f.citizens || this.f.night || this.f.buildings.length > 0;
    if (!needTownhall) return;
    this.townhall = this.addBuilding('townhall', new THREE.Vector3(0, 0, 0), true);
    if (this.f.preset === 'hands') {
      for (const [x, z] of [[-5, -1], [5, 1], [-3, 5], [3, -5.5], [0, 5.5]]) this.addBuilding('house', new THREE.Vector3(x, 0, z), true);
      for (const [x, z] of [[-6, 4.5], [6, -4]]) this.addBuilding('tower', new THREE.Vector3(x, 0, z), true);
      this.addBuilding('barracks', new THREE.Vector3(-4, 0, -5), true);
      const homes = this.buildings.filter((b) => b.type === 'house');
      while (this.citizens.length < this.p.citizenStart) this.spawnCitizen(homes[this.citizens.length % homes.length]);
    }
    if (this.f.preset === 'keep') {
      for (const [x, z] of [[-5, -2], [5, -2], [-4, 4], [4, 4], [0, -6]]) this.addBuilding('house', new THREE.Vector3(x, 0, z), true);
    }
    if (this.f.preset === 'fort') {
      const houses = [[-4, -1], [4, -1], [0, 4]];
      for (const [x, z] of houses) this.addBuilding('house', new THREE.Vector3(x, 0, z), true);
      for (const [x, z] of [[-3.5, 4], [3.5, -4.5]]) this.addBuilding('tower', new THREE.Vector3(x, 0, z), true);
    }
  }

  addBuilding(type, pos, built = false) {
    const def = BUILDINGS[type];
    const { group, mats } = M.buildingMesh(type, def);
    group.position.copy(pos);
    this.scene.add(group);
    const bar = M.makeBar(Math.max(1.2, def.size[0]));
    this.scene.add(bar);
    const b = {
      kind: 'building', type, def, pos: pos.clone(), radius: Math.max(def.size[0], def.size[2]) * 0.6,
      built: false, progress: 0, required: def.work, hp: def.hp * this.s.hpMult, maxHp: def.hp * this.s.hpMult,
      mesh: group, mats, bar, pulse: 0, towerTimer: 0, citizens: [],
    };
    this.buildings.push(b);
    if (built) this.completeBuilding(b, true);
    else M.setConstructionLook(mats, 0);
    return b;
  }

  completeBuilding(b, silent = false) {
    b.built = true;
    b.progress = b.required;
    b.maxHp = b.def.hp * this.s.hpMult;
    b.hp = b.maxHp;
    M.setBuiltLook(b.mats);
    if (this.f.citizens && b.def.citizens) {
      for (let i = 0; i < b.def.citizens; i++) this.spawnCitizen(b);
    }
    this.recompute();
    if (!silent) {
      this.juice.built(b);
      this.metrics.log(this.t, 'built', { building: b.type });
      this.ui.toast(`${b.def.name} 완성 · ${this.ui.descOf(b.def)}`);
    }
  }

  spawnCitizen(home) {
    if (!home) return;
    const mesh = M.citizenMesh();
    const pos = home.pos.clone().add(new THREE.Vector3((this.rng() - 0.5) * 2, 0, home.radius + 0.5));
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const c = { kind: 'citizen', pos, home, task: null, carry: 0, carryType: null, workTimer: 0, mesh, retaskTimer: 0 };
    home.citizens.push(c);
    this.citizens.push(c);
    this.metrics.log(this.t, 'citizen', { count: this.citizens.length });
  }

  // ---------- 진행 ----------
  startDay(d) {
    this.day = d;
    this.phase = 'day';
    this.dayTimer = this.p.dayLength;
    this.dayTarget = 1;
    this.metrics.days.push({ day: d, start: this.t });
    this.metrics.log(this.t, 'dayStart', { day: d });
    if (this.f.night) this.ui.toast(`${d}일차 낮이 밝았습니다`);
    const grant = this.p.grantByDay?.[d - 1];
    if (grant) {
      this.res.wood += grant;
      this.res.stone += grant;
      this.ui.toast(`방어 자원을 받았습니다 · 나무 ${grant} · 돌 ${grant}`);
    }
    this.announceBolt();
    this.frenzy.dayStart(d);
    this.troops.dayStart();
    this.hands.dayStart();
    this.growHand(d);
    this.powers.dayStart();
    this.planRaids(d);
    this.events.dayStart(d);
    this.coreTimes = [];
    if (this.p.coreByDay) this.planCores(d);
    else if (this.p.chain) this.spawnCores(this.p.coresPerDay + this.bonus.cores);
  }

  // 손 강화가 날마다 저절로 오르는 판
  growHand(d) {
    const ids = this.p.autoHand?.[d - 2];
    if (!ids) return;
    for (const id of ids) this.levels[id] = this.lv(id) + 1;
    this.recompute();
    this.ui.toast(`손이 강해졌습니다 · ${ids.map((id) => TREE.find((n) => n.id === id).name).join(', ')}`);
  }

  // 낮 습격: 하루에 한두 번, 몇 마리만 온다.
  planRaids(d) {
    this.raidTimes = [];
    const p = this.p;
    if (!p.raidFromDay || d < p.raidFromDay) return;
    const n = d >= p.raidTwiceFromDay ? 2 : 1;
    const span = this.dayTimer - 45; // 처음 20초와 마지막 25초는 비운다
    for (let i = 0; i < n; i++) this.raidTimes.push(20 + (span * (i + this.rng())) / n);
    this.raidStart = this.dayTimer;
  }

  updateRaids() {
    if (!this.raidTimes.length || this.raidStart - this.dayTimer < this.raidTimes[0]) return;
    this.raidTimes.shift();
    const p = this.p;
    const size = p.raidBase + Math.floor(this.day * p.raidPerDay);
    const stat = { hp: this.nightHp(this.day) * p.raidHp, dmg: p.enemyDmg };
    const from = this.enemies.length;
    this.spawnPack(stat, size);
    const e = this.enemies[from];
    const ang = Math.atan2(e.pos.z, e.pos.x);
    const dir = ['동', '남동', '남', '남서', '서', '북서', '북', '북동'][Math.round(ang / (Math.PI / 4) + 8) % 8];
    for (const x of this.enemies.slice(from)) x.raid = true;
    this.metrics.raids.push({ day: this.day, t: Math.round(this.t), size, damage: 0, lost: 0 });
    this.metrics.log(this.t, 'raid', { day: this.day, size });
    this.ui.banner(`${dir}쪽에서 습격!`, `적 ${size}마리가 마을로 다가옵니다`);
  }

  nightHp(d) {
    const p = this.p;
    return p.enemyHpByDay ? p.enemyHpByDay[d - 1] : p.enemyHp * Math.pow(p.enemyHpGrowth, d - 1) * (p.crisis && d === p.days ? p.crisisHp : 1);
  }

  announceBolt() {
    if (!this.p.lightning || !this.chain.active()) return;
    const b = this.chain.boltBranches();
    this.ui.toast(`번개가 ${this.chain.boltJumps()}번 튑니다${b > 1 ? ` · ${b}갈래` : ''}`);
  }

  // 공명석이 낮 동안 고르게 나뉘어 나타나도록 시각을 정한다.
  planCores(d) {
    if (!this.chain.active()) return;
    const base = this.p.coreByDay[d - 1] || 0;
    const n = base ? base + this.bonus.cores : 0;
    for (let k = 1; k <= n; k++) this.coreTimes.push((this.p.dayLength * k) / (n + 1));
  }

  updateCores() {
    const elapsed = this.p.dayLength - this.dayTimer;
    while (this.coreTimes.length && elapsed >= this.coreTimes[0]) {
      this.coreTimes.shift();
      this.spawnSpacedCore();
    }
  }

  // 남아 있는 공명석과 떨어진 자원 지대에 공명석과 작은 숲이 함께 돋는다.
  // 후반에는 숲이 거의 비어 있어, 이렇게 하지 않으면 힘이 커져도 터뜨릴 것이 없다.
  spawnSpacedCore() {
    const cores = this.resources.filter((r) => r.core);
    const want = this.p.coreGrove[this.day - 1] || 0;
    let best = null;
    for (let i = 0; i < 24; i++) {
      const c = this.clusters[Math.floor(this.rng() * this.clusters.length)];
      const pos = new THREE.Vector3(c.x + (this.rng() * 2 - 1) * 4, 0, c.z + (this.rng() * 2 - 1) * 4);
      if (pos.length() < 9 || !this.isFree(pos, 0.5)) continue;
      if (cores.some((o) => Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < this.p.coreSpacing)) continue;
      // 건물이 적은 곳을 고른다.
      const crowd = this.buildings.filter((o) => Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < 6).length;
      if (!best || crowd < best.crowd) best = { pos, crowd, type: c.type };
    }
    if (!best) {
      this.metrics.log(this.t, 'core', { placed: 0 });
      return;
    }
    this.makeCore(this.addResource(best.type, best.pos));
    let placed = 0;
    for (let i = 0; i < want * 12 && placed < want; i++) {
      const ang = this.rng() * Math.PI * 2;
      const d = 1.2 + Math.sqrt(this.rng()) * 4;
      const pos = new THREE.Vector3(best.pos.x + Math.cos(ang) * d, 0, best.pos.z + Math.sin(ang) * d);
      if (!this.isFree(pos, 0.5)) continue;
      this.addResource(this.rng() < 0.7 ? best.type : best.type === 'wood' ? 'stone' : 'wood', pos).grove = true;
      placed++;
    }
    this.metrics.log(this.t, 'core', { placed: placed + 1 });
    this.ui.toast('공명석과 작은 숲이 돋아났습니다');
  }

  makeCore(r) {
    r.core = true;
    r.gem = M.coreGem();
    r.gem.position.copy(r.pos);
    this.scene.add(r.gem);
  }

  // 공명석: 빽빽한 곳의 자원 몇 개가 빛난다. 고갈시키면 크게 터진다.
  spawnCores(target) {
    let have = this.resources.filter((r) => r.core).length;
    while (have < target) {
      let best = null;
      let bestN = -1;
      for (let i = 0; i < 6; i++) {
        const r = this.resources[Math.floor(this.rng() * this.resources.length)];
        if (!r || r.core) continue;
        const n = this.resources.filter((o) => Math.hypot(o.pos.x - r.pos.x, o.pos.z - r.pos.z) < 4).length;
        if (n > bestN) { bestN = n; best = r; }
      }
      if (!best) return;
      this.makeCore(best);
      have++;
    }
  }

  startNight() {
    if (this.phase === 'night') return;
    this.cancelPlacing();
    this.phase = 'night';
    this.dayTarget = 0;
    const d = this.day;
    const p = this.p;
    const crisis = p.crisis && d === p.days;
    const count = Math.round((p.enemyCountByDay ? p.enemyCountByDay[d - 1] : Math.round((p.enemyBase + p.enemyPerDay * (d - 1)) * (crisis ? p.crisisCount : 1))) * this.events.enemyMult());
    const duration = p.spawnByDay ? p.spawnByDay[d - 1] : p.spawnDuration * (crisis ? 0.6 : 1);
    const groups = Math.ceil(count / Math.max(1, p.packSize));
    this.night = {
      day: d, start: this.t, spawnLeft: count, total: count,
      spawnInterval: duration / Math.max(1, groups), spawnTimer: 0,
      hp: this.nightHp(d),
      dmg: p.enemyDmg * (crisis ? p.crisisDmg : 1),
      damage: 0, lost: 0, reached: 0, killsPlayer: 0, killsTower: 0, killsChain: 0, killsTroop: 0, troopLost: 0,
    };
    this.powers.nightStart();
    this.hands.nightStart();
    this.events.nightStart();
    this.thieves.nightStart(d);
    const rec = this.metrics.days[this.metrics.days.length - 1];
    if (rec) rec.nightStart = this.t;
    this.metrics.log(this.t, 'nightStart', { day: d, enemies: count, dayLeft: Math.max(0, Math.round(this.dayTimer)) });
    this.ui.toast(crisis ? `마지막 밤 · 강한 적 ${count}마리가 한꺼번에 몰려옵니다` : `${d}일차 밤 · 적 ${count}마리가 다가옵니다`);
  }

  recordNight() {
    const n = this.night;
    this.metrics.nights.push({ day: n.day, duration: this.t - n.start, damage: n.damage, lost: n.lost, reached: n.reached, hp: n.hp, killsPlayer: n.killsPlayer, killsTower: n.killsTower, killsChain: n.killsChain, killsTroop: n.killsTroop, troopLost: n.troopLost, enemies: n.total });
  }

  endNight() {
    const n = this.night;
    this.recordNight();
    const rec = this.metrics.days[this.metrics.days.length - 1];
    if (rec) rec.end = this.t;
    this.metrics.log(this.t, 'nightEnd', { day: n.day });
    this.night = null;
    if (this.lv('ward') > 0) {
      for (const b of this.buildings) if (b.built) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.25 * this.lv('ward'));
    }
    if (this.p.etherPerNight) this.res.ether += this.p.etherPerNight;
    if (this.day >= this.p.days) {
      this.finish('victory');
      return;
    }
    this.phase = 'dawn';
    this.dayTarget = 0.55;
    const next = () => {
      if (this.f.tree) {
        this.phase = 'tree';
        this.ui.openTree(true, () => this.startDay(this.day + 1));
      } else {
        this.startDay(this.day + 1);
      }
    };
    const after = () => this.awaken.dawn(next);
    const rewarded = this.f.rewards && !(this.p.rewardNights && this.day > this.p.rewardNights);
    if (rewarded) this.ui.openReward(this.p.awaken ? this.awaken.roll() : this.p.powers ? this.powers.roll() : this.rollRewards(), after);
    else after();
  }

  rollRewards() {
    const only = this.p.rewardPool;
    const pool = REWARDS.filter((r) => (!only || only.includes(r.id)) && this.featureOn(r.needs) && !(this.p.chainGate && r.needs === 'chain' && !this.chain.active())
      && !(this.p.coreByDay && r.id === 'rcore' && this.day < 3));
    const out = [];
    while (out.length < 3 && pool.length) out.push(pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
    return out;
  }

  pickReward(r) {
    r.apply(this);
    this.recompute();
    this.metrics.rewards.push(r.id);
    this.metrics.log(this.t, 'reward', { id: r.id });
  }

  finish(result) {
    if (this.ended) return;
    this.ended = true;
    this.cancelPlacing();
    if (this.night) this.recordNight(); // 밤 도중에 끝나도 그 밤을 기록한다
    this.chain.flush();
    this.metrics.log(this.t, 'end', { result });
    this.ui.openSummary(result);
  }

  // ---------- 루프 ----------
  loop(now) {
    if (this.disposed) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.hitStop > 0) this.hitStop -= dt; // 세게 맞힌 순간 잠깐 멈칫
    else if (!this.paused && !this.ended) this.update(dt);
    this.world.update(dt);
    this.updateVisuals(dt);
    this.world.render();
    requestAnimationFrame(this.loop);
  }

  update(dt) {
    this.t += dt;
    this.metrics.etherTime += this.res.ether * dt;
    if (this.p.timeLimit && this.t >= this.p.timeLimit) {
      this.finish('time');
      return;
    }
    if (this.phase === 'day' && this.f.night) {
      this.dayTimer -= dt;
      this.updateCores();
      this.updateRaids();
      this.events.update(dt);
      if (this.dayTimer <= 0) this.startNight();
    } else if (this.phase === 'night') {
      this.updateNight(dt);
    }
    this.updateCursor(dt);
    this.updateBuildings(dt);
    this.updateCitizens(dt);
    this.updateEnemies(dt);
    this.troops.update(dt);
    this.powers.update(dt);
    this.chain.update();
    this.frenzy.update(dt);
    this.hands.update(dt);
    this.awaken.update(dt);
    this.autoHand.update(dt);
    this.updateRespawn();
    this.secTimer += dt;
    if (this.secTimer >= 1) {
      this.secTimer -= 1;
      this.metrics.secondTick(this.t);
      if (this.phase === 'day') this.metrics.fill.push({ t: this.t, v: this.resources.filter((r) => !r.grove && !r.core).length / Math.max(1, this.p.woodCount + this.p.stoneCount) });
    }
  }

  // ---------- 영혼의 손길 ----------
  updateCursor(dt) {
    const w = this.world;
    const pos = w.mouseGround;
    if (w.pointerInside) {
      if (this.cursor.last) this.metrics.cursorDist += Math.hypot(pos.x - this.cursor.last.x, pos.z - this.cursor.last.z);
      this.cursor.last = { x: pos.x, z: pos.z };
    }
    this.cursor.pos.copy(pos);
    const s = this.s;
    this.cursor.timer = Math.min(this.cursor.timer + dt, s.interval);
    if (this.cursor.timer < s.interval || this.placing) return;
    if (this.awaken.replaces) {
      if (!w.pointerInside) return;
      this.cursor.timer = 0;
      this.awaken.pulse();
      return;
    }
    let fire = false;
    if (this.inputMode === 'sweep') fire = w.pointerInside;
    else if (this.inputMode === 'hold') fire = this.cursor.down && w.pointerInside;
    else if (this.inputMode === 'click') fire = this.cursor.clickQueued;
    if (!fire) return;
    this.cursor.clickQueued = false;
    this.cursor.timer = 0;
    this.cursorTick();
  }

  cursorTick() {
    const s = this.s;
    const cp = this.cursor.pos;
    const cands = [];
    const consider = (e, prio) => {
      const d = Math.hypot(e.pos.x - cp.x, e.pos.z - cp.z) - e.radius;
      if (d <= s.radius) cands.push({ e, prio, d });
    };
    for (const e of this.enemies) consider(e, PRIORITY.enemy);
    for (const b of this.buildings) {
      if (!b.built) consider(b, PRIORITY.build);
      else if (b.hp < b.maxHp - 0.01) consider(b, PRIORITY.repair);
    }
    for (const r of this.resources) consider(r, PRIORITY.resource);
    cands.sort((a, b) => a.prio - b.prio || a.d - b.d);
    const picked = cands.slice(0, s.maxTargets);
    this.metrics.ticks++;
    if (!picked.length) this.metrics.emptyTicks++;
    // 여러 대상에 닿아도 우선순위가 가장 높은 하나로 한 번만 소리를 낸다. 건설·수리와 빈 곳은 소리가 없다.
    const heard = picked.find((c) => c.e.kind === 'enemy' || c.e.kind === 'resource')?.e;
    if (heard && (!this.juice.on || heard.kind === 'enemy')) sfx.touch(heard.kind === 'enemy' ? 'enemy' : heard.type);
    for (const c of picked) this.interact(c.e, 'player', s.power);
    this.frenzy.touch(cp);
    this.hands.touch(cp);
    this.powers.onTouch(cp);
    this.addPulse();
  }

  // 커서가 아닌 손길(권능)이 한 번 닿는다. 닿은 것이 없으면 false
  touchAt(pos, radius, power, max) {
    const near = (e) => Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) - e.radius;
    const list = [...this.enemies.map((e) => ({ e, prio: 0 })), ...this.resources.map((e) => ({ e, prio: 1 }))]
      .map((o) => ({ ...o, d: near(o.e) })).filter((o) => o.d <= radius)
      .sort((a, b) => a.prio - b.prio || a.d - b.d).slice(0, max);
    for (const o of list) if (!o.e.dead) this.interact(o.e, 'player', power);
    return list.length > 0;
  }

  interact(e, source, power) {
    const s = this.s;
    let gained = 0;
    if (e.job) {
      // 작업장 일터: 줄어들지 않는다.
      e.ws.pulse = 0.6;
      this.juice.job(e.ws, e.type);
      if (e.prod) {
        const m = this.stackMult(e.prod) * (1 + 0.15 * this.lv('bounty'));
        gained = power * m * m * this.p.jobMult;
      } else gained = Math.min(this.p.jobAmount, power * s.gatherMult) * s.yieldMult * this.p.jobMult;
    } else if (e.kind === 'resource') {
      const amt = Math.min(e.remaining, power * s.gatherMult);
      e.remaining -= amt;
      e.pulse = 1;
      gained = amt * (source === 'player' ? s.handYield : s.yieldMult);
      if (source === 'player') {
        this.hands.noteSweep('resource', gained);
        this.addRes(e.type, gained, 'direct');
        if (this.juice.on) this.juice.gain(e, e.pos, 1.6, gained, e.type, true);
        else this.ui.float(e.pos, `+${fmt(gained)}`, e.type === 'wood' ? 'var(--wood)' : 'var(--stone)');
      }
      this.juice.hit(e, source);
      if (e.remaining <= 0.001) this.depleteResource(e, source);
    } else if (e.kind === 'building') {
      e.pulse = 1;
      if (!e.built) {
        e.progress += power;
        if (source === 'player') this.ui.float(e.pos, `건설 +${fmt(power)}`, 'var(--spirit)');
        if (e.progress >= e.required) this.completeBuilding(e);
      } else {
        const heal = power * this.p.repairPerWork;
        e.hp = Math.min(e.maxHp, e.hp + heal);
        if (source === 'player') this.ui.float(e.pos, `수리 +${fmt(heal)}`, 'var(--good)');
      }
    } else if (e.kind === 'enemy') {
      const dmg = power * s.attackMult;
      this.hands.noteSweep('enemy', Math.min(e.hp, dmg));
      this.juice.strike(e);
      e.hp -= dmg;
      e.pulse = 1;
      this.ui.float(e.pos, `-${fmt(dmg)}`, 'var(--bad)');
      if (e.thief && e.hp > 0) this.thieves.onHit(e);
      if (e.hp <= 0) this.killEnemy(e, 'player');
    }
    if (source === 'player' || (source === 'citizen' && this.p.citizenXp)) {
      this.gainXp(this.p.xpPerInteract * (source === 'citizen' ? 0.5 : 1));
    }
    return gained;
  }

  addRes(type, amt, source) {
    this.res[type] += amt;
    this.metrics.addGather(source, type, amt);
  }

  xpNeed() { return this.p.xpBase * Math.pow(this.p.xpGrowth, this.level); }

  gainXp(amount, raw = false) {
    if (this.p.noXp) return;
    this.xp += raw ? amount : amount * this.s.xpMult;
    while (this.xp >= this.xpNeed()) {
      this.xp -= this.xpNeed();
      this.level++;
      this.res.ether += 1;
      this.metrics.levelUps++;
      this.metrics.log(this.t, 'levelUp', { level: this.level });
      this.ui.toast(`레벨 ${this.level} · 에테론 +1`);
      this.juice.level();
    }
  }

  // n묶음까지 한 번에 바친다. Infinity면 가진 만큼.
  offer(n = 1) {
    if (!this.count('altar') || this.ended) return;
    const times = Math.min(n, Math.floor(this.res.wood / this.p.offerWood));
    if (times < 1) return;
    this.res.wood -= this.p.offerWood * times;
    const before = this.level;
    this.gainXp(this.p.offerXp * times);
    this.metrics.offers += times;
    this.metrics.offerLevels += this.level - before;
    this.metrics.log(this.t, 'offer', { n: times, levels: this.level - before });
    const altar = this.buildings.find((b) => b.built && b.type === 'altar');
    if (altar) { altar.pulse = 1; this.ui.float(altar.pos, `재물 ${fmt(this.p.offerWood * times)}`, 'var(--ether)'); }
  }

  depleteResource(e, source, wave) {
    if (e.dead) return;
    e.dead = true;
    this.scene.remove(e.mesh);
    if (e.gem) this.scene.remove(e.gem);
    this.juice.fell(e, source);
    this.resources.splice(this.resources.indexOf(e), 1);
    // 공명석과 함께 돋은 숲은 한 번만 쓰고 다시 자라지 않는다.
    if (!e.grove && !(e.core && this.p.coreByDay)) this.respawnQueue.push({ type: e.type, at: this.t + this.s.respawn });
    this.chain.onPop(e, 'resource', source, wave);
  }

  updateRespawn() {
    for (let i = this.respawnQueue.length - 1; i >= 0; i--) {
      const q = this.respawnQueue[i];
      if (this.t < q.at) continue;
      const own = this.clusters.filter((c) => c.type === q.type);
      let placed = false;
      for (let tries = 0; tries < 30; tries++) {
        const c = own[Math.floor(this.rng() * own.length)];
        const pos = new THREE.Vector3(c.x + (this.rng() * 2 - 1) * 4.5, 0, c.z + (this.rng() * 2 - 1) * 4.5);
        if (pos.length() > 6 && this.isFree(pos, 0.5)) {
          this.addResource(q.type, pos);
          placed = true;
          break;
        }
      }
      // 빈자리가 없으면 자원을 잃지 않고 조금 뒤에 다시 시도한다.
      if (placed) this.respawnQueue.splice(i, 1);
      else q.at = this.t + 2;
    }
  }

  // ---------- 건물 ----------
  updateBuildings(dt) {
    for (const b of this.buildings) {
      if (!b.built) {
        b.progress += this.s.autoBuild * dt;
        if (b.progress >= b.required) this.completeBuilding(b);
        continue;
      }
      if (b.type === 'tower' && (this.phase === 'night' || this.enemies.length)) {
        b.towerTimer += dt * this.hands.rate(b);
        if (b.towerTimer >= 1) {
          let best = null;
          let bd = this.p.towerRange;
          for (const e of this.enemies) {
            if (e.thief) continue; // 보물 진 적은 손으로만 잡는다
            const d = Math.hypot(e.pos.x - b.pos.x, e.pos.z - b.pos.z);
            if (d < bd) { bd = d; best = e; }
          }
          if (best) {
            b.towerTimer = 0;
            this.hands.noteAlly(b, Math.min(best.hp, this.s.towerDamage));
            best.hp -= this.s.towerDamage * this.powers.blessing(b);
            best.pulse = 1;
            const from = b.pos.clone().setY(3.2);
            const to = best.pos.clone().setY(0.5);
            this.addEffect(M.beam(from, to), 0.15);
            if (best.hp <= 0) this.killEnemy(best, 'tower');
          }
        }
      }
    }
  }

  destroyBuilding(b) {
    if (this.powers.save(b)) return;
    this.scene.remove(b.mesh, b.bar);
    this.buildings.splice(this.buildings.indexOf(b), 1);
    b.dead = true;
    this.metrics.buildingsLost++;
    if (this.night) this.night.lost++;
    else if (this.metrics.raids.length) this.metrics.raids[this.metrics.raids.length - 1].lost++;
    this.metrics.log(this.t, 'destroyed', { building: b.type });
    for (const c of b.citizens) {
      this.scene.remove(c.mesh);
      this.citizens.splice(this.citizens.indexOf(c), 1);
    }
    this.ui.toast(`${b.def.name}이(가) 무너졌습니다`);
    this.recompute();
    if (b === this.townhall) this.finish('defeat');
  }

  // ---------- 계시(건설) ----------
  canAfford(cost) { return Object.entries(cost).every(([k, v]) => this.res[k] >= v); }

  // 같은 건물을 지을수록 가격이 오른다(인크레멘탈 가격 곡선).
  costOf(type) {
    const n = this.buildings.filter((b) => b.type === type).length - (type === 'house' && this.f.preset === 'fort' ? 3 : 0);
    const altar = type === 'altar' && this.p.altarCost;
    const growth = type === 'house' ? this.p.houseCostGrowth : altar ? this.p.altarCostGrowth : this.p.buildCostGrowth;
    const k = Math.pow(growth, Math.max(0, n));
    return Object.fromEntries(Object.entries(altar ? { stone: altar } : BUILDINGS[type].cost).map(([r, v]) => [r, Math.ceil(v * k)]));
  }

  startPlacing(type) {
    if (this.phase === 'night' || this.ended) return;
    this.cancelPlacing();
    const def = BUILDINGS[type];
    const ghost = M.ghostBox(def);
    this.scene.add(ghost);
    this.placing = { type, def, ghost, valid: false };
    this.ui.refreshBuildBar();
  }

  cancelPlacing() {
    if (!this.placing) return;
    this.scene.remove(this.placing.ghost);
    this.placing = null;
    this.ui?.refreshBuildBar();
  }

  tryPlace() {
    const pl = this.placing;
    if (!pl || !pl.valid) return;
    const cost = this.costOf(pl.type);
    if (!this.canAfford(cost)) {
      this.ui.toast('자원이 부족합니다');
      return;
    }
    for (const [k, v] of Object.entries(cost)) this.res[k] -= v;
    if (pl.type === 'tower') this.defense.note('tower', cost);
    if (pl.type === 'barracks') this.defense.note('troop', cost);
    const pos = pl.ghost.position.clone();
    this.addBuilding(pl.type, pos, false);
    this.metrics.purchase(this.t, 'building', pl.type);
    if (!this.world.keys.has('shift')) this.cancelPlacing();
  }

  // ---------- 시민 ----------
  depots() { return this.buildings.filter((b) => b.built && (b.type === 'townhall' || b.type === 'house')); }

  nearest(list, pos, filter) {
    let best = null;
    let bd = Infinity;
    for (const e of list) {
      if (filter && !filter(e)) continue;
      const d = Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  chooseTask(c) {
    if (c.carry > 0) {
      const depot = this.nearest(this.depots(), c.pos);
      return depot ? { type: 'deposit', target: depot } : null;
    }
    if (this.p.citizensRepair) {
      const dmg = this.nearest(this.buildings, c.pos, (b) => b.built && b.hp < b.maxHp - 0.01);
      if (dmg) return { type: 'repair', target: dmg };
    }
    const crew = (b) => this.citizens.filter((o) => o !== c && o.task?.type === 'build' && o.task.target === b).length;
    const site = this.nearest(this.buildings, c.pos, (b) => !b.built && (!this.p.siteBuilders || crew(b) < this.p.siteBuilders));
    if (site) return { type: 'build', target: site };
    const want = this.res.wood <= this.res.stone * 1.3 ? 'wood' : 'stone';
    if (this.p.workSeats) {
      const seats = new Map();
      for (const o of this.citizens) if (o !== c && o.task?.target.job) seats.set(o.task.target.ws, (seats.get(o.task.target.ws) || 0) + 1);
      const open = (b) => b.built && (seats.get(b) || 0) < this.p.workSeats;
      const ws = this.p.prod
        ? this.nearest(this.buildings, c.pos, (b) => open(b) && b.def.prod === want) || this.nearest(this.buildings, c.pos, (b) => open(b) && b.def.prod)
        : this.nearest(this.buildings, c.pos, (b) => open(b) && b.type === 'workshop');
      if (ws) return { type: 'gather', target: { kind: 'resource', job: true, ws, prod: this.p.prod ? ws.type : null, type: this.p.prod ? ws.def.prod : want, pos: ws.pos, radius: ws.radius, get dead() { return !!ws.dead; } } };
    }
    const claims = new Map();
    for (const o of this.citizens) if (o !== c && o.task?.type === 'gather') claims.set(o.task.target, (claims.get(o.task.target) || 0) + 1);
    const free = (r) => (claims.get(r) || 0) < 2;
    const res = this.nearest(this.resources, c.pos, (r) => r.type === want && !r.core && !r.grove && free(r)) || this.nearest(this.resources, c.pos, (r) => !r.core && !r.grove && free(r));
    return res ? { type: 'gather', target: res } : null;
  }

  taskValid(c) {
    const t = c.task;
    if (!t || t.target.dead) return false;
    if (t.type === 'build') return !t.target.built;
    if (t.type === 'repair') return t.target.built && t.target.hp < t.target.maxHp - 0.01;
    return true;
  }

  updateCitizens(dt) {
    const baseSpeed = this.p.citizenSpeed * this.s.citizenMult;
    const hide = this.phase === 'night' && this.p.citizensHideAtNight && !this.powers.has('nightwork');
    for (const c of this.citizens) {
      const boost = this.frenzy.boost(c);
      const speed = baseSpeed * boost;
      if (hide) {
        if (this.moveTo(c, c.home.pos, c.home.radius + 0.2, speed * 1.3, dt)) c.mesh.visible = false;
        continue;
      }
      c.mesh.visible = true;
      c.retaskTimer -= dt;
      // 채집 중 빈손이면 공사·수리 일감을 주기적으로 확인한다.
      if (c.task?.type === 'gather' && c.carry === 0 && c.retaskTimer <= 0) {
        c.retaskTimer = 2;
        const urgent = this.buildings.some((b) => !b.built || (this.p.citizensRepair && b.built && b.hp < b.maxHp - 0.01));
        if (urgent) c.task = null;
      }
      if (!this.taskValid(c)) c.task = this.chooseTask(c);
      const task = c.task;
      if (!task) continue;
      const tgt = task.target;
      if (!this.moveTo(c, tgt.pos, tgt.radius + 0.35, speed, dt)) continue;
      if (task.type === 'deposit') {
        if (c.carry > 0) {
          this.addRes(c.carryType, c.carry, 'citizen');
          if (this.juice.on) this.juice.deposit(c, tgt, c.carry, c.carryType);
          else this.ui.float(tgt.pos, `+${fmt(c.carry)}`, c.carryType === 'wood' ? 'var(--wood)' : 'var(--stone)');
        }
        c.carry = 0;
        c.task = null;
        continue;
      }
      c.workTimer += dt * this.s.citizenMult * boost;
      if (c.workTimer < this.p.citizenInterval) continue;
      c.workTimer = 0;
      c.swing = 1;
      const amt = this.interact(tgt, 'citizen', this.p.citizenPower);
      if (task.type === 'gather') {
        c.carry += amt;
        c.carryType = tgt.type;
        if (c.carry >= this.p.citizenCapacity || tgt.dead) c.task = null;
      }
    }
  }

  moveTo(ent, target, reach, speed, dt) {
    const dx = target.x - ent.pos.x;
    const dz = target.z - ent.pos.z;
    const d = Math.hypot(dx, dz);
    if (d <= reach) return true;
    const step = Math.min(d - reach, speed * dt);
    ent.pos.x += (dx / d) * step;
    ent.pos.z += (dz / d) * step;
    ent.mesh.rotation.y = Math.atan2(dx, dz);
    return d - step <= reach;
  }

  // ---------- 적 ----------
  // 밤이 너무 길어지면 적의 공격이 20초마다 한 배씩 세진다.
  rage() {
    const a = this.p.enrageAfter;
    return a && this.night && this.t - this.night.start > a ? 1 + (this.t - this.night.start - a) / 20 : 1;
  }

  updateNight(dt) {
    const n = this.night;
    if (this.rage() > 1 && !n.raged) { n.raged = true; this.ui.toast('밤이 길어져 적이 사나워집니다'); }
    if (n.spawnLeft > 0) {
      n.spawnTimer -= dt;
      if (n.spawnTimer <= 0) {
        n.spawnTimer = n.spawnInterval;
        const size = Math.min(Math.max(1, this.p.packSize), n.spawnLeft);
        n.spawnLeft -= size;
        this.spawnPack(n, size);
      }
    } else if (this.enemies.length === 0) {
      this.endNight();
    }
  }

  // 한 지점에 모여서 나타난다. packElite면 무리마다 대장 하나가 섞인다.
  spawnPack(n, size) {
    const h = this.world.half - 1;
    const side = Math.floor(this.rng() * 4);
    const u = (this.rng() * 2 - 1) * h;
    const x = side === 0 ? -h : side === 1 ? h : u;
    const z = side === 2 ? -h : side === 3 ? h : u;
    const jitter = () => (size > 1 ? (this.rng() * 2 - 1) * 1.6 : 0); // 한 마리면 난수를 쓰지 않아 기존 판과 같다
    for (let i = 0; i < size; i++) {
      const pos = new THREE.Vector3(x + jitter(), 0, z + jitter());
      this.spawnEnemy(n, pos, this.p.packElite && size > 1 && i === 0);
    }
    this.thieves.onPack(n, side);
  }

  spawnEnemy(n, pos, elite) {
    const mesh = enemyMesh();
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const bar = M.makeBar(elite ? 1.4 : 0.9);
    this.scene.add(bar);
    const hp = n.hp * (elite ? this.p.eliteHp : 1);
    this.enemies.push({
      kind: 'enemy', pos, radius: elite ? 0.8 : 0.45, hp, maxHp: hp, elite, scale: elite ? 1.7 : 1,
      speed: this.p.enemySpeed * (elite ? 0.9 : 1), dmg: n.dmg * (elite ? 2 : 1), atkTimer: 0, mesh, bar, pulse: 0,
    });
  }

  updateEnemies(dt) {
    for (const e of [...this.enemies]) {
      if (e.dead || this.awaken.frozen(e)) continue;
      if (e.thief) { this.thieves.move(e, dt); continue; }
      const target = this.troops.near(e.pos, 2.5) || this.nearest(this.buildings, e.pos);
      if (!target) continue;
      const { x: ox, z: oz } = e.pos;
      const near = this.moveTo(e, target.pos, target.radius + 0.5, e.speed * this.powers.enemySpeed(e) * (this.awaken.form?.slow?.(e) ?? 1), dt);
      if ((this.awaken.walls.length || this.awaken.form?.blocks) && this.awaken.blocks(e, ox, oz, e.pos.x, e.pos.z)) { e.pos.x = ox; e.pos.z = oz; continue; }
      if (!near) continue;
      e.atkTimer += dt;
      if (e.atkTimer >= 1) {
        e.atkTimer = 0;
        const dmg = e.dmg * this.rage();
        if (target.kind === 'soldier') { this.troops.hurt(target, dmg); continue; }
        target.hp -= dmg;
        target.pulse = 1;
        this.metrics.damageTaken += dmg;
        if (this.night) this.night.damage += dmg;
        else if (this.metrics.raids.length) this.metrics.raids[this.metrics.raids.length - 1].damage += dmg;
        if (this.night && !e.reached) { e.reached = true; this.night.reached++; }
        if (!target.built) target.progress = Math.max(0, target.progress - dmg * 0.5);
        if (target.hp <= 0) this.destroyBuilding(target);
      }
    }
  }

  killEnemy(e, source, wave) {
    if (e.dead) return;
    e.dead = true;
    this.scene.remove(e.mesh, e.bar);
    this.enemies.splice(this.enemies.indexOf(e), 1);
    this.metrics.kills[source]++;
    if (e.thief) this.thieves.onKill(e);
    if (this.night) this.night[{ player: 'killsPlayer', tower: 'killsTower', chain: 'killsChain', troop: 'killsTroop' }[source]]++;
    if ((source !== 'tower' && source !== 'troop') || this.p.killXpAll) this.gainXp(source === 'chain' ? 3 * this.p.chainXp : 3);
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff8a8a, transparent: true, opacity: 0.7 }));
    puff.position.copy(e.pos).setY(0.5);
    this.addEffect(puff, 0.35, 'puff');
    this.juice.kill(e);
    this.powers.onKill(e);
    this.chain.onPop(e, 'enemy', source, wave);
  }

  // ---------- 연출 ----------
  addPulse() {
    const m = M.pulseRing();
    m.position.x = this.cursor.pos.x;
    m.position.z = this.cursor.pos.z;
    this.addEffect(m, 0.3, 'pulse');
  }

  addEffect(obj, life, kind = 'fade') {
    while (this.effects.length > 120) {
      const old = this.effects.shift();
      this.scene.remove(old.obj);
      old.obj.geometry?.dispose();
    }
    this.scene.add(obj);
    this.effects.push({ obj, life, age: 0, kind });
  }

  updateVisuals(dt) {
    // 낮밤 조명
    this.dayFactor += (this.dayTarget - this.dayFactor) * Math.min(1, dt * 1.5);
    this.world.setDayFactor(this.dayFactor);

    // 영혼의 손길
    const c = this.cursorMesh;
    const r = this.s.radius;
    const show = this.world.pointerInside && !this.awaken.replaces;
    for (const m of [c.ring, c.disk, c.charge]) {
      m.visible = show;
      m.position.x = this.cursor.pos.x;
      m.position.z = this.cursor.pos.z;
      m.scale.setScalar(r);
    }
    const ratio = Math.min(1, this.cursor.timer / this.s.interval);
    const step = Math.round(ratio * 40);
    if (step !== this.cursor.chargeStep) {
      this.cursor.chargeStep = step;
      c.charge.geometry.dispose();
      c.charge.geometry = new THREE.RingGeometry(1.03, 1.09, 64, 1, Math.PI / 2, Math.max(0.001, (step / 40) * Math.PI * 2));
    }
    c.ring.material.opacity = ratio >= 1 ? 0.95 : 0.55;
    c.disk.material.opacity = (ratio >= 1 ? 0.1 : 0.05) + (1 - this.dayFactor) * 0.06;

    // 건설 미리보기
    if (this.placing) {
      const g = this.placing.ghost;
      g.position.set(Math.round(this.cursor.pos.x * 2) / 2, 0, Math.round(this.cursor.pos.z * 2) / 2);
      const rad = Math.max(this.placing.def.size[0], this.placing.def.size[2]) * 0.6;
      this.placing.valid = this.isFree(g.position, rad) && this.canAfford(this.costOf(this.placing.type));
      g.userData.mat.color.set(this.placing.valid ? 0x7fe9ff : 0xff6a6a);
    }

    const camQ = this.world.camera.quaternion;
    // 자원
    for (const e of this.resources) {
      e.pulse = Math.max(0, e.pulse - dt * 5);
      const k = 0.55 + 0.45 * (e.remaining / e.max);
      e.mesh.scale.setScalar(e.baseScale * k * (1 + 0.15 * e.pulse));
      this.juice.resource(e, dt);
      if (e.gem) { e.gem.rotation.y += dt * 2; e.gem.position.y = 2.4 + Math.sin(this.t * 3) * 0.2; }
    }
    // 건물
    for (const b of this.buildings) {
      b.pulse = Math.max(0, b.pulse - dt * 5);
      b.mesh.scale.setScalar(1 + 0.05 * b.pulse);
      this.juice.building(b, dt);
      if (!b.built) M.setConstructionLook(b.mats, b.progress / b.required);
      if (b.mesh.userData.gem) b.mesh.userData.gem.rotation.y += dt * 1.5;
      const showBar = !b.built || b.hp < b.maxHp - 0.01;
      b.bar.visible = showBar;
      if (showBar) {
        b.bar.position.set(b.pos.x, b.def.size[1] + (b.type === 'house' || b.type === 'townhall' ? 1.6 : 0.9), b.pos.z);
        b.bar.quaternion.copy(camQ);
        if (!b.built) M.setBar(b.bar, b.progress / b.required, 0x7fe9ff);
        else M.setBar(b.bar, b.hp / b.maxHp, b.hp / b.maxHp > 0.4 ? 0x6fe08a : 0xff7a7a);
      }
    }
    // 적
    for (const e of this.enemies) {
      e.pulse = Math.max(0, e.pulse - dt * 6);
      e.mesh.position.copy(e.pos);
      e.mesh.scale.setScalar(e.scale * (1 + 0.2 * e.pulse));
      e.bar.visible = e.hp < e.maxHp;
      e.bar.position.set(e.pos.x, 1.3 * e.scale, e.pos.z);
      e.bar.quaternion.copy(camQ);
      M.setBar(e.bar, e.hp / e.maxHp, 0xff7a7a);
    }
    this.troops.visuals(dt, camQ);
    // 시민
    for (const ci of this.citizens) {
      ci.mesh.position.copy(ci.pos);
      const carry = ci.mesh.userData.carry;
      carry.visible = ci.carry > 0;
      this.frenzy.show(ci);
      if (ci.carry > 0) carry.material.color.set(ci.carryType === 'wood' ? 0xd9a066 : 0xb7c0cc);
      this.juice.citizen(ci, dt);
    }
    this.juice.update(dt);
    this.hands.visuals(dt);
    this.awaken.visuals(dt);
    this.events.visuals(dt);
    this.thieves.visuals();
    // 효과
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const fx = this.effects[i];
      fx.age += dt;
      const k = fx.age / fx.life;
      if (fx.kind === 'pulse') fx.obj.scale.setScalar(r * (0.4 + 0.6 * k));
      if (fx.kind === 'wave') fx.obj.scale.setScalar(fx.obj.userData.radius * (0.2 + 0.8 * k));
      if (fx.kind === 'puff') fx.obj.scale.setScalar(1 + k);
      fx.obj.material.opacity = Math.max(0, 1 - k) * 0.8;
      if (k >= 1) {
        this.scene.remove(fx.obj);
        fx.obj.geometry?.dispose();
        this.effects.splice(i, 1);
      }
    }
    // 마우스 아래 건물 정보
    const hover = this.world.pointerInside ? this.nearest(this.buildings, this.cursor.pos, (b) => Math.hypot(b.pos.x - this.cursor.pos.x, b.pos.z - this.cursor.pos.z) <= b.radius) : null;
    this.ui.frame(dt, hover);
  }

  // ---------- 입력 ----------
  bindInput() {
    const cv = this.world.canvas;
    this.unlockAudio = () => sfx.unlock();
    window.addEventListener('pointerdown', this.unlockAudio);
    window.addEventListener('keydown', this.unlockAudio);
    this.unlockAudio(); // 이미 입력 권한이 있으면 바로 켜진다
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (this.paused || this.ended) return;
      if (e.button === 2) { this.cancelPlacing(); return; }
      if (e.button !== 0) return;
      if (this.placing) { this.tryPlace(); return; }
      this.cursor.down = true;
      this.awaken.form?.click?.(); // 큰 각성 가운데 누르기를 쓰는 손(올가미)
      if (this.inputMode === 'click') {
        if (this.cursor.timer >= this.s.interval) this.cursor.clickQueued = true;
        else this.metrics.log(this.t, 'clickEarly');
      }
    });
    window.addEventListener('pointerup', () => { this.cursor.down = false; });
    this.onKey = (e) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      if (e.key === 'Escape') {
        if (this.placing) this.cancelPlacing();
        else this.ui.closeClosableModal();
        return;
      }
      if (this.paused || this.ended) return;
      const k = e.key.toLowerCase();
      if (k === 't' && this.f.tree) this.ui.openTree(false);
      if (k === 'n' && this.f.night && this.phase === 'day') this.startNight();
      const line = LINES.find((l) => l.key === k);
      if (line) this.defense.buy(line.id);
      if (k === 'v' && this.troops.on) this.ui.trainToast(this.troops.trainMax());
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < this.f.buildings.length) this.startPlacing(this.f.buildings[idx]);
    };
    window.addEventListener('keydown', this.onKey);
  }

  // ---------- 강화 ----------
  nodeState(n) {
    const lvl = this.lv(n.id);
    const reqNode = n.req ? TREE.find((x) => x.id === n.req) : null;
    const reqOk = !reqNode || !this.featureOn(reqNode.needs) || this.lv(reqNode.id) > 0;
    const maxed = lvl >= n.max;
    const cost = maxed ? 0 : n.cost(lvl);
    const window = this.p.treeBuyAnytime || this.phase === 'tree';
    const gate = this.p.chainGate && n.gateDay && !maxed ? n.gateDay(lvl) : 0;
    // 낮과 밤에는 아직 그날 밤이 지나지 않았다.
    const passed = this.phase === 'tree' || this.phase === 'dawn' ? this.day : this.day - 1;
    const gated = passed < gate;
    return { lvl, reqOk, maxed, cost, gate, gated, canBuy: reqOk && !gated && !maxed && window && this.res.ether >= cost, window, reqName: reqNode && this.nodeName(reqNode) };
  }

  nodeName(n) { return this.p.lightning && n.nameBolt ? n.nameBolt : n.name; }

  nodeDesc(n) {
    if (this.p.lightning && n.descBolt) return n.descBolt;
    if (this.p.yieldScale && n.descYield) return n.descYield;
    return this.p.chainGate && n.descGate ? n.descGate : n.desc;
  }

  // 지금 살 수 있는 강화의 수
  buyableCount() { return this.treeNodes().filter((n) => this.nodeState(n).canBuy).length; }

  buyNode(n) {
    const st = this.nodeState(n);
    if (!st.canBuy) return false;
    this.res.ether -= st.cost;
    this.levels[n.id] = st.lvl + 1;
    this.recompute();
    this.metrics.purchase(this.t, 'tree', n.id);
    // 낮에 눈을 뜨면 그날 남은 시각의 공명석부터 나타난다.
    if (n.id === 'awaken' && this.phase === 'day' && this.p.coreByDay) {
      this.planCores(this.day);
      const elapsed = this.p.dayLength - this.dayTimer;
      this.coreTimes = this.coreTimes.filter((t) => t > elapsed);
    }
    if (n.id === 'awaken' && this.phase !== 'tree') this.announceBolt();
    return true;
  }

  dispose() {
    this.disposed = true;
    this.autoHand.dispose();
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('pointerdown', this.unlockAudio);
    window.removeEventListener('keydown', this.unlockAudio);
    this.world.dispose();
  }
}

function enemyMesh() { return M.enemyMesh(); }
