// 개발용 자동 플레이 봇. 브라우저 콘솔에서 `afterlifeBot.run(game, 600)`처럼 쓴다.
// 화면 없이 시뮬레이션만 빠르게 돌려 진행 불가·오류·대략적인 경제 흐름을 확인한다.
// 봇 결과는 재미의 증거가 아니다.

const SPOTS = [];
for (let r = 5; r <= 13; r += 2.5) {
  for (let a = 0; a < 8; a++) SPOTS.push([Math.cos((a / 8) * Math.PI * 2 + r) * r, Math.sin((a / 8) * Math.PI * 2 + r) * r]);
}

export const BOT_STYLES = {
  // 가장 싼 강화부터, 건설 목록 순서대로 짓는다.
  balanced: { build: (g) => g.f.buildings, tree: 'cheapest', retarget: 1, cursorSpeed: 18 },
  // 집을 우선 짓는다(시민 자동화 극단).
  houses: { build: (g) => (g.f.buildings.includes('house') ? ['house'] : g.f.buildings), tree: 'cheapest', retarget: 1, cursorSpeed: 18 },
  // 아무것도 사지 않는다(손길만).
  idle: { build: () => [], tree: 'none', retarget: 1, cursorSpeed: 18 },
  // 사람 기록(2026-11-24 연쇄 켬)을 흉내 낸다: 공명석·밀집 지점을 노리고 많이 짓고 몰아서 바친다.
  eager: { build: (g) => byRatio(g), tree: 'priority', retarget: 0.5, cursorSpeed: 20, dense: true, offer: true, wide: true },
  // eager와 같지만 2일차부터 제단이 하나라도 있으면 30초마다 바친다(조정판 사람 기록처럼 일찍 바침).
  offering: { build: (g) => byRatio(g), tree: 'priority', retarget: 0.5, cursorSpeed: 20, dense: true, offer: true, offerDay: 2, offerAltars: 1, offerEvery: 600, wide: true },
};

// offering과 같고, 은총이 열리면 6초 가운데 2초는 시민이 모인 곳을 쓴다.
BOT_STYLES.village = { ...BOT_STYLES.offering, tend: true };

// 세 갈래판: 방어를 한 갈래에 몰거나 고르게 나눈다. 짓는 비율과 연구가 다르다.
const PROD = { house: 30, lumber: 9, quarry: 9, altar: 14 };
BOT_STYLES.soul = { ...BOT_STYLES.village, ratio: PROD, lines: ['soul'] };
BOT_STYLES.tower = { ...BOT_STYLES.village, ratio: { ...PROD, tower: 18 }, lines: ['tower'] };
BOT_STYLES.troop = { ...BOT_STYLES.village, ratio: { ...PROD, barracks: 7 }, lines: ['troop'] };
BOT_STYLES.mix = { ...BOT_STYLES.village, ratio: { ...PROD, tower: 8, barracks: 3 }, lines: ['soul', 'tower', 'troop'] };
BOT_STYLES.none = { ...BOT_STYLES.village, ratio: PROD, lines: [] };
for (const s of ['soul', 'tower', 'troop', 'mix', 'none']) {
  const st = BOT_STYLES[s];
  st.build = (g) => g.f.buildings.filter((b) => st.ratio[b]).sort((a, b) => countAll(g, a) / st.ratio[a] - countAll(g, b) / st.ratio[b]);
}

const WIDE_SPOTS = [];
for (let r = 5; r <= 21; r += 2.6) {
  const n = Math.floor((Math.PI * 2 * r) / 3);
  for (let a = 0; a < n; a++) WIDE_SPOTS.push([Math.cos((a / n) * Math.PI * 2) * r, Math.sin((a / n) * Math.PI * 2) * r]);
}

const RATIO = { house: 30, workshop: 14, altar: 17, tower: 12 };
const byRatio = (g) => [...g.f.buildings].sort((a, b) => countAll(g, a) / RATIO[a] - countAll(g, b) / RATIO[b]);
const countAll = (g, type) => g.buildings.filter((b) => b.type === type).length;

const PRIORITY = ['sweep', 'dSoul', 'j1', 'j2', 'p1', 'p2', 'awaken', 'radius', 'speed', 'power', 'multi', 'ready', 'ripple', 'surge', 'bounty', 'echo', 'villageEcho', 'multi', 'strike'];
function buyPriority(g) {
  for (let guard = 0; guard < 30; guard++) {
    const opts = g.treeNodes().filter((n) => g.nodeState(n).canBuy);
    if (!opts.length) return;
    const rank = (n) => (g.lv(n.id) > 1 ? 20 : 0) + (PRIORITY.indexOf(n.id) + 1 || 15);
    opts.sort((a, b) => rank(a) - rank(b));
    if (!g.buyNode(opts[0])) return;
  }
}

// 주변에 같은 대상이 가장 많은 것을 고른다. 공명석·대장은 우선한다.
function densest(list, r) {
  let best = null;
  let bestN = -1;
  for (const e of list) {
    const n = list.filter((o) => Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < r).length + (e.core ? 50 : 0);
    if (n > bestN) { bestN = n; best = e; }
  }
  return best;
}

function buyCheapest(g) {
  for (let guard = 0; guard < 20; guard++) {
    const opts = g.treeNodes().map((n) => [n, g.nodeState(n)]).filter(([, s]) => s.canBuy).sort((a, b) => a[1].cost - b[1].cost);
    if (!opts.length || !g.buyNode(opts[0][0])) return;
  }
}

function tryBuild(g, types, spots = SPOTS) {
  if (g.phase === 'night') return;
  for (const type of types) {
    if (!g.canAfford(g.costOf(type))) continue;
    for (const [x, z] of spots) {
      g.startPlacing(type);
      const pl = g.placing;
      pl.ghost.position.set(Math.round(x * 2) / 2, 0, Math.round(z * 2) / 2);
      const rad = Math.max(pl.def.size[0], pl.def.size[2]) * 0.6;
      pl.valid = g.isFree(pl.ghost.position, rad);
      if (pl.valid) { g.tryPlace(); g.cancelPlacing(); return; }
      g.cancelPlacing();
    }
  }
}

// 모달(보상·새벽 정비)을 봇이 처리한다.
function handleModal(g, style) {
  const m = g.ui.modal?.back;
  if (!m) return;
  const choice = m.querySelector('.choice');
  if (choice) {
    const all = [...m.querySelectorAll('.choice')];
    const want = g.botPick && all.find((x) => g.botPick.includes(x.dataset.pid));
    (want || (g.botAvoid && all.find((x) => !g.botAvoid.includes(x.dataset.pid))) || (g.p.powers ? all[Math.floor(g.rng() * all.length)] : choice)).click();
    return;
  }
  if (g.phase === 'tree') {
    if (style.tree === 'cheapest') buyCheapest(g);
    if (style.tree === 'priority') buyPriority(g);
    m.querySelector('[data-a="close"]')?.click();
  }
}

// ---------- 손의 성질(P10) ----------
// 커서가 갈 곳을 매 순간 정한다. 속도는 사람 기록(초당 약 12)에 맞춘다.
const HAND_BASE = { build: () => [], tree: 'none', retarget: 1, cursorSpeed: 12 };
const dense = (g) => densest(g.enemies, 4) || densest(g.resources, 4);

// 한 대상 둘레를 작게 흔들며 쓴다(요령 없이 쓸기).
function wander(g, st, pick = dense) {
  if (!st.target || st.target.dead || g.t > st.until) { st.target = pick(g); st.until = g.t + 1; }
  if (!st.target) return null;
  return { x: st.target.pos.x + Math.cos(g.t * 5) * 1.2, z: st.target.pos.z + Math.sin(g.t * 5) * 1.2 };
}

const anyTarget = (g) => { const l = g.enemies.length ? g.enemies : g.resources; return l[Math.floor(g.t * 7) % l.length]; };

const MOVERS = {
  wander: (g, st) => wander(g, st),
  random: (g, st) => wander(g, st, anyTarget),
  // 빽빽한 곳에 멈췄다가 금빛 구간에 조금 비켜난다. react는 사람이 종소리를 듣고 떼는 시간이다.
  gaze: (g, st) => {
    const z = g.hands.gaze;
    if (!st.stop || st.stop.done || g.t > st.stop.until) {
      const e = dense(g);
      if (!e) return null;
      // 적이 걸어올 자리를 조금 앞서 노린다.
      const lead = e.kind === 'enemy' ? 1.1 : 0;
      const d = Math.hypot(e.pos.x, e.pos.z) || 1;
      st.stop = { x: e.pos.x - (e.pos.x / d) * lead * (e.speed || 0), z: e.pos.z - (e.pos.z / d) * lead * (e.speed || 0), until: g.t + 4 };
    }
    if (z.t >= g.p.gazeFrom + 0.25) { st.stop.done = true; return { x: z.x + 2.5, z: z.z }; }
    return st.stop;
  },
  // 빽빽한 곳을 반지름 2.6으로 돈다.
  trail: (g, st) => {
    if (!st.target || st.target.dead || g.t > st.until) { st.target = dense(g); st.until = g.t + 2; st.a = 0; }
    if (!st.target) return null;
    const { pos } = st.target;
    const m = g.world.mouseGround;
    const a = Math.atan2(m.z - pos.z, m.x - pos.x) + 0.35;
    return { x: pos.x + Math.cos(a) * 2.6, z: pos.z + Math.sin(a) * 2.6 };
  },
  // 아주 빨리 휘돌린다(P10 사람 기록처럼 빠른 자취).
  spin: (g) => { const e = dense(g); if (!e) return null; const a = g.t * 26; return { x: e.pos.x + Math.cos(a) * 4.5, z: e.pos.z + Math.sin(a) * 4.5 }; },
  // 밤에 은총이 없는 아군이 절반을 넘으면 먼저 들르고 나머지는 쓸기
  shepherd: (g, st) => {
    const bare = g.phase === 'night' && g.enemies.length ? g.hands.allies().filter((a) => !g.hands.blessed(a)) : [];
    if (bare.length * 2 > g.hands.allies().length) return g.nearest(bare, g.world.mouseGround).pos;
    const idle = g.phase === 'day' && g.t % 8 < 2 && g.nearest(g.citizens, g.world.mouseGround, (c) => !(c.frenzy > g.t));
    return idle ? idle.pos : wander(g, st);
  },
};
// 큰 각성(P11b): 각성 전에는 그 손의 봇, 뒤에는 새 손에 맞춘 움직임
const loose = (g) => g.enemies.filter((e) => !e.inStorm && !e.statue);
MOVERS.bigStorm = (g, st) => {
  const f = g.awaken.form;
  if (!f) return wander(g, st);
  if (st.fling > g.t) return { ...st.aim, speed: 90 };
  if (f.weight() >= 10 || (f.held.length >= 3 && !loose(g).length)) {
    const e = densest(loose(g), 4);
    const m = g.world.mouseGround;
    const a = e ? Math.atan2(e.pos.z - m.z, e.pos.x - m.x) : Math.atan2(m.z, m.x);
    st.hold ??= g.t + 1.2;
    if (g.t > st.hold) { st.hold = null; st.fling = g.t + 0.15; st.aim = { x: m.x + Math.cos(a) * 14, z: m.z + Math.sin(a) * 14 }; return { ...st.aim, speed: 90 }; }
  }
  const e = densest(loose(g), 4);
  return e ? { x: e.pos.x, z: e.pos.z, speed: 14 } : null;
};
MOVERS.bigIce = (g, st) => {
  const f = g.awaken.form;
  if (!f) return g.hands.gaze ? MOVERS.gaze(g, st) : wander(g, st);
  const list = f.statues;
  const oldest = Math.min(...list.map((s) => s.e.statue - g.t));
  if (st.cut) {
    const s = list.find((x) => !x.queued);
    if (!s || g.t > st.cut) { st.cut = 0; st.spot = null; } else {
      const m = g.world.mouseGround;
      const a = Math.atan2(s.e.pos.z - m.z, s.e.pos.x - m.x);
      return { x: s.e.pos.x + Math.cos(a) * 3, z: s.e.pos.z + Math.sin(a) * 3, speed: 45 };
    }
  }
  if (list.length >= 8 || (list.length && (oldest < 4 || !loose(g).length))) { st.cut = g.t + 1.5; return null; }
  if (!st.spot || g.t > st.spot.until) {
    const e = densest(loose(g), 4);
    if (!e) return null;
    const d = Math.hypot(e.pos.x, e.pos.z) || 1;
    st.spot = { x: e.pos.x - (e.pos.x / d) * 1.5, z: e.pos.z - (e.pos.z / d) * 1.5, until: g.t + 2.4, speed: 18 };
  }
  return st.spot;
};
MOVERS.bigScythe = (g, st) => {
  const f = g.awaken.form;
  if (!f) return MOVERS.trail(g, st);
  if (!st.mid || st.mid.dead || g.t > st.until) { st.mid = densest(g.enemies, 5); st.until = g.t + 1.5; }
  if (!st.mid) return null;
  // 노린 적이 날에 닿도록 조금 떨어진 곳에서 돌린다.
  const a = g.t * (st.rate || 4.4);
  const d = Math.hypot(st.mid.pos.x, st.mid.pos.z) || 1;
  const k = Math.max(0, d - 5.5) / d;
  return { x: st.mid.pos.x * k + Math.cos(a) * 2.6, z: st.mid.pos.z * k + Math.sin(a) * 2.6, speed: 20 };
};
// 큰 각성의 나머지 셋(P11c)
// 여러 무리를 지나며 찍고, 충분히 찍었거나 표식이 꺼지려 하면 멈춘다.
MOVERS.bigFall = (g, st) => {
  const f = g.awaken.form;
  if (!f) return wander(g, st);
  if (st.halt > g.t) return null;
  const fresh = g.enemies.filter((x) => !x.marked && !(x.dry > g.t));
  const oldest = Math.min(...f.marks.map((m) => m.until - g.t));
  if (f.marks.length >= (st.want || 8) || (f.marks.length && (oldest < 2 || !fresh.length))) { st.halt = g.t + g.p.fallWait + 0.15; return null; }
  const e = densest(fresh, 4);
  return e ? { x: e.pos.x + Math.cos(g.t * 6) * 1.5, z: e.pos.z + Math.sin(g.t * 6) * 1.5, speed: 16 } : null;
};
// 가장 빽빽한 무리를 지나 건너편에 멈추기를 되풀이한다.
MOVERS.bigEyes = (g, st) => {
  const f = g.awaken.form;
  if (!f) return MOVERS.gaze(g, st);
  if (!st.spot || f.done || g.t > st.spot.until) {
    const e = densest(g.enemies, 4);
    if (!e) return null;
    const m = g.world.mouseGround;
    const dx = e.pos.x - m.x;
    const dz = e.pos.z - m.z;
    const d = Math.hypot(dx, dz) || 1;
    st.spot = { x: e.pos.x + (dx / d) * 3, z: e.pos.z + (dz / d) * 3, until: g.t + 2.5, speed: 18 };
  }
  return st.spot;
};
// 빽빽한 무리의 안쪽(마을 쪽)에 벽을 그어 막고, 조금 모이면 안에서 바깥으로 민다.
MOVERS.bigWall = (g, st) => {
  const f = g.awaken.form;
  if (!f) return MOVERS.trail(g, st);
  const m = g.world.mouseGround;
  if (!st.mid) {
    st.mid = densest(g.enemies, 4);
    if (!st.mid) return null;
    const d = Math.hypot(st.mid.pos.x, st.mid.pos.z) || 1;
    const ux = st.mid.pos.x / d;
    const uz = st.mid.pos.z / d;
    const r = Math.max(2, d - 2.5);
    const at = (k, s, speed, wait = 0) => ({ x: ux * k - uz * s, z: uz * k + ux * s, speed, wait });
    st.plan = [at(r - 4, -4.5, 70), at(r, -4.5, 70), at(r, 4.5, 20), at(r - 4, 0, 70, 0.6), at(r + 3, 0, 30, 0.1)];
    st.until = g.t + 2;
  }
  const q = st.plan[0];
  if (q && (Math.hypot(q.x - m.x, q.z - m.z) < 0.5 || g.t > st.until)) {
    st.hold ??= g.t + q.wait;
    if (g.t >= st.hold) { st.hold = null; st.plan.shift(); st.until = g.t + 1.6; }
  }
  if (!st.plan.length) st.mid = null;
  return st.plan[0] || null;
};
// 올가미: 무리 위로 천천히 가서 기다렸다가, 다 감기면 원 밖으로 뺀다.
MOVERS.bigLasso = (g, st) => {
  const f = g.awaken.form;
  if (!f) return MOVERS.trail(g, st);
  if (!st.spot || st.spot.dead || g.t > st.until) { st.spot = densest(g.enemies.filter((x) => !f.bound.has(x)), 4) || densest(g.enemies, 4); st.until = g.t + (st.wait || 3); }
  const ks = [...f.bound.values()];
  if (ks.length && (Math.min(...ks) >= (st.want || g.p.lassoMax) || g.t > st.until - 0.05)) {
    if (st.flick) {
      const m = g.world.mouseGround;
      st.spot = null;
      return { x: m.x + 12, z: m.z, speed: 200 };
    }
    f.click();
    st.spot = null;
    return null;
  }
  return st.spot ? { x: st.spot.pos.x, z: st.spot.pos.z, speed: 9 } : null;
};
// 서리 자취: 무리를 가로질러 길게 긋고, 한가운데를 오가며 문지른다.
MOVERS.bigRime = (g, st) => {
  const f = g.awaken.form;
  if (!f) return MOVERS.trail(g, st);
  if (!st.mid || st.mid.dead || g.t > st.until) { st.mid = densest(g.enemies, 4); st.until = g.t + 2.2; st.born = g.t; }
  if (!st.mid) return null;
  const m = st.mid.pos;
  const d = Math.hypot(m.x, m.z) || 1;
  const ux = -m.z / d;
  const uz = m.x / d;
  const age = g.t - st.born;
  // 처음 1초는 무리를 가로로 길게 오가고, 그다음은 가운데를 좁게 문지른다.
  const w = age < 1 ? 4 * Math.sin(age * 6) : 1.2 * Math.sin(age * 14);
  return { x: m.x + ux * w, z: m.z + uz * w, speed: 22 };
};
// 낫을 박자 없이 아주 빨리 떤다.
MOVERS.bigShake = (g, st) => {
  if (!g.awaken.form) return MOVERS.trail(g, st);
  const e = densest(g.enemies, 5);
  if (!e) return null;
  const d = Math.hypot(e.pos.x, e.pos.z) || 1;
  const k = Math.max(0, d - 3.5) / d;
  return { x: e.pos.x * k + Math.cos(g.t * 26) * 2.6, z: e.pos.z * k + Math.sin(g.t * 26) * 2.6, speed: 118 };
};
for (const k of Object.keys(MOVERS)) BOT_STYLES[`hand_${k}`] = { ...HAND_BASE, mover: MOVERS[k], ...(k === 'spin' ? { cursorSpeed: 118 } : {}) };

export function run(g, seconds, styleName = 'balanced') {
  const style = BOT_STYLES[styleName];
  g.botUsed = true;
  const w = g.world;
  const dt = 0.05;
  let retarget = 0;
  let goal = null;
  const moveState = {};
  const st0 = {};
  const errors = [];
  w.pointerInside = true;
  const ray = w.raycaster.ray;
  const orig = ray.intersectPlane;
  ray.intersectPlane = () => null; // 봇이 정한 커서 위치를 프레임 raycast가 덮어쓰지 않게 한다
  try {
    for (let i = 0; i < seconds / dt; i++) {
      if (g.ended) break;
      if (g.paused) {
        for (let k = 0; k < 6 && g.paused; k++) handleModal(g, style);
        if (g.paused) { errors.push(`멈춤: ${g.phase}`); break; }
      }
      retarget -= dt;
      if (style.mover) {
        const q = style.mover(g, moveState);
        goal = q ? { pos: q } : null;
      } else if (retarget <= 0) {
        retarget = style.retarget;
        let target = null;
        if (style.dense) target = densest(g.enemies, 4) || densest(g.resources, 4);
        if (style.tend && g.frenzy.open && !g.enemies.length && g.t % 6 < 2) target = densest(g.citizens, 4);
        else if (style.dense) { /* 위에서 정함 */ }
        else if (g.enemies.length) target = g.nearest(g.enemies, g.townhall ? g.townhall.pos : w.mouseGround);
        if (!target) target = g.buildings.find((b) => b.built && b.hp < b.maxHp - 1) || g.buildings.find((b) => !b.built);
        if (!target) target = g.nearest(g.resources, w.mouseGround);
        if (target) goal = target;
      }
      // 사람 손처럼 커서를 일정 속도로만 옮긴다(순간이동 금지).
      if (goal) {
        const mg = w.mouseGround;
        const dx = goal.pos.x - mg.x;
        const dz = goal.pos.z - mg.z;
        const d = Math.hypot(dx, dz);
        const step = Math.min(d, (goal.pos.speed || style.cursorSpeed) * dt);
        if (d > 0.001) { mg.x += (dx / d) * step; mg.z += (dz / d) * step; }
      }
      if (g.inputMode === 'click') g.cursor.clickQueued = true; // 클릭 시작: 봇은 쉬지 않고 누른다
      // 베이스캠프: 3초 동안 짓고 강화한 뒤 밤으로 간다
      if (g.p.basecamp && g.phase === 'day') { st0.camp = (st0.camp || 0) + dt; if (st0.camp > (style.campWait || 3)) { st0.camp = 0; g.startNight(); } }
      if (style.tree === 'cheapest' && g.p.treeBuyAnytime) buyCheapest(g);
      if (retarget === style.retarget) tryBuild(g, style.build(g), style.wide ? WIDE_SPOTS : SPOTS); // 1초에 한 번만 건설을 시도한다
      if (style.tree === 'priority' && g.p.treeBuyAnytime && i % 20 === 0) buyPriority(g);
      // 2일차부터 자원의 여유분으로 방어를 산다.
      if (style.lines && g.p.research && g.day >= (g.p.grantByDay ? 1 : 2) && i % 40 === 0) {
        const line = [...style.lines].sort((a, b) => g.defense.levels[a] - g.defense.levels[b])[0];
        const c = line && g.defense.cost(line);
        const slack = g.p.grantByDay ? 1 : 1.2;
        if (c && g.res.wood >= c.wood * slack && g.res.stone >= c.stone * slack) g.defense.buy(line);
        if (style.lines.includes('troop')) g.troops.trainMax();
      }
      if (style.offer && g.day >= (style.offerDay || 4) && i % (style.offerEvery || 300) === 0 && g.count('altar') >= (style.offerAltars || 3)) g.offer(Infinity);
      g.update(dt);
    }
  } catch (e) {
    errors.push(String(e.stack || e));
  }
  ray.intersectPlane = orig;
  return { errors, summary: g.metrics.summary(g.t, g.ended ? 'ended' : 'running') };
}

// ---------- P15 베이스캠프 시험 봇(82·83번) ----------
// mode 'bal': 1~2일은 손, 3일부터 바이옴·방어 건물·방어 노드에 고르게 쓴다. 'hand': 에테론은 손 노드에만, 방어 건물 없음.
// 낮은 dayLen초 동안 머문 뒤 밤으로 간다. 밤마다 누가 처치했는지(손/망루/병사 %)와 무너진 건물을 돌려준다.
const HAND_NODES = ['dSoul', 'radius', 'speed', 'power', 'multi', 'ripple', 'surge', 'echo', 'villageEcho', 'p1', 'p2', 'j1', 'j2', 's1', 's2', 'f1', 'f2'];
export function campSim(g, mode = 'bal', dayLen = 90) {
  const ratio = mode === 'hand' ? { house: 8, workshop: 3, altar: 2 } : { house: 8, workshop: 3, altar: 2, tower: 6, bolt: 4, ward: 2, barracks: 2 };
  const cnt = (t) => g.buildings.filter((b) => b.type === t).length;
  BOT_STYLES._camp = { ...BOT_STYLES.village, tree: 'none', campWait: 99999, offer: false, build: (gg) => gg.f.buildings.filter((b) => ratio[b]).sort((a, b) => cnt(a) / ratio[a] - cnt(b) / ratio[b]) };
  const buyTree = () => {
    for (let k = 0; k < 40; k++) {
      let opts = g.treeNodes().filter((n) => g.nodeState(n).canBuy);
      if (mode === 'hand') opts = opts.filter((n) => HAND_NODES.includes(n.id));
      else if (g.day <= 2) opts = opts.filter((n) => HAND_NODES.includes(n.id) || n.id === 'eKill');
      if (!opts.length) return;
      opts.sort((a, b) => g.nodeState(a).cost - g.nodeState(b).cost);
      g.buyNode(opts[0]);
    }
  };
  const biome = () => {
    if (mode === 'hand' || g.day < 2) return;
    for (const type of ['forest', 'rocks']) {
      const c = g.costOf(type);
      if (g.res.ether < c.ether + 15) continue;
      for (let t = 0; t < 40; t++) {
        const a = g.rng() * 6.28;
        const r = 12 + g.rng() * 10;
        g.startPlacing(type);
        g.placing.ghost.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
        g.placing.valid = g.isFree(g.placing.ghost.position, 2.5);
        const ok = g.placing.valid;
        if (ok) g.tryPlace();
        g.cancelPlacing();
        if (ok) break;
      }
    }
  };
  const nights = [];
  const errors = [];
  for (let d = 1; d <= g.p.days && !g.ended; d++) {
    for (let s = 0; s < dayLen; s += 10) { buyTree(); biome(); errors.push(...run(g, 10, '_camp').errors); if (g.phase !== 'day') break; }
    buyTree();
    const before = { ...g.metrics.kills };
    const lost0 = g.metrics.buildingsLost;
    g.startNight();
    for (let guard = 0; g.phase === 'night' && !g.ended && guard < 60; guard++) errors.push(...run(g, 5, '_camp').errors);
    const k = {};
    for (const key of Object.keys(g.metrics.kills)) k[key] = g.metrics.kills[key] - before[key];
    const tot = Object.values(k).reduce((a, b) => a + b, 0) || 1;
    nights.push({ d, hand: Math.round((100 * (k.player + k.chain)) / tot), tower: Math.round((100 * k.tower) / tot), troop: Math.round((100 * k.troop) / tot), lost: g.metrics.buildingsLost - lost0, lv: g.level, ether: Math.floor(g.res.ether), def: `${cnt('tower')}/${cnt('bolt')}/${cnt('ward')}/${cnt('barracks')}` });
    for (let t = 0; t < 4 && g.phase !== 'day' && !g.ended; t++) run(g, 0.1, '_camp');
  }
  return { mode, result: !g.ended ? 'running' : g.buildings.includes(g.townhall) ? 'victory' : 'defeat', nights, errors: [...new Set(errors)].slice(0, 3), powers: g.powers.own.join(',') };
}

// ---------- P17 되돌림 시험 봇(88번) ----------
// 도전을 되풀이해 도전마다 몇 웨이브까지 가는지 본다. 낮은 다 쓰고(60초) 밤으로 간다.
// 'ace'는 사람 손의 위쪽 끝을 흉내 낸다: 커서가 아주 빠르고 0.1초마다 가장 빽빽한 곳을 다시 고른다.
BOT_STYLES.ace = { ...BOT_STYLES.eager, cursorSpeed: 160, retarget: 0.1 };
export async function trialSim(g, style = 'eager', maxAttempts = 8, opts = {}) {
  g.botUsed = true;
  Object.assign(g.p, opts);
  BOT_STYLES.trialbot = { ...BOT_STYLES[style], campWait: g.p.dayLength };
  const t = g.trial;
  const out = [];
  for (let k = 0; k < maxAttempts && !g.ended; k++) {
    const before = t.attempts.length;
    t.startTrial();
    for (let j = 0; j < 4; j++) tryBuild(g, ['tower', 'house'], WIDE_SPOTS); // 사람처럼 낮이 시작하자마자 망루·집을 짓는다
    const r = run(g, 1800, 'trialbot');
    const a = t.attempts.length > before ? t.attempts[t.attempts.length - 1] : null;
    if (!a) { out.push(`${k + 1}: 끝나지 않음 ${r.errors[0] || ''}`); break; }
    out.push(`${k + 1}: 웨이브${a.reached} ${a.ok ? '통과' : '실패'} · 막음${a.cleared} · lv${g.level} · 밤${Math.round(a.nightSec)}초 · 거둔에테론${a.ether} · 남은에테론${Math.round(g.res.ether)} · 집${g.count('house')} 망루${g.count('tower')}`);
    const btn = g.ui.modal?.back?.querySelector('[data-a="camp"]');
    if (!btn) break;
    btn.click();
    await new Promise((res) => setTimeout(res, 30));
  }
  return out;
}
