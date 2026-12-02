import * as THREE from 'three';
import * as sfx from '../game/sfx.js';
import { saveRun } from '../storage.js';
import { postRun, runId } from '../recorder.js';
import { BUILDINGS, BUILD_ORDER, BUILD_ORDER19, BUILD_KEYS, P19_DESC, CLASSES, TRAITS, GEAR, MONSTERS, MIRACLES, SETTLEMENTS, BLESSINGS, TAX_RATES } from './content18.js';
import { GOAL } from './adventurers18.js';
import { buildingModel, ringMesh } from './models18.js';

const RES_NAME = { wood: '나무', stone: '돌', food: '식량', gold: '금화', faith: '영력' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GNAME = { assault: '거점 토벌', quest: '토벌대', defend: '마을 방어', hunt: '사냥', sell: '전리품 팔기', shop: '장비 사기', heal: '치료', rest: '휴식', idle: '어슬렁', flee: '도망' };
const bdesc = (g, type) => (g.p19 && P19_DESC[type]) || BUILDINGS[type].desc;
const clock = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

export class UI18 {
  constructor(g) {
    this.g = g;
    const hud = (this.hud = document.createElement('div'));
    hud.className = 'hud v18';
    hud.innerHTML = `
      <div class="res18" data-k="res"></div>
      <div class="phase18" data-k="phase"></div>
      <div class="topright18">
        <div class="dlist" data-k="dlist"></div>
        <div class="btns">
          <button class="btn" data-a="speed"></button>
          <button class="btn" data-a="mute"></button>
          <button class="btn" data-a="map" data-k="mapbtn" style="display:none">큰 지도 (M)</button>
          <button class="btn" data-a="pixel" data-k="pixbtn"></button>
          <button class="btn" data-a="help">도움말</button>
          <button class="btn" data-a="quit">끝내고 설문</button>
          <a class="btn" href="${location.pathname}">허브</a>
        </div>
      </div>
      <div class="roster18" data-k="roster"></div>
      <div class="news18" data-k="news"></div>
      <div class="sel18" data-k="sel"></div>
      <div class="bottom18">
        <div class="mhint2" data-k="mhint"></div>
        <div class="mbar" data-k="mbar"></div>
        <div class="bbar" data-k="bbar"></div>
      </div>
      <div class="inbanner" data-k="inbanner"></div>
      <div class="labels18" data-k="labels"></div>
      <div class="toasts" data-k="toasts"></div>
    `;
    g.root.appendChild(hud);
    this.el = {};
    hud.querySelectorAll('[data-k]').forEach((e) => { this.el[e.dataset.k] = e; });
    hud.addEventListener('click', (e) => this.onClick(e));
    this.labels = new Map();
    this.rosterOpen = true;
    this.ghost = null;
    this.refreshT = 0;
    this.refresh();
    this.renderNews();
  }

  // ---------- 클릭 ----------
  onClick(e) {
    const g = this.g;
    const t = e.target.closest('[data-a]');
    if (!t) return;
    sfx.unlock?.();
    const a = t.dataset.a;
    if (a === 'speed') g.cycleSpeed();
    if (a === 'mute') { sfx.toggleMute(); this.refresh(); }
    if (a === 'help') this.help();
    if (a === 'quit' && !g.ended && confirm('여기서 끝내고 설문을 할까요?')) g.finish('quit');
    if (a === 'build') g.startPlacing(t.dataset.t);
    if (a === 'night') g.skipDay();
    if (a === 'miracle') g.miracles.aim(t.dataset.id);
    if (a === 'upgrade') { const b = g.selected?.ref; if (b) g.upgrade(b); this.renderSelection(); }
    if (a === 'post') { const d = g.dungeons.list[Number(t.dataset.d)]; g.dungeons.post(d, Number(t.dataset.r)); this.renderSelection(); }
    if (a === 'cancelq') { g.dungeons.cancel(); this.renderSelection(); }
    if (a === 'inside') { g.setView({ mode: 'interior', d: Number(t.dataset.d) }); }
    if (a === 'outside') g.setView({ mode: 'world' });
    if (a === 'revive') { const adv = g.adv.list.find((x) => x.id === t.dataset.id); if (adv && !g.adv.revive(adv, false)) this.toast('교회와 금화가 필요합니다'); this.renderSelection(); }
    if (a === 'adv') {
      const adv = g.adv.list.find((x) => x.id === t.dataset.id);
      if (adv) {
        g.select({ kind: adv.state === 'dead' ? 'grave' : 'adv', ref: adv });
        if (adv.space === 'world') { g.setView({ mode: 'world' }); g.focus(adv.pos); }
        else g.setView({ mode: 'interior', d: adv.space });
      }
    }
    if (a === 'dsel') { const d = g.dungeons.list[Number(t.dataset.d)]; g.select({ kind: 'dungeon', ref: d }); g.setView({ mode: 'world' }); g.focus(d.pos); }
    if (a === 'close') g.select(null);
    if (a === 'map') g.toggleMap();
    if (a === 'pixel') g.togglePixel();
    if (a === 'bounty') { const st = g.settlements.list.find((x) => x.id === t.dataset.s); g.settlements.post(st, Number(t.dataset.r)); this.renderSelection(); }
    if (a === 'cancelb') { const st = g.settlements.list.find((x) => x.id === t.dataset.s); g.settlements.cancel(st); this.renderSelection(); }
    if (a === 'ssel') { const st = g.settlements.list.find((x) => x.id === t.dataset.s); g.select({ kind: 'settle', ref: st }); g.setView({ mode: 'world' }); g.focus(st.pos); }
    if (a === 'restore') { const r = g.settlements.ruins.find((x) => x.id === t.dataset.id); if (r) g.settlements.restore(r); this.renderSelection(); }
    if (a === 'tax') { const v = Number(t.dataset.v); if (g.taxRate !== v) { g.taxRate = v; g.stats.decisions = (g.stats.decisions || 0) + 1; g.logEvent('tax', { v }); g.addNews(`상점 세율을 ${Math.round(v * 100)}%로 바꾸었다.`, 'build'); } this.renderSelection(); }
    if (a === 'recruit') { const v = t.dataset.v || null; if (g.recruitCls !== v) { g.recruitCls = v; g.stats.decisions = (g.stats.decisions || 0) + 1; g.logEvent('recruit', { v }); g.addNews(v ? `길드 모집 공고: "${CLASSES[v].name} 구함."` : '길드 모집 공고를 내렸다.', 'quest'); } this.renderSelection(); }
    if (a === 'bless') {
      const bl = BLESSINGS.find((x) => x.id === t.dataset.v);
      if (bl && !g.blessing && g.phase === 'day' && g.res.faith >= bl.cost) {
        g.res.faith -= bl.cost; g.blessing = bl.id; g.stats.decisions = (g.stats.decisions || 0) + 1; g.stats.blessings = (g.stats.blessings || 0) + 1;
        g.logEvent('bless', { id: bl.id }); g.addNews(`오늘의 축복: ${bl.name}. ${bl.desc}.`, 'good'); sfx.level?.();
      }
      this.renderSelection();
    }
    if (a === 'revivef') {
      const adv = g.adv.list.find((x) => x.id === t.dataset.id);
      if (adv && g.get('church') && g.res.faith >= 40) { g.res.faith -= 40; g.adv.revive(adv, true); } else this.toast('교회와 영력 40이 필요합니다');
      this.renderSelection();
    }
    if (a === 'roster') this.toggleRoster();
  }

  toggleRoster() { this.rosterOpen = !this.rosterOpen; this.renderRoster(); }

  // ---------- 매 프레임 ----------
  frame(dt) {
    this.refreshT -= dt;
    if (this.refreshT <= 0) { this.refreshT = 0.25; this.refresh(true); }
    this.updateLabels();
    this.updateGhost();
  }

  refresh(light = false) {
    const g = this.g;
    const r = g.res;
    const fm = g.faithMax();
    this.el.res.innerHTML = `
      <div class="row"><span class="wood">나무</span><b>${Math.floor(r.wood)}</b></div>
      <div class="row"><span class="stone">돌</span><b>${Math.floor(r.stone)}</b></div>
      <div class="row"><span class="food">식량</span><b>${Math.floor(r.food)}</b></div>
      <div class="row"><span class="gold">금화</span><b>${Math.floor(r.gold)}</b></div>
      <div class="row"><span class="faith">영력</span><b>${fm ? `${Math.floor(r.faith)} / ${fm}` : '교회 필요'}</b></div>
      <div class="sub">시민 ${g.citizens.length}/${g.popCap()} · 모험가 ${g.adv.alive().length}/${g.adv.rooms()}방 · 회관 ${g.tier()}단계</div>`;
    const night = g.phase === 'night';
    const mons = g.monsters.filter((m) => m.role === 'night').length + g.nightPlan.length;
    const dusk = g.p19 && !night && g.duskDone;
    const dayTxt = g.p19 ? (dusk ? `해질녘 · 공격대 ${mons}이 붉은 길로 오는 중` : '짓고 넓히세요 · 거점에 현상금 · M 큰 지도') : '짓고 키우세요 · 모험가가 사냥하고 팝니다';
    const nightTxt = g.p19 ? `마물 ${mons} · 가장자리 붉은 표시 = 공격대가 오는 쪽` : `마물 ${mons} · 기적은 1~6 또는 아래 버튼`;
    this.el.phase.innerHTML = `<div class="title">${g.day}일째 ${night ? '밤' : dusk ? '해질녘' : '낮'} <span class="muted">${clock(g.phaseT)}</span>${g.blessing ? ` <span class="bl">축복: ${BLESSINGS.find((x) => x.id === g.blessing).name}</span>` : ''}</div>
      <div class="time">${night ? nightTxt : dayTxt}</div>
      ${night ? '' : '<button class="btn small" data-a="night">밤 부르기 (N)</button>'}`;
    const drows = g.dungeons.list.map((d) => `<button class="drow ${d.state}" data-a="dsel" data-d="${d.i}"><b>${d.def.name}</b><span>${g.dungeons.status(d)}</span></button>`).join('');
    if (g.p19) {
      const st = g.settlements;
      const srows = st.list.map((x) => `<button class="drow ${x.state === 'cleared' ? 'cleared' : x.bounty ? 'bty' : ''}" data-a="ssel" data-s="${x.id}"><b>${x.def.icon} ${x.def.name}</b><span>${st.status(x)}</span></button>`).join('');
      const left = st.list.filter((x) => x.state === 'active').length;
      const html = `<div class="dtitle">시험: 거점을 모두 무너뜨려라 (남은 ${left} + 던전)</div>${srows}${drows}`;
      if (this.lastDL !== html) { this.el.dlist.innerHTML = html; this.lastDL = html; }
      this.el.mapbtn.style.display = '';
      this.el.mapbtn.textContent = g.bigMap ? '마을로 (M)' : '큰 지도 (M)';
    } else this.el.dlist.innerHTML = `<div class="dtitle">시험: 던전을 모두 없애라</div>${drows}`;
    this.hud.querySelector('[data-a="speed"]').textContent = `배속 ×${g.speed} (F)`;
    this.hud.querySelector('[data-a="speed"]').classList.toggle('glow', g.speed > 1);
    if (this.el.pixbtn) { this.el.pixbtn.textContent = g.world.pixelOn ? `픽셀 끄기 (P) ×${g.pixelPx}` : '픽셀아트 (P)'; this.el.pixbtn.classList.toggle('glow', !!g.world.pixelOn); }
    this.hud.querySelector('[data-a="mute"]').textContent = sfx.isMuted() ? '소리 켜기' : '소리 끄기';
    this.renderBuildBar();
    this.renderMiracles();
    this.renderRoster();
    this.renderBanner();
    if (light && g.selected) this.renderSelection(true);
  }

  renderBuildBar() {
    const g = this.g;
    const html = (g.p19 ? BUILD_ORDER19 : BUILD_ORDER).map((type, i) => {
      const d = BUILDINGS[type];
      if (!g.p19 && (type === 'outpost' || type === 'wall')) return '';
      const chk = g.canBuild(type);
      const locked = d.tier > g.tier();
      const built = d.unique && g.buildings.some((b) => b.type === type);
      if (built) return '';
      const far = g.p19 && (type === 'house' || type === 'outpost') ? ' ↑' : '';
      return `<button class="bbtn ${g.placing === type ? 'active' : ''} ${chk.ok ? '' : 'cant'} ${locked ? 'locked' : ''}" data-a="build" data-t="${type}" title="${esc(bdesc(g, type))}${far ? ' (↑: 마을 중심에서 40 멀어질 때마다 +50%)' : ''}">
        <span class="k">${BUILD_KEYS[i] || ''}</span><div class="n">${d.name}</div><div class="c">${locked ? `회관 ${d.tier}단계` : g.costText(d.cost) + far}</div></button>`;
    }).join('');
    if (this.lastBB !== html) { this.el.bbar.innerHTML = html; this.lastBB = html; }
    this.el.bbar.style.display = g.phase === 'night' || g.view.mode !== 'world' ? 'none' : 'flex';
  }

  renderMiracles() {
    const g = this.g;
    if (g.p19) {
      // 기적 없음(P19). 짓는 중이면 그 자리의 값을 보여 준다.
      if (this.lastMB !== '') { this.el.mbar.innerHTML = ''; this.lastMB = ''; }
      if (g.placing && this.ghost) {
        const p = g.world.mouseGround;
        const k = g.distMult(g.placing, p);
        const cost = g.costAt(g.placing, p);
        const near = Math.min(Infinity, ...g.settlements.active().map((x) => Math.hypot(x.pos.x - p.x, x.pos.z - p.z)));
        this.el.mhint.style.display = 'block';
        this.el.mhint.innerHTML = `<b>${BUILDINGS[g.placing].name}</b> 여기 짓는 값: ${g.costText(cost)}${k > 1 ? ` <span class="warn">(멀어서 ×${k})</span>` : ''}${near < 26 ? ' · <span class="bad">거점 가까움: 낮에도 마물이 덤빈다</span>' : ''}<div class="d">푸른 원 = 마을 영역 · 오른쪽 클릭·Esc 취소</div>`;
      } else this.el.mhint.style.display = 'none';
      return;
    }
    const list = MIRACLES;
    // 기적은 밤에만 쓰므로 낮에는 숨긴다(낮에 흐리게 보이던 버튼이 헷갈렸다)
    if (g.phase !== 'night' || g.ended) { if (this.lastMB !== '') { this.el.mbar.innerHTML = ''; this.lastMB = ''; } this.el.mhint.style.display = 'none'; return; }
    if (!g.get('church')) { this.el.mbar.innerHTML = '<div class="mhint">교회를 지으면 밤에 기적을 쓸 수 있습니다</div>'; this.lastMB = null; return; }
    const aim = g.miracles.aiming && MIRACLES.find((m) => m.id === g.miracles.aiming);
    this.el.mhint.style.display = 'block';
    this.el.mhint.innerHTML = aim
      ? `<b>${aim.name}</b>: ${aim.target === 'adv' ? '모험가를' : aim.target === 'grave' ? '무덤을' : '땅을'} 클릭하세요${aim.r ? ` (반경 ${aim.r})` : ''} · 오른쪽 클릭·Esc 취소<div class="d">${aim.desc}</div>`
      : `영력 <b>${Math.floor(g.res.faith)}/${g.faithMax()}</b> · 숫자키 1~6 또는 버튼을 누른 뒤 ${g.view.mode === 'interior' ? '던전 안' : '마을'} 바닥을 클릭`;
    const html = list.map((m) => {
      const s = g.miracles.state(m);
      const locked = m.church > g.miracles.churchLv();
      const used = m.perGame ? ` ${m.perGame - (g.miracles.gameUses[m.id] || 0)}번 남음` : m.perNight ? ' 밤 1번' : '';
      return `<button class="mbtn ${g.miracles.aiming === m.id ? 'active' : ''} ${s.ok ? '' : 'cant'} ${locked ? 'locked' : ''}" data-a="miracle" data-id="${m.id}" title="${esc(m.desc)}">
        <span class="k">${m.key}</span><div class="n">${m.name}</div><div class="c">${locked ? `교회 ${m.church}등급` : `영력 ${m.cost}${used}${s.ok ? '' : ` · ${s.why}`}`}</div></button>`;
    }).join('');
    if (this.lastMB !== html) { this.el.mbar.innerHTML = html; this.lastMB = html; }
    this.el.mbar.classList.toggle('ready', list.some((m) => g.miracles.state(m).ok));
  }

  renderRoster() {
    const g = this.g;
    const list = g.adv.list.filter((a) => a.state !== 'gone');
    if (!g.get('guild') && !list.length) { this.el.roster.innerHTML = ''; return; }
    const rows = list.map((a) => {
      const hpR = a.state === 'dead' ? 0 : a.hp / a.maxHp;
      const goal = GOAL[a.state === 'dead' ? 'dead' : a.goal] || GOAL.idle;
      return `<button class="rrow ${a.state === 'dead' ? 'dead' : ''} ${g.selected?.ref === a ? 'sel' : ''}" data-a="adv" data-id="${a.id}" title="${esc(a.state === 'dead' ? '쓰러짐' : this.mindLine(a))}">
        <span class="ic">${goal.icon}</span><span class="nm">${esc(a.name)}</span><span class="cl">${CLASSES[a.cls].name} ${a.lv}</span>
        <span class="hp"><i style="width:${Math.round(hpR * 100)}%;background:${hpR > 0.5 ? '#6fe08a' : hpR > 0.25 ? '#ffd166' : '#ff7a7a'}"></i></span></button>`;
    }).join('');
    const html = `<button class="rhead" data-a="roster">모험가 명부 ${g.adv.alive().length}명 ${this.rosterOpen ? '▾' : '▸'} <span class="muted">(Tab)</span></button>${this.rosterOpen ? `<div class="legend">🗡️사냥 💰판매 🛒장비 ✚치료 🍺휴식 ⚔️방어 🏰공략 ⚑토벌 💦도망 💭할 일 찾기</div>${rows || '<div class="muted pad">아직 아무도 없습니다</div>'}` : ''}`;
    if (this.lastRoster !== html) { this.el.roster.innerHTML = html; this.lastRoster = html; }
  }

  renderNews() {
    const g = this.g;
    if (!this.el?.news) return;
    this.el.news.innerHTML = `<div class="ntitle">마을 소식판</div>${g.news.slice(0, 7).map((n) => `<div class="n ${n.kind}"><span class="d">${n.day}일</span> ${esc(n.text)}</div>`).join('')}`;
  }

  renderBanner() {
    const g = this.g;
    if (g.view.mode !== 'interior') { this.el.inbanner.style.display = 'none'; return; }
    const d = g.dungeons.list[g.view.d];
    const inside = g.adv.list.filter((a) => a.state === 'alive' && a.space === d.i);
    this.el.inbanner.style.display = 'block';
    const html = `<b>${d.def.name} 안</b> · 방 ${g.dungeons.progress(d)}/${d.rooms} 정리 · 공략대 ${inside.length}명 ${inside.length ? '' : '(아무도 없음)'}
      <button class="btn small" data-a="outside">마을로 (Esc)</button>`;
    if (this.lastBanner !== html) { this.el.inbanner.innerHTML = html; this.lastBanner = html; }
  }

  onView() {
    const g = this.g;
    if (g.view.mode === 'interior') { g.cancelPlacing(); for (const [, l] of this.labels) l.el.style.display = 'none'; }
    this.refresh();
  }

  // ---------- 선택 패널 ----------
  renderSelection(light = false) {
    const g = this.g;
    const s = g.selected;
    const el = this.el.sel;
    if (!s) { el.style.display = 'none'; el.innerHTML = ''; return; }
    if (light && document.activeElement && el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    let html = '';
    if (s.kind === 'adv' || s.kind === 'grave') html = this.advPanel(s.ref);
    if (s.kind === 'building') html = this.buildingPanel(s.ref);
    if (s.kind === 'dungeon') html = this.dungeonPanel(s.ref);
    if (s.kind === 'settle') html = this.settlePanel(s.ref);
    if (s.kind === 'ruin') html = this.ruinPanel(s.ref);
    html = `<button class="x" data-a="close">✕</button>${html}`;
    if (this.lastSel !== html) { el.innerHTML = html; this.lastSel = html; }
    el.style.display = 'block';
    // 오른쪽 위 목록(P19는 거점 목록이 길다) 아래에 붙인다
    const tr = this.hud.querySelector('.topright18').getBoundingClientRect();
    const top = Math.round(tr.bottom + 8);
    if (this.lastSelTop !== top) { this.lastSelTop = top; el.style.top = `${top}px`; el.style.maxHeight = `calc(100vh - ${top + 140}px)`; }
  }

  advPanel(a) {
    const g = this.g;
    const C = CLASSES[a.cls];
    if (a.state === 'gone') return `<h3>${esc(a.name)}</h3><div class="muted">더는 마을에 없습니다.</div>`;
    const goal = GOAL[a.state === 'dead' ? 'dead' : a.goal] || GOAL.idle;
    const friends = Object.entries(a.friends).filter(([, v]) => v >= 0.5).map(([id]) => g.adv.list.find((x) => x.id === id)).filter(Boolean);
    const bar = (v, c) => `<span class="bar"><i style="width:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%;background:${c}"></i></span>`;
    const dead = a.state === 'dead';
    return `<h3>${esc(a.name)} <span class="muted">${C.name} · Lv ${a.lv}</span></h3>
      <div class="traits">${a.traits.map((t) => `<span class="tr" title="${esc(TRAITS[t].desc)}">${TRAITS[t].name}</span>`).join('')}</div>
      <div class="now">${goal.icon} ${dead ? `쓰러짐 · ${Math.ceil(a.deadT)}초 안에 되살리지 않으면 잃는다` : goal.why}${a.grudge ? ` · <span class="bad">원수: ${MONSTERS[a.grudge].name}</span>` : ''}</div>
      ${dead ? '' : this.mindPanel(a)}
      ${dead ? `<button class="btn primary" data-a="revive" data-id="${a.id}" ${g.get('church') && g.res.gold >= g.adv.reviveCost(a) ? '' : 'disabled'}>교회에서 되살리기 (금화 ${g.adv.reviveCost(a)})</button>
        <div class="muted">${g.get('church') ? '밤에는 부활 기적으로도 살릴 수 있습니다.' : '교회가 있어야 되살릴 수 있습니다.'}</div>` : `
      <table class="kv">
        <tr><td>체력</td><td>${bar(a.hp / a.maxHp, '#6fe08a')} ${Math.ceil(a.hp)}/${a.maxHp}</td></tr>
        <tr><td>두려움</td><td>${bar(a.fear, '#a0a0ff')}</td></tr>
        <tr><td>피로</td><td>${bar(a.fatigue, '#c0a080')}</td></tr>
        <tr><td>불만</td><td>${bar(a.discontent, '#ff7a7a')}${a.discontent >= 0.6 ? ' <span class="bad">떠날지도</span>' : ''}</td></tr>
        <tr><td>장비</td><td>무기 ${a.weapon ? GEAR[a.weapon].name : '낡음'} · 갑옷 ${a.armor ? GEAR[a.armor].name : '천옷'} · 물약 ${a.potions}</td></tr>
        <tr><td>지갑</td><td>${Math.floor(a.wallet)}금화 · 전리품 ${a.bag.length}개(${g.adv.bagValue(a)})</td></tr>
        <tr><td>처치</td><td>${a.kills}${a.bestKill ? ` · 가장 큰 사냥감 ${MONSTERS[a.bestKill].name}` : ''}</td></tr>
        <tr><td>친구</td><td>${friends.map((f) => esc(f.name)).join(', ') || '-'}</td></tr>
      </table>`}
      <div class="mem"><b>기억</b>${a.memory.length ? a.memory.map((m) => `<div>${esc(m)}</div>`).join('') : '<div class="muted">아직 없음</div>'}</div>`;
  }

  // 한 줄 이유: "사냥: 주머니가 빔, 들판에 사냥감"
  mindLine(a) {
    const locked = { quest: a.bounty ? (a.bounty.bounty?.state === 'recruit' ? `${a.bounty.def.name} 토벌대: 모이기를 기다리는 중` : `${a.bounty.def.name} 토벌대: 가는 중`) : '공략대에 들어 던전으로 가는 중', assault: a.bounty ? `${a.bounty.def.name}을(를) 치는 중(현상금)` : '거점을 치는 중', inside: '던전 안에서 공략 중', exit: '던전에서 빠져나오는 중', arrive: '마을로 오는 중', leave: '마을을 떠나는 중' }[a.goal];
    if (locked) return locked;
    const m = a.mind;
    if (!m) return GOAL[a.goal]?.why || '';
    const top = m.opts.find((o) => o.k === a.goal) || m.opts[0];
    if (!top) return GOAL[a.goal]?.why || '';
    const pos = top.f.filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]).slice(0, 2).map((x) => x[0]);
    return `${GNAME[a.goal] || GNAME[top.k]}: ${pos.join(', ')}`;
  }

  mindPanel(a) {
    const locked = { quest: a.bounty ? `현상금 ${a.bounty.bounty?.reward || ''}금화를 보고 ${a.bounty.def.name} 토벌대에 들었다. 다른 일은 생각하지 않는다.` : '공략대에 들어 있어 다른 일은 생각하지 않는다.', assault: '거점: 지키는 무리를 먼저 치고, 그다음 중심을 부순다. 체력이 낮아지면 물러난다.', inside: '던전 안: 가까운 마물을 치고 다음 방으로 간다. 체력이 낮아지면 물러난다.', exit: '던전에서 빠져나오는 중.', arrive: '길드로 가는 중.', leave: '마을을 떠나는 중.' }[a.goal];
    if (locked) return `<div class="mind"><b>생각</b><div class="muted">${locked}</div></div>`;
    const m = a.mind;
    if (!m) return '';
    const max = Math.max(0.01, ...m.opts.map((o) => o.s));
    const sign = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
    const rows = m.opts.slice(0, 3).map((o, i) => `<div class="opt ${o.k === a.goal ? 'best' : ''}">
        <div class="oh"><span>${GOAL[o.k]?.icon || ''} ${GNAME[o.k] || o.k}</span><span class="bar"><i style="width:${Math.round(Math.max(0, o.s) / max * 100)}%"></i></span><span class="sc">${o.s.toFixed(2)}</span></div>
        <div class="fac">${o.f.map((x) => `<span class="${x[1] < 0 ? 'neg' : 'pos'}">${sign(x[1])} ${esc(x[0])}</span>`).join(' ')}</div></div>`).join('');
    const trait = m.trait ? `<div class="tnote"><span class="trt">${TRAITS[m.trait].name}</span> 성격이 아니었다면 다른 일을 했을 것이다.</div>` : '';
    const notes = m.notes.length ? `<div class="notes">${m.notes.map((n) => `<div>· ${esc(n)}</div>`).join('')}</div>` : '';
    return `<div class="mind"><b>생각</b> <span class="muted">(점수가 가장 높은 일을 한다)</span>${rows}${trait}${notes}</div>`;
  }

  buildingPanel(b) {
    const g = this.g;
    const d = BUILDINGS[b.type];
    const u = g.upgradeInfo(b);
    let extra = '';
    if (!b.done) extra = `<div>공사 중 ${Math.round(b.progress * 100)}%${g.phase === 'night' ? ' (밤에는 멈춤)' : ''}</div>`;
    const slots = g.slotsOf(b);
    if (slots) extra += `<div>일손 ${g.citizens.filter((c) => c.job === b).length}/${slots}</div>`;
    if (b.type === 'guild' && b.done && g.p19) {
      const act = g.settlements.active();
      extra += `<div class="q"><b>현상금</b> <span class="muted">거점마다 금액만 겁니다. 누가 갈지는 모험가가 정합니다.</span>${act.map((x) => `<div class="brow">${x.def.icon} ${x.def.name} <span class="muted">${g.settlements.status(x)}</span>${x.bounty ? (x.bounty.state === 'recruit' ? ` <button class="btn small" data-a="cancelb" data-s="${x.id}">거두기</button>` : '') : `<span class="opts">${this.bountyOpts(x)}</span>`}</div>`).join('')}</div>`;
      const open = g.dungeons.list.filter((x) => x.state === 'open');
      const q = g.dungeons.quest;
      if (q) extra += `<div class="q">던전 의뢰: ${q.d.def.name} · 보상 ${q.reward} · ${q.state === 'recruit' ? '모집 중' : q.state === 'travel' ? '이동 중' : '던전 안'}</div>`;
      else extra += open.map((x) => this.postButtons(x)).join('');
      const pool = ['warrior', 'archer', ...(g.get('church') ? ['priest'] : []), ...(b.lv >= 2 ? ['knight'] : [])];
      extra += `<div class="q"><b>모집 공고</b> <span class="muted">고른 직업이 더 자주 찾아옵니다</span><div class="opts">${[null, ...pool].map((c) => `<button class="btn small ${g.recruitCls === c ? 'primary' : ''}" data-a="recruit" data-v="${c || ''}">${c ? CLASSES[c].name : '아무나'}</button>`).join('')}</div></div>`;
      extra += `<div class="muted">토벌대 한 번에 ${[0, 3, 4, 4][b.lv]}명까지(2명 이상이어야 떠남)</div>`;
    } else if (b.type === 'guild' && b.done) {
      const q = g.dungeons.quest;
      const open = g.dungeons.list.filter((x) => x.state === 'open');
      if (q) extra += `<div class="q">의뢰: ${q.d.def.name} · 보상 ${q.reward} · ${q.state === 'recruit' ? `모집 중(${q.party.map((a) => esc(a.name)).join(', ') || '아직 없음'})` : q.state === 'travel' ? '이동 중' : '던전 안'} ${q.state === 'recruit' ? '<button class="btn small" data-a="cancelq">거두기</button>' : ''}</div>`;
      else if (open.length) extra += open.map((x) => this.postButtons(x)).join('');
      else extra += '<div class="muted">열린 던전이 없습니다. 던전이 열리면 여기서 공략 의뢰를 냅니다.</div>';
      extra += `<div class="muted">한 번에 ${[0, 3, 4, 4][b.lv]}명까지 · 찾아오는 직업: 전사·궁수${g.get('church') ? '·성직자' : ''}${b.lv >= 2 ? '·기사' : ''}</div>`;
    }
    if (b.type === 'inn') extra += `<div>방 ${g.adv.list.filter((a) => a.state !== 'gone').length}/${g.adv.rooms()} · 쉬는 모험가 ${g.adv.list.filter((a) => a.inInn).length}</div>`;
    if (b.type === 'shop' && g.p19) extra += `<div class="q"><b>세율</b> <span class="muted">높으면 금화가 늘지만 모험가가 덜 오고 불만이 쌓인다</span><div class="opts">${TAX_RATES.map((x) => `<button class="btn small ${g.taxRate === x.id ? 'primary' : ''}" data-a="tax" data-v="${x.id}">${x.name}</button>`).join('')}</div></div>`;
    if (b.type === 'shop') extra += `<div>파는 장비: ${GEAR.slice(1, b.lv + 1).map((x) => `${x.name}(${x.price})`).join(', ')} · 물약 8</div><div class="muted">지금까지 세금·이문 ${Math.round(g.stats.taxes)}금화</div>`;
    if (b.type === 'church' && g.p19) {
      const dead = g.adv.list.filter((a) => a.state === 'dead');
      const cur = BLESSINGS.find((x) => x.id === g.blessing);
      extra += `<div>영력 ${Math.floor(g.res.faith)}/${g.faithMax()}</div>`;
      extra += `<div class="q"><b>오늘의 축복</b> <span class="muted">하루에 하나, 새벽에 사라진다</span>${cur ? `<div>오늘: <b>${cur.name}</b> · ${cur.desc}</div>` : `<div class="opts col">${BLESSINGS.map((x) => `<button class="btn small" data-a="bless" data-v="${x.id}" ${g.res.faith >= x.cost && g.phase === 'day' ? '' : 'disabled'}>${x.name} (영력 ${x.cost}) <span class="muted">${x.desc}</span></button>`).join('')}</div>`}</div>`;
      extra += dead.map((a) => `<div><button class="btn small" data-a="revive" data-id="${a.id}">${esc(a.name)} 되살리기 (금화 ${g.adv.reviveCost(a)})</button> <button class="btn small" data-a="revivef" data-id="${a.id}" ${g.res.faith >= 40 ? '' : 'disabled'}>영력 40</button></div>`).join('');
    } else if (b.type === 'church') {
      const dead = g.adv.list.filter((a) => a.state === 'dead');
      extra += `<div>영력 ${Math.floor(g.res.faith)}/${g.faithMax()} · 열린 기적: ${g.miracles.list().map((m) => m.name).join(', ')}</div>`;
      extra += dead.map((a) => `<button class="btn small" data-a="revive" data-id="${a.id}">${esc(a.name)} 되살리기 (${g.adv.reviveCost(a)})</button>`).join('');
    }
    if (b.type === 'townhall') {
      extra += `<div class="muted">다음 단계: ${b.lv === 1 ? '길드·여관·상점·교회' : b.lv === 2 ? '모든 건물 3등급' : '-'}</div>`;
    }
    const up = u.cost ? `<button class="btn ${u.ok ? 'primary' : ''}" data-a="upgrade" ${u.ok ? '' : 'disabled'}>${b.lv + 1}등급으로 (${g.costText(u.cost)})</button>${u.why ? `<div class="muted">${u.why}</div>` : ''}` : '<div class="muted">최고 등급</div>';
    return `<h3>${d.name} <span class="muted">${b.lv}등급</span></h3>
      <div class="muted">${bdesc(g, b.type)}</div>
      <div>체력 ${Math.ceil(b.hp)}/${b.maxHp}</div>${extra}${b.done ? up : ''}`;
  }

  bountyOpts(x) {
    const g = this.g;
    const base = x.def.bounty;
    return [Math.round(base * 0.6), base, Math.round(base * 1.6)].map((r) => `<button class="btn small" data-a="bounty" data-s="${x.id}" data-r="${r}" ${g.res.gold >= r ? '' : 'disabled'}>${r}</button>`).join('');
  }

  settlePanel(x) {
    const g = this.g;
    const st = g.settlements;
    const guards = g.monsters.filter((m) => m.settle === x && m.role === 'guard');
    const cnt = {};
    for (const m of guards) cnt[m.type] = (cnt[m.type] || 0) + 1;
    const near = st.nearBuilding(x);
    let html = `<h3>${x.def.icon} ${x.def.name} <span class="muted">권장 Lv ${x.def.recLv}</span></h3>
      <div>세력 <span class="bar"><i style="width:${Math.round(x.power)}%;background:#ff7a5a"></i></span> ${Math.round(x.power)}/100 <span class="muted">(날마다 +${x.def.grow} 안팎)</span></div>
      <div>지키는 무리: ${Object.entries(cnt).map(([k, v]) => `${MONSTERS[k].name} ${v}`).join(', ') || '없음'} · ${x.def.name} 체력 ${Math.ceil(x.core.hp)}/${Math.ceil(x.core.maxHp)}${guards.length ? ' <span class="muted">(무리가 남아 있으면 단단함)</span>' : ''}</div>
      <div class="muted">밤마다 공격대를 보낸다(해질녘에 오는 길이 붉게 보임). 내 건물이 가까우면(26 안) 낮에도 덤빈다. 지금 가장 가까운 건물: ${Math.round(near)}.${x.def.spread ? ' 세력이 가득 차면 근처에 새 촌락을 세운다.' : ''} 무너뜨리면 옛 마을의 폐허가 드러난다.</div>`;
    if (x.bounty) {
      const b = x.bounty;
      html += `<div class="q">현상금 ${b.reward}금화 · ${b.state === 'recruit' ? `모집 중: ${b.party.map((a) => esc(a.name)).join(', ') || '아직 없음'}` : `토벌대: ${b.party.map((a) => esc(a.name)).join(', ')}`} ${b.state === 'recruit' ? `<button class="btn small" data-a="cancelb" data-s="${x.id}">거두기</button>` : ''}</div>`;
    } else if (g.get('guild')) html += `<div class="q"><b>현상금 걸기</b> <span class="muted">금액·실력·성격·세력을 보고 모험가가 스스로 나선다</span><div class="opts">${this.bountyOpts(x)}</div></div>`;
    else html += '<div class="muted">길드를 지으면 현상금을 걸 수 있습니다.</div>';
    return html;
  }

  ruinPanel(r) {
    const g = this.g;
    const cost = g.settlements.restoreCost(r);
    const ok = g.canAfford(cost) && g.phase === 'day';
    return `<h3>옛 마을의 ${BUILDINGS[r.type].name} <span class="muted">폐허</span></h3>
      <div class="muted">마물이 쫓아낸 사람들이 살던 자리. 되살리면 새로 짓는 값의 40%로 ${BUILDINGS[r.type].name}이 됩니다${r.type === 'house' ? '(둘레가 마을 영역이 됨)' : ''}. 영역 밖이어도 됩니다. 가끔 옛 사람의 기록이 나옵니다.</div>
      <button class="btn ${ok ? 'primary' : ''}" data-a="restore" data-id="${r.id}" ${ok ? '' : 'disabled'}>되살리기 (${g.costText(cost)})</button>${g.phase === 'night' ? '<div class="muted">밤에는 되살릴 수 없음</div>' : ''}`;
  }

  loreModal(text, lock) {
    const g = this.g;
    if (g.botUsed) return;
    const m = this.openModal(`<h2>옛 사람의 기록</h2><p class="lore">${esc(text)}</p><p class="muted">${esc(lock)}</p><div class="actions"><button class="btn primary" data-a="ok">닫기</button></div>`);
    m.querySelector('[data-a="ok"]').addEventListener('click', () => this.closeModal());
  }

  postButtons(d) {
    const g = this.g;
    const base = d.def.reward;
    const opts = [Math.round(base * 0.6), base, Math.round(base * 1.6)];
    return `<div class="q"><b>${d.def.name}</b> 공략 의뢰(권장 Lv ${d.def.recLv}) · 보상금을 걸면 모험가들이 금액·실력·성격을 보고 스스로 나섭니다
      <div class="opts">${opts.map((r) => `<button class="btn small" data-a="post" data-d="${d.i}" data-r="${r}" ${g.res.gold >= r ? '' : 'disabled'}>${r}금화</button>`).join('')}</div></div>`;
  }

  dungeonPanel(d) {
    const g = this.g;
    const q = g.dungeons.quest;
    let html = `<h3>${d.def.name}</h3><div>${g.dungeons.status(d)}</div>`;
    if (d.state === 'locked') html += g.p19 ? `<div class="muted">옛 마을 사람들과 모험가들이 목숨을 바쳐 건 잠금이다. 거점을 무너뜨리거나 폐허에서 옛 기록을 찾을 때마다 약해진다(${g.settlements.lockText()}). 다 약해지면 열리는 마지막 거점이다.</div>` : '<div class="muted">옛 마을 사람들과 모험가들이 목숨을 바쳐 건 잠금이다. 꽂힌 칼과 이름 새긴 비석이 남아 있다. 해가 갈수록 약해져, 약한 던전부터 풀린다.</div>';
    if (d.state === 'open') {
      html += `<div class="muted">밤마다 마물이 나와 마을로 간다. 방 ${d.rooms}개, 마지막 방에 우두머리. 우두머리가 쓰러지면 던전이 무너져 사라진다.</div>`;
      if (q?.d === d) html += `<div class="q">의뢰 보상 ${q.reward} · ${q.state === 'recruit' ? `모집 중: ${q.party.map((a) => esc(a.name)).join(', ') || '아직 없음'}` : q.state === 'travel' ? '공략대 이동 중' : '공략대가 안에 있다'}</div>`;
      else if (!q) html += g.get('guild') ? this.postButtons(d) : '<div class="muted">길드를 지으면 공략 의뢰를 낼 수 있습니다.</div>';
      if (d.scene) html += `<button class="btn primary" data-a="inside" data-d="${d.i}">던전 안 보기</button>`;
    }
    if (d.state === 'cleared') html += '<div class="muted">무너져 흙에 덮였다.</div>';
    return html;
  }

  // ---------- 머리 위 이름표 ----------
  updateLabels() {
    const g = this.g;
    const seen = new Set();
    const view = g.view;
    for (const a of g.adv.list) {
      if (a.state === 'gone') continue;
      const space = a.state === 'dead' ? 'world' : a.space;
      const inView = view.mode === 'world' ? space === 'world' : space === view.d;
      if (!inView || a.hidden) continue;
      seen.add(a.id);
      let l = this.labels.get(a.id);
      if (!l) {
        const el = document.createElement('div');
        el.className = 'lab18';
        el.dataset.id = a.id;
        el.addEventListener('click', () => { g.select({ kind: a.state === 'dead' ? 'grave' : 'adv', ref: a }); });
        this.el.labels.appendChild(el);
        l = { el, html: '' };
        this.labels.set(a.id, l);
      }
      const y = (space === 'world' ? g.hAt(a.pos.x, a.pos.z) : 0) + (a.state === 'dead' ? 1.1 : 2.1);
      const p = view.mode === 'world' ? g.world.project(new THREE.Vector3(a.pos.x, y, a.pos.z)) : g.dungeons.project(view.d, a.pos, y);
      if (!p.visible || p.x < -50 || p.y < -50 || p.x > g.world.width + 50 || p.y > g.world.height + 50) { l.el.style.display = 'none'; continue; }
      l.el.style.display = 'block';
      l.el.style.transform = `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0) translate(-50%, -100%)`;
      const goal = GOAL[a.state === 'dead' ? 'dead' : a.goal] || GOAL.idle;
      const hpR = a.state === 'dead' ? 0 : a.hp / a.maxHp;
      const sel = g.selected?.ref === a;
      const trt = a.bubble?.trait ? `<span class="trt">${esc(TRAITS[a.bubble.trait]?.name || a.bubble.trait)}</span>` : '';
      const line = sel && !a.bubble && a.mind && a.state !== 'dead' ? `<div class="why">${esc(this.mindLine(a))}</div>` : '';
      const html = `${a.bubble ? `<div class="bub">${trt}${esc(a.bubble.text)}</div>` : line}<div class="tag ${sel ? 'sel' : ''} ${a.blessT > 0 ? 'bless' : ''}"><span>${goal.icon}</span> ${esc(a.name)}</div>${a.state === 'dead' ? '' : `<div class="hpb"><i style="width:${Math.round(hpR * 100)}%"></i></div>`}`;
      if (l.html !== html) { l.el.innerHTML = html; l.html = html; }
    }
    if (g.p19 && view.mode === 'world') {
      for (const x of g.settlements.list) {
        if (x.state !== 'active') continue;
        const id = `S${x.id}`;
        seen.add(id);
        let l = this.labels.get(id);
        if (!l) {
          const el = document.createElement('div');
          el.className = 'lab18 slab';
          el.addEventListener('click', () => g.select({ kind: 'settle', ref: x }));
          this.el.labels.appendChild(el);
          l = { el, html: '' };
          this.labels.set(id, l);
        }
        const p = g.world.project(new THREE.Vector3(x.pos.x, g.hAt(x.pos.x, x.pos.z) + (x.type === 'fort' ? 6 : 4), x.pos.z));
        if (!p.visible || p.x < -80 || p.y < -50 || p.x > g.world.width + 80 || p.y > g.world.height + 50) { l.el.style.display = 'none'; continue; }
        l.el.style.display = 'block';
        l.el.style.transform = `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0) translate(-50%, -100%)`;
        const b = x.bounty;
        const html = `<div class="stag ${g.selected?.ref === x ? 'sel' : ''}">${x.def.icon} ${x.def.name}${b ? ` <span class="bt">⚑${b.reward}</span>` : ''}<div class="pw"><i style="width:${Math.round(x.power)}%"></i></div></div>`;
        if (l.html !== html) { l.el.innerHTML = html; l.html = html; }
      }
    }
    if (g.p19 && view.mode === 'world') this.updateRaidMarks(seen);
    for (const [id, l] of this.labels) if (!seen.has(id)) l.el.style.display = 'none';
  }

  label(id, cls, onClick) {
    let l = this.labels.get(id);
    if (!l) {
      const el = document.createElement('div');
      el.className = `lab18 ${cls}`;
      l = { el, html: '' };
      el.addEventListener('click', () => onClick(l));
      this.el.labels.appendChild(el);
      this.labels.set(id, l);
    }
    return l;
  }

  // P19: 공격대를 거점별로 묶어, 화면 밖이면 가장자리에 방향 표시(첫 판: "마물이 어디서 오는지 모르겠다").
  // 폐허 위에는 "되살리기" 표시(첫 판: "폐허는 어떻게 살리는지 모름").
  updateRaidMarks(seen) {
    const g = this.g;
    const W = g.world.width;
    const H = g.world.height;
    const groups = new Map();
    for (const m of g.monsters) {
      if (m.role !== 'night' || m.dead || !m.from) continue;
      const gr = groups.get(m.from) || { n: 0, x: 0, z: 0 };
      gr.n++; gr.x += m.pos.x; gr.z += m.pos.z;
      groups.set(m.from, gr);
    }
    const placed = [];
    for (const [sid, gr] of groups) {
      const st = g.settlements.list.find((x) => x.id === sid);
      const id = `R${sid}`;
      seen.add(id);
      const cx = gr.x / gr.n;
      const cz = gr.z / gr.n;
      const l = this.label(id, 'rmark', (lb) => { if (lb.at) { g.focus(lb.at); } });
      l.at = { x: cx, z: cz };
      const p = g.world.project(new THREE.Vector3(cx, g.hAt(cx, cz) + 1.5, cz));
      const on = p.visible && p.x > 30 && p.y > 70 && p.x < W - 30 && p.y < H - 30;
      let x = p.x;
      let y = p.y;
      let ang = 0;
      if (!on) {
        // 왼쪽(자원·명부)·오른쪽(거점 목록)·아래(소식판·짓기 막대) 패널을 피한 안쪽 사각형의 가장자리에 붙인다
        const L = Math.min(W * 0.3, 250);
        const R = W - Math.min(W * 0.3, 270);
        const T = 110;
        const B = H - Math.min(H * 0.3, 190);
        const mx = (L + R) / 2;
        const my = (T + B) / 2;
        let dx = p.x - mx;
        let dy = p.y - my;
        if (!p.visible) { dx = -dx; dy = -dy; }
        const k = Math.min((R - L) / 2 / Math.max(1e-3, Math.abs(dx)), (B - T) / 2 / Math.max(1e-3, Math.abs(dy)));
        x = mx + dx * k;
        y = my + dy * k;
        ang = Math.atan2(dy, dx);
        // 같은 쪽에서 오는 표시끼리 겹치지 않게 아래로 비킨다
        while (placed.some((q) => Math.abs(q.x - x) < 120 && Math.abs(q.y - y) < 24)) y += 26;
        placed.push({ x, y });
      }
      l.el.style.display = 'block';
      l.el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(-50%, -50%)`;
      const html = `<div class="rtag ${on ? '' : 'edge'}">${on ? '' : `<span class="ar" style="transform:rotate(${ang.toFixed(2)}rad)">➤</span>`}${st?.def.icon || '👹'} ${on ? '' : `${st?.def.name || ''} `}${gr.n}</div>`;
      if (l.html !== html) { l.el.innerHTML = html; l.html = html; }
    }
    for (const r of g.settlements.ruins) {
      const id = `U${r.id}`;
      const p = g.world.project(new THREE.Vector3(r.pos.x, g.hAt(r.pos.x, r.pos.z) + 1.8, r.pos.z));
      if (!p.visible || p.x < -40 || p.y < -40 || p.x > W + 40 || p.y > H + 40) continue;
      seen.add(id);
      const l = this.label(id, 'umark', () => g.select({ kind: 'ruin', ref: r }));
      l.el.style.display = 'block';
      l.el.style.transform = `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0) translate(-50%, -100%)`;
      const html = `<div class="utag ${g.selected?.ref === r ? 'sel' : ''}">🏚 ${BUILDINGS[r.type].name} 되살리기</div>`;
      if (l.html !== html) { l.el.innerHTML = html; l.html = html; }
    }
  }

  bubble() { /* 다음 프레임 이름표에 그려진다 */ }

  popText(pos, text, color, space = 'world') {
    const g = this.g;
    if (g.view.mode === 'world' ? space !== 'world' : space !== g.view.d) return;
    const p = space === 'world' ? g.world.project(new THREE.Vector3(pos.x, g.hAt(pos.x, pos.z) + 2.5, pos.z)) : g.dungeons.project(space, pos, 2.5);
    if (!p.visible) return;
    const el = document.createElement('div');
    el.className = 'pop18';
    el.textContent = text;
    el.style.color = color;
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    this.el.labels.appendChild(el);
    setTimeout(() => el.remove(), 1200);
  }

  toast(text) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = text;
    this.el.toasts.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  // ---------- 짓기 미리보기 ----------
  showGhost(type) {
    this.hideGhost();
    const g = this.g;
    const grp = new THREE.Group();
    const m = buildingModel(type, 1);
    m.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.5; o.castShadow = false; } });
    grp.add(m);
    grp.rotation.y = Math.PI / 4;
    const ring = ringMesh(BUILDINGS[type].r + 0.3, 0x6fe08a, 0.9);
    ring.rotation.z = 0;
    grp.add(ring);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.1;
    this.ghost = { grp, ring, type };
    g.scene.add(grp);
    // 마을 영역 표시
    const zone = new THREE.Group();
    for (const b of g.buildings) {
      const r = g.zoneR(b);
      if (r) {
        const z = ringMesh(r, 0x7fe9ff, 0.35);
        z.position.set(b.pos.x, g.hAt(b.pos.x, b.pos.z) + 0.2, b.pos.z);
        zone.add(z);
      }
    }
    this.zone = zone;
    g.scene.add(zone);
  }

  hideGhost() {
    if (this.ghost) { this.g.scene.remove(this.ghost.grp); this.ghost = null; }
    if (this.zone) { this.g.scene.remove(this.zone); this.zone = null; }
  }

  updateGhost() {
    const g = this.g;
    if (!this.ghost) return;
    const p = g.world.mouseGround;
    this.ghost.grp.position.set(p.x, g.hAt(p.x, p.z), p.z);
    const ok = g.placeOk(this.ghost.type, { x: p.x, z: p.z });
    this.ghost.ring.material.color.set(ok ? 0x6fe08a : 0xff5050);
  }

  // ---------- 기적 안내 ----------
  churchGuide() {
    if (this.churchShown) return;
    this.churchShown = true;
    const g = this.g;
    if (g.p19) {
      if (g.botUsed) return;
      const m = this.openModal(`
        <h2>교회를 지었습니다: 오늘의 축복</h2>
        <p>시민이 교회에서 기도하면 <b>영력</b>이 모입니다(왼쪽 위). 이번 판에는 밤의 기적이 없습니다.</p>
        <ul class="howto">
          <li>낮에 교회를 눌러 <b>오늘의 축복</b>을 하나 고릅니다(영력 25, 새벽에 사라짐). ${BLESSINGS.map((x) => `<b>${x.name}</b>: ${x.desc}`).join(' · ')}</li>
          <li>쓰러진 모험가는 금화 또는 영력 40으로 되살릴 수 있습니다.</li>
        </ul>
        <div class="actions"><button class="btn primary" data-a="ok">알겠다</button></div>`);
      m.querySelector('[data-a="ok"]').addEventListener('click', () => this.closeModal());
      return;
    }
    const m = this.openModal(`
      <h2>교회를 지었습니다: 밤의 기적</h2>
      <p>시민이 교회에서 기도하면 <b>영력</b>이 모입니다(왼쪽 위). 몸이 없는 그대가 마을에 손을 쓸 수 있는 유일한 길입니다.</p>
      <ul class="howto">
        <li><b>밤에만</b> 화면 아래에 기적 버튼이 나옵니다. 숫자키 <b>1~6</b> 또는 버튼을 누르고, 바닥(축복은 모험가, 부활은 무덤)을 클릭합니다.</li>
        <li>${MIRACLES.filter((x) => x.church === 1).map((x) => `<b>${x.key} ${x.name}</b>: ${x.desc}`).join('<br>')}</li>
        <li>교회 등급을 올리면 수호의 결계·용기의 종(2등급), 부활(3등급)이 열리고 영력도 더 모입니다.</li>
        <li>던전 안을 보고 있을 때도 그 안에서 기적을 쓸 수 있습니다.</li>
      </ul>
      <div class="actions"><button class="btn primary" data-a="ok">알겠다</button></div>`);
    m.querySelector('[data-a="ok"]').addEventListener('click', () => this.closeModal());
    g.logEvent('churchGuide');
  }

  nightGuide() {
    const g = this.g;
    this.nightN = (this.nightN || 0) + 1;
    if (g.p19) { if (this.nightN <= 3) this.toast('밤입니다 · 모험가와 망루가 지킵니다. 붉은 선이 공격대가 오는 길'); return; }
    if (!g.get('church')) { if (this.nightN <= 4) this.toast('밤입니다 · 교회를 지으면 밤에 기적을 쓸 수 있습니다'); return; }
    const usable = g.miracles.list().filter((m) => g.miracles.state(m).ok);
    this.toast(usable.length ? `밤입니다 · 기적 ${usable.map((m) => `${m.key} ${m.name}`).join(', ')}` : '밤입니다 · 영력이 모자라 기적을 쓸 수 없습니다');
  }

  // ---------- 안내 ----------
  intro() {
    const g = this.g;
    if (g.p19) { this.intro19(); return; }
    const m = this.openModal(`
      <div class="muted">${g.proto.hypothesis} · ${g.proto.title}</div>
      <h2>시험: 무너진 마을을 다시 세워라</h2>
      <p>이 마을의 옛 사람들과 모험가들은 목숨을 바쳐 던전의 입구를 잠갔다. 그러나 이미 밖으로 나와 있던 마물을 막을 사람이 남지 않아 마을은 무너졌다.</p>
      <p>신의 대리인은 말했다. <b>"몸이 없는 그대가 직접 싸울 수는 없다. 사람들이 모여들고 스스로 지켜 내는 마을을 세워라. 이 땅의 던전을 모두 없애면 시험은 끝난다."</b></p>
      <ul class="howto">
        <li><b>낮</b>: 아래 버튼으로 집·벌목소·채석장·농장·망루를 짓습니다. 시민이 알아서 일합니다(일자리가 없는 시민은 맨손으로 나무·돌을 캐서 회관으로 나르고, 벌목소·채석장이 있으면 더 많이 캡니다). 회관을 2단계로 올리면 길드·여관·상점·교회가 열립니다.</li>
        <li><b>모험가</b>: 길드와 여관이 있으면 찾아옵니다. 조종하지 않습니다. 사냥해서 전리품을 상점에 팔고(세금), 장비를 사서 강해집니다. 이름표를 누르면 성격·기억·속마음이 보입니다.</li>
        <li><b>던전</b>: 잠금은 며칠 뒤 풀립니다. 열리면 밤마다 마물이 나옵니다. 길드에서 보상금을 걸면 모험가가 공략대를 짜서 들어갑니다. 던전을 누르면 안을 볼 수 있습니다.</li>
        <li><b>밤</b>: 짓지 못합니다. 교회에 모인 영력으로 기적(1~6)을 내립니다.</li>
        <li>회관이 무너지면 시험은 끝납니다(다시 할 수 없음). WASD 이동 · 휠 확대 · 낮에 1~9 건물 고르기 · N 밤 부르기 · F 배속 · Esc 취소</li>
      </ul>
      <div class="actions"><button class="btn primary" data-a="go">시험을 받는다</button></div>
    `);
    m.querySelector('[data-a="go"]').addEventListener('click', () => { sfx.unlock?.(); this.closeModal(); });
  }

  intro19() {
    const g = this.g;
    const m = this.openModal(`
      <div class="muted">${g.proto.hypothesis} · ${g.proto.title}</div>
      <h2>시험: 마물 거점을 밀어내고 마을을 넓혀라</h2>
      <p>옛 사람들은 목숨으로 던전을 잠갔지만, 밖에 남은 마물이 굴과 촌락과 요새를 세웠다. 마을은 그렇게 무너졌다.</p>
      <p>신의 대리인: <b>"이 땅의 거점을 모두 무너뜨려라. 거점이 줄면 던전의 잠금이 약해진다. 마지막은 던전이다."</b></p>
      <ul class="howto">
        <li><b>넓히기</b>: 집(둘레 8)과 <b>전초 망루</b>(둘레 12)로 마을 영역(푸른 원)을 넓힙니다. 산맥 고리 밖에도 지을 수 있고, 마을 중심에서 멀수록 비쌉니다. 시민은 <b>영역 안의</b> 나무·돌만 캡니다(<b>흐리게 보이는</b> 나무·바위는 영역 밖이라 못 캠). 거점 둘레 들판에 자원이 많습니다.</li>
        <li><b>거점</b>(🐺 늑대 굴 · ⛺ 고블린 촌락 · 🏯 오크 요새): 날마다 세력이 오르고, 해질녘마다 공격대를 보냅니다(오는 길이 <b>붉은 선</b>). 거점 가까이(26 안) 지으면 낮에도 덤빕니다. 오래 둔 촌락은 새 촌락을 세웁니다.</li>
        <li><b>현상금</b>: 길드에서(또는 거점을 눌러) 거점마다 금액을 겁니다. 모험가가 금액·실력·성격·거점 세력을 보고 스스로 토벌대를 짭니다. 무너진 거점 자리에는 <b>폐허</b>(🏚 표시)가 드러나고, 눌러서 40% 값에 되살립니다.</li>
        <li><b>건물마다 고르기</b>: 상점 세율, 길드 모집 공고, 교회 오늘의 축복(영력).</li>
        <li><b>밤</b>(50초)은 짧고, 기적이 없습니다. 지켜봅니다. 회관이 무너지면 시험은 끝납니다.</li>
        <li><b>1~9·0·-</b> 건물 고르기(짓기 막대 왼쪽 위 숫자) · <b>M</b> 큰 지도 · WASD 이동 · 휠 확대 · N 밤 부르기 · F 배속 · Esc 취소 · 오른쪽 위 "끝내고 설문"</li>
      </ul>
      <div class="actions"><button class="btn primary" data-a="go">시험을 받는다</button></div>`);
    m.querySelector('[data-a="go"]').addEventListener('click', () => { sfx.unlock?.(); this.closeModal(); });
  }

  help() {
    if (this.g.p19) { this.intro19(); return; }
    const m = this.openModal(`
      <h2>도움말</h2>
      <ul class="howto">
        <li>건물을 누르면 등급 올리기와 정보가 나옵니다. 회관 2단계 = 길드·여관·상점·교회, 3단계 = 모든 건물 3등급.</li>
        <li>다른 건물은 마을 영역(회관·집 둘레의 푸른 원) 안에만 지을 수 있습니다. 집을 지으면 영역이 넓어집니다.</li>
        <li>모험가 수는 여관 방 수까지입니다. 새벽마다 모험가 한 명당 일당 3금화를 줍니다. 벌이가 없거나 무섭거나 일당이 밀리면 떠납니다.</li>
        <li>상점: 전리품 판매의 25%가 세금, 장비·물약 값의 절반이 마을 몫입니다. 등급을 올리면 더 좋은 장비를 팝니다.</li>
        <li>쓰러진 모험가는 무덤이 됩니다. 정해진 시간 안에 교회에서 금화로, 또는 밤에 부활 기적으로 되살릴 수 있습니다.</li>
        <li>던전 공략: 길드나 던전을 눌러 보상금을 겁니다. 정리한 방은 공략대가 물러나도 그대로 남습니다.</li>
      </ul>
      <div class="actions"><button class="btn primary" data-a="ok">닫기</button></div>`);
    m.querySelector('[data-a="ok"]').addEventListener('click', () => this.closeModal());
  }

  openModal(html) {
    this.closeModal();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal v18m">${html}</div>`;
    this.g.root.appendChild(back);
    this.modal = back;
    this.g.paused = true;
    return back.querySelector('.modal');
  }

  closeModal() {
    if (!this.modal) return;
    this.modal.remove();
    this.modal = null;
    this.g.paused = false;
  }

  // ---------- 결과와 설문 ----------
  summary() {
    const g = this.g;
    const s = g.stats;
    const advs = g.adv.list;
    const best = [...advs].sort((a, b) => b.kills - a.kills)[0];
    return {
      result: g.result, time: Math.round(g.t), days: g.day, nights: g.nightCount,
      dungeonsCleared: g.dungeons.list.filter((d) => d.state === 'cleared').length, dungeons: g.dungeons.list.length,
      advArrived: s.advArrived, advMax: s.maxAdv, advDied: s.advDied, advRevived: s.advRevived, advLost: s.advLost, advLeft: s.advLeft,
      quests: s.quests, questFails: s.questFails, miracles: s.miracles, miracleTotal: Object.values(s.miracles).reduce((a, b) => a + b, 0),
      taxes: Math.round(s.taxes), wages: s.wages, sales: s.sales, gearSold: s.gearSold, kills: s.kills, buildingsLost: s.lost, built: s.built,
      nightDamage: s.nightDamage, daySkips: s.daySkips, starved: s.starved, dayLog: s.days, speedUsed: g.speed,
      townhallLv: g.maxTier || g.tier(), citizens: g.citizens.length, advViews: s.advViews || 0,
      traitMoments: advs.reduce((q, a) => q + (a.traitMoments || 0), 0),
      ...(g.p19 ? {
        settlements: g.settlements.list.length, settleCleared: (s.settleCleared || []).length, settleLog: s.settleCleared || [], newVillages: s.newVillages || 0,
        zoneX: Math.round((g.zoneArea() / Math.max(1, s.zoneStart)) * 10) / 10, bounties: s.bounties || 0, bountyFails: s.bountyFails || 0,
        decisions: s.decisions || 0, blessings: s.blessings || 0, taxRate: g.taxRate, recruit: g.recruitCls, ruinsRestored: s.ruinsRestored || 0, lore: s.lore || 0,
        nearBuilds: s.nearBuilds || 0, skirmishes: s.skirmishes || 0, mapViews: s.mapViews || 0,
      } : {}),
      advs: advs.map((a) => ({ name: a.name, cls: a.cls, lv: a.lv, traits: a.traits, kills: a.kills, state: a.state === 'alive' ? (a.goal === 'leave' ? 'leaving' : 'alive') : a.state, memory: a.memory.slice(0, 3) })),
      best: best ? { name: best.name, cls: best.cls, lv: best.lv, kills: best.kills } : null,
    };
  }

  openSummary(result) {
    const g = this.g;
    const s = this.summary();
    const win = result === 'victory';
    const rows = [
      ['결과', win ? '시험 통과' : result === 'quit' ? '중간에 끝냄' : '회관이 무너짐 (게임 끝)'],
      ['걸린 시간 · 날', `${Math.floor(s.time / 60)}분 · ${s.days}일 (밤 ${s.nights})`],
      ['없앤 던전', `${s.dungeonsCleared}/${s.dungeons}`],
      ['모험가: 찾아옴 · 최대 · 쓰러짐 · 되살림 · 잃음 · 떠남', `${s.advArrived} · ${s.advMax} · ${s.advDied} · ${s.advRevived} · ${s.advLost} · ${s.advLeft}`],
      ['공략 의뢰 · 물러남', `${s.quests} · ${s.questFails}`],
      ...(g.p19 ? [
        ['무너뜨린 거점 · 새로 생긴 촌락', `${s.settleCleared}/${s.settlements} · ${s.newVillages}`],
        ['영역 넓이(처음 대비)', `×${s.zoneX}`],
        ['현상금 · 물러남', `${s.bounties} · ${s.bountyFails}`],
        ['세율·공고·축복을 바꾼 횟수', `${s.decisions}`],
        ['되살린 폐허 · 찾은 기록', `${s.ruinsRestored} · ${s.lore}`],
      ] : []),
      ...(g.p19 ? [] : [['쓴 기적', Object.entries(s.miracles).map(([k, v]) => `${MIRACLES.find((m) => m.id === k)?.name} ${v}`).join(', ') || '-']]),
      ['세금·이문 · 준 일당', `${s.taxes} · ${s.wages}`],
      ['밤마다 받은 피해', s.nightDamage.join(' / ') || '-'],
      ['가장 활약한 모험가', s.best ? `${s.best.name}(${CLASSES[s.best.cls].name} Lv ${s.best.lv}, 처치 ${s.best.kills})` : '-'],
    ];
    const checks = (g.proto.checks || []).map((c) => { const [v, ok] = c.eval(s); return `<div class="${ok ? 'ok' : 'ng'}">${ok ? '●' : '○'} ${c.label} — ${v}</div>`; }).join('');
    const qs = g.questions.map((q, i) => `<div class="q">${q}<div class="scale">${[1, 2, 3, 4, 5].map((v) => `<label><input type="radio" name="q${i}" value="${v}"><span>${v}</span></label>`).join('')}</div></div>`).join('');
    const m = this.openModal(`
      <h2>${win ? '시험 통과' : result === 'quit' ? '중간에 끝냄' : '시험 실패'}</h2>
      <div class="muted">${win ? '신의 대리인: "그대의 마을은 그대 없이도 스스로를 지켰다."' : result === 'quit' ? '설문을 남겨 주세요.' : '신의 대리인: "마을이 무너졌다. 시험은 여기까지다."'}</div>
      <div class="grid2">
        <div>
          <table class="stats">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
          <div class="checks"><b>판정 참고(자동)</b>${checks}</div>
        </div>
        <div>
          <b>설문 (1 전혀 아니다 ~ 5 매우 그렇다)</b>
          ${qs}
          <div class="q">메모<textarea data-k="memo" placeholder="${g.proto.memoHint || ''}"></textarea></div>
        </div>
      </div>
      <div class="actions">
        <span class="muted filestate" data-k="filestate"></span>
        <button class="btn" data-a="json">JSON 내려받기</button>
        <button class="btn" data-a="restart">새 게임</button>
        <button class="btn primary" data-a="save">저장하고 허브로</button>
      </div>`);
    const answers = () => ({
      ratings: g.questions.map((_, i) => Number(m.querySelector(`input[name="q${i}"]:checked`)?.value || 0)),
      memo: m.querySelector('[data-k="memo"]').value,
    });
    const endedAt = new Date().toISOString();
    const record = () => ({
      proto: g.protoId, hypothesis: g.proto.hypothesis, variant: g.variant || '', date: endedAt, ...(g.botUsed ? { bot: true } : {}),
      summary: s, answers: answers(), params: g.p,
      state: { res: g.res, buildings: g.buildings.reduce((o, b) => ({ ...o, [b.type]: (o[b.type] || 0) + 1 }), {}), citizens: g.citizens.length },
      log: { events: g.log },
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
