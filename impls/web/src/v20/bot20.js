import { GOODS, NODES, THREAD } from './content20.js';

// P20a 봇: 끝까지 돌려 막히는 곳을 먼저 찾는다(기록은 남기지 않는다).
// 콘솔: afterlifeBot20.sim(game, 초) → 보고서
export function chooseStart(g) {
  const R = g.startR;
  let best = null;
  let bs = -Infinity;
  for (let k = 0; k < 400; k++) {
    const a = g.rng() * Math.PI * 2;
    const r = Math.sqrt(g.rng()) * R * 0.95;
    const pos = { x: Math.cos(a) * r, z: Math.sin(a) * r };
    if (!g.startOk(pos).ok) continue;
    let trees = 0;
    let rocks = 0;
    for (const n of g.nodes) {
      const d = Math.hypot(n.pos.x - pos.x, n.pos.z - pos.z);
      if (d < 6 || d > 26) continue;
      if (n.type === 'tree') trees++; else rocks++;
    }
    const s = Math.min(trees, 40) + Math.min(rocks, 15) * 2;
    if (s > bs) { bs = s; best = pos; }
  }
  g.chooseStart(best || { x: 0, z: 0 });
}

function place(g, id) {
  const T = g.threads;
  if (T.isPlaced(id) || !T.canPlace(id).ok) return false;
  const spots = { citizens: [300, 330], works: [300, 140], farms: [300, 520], church: [620, 520], shop: [620, 140], guards: [700, 330], walls: [500, 560], tower: [500, 110] };
  const [x, y] = spots[id] || [500, 500];
  return T.place(id, x, y).ok;
}

function connect(g, id, reserve) {
  const T = g.threads;
  const d = THREAD[id];
  if (T.has(id)) return false;
  if (!T.canConnect(id).ok) return false;
  if (g.faith - d.cost < reserve + T.upkeepOf(id)) return false;
  return T.connect(id).ok;
}

export function think(g) {
  const T = g.threads;
  const P = g.people;
  const s = P.summary();
  const reserve = T.upkeep() * 1.2;
  // 노드
  // 세금이 먼저: 시민 노드를 올리고 세금 실을 이은 뒤에 나머지 노드
  if (g.faith > NODES.citizens.cost + reserve) place(g, 'citizens');
  connect(g, 'tax', reserve);
  if (T.has('tax')) for (const id of ['works', 'farms', 'walls', 'church', 'guards', 'tower', 'shop']) if (g.faith > NODES[id].cost + reserve) place(g, id);
  if (g.get('church')) connect(g, 'pray', reserve);
  if (s.hungry >= 2 || s.poor >= 3) { if (g.get('church') && g.churchPurse > 8) connect(g, 'relief', reserve); connect(g, 'ration', reserve); }
  if (g.market.price.food > GOODS.food.base * 1.3) connect(g, 'farmFirst', reserve);
  if (g.market.price.wood > GOODS.wood.base * 1.5) connect(g, 'gatherFirst', reserve);
  if (g.wild.wolvesNear(g.manor.pos, 60) >= 4) connect(g, 'bounty', reserve);
  if (g.market.merchant) connect(g, 'tradeTax', reserve);
  if (g.day >= 2 && g.treasury > 20) connect(g, 'fence', reserve);
  if (g.day >= 2 && g.treasury > 30) connect(g, 'guard', reserve);
  // 다이얼: 반감이 크면 세금을 내리고, 금고가 비고 반감이 낮으면 올린다
  if (T.has('tax')) {
    const t = T.get('tax');
    if (s.resent > 45 && t.dials.head > 0) T.setDial('tax', 'head', t.dials.head - 1);
    else if (s.resent > 45 && t.dials.income > 0) T.setDial('tax', 'income', t.dials.income - 1);
    else if (s.resent < 22 && g.treasury < 40 && t.dials.income < 3) T.setDial('tax', 'income', t.dials.income + 1);
  }
  // 시험 삼아 3일째 한 번 지금 걷기
  if (g.botLevy && g.day === 3 && !g.botLevied && T.has('tax')) { g.botLevied = true; T.press('tax', 'levy'); }
}

export function sim(g, sec = 1200) {
  g.botUsed = true;
  if (g.ui.modal) g.ui.closeModal();
  if (g.choosing) chooseStart(g);
  if (g.ui.modal) g.ui.closeModal();
  g.paused = false;
  const dt = 0.05;
  let tt = 0;
  for (let t = 0; t < sec && !g.ended; t += dt) {
    g.update(dt);
    tt += dt;
    if (tt >= 8) { tt = 0; think(g); }
  }
  return report(g);
}

export function report(g) {
  const s = g.ui.summary();
  return {
    result: g.result || '진행 중', day: g.day, t: Math.round(g.t), pop: s.pop, maxPop: s.maxPop, immigrants: s.immigrants, left: s.left, returned: s.returned, died: s.died,
    vag: s.vagrants, bandits: s.bandits, settlers: s.settlers, resent: s.resent, wallet: s.wallet, hungryMeals: s.hungryMeals,
    treasury: s.treasury, taxes: s.taxes, faith: s.faith, threads: s.threads.map((t) => `${t.id}:${Object.values(t.dials).join('')}`).join(' '),
    snapped: s.snapped, built: s.built, jobs: s.jobs, prices: s.prices, stock: Object.fromEntries(Object.entries(g.market.stock).map(([k, v]) => [k, Math.round(v)])),
    purse: Math.round(g.market.purse), manorHp: s.manorHp, wolves: g.wild.wolves.length, wolvesKilled: s.wolvesKilled, stolen: s.stolen, peddler: s.peddler,
    days: s.days,
  };
}
