// 플레이 측정: 초 단위 수입, 구매 간격, 빈 상호작용, 밤 기록.

const WINDOW = 30; // 역전 판정용 이동 구간(초)
const HOLD = 60; // 역전이 유지되어야 하는 시간(초)

export class Metrics {
  constructor() {
    this.events = [];
    this.perSec = []; // { t, direct, citizen }
    this.cur = { direct: 0, citizen: 0 };
    this.gather = { direct: { wood: 0, stone: 0 }, citizen: { wood: 0, stone: 0 }, chain: { wood: 0, stone: 0 } };
    this.chains = []; // 2개 이상 이어진 연쇄
    this.offers = 0;
    this.offerLevels = 0; // 바칠 때 오른 레벨
    this.etherTime = 0; // 쓰지 않은 에테론 × 초
    this.treeOpens = 0;
    this.purchases = [];
    this.ticks = 0;
    this.emptyTicks = 0;
    this.cursorDist = 0;
    this.crossover = null;
    this.crossCandidate = null;
    this.kills = { player: 0, tower: 0, chain: 0, troop: 0 };
    this.fill = []; // 낮마다 지도에 남은 자원 비율(초 단위)
    this.damageTaken = 0;
    this.buildingsLost = 0;
    this.nights = [];
    this.raids = []; // 낮 습격
    this.lastDay = 5;
    this.days = []; // { day, start, nightStart, end }
    this.rewards = [];
    this.levelUps = 0;
    this.overtake = null; // 화면에서 알린 앞지름 { t, day }
  }

  log(t, type, data = {}) {
    this.events.push({ t: Math.round(t * 100) / 100, type, ...data });
  }

  addGather(source, type, amt) {
    if (!this.gather[source]) return;
    this.gather[source][type] += amt;
    this.cur[source === 'chain' ? 'direct' : source] += amt; // 연쇄 수입은 손길 쪽으로 센다
  }

  chain(rec) {
    this.chains.push(rec);
  }

  purchase(t, kind, id) {
    this.purchases.push(t);
    this.log(t, 'purchase', { kind, id });
  }

  secondTick(t) {
    this.perSec.push({ t: Math.round(t), direct: this.cur.direct, citizen: this.cur.citizen });
    this.cur.direct = 0;
    this.cur.citizen = 0;
    // 역전: 30초 이동 구간에서 시민 수입이 직접 수입을 넘은 상태가 60초 동안 유지된 첫 시점
    if (this.crossover == null && this.perSec.length >= WINDOW) {
      const win = this.perSec.slice(-WINDOW);
      const d = win.reduce((a, s) => a + s.direct, 0);
      const c = win.reduce((a, s) => a + s.citizen, 0);
      if (c > d && c > 0) {
        if (this.crossCandidate == null) this.crossCandidate = t;
        if (t - this.crossCandidate >= HOLD) {
          this.crossover = this.crossCandidate;
          this.log(t, 'crossover', { at: this.crossover });
        }
      } else {
        this.crossCandidate = null;
      }
    }
  }

  summary(t, result) {
    const ps = this.perSec;
    const rate = (arr) => (arr.length ? arr.reduce((a, s) => a + s.direct + s.citizen, 0) / arr.length : 0);
    const first = rate(ps.slice(0, 60));
    const last = rate(ps.slice(-60));
    const lastWin = ps.slice(-60);
    const lastD = lastWin.reduce((a, s) => a + s.direct, 0);
    const lastC = lastWin.reduce((a, s) => a + s.citizen, 0);
    // 강화 창에서는 시간이 멈춘다. 같은 시각의 연속 구매는 한 번으로 묶어 간격을 잰다.
    const times = this.purchases.filter((v, i, a) => i === 0 || v - a[i - 1] > 0.5);
    const intervals = times.map((v, i) => (i ? v - times[i - 1] : v));
    const mean = intervals.length ? intervals.reduce((a, b) => a + b, 0) / intervals.length : 0;
    const max = intervals.length ? Math.max(...intervals) : 0;
    const totalKills = this.kills.player + this.kills.tower + this.kills.chain + this.kills.troop;
    const fullDays = this.days.filter((d) => d.end != null);
    const avgDay = fullDays.length ? fullDays.reduce((a, d) => a + (d.end - d.start), 0) / fullDays.length : 0;
    const direct = this.gather.direct.wood + this.gather.direct.stone;
    const citizen = this.gather.citizen.wood + this.gather.citizen.stone;
    const chainGain = this.gather.chain.wood + this.gather.chain.stone;
    const dayNums = this.days.map((d) => d.day);
    const maxBy = dayNums.map((d) => Math.max(0, ...this.chains.filter((c) => c.day === d).map((c) => c.count)));
    const bigBy = dayNums.map((d) => this.chains.filter((c) => c.day === d && c.count >= 10).length);
    const gainBy = dayNums.map((d) => Math.round(this.chains.filter((c) => c.day === d).reduce((a, c) => a + c.gained, 0)));
    const early = this.nights.filter((n) => n.day < this.lastDay);
    const lastNight = this.nights.find((n) => n.day === this.lastDay);
    // 낮의 초당 평균 수입(손은 연쇄 포함)
    const dayRate = (key) => this.days.map((d) => {
      const q = ps.filter((s) => s.t >= d.start && s.t < (d.nightStart ?? t));
      return Math.round((q.reduce((a, s) => a + s[key], 0) / Math.max(1, q.length)) * 10) / 10;
    });
    const night = (key) => this.nights.map((n) => Math.round(n[key] || 0));
    return {
      result,
      time: t,
      direct,
      citizen,
      directWood: this.gather.direct.wood,
      directStone: this.gather.direct.stone,
      citizenWood: this.gather.citizen.wood,
      citizenStone: this.gather.citizen.stone,
      firstRate: first,
      lastRate: last,
      growthX: first > 0 ? last / first : 0,
      lastCitizenShare: lastD + lastC > 0 ? lastC / (lastD + lastC) : 0,
      crossover: this.crossover,
      purchases: this.purchases.length,
      purchaseMean: mean,
      purchaseMax: max,
      emptyRatio: this.ticks ? this.emptyTicks / this.ticks : 0,
      ticks: this.ticks,
      cursorPerMin: t > 0 ? this.cursorDist / (t / 60) : 0,
      levelUps: this.levelUps,
      kills: totalKills,
      playerKillShare: totalKills ? (this.kills.player + this.kills.chain) / totalKills : 0,
      damagePerNight: this.nights.length ? this.damageTaken / this.nights.length : 0,
      buildingsLost: this.buildingsLost,
      nights: this.nights.length,
      avgDay,
      chainGain,
      chainShare: direct + citizen + chainGain > 0 ? chainGain / (direct + citizen + chainGain) : 0,
      chains: this.chains.length,
      maxChain: Math.max(0, ...this.chains.map((c) => c.count)),
      maxChainByDay: maxBy,
      bigChainsByDay: bigBy,
      chainGainByDay: gainBy,
      offerLevels: this.offerLevels,
      offerLevelShare: this.levelUps ? this.offerLevels / this.levelUps : 0,
      avgEther: t > 0 ? this.etherTime / t : 0,
      treeOpens: this.treeOpens,
      chainKillShare: totalKills ? this.kills.chain / totalKills : 0,
      offers: this.offers,
      earlyLost: early.reduce((a, n) => a + n.lost, 0),
      lastNightLost: lastNight ? lastNight.lost : null,
      lastNightDamage: lastNight ? lastNight.damage : null,
      fillByDay: this.days.map((d) => {
        const q = this.fill.filter((f) => f.t >= d.start && f.t < (d.nightStart ?? t)).map((f) => f.v);
        return Math.round((q.reduce((a, v) => a + v, 0) / Math.max(1, q.length)) * 100);
      }),
      killsBy: { ...this.kills },
      raidCount: this.raids.length,
      raidDamage: this.raids.reduce((a, r) => a + r.damage, 0),
      raidLost: this.raids.reduce((a, r) => a + r.lost, 0),
      handByDay: dayRate('direct'),
      villageByDay: dayRate('citizen'),
      overtake: this.overtake,
      nightDamage: night('damage'),
      nightReached: night('reached'),
      uniqueRewards: new Set(this.rewards).size,
    };
  }
}
