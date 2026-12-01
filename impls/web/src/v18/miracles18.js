import * as THREE from 'three';
import { MIRACLES } from './content18.js';
import { pillar, ringMesh, discMesh } from './models18.js';
import * as sfx from '../game/sfx.js';

// 주인공의 기적(89번 8절): 밤에만, 교회에 모인 영력으로. 몇 번 못 쓰는 대신 확실히 판을 바꾼다.
export class Miracles {
  constructor(g) {
    this.g = g;
    this.cd = {};
    this.nightUses = {};
    this.gameUses = {};
    this.aiming = null;
    this.wards = [];
    this.cursor = ringMesh(1, 0xbfe0ff, 0.8);
    this.cursor.visible = false;
    g.scene.add(this.cursor);
  }

  churchLv() { return this.g.get('church')?.lv || 0; }
  list() { return MIRACLES.filter((m) => m.church <= this.churchLv()); }

  state(m) {
    const g = this.g;
    if (m.church > this.churchLv()) return { ok: false, why: `교회 ${m.church}등급` };
    if (g.phase !== 'night') return { ok: false, why: '밤에만' };
    if ((this.cd[m.id] || 0) > 0) return { ok: false, why: `${Math.ceil(this.cd[m.id])}초` };
    if (m.perNight && (this.nightUses[m.id] || 0) >= m.perNight) return { ok: false, why: '오늘 밤 다 씀' };
    if (m.perGame && (this.gameUses[m.id] || 0) >= m.perGame) return { ok: false, why: '다 씀' };
    if (g.res.faith < m.cost) return { ok: false, why: '영력 부족' };
    return { ok: true };
  }

  aim(id) {
    const g = this.g;
    const m = MIRACLES.find((x) => x.id === id);
    const s = this.state(m);
    if (!s.ok) { g.ui.toast(`${m.name}: ${s.why}`); return; }
    if (g.placing) g.cancelPlacing();
    if (m.target === 'none') { this.cast(id, null); return; }
    this.aiming = this.aiming === id ? null : id;
    g.ui.refresh();
  }

  onNight() { this.nightUses = {}; }

  cast(id, pt) {
    const g = this.g;
    const m = MIRACLES.find((x) => x.id === id);
    const s = this.state(m);
    if (!s.ok) { g.ui.toast(`${m.name}: ${s.why}`); this.aiming = null; g.ui.refresh(); return; }
    const sameSpace = (e) => pt && e.space === pt.space;
    const near = (e, r) => sameSpace(e) && Math.hypot(e.pos.x - pt.x, e.pos.z - pt.z) <= r;
    const piousK = (a) => (g.adv.has(a, 'pious') ? 1.3 : 1);
    let hit = 0;
    switch (id) {
      case 'light': {
        for (const mo of [...g.monsters]) if (near(mo, m.r)) { mo.stunT = 2; g.damageMonster(mo, 70, null); hit++; }
        this.fx(pt, 'pillar', 0xfff2c0, m.r);
        sfx.thunder?.();
        g.world.addShake(0.3);
        break;
      }
      case 'rain': {
        for (const a of g.adv.list) if (a.state === 'alive' && near(a, m.r)) { a.healT = 3; a.healRate = (a.maxHp * 0.5 * piousK(a)) / 3; hit++; if (Math.random() < 0.5) g.adv.say(a, '따뜻한 비…', 2); }
        if (pt.space === 'world') for (const b of g.buildings) if (Math.hypot(b.pos.x - pt.x, b.pos.z - pt.z) <= m.r + b.r) b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.2);
        this.fx(pt, 'disc', 0x9fe0ff, m.r);
        sfx.grace?.(0.6, 0);
        break;
      }
      case 'bless': {
        let best = null;
        let bd = m.r;
        for (const a of g.adv.list) {
          if (a.state !== 'alive' || !sameSpace(a)) continue;
          const d = Math.hypot(a.pos.x - pt.x, a.pos.z - pt.z);
          if (d < bd) { bd = d; best = a; }
        }
        if (!best) { g.ui.toast('축복할 모험가를 눌러 주세요'); return; }
        best.blessT = 20 * piousK(best);
        best.fear = 0;
        if (best.goal === 'flee') best.goal = 'idle';
        g.adv.say(best, ['힘이 넘친다!', '누군가 지켜보고 있어…!', '이 빛은…!'][Math.floor(Math.random() * 3)], 2.5);
        g.adv.remember(best, '밤에 축복을 받았다');
        this.fx(best.pos && { space: best.space, x: best.pos.x, z: best.pos.z }, 'pillar', 0xffe080, 0.8);
        sfx.level?.();
        hit = 1;
        break;
      }
      case 'ward': {
        const ring = ringMesh(m.r, 0x9fd0ff, 0.7);
        const disc = discMesh(m.r, 0x9fd0ff, 0.12);
        const grp = new THREE.Group();
        grp.add(ring, disc);
        this.place(grp, pt, 0.12);
        this.wards.push({ space: pt.space, x: pt.x, z: pt.z, r: m.r, t: 20, obj: grp });
        sfx.ice?.();
        hit = 1;
        break;
      }
      case 'bell': {
        for (const a of g.adv.list) {
          if (a.state !== 'alive') continue;
          a.fear = 0;
          a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.2 * piousK(a));
          if (a.goal === 'flee') { a.goal = 'idle'; a.decT = 0; }
          hit++;
        }
        const th = g.townhall;
        if (th) this.fx({ space: 'world', x: th.pos.x, z: th.pos.z }, 'ring', 0xffe0a0, 30);
        g.addNews('어디선가 종이 울렸다. 모험가들이 다시 무기를 든다.', 'good');
        sfx.awaken?.();
        break;
      }
      case 'revive': {
        if (!pt || pt.space !== 'world') { g.ui.toast('마을 땅의 무덤을 눌러 주세요'); return; }
        let best = null;
        let bd = m.r;
        for (const a of g.adv.list) {
          if (a.state !== 'dead' || !a.grave) continue;
          const d = Math.hypot(a.pos.x - pt.x, a.pos.z - pt.z);
          if (d < bd) { bd = d; best = a; }
        }
        if (!best) { g.ui.toast('되살릴 무덤을 눌러 주세요'); return; }
        g.adv.revive(best, true);
        this.fx({ space: 'world', x: best.pos.x, z: best.pos.z }, 'pillar', 0xffffff, 1.2);
        hit = 1;
        break;
      }
      default:
    }
    g.res.faith -= m.cost;
    this.cd[id] = m.cd;
    this.nightUses[id] = (this.nightUses[id] || 0) + 1;
    this.gameUses[id] = (this.gameUses[id] || 0) + 1;
    g.stats.miracles[id] = (g.stats.miracles[id] || 0) + 1;
    g.logEvent('miracle', { id, hit, space: pt?.space ?? null });
    this.aiming = null;
    g.ui.refresh();
  }

  place(obj, pt, lift = 0.1) {
    const g = this.g;
    const y = pt.space === 'world' ? g.hAt(pt.x, pt.z) : 0;
    obj.position.set(pt.x, y + lift, pt.z);
    (pt.space === 'world' ? g.scene : g.dungeons.list[pt.space].scene).add(obj);
  }

  fx(pt, kind, color, r) {
    if (!pt) return;
    const g = this.g;
    let obj;
    if (kind === 'pillar') obj = pillar(color, r, 16);
    if (kind === 'disc') obj = discMesh(r, color, 0.4);
    if (kind === 'ring') obj = ringMesh(r, color, 0.6);
    this.place(obj, pt, kind === 'pillar' ? 0 : 0.15);
    g.effects.push({ obj, life: kind === 'pillar' ? 0.8 : 1.6, t: 0, kind: kind === 'pillar' ? 'pillar' : 'ring' });
  }

  inWard(e) {
    return this.wards.some((w) => w.space === e.space && Math.hypot(w.x - e.pos.x, w.z - e.pos.z) <= w.r);
  }

  update(dt) {
    for (const k of Object.keys(this.cd)) this.cd[k] = Math.max(0, this.cd[k] - dt);
    for (const w of [...this.wards]) {
      w.t -= dt;
      if (w.t <= 0) { w.obj.parent?.remove(w.obj); this.wards.splice(this.wards.indexOf(w), 1); }
    }
  }

  visuals() {
    const g = this.g;
    const m = this.aiming && MIRACLES.find((x) => x.id === this.aiming);
    const pt = g.mousePoint();
    if (!m || !pt) { this.cursor.visible = false; return; }
    const parent = pt.space === 'world' ? g.scene : g.dungeons.list[pt.space]?.scene;
    if (parent && this.cursor.parent !== parent) parent.add(this.cursor);
    this.cursor.visible = true;
    this.cursor.scale.setScalar(m.r || 1);
    this.cursor.position.set(pt.x, (pt.space === 'world' ? g.hAt(pt.x, pt.z) : 0) + 0.15, pt.z);
    for (const w of this.wards) w.obj.rotation.y += 0.01;
  }
}
