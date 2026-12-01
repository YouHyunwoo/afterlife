// P18 밸런스 확인용 봇. 사람처럼 정해진 순서로 짓고, 던전이 열리면 의뢰를 내고, 밤에는 기적을 쓴다.
// 콘솔: await afterlifeBot18.sim(game, 1800) → 요약. 봇 판은 기록 파일로 남기지 않는다(botUsed).

const ORDER = ['lumber', 'house', 'quarry', 'farm', 'house', 'tower', 'house', 'lumber', 'UP', 'inn', 'guild', 'shop', 'church', 'house', 'farm', 'tower',
  'house', 'UPB:shop', 'UPB:inn', 'UPB:church', 'UPB:lumber', 'UP', 'UPB:guild', 'UPB:shop', 'UPB:inn', 'tower', 'house', 'UPB:church', 'UPB:farm', 'UPB:tower', 'UPB:quarry'];

function spot(g, type) {
  const want = type === 'lumber' ? 'tree' : type === 'quarry' ? 'rock' : null;
  let best = null;
  let bs = Infinity;
  for (let r = 5; r < 28; r += 1.5) {
    for (let a = 0; a < 6.28; a += 0.37) {
      const p = { x: Math.cos(a) * r, z: Math.sin(a) * r };
      if (!g.placeOk(type, p)) continue;
      let s = r;
      if (want) {
        const near = g.nodes.filter((n) => n.type === want && Math.hypot(n.pos.x - p.x, n.pos.z - p.z) < 14).length;
        s = r * 0.3 - near * 3;
      }
      if (s < bs) { bs = s; best = p; }
    }
  }
  return best;
}

// P19: 영역을 거점 쪽으로 넓히고, 가까운 거점부터 현상금, 폐허는 되살린다.
const ORDER19 = ['lumber', 'house', 'quarry', 'farm', 'house', 'tower', 'house', 'EXP', 'UP', 'inn', 'guild', 'shop', 'church', 'EXP', 'house', 'farm', 'EXP',
  'UPB:shop', 'UPB:inn', 'EXP', 'UPB:church', 'UPB:lumber', 'UP', 'EXP', 'UPB:guild', 'UPB:shop', 'UPB:inn', 'EXP', 'tower', 'EXP', 'UPB:church', 'EXP', 'UPB:quarry', 'EXP', 'EXP', 'EXP', 'EXP', 'EXP', 'EXP'];

function target19(g) {
  const act = g.settlements.active();
  const th = g.townhall.pos;
  return act.sort((a, b) => (a.power / 2 + Math.hypot(a.pos.x - th.x, a.pos.z - th.z)) - (b.power / 2 + Math.hypot(b.pos.x - th.x, b.pos.z - th.z)))[0];
}

function expandSpot(g) {
  const t = target19(g);
  if (!t) return null;
  let best = null;
  let bs = Infinity;
  for (const b of g.buildings) {
    if (!b.done) continue;
    for (let a = 0; a < 6.28; a += 0.3) {
      for (const r of [10, 12.5]) {
        const p = { x: b.pos.x + Math.cos(a) * r, z: b.pos.z + Math.sin(a) * r };
        if (g.inZone(p) && r < 11) continue;
        if (!g.placeOk('outpost', p)) continue;
        const dt = Math.hypot(p.x - t.pos.x, p.z - t.pos.z);
        if (dt < 28) continue;
        if (dt < bs) { bs = dt; best = p; }
      }
    }
  }
  return best;
}

function step19(g) {
  if (g.phase === 'day') {
    const next = ORDER19[g.botI || 0];
    if (next) {
      let done = false;
      if (next === 'EXP') {
        const p = expandSpot(g);
        if (!p) done = true;
        else if (g.canAfford(g.costAt('outpost', p))) { g.placing = 'outpost'; g.tryPlace(p); g.placing = null; done = true; }
      } else if (next === 'UP') { const u = g.upgradeInfo(g.townhall); if (u.ok) { g.upgrade(g.townhall); done = true; } else if (!u.cost) done = true; }
      else if (next.startsWith('UPB:')) {
        const b = g.get(next.slice(4));
        if (!b) done = true;
        else { const u = g.upgradeInfo(b); if (u.ok) { g.upgrade(b); done = true; } else if (!u.cost) done = true; }
      } else if (g.canBuild(next).ok) {
        const p = spot(g, next);
        if (p) { g.placing = next; g.tryPlace(p); g.placing = null; done = true; }
      }
      if (done) g.botI = (g.botI || 0) + 1;
    }
    const st = g.settlements;
    const busy = st.list.filter((x) => x.bounty).length;
    const t = target19(g);
    if (t && !t.bounty && busy < 2 && g.adv.alive().length >= 3 && g.res.gold >= t.def.bounty + 30) st.post(t, t.def.bounty);
    const d = g.dungeons.list.find((x) => x.state === 'open');
    if (d && !g.dungeons.quest && g.adv.alive().length >= 4 && g.res.gold >= d.def.reward + 20) g.dungeons.post(d, d.def.reward);
    for (const r of [...st.ruins]) if (g.canAfford(st.restoreCost(r)) && g.res.wood > 120) st.restore(r);
    if (!g.blessing && g.get('church') && g.res.faith >= 25) {
      const id = st.list.some((x) => x.bounty && x.bounty.state === 'go') ? 'courage' : 'harvest';
      g.res.faith -= 25; g.blessing = id; g.stats.blessings = (g.stats.blessings || 0) + 1;
    }
  }
  for (const a of g.adv.list) if (a.state === 'dead' && g.res.gold > g.adv.reviveCost(a) + 40) g.adv.revive(a, false);
}

export function step(g) {
  if (g.p19) { step19(g); return; }
  if (g.phase === 'day') {
    const next = ORDER[g.botI || 0];
    if (next) {
      let done = false;
      if (next === 'UP') { const u = g.upgradeInfo(g.townhall); if (u.ok) { g.upgrade(g.townhall); done = true; } else if (!u.cost) done = true; }
      else if (next.startsWith('UPB:')) {
        const b = g.get(next.slice(4));
        if (!b) done = true;
        else { const u = g.upgradeInfo(b); if (u.ok) { g.upgrade(b); done = true; } else if (!u.cost) done = true; }
      } else if (g.canBuild(next).ok) {
        const p = spot(g, next);
        if (p) { g.placing = next; g.tryPlace(p); g.placing = null; done = true; }
        else if (g.canBuild('house').ok) {
          // 자리가 없으면 바깥쪽에 집을 지어 마을 영역을 넓힌다
          let far = null;
          for (let r = 28; r > 8 && !far; r -= 2) for (let a = 0; a < 6.28 && !far; a += 0.3) { const q = { x: Math.cos(a) * r, z: Math.sin(a) * r }; if (g.placeOk('house', q)) far = q; }
          if (far) { g.placing = 'house'; g.tryPlace(far); g.placing = null; }
        }
      }
      if (done) g.botI = (g.botI || 0) + 1;
    }
    const d = g.dungeons.list.find((x) => x.state === 'open');
    if (d && !g.dungeons.quest && g.adv.alive().length >= 3 && g.res.gold >= d.def.reward + 20) g.dungeons.post(d, d.def.reward);
  } else {
    for (const m of g.miracles.list()) {
      if (!g.miracles.state(m).ok) continue;
      if (m.id === 'light') { const mo = g.monsters.find((x) => x.role === 'night' && Math.hypot(x.pos.x, x.pos.z) < 18); if (mo) g.miracles.cast('light', { space: 'world', x: mo.pos.x, z: mo.pos.z }); }
      if (m.id === 'rain') { const a = g.adv.list.find((x) => x.state === 'alive' && x.space === 'world' && x.hp / x.maxHp < 0.45); if (a) g.miracles.cast('rain', { space: 'world', x: a.pos.x, z: a.pos.z }); }
      if (m.id === 'bless') { const a = g.adv.list.find((x) => x.state === 'alive' && x.inCombat > 0 && x.blessT <= 0); if (a) g.miracles.cast('bless', { space: a.space, x: a.pos.x, z: a.pos.z }); }
      if (m.id === 'revive') { const a = g.adv.list.find((x) => x.state === 'dead'); if (a) g.miracles.cast('revive', { space: 'world', x: a.pos.x, z: a.pos.z }); }
    }
  }
  for (const a of g.adv.list) if (a.state === 'dead' && g.res.gold > g.adv.reviveCost(a) + 40) g.adv.revive(a, false);
}

export function report(g) {
  const r = (v) => Math.round(v);
  return {
    t: r(g.t), day: g.day, ended: g.ended, result: g.result || null,
    res: Object.fromEntries(Object.entries(g.res).map(([k, v]) => [k, r(v)])),
    built: g.buildings.map((b) => b.type + b.lv).join(','), cit: g.citizens.length,
    adv: g.adv.list.map((a) => `${a.name}/${a.cls}${a.lv}/${a.state === 'alive' ? a.goal : a.state}/w${r(a.wallet)}/g${a.weapon}${a.armor}/d${a.discontent.toFixed(1)}`).join(' '),
    dun: g.dungeons.list.map((d) => g.dungeons.status(d)).join(' ; '),
    nightDmg: g.stats.nightDamage.join('/'), quests: `${g.stats.quests}/${g.stats.questFails}`,
    died: g.stats.advDied, left: g.stats.advLeft, lost: g.stats.advLost, taxes: r(g.stats.taxes), miracles: g.stats.miracles,
    ...(g.p19 ? {
      settle: g.settlements.list.map((x) => `${x.type}:${g.settlements.status(x)}:${Math.round(g.settlements.nearBuilding(x))}`).join(' ; '),
      zoneX: r(g.zoneArea() / g.stats.zoneStart * 10) / 10, bounties: `${g.stats.bounties || 0}/${g.stats.bountyFails || 0}`, ruins: `${g.settlements.ruins.length}/${g.stats.ruinsRestored || 0}/${g.stats.lore || 0}`,
      mons: g.monsters.length, skirm: g.stats.skirmishes || 0, newV: g.stats.newVillages || 0,
    } : {}),
  };
}

// 화면을 그리지 않고 빠르게 돌린다. 오래 걸리면 끊어서 부른다.
export function sim(g, sec) {
  g.botUsed = true;
  g.ui.closeModal();
  const n = Math.round(sec / 0.05);
  for (let i = 0; i < n && !g.ended; i++) {
    g.update(0.05);
    if (i % 40 === 0) step(g);
  }
  return report(g);
}
