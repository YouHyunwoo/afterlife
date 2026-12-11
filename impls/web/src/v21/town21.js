import * as THREE from 'three';
import { World } from '../game/world.js';
import { Terrain } from '../game/terrain.js';
import { mulberry32 } from '../game/rng.js';
import { DAY, LIGHT, setDay, BUILD, MENU, RECRUIT, ADV_MAX, josa } from './content21.js';
import { buildingModel, scaffold, rubble, animate, treeModel, rockModel, ringMesh, discMesh, mat } from '../v18/models18.js';
import { People } from './people21.js';
import { Wild } from './wild21.js';
import { Advs } from './adv21.js';
import { UI21 } from './ui21.js';
import { Dots } from './dots21.js';
import { Rise, patchParams } from './rise22.js';
import { MapArt, Chooser } from './map22.js';

// 울타리 칸이 같은 칸인가: 자리만 가까운 게 아니라 방향·길이도 같아야 한다.
// (P27: 곧은 칸 자리에 비스듬한 칸이 생기면 가운데가 0.7m밖에 안 떨어져, 옛 칸이 옛 방향 그대로 남아 이음매가 어긋났다)
function sameSeg(q, p) {
  if (Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) >= 1.1) return false;
  if (q.ang == null || p.ang == null) return true;
  let d = Math.abs(q.ang - p.ang) % Math.PI;
  d = Math.min(d, Math.PI - d);
  return d < 0.3 && Math.abs((q.len || 0) - (p.len || 0)) < 0.3;
}

// P21(99번): 플레이어는 건물 아이콘을 눌러 "짓자"는 신호만 준다. 신호는 큐에 쌓이고 시민이 순서대로 짓는다.
// 재료가 모자라면 시민이 알아서 나무꾼·석공으로 나뉘어 캔다. 늑대는 낮에 굴에 쌓이고 밤에 쳐들어온다(둘째 밤부터 엘리트).
// 길드를 지으면 모험가가 와서 마을을 지킨다. 5일을 버티면 통과, 영주관이 무너지면 끝.
export class Town21 {
  constructor(root, protoId, proto, params, variant) {
    this.root = root;
    this.protoId = protoId;
    this.proto = proto;
    this.baseParams = params;
    // P22: 강화를 설정에 얹고 같은 씨앗으로(무너지면 같은 땅에서 다시)
    if (params.fallRise) params = patchParams(params);
    this.p = params;
    this.variant = variant;
    this.questions = proto.questions;
    this.rng = mulberry32(params.seed || 1);
    this.world = new World(root, params.mapSize);
    this.scene = this.world.scene;
    this.world.yaw = Math.PI / 4;
    this.world.perspCam.far = params.mapSize * 3;
    this.world.perspCam.updateProjectionMatrix();
    this.terrain = new Terrain(this);
    this.hAt = (x, z) => this.terrain.heightAt(x, z);

    this.t = 0;
    // 하루 길이: p.dayLen초(없으면 240). 시계를 빨리 돌리지 않고 낮·밤 시간 자체를 줄인다
    setDay(params.dayLen ?? 240, params.lightK ?? 0.75);
    this.speed = 1;
    this.slow = 1;
    this.tempo = params.tempo ?? 1; // 기본 템포(배속 ×1일 때도 이만큼 빠르게 흐른다)
    this.paused = false;
    this.ended = false;
    this.started = false;
    this.day = 1;
    this.dayF = 1;
    this.buildings = [];
    this.nodes = [];
    this.effects = [];
    this.news = [];
    this.log = [];
    this.stock = { wood: params.startWood ?? 20, stone: params.startStone ?? 6 };
    this.queue = []; // { id, type, b (공사장 건물, 자리를 잡았으면), fence: true }
    this.fence = { r: 0, segs: [], tear: [] }; // tear: 둘레가 바뀌어 걷어야 할 옛 칸(P22, 목수가 먼저 걷는다)
    this.stats = {
      gathered: { wood: 0, stone: 0 }, built: {}, queued: {}, cancels: 0, immigrants: 0, died: 0, wolvesKilled: 0, elitesKilled: 0,
      raids: 0, advCame: 0, advDied: 0, recruits: 0, maxPop: 0, maxAdv: 0, citViews: 0, advViews: 0, days: [], fenceBroken: 0, manorLow: params.manorHp ?? 600, placedHand: 0, placedAuto: 0,
    };

    this.spawnResources();
    this.people = this.makePeople();
    this.wild = this.makeWild();
    this.advs = new Advs(this);
    this.ui = this.makeUI();
    this.dots = new Dots(this);
    this.mapArt = params.map2d ? new MapArt(this) : null; // P22: 2D 지도(시작 자리 고르기 · 멀어지면 간소한 지도)
    this.rise = params.fallRise ? new Rise(this) : null;
    this.loadPixel();
    this.loadView();
    this.bindInput();
    this.beginChoose();
    this.rise?.autoStart();

    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // P24가 바꿔 끼운다
  makePeople() { return new People(this); }
  makeWild() { return new Wild(this); }
  makeUI() { return new UI21(this); }

  logEvent(type, data = {}) { this.log.push({ t: Math.round(this.t * 10) / 10, type, ...data }); }

  addNews(text, kind = '') {
    text = josa(text);
    this.news.unshift({ t: this.t, day: this.day, text, kind });
    if (this.news.length > 80) this.news.length = 80;
    this.ui?.renderNews();
    this.logEvent('news', { text });
  }

  get tod() { return this.t % DAY; }
  get dark() { return this.tod >= LIGHT; }

  // ---------- 땅과 자원 ----------
  spawnResources() {
    const p = this.p;
    const half = this.world.half - 4;
    this.forests = [];
    this.rockFields = [];
    const place = (type, cx, cz, count, spread) => {
      for (let i = 0; i < count; i++) {
        const a = this.rng() * Math.PI * 2;
        const r = Math.sqrt(this.rng()) * spread;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        if (Math.abs(x) > half || Math.abs(z) > half) continue;
        if (this.terrain.blockedCircle({ x, z }, 0.7)) continue;
        if (this.nodes.some((n) => Math.abs(n.pos.x - x) < 1.5 && Math.abs(n.pos.z - z) < 1.5)) continue;
        this.addNode(type, { x, z });
      }
    };
    const rnd = (k) => (this.rng() - 0.5) * 2 * k;
    if (p.terrainNatural) {
      // 자연 지형: 숲은 낮은 땅에 여러 덩이가 겹친 모양, 바위밭은 산기슭에
      const T = this.terrain;
      const pick = (ok) => {
        for (let t = 0; t < 40; t++) { const q = { x: rnd(half * 0.95), z: rnd(half * 0.95) }; if (ok(q)) return q; }
        return { x: rnd(half * 0.95), z: rnd(half * 0.95) };
      };
      const lobes = (c, r, list, type, dens) => {
        const parts = [{ x: c.x, z: c.z, r }];
        const m = 2 + Math.floor(this.rng() * 3);
        for (let q = 0; q < m; q++) {
          const a = this.rng() * Math.PI * 2;
          const d = r * (0.55 + this.rng() * 0.45);
          parts.push({ x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d, r: r * (0.4 + this.rng() * 0.35) });
        }
        for (const f of parts) { list.push(f); place(type, f.x, f.z, Math.round(f.r * dens), f.r); }
      };
      for (let k = 0; k < (p.forests || 22); k++) {
        const c = pick((q) => !T.blocked(q.x, q.z) && T.heightAt(q.x, q.z) < 3.4);
        lobes(c, 6 + this.rng() * 8, this.forests, 'tree', 2.4);
      }
      for (let k = 0; k < (p.rockFields || 12); k++) {
        const c = pick((q) => !T.blockedCircle(q, 2) && T.blockedCircle(q, 9));
        lobes(c, 4 + this.rng() * 5, this.rockFields, 'rock', 2);
      }
      for (let k = 0; k < (p.groves || 40); k++) place(this.rng() < 0.6 ? 'tree' : 'rock', rnd(half), rnd(half), 5, 3.5);
      return;
    }
    for (let k = 0; k < (p.forests || 22); k++) {
      const c = { x: rnd(half * 0.95), z: rnd(half * 0.95), r: 9 + this.rng() * 12 };
      this.forests.push(c);
      place('tree', c.x, c.z, Math.round(c.r * 2.6), c.r);
    }
    for (let k = 0; k < (p.rockFields || 12); k++) {
      const c = { x: rnd(half * 0.95), z: rnd(half * 0.95), r: 6 + this.rng() * 7 };
      this.rockFields.push(c);
      place('rock', c.x, c.z, Math.round(c.r * 2.2), c.r);
    }
    for (let k = 0; k < (p.groves || 40); k++) place(this.rng() < 0.6 ? 'tree' : 'rock', rnd(half), rnd(half), 5, 3.5);
  }

  addNode(type, pos) {
    const model = type === 'tree' ? treeModel(this.rng) : rockModel(this.rng);
    model.position.set(pos.x, this.hAt(pos.x, pos.z), pos.z);
    this.scene.add(model);
    const n = { type, pos, amount: type === 'tree' ? this.p.treeAmount : this.p.rockAmount, model, busy: 0 };
    this.nodes.push(n);
    return n;
  }

  removeNode(n) {
    this.scene.remove(n.model);
    const i = this.nodes.indexOf(n);
    if (i >= 0) this.nodes.splice(i, 1);
  }

  // ---------- 시작 지점 ----------
  get startR() { return this.p.mapSize / 4; }
  // P22: 원 대신 사각 영역. 가장자리 둘레 startMargin(m)은 여백이라 고를 수 없다
  get startHalf() { return this.p.startMargin != null ? this.world.half - this.p.startMargin : null; }

  beginChoose() {
    const w = this.world;
    this.choosing = true;
    w.distance = this.p.mapSize * 1.05;
    w.target.set(0, 0, 0);
    if (this.mapArt) { this.chooser = new Chooser(this, this.mapArt); return; }
    this.startRing = ringMesh(this.startR, 0xffe08a, 0.8);
    this.startRing.userData.R = this.startR;
    this.startRing.material.depthTest = false; // 언덕·바위에 묻혀 끊기지 않게
    this.startRing.renderOrder = 4;
    this.startRing.position.y = 0.4;
    this.startDisc = discMesh(this.startR, 0xffe08a, 0.07);
    this.startDisc.position.y = 0.3;
    this.scene.add(this.startRing, this.startDisc);
    this.chooseMark = ringMesh(3, 0x7fe9ff, 0.9);
    this.chooseMark.userData.R = 3;
    // 땅 굴곡에 가려 끊기지 않게 땅 위에 겹쳐 그린다
    this.chooseMark.material.depthTest = false;
    this.chooseMark.renderOrder = 5;
    this.chooseMark.visible = false;
    this.scene.add(this.chooseMark);
    w.scene.fog.near = w.distance * 1.4;
    w.scene.fog.far = w.distance * 3;
    this.ui.chooseGuide();
  }

  startOk(pos) {
    if (this.startHalf != null) {
      if (Math.abs(pos.x) > this.startHalf || Math.abs(pos.z) > this.startHalf) return { ok: false, why: '가장자리 여백에는 세울 수 없습니다' };
    } else if (Math.hypot(pos.x, pos.z) > this.startR) return { ok: false, why: '노란 원 안에서 고르세요' };
    if (this.terrain.blockedCircle(pos, 3.4)) return { ok: false, why: '평평한 땅이 아닙니다' };
    return { ok: true };
  }

  chooseStart(pos) {
    const ok = this.startOk(pos);
    if (!ok.ok) { this.ui.toast(ok.why); return false; }
    this.scene.remove(this.startRing, this.startDisc, this.chooseMark);
    this.chooser?.close();
    this.chooser = null;
    this.choosing = false;
    this.home = { x: pos.x, z: pos.z };
    for (const n of [...this.nodes]) if (Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < 6) this.removeNode(n);
    const m = this.addBuilding('manor', pos, true);
    m.hp = m.maxHp;
    this.people.start(m);
    this.wild.start();
    const w = this.world;
    w.distance = 46;
    w.target.set(pos.x, 0, pos.z + 4);
    w.scene.fog.near = 70 * Math.max(1, this.p.mapSize / 56);
    w.scene.fog.far = 150 * Math.max(1, this.p.mapSize / 56);
    this.started = true;
    this.logEvent('start', { x: Math.round(pos.x), z: Math.round(pos.z) });
    this.rise?.onStart(pos);
    this.addNews('첫 정착민들이 이 땅에 영주관을 세웠다. 아래 아이콘을 눌러 지을 것을 알려 주자.', 'good');
    this.ui.intro();
    this.ui.refresh();
    return true;
  }

  // ---------- 건물 ----------
  get manor() { return this.buildings.find((b) => b.type === 'manor'); }
  count(type) { return this.buildings.filter((b) => b.type === type && b.done && !b.ruined).length; }
  get(type) { return this.buildings.find((b) => b.type === type && b.done && !b.ruined); }

  addBuilding(type, pos, done = false) {
    const d = BUILD[type];
    const cost = this.costOf(type);
    const hp0 = type === 'manor' ? (this.p.manorHp ?? d.hp) : d.hp;
    const group = new THREE.Group();
    group.position.set(pos.x, this.hAt(pos.x, pos.z), pos.z);
    this.scene.add(group);
    const b = {
      id: (this.bid = (this.bid || 0) + 1), type, pos: { x: pos.x, z: pos.z }, r: d.r, group, done, progress: done ? 1 : 0,
      hp: hp0, maxHp: hp0, residents: [], beds: type === 'manor' ? this.p.manorBeds ?? d.beds : d.beds || 0, planned: !done, // planned: 자리만 잡은 고스트(시민이 짓기 시작하면 공사장)
      site: done ? null : { wood: 0, stone: 0, needWood: cost.wood || 0, needStone: cost.stone || 0, work: 0 },
    };
    this.buildings.push(b);
    this.refreshModel(b);
    for (const n of [...this.nodes]) if (Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < b.r + 0.8) this.removeNode(n);
    this.terrain.flowDirty = true;
    return b;
  }

  // 짓는 값(P22: 길드 후원이면 길드 값이 싸다)
  costOf(type) {
    const c = BUILD[type].cost || {};
    const k = type === 'guild' ? this.p.guildCostMult ?? 1 : 1;
    return { wood: Math.ceil((c.wood || 0) * k), stone: Math.ceil((c.stone || 0) * k) };
  }

  refreshModel(b) {
    b.group.clear();
    if (b.ruined) { b.group.add(rubble(b.r)); return; }
    if (b.planned) { b.group.add(this.ghostModel(b.type)); return; }
    if (!b.done) { b.group.add(scaffold(b.r)); return; }
    b.group.add(buildingModel(b.type === 'manor' ? 'townhall' : b.type, 1));
    if (b.type === 'manor') { b.piles = new THREE.Group(); b.group.add(b.piles); b.pileKey = ''; }
  }

  // 고스트: 지을 건물의 반투명한 모습
  ghostModel(type) {
    const m = buildingModel(type, 1);
    m.traverse((o) => {
      if (!o.isMesh) return;
      const gm = o.material.clone();
      gm.transparent = true;
      gm.opacity = 0.35;
      gm.depthWrite = false;
      o.material = gm;
      o.castShadow = false;
    });
    return m;
  }

  // 시민이 처음 손을 대면 고스트 → 공사장. 집이 울타리 위면 그 칸을 걷는다(나무는 돌려받음)
  startSite(b) {
    if (!b.planned) return;
    b.planned = false;
    this.refreshModel(b);
    const F = this.fence;
    const hit = F.segs.filter((q) => Math.hypot(q.pos.x - b.pos.x, q.pos.z - b.pos.z) < b.r + 1);
    if (hit.length) {
      for (const q of hit) { if (q.model) this.scene.remove(q.model); if (q.paid) this.stock.wood += 1; }
      F.segs = F.segs.filter((q) => !hit.includes(q));
    }
    this.logEvent('siteStart', { b: b.type });
  }

  // 영주관 창고 더미: 쌓인 양만큼 통나무·돌이 보인다
  updatePiles(b) {
    const S = this.stock;
    const n = { wood: Math.min(15, Math.ceil(S.wood / 6)), stone: Math.min(12, Math.ceil(S.stone / 5)) };
    const key = `${n.wood}|${n.stone}`;
    if (key === b.pileKey) return;
    b.pileKey = key;
    b.piles.clear();
    const logM = this._logM ||= mat(0x9a6438);
    const stoneM = this._stoneM ||= mat(0xa8aab4);
    for (let i = 0; i < n.wood; i++) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.1, 6), logM);
      l.rotation.z = Math.PI / 2;
      l.position.set(3.2 + (i % 3) * 0.02, 0.17 + Math.floor(i / 3) * 0.3, -1 + (i % 3) * 0.32);
      b.piles.add(l);
    }
    for (let i = 0; i < n.stone; i++) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), stoneM);
      r.position.set(3.0 + (i % 3) * 0.42, 0.22 + Math.floor(i / 6) * 0.36, 1.0 + (Math.floor(i / 3) % 2) * 0.4);
      b.piles.add(r);
    }
  }

  // ---------- 짓기 큐(플레이어의 신호) ----------
  canQueue(type) {
    const d = BUILD[type];
    if (d.unique && (this.buildings.some((b) => b.type === type) || this.queue.some((q) => q.type === type))) return `${d.name}(은) 하나만 지을 수 있습니다`;
    if (type === 'fence' && this.queue.some((q) => q.type === 'fence')) return '울타리가 이미 큐에 있습니다';
    if (type === 'fence' && this.fence.circles && !this.fenceStale() && this.fence.segs.every((q) => q.built && q.hp > 0)) return '울타리가 이미 마을 영역을 다 둘렀습니다';
    return null;
  }

  // pos: 플레이어가 고른 자리(P21b). 없으면 마을이 고른다. 울타리는 자리가 없다(마을 영역 둘레)
  enqueue(type, pos = null) {
    const d = BUILD[type];
    const no = this.canQueue(type);
    if (no) { this.ui.toast(no); return false; }
    const q = { id: (this.qid = (this.qid || 0) + 1), type, byHand: !!pos };
    if (pos) {
      // 잔해 위에 놓으면 잔해를 치우고 짓는다
      const r = BUILD[type].r;
      let back = 0;
      const ruins = this.buildings.filter((o) => o.ruined && Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < o.r + r + 0.6);
      for (const o of ruins) back += this.clearRuin(o);
      if (ruins.length) this.addNews(`🧹 잔해를 치웠다${back ? ` (🪵${back} 돌려받음)` : ''}.`, '');
      q.b = this.addBuilding(type, pos); // 고른 자리에는 바로 공사장(재료·짓기는 큐 순서대로)
    }
    this.queue.push(q);
    this.stats.queued[type] = (this.stats.queued[type] || 0) + 1;
    this.stats[pos ? 'placedHand' : 'placedAuto']++;
    this.logEvent('queue', { b: type, hand: !!pos });
    this.placeQueue();
    this.people.plan();
    this.ui.toast(`${d.icon} ${d.name} 큐에 넣음 (${this.queue.length}번째${pos ? '' : this.p.placeMode ? ' · 마을이 자리를 고름' : ''})`);
    this.ui.refresh();
    return true;
  }

  // ---------- 놓기(P21b): 아이콘 → 땅에 미리보기 → 클릭 ----------
  beginPlace(type) {
    if (!this.started || this.ended) return;
    if (!this.p.placeMode || type === 'fence') { this.enqueue(type); return; }
    if (this.placing === type) { this.enqueue(type); this.endPlace(); return; } // 같은 아이콘을 한 번 더 = 마을이 고름
    const no = this.canQueue(type);
    if (no) { this.ui.toast(no); return; }
    this.endPlace();
    this.placing = type;
    const g = new THREE.Group();
    {
      const r = BUILD[type].r;
      const ring = ringMesh(r + 0.3, 0x7fe9ff, 0.9);
      ring.userData.R = r + 0.3;
      const disc = discMesh(r + 0.3, 0x7fe9ff, 0.25);
      g.add(ring, disc);
      g.userData.ring = ring;
      g.userData.disc = disc;
      if (type === 'tower') { const reach = ringMesh(16, 0xffd0a0, 0.35); reach.userData.R = 16; g.add(reach); }
      if (type === 'house') { const terr = ringMesh(this.terrR('house'), 0xffe08a, 0.45); terr.userData.R = this.terrR('house'); g.add(terr); } // 이 집이 넓힐 영역
    }
    g.position.y = 0.3;
    g.visible = false;
    this.scene.add(g);
    this.ghost = g;
    this.ui.placeGuide(type);
    this.ui.refresh();
  }

  endPlace() {
    if (this.ghost) this.scene.remove(this.ghost);
    this.ghost = null;
    this.placing = null;
    this.ui.placeGuide(null);
    this.ui.refresh();
  }

  placeOk(type, pos) {
    const m = this.manor.pos;
    const half = this.world.half - 4;
    if (Math.abs(pos.x) > half || Math.abs(pos.z) > half) return { ok: false, why: '땅 끝입니다' };
    const dm = Math.hypot(pos.x - m.x, pos.z - m.z);
    const r = BUILD[type].r;
    if (dm > (this.p.placeMax ?? 42)) return { ok: false, why: '영주관에서 너무 멉니다' };
    if (this.terrain.blockedCircle(pos, r + 0.4)) return { ok: false, why: '평평한 땅이 아닙니다' };
    if (this.buildings.some((o) => !o.ruined && Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < o.r + r + 0.6)) return { ok: false, why: '다른 건물과 겹칩니다' }; // 잔해 위는 놓을 수 있다(치우고 짓는다)
    if (type !== 'house' && this.fence.segs.some((q) => Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z) < r + 1)) return { ok: false, why: '울타리 위입니다' }; // 집은 울타리 위에도 놓는다(영역이 넓어지므로)
    if (this.wild.dens.some((d) => Math.hypot(d.pos.x - pos.x, d.pos.z - pos.z) < 14)) return { ok: false, why: '늑대 굴에 너무 가깝습니다' };
    return { ok: true };
  }

  placeAt(pt, keep) {
    const type = this.placing;
    const ok = this.placeOk(type, pt);
    if (!ok.ok) { this.ui.toast(`🚫 ${ok.why}`); return; }
    const pos = { x: pt.x, z: pt.z };
    if (!this.enqueue(type, pos)) { this.endPlace(); return; }
    if (!keep || this.canQueue(type)) this.endPlace();
  }

  // 큐의 앞쪽 두 개는 자리를 잡아 공사장을 세운다(나머지는 기다림)
  placeQueue() {
    let active = 0;
    for (const q of this.queue) {
      if (active >= 2) break;
      active++;
      if (q.b || q.fenceSet) continue;
      if (q.type === 'fence') {
        this.planFence();
        q.fenceSet = true;
        if (this.fence.segs.every((x) => x.built) && !this.fence.tear.length) { this.queue.splice(this.queue.indexOf(q), 1); this.addNews('🚧 울타리가 이미 새 둘레를 다 덮고 있다.', ''); return this.placeQueue(); }
        continue;
      }
      const pos = this.findSpot(q.type);
      if (!pos) { this.addNews(`${BUILD[q.type].name}(을) 지을 자리를 찾지 못했다.`, 'bad'); this.queue.splice(this.queue.indexOf(q), 1); return this.placeQueue(); }
      q.b = this.addBuilding(q.type, pos);
    }
  }

  cancel(id) {
    const q = this.queue.find((o) => o.id === id);
    if (!q) return;
    if (q.rebuild) {
      // 잔해는 남는다(나중에 다시 큐에 넣거나 그 위에 다른 건물을 놓는다)
      this.stock.wood += q.b.rb?.wood || 0;
      q.b.rb = null;
    } else if (q.b) {
      const s = q.b.site;
      if (s) { this.stock.wood += s.wood; this.stock.stone += s.stone; }
      this.removeBuilding(q.b);
    }
    if (q.type === 'fence' && q.fenceSet) {
      // 아직 안 세운 칸만 걷는다(세운 칸은 남는다)
      const F = this.fence;
      for (const s of F.segs.filter((x) => !x.built)) { if (s.model) this.scene.remove(s.model); }
      F.segs = F.segs.filter((x) => x.built);
      for (const s of [...F.tear]) this.fenceTorn(s);
    }
    this.queue.splice(this.queue.indexOf(q), 1);
    this.stats.cancels++;
    this.placeQueue();
    this.people.plan();
    this.ui.refresh();
  }

  removeBuilding(b) {
    this.scene.remove(b.group);
    this.buildings.splice(this.buildings.indexOf(b), 1);
    for (const c of b.residents) if (c.home === b) c.home = null;
    this.terrain.flowDirty = true;
  }

  // 큐 항목이 지금 모자란 재료(창고 것을 빼고)
  queueNeed(q) {
    if (q.type === 'fence') {
      const left = this.fence.segs.filter((s) => !s.built && !s.paid).length;
      return { wood: q.fenceSet ? left : this.fenceNewCount(), stone: 0 };
    }
    if (q.rebuild) return { wood: Math.max(0, q.b.rb.needWood - q.b.rb.wood), stone: 0 };
    if (!q.b) { const c = this.costOf(q.type); return { wood: c.wood || 0, stone: c.stone || 0 }; }
    const s = q.b.site;
    return { wood: Math.max(0, s.needWood - s.wood), stone: Math.max(0, s.needStone - s.stone) };
  }

  // 창고에서 공사장으로 재료를 옮긴다(큐 순서대로)
  supplySites() {
    // 앞선 울타리가 쓸 나무는 남겨 둔다(뒤의 건물이 가로채지 않게)
    const keep = { wood: 0, stone: 0 };
    for (const q of this.queue) {
      if (q.type === 'fence') { keep.wood += this.queueNeed(q).wood; continue; }
      const b = q.b;
      if (q.rebuild) {
        const n = Math.min(b.rb.needWood - b.rb.wood, this.stock.wood - keep.wood);
        if (n > 0) { b.rb.wood += n; this.stock.wood -= n; }
        continue;
      }
      if (!b || !b.site) continue;
      const s = b.site;
      for (const [k, need] of [['wood', 'needWood'], ['stone', 'needStone']]) {
        const n = Math.min(s[need] - s[k], this.stock[k] - keep[k]);
        if (n > 0) { s[k] += n; this.stock[k] -= n; }
      }
    }
  }

  completed(b) {
    const q = this.queue.find((o) => o.b === b);
    if (q) this.queue.splice(this.queue.indexOf(q), 1);
    this.stats.built[b.type] = (this.stats.built[b.type] || 0) + 1;
    this.logEvent('built', { b: b.type });
    const d = BUILD[b.type];
    if (b.type === 'house') this.addNews(`${d.icon} 집이 섰다(🛏 2). 새 시민이 올 자리가 생겼다.`, 'good');
    if (b.type === 'tower') this.addNews('🗼 망루가 섰다. 다가오는 늑대를 쏜다.', 'good');
    if (b.type === 'guild') { this.addNews('🏰 길드가 섰다. 모험가들이 찾아온다.', 'good'); this.advs.onGuild(b); }
    this.placeQueue();
    this.people.plan();
    this.ui.refresh();
  }

  // ---------- 마을 영역: 영주관과 집마다 둥근 영역, 그 합집합 ----------
  terrR(type) { return type === 'manor' ? this.p.terrManor ?? 10 : this.p.terrHouse ?? 6; }

  // 영주관 + 집(짓는 중인 공사장 포함, 무너진 것 빼고)의 원
  territory() {
    return this.buildings.filter((b) => (b.type === 'manor' || b.type === 'house') && !b.ruined).map((b) => ({ x: b.pos.x, z: b.pos.z, R: this.terrR(b.type), id: b.id }));
  }

  inCircles(circles, pos, margin = 0) { return circles.some((c) => Math.hypot(pos.x - c.x, pos.z - c.z) < c.R + margin); }

  // 합집합의 둘레: 원마다 다른 원에 덮이지 않은 호를 구하고, 호를 2.2 안팎의 현(울타리 한 칸)으로 나눈다.
  // 두 원의 호는 교점에서 정확히 만나므로 이음매가 깔끔하다. 칸 = { pos(가운데), ang(현 방향), len, a, b }
  boundary(circles) {
    const TAU = Math.PI * 2;
    const out = [];
    const chord = (a, b) => out.push({ a, b, pos: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, ang: Math.atan2(b.z - a.z, b.x - a.x), len: Math.hypot(b.x - a.x, b.z - a.z) });
    for (const c of circles) {
      const cov = [];
      let full = false;
      for (const o of circles) {
        if (o === c) continue;
        const d = Math.hypot(o.x - c.x, o.z - c.z);
        if (d + c.R <= o.R + 1e-6) { full = true; break; } // 다른 원 안에 통째로 듦
        if (d >= c.R + o.R || d + o.R <= c.R) continue;
        const phi = Math.atan2(o.z - c.z, o.x - c.x);
        const al = Math.acos(Math.max(-1, Math.min(1, (c.R * c.R + d * d - o.R * o.R) / (2 * c.R * d))));
        let a = (((phi - al) % TAU) + TAU) % TAU;
        const b = a + al * 2;
        if (b > TAU) { cov.push([a, TAU], [0, b - TAU]); } else cov.push([a, b]);
      }
      if (full) continue;
      const P = (t) => ({ x: c.x + Math.cos(t) * c.R, z: c.z + Math.sin(t) * c.R });
      if (!cov.length) {
        const n = Math.max(8, Math.round((TAU * c.R) / 2.2));
        for (let i = 0; i < n; i++) chord(P((i / n) * TAU), P(((i + 1) / n) * TAU));
        continue;
      }
      cov.sort((x, y) => x[0] - y[0]);
      const m = [];
      for (const iv of cov) { const L = m[m.length - 1]; if (L && iv[0] <= L[1]) L[1] = Math.max(L[1], iv[1]); else m.push([...iv]); }
      const arcs = [];
      for (let i = 0; i < m.length - 1; i++) arcs.push([m[i][1], m[i + 1][0]]);
      arcs.push([m[m.length - 1][1], m[0][0] + TAU]); // 한 바퀴 넘어가는 틈
      for (const [a0, a1] of arcs) {
        const L = c.R * (a1 - a0);
        if (L < 0.4) continue;
        const n = Math.max(1, Math.round(L / 2.2));
        for (let i = 0; i < n; i++) chord(P(a0 + ((a1 - a0) * i) / n), P(a0 + ((a1 - a0) * (i + 1)) / n));
      }
    }
    return out;
  }

  fencePoints() {
    return this.boundary(this.territory()).filter((p) => !this.terrain.blocked(p.pos.x, p.pos.z) && !this.buildings.some((b) => b.type !== 'house' && Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z) < b.r + 0.6));
  }

  // 새로 세워야 할 칸 수(이미 선 칸이 그 자리에 있으면 그대로 쓴다)
  fenceNewCount() {
    const built = this.fence.segs.filter((q) => q.built);
    return this.fencePoints().filter((p) => !built.some((q) => sameSeg(q, p))).length;
  }

  // 울타리를 친 뒤 영역이 바뀌었나(새 집이 울타리 밖)
  fenceStale() {
    const F = this.fence;
    if (!F.circles) return 0;
    // 새로 생긴 원 + 사라진 원(집이 부서지면 영역이 줄어 울타리 둘레가 달라진다)
    const now = this.territory();
    const added = now.filter((c) => !F.circles.some((o) => o.id === c.id)).length;
    const gone = F.circles.filter((o) => !now.some((c) => c.id === o.id)).length;
    return added + gone;
  }

  // 영주관에서 a 방향으로 영역이 어디까지 닿나
  extentAt(a, circles = this.fence.circles || this.territory()) {
    const m = this.manor.pos;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    let best = 0;
    for (const c of circles) {
      const fx = m.x - c.x;
      const fz = m.z - c.z;
      const b = fx * dx + fz * dz;
      const cc = fx * fx + fz * fz - c.R * c.R;
      const disc = b * b - cc;
      if (disc < 0) continue;
      best = Math.max(best, -b + Math.sqrt(disc));
    }
    return best || this.terrR('manor');
  }

  insideFence(pos, margin = 0) { const F = this.fence; return !!F.circles && this.inCircles(F.circles, pos, margin); }

  planFence() {
    const F = this.fence;
    const pts = this.fencePoints();
    const old = F.segs;
    const used = new Set();
    const segs = [];
    // 그 자리에 이미 선 칸은 그대로 둔다
    for (const p of pts) {
      const o = old.find((q) => !used.has(q) && sameSeg(q, p));
      if (o) { used.add(o); segs.push(o); continue; }
      segs.push({ pos: p.pos, ang: p.ang, len: p.len, hp: 0, maxHp: this.p.fenceHp ?? 70, built: false, paid: false, work: 0, model: null });
    }
    // 안쪽에 남은 옛 칸은 걷고 쓴 나무의 절반을 돌려받는다
    const gone = old.filter((q) => !used.has(q));
    if (this.p.fallRise) {
      // P22: 선 칸은 철거 목록에 남겨 목수가 먼저 걷는다(걷는 동안은 서 있다). 유령 칸은 바로 없앤다
      for (const q of gone) {
        if (q.built) { q.tearWork = 0; this.fence.tear.push(q); this.fenceTearLook(q); } else if (q.model) this.scene.remove(q.model);
      }
    } else {
      const back = Math.floor(gone.filter((q) => q.built).length / 2);
      for (const q of gone) if (q.model) this.scene.remove(q.model);
      if (back) { this.stock.wood += back; this.addNews(`안쪽이 된 옛 울타리를 걷었다(🪵 ${back} 돌려받음).`, ''); }
    }
    F.circles = this.territory();
    F.segs = segs;
    const m = this.manor.pos;
    F.r = Math.max(10, ...segs.map((q) => Math.hypot(q.pos.x - m.x, q.pos.z - m.z)));
    const den = this.wild.nearestDen(m);
    const dd = (q) => (den ? Math.hypot(q.pos.x - den.pos.x, q.pos.z - den.pos.z) : 0);
    F.segs.sort((a, b) => dd(a) - dd(b)); // 늑대 굴 쪽부터 세운다
    for (const q of F.segs) if (!q.model) this.fenceGhost(q);
    this.terrKey = ''; // 영역 선 다시 그리기
  }

  // 영역 둘레를 땅 위에 옅은 금빛 띠로. GL 선은 늘 1픽셀이라, 원래 해상도에서 그려 칸 가운데 색만 쓰면
  // 선이 칸 가운데를 지날 때만 보여 끊겼다 → 넓이가 있는 띠(카메라가 멀수록 넓게)로 그린다.
  // 화면 1px이 땅 위에서 몇 칸인지
  screenUnit() {
    const W = this.world;
    return (2 * W.distance * Math.tan(THREE.MathUtils.degToRad(W.perspCam.fov / 2))) / (W.height || innerHeight);
  }

  // 끊기지 않는 가장 얇은 선 폭(땅 위 길이): 픽셀 칸 1.5개(P 모드), 3D면 2px.
  // 픽셀아트는 칸 가운데 색만 쓰므로 칸보다 가는 선은 칸 가운데를 못 지나는 곳이 빠져 점선이 된다.
  lineW() {
    const px = this.world.pixelOn ? Math.max(2, this.pixelPx * 1.5) : 2;
    return this.screenUnit() * px;
  }

  // 링(고리)을 멀어져도 끊기지 않는 폭으로 다시 만든다. 원래 폭(반지름 8%)보다 가늘어지지는 않는다
  fitRing(m) {
    const R = m.userData.R;
    if (!R) return;
    const w = Math.min(R, Math.max(R * 0.08, this.lineW()));
    const k = Math.round(w * 40);
    if (m.userData.wk === k) return;
    m.userData.wk = k;
    m.geometry.dispose();
    m.geometry = new THREE.RingGeometry(R - w, R, 64);
  }

  drawTerritory() {
    const circles = this.territory();
    // 폭은 화면 픽셀로 정한다: 픽셀 칸(P 모드) 1.5칸, 3D면 2px. 칸 가운데 색만 쓰는 모드에서도 끊기지 않는 가장 얇은 폭
    const w = Math.max(0.03, Math.round(this.lineW() * 40) / 40);
    const key = `${circles.map((c) => c.id).join(',')}|${w}`;
    if (key === this.terrKey) return;
    this.terrKey = key;
    if (this.terrLine) { this.scene.remove(this.terrLine); this.terrLine.geometry.dispose(); }
    // 현끼리 겹쳐 붙이면 반투명이 겹친 마디만 밝게 보인다 → 이웃 현과 맞닿는 끝점은 두 방향의 가운데(마이터)로 꺾어 한 줄 띠로 잇는다
    const chords = this.boundary(circles);
    const pk = (q) => `${q.x.toFixed(2)},${q.z.toFixed(2)}`;
    const nrm = new Map();
    for (const p of chords) {
      const ux = (p.b.x - p.a.x) / p.len, uz = (p.b.z - p.a.z) / p.len;
      for (const q of [p.a, p.b]) {
        const k = pk(q);
        const o = nrm.get(k) || { x: 0, z: 0 };
        o.x += -uz; o.z += ux;
        nrm.set(k, o);
      }
    }
    const v = [];
    const hw = w / 2;
    for (const p of chords) {
      const ux = (p.b.x - p.a.x) / p.len, uz = (p.b.z - p.a.z) / p.len;
      const cn = { x: -uz, z: ux };
      // 끝점 법선: 두 현의 평균, 폭이 줄지 않게 1/cos로 늘린다(돌아가는 방향이 반대인 경우는 현의 법선 그대로)
      const miter = (q) => {
        const o = nrm.get(pk(q));
        const l = Math.hypot(o.x, o.z);
        if (l < 1e-4) return { x: cn.x * hw, z: cn.z * hw };
        let mx = o.x / l, mz = o.z / l;
        let d = mx * cn.x + mz * cn.z;
        if (d < 0) { mx = -mx; mz = -mz; d = -d; }
        const s = hw / Math.max(0.5, d);
        return { x: mx * s, z: mz * s };
      };
      const na = miter(p.a), nb = miter(p.b);
      const hy = (x, z, n) => Math.max(this.hAt(x + n.x, z + n.z), this.hAt(x - n.x, z - n.z), this.hAt(x, z)) + 0.2;
      const n = Math.max(1, Math.ceil(p.len / 0.4));
      let prev = null;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const x = p.a.x + (p.b.x - p.a.x) * t, z = p.a.z + (p.b.z - p.a.z) * t;
        const m = { x: na.x + (nb.x - na.x) * t, z: na.z + (nb.z - na.z) * t };
        const y = hy(x, z, m);
        const cur = [x + m.x, y, z + m.z, x - m.x, y, z - m.z];
        if (prev) {
          v.push(prev[0], prev[1], prev[2], prev[3], prev[4], prev[5], cur[0], cur[1], cur[2]);
          v.push(cur[0], cur[1], cur[2], prev[3], prev[4], prev[5], cur[3], cur[4], cur[5]);
        }
        prev = cur;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    this._terrM ||= new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.terrLine = new THREE.Mesh(geo, this._terrM);
    this.scene.add(this.terrLine);
  }


  // 아직 안 세운 칸은 흐린 말뚝으로 보인다(어디에 칠지 보이게)
  fenceGhost(q) {
    const g = new THREE.Group();
    const wm = this._stakeM ||= mat(0x8a5a32);
    const len = q.len || 2.2;
    // 현의 두 끝(이웃 칸과 같은 자리)에 기둥, 사이에 말뚝 하나, 가로대는 현 길이만큼 → 이음매가 맞물린다
    for (const o of [-len / 2, 0, len / 2]) {
      const st = new THREE.Mesh(new THREE.CylinderGeometry(o === 0 ? 0.1 : 0.13, o === 0 ? 0.12 : 0.15, o === 0 ? 1.4 : 1.6, 5), wm);
      st.position.set(o, o === 0 ? 0.7 : 0.8, 0);
      st.castShadow = true;
      g.add(st);
    }
    for (const y of [0.55, 1.05]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.1), wm);
      rail.position.y = y;
      g.add(rail);
    }
    g.position.set(q.pos.x, this.hAt(q.pos.x, q.pos.z), q.pos.z);
    g.rotation.y = -q.ang;
    this.scene.add(g);
    q.model = g;
    this.fenceLook(q);
  }

  fenceLook(q) {
    const ghost = !q.built;
    const broken = q.built && q.hp <= 0;
    q.model.visible = !broken;
    q.model.traverse((o) => {
      if (!o.isMesh) return;
      if (ghost) { if (!o.userData.ghostM) { o.userData.ghostM = o.material.clone(); o.userData.ghostM.transparent = true; o.userData.ghostM.opacity = 0.28; } o.material = o.userData.ghostM; }
      else o.material = this._stakeM;
    });
    q.model.scale.y = ghost ? 0.6 : 1;
  }

  fenceBuilt(q) {
    q.built = true;
    q.hp = q.maxHp;
    this.fenceLook(q);
    const F = this.fence;
    if (F.segs.every((s) => s.built) && !F.tear.length) {
      const fq = this.queue.find((o) => o.type === 'fence');
      if (fq) this.queue.splice(this.queue.indexOf(fq), 1);
      this.stats.built.fence = (this.stats.built.fence || 0) + 1;
      this.addNews(`🚧 울타리 한 바퀴가 이어졌다(${F.segs.length}칸).`, 'good');
      this.placeQueue();
      this.people.plan();
      this.ui.refresh();
    }
  }

  // P22: 마을 영역이 바뀌면(집이 서거나 무너짐) 울타리 둘레를 곧바로 다시 잡는다.
  //  안쪽이 된 옛 칸은 걷고(🪵 절반 돌려받음), 새로 생긴 둘레 칸은 유령으로 놓고 울타리를 큐에 넣는다.
  //  전에는 울타리를 다시 큐에 넣을 때만 둘레를 잡아서, 영역이 넓어지면 옛 울타리가 새 경계와 어긋난 채 남았다.
  fenceFollow(dt) {
    if (!this.p.fallRise || !this.fence.circles) return;
    this.fenceT = (this.fenceT || 0) - dt;
    if (this.fenceT > 0) return;
    this.fenceT = 1;
    if (!this.fenceStale()) return;
    this.planFence();
    const F = this.fence;
    const left = F.segs.filter((s) => !s.built).length;
    const tear = F.tear.length;
    let fq = this.queue.find((o) => o.type === 'fence');
    if ((left || tear) && !fq) {
      fq = { id: (this.qid = (this.qid || 0) + 1), type: 'fence', auto: true };
      this.queue.push(fq);
      this.stats.fenceAuto = (this.stats.fenceAuto || 0) + 1;
    }
    if (fq) fq.fenceSet = true;
    if (left || tear) this.addNews(`🚧 마을 영역이 바뀌어 울타리 둘레를 다시 잡았다: 옛 칸 ${tear}개 철거 → 새 칸 ${left}개 짓기(큐에 넣음).`, '');
    else if (fq) { this.queue.splice(this.queue.indexOf(fq), 1); }
    this.placeQueue();
    this.people.plan();
    this.ui.refresh();
  }

  // 철거할 칸: 붉은 기운으로 표시(아직 서 있다)
  fenceTearLook(q) {
    if (!q.model) return;
    q.model.traverse((o) => {
      if (!o.isMesh) return;
      o.material = this._tearM ||= mat(0xa0442c);
    });
  }

  // 한 칸 철거 끝: 쓴 나무의 절반을 돌려받는다(두 칸에 🪵1)
  fenceTorn(q) {
    const F = this.fence;
    const i = F.tear.indexOf(q);
    if (i < 0) return;
    F.tear.splice(i, 1);
    if (q.model) this.scene.remove(q.model);
    for (const c of this.people.list) if (c.tear === q) c.tear = null; // 같은 칸을 맡았던 다른 목수도 놓는다
    this.tearBack = (this.tearBack || 0) + 0.5;
    if (this.tearBack >= 1) { this.tearBack -= 1; this.stock.wood += 1; }
    this.stats.fenceTorn = (this.stats.fenceTorn || 0) + 1;
    if (!F.tear.length) {
      this.addNews('🪓 옛 울타리를 다 걷었다. 이제 새 둘레를 세운다.', '');
      if (F.segs.every((s) => s.built)) {
        const fq = this.queue.find((o) => o.type === 'fence');
        if (fq) this.queue.splice(this.queue.indexOf(fq), 1);
        this.placeQueue();
      }
      this.people.plan();
      this.ui.refresh();
    }
  }

  damageSeg(q, dmg) {
    if (q.hp <= 0 || !q.built) return;
    q.hp -= dmg;
    if (q.hp > 0) return;
    q.hp = 0;
    this.stats.fenceBroken++;
    if (this.p.fallRise) {
      // P22: 부서진 칸은 다시 지을 칸(유령)이 된다. 🚧 울타리를 큐에 넣으면 🪵1씩 들여 다시 세운다
      q.built = false; q.paid = false; q.work = 0;
      this.fenceLook(q);
      this.addNews('늑대가 울타리 한 칸을 부쉈다. 🚧 울타리를 큐에 넣으면 다시 세운다.', 'bad');
      return;
    }
    this.fenceLook(q);
    this.addNews('늑대가 울타리 한 칸을 부쉈다. 목수가 고친다.', 'bad');
  }

  // 가장 가까운 울타리 칸(세운 칸이든 아니든)
  segAt(pos, max = Infinity) {
    let best = null;
    let bd = max;
    for (const q of this.fence.segs) { const d = Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z); if (d < bd) { bd = d; best = q; } }
    return best;
  }

  // ---------- 자리 ----------
  findSpot(type) {
    const m = this.manor;
    const r = BUILD[type].r;
    const free = (pos, pad) => !this.terrain.blockedCircle(pos, r + 0.6) && !this.buildings.some((o) => Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < o.r + r + pad)
      && !this.fence.segs.some((q) => Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z) < r + 1);
    if (type === 'tower') {
      // 영역 둘레 중 늑대 굴 쪽, 조금 안쪽
      const den = this.wild.nearestDen(m.pos);
      const towers = this.buildings.filter((b) => b.type === 'tower').length;
      const base = (den ? Math.atan2(den.pos.z - m.pos.z, den.pos.x - m.pos.x) : 0) + [0, 0.7, -0.7, 1.4, -1.4, 2.4][towers % 6];
      for (let k = 0; k < 80; k++) {
        const a = base + (this.rng() - 0.5) * (0.3 + k * 0.03);
        const d = Math.max(7, this.extentAt(a, this.territory()) - 2.5) + (this.rng() - 0.5) * 1.5;
        const pos = { x: m.pos.x + Math.cos(a) * d, z: m.pos.z + Math.sin(a) * d };
        if (free(pos, 2)) return pos;
      }
    }
    const n = this.buildings.length;
    const circles = this.fence.circles || this.territory();
    for (let k = 0; k < 160; k++) {
      let pos;
      if (k < 90 && type !== 'house') {
        // 길드 같은 건물은 되도록 영역(울타리) 안쪽에
        const c = circles[Math.floor(this.rng() * circles.length)];
        const a = this.rng() * Math.PI * 2;
        const d = Math.sqrt(this.rng()) * Math.max(0, c.R - r - 1.5);
        pos = { x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d };
      } else {
        const a = this.rng() * Math.PI * 2;
        const d = 5 + this.rng() * (5 + Math.sqrt(n) * 3) + (k >= 90 ? 6 : 0);
        pos = { x: m.pos.x + Math.cos(a) * d, z: m.pos.z + Math.sin(a) * d };
      }
      if (Math.hypot(pos.x - m.pos.x, pos.z - m.pos.z) < m.r + r + 1) continue;
      if (!free(pos, 1.3)) continue;
      if (this.nodes.filter((q) => Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z) < r + 0.8).length > 2) continue;
      return pos;
    }
    return null;
  }

  damage(b, dmg) {
    if (b.ruined || !b.done) return;
    b.hp -= dmg;
    b.hitT = 0.2;
    if (b.type === 'manor') {
      this.stats.manorLow = Math.min(this.stats.manorLow, b.hp);
      if (b.hp <= 0) { b.hp = 0; this.finish('defeat'); return; }
      if (!this.manorWarned && b.hp < b.maxHp * 0.5) { this.manorWarned = true; this.ui.alert('🏛 영주관 체력이 절반 아래! 목수가 고치고, 망루·모험가가 지켜야 한다.'); }
    }
    if (b.hp <= 0) {
      b.hp = 0;
      b.ruined = true;
      this.refreshModel(b);
      this.addNews(`${BUILD[b.type].name}(이) 무너졌다. 🔨 다시 세우기가 큐 맨 앞에 올라왔다.`, 'bad');
      this.logEvent('ruined', { b: b.type });
      for (const c of b.residents) if (c.home === b) c.home = null;
      b.residents = [];
      this.queueRebuild(b);
    }
  }

  // ---------- 다시 세우기(무너진 건물) ----------
  // 무너지면 큐 맨 앞에 🔨 카드가 저절로 올라온다. 체력 절반까지 고치면 다시 선다. 값은 🪵만(새로 짓기보다 쌈)
  rebuildCost(b) { return Math.max(2, Math.ceil((b.maxHp * 0.5) / 25)); }

  queueRebuild(b, front = true) {
    if (!b.ruined || this.queue.some((q) => q.b === b)) return false;
    b.rb = { wood: 0, needWood: this.rebuildCost(b) };
    const q = { id: (this.qid = (this.qid || 0) + 1), type: b.type, b, rebuild: true };
    if (front) this.queue.unshift(q); else this.queue.push(q);
    this.stats.rebuildQ = (this.stats.rebuildQ || 0) + 1;
    this.placeQueue();
    this.people.plan(true);
    this.ui?.refresh();
    return true;
  }

  rebuilt(b) {
    b.ruined = false;
    b.done = true;
    b.hp = Math.max(b.hp, b.maxHp * 0.5);
    b.rb = null;
    const q = this.queue.find((o) => o.b === b);
    if (q) this.queue.splice(this.queue.indexOf(q), 1);
    this.refreshModel(b);
    this.stats.rebuilt = (this.stats.rebuilt || 0) + 1;
    this.logEvent('rebuilt', { b: b.type });
    this.addNews(`🔨 목수들이 무너진 ${BUILD[b.type].name}(을) 다시 세웠다.`, 'good');
    this.placeQueue();
    this.people.plan(true);
    this.ui?.refresh();
  }

  // 잔해를 치운다(다른 건물을 그 자리에 놓을 때). 🪵 조금 돌려받음
  clearRuin(b) {
    const q = this.queue.find((o) => o.b === b);
    if (q) this.queue.splice(this.queue.indexOf(q), 1);
    const back = (b.rb?.wood || 0) + Math.floor((BUILD[b.type].cost?.wood || 0) * 0.25);
    this.stock.wood += back;
    if (this.selected?.ref === b) this.select(null);
    this.removeBuilding(b);
    this.stats.cleared = (this.stats.cleared || 0) + 1;
    this.logEvent('cleared', { b: b.type });
    return back;
  }

  // 큐 한 칸 앞으로
  queueUp(id) {
    const i = this.queue.findIndex((o) => o.id === id);
    if (i <= 0) return;
    const [q] = this.queue.splice(i, 1);
    this.queue.splice(i - 1, 0, q);
    this.placeQueue();
    this.people.plan(true);
    this.ui.refresh();
  }

  // ---------- 모험가 모집 ----------
  recruit() {
    if (!this.get('guild')) { this.ui.toast('🏰 길드가 있어야 모집합니다'); return false; }
    if (this.advs.list.length + this.advs.coming >= ADV_MAX) { this.ui.toast(`모험가는 ${ADV_MAX}명까지`); return false; }
    if (this.stock.wood < RECRUIT.wood || this.stock.stone < RECRUIT.stone) { this.ui.toast(`🪵${RECRUIT.wood} 🪨${RECRUIT.stone}이 있어야 합니다`); return false; }
    this.stock.wood -= RECRUIT.wood;
    this.stock.stone -= RECRUIT.stone;
    this.stats.recruits++;
    this.advs.call(1);
    this.logEvent('recruit', {});
    this.ui.refresh();
    return true;
  }

  // ---------- 하루 ----------
  dawn() {
    this.day++;
    this.people.onDawn();
    this.wild.onDawn();
    this.advs.onDawn();
    if (this.day <= (this.p.daysToWin || 5)) this.rise?.onDawn();
    const s = this.people.summary();
    this.stats.days.push({ day: this.day, pop: s.pop, adv: this.advs.list.length, wood: Math.round(this.stock.wood), stone: Math.round(this.stock.stone), manorHp: Math.round(this.manor.hp), wolves: this.wild.wolves.length, built: { ...this.stats.built } });
    this.logEvent('dawn', this.stats.days[this.stats.days.length - 1]);
    if (this.day > (this.p.daysToWin || 5)) { this.finish('victory'); return; }
    this.ui.toast(`☀ ${this.day}일째 새벽`);
    this.ui.refresh();
  }

  finish(result) {
    if (this.ended) return;
    this.ended = true;
    this.result = result;
    // P22: 무너지면 설문 대신 베이스캠프(강화 → 다시 도전). 설문은 거기서 "끝내기"를 고르면
    if (result === 'defeat' && this.rise && !this.rise.fallen) { this.rise.fall(); return; }
    this.logEvent('end', { result });
    this.ui.openSummary(result);
  }

  // 일시 정지: 플레이어가 건 멈춤(userPause)은 창을 닫아도 풀리지 않는다
  togglePause() {
    if (!this.started || this.ended) return;
    this.userPause = !this.userPause;
    this.paused = this.userPause || !!this.ui.modal;
    this.ui.toast(this.userPause ? '⏸ 일시 정지' : '▶ 계속');
    this.ui.refresh();
  }

  cycleSpeed() {
    const steps = [1, 2, 4];
    this.speed = steps[(steps.indexOf(this.speed) + 1) % steps.length];
    this.ui.toast(`배속 ×${this.speed}`);
    this.ui.refresh();
  }

  loop(now) {
    if (this.disposed) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.started && !this.paused && !this.ended) {
      let left = dt * this.speed * this.slow * this.tempo;
      while (left > 1e-6) { const s = Math.min(0.05, left); this.update(s); left -= s; }
    }
    this.world.update(dt);
    this.updateVisuals(dt);
    this.world.render();
    this.ui.frame(dt);
    requestAnimationFrame(this.loop);
  }

  update(dt) {
    this.pathBudget = 5;
    const before = this.tod;
    this.t += dt;
    if (this.tod < before) this.dawn();
    if (this.ended) return;
    this.people.update(dt);
    this.wild.update(dt);
    this.advs.update(dt);
    this.rise?.update(dt);
    this.fenceFollow(dt);
    this.stats.maxPop = Math.max(this.stats.maxPop, this.people.list.length);
    this.stats.maxAdv = Math.max(this.stats.maxAdv, this.advs.list.length);
    const tod = this.tod;
    const target = tod < LIGHT - 12 ? 1 : tod < LIGHT ? (LIGHT - tod) / 12 : tod > DAY - 10 ? (tod - (DAY - 10)) / 10 : 0;
    this.dayF += (target - this.dayF) * Math.min(1, dt * 2);
    this.world.setDayFactor(0.18 + this.dayF * 0.82);
  }

  updateVisuals(dt) {
    this.rise?.updateLabels();
    const place = (e) => {
      e.model.position.set(e.pos.x, this.hAt(e.pos.x, e.pos.z), e.pos.z);
      if (e.face != null) {
        let d = e.face - e.model.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        e.model.rotation.y += d * Math.min(1, dt * 10);
      }
      animate(e.model, dt * this.speed * this.slow * this.tempo, e.moving || 0, e.act || 0);
    };
    for (const c of this.people.list) if (c.model.visible) place(c);
    for (const w of this.wild.wolves) place(w);
    for (const a of this.advs.list) if (a.model.visible) place(a);
    this.mapArt?.update(dt);
    if (this.started) this.dots.update();
    for (const b of this.buildings) {
      if (b.piles) this.updatePiles(b);
      if (b.hitT > 0) { b.hitT -= dt; b.group.position.x = b.pos.x + (Math.random() - 0.5) * 0.15; } else b.group.position.x = b.pos.x;
      b.group.scale.y = !b.done && !b.ruined && !b.planned ? 0.4 + b.progress * 0.6 : 1;
    }
    for (const e of [...this.effects]) {
      e.t += dt;
      const k = e.t / e.life;
      if (e.obj.material) e.obj.material.opacity = 0.9 * (1 - k);
      if (k >= 1) { e.obj.parent?.remove(e.obj); this.effects.splice(this.effects.indexOf(e), 1); }
    }
    if (this.started) this.drawTerritory();
    if (this.ghost) {
      const m = this.world.mouseGround;
      const G = this.ghost;
      G.visible = this.world.pointerInside;
      const ok = this.placeOk(this.placing, { x: m.x, z: m.z });
      const col = ok.ok ? 0x7fe9ff : 0xff5050;
      G.userData.ring.material.color.set(col);
      if (G.userData.disc) G.userData.disc.material.color.set(col);
      G.position.set(m.x, this.hAt(m.x, m.z) + 0.3, m.z);
    }
    if (this.ghost) for (const c of this.ghost.children) this.fitRing(c);
    if (this.choosing && this.startRing) { this.fitRing(this.startRing); this.fitRing(this.chooseMark); }
    if (this.choosing && this.startRing && this.world.pointerInside) {
      const m = this.world.mouseGround;
      this.chooseMark.visible = true;
      this.chooseMark.position.set(m.x, this.hAt(m.x, m.z) + 0.5, m.z);
      this.chooseMark.material.color.set(this.startOk({ x: m.x, z: m.z }).ok ? 0x7fe9ff : 0xff5050);
    }
  }

  shot(from, to, color) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(from.x, this.hAt(from.x, from.z) + 1.2, from.z), new THREE.Vector3(to.x, this.hAt(to.x, to.z) + 0.7, to.z)]);
    const l = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
    this.scene.add(l);
    this.effects.push({ obj: l, life: 0.15, t: 0 });
  }

  // ---------- 입력 ----------
  bindInput() {
    const cv = this.world.canvas;
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (this.ended) return;
      const m = this.world.mouseGround;
      if (this.placing && e.button === 2) { this.enqueue(this.placing); this.endPlace(); return; }
      if (e.button !== 0) return;
      if (this.choosing) { this.chooseStart({ x: m.x, z: m.z }); return; }
      if (this.placing) { this.placeAt({ x: m.x, z: m.z }, e.shiftKey); return; }
      this.pick({ x: m.x, z: m.z }, { x: e.offsetX, y: e.offsetY });
    });
    this.onKey = (e) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (this.ui.modal) return;
      const i = ['1', '2', '3', '4'].indexOf(k);
      if (i >= 0 && this.started && !this.ended) this.beginPlace(MENU[i]);
      if (k === 'enter' && this.placing) { this.enqueue(this.placing); this.endPlace(); }
      if (k === 'r' && this.started) this.recruit();
      if (k === 'f') this.cycleSpeed();
      if (k === ' ') { e.preventDefault(); this.togglePause(); }
      if (k === 'escape') { if (this.placing) this.endPlace(); else this.select(null); }
      if (k === 'p') this.togglePixel();
      if ((k === '[' || k === ']') && this.world.pixelOn) this.pixelSize(k === ']' ? 1 : -1);
    };
    window.addEventListener('keydown', this.onKey);
  }

  pick(pt, scr) {
    let best = null;
    let bd = 26;
    const tmp = new THREE.Vector3();
    const near = (obj, kind, ref) => {
      if (!obj?.visible || !scr) return;
      obj.getWorldPosition(tmp);
      tmp.y += 0.7;
      const q = this.world.project(tmp);
      const d = Math.hypot(q.x - scr.x, q.y - scr.y);
      if (q.visible && d < bd) { bd = d; best = { kind, ref }; }
    };
    for (const a of this.advs.list) near(a.model, 'adv', a);
    for (const c of this.people.list) near(c.model, 'cit', c);
    for (const w of this.wild.wolves) near(w.model, 'wolf', w);
    if (!best) for (const b of this.buildings) if (Math.hypot(b.pos.x - pt.x, b.pos.z - pt.z) < b.r + 0.4) best = { kind: 'building', ref: b };
    if (!best) for (const d of this.wild.dens) if (Math.hypot(d.pos.x - pt.x, d.pos.z - pt.z) < 3.5) best = { kind: 'den', ref: d };
    if (!best) { const q = this.segAt(pt, 2); if (q) best = { kind: 'fence', ref: q }; }
    this.select(best);
  }

  select(s) {
    if (s?.kind === 'cit' && s.ref !== this.selected?.ref) this.stats.citViews++;
    if (s?.kind === 'adv' && s.ref !== this.selected?.ref) { this.stats.advViews++; this.logEvent('selectAdv', { name: s.ref.name }); }
    this.selected = s;
    this.ui.renderSelection();
  }

  focus(pos) { this.world.target.set(pos.x, 0, pos.z); }

  // ---------- 픽셀아트 ----------
  loadPixel() {
    let v = null;
    try { v = localStorage.getItem('afterlife-pixel20'); } catch { /* 저장소 없음 */ }
    const n = v == null ? 3 : Number(v);
    this.pixelPx = n || 3;
    this.world.setPixel(n > 0, this.pixelPx);
  }

  // 화면 비교(P21b 두 번째 판 요청): 점 표시 · 외곽선 · 팔레트 단계
  loadView() {
    let v = {};
    try { v = JSON.parse(localStorage.getItem('afterlife-view21') || '{}'); } catch { /* 저장소 없음 */ }
    // 픽셀아트는 원래 방식으로(비교해 본 외곽선·팔레트·선 계산은 되돌림, 사용자 결정 2026-12-03). 멀리서 점만 고를 수 있다
    this.view = { dots: v.dots ?? true, edge: 'all', pal: 24, hi: false };
    this.applyView();
  }

  applyView() {
    const V = this.view;
    this.dots.on = V.dots;
    const P = this.world.pixel;
    if (P) {
      P.outline = V.edge === 'none' ? 0 : 1;
      P.highlight = V.edge === 'all' ? 1 : 0;
      P.levels = V.pal || 4096; // 0 = 단계 없이 전부
      P.hiEdge = V.hi; // 선을 원래 해상도에서 구함
    }
    try { localStorage.setItem('afterlife-view21', JSON.stringify(V)); } catch { /* 저장소 없음 */ }
    this.ui?.refresh();
  }

  cycleView(k) {
    const V = this.view;
    if (k === 'dots') V.dots = !V.dots;
    if (k === 'hi') V.hi = !V.hi;
    if (k === 'edge') V.edge = { all: 'outline', outline: 'none', none: 'all' }[V.edge];
    if (k === 'pal') { const L = [24, 32, 48, 64, 96, 128, 0]; V.pal = L[(L.indexOf(V.pal) + 1) % L.length]; }
    if (k === 'res') { this.pixelPx = this.pixelPx >= 6 ? 1 : this.pixelPx + 1; if (this.world.pixelOn) this.world.setPixel(true, this.pixelPx); this.savePixel(); }
    this.applyView();
    const name = { hi: `선 계산: ${V.hi ? '원래 해상도에서 구해 칸으로 모음' : '낮은 해상도에서 구함(이전 방식)'}`, dots: `멀리서 점: ${V.dots ? '켬' : '끔'}`, edge: `외곽선: ${{ all: '외곽선+모서리 빛', outline: '외곽선만', none: '없음' }[V.edge]}`, pal: `팔레트: ${V.pal ? `채널마다 ${V.pal}단계` : '단계 없음(전부)'}`, res: `픽셀 크기: ${this.pixelPx === 1 ? '1배(원래 해상도)' : `${this.pixelPx}배(1/${this.pixelPx} 해상도로 그려 키움)`}${this.world.pixelOn ? '' : ' · 지금은 3D라 P로 켜야 보임'}` }[k];
    this.ui.toast(name);
  }

  savePixel() { try { localStorage.setItem('afterlife-pixel20', this.world.pixelOn ? String(this.pixelPx) : '0'); } catch { /* 저장소 없음 */ } }

  togglePixel() {
    this.world.setPixel(!this.world.pixelOn, this.pixelPx);
    this.savePixel();
    this.ui.toast(this.world.pixelOn ? '픽셀아트 켬 ([ ]로 크기)' : '원래 3D 화면');
    this.ui.refresh();
  }

  pixelSize(d) {
    this.pixelPx = Math.max(1, Math.min(6, this.pixelPx + d));
    this.world.setPixel(true, this.pixelPx);
    this.savePixel();
    this.ui.toast(`픽셀 ${this.pixelPx}배`);
  }

  dispose() {
    this.disposed = true;
    this.rise?.dispose();
    this.mapArt?.dispose();
    this.dots?.dispose();
    this.chooser?.close();
    window.removeEventListener('keydown', this.onKey);
    this.world.dispose();
  }
}

export function angDiff(a, b) { return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))); }
