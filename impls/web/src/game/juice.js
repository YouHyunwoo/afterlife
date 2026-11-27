import * as THREE from 'three';
import * as M from './meshes.js';
import * as sfx from './sfx.js';

// 손맛: 채집·운반·입금이 보이고 들리게 하는 연출. 규칙과 난수에는 손대지 않는다(Math.random만 쓴다).
const COLOR = { wood: [0xa8713d, 0xc98f52, 0x5f8f3e], stone: [0x9aa5b4, 0xc3ccd8, 0x6f7a8a], enemy: [0x8a2036, 0x5a1420, 0xd0405a] };
const MAX = 420;
const GRAVITY = 13;
const THROW = 0.26; // 짐이 집까지 날아가는 시간(초)

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export class Juice {
  constructor(g) {
    this.g = g;
    this.on = !!g.p.juice;
    this.bits = [];
    this.falls = [];
    this.stats = { hits: 0, deposits: 0, lands: 0, pops: 0, dropped: 0, sounds: 0 };
    if (!this.on) return;
    this.mesh = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), MAX);
    this.mesh.frustumCulled = false;
    // 첫 프레임부터 조각마다 색을 쓰도록 미리 채운다.
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < MAX; i++) this.mesh.setColorAt(i, white);
    this.mesh.count = 0;
    g.scene.add(this.mesh);
    this.o = new THREE.Object3D();
    this.c = new THREE.Color();
  }

  // 화면 안쪽·가까운 소리일수록 크게 들린다.
  ear(pos) {
    const w = this.g.world;
    const s = w.project(pos);
    const x = (s.x / w.width) * 2 - 1;
    const off = Math.max(Math.abs(x), Math.abs((s.y / w.height) * 2 - 1)) > 1;
    return { pan: Math.max(-0.7, Math.min(0.7, x * 0.7)), vol: (off ? 0.25 : 1) * Math.max(0.35, Math.min(1, 44 / w.distance)) };
  }

  bit(b) {
    if (this.bits.length >= MAX) { this.stats.dropped++; return false; }
    this.bits.push({ age: 0, rx: rand(0, 6), ry: rand(0, 6), spin: rand(-9, 9), ...b });
    return true;
  }

  debris(pos, type, n, power = 1, spread = 0.2, up = 0) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const v = rand(1.2, 2.8) * power;
      const s = rand(0.11, 0.21) * Math.min(1.5, power);
      this.bit({
        pos: new THREE.Vector3(pos.x + Math.cos(a) * spread, up + rand(0.5, 1.1), pos.z + Math.sin(a) * spread),
        vel: new THREE.Vector3(Math.cos(a) * v, rand(3, 5) * Math.sqrt(power), Math.sin(a) * v),
        size: [s, s, type === 'wood' ? s * 1.9 : s], color: pick(COLOR[type] || COLOR.stone), life: rand(0.45, 0.75), gravity: GRAVITY,
      });
    }
  }

  // 위로 흩어지는 빛 알갱이
  sparkle(pos, n, color = 0xffd166) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      this.bit({
        pos: new THREE.Vector3(pos.x + Math.cos(a) * 0.35, rand(0.2, 0.8), pos.z + Math.sin(a) * 0.35),
        vel: new THREE.Vector3(Math.cos(a) * 0.5, rand(1.4, 2.6), Math.sin(a) * 0.5),
        size: [0.1, 0.1, 0.1], color, life: rand(0.5, 0.9), gravity: 0,
      });
    }
  }

  ring(pos, radius, color, life) {
    const ring = M.pulseRing();
    ring.position.x = pos.x;
    ring.position.z = pos.z;
    ring.material.color.set(color);
    ring.userData.radius = radius;
    this.g.addEffect(ring, life, 'wave');
  }

  // ---------- 사건 ----------
  // 나무·돌에 닿을 때
  hit(e, source) {
    if (!this.on) return;
    const hand = source === 'player';
    this.stats.hits++;
    e.shake = 0;
    this.debris(e.pos, e.type, hand ? 4 : 2, hand ? 1.15 : 0.8);
    const { vol, pan } = this.ear(e.pos);
    if (sfx.chop(e.type, (hand ? 1 : 0.4) * vol, pan, hand)) this.stats.sounds++;
  }

  // 벌목장·채석장에서 일할 때
  job(ws, type) {
    if (!this.on) return;
    this.stats.hits++;
    this.debris(ws.pos, type, 3, 0.95, 0.8, 0.5);
    const { vol, pan } = this.ear(ws.pos);
    if (sfx.chop(type, 0.4 * vol, pan, false)) this.stats.sounds++;
  }

  // 다 캤을 때: 나무는 쓰러지고 돌은 부서진다.
  fell(e, source) {
    if (!this.on) return;
    const hand = source !== 'citizen';
    this.debris(e.pos, e.type, hand ? 10 : 6, 1.5);
    const { vol, pan } = this.ear(e.pos);
    sfx.fell(e.type, (hand ? 1 : 0.45) * vol, pan);
    if (e.type !== 'wood' || this.falls.length > 24) return;
    this.g.scene.add(e.mesh);
    this.falls.push({ mesh: e.mesh, age: 0, dir: Math.random() < 0.5 ? -1 : 1, s: e.mesh.scale.x });
  }

  // 시민이 짐을 집에 던져 넣는다. 자원은 이미 더해졌고 여기서는 보여 주기만 한다.
  deposit(c, home, amt, type) {
    if (!this.on) return;
    this.stats.deposits++;
    const n = this.cargoCount(c);
    const top = home.def.size[1] * 0.75;
    let thrown = false;
    for (let i = 0; i < n; i++) {
      const from = c.pos.clone().setY(0.9 + i * 0.2);
      thrown = this.bit({
        pos: from.clone(), from, to: home.pos.clone().setY(top), life: THROW + i * 0.05, throw: true,
        size: type === 'wood' ? [0.18, 0.18, 0.42] : [0.26, 0.24, 0.26], color: COLOR[type][0],
        done: i === n - 1 ? () => this.land(home, amt, type) : null,
      });
    }
    if (!thrown) this.land(home, amt, type);
  }

  land(home, amt, type) {
    const g = this.g;
    if (home.dead || g.ended) return;
    this.stats.lands++;
    home.squash = 0;
    this.ring(home.pos, home.radius + 0.7, COLOR[type][1], 0.35);
    this.sparkle(home.pos, 3, COLOR[type][1]);
    this.gain(home, home.pos, home.def.size[1] + 1.3, amt, type, false);
    const { vol, pan } = this.ear(home.pos);
    if (sfx.deposit(type, vol, pan)) this.stats.sounds++;
  }

  // +N 글자. 같은 곳에 잇달아 들어오면 한 글자로 합쳐 커진다.
  gain(key, pos, y, amt, type, hand) {
    if (!this.on) return;
    this.stats.pops++;
    this.g.ui.gainPop(key, pos, y, amt, type, hand);
  }

  built(b) {
    if (!this.on) return;
    b.squash = 0;
    this.sparkle(b.pos, 14, 0x9fe8ff);
    this.debris(b.pos, 'stone', 8, 1.2);
    const { vol, pan } = this.ear(b.pos);
    sfx.built(vol, pan);
  }

  level() { if (this.on) sfx.level(); }

  // 적을 때릴 때와 처치할 때(손을 비교하는 판)
  strike(e) {
    if (!this.on || !this.g.p.hand) return;
    this.debris(e.pos, 'enemy', 2, 0.7, 0.2, 0.2);
  }

  kill(e) {
    if (!this.on || !this.g.p.hand) return;
    this.debris(e.pos, 'enemy', e.elite ? 16 : 7, e.elite ? 1.6 : 1.1, 0.3, 0.2);
  }

  // 둥글게 튀어 나가는 빛
  burstAt(pos, radius, n, color) {
    if (!this.on) return;
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const d = rand(0.2, 1) * radius;
      this.bit({
        pos: new THREE.Vector3(pos.x + Math.cos(a) * d * 0.5, rand(0.2, 0.6), pos.z + Math.sin(a) * d * 0.5),
        vel: new THREE.Vector3(Math.cos(a) * d * 1.6, rand(2, 5), Math.sin(a) * d * 1.6),
        size: [0.14, 0.14, 0.14], color, life: rand(0.35, 0.65), gravity: 9,
      });
    }
  }

  grace(c) {
    if (!this.on) return;
    this.sparkle(c.pos, 6);
    this.ring(c.pos, 1, 0xffd166, 0.4);
    const { vol, pan } = this.ear(c.pos);
    sfx.grace(vol, pan);
  }

  // ---------- 매 프레임 ----------
  cargoCount(c) { return c.carry > 0 ? Math.max(1, Math.min(4, Math.ceil((c.carry / this.g.p.citizenCapacity) * 4))) : 0; }

  citizen(c, dt) {
    if (!this.on) return;
    const { mesh } = c;
    const u = mesh.userData;
    const t = this.g.t;
    const moved = Math.hypot(c.pos.x - (c.lx ?? c.pos.x), c.pos.z - (c.lz ?? c.pos.z)) > 0.001;
    c.lx = c.pos.x;
    c.lz = c.pos.z;
    if (c.phase == null) c.phase = Math.random() * 6;
    if (c.task?.target) {
      const p = c.task.target.pos;
      if (Math.hypot(p.x - c.pos.x, p.z - c.pos.z) > 0.05) mesh.rotation.y = Math.atan2(p.x - c.pos.x, p.z - c.pos.z);
    }
    const working = !moved && c.task && c.task.type !== 'deposit';
    c.swing = Math.max(0, (c.swing || 0) - dt * 4);
    let lean = 0;
    if (working) {
      // 들어 올렸다가 내려친다.
      const k = Math.min(1, c.workTimer / this.g.p.citizenInterval);
      u.tool.rotation.x = c.swing > 0 ? 1.5 * c.swing + 0.2 : 0.2 - 1.7 * k * k;
      lean = c.swing > 0 ? 0.35 * c.swing : -0.12 * k;
      // 같은 일터에서 겹쳐 서지 않게 조금 비켜 그린다.
      if (c.task.target.job) {
        mesh.position.x += Math.cos(c.phase) * 0.35;
        mesh.position.z += Math.sin(c.phase) * 0.35;
      }
    } else if (moved) {
      mesh.position.y += Math.abs(Math.sin(t * 9 + c.phase)) * 0.1;
      lean = c.carry > 0 ? -0.12 : 0.1;
    }
    u.tool.visible = !!working;
    u.lean.rotation.x = lean;
    const n = this.cargoCount(c);
    u.cargo.forEach((m, i) => {
      m.visible = i < n;
      if (i >= n) return;
      if (c.carryType === 'wood') m.scale.set(0.8, 0.8, 1.9);
      else m.scale.setScalar(1.1);
      m.material.color.set(COLOR[c.carryType]?.[i % 2] ?? 0xd9a066);
      m.rotation.z = moved ? Math.sin(t * 9 + c.phase + i) * 0.08 : 0;
    });
    u.carry.visible = false;
  }

  resource(e, dt) {
    if (!this.on || e.shake == null) return;
    e.shake += dt;
    const k = Math.exp(-7 * e.shake);
    e.mesh.rotation.z = 0.16 * k * Math.sin(e.shake * 34);
    if (k < 0.01) { e.mesh.rotation.z = 0; e.shake = null; }
  }

  building(b, dt) {
    if (!this.on || b.squash == null) return;
    b.squash += dt;
    const k = Math.exp(-7 * b.squash) * Math.cos(b.squash * 20);
    b.mesh.scale.set(1 + 0.09 * k, 1 - 0.17 * k, 1 + 0.09 * k);
    if (b.squash > 0.8) { b.squash = null; b.mesh.scale.setScalar(1); }
  }

  update(dt) {
    if (!this.on) return;
    // 끝난 조각의 done이 새 조각을 만들 수 있으므로 목록을 먼저 갈라 둔다.
    const ended = [];
    const keep = [];
    for (const b of this.bits) {
      b.age += dt;
      (b.age >= b.life ? ended : keep).push(b);
    }
    this.bits = keep;
    for (const b of ended) b.done?.();

    const { o } = this;
    this.mesh.count = Math.min(MAX, this.bits.length);
    for (let i = 0; i < this.mesh.count; i++) {
      const b = this.bits[i];
      const k = b.age / b.life;
      let s = 1;
      if (b.throw) {
        b.pos.lerpVectors(b.from, b.to, k);
        b.pos.y += Math.sin(Math.PI * k) * 1.1;
        s = 1 - 0.35 * k;
      } else {
        b.vel.y -= b.gravity * dt;
        b.pos.addScaledVector(b.vel, dt);
        if (b.pos.y < 0.06 && b.vel.y < 0) { b.pos.y = 0.06; b.vel.y *= -0.35; b.vel.x *= 0.6; b.vel.z *= 0.6; }
        s = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
      }
      o.position.copy(b.pos);
      o.rotation.set(b.rx + b.spin * b.age, b.ry + b.spin * b.age, 0);
      o.scale.set(b.size[0] * s, b.size[1] * s, b.size[2] * s);
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
      this.mesh.setColorAt(i, this.c.set(b.color));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;

    for (let i = this.falls.length - 1; i >= 0; i--) {
      const f = this.falls[i];
      f.age += dt;
      const k = Math.min(1, f.age / 0.4);
      f.mesh.rotation.z = f.dir * 1.5 * k * k;
      f.mesh.scale.setScalar(Math.max(0.001, f.s * (f.age > 0.4 ? 1 - (f.age - 0.4) / 0.25 : 1)));
      if (f.age > 0.65) { this.g.scene.remove(f.mesh); this.falls.splice(i, 1); }
    }
  }
}
