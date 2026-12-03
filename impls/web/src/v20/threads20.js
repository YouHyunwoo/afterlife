import { NODES, THREADS, THREAD } from './content20.js';

// 톱니바퀴 지도의 상태(92번): 올려놓은 노드, 이은 실, 다이얼, 영력.
// 노드를 올리고 실을 잇는 데 영력이 들고, 실마다 새벽에 유지비가 나간다. 다이얼은 공짜.
export class ThreadMap {
  constructor(g) {
    this.g = g;
    this.placed = { manor: { x: 500, y: 330 } }; // 지도 위 자리(가로 1000 · 세로 660)
    this.list = []; // { id, dials, since }
    this.levyRecent = 0;
    this.income = 0; // 어제 들어온 영력(보이기용)
  }

  has(id) { return this.list.some((t) => t.id === id); }
  get(id) { return this.list.find((t) => t.id === id); }
  dial(id, k) { const t = this.get(id); return t ? t.dials[k] : 0; }
  // 유지비는 다스리는 사람이 많을수록 커진다(후반에도 영력이 남지 않게). 시민 15명이면 2배
  upkeepOf(id) { return Math.round(THREAD[id].upkeep * (1 + this.g.people.list.length / 15)); }
  upkeep() { return this.list.reduce((s, t) => s + this.upkeepOf(t.id), 0); }
  isPlaced(id) { return !!this.placed[id]; }

  // 지금 이 두 노드 사이에 이을 수 있는 실
  between(a, b) { return THREADS.filter((t) => (t.from === a && t.to === b) || (t.from === b && t.to === a)); }

  canPlace(id) {
    const n = NODES[id];
    if (this.placed[id]) return { ok: false, why: '이미 지도에 있음' };
    if (!this.g.nodeUnlocked(id)) return { ok: false, why: n.unlockText || '아직 열리지 않음' };
    if (this.g.faith < n.cost) return { ok: false, why: `영력 ${n.cost} 필요` };
    return { ok: true };
  }

  place(id, x, y) {
    const ok = this.canPlace(id);
    if (!ok.ok) return ok;
    const n = NODES[id];
    this.g.faith -= n.cost;
    this.placed[id] = { x, y };
    this.g.stats.nodesPlaced++;
    this.g.logEvent('node', { id, cost: n.cost });
    if (n.build) this.g.people.orderPublic(n.build);
    this.g.addNews(`지도에 ${n.name} 노드를 올렸다.${n.build ? ` 영주관 금고로 ${n.name}(을) 짓기 시작한다.` : ''}`, 'map');
    return { ok: true };
  }

  // 들짐승·유랑자처럼 저절로 지도에 뜨는 노드
  autoPlace(id, x, y) {
    if (this.placed[id]) return;
    this.placed[id] = { x, y };
    this.g.ui?.map?.render();
  }

  move(id, x, y) { if (this.placed[id]) { this.placed[id].x = x; this.placed[id].y = y; } }

  canConnect(defId) {
    const d = THREAD[defId];
    if (this.has(defId)) return { ok: false, why: '이미 이어져 있음' };
    if (!this.placed[d.from] || !this.placed[d.to]) return { ok: false, why: '두 노드가 지도에 있어야 함' };
    if (NODES[d.from].untouchable || NODES[d.to].untouchable) return { ok: false, why: '만질 수 없는 노드' };
    if (this.g.faith < d.cost) return { ok: false, why: `영력 ${d.cost} 필요` };
    return { ok: true };
  }

  connect(defId) {
    const ok = this.canConnect(defId);
    if (!ok.ok) return ok;
    const d = THREAD[defId];
    this.g.faith -= d.cost;
    const dials = {};
    for (const x of d.dials || []) dials[x.k] = x.def;
    this.list.push({ id: defId, dials, since: this.g.t });
    const s = this.g.stats;
    s.connects++;
    s.threadsMax = Math.max(s.threadsMax, this.list.length);
    this.g.logEvent('connect', { id: defId, cost: d.cost });
    this.g.addNews(`실을 이었다: ${NODES[d.from].name} → ${NODES[d.to].name} · ${d.name}`, 'map');
    this.g.ui?.renderThreads?.(true);
    this.apply(defId);
    if (this.list.length === 1 && d.dials?.length) this.g.ui?.toast?.('다이얼은 마을 화면 오른쪽 아래 판에서도 − + 로 돌릴 수 있습니다.', 4000);
    return { ok: true };
  }

  cut(defId, why = '') {
    const i = this.list.findIndex((t) => t.id === defId);
    if (i < 0) return;
    this.list.splice(i, 1);
    this.apply(defId);
    if (!why) this.g.stats.cuts++;
    this.g.logEvent('cut', { id: defId, why });
    this.g.addNews(`실이 ${why ? '끊어졌다' : '끊겼다'}: ${THREAD[defId].name}${why ? ` (${why})` : ''}`, why ? 'bad' : 'map');
  }

  setDial(defId, k, v) {
    const t = this.get(defId);
    if (!t || t.dials[k] === v) return;
    const old = t.dials[k];
    t.dials[k] = v;
    this.g.stats.dialChanges++;
    this.g.logEvent('dial', { id: defId, k, v });
    this.apply(defId);
    this.g.ui?.onDial?.(defId, k, v, old);
  }

  // 실을 잇거나 끊거나 다이얼을 바꾸면 바로 마을에 반영한다(새벽까지 기다리지 않음)
  apply(defId) {
    const g = this.g;
    const P = g.people;
    if (!g.started || !P) return;
    if (defId === 'guard') P.assignGuards();
    if (defId === 'fence' && this.has('fence')) g.setFence(this.dial('fence', 'size'));
    if (defId === 'farmFirst' || defId === 'gatherFirst' || defId === 'bounty') {
      for (const o of P.wouldSwitch()) { P.chooseJob(o.c); g.ui?.flashCit?.(o.c, `→${o.c.job ? '' : ''}${({ wood: '🪓', stone: '⛏', farm: '🌾', hunt: '🏹', build: '🔨', trade: '⚖' })[o.c.job] || ''}`, 'info', 6); }
    }
    if (defId === 'pray') {
      const share = this.has('pray') && g.get('church') ? this.dial('pray', 'share') * 0.1 : 0;
      for (const c of P.list) if (c.job !== 'steward' && c.job !== 'trade' && c.job !== 'guard') c.praying = share > 0 && g.rng() < share;
    }
  }

  press(defId, k) {
    if (defId === 'tax' && k === 'levy' && this.has('tax')) this.g.people.levy();
  }

  // 새벽: 사람마다 영력 1, 실 유지비. 모자라면 가장 나중에 이은 실부터 끊어진다.
  onDawn() {
    const g = this.g;
    const gain = g.people.list.length + 2;
    g.faith += gain;
    this.income = gain + (this.prayToday || 0);
    this.prayToday = 0;
    let need = this.upkeep();
    while (need > g.faith && this.list.length) {
      const last = this.list[this.list.length - 1];
      g.stats.snapped++;
      this.cut(last.id, '영력이 모자라 유지비를 못 냄');
      need = this.upkeep();
    }
    g.faith -= need;
    this.levyRecent = Math.max(0, this.levyRecent - 1);
    // 저절로 뜨는 노드
    if (g.started) this.autoPlace('beasts', 860, 140);
    if (g.wild.vagrantsEver > 0) this.autoPlace('vagrants', 860, 540);
  }

  addPrayer(v) {
    this.g.faith += v;
    this.prayToday = (this.prayToday || 0) + v;
  }

  update() {
    const g = this.g;
    if (g.started && !this.placed.beasts) this.autoPlace('beasts', 860, 140);
    if (g.wild.vagrantsEver > 0 && !this.placed.vagrants) this.autoPlace('vagrants', 860, 540);
  }
}
