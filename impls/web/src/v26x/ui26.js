import { UI25 } from '../v25/ui25.js';
import { UI21 } from '../v21/ui21.js';
import { BUILD, RES } from '../v21/content21.js';
import { level, riseSession } from '../v21/rise22.js';
import { STAGES } from '../v25/content25.js';
import { MENU26, GUIDE26, Z26 } from './content26.js';
import { isMuted, toggleMute } from './sound26.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const costChips = (c = {}) => Object.entries(c).filter(([, v]) => v).map(([k, v]) => `<span class="cc">${RES[k].icon}${v}</span>`).join('');

// P26 화면: 처음 5분 안내(할 일 목록) · 영역 값 · 남길 병사 · 지역 사건 · 덫/훈련장 줄
export class UI26 extends UI25 {
  constructor(g) {
    super(g);
    this.root.classList.add('v26');
  }

  // ---------- 처음 5분 ----------
  guideState() {
    const S = riseSession();
    if (S) return (S.guide26 ||= { done: {}, off: false });
    return (this.guide0 ||= { done: {}, off: false });
  }

  guideDone() { return Object.keys(this.guideState().done); }

  guideCheck() {
    const g = this.g;
    const A = g.army;
    return {
      start: g.started,
      edit: (g.stats.terr?.edits || 0) > 0,
      barracks: !!g.get('barracks'),
      troops: (A?.stat.totalSets || 0) > 0,
      flag: (A?.stat.plants || 0) > 0,
      night: g.day >= 2,
      lair: (g.wild?.stat.lairsDown || 0) > 0,
    };
  }

  renderGuide() {
    const g = this.g;
    const G = this.guideState();
    let el = this.guideEl;
    const show = !g.botUsed && !G.off && g.started && g.stageI === 0 && !g.ended && !this.modal && GUIDE26.some((s) => !G.done[s.id]);
    if (!show) { if (el) el.style.display = 'none'; return; }
    if (!el) {
      el = this.guideEl = document.createElement('div');
      el.className = 'guide26';
      this.root.appendChild(el);
    }
    const ok = this.guideCheck();
    for (const s of GUIDE26) {
      if (G.done[s.id] || !ok[s.id]) continue;
      G.done[s.id] = Math.max(1, Math.round(g.t / (g.tempo || 1)));
      g.p26?.().guide.push({ id: s.id, t: G.done[s.id] });
      g.logEvent('guideStep', { id: s.id, t: G.done[s.id] });
    }
    const cur = GUIDE26.find((s) => !G.done[s.id]);
    // 방금 마지막 단계를 끝냈으면 띠를 닫는다
    if (!cur) { el.style.display = 'none'; if (!G.allNews) { G.allNews = true; g.addNews('🧭 처음 할 일을 모두 마쳤다.', 'good'); } return; }
    const key = `${GUIDE26.map((s) => (G.done[s.id] ? 1 : 0)).join('')}`;
    // 영역 편집·건물 놓기 안내(가운데 위)가 떠 있으면 비켜 준다
    el.style.display = g.editing || g.placing ? 'none' : '';
    // 짓기 줄(높이가 바뀜) 바로 위에 붙인다
    const bar = this.$('bar');
    if (bar?.offsetHeight) {
      const top = bar.getBoundingClientRect().top - this.root.getBoundingClientRect().top;
      const b = `${Math.round(this.root.clientHeight - top + 8)}px`;
      if (el.style.bottom !== b) el.style.bottom = b;
    }
    if (key === this.guideKey) return;
    this.guideKey = key;
    const n = GUIDE26.filter((s) => G.done[s.id]).length;
    // 짓기 줄 위 가운데 한 줄 띠: 지금 할 일 하나 + 진행 칸(오른쪽 선택 창·건설 큐와 겹치지 않게)
    el.innerHTML = `<span class="gt">🧭 처음 할 일 <small>${n + 1}/${GUIDE26.length}</small></span>
      <span class="gp">${GUIDE26.map((s) => `<i class="${G.done[s.id] ? 'done' : s === cur ? 'cur' : ''}" title="${s.text}">${G.done[s.id] ? '✔' : s.icon}</i>`).join('')}</span>
      <span class="gc"><b>${cur.icon} ${cur.text}</b><small>${cur.hint}</small></span>
      <button class="x" data-a="guideoff" title="안내 끄기">✕</button>`;
  }

  frame(dt) {
    super.frame(dt);
    this.renderGuide();
  }

  intro() {
    const g = this.g;
    if (g.botUsed) { this.$('guide').innerHTML = ''; return; }
    const first = !g.stageI && (!g.rise || g.rise.attempt === 1);
    if (!first) return super.intro();
    this.$('guide').innerHTML = '';
    const st = g.stage;
    const steps = STAGES.map((s, i) => `<span class="${i === 0 ? 'on' : ''}">${s.icon} ${s.name} · ${s.days}일</span>`).join('<i>→</i>');
    const card = (icon, title, lines) => `<div class="ic20"><div class="ii">${icon}</div><div><b>${title}</b>${lines.map((l) => `<div class="il">${l}</div>`).join('')}</div></div>`;
    const m = this.openModal(`
      <h2>${st.icon} 영주가 되어 마을을 지킨다</h2>
      <div class="stages25">${steps}</div>
      <div class="intro20 intro26">
        ${card('🎯', '목표', [`${st.days}일째 해 질 녘에 오는 <b>${st.boss.icon} ${st.boss.name}</b>(을) 쓰러뜨리면 다음 지역`, '영주관이 무너지면 ✨로 강화하고 같은 땅에서 다시'])}
        ${card('🧭', '오른쪽 안내를 따라가기', ['할 일이 하나씩 나온다', '처음 몇 분은 안내만 따라가면 된다'])}
        ${card('🖱', '조작 셋', ['<b>오른쪽 끌기</b> = 메뉴(🗺 영역 · 🚩 깃발 · 🔨 짓기)', '<b>땅 오른쪽 클릭</b> = 🚩 깃발 꽂기', 'Space 멈춤 · F 배속'])}
      </div>
      <div class="actions"><button class="btn primary" data-a="ok">시작</button></div>`);
    m.querySelector('[data-a="ok"]').addEventListener('click', () => this.closeModal());
  }

  // ---------- 영역 편집: 값 ----------
  editGuide() {
    super.editGuide();
    const g = this.g;
    if (!g.editing) return;
    const box = this.$('guide').querySelector('.edit25');
    if (!box) return;
    const n = g.newCells();
    const cost = Math.ceil(n * Z26.cellCost);
    const over = cost > g.stock.wood;
    const row = document.createElement('div');
    row.className = 'pk cost26';
    row.innerHTML = `새 칸 <b>${n}</b> · 값 <b class="${over ? 'bad' : ''}">🪵${cost}</b> / 창고 🪵${Math.floor(g.stock.wood)} <span class="muted">(새 칸 2개에 🪵1 · 지우기는 공짜 · 붓 [ ] 1~${Z26.brushMax})</span>`;
    box.insertBefore(row, box.querySelector('.pb21'));
  }

  // ---------- HUD ----------
  renderHud() {
    super.renderHud();
    const g = this.g;
    if (!g.started) return;
    const A = g.army;
    const W = g.wild;
    const ev = W.event?.();
    const H = this.$('hud');
    const army = H.querySelector('.army24');
    if (army && A.opened) army.insertAdjacentHTML('beforeend', `<span title="들판 깃발을 오른쪽으로 끌어 정한다">🏛 남김 ${Math.min(A.keep, A.total())}</span>`);
    H.querySelector('.hrow')?.insertAdjacentHTML('beforeend', `<span class="chip snd26" data-a="mute" title="소리 켜기/끄기 (N)">${isMuted() ? '🔇' : '🔊'}</span>`);
    if (ev) H.querySelector('.hrow')?.insertAdjacentHTML('beforeend', `<span class="chip bad" title="${esc(ev.text)}">${ev.icon} ${esc(ev.name)}</span>`);
    const tw = g.buildings.filter((b) => b.type === 'tower' && b.done && !b.ruined);
    if (tw.length) {
      const f = tw.filter((b) => b.fenced).length;
      H.querySelector('.hgrid')?.insertAdjacentHTML('beforeend', `<div class="ht" title="서 있는 울타리 곁(${Z26.towerNear}m) 망루는 ×${Z26.towerFenceK} 빨리 쏜다"><span>🗼</span><b>${f}<small>/${tw.length} 🚧</small></b></div>`);
    }
  }

  renderBar(force = false) {
    const g = this.g;
    const B = this.$('bar');
    if (!g.started) { B.innerHTML = ''; return; }
    const key = `${g.placing}|${g.queue.map((q) => q.type).join(',')}|${g.buildings.map((b) => b.type + b.ruined).join(',')}|${Math.floor(g.stock.wood / 5)}|${Math.floor(g.stock.stone / 5)}|${g.terr.count()}`;
    if (!force && key === this.barKey) return;
    this.barKey = key;
    const items = MENU26.map((t, i) => {
      const d = BUILD[t];
      const locked = d.lock && !level(d.lock);
      const n = g.buildings.filter((b) => b.type === t && b.done && !b.ruined).length;
      const inQ = g.queue.filter((q) => q.type === t).length;
      const lock = locked || (d.unique && (g.buildings.some((b) => b.type === t) || inQ));
      const cnt = t === 'tower' ? ` <small>${g.towerCount()}/${g.towerMax()}</small>` : t === 'trap' ? ` <small>${g.trapCount()}/${g.trapMax()}</small>` : n ? ` <small>×${n}</small>` : '';
      return `<button class="bb ${lock ? 'lock' : ''} ${g.placing === t ? 'on' : ''}" data-a="build" data-t="${t}" title="${esc(d.desc)}"><span class="hk">${i + 1}</span><span class="bi">${locked ? '🔒' : d.icon}</span><span class="bn">${d.name}${cnt}${inQ ? ` <small class="q">📋${inQ}</small>` : ''}</span><span class="bc">${locked ? '<span class="cc">강화로 열기</span>' : costChips(g.costOf(t))}</span></button>`;
    }).join('');
    B.innerHTML = `<div class="bt">🖱 땅 오른쪽 클릭 = 🚩 깃발 · 깃발 오른쪽 끌기 = 🏛 남길 병사 · 건물 오른쪽 클릭 = 🔧 수리 · 오른쪽 끌기 = 메뉴 · 🏠🚧는 마을이 알아서</div><div class="bbs"><button class="bb" data-a="edit" title="마을 영역 편집(E) · 새 칸 2개에 🪵1"><span class="hk">E</span><span class="bi">🗺</span><span class="bn">영역</span><span class="bc"><span class="cc">${g.terr.count()}/${g.terr.quota()}</span></span></button><span class="sep"></span>${items}</div>`;
  }

  flagPanel(f) {
    let html = super.flagPanel(f);
    const A = this.g.army;
    const k = Math.min(A.keep, A.total());
    const row = `<div class="keep26 mt"><span>🏛 마을에 남길 병사</span><button class="btn small" data-a="keepminus">−</button><b>${k}</b><button class="btn small" data-a="keepplus">+</button><span class="muted small">/ ${A.total()} · 깃발로 ${Math.max(0, A.total() - k)}</span></div>`;
    html = html.replace('<div class="mem24">', `${row}<div class="mem24">`);
    return html;
  }

  buildingPanel(b) {
    let html = super.buildingPanel(b);
    if (b.type === 'tower' && b.done && !b.ruined) html += `<div class="mt ${b.fenced ? 'good' : 'muted'}">${b.fenced ? `🚧 울타리 망루: 연사 ×${Z26.towerFenceK}` : `🚧 서 있는 울타리 ${Z26.towerNear}m 안이면 연사 ×${Z26.towerFenceK}`}</div>`;
    if (b.type === 'trap') html += `<div class="mt muted">${esc(BUILD.trap.desc)}</div>`;
    return html;
  }

  onClick(e) {
    super.onClick(e);
    const a = e.target.closest('[data-a]');
    if (!a || a.closest('.modal-back')) return;
    const g = this.g;
    const act = a.dataset.a;
    if (act === 'keepminus') { g.army.setKeep(g.army.keep - 1); this.refresh(); }
    if (act === 'keepplus') { g.army.setKeep(g.army.keep + 1); this.refresh(); }
    if (act === 'mute') { toggleMute(); this.refresh(); this.toast(isMuted() ? '🔇 소리 끔 (N)' : '🔊 소리 켬 (N)'); }
    if (act === 'guideoff') { this.guideState().off = true; g.logEvent('guideOff', {}); this.renderGuide(); }
  }

  extraRows(s) {
    const p = s.p26 || {};
    const a = s.army || {};
    const w = s.wild25 || {};
    return [
      ...super.extraRows(s),
      ['영역 값: 산 칸 · 쓴 🪵 · 나무 모자람', `${p.cellsBought || 0} · ${p.cellWood || 0} · ${p.woodShort || 0}`],
      ['남길 병사: 정한 횟수 · 가장 많이 · 지금', `${a.keepSets || 0} · ${a.keepMax || 0} · ${a.keep || 0}`],
      ['특수 적: 옴 · 잡음 · 덫(지음 · 처치)', `${w.special || 0} · ${w.specialKilled || 0} · ${p.traps || 0} · ${w.trapKills || 0}`],
      ['처음 할 일(초)', (p.guide || []).map((x) => `${x.id} ${x.t}`).join(' · ') || '-'],
    ];
  }

  summary() {
    const s = super.summary();
    const g = this.g;
    return { ...s, p26: g.stats.p26, guideDone: this.guideState().done, fenceHp: g.p.fenceHp };
  }
}

export { UI21 };
