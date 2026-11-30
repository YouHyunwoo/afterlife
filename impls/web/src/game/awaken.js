import * as THREE from 'three';
import * as M from './meshes.js';
import * as sfx from './sfx.js';
import { POWERS } from './powers.js';
import { loadSeen, markSeen } from '../storage.js';
import { BIG_AWAKENS, makeForm } from './bigawaken.js';

// 각성(P11): 손과 짝이 되는 권능이 만나면 공격 방식이 바뀐다. 쓸기와 손의 성질은 그대로 남는다.
export const AWAKENS = [
  { id: 'storm', hand: 'bolt', power: 'pull', name: '폭풍의 눈', desc: '번개가 커서 둘레에 머물며 가까운 적을 계속 칩니다. 끌려온 적 사이로 몰고 다니세요' },
  { id: 'fall', hand: 'bolt', power: 'judge', name: '낙뢰', desc: '번개가 마지막으로 튄 자리에 벼락이 떨어져 둘레를 칩니다. 어디서 끝날지 노리세요' },
  { id: 'frostEye', hand: 'gaze', power: 'frost', name: '얼어붙은 눈', desc: '차오르는 동안 둘레의 적이 멈춥니다. 제때 터뜨리면 얼음 조각이 사방으로 날아갑니다' },
  { id: 'twoEyes', hand: 'gaze', power: 'second', name: '두 눈', desc: '두 번째 손도 함께 차오르고, 떠날 때 두 곳이 함께 터집니다' },
  { id: 'iceWall', hand: 'trail', power: 'frost', name: '얼음 담', desc: '닫은 원이 담으로 남아 적이 드나들지 못합니다. 갇힌 적은 더 크게 다칩니다' },
  { id: 'twoBrush', hand: 'trail', power: 'second', name: '두 붓', desc: '두 번째 손과 커서 사이에 줄이 이어져, 줄에 닿은 적을 계속 칩니다. 줄을 휘둘러 쓸어 담으세요' },
];

export const awakenOf = (id) => [...AWAKENS, ...BIG_AWAKENS].find((a) => a.id === id);

const HAND_NAME = { bolt: '번개', gaze: '응시', trail: '자취' };
const ICE = 0x8fd8ff;
const shardGeo = new THREE.OctahedronGeometry(0.24);
const sparkGeo = new THREE.SphereGeometry(0.17, 8, 6);

export class Awaken {
  constructor(g) {
    this.g = g;
    this.id = null;
    this.offered = []; // 밤마다 내놓은 권능
    this.stats = { hits: 0, day: null };
    this.sparks = [];
    this.shards = [];
    this.walls = [];
    this.ropeTimer = 0;
    this.form = null; // 큰 각성: 갈아 끼운 손
    this.move = { before: { time: 0, dist: 0, still: 0 }, after: { time: 0, dist: 0, still: 0 } };
  }

  get on() { return !!this.g.p.awaken; }

  is(id) { return this.id === id; }

  // 쓸기와 손의 성질을 갈아 끼웠는가
  get replaces() { return !!this.form && !this.g.p.awakenStack; }

  pairs() {
    const { p } = this.g;
    return (p.bigAwaken ? BIG_AWAKENS : AWAKENS).filter((a) => a.hand === p.hand && (!p.bigAwaken || (p.bigPairs > 1 ? !a.old : a.first)));
  }

  ready() { return this.pairs().filter((a) => this.g.powers.has(a.power)); }

  // ---------- 고르기 ----------
  // 짝 권능은 첫날 하나, 둘째 날 다른 하나가 나온다. 셋째 날까지 없으면 둘 다 나온다.
  roll() {
    const g = this.g;
    const take = (list) => list.splice(Math.floor(g.rng() * list.length), 1)[0];
    const pairIds = this.pairs().map((a) => a.power);
    // 각성한 뒤에는 짝 권능도 보통 권능처럼 섞여 나온다.
    const missing = this.id ? [] : pairIds.filter((id) => !g.powers.has(id));
    const unseen = missing.filter((id) => !this.offered.flat().includes(id));
    let out = [];
    if (g.p.bigPairs > 1) {
      // 짝 둘이 저마다 한 번씩 나온다. 같은 날 나오면 하나만 얻을 수 있다.
      const pd = g.p.powerDays;
      // MVP: 짝은 처음 세 번의 권능 날 가운데 하루씩 나오고, 그 뒤로는 못 얻은 짝이 권능 날마다 나온다.
      this.pairDays ??= pairIds.map(() => (pd ? pd[Math.floor(g.rng() * Math.min(3, pd.length))] : 1 + Math.floor(g.rng() * g.p.awakenDay)));
      out = missing.filter((id) => this.pairDays[pairIds.indexOf(id)] === g.day || (pd && g.day > pd[Math.min(2, pd.length - 1)]));
    } else if (g.p.bigAwaken) {
      // 짝이 하나뿐이다. 세 번 가운데 한 번만 나온다.
      this.pairDay ??= 1 + Math.floor(g.rng() * g.p.awakenDay);
      if (g.day === this.pairDay) out = [...missing];
    } else if (g.day >= g.p.awakenDay && missing.length === pairIds.length) out = [...missing];
    else if (unseen.length) out = [take([...unseen])];
    const rest = POWERS.filter((x) => g.p.powerPool.includes(x.id) && (this.id || !pairIds.includes(x.id)) && !g.powers.has(x.id)).map((x) => x.id);
    while (out.length < 3 && rest.length) out.push(take(rest));
    const ids = [];
    while (out.length) ids.push(take(out));
    this.offered.push(ids);
    g.metrics.log(g.t, 'powerChoices', { day: g.day, ids });
    return ids.map((id) => {
      const base = POWERS.find((x) => x.id === id);
      const pair = this.pairs().find((a) => a.power === id);
      const seen = pair && (g.p.bigPairs > 1 || loadSeen().includes(pair.id));
      return {
        ...base,
        desc: id === 'judge' && g.p.judgeTouch ? '4초마다, 손길이 짚은 가장 단단한 적에게 벼락이 떨어집니다 (손길 피해 8배)' : base.desc,
        pair: pair ? `${HAND_NAME[g.p.hand]}와 어울림 · 각성 ${seen ? `「${pair.name}」: ${pair.desc}` : '「???」'}` : '',
        apply: () => g.powers.gain(id),
      };
    });
  }

  // 정해진 새벽에 각성한다. 짝이 둘 다 있으면 하나를 고른다.
  dawn(next) {
    const g = this.g;
    // MVP: 각성 준비 노드를 샀고 짝 권능이 있으면 어느 새벽이든 각성한다.
    const due = g.p.mvpTree ? g.lv('ready') > 0 && this.ready().length > 0 : g.day === g.p.awakenDay;
    if (!this.on || !due || this.id || this.declinedDay === g.day) { next(); return; }
    const list = this.ready();
    if (!list.length) {
      g.metrics.log(g.t, 'awaken', { id: null });
      g.ui.banner('각성하지 못했습니다', '이 손과 어울리는 권능이 없습니다');
      next();
      return;
    }
    this.could = list.map((a) => a.id);
    g.ui.openAwaken(list, (a) => {
      if (!a) { this.declinedDay = g.day; g.metrics.log(g.t, 'awaken', { id: null, kept: true }); next(); return; }
      this.gain(a.id);
      if (this.form && !g.botUsed) g.ui.awakenCut(a, next);
      else next();
    });
  }

  gain(id) {
    const g = this.g;
    const a = awakenOf(id);
    this.id = id;
    this.stats.day = g.day;
    if (!g.botUsed) markSeen(id);
    g.metrics.log(g.t, 'awaken', { id });
    if (g.p.bigAwaken) this.change(a);
    else g.ui.banner(`각성 · ${a.name}`, a.desc);
    g.juice.burstAt(g.cursor.pos, 4, 40, 0xffd166);
    sfx.awaken();
    if (id === 'twoEyes') this.eye = g.hands.makeGazeMesh();
    if (id === 'twoBrush') this.makeRope();
  }

  // 큰 각성: 손을 갈아 끼우고 온 화면의 빛깔을 바꾼다.
  change(a) {
    const { g } = this;
    if (!g.p.awakenStack) g.hands.sleep();
    this.form = makeForm(g, a.id);
    g.ui.el.querySelector('.hint').innerHTML = `<b>${a.name}</b><br>${a.desc.split('. ').join('<br>')}<br>건물은 손을 올려 두면 고쳐집니다`;
    g.world.bgNight.set(a.sky[0]);
    g.world.bgDay.set(a.sky[0]).lerp(new THREE.Color(0x1d2536), 0.4);
    g.world.groundNight.set(a.sky[1]);
    g.world.groundDay.set(a.sky[1]).lerp(new THREE.Color(0x3f4c36), 0.4);
  }

  // 갈아 끼운 손에서도 건물 수리와, 손길을 쓰는 권능은 이어진다.
  pulse() {
    const { g } = this;
    const c = g.cursor.pos;
    for (const b of g.buildings) {
      if (b.built && b.hp < b.maxHp - 0.01 && Math.hypot(b.pos.x - c.x, b.pos.z - c.z) - b.radius <= g.s.radius) g.interact(b, 'player', g.s.power);
    }
    g.powers.onTouch(c);
  }

  // 각성 앞뒤로 커서가 어떻게 움직였나(밤만)
  track(dt) {
    const { g } = this;
    const c = g.cursor.pos;
    const last = this.lastPos;
    this.lastPos = { x: c.x, z: c.z };
    if (!last || g.phase !== 'night' || !g.world.pointerInside) return;
    const d = Math.hypot(c.x - last.x, c.z - last.z);
    const m = this.move[this.id ? 'after' : 'before'];
    m.time += dt;
    m.dist += d;
    if (d / dt < 1.5) m.still += dt;
  }

  // 결과 기록
  report() {
    const pack = (m) => ({ time: Math.round(m.time * 10) / 10, perMin: m.time ? Math.round((m.dist / m.time) * 60) : 0, still: m.time ? Math.round((m.still / m.time) * 100) / 100 : 0 });
    return { id: this.id, offered: this.offered, hits: this.stats.hits, pairDay: this.pairDay, pairDays: this.pairDays, could: this.could, before: pack(this.move.before), after: pack(this.move.after), form: this.form ? { ...this.form.stats } : undefined };
  }

  // ---------- 매 순간 ----------
  update(dt) {
    if (!this.on) return;
    this.track(dt);
    if (!this.id) return;
    if (this.form) { this.form.update(dt); return; }
    const inside = this.g.world.pointerInside;
    if (this.is('storm')) this.updateStorm(dt, inside);
    if (this.is('frostEye')) this.updateFrost(dt, inside);
    if (this.is('twoBrush')) this.updateRope(dt, inside);
    if (this.walls.length) this.updateWalls();
  }

  visuals(dt) {
    this.form?.visuals(dt);
    if (this.is('storm')) this.showStorm();
    if (this.is('frostEye')) this.showFrozen();
    if (this.eye) this.g.hands.showGazeAt(this.eye, this.g.powers.hand.pos);
    if (this.rope) this.showRope();
  }

  note(n = 1) { this.stats.hits += n; }

  // ---------- 폭풍의 눈 ----------
  // 번개가 닿을 때마다 불티가 하나 커서에 붙는다(최대 8). 가득 차면 가장 오래된 것이 다시 살아난다.
  onBolt() {
    if (!this.is('storm')) return;
    const { g } = this;
    const until = g.t + g.p.stormLife;
    if (this.sparks.length < g.p.stormMax) {
      const mesh = new THREE.Mesh(sparkGeo, new THREE.MeshBasicMaterial({ color: 0xcdeeff }));
      g.scene.add(mesh);
      this.sparks.push({ until, cd: g.rng() * 0.4, mesh });
      return;
    }
    this.sparks.reduce((a, b) => (b.until < a.until ? b : a)).until = until;
  }

  sparkPos(i) {
    const c = this.g.cursor.pos;
    const a = this.g.t * 4 + (i / Math.max(1, this.sparks.length)) * Math.PI * 2;
    return new THREE.Vector3(c.x + Math.cos(a) * this.g.s.radius * 0.8, 1, c.z + Math.sin(a) * this.g.s.radius * 0.8);
  }

  updateStorm(dt, inside) {
    const { g } = this;
    this.sparks = this.sparks.filter((s) => { if (s.until > g.t) return true; g.scene.remove(s.mesh); return false; });
    if (!inside) return;
    const c = g.cursor.pos;
    this.sparks.forEach((s, i) => {
      s.cd -= dt;
      if (s.cd > 0) return;
      const near = g.enemies.filter((e) => Math.hypot(e.pos.x - c.x, e.pos.z - c.z) - e.radius <= g.s.radius * g.p.stormRange);
      if (!near.length) return;
      const e = near[(i + Math.floor(g.t * 5)) % near.length];
      s.cd = g.p.stormEvery;
      this.note();
      g.addEffect(M.bolt(this.sparkPos(i), e.pos, 0xcdeeff, 0.09), 0.18, 'bolt');
      sfx.zap();
      g.hands.strike(e, g.p.stormPower);
    });
  }

  showStorm() {
    this.sparks.forEach((s, i) => {
      s.mesh.position.copy(this.sparkPos(i));
      s.mesh.scale.setScalar(0.8 + 0.4 * Math.sin(this.g.t * 20 + i));
      s.mesh.visible = this.g.world.pointerInside;
    });
  }

  // ---------- 낙뢰 ----------
  // 번개가 더 튀지 못하는 자리에 떨어진다.
  onBoltEnd(pos, w) {
    if (!this.is('fall') || w.kind !== 'enemy') return;
    const { g } = this;
    const r = g.p.fallRadius;
    g.addEffect(M.beam(pos.clone().setY(26), pos.clone().setY(0.2), 0xfff2b0), 0.35);
    g.addEffect(M.bolt(new THREE.Vector3(pos.x - 0.6, 1, pos.z - 0.6), pos, 0xfff2b0, 0.3), 0.25, 'bolt');
    g.juice.ring(pos, r, 0xfff2b0, 0.4);
    g.juice.burstAt(pos, r, 12, 0xfff2b0);
    g.world.addShake(0.18);
    sfx.thunder();
    for (const e of [...g.enemies]) {
      if (e.dead || Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) - e.radius > r) continue;
      this.note();
      g.chain.hitEnemy(e, { ...w, dmg: g.chain.base('enemy') * g.p.fallPower });
    }
  }

  // ---------- 응시의 각성 ----------
  onGaze(full, k) {
    const { g } = this;
    if (this.is('twoEyes')) {
      const h = g.powers.hand.pos;
      this.note(g.hands.explode(h.x, h.z, full, k));
    }
    if (!this.is('frostEye') || !full) return;
    const z = g.hands.gaze;
    for (const e of g.enemies) if (Math.hypot(e.pos.x - z.x, e.pos.z - z.z) <= this.freezeRadius()) e.frozenUntil = g.t + 0.8;
    const n = g.p.shardCount;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const mesh = new THREE.Mesh(shardGeo, new THREE.MeshBasicMaterial({ color: ICE }));
      g.scene.add(mesh);
      this.shards.push({ x: z.x, z: z.z, dx: Math.cos(a), dz: Math.sin(a), left: g.p.shardRange, hit: new Set(), pierce: 2, mesh });
    }
    sfx.ice();
  }

  freezeRadius() { return this.g.hands.gazeRadius() * this.g.p.freezeRadius; }

  updateFrost(dt, inside) {
    const { g } = this;
    const z = g.hands.gaze;
    if (inside && z.t > 0.25 && z.t <= g.p.gazeTo) {
      for (const e of g.enemies) if (Math.hypot(e.pos.x - z.x, e.pos.z - z.z) - e.radius <= this.freezeRadius()) e.frozenUntil = Math.max(e.frozenUntil || 0, g.t + 0.15);
    }
    for (const s of this.shards) {
      const step = 18 * dt;
      s.x += s.dx * step;
      s.z += s.dz * step;
      s.left -= step;
      for (const e of [...g.enemies]) {
        if (e.dead || s.hit.has(e) || Math.hypot(e.pos.x - s.x, e.pos.z - s.z) > e.radius + 0.45) continue;
        s.hit.add(e);
        this.note();
        g.hands.strike(e, g.p.shardPower);
        if (--s.pierce <= 0) { s.left = 0; break; }
      }
      s.mesh.position.set(s.x, 0.7, s.z);
      s.mesh.rotation.y += dt * 14;
    }
    this.shards = this.shards.filter((s) => { if (s.left > 0) return true; g.scene.remove(s.mesh); return false; });
  }

  frozen(e) { return e.frozenUntil > this.g.t || !!this.form?.holds(e) || e.flung - 0.6 > this.g.t; }

  showFrozen() {
    for (const e of this.g.enemies) {
      const on = this.frozen(e);
      if (on === !!e.iced) continue;
      e.iced = on;
      e.mesh.children[0].material.emissive.set(on ? 0x2f86d8 : 0x3a0610);
    }
  }

  // ---------- 얼음 담 ----------
  onLoop(poly) {
    if (!this.is('iceWall')) return;
    const { g } = this;
    while (this.walls.length >= g.p.wallMax) this.dropWall(this.walls[0]);
    const cx = poly.reduce((a, q) => a + q.x, 0) / poly.length;
    const cz = poly.reduce((a, q) => a + q.z, 0) / poly.length;
    const r = Math.max(...poly.map((q) => Math.hypot(q.x - cx, q.z - cz)));
    const v = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      for (const [q, y] of [[a, 0], [b, 0], [a, 1.1], [b, 0], [b, 1.1], [a, 1.1]]) v.push(q.x, y, q.z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: ICE, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    g.scene.add(mesh);
    this.walls.push({ poly: poly.map((q) => ({ x: q.x, z: q.z })), cx, cz, r, until: g.t + g.p.wallLife, mesh });
    sfx.ice();
  }

  dropWall(w) {
    this.g.scene.remove(w.mesh);
    w.mesh.geometry.dispose();
    this.walls.splice(this.walls.indexOf(w), 1);
  }

  updateWalls() {
    for (const w of [...this.walls]) {
      const left = w.until - this.g.t;
      if (left <= 0) this.dropWall(w);
      else w.mesh.material.opacity = 0.6 * Math.min(1, left / 1.2);
    }
  }

  within(w, x, z) { return Math.hypot(x - w.cx, z - w.cz) <= w.r && insidePoly({ x, z }, w.poly); }

  // 담을 넘으려는 움직임이면 true
  blocks(e, ox, oz, x, z) { return this.form?.blocks ? this.form.blocks(e, ox, oz, x, z) : this.walls.some((w) => this.within(w, ox, oz) !== this.within(w, x, z)); }

  // 갇힌 적은 더 다친다
  vuln(e) { return e.kind === 'enemy' && this.walls.some((w) => this.within(w, e.pos.x, e.pos.z)) ? this.g.p.wallVuln : 1; }

  // ---------- 두 번째 손을 쓰는 각성 ----------
  // 두 번째 손의 움직임을 맡으면 true
  moveHand(h, dt) {
    const { g } = this;
    if (this.form?.handPos) { h.pos.copy(this.form.handPos()); return true; } // 낫의 끝, 먼 쪽 눈
    if (this.is('twoEyes') && g.hands.gaze.t > 0.25) return true; // 함께 멈춘다
    if (!this.is('twoEyes') && !this.is('twoBrush')) return false;
    // 커서와 겹치지 않게, 커서에서 떨어진 무리 가운데 가장 빽빽한 곳으로 간다.
    const c = g.cursor.pos;
    const far = g.enemies.filter((e) => Math.hypot(e.pos.x - c.x, e.pos.z - c.z) > 4.5);
    const list = far.length ? far : g.enemies;
    let best = null;
    let bestN = -1;
    for (const e of list) {
      const n = list.filter((o) => Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 4).length - Math.hypot(e.pos.x - h.pos.x, e.pos.z - h.pos.z) * 0.1;
      if (n > bestN) { bestN = n; best = e; }
    }
    if (best) g.moveTo({ pos: h.pos, mesh: h.ring }, best.pos, 0.4, 9, dt);
    return true;
  }

  // ---------- 두 붓 ----------
  makeRope() {
    this.rope = new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 1), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.g.scene.add(this.rope);
  }

  ropeEnds() {
    const a = this.g.cursor.pos;
    const b = this.g.powers.hand.pos;
    return { a, b, len: Math.hypot(a.x - b.x, a.z - b.z) };
  }

  updateRope(dt, inside) {
    const { g } = this;
    this.ropeTimer -= dt;
    const { a, b, len } = this.ropeEnds();
    if (!inside || this.ropeTimer > 0 || len > g.p.ropeMax) return;
    this.ropeTimer = 0.08;
    for (const e of [...g.enemies]) {
      if ((e.ropeAt ?? -9) + g.p.ropeEvery > g.t) continue;
      if (distToSegment(e.pos, a, b) - e.radius > g.p.ropeWidth) continue;
      e.ropeAt = g.t;
      this.note();
      sfx.zap();
      g.hands.strike(e, g.p.ropePower);
    }
  }

  showRope() {
    const { a, b, len } = this.ropeEnds();
    const on = this.g.world.pointerInside && len <= this.g.p.ropeMax && len > 0.2;
    this.rope.visible = on;
    if (!on) return;
    this.rope.position.set((a.x + b.x) / 2, 0.5, (a.z + b.z) / 2);
    this.rope.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    this.rope.scale.set(len, 1, this.g.p.ropeWidth * (0.8 + 0.2 * Math.sin(this.g.t * 18)));
  }
}

function insidePoly(pos, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > pos.z !== b.z > pos.z && pos.x < ((b.x - a.x) * (pos.z - a.z)) / (b.z - a.z) + a.x) hit = !hit;
  }
  return hit;
}

function distToSegment(pos, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const k = Math.max(0, Math.min(1, ((pos.x - a.x) * dx + (pos.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(pos.x - a.x - dx * k, pos.z - a.z - dz * k);
}
