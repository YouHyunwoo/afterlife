import { UI26 } from '../v26x/ui26.js';
import { riseSession, level } from '../v21/rise22.js';
import { BUILD, RES } from '../v21/content21.js';
import { MENU27, BIO27, Z27 } from './content27.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const costChips = (c = {}) => Object.entries(c).filter(([, v]) => v).map(([k, v]) => `<span class="cc">${RES[k].icon}${v}</span>`).join('');

// P27 화면: 저장한 날 칩 · 사거리 안내 · 결과 기록 줄
export class UI27 extends UI26 {
  constructor(g) {
    super(g);
    this.root.classList.add('v27');
  }

  renderHud() {
    super.renderHud();
    const g = this.g;
    if (!g.started) return;
    const sv = riseSession()?.p27?.save;
    const H = this.$('hud');
    const txt = sv && sv.stage === g.stageI ? `💾 ${sv.day}일째 아침 기억` : '💾 아직 없음';
    H.querySelector('.hrow')?.insertAdjacentHTML('beforeend', `<span class="chip save27" title="새벽마다 마을을 기억한다. 밤에 무너지면 베이스캠프를 거쳐 여기서 이어 한다">${txt}</span>`);
  }

  // 바이옴 칠하기 안내(영역 편집과 같은 자리)
  editGuide() {
    const g = this.g;
    const E = g.editing;
    if (E?.fence) return this.fenceGuide(E);
    if (!E?.biome) return super.editGuide();
    const G = this.$('guide');
    G.classList.add('on21');
    const T = BIO27.types;
    const S = riseSession();
    G.innerHTML = `<div class="gbox edit25 bio27"><b>🌱 바이옴 칠하기 <span class="muted small">(멈춤)</span></b>
      <div class="pb21">${[1, 2].map((k) => `<button class="btn small ${E.biome === k ? 'primary' : ''}" data-a="biokind" data-k="${k}">${T[k].icon} ${T[k].name} → ${T[k].res}</button>`).join('')}<span class="muted small">Tab 바꾸기</span></div>
      <div class="pk">🖱 왼쪽 끌기 = 한 단계 덧칠(최대 ${BIO27.max}단계) · 칸 ${Math.round(1 / BIO27.costPer)}개 한 단계에 ✨1 · 지금 <b>✨${Math.floor(S?.eteron || 0)}</b> · 이번에 칸-단계 ${E.cells}</div>
      <div class="pk muted">단계가 높을수록 자원이 자주 · 많이 나오고 땅빛이 진하다 · 자원이 나올 때마다 줄어 결국 사라진다</div>
      <div class="pb21"><button class="btn small" data-a="bminus">[ 붓 −</button><span class="chip">붓 ${E.brush}</span><button class="btn small" data-a="bplus">붓 + ]</button><button class="btn small primary" data-a="edone">✔ 끝내기 (B · Enter)</button></div></div>`;
  }

  // 울타리 그리기 안내
  fenceGuide(E) {
    const g = this.g;
    const G = this.$('guide');
    G.classList.add('on21');
    const plan = E.plan || [];
    const ok = plan.filter((s) => !s.why).length;
    const todo = g.fence.segs.filter((q) => !q.built).length;
    G.innerHTML = `<div class="gbox edit25 fence27"><b>🚧 울타리 그리기 <span class="muted small">(멈춤)</span></b>
      <div class="pk">🖱 왼쪽 끌기 = 울타리 긋기(손을 떼면 놓임) · 오른쪽 끌기 = 지우기 · 끝을 옛 울타리 끝에 가져가면 붙는다</div>
      <div class="pk">칸마다 🪵1(목수가 세울 때) · 지금 🪵${Math.floor(g.stock.wood)} · ${plan.length ? `긋는 중 <b>${ok}칸</b>${plan.length > ok ? ` <span class="bad">(놓지 못함 ${plan.length - ok})</span>` : ''}` : `이번에 놓은 칸 ${E.made} · 지운 칸 ${E.gone}`} · 세울 칸 ${todo}</div>
      <div class="pk muted">적은 목표까지 곧장 가다 선 울타리를 만나면 부순다 · 끊긴 곳으로는 그냥 들어온다 · 영역(밝은 칸)에서 ${Z27.fenceReach}칸(${Z27.fenceReach * 2}m) 안까지 그을 수 있다</div>
      <div class="pb21"><button class="btn small primary" data-a="edone">✔ 끝내기 (G · Enter)</button></div></div>`;
  }

  // 짓기 줄: 집이 1번 · 🌱 바이옴 버튼 · 망루 수 제한 없음
  renderBar(force = false) {
    const g = this.g;
    const B = this.$('bar');
    if (!g.started) { B.innerHTML = ''; return; }
    const S = riseSession();
    const key = `${g.placing}|${g.queue.map((q) => q.type).join(',')}|${g.buildings.map((b) => b.type + b.ruined).join(',')}|${Math.floor(g.stock.wood / 5)}|${Math.floor(g.stock.stone / 5)}|${g.terr.count()}|${Math.floor(S?.eteron || 0)}|${g.landBuys || 0}|${g.fence.segs.length}|${g.fence.segs.filter((q) => q.built && q.hp > 0).length}`;
    if (!force && key === this.barKey) return;
    this.barKey = key;
    const land = g.landCost();
    const items = MENU27.map((t, i) => {
      const d = BUILD[t];
      const locked = d.lock && !level(d.lock);
      const n = g.buildings.filter((b) => b.type === t && b.done && !b.ruined).length;
      const inQ = g.queue.filter((q) => q.type === t && !q.repair).length;
      const lock = locked || (d.unique && (g.buildings.some((b) => b.type === t) || inQ));
      const cnt = t === 'trap' ? ` <small>${g.trapCount()}/${g.trapMax()}</small>` : n ? ` <small>×${n}</small>` : '';
      return `<button class="bb ${lock ? 'lock' : ''} ${g.placing === t ? 'on' : ''}" data-a="build" data-t="${t}" title="${esc(d.desc)}"><span class="hk">${i + 1}</span><span class="bi">${locked ? '🔒' : d.icon}</span><span class="bn">${d.name}${cnt}${inQ ? ` <small class="q">📋${inQ}</small>` : ''}</span><span class="bc">${locked ? '<span class="cc">강화로 열기</span>' : costChips(g.costOf(t))}</span></button>`;
    }).join('');
    B.innerHTML = `<div class="bt">🖱 땅 오른쪽 클릭 = 🚩 깃발 · 깃발 오른쪽 끌기 = 🏛 남길 병사 · G 🚧 울타리는 끌어서 긋는다 · 다친 건물·울타리는 쉴 때 저절로 고친다</div><div class="bbs"><button class="bb" data-a="edit" title="마을 영역 편집(E) · 새 칸 2개에 🪵1 · 넓이는 강화 🗺로"><span class="hk">E</span><span class="bi">🗺</span><span class="bn">영역</span><span class="bc"><span class="cc">${g.terr.count()}/${g.terr.quota()}</span></span></button><button class="bb ${g.stock.wood < land.wood || g.stock.stone < land.stone ? 'lock' : ''}" data-a="buyland27" title="나무·돌로 칠할 수 있는 영역을 ${Z27.landStep}칸 늘린다(살수록 비싸짐)"><span class="bi">🗺+</span><span class="bn">영역 +${Z27.landStep}</span><span class="bc">${costChips(land)}</span></button><button class="bb" data-a="biome27" title="바이옴 칠하기(B) · 에테론으로 숲·바위밭을 칠하면 나무·돌이 자란다"><span class="hk">B</span><span class="bi">🌱</span><span class="bn">바이옴</span><span class="bc"><span class="cc">✨${Math.floor(S?.eteron || 0)}</span></span></button><button class="bb" data-a="fence27" title="울타리 그리기(G) · 땅 위에 끌어서 긋는다 · 칸마다 🪵1"><span class="hk">G</span><span class="bi">🚧</span><span class="bn">울타리</span><span class="bc"><span class="cc">${g.fence.segs.filter((q) => q.built && q.hp > 0).length}/${g.fence.segs.length}</span></span></button><span class="sep"></span>${items}</div>`;
  }

  onClick(e) {
    super.onClick(e);
    const a = e.target.closest('[data-a]');
    if (!a || a.closest('.modal-back')) return;
    const g = this.g;
    if (a.dataset.a === 'biome27') { if (g.editing?.biome) g.exitEdit(true); else g.enterBiome(); }
    if (a.dataset.a === 'biokind') g.setBioKind(+a.dataset.k);
    if (a.dataset.a === 'buyland27') g.buyLand();
    if (a.dataset.a === 'fence27') { if (g.editing?.fence) g.exitEdit(true); else g.enterFence(); }
  }

  buildingPanel(b) {
    let html = super.buildingPanel(b);
    const g = this.g;
    if (b.done && !b.ruined && (b.type === 'manor' || b.type === 'tower')) {
      const r = b.type === 'manor' ? g.p.manorRange ?? 12 : 16;
      html += `<div class="mt muted">🎯 사거리 ${Math.round(r)}m · 땅 위 금빛 원 안의 적을 쏜다</div>`;
    }
    return html;
  }

  extraRows(s) {
    const p = s.p27 || {};
    return [
      ...super.extraRows(s),
      ['하루 체크포인트: 저장 · 이어 함 · 1일째부터 새로', `${p.saves || 0} · ${p.resumes || 0} · ${p.freshStarts || 0}`],
      ['바이옴: 칠한 칸-단계 · 쓴 ✨ · 자란 자원 · 사라진 칸 · 자동 수리', `${p.bio?.painted || 0} · ${p.bio?.eter || 0} · ${p.bio?.spawned || 0} · ${p.bio?.gone || 0} · ${p.autoRepair || 0}`],
      ['🗺 나무·돌로 늘린 영역(번)', `${p.landBuys || 0}`],
      ['🚧 그은 울타리 칸 · 지운 칸', `${p.fenceDrawn || 0} · ${p.fenceErased || 0}`],
      ['무너진 날(어느 날부터 시작했나)', (p.falls || []).map((f) => `${f.day}(${f.from}~)`).join(' · ') || '-'],
    ];
  }

  summary() {
    const s = super.summary();
    const g = this.g;
    const P = riseSession()?.p27 || {};
    return { ...s, p27: { ...(g.stats.p27 || {}), resumes: P.resumes || 0, freshStarts: P.freshStarts || 0, falls: P.falls || [], maxDay: P.maxDay || {}, savedDay: P.save?.day || 0, bio: g._bio?.stat || {} } };
  }
}
