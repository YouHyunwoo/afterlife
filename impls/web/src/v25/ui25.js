import { UI24 } from '../v24/ui24.js';
import { UI21 } from '../v21/ui21.js';
import { RES, JOBS, BUILD, LIGHT, DAY } from '../v21/content21.js';
import { level } from '../v21/rise22.js';
import { MENU25, STAGES, SOLDIER25, Z25 } from './content25.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const costChips = (c = {}) => Object.entries(c).filter(([, v]) => v).map(([k, v]) => `<span class="cc">${RES[k].icon}${v}</span>`).join('');
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// P25 화면: 스테이지·날 HUD · 영역 편집 안내 · 건물 줄(🔒) · 깃발 · 소굴 · 소개
export class UI25 extends UI24 {
  constructor(g) {
    super(g);
    this.root.classList.add('v25');
    this.queueName = '건설 큐';
  }

  // 게임 시간(초) → 화면에 보이는 실제 초(기본 템포만큼 나눈다)
  sec(x) {
    return Math.ceil(x / (this.g.tempo || 1));
  }

  // ---------- 떠오르는 글자(✨ 에테론 등) ----------
  popAt(pos, text, cls = '') {
    if (!pos) return;
    const el = document.createElement('div');
    el.className = `pop25 ${cls}`;
    el.textContent = text;
    this.root.appendChild(el);
    this.pops ||= [];
    this.pops.push({ el, pos: { x: pos.x, z: pos.z }, t: 0, life: cls.includes('big') ? 2.2 : 1.3 });
    if (this.pops.length > 40) this.pops.shift().el.remove();
    this.placePop(this.pops[this.pops.length - 1]);
  }

  placePop(p) {
    const s = this.g.flagScreen({ pos: p.pos });
    const k = p.t / p.life;
    p.el.style.left = `${s.x}px`;
    p.el.style.top = `${s.y - 40 - k * 46}px`;
    p.el.style.opacity = String(k < 0.7 ? 1 : Math.max(0, 1 - (k - 0.7) / 0.3));
  }

  flashManor(text) { if (this.g.manor) this.popAt(this.g.manor.pos, text, 'eter big'); }

  // 얻은 에테론 합(최근 3초): HUD ✨ 옆에 +N
  eterGain(n) {
    const now = performance.now();
    this.eterRecent = (this.eterRecent || []).filter((e) => now - e.t < 3000);
    this.eterRecent.push({ n, t: now });
  }

  eterUp() {
    const now = performance.now();
    const s = (this.eterRecent || []).filter((e) => now - e.t < 3000).reduce((a, e) => a + e.n, 0);
    return s > 0 ? ` <i class="eterup25">+${s}</i>` : '';
  }

  frame(dt) {
    super.frame(dt);
    if (!this.pops?.length) return;
    for (const p of this.pops) { p.t += dt; this.placePop(p); }
    for (const p of this.pops.filter((q) => q.t >= q.life)) p.el.remove();
    this.pops = this.pops.filter((q) => q.t < q.life);
  }

  onClick(e) {
    UI21.prototype.onClick.call(this, e);
    const a = e.target.closest('[data-a]');
    if (!a || a.closest('.modal-back')) return;
    const g = this.g;
    const act = a.dataset.a;
    if (act === 'edit') g.enterEdit();
    if (act === 'edone') g.exitEdit(true);
    if (act === 'ecancel') g.exitEdit(false);
    if (act === 'bminus') g.brush(-1);
    if (act === 'bplus') g.brush(1);
    if (act === 'fpull') g.army.pull();
    if (act === 'repairq') { const b = g.selected?.ref; if (b) g.queueRepair(b); }
    if (act === 'cfocus') { const c = g.people.list.find((o) => o.id === Number(a.dataset.id)); if (c) g.focus(c.pos); }
    if (act === 'lfocus') { const d = g.wild.dens.find((o) => o.id === Number(a.dataset.id)); if (d) { g.focus(d.pos); g.select({ kind: 'den', ref: d }); } }
  }

  intro() {
    this.$('guide').innerHTML = '';
    const g = this.g;
    if (g.botUsed) return;
    if (g.rise && g.rise.attempt > 1 && !g.stageI) return;
    const st = g.stage;
    const card = (icon, title, lines) => `<div class="ic20"><div class="ii">${icon}</div><div><b>${title}</b>${lines.map((l) => `<div class="il">${l}</div>`).join('')}</div></div>`;
    const steps = STAGES.map((s, i) => `<span class="${i === g.stageI ? 'on' : i < g.stageI ? 'done' : ''}">${s.icon} ${s.name} · ${s.days}일</span>`).join('<i>→</i>');
    const first = !g.stageI;
    const m = this.openModal(`
      <h2>${st.icon} ${g.stageI + 1}번째 지역 · ${st.name}</h2>
      <div class="stages25">${steps}</div>
      <div class="muted"><b>${st.days}일째</b> 해 질 녘에 <b>${st.boss.icon} ${st.boss.name}</b>(이) 온다 · 쓰러뜨리면 클리어 → 다음 지역. <b>${st.trait.text}</b>. 적 ${st.foe.icon}${st.foe.name} / ${st.elite.icon}${st.elite.name}은 지도 가장자리 <b>길목 ${st.gates}곳</b>(🔻)에서 오고, 가끔 ${st.lair.icon}${st.lair.name}(이) 생겨 무리를 보낸다.</div>
      ${first ? `<div class="intro20">
        ${card('🗺', '영역 칠하기', ['오른쪽 끌기 → 🗺 영역 편집 (또는 E)', '왼쪽 끌기 칠하기 · 오른쪽 끌기 지우기', `넓이는 ${g.terr.quota()}칸으로 정해짐(강화로 +)`, '산지 · 소굴 25m 안은 못 칠함 · 편집 중 멈춤'])}
        ${card('🏠', '마을이 알아서', [`영역 ${Z25.cellsPerHouse}칸마다 🏠 집 1채`, '🚧 울타리는 영역 둘레를 따라 다시 침', '영역 밖이 된 건물은 헐고 안에 다시 지음'])}
        ${card('🚩', '깃발 하나', ['병영을 지은 뒤 땅을 <b>오른쪽 클릭</b> = 깃발', '병사 전부가 행군 · 가는 길의 적과 싸움', '깃발을 오른쪽 클릭 = 뽑기(영주관 곁으로)'])}
        ${card('🛡', '병력 수', ['🛡 영주관 깃발을 <b>오른쪽으로 끌어</b> 다이얼', '덜 급한 일꾼부터 병사가 됨', '쉬면 천천히 낫고 · 체력 0이면 바로 죽음'])}
        ${card(st.lair.icon, '소굴', ['2일째부터 하루 반마다 생김(최대 3)', `${this.sec(g.p.lairEvery ?? 30)}초마다 무리를 마을로 보냄`, '깃발을 곁(6m)에 꽂으면 친다 · 무너뜨리면 🪵🪨✨'])}
        ${card('🏰', '중세 건물', ['🗼 망루 · 🛡 병영은 처음부터', '⛪ 교회 · ⚒ 대장간 · 🍺 여관 · 🪚 제재소는 🔒', '🏕 강화 트리에서 연다'])}
        ${card('↺', '무너지면', ['✨ 강화하고 같은 땅에서 다시', '강화·✨은 다음 지역에도 남음'])}
        ${card('⌨', '조작', ['오른쪽 끌기 = 메뉴(🗺 · 🚩 · 🔨) · 건물 오른쪽 클릭 = 🔧 수리', '1~6 짓기 · E 영역 · M 지도 · F 배속 · Space 멈춤'])}
      </div>` : `<div class="muted mt">세기 ×${st.k} · 하루 ${this.sec(DAY)}초. 강화는 그대로 남았다.</div>`}
      <div class="actions"><button class="btn primary" data-a="ok">시작</button></div>`);
    m.querySelector('[data-a="ok"]').addEventListener('click', () => this.closeModal());
  }

  placeGuide(type) {
    const G = this.$('guide');
    if (this.g.editing) return;
    if (!type) { G.innerHTML = ''; G.classList.remove('on21'); return; }
    const d = BUILD[type];
    G.classList.add('on21');
    G.innerHTML = `<div class="gbox pg21"><b>${d.icon} ${d.name} 놓기</b><div class="pk">🖱 왼쪽 클릭으로 놓기 · ⇧ Shift+클릭 = 계속 놓기</div><div class="pk muted">🔵 놓을 수 있음 · 🔴 안 됨 (마을 영역 안에만)</div><div class="pb21"><button class="btn small" data-a="pauto">🎲 마을이 고름 (Enter)</button><button class="btn small" data-a="pcancel">✕ 그만 (오른쪽 클릭 · Esc)</button></div></div>`;
  }

  editGuide() {
    const g = this.g;
    const G = this.$('guide');
    const E = g.editing;
    if (!E) { G.innerHTML = ''; G.classList.remove('on21'); return; }
    const tr = g.terr;
    const used = tr.count(tr.edit);
    const q = tr.quota();
    G.classList.add('on21');
    G.innerHTML = `<div class="gbox edit25"><b>🗺 마을 영역 편집 <span class="muted small">(멈춤)</span></b>
      <div class="cells25"><span class="bar"><i style="width:${Math.min(100, (used / q) * 100)}%;background:${used >= q ? '#e8a05a' : '#ffd66e'}"></i></span><b>${used} / ${q}칸</b></div>
      <div class="pk">🖱 왼쪽 끌기 = 칠하기 · 오른쪽 끌기 = 지우기 · 🟥 산지·지도 끝·소굴 25m 안</div>
      <div class="pk muted">영주관과 이어진 덩어리만 남는다 · 밖이 된 건물은 헐고 안에 다시 짓는다</div>
      <div class="pb21"><button class="btn small" data-a="bminus">[ 붓 −</button><span class="chip">붓 ${E.brush}</span><button class="btn small" data-a="bplus">붓 + ]</button><button class="btn small" data-a="ecancel">✕ 취소 (Esc)</button><button class="btn small primary" data-a="edone">✔ 완료 (Enter)</button></div></div>`;
  }

  renderHud() {
    const g = this.g;
    if (!g.started) { this.$('hud').innerHTML = ''; return; }
    const A = g.army;
    const W = g.wild;
    const s = g.people.summary();
    const tod = g.tod;
    const dark = tod >= LIGHT;
    const left = dark ? DAY - tod : LIGHT - tod;
    const P = g.people;
    const st = g.stage;
    const t = (icon, v, tip, cls = '') => `<div class="ht ${cls}" title="${tip}"><span>${icon}</span><b>${v}</b></div>`;
    const lack = ['wood', 'stone'].filter((k) => P.need[k] > 0).map((k) => `${RES[k].icon}${Math.ceil(P.need[k])}`).join(' ');
    const raid = W.wolves.filter((w) => w.state === 'raid').length;
    const days = g.p.daysToWin;
    const nl = W.nextLairIn();
    const armyRow = A.opened
      ? `<div class="army24"><b>🛡 병력 ${A.total()}${A.target !== A.total() ? `→${A.target}` : ''}</b><span>/ 최대 ${A.maxTotal()}</span><span>${A.field ? `🚩 행군 중${A.field.fighting ? ' <b class="bad">⚔</b>' : ''}` : '🏛 영주관 곁'}</span></div>`
      : `<div class="army24 muted">🛡 병영을 지으면 병력을 정할 수 있다 (🪵${BUILD.barracks.cost.wood} 🪨${BUILD.barracks.cost.stone})</div>`;
    this.$('hud').innerHTML = `
      <div class="hrow"><b>${st.icon} ${st.name}</b><span class="chip day25" title="이 날 해 질 녘에 보스가 온다 · 쓰러뜨리면 클리어">📅 ${g.day} / ${days}일${g.day >= days ? ' · 👑' : ''}</span><span class="chip ${dark ? 'bad' : ''}">${dark ? '🌙' : '☀'} ${this.sec(left)}초</span>${g.paused && !this.modal && !g.editing ? '<span class="chip bad">⏸</span>' : ''}</div>
      ${W.boss ? `<div class="boss25"><b>${W.boss.icon} ${esc(W.boss.name)}</b><span class="bar"><i style="width:${Math.max(0, (W.boss.hp / W.boss.maxHp) * 100)}%"></i></span><em>${Math.ceil(W.boss.hp)}/${W.boss.maxHp}</em></div>` : ''}
      <div class="prog25"><i style="width:${Math.min(100, ((g.day - 1 + tod / DAY) / days) * 100)}%"></i></div>
      <div class="hgrid">
        ${t('🪵', Math.floor(g.stock.wood), '영주관 창고의 나무', 'wood')}
        ${t('🪨', Math.floor(g.stock.stone), '영주관 창고의 돌', 'stone')}
        ${t('👥', `${s.pop}<small>/${s.beds}🛏</small>`, '시민 / 잠자리')}
        ${t('🏛', Math.ceil(g.manor.hp), `영주관 체력 /${g.manor.maxHp}`, g.manor.hp < g.manor.maxHp * 0.5 ? 'bad' : '')}
        ${t('🗺', `${g.terr.count()}<small>/${g.terr.quota()}</small>`, '마을 영역 칸 / 칠할 수 있는 넓이')}
        ${t(st.foe.icon, W.wolves.length, `적 · 쳐들어오는 중 ${raid}`, raid ? 'bad' : '')}
        ${t('🚧', g.fence.segs.length ? `${g.fence.segs.filter((q) => q.built && q.hp > 0).length}/${g.fence.segs.length}` : '-', '울타리 칸(서 있는/전체)')}
        ${t(st.lair.icon, W.dens.length, '소굴(무너뜨리면 보상)', W.dens.length ? 'bad' : '')}
      </div>
      <div class="jobs21">${['wood', 'stone', 'build', 'soldier'].map((k) => `<span class="jb"><i>${JOBS[k].icon}</i>${JOBS[k].name} <b>${s.jobs[k]}</b></span>`).join('')}</div>
      ${armyRow}
      <div class="hst rise22"><b>✨ ${g.rise ? g.rise.S.eteron : 0}</b>${this.eterUp()} · ${dark ? `🌙 다음 밤 무리 ${this.sec(W.darkT)}초 · ${st.foe.icon}${W.packSize(false) + 1}${W.darkPacks % 2 === 1 ? ` + ${st.elite.icon}` : ''}` : (W.calm?.() ? (W.calm().kind === 'quiet' ? `<b class="good">🕊 고요한 낮</b> · 밤까지 ${this.sec(W.calm().left)}초` : `<b class="good">☕ 정비</b> ${this.sec(W.calm().left)}초`) : `☀ 다음 무리 ${this.sec(W.nextPackIn())}초 · ${st.foe.icon}${W.packSize(false)}`)} · ${nl == null ? `${st.lair.icon} 소굴 가득` : `${st.lair.icon} 새 소굴 ${this.sec(nl)}초`}${g.rise ? ` · ↺ ${g.rise.attempt}번째` : ''}</div>
      ${W.dens.length ? `<div class="lairs25">${W.dens.map((d) => `<span class="chip" data-a="lfocus" data-id="${d.id}">${d.icon} ${esc(d.name)} ${Math.round(dist(d.pos, g.manor.pos))}m</span>`).join('')}</div>` : ''}
      <div class="hst ${lack ? '' : 'muted'}">${lack ? `⚠ 큐에 모자람 ${lack} → 캐러 감` : '✔ 모자란 재료 없음'}</div>`;
  }

  renderBar(force = false) {
    const g = this.g;
    const B = this.$('bar');
    if (!g.started) { B.innerHTML = ''; return; }
    const key = `${g.placing}|${g.queue.map((q) => q.type).join(',')}|${g.buildings.map((b) => b.type + b.ruined).join(',')}|${Math.floor(g.stock.wood / 5)}|${Math.floor(g.stock.stone / 5)}`;
    if (!force && key === this.barKey) return;
    this.barKey = key;
    const items = MENU25.map((t, i) => {
      const d = BUILD[t];
      const locked = d.lock && !level(d.lock);
      const n = g.buildings.filter((b) => b.type === t && b.done && !b.ruined).length;
      const inQ = g.queue.filter((q) => q.type === t).length;
      const lock = locked || (d.unique && (g.buildings.some((b) => b.type === t) || inQ));
      return `<button class="bb ${lock ? 'lock' : ''} ${g.placing === t ? 'on' : ''}" data-a="build" data-t="${t}" title="${esc(d.desc)}"><span class="hk">${i + 1}</span><span class="bi">${locked ? '🔒' : d.icon}</span><span class="bn">${d.name}${t === "tower" ? ` <small>${g.towerCount()}/${g.towerMax()}</small>` : n ? ` <small>×${n}</small>` : ''}${inQ ? ` <small class="q">📋${inQ}</small>` : ''}</span><span class="bc">${locked ? '<span class="cc">강화로 열기</span>' : costChips(g.costOf(t))}</span></button>`;
    }).join('');
    B.innerHTML = `<div class="bt">🖱 땅 오른쪽 클릭 = 🚩 깃발 · 건물·잔해 오른쪽 클릭 = 🔧 수리 · 오른쪽 끌기 = 메뉴(🗺 영역 · 🚩 · 🔨) · 🏠🚧는 마을이 알아서</div><div class="bbs"><button class="bb" data-a="edit" title="마을 영역 편집(E)"><span class="hk">E</span><span class="bi">🗺</span><span class="bn">영역</span><span class="bc"><span class="cc">${g.terr.count()}/${g.terr.quota()}</span></span></button><span class="sep"></span>${items}</div>`;
  }

  renderSelection() {
    const g = this.g;
    const s = g.selected;
    const S = this.$('sel');
    if (s?.kind === 'flag') {
      if (!g.army.flags.includes(s.ref)) { g.select(null); return; }
      S.style.display = 'block';
      S.innerHTML = `<button class="x" data-a="x">✕</button>${this.flagPanel(s.ref)}`;
      return;
    }
    if (s?.kind === 'den') {
      const d = s.ref;
      if (!g.wild.dens.includes(d)) { g.select(null); return; }
      S.style.display = 'block';
      const I = g.army.lairInfo(d);
      const R = g.wild.reward();
      S.innerHTML = `<button class="x" data-a="x">✕</button><h3>${d.icon} ${esc(d.name)}</h3><div>${this.bar(d.hp, d.maxHp, '#e0605a')} ${Math.ceil(d.hp)}/${d.maxHp}</div>
        <div class="mt">${g.stage.foe.icon} 지킴 ×${I.n}${I.e ? ` · ${g.stage.elite.icon} ${I.e}` : ''} · 필요 약 <b>${I.need}</b>명 · 다음 무리 ${this.sec(d.sendT)}초</div>
        <div class="mt">보상 🪵${R.wood} 🪨${R.stone} ✨${R.eteron}</div>
        <div class="muted mt">깃발을 곁(${Z25.flagReach}m)에 꽂으면 병사가 친다. 둘레 ${Z25.lairThreat}m는 영역으로 칠할 수 없다.</div>`;
      return;
    }
    if (s?.kind === 'wolf') {
      const w = s.ref;
      if (!g.wild.wolves.includes(w)) { g.select(null); return; }
      S.style.display = 'block';
      S.innerHTML = `<button class="x" data-a="x">✕</button><h3>${w.icon || '🐺'} ${esc(w.name || '적')}</h3><div>${this.bar(w.hp, w.maxHp, '#e0605a')} ${Math.ceil(w.hp)}/${w.maxHp}</div><div class="muted">${w.state === 'raid' ? '마을로 쳐들어오는 중' : w.state === 'return' ? '소굴로 돌아가는 중' : '소굴을 지킨다'}${w.waitT > 0 ? ' · 막혀서 기다림' : ''}</div>`;
      return;
    }
    UI21.prototype.renderSelection.call(this);
  }

  memberState(c, f) {
    if (c.armorT > 0) return `🛡 갑옷 ${c.toSoldier ? '입는' : '벗는'} 중 ${this.sec(c.armorT)}초`;
    if (c.target) return c.target.lair ? `💥 ${esc(c.target.name)} 치는 중` : `⚔ ${esc(c.target.name || '적')}와 싸움`;
    if (c.waitT > 0) return '⏳ 막혀서 잠깐 기다림';
    const home = f.manor ? this.g.manor.pos : f.pos;
    const far = dist(c.pos, home) > 1.5 + Math.sqrt(this.g.army.members(f).length) * 1.1;
    if (far) return f.manor ? '🚶 영주관 곁으로' : '🚶 깃발로 행군';
    return c.hp < c.maxHp ? '✚ 쉬며 낫는 중' : f.manor ? '🏛 영주관 곁에서 대기' : '🚩 깃발에서 지킴';
  }

  flagPanel(f) {
    const g = this.g;
    const A = g.army;
    const mem = A.members(f);
    let html = `<h3>${f.manor ? '🛡 영주관 깃발' : '🚩 깃발'} <span class="muted small">${mem.length}명</span></h3>`;
    if (f.manor) {
      html += `<div class="mt">전체 병력 <b>${A.total()}</b>${A.target !== A.total() ? ` → ${A.target}` : ''} / 최대 ${A.maxTotal()} (시민 ${A.citizens()} − 1)</div>`;
      html += '<div class="muted mt">오른쪽으로 끌어 전체 병력 수 · 깃발이 없으면 병사는 영주관 곁에서 영역 둘레(+6m)의 적과 싸운다</div>';
    } else {
      const lair = g.wild.dens.find((d) => dist(d.pos, f.pos) <= Z25.flagReach + 2);
      html += `<div class="mt">👉 ${lair ? `💥 ${esc(lair.name)} 치기` : '행군 · 깃발 곁을 지킴'}${f.fighting ? ' <span class="bad">⚔ 싸우는 중</span>' : ''} · 시야 ${SOLDIER25.sight}m</div>`;
    }
    html += `<div class="mem24">${mem.map((c) => `<div class="m" data-a="cfocus" data-id="${c.id}"><span class="nm">🛡 ${esc(c.name)}</span>${this.bar(c.hp, c.maxHp, c.hp < c.maxHp * 0.4 ? '#e0605a' : '#7ad07a')}<span class="st">${this.memberState(c, f)}</span></div>`).join('')}${!mem.length ? '<div class="muted">아직 아무도 없다</div>' : ''}</div>`;
    if (!f.manor) html += '<div class="muted small mt">🖱 오른쪽 클릭 = 뽑기 · 왼쪽 끌기 = 옮기기 · 땅을 오른쪽 클릭 = 그리로 옮기기</div><button class="btn small" data-a="fpull">🚩 깃발 뽑기</button>';
    return html;
  }

  buildingPanel(b) {
    let html = UI21.prototype.buildingPanel.call(this, b);
    const d = BUILD[b.type];
    if (d?.lock || ['barracks'].includes(b.type)) html += `<div class="mt muted">${esc(d.desc)}${b.done && !b.ruined ? '' : ' (다 지어야 효과)'}</div>`;
    const g = this.g;
    const q = g.queue.find((o) => o.b === b && o.repair);
    if (q) html += `<div class="mt">🔧 수리 큐 ${g.queue.indexOf(q) + 1}번째 · 🪵${Math.floor(b.rp.wood)}/${b.rp.needWood}</div>`;
    else if (b.done && !b.ruined && b.hp < b.maxHp - 0.5) html += `<button class="btn primary small" data-a="repairq">🔧 수리 큐에 넣기 🪵${g.repairCost(b)}</button> <span class="muted small">(건물 오른쪽 클릭도 됨)</span>`;
    return html;
  }

  updateBubbles() {
    UI21.prototype.updateBubbles.call(this);
    const g = this.g;
    if (!g.started) return;
    const B = this.$('bubbles');
    this.sb ||= new Map();
    const seen = new Set();
    const put = (e, text, cls) => {
      seen.add(e);
      let el = this.sb.get(e);
      if (!el) { el = document.createElement('div'); el.className = 'sb24'; B.appendChild(el); this.sb.set(e, el); }
      this.v.set(e.pos.x, (g.hAt(e.pos.x, e.pos.z) + 1.6) * (1 - (g.mapArt?.k ?? 0)), e.pos.z);
      const p = g.world.project(this.v);
      el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      el.style.display = p.visible && !this.flashes.has(e) ? '' : 'none';
      if (el.textContent !== text) el.textContent = text;
      el.className = `sb24 ${cls}`;
    };
    for (const c of g.people.list) if (c.job === 'soldier' && c.hp < c.maxHp * 0.4) put(c, '🩸', 'bad');
    for (const [e, el] of this.sb) if (!seen.has(e)) { el.remove(); this.sb.delete(e); }
  }

  extraRows(s) {
    const a = s.army || {};
    const w = s.wild25 || {};
    const t = s.terr || {};
    return [
      ['지역 · 클리어', `${s.stage} · ${(s.clears || []).map((c) => `${STAGES[c.stage].name} ${c.attempt}번째`).join(', ') || '-'}`],
      ['영역: 편집 · 칠함 · 지움 · 섬으로 뺌', `${t.edits} · ${t.painted} · ${t.erased} · ${t.cut}`],
      ['영역: 지금 칸 · 철거(집 · 다른 건물) · 자동 집', `${s.cells} · ${t.housesGone} · ${t.demolished} · ${t.autoHouses}`],
      ['병력: 정한 횟수 · 병사가 된 · 일꾼으로', `${a.totalSets} · ${a.converted} · ${a.released}`],
      ['깃발: 꽂음 · 옮김 · 뽑음 · 맞붙음', `${a.plants} · ${a.moves} · ${a.pulls} · ${a.fights}`],
      ['병사 죽음 · 소굴 타격', `${a.deaths} · ${a.lairHits}`],
      ['가장자리 무리(낮 · 밤) · 온 적', `${w.packs} · ${w.nightPacks} · ${w.foesCame}`],
      ['소굴: 생김 · 무너뜨림 · 보상', `${w.lairsMade} · ${w.lairsDown} · 🪵${w.reward?.wood || 0} 🪨${w.reward?.stone || 0} ✨${w.reward?.eteron || 0}`],
      ['메뉴: 오른쪽 끌기 · 짓기', `${s.menus} · ${s.buildMenus || 0}`],
    ];
  }

  summary() {
    const g = this.g;
    const s = UI21.prototype.summary.call(this);
    const S = g.rise?.S;
    return {
      ...s, stage: `${g.stage.icon}${g.stage.name}(${g.stageI + 1})`, stageI: g.stageI, daysToWin: g.p.daysToWin, clears: S?.clears || [],
      army: g.army.summary(), wild25: g.wild.stat, terr: g.stats.terr, cells: g.terr.count(), quota: g.terr.quota(),
      menus: g.log.filter((e) => e.type === 'menu').length, buildMenus: g.stats.buildMenus || 0,
    };
  }
}
