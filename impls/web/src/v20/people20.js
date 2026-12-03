import { humanoid } from '../v18/models18.js';
import { DAY, LIGHT, WORK_END, DUSK, GOODS, JOBS, WORK_JOBS, BUILD, NAMES, STAGES, stageOf, RENT, GUARD_PAY, FURNISH } from './content20.js';
const FULL_DROP = 0.42; // 배부름이 1초에 주는 양(하루 240초에 약 100)
const MEAL = 0.5; // 한 끼에 먹는 식량(점심·저녁 두 끼)

// 시민(95번): 스스로 벌고, 사 먹고, 짓고, 세금을 내고, 반감이 쌓이면 떠난다.
// 직업은 새벽마다 "값(모자람) + 자기 벌이 + 숙련 + 실의 무게"를 보고 다시 고른다.
const RATE = { wood: 0.2, stone: 0.14, farm: 0.1, hunt: 0.05 }; // 일하는 1초에 얻는 양(숙련 0)
const WORK_SEC = 120; // 하루에 실제로 일하는 시간(걷기 빼고 어림)
const CARRY = { wood: 3, stone: 3, food: 5 };

export class People {
  constructor(g) {
    this.g = g;
    this.list = [];
    this.nameI = Math.floor(g.rng() * NAMES.length);
    this.arrivals = [];
    this.tick = 0;
    this.mealUse = { relief: 0, ration: 0 };
  }

  // ---------- 시작 ----------
  start(manor) {
    const st = this.spawn(manor.pos, { wallet: 10, job: 'steward' });
    st.home = manor;
    manor.residents.push(st);
    this.steward = st;
    for (let i = 0; i < (this.g.p.startCitizens ?? 4); i++) {
      const c = this.spawn(manor.pos, { wallet: 30 });
      c.home = manor;
      manor.residents.push(c);
    }
    this.reviewJobs(true);
    this.planArrivals();
  }

  spawn(pos, o = {}) {
    const g = this.g;
    const job = o.job || null;
    const model = humanoid({ skin: [0xe0b090, 0xd8a878, 0xc89060][Math.floor(g.rng() * 3)], shirt: JOBS[job || 'wood'].shirt, pants: 0x4a4038, scale: 0.78 });
    const p = { x: pos.x + (g.rng() - 0.5) * 3, z: pos.z + (g.rng() - 0.5) * 3 };
    model.position.set(p.x, g.hAt(p.x, p.z), p.z);
    g.scene.add(model);
    const name = NAMES[this.nameI++ % NAMES.length] + (this.nameI > NAMES.length ? String(Math.floor(this.nameI / NAMES.length) + 1) : '');
    const c = {
      id: (this.cid = (this.cid || 0) + 1), name, pos: p, model, job, wallet: o.wallet ?? 25, earned: 0, earnedY: 0, resent: o.resent ?? 0,
      hunger: 0, fed: false, home: null, farm: null, friends: [], thoughts: [], carry: null, hp: 30, skill: {}, cands: [],
      speed: g.p.citizenSpeed || 3.6, moving: 0, act: 0, task: null, t: 0, taxPaid: 0, arrivedDay: g.day,
    };
    this.list.push(c);
    this.setShirt(c);
    return c;
  }

  setShirt(c, color) {
    const col = color ?? JOBS[c.job || 'wood'].shirt;
    // 몸통(셔츠) 재질만 바꾼다: humanoid는 셔츠 재질을 몸통·팔에 함께 쓴다
    const body = c.model.userData.body;
    const shirtMesh = body.children.find((o) => o.isMesh && Math.abs(o.position.y - 0.9) < 0.01);
    if (shirtMesh) {
      const m = shirtMesh.material.clone();
      m.color.setHex(col);
      shirtMesh.material = m;
      c.model.userData.lArm.children[0].material = m;
      c.model.userData.rArm.children[0].material = m;
    }
  }

  think(c, text) {
    c.thoughts.unshift({ day: this.g.day, text });
    if (c.thoughts.length > 8) c.thoughts.length = 8;
  }

  stage(c) { return stageOf(c.resent); }
  workK(c) { return (this.stage(c) >= 2 ? 0.75 : 1) * (c.hunger > 0 || (c.full ?? 100) < 20 ? 0.7 : 1); }

  // ---------- 이주(소문) ----------
  beds() {
    let free = 0;
    for (const b of this.g.buildings) if (b.done && !b.ruined && this.bedsOf(b)) free += this.bedsOf(b) - b.residents.length;
    return free;
  }

  bedsOf(b) { return b.beds ?? BUILD[b.type].beds ?? 0; }

  planArrivals() {
    const g = this.g;
    if (!g.started) return;
    const s = this.summary();
    const foodOk = g.market.price.food < GOODS.food.base * 1.4 && g.market.stock.food > 4 ? 1 : 0;
    const beds = this.beds();
    let n = 3 + Math.min(6, Math.max(0, beds)) * 0.6 + foodOk * 1.5 - s.resent / 20 - s.hungry * 0.5;
    n = Math.max(0, Math.min(g.p.maxArrivals ?? 8, beds + 4 - s.homeless, Math.round(n)));
    if (this.list.length >= (g.p.popCap ?? 45)) n = 0;
    this.arrivals = [];
    for (let i = 0; i < n; i++) this.arrivals.push(20 + g.rng() * 120);
    this.arrivals.sort((a, b) => a - b);
    this.arrivalsToday = n;
  }

  arrive() {
    const g = this.g;
    const m = g.manor;
    const a = g.rng() * Math.PI * 2;
    const from = g.terrain.nearestOpen(m.pos.x + Math.cos(a) * 40, m.pos.z + Math.sin(a) * 40);
    const c = this.spawn(from, { wallet: 20 + g.rng() * 15 });
    g.stats.immigrants++;
    const bed = this.findBed(c);
    if (bed) this.moveIn(c, bed);
    this.think(c, bed ? `소문을 듣고 이 마을에 왔다. ${bed.type === 'manor' ? '영주관에 묵는다' : `${bed.owner?.name || ''}의 집에 세 들었다(방값 ${RENT}/일)`}.` : '소문을 듣고 왔는데 잘 곳이 없다.');
    this.chooseJob(c, true);
    g.addNews(`${c.name}(이) 소문을 듣고 이주해 왔다(${JOBS[c.job].name}).`, 'good');
  }

  // 잘 곳: 영주관 더부살이(공짜, 6자리) → 넓힌 집의 빈 방(방값)
  findBed(c) {
    const g = this.g;
    const m = g.manor;
    if (m.residents.length < BUILD.manor.beds) return m;
    const houses = g.buildings.filter((b) => b.done && !b.ruined && b.type === 'house' && b.owner !== c && b.residents.length < this.bedsOf(b));
    return houses[0] || null;
  }

  moveIn(c, b) {
    if (c.home && c.home !== b) c.home.residents = c.home.residents.filter((x) => x !== c);
    c.home = b;
    if (!b.residents.includes(c)) b.residents.push(c);
  }

  isRenter(c) { return c.home && c.home.type === 'house' && c.home.owner && c.home.owner !== c; }

  // ---------- 직업 고르기(92번 4절: 모자람 + 자기 벌이) ----------
  expect(c, job) {
    const g = this.g;
    const th = g.threads;
    const sk = 1 + (c.skill[job] || 0) * 0.5;
    let e = 0;
    let why = '';
    if (job === 'wood' || job === 'stone') {
      e = g.buyPrice(job) * RATE[job] * WORK_SEC * sk;
      if (th.has('gatherFirst')) e *= 1 + 0.15 * th.dial('gatherFirst', job);
      why = `${GOODS[job].name} ${g.buyPrice(job).toFixed(1)}금화`;
    } else if (job === 'farm') {
      e = g.buyPrice('food') * RATE.farm * WORK_SEC * sk;
      const free = c.farm || g.buildings.some((b) => b.type === 'farm' && !b.ruined && b.workers.length < BUILD.farm.slots);
      if (!free) { const cost = this.estCost('farm'); if (c.wallet < cost) e *= 0.15; else e *= 0.8; why = free ? '' : c.wallet >= cost ? '밭을 새로 지어야 함' : '빈 밭도 밭 지을 돈도 없음'; }
      if (th.has('farmFirst')) e *= 1 + 0.15 * th.dial('farmFirst', 'w');
      const fd = this.foodDays();
      if (fd < 3) { e *= 1 + (3 - fd) * 0.4; why = why ? `${why} · 식량 ${fd.toFixed(1)}일 치` : `식량 ${fd.toFixed(1)}일 치`; }
      why = `식량 ${g.buyPrice('food').toFixed(1)}금화${why ? ` · ${why}` : ''}`;
    } else if (job === 'hunt') {
      const near = g.wild.wolvesNear(g.manor.pos, 60);
      e = g.buyPrice('food') * RATE.hunt * WORK_SEC * sk + Math.min(near, 4) * (3 * g.buyPrice('food') + (th.has('bounty') ? th.dial('bounty', 'pay') * 3 : 0)) * 0.6;
      why = `가까운 늑대 ${near}${th.has('bounty') ? ` · 현상금 ${th.dial('bounty', 'pay') * 3}` : ''}`;
    } else if (job === 'build') {
      let pool = 0;
      for (const b of g.buildings) if (b.site && !b.ruined) pool += b.site.labor;
      const repair = g.buildings.some((b) => b.done && b.hp < b.maxHp) && g.treasury > 5 ? 14 : 0;
      const builders = this.list.filter((o) => o.job === 'build' && o !== c).length;
      e = Math.min(60, (pool + repair) / (builders + 1)) * sk;
      why = `일감 ${Math.round(pool)}금화 · 목수 ${builders}명`;
    } else if (job === 'trade') {
      const shop = g.get('shop');
      if (!shop || (g.market.merchant && g.market.merchant !== c)) return { e: -1, why: '상점이 없거나 상인이 있음' };
      e = 45;
      why = '상점의 이문';
    }
    // 장터가 안 사 줄 것 같으면(넘침·장터 돈 없음) 벌이가 확 준다
    const good = job === 'farm' || job === 'hunt' ? 'food' : job === 'wood' || job === 'stone' ? job : null;
    if (good) {
      if (g.roomFor(good) <= 2) { e *= 0.25; why += ' · 장터에 넘침'; }
      else if (g.market.purse < 15) { e *= 0.5; why += ' · 장터 돈 없음'; }
    }
    // 같은 일을 고른 사람이 많으면 값이 내려갈 것을 어림한다(모두 한 직업으로 몰리지 않게)
    if (job !== 'trade') {
      const same = this.list.filter((o) => o !== c && o.job === job).length;
      e /= 1 + same * (job === 'build' ? 0 : 0.22);
    }
    return { e, why };
  }

  earn(c, key, v) {
    if (!(v > 0)) return;
    c.earned += v;
    (c.inc ||= {})[key] = (c.inc[key] || 0) + v;
    this.taxOnEarn(c, key, v);
  }

  // 벌이세: 버는 순간 세율만큼 금고로(실시간). 금고에서 받은 돈(녹봉·봉급)에는 없다
  taxOnEarn(c, key, v) {
    const g = this.g;
    const th = g.threads;
    if (!th.has('tax') || /금고|봉급/.test(key)) return;
    let rate = th.dial('tax', 'income') * 0.1;
    if (this.stage(c) >= 3) rate *= 0.5; // 숨김
    const cut = Math.min(c.wallet, v * rate);
    if (cut <= 0.001) return;
    const before = c.wallet + cut;
    c.wallet -= cut;
    c.taxPaid = (c.taxPaid || 0) + cut;
    g.treasury += cut;
    g.stats.taxes += cut;
    this.taxToday = (this.taxToday || 0) + cut;
    g.taxFlash = (g.taxFlash || 0) + cut;
    const pain = (cut / Math.max(4, before)) * 45;
    c.resent += pain;
    c.taxFl = (c.taxFl || 0) + cut;
    if (c.taxFl >= 0.4) { g.ui?.flashCit?.(c, `−${c.taxFl.toFixed(1)}💰`, pain >= 3 ? 'bad' : 'gold', 3); c.taxFl = 0; }
  }

  // 지금 다이얼로 새벽에 걷힐 세금 어림(보이기용, 바꾸지 않음)
  taxPreview() {
    const th = this.g.threads;
    if (!th.has('tax')) return [];
    const head = th.dial('tax', 'head');
    const inc = th.dial('tax', 'income') * 0.1;
    return this.list.map((c) => {
      let due = head + Math.max(c.earned, c.earnedY || 0) * inc;
      if (this.stage(c) >= 3) due *= 0.5;
      const pay = Math.min(c.wallet, due);
      const pain = pay <= 0 ? 0 : (pay / Math.max(4, c.wallet)) * 45 + (c.wallet < head * 2 ? 4 : 0);
      return { c, pay, pain };
    });
  }

  // 지금 값·다이얼로 직업을 다시 고르면 누가 어디로 옮길지(보이기용, 바꾸지 않음)
  wouldSwitch() {
    const out = [];
    for (const c of this.list) {
      if (c.job === 'steward' || (c.job === 'trade' && this.g.market.merchant === c)) continue;
      const best = this.rankJobs(c, false)[0];
      if (best && best.job !== c.job) out.push({ c, to: best.job });
    }
    return out;
  }

  rankJobs(c, fresh) {
    const cands = [];
    for (const j of WORK_JOBS) {
      const { e, why } = this.expect(c, j);
      if (e < 0) continue;
      let score = e;
      if (j === c.job && !fresh) score *= 1.25;
      cands.push({ job: j, e, score, why });
    }
    return cands.sort((a, b) => b.score - a.score);
  }

  chooseJob(c, fresh = false) {
    if (c.job === 'steward' || c.job === 'guard') return;
    if (c.job === 'trade' && this.g.market.merchant === c) return;
    const cands = this.rankJobs(c, fresh); // 지금 직업은 1.25배로 본다(옮기는 데는 하루와 연장 값이 든다)
    c.cands = cands.slice(0, 4);
    const best = cands[0];
    if (!best || best.job === c.job) return;
    const old = c.job;
    c.job = best.job;
    c.task = null;
    c.carry = null;
    if (old !== 'farm' && c.farm) { c.farm.workers = c.farm.workers.filter((o) => o !== c); c.farm = null; }
    if (old === 'farm' && c.farm) { c.farm.workers = c.farm.workers.filter((o) => o !== c); c.farm = null; }
    this.setShirt(c);
    if (best.job === 'trade') { this.g.market.merchant = c; this.g.market.margin = 0.15; this.g.addNews(`${c.name}(이) 상인이 되어 장터를 상점으로 옮겼다. 이제 도매로 사서 소매로 판다.`, 'good'); }
    if (old && !fresh) {
      this.g.stats.jobChanges++;
      this.think(c, `${JOBS[old].name}에서 ${JOBS[best.job].name}(으)로 옮겼다: ${best.why} (하루 벌이 예상 ${Math.round(best.e)})`);
      this.g.logEvent('job', { name: c.name, from: old, to: best.job, e: Math.round(best.e) });
    } else this.think(c, `${JOBS[best.job].name} 일을 하기로 했다: ${best.why}`);
  }

  reviewJobs(fresh = false) { for (const c of this.list) this.chooseJob(c, fresh); }

  // ---------- 짓기(시민 돈으로 집·농장, 금고로 공공 건물) ----------
  estCost(type) {
    const d = BUILD[type];
    return (d.wood || 0) * this.g.sellPrice('wood') + (d.stone || 0) * this.g.sellPrice('stone') + (d.labor || 0);
  }

  order(type, funder) {
    const g = this.g;
    const pos = g.findSpot(type);
    if (!pos) return null;
    const b = g.addBuilding(type, pos, funder);
    const d = BUILD[type];
    const mat = ((d.wood || 0) * g.sellPrice('wood') + (d.stone || 0) * g.sellPrice('stone')) * 1.2;
    b.site.acct = { wallet: 0 };
    if (funder === 'treasury') {
      b.site.wantMat = mat;
      b.site.wantLabor = d.labor;
      this.fundPublic(b);
    } else {
      const total = mat + d.labor;
      const pay = Math.min(funder.wallet, total);
      funder.wallet -= pay;
      b.site.acct.wallet = Math.max(0, pay - d.labor);
      b.site.labor = Math.min(pay, d.labor);
      b.owner = funder;
    }
    g.logEvent('order', { b: type, by: funder === 'treasury' ? 'treasury' : funder.name });
    return b;
  }

  // 공공 건물: 금고에서 되는 만큼 넣고, 모자라면 기다린다
  fundPublic(b) {
    const g = this.g;
    const s = b.site;
    const take = (want) => { const v = Math.min(g.treasury, want); g.treasury -= v; return v; };
    if (s.wantLabor > 0) { const v = take(s.wantLabor); s.labor += v; s.wantLabor -= v; }
    if (s.wantMat > 0) { const v = take(s.wantMat); s.acct.wallet += v; s.wantMat -= v; }
    s.waiting = s.wantLabor > 0.5 || s.wantMat > 0.5;
  }

  orderPublic(type) {
    const b = this.order(type, 'treasury');
    if (!b) { this.g.addNews(`${BUILD[type].name}(을) 지을 자리를 찾지 못했다.`, 'bad'); return; }
    if (b.site.waiting) this.g.addNews(`영주관 금고가 모자라 ${BUILD[type].name} 공사가 금화를 기다린다(세금이 필요하다).`, 'warn');
  }

  // 공사장: 재료를 장터에서 사 들인다
  supplySites() {
    const g = this.g;
    for (const b of g.buildings) {
      const s = b.site;
      if (!s || b.ruined) continue;
      if (b.funder === 'treasury' && s.waiting) this.fundPublic(b);
      for (const [k, need] of [['wood', 'needWood'], ['stone', 'needStone']]) {
        const left = s[need] - s[k];
        if (left <= 0) continue;
        const n = Math.min(left, 4, g.market.stock[k]);
        if (n > 0 && g.buyFromMarket(s.acct, k, n)) s[k] += n;
      }
    }
  }

  matReady(b) { const s = b.site; return s.wood >= s.needWood && s.stone >= s.needStone; }

  complete(b) {
    const g = this.g;
    const s = b.site;
    b.done = true;
    b.progress = 1;
    if (b.owner) { b.owner.wallet += s.acct.wallet + s.labor; } else { g.treasury += s.acct.wallet + s.labor; }
    b.site = null;
    g.refreshModel(b);
    g.stats.built[b.type] = (g.stats.built[b.type] || 0) + 1;
    g.logEvent('built', { b: b.type, by: b.owner?.name || 'treasury' });
    if (b.type === 'house' && b.owner) {
      const o = b.owner;
      this.moveIn(o, b);
      b.residents = [o];
      this.think(o, '내 돈으로 지은 집에 들었다(1인 1채).');
      if (g.stats.built.house === 1) g.addNews(`${o.name}(이) 자기 돈으로 첫 집을 지었다.`, 'good');
    }
    if (b.type === 'farm' && b.owner) {
      const o = b.owner;
      if (o.job === 'farm' && !o.farm) { o.farm = b; b.workers.push(o); }
      if (g.stats.built.farm === 1) g.addNews(`${o.name}(이) 첫 밭을 일궜다. 지도에 농장들 노드가 열린다.`, 'good');
    }
    if (b.type === 'church') g.addNews('교회가 섰다. 시민 → 교회(기도), 교회 → 시민(구휼) 실을 이을 수 있다.', 'good');
    if (b.type === 'shop') g.addNews('상점이 섰다. 상인이 될 시민이 나오면 장터가 상점으로 옮겨 간다.', 'good');
  }

  onRuined(b) {
    for (const c of b.residents) { if (c.home === b) { c.home = null; this.think(c, `집(${BUILD[b.type].name})이 무너졌다.`); c.resent += 8; } }
    b.residents = [];
    for (const c of b.workers) if (c.farm === b) c.farm = null;
    b.workers = [];
  }

  // ---------- 세금 ----------
  collectTax() {
    const g = this.g;
    const th = g.threads;
    if (!th.has('tax')) return;
    const head = th.dial('tax', 'head');
    let total = 0;
    for (const c of this.list) {
      const before = c.wallet;
      let due = head; // 새벽: 머릿세(벌이세는 버는 순간 걷음)
      if (this.stage(c) >= 3) due *= 0.5; // 숨김
      const pay = Math.min(c.wallet, due);
      c.wallet -= pay;
      c.taxPaid = pay;
      total += pay;
      if (pay > 0.05) g.ui?.flashCit?.(c, `−${pay.toFixed(1)}💰`, (pay / Math.max(4, before)) * 45 >= 6 ? 'bad' : 'gold', 6);
      // 아픈 정도: 가진 돈에 비해 얼마나 냈나
      const pain = pay <= 0 ? 0 : (pay / Math.max(4, before)) * 45 + (before < head * 2 ? 4 : 0);
      c.resent += pain;
      if (pain >= 6) this.think(c, `세금 ${pay.toFixed(1)}금화가 무겁다(가진 돈 ${before.toFixed(0)}).`);
      if (this.stage(c) >= 3 && due > 0) c.hid = true;
    }
    g.treasury += total;
    g.stats.taxes += total;
    this.taxToday = total; // 오늘 걷힌 세금(새벽 머릿세부터, 낮에 벌이세가 더해짐)
  }

  // 지금 걷기(95번): 금고가 바로 차지만 반감이 크게 쌓인다
  levy() {
    const g = this.g;
    let total = 0;
    const k = g.threads.levyRecent;
    for (const c of this.list) {
      const due = Math.max(2, c.wallet * 0.15) * (this.stage(c) >= 3 ? 0.5 : 1);
      const pay = Math.min(c.wallet, due);
      c.wallet -= pay;
      total += pay;
      c.resent += 12 + 6 * k;
      g.ui?.flashCit?.(c, `−${pay.toFixed(1)} 😠`, 'bad', 6);
      this.think(c, `영주관이 갑자기 세금을 또 걷어 갔다(${pay.toFixed(1)}금화).`);
    }
    g.threads.levyRecent++;
    g.treasury += total;
    g.stats.taxes += total;
    g.stats.levies++;
    g.logEvent('levy', { total: Math.round(total), recent: k });
    g.addNews(`지금 걷기: ${Math.round(total)}금화를 걷었다. 시민들의 얼굴이 굳는다${k ? `(최근 ${k + 1}번째)` : ''}.`, 'warn');
    g.ui.toast(`지금 걷기 +${Math.round(total)}금화 · 반감 +${12 + 6 * k}`);
  }

  // ---------- 새벽 ----------
  onDawn() {
    const g = this.g;
    this.mealUse = { relief: 0, ration: 0 };
    for (const c of this.list) {
      if (!c.fed) {
        c.hunger++;
        c.resent += 12;
        g.stats.starvedMeals++;
        this.think(c, c.hunger >= 2 ? `${c.hunger}일째 굶었다. 더는 못 버티겠다.` : '어제 저녁을 못 먹었다.');
      } else c.hunger = 0;
      if (!c.home || c.home.ruined) { c.resent += 5; this.think(c, '잘 곳이 없다.'); }
      if (c.fed && c.home && !c.home.ruined) c.resent -= 6;
      if (c.goods) c.resent -= Math.min(3, c.goods); // 살림살이가 있으면 조금 더 너그럽다
      if (c.helped) { c.resent -= 2; c.helped = false; }
      c.hp = c.job === 'guard' ? 40 : 30;
      c.owedSaid = false;
    }
    this.collectTax();
    // 반감은 친한 이웃에게 조금 번진다
    const add = new Map();
    for (const c of this.list) {
      if (!c.friends.length) continue;
      const avg = c.friends.reduce((s, f) => s + f.resent, 0) / c.friends.length;
      if (avg > c.resent) add.set(c, (avg - c.resent) * 0.1);
    }
    for (const [c, v] of add) c.resent += v;
    for (const c of this.list) c.resent = Math.max(0, Math.min(100, c.resent));
    // 떠남: 반감 90 이상이거나 사흘 굶음
    for (const c of [...this.list]) {
      if (c.job === 'steward') continue;
      if (c.resent >= 90 || c.hunger >= 3) this.leave(c, c.hunger >= 3 ? '사흘을 굶었다' : '반감이 쌓였다');
    }
    // 떠나기 직전인 사람을 미리 알린다
    const starving = this.list.filter((c) => c.hunger >= 2);
    const angry = this.list.filter((c) => c.resent >= 75 && c.job !== 'steward');
    if (starving.length) g.ui?.alert?.(`🍞 ${starving.map((c) => c.name).slice(0, 3).join(', ')}${starving.length > 3 ? ` 외 ${starving.length - 3}명` : ''}: 이틀을 굶었다. 오늘도 못 먹으면 떠난다(배급·구휼 실).`);
    else if (angry.length) g.ui?.alert?.(`😠 ${angry.length}명이 반감 75를 넘었다. 90이면 떠난다(세금 다이얼).`);
    // 하루 정리
    const g2 = g.threads;
    const share = g2.has('pray') && g.get('church') ? g2.dial('pray', 'share') * 0.1 : 0;
    for (const c of this.list) {
      c.earnedY = c.earned;
      c.earned = 0;
      c.incY = c.inc || {};
      c.inc = {};
      c.fed = false;
      c.lunch = false;
      c.furnished = false;
      c.praying = share > 0 && c.job !== 'steward' && c.job !== 'trade' && g.rng() < share;
      c.prayed = false;
      this.makeFriends(c);
    }
    // 집사 품삯
    if (this.steward && g.treasury >= 3) { g.treasury -= 3; this.steward.wallet += 3; this.earn(this.steward, '집사 녹봉(금고)', 3); }
    this.payRent();
    this.payGuards();
    this.expandHouses();
    for (const c of this.list) if (!c.home || c.home.ruined) { const b = this.findBed(c); if (b) { this.moveIn(c, b); if (b.type === 'house') this.think(c, `${b.owner?.name || ''}의 집에 세 들었다(방값 ${RENT}/일).`); } }
    this.reviewJobs();
    this.assignGuards();
    this.wantHouses();
    this.planArrivals();
  }

  // 세입자는 새벽마다 집주인에게 방값을 낸다
  payRent() {
    for (const c of this.list) {
      if (!this.isRenter(c)) continue;
      const o = c.home.owner;
      const pay = Math.min(c.wallet, RENT);
      c.wallet -= pay;
      o.wallet += pay;
      this.earn(o, '방값(세입자)', pay);
      c.rentPaid = pay;
      if (pay < RENT) { c.resent += 3; this.think(c, `방값 ${RENT}금화를 다 못 냈다.`); }
    }
  }

  // 집주인은 잘 곳 없는 사람이 있고 돈이 넉넉하면 집을 넓혀 방을 낸다(방값 벌이)
  expandHouses() {
    const g = this.g;
    const E = BUILD.house.expand;
    const wantRoom = this.list.filter((c) => (!c.home || c.home.ruined) && c.job !== 'steward').length + this.arrivals.length * 0.5;
    if (wantRoom < 1) return;
    let made = 0;
    for (const b of g.buildings) {
      if (made >= wantRoom) break;
      if (b.type !== 'house' || !b.done || b.ruined || !b.owner || this.bedsOf(b) >= BUILD.house.maxBeds) continue;
      if (b.residents.length < this.bedsOf(b)) continue; // 빈 방이 있으면 아직
      const o = b.owner;
      const cost = E.wood * g.sellPrice('wood') + E.stone * g.sellPrice('stone') + E.labor;
      if (o.wallet < cost + 15 || g.market.stock.wood < E.wood || g.market.stock.stone < E.stone) continue;
      g.buyFromMarket(o, 'wood', E.wood);
      g.buyFromMarket(o, 'stone', E.stone);
      const carp = this.list.filter((c) => c.job === 'build');
      const pay = Math.min(o.wallet, E.labor);
      o.wallet -= pay;
      if (carp.length) { const w = carp[Math.floor(g.rng() * carp.length)]; w.wallet += pay; this.earn(w, '집 넓히기 품삯', pay); }
      b.beds = this.bedsOf(b) + 1;
      g.refreshModel(b);
      made++;
      this.think(o, `집을 넓혀 세입자 방을 냈다(방 ${b.beds}개, 방값 ${RENT}/일).`);
      g.addNews(`${o.name}(이) 집을 넓혀 세입자 방을 냈다(🛏 ${b.beds}).`, 'good');
      g.ui?.flashCit?.(o, '🏠+🛏', 'gold', 5);
    }
  }

  // ---------- 경비대(영주관 → 경비대 실) ----------
  guardsWanted() { return this.g.threads.has('guard') ? this.g.threads.dial('guard', 'n') : 0; }

  assignGuards() {
    const g = this.g;
    const want = this.guardsWanted();
    const guards = this.list.filter((c) => c.job === 'guard');
    while (guards.length > want) {
      const c = guards.pop();
      c.job = null;
      this.chooseJob(c, true);
      this.think(c, '경비병을 그만두고 일터로 돌아갔다.');
    }
    if (guards.length >= want) return;
    // 벌이가 가장 낮은 사람부터 경비병이 된다
    const pool = this.list.filter((c) => c.job !== 'guard' && c.job !== 'steward' && !(c.job === 'trade' && g.market.merchant === c))
      .map((c) => ({ c, e: this.rankJobs(c, true)[0]?.e ?? 0 })).sort((a, b) => a.e - b.e);
    for (const { c } of pool) {
      if (guards.length >= want) break;
      if (c.farm) { c.farm.workers = c.farm.workers.filter((o) => o !== c); c.farm = null; }
      c.job = 'guard';
      c.task = null;
      c.carry = null;
      c.hp = Math.max(c.hp, 40);
      this.setShirt(c);
      this.think(c, `경비병이 되었다(봉급 ${GUARD_PAY}/일, 금고).`);
      g.ui?.flashCit?.(c, '→🛡', 'info', 6);
      guards.push(c);
    }
  }

  payGuards() {
    const g = this.g;
    for (const c of this.list.filter((o) => o.job === 'guard')) {
      if (g.treasury >= GUARD_PAY) { g.treasury -= GUARD_PAY; c.wallet += GUARD_PAY; this.earn(c, '경비 봉급(금고)', GUARD_PAY); }
      else {
        c.job = null;
        this.chooseJob(c, true);
        this.think(c, '봉급이 안 나와 경비병을 그만뒀다.');
        g.addNews(`금고가 비어 ${c.name}(이) 경비병을 그만뒀다.`, 'warn');
      }
    }
  }

  makeFriends(c) {
    if (c.friends.length >= 3) return;
    const pool = this.list.filter((o) => o !== c && !c.friends.includes(o) && (o.home === c.home || o.job === c.job));
    if (!pool.length) return;
    const o = pool[Math.floor(this.g.rng() * pool.length)];
    c.friends.push(o);
    if (!o.friends.includes(c)) o.friends.push(c);
  }

  // 자기 집이 없고 돈이 모인 시민은 집을 짓는다(영주관 더부살이·집 없음)
  wantHouses() {
    const g = this.g;
    const building = new Set(g.buildings.filter((b) => b.site && b.owner).map((b) => b.owner));
    const cost = this.estCost('house');
    for (const c of this.list) {
      if (building.has(c) || c.job === 'steward') continue;
      const own = c.home && c.home.type === 'house' && !c.home.ruined;
      if (own) continue;
      if (c.wallet < cost * 1.05 + 6) continue;
      const b = this.order('house', c);
      if (b) { this.think(c, `모은 돈(${Math.round(cost)}금화 어림)으로 내 집을 짓기 시작했다.`); building.add(c); }
    }
  }

  leave(c, why) {
    const g = this.g;
    this.remove(c);
    g.stats.left++;
    for (const f of c.friends) { f.resent += 4; this.think(f, `${c.name}(이) 마을을 떠났다.`); }
    g.addNews(`${c.name}(이) 마을을 떠나 숲으로 갔다(${why}). 유랑자가 된다.`, 'bad');
    g.logEvent('leave', { name: c.name, why, resent: Math.round(c.resent), hunger: c.hunger });
    g.wild.makeVagrant(c);
    g.ui?.alert?.(`🎒 ${c.name}(이) 마을을 떠났다(${why}). 숲의 유랑자가 되어 밤에 장터를 털 수 있다.`);
  }

  die(c, by) {
    const g = this.g;
    this.remove(c);
    g.scene.remove(c.model);
    g.stats.died++;
    for (const f of c.friends) { f.resent += 6; this.think(f, `${c.name}(이) ${by}에게 죽었다.`); }
    for (const o of this.list) if (o !== c && !o.friends.includes(c)) o.resent += 1.5;
    g.addNews(`${c.name}(이) ${by}에게 죽었다.`, 'bad');
    g.logEvent('died', { name: c.name, by, job: c.job });
  }

  remove(c) {
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
    if (c.home) c.home.residents = c.home.residents.filter((o) => o !== c);
    if (c.farm) c.farm.workers = c.farm.workers.filter((o) => o !== c);
    for (const o of this.list) o.friends = o.friends.filter((f) => f !== c);
    if (this.g.market.merchant === c) { this.g.market.merchant = null; this.g.market.margin = 0; this.g.addNews('상인이 없어 장터가 다시 영주관 앞으로 옮겨 왔다.', 'warn'); }
    if (this.g.selected?.ref === c) this.g.select(null);
  }

  hurt(c, dmg, by) {
    c.hp -= dmg;
    c.fleeT = 6;
    c.resent += 1.5;
    if (c.hp <= 0) this.die(c, by);
  }

  // ---------- 저녁 한 끼 ----------
  fill(c, v) { c.full = Math.min(100, (c.full ?? 100) + v); }

  // 점심: 배가 고프고 돈이 있으면 장터에서 반 끼(남의 도움은 저녁만)
  lunch(c, dt) {
    const g = this.g;
    const m = g.marketAt;
    if (this.moveTo(c, m.pos.x, m.pos.z, m.r + 1.2, c.speed * 1.2, dt) > 0) return;
    c.lunch = true;
    const price = g.sellPrice('food') * MEAL;
    if (g.market.stock.food >= MEAL && c.wallet >= price && g.buyFromMarket(c, 'food', MEAL)) { this.fill(c, 45); g.ui?.flashCit?.(c, '🍞 점심', 'info', 2); }
    else this.think(c, g.market.stock.food < MEAL ? '점심을 먹으려 했는데 장터에 식량이 없다.' : '점심값이 없어 굶고 일한다.');
  }

  eat(c) {
    const g = this.g;
    if (c.fed) return;
    if (g.market.stock.food < MEAL) { this.think(c, '장터에 식량이 없다.'); c.ateTry = true; return; }
    const price = g.sellPrice('food') * MEAL;
    if (c.wallet >= price && g.buyFromMarket(c, 'food', MEAL)) { c.fed = true; this.fill(c, 55); this.furnish(c); return; }
    // 이웃 → 교회 구휼 → 영주관 배급
    const f = c.friends.find((o) => o.wallet > price + 15);
    if (f && g.buyFromMarket(f, 'food', MEAL)) { c.fed = true; this.fill(c, 55); c.helped = true; g.stats.helps++; this.think(c, `${f.name}(이) 밥을 사 줬다.`); this.think(f, `${c.name}에게 밥을 사 줬다.`); return; }
    const th = g.threads;
    if (th.has('relief') && this.mealUse.relief < th.dial('relief', 'amount') * 3 && g.buyFromMarket('church', 'food', MEAL)) {
      this.mealUse.relief++; g.stats.reliefs++; c.fed = true; this.fill(c, 55); c.helped = true; this.think(c, '교회에서 밥을 나눠 줬다.'); return;
    }
    if (th.has('ration') && this.mealUse.ration < th.dial('ration', 'amount') * 4 && g.buyFromMarket('treasury', 'food', MEAL)) {
      this.mealUse.ration++; g.stats.rations++; c.fed = true; this.fill(c, 55); c.helped = true; this.think(c, '영주관 배급으로 밥을 먹었다.'); return;
    }
    this.think(c, `밥 살 돈이 없다(가진 돈 ${c.wallet.toFixed(1)}, 밥값 ${price.toFixed(1)}).`);
    c.ateTry = true;
  }

  // 살림살이: 내 집이 있고 집 짓기·넓히기에 쓸 돈 말고도 남으면 장터에서 나무·돌을 사 집을 꾸민다(하루 한 점)
  furnish(c) {
    const g = this.g;
    const own = c.home && c.home.type === 'house' && c.home.owner === c && !c.home.ruined;
    if (!own || c.furnished || (c.goods || 0) >= FURNISH.max) return;
    const cost = FURNISH.wood * g.sellPrice('wood') + FURNISH.stone * g.sellPrice('stone');
    if (c.wallet < cost + 30) return;
    if (g.market.stock.wood < FURNISH.wood || g.market.stock.stone < FURNISH.stone) return;
    g.buyFromMarket(c, 'wood', FURNISH.wood);
    g.buyFromMarket(c, 'stone', FURNISH.stone);
    c.furnished = true;
    c.goods = (c.goods || 0) + 1;
    c.resent = Math.max(0, c.resent - 2);
    g.stats.furnish = (g.stats.furnish || 0) + 1;
    this.think(c, `살림살이를 하나 들였다(🛋 ${c.goods}, ${cost.toFixed(1)}금화).`);
    g.ui?.flashCit?.(c, `🛋+1`, 'gold', 4);
  }

  // 장터 식량이 며칠 치 남았나(두 끼 = 하루 1개)
  foodDays() { return this.g.market.stock.food / Math.max(1, this.list.length); }

  // 식량 걱정: 이틀 치도 안 남으면 돈 있는 시민이 값이 오르기 전에 농부로 옮겨 밭을 일군다
  foodWorry() {
    const g = this.g;
    const days = this.foodDays();
    if (days >= 2) { this.worried = false; return; }
    if ((this.worryT = (this.worryT || 0) - 2) > 0) return;
    const farmers = this.list.filter((c) => c.job === 'farm').length;
    const freeSlot = g.buildings.some((b) => b.type === 'farm' && !b.ruined && b.workers.length < BUILD.farm.slots);
    const building = g.buildings.some((b) => b.type === 'farm' && b.site);
    if (farmers >= Math.ceil(this.list.length / 4) && !freeSlot) return;
    const cost = this.estCost('farm');
    const pool = this.list.filter((c) => ['wood', 'stone', 'hunt', 'build'].includes(c.job) && (freeSlot || building || c.wallet >= cost + 2));
    if (!pool.length) return;
    pool.sort((a, b) => b.wallet - a.wallet);
    const c = pool[0];
    const old = c.job;
    c.job = 'farm';
    c.task = null;
    c.carry = null;
    this.setShirt(c);
    this.worryT = 20;
    g.stats.jobChanges++;
    this.think(c, `장터 식량이 ${days.toFixed(1)}일 치뿐이다. ${JOBS[old].name} 일을 두고 농사를 짓기로 했다.`);
    g.ui?.flashCit?.(c, '🌾 식량 걱정 → 농부', 'info', 6);
    if (!this.worried) { this.worried = true; g.addNews(`장터 식량이 ${days.toFixed(1)}일 치뿐이다. 시민들이 밭으로 간다.`, 'warn'); }
  }

  // 머리 위에 보일 욕구: 지금 가장 바라는 것
  want(c) {
    if ((c.full ?? 100) < 35) return { icon: '🍞', text: '배고픔', cls: 'bad' };
    if (c.job === 'steward' || c.job === 'guard') return null;
    const own = c.home && c.home.type === 'house' && c.home.owner === c && !c.home.ruined;
    if (!own) {
      if (this.g.buildings.some((b) => b.site && b.owner === c && b.type === 'house')) return { icon: '🏗', text: '내 집 짓는 중' };
      const cost = this.estCost('house') * 1.05 + 6;
      return { icon: '🏠', text: `내 집 ${Math.floor(c.wallet)}/${Math.round(cost)}`, pct: Math.min(1, c.wallet / cost) };
    }
    if ((c.goods || 0) < FURNISH.max) return { icon: '🛋', text: `살림살이 ${c.goods || 0}/${FURNISH.max}` };
    return null;
  }

  // ---------- 매 프레임 ----------
  update(dt) {
    const g = this.g;
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 2;
      this.supplySites();
      this.foodWorry();
      // 일자리가 사라졌으면(밭이 무너짐, 상점 없음) 다시 고른다
      for (const c of this.list) if (c.job === 'trade' && g.market.merchant !== c) this.chooseJob(c, true);
    }
    while (this.arrivals.length && this.arrivals[0] <= g.tod) { this.arrivals.shift(); this.arrive(); }
    const tod = g.tod;
    for (const c of [...this.list]) {
      c.moving = 0;
      c.full = Math.max(0, (c.full ?? 100) - FULL_DROP * dt);
      if (c.full <= 0) c.resent += dt * 0.05; // 배가 너무 고프면 조금씩 언짢다
      if (c.act > 0) c.act = Math.max(0, c.act - dt * 2);
      if (c.fleeT > 0) c.fleeT -= dt;
      // 밤에 밖에 남는 사람: 경비병, 사냥꾼(다치면 집으로)
      const fighter = c.job === 'guard' || c.job === 'hunt';
      const nightOut = fighter && c.hp >= (c.job === 'guard' ? 12 : 14);
      if (c.fleeT > 0 && !nightOut) { this.goHome(c, dt); continue; }
      // 어두운 때: 집으로(경비병·사냥꾼은 마을을 지킨다)
      if (tod >= DUSK) { if (nightOut) this.nightWatch(c, dt); else this.goHome(c, dt); continue; }
      c.model.visible = true;
      // 저녁: 장터에서 한 끼
      if (tod >= WORK_END) {
        if (!c.fed && !c.ateTry) {
          const m = g.marketAt;
          if (this.moveTo(c, m.pos.x, m.pos.z, m.r + 1.2, c.speed * 1.2, dt) <= 0) this.eat(c);
        } else if (nightOut) this.nightWatch(c, dt);
        else this.goHome(c, dt);
        continue;
      }
      c.ateTry = false;
      // 점심(낮 85~115초): 배가 고프면 장터로
      if (!c.lunch && tod > 85 && tod < 115 && c.full < 65 && !c.carry && c.job !== 'trade') { this.lunch(c, dt); continue; }
      // 기도(낮 50~110초)
      if (c.praying && !c.prayed && tod > 50 && tod < 110) {
        const ch = g.get('church');
        if (ch) { this.pray(c, ch, dt); continue; }
      }
      this.work(c, dt);
    }
  }

  goHome(c, dt) {
    const h = c.home && !c.home.ruined ? c.home : this.g.manor;
    const d = this.moveTo(c, h.pos.x, h.pos.z, h.r + 0.3, c.speed * 1.3, dt);
    c.model.visible = d > 0.1;
  }

  pray(c, ch, dt) {
    if (this.moveTo(c, ch.pos.x + Math.sin(c.id) * 1.5, ch.pos.z + ch.r + 1, 0.6, c.speed, dt) > 0) return;
    c.act = 0.2;
    this.g.threads.addPrayer(0.06 * dt);
    c.prayT = (c.prayT || 0) + dt;
    if (c.prayT > 40) {
      c.prayed = true;
      c.prayT = 0;
      const give = Math.min(3, c.wallet * 0.1);
      c.wallet -= give;
      this.g.churchPurse += give;
      this.think(c, `교회에서 기도하고 헌금 ${give.toFixed(1)}금화를 냈다.`);
    }
  }

  // ---------- 일 ----------
  work(c, dt) {
    const g = this.g;
    const k = this.workK(c);
    const job = c.job;
    if (job === 'steward') {
      const m = g.manor;
      this.moveTo(c, m.pos.x + 2.6, m.pos.z + 2.6, 0.8, c.speed, dt);
      return;
    }
    if (job === 'guard') { this.guardDay(c, dt); return; }
    if (job === 'trade') {
      const s = g.get('shop');
      if (s) this.moveTo(c, s.pos.x, s.pos.z + s.r + 0.6, 0.6, c.speed, dt);
      c.skill.trade = Math.min(1, (c.skill.trade || 0) + dt * 0.0005);
      return;
    }
    // 들고 있는 것이 있으면 장터로
    if (c.carry) { this.deliver(c, dt); return; }
    if (job === 'wood' || job === 'stone') { this.gather(c, job === 'wood' ? 'tree' : 'rock', job, dt, k); return; }
    if (job === 'farm') { this.farmWork(c, dt, k); return; }
    if (job === 'hunt') { this.hunt(c, dt, k); return; }
    if (job === 'build') { if (!this.buildWork(c, dt, k)) this.gather(c, 'tree', 'wood', dt, k); }
  }

  deliver(c, dt) {
    const g = this.g;
    const m = g.marketAt;
    if (this.moveTo(c, m.pos.x, m.pos.z, m.r + 1, c.speed, dt) > 0) return;
    const { good, n } = c.carry;
    c.owedNote = false;
    const sold = g.sellToMarket(c, good, n);
    if (sold < n) {
      const money = c.refuse === 'money';
      this.think(c, money ? `장터에 돈이 없어 ${GOODS[good].name} ${n - sold}개를 못 팔았다.` : `장터에 ${GOODS[good].name}(이) 넘쳐 ${n - sold}개는 받아 주지 않았다.`);
      g.ui?.flashCit?.(c, money ? `🚫💰 장터 돈 없음` : `🚫${GOODS[good].icon} 넘침`, 'bad', 4);
      c.carry = null;
      this.chooseJob(c, false);
      return;
    }
    else if (c.owedNote && !c.owedSaid) { c.owedSaid = true; this.think(c, `장터에 돈이 없어 ${GOODS[good].name} 값을 외상으로 받았다.`); }
    c.carry = null;
  }

  gather(c, type, job, dt, k) {
    const g = this.g;
    const m = g.marketAt;
    if (!c.node || !g.nodes.includes(c.node)) {
      let best = null;
      let bd = 80;
      for (const n of g.nodes) {
        if (n.type !== type || (n.avoidUntil || 0) > g.t) continue;
        if (n.nearDen == null) n.nearDen = g.wild.dens.some((d) => Math.hypot(d.pos.x - n.pos.x, d.pos.z - n.pos.z) < 24);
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
    const sk = 1 + (c.skill[job] || 0) * 0.5;
    c.t += dt * k * sk;
    if (Math.floor(c.t * 2) !== Math.floor((c.t - dt) * 2)) c.act = 1;
    const need = CARRY[job === 'wood' ? 'wood' : 'stone'] / RATE[job] / 2.2; // 캐는 시간(걷는 시간을 빼고 어림)
    if (c.t >= need) {
      const good = job === 'wood' ? 'wood' : 'stone';
      const amt = Math.min(n.amount, CARRY[good]);
      n.amount -= amt;
      c.carry = { good, n: amt };
      c.t = 0;
      c.skill[job] = Math.min(1, (c.skill[job] || 0) + 0.02);
      g.stats.gathered += amt;
      if (n.amount <= 0) { n.busy = 0; g.removeNode(n); c.node = null; }
    }
  }

  farmWork(c, dt, k) {
    const g = this.g;
    if (!c.farm || c.farm.ruined) {
      c.farm = null;
      const f = g.buildings.find((b) => b.type === 'farm' && b.done && !b.ruined && b.workers.length < BUILD.farm.slots);
      if (f) { c.farm = f; f.workers.push(c); this.think(c, `${f.owner ? `${f.owner.name}의 ` : ''}밭에서 일하기로 했다.`); }
      else {
        // 내 밭을 짓는 중이면 거들고, 아니면 돈이 되면 짓는다
        let mine = g.buildings.find((b) => b.type === 'farm' && b.site && b.owner === c);
        if (!mine && c.wallet >= this.estCost('farm') + 2) { mine = this.order('farm', c); if (mine) this.think(c, '빈 밭이 없어 내 돈으로 밭을 일구기 시작했다.'); }
        if (mine) { this.buildOn(c, mine, dt, k, false); return; }
        this.gather(c, 'tree', 'wood', dt, k);
        return;
      }
    }
    const f = c.farm;
    if (!f.done) { this.buildOn(c, f, dt, k, false); return; }
    const off = { x: Math.sin(c.id * 3.1) * f.r * 0.6, z: Math.cos(c.id * 2.3) * f.r * 0.6 };
    if (this.moveTo(c, f.pos.x + off.x, f.pos.z + off.z, 0.7, c.speed, dt) > 0) return;
    c.act = (Math.sin(g.t * 3 + c.id) + 1) * 0.3;
    const sk = 1 + (c.skill.farm || 0) * 0.5;
    c.grow = (c.grow || 0) + RATE.farm * dt * k * sk;
    if (c.grow >= CARRY.food) { c.grow -= CARRY.food; c.carry = { good: 'food', n: CARRY.food }; c.skill.farm = Math.min(1, (c.skill.farm || 0) + 0.04); }
  }

  hunt(c, dt, k) {
    const g = this.g;
    const home = g.manor.pos;
    if (c.hp < 14) { c.fleeT = 8; this.think(c, '늑대에게 물려 물러났다.'); return; }
    const w = g.wild.nearestWolf(c.pos, 16, (x) => x.state !== 'roam' || Math.hypot(x.pos.x - x.den.pos.x, x.pos.z - x.den.pos.z) > 20);
    if (w && Math.hypot(w.pos.x - home.x, w.pos.z - home.z) < 75) {
      const d = Math.hypot(w.pos.x - c.pos.x, w.pos.z - c.pos.z);
      if (d > 7) { this.moveTo(c, w.pos.x, w.pos.z, 6.5, c.speed, dt); return; }
      this.shootWolf(c, w, dt);
      return;
    }
    // 숲에서 작은 짐승을 잡는다
    if (!c.huntSpot || g.t > (c.huntUntil || 0)) {
      const f = g.forests.filter((q) => Math.hypot(q.x - home.x, q.z - home.z) < 55).sort(() => g.rng() - 0.5)[0];
      c.huntSpot = f ? g.terrain.nearestOpen(f.x + (g.rng() - 0.5) * f.r, f.z + (g.rng() - 0.5) * f.r) : { x: home.x + 20, z: home.z };
      c.huntUntil = g.t + 25;
    }
    if (this.moveTo(c, c.huntSpot.x, c.huntSpot.z, 1.5, c.speed, dt) > 0) return;
    c.game = (c.game || 0) + RATE.hunt * dt * k * (1 + (c.skill.hunt || 0) * 0.5) * 1.6;
    if (c.game >= 3) { c.game = 0; c.carry = { good: 'food', n: 3 }; c.skill.hunt = Math.min(1, (c.skill.hunt || 0) + 0.02); }
  }

  // 사냥꾼의 활 / 경비병의 창
  shootWolf(c, w, dt) {
    const g = this.g;
    c.face = Math.atan2(w.pos.x - c.pos.x, w.pos.z - c.pos.z);
    c.cd = (c.cd || 0) - dt;
    if (c.cd > 0) return;
    c.act = 1;
    let dmg;
    if (c.job === 'guard') { c.cd = 1.0; dmg = 8; }
    else { c.cd = 1.2; g.shot(c.pos, w.pos, 0xd8c090); dmg = 8 * (1 + (c.skill.hunt || 0) * 0.5); }
    if (!g.wild.hurtWolf(w, dmg, c)) return;
    if (c.job === 'hunt') c.skill.hunt = Math.min(1, (c.skill.hunt || 0) + 0.06);
    const bounty = g.threads.has('bounty') ? g.threads.dial('bounty', 'pay') * 3 : 0;
    const pay = Math.min(g.treasury, bounty);
    g.treasury -= pay;
    c.wallet += pay;
    this.earn(c, '늑대 현상금(금고)', pay);
    if (c.job === 'hunt' && !c.carry) c.carry = { good: 'food', n: 3 };
    g.ui?.flashCit?.(c, `🐺✕${pay ? ` +${pay}` : ''}`, 'gold', 4);
    this.think(c, `늑대를 잡았다${pay ? `(현상금 ${pay}금화)` : ''}.`);
  }

  // 밤: 영주관 둘레에서 늑대를 막는다. 다가오는 늑대가 없으면 굴 쪽 자리를 지킨다.
  nightWatch(c, dt) {
    const g = this.g;
    const m = g.manor.pos;
    c.model.visible = true;
    const w = g.wild.nearestWolf(c.pos, 16) || g.wild.nearestWolf(m, 30);
    if (w) {
      const d = Math.hypot(w.pos.x - c.pos.x, w.pos.z - c.pos.z);
      const reach = c.job === 'guard' ? 1.5 : 6.5;
      if (d > reach + 0.5) { this.moveTo(c, w.pos.x, w.pos.z, reach, c.speed * 1.1, dt); return; }
      this.shootWolf(c, w, dt);
      return;
    }
    const den = g.wild.dens.slice().sort((a, b) => Math.hypot(a.pos.x - m.x, a.pos.z - m.z) - Math.hypot(b.pos.x - m.x, b.pos.z - m.z))[0];
    const base = den ? Math.atan2(den.pos.z - m.z, den.pos.x - m.x) : 0;
    const a = base + ((c.id % 5) - 2) * 0.35;
    const r = Math.max(7, (g.fence?.r || 0) - 2);
    this.moveTo(c, m.x + Math.cos(a) * r, m.z + Math.sin(a) * r, 1.2, c.speed, dt);
  }

  // 낮의 경비병: 마을을 돈다(가까이 온 늑대는 친다)
  guardDay(c, dt) {
    const g = this.g;
    const m = g.manor.pos;
    const w = g.wild.nearestWolf(c.pos, 12);
    if (w && Math.hypot(w.pos.x - m.x, w.pos.z - m.z) < 30) {
      if (Math.hypot(w.pos.x - c.pos.x, w.pos.z - c.pos.z) > 2) { this.moveTo(c, w.pos.x, w.pos.z, 1.5, c.speed, dt); return; }
      this.shootWolf(c, w, dt);
      return;
    }
    if (!c.patrol || g.t > (c.patrolT || 0)) {
      const a = g.rng() * Math.PI * 2;
      c.patrol = g.terrain.nearestOpen(m.x + Math.cos(a) * 9, m.z + Math.sin(a) * 9);
      c.patrolT = g.t + 15;
    }
    this.moveTo(c, c.patrol.x, c.patrol.z, 1, c.speed * 0.6, dt);
  }

  // 공사장 고르기: 재료가 들어온 곳, 그다음 고칠 건물
  buildWork(c, dt, k) {
    const g = this.g;
    let site = c.site && g.buildings.includes(c.site) && c.site.site && !c.site.ruined && this.matReady(c.site) && c.site.site.labor > 0 ? c.site : null;
    if (!site) {
      let bd = Infinity;
      for (const b of g.buildings) {
        if (!b.site || b.ruined || !this.matReady(b) || b.site.labor <= 0) continue;
        const d = Math.hypot(b.pos.x - c.pos.x, b.pos.z - c.pos.z) + this.list.filter((o) => o.site === b).length * 10;
        if (d < bd) { bd = d; site = b; }
      }
      c.site = site;
    }
    if (site) { this.buildOn(c, site, dt, k, true); return true; }
    if (this.fenceWork(c, dt, k)) return true;
    // 고치기: 영주관 먼저, 금고가 품삯을 낸다
    if (g.treasury > 1) {
      const dmg = g.buildings.filter((b) => b.done && b.hp < b.maxHp).sort((a, b) => (a.type === 'manor' ? -1 : 0) - (b.type === 'manor' ? -1 : 0))[0];
      if (dmg) {
        if (this.moveTo(c, dmg.pos.x, dmg.pos.z, dmg.r + 0.8, c.speed, dt) > 0) return true;
        c.act = 1;
        const hp = Math.min(dmg.maxHp - dmg.hp, 6 * dt * k);
        const pay = Math.min(g.treasury, hp * 0.12);
        g.treasury -= pay;
        c.wallet += pay;
        this.earn(c, '고치기 품삯(금고)', pay);
        dmg.hp += hp;
        if (dmg.ruined && dmg.hp >= dmg.maxHp * 0.5) {
          dmg.ruined = false;
          g.refreshModel(dmg);
          g.addNews(`목수들이 무너진 ${BUILD[dmg.type].name}(을) 다시 세웠다(금고 돈).`, 'good');
        }
        return true;
      }
    }
    return false;
  }

  // 울타리(영주관 → 울타리 실): 금고로 장터 나무를 사서 한 칸씩 세우고, 부서진 칸을 고친다
  fenceWork(c, dt, k) {
    const g = this.g;
    const F = g.fence;
    if (!g.threads.has('fence') || !F.segs.length || g.treasury < 1) return false;
    let seg = c.seg && F.segs.includes(c.seg) && (!c.seg.built || c.seg.hp < c.seg.maxHp) ? c.seg : null;
    if (!seg) {
      let bd = Infinity;
      for (const q of F.segs) {
        if (q.built && q.hp >= q.maxHp) continue;
        if (!q.built && !q.paid && g.market.stock.wood < 1) continue;
        const taken = this.list.some((o) => o !== c && o.seg === q);
        const d = Math.hypot(q.pos.x - c.pos.x, q.pos.z - c.pos.z) + (taken ? 40 : 0) + (q.built ? 0 : 6);
        if (d < bd) { bd = d; seg = q; }
      }
      c.seg = seg;
    }
    if (!seg) return false;
    if (this.moveTo(c, seg.pos.x, seg.pos.z, 1.1, c.speed, dt) > 0) return true;
    c.act = (Math.sin(g.t * 6 + c.id) + 1) * 0.5;
    if (!seg.built) {
      if (!seg.paid) { if (!g.buyFromMarket('treasury', 'wood', 1)) { c.seg = null; return false; } seg.paid = true; }
      seg.work += dt * k;
      if (seg.work >= 2.5) {
        seg.built = true;
        seg.hp = seg.maxHp;
        const pay = Math.min(g.treasury, 1);
        g.treasury -= pay;
        c.wallet += pay;
        this.earn(c, '울타리 품삯(금고)', pay);
        g.fenceChanged(seg);
        c.seg = null;
      }
      return true;
    }
    const hp = Math.min(seg.maxHp - seg.hp, 8 * dt * k);
    const pay = Math.min(g.treasury, hp * 0.04);
    g.treasury -= pay;
    c.wallet += pay;
    this.earn(c, '울타리 품삯(금고)', pay);
    const was = seg.hp;
    seg.hp += hp;
    if (was <= 0 && seg.hp > 0) g.fenceChanged(seg);
    if (seg.hp >= seg.maxHp) c.seg = null;
    return true;
  }

  buildOn(c, b, dt, k, paid) {
    if (this.moveTo(c, b.pos.x, b.pos.z, b.r + 0.8, c.speed, dt) > 0) return;
    if (!this.matReady(b)) { c.act = 0; return; }
    c.act = (Math.sin(this.g.t * 6 + c.id) + 1) * 0.5;
    const s = b.site;
    const d = BUILD[b.type];
    const sk = 1 + (c.skill.build || 0) * 0.5;
    const w = dt * k * sk;
    s.work += w;
    if (paid) {
      const wage = Math.min(s.labor, (d.labor / d.work) * w);
      s.labor -= wage;
      c.wallet += wage;
      this.earn(c, '공사 품삯', wage);
      c.skill.build = Math.min(1, (c.skill.build || 0) + w * 0.002);
    }
    b.progress = Math.min(1, s.work / d.work);
    if (s.work >= d.work) this.complete(b);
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
      // 길찾기는 한 걸음(0.05초)에 몇 번까지만. 못 하면 하던 길이나 곧장 간다.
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

  // ---------- 보이기용 ----------
  summary() {
    const L = this.list;
    const n = L.length || 1;
    const jobs = {};
    for (const c of L) jobs[c.job] = (jobs[c.job] || 0) + 1;
    const stages = [0, 0, 0, 0, 0];
    for (const c of L) stages[this.stage(c)]++;
    return {
      pop: L.length,
      wallet: L.reduce((s, c) => s + c.wallet, 0) / n,
      resent: L.reduce((s, c) => s + c.resent, 0) / n,
      hungry: L.filter((c) => c.hunger > 0).length,
      homeless: L.filter((c) => !c.home || c.home.ruined).length,
      poor: L.filter((c) => c.wallet < this.g.sellPrice('food') * 2).length,
      jobs,
      stages,
    };
  }

  stageName(c) { return STAGES[this.stage(c)].name; }
  get dayLen() { return DAY; }
  get light() { return LIGHT; }
}
