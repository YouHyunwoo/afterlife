// P23 봇: 원정을 화면 없이 빨리 돌려 수치를 맞춘다. 봇이 돌린 판은 기록하지 않는다(botUsed).
// opts: { pick, leader, policy, buy: true(금화로 물약 먼저), maxExp, maxSec }
export function run(g, opts = {}) {
  g.botUsed = true;
  const out = [];
  const maxExp = opts.maxExp ?? 6;
  for (let n = 0; n < maxExp && g.state === 'guild'; n++) {
    if (opts.pick) g.pick = [...opts.pick];
    if (opts.leader != null) g.leaderId = opts.leader;
    if (opts.policy) g.policy = opts.policy;
    if (opts.buy !== false) {
      while (g.stock.potion < 4 && g.buy('potion', 1));
      if (opts.scroll && g.stock.scroll < 1) g.buy('scroll', 1);
    }
    g.startExpedition();
    let t = 0;
    while (g.state === 'delve' && t < (opts.maxSec ?? 900)) { g.step(0.05); t += 0.05; }
    if (g.state === 'delve') { out.push({ n: n + 1, stuck: true, f: g.fi, t: Math.round(t), plan: g.plan?.kind, act: g.act?.type }); break; }
    const e = g.expeds[g.expeds.length - 1];
    out.push({ n: e.n, result: e.result, floor: e.floorMax, time: e.time, kills: e.kills, chests: e.chests, gold: e.goldKept, dec: e.decisions, newTiles: e.newTiles });
  }
  return { out, kinds: g.stats.kinds, traps: g.stats.traps, result: g.result || null };
}
