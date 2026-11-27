import * as THREE from 'three';
import * as M from './meshes.js';
import * as sfx from './sfx.js';
import { flat, gap, glow, Speed, distToSegment, insidePoly } from './bigutil.js';
import { Fall, TwinEyes, IceWall, Lasso, RimeTrail } from './bigmore.js';

// 큰 각성(P11b): 각성하면 쓸기와 손의 성질을 모두 내려놓고 새 손으로 갈아 끼운다.
// 건물 수리와 손길을 쓰는 권능만 Awaken.pulse가 이어 준다.
export const BIG_AWAKENS = [
  {
    id: 'bigStorm', first: true, hand: 'bolt', power: 'pull', name: '폭풍의 눈', sky: [0x0e0d2a, 0x2c3168],
    desc: '손이 회오리가 됩니다. 쓸어도 때리지 않습니다. 닿은 적을 빨아들여 물고 다니고, 많이 물수록 안에서 번개가 자주 칩니다. 커서를 획 휘두르면 문 적을 내던집니다',
  },
  {
    id: 'bigIce', first: true, hand: 'gaze', power: 'frost', name: '얼어붙은 눈', sky: [0x081c28, 0x2c5568],
    desc: '멈춰도 터지지 않습니다. 멈추면 서리가 퍼져 닿은 적이 얼음상이 됩니다. 천천히 다니면 깨지지 않고, 빠르게 그으면 깨지며 옆의 얼음상까지 줄줄이 깨집니다. 이어질수록 셉니다',
  },
  {
    id: 'bigScythe', first: true, old: true, hand: 'trail', power: 'second', name: '두 붓', sky: [0x150d20, 0x4c3c5c],
    desc: '길도 고리도 사라집니다. 커서와 무거운 손이 낫으로 이어집니다. 자루가 아니라 바깥쪽 날이 벱니다. 크게 돌려 끝이 따라 돌수록 셉니다. 날의 빛이 곧 세기입니다(붉으면 약하고 희면 셉니다). 잔떨림은 힘이 없으니 박자를 타세요',
  },
  {
    id: 'bigLasso', hand: 'trail', power: 'second', name: '올가미', sky: [0x1e1408, 0x8a6a40],
    desc: '길도 고리도 사라지고, 두 번째 손이 커서 둘레를 저절로 빠르게 돌며 줄을 감습니다. 원 안의 적은 한 바퀴마다 한 겹씩 묶여 움직이지 못합니다(세 겹까지). 커서를 바깥 흰 선 너머로 휙 빼면(또는 왼쪽 버튼을 누르면) 줄이 조여 묶인 적을 한꺼번에 으스러뜨립니다. 많이, 여러 겹 감을수록 셉니다. 원은 커서를 따라오니 무리 위에 올려 두고 기다리기만 하세요',
  },
  {
    id: 'bigRime', hand: 'trail', power: 'frost', name: '서리 자취', sky: [0x0a1726, 0x4f8098],
    desc: '고리는 사라지고 지나간 자리에 얼음이 깔립니다. 얼음 위의 적은 냉기가 쌓일수록 점점 느려지고, 냉기가 가득 차면 얼어 터지며 둘레의 적에게 냉기를 옮깁니다. 같은 자리를 다시 지나면 얼음이 두꺼워져 냉기가 빨리 쌓입니다. 무리 앞에 길게 깔고 두어 번 문지르세요',
  },
  {
    id: 'bigFall', hand: 'bolt', power: 'judge', name: '낙뢰', sky: [0x1a170c, 0x8f8650],
    desc: '손이 먹구름이 됩니다. 쓸어도 때리지 않고 적에게 표식만 찍습니다. 멈추면 찍은 적 모두에게 벼락이 한꺼번에 떨어집니다. 많이 찍을수록 한 발 한 발이 셉니다. 표식은 오래가지 않으니 돌아다니며 찍고 멈춰 내리치세요',
  },
  {
    id: 'bigEyes', hand: 'gaze', power: 'second', name: '두 눈', sky: [0x24101a, 0x9c4f5a],
    desc: '멈춰도 터지지 않고 그 자리에 눈이 남습니다. 다른 곳에 또 멈추면 두 눈 사이로 빛줄기가 그어져 닿은 적을 벱니다. 빛줄기는 남아서 지나는 적을 태웁니다. 짧을수록 뜨겁습니다. 눈은 둘까지이니 멈추는 자리를 이어 선을 그으세요',
  },
  {
    id: 'bigWall', old: true, hand: 'trail', power: 'frost', name: '얼음 담', sky: [0x0a1726, 0x4f8098],
    desc: '고리는 사라지고 천천히 지나간 자리에 얼음벽이 섭니다. 빠르게 움직이면 벽이 서지 않습니다. 적은 벽을 넘지 못합니다. 선 벽에 다시 닿으면 지나가는 쪽으로 와르르 무너져 그쪽의 적을 덮칩니다. 얼음은 커서 둘레 조각만큼만 있고, 무너뜨리거나 녹으면 다시 찹니다',
  },
];

const STORM = 0xa9c8ff;
const ICE = 0x9fe4ff;
const BLADE = 0xffc46b;
const ice = { geo: new THREE.IcosahedronGeometry(0.82, 0) };

// ---------- 폭풍의 눈 ----------
class Storm {
  constructor(g) {
    this.g = g;
    this.speed = new Speed(g);
    this.c = flat(g.cursor.pos);
    this.held = [];
    this.thrown = [];
    this.boltAt = 0;
    this.restAt = 0;
    this.stats = { caught: 0, throws: 0, thrown: 0, best: 0, bolts: 0, landHits: 0 };
    this.build();
  }

  weightOf(e) { return e.elite ? 3 : 1; }

  weight() { return this.held.reduce((a, h) => a + this.weightOf(h.e), 0); }

  radius() { return this.g.s.radius * this.g.p.vortexRadius; }

  holds(e) { return !!e.inStorm; }

  update(dt) {
    const { g } = this;
    const p = g.p;
    this.speed.update(dt);
    this.held = this.held.filter((h) => !h.e.dead);
    this.updateThrown(dt);
    if (!g.world.pointerInside) { this.release(); return; }
    // 많이 물수록 무거워 천천히 따라온다.
    const load = Math.min(1, this.weight() / p.vortexCap);
    const d = gap(g.cursor.pos, this.c);
    const step = Math.min(d, p.vortexSpeed * (1 - 0.55 * load) * dt);
    if (d > 0.001) {
      this.c.x += ((g.cursor.pos.x - this.c.x) / d) * step;
      this.c.z += ((g.cursor.pos.z - this.c.z) / d) * step;
    }
    if (g.t > this.restAt) this.catchAll();
    const lim = g.world.half - 0.6;
    for (const h of this.held) {
      h.a += (5.2 - h.r * 0.5) * dt;
      h.y += (h.top - h.y) * Math.min(1, dt * 4);
      const k = 1 - Math.exp(-dt * 9);
      h.e.pos.x = THREE.MathUtils.clamp(h.e.pos.x + (this.c.x + Math.cos(h.a) * h.r - h.e.pos.x) * k, -lim, lim);
      h.e.pos.z = THREE.MathUtils.clamp(h.e.pos.z + (this.c.z + Math.sin(h.a) * h.r - h.e.pos.z) * k, -lim, lim);
    }
    this.stats.best = Math.max(this.stats.best, this.held.length);
    this.updateBolts(dt);
    if (this.weight() >= p.flingMin && this.speed.len >= p.flingSpeed) this.fling();
  }

  catchAll() {
    const { g } = this;
    const r = this.radius();
    let w = this.weight();
    for (const e of g.enemies) {
      if (e.inStorm || e.flung > g.t || w + this.weightOf(e) > g.p.vortexCap) continue;
      if (gap(e.pos, this.c) - e.radius > r) continue;
      e.inStorm = true;
      w += this.weightOf(e);
      const i = this.held.length;
      this.held.push({ e, a: Math.atan2(e.pos.z - this.c.z, e.pos.x - this.c.x), r: r * (0.35 + 0.5 * ((i * 0.618) % 1)), y: 0, top: 0.5 + ((i * 0.382) % 1) * 2.6 });
      this.stats.caught++;
      g.juice.burstAt(e.pos, 0.8, 4, STORM);
      sfx.swoop();
    }
  }

  // 물린 적들 사이로만 번개가 친다. 많이 물수록 잦다.
  updateBolts(dt) {
    const { g } = this;
    const p = g.p;
    if (!this.held.length) { this.boltAt = p.vortexEvery; return; }
    this.boltAt -= dt * (1 + p.vortexRush * this.held.length);
    if (this.boltAt > 0) return;
    this.boltAt = p.vortexEvery;
    const left = this.held.map((h) => h.e);
    let from = left.splice(Math.floor(g.rng() * left.length), 1)[0];
    let pos = new THREE.Vector3(this.c.x, 3, this.c.z);
    for (let i = 0; i < p.vortexLinks && from; i++) {
      const at = from.pos.clone();
      g.addEffect(M.bolt(pos, at, 0xe4efff, 0.14), 0.22, 'bolt');
      this.stats.bolts++;
      g.awaken.note();
      g.hands.strike(from, p.vortexPower);
      pos = at;
      const near = left.sort((a, b) => gap(a.pos, at) - gap(b.pos, at)).shift();
      from = near;
    }
    sfx.zap();
  }

  release() {
    for (const h of this.held) h.e.inStorm = false;
    this.held = [];
  }

  fling() {
    const { g } = this;
    const p = g.p;
    const v = this.speed.len;
    const dx = this.speed.x / v;
    const dz = this.speed.z / v;
    const shared = new Map(); // 한 번 던질 때 같은 적이 너무 여러 번 맞지 않게 센다
    for (const h of this.held) {
      const side = (g.rng() * 2 - 1) * 6;
      const run = p.flingThrow * (0.8 + g.rng() * 0.4);
      h.e.inStorm = false;
      h.e.flung = g.t + 1.2;
      this.thrown.push({ e: h.e, vx: dx * run - dz * side, vz: dz * run + dx * side, y: h.y, age: 0, shared });
    }
    this.stats.throws++;
    this.stats.thrown += this.held.length;
    g.ui.combo({ label: '내던짐', count: this.held.length });
    this.held = [];
    this.restAt = g.t + 0.5;
    g.world.addShake(0.35);
    sfx.fling();
  }

  updateThrown(dt) {
    const { g } = this;
    const lim = g.world.half - 0.6;
    for (const q of this.thrown) {
      q.age += dt;
      q.e.pos.x = THREE.MathUtils.clamp(q.e.pos.x + q.vx * dt, -lim, lim);
      q.e.pos.z = THREE.MathUtils.clamp(q.e.pos.z + q.vz * dt, -lim, lim);
    }
    const done = this.thrown.filter((q) => q.age >= g.p.flingTime || q.e.dead);
    if (!done.length) return;
    this.thrown = this.thrown.filter((q) => !done.includes(q));
    for (const q of done) this.land(q);
  }

  land(q) {
    const { g } = this;
    const p = g.p;
    if (q.e.dead) return;
    const pos = flat(q.e.pos);
    g.juice.ring(pos, p.flingRadius, STORM, 0.35);
    g.juice.burstAt(pos, p.flingRadius, 8, 0xe4efff);
    g.addEffect(M.beam(pos.clone().setY(18), pos.clone().setY(0.2), 0xe4efff), 0.25);
    g.world.addShake(0.1);
    sfx.thunder();
    q.e.frozenUntil = g.t + 0.7;
    g.awaken.note();
    g.hands.strike(q.e, p.flingPower);
    for (const e of [...g.enemies]) {
      if (e === q.e || e.dead || e.inStorm || gap(e.pos, pos) - e.radius > p.flingRadius) continue;
      const n = q.shared.get(e) || 0;
      if (n >= 3) continue;
      q.shared.set(e, n + 1);
      this.stats.landHits++;
      g.hands.strike(e, p.flingSplash);
    }
  }

  build() {
    this.group = new THREE.Group();
    this.arcs = [];
    for (let i = 0; i < 9; i++) {
      const k = i / 8;
      const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035 + 0.02 * (1 - k), 5, 40, Math.PI * (0.9 + 0.5 * ((i * 0.618) % 1))), glow(i % 3 ? 0x7f9fe0 : 0xe4efff, 0.5));
      m.rotation.x = Math.PI / 2;
      m.position.y = 0.15 + k * 5.2;
      m.userData = { k, spin: 4.5 + (1 - k) * 4 + (i % 2) };
      this.group.add(m);
      this.arcs.push(m);
    }
    this.disk = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0x0a0f2a, transparent: true, opacity: 0.55, depthWrite: false }));
    this.disk.rotation.x = -Math.PI / 2;
    this.disk.position.y = 0.05;
    this.rim = new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 64), glow(STORM, 0.8));
    this.rim.rotation.x = -Math.PI / 2;
    this.rim.position.y = 0.07;
    this.group.add(this.disk, this.rim);
    this.g.scene.add(this.group);
  }

  visuals(dt) {
    const { g } = this;
    this.group.visible = g.world.pointerInside;
    this.group.position.set(this.c.x, 0, this.c.z);
    const r = this.radius();
    const load = Math.min(1, this.weight() / g.p.vortexCap);
    for (const m of this.arcs) {
      const { k, spin } = m.userData;
      m.rotation.z -= spin * dt;
      m.scale.setScalar(r * (0.4 + 0.75 * k) * (1 + 0.04 * Math.sin(g.t * 7 + k * 9)));
      m.position.x = Math.sin(g.t * 3 + k * 4) * 0.35 * k - (this.speed.x / 60) * k;
      m.position.z = Math.cos(g.t * 2.6 + k * 4) * 0.35 * k - (this.speed.z / 60) * k;
      m.material.opacity = 0.3 + 0.35 * load;
    }
    this.disk.scale.setScalar(r);
    this.rim.scale.setScalar(r);
    this.rim.material.color.set(load >= 1 ? 0xffd166 : STORM);
    for (const h of this.held) h.e.mesh.position.y = h.y;
    for (const q of this.thrown) {
      const k = Math.min(1, q.age / g.p.flingTime);
      q.e.mesh.position.y = q.y * (1 - k) + Math.sin(Math.PI * k) * 2.2;
    }
  }
}

// ---------- 얼어붙은 눈 ----------
class IceEye {
  constructor(g) {
    this.g = g;
    this.speed = new Speed(g);
    this.at = flat(g.cursor.pos);
    this.still = 0;
    this.ring = 0;
    this.statues = [];
    this.queue = [];
    this.stats = { frozen: 0, shattered: 0, chains: 0, best: 0, melted: 0 };
    this.build();
  }

  holds(e) { return !!e.statue; }

  full() { return this.g.s.radius * this.g.p.frostRadius; }

  reach() { return this.full() * THREE.MathUtils.clamp((this.still - 0.15) / this.g.p.frostFill, 0, 1); }

  update(dt) {
    const { g } = this;
    this.speed.update(dt);
    this.clean();
    this.updateQueue();
    if (!g.world.pointerInside) { this.still = 0; return; }
    if (this.speed.len >= g.p.cutSpeed) this.cut();
    if (gap(g.cursor.pos, this.at) > g.p.frostStill) {
      this.at = flat(g.cursor.pos);
      this.still = 0;
      this.ring = 0;
      return;
    }
    this.still += dt;
    const step = Math.floor(this.still / 0.25);
    if (step > this.ring && step <= 5) { this.ring = step; sfx.gazeTick(step); }
    const r = this.reach();
    if (r <= 0) return;
    for (const e of g.enemies) {
      if (e.statue || e.wet > g.t || gap(e.pos, this.at) - e.radius > r) continue;
      this.freeze(e);
    }
  }

  freeze(e) {
    const { g } = this;
    e.statue = g.t + g.p.statueLife;
    const mesh = new THREE.Mesh(ice.geo, new THREE.MeshStandardMaterial({ color: ICE, emissive: 0x2f86d8, emissiveIntensity: 0.55, transparent: true, opacity: 0.6, roughness: 0.15, flatShading: true }));
    mesh.position.set(e.pos.x, 0.65 * e.scale, e.pos.z);
    mesh.rotation.y = g.rng() * 6;
    mesh.scale.setScalar(e.scale);
    g.scene.add(mesh);
    this.statues.push({ e, mesh, born: g.t });
    this.stats.frozen++;
    g.juice.burstAt(e.pos, 0.9, 5, ICE);
    sfx.freeze();
  }

  thaw(s) {
    this.g.scene.remove(s.mesh);
    s.mesh.material.dispose();
    s.e.statue = 0;
    this.statues.splice(this.statues.indexOf(s), 1);
  }

  clean() {
    const { g } = this;
    for (const s of [...this.statues]) {
      if (s.e.dead) { this.thaw(s); continue; }
      if (s.e.statue > g.t || s.queued) continue;
      this.stats.melted++;
      s.e.wet = g.t + 1.5; // 녹자마자 다시 얼지는 않는다
      this.thaw(s);
    }
  }

  // 빠르게 그은 길에 닿은 얼음상이 깨진다.
  cut() {
    const { g } = this;
    const a = this.speed.from;
    const b = g.cursor.pos;
    for (const s of this.statues) {
      if (s.queued || distToSegment(s.e.pos, a, b) - s.e.radius > g.p.cutWidth) continue;
      s.queued = true;
      const chain = { label: '깨짐', count: 0 };
      this.queue.push({ s, at: g.t, chain });
    }
  }

  updateQueue() {
    const { g } = this;
    const due = this.queue.filter((q) => q.at <= g.t);
    if (!due.length) return;
    this.queue = this.queue.filter((q) => q.at > g.t);
    for (const q of due) if (this.statues.includes(q.s)) this.shatter(q);
  }

  shatter({ s, chain }) {
    const { g } = this;
    const p = g.p;
    const pos = flat(s.e.pos);
    chain.count++;
    if (chain.count === 2) this.stats.chains++;
    this.stats.best = Math.max(this.stats.best, chain.count);
    this.stats.shattered++;
    this.thaw(s);
    s.e.frozenUntil = g.t + 0.4;
    s.e.wet = g.t + 1;
    g.juice.ring(pos, p.shatterRange, ICE, 0.3);
    g.juice.burstAt(pos, 2.2, 14, 0xe8fbff);
    g.world.addShake(Math.min(0.3, 0.08 + chain.count * 0.02));
    sfx.shatter(chain.count);
    if (chain.count >= 3) g.ui.combo(chain);
    g.awaken.note();
    // 이어질수록 세다.
    g.hands.strike(s.e, Math.min(p.shatterMax, p.shatterPower + p.shatterGrow * (chain.count - 1)));
    for (const o of this.statues) {
      if (o.queued || gap(o.e.pos, pos) - o.e.radius > p.shatterRange) continue;
      o.queued = true;
      this.queue.push({ s: o, at: g.t + 0.08, chain });
    }
    for (const e of [...g.enemies]) {
      if (e === s.e || e.dead || e.statue || gap(e.pos, pos) - e.radius > p.shatterRange * 0.7) continue;
      g.hands.strike(e, p.shatterSplash);
    }
  }

  build() {
    const mk = (geo, mat, y) => {
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      this.g.scene.add(m);
      return m;
    };
    this.frost = mk(new THREE.CircleGeometry(1, 64), glow(ICE, 0.26), 0.05);
    this.rim = mk(new THREE.RingGeometry(0.96, 1, 48), glow(0xffffff, 0.9), 0.08);
    this.bound = mk(new THREE.RingGeometry(0.985, 1, 64), glow(ICE, 0.35), 0.06);
    // 떠 있는 눈: 빠르면 칼날처럼 길어진다.
    this.eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.55), new THREE.MeshBasicMaterial({ color: 0xdff6ff, transparent: true, opacity: 0.9 }));
    this.g.scene.add(this.eye);
    this.blade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glow(0xe8fbff, 0.8));
    this.blade.rotation.x = -Math.PI / 2;
    this.g.scene.add(this.blade);
  }

  visuals(dt) {
    const { g } = this;
    const on = g.world.pointerInside;
    const c = g.cursor.pos;
    const r = this.reach();
    const fast = this.speed.len >= g.p.cutSpeed;
    this.frost.visible = on && r > 0.05;
    this.rim.visible = on && r > 0.05;
    this.bound.visible = on && this.still > 0.12;
    for (const m of [this.frost, this.rim]) { m.position.x = this.at.x; m.position.z = this.at.z; m.scale.setScalar(Math.max(0.01, r)); }
    this.bound.position.x = this.at.x;
    this.bound.position.z = this.at.z;
    this.bound.scale.setScalar(this.full());
    this.rim.rotation.z += dt * 0.6;
    this.eye.visible = on;
    this.eye.position.set(c.x, 1.5, c.z);
    this.eye.rotation.y += dt * (2 + this.still * 4);
    this.eye.scale.set(1.3, 2.2, 1.3);
    this.eye.material.color.set(fast ? 0xffffff : 0x9fe4ff);
    // 깨뜨릴 수 있는 빠르기일 때만 칼날이 보인다.
    this.blade.visible = on && fast;
    if (fast && this.speed.from) {
      const len = Math.min(6, this.speed.len * 0.09);
      const a = Math.atan2(this.speed.z, this.speed.x);
      this.blade.position.set(c.x - Math.cos(a) * len * 0.5, 0.5, c.z - Math.sin(a) * len * 0.5);
      this.blade.rotation.set(-Math.PI / 2, 0, -a);
      this.blade.scale.set(len, g.p.cutWidth * 1.2, 1);
    }
    for (const s of this.statues) {
      const left = s.e.statue - g.t;
      const grow = Math.min(1, (g.t - s.born) / 0.15);
      s.mesh.scale.setScalar(s.e.scale * (0.6 + 0.4 * grow) * (s.queued ? 1.15 : 1));
      s.mesh.position.set(s.e.pos.x, 0.65 * s.e.scale, s.e.pos.z);
      s.mesh.material.opacity = left < 2 ? 0.3 + 0.2 * Math.sin(g.t * 16) : 0.6;
    }
  }
}

// ---------- 두 붓 ----------
const GHOSTS = 18;
// 약하면 검붉고, 셀수록 주황을 지나 희다. 0.6(세게 벤 것)부터 흰빛이 돈다.
const COLD = new THREE.Color(0x5c1f14);
const WARM = new THREE.Color(0xff7a2e);
const HOT = new THREE.Color(0xfffaf0);
const heat = new THREE.Color();
const tint = new THREE.Color();
const heatColor = (k, out = heat) => (k < 0.6 ? out.copy(COLD).lerp(WARM, k / 0.6) : out.copy(WARM).lerp(HOT, Math.min(1, (k - 0.6) / 0.25)));
class Scythe {
  constructor(g) {
    this.g = g;
    this.tip = flat(g.cursor.pos).add(new THREE.Vector3(g.p.bladeRest, 0, 0));
    this.v = new THREE.Vector3();
    this.prev = null;
    this.trail = [];
    this.swingAt = 0;
    this.heat = { root: 0, mid: 0, tip: 0 }; // 날의 세 자리에서 지금 벤다면 얼마나 센가(0~1)
    this.stopAt = 0;
    this.stats = { hits: 0, fast: 0, time: 0, lenSum: 0, speedSum: 0, best: 0 };
    this.build();
  }

  holds() { return false; }

  // 낫의 k 자리(0 커서, 1 끝)가 이번 순간에 벤다면 낼 세기. 피해와 날의 빛이 같은 값을 쓴다.
  powerAt(from, to, k, dt) {
    const vx = (to.a.x + (to.b.x - to.a.x) * k - (from.a.x + (from.b.x - from.a.x) * k)) / dt;
    const vz = (to.a.z + (to.b.z - to.a.z) * k - (from.a.z + (from.b.z - from.a.z) * k)) / dt;
    // 빠르기는 끝의 빠르기를 넘지 못한다. 커서만 잘게 떠는 것은 힘이 되지 않는다.
    const v = Math.min(Math.hypot(vx, vz), Math.hypot(this.v.x, this.v.z) * k);
    return { vx, vz, v, power: v < this.g.p.bladeMin ? 0 : 0.25 + 0.75 * Math.min(1, v / this.g.p.bladeSpeed) };
  }

  // 두 번째 손은 낫의 끝이 된다.
  handPos() { return this.tip; }

  update(dt) {
    const { g } = this;
    const p = g.p;
    const c = g.cursor.pos;
    if (!g.world.pointerInside) { this.prev = null; this.trail = []; this.v.set(0, 0, 0); return; }
    if (gap(c, this.tip) > p.bladeMax * 2) { this.tip = flat(c).add(new THREE.Vector3(p.bladeRest, 0, 0)); this.v.set(0, 0, 0); this.prev = null; }
    // 무거운 끝이 늘어나는 줄로 이어져 있다.
    const n = 4;
    for (let i = 0; i < n; i++) {
      const h = dt / n;
      const dx = c.x - this.tip.x;
      const dz = c.z - this.tip.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const pull = p.bladePull * (d - p.bladeRest);
      this.v.x += (dx / d) * pull * h;
      this.v.z += (dz / d) * pull * h;
      this.v.multiplyScalar(Math.exp(-p.bladeDrag * h));
      const s = Math.hypot(this.v.x, this.v.z);
      if (s > p.bladeSpeed) this.v.multiplyScalar(p.bladeSpeed / s);
      this.tip.x += this.v.x * h;
      this.tip.z += this.v.z * h;
      const l = gap(c, this.tip);
      if (l > p.bladeMax) { const k = p.bladeMax / l; this.tip.x = c.x + (this.tip.x - c.x) * k; this.tip.z = c.z + (this.tip.z - c.z) * k; }
    }
    const now = { a: flat(c), b: flat(this.tip) };
    const sp = Math.hypot(this.v.x, this.v.z);
    if (g.phase === 'night') {
      this.stats.time += dt;
      this.stats.lenSum += gap(c, this.tip) * dt;
      this.stats.speedSum += sp * dt;
    }
    if (this.prev) {
      this.slash(this.prev, now, dt);
      const q = 1 - Math.exp(-dt * 18);
      for (const [name, k] of [['root', p.bladeFrom], ['mid', 0.75], ['tip', 1]]) this.heat[name] += (this.powerAt(this.prev, now, k, dt).power - this.heat[name]) * q;
    }
    this.prev = now;
    this.trail.push({ ...now, t: g.t, root: this.heat.root, tip: this.heat.tip });
    while (this.trail.length > GHOSTS) this.trail.shift();
    if (sp > p.bladeSpeed * 0.6 && g.t > this.swingAt) { this.swingAt = g.t + 0.38; sfx.swing(sp / p.bladeSpeed); }
  }

  // 낫이 이번 순간에 쓸고 간 넓이에 닿은 적을 친다. 닿은 곳이 빠를수록 아프다.
  slash(from, to, dt) {
    const { g } = this;
    const p = g.p;
    let hits = 0;
    // 자루에는 힘이 없고, 날(끝 쪽)만 벤다.
    const root = (q) => ({ x: q.a.x + (q.b.x - q.a.x) * p.bladeFrom, z: q.a.z + (q.b.z - q.a.z) * p.bladeFrom });
    let heavy = 0;
    const quad = [root(from), from.b, to.b, root(to)];
    for (const e of [...g.enemies]) {
      if ((e.slashAt ?? -9) + p.bladeEvery > g.t) continue;
      const d = insidePoly(e.pos, quad) ? 0 : Math.min(distToSegment(e.pos, quad[3], to.b), distToSegment(e.pos, from.b, to.b));
      if (d - e.radius > p.bladeWidth) continue;
      const len = gap(to.a, to.b) || 1;
      const k = THREE.MathUtils.clamp(((e.pos.x - to.a.x) * (to.b.x - to.a.x) + (e.pos.z - to.a.z) * (to.b.z - to.a.z)) / (len * len), p.bladeFrom, 1);
      const { vx, vz, power } = this.powerAt(from, to, k, dt);
      if (!power) continue;
      const strong = power > 0.6;
      e.slashAt = g.t;
      hits++;
      this.stats.hits++;
      if (strong) { this.stats.fast++; heavy++; }
      g.awaken.note();
      const n = Math.hypot(vx, vz) || 1;
      const push = p.bladePush * power * (e.elite ? 0.4 : 1);
      const lim = g.world.half - 0.6;
      e.pos.x = THREE.MathUtils.clamp(e.pos.x + (vx / n) * push, -lim, lim);
      e.pos.z = THREE.MathUtils.clamp(e.pos.z + (vz / n) * push, -lim, lim);
      g.juice.burstAt(e.pos, strong ? 2 : 0.8, strong ? 12 : 3, strong ? 0xffffff : 0x9a3b1e);
      if (strong) g.juice.ring(flat(e.pos), 1.8, 0xfff1d6, 0.22);
      g.hands.strike(e, p.bladePower * power);
      sfx.slash(power);
    }
    if (!hits) return;
    this.stats.best = Math.max(this.stats.best, hits);
    g.world.addShake(Math.min(0.3, hits * 0.02 + heavy * 0.09));
    // 세게 베면 손이 잠깐 걸린다.
    if (heavy && g.t > this.stopAt) { this.stopAt = g.t + 0.45; g.hitStop = 0.04; }
  }

  build() {
    const geo = new THREE.BufferGeometry();
    this.tv = new Float32Array(GHOSTS * 2 * 3);
    this.tc = new Float32Array(GHOSTS * 2 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.tv, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.tc, 3));
    const idx = [];
    for (let i = 0; i < GHOSTS - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(idx);
    this.ribbon = new THREE.Mesh(geo, glow(0xffffff, 0.75, { vertexColors: true }));
    this.ribbon.frustumCulled = false;
    this.shaft = new THREE.Mesh(new THREE.BoxGeometry(1, 0.16, 1), new THREE.MeshBasicMaterial({ color: 0xffe3b0 }));
    this.edge = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.2, 6, 24, 1.9), new THREE.MeshBasicMaterial({ color: 0xfff1d6 }));
    this.grip = new THREE.Mesh(new THREE.SphereGeometry(0.4, 14, 10), new THREE.MeshBasicMaterial({ color: BLADE }));
    this.orb = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff8a4d }));
    this.haft = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 0.16), new THREE.MeshBasicMaterial({ color: 0x8a5a36 }));
    this.parts = [this.ribbon, this.haft, this.shaft, this.edge, this.grip, this.orb];
    for (const m of this.parts) this.g.scene.add(m);
  }

  visuals() {
    const { g } = this;
    const on = g.world.pointerInside;
    for (const m of this.parts) m.visible = on;
    if (!on) return;
    const c = g.cursor.pos;
    const dx = this.tip.x - c.x;
    const dz = this.tip.z - c.z;
    const len = Math.hypot(dx, dz) || 0.01;
    const a = Math.atan2(dz, dx);
    const k = this.heat.tip;
    this.grip.position.set(c.x, 0.7, c.z);
    this.orb.position.set(this.tip.x, 0.7, this.tip.z);
    this.orb.scale.setScalar(1 + 0.25 * k);
    this.orb.material.color.copy(heatColor(k));
    this.shaft.material.color.copy(heatColor(this.heat.mid));
    this.edge.material.color.copy(heatColor(k));
    const f0 = g.p.bladeFrom;
    const mid = (1 + f0) / 2;
    this.shaft.position.set(c.x + dx * mid, 0.7, c.z + dz * mid);
    this.shaft.rotation.y = -a;
    this.shaft.scale.set(len * (1 - f0), 1, g.p.bladeWidth * (0.25 + 0.75 * this.heat.mid));
    this.haft.position.set(c.x + (dx * f0) / 2, 0.7, c.z + (dz * f0) / 2);
    this.haft.rotation.y = -a;
    this.haft.scale.x = len * f0;
    // 낫의 날은 도는 쪽으로 굽는다.
    const turn = Math.sign(dx * this.v.z - dz * this.v.x) || 1;
    this.edge.position.set(this.tip.x - Math.cos(a) * 1.5, 0.7, this.tip.z - Math.sin(a) * 1.5);
    this.edge.rotation.set(Math.PI / 2, 0, turn > 0 ? a : a - 1.9);
    this.edge.scale.setScalar(0.9 + 0.9 * k);
    this.trail.forEach((q, i) => {
      const f = Math.max(0, 1 - (g.t - q.t) / 0.28);
      const r = heatColor(q.root);
      const e = heatColor(q.tip, tint);
      const fr = f * q.root * 0.5;
      const fe = f * q.tip;
      this.tv.set([q.a.x + (q.b.x - q.a.x) * f0, 0.6, q.a.z + (q.b.z - q.a.z) * f0, q.b.x, 0.6, q.b.z], i * 6);
      this.tc.set([r.r * fr, r.g * fr, r.b * fr, e.r * fe, e.g * fe, e.b * fe], i * 6);
    });
    this.ribbon.geometry.setDrawRange(0, Math.max(0, this.trail.length - 1) * 6);
    this.ribbon.geometry.attributes.position.needsUpdate = true;
    this.ribbon.geometry.attributes.color.needsUpdate = true;
  }
}

export function makeForm(g, id) {
  const Form = { bigStorm: Storm, bigIce: IceEye, bigScythe: Scythe, bigFall: Fall, bigEyes: TwinEyes, bigWall: IceWall, bigLasso: Lasso, bigRime: RimeTrail }[id];
  return Form ? new Form(g) : null;
}
