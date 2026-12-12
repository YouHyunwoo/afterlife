import './style.css';
import './theme-orb.css';
import { PROTOS, DEFAULT_PARAMS, CORE_HYPOTHESIS } from './protos.js';
import { loadRuns, clearRuns, loadTuned } from './storage.js';
import { syncRuns } from './recorder.js';
import { Game } from './game/Game.js';
import { Village } from './v18/village18.js';
import './v18/style18.css';
import * as bot18 from './v18/bot18.js';
import { Town } from './v20/town20.js';
import './v20/style20.css';
import * as bot20 from './v20/bot20.js';
import { Town21 } from './v21/town21.js';
import './v21/style21.css';
import * as bot21 from './v21/bot21.js';
import { Delve23 } from './v23/delve23.js';
import './v23/style23.css';
import * as bot23 from './v23/bot23.js';
import { Town24 } from './v24/town24.js';
import './v24/style24.css';
import { Town25 } from './v25/town25.js';
import './v25/style25.css';
import { Fate26 } from './v26/fate26.js';
import './v26/style26.css';
import { Fate27 } from './v27/fate27.js';
import './v27/style27.css';
import { Meet28 } from './v28/meet28.js';
import './v28/style28.css';
import { Life29 } from './v29/life29.js';
import './v29/style29.css';
import { Life30 } from './v30/life30.js';
import './v30/style30.css';
import { Town26 } from './v26x/town26.js';
import './v26x/style26.css';
import { Town27 } from './v27x/town27.js';
import './v27x/style27.css';
import { Life31 } from './v31/life31.js';
import './v31/style31.css';
import * as bot from './game/bot.js';
import * as sfx from './game/sfx.js';

window.afterlifeBot = bot;
window.afterlifeBot18 = bot18;
window.afterlifeBot20 = bot20;
window.afterlifeBot21 = bot21;
window.afterlifeBot23 = bot23;

const app = document.getElementById('app');
const id = new URLSearchParams(location.search).get('p');

if (id && PROTOS[id]) startProto(id);
else renderHub();

function startProto(protoId) {
  const proto = PROTOS[protoId];
  document.title = `${proto.hypothesis} ${proto.title} · Afterlife`;
  app.className = 'game';
  const base = { ...DEFAULT_PARAMS, ...proto.params, ...loadTuned(protoId) };
  const launch = (patch = {}, variant = '') => {
    app.innerHTML = '';
    const seed = base.randomSeed ? { seed: 1 + Math.floor(Math.random() * 1e6) } : {};
    const Engine = proto.engine === 'v31' ? Life31 : proto.engine === 'v30' ? Life30 : proto.engine === 'v29' ? Life29 : proto.engine === 'v28' ? Meet28 : proto.engine === 'v27x' ? Town27 : proto.engine === 'v26x' ? Town26 : proto.engine === 'v27' ? Fate27 : proto.engine === 'v26' ? Fate26 : proto.engine === 'v25' ? Town25 : proto.engine === 'v24' ? Town24 : proto.engine === 'v23' ? Delve23 : proto.engine === 'v21' ? Town21 : proto.engine === 'v20' ? Town : proto.engine === 'v18' ? Village : Game;
    window.game = new Engine(app, protoId, proto, { ...base, ...patch, ...seed }, variant);
  };
  if (!proto.startChoice) {
    launch();
    return;
  }
  const sc = proto.startChoice;
  const done = new Set(loadRuns().filter((r) => r.proto === protoId && !r.bot).map((r) => r.variant));
  app.innerHTML = `
    <div class="modal-back"><div class="modal">
      <div class="muted">${proto.hypothesis} · ${proto.title}</div>
      <h2>${sc.title}</h2>
      <div class="muted">${sc.desc}</div>
      <div class="choices">${sc.options.map((o, i) => `<button class="choice" data-i="${i}"><div class="n">${o.label}${sc.showDone && done.has(o.label) ? ' <span class="ptag">해 봄</span>' : ''}</div><div class="d">${o.desc}</div></button>`).join('')}</div>
      <div class="actions"><a class="btn" href="${location.pathname}">허브로</a></div>
    </div></div>`;
  app.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => {
    sfx.unlock(); // 쓸기는 클릭을 쓰지 않으므로 시작 선택 클릭에서 소리를 켠다
    const o = sc.options[Number(b.dataset.i)];
    launch(o.patch, o.label);
  }));
}

function renderHub() {
  document.title = 'Afterlife 재미 가설 프로토타입';
  app.className = '';
  const runs = loadRuns();
  const cardOf = ([pid, p]) => `
    <div class="card">
      <div class="tag">${p.hypothesis} · ${p.label || pid.toUpperCase()}</div>
      <h2>${p.title}</h2>
      <p>${p.statement}</p>
      <p style="color:var(--muted)">${p.how}</p>
      <div><div class="sig-ok">성공 신호</div><ul>${p.pass.map((x) => `<li>${x}</li>`).join('')}</ul></div>
      <div><div class="sig-bad">실패 신호</div><ul>${p.fail.map((x) => `<li>${x}</li>`).join('')}</ul></div>
      <div style="margin-top:auto"><a class="btn primary" href="?p=${pid}">플레이</a></div>
    </div>`;
  const shown = Object.entries(PROTOS).filter(([, p]) => !p.hidden);
  const now = shown.filter(([, p]) => p.now).sort((a, b) => a[1].nowOrder - b[1].nowOrder).map(cardOf).join('');
  // 지난 판: 번호가 큰(최근) 판부터. 번호가 없는 판은 맨 뒤
  const num = (pid) => { const m = /^p(\d+)/i.exec(pid); return m ? Number(m[1]) : -1; };
  const past = shown.filter(([, p]) => !p.now).sort((a, b) => num(b[0]) - num(a[0])).map(cardOf).join('');
  const runRows = runs.map((r) => {
    const p = PROTOS[r.proto];
    const checks = (p?.checks || []).map((c) => { const [v, ok] = c.eval(r.summary); return `${ok ? '●' : '○'} ${v}`; }).join(' · ');
    const ratings = r.answers?.ratings?.map((v) => v || '-').join(' / ');
    return `<tr><td>${new Date(r.date).toLocaleString('ko-KR')}</td><td>${r.hypothesis} ${p?.title || r.proto}</td><td>${r.variant || '-'}</td>
      <td>${checks}</td><td>${ratings || '-'}</td><td>${escapeHtml(r.answers?.memo || '')}</td></tr>`;
  }).join('');
  app.innerHTML = `
    <div class="hub">
      <p><a class="btn primary" href="/fate.html">운명 나무 프로토타입 페이지(지금 기획) →</a></p>
      <h1>Afterlife · 재미 가설 프로토타입</h1>
      <p class="lead">정신을 잃은 주인공은 사후세계의 문턱에서 마을을 지키는 임무를 받았습니다. 낮에는 자원을 수집하고 밤에 쳐들어오는 적들을 막으세요.<br>
      가설마다 작은 프로토타입이 있습니다. '지금 검증할 것'부터 플레이하고 결과 화면에서 설문을 저장하세요.</p>
      <div class="core"><b>핵심 재미 가설</b><br>${CORE_HYPOTHESIS}</div>
      <h2>지금 검증할 것 · 하나에 질문 하나</h2>
      <p class="lead">새 시스템을 따로따로 시험합니다. 통과한 것만 나중에 MVP에서 합칩니다. 켬/끔이 있는 판은 둘 다 해 보세요.</p>
      <div class="cards">${now}</div>
      <h2>지난 판</h2>
      <div class="cards">${past}</div>
      <div class="runs">
        <h2>최근 결과</h2>
        <p class="lead" id="filestate">파일 기록 확인 중…</p>
        ${runs.length ? '<p><button class="btn" id="copy">전체 기록 복사</button> <button class="btn" id="dl">전체 기록 내려받기</button></p>' : ''}
        ${runs.length ? `<table><thead><tr><th>시각</th><th>가설</th><th>변형</th><th>판정 참고</th><th>설문</th><th>메모</th></tr></thead><tbody>${runRows}</tbody></table>
          <div style="margin-top:10px"><button class="btn" id="clear">기록 지우기</button></div>` : '<p class="lead">아직 저장된 결과가 없습니다.</p>'}
      </div>
    </div>`;
  syncRuns(runs).then((s) => {
    const el = app.querySelector('#filestate');
    if (!el) return;
    el.textContent = s
      ? `파일 기록 켜짐: impls/web/runs에 ${s.total}판${s.uploaded ? ` · 방금 ${s.uploaded}판 올림` : ''}`
      : '파일 기록 꺼짐: 터미널에서 개발 서버를 멈추고(Ctrl+C) npm run dev로 다시 시작하세요.';
  });
  app.querySelector('#copy')?.addEventListener('click', async (e) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(loadRuns()));
      e.target.textContent = '복사했습니다';
    } catch {
      e.target.textContent = '복사하지 못했습니다. 내려받기를 쓰세요';
    }
  });
  app.querySelector('#dl')?.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(loadRuns(), null, 2)], { type: 'application/json' }));
    a.download = `afterlife-runs-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  app.querySelector('#clear')?.addEventListener('click', () => {
    if (confirm('저장된 결과를 모두 지울까요?')) { clearRuns(); renderHub(); }
  });
}

function escapeHtml(s) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
