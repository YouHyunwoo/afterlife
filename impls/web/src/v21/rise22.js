import * as THREE from 'three';
import { LIGHT } from './content21.js';

// P22(100번): 무너지고 강해지기. v21 엔진 위에 p.fallRise로 켠다.
// 낮에도 작은 무리가 주기적으로 오고, 밤에 올 큰 무리가 굴 옆에 모이는 게 보인다.
// 영주관은 처음엔 몇 마리 잡고 무너질 만큼 약하다. 잡은 늑대·버틴 날로 ✨에테론을 얻고,
// 무너지면 베이스캠프 강화 트리에서 사고, 월드를 새로 만들어(지형·자원·굴·마을 모두) 처음부터 다시 한다. 강화만 남는다(사용자 결정 2026-12-03).

export const TREE = [
  { id: 'manorHp', icon: '🏛', name: '영주관 체력', fx: (l) => `체력 +${60 * l}`, step: '체력 +60', max: 5, cost: [15, 25, 40, 60, 85] },
  { id: 'manorAtk', icon: '🏹', name: '영주관 쇠뇌', fx: (l) => `피해 +${40 * l}% · 사거리 +${2 * l}`, step: '피해 +40% · 사거리 +2(울타리 너머까지)', max: 3, cost: [20, 35, 55] },
  { id: 'startRes', icon: '📦', name: '시작 창고', fx: (l) => `🪵+${15 * l} 🪨+${6 * l}`, step: '🪵+15 🪨+6', max: 3, cost: [10, 20, 40] },
  { id: 'startCit', icon: '🛏', name: '영주관 방', fx: (l) => `방 ${1 + l}칸 · 처음 시민 ${1 + l}명`, step: '영주관 방 +1(처음 시민 +1)', max: 4, cost: [10, 20, 35, 55] },
  { id: 'tower0', icon: '🗼', name: '첫 망루', fx: () => '처음부터 망루 1채', step: '처음부터 망루 1채(굴 쪽)', max: 1, cost: [50] },
  { id: 'towerDmg', icon: '🎯', name: '망루 화살', fx: (l) => `피해 +${30 * l}%`, step: '망루 피해 +30%', max: 2, cost: [30, 50] },
  { id: 'fenceHp', icon: '🚧', name: '단단한 울타리', fx: (l) => `체력 +${50 * l}%`, step: '울타리 체력 +50%', max: 2, cost: [25, 45] },
  { id: 'gather', icon: '⛏', name: '손 빠른 시민', fx: (l) => `캐기 +${20 * l}%`, step: '캐는 속도 +20%', max: 2, cost: [25, 45] },
  { id: 'guildCheap', icon: '🏰', name: '길드 후원', fx: () => '길드 값 −30%', step: '길드 값 −30%', max: 1, cost: [45] },
  { id: 'advStart', icon: '⚔', name: '이름난 길드', fx: (l) => `처음 모험가 +${l}`, step: '길드가 서면 모험가 +1', max: 2, cost: [40, 60] },
];
let TR = TREE;
let NODE = Object.fromEntries(TREE.map((n) => [n.id, n]));
// P24: 판마다 다른 강화 트리를 쓴다(병력 가지). 페이지를 새로 열면 다시 P22 트리
export function useTree(list) { TR = list; NODE = Object.fromEntries(list.map((n) => [n.id, n])); }
export function level(id) { return lv(id); }

// 한 번의 페이지 안에서 이어지는 도전 기록(새로 고치면 처음부터)
let S = null;
export function riseSession() { return S; }
export function resetRise() { S = null; }

function lv(id) { return S?.owned[id] || 0; }

// 강화를 판의 설정에 얹는다(Town21 생성자에서 맨 먼저)
export function patchParams(p) {
  if (!S) S = { seed: p.seed || 1, start: null, eteron: 0, total: 0, owned: {}, attempts: [], best: 0, buys: [] };
  return {
    ...p,
    seed: S.seed,
    manorHp: (p.manorHp ?? 100) + 60 * lv('manorHp'),
    manorDmg: (p.manorDmg ?? 12) * (1 + 0.4 * lv('manorAtk')),
    manorRange: (p.manorRange ?? 12) + 2 * lv('manorAtk'),
    startWood: (p.startWood ?? 20) + 15 * lv('startRes'),
    startStone: (p.startStone ?? 6) + 6 * lv('startRes'),
    // 영주관 방 = 처음 시민 수. 처음엔 1칸(1명), 강화마다 방 하나와 시민 한 명
    manorBeds: (p.manorBeds ?? 6) + lv('startCit'),
    startCitizens: (p.startCitizens ?? 5) + lv('startCit'),
    towerDmg: (p.towerDmg ?? 11) * (1 + 0.3 * lv('towerDmg')),
    fenceHp: (p.fenceHp ?? 70) * (1 + 0.5 * lv('fenceHp')),
    gatherMult: (p.gatherMult ?? 1) * (1 + 0.2 * lv('gather')),
    guildCostMult: lv('guildCheap') ? 0.7 : 1,
    guildAdvs: (p.guildAdvs ?? 2) + lv('advStart'),
  };
}

export class Rise {
  constructor(g) {
    this.g = g;
    this.S = S;
    this.attempt = S.attempts.length + 1;
    this.gain = { kills: 0, elites: 0, days: 0, time: 0, total: 0 };
    this.survT = 0;
    this.dayT = g.p.dayRaidFirst ?? 30;
    this.dayRaids = 0;
    this.labels = new Map();
    this.v = new THREE.Vector3();
    this.fallen = false;
  }

  // 두 번째 도전부터는 같은 자리에서 바로 시작
  autoStart() {
    if (!S.start) return;
    this.g.chooseStart(S.start);
  }

  onStart(pos) {
    const g = this.g;
    if (!S.start) S.start = { x: pos.x, z: pos.z };
    if (lv('tower0')) {
      const at = g.findSpot('tower');
      if (at) { const t = g.addBuilding('tower', at, true); t.planned = false; g.refreshModel(t); }
    }
    g.logEvent('attempt', { n: this.attempt, owned: { ...S.owned }, eteron: S.eteron });
    if (this.attempt > 1) g.ui.toast(`↺ ${this.attempt}번째 도전 · 강화 ${Object.values(S.owned).reduce((a, b) => a + b, 0)}개`);
  }

  add(n, why) {
    S.eteron += n;
    S.total += n;
    this.gain.total += n;
    if (why) this.g.ui?.flashManor?.(`✨+${n}`);
  }

  onKill(w) {
    if (w.elite) { this.gain.elites++; this.add(5); } else { this.gain.kills++; this.add(1); }
  }

  onDawn() {
    this.gain.days++;
    this.add(15);
    this.g.addNews(`✨ 하루를 버텼다: 에테론 +15 (지금 ${S.eteron})`, 'good');
    this.dayT = this.g.p.dayRaidFirst ?? 30;
  }

  packSize() {
    const p = this.g.p;
    return Math.min(p.dayRaidMax ?? 10, (p.dayRaidBase ?? 2) + Math.floor(this.dayRaids * (p.dayRaidGrow ?? 0.7)));
  }

  // 낮의 작은 무리: 굴 하나에서 새로 나와 곧장 마을로
  sendDayPack() {
    const g = this.g;
    const W = g.wild;
    const dens = [...W.dens].sort((a, b) => Math.hypot(a.pos.x - g.home.x, a.pos.z - g.home.z) - Math.hypot(b.pos.x - g.home.x, b.pos.z - g.home.z));
    const den = dens[this.dayRaids % Math.max(1, Math.min(2, dens.length))];
    if (!den) return;
    const n = this.packSize();
    // 갈수록 단단해지고, 몇 번째 무리마다 엘리트가 섞인다
    const hpK = 1 + (g.p.dayHpGrow ?? 0) * this.dayRaids;
    const eliteEvery = g.p.dayEliteEvery ?? 0;
    const elite = eliteEvery && this.dayRaids > 0 && this.dayRaids % eliteEvery === 0;
    for (let i = 0; i < n + (elite ? 1 : 0); i++) {
      const w = W.spawnWolf(den, elite && i === n);
      w.hp = w.maxHp = Math.round(w.maxHp * hpK);
      w.state = 'raid';
      w.dayPack = true;
    }
    this.dayRaids++;
    g.stats.dayRaids = (g.stats.dayRaids || 0) + 1;
    g.logEvent('dayRaid', { n, k: this.dayRaids });
    g.addNews(`☀ 늑대 ${n}마리${elite ? '와 엘리트 1' : ''}가 낮에 내려온다.`, 'bad');
    if (this.dayRaids === 1) g.ui?.alert?.(`☀ 낮에도 늑대 ${n}마리가 온다! (${g.p.dayRaidEvery ?? 30}초마다, 점점 많이)`);
  }

  update(dt) {
    const g = this.g;
    if (!g.started || g.ended) return;
    // 버틴 시간도 에테론(10초마다 ✨1): 첫 밤을 못 넘겨도 도전마다 조금씩 쌓인다(시민 1명 시작에 맞춤)
    const every = g.p.eteronEvery ?? 0;
    if (every) {
      this.survT += dt;
      while (this.survT >= every) { this.survT -= every; this.gain.time++; this.add(1); }
    }
    // 해 지기 20초 전: 굴에 모인 밤 무리를 알린다(배속이면 모이는 걸 놓치기 쉬움)
    const toDark = LIGHT - g.tod;
    if (toDark > 0 && toDark <= 20 && this.warnDay !== g.day) {
      this.warnDay = g.day;
      const n = g.wild.dens.reduce((a, d) => a + this.gathered(d), 0);
      g.ui?.alert?.(`🌙 20초 뒤 밤: 굴에 모인 늑대 🐺${n}마리가 몰려온다`);
      g.addNews(`🌙 곧 밤: 굴에 모인 늑대 ${n}마리`, 'bad');
    }
    if (g.tod < LIGHT - 8) {
      this.dayT -= dt;
      if (this.dayT <= 0) { this.dayT = g.p.dayRaidEvery ?? 30; this.sendDayPack(); }
    }
  }

  // 굴 위에 모인 밤 무리 수
  gathered(den) { return this.g.wild.wolves.filter((w) => w.den === den && w.state !== 'raid' && !w.dayPack).length; }

  // 굴마다 모인 밤 무리 수: 화면 위 UI 표(늘 또렷한 글자, 같은 크기). 월드 안 그림은 흐려 보였다(사용자 요청)
  updateLabels() {
    const g = this.g;
    if (!g.started || !g.ui) return;
    const box = g.ui.$('bubbles');
    const flat = g.mapArt?.k ?? 0;
    for (const den of g.wild.dens) {
      let L = this.labels.get(den);
      const n = this.gathered(den);
      if (!L) {
        const el = document.createElement('div');
        el.className = 'den22';
        box.appendChild(el);
        L = { el, n: -1 };
        this.labels.set(den, L);
      }
      if (L.n !== n) {
        L.n = n;
        L.el.innerHTML = `<i>🕳</i><b>🐺${n}</b>`;
        L.el.classList.toggle('many', n >= 8);
      }
      this.v.set(den.pos.x, (g.hAt(den.pos.x, den.pos.z) + 3) * (1 - flat), den.pos.z);
      const p = g.world.project(this.v);
      L.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      L.el.style.display = p.visible && (!g.dark || n > 0) ? '' : 'none';
    }
  }

  hudHtml() {
    const g = this.g;
    const night = g.wild.dens.reduce((a, d) => a + this.gathered(d), 0);
    const dayIn = g.tod < LIGHT - 8 ? `☀ 낮 무리 ${Math.ceil(this.dayT)}초 뒤 🐺${this.packSize()}` : g.dark ? '🌙 밤' : '☀ 곧 밤';
    return `<div class="hst rise22"><b>✨ ${S.eteron}</b> 에테론 · ${dayIn} · 🌙 밤 무리 🐺${night} 모이는 중 · ↺ ${this.attempt}번째</div>`;
  }

  // ---------- 무너짐 → 베이스캠프 → 다시 ----------
  fall() {
    const g = this.g;
    this.fallen = true;
    const a = { n: this.attempt, time: Math.round(g.t / (g.tempo || 1)), day: g.day, kills: this.gain.kills, elites: this.gain.elites, days: this.gain.days, eteron: this.gain.total, timeE: this.gain.time, dayRaids: this.dayRaids, owned: { ...S.owned } };
    S.attempts.push(a);
    const prevBest = S.best;
    S.best = Math.max(S.best, a.time);
    g.logEvent('fall', a);
    this.openCamp(a, prevBest);
  }

  buy(id) {
    const n = NODE[id];
    const l = lv(id);
    if (l >= n.max) return false;
    const c = n.cost[l];
    if (S.eteron < c) return false;
    S.eteron -= c;
    S.owned[id] = l + 1;
    S.buys.push({ at: this.attempt, id, lv: l + 1, cost: c });
    return true;
  }

  campHtml(a, prevBest) {
    const fmt = (t) => `${Math.floor(t / 60)}분 ${String(t % 60).padStart(2, '0')}초`;
    const longer = a && prevBest ? a.time - prevBest : 0;
    const head = a ? `
      <h2>🏛💥 영주관이 무너졌다 · ${a.n}번째 도전</h2>
      <div class="camp-res">
        <div><span>버틴 시간</span><b>${fmt(a.time)}</b>${a.n > 1 ? `<i class="${longer > 0 ? 'up' : 'dn'}">${longer > 0 ? `▲ ${longer}초 더` : '최고 기록 못 넘음'}</i>` : ''}</div>
        <div><span>날</span><b>${a.day}일째</b></div>
        <div><span>잡은 늑대</span><b>🐺${a.kills}${a.elites ? ` · 엘리트 ${a.elites}` : ''}</b></div>
        <div><span>얻은 에테론</span><b>✨${a.eteron}</b>${a.timeE ? `<i class="up">버틴 시간 ✨${a.timeE}</i>` : ''}</div>
      </div>` : '<h2>🏕 베이스캠프</h2>';
    const nodes = TR.map((n) => {
      const l = lv(n.id);
      const maxed = l >= n.max;
      const c = n.cost[l];
      const can = !maxed && S.eteron >= c;
      const pips = Array.from({ length: n.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('');
      return `<button class="node22 ${maxed ? 'max' : can ? 'can' : ''}" data-a="buy" data-id="${n.id}" ${can ? '' : 'disabled'}>
        <div class="ni">${n.icon}</div><div class="nb"><b>${n.name}</b><div class="pips">${pips}</div>
        <div class="muted small">${l ? `지금 ${n.fx(l)} · ` : ''}${maxed ? '다 올림' : `다음: ${n.step}`}</div></div>
        <div class="nc">${maxed ? '✔' : `✨${c}`}</div></button>`;
    }).join('');
    return `${head}
      <div class="camp-bar"><b>✨ ${S.eteron}</b> 에테론 <span class="muted small">· 강화는 다음 도전부터 · 다시 하면 <b>같은 땅·같은 자리</b>에서 마을을 처음부터(강화만 남음)</span></div>
      <div class="tree22">${nodes}</div>
      <div class="actions">
        <button class="btn" data-a="survey">여기서 끝내고 설문</button>
        <button class="btn primary" data-a="retry">↺ 다시 도전 (${S.attempts.length + 1}번째)</button>
      </div>`;
  }

  openCamp(a, prevBest) {
    const g = this.g;
    const m = g.ui.openModal(this.campHtml(a, prevBest));
    m.classList.add('camp22');
    m.addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      if (b.dataset.a === 'buy' && this.buy(b.dataset.id)) {
        m.querySelector('.modal').innerHTML = this.campHtml(a, prevBest);
      }
      if (b.dataset.a === 'retry') this.restart();
      if (b.dataset.a === 'survey') { g.ui.closeModal(); g.ui.openSummary('defeat'); }
    });
  }

  restart() {
    const g = this.g;
    // 같은 월드(같은 씨앗)·같은 자리에서 다시 시작한다. 강화와 ✨만 남는다
    const T = g.constructor;
    const args = [g.root, g.protoId, g.proto, g.baseParams, g.variant];
    const bot = g.botUsed;
    g.ui.closeModal();
    g.dispose();
    g.root.innerHTML = '';
    const n = new T(...args);
    if (bot) n.botUsed = true;
    window.game = n;
    return n;
  }

  // 봇: 살 수 있는 가장 싼 것부터 산다
  botBuy() {
    for (;;) {
      const c = TR.filter((n) => lv(n.id) < n.max && S.eteron >= n.cost[lv(n.id)]).sort((a, b) => a.cost[lv(a.id)] - b.cost[lv(b.id)])[0];
      if (!c) break;
      this.buy(c.id);
    }
  }

  nameOf(id) { return NODE[id] ? `${NODE[id].icon}${NODE[id].name}` : id; }

  summary() {
    return { attempts: S.attempts, best: S.best, eteronLeft: S.eteron, eteronTotal: S.total, owned: { ...S.owned }, buys: S.buys, attempt: this.attempt, gain: { ...this.gain }, dayRaids: this.dayRaids };
  }

  dispose() {
    for (const L of this.labels.values()) L.el.remove();
    this.labels.clear();
  }
}

