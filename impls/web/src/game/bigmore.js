import * as THREE from 'three';
import * as M from './meshes.js';
import * as sfx from './sfx.js';
import { flat, gap, glow, Speed, distToSegment } from './bigutil.js';

// 큰 각성의 나머지 셋(P11c): 낙뢰 · 두 눈 · 얼음 담
const GOLD = 0xffe27a;
const EMBER = 0xff9a5c;
const ICE = 0x9fe4ff;

const ground = (g, geo, mat, y) => {
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  g.scene.add(m);
  return m;
};

// 한 자리에 머문 시간. 조금 흔들리는 것은 멈춘 것으로 본다.
class Still {
  constructor(g, reach) { this.g = g; this.reach = reach; this.at = flat(g.cursor.pos); this.t = 0; }

  // 자리를 옮겼으면 true
  update(dt) {
    if (gap(this.g.cursor.pos, this.at) > this.reach) { this.at = flat(this.g.cursor.pos); this.t = 0; return true; }
    this.t += dt;
    return false;
  }
}

// ---------- 낙뢰 ----------
const markGeo = new THREE.OctahedronGeometry(0.32);
export class Fall {
  constructor(g) {
    this.g = g;
    this.rest = new Still(g, g.p.fallStill);
    this.last = null;
    this.marks = [];
    this.drops = [];
    this.flash = 0;
    this.stats = { marked: 0, volleys: 0, drops: 0, best: 0, faded: 0 };
    this.build();
  }

  holds() { return false; }

  radius() { return this.g.s.radius * this.g.p.markRadius; }

  update(dt) {
    const { g } = this;
    const p = g.p;
    this.clean();
    this.updateDrops();
    if (!g.world.pointerInside) { this.last = null; this.rest.t = 0; return; }
    this.rest.update(dt);
    const from = this.last || flat(g.cursor.pos);
    this.last = flat(g.cursor.pos);
    if (this.rest.t < 0.12) this.mark(from, this.last);
    if (this.rest.t >= p.fallWait && this.marks.length) this.volley();
  }

  mark(from, to) {
    const { g } = this;
    for (const e of g.enemies) {
      if (this.marks.length >= g.p.markMax) return;
      if (e.marked || e.dry > g.t || distToSegment(e.pos, from, to) - e.radius > this.radius()) continue;
      e.marked = true;
      const mesh = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ color: GOLD, transparent: true }));
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 5), glow(GOLD, 0.35));
      g.scene.add(mesh, line);
      this.marks.push({ e, mesh, line, until: g.t + g.p.markLife });
      this.stats.marked++;
      sfx.mark(this.marks.length);
    }
  }

  drop(m) {
    m.e.marked = false;
    this.g.scene.remove(m.mesh, m.line);
    m.mesh.material.dispose();
    m.line.geometry.dispose();
    m.line.material.dispose();
  }

  clean() {
    this.marks = this.marks.filter((m) => {
      if (!m.e.dead && m.until > this.g.t) return true;
      if (!m.e.dead) this.stats.faded++;
      this.drop(m);
      return false;
    });
  }

  // 멈추면 찍은 적 모두에게 한꺼번에. 많이 찍을수록 세다.
  volley() {
    const { g } = this;
    const p = g.p;
    const n = this.marks.length;
    const power = Math.min(p.fallMax, p.fallDrop + p.fallGrow * (n - 1));
    this.stats.volleys++;
    this.stats.best = Math.max(this.stats.best, n);
    if (n >= 3) g.ui.combo({ label: '벼락', count: n });
    this.marks.forEach((m, i) => {
      this.drop(m);
      m.e.dry = g.t + 0.5 + i * 0.03;
      this.drops.push({ e: m.e, at: g.t + Math.min(0.4, i * 0.03), power, i });
    });
    this.marks = [];
    this.flash = Math.min(1, 0.35 + n * 0.06);
    if (n >= 6) g.hitStop = 0.06;
    g.world.addShake(Math.min(0.7, 0.12 + n * 0.04));
  }

  updateDrops() {
    const { g } = this;
    const due = this.drops.filter((d) => d.at <= g.t);
    if (!due.length) return;
    this.drops = this.drops.filter((d) => d.at > g.t);
    for (const d of due) if (!d.e.dead) this.strike(d);
  }

  strike({ e, power, i }) {
    const { g } = this;
    const p = g.p;
    const pos = flat(e.pos);
    this.stats.drops++;
    g.awaken.note();
    g.addEffect(pillar(pos, 0.1 + power * 0.035), 0.28);
    g.juice.ring(pos, p.fallReach, GOLD, 0.3);
    g.juice.burstAt(pos, p.fallReach, 9, 0xfff6cf);
    sfx.drop(i);
    e.frozenUntil = g.t + 0.5;
    g.hands.strike(e, power);
    for (const o of [...g.enemies]) {
      if (o === e || o.dead || gap(o.pos, pos) - o.radius > p.fallReach) continue;
      g.hands.strike(o, p.fallSplash);
    }
  }

  build() {
    const { g } = this;
    this.cloud = new THREE.Group();
    this.puffs = [];
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const d = 0.35 + 0.2 * (i % 4);
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), new THREE.MeshStandardMaterial({ color: 0x2a2c3a, emissive: GOLD, emissiveIntensity: 0, roughness: 1, flatShading: true, transparent: true, opacity: 0.72 }));
      m.position.set(Math.cos(a) * d * 1.9, (i % 3) * 0.28, Math.sin(a) * d * 1.3);
      m.userData.y = m.position.y;
      this.cloud.add(m);
      this.puffs.push(m);
    }
    g.scene.add(this.cloud);
    this.shade = ground(g, new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0x05060c, transparent: true, opacity: 0.4, depthWrite: false }), 0.05);
    this.rim = ground(g, new THREE.RingGeometry(0.97, 1, 64), glow(GOLD, 0.8), 0.07);
    this.charge = ground(g, new THREE.RingGeometry(0.93, 1, 64), glow(0xffffff, 0.9), 0.08);
  }

  visuals(dt) {
    const { g } = this;
    const on = g.world.pointerInside;
    const c = g.cursor.pos;
    const r = this.radius();
    const load = Math.min(1, this.marks.length / g.p.markMax);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    for (const m of [this.cloud, this.shade, this.rim]) m.visible = on;
    const s = r * 0.34 * (1 + 0.3 * load); // 구름이 적을 가리지 않게 작고 높게
    this.cloud.position.set(c.x, 6.2, c.z);
    this.cloud.scale.setScalar(s);
    this.puffs.forEach((m, i) => {
      m.position.y = m.userData.y + Math.sin(g.t * 2 + i) * 0.1;
      // 구름 속 번쩍임은 찍은 수만큼 잦다.
      const spark = Math.sin(g.t * (9 + i * 3) + i * 5) > 1.1 - load * 1.3 ? 0.9 : 0;
      m.material.emissiveIntensity = Math.max(this.flash * 1.6, load * 0.25, spark * (load > 0 ? 1 : 0));
    });
    for (const m of [this.shade, this.rim]) { m.position.x = c.x; m.position.z = c.z; m.scale.setScalar(r); }
    this.rim.material.color.set(load >= 1 ? 0xffffff : GOLD);
    // 멈추면 흰 고리가 조여 들고, 다 조이면 떨어진다.
    const k = Math.min(1, this.rest.t / g.p.fallWait);
    this.charge.visible = on && this.marks.length > 0 && this.rest.t > 0.05;
    this.charge.position.x = c.x;
    this.charge.position.z = c.z;
    this.charge.scale.setScalar(r * (1.6 - 1.2 * k));
    const top = new THREE.Vector3(c.x, 6, c.z);
    for (const m of this.marks) {
      const head = m.e.pos.clone().setY(1.5 * m.e.scale + 0.15 * Math.sin(g.t * 6 + m.until));
      const left = m.until - g.t;
      m.mesh.position.copy(head);
      m.mesh.rotation.y += dt * 4;
      m.mesh.material.opacity = left < 1.5 ? 0.45 + 0.45 * Math.sin(g.t * 18) : 1;
      m.line.visible = on;
      tie(m.line, head, top);
    }
  }
}

// 하늘에서 떨어지는 굵은 빛기둥
function pillar(pos, width) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(width, width * 1.7, 22, 8, 1, true), glow(0xfff2b0, 0.95));
  m.position.set(pos.x, 11, pos.z);
  return m;
}

// 두 점을 잇는 막대
const UP = new THREE.Vector3(0, 1, 0);
function tie(mesh, a, b) {
  const d = b.clone().sub(a);
  const len = d.length() || 0.01;
  mesh.position.copy(a).addScaledVector(d, 0.5);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(len));
}

// ---------- 두 눈 ----------
export class TwinEyes {
  constructor(g) {
    this.g = g;
    this.rest = new Still(g, g.p.eyeStill);
    this.done = false;
    this.eyes = [];
    this.tick = 0;
    this.beamAge = 9;
    this.stats = { eyes: 0, snaps: 0, snapHits: 0, burns: 0, best: 0, lenSum: 0 };
    this.build();
  }

  holds() { return false; }

  // 두 번째 손은 빛줄기를 마주 잡는 먼 쪽 눈이 된다.
  handPos() { return this.eyes[0]?.pos || flat(this.g.cursor.pos); }

  update(dt) {
    const { g } = this;
    const p = g.p;
    this.eyes = this.eyes.filter((y) => { if (y.until > g.t) return true; g.scene.remove(y.mesh); return false; });
    this.beamAge += dt;
    this.burn(dt);
    if (!g.world.pointerInside) { this.rest.t = 0; return; }
    if (this.rest.update(dt)) this.done = false;
    if (!this.done && this.rest.t >= p.eyeFill) { this.done = true; this.place(); }
  }

  ends() { return this.eyes.length === 2 ? { a: this.eyes[0].pos, b: this.eyes[1].pos, len: gap(this.eyes[0].pos, this.eyes[1].pos) } : null; }

  // 짧을수록 뜨겁다.
  heat(len) { return THREE.MathUtils.clamp(this.g.p.eyeLen / Math.max(1, len), 0.5, 1.6); }

  place() {
    const { g } = this;
    const p = g.p;
    const pos = flat(this.rest.at);
    const newest = this.eyes[this.eyes.length - 1];
    // 같은 자리에 또 멈추면 그 눈이 오래갈 뿐이다.
    if (newest && gap(newest.pos, pos) < p.eyeNear) { newest.until = g.t + p.eyeLife; sfx.gazeTick(2); return; }
    if (this.eyes.length >= 2) g.scene.remove(this.eyes.shift().mesh);
    const mesh = this.eyeMesh();
    mesh.position.set(pos.x, 1, pos.z);
    g.scene.add(mesh);
    for (const y of this.eyes) y.until = g.t + p.eyeLife; // 이어지면 앞의 눈도 새로 뜬다
    this.eyes.push({ pos, mesh, until: g.t + p.eyeLife, born: g.t });
    this.stats.eyes++;
    g.juice.ring(pos, 2.2, EMBER, 0.35);
    g.juice.burstAt(pos, 1.4, 12, GOLD);
    sfx.gazeReady();
    if (this.eyes.length === 2) this.snap();
  }

  // 빛줄기가 그어지는 순간
  snap() {
    const { g } = this;
    const p = g.p;
    const { a, b, len } = this.ends();
    let hits = 0;
    this.beamAge = 0;
    this.tick = p.eyeEvery;
    this.stats.snaps++;
    this.stats.lenSum += len;
    for (const e of [...g.enemies]) {
      if (distToSegment(e.pos, a, b) - e.radius > p.eyeWidth * 1.3) continue;
      hits++;
      g.awaken.note();
      e.frozenUntil = g.t + 0.35;
      g.juice.burstAt(e.pos, 1.2, 8, EMBER);
      g.hands.strike(e, p.eyeSnap * this.heat(len));
    }
    this.stats.snapHits += hits;
    this.stats.best = Math.max(this.stats.best, hits);
    if (hits >= 3) g.ui.combo({ label: '꿰뚫음', count: hits });
    g.world.addShake(Math.min(0.5, 0.15 + hits * 0.04));
    sfx.beam(hits);
  }

  burn(dt) {
    const { g } = this;
    const p = g.p;
    const q = this.ends();
    if (!q) return;
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = p.eyeEvery;
    let hits = 0;
    for (const e of [...g.enemies]) {
      if (distToSegment(e.pos, q.a, q.b) - e.radius > p.eyeWidth) continue;
      hits++;
      this.stats.burns++;
      g.awaken.note();
      g.juice.burstAt(e.pos, 0.7, 3, EMBER);
      g.hands.strike(e, p.eyeBurn * this.heat(q.len));
    }
    if (hits) sfx.burn();
  }

  eyeMesh() {
    const n = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 14), new THREE.MeshStandardMaterial({ color: 0xfff3e0, emissive: EMBER, emissiveIntensity: 0.35, roughness: 0.4 }));
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff6a2a }));
    iris.position.z = 0.48;
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial({ color: 0x1a0505 }));
    pupil.position.z = 0.76;
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.06, 6, 36), glow(GOLD, 0.9));
    n.add(ball, iris, pupil, halo);
    n.userData.halo = halo;
    return n;
  }

  build() {
    const { g } = this;
    this.ghost = this.eyeMesh();
    this.ghost.scale.setScalar(0.6);
    g.scene.add(this.ghost);
    this.fill = ground(g, new THREE.CircleGeometry(1, 40), glow(EMBER, 0.4), 0.06);
    this.ring = ground(g, new THREE.RingGeometry(0.9, 1, 48), glow(GOLD, 0.9), 0.07);
    this.core = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1, 8), glow(0xfff3d0, 1));
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1, 10), glow(EMBER, 0.6));
    this.floor = new THREE.Mesh(new THREE.BoxGeometry(1, 0.02, 1), glow(EMBER, 0.35));
    // 다음에 그어질 선을 미리 보여 준다.
    this.next = new THREE.Mesh(new THREE.BoxGeometry(1, 0.02, 1), glow(GOLD, 0.16));
    g.scene.add(this.core, this.beam, this.floor, this.next);
  }

  visuals(dt) {
    const { g } = this;
    const p = g.p;
    const on = g.world.pointerInside;
    const c = g.cursor.pos;
    const k = this.done ? 0 : Math.min(1, this.rest.t / p.eyeFill);
    this.ghost.visible = on;
    this.ghost.position.set(c.x, 1, c.z);
    this.ghost.scale.setScalar(0.5 + 0.5 * k);
    this.fill.visible = this.ring.visible = on && k > 0.15;
    for (const m of [this.fill, this.ring]) { m.position.x = this.rest.at.x; m.position.z = this.rest.at.z; }
    this.fill.scale.setScalar(Math.max(0.01, 1.8 * k));
    this.ring.scale.setScalar(1.8);
    const q = this.ends();
    const last = this.eyes[this.eyes.length - 1];
    this.eyes.forEach((y, i) => {
      const to = q ? this.eyes[1 - i].pos : c;
      y.mesh.lookAt(to.x, 1, to.z);
      y.mesh.scale.setScalar(Math.min(1, (g.t - y.born) / 0.18) * (y.until - g.t < 1.5 ? 0.8 + 0.15 * Math.sin(g.t * 16) : 1));
      y.mesh.userData.halo.rotation.z += dt * 3;
    });
    if (last) this.ghost.lookAt(last.pos.x, 1, last.pos.z);
    for (const m of [this.core, this.beam, this.floor]) m.visible = !!q;
    if (q) {
      const a = q.a.clone().setY(0.9);
      const b = q.b.clone().setY(0.9);
      const heat = this.heat(q.len);
      const pop = 1 + 1.6 * Math.max(0, 1 - this.beamAge / 0.2);
      for (const m of [this.core, this.beam]) tie(m, a, b);
      const w = pop * (0.6 + 0.4 * heat) * (1 + 0.08 * Math.sin(g.t * 30));
      this.core.scale.x = this.core.scale.z = w;
      this.beam.scale.x = this.beam.scale.z = w;
      this.beam.material.opacity = 0.3 + 0.3 * heat;
      stretch(this.floor, q.a, q.b, p.eyeWidth * 2, 0.05);
    }
    this.next.visible = on && !!last && gap(last.pos, c) > p.eyeNear;
    if (this.next.visible) {
      stretch(this.next, last.pos, c, p.eyeWidth * 1.6, 0.04);
      this.next.material.opacity = 0.08 + 0.2 * k;
    }
  }
}

// 바닥에 두 점을 잇는 띠
function stretch(mesh, a, b, width, y) {
  mesh.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
  mesh.rotation.set(0, -Math.atan2(b.z - a.z, b.x - a.x), 0);
  mesh.scale.set(gap(a, b) || 0.01, 1, width);
}

// ---------- 얼음 담 ----------
const side = (a, b, q) => (b.x - a.x) * (q.z - a.z) - (b.z - a.z) * (q.x - a.x);
const cross = (a, b, c, d) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
const slabGeo = new THREE.BoxGeometry(1, 1, 0.42).translate(0, 0.5, 0);

export class IceWall {
  constructor(g) {
    this.g = g;
    this.speed = new Speed(g);
    this.pen = null;
    this.segs = [];
    this.queue = [];
    this.falling = [];
    this.last = null;
    this.stats = { built: 0, held: 0, breaks: 0, toppled: 0, hits: 0, best: 0, fullTime: 0, breakSpeed: 0 };
    this.build();
  }

  holds() { return false; }

  // 빠르게 움직이면 벽이 서지 않는다(그냥 옮겨 간다).
  fast() { return this.speed.len >= this.g.p.wallFast; }

  standing() { return this.segs.filter((s) => !s.queued).length; }

  left() { return Math.max(0, this.g.p.wallCount - this.standing()); }

  update(dt) {
    const { g } = this;
    this.speed.update(dt);
    for (const s of [...this.segs]) if (s.until <= g.t && !s.queued) this.remove(s);
    this.updateQueue();
    if (!g.world.pointerInside) { this.pen = null; this.last = null; return; }
    const c = flat(g.cursor.pos);
    // 선 벽에 다시 닿으면 빠르기와 상관없이 무너진다.
    if (this.last) this.topple(this.last, c);
    this.last = c;
    if (g.phase === 'night' && !this.left()) this.stats.fullTime += dt;
    if (this.fast() || !this.left()) { this.pen = c; return; }
    if (!this.pen) { this.pen = c; return; }
    this.lay(c);
  }

  // 지나간 길을 짧은 벽으로 나눠 세운다.
  lay(to) {
    const { g } = this;
    const p = g.p;
    let d = gap(this.pen, to);
    if (d > 6) { this.pen = to; return; }
    while (d >= p.wallStep && this.left()) {
      const k = p.wallStep / d;
      const next = new THREE.Vector3(this.pen.x + (to.x - this.pen.x) * k, 0, this.pen.z + (to.z - this.pen.z) * k);
      this.add(this.pen, next);
      this.pen = next;
      d = gap(this.pen, to);
    }
  }

  add(a, b) {
    const { g } = this;
    const len = gap(a, b);
    const mesh = new THREE.Mesh(slabGeo, new THREE.MeshStandardMaterial({ color: ICE, emissive: 0x2f86d8, emissiveIntensity: 0.4, transparent: true, opacity: 0.8, roughness: 0.15, flatShading: true }));
    mesh.position.set((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
    mesh.rotation.set(0, -Math.atan2(b.z - a.z, b.x - a.x), 0);
    const high = 1.5 + ((this.stats.built * 0.618) % 1) * 0.7;
    mesh.scale.set(len * 1.12, high, 1);
    g.scene.add(mesh);
    this.segs.push({ a, b, mid: new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2), nx: -(b.z - a.z) / len, nz: (b.x - a.x) / len, born: g.t, until: g.t + g.p.wallStand, mesh, high });
    this.stats.built++;
    sfx.lay();
  }

  remove(s) {
    const i = this.segs.indexOf(s);
    if (i < 0) return;
    this.segs.splice(i, 1);
    this.g.scene.remove(s.mesh);
    s.mesh.material.dispose();
  }

  // 벽을 넘으려는 움직임이면 true
  blocks(e, ox, oz, x, z) {
    const o = { x: ox, z: oz };
    const n = { x, z };
    for (const s of this.segs) {
      if (Math.abs(s.mid.x - x) > 2.4 || Math.abs(s.mid.z - z) > 2.4) continue;
      const d = distToSegment(n, s.a, s.b);
      if (!cross(o, n, s.a, s.b) && (d > e.radius + 0.25 || d >= distToSegment(o, s.a, s.b))) continue;
      if (!(e.walled > this.g.t)) this.stats.held++;
      e.walled = this.g.t + 1;
      return true;
    }
    return false;
  }

  // 획 가로지른 벽에서 시작해 이어진 벽까지 긋는 쪽으로 무너진다.
  topple(from, to) {
    const { g } = this;
    if (!from) return;
    for (const s of this.segs) {
      if (s.queued || g.t - s.born < 0.35 || !cross(from, to, s.a, s.b)) continue;
      const dir = (to.x - from.x) * s.nx + (to.z - from.z) * s.nz >= 0 ? 1 : -1;
      this.stats.breaks++;
      this.stats.breakSpeed += this.speed.len;
      this.push(s, dir, g.t, { label: '무너짐', count: 0, seen: new Map(), hits: 0 });
    }
  }

  push(s, dir, at, chain) {
    s.queued = true;
    this.queue.push({ s, dir, at, chain });
  }

  updateQueue() {
    const { g } = this;
    const due = this.queue.filter((q) => q.at <= g.t);
    if (!due.length) return;
    this.queue = this.queue.filter((q) => q.at > g.t);
    for (const q of due) this.crash(q);
  }

  crash({ s, dir, chain }) {
    const { g } = this;
    const p = g.p;
    const ux = s.nx * dir;
    const uz = s.nz * dir;
    chain.count++;
    this.stats.toppled++;
    // 이어진 벽으로 번진다. 벽이 꺾여도 같은 쪽으로 넘어간다.
    for (const o of this.segs) {
      if (o.queued || Math.min(gap(o.a, s.b), gap(o.b, s.a), gap(o.a, s.a), gap(o.b, s.b)) > 0.4) continue;
      const turn = gap(o.a, s.a) < 0.4 || gap(o.b, s.b) < 0.4 ? -dir : dir; // 맞댄 방향이면 앞뒤가 뒤집힌다
      this.push(o, turn, g.t + 0.035, chain);
    }
    const len = gap(s.a, s.b) || 1;
    const tx = (s.b.x - s.a.x) / len;
    const tz = (s.b.z - s.a.z) / len;
    for (const e of [...g.enemies]) {
      const dx = e.pos.x - s.mid.x;
      const dz = e.pos.z - s.mid.z;
      const out = dx * ux + dz * uz;
      if (Math.abs(dx * tx + dz * tz) - e.radius > len / 2 + 0.3 || out < -0.4 || out - e.radius > p.wallReach) continue;
      const n = chain.seen.get(e) || 0;
      if (n >= 2) continue;
      chain.seen.set(e, n + 1);
      chain.hits++;
      this.stats.hits++;
      g.awaken.note();
      const lim = g.world.half - 0.6;
      const push = p.wallPush * (e.elite ? 0.4 : 1);
      e.pos.x = THREE.MathUtils.clamp(e.pos.x + ux * push, -lim, lim);
      e.pos.z = THREE.MathUtils.clamp(e.pos.z + uz * push, -lim, lim);
      e.frozenUntil = g.t + 0.5;
      g.hands.strike(e, n ? p.wallAgain : Math.min(p.wallPowerMax, p.wallPower + p.wallGrow * (chain.count - 1)));
    }
    this.stats.best = Math.max(this.stats.best, chain.seen.size);
    if (chain.seen.size >= 3) g.ui.combo({ label: '무너짐', count: chain.seen.size });
    const hit = new THREE.Vector3(s.mid.x + ux * p.wallReach * 0.6, 0, s.mid.z + uz * p.wallReach * 0.6);
    g.juice.burstAt(hit, 1.6, 7, 0xe8fbff);
    g.world.addShake(Math.min(0.3, 0.06 + chain.count * 0.012));
    sfx.topple(chain.count);
    // 벽이 넘어가는 모습
    this.segs.splice(this.segs.indexOf(s), 1);
    this.falling.push({ s, dir, t: 0 });
  }

  build() {
    const { g } = this;
    this.brush = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), new THREE.MeshStandardMaterial({ color: ICE, emissive: 0x4fb4ff, emissiveIntensity: 0.6, roughness: 0.1, flatShading: true }));
    this.dot = ground(g, new THREE.RingGeometry(0.75, 1, 32), glow(ICE, 0.8), 0.06);
    g.scene.add(this.brush);
    // 남은 얼음: 커서 둘레의 조각 하나가 벽 한 칸이다.
    this.ticks = [];
    const n = g.p.wallCount;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const m = ground(g, new THREE.CircleGeometry(0.1, 8), new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true }), 0.07);
      m.userData.a = a;
      this.ticks.push(m);
    }
  }

  visuals(dt) {
    const { g } = this;
    const on = g.world.pointerInside;
    const c = g.cursor.pos;
    const fast = this.fast();
    this.brush.visible = on;
    this.brush.position.set(c.x, 1.3, c.z);
    const left = this.left();
    // 벽을 세울 수 있을 때만 붓이 또렷하다.
    const drawing = !fast && left > 0;
    this.brush.rotation.y += dt * 3;
    this.brush.scale.set(1, drawing ? 2 : 1.2, 1);
    this.brush.material.opacity = drawing ? 1 : 0.35;
    this.brush.material.transparent = true;
    this.dot.visible = on;
    this.dot.position.x = c.x;
    this.dot.position.z = c.z;
    this.dot.scale.setScalar(0.7);
    this.dot.material.opacity = drawing ? 0.8 : 0.25;
    const r = 1.35;
    this.ticks.forEach((m, i) => {
      m.visible = on;
      m.position.x = c.x + Math.cos(m.userData.a - Math.PI / 2) * r;
      m.position.z = c.z + Math.sin(m.userData.a - Math.PI / 2) * r;
      m.material.color.set(i < left ? 0xe8fbff : 0x2a4a60);
      m.material.opacity = i < left ? 0.95 : 0.5;
    });
    for (const s of this.segs) {
      const melt = s.until - g.t;
      s.mesh.scale.y = s.high * Math.min(1, (g.t - s.born) / 0.15);
      s.mesh.material.opacity = melt < 1.5 ? 0.35 + 0.2 * Math.sin(g.t * 16) : 0.8;
    }
    for (const f of this.falling) {
      f.t += dt;
      const k = Math.min(1, f.t / 0.16);
      f.s.mesh.rotation.order = 'YXZ';
      f.s.mesh.rotation.x = f.dir * k * k * 1.5;
      f.s.mesh.scale.y = this.g.p.wallReach * 0.9;
      f.s.mesh.material.opacity = 0.8 * Math.max(0, 1 - Math.max(0, f.t - 0.16) / 0.25);
    }
    this.falling = this.falling.filter((f) => {
      if (f.t < 0.41) return true;
      g.scene.remove(f.s.mesh);
      f.s.mesh.material.dispose();
      return false;
    });
  }
}

// ---------- 올가미 ----------
// 두 번째 손이 커서 둘레를 저절로 돌며 줄을 감는다. 원 안의 적은 한 바퀴마다 한 겹씩 묶인다.
// 커서를 원 밖으로 휙 빼면 줄이 조여 묶인 적을 한꺼번에 으스러뜨린다.
const ROPE = 0xffd27a;
const coilGeo = new THREE.TorusGeometry(0.62, 0.07, 5, 18);
export class Lasso {
  constructor(g) {
    this.g = g;
    this.c = flat(g.cursor.pos);
    this.a = 0;
    this.bound = new Map(); // 적 → 겹
    this.restAt = 0;
    this.squeeze = 0;
    this.stats = { winds: 0, pulls: 0, crushed: 0, best: 0, deep: 0, clicks: 0, slipped: 0 };
    this.build();
  }

  holds(e) { return this.bound.has(e); }

  // 누르면 그 자리에서 조인다.
  click() {
    if (!this.bound.size) return;
    this.stats.clicks++;
    this.pull();
    this.restAt = this.g.t + this.g.p.lassoRest;
  }

  radius() { return this.g.s.radius * this.g.p.lassoRadius; }

  handPos() { return new THREE.Vector3(this.c.x + Math.cos(this.a) * this.radius(), 0, this.c.z + Math.sin(this.a) * this.radius()); }

  update(dt) {
    const { g } = this;
    const p = g.p;
    const r = this.radius();
    // 원에서 멀리 떨어진 적은 줄이 풀린다.
    for (const e of [...this.bound.keys()]) {
      if (e.dead) this.unbind(e);
      else if (gap(e.pos, this.c) > r + 2) { this.unbind(e); this.stats.slipped++; }
    }
    if (!g.world.pointerInside) return;
    const cur = g.cursor.pos;
    // 바깥 흰 선 너머로 휙 빼면 조인다.
    if (gap(cur, this.c) > r * p.lassoPull) {
      if (this.bound.size) this.pull();
      this.c = flat(cur);
      this.restAt = g.t + p.lassoRest;
      return;
    }
    // 원은 커서를 따라온다. 무리 위에 올려 두기만 하면 된다.
    const d = gap(cur, this.c);
    const step = Math.min(d, p.lassoFollow * dt);
    if (d > 0.001) { this.c.x += ((cur.x - this.c.x) / d) * step; this.c.z += ((cur.z - this.c.z) / d) * step; }
    if (g.t < this.restAt) return;
    const before = this.a;
    this.a += p.lassoSpin * dt;
    // 한 바퀴를 다 돌 때마다 원 안의 적이 한 겹 더 묶인다.
    if (Math.floor(before / (Math.PI * 2)) !== Math.floor(this.a / (Math.PI * 2))) this.wind();
  }

  wind() {
    const { g } = this;
    const p = g.p;
    const r = this.radius();
    let n = 0;
    for (const e of g.enemies) {
      if (gap(e.pos, this.c) - e.radius * 0.5 > r) continue;
      const k = this.bound.get(e) || 0;
      if (k >= p.lassoMax) continue;
      if (!k && this.bound.size >= p.lassoCap) continue;
      if (!k) this.bind(e);
      this.bound.set(e, k + 1);
      n++;
    }
    if (!n) return;
    this.stats.winds++;
    g.juice.ring(this.c, r, ROPE, 0.25);
    sfx.wind(Math.max(...this.bound.values()));
  }

  bind(e) {
    const mesh = new THREE.Group();
    for (let i = 0; i < this.g.p.lassoMax; i++) {
      const m = new THREE.Mesh(coilGeo, new THREE.MeshBasicMaterial({ color: ROPE }));
      m.rotation.x = Math.PI / 2;
      m.position.y = 0.3 + i * 0.28;
      m.visible = false;
      mesh.add(m);
    }
    this.g.scene.add(mesh);
    e.coil = mesh;
    this.bound.set(e, 0);
  }

  unbind(e) {
    this.g.scene.remove(e.coil);
    e.coil = null;
    this.bound.delete(e);
  }

  // 묶인 적이 원의 가운데로 끌려와 한꺼번에 으스러진다. 많이, 여러 겹 감을수록 세다.
  pull() {
    const { g } = this;
    const p = g.p;
    const list = [...this.bound.entries()];
    const n = list.length;
    const lim = g.world.half - 0.6;
    this.stats.pulls++;
    this.stats.best = Math.max(this.stats.best, n);
    for (const [e, k] of list) {
      this.unbind(e);
      if (k >= p.lassoMax) this.stats.deep++;
      this.stats.crushed++;
      g.awaken.note();
      e.pos.x = THREE.MathUtils.clamp(e.pos.x + (this.c.x - e.pos.x) * 0.6, -lim, lim);
      e.pos.z = THREE.MathUtils.clamp(e.pos.z + (this.c.z - e.pos.z) * 0.6, -lim, lim);
      e.frozenUntil = g.t + 0.6;
      g.juice.burstAt(e.pos, 1.2, 4 + k * 3, k >= p.lassoMax ? 0xffffff : ROPE);
      g.hands.strike(e, Math.min(p.lassoPowerMax, p.lassoPower * k * (1 + p.lassoGrow * (n - 1))));
    }
    if (n >= 3) g.ui.combo({ label: '조임', count: n });
    g.juice.ring(this.c, this.radius(), 0xffffff, 0.3);
    g.juice.burstAt(this.c, 2.5, 10 + n * 2, ROPE);
    g.world.addShake(Math.min(0.8, 0.15 + n * 0.05));
    if (n >= 5) g.hitStop = 0.06;
    this.squeeze = 1;
    sfx.crush(n);
  }

  build() {
    const { g } = this;
    this.loop = ground(g, new THREE.RingGeometry(0.96, 1, 64), glow(ROPE, 0.55), 0.07);
    this.fill = ground(g, new THREE.CircleGeometry(1, 48), glow(ROPE, 0.08), 0.05);
    this.edge = ground(g, new THREE.RingGeometry(0.985, 1, 64), glow(0xffffff, 0.25), 0.06);
    this.hand = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffb35c }));
    this.grip = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), new THREE.MeshBasicMaterial({ color: ROPE }));
    this.rope = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 5), new THREE.MeshBasicMaterial({ color: ROPE }));
    g.scene.add(this.hand, this.grip, this.rope);
  }

  visuals(dt) {
    const { g } = this;
    const on = g.world.pointerInside;
    const c = g.cursor.pos;
    const r = this.radius();
    const max = this.bound.size ? Math.max(...this.bound.values()) : 0;
    this.squeeze = Math.max(0, this.squeeze - dt * 3);
    for (const m of [this.loop, this.fill, this.edge, this.hand, this.grip, this.rope]) m.visible = on;
    for (const m of [this.loop, this.fill]) { m.position.x = this.c.x; m.position.z = this.c.z; m.scale.setScalar(r * (1 - 0.6 * this.squeeze)); }
    // 바깥 흰 선을 넘으면 조인다.
    this.edge.position.x = this.c.x;
    this.edge.position.z = this.c.z;
    this.edge.scale.setScalar(r * g.p.lassoPull);
    this.loop.material.opacity = 0.35 + 0.2 * max;
    this.fill.material.opacity = 0.05 + 0.06 * max;
    this.loop.material.color.set(max >= g.p.lassoMax ? 0xffffff : ROPE);
    const h = this.handPos();
    this.hand.position.set(h.x, 0.8, h.z);
    this.grip.position.set(c.x, 0.8, c.z);
    tie(this.rope, new THREE.Vector3(c.x, 0.8, c.z), new THREE.Vector3(h.x, 0.8, h.z));
    for (const [e, k] of this.bound) {
      e.coil.position.set(e.pos.x, 0, e.pos.z);
      e.coil.scale.setScalar(e.scale);
      e.coil.children.forEach((m, i) => { m.visible = i < k; m.rotation.z += dt * (3 + i); });
    }
  }
}

// ---------- 서리 자취 ----------
// 지나간 자리에 얼음이 깔린다. 같은 자리를 다시 지나면 얼음이 두꺼워진다(세 겹까지).
// 얼음 위의 적은 냉기가 쌓일수록 느려지고, 가득 차면 얼어 터지며 둘레의 적에게 냉기를 옮긴다.
const RIME = [0x6fb8e8, 0x9fe4ff, 0xe8fbff];
const patchGeo = new THREE.CircleGeometry(0.62, 6);
const chillGeo = new THREE.RingGeometry(0.62, 0.8, 24);
export class RimeTrail {
  constructor(g) {
    this.g = g;
    this.pen = null;
    this.pts = [];
    this.chilled = new Set();
    this.queue = [];
    this.tick = 0;
    this.stats = { laid: 0, stacked: 0, chill: 0, pops: 0, chains: 0, best: 0, hits: 0 };
    this.build();
  }

  holds() { return false; }

  // 냉기만큼 느리다.
  slow(e) {
    if (!e.chill) return 1;
    return Math.max(this.g.p.rimeMinSpeed, 1 - this.g.p.rimeSlow * e.chill);
  }

  update(dt) {
    const { g } = this;
    const p = g.p;
    for (const q of [...this.pts]) if (q.until <= g.t) this.remove(q);
    this.updateQueue();
    this.freeze(dt);
    if (!g.world.pointerInside) { this.pen = null; return; }
    const c = flat(g.cursor.pos);
    if (!this.pen) { this.pen = c; this.touch(c); return; }
    let d = gap(this.pen, c);
    if (d > 6) { this.pen = c; return; }
    while (d >= p.rimeStep) {
      const k = p.rimeStep / d;
      this.pen = new THREE.Vector3(this.pen.x + (c.x - this.pen.x) * k, 0, this.pen.z + (c.z - this.pen.z) * k);
      this.touch(this.pen);
      d = gap(this.pen, c);
    }
  }

  // 이미 얼음이 있으면 한 겹 더, 없으면 새 얼음.
  touch(at) {
    const { g } = this;
    const p = g.p;
    const old = this.pts.find((q) => g.t - q.born > p.rimeRecent && gap(q.pos, at) < p.rimeNear);
    if (old) {
      if (g.t - old.stackAt < p.rimeRecent) return; // 한 번 지날 때 한 겹만
      old.stackAt = g.t;
      old.until = g.t + p.rimeLife;
      if (old.layer < 3) { old.layer++; this.stats.stacked++; sfx.stoke(old.layer); }
      return;
    }
    while (this.pts.length >= p.rimeMax) this.remove(this.pts[0]);
    const mesh = ground(g, patchGeo, glow(RIME[0], 0.55), 0.06 + (this.stats.laid % 7) * 0.002);
    mesh.position.x = at.x;
    mesh.position.z = at.z;
    mesh.rotation.z = Math.random() * 6;
    this.pts.push({ pos: at.clone(), layer: 1, born: g.t, stackAt: g.t, until: g.t + p.rimeLife, mesh });
    this.stats.laid++;
  }

  remove(q) {
    const i = this.pts.indexOf(q);
    if (i < 0) return;
    this.pts.splice(i, 1);
    this.g.scene.remove(q.mesh);
    q.mesh.material.dispose();
  }

  // 얼음 위의 적은 겹만큼 냉기가 쌓이고, 얼음을 벗어나면 조금씩 풀린다.
  freeze(dt) {
    const { g } = this;
    const p = g.p;
    for (const e of [...this.chilled]) {
      if (e.dead) { this.unchill(e); continue; }
    }
    this.tick -= dt;
    if (this.tick > 0) return;
    this.tick = p.rimeEvery;
    for (const e of [...g.enemies]) {
      let top = 0;
      for (const q of this.pts) if (q.layer > top && gap(q.pos, e.pos) - e.radius < p.rimeNear) top = q.layer;
      if (top) this.addChill(e, top * p.rimeChill, null);
      else if (e.chill) { e.chill = Math.max(0, e.chill - p.rimeThaw * p.rimeEvery); if (!e.chill) this.unchill(e); }
    }
  }

  addChill(e, n, chain) {
    const { g } = this;
    const p = g.p;
    if (e.dead || e.popping) return;
    if (!e.chill) {
      e.chill = 0;
      const ring = ground(g, chillGeo, glow(RIME[1], 0.8), 0.08);
      e.chillRing = ring;
      this.chilled.add(e);
    }
    e.chill = Math.min(p.rimeBoom, e.chill + n);
    this.stats.chill += n;
    if (e.chill >= p.rimeBoom) {
      e.popping = true;
      const c = chain || { label: '얼음 폭발', count: 0, seen: new Set() };
      this.queue.push({ e, at: g.t + (chain ? 0.07 : 0), chain: c });
    }
  }

  unchill(e) {
    if (e.chillRing) { this.g.scene.remove(e.chillRing); e.chillRing.material.dispose(); }
    e.chillRing = null;
    e.chill = 0;
    this.chilled.delete(e);
  }

  updateQueue() {
    const { g } = this;
    const due = this.queue.filter((x) => x.at <= g.t);
    if (!due.length) return;
    this.queue = this.queue.filter((x) => x.at > g.t);
    for (const x of due) this.pop(x);
  }

  // 얼어 터진다. 둘레의 적은 다치고 냉기가 옮아 이어 터질 수 있다.
  pop({ e, chain }) {
    const { g } = this;
    const p = g.p;
    e.popping = false;
    this.unchill(e);
    if (e.dead) return;
    chain.count++;
    if (chain.count === 2) this.stats.chains++;
    this.stats.pops++;
    this.stats.best = Math.max(this.stats.best, chain.count);
    const pos = flat(e.pos);
    g.awaken.note();
    e.frozenUntil = g.t + 0.5;
    g.hands.strike(e, p.rimePower);
    for (const o of [...g.enemies]) {
      if (o === e || o.dead || gap(o.pos, pos) - o.radius > p.rimeReach) continue;
      this.stats.hits++;
      if (!chain.seen.has(o)) { chain.seen.add(o); g.hands.strike(o, p.rimeSplash); }
      this.addChill(o, p.rimeSpread, chain);
    }
    if (chain.count >= 3) g.ui.combo(chain);
    g.juice.ring(pos, p.rimeReach, RIME[2], 0.3);
    g.juice.burstAt(pos, p.rimeReach, 14, 0xe8fbff);
    g.world.addShake(Math.min(0.4, 0.08 + chain.count * 0.02));
    if (chain.count === 1) g.hitStop = 0.04;
    sfx.shatter(chain.count);
  }

  build() {
    const { g } = this;
    this.brush = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), new THREE.MeshStandardMaterial({ color: RIME[1], emissive: 0x4fb4ff, emissiveIntensity: 0.6, roughness: 0.1, flatShading: true }));
    this.dot = ground(g, new THREE.RingGeometry(0.6, 0.8, 6), glow(RIME[1], 0.8), 0.07);
    g.scene.add(this.brush);
  }

  visuals(dt) {
    const { g } = this;
    const p = g.p;
    const on = g.world.pointerInside;
    const c = g.cursor.pos;
    this.brush.visible = this.dot.visible = on;
    this.brush.position.set(c.x, 1.3, c.z);
    this.brush.rotation.y += dt * 3;
    this.brush.scale.set(1, 1.8, 1);
    this.dot.position.x = c.x;
    this.dot.position.z = c.z;
    for (const q of this.pts) {
      const left = q.until - g.t;
      const k = Math.min(1, (g.t - q.stackAt) / 0.12);
      q.mesh.scale.setScalar((0.8 + 0.3 * q.layer) * (0.7 + 0.3 * k) * Math.min(1, left));
      q.mesh.material.color.set(RIME[q.layer - 1]);
      q.mesh.material.opacity = 0.35 + 0.15 * q.layer;
    }
    // 냉기 고리: 쌓일수록 커지고 희어지며, 거의 차면 깜박인다.
    for (const e of this.chilled) {
      if (!e.chillRing) continue;
      const f = e.chill / p.rimeBoom;
      e.chillRing.position.x = e.pos.x;
      e.chillRing.position.z = e.pos.z;
      e.chillRing.scale.setScalar(e.scale * (0.7 + 0.8 * f));
      e.chillRing.material.color.set(f > 0.7 ? RIME[2] : RIME[1]);
      e.chillRing.material.opacity = f > 0.7 ? 0.6 + 0.4 * Math.sin(g.t * 24) : 0.3 + 0.6 * f;
    }
  }
}
