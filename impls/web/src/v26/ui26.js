import { BRANCHES, BRANCH } from './content26.js';
import { saveRun } from '../storage.js';
import { postRun, runId } from '../recorder.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// P26 화면: 상단 정보 · 동료 칸 넷 · 만남 기울기 · 이름표 · 운명 나무 · 결과 설문
export class UI26 {
  constructor(g) {
    this.g = g;
    const root = (this.root = document.createElement('div'));
    root.className = 'u26';
    root.innerHTML = `
      <div class="top">
        <div class="box day"><div class="dl" data-k="day"></div><div class="bar"><i data-k="phase"></i></div><div class="sub" data-k="trial"></div></div>
        <div class="box me">
          <div>❤ <span class="bar hp"><i data-k="hp"></i></span></div>
          <div>🔥 <span class="bar hearth"><i data-k="hearth"></i></span></div>
          <div class="row"><span data-k="eteron"></span><span data-k="wood"></span><span data-k="gems"></span></div>
        </div>
      </div>
      <div class="side">
        <div class="box"><b>동료</b><div data-k="comps" class="comps"></div></div>
        <div class="box"><b>만남이 기우는 쪽</b><div data-k="tilt"></div><div class="sub" data-k="tiltwhy"></div></div>
        <div class="box"><b>빌드</b><div data-k="builds" class="sub"></div></div>
      </div>
      <div class="prompt" data-k="prompt"></div>
      <div class="toast" data-k="toast"></div>
      <div class="banner" data-k="banner"></div>
      <div class="keys">WASD 이동 · 클릭 베기 · Shift 구르기 · E 말 걸기/나무/정화 · F 울타리(🪵2) · T 운명 나무(화로 곁) · N 낮 건너뛰기 · 휠 확대 · Esc 메뉴</div>
      <div class="labels" data-k="labels"></div>
      <div class="hurt" data-k="hurt"></div>`;
    g.container.appendChild(root);
    this.$ = (k) => root.querySelector(`[data-k="${k}"]`);
    this.labelPool = [];
    this.toastT = 0;
  }

  hint() {}

  toast(text, sec = 2) {
    const el = this.$('toast');
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('on'), sec * 1000);
  }

  banner(title, sub, color) {
    const el = this.$('banner');
    el.innerHTML = `<div class="t" style="color:${color}">${esc(title)}</div><div>${esc(sub)}</div>`;
    el.classList.add('on');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => el.classList.remove('on'), 4200);
  }

  tiltFlash(b, why) {
    this.$('tiltwhy').innerHTML = `<span style="color:${BRANCH[b].css}">+${this.g.p.tiltStep}</span> ${esc(why)}`;
    this.render();
  }

  hurt() {
    const el = this.$('hurt');
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  hearthHit() {}

  // 자주 바뀌지 않는 칸
  render() {
    const g = this.g;
    const s = g.s;
    const sh = g.shares();
    this.$('tilt').innerHTML = BRANCHES.map((b) => `<div class="tilt"><span style="color:${BRANCH[b].css}">${BRANCH[b].name}</span><span class="bar"><i style="width:${Math.round(sh[b] * 200)}%;background:${BRANCH[b].css}"></i></span><span>${Math.round(sh[b] * 100)}%</span></div>`).join('');
    const slots = [];
    for (let i = 0; i < g.p.slots; i++) {
      const c = s.comps[i];
      slots.push(c
        ? `<div class="slot" style="border-color:${BRANCH[c.branch].css}"><span class="dot" style="background:${BRANCH[c.branch].css}"></span>${esc(c.jobName)} ${esc(c.name)}${c.injured ? ' <span class="inj">부상</span>' : ''}</div>`
        : '<div class="slot empty">빈 칸</div>');
    }
    this.$('comps').innerHTML = slots.join('');
    this.$('builds').innerHTML = s.builds.length
      ? s.builds.map((b) => {
        const t = s.trials.find((x) => x.branch === b.branch);
        return `<div><span style="color:${BRANCH[b.branch].css}">◆ ${BRANCH[b.branch].name}</span> ${b.day}일 켜짐 · ${t.done ? '시험 끝' : `시험 ${t.night}일 밤`}</div>`;
      }).join('')
      : '같은 갈래 동료 둘이면 빌드가 켜진다';
  }

  frame() {
    const g = this.g;
    const s = g.s;
    const p = g.p;
    const len = s.phase === 'day' ? p.dayLen : s.phase === 'dusk' ? p.duskLen : p.nightLen;
    const nm = s.phase === 'day' ? '낮' : s.phase === 'dusk' ? '해질녘' : '밤';
    this.$('day').textContent = `${s.day}일 / ${p.daysToWin}일 · ${nm} ${fmt(Math.max(0, len - s.t))}`;
    const ph = this.$('phase');
    ph.style.width = `${(s.t / len) * 100}%`;
    ph.className = s.phase;
    const tr = s.trials.find((t) => !t.done);
    this.$('trial').innerHTML = tr ? `<span style="color:${BRANCH[tr.branch].css}">${BRANCH[tr.branch].name}의 시험: ${tr.night}일 밤${tr.night === s.day ? ' (오늘)' : ''}</span>` : '보석을 얻으려면 빌드를 켜라';
    this.$('hp').style.width = `${(s.player.hp / p.playerHp) * 100}%`;
    this.$('hearth').style.width = `${(s.hearthHp / p.hearthHp) * 100}%`;
    this.$('eteron').textContent = `💠 ${g.eteron}`;
    this.$('wood').textContent = `🪵 ${s.wood}`;
    this.$('gems').innerHTML = BRANCHES.map((b) => `<span class="gem ${g.gems.includes(b) ? 'have' : ''}" style="--c:${BRANCH[b].css}" title="${BRANCH[b].gem}">◆</span>`).join('') + ` <span class="sub">${g.gems.length}/${p.gemsToWin}</span>`;
    const n = g.nearest();
    const pr = this.$('prompt');
    if (n) {
      const txt = {
        tree: 'E 나무 베기',
        shadow: 'E 그림자 정화(정화 쪽으로 기움)',
        hearth: 'E 운명 나무 열기',
        wanderer: `E 떠돌이 ${n.o?.job?.name || ''}에게 말 걸기`,
        villager: `E ${n.o?.name}와 이야기`,
      }[n.kind];
      pr.textContent = txt;
      pr.classList.add('on');
    } else pr.classList.remove('on');
  }

  labels() {
    const g = this.g;
    const list = [];
    for (const w of g.wanderers) list.push({ x: w.x, z: w.z, h: 2.6, t: `떠돌이 ${w.job.name}`, c: '#e6e9ef' });
    if (g.s.phase !== 'night') {
      for (const v of g.village) {
        const st = g.s.villagers.find((x) => x.id === v.id);
        if (st.joined) continue;
        const known = g.known[v.id];
        const job = known ? `${v.job.name}${v.job.branch ? `·${BRANCH[v.job.branch].name}` : ''}` : '?';
        list.push({ x: v.x, z: v.z, h: 2.6, t: `${v.name} (${job})${v.canJoin || !known ? ` 마음 ${st.talks}/${g.p.villageTalksToJoin}` : ''}`, c: known && v.job.branch ? BRANCH[v.job.branch].css : '#c9c2b4' });
      }
    }
    for (const c of g.s.comps) list.push({ x: c.x, z: c.z, h: 2.3, t: c.down ? `${c.jobName} 쓰러짐` : c.jobName, c: BRANCH[c.branch].css, small: true });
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
  }

  modal(html, cls = '') {
    this.closeModal();
    const back = document.createElement('div');
    back.className = `modal-back u26m ${cls}`;
    back.innerHTML = `<div class="modal">${html}</div>`;
    this.root.appendChild(back);
    this.m = back;
    return back;
  }

  closeModal() {
    this.m?.remove();
    this.m = null;
  }

  meet({ who, job, branch, text, onYes }) {
    const g = this.g;
    g.paused = true;
    const sh = g.shares();
    const counts = BRANCHES.map((b) => `${BRANCH[b].name} ${g.s.comps.filter((c) => c.branch === b).length}`).join(' · ');
    const m = this.modal(`
      <div class="muted">${esc(who)}</div>
      <h2><span style="color:${BRANCH[branch].css}">◆</span> ${esc(job.name)} <span class="muted">(${BRANCH[branch].name})</span></h2>
      <p>${esc(text)}</p>
      <div class="muted">지금 동료: ${counts} · 같은 갈래 둘이면 빌드가 켜진다 · 동료 칸 ${g.s.comps.length}/${g.p.slots}</div>
      <div class="muted">오늘 만남 확률(참고): ${BRANCHES.map((b) => `${BRANCH[b].name} ${Math.round(sh[b] * 100)}%`).join(' · ')}</div>
      <div class="actions"><button class="btn" data-a="no">보낸다</button><button class="btn primary" data-a="yes">동료로 들인다</button></div>`);
    m.querySelector('[data-a="no"]').onclick = () => { this.closeModal(); g.paused = false; };
    m.querySelector('[data-a="yes"]').onclick = () => { this.closeModal(); g.paused = false; onYes(); };
  }

  swap(comps, onPick) {
    const g = this.g;
    g.paused = true;
    const m = this.modal(`
      <h2>동료 칸이 가득하다</h2>
      <div class="muted">누구를 떠나보낼까? (떠난 동료는 이 운명에서 돌아오지 않는다)</div>
      <div class="choices">${comps.map((c) => `<button class="choice" data-id="${c.id}"><div class="n" style="color:${BRANCH[c.branch].css}">${esc(c.jobName)} ${esc(c.name)}</div><div class="d">${BRANCH[c.branch].name}${c.injured ? ' · 부상' : ''}</div></button>`).join('')}</div>
      <div class="actions"><button class="btn" data-a="no">들이지 않는다</button></div>`);
    m.querySelectorAll('.choice').forEach((b) => { b.onclick = () => { this.closeModal(); g.paused = false; onPick(b.dataset.id); }; });
    m.querySelector('[data-a="no"]').onclick = () => { this.closeModal(); g.paused = false; };
  }

  // 운명 나무(N10): 날마다 한 줄 · 빌드가 켜진 날 표시 · 되돌림 비용
  tree(forced, title) {
    const g = this.g;
    const s = g.s;
    const days = [];
    for (let d = 1; d <= s.day; d++) {
      const lines = s.history[d] || [];
      const built = s.builds.filter((b) => b.day === d);
      const committed = !!g.snapshots[d];
      const cost = committed ? g.rewindCost(d) : null;
      const can = committed && cost <= g.eteron;
      days.push(`
        <div class="tday ${committed ? '' : 'faint'} ${d === s.day ? 'today' : ''}">
          <div class="dn">${d}일${built.map((b) => ` <span class="bdot" style="background:${BRANCH[b.branch].css}" title="${BRANCH[b.branch].name} 빌드"></span>`).join('')}</div>
          <div class="dl">${lines.length ? lines.map(esc).join('<br>') : '<span class="muted">(아직 기록 없음)</span>'}</div>
          <div class="dc">${committed ? `<button class="btn ${can ? 'primary' : ''}" data-d="${d}" ${can ? '' : 'disabled'}>${d}일 새벽으로 · 💠${cost}${cost === 0 ? '(무료)' : ''}</button>` : '<span class="muted">새겨지지 않음</span>'}</div>
        </div>`);
    }
    const m = this.modal(`
      <div class="muted">운명 나무</div>
      <h2>${esc(title || '어느 새벽으로 돌아갈까')}</h2>
      <div class="muted">돌아가면 그날 새벽의 나와 동료·마을과의 관계로 돌아간다. 그 뒤의 만남·마물·무리 방향은 새로 정해진다. 💠에테론·◆보석·마을 사람의 직업을 안 것은 남는다. 빌드가 켜지기 전으로 돌아가면 만남이 다른 갈래로 기운다.</div>
      <div class="tree">${days.join('')}</div>
      <div class="actions">
        <span class="muted">💠 ${g.eteron} · ◆ ${g.gems.map((b) => BRANCH[b].name).join(', ') || '없음'}</span>
        <button class="btn" data-a="end">여기서 끝내고 설문</button>
        ${forced ? '' : '<button class="btn" data-a="close">닫기</button>'}
      </div>`, 'treem');
    m.querySelectorAll('[data-d]').forEach((b) => {
      b.onclick = () => {
        this.closeModal();
        g.paused = false;
        g.rewind(Number(b.dataset.d));
        this.render();
      };
    });
    m.querySelector('[data-a="end"]').onclick = () => { this.closeModal(); g.finish(forced ? 'gaveup' : 'quit'); };
    m.querySelector('[data-a="close"]')?.addEventListener('click', () => { this.closeModal(); g.paused = false; });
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
    const title = { win: `🏁 보석 ${sm.gems.length}개 · 시험 통과`, quit: '중간에 끝냄', gaveup: '운명 나무에서 끝냄' }[result] || '끝';
    const rows = [
      ['결과 · 날', `${title} · ${sm.day}일`],
      ['보석', sm.gems.map((b) => BRANCH[b].name).join(', ') || '-'],
      ['켜 본 빌드', sm.buildsEver.map((b) => BRANCH[b].name).join(', ') || '-'],
      ['되돌림 횟수 (쓰러져서)', `${sm.metrics['되돌림 횟수']} (${sm.forcedRewinds})`],
      ['되돌린 거리(평균 며칠 전)', sm.metrics['되돌린 거리']],
      ['되돌린 뒤 다른 빌드', sm.metrics['되돌린 뒤 다른 빌드']],
      ['되돌림 기록', sm.rewindLog.join(' · ') || '-'],
      ['합류 · 처치 · 남은 💠', `${sm.joins} · ${sm.kills} · ${sm.eteron}`],
      ['플레이 시간', `${sm.minutes}분`],
    ];
    const qs = g.questions.map((q, i) => `<div class="q">${esc(q)}<div class="scale">${[1, 2, 3, 4, 5].map((v) => `<label><input type="radio" name="q${i}" value="${v}"><span>${v}</span></label>`).join('')}</div></div>`).join('');
    const m = this.modal(`
      <h2>${title}</h2>
      <div class="muted">신의 대리인: "${result === 'win' ? '두 덕을 품었구나. 작은 불이 조금 커졌다.' : '운명은 여기서 멈춘다. 그대가 본 갈래를 말해 다오.'}"</div>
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
