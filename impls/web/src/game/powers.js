import * as THREE from 'three';
import * as M from './meshes.js';
import { TREE2 } from './content.js';

// 신의 하수인이 새벽마다 내리는 권능. 강화 트리·건물·연구로는 얻을 수 없는 능력만 둔다.
export const POWERS = [
  { id: 'echo', tag: '손', name: '잔상의 손', desc: '손길이 닿은 자리에 1.5초 뒤 한 번 더 닿습니다 (힘 60%)', up: '잔상의 힘 60% → 120%' },
  { id: 'second', tag: '손', name: '두 번째 손', desc: '작은 손길이 스스로 돌아다니며 캐고 싸웁니다 (힘 50%)', up: '두 번째 손의 힘 두 배, 반경 +30%' },
  { id: 'pull', tag: '손', name: '끌어당김', desc: '손길 주변의 적이 손길 쪽으로 끌려옵니다', up: '끌어당기는 거리·힘 +50%' },
  { id: 'frost', tag: '손', name: '서리 손길', desc: '손길 근처의 적이 절반 속도로 느려집니다', up: '서리 범위 +50%, 느려짐 +20%p' },
  { id: 'finale', tag: '연쇄', name: '연쇄의 끝', desc: '10개 이상 이어진 연쇄가 끝나는 곳에서 크게 폭발합니다' },
  { id: 'judge', tag: '연쇄', name: '하늘의 심판', desc: '적이 있으면 4초마다 가장 단단한 적에게 벼락이 떨어집니다 (손길 피해 8배)', up: '벼락 피해 두 배' },
  { id: 'harvest', tag: '경제', name: '영혼 수확', desc: '적을 처치하면 나무와 돌을 얻습니다(적의 체력 4마다 나무 1 · 돌 0.6)', up: '얻는 나무·돌 두 배' },
  { id: 'golden', tag: '마을', name: '황금 나무', desc: '아침마다 자원을 20배 품은 거대한 나무와 바위가 돋습니다' },
  { id: 'nightwork', tag: '시민', name: '밤의 일꾼', desc: '밤에도 시민이 숨지 않고 일합니다', up: '밤에 시민이 두 배 빠르게 움직이고 일합니다' },
  { id: 'dusk', tag: '마을', name: '긴 황혼', desc: '낮이 25초 길어집니다' },
  { id: 'revive', tag: '건물', name: '되살아나는 터', desc: '밤마다 처음 무너지는 건물 2채가 체력 절반으로 되살아납니다', up: '되살아나는 건물 2채 → 5채' },
  { id: 'shield', tag: '수호', name: '하수인의 방패', desc: '회관이 무너질 때 하루 한 번 막아 내고 주변 적을 크게 다치게 합니다' },
  { id: 'ghosts', tag: '방어', name: '유령 근위대', desc: '밤마다 유령 병사가 함께 싸웁니다 (3명 + 일차의 절반)', up: '유령 병사 두 배' },
  { id: 'warcry', tag: '방어', name: '축복의 손길', desc: '손길이 닿은 병사와 망루가 5초 동안 두 배로 때립니다', up: '축복 5초 → 10초, 두 배 → 세 배' },
  // 83번: 시민·경제·건물·방어 권능
  { id: 'citizenArms', tag: '시민', name: '무장한 시민', desc: '밤에도 시민이 숨지 않고, 가까운 적을 1초마다 때립니다(피해 1.5)', up: '피해 1.5 → 4, 닿는 거리 2.2 → 3' },
  { id: 'swell', tag: '시민', name: '늘어나는 식구', desc: '밤을 넘길 때마다 시민이 둘 늘어납니다', up: '밤마다 시민 2 → 4' },
  { id: 'tithe', tag: '경제', name: '십일조', desc: '시민이 나무·돌 100을 넣을 때마다 에테론 1', up: '100마다 에테론 1 → 2' },
  { id: 'plenty', tag: '경제', name: '풍요의 땅', desc: '바이옴의 나무·바위가 두 배, 다시 자라는 빠르기 +50%', up: '바이옴 두 배 → 세 배, 다시 자라기 +50% → +100%' },
  { id: 'mason', tag: '건물', name: '석공의 축복', desc: '건물 값 −20%', up: '건물 값 −20% → −40%' },
  { id: 'livingWall', tag: '건물', name: '살아있는 목책', desc: '목책·결계석 체력 두 배, 밤에 초당 2%씩 회복', up: '체력 두 배 → 세 배, 밤 회복 2% → 4%' },
  { id: 'beacon', tag: '방어', name: '등불', desc: '망루·벼락탑 사거리 +25%, 피해 +25%', up: '사거리·피해 +25% → +60%' },
  { id: 'rally', tag: '방어', name: '집결의 뿔', desc: '병영 하나의 병사 +2, 병사가 세 배 빨리 채워집니다', up: '병사 +2 → +5, 채움 세 배 → 다섯 배' },
];

export class Powers {
  constructor(g) {
    this.g = g;
    this.own = [];
    this.echoes = [];
    this.judgeTimer = 0;
    this.revives = 0;
    this.shielded = false;
    this.uses = {}; // 권능마다 실제로 작동한 횟수
  }

  get on() { return !!this.g.p.powers; }

  has(id) { return this.own.includes(id); }

  // 83번 11절: 강화 카드(Ⅱ)를 고르면 같은 id가 한 번 더 들어간다. 0 · 1 · 2
  rank(id) { let n = 0; for (const x of this.own) if (x === id) n++; return n; }

  use(id, n = 1) { this.uses[id] = (this.uses[id] || 0) + n; }

  // 아직 없는 것 가운데 셋. 되도록 갈래가 겹치지 않게 고른다.
  // 강화 카드(Ⅱ): 이미 가진 권능만 Ⅱ로 다시 나온다(선행 필요). Ⅱ는 효과가 적어도 두 배라 확실히 세다.
  roll() {
    const only = this.g.p.powerPool;
    const ups = this.g.p.powerUps ? POWERS.filter((x) => x.up && this.rank(x.id) === 1).map((x) => ({ ...x, name: `${x.name} Ⅱ`, desc: x.up, descBolt: undefined, upgrade: true, was: x.desc })) : [];
    const pool = [...POWERS.filter((x) => (!only || only.includes(x.id)) && !this.has(x.id) && !(x.id === 'finale' && !this.g.chain.active())), ...ups];
    const out = [];
    while (out.length < 3 && pool.length) {
      const fresh = pool.filter((x) => !out.some((o) => o.tag === x.tag));
      const from = fresh.length ? fresh : pool;
      const pick = from[Math.floor(this.g.rng() * from.length)];
      pool.splice(pool.indexOf(pick), 1);
      const pair = this.g.p.treeV2 && this.g.awaken.on && this.g.awaken.pairs().find((a) => a.power === pick.id);
      const branch = !pick.upgrade && this.g.p.treeV2 && TREE2.some((n) => n.pw === pick.id);
      const tag = pick.upgrade ? `강화 · ${pick.tag}` : pick.tag;
      out.push({ ...pick, tag, pair: pick.upgrade ? `지금: ${pick.was}` : branch ? (pair ? `손길 갈래의 권능 가지를 강화할 수 있게 됩니다 · 다 강화하면 각성 「${pair.name}」` : '손길 갈래의 권능 가지를 강화할 수 있게 됩니다') : '', apply: () => this.gain(pick.id) });
    }
    return out;
  }

  gain(id) {
    this.own.push(id);
    if (id === 'second' && !this.hand) {
      const c = M.cursorMeshes();
      this.hand = { pos: new THREE.Vector3(3, 0, 3), timer: 0, ring: c.ring };
      c.ring.material.color.set(0xffd166);
      this.g.scene.add(c.ring);
    }
  }

  dayStart() {
    const g = this.g;
    if (!this.on) return;
    this.shielded = false;
    if (this.has('dusk')) g.dayTimer += 25;
    g.troops.dropGhosts();
    if (!this.has('golden')) return;
    for (const type of ['wood', 'stone']) {
      for (let i = 0; i < 60; i++) {
        const a = g.rng() * Math.PI * 2;
        const r = 9 + g.rng() * 8;
        const pos = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
        if (!g.isFree(pos, 1.2)) continue;
        const e = g.addResource(type, pos);
        e.max *= 20;
        e.remaining = e.max;
        e.grove = true;
        e.golden = true;
        e.radius = 1;
        e.baseScale *= 1.9;
        e.gem = M.coreGem();
        e.gem.position.copy(pos);
        g.scene.add(e.gem);
        this.use('golden');
        break;
      }
    }
  }

  nightStart() {
    if (!this.on) return;
    this.revives = 0;
    if (this.has('ghosts')) {
      const n = (3 + Math.floor(this.g.day / 2)) * this.rank('ghosts');
      this.g.troops.addGhosts(n);
      this.use('ghosts', n);
    }
  }

  // 손길 한 번
  onTouch(pos) {
    const g = this.g;
    if (g.p.judgeTouch) this.judgeTouch(pos);
    if (this.has('echo')) this.echoes.push({ pos: pos.clone(), at: g.t + 1.5 });
    if (!this.has('warcry')) return;
    const r = g.s.radius + 0.6;
    for (const o of [...g.troops.list, ...g.buildings.filter((b) => b.built && (b.type === 'tower' || b.type === 'bolt'))]) {
      if (Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) - o.radius > r) continue;
      if (!(o.blessed > g.t)) this.use('warcry');
      o.blessed = g.t + 5 * this.rank('warcry');
    }
  }

  blessing(o) { return o.blessed > this.g.t ? 1 + this.rank('warcry') : 1; }

  enemySpeed(e) {
    if (!this.has('frost')) return 1;
    const c = this.g.cursor.pos;
    const r2 = this.rank('frost') >= 2;
    return Math.hypot(e.pos.x - c.x, e.pos.z - c.z) < this.g.s.radius * 1.8 * (1 + 0.5 * this.g.lv('f2')) * (r2 ? 1.5 : 1) ? Math.max(0.1, 0.5 - 0.15 * this.g.lv('f1') - (r2 ? 0.2 : 0)) : 1;
  }

  update(dt) {
    const g = this.g;
    if (!this.own.length) return;
    const due = this.echoes.filter((x) => x.at <= g.t);
    if (due.length) {
      this.echoes = this.echoes.filter((x) => x.at > g.t);
      for (const x of due) {
        if (!g.touchAt(x.pos, g.s.radius, g.s.power * 0.6 * this.rank('echo'), g.s.maxTargets)) continue;
        this.use('echo');
        const ring = M.pulseRing();
        ring.position.x = x.pos.x;
        ring.position.z = x.pos.z;
        ring.material.color.set(0xc9a7ff);
        g.addEffect(ring, 0.3, 'pulse');
      }
    }
    if (this.hand) this.moveHand(dt);
    if (this.has('pull')) {
      const c = g.cursor.pos;
      const pk = this.rank('pull') >= 2 ? 1.5 : 1;
      for (const e of g.enemies) {
        const d = Math.hypot(e.pos.x - c.x, e.pos.z - c.z);
        if (d < 0.8 || d > g.s.radius * 2.5 * (1 + 0.2 * g.lv('p1')) * pk || g.awaken.form?.holds(e)) continue;
        const step = Math.min(d, (e.elite ? 1.2 : 2.4) * (1 + 0.6 * g.lv('p2')) * pk * dt);
        e.pos.x += ((c.x - e.pos.x) / d) * step;
        e.pos.z += ((c.z - e.pos.z) / d) * step;
        this.use('pull', dt);
      }
    }
    if (this.has('judge') && g.p.judgeTouch) this.judgeTimer += dt;
    else if (this.has('judge') && g.enemies.length) {
      this.judgeTimer += dt;
      if (this.judgeTimer >= this.judgeEvery()) {
        this.judgeTimer = 0;
        const e = g.enemies.reduce((a, b) => (b.hp > a.hp ? b : a));
        g.addEffect(M.beam(e.pos.clone().setY(26), e.pos.clone().setY(0.3)), 0.35);
        g.world.addShake(0.25);
        e.hp -= g.s.power * g.s.attackMult * this.judgeMult();
        e.pulse = 1;
        this.use('judge');
        if (e.hp <= 0) g.killEnemy(e, 'chain');
      }
    }
  }

  // 손길이 짚은 적 가운데 가장 단단한 것에 벼락
  judgeTouch(pos) {
    const g = this.g;
    if (!this.has('judge') || this.judgeTimer < this.judgeEvery()) return;
    const near = g.enemies.filter((e) => Math.hypot(e.pos.x - pos.x, e.pos.z - pos.z) - e.radius <= g.s.radius);
    if (!near.length) return;
    this.judgeTimer = 0;
    const e = near.reduce((a, b) => (b.hp > a.hp ? b : a));
    g.addEffect(M.beam(e.pos.clone().setY(26), e.pos.clone().setY(0.3)), 0.35);
    g.world.addShake(0.25);
    e.hp -= g.s.power * g.s.attackMult * this.judgeMult();
    e.pulse = 1;
    this.use('judge');
    if (e.hp <= 0) g.killEnemy(e, 'chain');
  }

  // 트리의 권능 가지(81번 3.4)
  judgeEvery() { return 4 - 0.5 * this.g.lv('j1'); }

  judgeMult() { return (8 + 4 * this.g.lv('j2')) * this.rank('judge'); }

  moveHand(dt) {
    const g = this.g;
    const h = this.hand;
    const t = g.awaken.moveHand(h, dt) ? null : g.nearest(g.enemies, h.pos) || g.nearest(g.resources, h.pos);
    if (t) g.moveTo({ pos: h.pos, mesh: h.ring }, t.pos, 0.4, 9, dt);
    h.ring.rotation.set(-Math.PI / 2, 0, 0);
    h.ring.position.set(h.pos.x, 0.06, h.pos.z);
    const r = g.s.radius * 0.7 * (1 + 0.3 * g.lv('s2')) * (this.rank('second') >= 2 ? 1.3 : 1);
    h.ring.scale.setScalar(r);
    h.ring.visible = !g.awaken.form?.handPos;
    if (!h.ring.visible) return;
    h.timer += dt;
    if (h.timer < g.s.interval * 1.2) return;
    h.timer = 0;
    if (g.touchAt(h.pos, r, g.s.power * (0.5 + 0.1 * g.lv('s1')) * this.rank('second'), Math.max(1, Math.ceil(g.s.maxTargets / 2)) + g.lv('s2'))) this.use('second');
  }

  onKill(e) {
    const g = this.g;
    if (!this.has('harvest')) return;
    // 83번 적 종류: 적의 체력만큼(체력 4마다 나무 1·돌 0.6). 수백 마리라 날마다 늘리지 않는다.
    const n = (e.type ? e.maxHp / 4 : Math.round(4 * Math.pow(1.45, g.day - 1) * (e.elite ? 3 : 1))) * this.rank('harvest');
    g.addRes('wood', n, 'harvest');
    g.addRes('stone', n * 0.6, 'harvest');
    this.use('harvest', n);
    if (!e.type || n >= 3) g.ui.float(e.pos, `+${Math.round(n)}`, 'var(--wood)');
  }

  // 무너지려는 건물을 막아 내면 true
  save(b) {
    const g = this.g;
    if (b === g.townhall && this.has('shield') && !this.shielded) {
      this.shielded = true;
      this.use('shield');
      b.hp = b.maxHp * 0.5;
      for (const e of [...g.enemies]) {
        const d = Math.hypot(e.pos.x - b.pos.x, e.pos.z - b.pos.z);
        if (d > 9) continue;
        e.hp -= g.s.power * g.s.attackMult * 12;
        if (e.hp <= 0) g.killEnemy(e, 'chain');
      }
      g.world.addShake(0.8);
      g.ui.banner('하수인의 방패', '회관이 무너지는 것을 막았습니다');
      return true;
    }
    if (b !== g.townhall && b.built && this.has('revive') && g.phase === 'night' && this.revives < (this.rank('revive') >= 2 ? 5 : 2)) {
      this.revives++;
      this.use('revive');
      b.hp = b.maxHp * 0.5;
      g.ui.toast(`${b.def.name}이(가) 되살아났습니다`);
      return true;
    }
    return false;
  }
}
