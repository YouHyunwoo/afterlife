import * as THREE from 'three';
import { saveRun } from '../storage.js';
import { postRun, runId } from '../recorder.js';
import { RES, JOBS, BUILD, MENU, RECRUIT, ADV_MAX, ADV, LIGHT, DAY, DUSK, josa } from './content21.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const costChips = (c = {}) => Object.entries(c).map(([k, v]) => `<span class="cc">${RES[k].icon}${v}</span>`).join('');

// P21 마을 화면: 아래 아이콘을 누르면 큐에 들어간다. 큐 카드에 무엇이 모자란지, 누가 캐러 갔는지 보인다.
export class UI21 {
  constructor(g) {
    this.g = g;
    const root = (this.root = document.createElement('div'));
    root.className = 'v20 v21';
    root.innerHTML = `
      <div class="hud20" data-k="hud"></div>
      <div class="tr20">
        <div class="btns">
          <button class="btn" data-a="pause">일시 정지</button>
          <button class="btn" data-a="speed">배속</button>
          <button class="btn" data-a="pixel">픽셀</button>
          <button class="btn" data-a="vdots">점</button>
          <button class="btn" hidden data-a="vedge">외곽선</button>
          <button class="btn" hidden data-a="vpal">팔레트</button>
          <button class="btn" hidden data-a="vres">해상도</button>
          <button class="btn" hidden data-a="vhi">선 계산</button>
          <button class="btn" data-a="quit">끝내고 설문</button>
        </div>
      </div>
      <div class="sel20" data-k="sel"></div>
      <div class="news20 news21"><div class="ntitle">소식</div><div data-k="news"></div></div>
      <div class="q21" data-k="queue"></div>
      <div class="bar21" data-k="bar"></div>
      <div class="bubbles20" data-k="bubbles"></div>
      <div class="alerts20" data-k="alerts"></div>
      <div class="toast20" data-k="toast"></div>
      <div class="pause22" data-k="pause" hidden><b>⏸ 일시 정지</b><span>Space 또는 오른쪽 위 버튼으로 계속 · 카메라는 움직일 수 있음</span></div>
      <div class="guide20" data-k="guide"></div>`;
    g.root.appendChild(root);
    this.$ = (k) => root.querySelector(`[data-k="${k}"]`);
    root.addEventListener('click', (e) => this.onClick(e));
    this.bubbles = new Map();
    this.flashes = new Map();
    this.ft = 0;
    this.v = new THREE.Vector3();
    this.qKey = '';
    this.barKey = '';
  }

  onClick(e) {
    const a = e.target.closest('[data-a]');
    if (!a || a.closest('.modal-back')) return;
    const g = this.g;
    const act = a.dataset.a;
    if (act === 'speed') g.cycleSpeed();
    if (act === 'pause') g.togglePause();
    if (act === 'pixel') g.togglePixel();
    if (act === 'vdots') g.cycleView('dots');
    if (act === 'vedge') g.cycleView('edge');
    if (act === 'vpal') g.cycleView('pal');
    if (act === 'vres') g.cycleView('res');
    if (act === 'vhi') g.cycleView('hi');
    if (act === 'quit' && g.started) { if (confirm('여기서 끝내고 설문으로 갈까요?')) g.finish('quit'); }
    if (act === 'x') g.select(null);
    if (act === 'build' && g.started && !g.ended) g.beginPlace(a.dataset.t);
    if (act === 'pauto' && g.placing) { g.enqueue(g.placing); g.endPlace(); }
    if (act === 'pcancel') g.endPlace();
    if (act === 'cancel') g.cancel(Number(a.dataset.id));
    if (act === 'qup') g.queueUp(Number(a.dataset.id));
    if (act === 'rebuild') { const b = g.selected?.ref; if (b && g.queueRebuild(b, false)) g.ui.toast(`🔨 ${BUILD[b.type].name} 다시 세우기를 큐에 넣음`); }
    if (act === 'recruit') g.recruit();
    if (act === 'qfocus') { const q = g.queue.find((o) => o.id === Number(a.dataset.id)); const p = q?.b?.pos || (q?.type === 'fence' && g.fence.segs.find((s) => !s.built)?.pos); if (p) g.focus(p); if (q?.b) g.select({ kind: 'building', ref: q.b }); }
    if (act === 'afocus') { const v = g.advs.list.find((o) => o.id === Number(a.dataset.id)); if (v) { g.focus(v.pos); g.select({ kind: 'adv', ref: v }); } }
  }

  toast(text, ms = 2200) {
    const t = this.$('toast');
    t.textContent = josa(text);
    t.classList.add('on');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => t.classList.remove('on'), ms);
  }

  alert(text) {
    if (this.g.botUsed) return;
    const box = this.$('alerts');
    const el = document.createElement('div');
    el.className = 'al';
    el.textContent = josa(text);
    box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => el.remove(), 8000);
  }

  flashCit(c, text, cls = 'gold', sec = 6) {
    if (this.g.botUsed) return;
    this.flashes.set(c, { text, cls, until: performance.now() + sec * 1000 });
  }

  flashAdv(v, text, cls, sec) { this.flashCit(v, text, cls, sec); }

  chooseGuide() {
    this.$('guide').innerHTML = `<div class="gbox"><b>🏛 시작할 곳을 고르세요</b><div class="muted">노란 원 안의 평평한 땅 👆 · 🌲숲과 ⛰바위가 가까우면 좋아요 · 🖱휠 확대 · WASD 이동</div></div>`;
  }

  // 놓기 안내(P21b): 화면 위 가운데
  placeGuide(type) {
    const G = this.$('guide');
    if (!type) { G.innerHTML = ''; G.classList.remove('on21'); return; }
    const d = BUILD[type];
    const what = type === 'fence' ? '🖱 영주관에서 얼마나 떨어져 두를지 클릭 (원이 울타리 자리)' : type === 'tower' ? '🖱 놓을 곳 클릭 · 옅은 원 = 쏘는 거리' : '🖱 놓을 곳 클릭';
    G.classList.add('on21');
    G.innerHTML = `<div class="gbox pg21"><b>${d.icon} ${d.name} 놓기</b><div class="pk">${what}</div><div class="pk muted">⇧ Shift+클릭 = 계속 놓기 · 🔵 놓을 수 있음 · 🔴 안 됨</div><div class="pb21"><button class="btn small" data-a="pauto">🎲 마을이 고름 (오른쪽 클릭 · Enter)</button><button class="btn small" data-a="pcancel">✕ 그만 (Esc)</button></div></div>`;
  }

  intro() {
    this.$('guide').innerHTML = '';
    if (this.g.botUsed) return;
    if (this.g.rise && this.g.rise.attempt > 1) return;
    const card = (icon, title, lines) => `<div class="ic20"><div class="ii">${icon}</div><div><b>${title}</b>${lines.map((l) => `<div class="il">${l}</div>`).join('')}</div></div>`;
    const m = this.openModal(`
      <h2>🏛 ${this.g.rise ? '무너지고 강해지기 · P22' : this.g.p.placeMode ? '자리를 정하면 짓는 마을 · P21b' : '신호를 주면 짓는 마을 · P21'}</h2>
      ${this.g.rise ? `<div class="intro20 rise22i">
        ${card('☀', '낮에도 온다', ['🐺 ' + (this.g.p.dayRaidEvery ?? 30) + '초마다 작은 무리', '갈수록 많아짐', '굴 위 🐺×N = 밤에 올 무리'])}
        ${card('🏛', '영주관은 약하다', ['처음엔 몇 마리 잡고 무너짐', '무너지면 끝이 아니라 🏕 베이스캠프로'])}
        ${card('✨', '에테론', ['🐺 1 · 엘리트 5 · 버틴 10초 1 · 하루 15', '무너져도 남는다'])}
        ${card('🛏', '시민 1명으로 시작', ['영주관 방 1칸 = 시민 1명', '🏠 집을 지으면 시민이 옴', '강화 "영주관 방"으로 방 +1'])}
        ${card('↺', '강화하고 다시', ['🏕 강화 트리에서 사고', '같은 땅·같은 자리에서 처음부터', '조금씩 더 오래 버틴다'])}
        ${card('🏁', (this.g.p.daysToWin || 3) + '일 버티면 스테이지 클리어', ['(던전은 P23에서)'])}
      </div>` : ''}
      <div class="intro20">
        ${this.g.p.placeMode ? card('🖱', '그대는 자리를 정한다', ['아이콘 → 🖱 땅에 놓기 → 📋 <b>큐</b>', '🔨 시민이 <b>큐 순서대로</b> 지음', '🎲 오른쪽 클릭 = 마을이 자리 고름', '🚧 울타리는 클릭한 거리로 두름']) : card('👆', '그대는 신호만 준다', ['아래 아이콘을 누르면 📋 <b>큐</b>에 들어감', '🔨 시민이 <b>순서대로</b> 지음', '✕ 로 취소하면 재료를 돌려받음'])}
        ${card('🪓', '모자라면 알아서 캔다', ['큐에 🪵🪨가 모자라면', '시민이 🪓나무꾼 · ⛏석공으로 나뉨', '큐 카드에 <b>모자람</b>이 보임'])}
        ${card('🏠', '집 → 시민', ['🏠 집 하나 = 🛏 2', '빈 잠자리가 있으면 새 시민이 옴', '시민이 많을수록 빨리 캐고 지음'])}
        ${card('🚧', '울타리 · 🗼 망루', ['🚧 마을 영역 둘레 (한 칸 🪵1)', '🐺 늑대는 부숴야 들어옴', '🗼 굴 쪽 울타리 곁에서 쏨'])}
        ${card('🏰', '길드 → 모험가', ['다 지으면 ⚔🏹 모험가 2명', '🪵' + RECRUIT.wood + ' 🪨' + RECRUIT.stone + ' 로 더 모집 (R) · 최대 ' + ADV_MAX + '명', '모험가가 늑대와 싸움'])}
        ${card('🌙', '밤 (하루 마지막 1분)', ['🐺 낮 동안 굴에 쌓인 늑대가 몰려옴', '2일째 밤부터 🐺‼ 엘리트', '시민은 집에 숨음'])}
        ${this.g.rise ? card('⌨', '조작', ['1~4 짓기 · R 모집 · F 배속 · Space 멈춤']) : card('🏁', '5일 버티면 통과', ['🏛 영주관이 무너지면 끝', '⌨ 1~4 짓기 · R 모집 · F 배속 · Space 멈춤'])}
        ${card('🟡', '마을 영역', ['🏛 영주관 · 🏠 집마다 둥근 영역', '그 합이 마을 영역 (땅 위 금선)', '🚧 울타리는 그 둘레를 따라 섬'])}
      </div>
      <div class="actions"><button class="btn primary" data-a="ok">시작</button></div>`);
    m.querySelector('[data-a="ok"]').addEventListener('click', () => this.closeModal());
  }

  openModal(html) {
    this.closeModal();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal wide">${html}</div>`;
    this.root.appendChild(back);
    this.modal = back;
    this.g.paused = true;
    this.$('pause').hidden = true;
    return back;
  }

  closeModal() {
    if (!this.modal) return;
    this.modal.remove();
    this.modal = null;
    if (!this.g.ended) this.g.paused = !!this.g.userPause;
    this.$('pause').hidden = !this.g.userPause;
  }

  refresh() {
    this.renderHud();
    this.renderBar(true);
    this.renderQueue(true);
    this.root.querySelector('[data-a="pixel"]').textContent = this.g.world.pixelOn ? '원래 3D (P)' : '픽셀아트 (P)';
    this.root.querySelector('[data-a="speed"]').textContent = `배속 ×${this.g.speed} (F)`;
    const pb = this.root.querySelector('[data-a="pause"]');
    pb.textContent = this.g.userPause ? '▶ 계속 (Space)' : '⏸ 일시 정지 (Space)';
    pb.classList.toggle('primary', !!this.g.userPause);
    this.$('pause').hidden = !(this.g.userPause && !this.modal);
    const V = this.g.view;
    if (V) {
      this.root.querySelector('[data-a="vdots"]').textContent = `🔵 멀리서 점 ${V.dots ? '켬' : '끔'}`;
      this.root.querySelector('[data-a="vedge"]').textContent = `✏ ${{ all: '외곽선+빛', outline: '외곽선만', none: '선 없음' }[V.edge]}`;
      this.root.querySelector('[data-a="vpal"]').textContent = `🎨 ${V.pal ? `${V.pal}단계` : '단계 없음'}`;
      this.root.querySelector('[data-a="vres"]').textContent = `🔍 픽셀 ${this.g.pixelPx}배`;
      this.root.querySelector('[data-a="vhi"]').textContent = V.hi ? '📐 선: 원래 해상도' : '📐 선: 낮은 해상도';
    }
  }

  renderHud() {
    const g = this.g;
    if (!g.started) { this.$('hud').innerHTML = ''; return; }
    const s = g.people.summary();
    const tod = g.tod;
    const dark = tod >= LIGHT;
    const left = dark ? DAY - tod : LIGHT - tod;
    const P = g.people;
    const t = (icon, v, tip, cls = '') => `<div class="ht ${cls}" title="${tip}"><span>${icon}</span><b>${v}</b></div>`;
    const need = P.need;
    const lack = ['wood', 'stone'].filter((k) => need[k] > 0).map((k) => `${RES[k].icon}${Math.ceil(need[k])}`).join(' ');
    const raid = g.wild.wolves.filter((w) => w.state === 'raid').length;
    this.$('hud').innerHTML = `
      <div class="hrow"><b>📅 ${g.day}일</b><span class="chip ${dark ? 'bad' : ''}" title="${dark ? '새벽까지' : '어둠까지'}">${dark ? '🌙' : '☀'} ${Math.ceil(left)}초</span><span class="chip" title="통과까지">🏁 ${Math.max(0, (g.p.daysToWin || 5) - g.day + 1)}일</span>${g.paused && !this.modal ? '<span class="chip bad">⏸</span>' : ''}</div>
      <div class="hgrid">
        ${t('🪵', Math.floor(g.stock.wood), '영주관 창고의 나무', 'wood')}
        ${t('🪨', Math.floor(g.stock.stone), '영주관 창고의 돌', 'stone')}
        ${t('👥', `${s.pop}<small>/${s.beds}🛏</small>`, '시민 / 잠자리(빈 잠자리가 있으면 새 시민이 온다)')}
        ${t('🏛', Math.ceil(g.manor.hp), `영주관 체력 /${g.manor.maxHp}`, g.manor.hp < g.manor.maxHp * 0.5 ? 'bad' : '')}
        ${t('⚔', `${g.advs.list.length}${g.advs.coming ? `<small>+${g.advs.coming}</small>` : ''}`, '모험가(+오는 중)')}
        ${t('🐺', g.wild.wolves.length, `늑대(굴 ${g.wild.dens.length}곳) · 쳐들어오는 중 ${raid}`, raid ? 'bad' : '')}
        ${t('🚧', g.fence.segs.length ? `${g.fence.segs.filter((q) => q.built && q.hp > 0).length}/${g.fence.segs.length}` : '-', '울타리 칸(서 있는/전체)')}
        ${t('🗼', g.count('tower'), '망루')}
      </div>
      <div class="jobs21" title="일 나누기: 큐에 모자란 재료를 보고 3초마다 다시 나눈다">${['wood', 'stone', 'build'].map((k) => `<span class="jb"><i>${JOBS[k].icon}</i>${JOBS[k].name} <b>${s.jobs[k]}</b></span>`).join('')}</div>
      ${g.fenceStale() ? `<div class="hst">🏠 마을 영역이 바뀜(${g.fenceStale()}곳) → 🚧 다시 누르면 새 둘레로</div>` : ''}
      ${g.rise ? g.rise.hudHtml() : ''}
      <div class="hst ${lack ? '' : 'muted'}">${lack ? `⚠ 큐에 모자람 ${lack} → 캐러 감` : '✔ 모자란 재료 없음 · 남는 손은 쌓아 둠'}</div>`;
  }

  // 아래 아이콘 바: 누르면 큐에
  renderBar(force = false) {
    const g = this.g;
    const B = this.$('bar');
    if (!g.started) { B.innerHTML = ''; return; }
    const guild = g.get('guild');
    const key = `${g.placing}|${g.queue.map((q) => q.type).join(',')}|${g.buildings.map((b) => b.type + b.ruined).join(',')}|${!!guild}|${g.advs.list.length + g.advs.coming}|${Math.floor(g.stock.wood / 5)}|${Math.floor(g.stock.stone / 5)}`;
    if (!force && key === this.barKey) return;
    this.barKey = key;
    const items = MENU.map((t, i) => {
      const d = BUILD[t];
      const n = g.buildings.filter((b) => b.type === t && b.done && !b.ruined).length;
      const inQ = g.queue.filter((q) => q.type === t).length;
      const lock = (d.unique && (g.buildings.some((b) => b.type === t) || inQ)) || (t === 'fence' && inQ);
      const cost = t === 'fence' ? `<span class="cc">🪵1/칸</span>` : costChips(g.costOf(t));
      return `<button class="bb ${lock ? 'lock' : ''} ${g.placing === t ? 'on' : ''}" data-a="build" data-t="${t}" title="${esc(d.desc)}"><span class="hk">${i + 1}</span><span class="bi">${d.icon}</span><span class="bn">${d.name}${n ? ` <small>×${n}</small>` : ''}${inQ ? ` <small class="q">📋${inQ}</small>` : ''}</span><span class="bc">${cost}</span></button>`;
    }).join('');
    const full = g.advs.list.length + g.advs.coming >= ADV_MAX;
    const can = guild && !full && g.stock.wood >= RECRUIT.wood && g.stock.stone >= RECRUIT.stone;
    const rec = `<button class="bb rec ${can ? '' : 'lock'}" data-a="recruit" title="${guild ? `모험가 한 명 모집(${g.advs.list.length + g.advs.coming}/${ADV_MAX})` : '🏰 길드를 지으면 열린다'}"><span class="hk">R</span><span class="bi">${guild ? '📜' : '🔒'}</span><span class="bn">모집</span><span class="bc">${costChips(RECRUIT)}</span></button>`;
    B.innerHTML = `<div class="bt">${g.p.placeMode ? '👆 누르고 🖱 땅에 놓기 · 같은 아이콘 한 번 더 = 마을이 고름' : '👆 눌러서 짓기 신호'}</div><div class="bbs">${items}<span class="sep"></span>${rec}</div>`;
  }

  // 큐: 순서·진행·모자란 것
  renderQueue(force = false) {
    const g = this.g;
    const Q = this.$('queue');
    if (!g.started) { Q.innerHTML = ''; return; }
    const card = (q, i) => {
      const d = BUILD[q.type];
      const need = g.queueNeed(q);
      let prog = 0;
      let state = '';
      if (q.rebuild) {
        const b = q.b;
        const half = b.maxHp * 0.5;
        const mat = b.rb.wood / Math.max(1, b.rb.needWood);
        prog = mat < 1 ? mat * 0.5 : 0.5 + Math.min(1, b.hp / half) * 0.5;
        const builders = g.people.list.filter((c) => c.site === b).length;
        state = mat < 1 ? '📦 나무 모으는 중' : builders ? `🔨 다시 세우는 중 ${Math.round(Math.min(1, b.hp / half) * 100)}% · 목수 ${builders}` : '🔨 목수 기다림';
      } else if (q.repair) {
        const b = q.b;
        const R = b.rp || { wood: 0, needWood: 1 };
        const mat = R.wood / Math.max(1, R.needWood);
        const hpK = b.hp / b.maxHp;
        prog = mat < 1 ? mat * 0.5 : 0.5 + hpK * 0.5;
        const builders = g.people.list.filter((c) => c.site === b).length;
        state = mat < 1 ? '📦 나무 모으는 중' : builders ? `🔧 고치는 중 ${Math.round(hpK * 100)}% · 목수 ${builders}` : '🔧 목수 기다림';
      } else if (q.type === 'fence') {
        const S = g.fence.segs;
        const done = S.filter((s) => s.built).length;
        prog = S.length ? done / S.length : 0;
        const T = g.fence.tear || [];
        state = !q.fenceSet ? '⏳ 차례 기다림' : T.length ? `🪓 옛 칸 철거 ${T.length}칸 남음 → 짓기 ${S.length - done}칸` : `🔨 ${done}/${S.length}칸`;
      } else if (q.b) {
        const s = q.b.site;
        const mat = (s.wood + s.stone) / Math.max(1, s.needWood + s.needStone);
        prog = s ? (mat < 1 ? mat * 0.5 : 0.5 + (q.b.progress || 0) * 0.5) : 1;
        const builders = g.people.list.filter((c) => c.site === q.b).length;
        state = mat < 1 ? `📦 재료 모으는 중${q.b.planned ? ' · 👻 자리만' : ''}` : builders ? `🔨 짓는 중 ${Math.round((q.b.progress || 0) * 100)}% · 목수 ${builders}` : '🔨 목수 기다림';
      } else state = '⏳ 차례 기다림';
      if (g.tod >= DUSK && (q.b || q.fenceSet)) state = '🌙 밤: 시민이 숨음 · 새벽에 이어서';
      const lackW = Math.max(0, need.wood);
      const lackS = Math.max(0, need.stone);
      const miss = (q.type === 'fence' ? lackW > g.stock.wood : (q.b ? lackW + lackS > 0 && (!q.rebuild || lackW > g.stock.wood) : false))
        ? `<div class="miss">모자람 ${lackW ? `${RES.wood.icon}${Math.ceil(lackW)}` : ''} ${lackS ? `${RES.stone.icon}${Math.ceil(lackS)}` : ''}</div>` : '';
      return `<div class="qc ${i < 2 ? 'act' : ''}"><span class="qn">${i + 1}</span><span class="qi" data-a="qfocus" data-id="${q.id}">${d.icon}</span><div class="qb"><div class="qt">${q.rebuild ? `🔨 ${d.name} 다시 세우기` : q.repair ? `🔧 ${d.name} 수리` : d.name} <span class="muted small">${state}</span></div><div class="pb"><i style="width:${Math.round(prog * 100)}%"></i></div>${miss}</div>${i > 0 ? `<button class="qx" data-a="qup" data-id="${q.id}" title="한 칸 앞으로">▲</button>` : ''}<button class="qx" data-a="cancel" data-id="${q.id}" title="${q.rebuild ? '취소(잔해는 남음, 넣은 나무는 돌려받음)' : '취소(넣은 재료는 돌려받음)'}">✕</button></div>`;
    };
    const key = g.queue.map((q, i) => card(q, i)).join('');
    const advs = g.advs.list.length || g.advs.coming
      ? `<div class="adv21"><div class="qh">⚔ 모험가 ${g.advs.list.length}/${ADV_MAX}${g.advs.coming ? ` · 오는 중 ${g.advs.coming}` : ''}</div>${g.advs.list.map((v) => `<span class="ac ${v.state === 'rest' ? 'rest' : ''}" data-a="afocus" data-id="${v.id}" title="${esc(v.name)} ${ADV[v.cls].name} · 🐺${v.kills}">${v.icon}<i style="width:${Math.round((v.hp / v.maxHp) * 100)}%"></i></span>`).join('')}</div>` : '';
    const html = `<div class="qh">📋 ${this.queueName || '짓기 큐'} ${g.queue.length ? `(${g.queue.length})` : ''}<span class="muted small"> 앞의 둘을 함께 짓는다</span></div>${key || '<div class="muted small emp">비어 있음 · 아래 아이콘을 눌러 신호를 주세요</div>'}${advs}`;
    if (!force && html === this.qKey) return;
    this.qKey = html;
    Q.innerHTML = html;
  }

  renderNews() {
    const N = this.g.news.slice(0, 7);
    this.$('news').innerHTML = N.map((n) => `<div class="n ${n.kind}"><span class="d">${n.day}일</span> ${esc(n.text)}</div>`).join('');
  }

  renderSelection() {
    const g = this.g;
    const S = this.$('sel');
    const s = g.selected;
    if (!s) { S.style.display = 'none'; return; }
    S.style.display = 'block';
    let html = '';
    if (s.kind === 'cit') html = this.citPanel(s.ref);
    else if (s.kind === 'adv') html = this.advPanel(s.ref);
    else if (s.kind === 'building') html = this.buildingPanel(s.ref);
    else if (s.kind === 'wolf') html = `<h3>${s.ref.elite ? '🐺‼ 엘리트 늑대' : '🐺 늑대'}</h3><div>${this.bar(s.ref.hp, s.ref.maxHp, '#e0605a')} ${Math.ceil(s.ref.hp)}/${s.ref.maxHp}</div><div class="muted">${s.ref.state === 'raid' ? '마을로 쳐들어오는 중' : s.ref.state === 'return' ? '굴로 돌아가는 중' : '굴 둘레를 돈다'}</div>`;
    else if (s.kind === 'den') { const n = g.wild.wolves.filter((w) => w.den === s.ref).length; html = `<h3>🕳 늑대 굴 ${s.ref.id}</h3><div>🐺 ${n}/${g.wild.cap()}</div><div class="muted">☀ 낮 동안 조금씩 늘어나 쌓이고 🌙 밤이 되면 마을로 온다. 한도는 날마다 커진다.</div>`; }
    else if (s.kind === 'fence') html = `<h3>🚧 울타리 한 칸</h3><div>${this.bar(s.ref.hp, s.ref.maxHp, '#c89a5a')} ${Math.ceil(s.ref.hp)}/${s.ref.maxHp}</div><div class="muted">${s.ref.hp <= 0 ? '부서짐 → 목수가 고친다' : '늑대는 이 칸을 부숴야 들어온다'}</div>`;
    S.innerHTML = `<button class="x" data-a="x">✕</button>${html}`;
  }

  bar(v, max, color) { return `<span class="bar"><i style="width:${Math.max(0, Math.min(100, (v / max) * 100))}%;background:${color}"></i></span>`; }

  doing(c) {
    const g = this.g;
    if (!c.model.visible) return g.tod >= LIGHT - 4 ? '🏠 집에서 쉼' : '🏠 늑대를 피해 숨음';
    if (c.carry) return `${RES[c.carry.res].icon}${c.carry.n} 들고 영주관으로`;
    if (c.job === 'build') {
      if (c.site) return `🔨 ${BUILD[c.site.type].name} 짓는 중`;
      if (c.tear) return '🪓 옛 울타리 걷는 중';
      if (c.seg) return c.seg.built ? '🔨 울타리 고치는 중' : '🔨 울타리 세우는 중';
      return '🔨 지을 것이 없어 거든다';
    }
    return c.node ? `${JOBS[c.job].icon} ${c.job === 'wood' ? '나무 베는 중' : '돌 캐는 중'}` : '어슬렁';
  }

  citPanel(c) {
    const th = c.thoughts.map((t) => `<div class="mem">${t.day}일 · ${esc(t.text)}</div>`).join('');
    return `<h3>${JOBS[c.job].icon} ${esc(c.name)} <span class="muted small">${JOBS[c.job].name}</span></h3>
      <div>${this.bar(c.hp, c.maxHp, '#7ad07a')} ${Math.ceil(c.hp)}/${c.maxHp}</div>
      <div class="mt">👉 ${this.doing(c)}</div>
      <div class="mt muted">🛏 ${c.home ? (c.home.type === 'manor' ? '영주관' : `집 ${c.home.id}`) : '잘 곳 없음'} · ${JOBS[c.job].desc}</div>
      <div class="mt"><b>속마음</b>${th || '<div class="muted">-</div>'}</div>`;
  }

  advPanel(v) {
    const C = ADV[v.cls];
    const st = v.state === 'rest' ? '🏰 길드에서 쉼' : v.state === 'arrive' ? '🚶 길드로 오는 중' : v.target ? `⚔ ${v.target.elite ? '엘리트 늑대' : '늑대'}와 싸움` : g_dark(this.g) ? '🌙 마을 안을 지킴' : '👀 굴 쪽 울타리 밖을 돎';
    const th = v.thoughts.map((t) => `<div class="mem">${t.day}일 · ${esc(t.text)}</div>`).join('');
    return `<h3>${C.icon} ${esc(v.name)} <span class="muted small">${C.name}</span></h3>
      <div>${this.bar(v.hp, v.maxHp, '#7ad07a')} ${Math.ceil(v.hp)}/${v.maxHp}</div>
      <div class="mt">👉 ${st}</div>
      <div class="mt"><span class="chip">⚔ ${C.atk}</span><span class="chip">📏 ${C.range}</span>${C.armor ? `<span class="chip">🛡 −${C.armor * 100}%</span>` : ''}${C.heal ? `<span class="chip">✚ ${C.heal}</span>` : ''}<span class="chip">🐺 ${v.kills}</span></div>
      <div class="mt"><b>속마음</b>${th}</div>`;
  }

  buildingPanel(b) {
    const g = this.g;
    const d = BUILD[b.type];
    let html = `<h3>${d.icon} ${d.name}${b.ruined ? ' <span class="bad small">무너짐</span>' : !b.done ? (b.planned ? ' <span class="muted small">👻 자리만 잡음(시민이 손대면 공사장)</span>' : ' <span class="warn small">공사 중</span>') : ''}</h3>`;
    html += `<div>${this.bar(b.hp, b.maxHp, '#7ad07a')} ${Math.ceil(b.hp)}/${b.maxHp}</div><div class="muted mt">${esc(d.desc)}</div>`;
    if (b.site) {
      const s = b.site;
      html += `<div class="mt">📦 재료 ${RES.wood.icon}${Math.floor(s.wood)}/${s.needWood} ${s.needStone ? `${RES.stone.icon}${Math.floor(s.stone)}/${s.needStone}` : ''}</div><div>🔨 ${Math.round((b.progress || 0) * 100)}% · 목수 ${g.people.list.filter((c) => c.site === b).length}</div>`;
    }
    if (b.ruined) {
      const q = g.queue.find((o) => o.b === b);
      html += q ? `<div class="mt">🔨 큐 ${g.queue.indexOf(q) + 1}번째 · ${RES.wood.icon}${Math.floor(b.rb.wood)}/${b.rb.needWood}</div>`
        : `<div class="mt muted">잔해 · 위에 다른 건물을 놓으면 치우고 짓는다</div><button class="btn primary small" data-a="rebuild">🔨 다시 세우기 ${RES.wood.icon}${g.rebuildCost(b)}</button>`;
    }
    if (b.beds && b.done && !b.ruined) html += `<div class="mt">🛏 ${b.residents.length}/${b.beds} ${b.residents.map((c) => esc(c.name)).join(', ')}</div>`;
    if (b.type === 'manor') html += `<div class="mt">창고 ${RES.wood.icon}${Math.floor(g.stock.wood)} ${RES.stone.icon}${Math.floor(g.stock.stone)} · 🏹 가까운 늑대를 쏜다</div>`;
    if (b.type === 'guild' && b.done && !b.ruined) {
      html += `<div class="mt">⚔ 모험가 ${g.advs.list.length}/${ADV_MAX}${g.advs.coming ? ` · 오는 중 ${g.advs.coming}` : ''}</div>`;
      html += `<button class="btn primary small" data-a="recruit">📜 모집 ${costChips(RECRUIT)} (R)</button>`;
    }
    return html;
  }

  updateBubbles() {
    const g = this.g;
    const B = this.$('bubbles');
    const seen = new Set();
    const now = performance.now();
    const show = (e, icon, name) => {
      let fl = this.flashes.get(e);
      if (fl && fl.until < now) { this.flashes.delete(e); fl = null; }
      if (!icon && !fl && g.selected?.ref !== e) return;
      seen.add(e);
      let el = this.bubbles.get(e);
      if (!el) { el = document.createElement('div'); el.className = 'bub'; B.appendChild(el); this.bubbles.set(e, el); }
      this.v.set(e.pos.x, g.hAt(e.pos.x, e.pos.z) + 2.0, e.pos.z);
      const p = g.world.project(this.v);
      el.style.transform = `translate(${p.x}px, ${p.y}px)`;
      el.style.display = p.visible ? 'block' : 'none';
      const txt = `${icon}${g.selected?.ref === e ? ` ${name}` : ''}${fl ? ` ${fl.text}` : ''}`;
      if (el.textContent !== txt) el.textContent = txt;
      const cls = fl ? `bub fl ${fl.cls}` : 'bub';
      if (el.className !== cls) el.className = cls;
    };
    if (g.started) {
      for (const c of g.people.list) {
        if (!c.model.visible) continue;
        const icon = c.carry ? RES[c.carry.res].icon : c.job === 'build' && (c.site || c.seg || c.tear) ? (c.tear ? '🪓' : '🔨') : '';
        show(c, icon, c.name);
      }
      for (const v of g.advs.list) {
        if (!v.model.visible) continue;
        show(v, `${v.icon}${v.hp < v.maxHp * 0.5 ? '🩸' : ''}`, v.name);
      }
    }
    for (const [c, el] of this.bubbles) if (!seen.has(c)) { el.remove(); this.bubbles.delete(c); }
  }

  frame(dt) {
    this.ft += dt;
    this.updateBubbles();
    if (this.ft > 0.4) {
      this.ft = 0;
      this.renderHud();
      this.renderBar();
      this.renderQueue();
      if (this.g.selected) this.renderSelection();
    }
  }

  // ---------- 끝 ----------
  summary() {
    const g = this.g;
    const st = g.stats;
    const s = g.people.summary();
    const days = Math.min(g.day, g.p.daysToWin || 5);
    return {
      ...(g.rise ? { rise: g.rise.summary() } : {}),
      result: g.result, time: Math.round(g.t), day: g.day, daysSurvived: g.started ? days : 0,
      pop: s.pop, maxPop: st.maxPop, beds: s.beds, immigrants: st.immigrants, died: st.died, jobs: s.jobs,
      wood: Math.round(g.stock.wood), stone: Math.round(g.stock.stone), gathered: { wood: Math.round(st.gathered.wood), stone: Math.round(st.gathered.stone) },
      queued: st.queued, built: st.built, placedHand: st.placedHand, placedAuto: st.placedAuto, rebuildQ: st.rebuildQ || 0, rebuilt: st.rebuilt || 0, cleared: st.cleared || 0, cancels: st.cancels, queueLeft: g.queue.map((q) => q.type),
      fenceSegs: g.fence.segs.length, fenceBuilt: g.fence.segs.filter((q) => q.built).length, fenceBroken: st.fenceBroken,
      towers: g.count('tower'), guild: !!g.get('guild'),
      adv: g.advs.list.length, maxAdv: st.maxAdv, advCame: st.advCame, advDied: st.advDied, recruits: st.recruits,
      advKills: g.advs.list.reduce((a, v) => a + v.kills, 0),
      wolvesKilled: st.wolvesKilled, elitesKilled: st.elitesKilled, raids: st.raids, wolves: g.wild.wolves.length,
      manorHp: Math.round(g.manor?.hp || 0), manorLow: Math.round(st.manorLow), citViews: st.citViews, advViews: st.advViews, days: st.days,
    };
  }

  openSummary(result) {
    const g = this.g;
    const s = this.summary();
    const win = result === 'victory';
    const nm = (o) => Object.entries(o).map(([k, v]) => `${BUILD[k]?.icon || ''}${BUILD[k]?.name || k} ${v}`).join(', ') || '-';
    const rows = [
      ['결과', win ? g.p.winText || (g.rise ? `스테이지 클리어(${g.p.daysToWin}일 버팀)` : '시험 통과(5일 버팀)') : result === 'quit' ? '중간에 끝냄' : '영주관이 무너짐'],
      ['걸린 시간 · 날', `${Math.floor(s.time / 60)}분 · ${s.day}일째`],
      ['시민: 지금 · 가장 많을 때 · 이주 · 죽음', `${s.pop} · ${s.maxPop} · ${s.immigrants} · ${s.died}`],
      ['캔 나무 · 돌', `${s.gathered.wood} · ${s.gathered.stone}`],
      ['큐에 넣은 것', nm(s.queued)],
      ['지어진 것', nm(s.built)],
      ['취소 · 큐에 남은 것', `${s.cancels} · ${s.queueLeft.length}`],
      ...(g.p.placeMode ? [['자리: 직접 고름 · 마을이 고름', `${s.placedHand} · ${s.placedAuto}`]] : []),
      ['울타리 칸 · 부서진 횟수', `${s.fenceBuilt}/${s.fenceSegs} · ${s.fenceBroken}`],
      ['모험가: 지금 · 온 · 쓰러진 · 모집', `${s.adv} · ${s.advCame} · ${s.advDied} · ${s.recruits}`],
      ['잡은 늑대 · 엘리트 · 습격', `${s.wolvesKilled} · ${s.elitesKilled} · ${s.raids}`],
      ['영주관 체력(가장 낮을 때)', `${s.manorHp} (${s.manorLow})`],
      ...(this.extraRows ? this.extraRows(s) : []), // P24: 병력·깃발 줄
      ...(s.rise ? [
        ['도전 횟수 · 가장 오래 버팀', `${s.rise.attempt}번째 · ${Math.floor(s.rise.best / 60)}분 ${s.rise.best % 60}초`],
        ['도전마다 버틴 시간', s.rise.attempts.map((a) => `${a.n}: ${a.time}초`).join(' · ') || '-'],
        ['에테론: 모은 것 · 남은 것', `✨${s.rise.eteronTotal} · ✨${s.rise.eteronLeft}`],
        ['강화', Object.entries(s.rise.owned).map(([k, v]) => `${g.rise.nameOf(k)} ${v}`).join(', ') || '-'],
      ] : []),
    ];
    const checks = (g.proto.checks || []).map((c) => { const [v, ok] = c.eval(s); return `<div class="${ok ? 'ok' : 'ng'}">${ok ? '●' : '○'} ${c.label} — ${v}</div>`; }).join('');
    const qs = g.questions.map((q, i) => `<div class="q">${q}<div class="scale">${[1, 2, 3, 4, 5].map((v) => `<label><input type="radio" name="q${i}" value="${v}"><span>${v}</span></label>`).join('')}</div></div>`).join('');
    const m = this.openModal(`
      <h2>${win ? (g.rise ? `🏁 스테이지 클리어${g.p.winText ? ` · ${g.p.winText}` : ''}` : '🏁 시험 통과') : result === 'quit' ? '중간에 끝냄' : g.rise ? '🏕 여기서 끝냄' : '시험 실패'}</h2>
      <div class="muted">${win ? (g.rise ? (g.p.winText ? `신의 대리인: "${g.rise.attempt}번째 도전에서 ${g.p.winText}."` : `신의 대리인: "${g.rise.attempt}번째 도전에서 ${g.p.daysToWin}일을 버텼다. (던전 클리어는 P23에서)"`) : '신의 대리인: "그대의 신호로 마을이 다섯 밤을 버텼다."') : result === 'quit' ? '설문을 남겨 주세요.' : g.rise ? '베이스캠프에서 멈췄다. 설문을 남겨 주세요.' : '신의 대리인: "영주관이 무너졌다. 시험은 여기까지다."'}</div>
      <div class="grid2">
        <div><table class="stats">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join('')}</table><div class="checks"><b>판정 참고(자동)</b>${checks}</div></div>
        <div><b>설문 (1 전혀 아니다 ~ 5 매우 그렇다)</b>${qs}<div class="q">메모<textarea data-k="memo" placeholder="${g.proto.memoHint || ''}"></textarea></div></div>
      </div>
      <div class="actions">
        <span class="muted filestate" data-k="filestate"></span>
        <button class="btn" data-a="json">JSON 내려받기</button>
        <button class="btn" data-a="restart">새 게임</button>
        <button class="btn primary" data-a="save">저장하고 허브로</button>
      </div>`);
    const answers = () => ({ ratings: g.questions.map((_, i) => Number(m.querySelector(`input[name="q${i}"]:checked`)?.value || 0)), memo: m.querySelector('[data-k="memo"]').value });
    const endedAt = new Date().toISOString();
    const record = () => ({
      proto: g.protoId, hypothesis: g.proto.hypothesis, variant: g.variant || '', date: endedAt, ...(g.botUsed ? { bot: true } : {}),
      summary: s, answers: answers(), params: g.p, log: { events: g.log },
    });
    const fileState = m.querySelector('[data-k="filestate"]');
    const post = async (status) => {
      if (g.botUsed) { fileState.textContent = '봇 판은 파일로 남기지 않습니다'; return; }
      const r = record();
      const ok = await postRun(r, status);
      fileState.textContent = ok ? `파일에 기록됨: runs/${runId(r)}.json` : '파일 기록 꺼짐(개발 서버를 다시 시작하세요)';
    };
    let timer = 0;
    m.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => post('draft'), 600); });
    post('draft');
    const trySave = () => g.botUsed || saveRun(record()) || confirm('브라우저에 저장하지 못했습니다. 그래도 나갈까요?');
    m.querySelector('[data-a="json"]').addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(record(), null, 2)], { type: 'application/json' }));
      a.download = `afterlife-${g.protoId}-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
    const leave = async (go) => { if (!trySave()) return; clearTimeout(timer); await post('saved'); go(); };
    m.querySelector('[data-a="restart"]').addEventListener('click', () => leave(() => location.reload()));
    m.querySelector('[data-a="save"]').addEventListener('click', () => leave(() => { location.href = location.pathname; }));
  }
}

function g_dark(g) { return g.tod >= LIGHT; }
