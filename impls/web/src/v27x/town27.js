import * as THREE from 'three';
import { Town26 } from '../v26x/town26.js';
import { BUILD, RES, DAY } from '../v21/content21.js';
import { useTree, riseSession, level } from '../v21/rise22.js';
import { STAGES27, TREE27, tree27, Z27, MENU27, BIO27, installContent27 } from './content27.js';
import { Wild27 } from './wild27.js';
import { UI27 } from './ui27.js';
import { Biome27 } from './biome27.js';
import { S as SND } from '../v26x/sound26.js';

const TOWER_RANGE = 16; // Wild25 망루 사거리

// P27(108번): 하루 체크포인트.
// 새벽마다 마을 상태를 기억하고, 밤에 무너지면 결과 화면 → 베이스캠프(강화) → 버틴 마지막 새벽의 마을에서 이어 한다.
// 낮은 길고(길목 무리 없음) 밤에 그날 몫이 온다. 영주관·망루를 고르면 땅 위에 사거리 원이 보인다.
export class Town27 extends Town26 {
  constructor(root, protoId, proto, params, variant) {
    installContent27();
    super(root, protoId, proto, params, variant);
    installContent27();
    this.p.daysToWin = this.stage.days;
    this.bio.draw();
    this.refreshTree();
    if (this.rise && riseSession()) this.patchCamp();
    this.ui.refresh();
  }

  // 판 기록(세션에 남는 것과 이번 판 통계)
  P27() {
    const S = riseSession();
    S.p27 ||= { save: null, maxDay: {}, fresh: [], falls: [], resumes: 0, freshStarts: 0 };
    return S.p27;
  }

  get stage() { return STAGES27[this.stageI]; }
  makeWild() { return new Wild27(this); }
  makeUI() { return new UI27(this); }

  reached() { return this.P27().maxDay[this.stageI] || 1; }
  refreshTree() { useTree(tree27(this.stageI, this.reached())); }

  // ---------- 2차: 영역 · 집 · 망루 ----------
  get bio() {
    if (!this._bio) { this._bio = new Biome27(this); this._bio.seedNatural(); }
    return this._bio;
  }
  autoHouses() { /* 집은 플레이어가 짓는다 */ }
  terrQuota() { return Z27.cellsBase + Z27.cellsStep * level('terrWide') + (this.extraCells || 0); }
  // 3차: 나무·돌로 영역 늘리기(낮에 쓸 곳). 살 때마다 조금씩 비싸진다
  landCost() {
    const k = Z27.landGrow ** (this.landBuys || 0);
    return { wood: Math.ceil(Z27.landCost.wood * k), stone: Math.ceil(Z27.landCost.stone * k) };
  }
  buyLand() {
    if (!this.started || this.ended) return false;
    const c = this.landCost();
    if (this.stock.wood < c.wood || this.stock.stone < c.stone) { this.ui.toast?.(`🗺 영역 +${Z27.landStep}칸: 🪵${c.wood} 🪨${c.stone}이 필요하다`); return false; }
    this.stock.wood -= c.wood;
    this.stock.stone -= c.stone;
    this.landBuys = (this.landBuys || 0) + 1;
    this.extraCells = (this.extraCells || 0) + Z27.landStep;
    this.stats.p27.landBuys = this.landBuys;
    this.logEvent('buyLand', { n: this.landBuys, cost: c, quota: this.terrQuota() });
    this.addNews(`🗺 영역을 ${Z27.landStep}칸 늘릴 수 있게 됐다(최대 ${this.terrQuota()}칸). E로 칠하자.`, 'good');
    this.p.manorRange = this.manorReach();
    this.ui.refresh();
    return true;
  }
  // 영주관 사거리 = 기본 영역(110칸)을 원으로 폈을 때 반지름 + 여유 + 쇠뇌 강화. 4차: 넓힌 영역까지 따라가지는 않는다(사용자: 기본 영역만 닿으면 된다)
  manorReach() {
    const cell = this.terrain.cell;
    return Math.round((Math.sqrt((Z27.cellsBase * cell * cell) / Math.PI) + Z27.manorPad + 2 * level('manorAtk')) * 10) / 10;
  }

  // ---------- 4차: 울타리 그리기(Tiny Glade처럼 땅 위에 끌어서 긋는다) ----------
  // 영역 둘레에 저절로 치던 울타리를 끄고, 플레이어가 그은 선만 울타리가 된다(처음 울타리는 그대로 받는다).
  // 그은 선은 다듬어(Chaikin) 2m 칸으로 나누고, 끝이 옛 울타리 끝 가까이면 붙인다. 칸마다 🪵1(목수가 세울 때 냄).
  // 적: 목표까지 곧은 길이 선 울타리 칸을 지나면 그 칸부터 부순다(끊긴 곳으로는 들어온다).
  planFence() {
    if (!this.fenceManual) return super.planFence();
    const F = this.fence;
    F.circles ||= this.territory();
    for (const q of F.segs) if (!q.model) this.fenceGhost(q);
  }
  fenceStale() { return this.fenceManual ? 0 : super.fenceStale(); }

  // 5차: 절차적 울타리 모양(Tiny Glade 쪽). 칸마다 같은 틀을 돌려 놓던 것을 버리고, 칸의 두 끝 땅 높이를 따라
  // 기둥 · 말뚝 · 가로대를 그 자리에서 만든다. 기둥 높이·기울기는 자리마다 정해진 값(해시)이라, 이웃 칸과 겹치는 끝 기둥은
  // 똑같이 만들어져 하나로 보이고(이음매가 맞물림) 같은 울타리를 다시 그려도 모양이 같다.
  fenceGhost(q) {
    if (!this.fenceManual) return super.fenceGhost(q);
    const M = (this._stakeM ||= new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.9 }));
    const hash = (x, z, k = 0) => { const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return v - Math.floor(v); };
    const [a, b] = this.segEnds(q);
    const ha = this.hAt(a.x, a.z);
    const hb = this.hAt(b.x, b.z);
    const grp = new THREE.Group();
    grp.position.set(a.x, ha, a.z);
    const R = Z27.fenceLook;
    const stick = (p, main) => {
      const r = hash(Math.round(p.x * 20) / 20, Math.round(p.z * 20) / 20, main ? 1 : 2);
      const H = main ? R.postH + r * R.postVar : R.picketH + r * R.picketVar;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(main ? 0.1 : 0.06, main ? 0.14 : 0.08, H, main ? 6 : 5), M);
      const h0 = this.hAt(p.x, p.z) - ha;
      m.position.set(p.x - a.x, h0 + H / 2 - 0.05, p.z - a.z);
      m.rotation.set((hash(p.z, p.x, 3) - 0.5) * R.lean, r * Math.PI, (r - 0.5) * R.lean);
      m.castShadow = true;
      grp.add(m);
    };
    stick(a, true);
    stick(b, true);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const np = Math.max(1, Math.round(len / R.picketGap)) - 1;
    for (let i = 1; i <= np; i++) { const t = i / (np + 1); stick({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, false); }
    // 가로대: 두 기둥 사이를 땅 기울기대로 잇는다(조금 처지게 두 토막)
    for (const y of R.rails) {
      const A = new THREE.Vector3(0, y, 0);
      const B = new THREE.Vector3(b.x - a.x, hb - ha + y, b.z - a.z);
      const mid = A.clone().lerp(B, 0.5);
      mid.y -= R.sag * len;
      for (const [P, Q] of [[A, mid], [mid, B]]) {
        const d = Q.clone().sub(P);
        const L = d.length();
        const rail = new THREE.Mesh(new THREE.BoxGeometry(L + 0.06, 0.09, 0.07), M);
        rail.position.copy(P.clone().add(Q).multiplyScalar(0.5));
        rail.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
        rail.castShadow = true;
        grp.add(rail);
      }
    }
    this.scene.add(grp);
    q.model = grp;
    q.proc = true;
    this.fenceLook(q);
  }
  fenceLook(q) {
    super.fenceLook(q);
    if (q.proc && q.model) q.model.scale.y = 1; // 짓기 전 칸은 반투명만(키를 줄이면 비탈에서 끝이 어긋난다)
  }
  fenceNewCount() { return this.fenceManual ? this.fence.segs.filter((q) => !q.built && !q.paid).length : super.fenceNewCount(); }
  segEnds(q) {
    const dx = (Math.cos(q.ang) * (q.len || 2)) / 2;
    const dz = (Math.sin(q.ang) * (q.len || 2)) / 2;
    return [{ x: q.pos.x - dx, z: q.pos.z - dz }, { x: q.pos.x + dx, z: q.pos.z + dz }];
  }
  // a → b 곧은 길이 지나는 선 울타리 칸 중 a에 가장 가까운 것
  crossSeg(a, b) {
    let best = null;
    let bt = Infinity;
    const rx = b.x - a.x;
    const rz = b.z - a.z;
    for (const q of this.fence.segs) {
      if (!q.built || q.hp <= 0) continue;
      const [p, e] = this.segEnds(q);
      const sx = e.x - p.x;
      const sz = e.z - p.z;
      const den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-6) continue;
      const t = ((p.x - a.x) * sz - (p.z - a.z) * sx) / den;
      const u = ((p.x - a.x) * rz - (p.z - a.z) * rx) / den;
      if (t < 0 || t > 1 || u < -0.05 || u > 1.05) continue;
      if (t < bt) { bt = t; best = q; }
    }
    return best;
  }
  // wild21 울타리 막기는 insideFence(늑대, 0.4) → insideFence(목표) → segAt(늑대) 차례로 부른다. 그린 울타리에서는 '곧은 길이 막혔나'로 바꾼다
  insideFence(pos, margin = 0) {
    if (!this.fenceManual) return super.insideFence(pos, margin);
    if (margin === 0.4) { this._fw = pos; this._fx = null; return false; }
    if (!this._fw) return false;
    this._fx = this.crossSeg(this._fw, pos);
    this._fw = null;
    return !!this._fx;
  }
  segAt(pos, max = Infinity) {
    if (this.fenceManual && max === Infinity && this._fx) { const q = this._fx; this._fx = null; return q; }
    return super.segAt(pos, max);
  }
  fenceQ() {
    let fq = this.queue.find((o) => o.type === 'fence');
    if (!fq) { fq = { id: (this.qid = (this.qid || 0) + 1), type: 'fence', fenceSet: true }; this.queue.push(fq); }
    fq.fenceSet = true;
    return fq;
  }
  nearLand(pos) {
    const c = this.terrain.cell;
    const R = Z27.fenceReach;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) if (dx * dx + dz * dz <= R * R + 0.5 && this.terr.has({ x: pos.x + dx * c, z: pos.z + dz * c })) return true;
    return false;
  }
  enterFence() {
    if (!this.started || this.ended || this.editing) return;
    this.endPlace();
    this.menu?.close();
    this.editing = { fence: true, made: 0, gone: 0 };
    this.paused = true;
    this.terr.edit = null;
    this.terr.showEdit(true);
    if (this.terr.brush) this.terr.brush.visible = false;
    this.ui.editGuide();
    this.logEvent('fenceOpen', {});
  }
  fenceStroke(scrX, scrY, add) {
    const E = this.editing;
    const q = this.groundAt(scrX, scrY);
    if (!q) return;
    if (add === null) return;
    if (add === false) { this.fenceErase(q); return; }
    E.pts ||= [];
    const L = E.pts[E.pts.length - 1];
    if (!L || Math.hypot(q.x - L.x, q.z - L.z) > 0.35) { E.pts.push({ x: q.x, z: q.z }); this.fencePreview(); }
  }
  // 그은 선 → 다듬기 → 2m 칸
  fencePlan(pts) {
    if (pts.length < 2) return [];
    let P = pts;
    for (let it = 0; it < 2; it++) {
      const o = [P[0]];
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i];
        const b = P[i + 1];
        o.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
      }
      o.push(P[P.length - 1]);
      P = o;
    }
    // 끝 붙이기: 옛 울타리 끝 · 이 선의 처음(닫힌 고리)
    const ends = this.fence.segs.flatMap((s) => this.segEnds(s));
    const snap = (p, extra = []) => {
      let best = null;
      let bd = Z27.fenceSnap;
      for (const e of [...ends, ...extra]) { const d = Math.hypot(e.x - p.x, e.z - p.z); if (d < bd) { bd = d; best = e; } }
      if (best) return { x: best.x, z: best.z };
      // 끝이 없으면 옛 칸 몸통의 가장 가까운 점에 붙인다(T자로 이어짐)
      bd = Z27.fenceSnap;
      for (const sg of this.fence.segs) {
        const [u, v] = this.segEnds(sg);
        const vx = v.x - u.x;
        const vz = v.z - u.z;
        const t = Math.max(0, Math.min(1, ((p.x - u.x) * vx + (p.z - u.z) * vz) / (vx * vx + vz * vz || 1)));
        const c = { x: u.x + vx * t, z: u.z + vz * t };
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        if (d < bd) { bd = d; best = c; }
      }
      return best || p;
    };
    P[0] = snap(P[0]);
    P[P.length - 1] = snap(P[P.length - 1], [P[0]]);
    // 길이로 다시 나누기
    const acc = [0];
    for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
    const total = acc[acc.length - 1];
    if (total < 1) return [];
    const n = Math.max(1, Math.round(total / Z27.fenceStep));
    const at = (d) => {
      let i = 1;
      while (i < acc.length - 1 && acc[i] < d) i++;
      const k = (d - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1]);
      return { x: P[i - 1].x + (P[i].x - P[i - 1].x) * k, z: P[i - 1].z + (P[i].z - P[i - 1].z) * k };
    };
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = at((total * i) / n);
      const b = at((total * (i + 1)) / n);
      const pos = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      const seg = { pos, ang: Math.atan2(b.z - a.z, b.x - a.x), len: Math.hypot(b.x - a.x, b.z - a.z) };
      let why = null;
      if (this.terrain.blocked(pos.x, pos.z) || this.terrain.blocked(a.x, a.z) || this.terrain.blocked(b.x, b.z)) why = '산지';
      else if (!this.nearLand(pos)) why = '영역에서 멂';
      else if (this.buildings.some((o) => !o.ruined && Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < o.r + 0.4)) why = '건물';
      else if (this.fence.segs.some((o) => { if (Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) >= 1.0) return false; let d = Math.abs(o.ang - seg.ang) % Math.PI; d = Math.min(d, Math.PI - d); return d < 0.5; })) why = '이미 울타리';
      out.push({ ...seg, why });
    }
    return out;
  }
  fencePreview() {
    const E = this.editing;
    if (this.fenceLine) { this.scene.remove(this.fenceLine); this.fenceLine.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.fenceLine = null; }
    if (!E?.pts || E.pts.length < 2) return;
    const plan = this.fencePlan(E.pts);
    E.plan = plan;
    const grp = new THREE.Group();
    for (const sg of plan) {
      const [a, b] = this.segEnds(sg);
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, this.hAt(a.x, a.z) + 0.6, a.z), new THREE.Vector3(b.x, this.hAt(b.x, b.z) + 0.6, b.z)]);
      grp.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: sg.why ? 0xff5040 : 0xffe080, depthTest: false })));
      const post = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), new THREE.MeshBasicMaterial({ color: sg.why ? 0xff5040 : 0xffe080, depthTest: false }));
      post.position.set(a.x, this.hAt(a.x, a.z) + 0.6, a.z);
      grp.add(post);
    }
    grp.renderOrder = 14;
    grp.traverse((o) => { o.renderOrder = 14; });
    this.scene.add(grp);
    this.fenceLine = grp;
    this.ui.editGuide();
  }
  fenceCommit() {
    const E = this.editing;
    if (!E?.fence || !E.pts) return;
    const plan = E.plan || this.fencePlan(E.pts);
    E.pts = null;
    E.plan = null;
    this.fencePreview();
    const ok = plan.filter((sg) => !sg.why);
    const bad = plan.length - ok.length;
    for (const sg of ok) {
      const q = { pos: sg.pos, ang: sg.ang, len: sg.len, hp: 0, maxHp: this.p.fenceHp ?? 70, built: false, paid: false, work: 0, model: null, drawn: true };
      this.fence.segs.push(q);
      this.fenceGhost(q);
    }
    if (ok.length) {
      E.made += ok.length;
      this.fenceQ();
      this.stats.p27.fenceDrawn = (this.stats.p27.fenceDrawn || 0) + ok.length;
      SND.stamp?.();
    }
    if (bad) { SND.deny?.(); this.ui.toast(`🟥 ${bad}칸은 놓지 못했다(${[...new Set(plan.filter((sg) => sg.why).map((sg) => sg.why))].join(' · ')})`); }
    this.logEvent('fenceDraw', { n: ok.length, bad });
    this.ui.editGuide();
  }
  // 오른쪽 끌기: 지우기. 안 세운 칸은 바로 없애고, 선 칸은 목수가 걷는다(🪵 절반 돌려받음)
  fenceErase(q) {
    const F = this.fence;
    const E = this.editing;
    for (const s of [...F.segs]) {
      if (Math.hypot(s.pos.x - q.x, s.pos.z - q.z) > 1.3) continue;
      F.segs.splice(F.segs.indexOf(s), 1);
      if (s.built) { s.tearWork = 0; F.tear.push(s); this.fenceTearLook(s); this.fenceQ(); } else if (s.model) this.scene.remove(s.model);
      E.gone++;
      this.stats.p27.fenceErased = (this.stats.p27.fenceErased || 0) + 1;
    }
    this.ui.editGuide();
  }
  exitFence() {
    const E = this.editing;
    if (E.pts) this.fenceCommit();
    this.terr.showEdit(false);
    if (E.made || E.gone) this.addNews(`🚧 울타리를 그었다: 새 칸 ${E.made}개(🪵 칸마다 1, 목수가 세운다)${E.gone ? ` · 지운 칸 ${E.gone}개` : ''}.`, 'good');
    this.editing = null;
    this.paint = null;
    this.paused = !!this.userPause || !!this.ui.modal;
    this.placeQueue();
    this.people.plan();
    this.ui.editGuide();
    this.ui.refresh();
  }
  towerMax() { return 999; } // 망루 수 제한 없음(지을수록 조금씩 비싸짐)
  costOf(type) {
    if (type !== 'tower') return super.costOf(type);
    const c = BUILD.tower.cost;
    const k = Z27.towerGrow ** this.towerCount();
    return { wood: Math.ceil(c.wood * k), stone: Math.ceil(c.stone * k) };
  }

  update(dt) {
    this.p.manorRange = this.manorReach();
    super.update(dt);
    if (this.ended) return;
    this.bio.update(dt);
    this.autoRepair(dt);
  }

  // 쉴 때 자동 수리: 낮에 짓기 큐에 새로 지을 것이 없으면 다친 건물·울타리를 고친다(🪵 듦)
  autoRepair(dt) {
    this.repT = (this.repT || 0) - dt;
    if (this.repT > 0) return;
    this.repT = Z27.repairEvery;
    const F = this.fence;
    const fq = this.queue.find((q) => q.type === 'fence' && q.repair27);
    if (fq && F.segs.every((q) => q.built && q.hp >= q.maxHp) && !F.tear.length) this.queue.splice(this.queue.indexOf(fq), 1);
    if (this.dark) return;
    if (this.queue.some((q) => !q.repair && !q.rebuild && q.type !== 'fence')) return;
    let n = 0;
    for (const b of this.buildings) {
      if (!b.done || b.ruined || b.hp >= b.maxHp - 1 || this.queue.some((q) => q.b === b)) continue;
      b.rp = { wood: 0, needWood: this.repairCost(b) };
      this.queue.push({ id: (this.qid = (this.qid || 0) + 1), type: b.type, b, repair: true, auto: true });
      n++;
    }
    if (F.segs.some((q) => q.built && q.hp < q.maxHp) && !this.queue.some((q) => q.type === 'fence')) {
      this.queue.push({ id: (this.qid = (this.qid || 0) + 1), type: 'fence', auto: true, repair27: true });
      n++;
    }
    if (n) {
      this.stats.p27.autoRepair = (this.stats.p27.autoRepair || 0) + n;
      this.placeQueue();
      this.people.plan(true);
      this.ui.refresh();
    }
  }

  // ---------- 바이옴 칠하기(에테론) ----------
  enterBiome(kind = this.bioKind || 1) {
    if (!this.started || this.ended || this.editing) return;
    this.endPlace();
    this.menu?.close();
    this.bioKind = kind;
    this.editing = { biome: kind, brush: this.bioBrush || 2, cells: 0, owed: 0, spent: 0 };
    this.paused = true;
    this.bio.draw();
    this.ui.editGuide();
    this.logEvent('bioOpen', { kind });
  }

  setBioKind(kind) {
    if (!this.editing?.biome) return;
    this.editing.biome = this.bioKind = kind;
    this.ui.editGuide();
  }

  editStroke(scrX, scrY, add) {
    const E = this.editing;
    if (E?.fence) return this.fenceStroke(scrX, scrY, add);
    if (!E?.biome) return super.editStroke(scrX, scrY, add);
    const q = this.groundAt(scrX, scrY);
    if (!q) return;
    this.bio.showBrush(true, q, E.brush - 1);
    if (!add) { E.last = null; return; }
    if (!E.last) { E.touched = new Set(); E.notes = {}; }
    const S = riseSession();
    const from = E.last || q;
    const steps = Math.max(1, Math.ceil(Math.hypot(q.x - from.x, q.z - from.z) / (this.terrain.cell * 0.6)));
    let got = 0;
    let why = null;
    for (let s = 1; s <= steps; s++) {
      const afford = Math.floor((S.eteron - E.owed) / BIO27.costPer + 1e-6);
      const r = this.bio.paint({ x: from.x + ((q.x - from.x) * s) / steps, z: from.z + ((q.z - from.z) * s) / steps }, E.brush - 1, E.biome, E.touched, Math.max(0, afford));
      got += r.n;
      E.owed += r.n * BIO27.costPer;
      while (E.owed >= 1 && S.eteron >= 1) { S.eteron -= 1; E.owed -= 1; E.spent++; }
      why ||= r.why;
    }
    E.last = q;
    if (got) {
      E.cells += got;
      E.by = E.by || {};
      E.by[E.biome] = (E.by[E.biome] || 0) + got;
      this.bio.stat.painted += got;
      this.bio.draw();
      SND.brush?.();
      this.ui.editGuide();
      this.ui.refresh();
    } else if (why && !E.notes[why]) {
      E.notes[why] = true;
      SND.deny?.();
      this.ui.toast(why === 'eter' ? `✨ 에테론이 모자라다 · 칸 ${Math.round(1 / BIO27.costPer)}개를 한 단계 칠하는 데 ✨1` : `🟥 ${why}: 칠할 수 없다`);
    }
  }

  enterEdit() {
    super.enterEdit();
    if (this.editing && this.manor) this.showRange(this.manor, this.manorReach());
  }

  exitEdit(apply) {
    const E = this.editing;
    if (E?.fence) return this.exitFence();
    if (!E?.biome) { this.showRange(null); return super.exitEdit(apply); }
    const S = riseSession();
    if (E.owed > 0.001) { const c = Math.min(S.eteron, Math.ceil(E.owed - 1e-6)); S.eteron -= c; E.spent += c; }
    this.bio.stat.eter += E.spent;
    this.logEvent('bioPaint', { by: E.by || {}, cells: E.cells, eter: E.spent });
    if (E.cells) {
      const parts = Object.entries(E.by || {}).map(([k, n]) => `${BIO27.types[k].icon}${BIO27.types[k].name} ${n}`).join(' · ');
      const res = Object.keys(E.by || {}).map((k) => BIO27.types[k].res).join('·');
      this.addNews(`🌱 바이옴을 칠했다(${parts} 칸-단계 · ✨${E.spent}). 이제 ${res}(이) 저절로 자란다.`, 'good');
      SND.stamp?.();
    }
    this.editing = null;
    this.paint = null;
    this.bio.showBrush(false);
    this.paused = !!this.userPause || !!this.ui.modal;
    this.ui.editGuide();
    this.ui.refresh();
  }

  brush(d) {
    if (this.editing?.fence) return;
    if (!this.editing?.biome) return super.brush(d);
    this.editing.brush = this.bioBrush = Math.max(1, Math.min(4, this.editing.brush + d));
    this.ui.editGuide();
  }

  // 짓기 메뉴(원형): 집이 맨 앞 · 망루 수 제한 없음
  buildMenu(ground, x, y) {
    if (!this.started || this.ended) return;
    const items = MENU27.map((t) => {
      const d = BUILD[t];
      const no = this.canQueue(t);
      const locked = d.lock && !level(d.lock);
      const c = this.costOf(t);
      const cost = Object.entries(c).filter(([, v]) => v).map(([k, v]) => `${RES[k].icon}${v}`).join(' ');
      const cnt = t === 'trap' ? ` · ${this.trapCount()}/${this.trapMax()}` : '';
      return { icon: locked ? '🔒' : d.icon, label: d.name, sub: locked ? '강화로 열기' : no && t !== 'tower' && t !== 'house' ? (t === 'trap' ? '가득' : '있음') : `${cost}${cnt}`, warn: !!no };
    });
    this.stats.buildMenus = (this.stats.buildMenus || 0) + 1;
    setTimeout(() => this.menu.show(x, y, items, (i) => {
      const t = MENU27[i];
      this.logEvent('menuBuild', { b: t });
      this.beginPlace(t);
    }, null, '🔨 짓기'), 0);
  }

  bindInput() {
    super.bindInput();
    // 숫자 키는 MENU27(집이 1번) · B 바이옴 · 바이옴 칠하는 중 Tab = 종류 바꾸기
    this.onKey27 = (e) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      if (this.ui.modal || this.menu.open) return;
      const k = e.key.toLowerCase();
      if (this.editing?.biome) {
        if (k === 'tab') { e.preventDefault(); this.setBioKind(this.editing.biome === 1 ? 2 : 1); e.stopImmediatePropagation(); }
        if (k === '1' || k === '2') { this.setBioKind(+k); e.stopImmediatePropagation(); }
        if (k === 'b') { this.exitEdit(true); e.stopImmediatePropagation(); }
        return;
      }
      if (this.editing?.fence) {
        if (k === 'g' || k === 'enter') { this.exitEdit(true); e.stopImmediatePropagation(); }
        if (k === 'escape') { this.editing.pts = null; this.editing.plan = null; this.fencePreview(); this.exitEdit(true); e.stopImmediatePropagation(); }
        if (k === 'e' || k === 'b') e.stopImmediatePropagation();
        return;
      }
      if (this.editing) return;
      if (k === 'g' && this.started) { e.stopImmediatePropagation(); this.enterFence(); return; }
      const i = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].indexOf(k);
      if (i >= 0) { e.stopImmediatePropagation(); if (this.started && !this.ended && MENU27[i]) this.beginPlace(MENU27[i]); return; }
      if (k === 'b' && this.started) { e.stopImmediatePropagation(); this.enterBiome(); }
    };
    window.addEventListener('keydown', this.onKey27, true);
    this.onUp27 = (e) => { if (this.editing?.fence && e.button === 0 && this.editing.pts) this.fenceCommit(); };
    window.addEventListener('pointerup', this.onUp27);
  }

  // ---------- 시작: 저장이 있으면 그 마을로 ----------
  chooseStart(pos) {
    this.fenceManual = false;
    const r = super.chooseStart(pos);
    if (!r) return r;
    this.fenceManual = true;
    // 5차: 처음엔 영주관만. 울타리는 플레이어가 조금씩 그어 간다(사용자 요청)
    for (const q of [...this.fence.segs, ...this.fence.tear]) if (q.model) this.scene.remove(q.model);
    this.fence.segs = [];
    this.fence.tear = [];
    this.fence.circles = this.territory();
    this.queue = this.queue.filter((o) => o.type !== 'fence');
    const R = this.P27();
    const sv = R.save;
    this.stats.p27 ||= { saves: 0, resumedFrom: 0, retreated: 0 };
    if (sv && sv.stage === this.stageI) {
      this.applySave(sv);
      R.resumes++;
      this.stats.p27.resumedFrom = sv.day;
    }
    // 처음 한 번: 바이옴을 칠해 볼 에테론
    if (!R.startEter && this.rise) {
      R.startEter = true;
      this.rise.add(Z27.startEter);
      this.addNews(`✨ 에테론 ${Z27.startEter}로 시작한다 · 🌱 바이옴(B)을 칠하면 나무·돌이 자라난다.`, 'good');
    }
    R.attempt0 = this.day;
    return r;
  }

  // ---------- 새벽: 남은 길목 적은 물러나고, 마을을 기억한다 ----------
  dawn() {
    super.dawn();
    if (this.ended) return;
    const n = this.wild.retreat?.() || 0;
    this.stats.p27.retreated += n;
    if (n) this.addNews(`☀ 해가 뜨자 남은 적 ${n}마리가 물러났다.`, 'good');
    const R = this.P27();
    const old = this.reached();
    if (this.day > old) {
      R.maxDay[this.stageI] = this.day;
      const opened = TREE27.filter((nd) => nd.day && nd.day > old && nd.day <= this.day && this.stageI === 0);
      if (opened.length) {
        R.fresh.push(...opened.map((nd) => nd.id));
        this.addNews(`🔓 ${this.day}일째에 닿아 강화가 열렸다: ${opened.map((nd) => nd.icon + nd.name).join(' · ')} (베이스캠프에서)`, 'good');
      }
      this.refreshTree();
    }
    R.save = this.makeSave();
    this.stats.p27.saves++;
    this.logEvent('save27', { day: this.day, blds: R.save.blds.length, cit: R.save.cit, soldiers: R.save.soldiers });
    this.ui.toast(`💾 ${this.day}일째 아침의 마을을 기억했다 · 밤에 무너져도 여기서 이어 한다`);
  }

  finish(result) {
    const R = this.P27();
    const was = this.ended;
    if (result === 'defeat' && !this.ended) {
      R.falls.push({ day: this.day, from: R.attempt0, stage: this.stageI });
      this.logEvent('fall27', { day: this.day, from: R.attempt0, saved: R.save?.day || 0 });
    }
    super.finish(result);
    if (this.ended && !was && (this.result === 'stageClear' || this.result === 'victory')) R.save = null;
  }

  // ---------- 저장 ----------
  makeSave() {
    const tr = this.terr;
    const cells = [];
    for (let k = 0; k < tr.cells.length; k++) if (tr.cells[k]) cells.push(k);
    const stock = { wood: this.stock.wood, stone: this.stock.stone };
    const blds = [];
    const queue = [];
    for (const b of this.buildings) {
      if (b.type === 'manor') continue;
      if (!b.done && !b.ruined) {
        // 짓던 공사: 들어간 재료는 돌려주고 큐에 다시
        if (b.site) { stock.wood += b.site.wood || 0; stock.stone += b.site.stone || 0; }
        if (b.type !== 'house') queue.push(b.type);
        continue;
      }
      blds.push({ type: b.type, x: b.pos.x, z: b.pos.z, hp: b.ruined ? 0 : b.hp / b.maxHp, ruined: !!b.ruined });
    }
    for (const q of this.queue) if (!q.b && !q.fence && q.type !== 'fence' && q.type !== 'house' && !q.repair && !q.rebuild) queue.push(q.type);
    for (const q of this.queue) if (q.rebuild && q.b?.rb) stock.wood += q.b.rb.wood || 0;
    // 그린 울타리: 모든 칸을 남긴다(부서진 칸 · 안 세운 칸은 세울 칸으로)
    const fence = this.fence.segs.map((q) => ({ x: q.pos.x, z: q.pos.z, ang: q.ang, len: q.len, hp: q.built && q.hp > 0 ? q.hp / q.maxHp : 0 }));
    const nodes = this.nodes.filter((nd) => nd.amount > 0).map((nd) => [nd.type === 'tree' ? 1 : 2, nd.pos.x, nd.pos.z, nd.amount, nd.model.scale.x]);
    const bio = this.bio.save();
    const A = this.army;
    const W = this.wild;
    return {
      stage: this.stageI, day: this.day, stock, cells, blds, queue, fence, nodes, bio,
      land: [this.landBuys || 0, this.extraCells || 0],
      manorHp: this.manor.hp / this.manor.maxHp,
      cit: this.people.list.length + (A.downed?.length || 0),
      soldiers: A.opened ? A.total() : 0,
      keep: A.keep || 0,
      lairs: W.dens.filter((d) => !d.dead).map((d) => ({ id: d.id, x: d.pos.x, z: d.pos.z, hp: d.hp, maxHp: d.maxHp, born: d.born })),
      lairIn: W.lairNext - this.t,
    };
  }

  // ---------- 되살리기(같은 씨앗·같은 자리에서 chooseStart 바로 뒤) ----------
  applySave(sv) {
    const alert0 = this.ui.alert;
    this.ui.alert = () => {};
    try {
      this.t = (sv.day - 1) * DAY;
      this.day = sv.day;
      this.dayF = 1;
      this.stock = { wood: sv.stock.wood, stone: sv.stock.stone };
      [this.landBuys, this.extraCells] = sv.land || [0, 0];
      // chooseStart가 만든 것(집 큐 · 울타리)을 걷는다
      for (const q of [...this.queue]) if (q.b && q.b.type !== 'manor' && !q.b.done) this.removeBuilding(q.b);
      this.queue = [];
      for (const b of this.buildings.filter((o) => o.type !== 'manor')) this.removeBuilding(b);
      // 자원(캔 만큼 줄어든 채로) · 바이옴
      if (sv.nodes) {
        for (const nd of [...this.nodes]) this.removeNode(nd);
        for (const [t, x, z, amount, sc] of sv.nodes) {
          const nd = this.addNode(t === 1 ? 'tree' : 'rock', { x, z });
          nd.amount = amount;
          if (sc) nd.model.scale.setScalar(sc);
        }
      }
      if (sv.bio) this.bio.load(sv.bio);
      // 영역
      const tr = this.terr;
      tr.cells.fill(0);
      for (const k of sv.cells) tr.cells[k] = 1;
      tr.bump();
      // 건물
      const m = this.manor;
      m.hp = Math.max(1, Math.round(m.maxHp * sv.manorHp));
      for (const s of sv.blds) {
        const b = this.addBuilding(s.type, { x: s.x, z: s.z }, true);
        b.planned = false;
        b.hp = Math.max(1, Math.round(b.maxHp * s.hp));
        if (s.ruined) { b.hp = 0; b.ruined = true; }
        this.refreshModel(b);
      }
      for (const b of this.buildings) if (b.ruined) this.queueRebuild(b, false);
      // 울타리: 그린 칸을 그대로(선 칸은 체력대로, 부서졌거나 안 세운 칸은 세울 칸으로)
      for (const q of [...this.fence.segs, ...this.fence.tear]) if (q.model) this.scene.remove(q.model);
      this.fence.segs = [];
      this.fence.tear = [];
      this.fence.circles = this.territory();
      let left = 0;
      for (const f of sv.fence) {
        const mx = this.p.fenceHp ?? 70;
        const q = { pos: { x: f.x, z: f.z }, ang: f.ang ?? 0, len: f.len || 2, hp: 0, maxHp: mx, built: false, paid: false, work: 0, model: null, drawn: true };
        if (f.hp > 0) { q.built = true; q.paid = true; q.hp = Math.max(1, Math.round(mx * f.hp)); } else left++;
        this.fence.segs.push(q);
        this.fenceGhost(q);
      }
      if (left) this.queue.push({ id: (this.qid = (this.qid || 0) + 1), type: 'fence', auto: true, fenceSet: true });
      // 시민: 수를 맞추고 잠자리를 다시 나눈다
      const P = this.people;
      while (P.list.length < sv.cit) P.spawn(m.pos);
      while (P.list.length > Math.max(1, sv.cit)) { const c = P.list[P.list.length - 1]; P.remove(c); this.scene.remove(c.model); }
      for (const b of this.buildings) b.residents = [];
      for (const c of P.list) c.home = null;
      for (const c of P.list) { const b = P.freeBed(); if (b) P.moveIn(c, b); }
      // 병력
      const A = this.army;
      if (this.get('barracks')) A.open();
      if (A.opened && sv.soldiers) {
        A.target = Math.min(sv.soldiers, A.maxTotal());
        for (let i = 0; i < A.target; i++) { const c = A.pickWorker(); if (!c) break; A.enlist(c); c.armorT = 0.01; }
        A.keep = sv.keep || 0;
      }
      // 소굴
      const W = this.wild;
      for (const L of sv.lairs) W.restoreLair(L);
      W.lairNext = this.t + sv.lairIn;
      // 짓던 것은 큐로
      for (const t of sv.queue) if (BUILD[t]) this.pushQueue(t);
      this.autoHouses();
      this.placeQueue();
      P.plan(true);
    } finally { this.ui.alert = alert0; }
    this.news = [];
    this.addNews(`💾 ${sv.day}일째 아침의 마을에서 이어 한다(건물 ${sv.blds.length + 1} · 시민 ${sv.cit} · 영역 ${sv.cells.length}칸). 강화는 바로 적용됐다.`, 'good');
    const ev = this.wild.event?.();
    if (ev) this.addNews(`${ev.icon} ${this.day}일째 · ${ev.name}: ${ev.text}.`, 'bad');
    this.logEvent('resume27', { day: sv.day });
    this.ui.toast(`💾 ${sv.day}일째 낮부터 이어서`);
    this.ui.refresh();
  }

  // ---------- 무너짐 → 결과 화면 → 베이스캠프 ----------
  patchCamp() {
    const R = this.rise;
    const html0 = R.campHtml.bind(R);
    const open0 = R.openCamp.bind(R);
    R.campHtml = (a, prevBest) => {
      let h = html0(a, prevBest);
      const P = this.P27();
      const sv = P.save && P.save.stage === this.stageI ? P.save : null;
      const next = TREE27.filter((nd) => nd.day && nd.day > this.reached() && this.stageI === 0).sort((x, y) => x.day - y.day);
      const nextDay = next[0]?.day;
      const fresh = P.fresh.map((id) => TREE27.find((nd) => nd.id === id)).filter(Boolean);
      if (a) {
        const lost = sv ? Math.max(1, a.day - sv.day + 1) : a.day;
        h = h.replace(/<h2>[\s\S]*?<\/h2>/, `<h2>🏛💥 ${a.day}일째 밤에 영주관이 무너졌다 · ${a.n}번째 도전</h2>`);
        h = h.replace(/<div><span>버틴 시간<\/span>[\s\S]*?<\/div>\s*<div><span>날/, `<div><span>이번 도전</span><b>${Math.max(1, a.day - (P.attempt0 || 1) + 1)}일</b></div>\n        <div><span>날`);
        const box = `<div class="res27">
          <div class="r27main">${sv ? `💾 다시 하면 <b>${sv.day}일째 낮</b>의 마을에서 이어 한다 <span class="muted">(건물 ${sv.blds.length + 1} · 시민 ${sv.cit} · 병사 ${sv.soldiers} · 영역 ${sv.cells.length}칸 · 🪵${Math.floor(sv.stock.wood)} 🪨${Math.floor(sv.stock.stone)})</span>` : '1일째부터 다시 시작한다(아직 버틴 날이 없다)'}</div>
          <div class="muted small">잃은 것: ${sv ? (lost > 1 ? `${sv.day}~${a.day}일째 ${lost}일` : `${a.day}일째 하루(낮·밤 한 번)`) : `${a.day}일`} · 강화는 이어 할 때 바로 적용된다</div>
          ${fresh.length ? `<div class="r27new">🔓 새로 열린 강화: ${fresh.map((nd) => `<b>${nd.icon}${nd.name}</b>`).join(' · ')}</div>` : ''}
          ${nextDay ? `<div class="muted small">🔒 ${nextDay}일째에 닿으면: ${next.filter((nd) => nd.day === nextDay).map((nd) => nd.icon + nd.name).join(' · ')}</div>` : ''}
        </div>`;
        h = h.replace('<div class="camp-bar">', `${box}<div class="camp-bar">`);
      }
      h = h.replace(/<div class="camp-bar">[\s\S]*?<\/div>/, `<div class="camp-bar"><b>✨ ${riseSession().eteron}</b> 에테론 <span class="muted small">· 산 강화는 이어 하는 마을에도 바로 적용</span></div>`);
      h = h.replace(/<div class="actions">[\s\S]*<\/div>\s*$/, `<div class="actions">
        <button class="btn" data-a="survey">여기서 끝내고 설문</button>
        ${sv ? '<button class="btn" data-a="fresh27" title="저장한 마을을 버리고 이 지역 1일째부터">↺ 1일째부터 새로</button>' : ''}
        <button class="btn primary" data-a="retry">${sv ? `▶ ${sv.day}일째 낮부터 이어 하기` : `↺ 다시 도전 (${riseSession().attempts.length + 1}번째)`}</button>
      </div>`);
      return h;
    };
    R.openCamp = (a, prevBest) => {
      open0(a, prevBest);
      const m = this.ui.modal;
      m?.classList.add('camp27');
      m?.addEventListener('click', (e) => {
        const b = e.target.closest('[data-a]');
        if (!b) return;
        const P = this.P27();
        if (b.dataset.a === 'retry') P.fresh = [];
        if (b.dataset.a === 'fresh27') { P.save = null; P.fresh = []; P.freshStarts++; R.restart(); }
      }, true);
    };
  }

  // ---------- 사거리 원 ----------
  select(s) {
    super.select(s);
    const b = s?.kind === 'building' ? s.ref : null;
    const r = b && !b.ruined && b.done ? (b.type === 'manor' ? this.p.manorRange ?? 12 : b.type === 'tower' ? TOWER_RANGE : 0) : 0;
    this.showRange(r ? b : null, r);
  }

  showRange(b, r) {
    if (this.rangeMesh) { this.scene.remove(this.rangeMesh); this.rangeMesh.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.rangeMesh = null; }
    if (!b) return;
    const grp = new THREE.Group();
    const N = 96;
    const w = 0.35;
    const pos = [];
    const idx = [];
    const disc = [b.pos.x, this.hAt(b.pos.x, b.pos.z) + 0.25, b.pos.z];
    const fill = [...disc];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      for (const rr of [r - w, r + w]) {
        const x = b.pos.x + Math.cos(a) * rr;
        const z = b.pos.z + Math.sin(a) * rr;
        pos.push(x, this.hAt(x, z) + 0.3, z);
      }
      const x = b.pos.x + Math.cos(a) * r;
      const z = b.pos.z + Math.sin(a) * r;
      fill.push(x, this.hAt(x, z) + 0.2, z);
      if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const ring = new THREE.BufferGeometry();
    ring.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    ring.setIndex(idx);
    const col = b.type === 'manor' ? 0xffd070 : 0xffa860;
    grp.add(new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })));
    const fi = [];
    for (let i = 1; i <= N; i++) fi.push(0, i, i + 1);
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fill, 3));
    fg.setIndex(fi);
    grp.add(new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false })));
    grp.renderOrder = 5;
    this.scene.add(grp);
    this.rangeMesh = grp;
  }

  dispose() {
    this.showRange(null);
    if (this.onKey27) window.removeEventListener('keydown', this.onKey27, true);
    if (this.onUp27) window.removeEventListener('pointerup', this.onUp27);
    this._bio?.dispose();
    super.dispose();
  }
}
