import { BRANCHES, BRANCH, COMPANION } from '../v26/content26.js';
import { ENC, VARIANT_NAME } from './content28.js';
import { saveRun } from '../storage.js';
import { surveyHtml, readSurvey } from '../survey.js';
import { postRun, runId } from '../recorder.js';
import * as sfx from '../v27/sfx27.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const kc = (k) => `<kbd>${k}</kbd>`;

// P28 화면: v27 화면(.u27 스타일)을 바탕으로 '오늘 만남' 카드 · 상황 이름표 · 적대 선택 · 쓰러짐 창을 더한다
export class UI28 {
  constructor(g) {
    this.g = g;
    const root = (this.root = document.createElement('div'));
    root.className = 'u27 u28';
    root.innerHTML = `
      <div class="top">
        <div class="card day">
          <div class="dayrow"><span class="dnum" data-k="dnum"></span><span class="ph" data-k="ph"></span><span class="clock" data-k="clock"></span></div>
          <div class="phasebar"><i class="seg d"></i><i class="seg u"></i><i class="seg n"></i><b data-k="cursor"></b></div>
          <div class="sub" data-k="daysub"></div>
        </div>
        <div class="card me">
          <div class="stat"><span class="ic">❤</span><span class="bar hp"><i data-k="hp"></i></span></div>
          <div class="stat"><span class="ic">🔥</span><span class="bar hearth"><i data-k="hearth"></i></span></div>
          <div class="row"><span class="pill" data-k="wood"></span></div>
        </div>
      </div>
      <div class="side">
        <div class="card"><div class="h">오늘 만남 <span class="muted" data-k="encn"></span></div><div data-k="encs" class="encs"></div></div>
        <div class="card"><div class="h">동료 <span class="muted" data-k="slotn"></span></div><div data-k="comps" class="comps"></div></div>
        <div class="card"><div class="h">만남이 기우는 쪽</div><div data-k="tilt"></div><div class="why" data-k="tiltwhy"></div></div>
        <div class="card"><div class="h">빌드</div><div data-k="builds" class="blist"></div></div>
      </div>
      <div class="prompt" data-k="prompt"></div>
      <div class="toast" data-k="toast"></div>
      <div class="banner" data-k="banner"></div>
      <div class="keys">${kc('WASD')} 이동 ${kc('클릭')} 베기 ${kc('Shift')} 구르기 ${kc('E')} 상호작용 ${kc('F')} 울타리 ${kc('N')} 낮 건너뛰기 ${kc('M')} <span data-k="mute"></span> ${kc('Esc')} 메뉴</div>
      <div class="labels" data-k="labels"></div>
      <div class="floats" data-k="floats"></div>
      <div class="hurt" data-k="hurt"></div>
      <div class="warp" data-k="warp"></div>
      <div class="alarm" data-k="alarm"></div>`;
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
  }

  tiltFlash(b, why, amount) {
    const el = this.$('tiltwhy');
    el.innerHTML = `<span style="color:${BRANCH[b].css}">+${amount}</span> ${esc(why)}`;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
    this.render();
  }

  hurt() { const el = this.$('hurt'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }
  hearthHit() { const el = this.$('hearth').parentElement; el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit'); }
  rewindFx() { const el = this.$('warp'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); }

  alert(e) {
    const el = this.$('alarm');
    el.innerHTML = `🆘 비명이 들린다 — <b>${esc(e.name)}</b>(${esc(e.job.name)})가 마물에 둘러싸였다 · ${this.g.p.dangerTime}초 안에 구하라`;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    this.render();
  }

  float(x, y, z, text, color) {
    const el = document.createElement('div');
    el.className = 'flt';
    el.textContent = text;
    el.style.color = color;
    this.$('floats').appendChild(el);
    this.floatList.push({ el, x, y, z, t: 0, dx: (Math.random() - 0.5) * 30 });
  }

  encStatus(e) {
    if (e.done) return `<span class="res">${esc(e.method || '놓침')} · ${esc(e.outcome)}</span>`;
    if (!e.seen) return e.kind === 'danger' && e.state === 'danger' ? `<span class="hot">⏱ ${Math.ceil(e.timer)}초</span>` : '<span class="muted">아직 못 만남</span>';
    return {
      hunt: e.variant === 'boar' ? (e.state === 'fight' ? `멧돼지에게 밀리는 중 ❤${Math.max(0, Math.round(e.hp))}` : '') : '늑대와 싸우는 중',
      danger: e.state === 'danger' ? `<span class="hot">⏱ ${Math.ceil(e.timer)}초${e.variant === 'drag' ? ' · 끌려가는 중' : ''}</span>` : '',
      hostile: '길을 막고 있음',
      help: e.state === 'trapped' ? `나무에 깔림 ${e.chops}/${this.g.p.rescueChops}` : e.state === 'sick' ? `앓는 중 · 둘레 그림자 정화 ${e.cured}/${this.g.p.cureShadows}` : e.state === 'follow' ? `따라오는 중 ❤${Math.max(0, Math.round(e.hp))}` : '',
    }[e.kind] || '';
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
      ? s.builds.map((b) => `<div class="bl" style="--c:${BRANCH[b.branch].css}"><b>◆ ${BRANCH[b.branch].name}</b><span>${b.day}일 켜짐</span></div>`).join('')
      : '<div class="muted">같은 갈래 동료 둘이면 빌드가 켜진다</div>';
    this.renderEncs();
    this.$('mute').textContent = sfx.isMuted() ? '소리 꺼짐' : '소리';
  }

  renderEncs() {
    const g = this.g;
    this.$('encs').innerHTML = g.encs.map((e) => {
      const d = ENC[e.kind];
      const who = e.seen || e.done ? `${e.persona ? `<span class="persona">${esc(e.persona.name)}</span> ` : ''}${esc(e.name)} · ${esc(e.job.name)}<span class="muted">(${BRANCH[e.branch].name})</span>` : '<span class="muted">누군가</span>';
      const vn = e.variant && VARIANT_NAME[e.variant] ? VARIANT_NAME[e.variant] : d.name;
      return `<div class="enc ${e.done ? 'done' : ''}" style="--c:${d.css}"><span class="ei">${d.icon}</span><div><div class="en"><b>${vn}</b> ${who}</div><div class="es" data-e="${e.id}">${this.encStatus(e)}</div></div></div>`;
    }).join('');
    this.$('encn').textContent = `${g.encs.filter((e) => e.done).length}/${g.encs.length}`;
  }

  frame() {
    const g = this.g;
    const s = g.s;
    const p = g.p;
    const len = s.phase === 'day' ? p.dayLen : s.phase === 'dusk' ? p.duskLen : p.nightLen;
    const nm = s.phase === 'day' ? '☀ 낮' : s.phase === 'dusk' ? '🌇 해질녘' : '🌙 밤';
    this.$('dnum').textContent = `${s.day}일`;
    this.$('ph').textContent = `${nm} · ${p.days}일 중`;
    this.$('clock').textContent = fmt(Math.max(0, len - s.t));
    const tot = p.dayLen + p.duskLen + p.nightLen;
    const at = s.phase === 'day' ? s.t : s.phase === 'dusk' ? p.dayLen + s.t : p.dayLen + p.duskLen + s.t;
    this.$('cursor').style.left = `${(at / tot) * 100}%`;
    this.$('daysub').innerHTML = `<span class="muted">해가 지면 남은 사람들은 떠나거나 밤을 맞는다</span>`;
    this.$('hp').style.width = `${(s.player.hp / p.playerHp) * 100}%`;
    this.$('hearth').style.width = `${(s.hearthHp / p.hearthHp) * 100}%`;
    this.$('wood').textContent = `🪵 ${s.wood}`;
    for (const c of s.comps) {
      const el = this.root.querySelector(`[data-c="${CSS.escape(c.id)}"]`);
      if (el) el.style.width = `${Math.max(0, c.hp / COMPANION[c.branch].hp) * 100}%`;
    }
    for (const e of g.encs) {
      const el = this.root.querySelector(`[data-e="${CSS.escape(e.id)}"]`);
      if (el) { const h = this.encStatus(e); if (el.innerHTML !== h) el.innerHTML = h; }
    }
    const n = g.nearest();
    const pr = this.$('prompt');
    if (n) {
      const txt = {
        tree: `${kc('E')} 나무 베기`,
        shadow: n.o?.cure && !n.o.cure.done ? `${kc('E')} 그림자 정화 · <b>${esc(n.o.cure.name)}의 병 고치기</b> ${n.o.cure.cured}/${p.cureShadows}` : `${kc('E')} 그림자 정화 <span class="muted">정화 쪽으로 기움</span>`,
        deer: `${kc('E')} 사냥감 챙기기 <span class="muted">가로챔 · 🪵+${p.trade ? p.stealWood : 2} · 사냥꾼이 ${p.trade ? '밤에 앙갚음하러 온다' : '화낸다'}</span>`,
        trapped: `${kc('E')} 나무를 베어 꺼내기 ${n.o?.chops ?? 0}/${p.rescueChops}`,
      }[n.kind];
      if (pr.innerHTML !== txt) pr.innerHTML = txt;
      pr.classList.add('on');
    } else pr.classList.remove('on');
  }

  labels() {
    const g = this.g;
    const list = [];
    for (const e of g.encs) {
      if (e.gone || e.dead) continue;
      const d = ENC[e.kind];
      let t = `${e.variant && VARIANT_NAME[e.variant] ? VARIANT_NAME[e.variant] : d.name}${e.seen ? ` · ${e.job.name}` : ''}`;
      if (e.kind === 'hunt' && e.variant === 'boar' && e.state === 'fight') t = `${e.name} ❤${Math.max(0, Math.round(e.hp))} · 멧돼지에게 밀린다`;
      if (e.kind === 'danger' && e.state === 'danger') t = `⏱ ${Math.ceil(e.timer)} · ${e.name}를 구하라`;
      if (e.kind === 'help' && e.state === 'follow') t = `${e.name} ❤${Math.max(0, Math.round(e.hp))}`;
      if (e.done && e.state === 'leave') t = `${e.name}`;
      list.push({ x: e.x, z: e.z, h: 3.9, t, c: d.css, edge: (e.kind === 'danger' && e.state === 'danger') || (e.kind === 'hunt' && e.variant === 'boar' && e.state === 'fight' && e.seen) });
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
      let { x, y } = p;
      let text = L.t;
      if (!p.ok) {
        if (!L.edge) { el.style.display = 'none'; return; }
        // 화면 밖의 위급 상황: 가장자리에 화살표로
        const pl = g.s.player;
        const a = Math.atan2(L.z - pl.z, L.x - pl.x);
        const cx = g.w / 2; const cy = g.h / 2;
        const k = Math.min((g.w / 2 - 80) / Math.abs(Math.cos(a) || 1e-3), (g.h / 2 - 60) / Math.abs(Math.sin(a) || 1e-3));
        x = Math.min(g.w - 330, Math.max(110, cx + Math.cos(a) * k));
        y = Math.min(g.h - 70, Math.max(150, cy + Math.sin(a) * k));
        const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
        text = `${arrows[Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8]} 🆘 ${L.t}`;
      }
      el.style.display = 'block';
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      el.style.color = L.c;
      el.classList.toggle('small', !!L.small);
      el.classList.toggle('edge', !p.ok);
      if (el.textContent !== text) el.textContent = text;
    });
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

  closeModal() { this.m?.remove(); this.m = null; }

  meet({ who, job, branch, text, onYes, onNo, yes = '동료로 들인다', no = '보낸다' }) {
    const g = this.g;
    g.paused = true;
    const counts = BRANCHES.map((b) => `<span style="color:${BRANCH[b].css}">${BRANCH[b].name} ${g.s.comps.filter((c) => c.branch === b).length}</span>`).join(' · ');
    const m = this.modal(`
      <div class="eyebrow">${esc(who)}</div>
      <h2><span style="color:${BRANCH[branch].css}">◆</span> ${esc(job.name)} <span class="muted">· ${BRANCH[branch].name}</span></h2>
      <p>${esc(text)}</p>
      <div class="note">지금 동료: ${counts} · 같은 갈래 둘이면 빌드가 켜진다 · 칸 ${g.s.comps.length}/${g.p.slots}</div>
      <div class="actions"><button class="btn" data-a="no">${esc(no)}</button><button class="btn primary" data-a="yes">${esc(yes)}</button></div>`, 'meetm');
    m.querySelector('.modal').style.setProperty('--c', BRANCH[branch].css);
    m.querySelector('[data-a="no"]').onclick = () => { this.closeModal(); g.paused = false; onNo?.(); };
    m.querySelector('[data-a="yes"]').onclick = () => { this.closeModal(); g.paused = false; onYes(); };
  }

  hostile(e, h) {
    const g = this.g;
    g.paused = true;
    const can = g.s.wood >= g.p.bribeWood;
    const T = g.p.trade;
    const gang = e.variant === 'gang';
    const fightDesc = T ? `강하다(체력 ${g.p.banditHp}${gang ? ` · 고블린 ${g.p.gangGoblins} 함께` : ''}). 이기면 굴복 — 다친 채 동료가 된다` : '이기면 굴복한다 — 동료로 들일 수 있다';
    const bribeDesc = T ? `동료는 못 얻는다. 오늘 밤 그의 무리가 화로를 지켜 준다(마물 -${Math.round(g.p.debtNightCut * 100)}%)` : '말로 푼다 · 관계가 좋아진다';
    const fleeDesc = T ? `오늘 밤 ${gang ? '무리 전체가' : '무리와 함께'} 쳐들어온다` : '오늘 밤 무리와 함께 찾아온다';
    const m = this.modal(`
      <div class="eyebrow">⚔ 적대 · ${e.persona ? `${esc(e.persona.name)} ` : ''}${esc(e.name)}</div>
      <h2>${gang ? '도적 무리가' : '도적이'} 길을 막았다 <span class="muted">· 전직 ${esc(e.job.name)}(${BRANCH[e.branch].name})</span></h2>
      <p>칼끝을 겨눈다. "가진 나무 ${g.p.bribeWood}개를 내놓으면 곱게 보내 주지."</p>
      <div class="opts">
        <button class="opt" data-a="fight" style="--c:#ff7a7a"><b>⚔ 싸운다</b><span>${fightDesc}</span></button>
        <button class="opt" data-a="bribe" style="--c:#6fe08a" ${can ? '' : 'disabled'}><b>🪵${g.p.bribeWood} 준다</b><span>${bribeDesc}${can ? '' : ` (🪵${g.s.wood})`}</span></button>
        <button class="opt" data-a="flee" style="--c:#aab3c6"><b>↩ 물러난다</b><span>${fleeDesc}</span></button>
      </div>`, 'meetm');
    m.querySelector('.modal').style.setProperty('--c', '#e0507a');
    for (const k of ['fight', 'bribe', 'flee']) {
      m.querySelector(`[data-a="${k}"]`).onclick = () => { this.closeModal(); g.paused = false; h[k](); };
    }
  }

  // 여러 갈래 선택(맞바꿈판): opts [{k, label, desc, c, disabled}], h[k]()
  choice({ eyebrow, title, text, color, opts }, h) {
    const g = this.g;
    g.paused = true;
    const m = this.modal(`
      <div class="eyebrow">${esc(eyebrow)}</div>
      <h2>${esc(title)}</h2>
      <p>${esc(text)}</p>
      <div class="opts">${opts.map((o) => `<button class="opt" data-a="${o.k}" style="--c:${o.c}" ${o.disabled ? 'disabled' : ''}><b>${esc(o.label)}</b><span>${esc(o.desc)}</span></button>`).join('')}</div>`, 'meetm');
    m.querySelector('.modal').style.setProperty('--c', color);
    for (const o of opts) m.querySelector(`[data-a="${o.k}"]`).onclick = () => { this.closeModal(); g.paused = false; h[o.k](); };
  }

  swap(comps, onPick, onDecline) {
    const g = this.g;
    g.paused = true;
    const m = this.modal(`
      <h2>동료 칸이 가득하다</h2>
      <div class="note">누구를 떠나보낼까? 떠난 동료는 돌아오지 않는다.</div>
      <div class="choices">${comps.map((c) => `<button class="choice" data-id="${esc(c.id)}" style="--c:${BRANCH[c.branch].css}"><div class="n">◆ ${esc(c.jobName)} ${esc(c.name)}</div><div class="d">${BRANCH[c.branch].name}${c.persona ? ` · ${esc(c.persona)}` : ''}${c.injured ? ' · 부상' : ''}</div></button>`).join('')}</div>
      <div class="actions"><button class="btn" data-a="no">들이지 않는다</button></div>`);
    m.querySelectorAll('.choice').forEach((b) => { b.onclick = () => { this.closeModal(); g.paused = false; onPick(b.dataset.id); }; });
    m.querySelector('[data-a="no"]').onclick = () => { this.closeModal(); g.paused = false; onDecline?.(); };
  }

  down(why) {
    const g = this.g;
    const m = this.modal(`
      <div class="eyebrow">${g.s.day}일</div>
      <h2>${esc(why)}</h2>
      <p>그날 새벽부터 다시 산다. 같은 사람들이 같은 사정에 처해 있다 — 이번엔 다르게 풀어 볼 수 있다.</p>
      <div class="actions"><button class="btn" data-a="end">여기서 끝내고 설문</button><button class="btn primary glow27" data-a="again">${g.s.day}일 새벽부터 다시</button></div>`);
    m.querySelector('[data-a="again"]').onclick = () => { this.closeModal(); g.restartDay(); };
    m.querySelector('[data-a="end"]').onclick = () => { this.closeModal(); g.finish('quit'); };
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
    const title = { done: `${g.p.days}일을 버텼다`, quit: '중간에 끝냄' }[result] || '끝';
    const M = sm.metrics;
    const methods = [...new Set(sm.encounters.map((r) => r.method).filter(Boolean))];
    const rows = [
      ['결과 · 날', `${title} · ${sm.day}일`],
      ['만난 NPC 수', M['만난 NPC 수']],
      ['만난 상황 종류', M['만난 상황 종류']],
      ['푼 방법 종류', `${M['푼 방법 종류']} (${methods.join(', ') || '-'})`],
      ['구하지 못한 수', M['구하지 못한 수']],
      ['합류 · 켜 본 빌드', `${sm.joins} · ${sm.buildsEver.map((b) => BRANCH[b].name).join(', ') || '-'}`],
      ['다시 산 날', sm.restarts],
      ['처치 · 플레이 시간', `${sm.kills} · ${sm.minutes}분`],
    ];
    const log = sm.encounters.map((r) => `<div>${r.day}일 ${ENC[r.kind]?.icon ?? this.encIcon?.(r.kind) ?? "•"} ${esc(r.who ? `${r.who}(${r.job})` : r.job)} — ${esc(r.method || '놓침')} · ${esc(r.outcome)}</div>`).join('') || '<div class="muted">없음</div>';
    const m = this.modal(`
      <div class="eyebrow">만남의 기록</div>
      <h2>${title}</h2>
      <div class="grid2">
        <div><table class="stats">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join('')}</table><div class="elog">${log}</div></div>
        <div class="survey">${surveyHtml(g.proto, g.questions)}</div>
      </div>
      <div class="actions">
        <span class="muted filestate" data-k="filestate"></span>
        <button class="btn" data-a="json">JSON 내려받기</button>
        <button class="btn" data-a="restart">새 게임</button>
        <button class="btn primary" data-a="save">저장하고 허브로</button>
      </div>`, 'resm');
    const answers = () => readSurvey(m, g.questions);
    const endedAt = new Date().toISOString();
    const record = () => ({ proto: g.protoId, hypothesis: g.proto.hypothesis, variant: g.variant, date: endedAt, startedAt: g.startedAt, summary: sm, answers: answers(), params: g.p, log: { events: g.log } });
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
    m.querySelector('[data-a="save"]').onclick = () => leave(() => { location.href = new URLSearchParams(location.search).get('from') === 'fate' ? '/fate.html' : location.pathname; });
  }
}
