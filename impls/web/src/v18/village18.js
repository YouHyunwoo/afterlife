import * as THREE from 'three';
import { World } from '../game/world.js';
import { Terrain } from '../game/terrain.js';
import { mulberry32 } from '../game/rng.js';
import * as sfx from '../game/sfx.js';
import { BUILDINGS, BUILD_ORDER, BUILD_ORDER19, BUILD_KEYS, TOWNHALL_UP, upgradeCost, MONSTERS, FAITH_MAX, josa } from './content18.js';
import {
  buildingModel, scaffold, rubble, creatureModel, humanoid, animate, treeModel, rockModel, lineMesh, windowMat, holyMat, ROOM_GAP, ROOM_W,
} from './models18.js';
import { Adventurers } from './adventurers18.js';
import { Dungeons } from './dungeon18.js';
import { Miracles } from './miracles18.js';
import { Settlements } from './settlements18.js';
import { UI18 } from './ui18.js';

const RES = ['wood', 'stone', 'food', 'gold'];
const DIM_TREE = new THREE.MeshStandardMaterial({ color: 0x4a5a50, roughness: 1, flatShading: true, transparent: true, opacity: 0.45 });
const DIM_ROCK = new THREE.MeshStandardMaterial({ color: 0x6a6a72, roughness: 1, flatShading: true, transparent: true, opacity: 0.5 });

// P18 모험가 마을(89번): 손길 없는 건설 경영. 낮에 짓고, 모험가가 지키고, 밤에는 기적만 쓴다.
// 던전을 모두 없애면 시험 통과, 회관이 무너지면 게임 끝.
export class Village {
  constructor(root, protoId, proto, params, variant) {
    this.root = root;
    this.protoId = protoId;
    this.proto = proto;
    this.p = params;
    this.variant = variant;
    this.questions = proto.questions;
    this.rng = mulberry32(params.seed || 1);
    // P19(90번): 마물 거점, 넓히기, 건물마다 할 결정. 기적은 끈다.
    this.p19 = !!params.settlements;
    this.taxRate = 0.25;
    this.recruitCls = null;
    this.blessing = null;
    this.world = new World(root, params.mapSize);
    this.scene = this.world.scene;
    this.world.yaw = Math.PI / 4;
    this.world.distance = 62;
    this.terrain = new Terrain(this);
    this.hAt = (x, z) => this.terrain.heightAt(x, z);

    this.t = 0;
    this.speed = 1;
    this.paused = false;
    this.ended = false;
    this.day = 1;
    this.nightCount = 0;
    this.phase = 'day';
    this.phaseT = this.p.dayLength;
    this.dayF = 1;
    this.res = { wood: 110, stone: 50, food: 30, gold: 60, faith: 0 };
    this.buildings = [];
    this.nodes = [];
    this.citizens = [];
    this.monsters = [];
    this.effects = [];
    this.news = [];
    this.nightPlan = [];
    this.flowDirty = true;
    this.placing = null;
    this.selected = null;
    this.view = { mode: 'world' };
    this.citizenTimer = 0;
    this.stats = {
      built: {}, lost: 0, taxes: 0, wages: 0, sales: 0, gearSold: 0, kills: 0, nightDamage: [], days: [],
      quests: 0, questFails: 0, advArrived: 0, advDied: 0, advLost: 0, advRevived: 0, advLeft: 0, miracles: {}, maxAdv: 0,
      daySkips: 0, starved: 0,
    };
    this.log = [];

    this.spawnResources();
    const th = this.addBuilding('townhall', { x: 0, z: 0 }, true);
    th.lv = 1;
    for (let i = 0; i < 4; i++) this.spawnCitizen(th);

    this.adv = new Adventurers(this);
    this.dungeons = new Dungeons(this);
    this.miracles = new Miracles(this);
    if (this.p19) {
      // 큰 땅: 큰 지도(M)에서 끝까지 보이게
      this.world.perspCam.far = this.world.mapSize * 3;
      this.world.perspCam.updateProjectionMatrix();
      this.settlements = new Settlements(this);
      this.stats.zoneStart = this.zoneArea();
    }
    this.ui = new UI18(this);
    this.loadPixel();
    this.bindInput();
    this.world.target.set(0, 0, 4);

    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
    this.ui.intro();
  }

  // ---------- 기록 ----------
  logEvent(type, data = {}) { this.log.push({ t: Math.round(this.t * 10) / 10, type, ...data }); }

  addNews(text, kind = '') {
    text = josa(text);
    this.news.unshift({ t: this.t, day: this.day, text, kind });
    if (this.news.length > 60) this.news.length = 60;
    this.ui?.renderNews();
    this.logEvent('news', { text });
  }

  // ---------- 자원 ----------
  spawnResources() {
    const p = this.p;
    const half = this.world.half - 4;
    const place = (type, cx, cz, count, spread) => {
      for (let i = 0; i < count; i++) {
        const x = cx + (this.rng() - 0.5) * spread * 2;
        const z = cz + (this.rng() - 0.5) * spread * 2;
        if (Math.abs(x) > half || Math.abs(z) > half) continue;
        if (Math.hypot(x, z) < 9) continue;
        if (this.terrain.blockedCircle({ x, z }, 0.7)) continue;
        if (this.terrain.pathCell?.[this.terrain.idx(...this.terrain.toCell(x, z))]) continue;
        if (this.nodes.some((n) => Math.hypot(n.pos.x - x, n.pos.z - z) < 1.6)) continue;
        this.addNode(type, { x, z });
      }
    };
    const ring = p.terrainRing || 30;
    // 마을 안(고리 안)에 작은 숲과 바위, 바깥 들판에 큰 숲
    // 고리 안: 정해진 수가 찰 때까지 무리를 더 놓는다(언덕·길에 막혀 덜 놓일 수 있으므로)
    const inner = (type) => this.nodes.filter((n) => n.type === type && Math.hypot(n.pos.x, n.pos.z) < ring).length;
    for (let k = 0; k < 40 && inner('tree') < 44; k++) { const a = this.rng() * 6.28; const r = 11 + this.rng() * (ring - 14); place('tree', Math.cos(a) * r, Math.sin(a) * r, 8, 3.5); }
    for (let k = 0; k < 40 && inner('rock') < 22; k++) { const a = this.rng() * 6.28; const r = 11 + this.rng() * (ring - 14); place('rock', Math.cos(a) * r, Math.sin(a) * r, 5, 2.6); }
    for (let k = 0; k < (p.outerForests || 16); k++) { const a = this.rng() * 6.28; const r = ring + 6 + this.rng() * (half - ring - 6); place('tree', Math.cos(a) * r, Math.sin(a) * r, 12, 5); }
    for (let k = 0; k < (p.outerRocks || 10); k++) { const a = this.rng() * 6.28; const r = ring + 6 + this.rng() * (half - ring - 6); place('rock', Math.cos(a) * r, Math.sin(a) * r, 7, 3.5); }
  }

  addNode(type, pos) {
    const model = type === 'tree' ? treeModel(this.rng) : rockModel(this.rng);
    model.position.set(pos.x, this.hAt(pos.x, pos.z), pos.z);
    this.scene.add(model);
    const n = { type, pos, amount: type === 'tree' ? this.p.treeAmount : this.p.rockAmount, model, busy: 0 };
    this.nodes.push(n);
    return n;
  }

  // 영역 밖(시민이 못 캐는) 나무·바위는 흐리게 그린다(첫 판: "마을 밖 자원은 어떻게 캐나")
  dimNode(n, dim) {
    n.dim = dim;
    n.model.traverse((o) => {
      if (!o.isMesh) return;
      if (dim) { o.userData.mat0 = o.userData.mat0 || o.material; o.material = n.type === 'tree' ? DIM_TREE : DIM_ROCK; }
      else if (o.userData.mat0) o.material = o.userData.mat0;
    });
  }

  removeNode(n) {
    this.scene.remove(n.model);
    this.nodes.splice(this.nodes.indexOf(n), 1);
  }

  canAfford(cost) { return Object.entries(cost).every(([r, v]) => (this.res[r] || 0) >= v); }
  pay(cost) { for (const [r, v] of Object.entries(cost)) this.res[r] -= v; }
  costText(cost) {
    const N = { wood: '나무', stone: '돌', gold: '금화', food: '식량' };
    return Object.entries(cost).filter(([, v]) => v > 0).map(([r, v]) => `${N[r]} ${v}`).join(' · ') || '무료';
  }

  // ---------- 건물 ----------
  get townhall() { return this.buildings.find((b) => b.type === 'townhall'); }
  tier() { return this.townhall?.lv || 1; }
  has(type, built = true) { return this.buildings.some((b) => b.type === type && (!built || b.done)); }
  count(type) { return this.buildings.filter((b) => b.type === type && b.done).length; }
  get(type) { return this.buildings.find((b) => b.type === type && b.done); }

  canBuild(type) {
    const d = BUILDINGS[type];
    if (d.tier > this.tier()) return { ok: false, why: `회관 ${d.tier}단계 필요` };
    if (d.unique && this.buildings.some((b) => b.type === type)) return { ok: false, why: '하나만 지을 수 있음' };
    if (this.phase === 'night') return { ok: false, why: '밤에는 지을 수 없음' };
    if (!this.canAfford(d.cost)) return { ok: false, why: '자원 부족' };
    return { ok: true };
  }

  // 마을 영역: 회관 둘레 11, 지은 집 둘레 8, 전초 망루 둘레 12(P19)
  zoneR(b) { return b.type === 'townhall' ? 11 : b.type === 'house' && b.done ? 8 : b.type === 'outpost' && b.done ? 12 : 0; }
  inZone(pos) {
    return this.buildings.some((b) => { const r = this.zoneR(b); return r && Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) < r; });
  }

  // 영역 넓이(4칸마다 표본): 처음 대비 몇 배로 넓혔나
  zoneArea() {
    let c = 0;
    const h = this.world.half;
    for (let x = -h; x < h; x += 4) for (let z = -h; z < h; z += 4) if (this.inZone({ x, z })) c++;
    return c * 16;
  }

  // 넓힐수록 비싸진다(P19): 집·전초 망루는 회관에서 40 멀어질 때마다 +50%
  distMult(type, pos) {
    if (!this.p19 || !(type === 'house' || type === 'outpost')) return 1;
    const th = this.townhall;
    const d = th ? Math.hypot(pos.x - th.pos.x, pos.z - th.pos.z) : 0;
    return 1 + 0.5 * Math.floor(d / 40);
  }

  costAt(type, pos) {
    const k = this.distMult(type, pos);
    const out = {};
    for (const [r, v] of Object.entries(BUILDINGS[type].cost)) out[r] = Math.round(v * k);
    return out;
  }

  placeOk(type, pos) {
    const r = BUILDINGS[type].r;
    if (!this.p19 && Math.hypot(pos.x, pos.z) > (this.p.terrainRing || 30) + 6) return false;
    if (Math.abs(pos.x) > this.world.half - 3 || Math.abs(pos.z) > this.world.half - 3) return false;
    const edge = type === 'house' || type === 'outpost';
    if (!edge && !this.inZone(pos)) return false;
    if (edge && !this.inZone(pos) && !this.buildings.some((b) => b.done && Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) < (type === 'outpost' ? 14 : 12))) return false;
    if (this.p19) for (const st of this.settlements.active()) if (Math.hypot(st.pos.x - pos.x, st.pos.z - pos.z) < (st.type === 'fort' ? 9 : 7)) return false;
    if (this.p19) for (const rn of this.settlements.ruins) if (Math.hypot(rn.pos.x - pos.x, rn.pos.z - pos.z) < r + 1.5) return false;
    if (this.terrain.blockedCircle(pos, r + 0.3)) return false;
    for (const b of this.buildings) if (Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) < r + b.r + 0.8) return false;
    for (const n of this.nodes) if (Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < r + 0.6) return false;
    return true;
  }

  addBuilding(type, pos, done = false) {
    const d = BUILDINGS[type];
    const b = { type, pos: { ...pos }, r: d.r, lv: 1, hp: d.hp, maxHp: d.hp, done, progress: done ? 1 : 0, workers: [], fireT: 0, id: Math.random().toString(36).slice(2, 8) };
    b.group = new THREE.Group();
    b.group.position.set(pos.x, this.hAt(pos.x, pos.z), pos.z);
    b.group.rotation.y = Math.round(this.rng() * 3) * (Math.PI / 2) * 0 + Math.PI / 4 * 0;
    this.scene.add(b.group);
    this.buildings.push(b);
    this.refreshBuildingModel(b);
    this.flowDirty = true;
    return b;
  }

  refreshBuildingModel(b) {
    b.group.clear();
    if (!b.done) b.group.add(scaffold(b.r));
    else b.group.add(buildingModel(b.type, b.lv));
    // 카메라(정면 대각) 쪽으로 문이 보이게
    b.group.rotation.y = Math.PI / 4;
  }

  tryPlace(pos) {
    const type = this.placing;
    const chk = this.canBuild(type);
    if (!chk.ok) { this.ui.toast(chk.why); return; }
    if (!this.placeOk(type, pos)) { this.ui.toast('여기에는 지을 수 없습니다(마을 영역 밖이거나 막힘)'); return; }
    const cost = this.costAt(type, pos);
    if (!this.canAfford(cost)) { this.ui.toast(`여기는 멀어서 더 비쌉니다: ${this.costText(cost)}`); return; }
    this.pay(cost);
    this.addBuilding(type, pos, false);
    const near = this.p19 ? Math.min(Infinity, ...this.settlements.active().map((st) => Math.hypot(st.pos.x - pos.x, st.pos.z - pos.z))) : Infinity;
    if (near < 26) this.stats.nearBuilds = (this.stats.nearBuilds || 0) + 1;
    this.logEvent('place', { b: type, x: Math.round(pos.x), z: Math.round(pos.z), k: this.distMult(type, pos), near: Math.round(Math.min(near, 999)) });
    sfx.built?.(0.3, 0);
    if (BUILDINGS[type].unique || !this.canAfford(BUILDINGS[type].cost)) this.cancelPlacing();
    this.ui.refresh();
  }

  startPlacing(type) {
    if (this.view.mode !== 'world') return;
    const chk = this.canBuild(type);
    if (!chk.ok) { this.ui.toast(chk.why); return; }
    this.placing = type;
    this.miracles.aiming = null;
    this.ui.showGhost(type);
    this.terrain.badMesh && (this.terrain.badMesh.visible = true);
    this.ui.refresh();
  }

  cancelPlacing() {
    this.placing = null;
    this.ui.hideGhost();
    if (this.terrain.badMesh) this.terrain.badMesh.visible = false;
    this.ui.refresh();
  }

  upgradeInfo(b) {
    const max = b.type === 'townhall' ? 3 : 3;
    if (b.lv >= max) return { ok: false, why: '최고 등급', cost: null };
    if (b.type === 'townhall') {
      const u = TOWNHALL_UP[b.lv];
      const need = Object.entries(u.need).every(([t, n]) => this.count(t) >= n);
      if (!need) return { ok: false, why: `필요: ${u.text}`, cost: u.cost };
      return { ok: this.canAfford(u.cost), why: this.canAfford(u.cost) ? '' : '자원 부족', cost: u.cost };
    }
    if (b.lv >= this.tier() + 1 && b.lv >= 2) return { ok: false, why: `회관 ${b.lv}단계 필요`, cost: upgradeCost(b.type, b.lv) };
    const cost = upgradeCost(b.type, b.lv);
    return { ok: this.canAfford(cost), why: this.canAfford(cost) ? '' : '자원 부족', cost };
  }

  upgrade(b) {
    const u = this.upgradeInfo(b);
    if (!u.ok || !b.done) return;
    this.pay(u.cost);
    b.lv++;
    if (b.type === 'townhall') this.maxTier = b.lv;
    const hpK = 1 + 0.4 * (b.lv - 1);
    b.maxHp = Math.round(BUILDINGS[b.type].hp * hpK);
    b.hp = b.maxHp;
    this.refreshBuildingModel(b);
    this.logEvent('upgrade', { type: b.type, lv: b.lv });
    this.addNews(`${BUILDINGS[b.type].name}이(가) ${b.lv}등급이 되었다.`, 'build');
    if (b.type === 'townhall') this.ui.toast(`회관 ${b.lv}단계: 새 건물이 열렸습니다`);
    sfx.level?.();
    this.ui.refresh();
  }

  destroyBuilding(b) {
    const i = this.buildings.indexOf(b);
    if (i < 0) return;
    this.buildings.splice(i, 1);
    this.scene.remove(b.group);
    const rb = rubble(b.r);
    rb.position.copy(b.group.position);
    this.scene.add(rb);
    this.effects.push({ obj: rb, life: 40, t: 0, kind: 'linger' });
    for (const c of this.citizens) { if (c.job === b) c.job = null; if (c.home === b) c.home = this.townhall; }
    this.stats.lost++;
    this.flowDirty = true;
    this.world.addShake(0.4);
    this.addNews(`${BUILDINGS[b.type].name}이(가) 무너졌다.`, 'bad');
    if (this.selected?.ref === b) this.select(null);
    if (b.type === 'townhall') this.finish('defeat');
  }

  hurtBuilding(b, dmg) {
    if (!b.done && b.progress < 0.2) dmg *= 2;
    b.hp -= dmg;
    this.nightDmg = (this.nightDmg || 0) + dmg;
    b.hitT = 0.25;
    if (b.hp <= 0) this.destroyBuilding(b);
  }

  updateBuildings(dt) {
    for (const b of this.buildings) {
      if (!b.done) {
        if (this.phase === 'day') {
          b.progress += dt / Math.max(1, BUILDINGS[b.type].build);
          if (b.progress >= 1) {
            b.done = true;
            b.progress = 1;
            this.stats.built[b.type] = (this.stats.built[b.type] || 0) + 1;
            this.refreshBuildingModel(b);
            this.addNews(`${BUILDINGS[b.type].name}을(를) 다 지었다.`, 'build');
            sfx.built?.(0.5, 0);
            if (b.type === 'house') for (let i = 0; i < 2; i++) this.spawnCitizen(b);
            if (b.type === 'guild') this.adv.arrivalT = 6;
            if (b.type === 'church') this.ui.churchGuide();
            this.flowDirty = true;
            this.ui.refresh();
          }
        }
        continue;
      }
      // 망루·회관이 쏜다
      if (b.type === 'tower' || b.type === 'townhall' || b.type === 'outpost') {
        b.fireT -= dt;
        if (b.fireT > 0) continue;
        const range = b.type === 'tower' ? 11 + 2 * (b.lv - 1) : b.type === 'outpost' ? 12 + 2 * (b.lv - 1) : 9;
        const dmg = b.type === 'tower' ? 8 * (1 + 0.5 * (b.lv - 1)) : b.type === 'outpost' ? 7 * (1 + 0.5 * (b.lv - 1)) : 6;
        let best = null;
        let bd = range;
        for (const m of this.monsters) {
          if (m.space !== 'world' || m.dead) continue;
          const d = Math.hypot(m.pos.x - b.pos.x, m.pos.z - b.pos.z);
          if (d < bd) { bd = d; best = m; }
        }
        if (best) {
          b.fireT = b.type === 'townhall' ? 1.4 : 1.1;
          const top = b.type === 'tower' ? 4 + b.lv * 0.8 : b.type === 'outpost' ? 4.8 + b.lv * 0.8 : 3;
          this.shot({ x: b.pos.x, y: this.hAt(b.pos.x, b.pos.z) + top, z: b.pos.z }, best, 0xffe0a0);
          this.damageMonster(best, dmg, null);
        }
      }
      if (b.hp < b.maxHp && this.phase === 'day') b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.02 * dt); // 낮에 조금씩 고친다
    }
    // 밤의 창
    const k = 1 - this.dayF;
    windowMat.emissiveIntensity = 0.1 + k * 1.6;
    holyMat.emissiveIntensity = 0.15 + k * 2.2;
  }

  // ---------- 시민 ----------
  popCap() {
    let c = 4;
    for (const b of this.buildings) if (b.type === 'house' && b.done) c += 1 + b.lv;
    return c;
  }

  spawnCitizen(home) {
    const model = humanoid({ skin: 0xe0b090, shirt: [0x8a7a5a, 0x6a5a7a, 0x5a7a6a, 0x9a6a4a][Math.floor(this.rng() * 4)], pants: 0x4a4038, scale: 0.78 });
    const pos = { x: home.pos.x + (this.rng() - 0.5) * 3, z: home.pos.z + home.r + 1 };
    model.position.set(pos.x, this.hAt(pos.x, pos.z), pos.z);
    this.scene.add(model);
    const c = { kind: 'cit', space: 'world', pos, home, job: null, state: 'idle', carry: 0, node: null, t: 0, model, speed: this.p.citizenSpeed, moving: 0, act: 0 };
    this.citizens.push(c);
    return c;
  }

  slotsOf(b) {
    const s = BUILDINGS[b.type].slots;
    return s ? s[Math.min(s.length, b.lv) - 1] : 0;
  }

  assignJobs() {
    for (const c of this.citizens) if (c.job && (!this.buildings.includes(c.job) || !c.job.done)) c.job = null;
    // P19: 시민은 영역 안에서만 캔다(자원이 많은 들판을 쓰려면 그쪽으로 넓혀야 한다)
    // 영역 끝에서 조금(8) 밖까지는 캐러 나간다
    if (this.p19) {
      for (const n of this.nodes) {
        n.zone = this.buildings.some((b) => { const r = this.zoneR(b); return r && Math.hypot(b.pos.x - n.pos.x, b.pos.z - n.pos.z) < r + 8; });
        if (n.dim !== !n.zone) this.dimNode(n, !n.zone);
      }
    }
    // 자원마다 몇 명이 붙어 있는지 다시 센다(세는 값이 어긋나 가까운 자원을 피하던 문제 방지)
    for (const n of this.nodes) n.busy = 0;
    for (const c of this.citizens) if (c.node && this.nodes.includes(c.node)) c.node.busy++;
    const work = this.buildings.filter((b) => b.done && this.slotsOf(b) > 0);
    // 일손 순서: 농장 → 벌목소 → 채석장 → 교회 를 번갈아
    let changed = true;
    while (changed) {
      changed = false;
      for (const b of work) {
        const n = this.citizens.filter((c) => c.job === b).length;
        if (n >= this.slotsOf(b)) continue;
        const free = this.citizens.find((c) => !c.job && !c.carry) || this.citizens.find((c) => !c.job);
        if (!free) return;
        if (free.node) free.node.busy = Math.max(0, free.node.busy - 1);
        free.node = null;
        free.carry = 0;
        free.job = b;
        free.state = 'idle';
        changed = true;
      }
    }
  }

  updateCitizens(dt) {
    this.citizenTimer -= dt;
    if (this.citizenTimer <= 0) {
      this.citizenTimer = 2;
      this.assignJobs();
      // 새 시민: 낮에 자리가 있고 식량이 있으면 18초마다 한 명
      this.newCitT = (this.newCitT || 0) + 2;
      if (this.phase === 'day' && this.newCitT >= 18 && this.citizens.length < this.popCap() && this.res.food > 0) {
        this.newCitT = 0;
        const homes = this.buildings.filter((b) => b.done && (b.type === 'house' || b.type === 'townhall'));
        this.spawnCitizen(homes[Math.floor(this.rng() * homes.length)]);
      }
    }
    const workK = (this.starving ? 0.5 : 1) * (this.blessing === 'harvest' ? 1.4 : 1);
    for (const c of this.citizens) {
      c.moving = 0;
      if (c.act > 0) c.act = Math.max(0, c.act - dt * 2);
      if (this.phase === 'night') {
        const h = c.home && this.buildings.includes(c.home) ? c.home : this.townhall;
        if (!h) continue;
        const d = this.moveTo(c, h.pos.x, h.pos.z, h.r + 0.3, c.speed * 1.3, dt);
        c.model.visible = d > 0.1;
        continue;
      }
      c.model.visible = true;
      let job = c.job;
      if (!job) {
        // 일자리 없는 시민: 가까운 나무·돌을 맨손으로 캐서 회관으로 나른다(벌목소·채석장보다 적게).
        // 모자란 쪽을 고른다. 나르는 중에는 바꾸지 않는다.
        const th = this.townhall;
        if (!th) continue;
        if (!c.carry && !c.node) c.freeWant = this.res.wood > this.res.stone * 1.5 ? 'rock' : 'tree';
        job = { type: c.freeWant === 'rock' ? 'quarry' : 'lumber', pos: th.pos, r: th.r, lv: 0 };
      }
      if (job.type === 'lumber' || job.type === 'quarry') {
        const want = job.type === 'lumber' ? 'tree' : 'rock';
        if (c.carry > 0) {
          const d = this.moveTo(c, job.pos.x, job.pos.z, job.r + 0.5, c.speed, dt);
          if (d <= 0) {
            const r = want === 'tree' ? 'wood' : 'stone';
            this.res[r] += c.carry;
            this.popText(job.pos, `+${c.carry}`, r === 'wood' ? '#d9a066' : '#b7c0cc');
            c.carry = 0;
          }
          continue;
        }
        if (!c.node || !this.nodes.includes(c.node)) {
          let best = null;
          let bd = 95;
          for (const n of this.nodes) {
            if (n.type !== want || (n.avoidUntil || 0) > this.t || (this.p19 && !n.zone)) continue;
            const d = Math.hypot(n.pos.x - job.pos.x, n.pos.z - job.pos.z) + n.busy * 4;
            if (d < bd) { bd = d; best = n; }
          }
          if (c.node) c.node.busy = Math.max(0, c.node.busy - 1);
          c.node = best;
          if (best) best.busy++;
          c.t = 0;
          if (!best) { c.wander = null; continue; }
        }
        const n = c.node;
        const d = this.moveTo(c, n.pos.x, n.pos.z, 1.0, c.speed, dt);
        // 3초 동안 거의 못 움직였으면(길이 막힘) 그 자원은 포기하고 한동안 피한다
        c.stuckT = (c.stuckT || 0) + dt;
        if (c.stuckT > 3) {
          if (d > 0 && c.stuckFrom && Math.hypot(c.pos.x - c.stuckFrom.x, c.pos.z - c.stuckFrom.z) < 1) { n.avoidUntil = this.t + 60; n.busy = Math.max(0, n.busy - 1); c.node = null; }
          c.stuckT = 0;
          c.stuckFrom = { x: c.pos.x, z: c.pos.z };
        }
        if (!c.node) continue;
        if (d <= 0) {
          c.t += dt * workK;
          if (Math.floor(c.t * 2) !== Math.floor((c.t - dt * workK) * 2)) c.act = 1;
          if (c.t >= 2.5) {
            const amt = Math.min(n.amount, 3 + job.lv * 2);
            n.amount -= amt;
            c.carry = amt;
            c.t = 0;
            if (n.amount <= 0) { n.busy = 0; this.removeNode(n); c.node = null; }
          }
        }
        continue;
      }
      // 농장·교회: 그 건물에서 일한다
      const d = this.moveTo(c, job.pos.x + Math.sin(c.pos.x * 7) * job.r * 0.6, job.pos.z + Math.cos(c.pos.z * 5) * job.r * 0.6, 0.8, c.speed, dt);
      if (d <= 0) {
        c.act = (Math.sin(this.t * 3 + c.pos.x) + 1) * 0.3;
        if (job.type === 'farm') this.res.food += 0.14 * (1 + 0.35 * (job.lv - 1)) * dt * workK;
        if (job.type === 'church') this.addFaith(0.24 * (1 + 0.3 * (job.lv - 1)) * dt * workK);
      }
    }
    // 벌목소 둘레에는 나무가, 채석장 둘레에는 바위가 다시 드러난다(등급마다 더 많이).
    // 첫 판: 시민 59명이 고리 안 자원을 다 캐 버려 중반부터 나무·돌이 들어오지 않았다.
    this.regrowT = (this.regrowT || 0) + dt;
    if (this.regrowT > 20 && this.phase === 'day') {
      this.regrowT = 0;
      for (const b of this.buildings) {
        if ((b.type !== 'lumber' && b.type !== 'quarry') || !b.done) continue;
        const type = b.type === 'lumber' ? 'tree' : 'rock';
        const near = this.nodes.filter((n) => n.type === type && Math.hypot(n.pos.x - b.pos.x, n.pos.z - b.pos.z) < 12).length;
        if (near >= 6 + b.lv * 3) continue;
        for (let k = 0; k < b.lv; k++) {
          const a = this.rng() * 6.28;
          const r = 4 + this.rng() * 7;
          const pos = { x: b.pos.x + Math.cos(a) * r, z: b.pos.z + Math.sin(a) * r };
          if (this.terrain.blockedCircle(pos, 0.7) || this.buildings.some((o) => Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < o.r + 1) || this.nodes.some((n) => Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < 1.5)) continue;
          this.addNode(type, pos);
        }
      }
    }
  }

  addFaith(v) {
    const ch = this.get('church');
    const max = ch ? FAITH_MAX[ch.lv] : 0;
    this.res.faith = Math.min(max, this.res.faith + v);
  }
  faithMax() { const ch = this.get('church'); return ch ? FAITH_MAX[ch.lv] : 0; }

  // ---------- 이동 ----------
  // 남은 거리(도착하면 0). 마을 땅에서는 막히면 칸 길찾기, 던전 안에서는 통로를 따라 곧게.
  moveTo(e, tx, tz, reach, speed, dt) {
    const dx = tx - e.pos.x;
    const dz = tz - e.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= reach) { e.path = null; return 0; }
    let sp = speed;
    if (e.slowT > 0) sp *= 0.5;
    if (e.space === 'world' && e.kind === 'mon' && this.miracles.inWard(e)) sp *= 0.5;
    let gx = tx;
    let gz = tz;
    if (e.space === 'world') {
      if (!this.terrain.clear(e.pos.x, e.pos.z, tx, tz)) {
        const stale = !e.path || !e.pathGoal || Math.hypot(e.pathGoal.x - tx, e.pathGoal.z - tz) > 3 || (e.pathT = (e.pathT || 0) - dt) < 0;
        if (stale) {
          e.path = this.terrain.path(e.pos.x, e.pos.z, tx, tz) || [];
          e.pathGoal = { x: tx, z: tz };
          e.pathT = 4;
        }
        while (e.path.length && Math.hypot(e.path[0].x - e.pos.x, e.path[0].z - e.pos.z) < 0.7) e.path.shift();
        // 다음 다음 점이 트였으면 건너뛴다
        if (e.path.length > 1 && this.terrain.clear(e.pos.x, e.pos.z, e.path[1].x, e.path[1].z)) e.path.shift();
        if (e.path.length) { gx = e.path[0].x; gz = e.path[0].z; }
      } else e.path = null;
    }
    const ddx = gx - e.pos.x;
    const ddz = gz - e.pos.z;
    const dd = Math.hypot(ddx, ddz) || 1;
    const step = Math.min(sp * dt, dd);
    let nx = e.pos.x + (ddx / dd) * step;
    let nz = e.pos.z + (ddz / dd) * step;
    if (e.space === 'world') {
      if (this.terrain.blocked(nx, nz)) {
        if (!this.terrain.blocked(nx, e.pos.z)) nz = e.pos.z;
        else if (!this.terrain.blocked(e.pos.x, nz)) nx = e.pos.x;
        else { nx = e.pos.x; nz = e.pos.z; e.path = null; }
      }
    } else {
      nz = this.clampInterior(nx, nz);
    }
    e.pos.x = nx;
    e.pos.z = nz;
    e.face = Math.atan2(ddx, ddz);
    e.moving = 1;
    return Math.max(0.0001, dist - step);
  }

  clampInterior(x, z) {
    const lx = ((x % ROOM_GAP) + ROOM_GAP) % ROOM_GAP;
    const inRoom = x < -2 ? false : (lx < ROOM_W / 2 || lx > ROOM_GAP - ROOM_W / 2);
    const lim = inRoom ? ROOM_W / 2 - 0.6 : 2.0;
    return Math.max(-lim, Math.min(lim, z));
  }

  // ---------- 마물 ----------
  spawnMonster(type, space, pos, role, extra = {}) {
    const def = MONSTERS[type];
    const k = extra.mult || 1;
    const model = extra.model || creatureModel(def.look);
    const m = {
      kind: 'mon', type, def, space, pos: { ...pos }, role, hp: def.hp * k, maxHp: def.hp * k, atk: def.atk * (extra.dmgMult || Math.sqrt(k)),
      armor: def.armor, speed: def.speed, range: def.range, cd: def.cd, cdT: Math.random(), value: def.value, model, moving: 0, act: 0,
      stunT: 0, slowT: 0, target: null, ...extra,
    };
    model.position.set(pos.x, space === 'world' ? this.hAt(pos.x, pos.z) : 0, pos.z);
    (space === 'world' ? this.scene : this.dungeons.list[space].scene).add(model);
    this.monsters.push(m);
    return m;
  }

  removeMonster(m) {
    m.dead = true;
    m.model.parent?.remove(m.model);
    const i = this.monsters.indexOf(m);
    if (i >= 0) this.monsters.splice(i, 1);
  }

  damageMonster(m, dmg, src) {
    if (m.dead) return;
    let d = dmg * (1 - m.armor);
    // 거점의 중심은 지키는 무리가 남아 있는 동안 단단하다
    if (m.role === 'core' && this.settlements?.guardsAlive(m.settle)) d *= 0.3;
    m.hp -= d;
    m.hitT = 0.15;
    if (src?.kind === 'adv') { m.lastHitBy = src; if (!m.target || m.target.dead) m.target = src; }
    if (m.hp <= 0) this.killMonster(m, src);
  }

  killMonster(m, killer) {
    this.removeMonster(m);
    this.stats.kills++;
    if (killer?.kind === 'adv') this.adv.onKill(killer, m);
    if (m.role === 'room') this.dungeons.onRoomKill(m);
    if (m.role === 'core') this.settlements.onCoreDown(m.settle, killer);
    // 쓰러질 때 작게 터지는 효과
    const p = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 4), new THREE.MeshBasicMaterial({ color: 0x302018, transparent: true, opacity: 0.6 }));
    p.position.set(m.pos.x, (m.space === 'world' ? this.hAt(m.pos.x, m.pos.z) : 0) + 0.5, m.pos.z);
    (m.space === 'world' ? this.scene : this.dungeons.list[m.space]?.scene)?.add(p);
    this.effects.push({ obj: p, life: 0.5, t: 0, kind: 'puff' });
  }

  nearestAdv(m, range) {
    let best = null;
    let bd = range;
    for (const a of this.adv.list) {
      if (a.space !== m.space || a.state === 'dead' || a.state === 'gone' || a.hidden) continue;
      const d = Math.hypot(a.pos.x - m.pos.x, a.pos.z - m.pos.z);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  // 마물이 향하는 곳: 성벽을 뺀 건물(성벽은 지나는 길에 막히면 부순다)
  flowTargets() { return this.buildings.filter((b) => !BUILDINGS[b.type].wall).map((b) => ({ x: b.pos.x, z: b.pos.z, r: b.r })); }

  updateMonsters(dt) {
    if (this.flowDirty) {
      this.flowDirty = false;
      this.terrain.buildFlow(this.flowTargets());
    }
    for (const m of [...this.monsters]) {
      if (m.dead) continue;
      m.moving = 0;
      if (m.act > 0) m.act = Math.max(0, m.act - dt * 2.5);
      if (m.hitT > 0) m.hitT -= dt;
      if (m.slowT > 0) m.slowT -= dt;
      if (m.def.regen) m.hp = Math.min(m.maxHp, m.hp + m.def.regen * dt);
      if (m.role === 'core') continue;
      if (m.stunT > 0) { m.stunT -= dt; continue; }
      m.cdT -= dt;
      // 대상: 가까운 모험가
      const aggro = m.role === 'camp' || m.role === 'guard' ? 7 : m.role === 'room' ? 9 : 5;
      if (m.target && (m.target.dead || m.target.state === 'dead' || m.target.space !== m.space || m.target.hidden)) m.target = null;
      if (!m.target || (m.retarget = (m.retarget || 0) - dt) < 0) {
        m.retarget = 0.8;
        const a = this.nearestAdv(m, aggro);
        if (a) m.target = a;
        else if (m.target && Math.hypot(m.target.pos.x - m.pos.x, m.target.pos.z - m.pos.z) > aggro * 2) m.target = null;
      }
      if (m.target) {
        const a = m.target;
        const d = Math.hypot(a.pos.x - m.pos.x, a.pos.z - m.pos.z);
        // 진영 마물은 진영에서 너무 멀어지면 돌아간다
        if ((m.role === 'camp' || m.role === 'guard') && Math.hypot(m.pos.x - m.camp.x, m.pos.z - m.camp.z) > 16) { m.target = null; continue; }
        if (d > m.range) this.moveTo(m, a.pos.x, a.pos.z, m.range * 0.9, m.speed, dt);
        else {
          m.face = Math.atan2(a.pos.x - m.pos.x, a.pos.z - m.pos.z);
          if (m.cdT <= 0) {
            m.cdT = m.cd;
            m.act = 1;
            if (m.range > 3) this.shot(this.eye(m), a, 0xa0ff60);
            this.adv.damage(a, m.atk, m);
          }
        }
        continue;
      }
      if (m.role === 'night') {
        // 가까운 건물을 친다
        let tb = null;
        let tbd = 2.2;
        for (const b of this.buildings) {
          const d = Math.hypot(b.pos.x - m.pos.x, b.pos.z - m.pos.z) - b.r;
          if (d < tbd) { tbd = d; tb = b; }
        }
        if (tb && tbd <= Math.max(0.6, m.range - 0.4)) {
          m.face = Math.atan2(tb.pos.x - m.pos.x, tb.pos.z - m.pos.z);
          if (m.cdT <= 0) { m.cdT = m.cd; m.act = 1; this.hurtBuilding(tb, m.atk); }
          continue;
        }
        if (m.range > 3) {
          // 궁수: 사거리 안 건물을 쏜다
          let rb = null;
          for (const b of this.buildings) if (Math.hypot(b.pos.x - m.pos.x, b.pos.z - m.pos.z) - b.r < m.range * 0.8) { rb = b; break; }
          if (rb) {
            m.face = Math.atan2(rb.pos.x - m.pos.x, rb.pos.z - m.pos.z);
            if (m.cdT <= 0) { m.cdT = m.cd; m.act = 1; this.shot(this.eye(m), { pos: rb.pos, space: 'world', model: rb.group }, 0xa0ff60); this.hurtBuilding(rb, m.atk); }
            continue;
          }
        }
        const nx = this.terrain.flowNext(m.pos.x, m.pos.z);
        const th = this.townhall;
        const goal = nx || (th ? th.pos : m.pos);
        this.moveTo(m, goal.x, goal.z, 0.05, m.speed, dt);
        continue;
      }
      if (m.role === 'camp' || m.role === 'guard') {
        // 진영 둘레를 천천히 거닌다
        m.wt = (m.wt || 0) - dt;
        if (m.wt <= 0) { m.wt = 3 + Math.random() * 4; m.wander = { x: m.camp.x + (Math.random() - 0.5) * 6, z: m.camp.z + (Math.random() - 0.5) * 6 }; }
        this.moveTo(m, m.wander.x, m.wander.z, 0.4, m.speed * 0.35, dt);
        continue;
      }
      if (m.role === 'room' && m.home) {
        this.moveTo(m, m.home.x, m.home.z, 0.5, m.speed * 0.5, dt);
      }
    }
  }

  eye(e) {
    const y = (e.space === 'world' ? this.hAt(e.pos.x, e.pos.z) : 0) + 1.2 * (e.model?.scale?.x || 1);
    return { x: e.pos.x, y, z: e.pos.z };
  }

  // 화살·마법 같은 빠른 선
  shot(from, to, color) {
    const space = to.space ?? 'world';
    const sc = space === 'world' ? this.scene : this.dungeons.list[space]?.scene;
    if (!sc) return;
    const l = lineMesh(color);
    const ty = (space === 'world' ? this.hAt(to.pos.x, to.pos.z) : 0) + 1;
    l.geometry.setFromPoints([new THREE.Vector3(from.x, from.y, from.z), new THREE.Vector3(to.pos.x, ty, to.pos.z)]);
    sc.add(l);
    this.effects.push({ obj: l, life: 0.14, t: 0, kind: 'fade' });
  }

  popText(pos, text, color, space = 'world') {
    this.ui.popText(pos, text, color, space);
  }

  // 서로 겹치지 않게 살짝 민다
  separate() {
    const ents = [];
    for (const a of this.adv.list) if (a.state !== 'dead' && a.state !== 'gone' && !a.hidden) ents.push(a);
    for (const m of this.monsters) if (m.role !== 'core') ents.push(m);
    for (let i = 0; i < ents.length; i++) {
      const a = ents[i];
      for (let j = i + 1; j < ents.length; j++) {
        const b = ents[j];
        if (a.space !== b.space) continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d2 = dx * dx + dz * dz;
        const r = 0.45 * ((a.model?.scale.x || 1) + (b.model?.scale.x || 1));
        if (d2 > r * r || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const push = (r - d) * 0.5;
        const ux = dx / d;
        const uz = dz / d;
        const tryMove = (e, sx, sz) => {
          const nx = e.pos.x + sx;
          const nz = e.pos.z + sz;
          if (e.space === 'world' && this.terrain.blocked(nx, nz)) return;
          e.pos.x = nx;
          e.pos.z = e.space === 'world' ? nz : this.clampInterior(nx, nz);
        };
        tryMove(a, -ux * push, -uz * push);
        tryMove(b, ux * push, uz * push);
      }
    }
  }

  // ---------- 낮과 밤 ----------
  // P19: 해질녘(낮 끝 30초)에 거점마다 공격대가 떠나고, 오는 길이 붉게 보인다. 밤이 짧아(50초) 미리 떠난다.
  startDusk() {
    if (this.duskDone) return;
    this.duskDone = true;
    const n = this.nightCount + 1;
    this.dungeons.onNightStart(n);
    const glow = Math.min(1.8, 1 + 0.01 * this.citizens.length + 0.03 * this.adv.alive().length);
    this.nightPlan = [...this.dungeons.nightSpawns(n), ...this.settlements.raids(n, glow)].sort((a, b) => a.t - b.t);
    this.nightStartT = this.t;
    this.nightSpawned = 0;
    this.nightDmg = 0;
    const from = this.settlements.active().filter((st) => st.raidSize).map((st) => `${st.def.name} ${st.raidSize}`);
    if (this.nightPlan.length) this.addNews(`해질녘: 공격대가 떠났다(${from.join(', ') || this.nightPlan.length}). 붉은 선이 오는 길이다.`, 'bad');
    this.logEvent('dusk', { n, spawns: this.nightPlan.length, from });
  }

  startNight() {
    if (this.p19 && !this.duskDone) this.startDusk();
    this.phase = 'night';
    this.nightCount++;
    this.phaseT = this.p.nightLength;
    this.cancelPlacing();
    if (!this.p19) {
      this.nightDmg = 0;
      this.nightStartT = this.t;
      this.dungeons.onNightStart();
      this.nightPlan = this.dungeons.nightSpawns(this.nightCount);
      this.nightSpawned = 0;
      this.miracles.onNight();
    }
    this.ui.nightGuide();
    this.logEvent('night', { n: this.nightCount, spawns: this.nightPlan.length });
    const left = this.nightPlan.length + this.monsters.filter((m) => m.role === 'night').length;
    this.ui.toast(`${this.day}일째 밤 · 마물이 옵니다 (${left})`);
    this.ui.refresh();
  }

  startDay() {
    // 남은 밤 마물은 새벽에 흩어진다
    for (const m of [...this.monsters]) if (m.role === 'night') this.removeMonster(m);
    this.stats.nightDamage.push(Math.round(this.nightDmg || 0));
    this.day++;
    this.phase = 'day';
    this.phaseT = this.p.dayLength;
    this.miracles.aiming = null;
    // 새벽 정산: 식량, 일당, 밥값
    const advs = this.adv.alive();
    const eat = Math.round(this.citizens.length * 1 + advs.length * 1.5);
    this.res.food -= eat;
    this.starving = this.res.food < 0;
    if (this.starving) { this.res.food = 0; this.stats.starved++; this.addNews('식량이 모자라 마을이 굶주린다. 시민이 절반만 일한다.', 'bad'); }
    // 시민 세금: 새벽마다 시민 한 명당 1금화(굶주리면 없음)
    if (!this.starving) { const tax = this.citizens.length; this.res.gold += tax; this.stats.citizenTax = (this.stats.citizenTax || 0) + tax; }
    this.adv.onDawn();
    this.dungeons.onDayStart();
    if (this.p19) {
      this.duskDone = false;
      this.settlements.onDayStart();
      if (this.blessing) this.logEvent('blessEnd', { id: this.blessing });
      this.blessing = null;
      if (this.get('church') && this.res.faith >= 25) this.addNews('새벽: 교회에서 오늘의 축복을 고를 수 있다.', 'good');
    }
    this.logEvent('day', { day: this.day, res: { ...this.res }, adv: advs.length, cit: this.citizens.length });
    this.stats.days.push({ day: this.day, adv: advs.length, cit: this.citizens.length, gold: Math.round(this.res.gold) });
    this.ui.toast(`${this.day}일째 아침`);
    this.ui.refresh();
  }

  skipDay() {
    if (this.phase !== 'day' || this.ended) return;
    this.stats.daySkips++;
    this.logEvent('skipDay', { left: Math.round(this.phaseT) });
    this.startNight();
  }

  updatePhase(dt) {
    this.phaseT -= dt;
    if (this.p19 && this.phase === 'day' && this.phaseT <= (this.p.duskLead || 30)) this.startDusk();
    if (this.phase === 'night' || this.duskDone) {
      while (this.nightPlan.length && this.nightPlan[0].t <= this.t - this.nightStartT) {
        const s = this.nightPlan.shift();
        this.spawnMonster(s.type, 'world', s.pos, 'night', { mult: s.mult || 1, from: s.from });
        this.nightSpawned++;
      }
    }
    if (this.phase === 'night') {
      const left = this.monsters.some((m) => m.role === 'night');
      if (this.phaseT <= 0 || (!this.nightPlan.length && !left && this.t - this.nightStartT > 15)) {
        if (this.p19 && this.phaseT > 3) { this.ui.toast('공격대를 모두 막았다 · 날이 일찍 밝는다'); this.addNews('공격대를 모두 막아 날이 일찍 밝았다.', 'good'); }
        this.startDay();
      }
    } else if (this.phaseT <= 0) this.startNight();
    const target = this.phase === 'day' ? 1 : 0;
    this.dayF += (target - this.dayF) * Math.min(1, dt * 1.5);
    this.world.setDayFactor(this.dayF);
  }

  // ---------- 흐름 ----------
  // 시험 통과: 던전을 모두 없애고(P19에서는 거점도 모두 무너뜨리면)
  checkVictory() {
    if (this.victoryT > 0 || this.ended) return;
    const dun = this.dungeons.list.every((d) => d.state === 'cleared');
    const set = !this.settlements || this.settlements.list.every((st) => st.state === 'cleared');
    if (dun && set) { this.victoryT = 5; this.addNews(this.p19 ? '이 땅의 거점과 던전이 모두 사라졌다.' : '이 땅의 던전이 모두 사라졌다.', 'good'); }
  }

  finish(result) {
    if (this.ended) return;
    this.ended = true;
    this.result = result;
    this.logEvent('end', { result });
    this.ui.openSummary(result);
  }

  cycleSpeed() {
    const steps = [1, 2, 4, 8];
    this.speed = steps[(steps.indexOf(this.speed) + 1) % steps.length];
    this.ui.toast(`배속 ×${this.speed}`);
    this.ui.refresh();
  }

  loop(now) {
    if (this.disposed) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    for (let i = 0; i < this.speed && !this.paused && !this.ended; i++) this.update(dt);
    this.world.update(dt);
    this.updateVisuals(dt);
    if (this.view.mode === 'interior') this.dungeons.render(this.view.d);
    else this.world.render();
    this.ui.frame(dt);
    requestAnimationFrame(this.loop);
  }

  update(dt) {
    this.t += dt;
    this.updatePhase(dt);
    if (this.ended) return;
    if (this.victoryT > 0) { this.victoryT -= dt; if (this.victoryT <= 0) { this.finish('victory'); return; } }
    this.updateBuildings(dt);
    this.updateCitizens(dt);
    this.adv.update(dt);
    this.updateMonsters(dt);
    this.dungeons.update(dt);
    this.settlements?.update(dt);
    if (!this.p19) this.miracles.update(dt);
    this.separate();
    this.stats.maxAdv = Math.max(this.stats.maxAdv, this.adv.alive().length);
  }

  updateVisuals(dt) {
    const place = (e, space) => {
      const y = space === 'world' ? this.hAt(e.pos.x, e.pos.z) : 0;
      e.model.position.set(e.pos.x, y, e.pos.z);
      if (e.face != null && e.role !== 'core') {
        let d = e.face - e.model.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        e.model.rotation.y += d * Math.min(1, dt * 10);
      }
      if (e.model.userData.kind !== 'static') animate(e.model, dt * this.speed, e.moving || 0, e.act || 0);
    };
    for (const c of this.citizens) place(c, 'world');
    for (const a of this.adv.list) if (a.model.visible) place(a, a.space);
    for (const m of this.monsters) {
      place(m, m.space);
      // 맞으면 잠깐 하얗게: 크기를 살짝 키워 대신한다
      const s = (m.baseScale ||= m.model.scale.x);
      m.model.scale.setScalar(m.hitT > 0 ? s * 1.08 : s);
    }
    for (const b of this.buildings) {
      if (b.hitT > 0) { b.hitT -= dt; b.group.position.x = b.pos.x + (Math.random() - 0.5) * 0.15; }
      else b.group.position.x = b.pos.x;
      if (!b.done) b.group.scale.y = 0.3 + b.progress * 0.7;
      else b.group.scale.y = 1;
    }
    for (const e of [...this.effects]) {
      e.t += dt * this.speed;
      const k = e.t / e.life;
      if (e.kind === 'fade' && e.obj.material) e.obj.material.opacity = 0.9 * (1 - k);
      if (e.kind === 'puff') { e.obj.scale.setScalar(1 + k * 2); e.obj.material.opacity = 0.6 * (1 - k); }
      if (e.kind === 'pillar') { e.obj.material.opacity = 0.7 * (1 - k); e.obj.scale.x = e.obj.scale.z = 1 + k * 0.5; }
      if (e.kind === 'ring') { e.obj.scale.setScalar(1 + k * 0.3); e.obj.material.opacity = 0.6 * (1 - k); }
      if (e.kind === 'linger' && k > 0.8) e.obj.position.y -= dt * 0.2;
      if (k >= 1) { e.obj.parent?.remove(e.obj); this.effects.splice(this.effects.indexOf(e), 1); }
    }
    this.dungeons.visuals(dt);
    this.settlements?.visuals(dt);
    if (!this.p19) this.miracles.visuals(dt);
  }

  // ---------- 입력 ----------
  bindInput() {
    const cv = this.world.canvas;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      sfx.unlock?.();
      if (this.ended || this.paused) return;
      if (e.button === 2) { this.cancelPlacing(); this.miracles.aiming = null; this.ui.refresh(); return; }
      if (e.button !== 0) return;
      const pt = this.mousePoint();
      if (!pt) return;
      if (!this.p19 && this.miracles.aiming) { this.miracles.cast(this.miracles.aiming, pt); return; }
      if (this.placing && pt.space === 'world') { this.tryPlace({ x: pt.x, z: pt.z }); return; }
      this.pick(pt);
    });
    this.onKey = (e) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (k === 'f') this.cycleSpeed();
      if (k === 'n') this.skipDay();
      if (k === 'escape') {
        if (this.placing) this.cancelPlacing();
        else if (this.miracles.aiming) { this.miracles.aiming = null; this.ui.refresh(); }
        else if (this.view.mode === 'interior') this.setView({ mode: 'world' });
        else this.select(null);
      }
      if (k === 'tab') { e.preventDefault(); this.ui.toggleRoster(); }
      if (k === 'm' && this.p19) this.toggleMap();
      if (k === 'p') this.togglePixel();
      if ((k === '[' || k === ']') && this.world.pixelOn) this.pixelSize(k === ']' ? 1 : -1);
      // 낮: 숫자키로 짓기(같은 키를 다시 누르면 취소). 밤(P18): 숫자키는 기적.
      const bi = BUILD_KEYS.indexOf(k);
      if (bi >= 0 && this.phase === 'day' && !this.ended) {
        const type = (this.p19 ? BUILD_ORDER19 : BUILD_ORDER)[bi];
        if (type) { if (this.placing === type) this.cancelPlacing(); else this.startPlacing(type); }
        return;
      }
      const mi = !this.p19 && this.phase === 'night' && this.miracles.list().find((m) => m.key === k);
      if (mi) this.miracles.aim(mi.id);
    };
    window.addEventListener('keydown', this.onKey);
  }

  // 마우스가 가리키는 바닥 좌표(마을 또는 던전 안)
  mousePoint() {
    if (this.view.mode === 'interior') {
      const p = this.dungeons.mouse(this.view.d);
      return p ? { space: this.view.d, x: p.x, z: p.z } : null;
    }
    const m = this.world.mouseGround;
    return { space: 'world', x: m.x, z: m.z };
  }

  pick(pt) {
    // 모험가 → 무덤 → 던전 → 건물 순
    let best = null;
    let bd = 1.6;
    for (const a of this.adv.list) {
      if (a.space !== pt.space || a.state === 'gone' || a.hidden) continue;
      if (a.state === 'dead') continue;
      const d = Math.hypot(a.pos.x - pt.x, a.pos.z - pt.z);
      if (d < bd) { bd = d; best = { kind: 'adv', ref: a }; }
    }
    if (!best && pt.space === 'world') {
      for (const a of this.adv.list) {
        if (a.state !== 'dead' || !a.grave) continue;
        if (Math.hypot(a.grave.position.x - pt.x, a.grave.position.z - pt.z) < 1.2) best = { kind: 'grave', ref: a };
      }
      if (!best) for (const d of this.dungeons.list) if (Math.hypot(d.pos.x - pt.x, d.pos.z - pt.z) < 5) best = { kind: 'dungeon', ref: d };
      if (!best && this.settlements) {
        for (const st of this.settlements.list) if (st.state === 'active' && Math.hypot(st.pos.x - pt.x, st.pos.z - pt.z) < (st.type === 'fort' ? 6.5 : 4.5)) best = { kind: 'settle', ref: st };
        if (!best) for (const rn of this.settlements.ruins) if (Math.hypot(rn.pos.x - pt.x, rn.pos.z - pt.z) < 2) best = { kind: 'ruin', ref: rn };
      }
      if (!best) for (const b of this.buildings) if (Math.hypot(b.pos.x - pt.x, b.pos.z - pt.z) < b.r + 0.4) best = { kind: 'building', ref: b };
    }
    this.select(best);
  }

  select(s) {
    if (s?.kind === 'adv' && s.ref !== this.selected?.ref) { this.stats.advViews = (this.stats.advViews || 0) + 1; this.logEvent('selectAdv', { name: s.ref.name }); }
    this.selected = s;
    this.ui.renderSelection();
  }

  setView(v) {
    this.view = v;
    this.ui.onView();
  }

  focus(pos) {
    this.world.target.set(pos.x, 0, pos.z);
    if (this.bigMap) this.toggleMap();
  }

  // 픽셀아트 화면(P, [ ] 픽셀 크기). 전후 비교용. 고른 값은 이 브라우저에 남는다.
  loadPixel() {
    let v = 0;
    try { v = Number(localStorage.getItem('afterlife-pixel') || 0); } catch { /* 저장소 없음 */ }
    this.pixelPx = v || 3;
    this.world.setPixel(v > 0, this.pixelPx);
  }

  savePixel() { try { localStorage.setItem('afterlife-pixel', this.world.pixelOn ? String(this.pixelPx) : '0'); } catch { /* 저장소 없음 */ } }

  togglePixel() {
    this.world.setPixel(!this.world.pixelOn, this.pixelPx);
    this.savePixel();
    this.stats.pixelToggles = (this.stats.pixelToggles || 0) + 1;
    this.logEvent('pixel', { on: this.world.pixelOn, px: this.pixelPx });
    this.ui.toast(this.world.pixelOn ? `픽셀아트 켬 (픽셀 ${this.pixelPx}배 · [ ]로 크기)` : '픽셀아트 끔 (원래 화면)');
    this.ui.refresh();
  }

  pixelSize(d) {
    this.pixelPx = Math.max(2, Math.min(6, this.pixelPx + d));
    this.world.setPixel(true, this.pixelPx);
    this.savePixel();
    this.ui.toast(`픽셀 ${this.pixelPx}배`);
    this.ui.refresh();
  }

  // 큰 지도 보기(M): 멀리 올려 땅 전체와 거점을 본다
  toggleMap() {
    if (this.view.mode !== 'world') return;
    const w = this.world;
    if (!this.bigMap) {
      this.bigMap = { d: w.distance, x: w.target.x, z: w.target.z, fn: w.scene.fog.near, ff: w.scene.fog.far };
      w.distance = this.world.mapSize * 1.3;
      w.scene.fog.near = w.distance * 1.2;
      w.scene.fog.far = w.distance * 3;
      w.target.set(0, 0, 0);
      this.stats.mapViews = (this.stats.mapViews || 0) + 1;
    } else {
      w.distance = this.bigMap.d;
      w.scene.fog.near = this.bigMap.fn;
      w.scene.fog.far = this.bigMap.ff;
      w.target.set(this.bigMap.x, 0, this.bigMap.z);
      this.bigMap = null;
    }
    this.ui.refresh();
  }

  dispose() {
    this.disposed = true;
    window.removeEventListener('keydown', this.onKey);
    this.world.dispose();
  }
}
