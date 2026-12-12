import { Wild25 } from '../v25/wild25.js';
import { LIGHT } from '../v21/content21.js';
import { level } from '../v21/rise22.js';
import { ETER25 } from '../v25/content25.js';
import { Z26 } from './content26.js';
import { S } from './sound26.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// P26 적: 지역마다 특수 적 하나(🐗 멧돼지 · 🏹 고블린 궁수 · 👻 망령) · 지역 사건 하루 · 울타리 곁 망루 · 가시 덫 · 거인 사냥
export class Wild26 extends Wild25 {
  constructor(g) {
    super(g);
    this.stat = { ...this.stat, special: 0, specialKilled: 0, trapHits: 0, trapKills: 0, events: [], towerFenced: 0 };
  }

  // 오늘이 지역 사건 날인가
  event() {
    const ev = this.st.event;
    return ev && this.g.day === ev.day ? ev : null;
  }

  onDawn() {
    super.onDawn();
    const g = this.g;
    const ev = this.event();
    if (ev) {
      this.stat.events.push(ev.kind);
      g.logEvent('event', { kind: ev.kind, day: g.day });
      g.addNews(`${ev.icon} ${g.day}일째 · ${ev.name}: ${ev.text}.`, 'bad');
      g.ui?.alert?.(`${ev.icon} 오늘은 ${ev.name} · ${ev.text}`);
      S.event();
    }
  }

  // 사건 날: 그날 밤 무리 ×1.5(보름달)
  packSize(night) {
    const n = super.packSize(night);
    const ev = this.event();
    return ev?.kind === 'moon' && this.g.tod >= LIGHT - 25 ? Math.round(n * 1.5) : n;
  }

  // ---------- 적 하나 ----------
  spawnFoe(at, elite = false, state = 'raid', den = null) {
    const g = this.g;
    const ev = this.event();
    const st0 = this.st;
    // 불타는 날: 횃불 고블린 두 배
    if (ev?.kind === 'fire' && st0.trait?.kind === 'sapper') this.st = { ...st0, trait: { ...st0.trait, share: Math.min(0.9, st0.trait.share * 2) } };
    let w;
    try { w = super.spawnFoe(at, elite, state, den); } finally { this.st = st0; }
    const S = this.st.special;
    if (!S || elite || w.sapper || state !== 'raid' || g.day < 2) return w;
    const share = S.share * (ev?.kind === 'mist' && S.kind === 'wraith' ? 2 : 1);
    if (g.rng() >= share) return w;
    w.special = S.kind;
    w.name = S.name;
    w.icon = S.icon;
    w.hp = w.maxHp = Math.round(w.maxHp * S.hpK);
    w.speed *= S.speedK;
    if (S.bldK) w.bldBite *= S.bldK;
    this.stat.special++;
    w.model.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      if (S.kind === 'boar') { o.material.color.setHex(S.color); }
      if (S.kind === 'wraith') { o.material.transparent = true; o.material.opacity = 0.45; o.material.color.multiplyScalar(1.3); }
      if (S.kind === 'archer') { o.material.color.multiplyScalar(0.8); }
    });
    if (S.kind === 'boar') w.model.scale.multiplyScalar(1.25);
    return w;
  }

  wolfAI(w, dt) {
    const g = this.g;
    g._biter = w;
    try {
      if (w.boss || w.state !== 'raid') return super.wolfAI(w, dt);
      if (w.special === 'boar') {
        // 사람을 지나쳐 건물로(횃불 고블린처럼)
        const P = g.people;
        const L = P.list;
        P.list = [];
        try { return super.wolfAI(w, dt); } finally { P.list = L; }
      }
      if (w.special === 'wraith') {
        // 울타리를 지난다
        const F = g.fence;
        const s = F.segs;
        F.segs = [];
        try { return super.wolfAI(w, dt); } finally { F.segs = s; }
      }
      if (w.special === 'archer' && this.archer(w, dt)) return;
      return super.wolfAI(w, dt);
    } finally { g._biter = null; }
  }

  // 궁수: 7m 안에 사람이 보이면 멈춰 서서 쏜다
  archer(w, dt) {
    const g = this.g;
    const S = this.st.special;
    let best = null;
    let bd = S.range;
    for (const c of g.people.list) { if (!c.model.visible) continue; const d = dist(c.pos, w.pos); if (d < bd) { bd = d; best = c; } }
    if (!best) return false;
    w.moving = 0;
    if (w.act > 0) w.act = Math.max(0, w.act - dt * 2);
    w.cd -= dt;
    w.face = Math.atan2(best.pos.x - w.pos.x, best.pos.z - w.pos.z);
    if (w.cd <= 0) {
      w.cd = S.cd;
      w.act = 1;
      g.shot({ x: w.pos.x, z: w.pos.z }, best.pos, 0xc0ff80);
      g.people.hurt(best, w.bite * 0.8, w.name);
    }
    return true;
  }

  hurtWolf(w, dmg, by) {
    const g = this.g;
    if (w.boss) dmg *= 1 + 0.25 * level('bossBane');
    // 성스러운 땅: 해골이 다시 일어날 확률을 줄인다
    const st0 = this.st;
    const hg = level('holyGround');
    if (hg && st0.trait?.kind === 'revive') this.st = { ...st0, trait: { ...st0.trait, chance: st0.trait.chance * Math.max(0, 1 - 0.5 * hg) } };
    let dead;
    try { dead = super.hurtWolf(w, dmg, by); } finally { this.st = st0; }
    const s = g.sp ? g.sp(w.pos, true) : { v: 1, p: 0, ok: true };
    if (!dead) { if (s.ok && !w.boss) S.hit(s.v * 0.8, s.p); else if (w.boss) S.hit(1, s.p); return false; }
    if (!w.boss && s.ok) S.die(w.elite ? 'elite' : 'foe', s.v, s.p);
    if (w.special) this.stat.specialKilled++;
    // 보름달: 처치 에테론 ×2
    if (this.event()?.kind === 'moon' && !w.boss && g.rise) g.rise.killAcc += w.elite ? 0 : ETER25.kill;
    return true;
  }

  update(dt) {
    const g = this.g;
    // 망루: 서 있는 울타리 칸 곁이면 더 빨리 쏜다 · 안개 날엔 느리다
    const mist = this.event()?.kind === 'mist';
    for (const t of g.buildings) {
      if (t.type !== 'tower' || !t.done || t.ruined) continue;
      t.fenced = g.fence.segs.some((q) => q.built && q.hp > 0 && dist(q.pos, t.pos) < Z26.towerNear);
      const k = (t.fenced ? Z26.towerFenceK : 1) * (mist ? Z26.mistTower : 1);
      t.cd = (t.cd || 0) - dt * (k - 1); // Wild25가 dt만큼 더 깎는다
    }
    super.update(dt);
    this.traps(dt);
  }

  // 가시 덫: 곁의 적에게 초당 피해 · 밟힌 만큼 닳는다(보스는 덜 받는다)
  traps(dt) {
    const g = this.g;
    const dps = Z26.trapDps * (1 + 0.4 * level('trapUp'));
    for (const t of g.buildings) {
      if (t.type !== 'trap' || !t.done || t.ruined) continue;
      let n = 0;
      for (const w of [...this.wolves]) {
        if (dist(w.pos, t.pos) > Z26.trapR + (w.body || 0.5) * 0.5) continue;
        n++;
        this.stat.trapHits += dt;
        if (this.hurtWolf(w, dps * dt * (w.boss ? 0.3 : 1), { name: '가시 덫' })) this.stat.trapKills++;
      }
      t.spike = n > 0;
      if (n) { const s = g.sp(t.pos, true); if (s.ok) S.spike(s.v, s.p); }
      if (n) g.damage(t, Z26.trapWear * n * dt);
    }
  }
  // ---------- 소리를 내는 큰 사건 ----------
  sendPack(night, dark = false) {
    super.sendPack(night, dark);
    const g = this.g;
    const at = this.gateAt(0);
    if (!dark) S.pack(night, g.sp ? g.sp(at).p : 0);
  }

  addLair() {
    const d = super.addLair();
    if (d) S.lair(this.g.sp ? this.g.sp(d.pos).p : 0);
    return d;
  }

  destroyLair(d, by) {
    const had = this.dens.includes(d);
    super.destroyLair(d, by);
    if (had) S.lairDown();
  }

  spawnBoss() {
    const w = super.spawnBoss();
    if (w) S.boss();
    return w;
  }
}
