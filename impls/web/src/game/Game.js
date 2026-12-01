import * as THREE from 'three';
import { World } from './world.js';
import * as M from './meshes.js';
import { BUILDINGS, TREE, TREE2, REWARDS } from './content.js';
import { Metrics } from './metrics.js';
import { UI } from './ui.js';
import { ChainSystem } from './chain.js';
import { Frenzy } from './frenzy.js';
import { Hands } from './hands.js';
import { Awaken } from './awaken.js';
import { DayEvents } from './events.js';
import { Thieves } from './thief.js';
import { Terrain } from './terrain.js';
import { ENEMY_TYPES, NIGHT_MIX, EnemyView, buildPacks, mixCount, mixText } from './enemies.js';
import { AutoHand } from './autohand.js';
import { Juice } from './juice.js';
import { Defense, LINES } from './defense.js';
import { Troops } from './troops.js';
import { Powers } from './powers.js';
import { Trial } from './trial.js';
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
    if (this.p.camYaw != null) {
      this.world.yaw = this.p.camYaw;
      this.world.distance = this.p.camDistance || 70;
      this.world.scene.fog.near = 90;
      this.world.scene.fog.far = 200;
    }
    if (this.p.theme === 'orb') {
      // MVP 테마: 어둡고 보랏빛이 도는 땅과 하늘(79번 4.1)
      root.classList.add('orb');
      const w = this.world;
      w.bgDay.set(0x1a1630); w.bgNight.set(0x050409); w.groundDay.set(0x36324a); w.groundNight.set(0x14111f);
      w.scene.background.copy(w.bgDay); w.ground.material.color.copy(w.groundDay);
    }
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

    this.inputMode = this.p.startClick ? 'click' : this.p.startHold ? 'hold' : this.p.inputMode || 'sweep';
    this.sweepAt = null; // MVP: 트리의 "저절로 뻗는 손"을 산 때
    this.etherFrom = { kill: 0, citizen: 0, altar: 0, gather: 0 }; // P15: 에테론이 어디서 왔나
    this.dayWorked = 0;
    this.mark = { kill: 0, citizen: 0, altar: 0, gather: 0, level: 0 };
    this.pendingPowers = 0;
    this.awakenReadyAt = null; // MVP: 손 갈래 다섯 마디를 채운 때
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
    if (this.p.terrain) this.terrain = new Terrain(this); // 82번 요청: 무작위 산·절벽(못 지나감)
    if (this.p.enemyTypes) {
      this.enemyView = new EnemyView(this.scene); // 83번: 적 종류, 종류마다 한 번에 그린다
      this.enemyView.warm(); // 셰이더를 미리 만들어 첫 등장 때 끊기지 않게
      this.world.renderer.compile(this.scene, this.world.camera);
    }
    this.walls = [];
    this.wards = [];
    this.spawnInitialResources();
    this.spawnPreset();
    this.ui = new UI(this);
    this.autoHand.build();
    this.bindInput();
    this.hands.start();

    if (this.p.trialLoop) {
      this.trial = new Trial(this); // 88번: 문턱에서 시작한다. 낮은 시험을 받으면 흐른다
    } else if (this.f.night && this.f.startAtNight) {
      this.metrics.days.push({ day: 1, start: 0 });
      this.startNight();
      this.dayFactor = 0;
    } else {
      this.startDay(1);
    }
    this.last = performance.now();
    this.loop = this.loop.bind(this);
    this.speed = 1; // 테스트용 배속(F 또는 상단 단추). 새로고침하면 ×1
    requestAnimationFrame(this.loop);
  }

  // ---------- 수치 ----------
  lv(id) { return this.levels[id] || 0; }

  count(type) { return this.buildings.filter((b) => b.built && b.type === type).length; }

  // 같은 건물의 효과는 완공된 수만큼 더해진다.
  stackMult(type) { return 1 + (this.perOf(type) + (type === 'workshop' ? 0.1 * this.lv('wsBoost') : 0)) * this.count(type); }

  // 83번: 건물 체력(튼튼한 건물·단단한 탑·두꺼운 목책·살아있는 목책)
  hpOf(type) {
    const def = BUILDINGS[type];
    let k = this.s.hpMult;
    if (type === 'tower' || type === 'bolt') k *= 1 + 0.4 * this.lv('dTowerHp');
    if (type === 'wall') k *= 1 + 0.4 * this.lv('wallHp');
    if ((type === 'wall' || type === 'ward') && this.powers?.has('livingWall')) k *= 1 + this.powers.rank('livingWall');
    return def.hp * k;
  }

  perOf(type) { return type === 'altar' && this.p.altarPer ? this.p.altarPer : BUILDINGS[type].per; }

  recompute() {
    const p = this.p;
    // 생산 건물을 쓰는 판에서는 손의 채집량이 생산 건물 수에 조금만 따라간다.
    const prodN = this.count('lumber') + this.count('quarry');
    const workshopMult = p.prod ? 1 + p.handWorkPer * prodN : this.stackMult('workshop');
    this.s = {
      radius: p.radius * (1 + 0.12 * this.lv('radius') + this.bonus.radius),
      interval: Math.max(0.25, p.interval * (1 - 0.08 * this.lv('speed'))),
      power: (p.power + this.lv('power') + this.bonus.power) * ((p.startHold && this.inputMode === 'hold') || (p.startClick && this.inputMode === 'click') ? p.holdMult : 1),
      maxTargets: p.maxTargets + this.lv('multi') + this.bonus.multi,
      gatherMult: workshopMult * (1 + 0.15 * this.lv('bounty')) * (1 + 0.15 * this.lv('vDay')) * (1 + 0.3 * this.lv('fertile')) * (this.events?.gatherMult() ?? 1),
      // 켜면 채집 강화가 자원 한 개의 총량과 재생성도 늘린다.
      yieldMult: p.prod ? 1 : p.yieldScale ? workshopMult * (1 + 0.15 * this.lv('bounty')) : 1,
      // 손과 연쇄의 수입 배율. handWorkPer를 주면 작업장은 주로 시민을 돕는다.
      handYield: p.prod ? 1 : p.handWorkPer != null ? (1 + p.handWorkPer * this.count('workshop')) * (1 + 0.15 * this.lv('bounty')) : (p.yieldScale ? workshopMult * (1 + 0.15 * this.lv('bounty')) : 1),
      respawn: p.respawnTime / (p.yieldScale ? 1 + 0.1 * this.lv('bounty') : 1) / (1 + 0.25 * this.lv('vRate')) / (1 + 0.5 * (this.powers?.rank('plenty') || 0)),
      xpMult: this.stackMult('altar'),
      attackMult: p.attackMult * (1 + 0.3 * this.lv('strike')) * this.defense.mult('soul'),
      autoBuild: p.autoBuildRate * (1 + 0.5 * this.lv('blessing')),
      citizenMult: (1 + 0.2 * this.lv('diligence')) * (this.events?.citizenMult() ?? 1),
      hpMult: 1 + 0.2 * this.lv('sturdy') + 0.2 * this.lv('bHp'),
      towerDamage: p.towerDamage * (1 + 0.3 * this.lv('towerUp')) * this.defense.mult('tower') * (1 + 0.5 * this.lv('dFire')) * (1 + 0.3 * this.lv('dHigh')),
    };
    for (const b of this.buildings || []) {
      if (!b.built) continue;
      const newMax = this.hpOf(b.type);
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
    if (name === 'startClick') return !!this.p.startClick;
    if (name === 'basecamp') return !!this.p.basecamp;
    if (name === 'noBasecamp') return !this.p.basecamp;
    return !!this.f[name];
  }

  treeNodes() {
    // P15: 새 트리. 권능 가지도 부모를 사면 보이지만, 그 권능을 얻어야 강화할 수 있다(83번 11절).
    if (this.p.treeV2) return TREE2.filter((n) => this.featureOn(n.needs) && (!n.pw || this.p.powerPool?.includes(n.pw)));
    const list = TREE.filter((n) => this.featureOn(n.needs) && (!n.mvpOnly || this.p.mvpTree));
    if (!this.p.mvpTree) return list;
    // MVP 트리: 세 갈래(손·마을·방어). 번개의 연쇄 노드는 손 갈래 끝에 붙는다.
    return list.map((n) => (n.branch === 3 ? { ...n, branch: 0, tier: n.tier + 10 } : n));
  }

  // MVP: 손 갈래에서 산 마디 수(쓸기 제외).
  handSteps() {
    return this.treeNodes().filter((n) => n.branch === 0 && n.id !== 'sweep' && this.lv(n.id) > 0).length;
  }

  // ---------- 생성 ----------
  buildCursor() {
    const c = M.cursorMeshes(!!this.p.terrainHeight); // 높낮이 땅에서는 지형에 가리지 않게
    this.cursorMesh = c;
    this.scene.add(c.disk, c.ring, c.charge);
  }

  randomPoint(margin = 2) {
    const h = this.world.half - margin;
    return new THREE.Vector3((this.rng() * 2 - 1) * h, 0, (this.rng() * 2 - 1) * h);
  }

  // 땅 높이(높낮이 땅이 없으면 0). 게임 좌표는 x·z만 쓰고, 그릴 때만 올린다.
  hAt(x, z) { return this.terrain?.heightOn ? this.terrain.heightAt(x, z) : 0; }

  isFree(pos, r, ignore) {
    if (Math.abs(pos.x) > this.world.half - 1.5 || Math.abs(pos.z) > this.world.half - 1.5) return false;
    if (this.terrain && this.terrain.blockedCircle(pos, r)) return false;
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
        const near = i < (this.p.clustersNear || 0); // 처음 몇 무리는 마을 가까이
        const dist = near ? 9 + this.rng() * 11 : (this.p.clusterMin ?? 9) + this.rng() * (this.p.clusterRange ?? this.world.half - 13); // 84번: 맵이 넓어도 처음 자원은 마을 가까이
        let x = Math.cos(ang) * dist;
        let z = Math.sin(ang) * dist;
        if (this.terrain) ({ x, z } = this.terrain.nearestOpen(x, z)); // 무리 가운데는 지나갈 수 있는 땅에
        clusters.push({ type, x, z });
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
        const c = own[guard % own.length]; // 한 무리 자리가 막혀도 다른 무리로 넘어간다
        const pos = new THREE.Vector3(c.x + (this.rng() * 2 - 1) * 4, 0, c.z + (this.rng() * 2 - 1) * 4);
        if (pos.length() < 6) continue;
        if (!this.isFree(pos, 0.5)) continue;
        const e = this.addResource(type, pos);
        // 84번 8절: 자연 자원은 자원을 훨씬 많이 갖는다(크게 그림)
        if (e && this.p.naturalRich) { e.max *= this.p.naturalRich; e.remaining = e.max; e.baseScale *= 1.5; e.radius = 0.7; e.natural = true; }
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
    mesh.position.y = this.hAt(pos.x, pos.z);
    this.scene.add(mesh);
    // 손이 강해진 만큼 새로 돋는 자원도 커진다.
    const follow = this.nodeMult();
    const max = (type === 'wood' ? this.p.treeAmount : this.p.rockAmount) * follow * (1 + 0.2 * this.lv('rAmount'));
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
    group.position.y = this.hAt(pos.x, pos.z);
    this.scene.add(group);
    const bar = M.makeBar(Math.max(1.2, def.size[0]));
    this.scene.add(bar);
    const b = {
      kind: 'building', type, def, pos: pos.clone(), radius: Math.max(def.size[0], def.size[2]) * 0.6,
      built: false, progress: 0, required: def.work, hp: this.hpOf(type), maxHp: this.hpOf(type),
      mesh: group, mats, bar, pulse: 0, towerTimer: 0, citizens: [],
    };
    this.buildings.push(b);
    this.flowDirty = true;
    if (built) this.completeBuilding(b, true);
    else M.setConstructionLook(mats, 0);
    return b;
  }

  completeBuilding(b, silent = false) {
    b.built = true;
    b.progress = b.required;
    b.maxHp = this.hpOf(b.type);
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
    if (this.f.night && !this.trial) this.ui.toast(`${d}일차 낮이 밝았습니다`);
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
    r.gem.position.y += this.hAt(r.pos.x, r.pos.z);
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
    if (this.trial) { this.trial.startNight(); return; }
    if (this.phase === 'night') return;
    this.cancelPlacing();
    this.phase = 'night';
    this.dayTarget = 0;
    const d = this.day;
    const p = this.p;
    const crisis = p.crisis && d === p.days;
    const count = Math.round((p.enemyCountByDay ? p.enemyCountByDay[d - 1] : Math.round((p.enemyBase + p.enemyPerDay * (d - 1)) * (crisis ? p.crisisCount : 1))) * this.events.enemyMult());
    const duration = p.spawnByDay ? p.spawnByDay[d - 1] : p.spawnDuration * (crisis ? 0.6 : 1);
    const mix = p.enemyTypes ? (p.nightMix || NIGHT_MIX)[d - 1] : null;
    const packs = mix ? buildPacks(mix, this.rng) : null;
    const total = mix ? mixCount(mix) : count;
    const groups = packs ? packs.length : Math.ceil(count / Math.max(1, p.packSize));
    this.night = {
      day: d, start: this.t, spawnLeft: total, total, packs, mix, left: mix ? { ...mix } : null,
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
    this.metrics.log(this.t, 'nightStart', { day: d, enemies: total, dayLeft: Math.max(0, Math.round(this.dayTimer)) });
    if (mix) this.ui.toast(`${d}일차 밤 · 적 ${total}마리 (종류는 오른쪽 목록)`);
    else this.ui.toast(crisis ? `마지막 밤 · 강한 적 ${count}마리가 한꺼번에 몰려옵니다` : `${d}일차 밤 · 적 ${count}마리가 다가옵니다`);
  }

  recordNight() {
    const n = this.night;
    this.metrics.nights.push({ day: n.day, duration: this.t - n.start, damage: n.damage, lost: n.lost, reached: n.reached, hp: n.hp, killsPlayer: n.killsPlayer, killsTower: n.killsTower, killsChain: n.killsChain, killsTroop: n.killsTroop, troopLost: n.troopLost, enemies: n.total });
  }

  endNight() {
    const n = this.night;
    this.spits = [];
    this.recordNight();
    const rec = this.metrics.days[this.metrics.days.length - 1];
    if (rec) rec.end = this.t;
    this.metrics.log(this.t, 'nightEnd', { day: n.day });
    this.night = null;
    if (this.lv('ward') > 0) {
      for (const b of this.buildings) if (b.built) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.25 * this.lv('ward'));
    }
    // 결계석: 밤이 끝나면 둘레 건물 체력 15% 회복
    for (const w of this.buildings) {
      if (!w.built || w.type !== 'ward') continue;
      for (const b of this.buildings) if (b.built && Math.hypot(b.pos.x - w.pos.x, b.pos.z - w.pos.z) <= this.wardRadius()) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.15);
    }
    if (this.powers.has('swell')) { const k = this.powers.rank('swell') >= 2 ? 4 : 2; for (let i = 0; i < k; i++) this.spawnCitizen(this.townhall); this.powers.use('swell', k); }
    if (this.p.etherPerNight) this.res.ether += this.p.etherPerNight;
    if (this.day >= this.p.days) {
      this.finish('victory');
      return;
    }
    this.phase = 'dawn';
    this.dayTarget = 0.55;
    const next = () => {
      if (this.p.basecamp && !this.settled) { this.settled = true; this.dawnSettle(next); return; }
      this.settled = false;
      if (this.f.tree && !this.p.basecamp) {
        this.phase = 'tree';
        // MVP: 새벽 정비에서 각성 준비를 사도 그 새벽에 각성한다.
        this.ui.openTree(true, () => (this.p.mvpTree ? this.awaken.dawn(() => this.startDay(this.day + 1)) : this.startDay(this.day + 1)));
      } else {
        this.startDay(this.day + 1);
      }
    };
    const after = () => this.awaken.dawn(next);
    const rewarded = this.f.rewards && !(this.p.rewardNights && this.day > this.p.rewardNights) && (!this.p.powerDays || this.p.powerDays.includes(this.day));
    const begin = () => {
      if (rewarded) this.ui.openReward(this.p.awaken ? this.awaken.roll() : this.p.powers ? this.powers.roll() : this.rollRewards(), after);
      else after();
    };
    // MVP: 첫 밤을 넘기면 손의 성질을 고른다.
    if (this.p.handChoiceDay === this.day && !this.hands.id) this.ui.openHandChoice(begin);
    else begin();
  }

  // P15: 밤이 끝나면 결과 화면(오늘 번 것)을 보여 주고 베이스캠프로 돌아간다. 제단은 이때 셈한다.
  dawnSettle(next) {
    const p = this.p;
    const alt = p.altarRate ? 0 : this.count('altar') * (p.altarEther + this.lv('vAltar'));
    this.res.ether += alt;
    this.etherFrom.altar += alt;
    const f = this.etherFrom;
    const d = (k) => Math.round(f[k] - this.mark[k]);
    const cg = this.metrics.gather.citizen;
    const rows = [
      ['밤에 처치한 적', d('kill')],
      [`제단 ${this.count('altar')}채(낮과 밤)`, d('altar')],
    ];
    const total = rows.reduce((a, r) => a + r[1], 0);
    const woodD = Math.round(cg.wood - (this.mark.wood || 0));
    const stoneD = Math.round(cg.stone - (this.mark.stone || 0));
    const n = this.metrics.nights[this.metrics.nights.length - 1];
    this.metrics.log(this.t, 'settle', { day: this.day, kill: d('kill'), citizen: d('citizen'), gather: d('gather'), altar: d('altar') });
    const lvUp = this.level - this.mark.level;
    this.mark = { ...f, level: this.level, wood: cg.wood, stone: cg.stone };
    this.dayWorked = 0;
    const nextMix = p.enemyTypes ? (p.nightMix || NIGHT_MIX)[this.day] : null;
    const nextN = nextMix ? mixCount(nextMix) : p.enemyCountByDay?.[this.day] ?? 0;
    const m = this.ui.openModal(`
      <h2>${this.day}일차 밤을 넘겼습니다</h2>
      <div class="muted">이번에 거둔 에테론</div>
      <div class="settle">${rows.map(([k, v]) => `<div class="row"><span>${k}</span><b style="color:var(--ether)">+${v}</b></div>`).join('')}
        <div class="row total"><span>에테론 합계</span><b style="color:var(--ether)">+${total}</b></div>
        <div class="row"><span>시민이 캔 나무 · 돌(오늘)</span><b><span style="color:var(--wood)">${woodD}</span> · <span style="color:var(--stone)">${stoneD}</span></b></div>
        <div class="row"><span>가진 에테론</span><b>${Math.floor(this.res.ether)}</b></div>
        <div class="row"><span>레벨</span><b>${this.level}${lvUp ? ` (+${lvUp})` : ''}</b></div>
        ${n ? `<div class="row"><span>무너진 건물</span><b style="color:${n.lost ? 'var(--bad)' : 'var(--good)'}">${n.lost}</b></div>` : ''}
        ${nextN ? `<div class="row"><span>다음 밤 적</span><b>${nextN}마리</b></div>` : ''}
        ${nextMix ? `<div class="muted" style="font-size:12px;margin-top:4px">${mixText(nextMix)}</div>` : ''}
      </div>
      <div class="choices"><button class="choice" data-pid="camp"><div class="n">베이스캠프로</div><div class="d">짓거나 강화(T)한 뒤 준비되면 밤으로(N)</div></button></div>
    `, { closable: false });
    m.querySelector('.choice').addEventListener('click', () => { this.ui.closeModal(); next(); });
  }

  // 82번 2절: 에테론으로 숲·바위밭을 만든다. 군락이 되어 캔 뒤에도 그 자리에 다시 자란다.
  makeBiome(type, pos) {
    this.biomes = (this.biomes || 0) + 1;
    // 84번: 바이옴은 수치가 있다. 캔 것이 다시 자랄 때마다 1씩 줄고, 0이 되면 더 자라지 않는다.
    // 바닥은 숲이면 초록, 바위밭이면 회색. 수치가 줄수록 옅어지고, 다하면 원래 땅색으로 돌아간다.
    const lifeOn = this.p.biomeRegrow != null;
    const biome = lifeOn ? { type, x: pos.x, z: pos.z, alive: 0, life: 0, max: 0, pending: 0, born: this.t } : null;
    if (lifeOn) (this.biomeList = this.biomeList || []).push(biome);
    else this.clusters.push({ type, x: pos.x, z: pos.z }); // P15: 자원 무리 하나가 늘어난다
    const n = ((type === 'wood' ? this.p.biomeTrees : this.p.biomeRocks) + 2 * this.lv('bioSize')) * (1 + (this.powers.rank('plenty') || 0));
    let made = 0;
    for (let i = 0; i < n * 6 && made < n; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = Math.sqrt(this.rng()) * 2.6;
      const q = new THREE.Vector3(pos.x + Math.cos(a) * r, 0, pos.z + Math.sin(a) * r);
      if (!this.isFree(q, 0.5)) continue;
      const res = this.addResource(type, q);
      if (res && biome) { res.home = biome; biome.alive++; res.base = res.max; res.scale0 = res.baseScale; }
      made++;
    }
    this.juice.burstAt(pos, 3, 30, type === 'wood' ? 0x7bd88f : 0xc0c8d8);
    if (!biome) { this.ui.toast(`${type === 'wood' ? '숲' : '바위밭'}이 생겼습니다 · ${made}`); return; }
    biome.max = biome.life = Math.round(made * this.p.biomeRegrow);
    biome.patch = M.biomePatch(type, pos, 3.6, (x, z) => this.hAt(x, z));
    this.scene.add(biome.patch);
    this.biomeLook(biome);
    this.ui.toast(`${type === 'wood' ? '숲' : '바위밭'}이 생겼습니다 · ${made}그루 · 다시 자람 ${biome.life}번`);
  }

  biomeLook(b) {
    if (!b.patch) return;
    const k = b.max ? b.life / b.max : 0;
    b.patch.material.opacity = 0.18 + 0.5 * k;
    if (b.life > 0 || b.alive > 0 || b.pending > 0) return;
    // 다한 바이옴: 바닥색을 거두어 원래 땅으로
    this.scene.remove(b.patch);
    b.patch.geometry.dispose();
    b.patch.material.dispose();
    b.patch = null;
    this.ui.toast(`${b.type === 'wood' ? '숲' : '바위밭'}이 다했습니다`);
  }

  // 81번 3.5: 손과 짝인 권능의 가지를 다 강화하면 각성한다(한 판에 하나).
  checkPairAwaken() {
    const a = this.awaken;
    if (!a.on || a.id) return;
    for (const pair of a.pairs()) {
      const branch = TREE2.filter((n) => n.pw === pair.power);
      if (!branch.length || !this.powers.has(pair.power) || !branch.every((n) => this.lv(n.id) >= n.max)) continue;
      a.gain(pair.id);
      this.metrics.log(this.t, 'awakenBranch', { id: pair.id, day: this.day });
      if (a.form && !this.botUsed) this.ui.awakenCut(pair, () => { if (this.ui.modal) this.paused = true; }); // 트리 창이 열려 있으면 계속 멈춤
      return;
    }
  }

  // MVP: 판 도중에 손의 성질을 정한다(번개는 연쇄를 바로 연다).
  setHand(id) {
    const p = this.p;
    p.hand = id;
    p.chain = id === 'bolt';
    p.lightning = id === 'bolt';
    const h = this.hands;
    h.id = id;
    if (id === 'gaze') h.initGaze();
    if (id === 'trail') h.initTrail();
    h.gatherMark = h.total();
    h.start();
    this.metrics.log(this.t, 'handPick', { id, day: this.day });
    this.recompute();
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

  // 테스트용 배속: ×1 → ×2 → ×4 → ×8 → ×1
  cycleSpeed() {
    const steps = [1, 2, 4, 8];
    this.speed = steps[(steps.indexOf(this.speed) + 1) % steps.length];
    this.metrics.log(this.t, 'speed', { x: this.speed });
    this.ui.updateSpeed();
    this.ui.toast(`배속 ×${this.speed}`);
  }

  // ---------- 루프 ----------
  loop(now) {
    if (this.disposed) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.trial && this.trial.mode !== 'village') { this.trial.frame(dt); requestAnimationFrame(this.loop); return; } // 문턱·오브
    if (this.hitStop > 0) this.hitStop -= dt; // 세게 맞힌 순간 잠깐 멈칫
    else {
      // 테스트용 배속: 한 프레임에 같은 dt로 여러 번 돌린다(dt를 키우지 않아 충돌·연쇄가 그대로다)
      for (let i = 0; i < this.speed && !this.paused && !this.ended; i++) {
        if (this.trial && this.trial.mode !== 'village') break;
        this.update(dt);
      }
    }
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
    const camp = this.p.basecamp && this.phase === 'day' && !this.trial; // 88번: 시험 루프의 낮은 짧게 흐른다
    if (camp) { /* 베이스캠프: 시간이 흐르지 않는다. 밤으로는 플레이어가 간다 */ }
    else if (this.phase === 'day' && this.f.night) {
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
    if (this.p.altarRate) {
      const v = this.count('altar') * this.p.altarRate * (1 + 0.3 * this.lv('vAltar')) * (this.phase === 'night' && this.lv('eNight') ? 2 : 1) * dt;
      this.res.ether += v;
      this.etherFrom.altar += v;
    }
    // P15: 밤에 레벨이 오르면 바로 멈추고 권능을 고른다
    if (this.p.levelPowers && this.pendingPowers > 0 && !this.ui.modal && !this.ended) {
      this.pendingPowers--;
      this.ui.openReward(this.powers.roll(), () => {});
    }
    this.updateEnemies(dt);
    this.troops.autoFill(dt);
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
    if (!this.p.noHandGather) for (const r of this.resources) consider(r, PRIORITY.resource);
    cands.sort((a, b) => a.prio - b.prio || a.d - b.d);
    const picked = cands.slice(0, s.maxTargets);
    this.metrics.ticks++;
    if (!picked.length) this.metrics.emptyTicks++;
    // 여러 대상에 닿아도 우선순위가 가장 높은 하나로 한 번만 소리를 낸다. 건설·수리와 빈 곳은 소리가 없다.
    const heard = picked.find((c) => c.e.kind === 'enemy' || c.e.kind === 'resource')?.e;
    if (heard && (!this.juice.on || heard.kind === 'enemy')) sfx.touch(heard.kind === 'enemy' ? 'enemy' : heard.type);
    for (const c of picked) this.interact(c.e, 'player', s.power);
    if (this.p.hideDayTouch && this.phase === 'day') return; // 84번(P16): 낮에는 손길 효과를 숨긴다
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
        const heal = power * this.p.repairPerWork * (1 + 0.5 * this.lv('bRepair'));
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
    if (this.p.noHandGather && (type === 'wood' || type === 'stone') && (source === 'direct' || source === 'power' || source === 'chain')) return; // 나무·돌은 시민 몫
    if (this.p.resEther && (type === 'wood' || type === 'stone')) {
      const v = source === 'citizen' ? amt * this.p.resEther : 0;
      this.res.ether += v;
      this.etherFrom[source === 'citizen' ? 'citizen' : 'gather'] += v;
      if (source === 'citizen' && this.phase === 'day') this.dayWorked += amt;
      this.metrics.addGather(source, type, amt);
      return;
    }
    this.res[type] += amt;
    this.metrics.addGather(source, type, amt);
    if (source === 'citizen' && this.powers.has('tithe') && (type === 'wood' || type === 'stone')) { const v = amt * (this.powers.rank('tithe') >= 2 ? 0.02 : 0.01); this.res.ether += v; this.etherFrom.altar += v; this.powers.use('tithe', v); }
  }

  xpNeed() { return this.p.xpBase * Math.pow(this.p.xpGrowth, this.level); }

  gainXp(amount, raw = false) {
    if (this.p.noXp) return;
    if (this.p.maxLevel && this.level >= this.p.maxLevel) return;
    this.xp += raw ? amount : amount * this.s.xpMult * (1 + 0.12 * this.lv('eXp'));
    while (this.xp >= this.xpNeed() && !(this.p.maxLevel && this.level >= this.p.maxLevel)) {
      this.xp -= this.xpNeed();
      this.level++;
      if (this.p.levelPowers) this.pendingPowers = (this.pendingPowers || 0) + 1;
      else this.res.ether += 1;
      this.metrics.levelUps++;
      this.metrics.log(this.t, 'levelUp', { level: this.level });
      this.ui.toast(this.p.levelPowers ? `레벨 ${this.level} · 베이스캠프에서 권능을 고릅니다` : `레벨 ${this.level} · 에테론 +1`);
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
    if (e.home) {
      const b = e.home;
      b.alive--;
      if (b.life > 0) { b.life--; b.pending++; this.respawnQueue.push({ type: e.type, at: this.t + this.s.respawn, home: b }); }
      this.biomeLook(b);
    } else if (!e.grove && !(e.core && this.p.coreByDay) && !(e.natural && this.p.naturalNoRegrow)) this.respawnQueue.push({ type: e.type, at: this.t + this.s.respawn });
    this.chain.onPop(e, 'resource', source, wave);
  }

  updateRespawn() {
    // 84번 8절: 바이옴은 오래 둘수록 자원이 커져(biomeMature초에 자연 자원만큼) 다시 돋는 것도 크다
    if (this.p.biomeMature && this.biomeList?.length) {
      if (this.t >= (this.biomeGrowAt || 0)) {
        this.biomeGrowAt = this.t + 1;
        const rich = this.p.naturalRich || 1;
        for (const r of this.resources) {
          if (!r.home || !r.base) continue;
          const m = Math.min(1, (this.t - r.home.born) / this.p.biomeMature);
          const target = r.base * (1 + (rich - 1) * m);
          if (target > r.max) { r.remaining += target - r.max; r.max = target; r.baseScale = r.scale0 * (1 + 0.5 * m); }
        }
      }
    }
    for (let i = this.respawnQueue.length - 1; i >= 0; i--) {
      const q = this.respawnQueue[i];
      if (this.t < q.at) continue;
      const own = this.clusters.filter((c) => c.type === q.type);
      let placed = false;
      for (let tries = 0; tries < 30; tries++) {
        // 84번: 바이옴에서 캔 것은 그 바이옴 자리에서 다시 자란다
        const c = q.home || own[Math.floor(this.rng() * own.length)];
        const spread = q.home ? 2.8 : 4.5;
        const pos = new THREE.Vector3(c.x + (this.rng() * 2 - 1) * spread, 0, c.z + (this.rng() * 2 - 1) * spread);
        if (pos.length() > 6 && this.isFree(pos, 0.5)) {
          const r = this.addResource(q.type, pos);
          if (r && q.home) { r.home = q.home; q.home.alive++; q.home.pending--; r.base = r.max; r.scale0 = r.baseScale; }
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
      if (b.type === 'bolt' && (this.phase === 'night' || this.enemies.length)) { this.boltTower(b, dt); continue; }
      if ((b.type === 'wall' || b.type === 'ward') && this.phase === 'night' && this.powers.has('livingWall')) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.02 * this.powers.rank('livingWall') * dt);
      if (this.phase === 'night' && this.lv('wHeal') && b.type !== 'ward' && this.wardNear(b.pos)) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.01 * dt);
      if (b.type === 'tower' && this.p.enemyTypes && (this.phase === 'night' || this.enemies.length)) { this.towerFire(b, dt); continue; }
      if (b.type === 'tower' && (this.phase === 'night' || this.enemies.length)) {
        b.towerTimer += dt * this.hands.rate(b);
        if (b.towerTimer >= 1) {
          let best = null;
          let bd = this.p.towerRange * (1 + 0.15 * this.lv('dRange')) * (1 + 0.3 * this.lv('dHigh'));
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
    this.flowDirty = true;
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
    this.trial?.onLost(b);
    this.recompute();
    if (b === this.townhall) { if (this.trial) this.trial.fail(); else this.finish('defeat'); }
  }

  // ---------- 계시(건설) ----------
  canAfford(cost) { return Object.entries(cost).every(([k, v]) => this.res[k] >= v); }

  // 같은 건물을 지을수록 가격이 오른다(인크레멘탈 가격 곡선).
  costOf(type) {
    const n = this.buildings.filter((b) => b.type === type).length - (type === 'house' && this.f.preset === 'fort' ? 3 : 0);
    const altar = type === 'altar' && this.p.altarCost;
    const growth = type === 'house' ? this.p.houseCostGrowth : altar ? this.p.altarCostGrowth : this.p.buildCostGrowth;
    const k = Math.pow(growth, Math.max(0, n));
    if (BUILDINGS[type].biome) return { ether: Math.ceil(this.p.biomeCost * Math.pow(this.p.biomeGrowth, this.biomes || 0) * (1 - 0.1 * this.lv('eBiome'))) };
    if (this.p.etherCosts) return { ether: Math.ceil((this.p.etherCosts[type] || 10) * k * (1 - 0.1 * this.lv('vCheap'))) };
    const cheap = (1 - 0.1 * this.lv('vCheap')) * (1 - 0.2 * this.powers.rank('mason'));
    if (this.p.basecamp && cheap < 1) return Object.fromEntries(Object.entries(BUILDINGS[type].cost).map(([r, v]) => [r, Math.ceil(v * k * cheap)]));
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
    if (pl.def.biome) { this.makeBiome(pl.def.biome, pos); this.metrics.purchase(this.t, 'biome', pl.type); if (!this.world.keys.has('shift')) this.cancelPlacing(); return; }
    this.addBuilding(pl.type, pos, !!this.p.basecamp);
    if (this.p.basecamp) this.recompute();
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
    // P15: 낮 시민은 하루 몫(시민 수 × workPerCitizen)을 캐면 집에서 쉰다(기다리기 꼼수 막기)
    const rest = this.p.basecamp && this.p.workPerCitizen > 0 && this.phase === 'day' && this.dayWorked >= this.citizens.length * this.p.workPerCitizen;
    const hide = rest || (this.phase === 'night' && this.p.citizensHideAtNight && !this.powers.has('nightwork') && !this.powers.has('citizenArms') && !this.lv('vNight'));
    const armed = this.phase === 'night' && this.powers.has('citizenArms');
    const nightK = this.phase === 'night' && this.powers.rank('nightwork') >= 2 ? 2 : 1;
    for (const c of this.citizens) {
      const boost = this.frenzy.boost(c) * nightK;
      const speed = baseSpeed * boost;
      if (hide) {
        if (this.moveTo(c, c.home.pos, c.home.radius + 0.2, speed * 1.3, dt)) c.mesh.visible = false;
        continue;
      }
      c.mesh.visible = true;
      // 무장한 시민: 밤에 가까운 적을 때린다
      if (armed) {
        c.armT = (c.armT || 0) + dt;
        if (c.armT >= 1) {
          c.armT = 0;
          const arms2 = this.powers.rank('citizenArms') >= 2;
          const foe = this.nearest(this.enemies, c.pos, (e) => !e.thief && Math.hypot(e.pos.x - c.pos.x, e.pos.z - c.pos.z) < (arms2 ? 3 : 2.2));
          if (foe) { foe.hp -= arms2 ? 4 : 1.5; foe.pulse = 1; this.powers.use('citizenArms'); if (foe.hp <= 0) this.killEnemy(foe, 'troop'); }
        }
      }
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
        if (c.carry >= this.p.citizenCapacity + 4 * this.lv('cCarry') || tgt.dead) c.task = null;
      }
    }
  }

  moveTo(ent, target, reach, speed, dt) {
    // 지형이 있으면 적·시민·병사는 막힌 칸을 돌아간다(곧장 트였으면 그대로 간다).
    const T = this.terrain;
    if (T && ent.kind) {
      const d0 = Math.hypot(target.x - ent.pos.x, target.z - ent.pos.z);
      if (d0 > reach && !T.clear(ent.pos.x, ent.pos.z, target.x, target.z)) {
        const key = `${Math.round(target.x * 2)},${Math.round(target.z * 2)}`;
        if (!ent.route || ent.route.key !== key || this.t > ent.route.at + 3) ent.route = { key, at: this.t, pts: T.path(ent.pos.x, ent.pos.z, target.x, target.z) || [] };
        const pts = ent.route.pts;
        while (pts.length && Math.hypot(pts[0].x - ent.pos.x, pts[0].z - ent.pos.z) < 0.5) pts.shift();
        while (pts.length > 1 && T.clear(ent.pos.x, ent.pos.z, pts[1].x, pts[1].z)) pts.shift();
        if (pts.length) {
          const wx = pts[0].x - ent.pos.x;
          const wz = pts[0].z - ent.pos.z;
          const wd = Math.hypot(wx, wz) || 1;
          const st = Math.min(wd, speed * dt);
          const px = ent.pos.x;
          const pz = ent.pos.z;
          ent.pos.x += (wx / wd) * st;
          ent.pos.z += (wz / wd) * st;
          if (T.blocked(ent.pos.x, ent.pos.z)) { if (!T.blocked(ent.pos.x, pz)) ent.pos.z = pz; else if (!T.blocked(px, ent.pos.z)) ent.pos.x = px; else { ent.pos.x = px; ent.pos.z = pz; } }
          ent.mesh.rotation.y = Math.atan2(wx, wz);
          return false;
        }
      }
    }
    const dx = target.x - ent.pos.x;
    const dz = target.z - ent.pos.z;
    const d = Math.hypot(dx, dz);
    if (d <= reach) return true;
    const step = Math.min(d - reach, speed * dt);
    const ox = ent.pos.x;
    const oz = ent.pos.z;
    ent.pos.x += (dx / d) * step;
    ent.pos.z += (dz / d) * step;
    // 산 모서리에 걸리면 한 축씩만 움직여 미끄러지고, 그래도 막히면 제자리(다음에 길을 다시 찾는다)
    if (T && ent.kind && T.blocked(ent.pos.x, ent.pos.z)) {
      if (!T.blocked(ent.pos.x, oz)) ent.pos.z = oz;
      else if (!T.blocked(ox, ent.pos.z)) ent.pos.x = ox;
      else { ent.pos.x = ox; ent.pos.z = oz; ent.route = null; }
    }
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
    if (this.trial) { this.trial.updateNight(dt); return; }
    const n = this.night;
    if (this.rage() > 1 && !n.raged) { n.raged = true; this.ui.toast('밤이 길어져 적이 사나워집니다'); }
    if (n.spawnLeft > 0) {
      n.spawnTimer -= dt;
      if (n.spawnTimer <= 0 && n.packs) {
        n.spawnTimer = n.spawnInterval;
        const pk = n.packs.shift();
        if (pk) { n.spawnLeft -= pk.size; this.spawnTyped(pk.type, pk.size); } else n.spawnLeft = 0;
      } else if (n.spawnTimer <= 0) {
        n.spawnTimer = n.spawnInterval;
        // 82번: 늦은 밤에는 여러 방향에서 한꺼번에 온다(손길은 하나라 둘레 망루가 필요하다)
        const k = this.p.packsAtOnceByDay?.[n.day - 1] || 1;
        for (let w = 0; w < k && n.spawnLeft > 0; w++) {
          const size = Math.min(Math.max(1, this.p.packSize), n.spawnLeft);
          n.spawnLeft -= size;
          this.spawnPack(n, size, k > 1 ? (n.sideBase = ((n.sideBase ?? Math.floor(this.rng() * 4)) + 1) % 4) : undefined);
        }
      }
    } else if (this.enemies.length === 0) {
      this.endNight();
    } else if (this.p.thiefSteal && this.enemies.every((e) => e.thief)) {
      // 무리를 다 막고 8초가 지나면 남은 도둑 마물은 훔친 것을 들고 달아난다(밤이 도둑 때문에 끝나지 않는 일이 없게).
      n.onlyThieves = (n.onlyThieves || 0) + dt;
      if (n.onlyThieves >= 8) {
        for (const e of [...this.enemies]) this.thieves.escape(e);
        this.endNight();
      }
    }
  }

  // 한 지점에 모여서 나타난다. packElite면 무리마다 대장 하나가 섞인다.
  spawnPack(n, size, forceSide) {
    const h = this.world.half - 1;
    const side = forceSide ?? Math.floor(this.rng() * 4);
    const u = (this.rng() * 2 - 1) * h;
    const x = side === 0 ? -h : side === 1 ? h : u;
    const z = side === 2 ? -h : side === 3 ? h : u;
    const jitter = () => (size > 1 ? (this.rng() * 2 - 1) * 1.6 : 0); // 한 마리면 난수를 쓰지 않아 기존 판과 같다
    for (let i = 0; i < size; i++) {
      const pos = new THREE.Vector3(x + jitter(), 0, z + jitter());
      if (this.terrain) { const o = this.terrain.nearestOpen(pos.x, pos.z); pos.set(o.x, 0, o.z); }
      this.spawnEnemy(n, pos, this.p.packElite && size > 1 && i === 0);
    }
    this.thieves.onPack(n, side);
  }

  spawnEnemy(n, pos, elite, type) {
    if (type) {
      // 83번: 종류마다 같은 능력치. 껍질은 맞을 때마다 피해를 조금 막는다(모든 피해 코드가 e.hp를 깎으므로 setter로 처리).
      const K = ENEMY_TYPES[type];
      const { mesh, bar } = this.enemyView.proxy();
      mesh.position.set(pos.x, 0, pos.z);
      const hp0 = K.hp * (n?.hpMult || 1); // 88번: 시험은 웨이브마다 세진다
      const e = { kind: 'enemy', type, pos, radius: K.radius, maxHp: hp0, elite: !!K.big, scale: K.scale, fly: !!K.fly,
        speed: K.speed, dmg: K.dmg * (n?.dmgMult || 1), reward: n?.rewardMult || 1, atkTimer: 0, mesh, bar, pulse: 0, _hp: hp0, blocked: 0, blockT: 0 };
      Object.defineProperty(e, 'hp', {
        get() { return this._hp; },
        set(v) {
          const d = this._hp - v;
          if (!(K.armor && d > 0)) { this._hp = v; return; }
          const got = Math.max(d * 0.2, d - K.armor);
          this.blocked += d - got;
          this._hp -= got;
        },
      });
      this.enemies.push(e);
      if (n) n.spawned = (n.spawned || 0) + 1;
      return e;
    }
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
    if (this.p.enemyTypes) { this.updateTyped(dt); return; }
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
    const T = e.type && ENEMY_TYPES[e.type];
    if (this.p.etherPerKill) {
      const v = this.p.etherPerKill * (e.reward || 1) * (T ? T.ether * (1 + 0.1 * this.lv('eKill')) * (T.big && this.lv('eBoss') ? 2 : 1) : e.elite ? this.p.eliteEther : 1);
      this.res.ether += v;
      this.etherFrom.kill += v;
      if (!T || v >= 1) this.ui.float(e.pos, `+${Math.round(v * 10) / 10}`, 'var(--ether)'); // 수백 마리라 작은 것은 띄우지 않는다
    }
    if (T?.split) { this.ui.float(e.pos, '갈라짐!', '#f0a0e0'); const ring = M.pulseRing(); ring.position.set(e.pos.x, 0.05 + this.hAt(e.pos.x, e.pos.z), e.pos.z); ring.material.color.set(0xf0a0e0); this.addEffect(ring, 0.35, 'pulse'); }
    if (T?.split) for (let i = 0; i < T.split; i++) this.spawnEnemy(this.night, new THREE.Vector3(e.pos.x + (this.rng() - 0.5) * 1.2, 0, e.pos.z + (this.rng() - 0.5) * 1.2), false, 'swarm');
    if (this.night) this.night[{ player: 'killsPlayer', tower: 'killsTower', chain: 'killsChain', troop: 'killsTroop' }[source]]++;
    if (T) this.gainXp(T.xp); // 83번: 누가 처치해도 경험치
    else if ((source !== 'tower' && source !== 'troop') || this.p.killXpAll) this.gainXp(source === 'chain' ? 3 * this.p.chainXp : 3);
    if (T && !T.big) { this.juice.kill(e); this.powers.onKill(e); this.chain.onPop(e, 'enemy', source, wave); return; }
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff8a8a, transparent: true, opacity: 0.7 }));
    puff.position.copy(e.pos).setY(0.5 + this.hAt(e.pos.x, e.pos.z));
    this.addEffect(puff, 0.35, 'puff');
    this.juice.kill(e);
    this.powers.onKill(e);
    this.chain.onPop(e, 'enemy', source, wave);
  }

  // ---------- 83번: 적 종류 ----------
  spawnTyped(type, size) {
    if (this.night?.left) this.night.left[type] = Math.max(0, (this.night.left[type] || 0) - size);
    // 83번 12절: 처음 나오는 종류는 소개 카드로 알린다
    this.seenTypes = this.seenTypes || new Set();
    if (!this.seenTypes.has(type)) { this.seenTypes.add(type); (this.introQ = this.introQ || []).push(type); }
    const h = this.world.half - 1;
    const side = Math.floor(this.rng() * 4);
    const u = (this.rng() * 2 - 1) * h;
    let x = side === 0 ? -h : side === 1 ? h : u;
    let z = side === 2 ? -h : side === 3 ? h : u;
    if (this.p.spawnRadius) { const a = this.rng() * Math.PI * 2; x = Math.cos(a) * this.p.spawnRadius; z = Math.sin(a) * this.p.spawnRadius; } // 84번: 넓은 맵에서는 마을 둘레 고리에서
    const paths = this.terrain?.paths;
    if (paths?.length) {
      // 84번 8절: 길 하나를 골라, 마을 범위(또는 산맥 고리) 바로 바깥의 길 위에서 나온다
      const want = Math.max(this.villageRadius(), (this.terrain.ringR || 0) + 4) + 4;
      const path = paths[Math.floor(this.rng() * paths.length)];
      const pt = path.find((q) => Math.hypot(q.x, q.z) >= want) || path[path.length - 1];
      x = pt.x;
      z = pt.z;
    }
    const spread = 1 + Math.sqrt(size) * 0.6;
    for (let i = 0; i < size; i++) {
      const pos = new THREE.Vector3(x + (this.rng() * 2 - 1) * spread, 0, z + (this.rng() * 2 - 1) * spread);
      if (this.terrain && !ENEMY_TYPES[type].fly) { const o = this.terrain.nearestOpen(pos.x, pos.z); pos.set(o.x, 0, o.z); }
      pos.x = THREE.MathUtils.clamp(pos.x, -h, h);
      pos.z = THREE.MathUtils.clamp(pos.z, -h, h);
      this.spawnEnemy(this.night, pos, false, type);
    }
  }

  wardRadius() { return 5 * (1 + 0.15 * this.lv('wRad')); }

  wardNear(pos) {
    const r = this.wardRadius();
    for (const w of this.wards) if (Math.hypot(w.pos.x - pos.x, w.pos.z - pos.z) <= r) return true;
    return false;
  }

  // 방어 건물 화력 배수(축복의 손길·등불)
  // 등불: +25%, 등불 Ⅱ: +60%
  beaconK() { return [1, 1.25, 1.6][Math.min(2, this.powers.rank('beacon'))]; }

  towerRangeK(b) { return this.beaconK() * (b && this.highGround(b) ? 1.3 : 1); }

  // 84번 8절: 높은 곳(highGround 이상)에 선 방어 건물
  highGround(b) { return this.p.highGround != null && this.hAt(b.pos.x, b.pos.z) >= this.p.highGround; }

  // 마을 범위: 회관에서 가장 먼 건물 + 여유(84번 8절). 적은 이 바깥에서 나온다
  villageRadius() {
    let r = 0;
    for (const b of this.buildings) if (!b.def.biome) r = Math.max(r, Math.hypot(b.pos.x, b.pos.z) + b.radius);
    return r + (this.p.villageMargin ?? 6);
  }

  towerFire(b, dt) {
    b.towerTimer += dt * this.hands.rate(b) * (1 + 0.12 * this.lv('dRate')) / (this.p.towerEvery || 1);
    if (b.towerTimer < 1) return;
    const range = this.p.towerRange * (1 + 0.15 * this.lv('dRange')) * this.towerRangeK(b);
    const shots = this.lv('dDouble') ? 2 : 1;
    const dmg = this.s.towerDamage * this.beaconK() * this.powers.blessing(b);
    const picked = [];
    for (let s = 0; s < shots; s++) {
      let best = null;
      let bd = range;
      for (const e of this.enemies) {
        if (e.thief || e.dead || picked.includes(e)) continue;
        const d = Math.hypot(e.pos.x - b.pos.x, e.pos.z - b.pos.z);
        if (d < bd) { bd = d; best = e; }
      }
      if (!best) break;
      picked.push(best);
    }
    if (!picked.length) return;
    b.towerTimer = 0;
    for (const e of picked) {
      this.hands.noteAlly(b, Math.min(e.hp, dmg));
      e.hp -= dmg;
      e.pulse = 1;
      this.addEffect(M.beam(b.pos.clone().setY(3.2), e.pos.clone().setY(0.5)), 0.15);
      if (e.hp <= 0) this.killEnemy(e, 'tower');
    }
  }

  // 벼락탑: 2초마다 가까운 적에게 벼락, 셋까지 튄다
  boltTower(b, dt) {
    const big = this.lv('zBig') ? 1.3 : 1;
    b.towerTimer += dt * this.hands.rate(b) * (1 + 0.12 * this.lv('zRate')) / 2;
    if (b.towerTimer < 1) return;
    const range = 4.5 * big * this.towerRangeK(b);
    let cur = this.nearest(this.enemies, b.pos, (e) => !e.thief && !e.dead && Math.hypot(e.pos.x - b.pos.x, e.pos.z - b.pos.z) <= range);
    if (!cur) return;
    b.towerTimer = 0;
    const dmg = 4 * Math.pow(1.2, this.lv('zDmg')) * big * this.beaconK() * this.powers.blessing(b);
    const hit = [];
    let from = b.pos.clone().setY(2.6);
    for (let k = 0; k < 3 + this.lv('zJump') && cur; k++) {
      hit.push(cur);
      const to = cur.pos.clone().setY(0.6);
      this.addEffect(M.beam(from, to, 0x9fd8ff), 0.18);
      from = to;
      const prev = cur;
      cur = this.nearest(this.enemies, prev.pos, (e) => !e.thief && !e.dead && !hit.includes(e) && Math.hypot(e.pos.x - prev.pos.x, e.pos.z - prev.pos.z) <= 2.6);
    }
    for (const e of hit) {
      this.hands.noteAlly(b, Math.min(e.hp, dmg));
      e.hp -= dmg;
      e.pulse = 1;
      if (e.hp <= 0) this.killEnemy(e, 'tower');
    }
  }

  // 적 한 마리를 target 쪽으로. 지형이 있으면 흐름장을 따르고, 목책에 막히면 그 목책을 친다.
  stepEnemy(e, target, reach, speed, dt) {
    const dx0 = target.x - e.pos.x;
    const dz0 = target.z - e.pos.z;
    const d0 = Math.hypot(dx0, dz0);
    if (d0 <= reach) return true;
    let tx = target.x;
    let tz = target.z;
    const T = this.terrain;
    if (T && !e.fly) {
      e.clearT = (e.clearT || 0) - dt;
      if (e.clearT <= 0) { e.clearT = 0.35 + this.rng() * 0.2; e.clearOk = T.clear(e.pos.x, e.pos.z, target.x, target.z); }
      if (!e.clearOk) {
        const nx = T.flowNext(e.pos.x, e.pos.z);
        if (nx) { tx = nx.x; tz = nx.z; }
      }
    }
    const dx = tx - e.pos.x;
    const dz = tz - e.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    const step = Math.min(tx === target.x && tz === target.z ? d0 - reach : d, speed * dt);
    const ox = e.pos.x;
    const oz = e.pos.z;
    e.pos.x += (dx / d) * step;
    e.pos.z += (dz / d) * step;
    if (T && !e.fly && T.blocked(e.pos.x, e.pos.z)) {
      if (!T.blocked(e.pos.x, oz)) e.pos.z = oz;
      else if (!T.blocked(ox, e.pos.z)) e.pos.x = ox;
      else { e.pos.x = ox; e.pos.z = oz; }
    }
    // 목책: 지나가지 못하고 그 자리에서 친다(날개 마물은 넘는다)
    if (!e.fly) {
      for (const w of this.walls) {
        if (Math.hypot(w.pos.x - e.pos.x, w.pos.z - e.pos.z) < w.radius + e.radius) {
          e.pos.x = ox;
          e.pos.z = oz;
          e.block = w;
          break;
        }
      }
    }
    e.mesh.rotation.y = Math.atan2(dx, dz);
    return false;
  }

  updateTyped(dt) {
    const T = this.terrain;
    if (T && (this.flowDirty || !T.flow)) {
      this.flowDirty = false;
      T.buildFlow(this.buildings.filter((b) => !b.def.biome).map((b) => ({ x: b.pos.x, z: b.pos.z, r: b.radius })));
    }
    this.walls = this.buildings.filter((b) => b.built && b.type === 'wall');
    this.wards = this.buildings.filter((b) => b.built && b.type === 'ward');
    const wr = this.wardRadius();
    const wslow = 0.35 + 0.1 * this.lv('wSlow');
    const defense = (b) => b.type === 'tower' || b.type === 'bolt' || b.type === 'wall' || b.type === 'ward' || b.type === 'barracks';
    // 새 종류 소개는 겹치지 않게 2.8초 간격으로
    this.introT = (this.introT || 0) - dt;
    if (this.introQ?.length && this.introT <= 0) { const ty = this.introQ.shift(); this.introT = 2.8; this.ui.foeIntro(ty); this.metrics.log(this.t, 'foeIntro', { type: ty }); }
    // 가시: 날아가서 닿으면 피해
    this.spits = this.spits || [];
    for (let i = this.spits.length - 1; i >= 0; i--) {
      const s = this.spits[i];
      s.k += dt / s.dur;
      const k = Math.min(1, s.k);
      s.x = s.fx + (s.target.pos.x - s.fx) * k;
      s.z = s.fz + (s.target.pos.z - s.fz) * k;
      s.y = 0.8 + Math.sin(k * Math.PI) * 1.6;
      if (k < 1) continue;
      this.spits.splice(i, 1);
      if (!s.target.dead && this.buildings.includes(s.target)) this.hurtBuilding(s.target, s.dmg, null);
    }
    this.huntMarks = this.huntMarks || new Set();
    this.huntMarks.clear();
    const list = this.enemies.slice();
    for (const e of list) {
      if (e.dead || this.awaken.frozen(e)) continue;
      if (e.thief) { this.thieves.move(e, dt); continue; }
      const K = ENEMY_TYPES[e.type];
      // 껍질·바위: 막은 피해를 회색 숫자로(0.7초에 한 번만)
      if (K.armor) { e.blockT -= dt; if (e.blocked >= 1 && e.blockT <= 0) { this.ui.float(e.pos, `막음 ${Math.round(e.blocked)}`, '#a8b2c4'); e.blocked = 0; e.blockT = 0.7; } }
      // 과녁은 0.5초마다 다시 고른다(수백 마리여도 가볍게)
      e.tgtT = (e.tgtT || 0) - dt;
      if (e.block?.dead) e.block = null;
      if (!e.tgt || e.tgt.dead || e.tgtT <= 0) {
        e.tgtT = 0.4 + this.rng() * 0.2;
        const sold = K.hunts ? null : this.troops.near(e.pos, 2.5);
        e.tgt = sold || (K.hunts && this.nearest(this.buildings, e.pos, (b) => !b.def.biome && defense(b))) || this.nearest(this.buildings, e.pos, (b) => !b.def.biome);
      }
      const target = e.block || e.tgt;
      if (!target) continue;
      if (K.hunts && target.kind === 'building' && defense(target)) this.huntMarks.add(target);
      let slow = 0;
      if (this.wards.length) for (const w of this.wards) if (Math.hypot(w.pos.x - e.pos.x, w.pos.z - e.pos.z) <= wr) { slow = wslow; break; }
      e.slowed = slow;
      const speed = K.speed * (1 - slow) * this.powers.enemySpeed(e) * (this.awaken.form?.slow?.(e) ?? 1);
      const reach = target.radius + (K.range && target.kind === 'building' ? K.range : 0.5);
      const near = this.stepEnemy(e, target.pos, reach, speed, dt) || e.block === target;
      if (!near) continue;
      e.atkTimer += dt;
      if (e.atkTimer < 1) continue;
      e.atkTimer = 0;
      const dmg = e.dmg * this.rage();
      if (target.kind === 'soldier') { this.troops.hurt(target, dmg); continue; }
      if (this.night?.byType) this.night.byType[e.type] = (this.night.byType[e.type] || 0) + dmg; // 88번: 건물을 많이 부순 적
      if (this.night && !e.reached) { e.reached = true; this.night.reached++; }
      // 가시 뱉기: 가시가 날아가서 닿을 때 피해
      if (K.range) { const dist = Math.hypot(target.pos.x - e.pos.x, target.pos.z - e.pos.z); this.spits.push({ fx: e.pos.x, fz: e.pos.z, x: e.pos.x, y: 0.8, z: e.pos.z, target, dmg, k: 0, dur: Math.max(0.25, dist / 9) }); continue; }
      // 가시 목책: 때린 만큼 되돌려 받는다
      if (target.type === 'wall' && this.lv('wallThorn')) { e.hp -= dmg; e.pulse = 1; if (e.hp <= 0) { this.killEnemy(e, 'tower'); } }
      if (this.hurtBuilding(target, dmg)) { e.block = null; e.tgt = null; }
    }
  }

  // 적이 건물을 때림. 무너지면 true
  hurtBuilding(target, dmg) {
    target.hp -= dmg;
    target.pulse = 1;
    this.metrics.damageTaken += dmg;
    if (this.night) this.night.damage += dmg;
    if (target.hp > 0) return false;
    this.destroyBuilding(target);
    return true;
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
    const show = this.world.pointerInside && !this.awaken.replaces && !(this.p.basecamp && this.phase === 'day'); // 베이스캠프 낮에는 캘 수 없으니 손길 고리를 감춘다
    for (const m of [c.ring, c.disk, c.charge]) {
      m.visible = show;
      m.position.x = this.cursor.pos.x;
      m.position.z = this.cursor.pos.z;
      if (m.userData.baseY == null) m.userData.baseY = m.position.y;
      m.position.y = m.userData.baseY + this.hAt(this.cursor.pos.x, this.cursor.pos.z);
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

    if (this.terrain?.badMesh) this.terrain.badMesh.visible = !!this.placing;
    // 건설 미리보기
    if (this.placing) {
      const g = this.placing.ghost;
      g.position.set(Math.round(this.cursor.pos.x * 2) / 2, 0, Math.round(this.cursor.pos.z * 2) / 2);
      g.position.y = this.hAt(g.position.x, g.position.z);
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
      if (e.gem) { e.gem.rotation.y += dt * 2; e.gem.position.y = this.hAt(e.pos.x, e.pos.z) + 2.4 + Math.sin(this.t * 3) * 0.2; }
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
        b.bar.position.set(b.pos.x, this.hAt(b.pos.x, b.pos.z) + b.def.size[1] + (b.type === 'house' || b.type === 'townhall' ? 1.6 : 0.9), b.pos.z);
        b.bar.quaternion.copy(camQ);
        if (!b.built) M.setBar(b.bar, b.progress / b.required, 0x7fe9ff);
        else M.setBar(b.bar, b.hp / b.maxHp, b.hp / b.maxHp > 0.4 ? 0x6fe08a : 0xff7a7a);
      }
    }
    // 적
    if (this.enemyView) {
      for (const e of this.enemies) e.pulse = Math.max(0, e.pulse - dt * 6);
      this.enemyView.render(this.enemies, camQ, (e) => e.slowed || 0, { t: this.t, marks: this.phase === 'night' ? this.huntMarks : null, spits: this.spits, h: this.terrain?.heightOn ? (x, z) => this.terrain.heightAt(x, z) : null });
    } else for (const e of this.enemies) {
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
      ci.mesh.position.y += this.hAt(ci.pos.x, ci.pos.z);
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
      if (this.paused || this.ended || (this.trial && this.trial.mode !== 'village')) return;
      if (e.button === 2) { this.cancelPlacing(); return; }
      if (e.button !== 0) return;
      if (this.placing) { this.tryPlace(); return; }
      this.cursor.down = true;
      this.awaken.form?.click?.(); // 큰 각성 가운데 누르기를 쓰는 손(올가미)
      if (this.inputMode === 'click') {
        // MVP 클릭 시작은 누를 때마다 한 번: 주기가 덜 찼으면 차는 대로 나간다.
        if (this.p.startClick || this.cursor.timer >= this.s.interval) this.cursor.clickQueued = true;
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
      if (this.paused || this.ended || (this.trial && this.trial.mode !== 'village')) return;
      const k = e.key.toLowerCase();
      if (k === 't' && this.f.tree) this.ui.openTree(false);
      if (k === 'f') this.cycleSpeed();
      if (k === 'n' && this.f.night && this.phase === 'day') this.startNight();
      const line = LINES.find((l) => l.key === k);
      if (line) this.defense.buy(line.id);
      if (k === 'v' && this.troops.on) this.ui.trainToast(this.troops.trainMax());
      const idx = e.key === '0' ? 9 : Number(e.key) - 1;
      if (idx >= 0 && idx < this.f.buildings.length) this.startPlacing(this.f.buildings[idx]);
    };
    window.addEventListener('keydown', this.onKey);
  }

  // ---------- 강화 ----------
  nodeState(n) {
    const lvl = this.lv(n.id);
    const reqNode = n.req ? TREE.find((x) => x.id === n.req) : n.parent && n.parent !== 'c' ? TREE2.find((x) => x.id === n.parent) : null;
    const reqOk = !reqNode || !this.featureOn(reqNode.needs) || this.lv(reqNode.id) > 0;
    const maxed = lvl >= n.max;
    const ramp = this.p.treeRamp ? Math.pow(this.p.treeRamp, this.treeBought || 0) : 1;
    const cost = maxed ? 0 : Math.ceil(n.cost(lvl) * (n.flatCost ? 1 : this.p.treeCostMult || 1) * ramp);
    const window = this.p.treeBuyAnytime || this.phase === 'tree';
    const gate = this.p.chainGate && n.gateDay && !maxed ? n.gateDay(lvl) : 0;
    // 낮과 밤에는 아직 그날 밤이 지나지 않았다.
    const passed = this.phase === 'tree' || this.phase === 'dawn' ? this.day : this.day - 1;
    const gated = passed < gate;
    const pwLock = !!n.pw && !this.powers.has(n.pw);
    return { lvl, reqOk, maxed, cost, gate, gated, pwLock, canBuy: reqOk && !pwLock && !gated && !maxed && window && this.res.ether >= cost, window, reqName: reqNode && this.nodeName(reqNode) };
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
    this.treeBought = (this.treeBought || 0) + 1;
    if (n.flatCost || this.p.treeV2) this.troops.refresh();
    if (n.id === 'sweep') {
      this.inputMode = 'sweep';
      this.sweepAt = this.t;
      this.metrics.log(this.t, 'autoHand', {});
      this.ui.banner('저절로 뻗는 손', '이제 누르지 않아도 마우스만 움직이면 손길이 닿습니다');
      const hint = this.ui.el.querySelector('.hint');
      if (hint) hint.innerHTML = this.ui.hintText();
    }
    if (n.id === 'cFolk') { this.spawnCitizen(this.townhall); this.spawnCitizen(this.townhall); }
    this.recompute();
    this.metrics.purchase(this.t, 'tree', n.id);
    if (this.p.treeV2) this.checkPairAwaken();
    if (this.p.mvpTree && this.awakenReadyAt == null && n.id === 'ready') {
      this.awakenReadyAt = this.t;
      this.metrics.log(this.t, 'awakenReady', { day: this.day });
      this.ui.toast('각성 준비 · 손과 짝인 권능이 모이면 각성합니다');
    }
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
    this.trial?.dispose();
    this.autoHand.dispose();
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('pointerdown', this.unlockAudio);
    window.removeEventListener('keydown', this.unlockAudio);
    this.enemyView?.dispose();
    this.world.dispose();
  }
}

function enemyMesh() { return M.enemyMesh(); }
