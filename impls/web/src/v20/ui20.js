import * as THREE from 'three';
import { saveRun } from '../storage.js';
import { postRun, runId } from '../recorder.js';
import { GOODS, JOBS, BUILD, NODES, THREAD, STAGES, LIGHT, RENT, GUARD_PAY, FURNISH, josa } from './content20.js';
import { MapUI } from './mapui20.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const BUILD_NODE = { manor: 'manor', house: 'citizens', farm: 'farms', church: 'church', shop: 'shop', tower: 'tower', market: 'works' };
// 값 화살표: 기본값보다 많이 비싸면 ▲(모자람), 싸면 ▼(넘침)
const arrow = (k, v) => { const b = GOODS[k].base; return v > b * 1.2 ? '<i class="up">▲</i>' : v < b * 0.85 ? '<i class="dn">▼</i>' : '<i class="eq">·</i>'; };

// P20a 마을 화면: 보고 눌러 살핀다. 실을 잇는 건 지도(M), 이은 실의 다이얼은 오른쪽 아래 판에서도 돌린다(P20a-2).
export class UI20 {
  constructor(g) {
    this.g = g;
    const root = (this.root = document.createElement('div'));
    root.className = 'v20';
    root.innerHTML = `
      <div class="hud20" data-k="hud"></div>
      <div class="tr20">
        <div class="btns">
          <button class="btn primary mapbtn" data-a="map">톱니바퀴 지도 (M)</button>
          <button class="btn" data-a="speed">배속</button>
          <button class="btn" data-a="pixel">픽셀</button>
          <button class="btn" data-a="quit">끝내고 설문</button>
        </div>
      </div>
      <div class="sel20" data-k="sel"></div>
      <div class="news20"><div class="ntitle">소식</div><div data-k="news"></div></div>
      <div class="bubbles20" data-k="bubbles"></div>
      <div class="th20" data-k="threads"></div>
      <div class="alerts20" data-k="alerts"></div>
      <div class="toast20" data-k="toast"></div>
      <div class="guide20" data-k="guide"></div>`;
    g.root.appendChild(root);
    this.$ = (k) => root.querySelector(`[data-k="${k}"]`);
    root.addEventListener('click', (e) => this.onClick(e));
    this.map = new MapUI(g, this);
    this.bubbles = new Map();
    this.flashes = new Map();
    this.thKey = '';
    this.ft = 0;
    this.v = new THREE.Vector3();
  }

  onClick(e) {
    const a = e.target.closest('[data-a]');
    if (!a || a.closest('.map20') || a.closest('.modal-back')) return;
    if (a.tagName === 'A') e.preventDefault();
    const g = this.g;
    const act = a.dataset.a;
    if (act === 'map' && g.started) this.map.toggle();
    if (act === 'speed') g.cycleSpeed();
    if (act === 'pixel') g.togglePixel();
    if (act === 'quit' && g.started) { if (confirm('여기서 끝내고 설문으로 갈까요?')) g.finish('quit'); }
    if (act === 'x') g.select(null);
    if (act === 'tomap') { g.select(null); if (!this.map.isOpen) this.map.open(); this.map.sel = { kind: 'node', id: a.dataset.id }; this.map.render(); }
    if (act === 'td') {
      const t = g.threads.get(a.dataset.id);
      const x = THREAD[a.dataset.id].dials.find((o) => o.k === a.dataset.k);
      if (t && x) g.threads.setDial(a.dataset.id, x.k, Math.max(0, Math.min(x.max, t.dials[x.k] + Number(a.dataset.d))));
    }
    if (act === 'tp') g.threads.press(a.dataset.id, a.dataset.k);
    if (act === 'focus') { const c = g.people.list.find((o) => o.id === Number(a.dataset.id)); if (c) { g.focus(c.pos); g.select({ kind: 'cit', ref: c }); } }
  }

  toast(text, ms = 2200) {
    const t = this.$('toast');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => t.classList.remove('on'), ms);
  }

  // 놓치면 안 되는 일(굶음·떠남): 화면 가운데 위에 몇 초 남는다
  alert(text) {
    if (this.g.botUsed) return;
    const box = this.$('alerts');
    const el = document.createElement('div');
    el.className = 'al';
    el.textContent = josa(text);
    box.prepend(el);
    while (box.children.length > 3) box.lastChild.remove();
    setTimeout(() => el.remove(), 9000);
  }

  // 시민 머리 위에 잠깐 숫자·글을 띄운다(세금 −2.0, →농부 등)
  flashCit(c, text, cls = 'gold', sec = 6) {
    if (this.g.botUsed) return;
    this.flashes.set(c, { text, cls, until: performance.now() + sec * 1000 });
  }

  // 다이얼을 바꾸면 바로 누가 어떻게 달라질지 보여 준다
  onDial(id, k, v, old) {
    const g = this.g;
    if (g.botUsed) return;
    const P = g.people;
    const d = THREAD[id];
    const x = d.dials.find((o) => o.k === k);
    let msg = `${d.name} · ${x.name} ${old} → ${v}: ${x.text(v)}`;
    if (id === 'tax') {
      const pv = P.taxPreview();
      const total = pv.reduce((s, o) => s + o.pay, 0);
      const hurt = pv.filter((o) => o.pain >= 6);
      for (const o of pv) if (o.pay > 0.05) this.flashCit(o.c, `−${o.pay.toFixed(1)}${o.pain >= 6 ? ' 😠' : ''}`, o.pain >= 6 ? 'bad' : 'gold', 8);
      msg += ` · 새벽에 약 ${Math.round(total)}금화를 걷는다 · 무겁게 느낄 사람 ${hurt.length}명(머리 위 빨간 숫자)`;
    } else if (id === 'farmFirst' || id === 'gatherFirst' || id === 'bounty') {
      const sw = P.wouldSwitch();
      for (const o of sw) this.flashCit(o.c, `→${JOBS[o.to].name}`, 'info', 8);
      msg += sw.length ? ` · 새벽에 ${sw.length}명쯤 직업을 바꿀 듯(머리 위 →)` : ' · 지금 값으로는 직업을 바꿀 사람이 없다';
    } else if (id === 'ration' || id === 'relief') {
      const price = g.market.price.food;
      const poor = P.list.filter((c) => c.wallet < price * 1.2);
      for (const c of poor) this.flashCit(c, '🍞?', 'bad', 8);
      msg += ` · 지금 밥값(${price.toFixed(1)})이 모자랄 사람 ${poor.length}명`;
    } else if (id === 'pray') {
      msg += ` · 내일 낮에 약 ${Math.round(P.list.length * v * 0.1)}명이 일 대신 기도한다`;
    } else if (id === 'tradeTax') {
      msg += ' · 상인 이문이 줄면 상점 값이 오른다';
    }
    this.toast(josa(msg), 6000);
    this.renderThreads(true);
  }

  // 오른쪽 아래: 이은 실과 다이얼(지도를 열지 않고도 돌린다)
  renderThreads(force = false) {
    const g = this.g;
    const T = g.threads;
    const B = this.$('threads');
    if (!g.started) { B.innerHTML = ''; return; }
    const key = `${T.list.map((t) => t.id + JSON.stringify(t.dials)).join('|')}#${T.upkeep()}#${Math.floor(g.faith)}#${T.levyRecent}`;
    if (!force && key === this.thKey) return;
    this.thKey = key;
    if (!T.list.length) {
      B.innerHTML = `<div class="tht">🧵 실과 다이얼</div><div class="emp">🗺 <b>M</b> 지도 열기 → 🖱 <b>오른쪽 끌기</b>로 노드끼리 잇기 → 🎛 여기서 다이얼</div>`;
      return;
    }
    B.innerHTML = `<div class="tht">🧵 실과 다이얼 <span class="chip faithc">✨${Math.floor(g.faith)}</span><span class="chip">🧵−${T.upkeep()}/일</span></div>${T.list.map((t) => {
      const d = THREAD[t.id];
      return `<div class="thr"><div class="thn"><span class="ti">${NODES[d.from].icon}<i style="color:${d.color}">─${d.flow}➜</i>${NODES[d.to].icon}</span> <b>${d.name}</b></div>
        ${(d.dials || []).map((x) => `<div class="thd"><span class="dn">🎛 ${x.name}</span><button class="db" data-a="td" data-id="${t.id}" data-k="${x.k}" data-d="-1" ${t.dials[x.k] <= 0 ? 'disabled' : ''}>−</button><span class="pips">${'●'.repeat(t.dials[x.k])}<i>${'○'.repeat(x.max - t.dials[x.k])}</i></span><button class="db" data-a="td" data-id="${t.id}" data-k="${x.k}" data-d="1" ${t.dials[x.k] >= x.max ? 'disabled' : ''}>+</button><span class="muted dt">${esc(x.text(t.dials[x.k]))}</span></div>`).join('')}
        ${d.button ? `<div class="thd"><button class="btn small warnb" data-a="tp" data-id="${t.id}" data-k="${d.button.k}">⚡ ${d.button.name}</button><span class="muted dt">💰 바로 + · 😠 +${12 + 6 * T.levyRecent}</span></div>` : ''}</div>`;
    }).join('')}`;
  }

  chooseGuide() {
    this.$('guide').innerHTML = `<div class="gbox"><b>시작할 곳을 고르세요</b><div class="muted">노란 원 안(가운데에서 맵 크기 1/4)의 평평한 땅을 누르면 집사와 첫 정착민이 그 자리에 영주관을 세웁니다. 숲(나무)과 바위가 가까운 곳이 좋습니다. 마우스 휠로 확대, WASD로 이동.</div></div>`;
  }

  intro() {
    this.$('guide').innerHTML = '';
    if (this.g.botUsed) return;
    const card = (icon, title, lines) => `<div class="ic20"><div class="ii">${icon}</div><div><b>${title}</b>${lines.map((l) => `<div class="il">${l}</div>`).join('')}</div></div>`;
    const m = this.openModal(`
      <h2>🕸 톱니바퀴 지도 · P20a-4</h2>
      <div class="intro20">
        ${card('🙅', '그대는 짓지 않는다', ['👥 시민이 스스로 일하고 · 🏪 사 먹고 · 🏠 짓는다'])}
        ${card('🗺', '그대는 실을 잇는다 (M)', ['📥 노드 올리기 ✨', '🖱 <b>오른쪽 끌기</b> 노드→노드 = 실 ✨ + 🧵/일', '🎛 다이얼은 공짜 · 바로 반영'])}
        ${card('🚫', '안 이으면 없다', ['세금 실 → 💰 벌 때마다 금고로', '세금 실 ✕ → 💰 금고 0', '경비·울타리 실 ✕ → 🐺 밤에 막을 것 없음'])}
        ${card('🏪', '장터', ['캔 것 🪵🪨🍞 이 쌓인다(더미가 보임)', '📥 싸게 사고 📤 비싸게 판다 → 장터 돈', '넘치거나 돈이 없으면 🚫 안 삼 → 다른 일로'])}
        ${card('🧺', '시민이 바라는 것', ['🍞 배부름: 점심·저녁 사 먹음', '🏠 내 집: 돈을 모아 지음', '🛋 살림살이: 남는 돈으로 🪵🪨 삼'])}
        ${card('🏠', '집은 1인 1채', ['돈 모이면 내 집 · 넓히면 🛏+1', '남는 방엔 세입자 → 💰' + RENT + '/일 방값'])}
        ${card('🌙', '밤 (하루 마지막 1분)', ['🐺 늑대가 온다', '🛡 경비병 · 🏹 사냥꾼은 밖에서 싸움', '🚧 울타리 · 🗼 망루가 막고 쏨'])}
        ${card('😠', '반감', ['무거운 세금·굶주림 → 💬 → 😠 → 🙈 → 🎒 떠남', '🎒 유랑자는 밤에 장터를 턴다'])}
        ${card('🏁', '5일 버티면 통과', ['🏛 영주관이 무너지면 끝', '👆 시민·건물을 누르면 속사정'])}
      </div>
      <div class="actions"><button class="btn primary" data-a="ok">🗺 지도를 연다</button><button class="btn" data-a="later">마을부터 본다</button></div>`);
    m.querySelector('[data-a="ok"]').addEventListener('click', () => { this.closeModal(); this.map.open(); });
    m.querySelector('[data-a="later"]').addEventListener('click', () => this.closeModal());
  }

  openModal(html) {
    this.closeModal();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal wide">${html}</div>`;
    this.root.appendChild(back);
    this.modal = back;
    this.g.paused = true;
    return back;
  }

  closeModal() {
    if (!this.modal) return;
    this.modal.remove();
    this.modal = null;
    if (!this.g.ended) this.g.paused = false;
  }

  refresh() {
    this.renderHud();
    this.root.querySelector('[data-a="pixel"]').textContent = this.g.world.pixelOn ? '원래 3D (P)' : '픽셀아트 (P)';
    this.root.querySelector('[data-a="speed"]').textContent = `배속 ×${this.g.speed} (F)`;
  }

  renderHud() {
    const g = this.g;
    if (!g.started) { this.$('hud').innerHTML = ''; return; }
    const s = g.people.summary();
    const tod = g.tod;
    const dark = tod >= LIGHT;
    const left = dark ? g.people.dayLen - tod : LIGHT - tod;
    const st = s.stages;
    const M = g.market;
    const now = performance.now();
    const ts = (this.taxShow ||= { v: 0, until: 0 });
    if (g.taxFlash > 0) { if (ts.until < now) ts.v = 0; ts.v += g.taxFlash; ts.until = now + 1800; g.taxFlash = 0; }
    const tin = ts.until > now ? `<small class="tin">+${ts.v.toFixed(1)}</small>` : '';
    const t = (icon, v, tip, cls = '') => `<div class="ht ${cls}" title="${tip}"><span>${icon}</span><b>${v}</b></div>`;
    const stg = `${st[1] ? `💬${st[1]}` : ''}${st[2] ? ` 😠${st[2]}` : ''}${st[3] ? ` 🙈${st[3]}` : ''}`;
    this.$('hud').innerHTML = `
      <div class="hrow"><b>📅 ${g.day}일</b><span class="chip ${dark ? 'bad' : ''}" title="${dark ? '새벽까지' : '어둠까지'}">${dark ? '🌙' : '☀'} ${Math.ceil(left)}초</span><span class="chip" title="통과까지">🏁 ${Math.max(0, (g.p.daysToWin || 5) - g.day + 1)}일</span>${g.paused && !this.modal ? '<span class="chip bad">⏸</span>' : ''}</div>
      <div class="hgrid">
        ${t('✨', Math.floor(g.faith), '영력: 노드·실에 씀', 'faith')}
        ${t('💰', `${Math.floor(g.treasury)}${tin}`, `영주관 금고 · 오늘 세금 ${Math.round(g.people.taxToday || 0)}(벌 때마다 들어옴)`, `gold ${tin ? 'pulse' : ''}`)}
        ${t('🏛', `${Math.ceil(g.manor.hp)}`, `영주관 체력 /${g.manor.maxHp}`, g.manor.hp < g.manor.maxHp * 0.5 ? 'bad' : '')}
        ${t('👥', s.pop, '시민')}
        ${t('😠', Math.round(s.resent), `반감 평균 ${stg}`, s.resent >= 50 ? 'bad' : '')}
        ${t('🍞✕', s.hungry, '어제 굶은 사람', s.hungry ? 'bad' : '')}
        ${t('🏠✕', s.homeless, '잘 곳 없는 사람', s.homeless ? 'bad' : '')}
        ${t('🎒', g.wild.vagrantCount() + g.wild.banditCount(), '떠난 사람(유랑자·산적)', g.wild.vagrantCount() + g.wild.banditCount() ? 'bad' : '')}
      </div>
      ${g.threads.has('tax') ? `<div class="hst">📥 오늘 세금 💰${Math.round(g.people.taxToday || 0)} <span class="muted">· 벌 때마다 들어옴</span></div>` : '<div class="hst muted">📥 세금 실이 없어 금고가 안 참</div>'}
      ${stg ? `<div class="hst">${stg}</div>` : ''}
      <div class="hmk" title="장터에 쌓인 양(막대: 바라는 양 대비)과 값(▲ 모자람 · ▼ 넘침)">${Object.keys(GOODS).map((k) => {
        const f = Math.min(1, M.stock[k] / Math.max(1, g.target(k)));
        return `<div class="mk"><span>${GOODS[k].icon}</span><b>${Math.floor(M.stock[k])}</b><span class="mb"><i style="width:${f * 100}%;background:${GOODS[k].color}"></i></span><span class="pr" title="장터가 사 주는 값 / 파는 값">${g.buyPrice(k).toFixed(1)}/${g.sellPrice(k).toFixed(1)}${arrow(k, M.price[k])}</span></div>`;
      }).join('')}</div>`;
  }

  renderNews() {
    const N = this.g.news.slice(0, 9);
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
    else if (s.kind === 'building') html = this.buildingPanel(s.ref);
    else if (s.kind === 'vag') html = this.vagPanel(s.ref);
    else if (s.kind === 'wolf' || s.kind === 'den') html = `<h3>${s.kind === 'den' ? `늑대 굴 ${s.ref.id}` : '늑대'}</h3><div class="muted">숲에 사는 들짐승. 날마다 무리가 커지고, 어두우면 절반이 마을로 온다. 사냥꾼이 잡는다.</div><button class="btn small" data-a="tomap" data-id="beasts">지도에서 들짐승 노드로</button>`;
    else if (s.kind === 'camp') html = `<h3>유랑자 야영지</h3><div>${s.ref.members.map((v) => `${esc(v.name)}(${v.kind === 'bandit' ? '산적' : '유랑자'})`).join(', ') || '비어 있음'}</div><div class="muted">반감이 쌓여 떠난 시민들. 어두우면 장터를 턴다.</div>`;
    S.innerHTML = `<button class="x" data-a="x">✕</button>${html}`;
  }

  bar(v, max, color) { return `<span class="bar"><i style="width:${Math.max(0, Math.min(100, (v / max) * 100))}%;background:${color}"></i></span>`; }

  citPanel(c) {
    const g = this.g;
    const P = g.people;
    const st = P.stage(c);
    const sk = Object.entries(c.skill).filter(([, v]) => v > 0.05).map(([k, v]) => `${JOBS[k]?.name || k} ${Math.round(v * 100)}%`).join(' · ') || '-';
    const home = !c.home || c.home.ruined ? '<span class="bad">🏠✕ 없음</span>' : c.home.type === 'manor' ? '🏛 영주관 더부살이(공짜)' : c.home.owner === c ? `🏠 내 집 · 🛏${g.people.bedsOf(c.home)}${c.home.residents.length > 1 ? ` · 세입자 ${c.home.residents.length - 1}명 💰+${RENT * (c.home.residents.length - 1)}/일` : ''}` : `🛏 세입자 · ${esc(c.home.owner?.name || '')}의 집 · 💰−${RENT}/일`;
    const doing = g.tod >= LIGHT && c.job === 'guard' ? '🛡 밤 경비: 늑대와 싸운다' : g.tod >= LIGHT && c.job === 'hunt' ? '🏹 밤샘: 마을 둘레에서 늑대를 쏜다' : g.tod >= LIGHT ? '💤 집에서 쉰다' : c.carry ? `${GOODS[c.carry.good].name} ${c.carry.n}(을) 장터로 나른다` : c.praying && !c.prayed && g.tod > 50 && g.tod < 110 ? '교회에서 기도한다' : g.tod >= 150 && !c.fed ? '저녁을 사러 간다' : c.fleeT > 0 ? '늑대를 피해 집으로 달아난다' : JOBS[c.job].desc;
    return `<h3>${JOBS[c.job].icon || ''} ${esc(c.name)} <span class="muted">${JOBS[c.job].name}</span></h3>
      <div class="now">지금: ${esc(doing)}</div>
      <table class="kv">
        <tr><td>지갑</td><td><b>${c.wallet.toFixed(1)}</b>금화 · 오늘 ${c.earned.toFixed(1)} · 어제 ${c.earnedY.toFixed(1)}</td></tr>
        <tr><td>세금</td><td>오늘 새벽 ${c.taxPaid.toFixed(1)}</td></tr>
        <tr><td>반감</td><td>${this.bar(c.resent, 100, c.resent >= 70 ? '#ff7a6a' : c.resent >= 50 ? '#ffb070' : c.resent >= 25 ? '#ffe08a' : '#8ad8a0')} ${Math.round(c.resent)} ${STAGES[st].icon} ${STAGES[st].name}</td></tr>
        <tr><td>밥</td><td>${c.fed ? '오늘 먹음' : '아직'}${c.hunger ? ` · <span class="bad">${c.hunger}일 굶음</span>` : ''}</td></tr>
        <tr><td>집</td><td>${home}</td></tr>
        <tr><td>숙련</td><td>${sk}</td></tr>
        <tr><td>친구</td><td>${c.friends.map((f) => `<a href="#" data-a="focus" data-id="${f.id}">${esc(f.name)}</a>`).join(', ') || '-'}</td></tr>
      </table>
      ${this.needBlock(c)}
      ${this.moneyBlock(c)}
      ${this.jobBlock(c)}
      <div class="mem"><b>생각</b>${c.thoughts.map((t) => `<div><span class="muted">${t.day}일</span> ${esc(t.text)}</div>`).join('') || '<div class="muted">-</div>'}</div>
      <button class="btn small" data-a="tomap" data-id="citizens">지도에서 시민 노드로</button>`;
  }

  // 바라는 것: 배부름 게이지, 내 집 목표, 살림살이
  needBlock(c) {
    const g = this.g;
    const P = g.people;
    const full = c.full ?? 100;
    const w = P.want(c);
    const own = c.home && c.home.type === 'house' && c.home.owner === c && !c.home.ruined;
    const cost = P.estCost('house') * 1.05 + 6;
    return `<div class="need"><div class="nr"><span>🍞</span>${this.bar(full, 100, full < 35 ? '#ff7a6a' : full < 65 ? '#ffd166' : '#8ad8a0')}<b>${Math.round(full)}</b><span class="muted small">${c.lunch ? '점심 ✔' : '점심 85초'} · ${c.fed ? '저녁 ✔' : '저녁 166초'}</span></div>
      <div class="nr"><span>🏠</span>${own ? '<b>내 집 ✔</b>' : `${this.bar(c.wallet, cost, '#ffd166')}<b>${Math.floor(c.wallet)}/${Math.round(cost)}</b>`}</div>
      <div class="nr"><span>🛋</span><b>${c.goods || 0}/${FURNISH.max}</b><span class="muted small">${own ? '돈이 남으면 저녁에 🪵' + FURNISH.wood + '🪨' + FURNISH.stone + ' 사서 들임' : '집이 생기면'}</span></div>
      ${w ? `<div class="nw">지금 바라는 것: <b>${w.icon} ${esc(w.text)}</b></div>` : ''}</div>`;
  }

  // 돈은 어디서: 오늘(과 어제) 들어온 돈을 출처별로
  moneyBlock(c) {
    const line = (m) => Object.entries(m || {}).filter(([, v]) => v >= 0.05).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${esc(k)} <b>${v.toFixed(1)}</b>`).join(' · ');
    const src = { wood: '나무를 베어 장터에 판다', stone: '돌을 캐 장터에 판다', farm: '밭에서 거둔 식량을 장터에 판다', hunt: '사냥한 고기를 팔고, 현상금 실이 있으면 늑대값도 받는다', build: '공사장에서 품삯을 받는다(집 주인 돈이나 영주관 금고)', trade: '장터에서 싸게 사서 비싸게 판 이문', steward: '영주관 금고에서 하루 3금화' }[c.job] || '';
    return `<div class="mt"><b>돈은 어디서</b> <span class="muted">${esc(src)}</span>
      <div>오늘: ${line(c.inc) || '<span class="muted">아직 없음</span>'}</div>
      ${c.incY && Object.keys(c.incY).length ? `<div class="muted">어제: ${line(c.incY)}</div>` : ''}
      <div class="muted">나가는 돈: 🍞 한 끼 ${(this.g.sellPrice('food') * 0.5).toFixed(1)}×2 · 💰 세금${c.taxPaid ? ` 오늘 ${c.taxPaid.toFixed(1)}` : ''} · 🏠 집 · 🛋 살림</div></div>`;
  }

  // 왜 이 일: 새벽마다 하루 벌이가 가장 클 것 같은 일로 옮긴다
  jobBlock(c) {
    if (c.job === 'steward') return '<div class="mt"><b>왜 이 일</b> <span class="muted">집사는 직업을 바꾸지 않는다.</span></div>';
    if (!c.cands.length) return '';
    const cur = c.cands.find((x) => x.job === c.job);
    const others = c.cands.filter((x) => x.job !== c.job);
    const head = cur ? `${JOBS[c.job].name} 하루 벌이를 <b>${Math.round(cur.e)}</b>금화로 본다${others.length ? ` — ${others.map((x) => `${JOBS[x.job].name} ${Math.round(x.e)}`).join(', ')}보다 ${others.every((x) => x.e <= cur.e) ? '많아서' : '적지만 옮기는 품이 들어서'}` : ''}.` : '';
    return `<div class="mt"><b>왜 이 일</b> <span class="muted">새벽마다 값(모자라면 오름)과 실의 무게를 보고 가장 벌이가 좋은 일로 옮긴다. 지금 하는 일은 1.25배로 쳐 준다.</span>
      <div>${head}</div>
      ${c.cands.map((x) => `<div class="cand ${x.job === c.job ? 'on' : ''}">${JOBS[x.job].name} <b>${Math.round(x.e)}</b> <span class="muted">${esc(x.why)}</span></div>`).join('')}</div>`;
  }

  buildingPanel(b) {
    const g = this.g;
    const d = BUILD[b.type];
    const node = BUILD_NODE[b.type];
    const who = (c) => `<a href="#" data-a="focus" data-id="${c.id}">${esc(c.name)}</a>`;
    const tile = (icon, v, label, cls = '') => `<div class="tile ${cls}"><span class="ti">${icon}</span><b>${v}</b><span class="tl">${label}</span></div>`;
    const ICON = { manor: '🏛', house: '🏠', farm: '🌾', church: '⛪', shop: '🏪', tower: '🗼', market: '🏪' };
    let html = `<h3>${ICON[b.type] || ''} ${d.name}${b.ruined ? ' <span class="bad">💥 무너짐</span>' : !b.done ? ' <span class="muted">🏗 공사 중</span>' : ''}</h3>`;
    if (b.owner) html += `<div>👑 주인 ${who(b.owner)} <span class="muted">· 시민 돈으로 지음</span></div>`;
    else if (b.type !== 'manor' && b.type !== 'market') html += '<div class="muted">💰 영주관 금고로 짓는 공공 건물</div>';
    if (b.site) html += `<div class="tiles">${tile('🏗', `${Math.round(b.progress * 100)}%`, '공사')}${tile('🪵', `${b.site.wood}/${b.site.needWood}`, '나무')}${tile('🪨', `${b.site.stone}/${b.site.needStone}`, '돌')}</div>${b.site.waiting ? '<div class="bad">⏳ 금고를 기다림</div>' : ''}`;
    if (b.type === 'market') html += this.marketBlock();
    if (b.type === 'house' && b.done && !b.ruined) {
      const beds = g.people.bedsOf(b);
      const renters = b.residents.filter((c) => c !== b.owner);
      const E = d.expand;
      html += `<div class="beds">${Array.from({ length: d.maxBeds }, (_, i) => `<span class="bed ${i < beds ? (b.residents[i] ? 'full' : 'free') : 'no'}">${i < beds ? '🛏' : '＋'}</span>`).join('')}<span class="muted small">방 ${beds}/${d.maxBeds}</span></div>
        <div>🏠 ${b.owner && b.residents.includes(b.owner) ? `${who(b.owner)} <span class="chip">🛋${b.owner.goods || 0}</span>` : '<span class="muted">주인 안 삶</span>'}</div>
        ${renters.map((c) => `<div>🛏 ${who(c)} <span class="chip">💰${RENT}/일 → 👑</span></div>`).join('')}
        ${beds < d.maxBeds ? `<div class="flow20">🔨 넓히기 <span class="chip">🪵${E.wood}</span><span class="chip">🪨${E.stone}</span><span class="chip">💰${E.labor} 품삯</span> → 🛏+1</div><div class="muted small">잘 곳 없는 사람이 있고 주인 돈이 넉넉하면 새벽에 넓힌다</div>` : ''}`;
    } else if (d.beds) html += `<div>🛏 ${b.residents.map(who).join(', ') || '-'}</div>`;
    if (b.type === 'farm') html += `<div>🧑‍🌾 ${b.workers.map((c) => esc(c.name)).join(', ') || '-'}</div>`;
    if (b.type === 'tower' && b.done) html += `<div class="tiles">${tile('❤', Math.ceil(b.hp), '체력')}${tile('🏹', 16, '사거리')}${tile('🐺✕', g.stats.wolvesKilled, '모두 잡음')}</div><div class="muted small">🌙 다가오는 늑대를 쏜다(지키는 사람 없이)</div>`;
    if (b.done && !b.ruined && b.type !== 'house' && b.type !== 'tower') html += `<div class="muted small">❤ ${Math.ceil(b.hp)}/${b.maxHp}</div>`;
    if (b.type === 'manor') html += `<div class="tiles">${tile('💰', Math.floor(g.treasury), '금고')}${tile('📥', Math.round(g.people.taxToday || 0), '어제 세금')}${tile('🛡', g.people.summary().jobs.guard || 0, `경비(💰${GUARD_PAY}/일)`)}</div><div class="muted small">🛏 더부살이 6자리(공짜) · 집 없는 사람이 먼저 온다</div>`;
    if (b.type === 'shop' && g.market.merchant) html += `<div>⚖ 상인 ${who(g.market.merchant)} · 장터를 맡음</div>${this.marketBlock()}`;
    if (b.type === 'church') html += `<div>⛪ 헌금 💰${Math.floor(g.churchPurse)}</div>`;
    if (node) {
      const placed = g.threads.isPlaced(node);
      html += `<button class="btn small" data-a="tomap" data-id="${node}">🗺 ${placed ? `지도의 ${NODES[node].icon} ${NODES[node].name}` : `지도 열기(${NODES[node].icon} 아직 안 올림)`}</button>`;
    }
    return html;
  }

  // 장터: 무엇이 얼마나 쌓였고 값이 왜 그런지
  marketBlock() {
    const g = this.g;
    const M = g.market;
    const owed = M.owed.reduce((s, o) => s + o.amt, 0);
    return `<div class="mkt">${Object.keys(GOODS).map((k) => {
      const tg = g.target(k);
      const f = Math.min(1, M.stock[k] / Math.max(1, tg));
      return `<div class="mrow"><span class="gi">${GOODS[k].icon}</span><b>${Math.floor(M.stock[k])}</b><span class="mb"><i style="width:${f * 100}%;background:${GOODS[k].color}"></i><em style="left:100%"></em></span><span class="muted small">/${Math.round(tg)}</span><span class="pr">📥${g.buyPrice(k).toFixed(1)} 📤${g.sellPrice(k).toFixed(1)}${arrow(k, M.price[k])}</span></div>`;
    }).join('')}</div>
      <div class="muted small">📥 시민에게 사 주는 값 · 📤 시민에게 파는 값 · 차이가 장터 이문(🪵🪨 25% · 🍞 8%)</div>
      <div class="chain"><span class="chip">🍞 모자람</span>→<span class="chip bad">💲▲</span>→<span class="chip ok">🧑‍🌾 농부 ▲</span>→<span class="chip">🍞 쌓임</span>→<span class="chip ok">💲▼</span></div>
      <div class="row2"><span class="chip gold" title="장터가 물건을 사 줄 돈">💰 장터 돈 ${Math.floor(M.purse)}</span>${owed > 0.5 ? `<span class="chip bad" title="돈이 모자라 외상으로 산 몫: 장터 돈이 생기면 갚는다">📜 외상 ${Math.round(owed)} (${M.owed.length}명)</span>` : ''}</div>
      <div class="muted small">🪓⛏🌾 팔러 오면 쌓임 · 🍞 점심·저녁, 🏠 집 짓기, 🛋 살림살이가 사 감 · 너무 쌓이면 🚫 안 삼</div>`;
  }

  vagPanel(v) {
    const g = this.g;
    return `<h3>${esc(v.name)} <span class="muted">${v.kind === 'bandit' ? '산적' : '유랑자'}</span></h3>
      <div>떠난 지 ${v.vdays}일 · 훔친 것 ${Math.round(v.stolen)}</div>
      <div class="muted">${v.kind === 'bandit' ? '다시는 시민으로 돌아오지 않는다. 낮에도 캐러 나간 시민을 턴다.' : '세금이 가벼워지거나 먹을 게 넘치면 돌아올 수도 있다. 오래 두면 산적이나 바깥 정착민으로 굳는다.'}</div>
      <div class="mem"><b>마을에 있을 때 마지막 생각</b>${v.thoughts.slice(0, 4).map((t) => `<div><span class="muted">${t.day}일</span> ${esc(t.text)}</div>`).join('')}</div>
      <button class="btn small" data-a="tomap" data-id="vagrants">지도에서 유랑자 노드로</button>`;
    void g;
  }

  // 시민 머리 위 표시: 굶음·반감 단계·기도·들고 가는 것
  updateBubbles() {
    const g = this.g;
    const B = this.$('bubbles');
    const seen = new Set();
    const now = performance.now();
    if (!g.mapOpen) {
      for (const c of g.people.list) {
        if (!c.model.visible) continue;
        const st = g.people.stage(c);
        let icon = '';
        if (c.hunger > 0 || (c.full ?? 100) < 35) icon = '🍞';
        else if (st >= 1) icon = STAGES[st].icon;
        if (c.praying && !c.prayed && g.tod > 50 && g.tod < 110 && g.get('church')) icon = '✨';
        if (c.carry && !icon) icon = GOODS[c.carry.good].icon;
        if (!icon && g.tod < LIGHT) { const w = g.people.want(c); if (w) icon = `${w.icon}${w.pct != null ? Math.round(w.pct * 100) + '%' : ''}`; }
        if (g.tod >= LIGHT && (c.job === 'guard' || c.job === 'hunt') && c.model.visible) icon = (c.job === 'guard' ? '🛡' : '🏹') + icon;
        let fl = this.flashes.get(c);
        if (fl && fl.until < now) { this.flashes.delete(c); fl = null; }
        if (!icon && !fl && g.selected?.ref !== c) continue;
        seen.add(c);
        let el = this.bubbles.get(c);
        if (!el) { el = document.createElement('div'); el.className = 'bub'; B.appendChild(el); this.bubbles.set(c, el); }
        this.v.set(c.pos.x, g.hAt(c.pos.x, c.pos.z) + 2.0, c.pos.z);
        const p = g.world.project(this.v);
        el.style.transform = `translate(${p.x}px, ${p.y}px)`;
        el.style.display = p.visible ? 'block' : 'none';
        const txt = `${icon}${g.selected?.ref === c ? ` ${c.name}` : ''}${fl ? ` ${fl.text}` : ''}`;
        if (el.textContent !== txt) el.textContent = txt;
        const cls = fl ? `bub fl ${fl.cls}` : 'bub';
        if (el.className !== cls) el.className = cls;
      }
    }
    for (const [c, el] of this.bubbles) if (!seen.has(c)) { el.remove(); this.bubbles.delete(c); }
    this.updateMarketTag();
  }

  // 장터 위에 떠 있는 이름표: 무엇이 얼마나 쌓였나
  updateMarketTag() {
    const g = this.g;
    const mk = g.buildings.find((b) => b.type === 'market' && !b.ruined);
    if (!this.mtag) { this.mtag = document.createElement('div'); this.mtag.className = 'mtag20'; this.mtag.dataset.a = 'mtag'; this.$('bubbles').appendChild(this.mtag); }
    const el = this.mtag;
    if (!mk || g.mapOpen || !g.started) { el.style.display = 'none'; return; }
    this.v.set(mk.pos.x, g.hAt(mk.pos.x, mk.pos.z) + 4.2, mk.pos.z);
    const p = g.world.project(this.v);
    el.style.display = p.visible ? 'block' : 'none';
    el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    const M = g.market;
    const txt = `🏪 장터 ${Object.keys(GOODS).map((k) => `${GOODS[k].icon}${Math.floor(M.stock[k])}`).join(' ')}`;
    if (el.textContent !== txt) el.textContent = txt;
  }

  frame(dt) {
    this.ft += dt;
    this.updateBubbles();
    if (this.ft > 0.5) {
      this.ft = 0;
      this.renderHud();
      this.renderThreads();
      if (this.g.selected) this.renderSelection();
      this.map.tick();
    }
  }

  // ---------- 끝 ----------
  summary() {
    const g = this.g;
    const st = g.stats;
    const s = g.people.summary();
    const days = Math.min(g.day, (g.p.daysToWin || 5));
    return {
      result: g.result, time: Math.round(g.t), day: g.day, daysSurvived: g.started ? days : 0,
      pop: s.pop, maxPop: st.maxPop, immigrants: st.immigrants, left: st.left, returned: st.returned, died: st.died,
      vagrants: g.wild.vagrantCount(), bandits: g.wild.banditCount(), settlers: g.wild.settlers,
      resent: Math.round(s.resent), wallet: Math.round(s.wallet), hungryMeals: st.starvedMeals,
      treasury: Math.round(g.treasury), taxes: Math.round(st.taxes), tradeTax: Math.round(st.tradeTax), levies: st.levies,
      faith: Math.round(g.faith), threads: g.threads.list.map((t) => ({ id: t.id, dials: t.dials })), threadsMax: st.threadsMax,
      connects: st.connects, cuts: st.cuts, snapped: st.snapped, dialChanges: st.dialChanges, nodesPlaced: st.nodesPlaced,
      mapOpens: st.mapOpens, mapTime: Math.round(st.mapTime), citViews: st.citViews,
      built: st.built, jobChanges: st.jobChanges, rations: st.rations, reliefs: st.reliefs, helps: st.helps,
      wolvesKilled: st.wolvesKilled, stolen: Math.round(st.stolen), peddler: Math.round(st.peddler),
      manorHp: Math.round(g.manor?.hp || 0), jobs: s.jobs, days: st.days,
      prices: Object.fromEntries(Object.entries(g.market.price).map(([k, v]) => [k, Math.round(v * 10) / 10])),
    };
  }

  openSummary(result) {
    const g = this.g;
    const s = this.summary();
    const win = result === 'victory';
    const rows = [
      ['결과', win ? '시험 통과(5일 버팀)' : result === 'quit' ? '중간에 끝냄' : '영주관이 무너짐'],
      ['걸린 시간 · 날', `${Math.floor(s.time / 60)}분 · ${s.day}일째`],
      ['시민: 지금 · 가장 많을 때 · 이주', `${s.pop} · ${s.maxPop} · ${s.immigrants}`],
      ['떠남 · 돌아옴 · 죽음', `${s.left} · ${s.returned} · ${s.died}`],
      ['유랑자 · 산적 · 바깥 정착', `${s.vagrants} · ${s.bandits} · ${s.settlers}`],
      ['평균 반감 · 굶은 끼니', `${s.resent} · ${s.hungryMeals}`],
      ['걷은 세금 · 지금 걷기 · 거래세', `${s.taxes} · ${s.levies}번 · ${s.tradeTax}`],
      ['이은 실(가장 많을 때) · 끊음 · 끊어짐', `${s.threadsMax} · ${s.cuts} · ${s.snapped}`],
      ['다이얼 바꿈 · 노드 올림 · 지도 연 횟수', `${s.dialChanges} · ${s.nodesPlaced} · ${s.mapOpens}`],
      ['지어진 것', Object.entries(s.built).map(([k, v]) => `${BUILD[k]?.name || k} ${v}`).join(', ') || '-'],
      ['마지막 실', s.threads.map((t) => THREAD[t.id].name).join(', ') || '-'],
    ];
    const checks = (g.proto.checks || []).map((c) => { const [v, ok] = c.eval(s); return `<div class="${ok ? 'ok' : 'ng'}">${ok ? '●' : '○'} ${c.label} — ${v}</div>`; }).join('');
    const qs = g.questions.map((q, i) => `<div class="q">${q}<div class="scale">${[1, 2, 3, 4, 5].map((v) => `<label><input type="radio" name="q${i}" value="${v}"><span>${v}</span></label>`).join('')}</div></div>`).join('');
    const m = this.openModal(`
      <h2>${win ? '시험 통과' : result === 'quit' ? '중간에 끝냄' : '시험 실패'}</h2>
      <div class="muted">${win ? '신의 대리인: "그대는 손대지 않고 실만으로 마을을 지켰다."' : result === 'quit' ? '설문을 남겨 주세요.' : '신의 대리인: "영주관이 무너졌다. 시험은 여기까지다."'}</div>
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
