import * as THREE from 'three';
import * as sfx from './sfx.js';

// 도망치는 적(P13): 보물을 진 적이 무리가 오는 반대편에서 와서 마을 앞을 맴돌다 달아난다.
// 손으로만 잡을 수 있다(망루·병사는 쏘지 않는다). 오래 살아 있을수록 보물이 커지고, 손길이 닿으면 방향을 꺾는다.
const GOLD = 0xffd166;
const sackGeo = new THREE.SphereGeometry(0.42, 12, 10);
const sackMat = new THREE.MeshStandardMaterial({ color: GOLD, emissive: 0xc08a10, emissiveIntensity: 0.9 });

export class Thieves {
  constructor(g) {
    this.g = g;
    this.packs = 0; // 이 밤에 나온 무리 수
    this.plan = [];
    this.log = [];
  }

  get on() { return !!this.g.p.thieves; }

  nightStart(d) {
    if (!this.on) return;
    this.packs = 0;
    // 보물의 크기는 이 낮의 마지막 30초 수입에 맞춘다(밤에는 수입이 거의 없다).
    const ps = this.g.metrics.perSec.slice(-30);
    this.dayRate = ps.reduce((a, s) => a + s.direct + s.citizen, 0) / Math.max(1, ps.length);
    const n = this.g.p.thiefByDay?.[d - 1] || 0;
    const groups = Math.ceil((this.g.night?.total || 1) / Math.max(1, this.g.p.packSize));
    // 무리가 나오는 때 가운데 몇 번째에 함께 나올지 고른다(첫 무리는 빼고).
    this.plan = [];
    for (let i = 0; i < n; i++) this.plan.push(Math.min(groups, 1 + Math.round(((i + 0.5) / n) * (groups - 1))));
  }

  // 무리가 나올 때마다 부른다. 정한 차례면 반대편에서 보물 진 적이 함께 나온다.
  onPack(n, side) {
    if (!this.on) return;
    this.packs++;
    while (this.plan.length && this.plan[0] <= this.packs) {
      this.plan.shift();
      this.spawn(n, side ^ 1);
    }
  }

  spawn(n, side) {
    const g = this.g;
    const h = g.world.half - 1;
    const u = (g.rng() * 2 - 1) * h * 0.6;
    const x = side === 0 ? -h : side === 1 ? h : u;
    const z = side === 2 ? -h : side === 3 ? h : u;
    g.spawnEnemy(n, new THREE.Vector3(x, 0, z), false);
    const e = g.enemies[g.enemies.length - 1];
    e.hp *= g.p.thiefHp;
    e.maxHp = e.hp;
    e.speed *= g.p.thiefSpeed;
    e.dmg = 0;
    const sack = new THREE.Mesh(sackGeo, sackMat);
    sack.position.set(0, 0.95, -0.3);
    e.mesh.add(sack);
    const label = document.createElement('div');
    label.className = 'float thief-label';
    g.ui.el.appendChild(label);
    e.thief = { base: Math.max(g.p.thiefRes, (this.dayRate || 0) * g.p.thiefSecs), born: g.t, state: 'come', a: Math.atan2(z, x), circleUntil: 0, dir: null, label, sack, hits: 0, firstHit: null };
    g.metrics.log(g.t, 'thief', { day: g.day });
    g.ui.toast('보물을 진 적이 나타났습니다 · 손으로만 잡을 수 있습니다');
  }

  // 오래 살아 있을수록 보물이 커진다.
  worth(e) {
    const g = this.g;
    const k = Math.min(g.p.thiefMaxMult, 1 + (g.t - e.thief.born) / g.p.thiefGrow);
    return { k, res: Math.round(e.thief.base * k), ether: Math.floor(g.p.thiefEther * k) };
  }

  // 적의 움직임을 맡는다.
  move(e, dt) {
    const g = this.g;
    const p = g.p;
    const t = e.thief;
    const r = Math.hypot(e.pos.x, e.pos.z);
    if (t.state === 'come') {
      // 마을 앞(반지름 thiefRing)까지 곧장 온다.
      if (r <= p.thiefRing) { t.state = 'circle'; t.circleUntil = g.t + p.thiefCircle; t.a = Math.atan2(e.pos.z, e.pos.x); }
      else this.step(e, -e.pos.x / r, -e.pos.z / r, dt);
    } else if (t.state === 'circle') {
      t.a += (e.speed / p.thiefRing) * dt * 0.8;
      const tx = Math.cos(t.a) * p.thiefRing - e.pos.x;
      const tz = Math.sin(t.a) * p.thiefRing - e.pos.z;
      const d = Math.hypot(tx, tz) || 1;
      this.step(e, tx / d, tz / d, dt);
      if (g.t >= t.circleUntil) { t.state = 'flee'; t.dir = { x: e.pos.x / (r || 1), z: e.pos.z / (r || 1) }; g.ui.toast('보물을 진 적이 달아납니다'); }
    } else {
      this.step(e, t.dir.x, t.dir.z, dt);
      const lim = g.world.half - 0.8;
      if (Math.abs(e.pos.x) >= lim || Math.abs(e.pos.z) >= lim) this.escape(e);
    }
  }

  step(e, dx, dz, dt) {
    const lim = this.g.world.half - 0.6;
    const s = e.speed * dt * (e.thief.state === 'flee' ? this.g.p.thiefFlee : 1);
    e.pos.x = THREE.MathUtils.clamp(e.pos.x + dx * s, -lim, lim);
    e.pos.z = THREE.MathUtils.clamp(e.pos.z + dz * s, -lim, lim);
    e.mesh.rotation.y = Math.atan2(dx, dz);
  }

  // 손길이 닿으면 놀라 방향을 꺾고, 맴돌던 중이면 곧장 달아난다.
  onHit(e) {
    const g = this.g;
    const t = e.thief;
    t.hits++;
    if (t.firstHit == null) t.firstHit = g.t;
    if (t.state === 'come') return;
    const turn = (g.rng() < 0.5 ? -1 : 1) * g.p.thiefTurn;
    const base = t.dir ? Math.atan2(t.dir.z, t.dir.x) : Math.atan2(e.pos.z, e.pos.x);
    const a = base + turn;
    // 마을 쪽으로는 꺾지 않는다.
    const out = Math.atan2(e.pos.z, e.pos.x);
    const diff = Math.atan2(Math.sin(a - out), Math.cos(a - out));
    const fixed = Math.abs(diff) > Math.PI / 2 ? out + Math.sign(diff) * (Math.PI / 2) : a;
    t.dir = { x: Math.cos(fixed), z: Math.sin(fixed) };
    if (t.state === 'circle') { t.state = 'flee'; g.ui.toast('보물을 진 적이 달아납니다'); }
  }

  onKill(e) {
    const g = this.g;
    const w = this.worth(e);
    g.addRes('wood', w.res * 0.6, 'event');
    g.addRes('stone', w.res * 0.4, 'event');
    g.res.ether += w.ether;
    g.ui.float(e.pos, `보물 +${w.res}${w.ether ? ` · 에테론 +${w.ether}` : ''}`, 'var(--ether)');
    g.juice.burstAt(e.pos, 3, 30, GOLD);
    g.juice.ring(e.pos, 3, GOLD, 0.4);
    g.world.addShake(0.3);
    sfx.level();
    this.close(e, true, w);
  }

  escape(e) {
    const g = this.g;
    const w = this.worth(e);
    g.ui.toast(`보물을 진 적이 달아났습니다 (보물 ${w.res})`);
    this.close(e, false, w);
    e.dead = true;
    g.scene.remove(e.mesh, e.bar);
    g.enemies.splice(g.enemies.indexOf(e), 1);
  }

  close(e, caught, w) {
    const g = this.g;
    const t = e.thief;
    t.label.remove();
    this.log.push({
      day: g.day, caught, alive: Math.round((g.t - t.born) * 10) / 10, firstHit: t.firstHit == null ? null : Math.round((t.firstHit - t.born) * 10) / 10,
      hits: t.hits, state: t.state, res: caught ? w.res : 0, ether: caught ? w.ether : 0, worth: w.res,
    });
    g.metrics.log(g.t, caught ? 'thiefCaught' : 'thiefEscaped', { res: w.res });
  }

  visuals() {
    const g = this.g;
    for (const e of g.enemies) {
      if (!e.thief) continue;
      const w = this.worth(e);
      const t = e.thief;
      t.sack.scale.setScalar(0.8 + 0.5 * (w.k - 1));
      const p = g.world.project(e.pos.clone().setY(2.4));
      t.label.style.display = p.visible ? '' : 'none';
      t.label.style.left = `${p.x}px`;
      t.label.style.top = `${p.y}px`;
      const left = t.state === 'circle' ? ` · ${Math.ceil(t.circleUntil - g.t)}초` : t.state === 'flee' ? ' · 도망' : '';
      t.label.textContent = `보물 ${w.res}${w.ether ? ` · 에테론 ${w.ether}` : ''}${left}`;
    }
  }

  report() { return { log: this.log }; }
}
