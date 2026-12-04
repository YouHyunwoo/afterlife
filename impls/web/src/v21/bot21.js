// P21 봇: 끝까지 돌려 막히는 곳을 먼저 찾는다(기록은 남기지 않는다).
// 콘솔: afterlifeBot21.sim(game, 초) → 보고서
export function chooseStart(g) {
  const R = g.startR;
  let best = null;
  let bs = -Infinity;
  for (let k = 0; k < 400; k++) {
    const a = g.rng() * Math.PI * 2;
    const r = Math.sqrt(g.rng()) * R * 0.95;
    const sq = g.startHalf;
    const pos = sq != null ? { x: (g.rng() * 2 - 1) * sq, z: (g.rng() * 2 - 1) * sq } : { x: Math.cos(a) * r, z: Math.sin(a) * r };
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

// 큐를 3개 안팎으로 유지: 집 → 울타리 → 길드 → 망루 → 집 …, 길드가 서면 남는 재료로 모집
export function think(g) {
  const inQ = (t) => g.queue.filter((q) => q.type === t).length;
  const has = (t) => g.buildings.filter((b) => b.type === t && !b.ruined).length;
  const s = g.people.summary();
  if (g.queue.length < 3) {
    const houses = has('house');
    if (houses + inQ('house') < 2) g.enqueue('house');
    else if (!g.fence.segs.length && !inQ('fence')) g.enqueue('fence');
    else if (!g.buildings.some((b) => b.type === 'guild') && !inQ('guild')) g.enqueue('guild');
    else if (has('tower') + inQ('tower') < Math.min(3, g.day)) g.enqueue('tower');
    else if (g.fenceStale() >= 2 && !inQ('fence')) g.enqueue('fence');
    else if (s.pop >= s.beds - 1 && inQ('house') < 2) g.enqueue('house');
  }
  if (g.get('guild') && g.stock.wood > 25 && g.stock.stone > 16) g.recruit();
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
    if (tt >= 5) { tt = 0; think(g); }
  }
  return report(g);
}

// P22: 무너지면 가장 싼 강화부터 사고 다시. 도전마다 버틴 시간을 돌려준다
// 콘솔: afterlifeBot21.simRise(game, 도전 수, 도전마다 최대 초)
export function simRise(g, tries = 6, sec = 900) {
  const out = [];
  for (let i = 0; i < tries; i++) {
    const r = sim(g, sec);
    out.push({ n: g.rise.attempt, result: r.result, t: r.t, day: r.day, kills: g.rise.gain.kills, eteron: g.rise.gain.total, owned: { ...g.rise.S.owned } });
    if (!g.rise.fallen) break;
    g.rise.botBuy();
    g = g.rise.restart();
    g.botUsed = true;
  }
  return out;
}

export function report(g) {
  const s = g.ui.summary();
  return {
    result: g.result || '진행 중', day: g.day, t: Math.round(g.t), pop: s.pop, beds: s.beds, maxPop: s.maxPop, died: s.died, jobs: s.jobs,
    wood: s.wood, stone: s.stone, gathered: s.gathered, queued: s.queued, built: s.built, queueLeft: s.queueLeft,
    fence: `${s.fenceBuilt}/${s.fenceSegs}`, fenceBroken: s.fenceBroken, towers: s.towers, guild: s.guild,
    adv: s.adv, advCame: s.advCame, advDied: s.advDied, advKills: s.advKills, recruits: s.recruits,
    wolves: s.wolves, wolvesKilled: s.wolvesKilled, elitesKilled: s.elitesKilled, manorHp: s.manorHp, manorLow: s.manorLow, days: s.days,
  };
}
