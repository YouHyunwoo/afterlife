import * as THREE from 'three';
import { World } from '../game/world.js';
import { Terrain } from '../game/terrain.js';
import { mulberry32 } from '../game/rng.js';
import { DAY, LIGHT, GOODS, BUILD, NODES, THREAD, josa, FENCE_R, MARGIN } from './content20.js';
import { buildingModel, scaffold, rubble, animate, treeModel, rockModel, ringMesh, discMesh, mat } from '../v18/models18.js';
import { People } from './people20.js';
import { Wild } from './wild20.js';
import { ThreadMap } from './threads20.js';
import { UI20 } from './ui20.js';

// P20a(97번): 톱니바퀴 지도 판 첫 단계. 플레이어는 짓지 않는다.
// 시민이 스스로 벌고 사 먹고 짓고, 플레이어는 지도(M)에서 노드를 올리고 실을 잇고 다이얼을 돌린다.
// 시간은 이어서 흐른다(하루 4분: 밝은 때 3분 + 어두운 때 1분). 5일을 버티면 통과, 영주관이 무너지면 끝.
export class Town {
  constructor(root, protoId, proto, params, variant) {
    this.root = root;
    this.protoId = protoId;
    this.proto = proto;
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

    this.t = 0; // 시작 지점을 고른 뒤부터 흐른다
    this.speed = 1;
    this.slow = 1; // 지도를 열면 느려진다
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
    this.treasury = 0;
    this.churchPurse = 0;
    this.faith = params.startFaith ?? 40;
    this.fence = { r: 0, segs: [] };
    this.market = { stock: { food: 24, wood: 30, stone: 12 }, price: {}, purse: params.marketPurse ?? 80, margin: 0, merchant: null, owed: [] };
    for (const k of Object.keys(GOODS)) this.market.price[k] = GOODS[k].base;
    this.stats = {
      gathered: 0, built: {}, immigrants: 0, left: 0, returned: 0, died: 0, starvedMeals: 0, levies: 0, taxes: 0, tradeTax: 0,
      threadsMax: 0, connects: 0, cuts: 0, dialChanges: 0, nodesPlaced: 0, mapOpens: 0, mapTime: 0, snapped: 0, citViews: 0,
      days: [], peddler: 0, stolen: 0, wolvesKilled: 0, raids: 0, rations: 0, reliefs: 0, helps: 0, jobChanges: 0, maxPop: 0,
    };

    this.spawnResources();
    this.people = new People(this);
    this.wild = new Wild(this);
    this.threads = new ThreadMap(this);
    this.ui = new UI20(this);
    this.loadPixel();
    this.bindInput();
    this.beginChoose();

    this.last = performance.now();
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  // ---------- 기록 ----------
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

  // ---------- 땅과 자원: 숲 지대·바위 지대(92번 3절) ----------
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
    // 어디서 시작해도 가까이에 조금은 있게: 작은 숲·바위 무더기를 고루
    for (let k = 0; k < (p.groves || 40); k++) place(this.rng() < 0.65 ? 'tree' : 'rock', rnd(half), rnd(half), 5, 3.5);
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

  // ---------- 시작 지점 고르기(가운데에서 맵 크기 1/4 안) ----------
  get startR() { return this.p.mapSize / 4; }

  beginChoose() {
    const w = this.world;
    this.choosing = true;
    w.distance = this.p.mapSize * 1.05;
    w.target.set(0, 0, 0);
    this.startRing = ringMesh(this.startR, 0xffe08a, 0.8);
    this.startRing.position.y = 0.4;
    this.startDisc = discMesh(this.startR, 0xffe08a, 0.07);
    this.startDisc.position.y = 0.3;
    this.scene.add(this.startRing, this.startDisc);
    this.chooseMark = ringMesh(3, 0x7fe9ff, 0.9);
    this.chooseMark.visible = false;
    this.scene.add(this.chooseMark);
    w.scene.fog.near = w.distance * 1.4;
    w.scene.fog.far = w.distance * 3;
    this.ui.chooseGuide();
  }

  startOk(pos) {
    if (Math.hypot(pos.x, pos.z) > this.startR) return { ok: false, why: '노란 원 안에서 고르세요' };
    if (this.terrain.blockedCircle(pos, 3.4)) return { ok: false, why: '평평한 땅이 아닙니다' };
    return { ok: true };
  }

  chooseStart(pos) {
    const ok = this.startOk(pos);
    if (!ok.ok) { this.ui.toast(ok.why); return false; }
    this.scene.remove(this.startRing, this.startDisc, this.chooseMark);
    this.choosing = false;
    this.home = { x: pos.x, z: pos.z };
    for (const n of [...this.nodes]) if (Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < 6) this.removeNode(n);
    const m = this.addBuilding('manor', pos, null, true);
    m.hp = m.maxHp;
    // 장터: 영주관 앞. 물건 더미가 쌓이고 줄어드는 게 보인다
    const mpos = this.findSpotNear(pos, 5.5, 8, BUILD.market.r) || { x: pos.x + 5.5, z: pos.z + 2 };
    this.addBuilding('market', mpos, null, true);
    this.people.start(m);
    this.wild.start();
    const w = this.world;
    w.distance = 44; // 시민이 보이게 가깝게(휠로 멀리)
    w.target.set(pos.x, 0, pos.z + 4);
    w.scene.fog.near = 70 * Math.max(1, this.p.mapSize / 56);
    w.scene.fog.far = 150 * Math.max(1, this.p.mapSize / 56);
    this.started = true;
    this.logEvent('start', { x: Math.round(pos.x), z: Math.round(pos.z) });
    this.addNews('집사 한 사람과 첫 정착민들이 이 땅에 영주관을 세웠다.', 'good');
    this.ui.intro();
    this.ui.refresh();
    return true;
  }

  // ---------- 건물 ----------
  get manor() { return this.buildings.find((b) => b.type === 'manor'); }
  count(type) { return this.buildings.filter((b) => b.type === type && b.done).length; }
  get(type) { return this.buildings.find((b) => b.type === type && b.done); }

  addBuilding(type, pos, funder, done = false) {
    const d = BUILD[type];
    const group = new THREE.Group();
    group.position.set(pos.x, this.hAt(pos.x, pos.z), pos.z);
    this.scene.add(group);
    const b = {
      id: (this.bid = (this.bid || 0) + 1), type, pos: { x: pos.x, z: pos.z }, r: d.r, group, done, progress: done ? 1 : 0,
      hp: d.hp, maxHp: d.hp, owner: null, residents: [], workers: [], funder, store: 0, beds: d.beds,
      site: done ? null : { wood: 0, stone: 0, needWood: d.wood || 0, needStone: d.stone || 0, labor: 0, laborNeed: d.labor || 0, matPurse: 0, work: 0 },
    };
    this.buildings.push(b);
    this.refreshModel(b);
    for (const n of [...this.nodes]) if (Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z) < b.r + 0.8) this.removeNode(n);
    this.terrain.flowDirty = true;
    this.flowDirty = true;
    return b;
  }

  refreshModel(b) {
    b.group.clear();
    if (b.ruined) b.group.add(rubble(b.r));
    else if (!b.done) b.group.add(scaffold(b.r));
    else if (b.type === 'market') {
      b.group.add(this.marketModel());
      b.piles = new THREE.Group();
      b.group.add(b.piles);
      b.pileKey = '';
    } else {
      const t = b.type === 'manor' ? 'townhall' : b.type;
      b.group.add(buildingModel(t, b.type === 'house' ? Math.min(3, b.beds || 1) : 1));
    }
  }

  // 장터 가판대(천막 + 탁자)
  marketModel() {
    const g = new THREE.Group();
    const wood = mat(0x8a5a32);
    const box = (w, h, dd, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
    for (const [x, z] of [[-1.4, -0.8], [1.4, -0.8], [-1.4, 0.8], [1.4, 0.8]]) box(0.14, 1.8, 0.14, wood, x, 0.9, z);
    for (let i = 0; i < 7; i++) { const s = box(0.44, 0.06, 2.0, mat(i % 2 ? 0xf0e6d0 : 0xd0a020), -1.32 + i * 0.44, 1.85, 0); s.rotation.x = 0; }
    box(2.6, 0.12, 1.2, wood, 0, 0.8, -0.2);
    return g;
  }

  // 장터 물건 더미: 쌓인 양만큼 통나무·돌·식량 상자가 보인다
  updatePiles(b) {
    const S = this.market.stock;
    const n = { wood: Math.min(12, Math.ceil(S.wood / 5)), stone: Math.min(10, Math.ceil(S.stone / 4)), food: Math.min(10, Math.ceil(S.food / 4)) };
    const key = `${n.wood}|${n.stone}|${n.food}`;
    if (key === b.pileKey) return;
    b.pileKey = key;
    b.piles.clear();
    const logM = this._logM ||= mat(0x9a6438);
    const stoneM = this._stoneM ||= mat(0xa8aab4);
    const foodM = this._foodM ||= mat(0xc89a4a);
    const appleM = this._appleM ||= mat(0x8ac040);
    for (let i = 0; i < n.wood; i++) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.1, 6), logM);
      l.rotation.z = Math.PI / 2;
      l.position.set(-1.6 + (i % 3) * 0.02, 0.17 + Math.floor(i / 3) * 0.3, 1.7 + (i % 3) * 0.32);
      b.piles.add(l);
    }
    for (let i = 0; i < n.stone; i++) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), stoneM);
      r.position.set(0 + (i % 3) * 0.42 - 0.4, 0.22 + Math.floor(i / 6) * 0.36, 1.7 + (Math.floor(i / 3) % 2) * 0.4);
      b.piles.add(r);
    }
    for (let i = 0; i < n.food; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.42), foodM);
      c.position.set(1.4 + (i % 2) * 0.46, 0.16 + Math.floor(i / 4) * 0.34, 1.5 + (Math.floor(i / 2) % 2) * 0.46);
      b.piles.add(c);
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.3), appleM);
      a.position.set(c.position.x, c.position.y + 0.2, c.position.z);
      b.piles.add(a);
    }
  }

  findSpotNear(c, d0, d1, r) {
    for (let k = 0; k < 80; k++) {
      const a = this.rng() * Math.PI * 2;
      const dd = d0 + this.rng() * (d1 - d0);
      const pos = { x: c.x + Math.cos(a) * dd, z: c.z + Math.sin(a) * dd };
      if (this.terrain.blockedCircle(pos, r + 0.6)) continue;
      if (this.buildings.some((o) => Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < o.r + r + 1.3)) continue;
      return pos;
    }
    return null;
  }

  // ---------- 울타리(영주관 → 울타리 실) ----------
  setFence(size) {
    const r = FENCE_R[size] || 0;
    const F = this.fence;
    if (r === F.r) return;
    for (const q of F.segs) if (q.model) this.scene.remove(q.model);
    F.r = r;
    F.segs = [];
    if (!r) return;
    const m = this.manor.pos;
    const n = Math.round((Math.PI * 2 * r) / 2.2);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2;
      const pos = { x: m.x + Math.cos(ang) * r, z: m.z + Math.sin(ang) * r };
      if (this.terrain.blocked(pos.x, pos.z)) continue; // 산·벼랑은 그대로 벽
      if (this.buildings.some((b) => Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z) < b.r + 0.6)) continue;
      F.segs.push({ pos, ang, hp: 0, maxHp: 60, built: false, paid: false, work: 0, model: null });
    }
    // 늑대 굴에 가까운 쪽부터 짓는다
    const den = this.wild.dens.slice().sort((a, b) => Math.hypot(a.pos.x - m.x, a.pos.z - m.z) - Math.hypot(b.pos.x - m.x, b.pos.z - m.z))[0];
    if (den) { const da = Math.atan2(den.pos.z - m.z, den.pos.x - m.x); F.segs.sort((a, b) => Math.abs(Math.atan2(Math.sin(a.ang - da), Math.cos(a.ang - da))) - Math.abs(Math.atan2(Math.sin(b.ang - da), Math.cos(b.ang - da)))); }
  }

  fenceChanged(q) {
    if (!q.model) {
      const g = new THREE.Group();
      const wm = this._stakeM ||= mat(0x8a5a32);
      for (const o of [-0.8, -0.27, 0.27, 0.8]) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.5, 5), wm);
        st.position.set(o, 0.75, 0);
        st.castShadow = true;
        g.add(st);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.1), wm);
      rail.position.y = 0.9;
      g.add(rail);
      g.position.set(q.pos.x, this.hAt(q.pos.x, q.pos.z), q.pos.z);
      g.rotation.y = -q.ang + Math.PI / 2;
      this.scene.add(g);
      q.model = g;
    }
    q.model.visible = q.hp > 0;
  }

  damageSeg(q, dmg) {
    if (q.hp <= 0) return;
    q.hp -= dmg;
    if (q.hp <= 0) { q.hp = 0; this.fenceChanged(q); this.addNews('늑대가 울타리 한 칸을 부쉈다.', 'bad'); }
  }

  // 늑대 자리에서 가장 가까운 각도의 울타리 칸
  segAt(pos) {
    const F = this.fence;
    if (!F.r) return null;
    const m = this.manor.pos;
    const a = Math.atan2(pos.z - m.z, pos.x - m.x);
    let best = null;
    let bd = (2.4 / F.r);
    for (const q of F.segs) { const d = Math.abs(Math.atan2(Math.sin(q.ang - a), Math.cos(q.ang - a))); if (d < bd) { bd = d; best = q; } }
    return best;
  }

  // 새 건물 자리: 마을 둘레에서 평평하고 비어 있는 곳
  findSpot(type) {
    const m = this.manor;
    // 망루: 가장 가까운 늑대 굴 쪽, 마을 끝
    if (type === 'tower') {
      const den = this.wild.dens.slice().sort((a, b) => Math.hypot(a.pos.x - m.pos.x, a.pos.z - m.pos.z) - Math.hypot(b.pos.x - m.pos.x, b.pos.z - m.pos.z))[0];
      const base = den ? Math.atan2(den.pos.z - m.pos.z, den.pos.x - m.pos.x) : 0;
      for (let k = 0; k < 80; k++) {
        const a = base + (this.rng() - 0.5) * (0.6 + k * 0.03);
        const d = 10 + this.rng() * 4;
        const pos = { x: m.pos.x + Math.cos(a) * d, z: m.pos.z + Math.sin(a) * d };
        if (this.terrain.blockedCircle(pos, 1.8)) continue;
        if (this.buildings.some((o) => Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < o.r + 2.5)) continue;
        return pos;
      }
    }
    const r = BUILD[type].r;
    const n = this.buildings.length;
    const far = type === 'farm' ? 1.4 : 1;
    for (let k = 0; k < 140; k++) {
      const a = this.rng() * Math.PI * 2;
      const d = (5 + this.rng() * (6 + Math.sqrt(n) * 3.2)) * far + (k > 70 ? 8 : 0);
      const pos = { x: m.pos.x + Math.cos(a) * d, z: m.pos.z + Math.sin(a) * d };
      if (this.terrain.blockedCircle(pos, r + 0.6)) continue;
      if (this.buildings.some((o) => Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < o.r + r + 1.3)) continue;
      if (this.nodes.filter((q) => Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z) < r + 0.8).length > 2) continue;
      return pos;
    }
    return null;
  }

  damage(b, dmg) {
    if (b.ruined || !b.done) return;
    b.hp -= dmg;
    b.hitT = 0.2;
    if (b.type === 'manor' && b.hp <= 0) { b.hp = 0; this.finish('defeat'); return; }
    if (b.hp <= 0) {
      b.hp = 0;
      b.ruined = true;
      this.refreshModel(b);
      this.addNews(`${BUILD[b.type].name}(이) 무너졌다.`, 'bad');
      this.logEvent('ruined', { b: b.type });
      this.people.onRuined(b);
    }
  }

  // ---------- 장터와 값(95번 4절) ----------
  get marketAt() { return this.market.merchant && this.get('shop') ? this.get('shop') : (this.buildings.find((b) => b.type === 'market') || this.manor); }

  // 장터에 있었으면 하는 양(사람 수에 따라)
  target(good) { const G = GOODS[good]; return G.stock0 + G.perHead * Math.max(4, this.people.list.length); }

  // 값: 모자라면 오르고 남으면 내린다. 쌓인 양과 바라는 양의 비로 정하고 천천히 따라간다(끝없이 오르지 않게).
  updatePrices(dt) {
    this.priceT = (this.priceT || 0) + dt;
    if (this.priceT < 4) return;
    this.priceT = 0;
    for (const k of Object.keys(GOODS)) {
      const base = GOODS[k].base;
      const want = base * Math.max(0.4, Math.min(3.5, (this.target(k) / Math.max(1, this.market.stock[k])) ** 0.6));
      this.market.price[k] += (want - this.market.price[k]) * 0.15;
    }
  }

  marginOf(good) { return Math.max(MARGIN[good] || 0, this.market.margin); }
  buyPrice(good) { return this.market.price[good] * (1 - this.marginOf(good)); }
  sellPrice(good) { return this.market.price[good] * (1 + this.marginOf(good)); }

  // 시민이 장터에 판다. 장터는 가진 돈만큼만 산다(외상 없음, P20a-4).
  // 물건이 넘치면(바라는 양의 2.5배) 받지 않는다. 받은 개수를 돌려준다(c.refuse: 'full' | 'money').
  roomFor(good) { return Math.max(0, Math.floor(this.target(good) * 2.5 - this.market.stock[good])); }
  sellToMarket(c, good, amt) {
    const M = this.market;
    const room = this.roomFor(good);
    const afford = Math.floor(M.purse / Math.max(0.01, this.buyPrice(good)));
    const n = Math.min(amt, room, afford);
    c.refuse = n < amt ? (room < amt ? 'full' : 'money') : null;
    if (n <= 0) return 0;
    const value = n * this.buyPrice(good);
    M.purse -= value;
    M.stock[good] += n;
    c.wallet += value;
    this.people.earn(c, `${GOODS[good].name} 판 값`, value);
    return n;
  }

  // 외상 갚기: 장터에 돈이 들어오는 대로 먼저 받은 사람부터
  payOwed() {
    const M = this.market;
    while (M.owed.length && M.purse > 0.5) {
      const o = M.owed[0];
      if (!this.people.list.includes(o.c)) { M.owed.shift(); continue; }
      const pay = Math.min(M.purse, o.amt);
      M.purse -= pay;
      o.amt -= pay;
      o.c.wallet += pay;
      this.people.earn(o.c, '외상 갚아 받음', pay);
      if (o.amt <= 0.01) M.owed.shift();
    }
  }

  owedTotal() { return this.market.owed.reduce((s, o) => s + o.amt, 0); }

  // 장터에서 산다. payer: { wallet } 또는 'treasury' 'church'. 거래세는 금고로.
  buyFromMarket(payer, good, amt) {
    if (this.market.stock[good] < amt) return false;
    const cost = this.sellPrice(good) * amt;
    const has = payer === 'treasury' ? this.treasury : payer === 'church' ? this.churchPurse : payer.wallet;
    if (has < cost) return false;
    if (payer === 'treasury') this.treasury -= cost;
    else if (payer === 'church') this.churchPurse -= cost;
    else payer.wallet -= cost;
    this.market.stock[good] -= amt;
    const tt = this.threads.has('tradeTax') && this.market.merchant ? cost * 0.05 * this.threads.dial('tradeTax', 'rate') : 0;
    this.treasury += tt;
    this.stats.tradeTax += tt;
    this.market.purse += cost - tt;
    return true;
  }

  // 떠돌이 행상(바깥 돈이 들어오는 곳): 남는 물건을 사 가고, 상점이 있으면 모자란 식량을 판다.
  peddler() {
    const bought = [];
    let paid = 0;
    for (const k of Object.keys(GOODS)) {
      const over = Math.floor(this.market.stock[k] - this.target(k) * 1.3);
      if (over <= 0) continue;
      const take = Math.min(over, Math.floor(((this.p.peddlerCap ?? 120) - paid) / (this.market.price[k] * 0.7)));
      if (take <= 0) continue;
      const pay = take * this.market.price[k] * 0.7;
      this.market.stock[k] -= take;
      this.market.purse += pay;
      paid += pay;
      bought.push(`${GOODS[k].name} ${take}`);
    }
    let sold = '';
    if (this.market.merchant && this.market.stock.food < this.target('food') * 0.35) {
      const n = Math.min(20, Math.floor(this.market.purse / (this.market.price.food * 1.4)));
      if (n > 0) { this.market.purse -= n * this.market.price.food * 1.4; this.market.stock.food += n; sold = ` · 상인이 식량 ${n}을 들여왔다`; }
    }
    if (bought.length || sold) {
      this.stats.peddler += paid;
      this.addNews(`떠돌이 행상: ${bought.join(', ') || '살 것 없음'}${paid ? `(+${Math.round(paid)}금화)` : ''}${sold}`, 'good');
    }
  }

  // ---------- 하루 ----------
  dawn() {
    this.day++;
    this.threads.onDawn();
    this.people.onDawn();
    this.wild.onDawn();
    // 상인 이문: 장터 돈이 넉넉하면 남는 만큼 상인 지갑으로
    const mc = this.market.merchant;
    if (mc) {
      const reserve = 60 + 3 * this.people.list.length;
      if (this.market.purse > reserve) { const take = (this.market.purse - reserve) * 0.5; this.market.purse -= take; mc.wallet += take; this.people.earn(mc, '상점 이문', take); }
    }
    const s = this.people.summary();
    this.stats.days.push({ day: this.day, pop: s.pop, wallet: Math.round(s.wallet), resent: Math.round(s.resent), treasury: Math.round(this.treasury), faith: Math.round(this.faith), vag: this.wild.vagrantCount(), price: Object.fromEntries(Object.entries(this.market.price).map(([k, v]) => [k, Math.round(v * 10) / 10])) });
    this.logEvent('dawn', { day: this.day, ...this.stats.days[this.stats.days.length - 1], threads: this.threads.list.map((t) => t.id) });
    if (this.day > (this.p.daysToWin || 5)) { this.finish('victory'); return; }
    this.ui.toast(`${this.day}일째 새벽`);
    this.ui.refresh();
  }

  finish(result) {
    if (this.ended) return;
    this.ended = true;
    this.result = result;
    this.logEvent('end', { result });
    if (this.mapOpen) this.ui.map.close();
    this.ui.openSummary(result);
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
      const k = this.speed * this.slow;
      let left = dt * k;
      while (left > 1e-6) { const s = Math.min(0.05, left); this.update(s); left -= s; }
      if (this.mapOpen) this.stats.mapTime += dt;
    }
    this.world.update(dt);
    this.updateVisuals(dt);
    if (!this.mapOpen) this.world.render();
    this.ui.frame(dt);
    requestAnimationFrame(this.loop);
  }

  update(dt) {
    this.pathBudget = 4;
    const before = this.tod;
    this.t += dt;
    if (this.tod < before) this.dawn();
    if (this.ended) return;
    if (before < 70 && this.tod >= 70) this.peddler();
    this.updatePrices(dt);
    this.payOwed();
    this.people.update(dt);
    this.wild.update(dt);
    this.threads.update(dt);
    this.stats.maxPop = Math.max(this.stats.maxPop, this.people.list.length);
    // 밝기: 어두운 때로 넘어가며 어둡게
    const tod = this.tod;
    const target = tod < LIGHT - 12 ? 1 : tod < LIGHT ? (LIGHT - tod) / 12 : tod > DAY - 10 ? (tod - (DAY - 10)) / 10 : 0;
    this.dayF += (target - this.dayF) * Math.min(1, dt * 2);
    this.world.setDayFactor(0.15 + this.dayF * 0.85);
  }

  updateVisuals(dt) {
    const place = (e) => {
      e.model.position.set(e.pos.x, this.hAt(e.pos.x, e.pos.z), e.pos.z);
      if (e.face != null) {
        let d = e.face - e.model.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        e.model.rotation.y += d * Math.min(1, dt * 10);
      }
      animate(e.model, dt * this.speed * this.slow, e.moving || 0, e.act || 0);
    };
    for (const c of this.people.list) if (c.model.visible) place(c);
    for (const w of this.wild.wolves) place(w);
    for (const v of this.wild.vagrants) if (v.model.visible) place(v);
    for (const b of this.buildings) {
      if (b.type === 'market' && b.piles) this.updatePiles(b);
      if (b.hitT > 0) { b.hitT -= dt; b.group.position.x = b.pos.x + (Math.random() - 0.5) * 0.15; } else b.group.position.x = b.pos.x;
      if (!b.done && !b.ruined) b.group.scale.y = 0.4 + b.progress * 0.6;
      else b.group.scale.y = 1;
    }
    for (const e of [...this.effects]) {
      e.t += dt;
      const k = e.t / e.life;
      if (e.obj.material) e.obj.material.opacity = 0.9 * (1 - k);
      if (k >= 1) { e.obj.parent?.remove(e.obj); this.effects.splice(this.effects.indexOf(e), 1); }
    }
    if (this.choosing && this.world.pointerInside) {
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
      if (this.ended || e.button !== 0) return;
      const m = this.world.mouseGround;
      if (this.choosing) { this.chooseStart({ x: m.x, z: m.z }); return; }
      this.pick({ x: m.x, z: m.z }, { x: e.offsetX, y: e.offsetY });
    });
    this.onKey = (e) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (k === 'm' && this.started && !this.ended) this.ui.map.toggle();
      if (this.mapOpen) { if (k === 'escape') this.ui.map.close(); return; }
      if (k === 'f') this.cycleSpeed();
      if (k === ' ') { e.preventDefault(); this.paused = !this.paused; this.ui.toast(this.paused ? '멈춤' : '다시'); this.ui.refresh(); }
      if (k === 'escape') this.select(null);
      if (k === 'p') this.togglePixel();
      if ((k === '[' || k === ']') && this.world.pixelOn) this.pixelSize(k === ']' ? 1 : -1);
    };
    window.addEventListener('keydown', this.onKey);
  }

  pick(pt, scr) {
    // 사람·짐승은 화면에서 몸통 자리와 견준다(땅 좌표로 견주면 키 때문에 빗나간다)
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
    for (const c of this.people.list) near(c.model, 'cit', c);
    for (const v of this.wild.vagrants) near(v.model, 'vag', v);
    for (const w of this.wild.wolves) near(w.model, 'wolf', w);
    if (!best) for (const b of this.buildings) if (Math.hypot(b.pos.x - pt.x, b.pos.z - pt.z) < b.r + 0.4) best = { kind: 'building', ref: b };
    if (!best) for (const d of this.wild.dens) if (Math.hypot(d.pos.x - pt.x, d.pos.z - pt.z) < 3.5) best = { kind: 'den', ref: d };
    if (!best) for (const c of this.wild.camps) if (Math.hypot(c.pos.x - pt.x, c.pos.z - pt.z) < 3) best = { kind: 'camp', ref: c };
    this.select(best);
  }

  select(s) {
    if (s?.kind === 'cit' && s.ref !== this.selected?.ref) { this.stats.citViews++; this.logEvent('selectCit', { name: s.ref.name }); }
    this.selected = s;
    this.ui.renderSelection();
  }

  focus(pos) { this.world.target.set(pos.x, 0, pos.z); }

  // ---------- 픽셀아트(기본 켬, P로 끔) ----------
  loadPixel() {
    let v = null;
    try { v = localStorage.getItem('afterlife-pixel20'); } catch { /* 저장소 없음 */ }
    const n = v == null ? 3 : Number(v);
    this.pixelPx = n || 3;
    this.world.setPixel(n > 0, this.pixelPx);
  }

  savePixel() { try { localStorage.setItem('afterlife-pixel20', this.world.pixelOn ? String(this.pixelPx) : '0'); } catch { /* 저장소 없음 */ } }

  togglePixel() {
    this.world.setPixel(!this.world.pixelOn, this.pixelPx);
    this.savePixel();
    this.logEvent('pixel', { on: this.world.pixelOn });
    this.ui.toast(this.world.pixelOn ? `픽셀아트 켬 ([ ]로 크기)` : '원래 3D 화면');
    this.ui.refresh();
  }

  pixelSize(d) {
    this.pixelPx = Math.max(2, Math.min(6, this.pixelPx + d));
    this.world.setPixel(true, this.pixelPx);
    this.savePixel();
    this.ui.toast(`픽셀 ${this.pixelPx}배`);
  }

  nodeUnlocked(id) {
    const n = NODES[id];
    if (n.auto) return id === 'beasts' ? this.started : this.wild.vagrantsEver > 0;
    return !n.unlock || n.unlock(this);
  }

  threadDef(id) { return THREAD[id]; }

  dispose() {
    this.disposed = true;
    window.removeEventListener('keydown', this.onKey);
    this.ui.dispose?.();
    this.world.dispose();
  }
}
