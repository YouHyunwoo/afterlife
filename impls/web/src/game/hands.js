import * as THREE from 'three';
import * as M from './meshes.js';
import * as sfx from './sfx.js';

// 손의 성질(P10). 쓸기는 어느 손이나 그대로이고, 손마다 하나를 얹는다.
// 번개는 chain.js(lightning)를 그대로 쓰고, 여기에는 응시·자취·목자가 있다.
export const HANDS = {
  sweep: { name: '쓸기만', tip: '평소처럼 쓸어 캐고 싸웁니다' },
  bolt: { name: '번개', tip: '쓸어서 다 캐거나 처치하면 가까운 것으로 튑니다 · 빽빽한 곳을 찾으세요' },
  gaze: { name: '응시', tip: '쓸다가 멈추면 차오릅니다 · 금빛일 때 떠나면 폭발, 바깥 고리가 다 줄면 식습니다' },
  trail: { name: '자취', tip: '지나간 길이 남아 닿은 것을 칩니다 · 빙 둘러 닫으면 안쪽이 모두 맞습니다' },
  shepherd: { name: '목자', tip: '병사와 망루를 쓸면 빨라지고 옆으로 번집니다 · 낮에는 은총이 시민 사이로 번집니다' },
};

const MAX_POINTS = 160;
const GAZE_IDLE = 0x7fe9ff;
const GAZE_READY = 0xffd166;
const GAZE_COLD = 0x7a8496;

export class Hands {
  constructor(g) {
    this.g = g;
    this.id = g.p.hand;
    // add*는 얹은 것이 낸 몫, sweep*는 쓸기의 몫
    this.stats = {
      sweepDmg: 0, addDmg: 0, sweepGather: 0, addGather: 0, dayGather: [],
      gazeFull: 0, gazeEarly: 0, gazeLate: 0, gazeHits: 0, stillTime: 0,
      loops: 0, loopHits: 0, loopBest: 0, trailHits: 0,
      blessTouches: 0, blessSpreads: 0, blessTicks: 0, nightTicks: 0, blessedTime: 0, allyTime: 0,
    };
    this.gatherMark = 0;
    this.hops = [];
    this.pts = [];
    this.hitTimer = 0;
    this.restUntil = -1;
    if (this.id === 'gaze') this.initGaze();
    if (this.id === 'trail') this.initTrail();
  }

  get on() { return !!this.id; }

  // ---------- 공통 ----------
  noteSweep(kind, amt) { if (this.on) this.stats[kind === 'enemy' ? 'sweepDmg' : 'sweepGather'] += amt; }

  noteAdd(kind, amt) { if (this.on) this.stats[kind === 'enemy' ? 'addDmg' : 'addGather'] += amt; }

  // 얹은 것이 대상을 친다. power는 손길 한 번의 몇 배인가
  strike(e, mult) {
    const g = this.g;
    if (e.dead) return;
    mult *= g.awaken.vuln(e);
    e.pulse = 1;
    if (e.kind === 'enemy') {
      const dmg = g.s.power * g.s.attackMult * mult;
      this.noteAdd('enemy', Math.min(e.hp, dmg));
      e.hp -= dmg;
      g.ui.float(e.pos, `-${Math.round(dmg * 10) / 10}`, 'var(--warn)');
      if (e.hp <= 0) g.killEnemy(e, 'player');
      return;
    }
    const amt = Math.min(e.remaining, g.s.power * g.s.gatherMult * mult);
    e.remaining -= amt;
    const gained = amt * g.s.handYield;
    g.addRes(e.type, gained, 'direct');
    this.noteAdd('resource', gained);
    g.juice.gain(e, e.pos, 1.6, gained, e.type, true);
    g.juice.hit(e, mult >= 2 ? 'player' : 'citizen');
    if (e.remaining <= 0.001) g.depleteResource(e, 'player');
  }

  // 적이 있으면 적과 자원을 모두, 없으면 자원만
  targets() { return [...this.g.enemies, ...this.g.resources]; }

  start() {
    if (!this.on) return;
    const h = HANDS[this.id];
    this.g.ui.banner(h.name, h.tip);
    // 은총은 모든 손의 기본이다. 번지는 것은 목자뿐이다.
    if (this.g.p.frenzy) this.g.frenzy.open = true;
  }

  dayStart() {
    if (this.on) this.gatherMark = this.total();
  }

  total() { const m = this.g.metrics.gather; return ['direct', 'citizen', 'chain'].reduce((a, k) => a + m[k].wood + m[k].stone, 0); }

  nightStart() {
    if (!this.on) return;
    const got = Math.round(this.total() - this.gatherMark);
    this.stats.dayGather.push(got);
    if (!this.g.p.awaken) this.g.ui.toast(`낮에 모은 자원 ${got}`);
  }

  // 은총이 번지는 횟수와 길이(frenzy.js가 묻는다)
  graceJumps(base) { return !this.on ? base : this.id === 'shepherd' ? this.g.p.blessJumps : 0; }

  graceMult(base) { return this.id === 'shepherd' ? this.g.p.blessMult : base; }

  graceTime(base) { return this.id === 'shepherd' ? this.g.p.blessTime : base; }

  // 손길이 한 번 닿을 때
  touch(pos) {
    const g = this.g;
    if (!this.on || g.phase !== 'night') return;
    this.stats.nightTicks++;
    if (this.id !== 'shepherd') return;
    const near = this.allies().filter((a) => Math.hypot(a.pos.x - pos.x, a.pos.z - pos.z) - a.radius <= g.s.radius);
    if (!near.length) return;
    this.stats.blessTicks++;
    for (const a of near) {
      const fresh = !this.blessed(a);
      a.bless = g.t + g.p.blessTime;
      this.stats.blessTouches++;
      if (!fresh) continue;
      g.juice.grace(a);
      this.hops.push({ from: a, left: g.p.blessJumps, chain: { kind: 'frenzy', count: 1 }, at: g.t + 0.07 });
    }
  }

  // 큰 각성이 손을 갈아 끼우면 얹은 것을 내려놓는다.
  sleep() {
    if (this.gazeMesh) for (const m of Object.values(this.gazeMesh)) m.visible = false;
    if (this.ribbon) this.ribbon.visible = false;
    this.pts = [];
  }

  update(dt) {
    if (!this.on || this.g.awaken.replaces) return;
    const g = this.g;
    const inside = g.world.pointerInside;
    if (this.id === 'gaze') this.updateGaze(dt, inside);
    if (this.id === 'trail') this.updateTrail(dt, inside);
    if (this.id === 'shepherd') this.updateBless(dt);
  }

  visuals(dt) {
    if (this.g.awaken.replaces) return;
    if (this.id === 'gaze') this.showGaze();
    if (this.id === 'trail') this.showTrail();
    if (this.id === 'shepherd') this.showBless();
  }

  // ---------- 응시 ----------
  initGaze() {
    this.gaze = { x: 0, z: 0, t: 0, ticks: 0, rang: false, cold: false };
    this.gazeMesh = this.makeGazeMesh();
  }

  // 테두리(남은 시간), 바탕
  makeGazeMesh() {
    const mk = (geo, opacity) => {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: GAZE_IDLE, transparent: true, opacity, depthWrite: false, depthTest: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.09;
      m.renderOrder = 5;
      m.visible = false;
      this.g.scene.add(m);
      return m;
    };
    return { rim: mk(new THREE.RingGeometry(0.97, 1, 64), 0.6), fill: mk(new THREE.CircleGeometry(1, 64), 0.22), timer: mk(new THREE.RingGeometry(0.955, 1, 64), 0.9) };
  }

  gazeRadius() { return this.g.s.radius * this.g.p.gazeRadius; }

  updateGaze(dt, inside) {
    const g = this.g;
    const p = g.p;
    const z = this.gaze;
    const c = g.cursor.pos;
    if (!inside) { z.t = 0; return; }
    if (Math.hypot(c.x - z.x, c.z - z.z) > p.gazeStill) {
      this.releaseGaze();
      z.x = c.x; z.z = c.z; z.t = 0; z.ticks = 0; z.rang = false; z.cold = false;
      return;
    }
    z.t += dt;
    this.stats.stillTime += dt;
    // 차오르는 소리와, 떠나도 되는 순간의 종소리
    const step = Math.floor(z.t / 0.2);
    if (step > z.ticks && z.t < p.gazeFrom && z.t > 0.25) sfx.gazeTick(step);
    z.ticks = Math.max(z.ticks, step);
    if (!z.rang && z.t >= p.gazeFrom) { z.rang = true; sfx.gazeReady(); }
    if (!z.cold && z.t > p.gazeTo) { z.cold = true; sfx.gazeCold(); this.gazeText('식음'); }
  }

  releaseGaze() {
    const g = this.g;
    const p = g.p;
    const z = this.gaze;
    if (z.t < p.gazeMin) return;
    if (z.t > p.gazeTo) { this.stats.gazeLate++; return; }
    const full = z.t >= p.gazeFrom;
    if (full) this.stats.gazeFull++;
    else this.stats.gazeEarly++;
    // 일찍 떠나면 작고 약하게 터진다.
    const k = full ? 1 : (z.t / p.gazeFrom) * 0.5;
    this.explode(z.x, z.z, full, k);
    this.g.awaken.onGaze(full, k);
  }

  explode(x, zz, full, k) {
    const g = this.g;
    const r = this.gazeRadius() * (full ? 1 : 0.7);
    let hits = 0;
    for (const e of this.targets()) {
      if (Math.hypot(e.pos.x - x, e.pos.z - zz) - e.radius > r) continue;
      this.strike(e, g.p.gazePower * k);
      hits++;
    }
    this.stats.gazeHits += hits;
    const pos = new THREE.Vector3(x, 0, zz);
    g.juice.ring(pos, r, full ? GAZE_READY : GAZE_IDLE, full ? 0.45 : 0.25);
    if (full) {
      g.juice.burstAt(pos, r, 26, GAZE_READY);
      g.world.addShake(0.4);
      if (hits >= 3) g.ui.combo({ label: '응시', count: hits });
    }
    sfx.gazeBoom(full);
    return hits;
  }

  // 응시 자리에 뜨는 글자
  gazeText(text) {
    const z = this.gaze;
    this.g.ui.float(new THREE.Vector3(z.x, 0, z.z), text, '#aab4c4');
    this.g.juice.ring(new THREE.Vector3(z.x, 0, z.z), this.gazeRadius() * 0.6, GAZE_COLD, 0.35);
  }

  showGaze() { this.showGazeAt(this.gazeMesh, this.gaze); }

  // 금빛 동안 바깥 고리가 안쪽으로 줄어들어 남은 시간을 보여 준다. 다 줄면 식는다.
  showGazeAt(mesh, at) {
    const z = this.gaze;
    const p = this.g.p;
    const cold = z.t > p.gazeTo;
    const on = z.t > 0.2 && this.g.world.pointerInside && z.t < p.gazeTo + 0.6;
    const ready = z.t >= p.gazeFrom;
    mesh.rim.visible = on;
    mesh.fill.visible = on;
    mesh.timer.visible = on && ready && !cold;
    if (!on) return;
    const k = Math.min(1, z.t / p.gazeFrom);
    const color = cold ? GAZE_COLD : ready ? GAZE_READY : GAZE_IDLE;
    const r = this.gazeRadius();
    for (const m of [mesh.rim, mesh.fill, mesh.timer]) {
      m.position.x = at.x;
      m.position.z = at.z;
      m.material.color.set(color);
    }
    mesh.rim.scale.setScalar(r);
    mesh.rim.material.opacity = cold ? 0.25 : ready ? 0.95 : 0.5;
    mesh.fill.scale.setScalar(Math.max(0.01, r * (cold ? 0.5 : k)));
    mesh.fill.material.opacity = cold ? 0.1 : ready ? 0.34 + Math.sin(this.g.t * 22) * 0.08 : 0.2;
    const left = Math.max(0, (p.gazeTo - z.t) / (p.gazeTo - p.gazeFrom));
    mesh.timer.scale.setScalar(r * (1 + 0.55 * left));
    mesh.timer.material.color.set(left < 0.35 ? 0xff8f5a : 0xffffff);
  }

  // ---------- 자취 ----------
  initTrail() {
    const geo = new THREE.BufferGeometry();
    this.tv = new Float32Array(MAX_POINTS * 2 * 3);
    this.tc = new Float32Array(MAX_POINTS * 2 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.tv, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.tc, 3));
    const idx = [];
    for (let i = 0; i < MAX_POINTS - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(idx);
    this.ribbon = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.ribbon.frustumCulled = false;
    this.g.scene.add(this.ribbon);
  }

  updateTrail(dt, inside) {
    const g = this.g;
    const p = g.p;
    const c = g.cursor.pos;
    const { pts } = this;
    while (pts.length && pts[0].t < g.t - p.trailLife) pts.shift();
    const last = pts[pts.length - 1];
    if (!inside) return;
    const d = last ? Math.hypot(c.x - last.x, c.z - last.z) : Infinity;
    // 커서가 화면 밖에서 돌아오면 이어 그리지 않는다.
    if (last && d > 9) pts.length = 0;
    // 고리를 닫은 뒤 잠시 길이 남지 않는다.
    if (g.t < this.restUntil) { pts.length = 0; return; }
    if (!last || d > 0.3) {
      // 빠르게 그어도 촘촘하게 이어지도록 사이를 채운다.
      const n = last && d <= 9 ? Math.min(12, Math.ceil(d / 0.7)) : 1;
      for (let i = 1; i <= n; i++) {
        const q = pts[pts.length - 1];
        const x = last && d <= 9 ? last.x + ((c.x - last.x) * i) / n : c.x;
        const zz = last && d <= 9 ? last.z + ((c.z - last.z) * i) / n : c.z;
        pts.push({ x, z: zz, t: g.t, len: q ? q.len + Math.hypot(x - q.x, zz - q.z) : 0 });
        if (this.checkLoop()) break;
      }
      while (pts.length > MAX_POINTS) pts.shift();
    }
    this.hitTimer -= dt;
    if (this.hitTimer <= 0) { this.hitTimer = 0.12; this.hitTrail(); }
  }

  hitTrail() {
    const g = this.g;
    const p = g.p;
    if (this.pts.length < 2) return;
    // 길이 한 번(0.12초)에 치는 자원 수의 끝(0이면 끝없음). 적은 모두 친다.
    let resLeft = p.trailResCap || Infinity;
    for (const e of this.targets()) {
      if ((e.trailAt ?? -9) + p.trailEvery > g.t) continue;
      if (e.kind === 'resource' && resLeft <= 0) continue;
      if (distToPath(e.pos, this.pts, false) - e.radius > p.trailWidth) continue;
      if (e.kind === 'resource') resLeft--;
      e.trailAt = g.t;
      this.stats.trailHits++;
      // 자원에는 길의 힘을 trailResMult만큼만 쓴다(긴 길이 숲을 통째로 캐지 않게).
      this.strike(e, e.kind === 'resource' ? p.trailPower * p.trailResMult : p.trailPower);
    }
  }

  // 길의 끝이 앞선 길에 닿으면 고리가 닫힌다. 작거나 납작하면(왕복) 치지 않는다.
  checkLoop() {
    const { pts } = this;
    const p = this.g.p;
    const end = pts[pts.length - 1];
    for (let i = 0; i < pts.length - 6; i++) {
      if (end.len - pts[i].len < p.loopMinLength) return false;
      if (Math.hypot(end.x - pts[i].x, end.z - pts[i].z) > p.loopSnap) continue;
      const poly = pts.slice(i);
      const area = Math.abs(areaOf(poly));
      const round = (4 * Math.PI * area) / (end.len - pts[i].len) ** 2;
      if (area < p.loopMinArea || round < p.loopRound) continue;
      this.closeLoop(poly, area);
      return true;
    }
    return false;
  }

  closeLoop(poly, area) {
    const g = this.g;
    let hits = 0;
    // 작은 고리는 세고 큰 고리는 하나하나에 약하다.
    const size = g.p.loopAreaRef ? Math.max(0.4, Math.min(1.4, Math.sqrt(g.p.loopAreaRef / area))) : 1;
    this.restUntil = g.t + g.p.loopRest;
    // 자원은 한 고리에 쓸기의 동시 대상 수(loopResCap배)까지만 캔다. 적은 모두 친다.
    const resCap = g.p.loopResCap ? Math.max(1, Math.round(g.s.maxTargets * g.p.loopResCap)) : Infinity;
    let resHits = 0;
    for (const e of this.targets()) {
      if (!inside(e.pos, poly) && distToPath(e.pos, poly, true) - e.radius > 0.2) continue;
      if (e.kind === 'resource' && resHits >= resCap) continue;
      if (e.kind === 'resource') resHits++;
      this.strike(e, g.p.loopPower * size);
      hits++;
    }
    this.stats.loops++;
    this.stats.loopHits += hits;
    this.stats.loopBest = Math.max(this.stats.loopBest, hits);
    const shape = new THREE.Shape(poly.map((q) => new THREE.Vector2(q.x, -q.z)));
    const fill = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    fill.rotation.x = -Math.PI / 2;
    fill.position.y = 0.1;
    g.addEffect(fill, 0.4, 'fade');
    const cx = poly.reduce((a, q) => a + q.x, 0) / poly.length;
    const cz = poly.reduce((a, q) => a + q.z, 0) / poly.length;
    g.juice.burstAt(new THREE.Vector3(cx, 0, cz), Math.sqrt(area / Math.PI), 22, 0xffd166);
    if (hits) g.world.addShake(Math.min(0.5, 0.12 + hits * 0.04));
    if (hits >= 3) g.ui.combo({ label: '고리', count: hits });
    sfx.loopClose(hits);
    g.awaken.onLoop(poly);
    this.pts = [{ ...poly[poly.length - 1], len: 0 }];
  }

  showTrail() {
    const { pts, tv, tc } = this;
    const { t, p } = { t: this.g.t, p: this.g.p };
    const n = Math.min(MAX_POINTS, pts.length);
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(n - 1, i + 1)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const k = Math.max(0, 1 - (t - pts[i].t) / p.trailLife);
      const w = p.trailWidth * (0.35 + 0.65 * k);
      const ox = (-(b.z - a.z) / len) * w;
      const oz = ((b.x - a.x) / len) * w;
      tv.set([pts[i].x + ox, 0.12, pts[i].z + oz, pts[i].x - ox, 0.12, pts[i].z - oz], i * 6);
      const col = [0.12 * k, 0.42 * k, 0.55 * k];
      tc.set([...col, ...col], i * 6);
    }
    const { geometry } = this.ribbon;
    geometry.setDrawRange(0, Math.max(0, n - 1) * 6);
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.color.needsUpdate = true;
  }

  // ---------- 목자 ----------
  allies() {
    const g = this.g;
    return [...g.troops.list, ...g.buildings.filter((b) => b.built && b.type === 'tower')];
  }

  blessed(a) { return this.id === 'shepherd' && a.bless > this.g.t; }

  // 은총을 받은 병사와 망루가 움직이고 때리는 빠르기
  rate(a) { return this.blessed(a) ? this.g.p.blessMult : 1; }

  // 은총 덕분에 더 때린 몫을 기록한다.
  noteAlly(a, dmg) { if (this.blessed(a)) this.noteAdd('enemy', dmg * (1 - 1 / this.g.p.blessMult)); }

  updateBless(dt) {
    const g = this.g;
    const due = this.hops.filter((h) => h.at <= g.t);
    this.hops = this.hops.filter((h) => h.at > g.t);
    for (const h of due) {
      const next = g.nearest(this.allies(), h.from.pos, (a) => a !== h.from && !this.blessed(a) && Math.hypot(a.pos.x - h.from.pos.x, a.pos.z - h.from.pos.z) <= g.p.blessRange);
      if (!next) continue;
      next.bless = g.t + g.p.blessTime;
      this.stats.blessSpreads++;
      h.chain.count++;
      g.juice.grace(next);
      g.addEffect(M.bolt(h.from.pos, next.pos, 0xffd166), 0.3, 'bolt');
      sfx.pop(Math.min(12, h.chain.count - 1), false);
      g.ui.combo(h.chain);
      if (h.left > 1) this.hops.push({ ...h, from: next, left: h.left - 1, at: g.t + 0.07 });
    }
    if (g.phase !== 'night') return;
    const list = this.allies();
    this.stats.allyTime += list.length * dt;
    this.stats.blessedTime += list.filter((a) => this.blessed(a)).length * dt;
  }

  showBless() {
    for (const a of this.allies()) {
      const on = this.blessed(a);
      if (on === !!a.glow) continue;
      a.glow = on;
      if (a.kind === 'soldier') M.setSoldierGlow(a.mesh, on);
      else for (const m of a.mats) { m.emissive.set(on ? 0xffa62b : 0x000000); m.emissiveIntensity = on ? 0.55 : 1; }
    }
  }
}

// ---------- 도형 ----------
function areaOf(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const q = poly[i];
    const r = poly[(i + 1) % poly.length];
    a += q.x * r.z - r.x * q.z;
  }
  return a / 2;
}

function inside(pos, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > pos.z !== b.z > pos.z && pos.x < ((b.x - a.x) * (pos.z - a.z)) / (b.z - a.z) + a.x) hit = !hit;
  }
  return hit;
}

function distToPath(pos, pts, closed) {
  let best = Infinity;
  const n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const k = Math.max(0, Math.min(1, ((pos.x - a.x) * dx + (pos.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(pos.x - a.x - dx * k, pos.z - a.z - dz * k));
  }
  return best;
}
