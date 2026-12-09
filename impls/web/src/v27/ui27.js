import { BRANCHES, BRANCH, COMPANION } from '../v26/content26.js';
import { saveRun } from '../storage.js';
import { postRun, runId } from '../recorder.js';
import * as sfx from './sfx27.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const kc = (k) => `<kbd>${k}</kbd>`;
const LAV = '#b59cf0';

// P27 화면: 상단 날·상태 · 오른쪽 동료/기울기/빌드 · 떠오르는 숫자 · 운명 나무(왼→오른쪽 가지 그래프) · 결과 설문
export class UI27 {
  constructor(g) {
    this.g = g;
    const root = (this.root = document.createElement('div'));
    root.className = 'u27';
    root.innerHTML = `
      <div class="top">
        <div class="card day">
          <div class="dayrow"><span class="dnum" data-k="dnum"></span><span class="ph" data-k="ph"></span><span class="clock" data-k="clock"></span></div>
          <div class="phasebar"><i class="seg d"></i><i class="seg u"></i><i class="seg n"></i><b data-k="cursor"></b></div>
          <div class="sub" data-k="trial"></div>
        </div>
        <div class="card me">
          <div class="stat"><span class="ic hp">❤</span><span class="bar hp"><i data-k="hp"></i></span></div>
          <div class="stat"><span class="ic">🔥</span><span class="bar hearth"><i data-k="hearth"></i></span></div>
          <div class="row"><span class="pill eth" data-k="eteron"></span><span class="pill" data-k="wood"></span><span class="gems" data-k="gems"></span></div>
        </div>
      </div>
      <div class="boss" data-k="boss"><div class="bn">시험의 거대 마물</div><div class="bar"><i data-k="bosshp"></i></div></div>
      <div class="side">
        <div class="card"><div class="h">동료 <span class="muted" data-k="slotn"></span></div><div data-k="comps" class="comps"></div></div>
        <div class="card"><div class="h">만남이 기우는 쪽</div><div data-k="tilt"></div><div class="why" data-k="tiltwhy"></div></div>
        <div class="card"><div class="h">빌드</div><div data-k="builds" class="blist"></div></div>
      </div>
      <div class="prompt" data-k="prompt"></div>
      <div class="toast" data-k="toast"></div>
      <div class="banner" data-k="banner"></div>
      <div class="keys">${kc('WASD')} 이동 ${kc('클릭')} 베기 ${kc('Shift')} 구르기 ${kc('E')} 상호작용 ${kc('F')} 울타리 ${kc('T')} 운명 나무 ${kc('N')} 낮 건너뛰기 ${kc('M')} <span data-k="mute"></span> ${kc('Esc')} 메뉴</div>
      <div class="labels" data-k="labels"></div>
      <div class="floats" data-k="floats"></div>
      <div class="hurt" data-k="hurt"></div>
      <div class="warp" data-k="warp"></div>`;
    g.container.appendChild(root);
    this.$ = (k) => root.querySelector(`[data-k="${k}"]`);
    this.labelPool = [];
    this.floatList = [];
    const p = g.p;
    const tot = p.dayLen + p.duskLen + p.nightLen;
    root.querySelector('.seg.d').style.flex = p.dayLen / tot;
    root.querySelector('.seg.u').style.flex = p.duskLen / tot;
    root.querySelector('.seg.n').style.flex = p.nightLen / tot;
  }

  toast(text, sec = 2) {
    const el = this.$('toast');
    el.textContent = text;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('on'), sec * 1000);
  }

  banner(title, sub, color) {
    const el = this.$('banner');
    el.innerHTML = `<div class="t" style="color:${color};text-shadow:0 0 24px ${color}">${esc(title)}</div><div class="s">${esc(sub)}</div>`;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => el.classList.remove('on'), 4200);
  }

  tiltFlash(b, why) {
    const el = this.$('tiltwhy');
    el.innerHTML = `<span style="color:${BRANCH[b].css}">+${this.g.p.tiltStep}</span> ${esc(why)}`;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    this.render();
  }

  hurt() {
    const el = this.$('hurt');
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  hearthHit() {
    const el = this.$('hearth').parentElement;
    el.classList.remove('hit');
    void el.offsetWidth;
    el.classList.add('hit');
  }

  rewindFx() {
    const el = this.$('warp');
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  // 머리 위로 떠오르는 숫자·글
  float(x, y, z, text, color) {
    const el = document.createElement('div');
    el.className = 'flt';
    el.textContent = text;
    el.style.color = color;
    this.$('floats').appendChild(el);
    this.floatList.push({ el, x, y, z, t: 0, dx: (Math.random() - 0.5) * 30 });
  }

  render() {
    const g = this.g;
    const s = g.s;
    const sh = g.shares();
    this.$('tilt').innerHTML = BRANCHES.map((b) => `<div class="tilt"><span style="color:${BRANCH[b].css}">${BRANCH[b].name}</span><span class="bar"><i style="width:${Math.round(sh[b] * 200)}%;background:${BRANCH[b].css}"></i></span><span class="pct">${Math.round(sh[b] * 100)}%</span></div>`).join('');
    const slots = [];
    for (let i = 0; i < g.p.slots; i++) {
      const c = s.comps[i];
      slots.push(c
        ? `<div class="slot" style="--c:${BRANCH[c.branch].css}"><div class="sn"><span class="dia">◆</span>${esc(c.jobName)} <span class="muted">${esc(c.name)}</span>${c.injured ? ' <span class="inj">부상</span>' : ''}</div><div class="mini"><i data-c="${esc(c.id)}"></i></div></div>`
        : '<div class="slot empty">빈 칸</div>');
    }
    this.$('comps').innerHTML = slots.join('');
    this.$('slotn').textContent = `${s.comps.length}/${g.p.slots}`;
    this.$('builds').innerHTML = s.builds.length
      ? s.builds.map((b) => {
        const t = s.trials.find((x) => x.branch === b.branch);
        return `<div class="bl" style="--c:${BRANCH[b.branch].css}"><b>◆ ${BRANCH[b.branch].name}</b><span>${b.day}일 켜짐 · ${t.done ? '시험 끝' : `시험 ${t.night}일 밤`}</span></div>`;
      }).join('')
      : '<div class="muted">같은 갈래 동료 둘이면 빌드가 켜진다</div>';
    this.$('mute').textContent = sfx.isMuted() ? '소리 꺼짐' : '소리';
  }

  frame() {
    const g = this.g;
    const s = g.s;
    const p = g.p;
    const len = s.phase === 'day' ? p.dayLen : s.phase === 'dusk' ? p.duskLen : p.nightLen;
    const nm = s.phase === 'day' ? '☀ 낮' : s.phase === 'dusk' ? '🌇 해질녘' : '🌙 밤';
    this.$('dnum').textContent = `${s.day}일`;
    this.$('dnum').title = `${s.day}일 / ${p.daysToWin}일`;
    this.$('ph').textContent = `${nm} · ${p.daysToWin - s.day}일 남음`;
    this.$('clock').textContent = fmt(Math.max(0, len - s.t));
    const tot = p.dayLen + p.duskLen + p.nightLen;
    const at = s.phase === 'day' ? s.t : s.phase === 'dusk' ? p.dayLen + s.t : p.dayLen + p.duskLen + s.t;
    this.$('cursor').style.left = `${(at / tot) * 100}%`;
    const tr = s.trials.find((t) => !t.done);
    this.$('trial').innerHTML = tr ? `<span style="color:${BRANCH[tr.branch].css}">◆ ${BRANCH[tr.branch].name}의 시험 · ${tr.night}일 밤${tr.night === s.day ? ' (오늘!)' : ''}</span>` : '<span class="muted">빌드를 켜야 보석 시험이 온다</span>';
    this.$('hp').style.width = `${(s.player.hp / p.playerHp) * 100}%`;
    this.$('hearth').style.width = `${(s.hearthHp / p.hearthHp) * 100}%`;
    this.$('eteron').textContent = `💠 ${g.eteron}`;
    this.$('wood').textContent = `🪵 ${s.wood}`;
    this.$('gems').innerHTML = BRANCHES.map((b) => `<span class="gem ${g.gems.includes(b) ? 'have' : ''}" style="--c:${BRANCH[b].css}" title="${BRANCH[b].gem}">◆</span>`).join('') + ` <span class="muted">${g.gems.length}/${p.gemsToWin}</span>`;
    for (const c of s.comps) {
      const el = this.root.querySelector(`[data-c="${CSS.escape(c.id)}"]`);
      if (el) el.style.width = `${Math.max(0, c.hp / COMPANION[c.branch].hp) * 100}%`;
    }
    const boss = g.monsters.find((m) => m.type === 'brute');
    const bel = this.$('boss');
    bel.classList.toggle('on', !!boss);
    if (boss) this.$('bosshp').style.width = `${Math.max(0, boss.hp / boss.def.hp) * 100}%`;
    const n = g.nearest();
    const pr = this.$('prompt');
    if (n) {
      const txt = {
        tree: `${kc('E')} 나무 베기`,
        shadow: `${kc('E')} 그림자 정화 <span class="muted">정화 쪽으로 기움</span>`,
        hearth: `${kc('E')} 운명 나무 열기`,
        wanderer: `${kc('E')} 떠돌이 ${esc(n.o?.job?.name || '')}에게 말 걸기`,
        villager: `${kc('E')} ${esc(n.o?.name)}와 이야기`,
      }[n.kind];
      if (pr.innerHTML !== txt) pr.innerHTML = txt;
      pr.classList.add('on');
    } else pr.classList.remove('on');
  }

  labels() {
    const g = this.g;
    const list = [];
    for (const w of g.wanderers) list.push({ x: w.x, z: w.z, h: 3, t: `떠돌이 ${w.job.name}`, c: '#f2f4f8' });
    if (g.s.phase !== 'night') {
      for (const v of g.village) {
        const st = g.s.villagers.find((x) => x.id === v.id);
        if (st.joined) continue;
        const known = g.known[v.id];
        const job = known ? `${v.job.name}${v.job.branch ? `·${BRANCH[v.job.branch].name}` : ''}` : '?';
        list.push({ x: v.x, z: v.z, h: 2.6, t: `${v.name} (${job})${v.canJoin || !known ? ` 마음 ${st.talks}/${g.p.villageTalksToJoin}` : ''}`, c: known && v.job.branch ? BRANCH[v.job.branch].css : '#c9c2b4' });
      }
    }
    for (const c of g.s.comps) list.push({ x: c.x, z: c.z, h: 2.5, t: c.down ? `${c.jobName} 쓰러짐` : c.jobName, c: BRANCH[c.branch].css, small: true });
    const box = this.$('labels');
    while (this.labelPool.length < list.length) {
      const el = document.createElement('div');
      el.className = 'lbl';
      box.appendChild(el);
      this.labelPool.push(el);
    }
    this.labelPool.forEach((el, i) => {
      const L = list[i];
      if (!L) { el.style.display = 'none'; return; }
      const p = g.project(L.x, L.h, L.z);
      if (!p.ok) { el.style.display = 'none'; return; }
      el.style.display = 'block';
      el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
      el.style.color = L.c;
      el.classList.toggle('small', !!L.small);
      if (el.textContent !== L.t) el.textContent = L.t;
    });
    // 떠오르는 숫자
    this.floatList = this.floatList.filter((f) => {
      f.t += 1 / 60;
      if (f.t > 0.8) { f.el.remove(); return false; }
      const p = g.project(f.x, f.y, f.z);
      const e = f.t / 0.8;
      f.el.style.transform = `translate(${p.x + f.dx * e}px, ${p.y - 40 * Math.sqrt(e)}px) translate(-50%, -50%) scale(${1.25 - e * 0.4})`;
      f.el.style.opacity = String(1 - e * e);
      return true;
    });
  }

  modal(html, cls = '') {
    this.closeModal();
    const back = document.createElement('div');
    back.className = `modal-back u27m ${cls}`;
    back.innerHTML = `<div class="modal">${html}</div>`;
    this.root.appendChild(back);
    this.m = back;
    back.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => sfx.click()));
    return back;
  }

  closeModal() {
    this.m?.remove();
    this.m = null;
  }

  meet({ who, job, branch, text, onYes, onNo }) {
    const g = this.g;
    g.paused = true;
    const sh = g.shares();
    const counts = BRANCHES.map((b) => `<span style="color:${BRANCH[b].css}">${BRANCH[b].name} ${g.s.comps.filter((c) => c.branch === b).length}</span>`).join(' · ');
    const m = this.modal(`
      <div class="eyebrow">${esc(who)}</div>
      <h2><span style="color:${BRANCH[branch].css}">◆</span> ${esc(job.name)} <span class="muted">· ${BRANCH[branch].name}</span></h2>
      <p>${esc(text)}</p>
      <div class="note">지금 동료: ${counts} · 같은 갈래 둘이면 빌드가 켜진다 · 칸 ${g.s.comps.length}/${g.p.slots}</div>
      <div class="note">오늘 만남 확률: ${BRANCHES.map((b) => `${BRANCH[b].name} ${Math.round(sh[b] * 100)}%`).join(' · ')}</div>
      <div class="actions"><button class="btn" data-a="no">보낸다</button><button class="btn primary" data-a="yes">동료로 들인다</button></div>`, 'meetm');
    m.querySelector('.modal').style.setProperty('--c', BRANCH[branch].css);
    m.querySelector('[data-a="no"]').onclick = () => { this.closeModal(); g.paused = false; onNo?.(); };
    m.querySelector('[data-a="yes"]').onclick = () => { this.closeModal(); g.paused = false; onYes(); };
  }

  swap(comps, onPick) {
    const g = this.g;
    g.paused = true;
    const m = this.modal(`
      <h2>동료 칸이 가득하다</h2>
      <div class="note">누구를 떠나보낼까? 떠난 동료는 이 가지에서 돌아오지 않는다.</div>
      <div class="choices">${comps.map((c) => `<button class="choice" data-id="${esc(c.id)}" style="--c:${BRANCH[c.branch].css}"><div class="n">◆ ${esc(c.jobName)} ${esc(c.name)}</div><div class="d">${BRANCH[c.branch].name}${c.injured ? ' · 부상' : ''}</div></button>`).join('')}</div>
      <div class="actions"><button class="btn" data-a="no">들이지 않는다</button></div>`);
    m.querySelectorAll('.choice').forEach((b) => { b.onclick = () => { this.closeModal(); g.paused = false; onPick(b.dataset.id); }; });
    m.querySelector('[data-a="no"]').onclick = () => { this.closeModal(); g.paused = false; };
  }

  // ───────── 운명 나무: 왼쪽에서 오른쪽으로 뻗는 가지 그래프 ─────────
  layout() {
    const g = this.g;
    const nodes = g.nodes;
    const kids = new Map();
    for (const n of nodes) {
      if (!kids.has(n.parent)) kids.set(n.parent, []);
      kids.get(n.parent).push(n);
    }
    let next = 0;
    const lane = new Map();
    const place = (n, l) => {
      lane.set(n.id, l);
      (kids.get(n.id) || []).forEach((c, i) => place(c, i === 0 ? l : ++next));
    };
    (kids.get(null) || []).forEach((r, i) => place(r, i === 0 ? 0 : ++next));
    return { lane, lanes: next + 1, kids };
  }

  dawnState(n) {
    this.snapCache ||= new Map();
    if (!this.snapCache.has(n.id)) this.snapCache.set(n.id, JSON.parse(n.snap));
    return this.snapCache.get(n.id);
  }

  tree(forced, title) {
    const g = this.g;
    this.snapCache = new Map();
    const { lane, lanes } = this.layout();
    const COL = 118;
    const ROW = 70;
    const PL = 64;
    const PT = 58;
    const W = PL + g.p.daysToWin * COL + 30;
    const H = PT + lanes * ROW + 10;
    const X = (n) => PL + (n.day - 1) * COL;
    const Y = (n) => PT + lane.get(n.id) * ROW;
    const trunk = new Set();
    for (let x = g.cur; x != null; x = g.nodes[x].parent) trunk.add(x);

    let svg = `<svg class="ftree" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`;
    svg += `<defs>
      <filter id="glow27" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <radialGradient id="halo27"><stop offset="0" stop-color="${LAV}" stop-opacity="0.55"/><stop offset="1" stop-color="${LAV}" stop-opacity="0"/></radialGradient>
    </defs>`;
    // 날 기둥
    for (let d = 1; d <= g.p.daysToWin; d++) {
      const x = PL + (d - 1) * COL;
      const last = d === g.p.daysToWin;
      svg += `<line class="col ${last ? 'last' : ''}" x1="${x}" y1="${PT - 22}" x2="${x}" y2="${H - 6}"/>`;
      svg += `<text class="colh ${last ? 'last' : ''}" x="${x}" y="${PT - 32}">${d}일${last ? ' · 끝' : ''}</text>`;
    }
    // 운명의 시작: 1일을 다시 살면 뿌리가 여럿이 되므로 모두 이 점에서 뻗는다
    const OX = PL - 44;
    const OY = PT;
    for (const n of g.nodes) {
      if (n.parent != null) continue;
      const y = Y(n);
      const d = y === OY ? `M${OX},${OY} L${X(n)},${y}` : `M${OX},${OY} C${OX + 30},${OY} ${X(n) - 30},${y} ${X(n)},${y}`;
      svg += `<path class="edge ${trunk.has(n.id) ? 'trunk' : ''}" style="--d:0s" d="${d}"/>`;
    }
    svg += `<g class="origin" transform="translate(${OX},${OY})"><rect x="-6" y="-6" width="12" height="12" transform="rotate(45)"/></g>`;
    // 이음선
    for (const n of g.nodes) {
      if (n.parent == null) continue;
      const P = g.nodes[n.parent];
      const x1 = X(P); const y1 = Y(P); const x2 = X(n); const y2 = Y(n);
      const d = y1 === y2 ? `M${x1},${y1} L${x2},${y2}` : `M${x1},${y1} C${x1 + COL * 0.55},${y1} ${x2 - COL * 0.55},${y2} ${x2},${y2}`;
      const cls = trunk.has(n.id) ? 'edge trunk' : 'edge';
      svg += `<path class="${cls}" style="--d:${n.day * 0.06}s" d="${d}"/>`;
    }
    svg += '<path class="hop" data-k="hop" d=""/>';
    // 노드
    for (const n of g.nodes) {
      const x = X(n); const y = Y(n);
      const isCur = n.id === g.cur;
      const st = this.dawnState(n);
      const b = n.builds[0];
      const fill = b ? BRANCH[b].css : n.done ? LAV : 'transparent';
      const cls = ['node', n.done ? 'done' : 'open', isCur ? 'cur' : '', trunk.has(n.id) ? 'trunk' : ''].join(' ');
      const cost = g.rewindCost(n.id);
      svg += `<g class="${cls}" data-n="${n.id}" style="--d:${0.1 + n.day * 0.06}s" transform="translate(${x},${y})">`;
      svg += '<circle class="hit" r="26"/>';
      if (isCur) svg += '<circle class="halo" r="24" fill="url(#halo27)"/>';
      svg += `<circle class="dot" r="11" style="fill:${fill}"/>`;
      if (n.builds.length > 1) svg += `<circle r="5" style="fill:${BRANCH[n.builds[1]].css}"/>`;
      if (n.gems.length) svg += `<text class="star" y="-17" style="fill:${BRANCH[n.gems[0]].css}">★</text>`;
      if (isCur) svg += '<text class="now" x="17" y="-12">지금</text>';
      st.comps.slice(0, 4).forEach((c, i) => { svg += `<circle class="cdot" cx="${-10.5 + i * 7}" cy="19" r="2.7" style="fill:${BRANCH[c.branch].css}"/>`; });
      svg += `<text class="cost ${cost > g.eteron ? 'no' : ''}" y="35">${isCur ? '무료' : `💠${cost}`}</text>`;
      svg += '</g>';
    }
    svg += '</svg>';

    const m = this.modal(`
      <div class="thead">
        <div>
          <div class="eyebrow">운명 나무</div>
          <h2>${esc(title || '어느 날로 갈까')}</h2>
        </div>
        <div class="tstat"><span class="pill eth">💠 ${g.eteron}</span><span class="gems">${BRANCHES.map((b) => `<span class="gem ${g.gems.includes(b) ? 'have' : ''}" style="--c:${BRANCH[b].css}">◆</span>`).join('')}</span><span class="muted">보석 ${g.gems.length}/${g.p.gemsToWin}</span></div>
      </div>
      <div class="legend">
        <span><i class="lg done"></i>지난 날</span><span><i class="lg open"></i>끝내지 못하고 떠난 날</span><span><i class="lg cur"></i>지금</span>
        <span><i class="lg b" style="background:${BRANCH.courage.css}"></i>빌드가 켜진 날</span><span><b style="color:#ffd27a">★</b> 보석</span><span><i class="lg cd"></i>그날 새벽 동료</span>
        <span class="rule">값 = 옮겨 가는 칸 수 × 💠${g.p.rewindPerHop} · 같은 새벽을 또 고르면 ×${g.p.repeatMult}</span>
      </div>
      <div class="tscroll">${svg}</div>
      <div class="tdetail" data-k="tdetail"></div>
      <div class="actions">
        <button class="btn" data-a="end">여기서 끝내고 설문</button>
        ${forced ? '' : '<button class="btn" data-a="close">닫기</button>'}
      </div>`, 'treem');

    const scroll = m.querySelector('.tscroll');
    const cur = g.curNode;
    scroll.scrollLeft = Math.max(0, X(cur) - scroll.clientWidth + 170);
    scroll.scrollTop = Math.max(0, Y(cur) - scroll.clientHeight * 0.5);
    const hopEl = m.querySelector('[data-k="hop"]');
    const drawHop = (id) => {
      if (id === g.cur) { hopEl.setAttribute('d', ''); return; }
      const pts = g.path(g.cur, id).map((x) => g.nodes[x]);
      let d = '';
      pts.forEach((n, i) => {
        const x = X(n); const y = Y(n);
        if (!i) { d = `M${x},${y}`; return; }
        const p = pts[i - 1];
        const px = X(p); const py = Y(p);
        if (p.parent == null && n.parent == null) d += ` C${OX},${py} ${OX},${y} ${x},${y}`;
        else if (py === y) d += ` L${x},${y}`;
        else {
          const dir = x > px ? 1 : -1;
          d += ` C${px + dir * COL * 0.55},${py} ${x - dir * COL * 0.55},${y} ${x},${y}`;
        }
      });
      hopEl.setAttribute('d', d);
      hopEl.classList.remove('run');
      void hopEl.getBBox();
      hopEl.classList.add('run');
    };
    let sel = g.cur;
    const show = (id) => {
      drawHop(id);
      m.querySelectorAll('.node').forEach((el) => el.classList.toggle('sel', Number(el.dataset.n) === id));
      m.querySelector('[data-k="tdetail"]').innerHTML = this.detail(id);
      const go = m.querySelector('[data-a="go"]');
      go?.addEventListener('click', () => {
        sfx.click();
        this.closeModal();
        g.paused = false;
        g.rewind(id);
        this.render();
      });
    };
    m.querySelectorAll('.node').forEach((el) => {
      const id = Number(el.dataset.n);
      el.addEventListener('mouseenter', () => { sfx.hover(); show(id); });
      el.addEventListener('mouseleave', () => show(sel));
      el.addEventListener('click', () => { sel = id; sfx.click(); show(id); });
    });
    show(sel);
    m.querySelector('[data-a="end"]').onclick = () => { this.closeModal(); g.finish(forced ? 'gaveup' : 'quit'); };
    m.querySelector('[data-a="close"]')?.addEventListener('click', () => { this.closeModal(); g.paused = false; });
  }

  detail(id) {
    const g = this.g;
    const n = g.nodes[id];
    const st = this.dawnState(n);
    const isCur = id === g.cur;
    const hops = g.hops(g.cur, id);
    const rep = g.repeatCount[n.snapKey] || 0;
    const cost = g.rewindCost(id);
    const can = cost <= g.eteron;
    const onTrunk = g.isAncestor(id, g.cur);
    const where = isCur ? '지금 사는 날' : onTrunk ? '지금 가지의 지난 날' : '버린 가지';
    const kidsN = g.children(id).length;
    const what = isCur ? '오늘을 새벽부터 다시 산다'
      : !n.done && !kidsN ? '끝내지 못한 날을 새벽부터 다시 산다'
        : '이 날을 새로 산다 · 옆으로 새 가지가 뻗는다';
    const comps = st.comps.length
      ? st.comps.map((c) => `<span class="chip" style="--c:${BRANCH[c.branch].css}">◆ ${esc(c.jobName)}${c.injured ? ' (부상)' : ''}</span>`).join('')
      : '<span class="muted">없음</span>';
    const builds = st.builds.length
      ? st.builds.map((b) => { const t = st.trials.find((x) => x.branch === b.branch); return `<span class="chip" style="--c:${BRANCH[b.branch].css}">◆ ${BRANCH[b.branch].name}${t && !t.done ? ` · 시험 ${t.night}일 밤` : ''}</span>`; }).join('')
      : '<span class="muted">없음</span>';
    const calc = isCur ? '무료' : `${hops}칸 × 💠${g.p.rewindPerHop}${rep ? ` × ${g.p.repeatMult}${rep > 1 ? `<sup>${rep}</sup>` : ''}` : ''} = <b>💠${cost}</b>`;
    return `
      <div class="dcol rec">
        <div class="dh">${n.day}일 <span class="tag ${isCur ? 'cur' : onTrunk ? 'tr' : 'ab'}">${where}</span></div>
        <div class="lines">${n.lines.length ? n.lines.map((l) => `<div>${esc(l)}</div>`).join('') : `<div class="muted">${isCur ? '오늘은 아직 기록이 없다' : '기록 없음'}</div>`}</div>
      </div>
      <div class="dcol">
        <div class="dh2">이 날 새벽</div>
        <div class="kv"><span>동료</span><div>${comps}</div></div>
        <div class="kv"><span>빌드</span><div>${builds}</div></div>
      </div>
      <div class="dcol go">
        <div class="dh2">${what}</div>
        <div class="calc">${calc}</div>
        <button class="btn ${can ? 'primary glow27' : ''}" data-a="go" ${can ? '' : 'disabled'}>${isCur ? '오늘 다시 살기' : `${n.day}일 새벽으로`} · ${isCur ? '무료' : `💠${cost}`}</button>
        ${can ? '' : `<div class="muted">💠 ${cost - g.eteron} 모자라다</div>`}
      </div>`;
  }

  menu() {
    const g = this.g;
    g.paused = true;
    const m = this.modal(`
      <h2>멈춤</h2>
      <div class="actions"><button class="btn" data-a="end">여기서 끝내고 설문</button><button class="btn primary" data-a="go">계속</button></div>`);
    m.querySelector('[data-a="go"]').onclick = () => { this.closeModal(); g.paused = false; };
    m.querySelector('[data-a="end"]').onclick = () => { this.closeModal(); g.finish('quit'); };
  }

  result(result, sm) {
    const g = this.g;
    const title = { win: `보석 ${sm.gems.length}개 · 시험 통과`, quit: '중간에 끝냄', gaveup: '운명 나무에서 끝냄' }[result] || '끝';
    const M = sm.metrics;
    const rows = [
      ['결과 · 날', `${title} · ${sm.day}일`],
      ['보석', sm.gems.map((b) => BRANCH[b].name).join(', ') || '-'],
      ['켜 본 빌드', sm.buildsEver.map((b) => BRANCH[b].name).join(', ') || '-'],
      ['되돌림 횟수 (쓰러져서)', `${M['되돌림 횟수']} (${sm.forcedRewinds})`],
      ['다른 가지로 건너감', M['다른 가지로 건너감']],
      ['되돌린 거리(평균 칸)', M['되돌린 거리']],
      ['되돌린 뒤 다른 빌드', M['되돌린 뒤 다른 빌드']],
      ['나무의 갈림', M['갈림 수']],
      ['되돌림 기록', sm.rewindLog.join(' · ') || '-'],
      ['합류 · 처치 · 남은 💠', `${sm.joins} · ${sm.kills} · ${sm.eteron}`],
      ['플레이 시간', `${sm.minutes}분`],
    ];
    const qs = g.questions.map((q, i) => `<div class="q">${esc(q)}<div class="scale">${[1, 2, 3, 4, 5].map((v) => `<label><input type="radio" name="q${i}" value="${v}"><span>${v}</span></label>`).join('')}</div></div>`).join('');
    const m = this.modal(`
      <div class="eyebrow">${result === 'win' ? '운명의 끝' : '운명 나무'}</div>
      <h2>${title}</h2>
      <div class="note">신의 대리인: "${result === 'win' ? '두 덕을 품었구나. 작은 불이 조금 커졌다.' : '운명은 여기서 멈춘다. 그대가 본 갈래를 말해 다오.'}"</div>
      <div class="grid2">
        <div><table class="stats">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join('')}</table></div>
        <div><b>설문 (1 전혀 아니다 ~ 5 매우 그렇다)</b>${qs}<div class="q">메모<textarea data-k="memo" placeholder="${esc(g.proto.memoHint || '')}"></textarea></div></div>
      </div>
      <div class="actions">
        <span class="muted filestate" data-k="filestate"></span>
        <button class="btn" data-a="json">JSON 내려받기</button>
        <button class="btn" data-a="restart">새 게임</button>
        <button class="btn primary" data-a="save">저장하고 허브로</button>
      </div>`, 'resm');
    const answers = () => ({ ratings: g.questions.map((_, i) => Number(m.querySelector(`input[name="q${i}"]:checked`)?.value || 0)), memo: m.querySelector('[data-k="memo"]').value });
    const endedAt = new Date().toISOString();
    const record = () => ({
      proto: g.protoId, hypothesis: g.proto.hypothesis, variant: g.variant, date: endedAt, startedAt: g.startedAt,
      summary: sm, answers: answers(), params: g.p, log: { events: g.log },
    });
    const fileState = m.querySelector('[data-k="filestate"]');
    const post = async (status) => {
      const r = record();
      const ok = await postRun(r, status);
      fileState.textContent = ok ? `파일에 기록됨: runs/${runId(r)}.json` : '파일 기록 꺼짐(개발 서버를 다시 시작하세요)';
    };
    let timer = 0;
    m.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => post('draft'), 600); });
    post('draft');
    const trySave = () => saveRun(record()) || confirm('브라우저에 저장하지 못했습니다. 그래도 나갈까요?');
    m.querySelector('[data-a="json"]').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(record(), null, 2)], { type: 'application/json' }));
      a.download = `afterlife-${g.protoId}-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    };
    const leave = async (go) => { if (!trySave()) return; clearTimeout(timer); await post('saved'); go(); };
    m.querySelector('[data-a="restart"]').onclick = () => leave(() => location.reload());
    m.querySelector('[data-a="save"]').onclick = () => leave(() => { location.href = location.pathname; });
  }
}
