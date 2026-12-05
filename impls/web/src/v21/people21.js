import { humanoid } from '../v18/models18.js';
import { DUSK, LIGHT, JOBS, BUILD, NAMES, RES } from './content21.js';

// 시민(P21): 돈도 배고픔도 없다. 나무꾼·석공·목수 셋 중 하나를 맡는데, 무엇을 맡을지는 마을이 정한다:
// 큐의 앞쪽 건물에 모자란 재료(창고 것을 빼고)를 보고 사람을 나눈다(plan). 밤에는 집에 들어간다.
const RATE = { wood: 0.22, stone: 0.15 }; // 캐는 1초에 얻는 양
const CARRY = 3;

export class People {
  constructor(g) {
    this.g = g;
    this.list = [];
    this.nameI = Math.floor(g.rng() * NAMES.length);
    this.planT = 0;
    this.arriveT = 8;
    this.need = { wood: 0, stone: 0 };
    this.want = { wood: 0, stone: 0, build: 0 };
  }

  start(manor) {
    for (let i = 0; i < (this.g.p.startCitizens ?? 5); i++) {
      const c = this.spawn(manor.pos);
      this.moveIn(c, manor);
    }
    this.plan(true);
  }

  spawn(pos) {
    const g = this.g;
    const model = humanoid({ skin: [0xe0b090, 0xd8a878, 0xc89060][Math.floor(g.rng() * 3)], shirt: JOBS.wood.shirt, pants: 0x4a4038, scale: 0.78 });
    const p = { x: pos.x + (g.rng() - 0.5) * 3, z: pos.z + (g.rng() - 0.5) * 3 };
    model.position.set(p.x, g.hAt(p.x, p.z), p.z);
    g.scene.add(model);
    const name = NAMES[this.nameI++ % NAMES.length] + (this.nameI > NAMES.length ? String(Math.floor(this.nameI / NAMES.length) + 1) : '');
    const c = { id: (this.cid = (this.cid || 0) + 1), name, pos: p, model, job: 'wood', home: null, thoughts: [], carry: null, hp: 30, maxHp: 30, speed: g.p.citizenSpeed || 3.8, moving: 0, act: 0, t: 0 };
    this.list.push(c);
    this.setShirt(c);
    return c;
  }

  setShirt(c) {
    const body = c.model.userData.body;
    const shirtMesh = body.children.find((o) => o.isMesh && Math.abs(o.position.y - 0.9) < 0.01);
    if (!shirtMesh) return;
    const m = shirtMesh.material.clone();
    m.color.setHex(JOBS[c.job].shirt);
    shirtMesh.material = m;
    c.model.userData.lArm.children[0].material = m;
    c.model.userData.rArm.children[0].material = m;
  }

  think(c, text) {
    c.thoughts.unshift({ day: this.g.day, text });
    if (c.thoughts.length > 6) c.thoughts.length = 6;
  }

  // ---------- 잠자리와 이주 ----------
  bedsOf(b) { return b.done && !b.ruined ? b.beds || 0 : 0; }
  beds() { return this.g.buildings.reduce((s, b) => s + this.bedsOf(b), 0); }
  freeBed() { return this.g.buildings.find((b) => this.bedsOf(b) > b.residents.length) || null; }

  moveIn(c, b) {
    if (c.home && c.home !== b) c.home.residents = c.home.residents.filter((x) => x !== c);
    c.home = b;
    if (!b.residents.includes(c)) b.residents.push(c);
  }

  arrive() {
    const g = this.g;
    const bed = this.freeBed();
    if (!bed) return;
    const m = g.manor;
    const a = g.rng() * Math.PI * 2;
    const from = g.terrain.nearestOpen(m.pos.x + Math.cos(a) * 36, m.pos.z + Math.sin(a) * 36);
    const c = this.spawn(from);
    this.moveIn(c, bed);
    g.stats.immigrants++;
    this.think(c, `빈 잠자리가 있다는 소문을 듣고 왔다(${BUILD[bed.type].name}).`);
    g.ui?.flashCit?.(c, '🙋 새 시민', 'gold', 5);
    g.addNews(`${c.name}(이) 마을에 왔다(🛏 ${bed.type === 'manor' ? '영주관' : '집'}).`, 'good');
    this.plan(true);
  }

  // ---------- 일 나누기: 큐에 모자란 것을 보고 ----------
  plan(now = false) {
    if (!now && this.planT > 0) return;
    this.planT = 3;
    const g = this.g;
    const L = this.list;
    if (!L.length) return;
    // 큐 앞쪽 네 개가 바라는 재료 − 창고
    const want = { wood: 0, stone: 0 };
    for (const q of g.queue.slice(0, 4)) { const n = g.queueNeed(q); want.wood += n.wood; want.stone += n.stone; }
    const need = { wood: Math.max(0, want.wood - g.stock.wood), stone: Math.max(0, want.stone - g.stock.stone) };
    this.need = need;
    // 목수: 재료가 다 들어온 공사장 하나에 둘, 세울 나무가 있는 울타리에 둘, 고칠 것이 있으면 하나 더
    const ready = (b) => (b?.rb ? b.ruined && b.rb.wood >= b.rb.needWood : b?.site && b.site.wood >= b.site.needWood && b.site.stone >= b.site.needStone);
    const fenceOk = (q) => q.type === 'fence' && q.fenceSet && (g.fence.tear?.length || g.fence.segs.some((s) => !s.built && (s.paid || g.stock.wood >= 1)));
    const sites = g.queue.filter((q) => ready(q.b) || fenceOk(q)).length;
    // 고칠 것이 있으면 목수 하나 더. 울타리 수리는 나무가 들지 않으니 창고가 비어도 둔다(P22: 전에는 🪵1 이상일 때만이라 부서진 울타리가 그대로 남았다)
    const fenceHurt = g.fence.segs.some((s) => s.built && s.hp < s.maxHp);
    const repair = g.p.fallRise ? (fenceHurt || (this.repairWork() && g.stock.wood >= 1) ? 1 : 0) : this.repairWork() && g.stock.wood >= 1 ? 1 : 0;
    let build = Math.min(Math.ceil(L.length * 0.5), sites * 2 + repair);
    if ((sites || repair) && build < 1) build = 1;
    const rest = L.length - build;
    let wood;
    const sum = need.wood + need.stone;
    if (sum > 0) {
      wood = Math.round(rest * (need.wood / sum));
      if (need.wood > 0 && wood < 1 && rest > 0) wood = 1;
      if (need.stone > 0 && rest - wood < 1 && rest > 1) wood = rest - 1;
    } else {
      // 모자란 게 없으면 넉넉히 쌓아 둔다(나무를 조금 더)
      const w = g.stock.wood;
      const s = g.stock.stone;
      wood = Math.round(rest * (w > s * 2.5 ? 0.4 : 0.62));
    }
    wood = Math.max(0, Math.min(rest, wood));
    this.want = { wood, stone: rest - wood, build };
    // 지금 맡은 일을 되도록 지키며 모자란 쪽으로 옮긴다
    const cur = { wood: [], stone: [], build: [] };
    for (const c of L) cur[c.job].push(c);
    const over = [];
    for (const k of ['wood', 'stone', 'build']) {
      const extra = cur[k].length - this.want[k];
      if (extra > 0) over.push(...cur[k].filter((c) => !c.carry).slice(0, extra), ...cur[k].filter((c) => c.carry).slice(0, Math.max(0, extra - cur[k].filter((c) => !c.carry).length)));
    }
    for (const k of ['build', 'wood', 'stone']) {
      let lack = this.want[k] - cur[k].length;
      while (lack > 0 && over.length) {
        const c = over.shift();
        this.setJob(c, k, need);
        lack--;
      }
    }
  }

  setJob(c, job, need) {
    if (c.job === job) return;
    const old = c.job;
    c.job = job;
    c.node = null;
    c.site = null;
    c.seg = null;
    c.tear = null;
    this.setShirt(c);
    const why = job === 'build' ? '지을 것이 생겼다' : need[job] > 0 ? `${RES[job].icon} ${Math.ceil(need[job])} 모자람` : `${RES[job].icon} 쌓아 두기`;
    this.think(c, `${JOBS[old].name}에서 ${JOBS[job].name}(으)로: ${why}.`);
    // 말풍선: 무슨 일에서 무슨 일로, 왜(예: 🪓나무꾼 → 🔨목수 · 지을 것이 생겼다)
    if (!this.g.botUsed) this.g.ui?.flashCit?.(c, `${JOBS[old].icon}${JOBS[old].name} → ${JOBS[job].icon}${JOBS[job].name} · ${why}`, 'info', 4);
    this.g.logEvent('job', { name: c.name, from: old, to: job });
  }

  // 고칠 것: 부서진 울타리 칸, 다친 건물(영주관 먼저)
  repairWork() {
    const g = this.g;
    if (g.fence.segs.some((s) => s.built && s.hp < s.maxHp)) return true;
    return g.buildings.some((b) => (b.done || b.ruined) && !b.rb && b.hp < b.maxHp);
  }

  onDawn() { for (const c of this.list) c.hp = c.maxHp; }

  hurt(c, dmg, by) {
    c.hp -= dmg;
    c.fleeT = 6;
    if (c.hp > 0) return;
    this.remove(c);
    this.g.scene.remove(c.model);
    this.g.stats.died++;
    this.g.addNews(`${c.name}(이) ${by}에게 쓰러졌다.`, 'bad');
    this.g.ui?.alert?.(`💀 ${c.name}(이) ${by}에게 쓰러졌다.`);
    this.plan(true);
  }

  remove(c) {
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
    if (c.home) c.home.residents = c.home.residents.filter((x) => x !== c);
    if (c.node) c.node.busy = Math.max(0, c.node.busy - 1);
    if (this.g.selected?.ref === c) this.g.select(null);
  }

  // ---------- 매 프레임 ----------
  update(dt) {
    const g = this.g;
    this.planT -= dt;
    this.supplyT = (this.supplyT || 0) - dt;
    if (this.supplyT <= 0) { this.supplyT = 1; g.supplySites(); }
    this.plan();
    const tod = g.tod;
    // 이주: 밝을 때, 빈 잠자리가 있으면 몇 초마다 한 명
    if (tod < LIGHT - 20 && this.list.length < (g.p.popCap ?? 40)) {
      this.arriveT -= dt;
      if (this.arriveT <= 0) { this.arriveT = g.p.arriveEvery ?? 12; if (this.freeBed()) this.arrive(); }
    }
    for (const c of [...this.list]) {
      c.moving = 0;
      if (c.act > 0) c.act = Math.max(0, c.act - dt * 2);
      if (c.fleeT > 0) { c.fleeT -= dt; this.goHome(c, dt); continue; }
      if (tod >= DUSK) { this.goHome(c, dt); continue; }
      c.model.visible = true;
      // 늑대가 가까우면 피한다
      const w = g.wild.nearestWolf(c.pos, 6);
      if (w) { c.fleeT = 5; this.think(c, '늑대를 보고 집으로 달아났다.'); continue; }
      this.work(c, dt);
    }
  }

  goHome(c, dt) {
    const h = c.home && !c.home.ruined ? c.home : this.g.manor;
    const d = this.moveTo(c, h.pos.x, h.pos.z, h.r + 0.3, c.speed * 1.3, dt);
    c.model.visible = d > 0.1;
  }

  work(c, dt) {
    if (c.carry) { this.deliver(c, dt); return; }
    if (c.job === 'build') { if (!this.buildWork(c, dt)) this.gather(c, this.need.stone > this.need.wood ? 'stone' : 'wood', dt); return; }
    this.gather(c, c.job, dt);
  }

  deliver(c, dt) {
    const g = this.g;
    const m = g.manor;
    if (this.moveTo(c, m.pos.x + 2.6, m.pos.z, m.r + 1.4, c.speed, dt) > 0) return;
    g.stock[c.carry.res] += c.carry.n;
    g.stats.gathered[c.carry.res] += c.carry.n;
    c.carry = null;
  }

  gather(c, res, dt) {
    const g = this.g;
    const type = res === 'wood' ? 'tree' : 'rock';
    const m = g.manor;
    if (!c.node || !g.nodes.includes(c.node) || c.node.type !== type) {
      let best = null;
      let bd = 90;
      for (const n of g.nodes) {
        if (n.type !== type || (n.avoidUntil || 0) > g.t) continue;
        if (n.nearDen == null) n.nearDen = g.wild.dens.some((d) => Math.hypot(d.pos.x - n.pos.x, d.pos.z - n.pos.z) < 22);
        if (n.nearDen) continue;
        const d = Math.hypot(n.pos.x - m.pos.x, n.pos.z - m.pos.z) + n.busy * 5;
        if (d < bd) { bd = d; best = n; }
      }
      if (c.node) c.node.busy = Math.max(0, c.node.busy - 1);
      c.node = best;
      c.t = 0;
      if (!best) return;
      best.busy++;
    }
    const n = c.node;
    const d = this.moveTo(c, n.pos.x, n.pos.z, 1.0, c.speed, dt);
    c.stuckT = (c.stuckT || 0) + dt;
    if (c.stuckT > 3) {
      if (d > 0 && c.stuckFrom && Math.hypot(c.pos.x - c.stuckFrom.x, c.pos.z - c.stuckFrom.z) < 1) { n.avoidUntil = g.t + 60; n.busy = Math.max(0, n.busy - 1); c.node = null; }
      c.stuckT = 0;
      c.stuckFrom = { x: c.pos.x, z: c.pos.z };
    }
    if (!c.node || d > 0) return;
    c.t += dt;
    if (Math.floor(c.t * 2) !== Math.floor((c.t - dt) * 2)) c.act = 1;
    if (c.t >= CARRY / (RATE[res] * (this.g.p.gatherMult ?? 1)) / 2.2) {
      const amt = Math.min(n.amount, this.g.p.carry ?? CARRY);
      n.amount -= amt;
      c.carry = { res, n: amt };
      c.t = 0;
      if (n.amount <= 0) { n.busy = 0; g.removeNode(n); c.node = null; }
    }
  }

  // 목수: 큐의 공사장(재료가 다 들어온 곳) → 울타리 칸 → 고치기
  buildWork(c, dt) {
    const g = this.g;
    // 다시 세우기(잔해, 🪵가 다 들어옴)도 큐의 공사장처럼 맡는다
    const ready = (b) => b && g.buildings.includes(b) && (b.rb ? b.ruined && b.rb.wood >= b.rb.needWood : b.site && b.site.wood >= b.site.needWood && b.site.stone >= b.site.needStone);
    let site = ready(c.site) ? c.site : null;
    if (!site) {
      let bd = Infinity;
      for (const q of g.queue) {
        if (!ready(q.b)) continue;
        const d = Math.hypot(q.b.pos.x - c.pos.x, q.b.pos.z - c.pos.z) + this.list.filter((o) => o.site === q.b).length * 12;
        if (d < bd) { bd = d; site = q.b; }
      }
      c.site = site;
    }
    if (site && site.rb) { this.rebuildOn(c, site, dt); return true; }
    if (site) { this.buildOn(c, site, dt); return true; }
    if (this.fenceWork(c, dt)) return true;
    return this.repair(c, dt);
  }

  // 잔해 다시 세우기: 🪵는 큐에서 미리 받았다. 체력 절반이 되면 선다
  rebuildOn(c, b, dt) {
    if (this.moveTo(c, b.pos.x, b.pos.z, b.r + 0.8, c.speed, dt) > 0) return;
    c.act = 1;
    b.hp = Math.min(b.maxHp, b.hp + 10 * dt * (this.g.p.buildMult ?? 1));
    if (b.hp >= b.maxHp * 0.5) { c.site = null; this.g.rebuilt(b); }
  }

  buildOn(c, b, dt) {
    if (this.moveTo(c, b.pos.x, b.pos.z, b.r + 0.8, c.speed, dt) > 0) return;
    c.act = (Math.sin(this.g.t * 6 + c.id) + 1) * 0.5;
    if (b.planned) this.g.startSite(b);
    const s = b.site;
    const d = BUILD[b.type];
    s.work += dt * (this.g.p.buildMult ?? 1);
    b.progress = Math.min(1, s.work / d.work);
    if (s.work >= d.work) {
      b.done = true;
      b.progress = 1;
      b.site = null;
      this.g.refreshModel(b);
      c.site = null;
      this.g.completed(b);
    }
  }

  fenceWork(c, dt) {
    const g = this.g;
    const F = g.fence;
    // P22: 둘레가 바뀌면 옛 칸 철거가 먼저. 철거가 다 끝나야 새 칸을 세운다(다친 칸 수리는 함께)
    if (c.tear && !F.tear?.includes(c.tear)) c.tear = null;
    if (F.tear?.length) {
      let t = c.tear && F.tear.includes(c.tear) ? c.tear : null;
      if (!t) {
        let bd = Infinity;
        for (const q of F.tear) {
          const d = Math.hypot(q.pos.x - c.pos.x, q.pos.z - c.pos.z) + (this.list.some((o) => o !== c && o.tear === q) ? 40 : 0);
          if (d < bd) { bd = d; t = q; }
        }
        c.tear = t;
      }
      if (t) {
        c.seg = null;
        if (this.moveTo(c, t.pos.x, t.pos.z, 1.1, c.speed, dt) > 0) return true;
        c.act = (Math.sin(g.t * 6 + c.id) + 1) * 0.5;
        t.tearWork += dt * (g.p.buildMult ?? 1);
        if (t.tearWork >= BUILD.fence.work * 0.5) { g.fenceTorn(t); c.tear = null; }
        return true;
      }
    }
    if (!F.segs.length) return false;
    const tearing = !!F.tear?.length;
    let seg = c.seg && F.segs.includes(c.seg) && (!c.seg.built || c.seg.hp < c.seg.maxHp) && !(tearing && !c.seg.built) ? c.seg : null;
    if (!seg) {
      let bd = Infinity;
      for (const q of F.segs) {
        if (q.built && q.hp >= q.maxHp) continue;
        if (tearing && !q.built) continue;
        if (!q.paid && g.stock.wood < 1) continue;
        const taken = this.list.some((o) => o !== c && o.seg === q);
        const dd = Math.hypot(q.pos.x - c.pos.x, q.pos.z - c.pos.z) + (taken ? 40 : 0) + (q.built ? -8 : 0);
        if (dd < bd) { bd = dd; seg = q; }
      }
      c.seg = seg;
    }
    if (!seg) return false;
    if (this.moveTo(c, seg.pos.x, seg.pos.z, 1.1, c.speed, dt) > 0) return true;
    c.act = (Math.sin(g.t * 6 + c.id) + 1) * 0.5;
    if (!seg.paid) { if (g.stock.wood < 1) { c.seg = null; return false; } g.stock.wood -= 1; seg.paid = true; }
    if (!seg.built) {
      seg.work += dt * (g.p.buildMult ?? 1);
      if (seg.work >= BUILD.fence.work) { g.fenceBuilt(seg); c.seg = null; }
      return true;
    }
    const was = seg.hp;
    seg.hp = Math.min(seg.maxHp, seg.hp + 14 * dt * (g.p.buildMult ?? 1));
    if (was <= 0 && seg.hp > 0) g.fenceLook(seg);
    if (seg.hp >= seg.maxHp) c.seg = null;
    return true;
  }

  // 다친 건물 고치기: 25 체력마다 🪵1
  repair(c, dt) {
    const g = this.g;
    const dmg = g.buildings.filter((b) => (b.done || b.ruined) && !b.rb && b.hp < b.maxHp).sort((a, b) => (a.type === 'manor' ? -1 : 0) - (b.type === 'manor' ? -1 : 0) || a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (!dmg || g.stock.wood < 1) return false;
    if (this.moveTo(c, dmg.pos.x, dmg.pos.z, dmg.r + 0.8, c.speed, dt) > 0) return true;
    c.act = 1;
    const hp = Math.min(dmg.maxHp - dmg.hp, 10 * dt);
    dmg.repairAcc = (dmg.repairAcc || 0) + hp;
    if (dmg.repairAcc >= 25) { dmg.repairAcc -= 25; g.stock.wood -= 1; }
    dmg.hp += hp;
    if (dmg.ruined && dmg.hp >= dmg.maxHp * 0.5) {
      dmg.ruined = false;
      dmg.done = true;
      g.refreshModel(dmg);
      g.addNews(`목수들이 무너진 ${BUILD[dmg.type].name}(을) 다시 세웠다.`, 'good');
    }
    return true;
  }

  // ---------- 걷기(칸 길찾기) ----------
  moveTo(e, tx, tz, reach, speed, dt) {
    const g = this.g;
    const dx = tx - e.pos.x;
    const dz = tz - e.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= reach) { e.path = null; return 0; }
    let gx = tx;
    let gz = tz;
    const T = g.terrain;
    if (!T.clear(e.pos.x, e.pos.z, tx, tz)) {
      const stale = !e.path || !e.pathGoal || Math.hypot(e.pathGoal.x - tx, e.pathGoal.z - tz) > 3 || (e.pathT = (e.pathT || 0) - dt) < 0;
      if (stale && g.pathBudget > 0) { g.pathBudget--; e.path = T.path(e.pos.x, e.pos.z, tx, tz) || []; e.pathGoal = { x: tx, z: tz }; e.pathT = 4 + Math.random() * 2; }
      if (!e.path) e.path = [];
      while (e.path.length && Math.hypot(e.path[0].x - e.pos.x, e.path[0].z - e.pos.z) < 0.7) e.path.shift();
      if (e.path.length > 1 && T.clear(e.pos.x, e.pos.z, e.path[1].x, e.path[1].z)) e.path.shift();
      if (e.path.length) { gx = e.path[0].x; gz = e.path[0].z; }
    } else e.path = null;
    const ddx = gx - e.pos.x;
    const ddz = gz - e.pos.z;
    const dd = Math.hypot(ddx, ddz) || 1;
    const step = Math.min(speed * dt, dd);
    let nx = e.pos.x + (ddx / dd) * step;
    let nz = e.pos.z + (ddz / dd) * step;
    if (T.blocked(nx, nz)) {
      if (!T.blocked(nx, e.pos.z)) nz = e.pos.z;
      else if (!T.blocked(e.pos.x, nz)) nx = e.pos.x;
      else { nx = e.pos.x; nz = e.pos.z; e.path = null; }
    }
    e.pos.x = nx;
    e.pos.z = nz;
    e.face = Math.atan2(ddx, ddz);
    e.moving = 1;
    return Math.max(0.0001, dist - step);
  }

  summary() {
    const jobs = { wood: 0, stone: 0, build: 0 };
    for (const c of this.list) jobs[c.job]++;
    return { pop: this.list.length, beds: this.beds(), jobs, homeless: this.list.filter((c) => !c.home || c.home.ruined).length };
  }
}
