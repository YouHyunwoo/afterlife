import * as THREE from 'three';
import { Town21 } from '../v21/town21.js';
import { Town24 } from '../v24/town24.js';
import { BUILD, RES, LIGHT, DAY } from '../v21/content21.js';
import { useTree, level, riseSession } from '../v21/rise22.js';
import { PieMenu, Dial } from '../v24/menu24.js';
import { STAGES, MENU25, TREE25, Z25, BODY, ETER25, TOWER25, installContent25 } from './content25.js';
import { Territory } from './terr25.js';
import { Wild25 } from './wild25.js';
import { Army25 } from './army25.js';
import { People25 } from './people25.js';
import { UI25 } from './ui25.js';
import { LOOK25, treeFor, rockFor, decorFor, Motes25 } from './look25.js';
import { mulberry32 } from '../game/rng.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// P24 안개는 P25에서 끈다(작은 지도 · 소굴은 소식으로 방향을 알린다)
const fogOff = () => ({ mesh: { visible: false }, t: 0, known: new Uint8Array(1), update() {}, knownAt: () => true, visAt: () => true, dispose() {} });

// P25(103번): 마을 영역 칠하기 · 깃발 하나로 행군 · 부피 · 가장자리 무리와 소굴 · 3스테이지(5·10·15일).
export class Town25 extends Town24 {
  constructor(root, protoId, proto, params, variant) {
    installContent25();
    const S = riseSession();
    const si = Math.min(STAGES.length - 1, S?.stage || 0);
    const st = STAGES[si];
    const p = {
      ...params, stageI: si,
      mapSize: 120, startMargin: 14, edgeGates: st.gates, terrainPal: st.pal, terrainMountains: st.mtn, terrainMesas: st.mesa,
      daysToWin: st.days, forests: 9, rockFields: 6, groves: 16,
      winText: si === STAGES.length - 1 ? `${st.icon} ${st.name}까지 세 지역을 모두 버텼다` : '',
      // P25 강화(TREE25): 살림 · 망루 · 신병
      gatherMult: (params.gatherMult ?? 1) * (1 + 0.1 * level('gatherSpd')),
      carry: 3 + level('carryUp'),
      buildMult: (params.buildMult ?? 1) * (1 + 0.15 * level('buildSpd')),
      citizenSpeed: (params.citizenSpeed ?? 3.8) * (1 + 0.08 * level('walkSpd')),
      towerCd25: 1.2 * (1 - 0.1 * level('towerSpd')),
      manorBeds: (params.manorBeds ?? 3) + level('troopStart'),
      startCitizens: (params.startCitizens ?? 3) + level('troopStart'),
    };
    super(root, protoId, proto, p, variant);
    installContent25();
    useTree(TREE25);
    const W = this.world;
    W.bgDay.setHex(st.sky.day);
    W.bgNight.setHex(st.sky.night);
    W.groundDay.setHex(st.sky.ground);
    this.setupLook();
    this.baseArrive = this.p.arriveEvery ?? 12;
    this.baseGather = this.p.gatherMult ?? 1;
    if (this.rise) {
      const R = this.rise;
      R.updateLabels = () => this.lairLabels();
      R.update = (dt) => this.riseTick(dt);
      R.hudHtml = () => '';
      // 에테론(P25 다시 맞춤): 일반 적은 4마리에 ✨1, 엘리트 ✨2, 새벽 ✨10. 크게 버는 길은 소굴(Wild25.reward)
      R.killAcc = 0;
      const add0 = R.add.bind(R);
      R.add = (n, why) => { add0(n, false); this.ui.eterGain?.(n); if (why) this.ui.flashManor?.(`✨+${n}`); };
      R.onKill = (w) => {
        if (w.elite) { R.gain.elites++; R.add(ETER25.elite); this.ui.popAt?.(w.pos, `✨+${ETER25.elite}`, 'eter'); return; }
        R.gain.kills++;
        R.killAcc += ETER25.kill;
        if (R.killAcc >= 1) { const n = Math.floor(R.killAcc); R.killAcc -= n; R.add(n); this.ui.popAt?.(w.pos, `✨+${n}`, 'eter'); }
      };
      R.onDawn = () => {
        R.gain.days++;
        R.add(ETER25.dawn);
        this.ui.popAt?.(this.manor.pos, `☀ ✨+${ETER25.dawn}`, 'eter big');
        this.addNews(`✨ 하루를 버텼다: 에테론 +${ETER25.dawn} (지금 ${R.S.eteron})`, 'good');
      };
    }
    this.stats.terr ||= { edits: 0, painted: 0, erased: 0, cut: 0, demolished: 0, housesGone: 0, autoHouses: 0 };
  }

  addNews(text, kind = '') {
    const f = this.stage?.foe;
    if (f && f.kind !== 'wolf') {
      // 늑대(받침 없음) 뒤 조사를 새 이름의 받침에 맞춘다: 고블린가 → 고블린이
      const josa = { 가: '이', 를: '을', 는: '은', 와: '과' };
      const sub = (name) => (m, p) => {
        const c = name.charCodeAt(name.length - 1);
        const bat = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 > 0;
        return name + (p ? (bat ? josa[p] : p) : '');
      };
      text = text.replace(/엘리트 늑대([가를는와])?/g, sub(this.stage.elite.name)).replace(/늑대([가를는와])?/g, sub(f.name));
    }
    super.addNews(text, kind);
  }

  // ---------- 지역 외형(look25) ----------
  get look() { return LOOK25[STAGES[this.p?.stageI || 0].id]; }
  lookRand() { return (this.lookRng ||= mulberry32(((this.p?.seed || 1) * 7 + 77) >>> 0))(); }

  addNode(type, pos) {
    const n = super.addNode(type, pos);
    const L = this.look;
    if (!L) return n;
    this.scene.remove(n.model);
    const r = () => this.lookRand();
    n.model = type === 'tree' ? treeFor(L, r) : rockFor(L, r);
    n.model.position.set(pos.x, this.hAt(pos.x, pos.z), pos.z);
    this.scene.add(n.model);
    return n;
  }

  setupLook() {
    const L = this.look;
    if (!L) return;
    const W = this.world;
    W.sunDay.setHex(L.sunDay);
    W.sunNight.setHex(L.sunNight);
    W.hemi.color.setHex(L.hemiSky);
    W.hemi.groundColor.setHex(L.hemiGround);
    const r = () => this.lookRand();
    this.motes = new Motes25(this.scene, L.motes, r);
    // 장식: 숲 · 바위밭 · 아무 데나(지나갈 수 있고 캐지 않는다)
    this.decor = [];
    const half = this.world.half - 3;
    const T = this.terrain;
    for (const d of L.decor) {
      for (let i = 0; i < d.n; i++) {
        let x, z;
        const src = d.where === 'forest' ? this.forests : d.where === 'rock' ? this.rockFields : null;
        if (src?.length) { const c = src[Math.floor(r() * src.length)]; const a = r() * 6.28, q = Math.sqrt(r()) * c.r; x = c.x + Math.cos(a) * q; z = c.z + Math.sin(a) * q; }
        else { x = (r() * 2 - 1) * half; z = (r() * 2 - 1) * half; }
        if (Math.abs(x) > half || Math.abs(z) > half || T.blocked(x, z)) continue;
        const m = decorFor(d.kind, r);
        m.position.set(x, this.hAt(x, z), z);
        this.scene.add(m);
        this.decor.push(m);
      }
    }
  }

  get stageI() { return this.p.stageI || 0; }
  get stage() { return STAGES[this.stageI]; }

  makePeople() {
    this.terr = new Territory(this);
    this.army = new Army25(this);
    this.fog = fogOff();
    return new People25(this);
  }
  makeWild() { return new Wild25(this); }
  makeUI() { return new UI25(this); }

  churchOn() { return !!this.get('church'); }

  // ---------- 시작 ----------
  chooseStart(pos) {
    const ok = this.startOk(pos);
    if (!ok.ok) { this.ui.toast(ok.why); return false; }
    // 다시 도전이면 Town21 생성자 안(이 클래스 생성자 끝보다 먼저)에서 불린다
    this.stats.terr ||= { edits: 0, painted: 0, erased: 0, cut: 0, demolished: 0, housesGone: 0, autoHouses: 0 };
    this.terr.init(pos, Z25.startR ?? 10);
    const r = super.chooseStart(pos);
    if (!r) return r;
    // 첫 울타리는 다 지어진 채로 시작한다(값 없음). 영역을 바꾼 뒤부터 마을이 🪵로 다시 친다
    this.planFence();
    for (const q of this.fence.segs) { q.built = true; q.paid = true; q.hp = q.maxHp; this.fenceLook(q); }
    this.stats.built.fence = (this.stats.built.fence || 0) + 1;
    this.autoHouses();
    // 훈련된 신병: 병영이 있으면 그만큼 병사로 시작
    const tr = level('troopStart');
    if (tr && this.army.opened && this.get('barracks')) this.army.setTotal(Math.min(this.army.maxTotal(), tr));
    this.addNews(`${this.stage.icon} ${this.stageI + 1}번째 지역 · ${this.stage.name}: ${this.stage.days}일째까지 버티면 클리어. 적은 가장자리 길목 ${this.terrain.gates?.length || 0}곳에서 온다.`, 'good');
    this.ui.refresh();
    return r;
  }

  // ---------- 영역 = 칠한 칸 ----------
  territory() { return this.terr ? this.terr.circles() : []; }
  boundary(circles) { return this.terr.boundaryOf(circles); }

  inCircles(circles, pos, margin = 0) {
    const M = circles.mask;
    if (!M) return super.inCircles(circles, pos, margin);
    const T = this.terrain;
    const n = T.n;
    const [ci, cj] = T.toCell(pos.x, pos.z);
    const rc = Math.ceil((margin + T.cell) / T.cell);
    const R = T.cell * 0.72 + margin;
    for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
      const i = ci + di, j = cj + dj;
      if (!T.inside(i, j) || !M[j * n + i]) continue;
      const p = T.center(i, j);
      if (Math.hypot(p.x - pos.x, p.z - pos.z) < R) return true;
    }
    return false;
  }

  fenceStale() {
    const F = this.fence;
    if (!F.circles) return 0;
    const a = F.circles.mask;
    if (!a) return super.fenceStale();
    if (this._fs && this._fs.v === this.terr.ver && this._fs.c === F.circles) return this._fs.n;
    const b = this.terr.cells;
    let d = 0;
    for (let k = 0; k < b.length; k++) if (a[k] !== b[k]) d++;
    this._fs = { v: this.terr.ver, c: F.circles, n: d };
    return d;
  }

  drawTerritory() {
    const w = Math.max(0.03, Math.round(this.lineW() * 40) / 40);
    const key = `${this.terr.ver}|${w}`;
    if (key === this._tk && this.terrLine) return;
    this._tk = key;
    this.terrKey = '';
    super.drawTerritory();
  }

  // 영역 넓이: 기본 + 강화
  terrQuota() { return Z25.cellsBase + Z25.cellsStep * level('terrWide'); }

  // ---------- 건물 ----------
  refreshModel(b) {
    const mdl = BUILD[b.type]?.model || (b.type === 'barracks' ? 'outpost' : null);
    if (!mdl) { Town21.prototype.refreshModel.call(this, b); return; }
    const t = b.type;
    b.type = mdl;
    try { Town21.prototype.refreshModel.call(this, b); } finally { b.type = t; }
  }
  ghostModel(type) { return Town21.prototype.ghostModel.call(this, BUILD[type]?.model || (type === 'barracks' ? 'outpost' : type)); }

  // 망루 도배 막기: 서 있거나 짓는 중이거나 큐에 있는 망루 수, 영역 넓이에 따른 한도, 지을수록 비싸짐
  towerCount() { return this.buildings.filter((b) => b.type === 'tower').length + this.queue.filter((q) => q.type === 'tower' && !q.b).length; }
  towerMax() { return TOWER25.base + Math.floor((this.terr?.count() || 0) / TOWER25.perCells); }

  costOf(type) {
    const c = super.costOf(type);
    if (type !== 'tower') return c;
    const k = TOWER25.costGrow ** this.towerCount();
    return { wood: Math.ceil(c.wood * k), stone: Math.ceil(c.stone * k) };
  }

  canQueue(type) {
    const d = BUILD[type];
    if (d?.lock && !level(d.lock)) return `🔒 ${d.name}: 🏕 강화 트리에서 먼저 열어야 합니다`;
    if (type === 'tower' && this.towerCount() >= this.towerMax()) return `🗼 망루는 지금 ${this.towerMax()}채까지 (영역 ${TOWER25.perCells}칸마다 +1) · 영역을 넓히세요`;
    return super.canQueue(type);
  }

  completed(b) {
    super.completed(b);
    const msg = { church: '⛪ 교회가 섰다: 영역 안 사람들이 세 배 빨리 낫는다.', smithy: '⚒ 대장간이 섰다: 병사 공격 +30% · 체력 +20%.', inn: '🍺 여관이 섰다: 새 시민이 두 배 빨리 온다.', sawmill: '🪚 제재소가 섰다: 캐기 +30%.' }[b.type];
    if (msg) this.addNews(msg, 'good');
  }

  findSpot(type) {
    const r = BUILD[type].r;
    const T = this.terrain;
    const tr = this.terr;
    const m = this.manor;
    const n = T.n;
    const cells = [];
    for (let k = 0; k < tr.cells.length; k++) if (tr.cells[k]) cells.push(k);
    if (!cells.length) return null;
    const free = (pos) => tr.covers(pos, r + 0.3) && !T.blockedCircle(pos, r + 0.6)
      && !this.buildings.some((o) => Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < o.r + r + 1.2)
      && !this.fence.segs.some((q) => Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z) < r + 1.2)
      && (!m || Math.hypot(pos.x - m.pos.x, pos.z - m.pos.z) > m.r + r + 1);
    const foes = [...(T.gates || []), ...this.wild.dens.map((d) => d.pos)];
    let best = null;
    let bs = -Infinity;
    for (let k = 0; k < 400; k++) {
      if (k >= 90 && best) break;
      const c = cells[Math.floor(this.rng() * cells.length)];
      const i = c % n, j = (c - i) / n;
      const p = T.center(i, j);
      const pos = { x: p.x + (this.rng() - 0.5) * T.cell * 0.8, z: p.z + (this.rng() - 0.5) * T.cell * 0.8 };
      if (!free(pos)) continue;
      if (this.nodes.filter((q) => Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z) < r + 0.8).length > 2) continue;
      const dm = m ? dist(pos, m.pos) : 0;
      let s;
      if (type === 'tower') s = foes.length ? -Math.min(...foes.map((f) => dist(f, pos))) : dm;
      else if (type === 'house') s = -dm * 0.3 + this.rng() * 4;
      else s = -dm + this.rng() * 3;
      if (s > bs) { bs = s; best = pos; }
    }
    return best;
  }

  placeOk(type, pos) {
    const half = this.world.half - 4;
    if (Math.abs(pos.x) > half || Math.abs(pos.z) > half) return { ok: false, why: '땅 끝입니다' };
    const r = BUILD[type].r;
    if (!this.terr.covers(pos, r)) return { ok: false, why: '마을 영역 안에만 지을 수 있습니다 (🗺 영역 편집으로 넓히기)' };
    if (this.terrain.blockedCircle(pos, r + 0.4)) return { ok: false, why: '평평한 땅이 아닙니다' };
    if (this.buildings.some((o) => !o.ruined && Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < o.r + r + 0.6)) return { ok: false, why: '다른 건물과 겹칩니다' };
    if (this.fence.segs.some((q) => Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z) < r + 1)) return { ok: false, why: '울타리 위입니다' };
    return { ok: true };
  }

  // 마을이 알아서: 영역 40칸마다 집 1채(한 번에 하나씩 큐에)
  autoHouses() {
    if (!this.started || this.ended) return;
    const want = Math.floor(this.terr.count() / Z25.cellsPerHouse);
    const have = this.buildings.filter((b) => b.type === 'house' && !b.ruined).length + this.queue.filter((q) => q.type === 'house' && !q.b).length;
    if (have >= want || this.queue.some((q) => q.type === 'house' && !q.rebuild && (!q.b || !q.b.done))) return;
    this.pushQueue('house');
    this.stats.terr.autoHouses++;
  }

  // ---------- 수리: 건설 큐 항목 { repair: true, b }. 🪵1 = 체력 25. 재료가 다 들어오면 목수가 끝까지 고친다 ----------
  repairCost(b) { return Math.max(1, Math.ceil((b.maxHp - b.hp) / 25)); }

  queueRepair(b) {
    const d = BUILD[b.type];
    const inQ = this.queue.find((o) => o.b === b);
    if (b.ruined) {
      if (inQ) { this.ui.toast(`🔨 ${d.name} 다시 세우기는 이미 큐 ${this.queue.indexOf(inQ) + 1}번째`); return false; }
      if (this.queueRebuild(b, false)) this.ui.toast(`🔨 ${d.name} 다시 세우기를 큐에 넣음 (🪵${b.rb.needWood})`);
      return true;
    }
    if (!b.done) { this.ui.toast(`${d.icon} ${d.name}(은) 아직 짓는 중입니다`); return false; }
    if (inQ) { this.ui.toast(`🔧 ${d.name} 수리는 이미 큐 ${this.queue.indexOf(inQ) + 1}번째`); return false; }
    if (b.hp >= b.maxHp - 0.5) { this.ui.toast(`${d.icon} ${d.name}: 다친 데가 없습니다`); return false; }
    b.rp = { wood: 0, needWood: this.repairCost(b) };
    const q = { id: (this.qid = (this.qid || 0) + 1), type: b.type, b, repair: true };
    this.queue.push(q);
    this.stats.repairQ = (this.stats.repairQ || 0) + 1;
    this.logEvent('repairQ', { b: b.type });
    this.placeQueue();
    this.people.plan(true);
    this.ui.toast(`🔧 ${d.name} 수리를 큐에 넣음 (${this.queue.length}번째 · 🪵${b.rp.needWood})`);
    this.ui.refresh();
    return true;
  }

  repaired(b) {
    b.hp = b.maxHp;
    b.rp = null;
    const q = this.queue.find((o) => o.b === b && o.repair);
    if (q) this.queue.splice(this.queue.indexOf(q), 1);
    for (const c of this.people.list) if (c.site === b) c.site = null;
    this.stats.repaired = (this.stats.repaired || 0) + 1;
    this.logEvent('repaired', { b: b.type });
    this.addNews(`🔧 목수들이 ${BUILD[b.type].name}(을) 다 고쳤다.`, 'good');
    this.placeQueue();
    this.people.plan(true);
    this.ui.refresh();
  }

  queueNeed(q) {
    if (q.repair) return { wood: Math.max(0, q.b.rp.needWood - q.b.rp.wood), stone: 0 };
    return super.queueNeed(q);
  }

  // 창고 → 공사장(큐 순서대로). Town21 것에 수리를 더했다
  supplySites() {
    const keep = { wood: 0, stone: 0 };
    for (const q of this.queue) {
      if (q.type === 'fence') { keep.wood += this.queueNeed(q).wood; continue; }
      const b = q.b;
      const R = q.rebuild ? b.rb : q.repair ? b.rp : null;
      if (R) {
        const n = Math.min(R.needWood - R.wood, this.stock.wood - keep.wood);
        if (n > 0) { R.wood += n; this.stock.wood -= n; }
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

  cancel(id) {
    const q = this.queue.find((o) => o.id === id);
    if (q?.repair) {
      this.stock.wood += q.b.rp?.wood || 0;
      q.b.rp = null;
      this.queue.splice(this.queue.indexOf(q), 1);
      this.stats.cancels++;
      this.people.plan(true);
      this.ui.refresh();
      return;
    }
    super.cancel(id);
  }

  // 고치는 중에 무너지면: 수리 항목을 거두고(나무는 돌려받음) 다시 세우기로
  damage(b, dmg) {
    if (b.done && !b.ruined && b.hp - dmg <= 0 && b.type !== 'manor') {
      const q = this.queue.find((o) => o.b === b && o.repair);
      if (q) { this.stock.wood += b.rp?.wood || 0; b.rp = null; this.queue.splice(this.queue.indexOf(q), 1); }
    }
    super.damage(b, dmg);
  }

  // 알림 없이 큐에 넣기(마을이 알아서)
  pushQueue(type) {
    const q = { id: (this.qid = (this.qid || 0) + 1), type, auto: true };
    this.queue.push(q);
    this.stats.queued[type] = (this.stats.queued[type] || 0) + 1;
    this.stats.placedAuto++;
    this.placeQueue();
    this.people.plan();
    this.ui.refresh();
    return q;
  }

  // ---------- 영역 편집 모드 ----------
  enterEdit() {
    if (!this.started || this.ended || this.editing) return;
    this.endPlace();
    this.menu?.close();
    this.editing = { brush: this.editBrush || 2, painted: 0, erased: 0 };
    this.terr.edit = this.terr.cells.slice();
    this.paused = true;
    this.terr.showEdit(true);
    this.ui.editGuide();
    this.logEvent('editOpen', {});
  }

  editStroke(scrX, scrY, add) {
    const E = this.editing;
    const q = this.groundAt(scrX, scrY);
    if (!q) return;
    this.terr.moveBrush(q, E.brush - 1);
    if (add == null) { E.last = null; return; }
    const before = this.terr.count(this.terr.edit);
    // 빠르게 끌어도 끊기지 않게 지난 점부터 한 칸 간격으로 칠한다
    const from = E.last || q;
    const steps = Math.max(1, Math.ceil(dist(from, q) / (this.terrain.cell * 0.6)));
    let ch = 0;
    for (let s = 1; s <= steps; s++) ch += this.terr.stroke({ x: from.x + ((q.x - from.x) * s) / steps, z: from.z + ((q.z - from.z) * s) / steps }, E.brush - 1, add);
    E.last = q;
    if (ch) {
      if (add) E.painted += ch; else E.erased += ch;
      this.ui.editGuide();
    } else if (add && before >= this.terr.quota() && !E.fullNote) { E.fullNote = true; this.ui.toast(`🗺 영역 ${this.terr.quota()}칸을 다 칠했다 · 다른 곳을 지우면 더 칠할 수 있다`); }
  }

  brush(d) {
    if (!this.editing) return;
    this.editing.brush = Math.max(1, Math.min(5, this.editing.brush + d));
    this.editBrush = this.editing.brush;
    this.ui.editGuide();
  }

  exitEdit(apply) {
    const E = this.editing;
    if (!E) return;
    const tr = this.terr;
    let cut = 0;
    if (apply) {
      cut = tr.keepConnected(tr.edit, this.manor.pos);
      const changed = tr.edit.some((v, k) => v !== tr.cells[k]);
      tr.cells = tr.edit;
      tr.bump();
      if (changed) this.afterTerritory();
      const st = this.stats.terr;
      st.edits++; st.painted += E.painted; st.erased += E.erased; st.cut += cut;
      this.logEvent('edit', { painted: E.painted, erased: E.erased, cut, cells: tr.count() });
      if (cut) this.addNews(`🗺 영주관과 이어지지 않은 영역 ${cut}칸은 뺐다(떨어진 섬은 안 됨).`, 'warn');
    } else this.logEvent('editCancel', {});
    tr.edit = null;
    tr.showEdit(false);
    this.editing = null;
    this.paint = null;
    this.paused = !!this.userPause || !!this.ui.modal;
    this.ui.editGuide();
    this.ui.refresh();
  }

  // 영역이 바뀐 뒤: 밖이 된 건물은 철거(집은 그냥 철거, 나머지는 영역 안에 다시 짓기 큐) · 울타리는 fenceFollow가 다시 친다
  afterTerritory() {
    const tr = this.terr;
    const out = this.buildings.filter((b) => b.type !== 'manor' && !tr.covers(b.pos, Math.min(1, b.r * 0.5)));
    let houses = 0;
    const moved = [];
    for (const b of out) {
      const q = this.queue.find((o) => o.b === b);
      let back = { wood: 0, stone: 0 };
      if (q) {
        if (q.rebuild) back.wood += b.rb?.wood || 0;
        else if (q.repair) back.wood += b.rp?.wood || 0;
        else if (b.site) { back.wood += b.site.wood; back.stone += b.site.stone; }
        this.queue.splice(this.queue.indexOf(q), 1);
      }
      if (b.done && !b.ruined) { const c = this.costOf(b.type); back.wood += Math.floor((c.wood || 0) * 0.5); back.stone += Math.floor((c.stone || 0) * 0.5); }
      this.stock.wood += back.wood;
      this.stock.stone += back.stone;
      for (const c of this.people.list) { if (c.site === b) c.site = null; }
      if (this.selected?.ref === b) this.select(null);
      this.removeBuilding(b);
      if (b.type === 'house') { houses++; continue; }
      moved.push(b.type);
    }
    for (const t of moved) this.pushQueue(t);
    const st = this.stats.terr;
    st.housesGone += houses;
    st.demolished += moved.length;
    if (houses) this.addNews(`🏠 영역 밖이 된 집 ${houses}채를 헐었다(마을이 영역 안에 다시 짓는다).`, 'warn');
    if (moved.length) {
      this.addNews(`🔨 영역 밖이 된 ${moved.map((t) => BUILD[t].icon + BUILD[t].name).join(' · ')}(을) 헐고 영역 안에 다시 짓는다(그동안 기능 없음 · 값의 절반을 돌려받음).`, 'warn');
      this.ui.alert(`🔨 ${moved.map((t) => BUILD[t].icon).join('')} 영역 밖 → 철거 후 다시 짓기`);
    }
    for (const c of this.people.list) if (c.home && !this.buildings.includes(c.home)) c.home = null;
    this.fenceT = 0;
    this.autoHouses();
    this.placeQueue();
    this.people.plan(true);
  }

  // ---------- 매 프레임 ----------
  update(dt) {
    this.efxT = (this.efxT || 0) - dt;
    if (this.efxT <= 0) {
      this.efxT = 1;
      this.p.arriveEvery = this.baseArrive / (this.get('inn') ? 2 : 1);
      this.p.gatherMult = this.baseGather * (this.get('sawmill') ? 1.3 : 1);
      this.autoHouses();
    }
    super.update(dt);
    if (this.ended) return;
    this.separate(dt);
  }

  dawn() {
    const ch = this.get('church');
    if (ch && this.manor) this.manor.hp = Math.min(this.manor.maxHp, this.manor.hp + this.manor.maxHp * 0.25);
    super.dawn();
    if (ch && !this.ended) this.addNews('⛪ 새벽 기도: 영주관 체력 +25%.', 'good');
  }

  // 부피: 겹친 몸을 서로 밀어낸다(막힌 땅으로는 안 밂). 1초에 거의 못 움직였으면 1.5초 기다린다
  separate(dt) {
    const ents = [];
    for (const c of this.people.list) if (c.model.visible) { c.body ||= c.job === 'soldier' ? BODY.soldier : BODY.cit; ents.push(c); }
    for (const w of this.wild.wolves) { w.body ||= w.elite ? BODY.elite : BODY.foe; ents.push(w); }
    const H = new Map();
    const key = (x, z) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`; // 4m 칸(보스 몸 3m + 병사가 닿는 거리까지)
    ents.forEach((e, i) => { e._si = i; const k = key(e.pos.x, e.pos.z); let a = H.get(k); if (!a) H.set(k, (a = [])); a.push(e); });
    const T = this.terrain;
    for (const e of ents) {
      const cx = Math.floor(e.pos.x / 4), cz = Math.floor(e.pos.z / 4);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const a = H.get(`${cx + dx},${cz + dz}`);
        if (!a) continue;
        for (const o of a) {
          if (o._si <= e._si) continue;
          let ddx = o.pos.x - e.pos.x, ddz = o.pos.z - e.pos.z;
          let d = Math.hypot(ddx, ddz);
          const min = e.body + o.body;
          if (d >= min) continue;
          if (d < 1e-4) { const a2 = Math.random() * Math.PI * 2; ddx = Math.cos(a2); ddz = Math.sin(a2); d = 1; }
          // 무게: 몸 크기의 제곱(보스는 ×30) → 작은 병사가 보스를 거의 못 민다
          const me = e.body * e.body * (e.boss ? 30 : 1), mo = o.body * o.body * (o.boss ? 30 : 1);
          const over = min - d;
          const ux = ddx / d, uz = ddz / d;
          const mv = (q, s) => { const nx = q.pos.x + ux * s, nz = q.pos.z + uz * s; if (!T.blocked(nx, nz)) { q.pos.x = nx; q.pos.z = nz; } };
          mv(e, -over * (mo / (me + mo)));
          mv(o, over * (me / (me + mo)));
        }
      }
    }
    // 막힘 판정(1초마다)
    this.stuckT = (this.stuckT || 0) - dt;
    if (this.stuckT > 0) return;
    this.stuckT = 1;
    for (const e of ents) {
      const L = e.lastP;
      e.lastP = { x: e.pos.x, z: e.pos.z };
      if (!L || e.target || e.act > 0 || !(e.moving > 0) || e.waitT > 0) continue;
      if (Math.hypot(L.x - e.pos.x, L.z - e.pos.z) < 0.35) e.waitT = 1.5;
    }
  }

  // 되돌림 틱: 버틴 시간 ✨ · 밤 직전 경고 (가장자리 무리·소굴은 Wild25)
  riseTick(dt) {
    const R = this.rise;
    if (!this.started || this.ended) return;
    const every = this.p.eteronEvery ?? 0;
    if (every) {
      R.survT += dt;
      while (R.survT >= every) { R.survT -= every; R.gain.time++; R.add(1); }
    }
    const toDark = LIGHT - this.tod;
    if (toDark > 0 && toDark <= 20 && R.warnDay !== this.day) {
      R.warnDay = this.day;
      const n = this.wild.packSize(true);
      this.ui.alert(`🌙 ${Math.round(20 / (this.tempo || 1))}초 뒤 밤: 길목에서 ${this.stage.foe.icon} 약 ${n} + ${this.stage.elite.icon} 엘리트가 몰려온다`);
    }
  }

  // ---------- 끝 · 다음 지역 ----------
  // 보스를 쓰러뜨리면 지역 클리어(마지막 날을 넘겨도 보스가 살아 있으면 계속)
  bossDown() {
    this.bossKilled = true;
    this.finish('victory');
  }

  finish(result) {
    if (this.ended) return;
    if (result === 'victory' && this.stage.boss && !this.bossKilled) {
      if (this.bossNagDay !== this.day) {
        this.bossNagDay = this.day;
        const B = this.stage.boss;
        this.addNews(`${B.icon} ${B.name}(이) 아직 살아 있다: 쓰러뜨려야 클리어. 적은 계속 늘어난다.`, 'bad');
        this.ui.alert(`${B.icon} ${B.name}(을) 쓰러뜨려야 클리어`);
      }
      return;
    }
    const S = riseSession();
    if (result === 'victory' && this.rise && S && this.stageI < STAGES.length - 1) {
      this.ended = true;
      this.result = 'stageClear';
      const bonus = ETER25.clear * (this.stageI + 1);
      this.rise.add(bonus);
      S.clears ||= [];
      S.clears.push({ stage: this.stageI, attempt: this.rise.attempt, time: Math.round(this.t / (this.tempo || 1)), day: this.day });
      this.logEvent('stageClear', { stage: this.stageI, bonus });
      this.openStageClear(bonus);
      return;
    }
    super.finish(result);
  }

  openStageClear(bonus) {
    const R = this.rise;
    const S = riseSession();
    const st = this.stage;
    const nx = STAGES[this.stageI + 1];
    const W = this.wild.stat;
    const head = () => `
      <h2>🏁 ${st.icon} ${st.name} 클리어 · ${st.boss.icon} ${st.boss.name}(을) 쓰러뜨렸다</h2>
      <div class="camp-res">
        <div><span>도전</span><b>${R.attempt}번째</b></div>
        <div><span>무너뜨린 소굴</span><b>${st.lair.icon}${W.lairsDown}</b></div>
        <div><span>쓰러뜨린 적</span><b>${this.stats.wolvesKilled}</b></div>
        <div><span>클리어 보상</span><b>✨${bonus}</b></div>
      </div>
      <div class="stage25-next"><b>다음 지역: ${nx.icon} ${nx.name}</b> · ${nx.days}일째 해 질 녘 ${nx.boss.icon} ${nx.boss.name} · ${nx.trait.text} · 적 ${nx.foe.icon}${nx.foe.name} / ${nx.elite.icon}${nx.elite.name} · 소굴 ${nx.lair.icon}${nx.lair.name} · 세기 ×${nx.k} · 길목 ${nx.gates}곳</div>`;
    const body = () => head() + R.campHtml(null).replace(/<h2>[\s\S]*?<\/h2>/, '').replace(/<div class="camp-bar">[\s\S]*?<\/div>/, `<div class="camp-bar"><b>✨ ${S.eteron}</b> 에테론 <span class="muted small">· 강화는 다음 지역에도 남는다 · 다음 지역은 새 땅에서 영주관 자리를 다시 고른다</span></div>`).replace(/<div class="actions">[\s\S]*<\/div>\s*$/, `<div class="actions"><button class="btn" data-a="survey">여기서 끝내고 설문</button><button class="btn primary" data-a="next">${nx.icon} ${nx.name}(으)로 →</button></div>`);
    const m = this.ui.openModal(body());
    m.classList.add('camp22');
    m.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      if (b.dataset.a === 'buy' && R.buy(b.dataset.id)) m.querySelector('.modal').innerHTML = body();
      if (b.dataset.a === 'next') {
        S.stage = this.stageI + 1;
        S.seed = Math.floor(Math.random() * 1e9) + 1;
        S.start = null;
        S.fogKnown = null;
        R.restart();
      }
      if (b.dataset.a === 'survey') { this.ui.closeModal(); this.result = 'victory'; this.ui.openSummary('victory'); }
    });
  }

  // ---------- 소굴 이름표 ----------
  lairLabels() {
    const R = this.rise;
    if (!this.started || !this.ui) return;
    const box = this.ui.$('bubbles');
    const flat = this.mapArt?.k ?? 0;
    const seen = new Set();
    for (const d of this.wild.dens) {
      seen.add(d);
      let L = R.labels.get(d);
      if (!L) {
        const el = document.createElement('div');
        el.className = 'den22 den24';
        box.appendChild(el);
        L = { el, key: '' };
        R.labels.set(d, L);
      }
      const I = this.army.lairInfo(d);
      const key = `${I.n}|${I.e}|${I.need}|${Math.ceil(d.hp)}|${Math.ceil(d.sendT / 5)}`;
      if (L.key !== key) {
        L.key = key;
        L.el.innerHTML = `<i>${d.icon}</i><b>${d.name}</b><span>${this.stage.foe.icon}×${I.n}${I.e ? `+‼${I.e}` : ''} · 필요 약 ${I.need}</span><em style="width:${Math.round((d.hp / d.maxHp) * 100)}%"></em><small>다음 무리 ${Math.ceil(d.sendT)}초</small>`;
      }
      R.v.set(d.pos.x, (this.hAt(d.pos.x, d.pos.z) + 3) * (1 - flat), d.pos.z);
      const p = this.world.project(R.v);
      L.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      L.el.style.display = p.visible ? '' : 'none';
    }
    for (const [d, L] of R.labels) if (!seen.has(d)) { L.el.remove(); R.labels.delete(d); }
  }

  updateVisuals(dt) {
    Town21.prototype.updateVisuals.call(this, dt);
    const L = this.look;
    if (L) {
      const W = this.world;
      W.scene.fog.near = W.distance * L.fog[0];
      W.scene.fog.far = W.distance * L.fog[1];
      this.motes?.update(dt, W.target, this.dayF ?? 1);
    }
    if (!this.started) return;
    const A = this.army;
    A.updateLabels(this.ui.$('bubbles'));
    const hidden = this.mapArt?.hidden;
    for (const f of A.flags) f.model.visible = !hidden;
    for (const d of this.wild.dens) if (d.hitT > 0) d.model.position.x = d.pos.x + (Math.random() - 0.5) * 0.2; else d.model.position.x = d.pos.x;
    // 길목 표시
    if (!this.gateMarks && this.terrain.gates) {
      this.gateMarks = this.terrain.gates.map((q) => {
        const half = this.world.half;
        const k = (half - 3) / Math.max(Math.abs(q.x), Math.abs(q.z), 1);
        const m = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.4, 4), new THREE.MeshBasicMaterial({ color: 0xff6a4a, transparent: true, opacity: 0.75 }));
        m.rotation.x = Math.PI;
        const x = q.x * k, z = q.z * k;
        m.position.set(x, this.hAt(x, z) + 3.5, z);
        this.scene.add(m);
        return m;
      });
    }
    if (this.gateMarks) for (const m of this.gateMarks) m.rotation.y += dt * 1.5;
  }

  // ---------- 입력 ----------
  // 오른쪽 클릭: 땅 = 🚩 깃발 꽂기/옮기기 · 깃발 = 뽑기 / 오른쪽 끌기: 땅 = 원형 메뉴 · 🛡 영주관 깃발 = 병력 다이얼
  // 왼쪽 클릭 = 보기 · 왼쪽 끌기(깃발) = 옮기기. 편집 모드: 왼쪽 끌기 칠하기 · 오른쪽 끌기 지우기
  bindInput() {
    const cv = this.world.canvas;
    this.menu = new PieMenu(this.ui.root);
    this.dial = new Dial(this.ui.root);
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (this.ended || this.ui.modal) return;
      const m = this.world.mouseGround;
      if (this.choosing) { if (e.button === 0) this.chooseStart({ x: m.x, z: m.z }); return; }
      if (this.editing) {
        if (e.button !== 0 && e.button !== 2) return;
        this.paint = { add: e.button === 0, btn: e.button };
        this.editStroke(e.clientX, e.clientY, this.paint.add);
        return;
      }
      if (this.placing) {
        if (e.button === 0) this.placeAt({ x: m.x, z: m.z }, e.shiftKey);
        else if (e.button === 2) this.endPlace();
        return;
      }
      if (e.button !== 0 && e.button !== 2) return;
      this.press = { btn: e.button, x: e.clientX, y: e.clientY, flag: this.flagAt(e.clientX, e.clientY), ground: this.groundAt(e.clientX, e.clientY), dragging: false };
      // 영주관 깃발 오른쪽 누르기 = 그 자리(마우스)를 가운데로 다이얼이 바로 열린다
      const P = this.press;
      if (e.button === 2 && P.flag?.manor && this.army.opened && this.get('barracks')) {
        const A = this.army;
        P.dragging = true;
        P.kind = 'dial';
        P.n = A.target;
        P.moved = false;
        this.dial.show(e.clientX, e.clientY, { max: A.maxTotal(), min: 0, start: A.target, label: (n) => `🛡 전체 병력 · 일꾼 ${Math.max(0, A.citizens() - n)}` });
      }
    });
    this.onMove = (e) => {
      if (this.editing) { this.editStroke(e.clientX, e.clientY, this.paint ? this.paint.add : null); return; }
      const P = this.press;
      if (!P) return;
      if (!P.dragging && Math.hypot(e.clientX - P.x, e.clientY - P.y) > Z25.dragPx) this.beginDrag(P);
      if (!P.dragging) return;
      if (P.kind === 'dial') {
        if (P.moved === false && Math.hypot(e.clientX - P.x, e.clientY - P.y) <= Z25.dragPx) return;
        P.moved = true;
        P.n = this.dial.move(e.clientX, e.clientY);
        this.army.stat.dialMoves++;
      }
      if (P.kind === 'move') { const q = this.groundAt(e.clientX, e.clientY); if (q) { this.army.placeFlag(P.flag, this.clampMap(q)); P.to = q; } }
    };
    this.onUp = (e) => {
      if (this.editing) { if (this.paint && e.button === this.paint.btn) { this.paint = null; this.editing.last = null; } return; }
      const P = this.press;
      if (!P || e.button !== P.btn) return;
      this.press = null;
      this.drag = null;
      if (!P.dragging) {
        if (P.btn === 2) this.rightClick(P);
        else if (P.flag) this.select({ kind: 'flag', ref: P.flag });
        else if (P.ground) this.pick(P.ground, { x: e.clientX, y: e.clientY });
        return;
      }
      if (P.kind === 'pie') {
        // 끌어서 놓은 조각을 고른다(구멍에서 놓으면 메뉴는 열린 채로)
        const i = this.menu.open ? this.menu.hit(e.clientX, e.clientY) : -1;
        if (i >= 0) { const pick = this.menu.onPick; this.menu.close(); pick?.(i); }
        return;
      }
      if (P.kind === 'dial') {
        this.dial.close();
        // 끌지 않고 떼면 그대로(지금 수 유지) · 깃발 창만 연다
        if (P.moved === false) { this.select({ kind: 'flag', ref: P.flag }); return; }
        this.army.setTotal(P.n);
        this.ui.refresh();
      }
      if (P.kind === 'move' && P.to) { this.army.plant(this.clampMap(P.to)); this.ui.refresh(); }
    };
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    this.onKey = (e) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (this.ui.modal) return;
      if (this.menu.open) return;
      if (this.editing) {
        if (k === '[') this.brush(-1);
        if (k === ']') this.brush(1);
        if (k === 'enter' || k === 'e') this.exitEdit(true);
        if (k === 'escape') this.exitEdit(false);
        return;
      }
      const i = ['1', '2', '3', '4', '5', '6'].indexOf(k);
      if (i >= 0 && this.started && !this.ended) this.beginPlace(MENU25[i]);
      if (k === 'e' && this.started) this.enterEdit();
      if (k === 'enter' && this.placing) { this.enqueue(this.placing); this.endPlace(); }
      if (k === 'm' && this.started) this.toggleMap();
      if (k === 'f') this.cycleSpeed();
      if (k === ' ') { e.preventDefault(); this.togglePause(); }
      if (k === 'escape') {
        if (this.press?.dragging) this.cancelDrag();
        else if (this.placing) this.endPlace();
        else if (this.mMap) this.toggleMap();
        else this.select(null);
      }
      if (k === 'p') this.togglePixel();
    };
    window.addEventListener('keydown', this.onKey);
  }

  togglePause() {
    if (this.editing) return;
    super.togglePause();
  }

  rightClick(P) {
    if (!this.started || this.ended) return;
    const A = this.army;
    // 건물·잔해 위 오른쪽 클릭 = 수리(잔해는 다시 세우기)를 건설 큐에
    const hit = !P.flag && P.ground && this.buildings.find((b) => Math.hypot(b.pos.x - P.ground.x, b.pos.z - P.ground.z) < b.r + 0.4);
    if (hit) { this.queueRepair(hit); return; }
    if (P.flag?.manor) { this.ui.toast('🛡 영주관 깃발: 오른쪽으로 끌어 전체 병력 수를 정합니다'); this.select({ kind: 'flag', ref: P.flag }); return; }
    if (!A.opened) { this.ui.toast('🛡 병영을 먼저 지으세요 (오른쪽 끌기 → 🔨 짓기)'); return; }
    if (P.flag) { A.pull(); this.ui.refresh(); return; }
    if (P.ground) { A.plant(this.clampMap(P.ground)); this.ui.refresh(); }
  }

  beginDrag(P) {
    const A = this.army;
    P.dragging = true;
    const f = P.flag;
    if (P.btn === 0) {
      if (!f || f.manor) { P.kind = 'none'; return; }
      P.kind = 'move';
      P.from = { ...f.pos };
      this.drag = { flag: f };
      return;
    }
    if (f?.manor) {
      if (!A.opened) { P.kind = 'none'; return; }
      if (!this.get('barracks')) { P.kind = 'none'; this.ui.toast('🛡 병영이 없다(무너짐 · 다시 짓는 중): 병력 수를 바꿀 수 없다'); return; }
      const scr = this.flagScreen(f);
      P.kind = 'dial';
      P.n = A.target;
      this.dial.show(scr.x, scr.y, { max: A.maxTotal(), min: 0, label: (n) => `🛡 전체 병력 · 일꾼 ${Math.max(0, A.citizens() - n)}` });
      P.n = this.dial.move(P.x, P.y);
      return;
    }
    P.kind = 'pie';
    this.groundMenu(P.ground, P.x, P.y);
  }

  cancelDrag() {
    const P = this.press;
    this.press = null;
    this.drag = null;
    this.dial.close();
    this.menu.close();
    if (P?.kind === 'move' && P.from) this.army.placeFlag(P.flag, P.from);
  }

  groundMenu(ground, x, y) {
    if (!this.started || this.ended) return;
    const A = this.army;
    const items = [
      { icon: '🗺', label: '영역 편집', sub: `${this.terr.count()}/${this.terr.quota()}칸`, act: 'edit' },
      { icon: '🚩', label: A.field ? '깃발 옮기기' : '여기 깃발', sub: A.opened ? `병사 ${A.total()}` : '🛡 병영 먼저', warn: !A.opened, act: 'flag' },
      { icon: '🔨', label: '짓기', sub: '건물 고르기', act: 'build' },
    ];
    this.menu.show(x, y, items, (i) => {
      const it = items[i];
      this.logEvent('menu', { act: it.act });
      if (it.act === 'edit') this.enterEdit();
      if (it.act === 'flag') { if (!A.opened) this.ui.toast('🛡 병영을 먼저 지으세요'); else if (ground) { A.plant(this.clampMap(ground)); this.ui.refresh(); } }
      if (it.act === 'build') this.buildMenu(ground, x, y);
    }, null, '오른쪽 끌기 메뉴');
  }

  buildMenu(ground, x, y) {
    if (!this.started || this.ended) return;
    const items = MENU25.map((t) => {
      const d = BUILD[t];
      const no = this.canQueue(t);
      const locked = d.lock && !level(d.lock);
      const c = this.costOf(t);
      const cost = Object.entries(c).filter(([, v]) => v).map(([k, v]) => `${RES[k].icon}${v}`).join(' ');
      return { icon: locked ? '🔒' : d.icon, label: d.name, sub: locked ? '강화로 열기' : t === 'tower' ? `${no ? '가득' : cost} · ${this.towerCount()}/${this.towerMax()}` : no ? '있음' : cost, warn: !!no };
    });
    this.stats.buildMenus = (this.stats.buildMenus || 0) + 1;
    setTimeout(() => this.menu.show(x, y, items, (i) => {
      const t = MENU25[i];
      this.logEvent('menuBuild', { b: t });
      this.beginPlace(t);
    }, null, '🔨 짓기'), 0);
  }

  dispose() {
    this.motes?.dispose();
    for (const m of this.decor || []) this.scene.remove(m);
    this.terr?.dispose();
    for (const m of this.gateMarks || []) this.scene.remove(m);
    super.dispose();
  }
}

export { DAY };
