// 운명 나무 컨셉(gem C2)의 프로토타입 페이지. gem 기록(가설 · 프로토타입 · 회차 · 판정 · 결정)을 그대로 읽어 보여 준다.
// 예전 컨셉의 판은 index.html(허브)에 그대로 있다.
import './fatehub.css';

const json = (g) => Object.values(g);
const HYPOS = json(import.meta.glob('../../../../gem/hypotheses/*.json', { eager: true, import: 'default' }));
const PROTOS = json(import.meta.glob('../../../../gem/builds/prototypes/*.json', { eager: true, import: 'default' }));
const RUNS = json(import.meta.glob('../../../../gem/runs/*.json', { eager: true, import: 'default' }));
const CONCEPTS = import.meta.glob('../../../../gem/concept/*.md', { eager: true, query: '?raw', import: 'default' });

// 빌드 경로에 ?p=가 없는 예전 판
const WEB_FALLBACK = { P01: ['p26'], 'P01.1': ['p26'], 'P01.2': ['p26b'] };
const STATE_ORDER = ['플레이 대기', '구현 중', '계획', '통과', '미통과', '보류', '채택', '반려'];
const STATE_CLASS = { '플레이 대기': 'wait', '구현 중': 'wip', 계획: 'wip', 통과: 'ok', 채택: 'ok', 미통과: 'bad', 반려: 'bad', 보류: 'hold' };

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const protoNum = (id) => id.slice(1).split('.').map(Number);
const byIdDesc = (a, b) => { const x = protoNum(a.id); const y = protoNum(b.id); return y[0] - x[0] || (y[1] || 0) - (x[1] || 0); };

function concept() {
  const key = Object.keys(CONCEPTS).sort().pop();
  const md = key ? CONCEPTS[key] : '';
  const title = ((md.match(/^# (.+)$/m) || [])[1] || '').replace(/^C\d+\s*—\s*/, '');
  const line = (md.match(/## 한 줄 소개\s+([^\n]+)/) || [])[1] || '';
  const core = [...md.matchAll(/^\d+\. \*\*(.+?)\*\* — (.+)$/gm)].map((m) => [m[1], m[2]]);
  return { title, line, core };
}

function webIds(p) {
  const ids = [...(p.build?.path || '').matchAll(/\?p=([\w-]+)/g)].map((m) => m[1]);
  return ids.length ? ids : WEB_FALLBACK[p.id] || [];
}

function hypoCard(h) {
  if (!h) return '';
  const qs = Object.entries(h.questions).map(([k, t]) => `<li><b>${k}</b> ${esc(t)}${h.reverse.includes(k) ? ' <span class="tag rev">거꾸로</span>' : ''}${k.startsWith('c') ? ' <span class="tag old">공통·이전 방식</span>' : ''}</li>`).join('');
  return `
    <div class="hypo">
      <div class="hid">${esc(h.id)} ${h.state !== '사용' ? `<span class="tag old">${esc(h.state)}</span>` : ''}${h.core ? ' <span class="tag key">핵심</span>' : ''}</div>
      <div class="hs">${esc(h.statement)}</div>
      <div class="cols">
        <div><div class="k">문항</div><ul>${qs}</ul></div>
        <div>
          <div class="k">통과 규칙</div><code>${esc(h.rule)}</code>
          <div class="k">행동 지표</div><div>${esc(h.metrics.join(' · ') || '없음')}</div>
          <div class="k">경고 신호</div><div>${esc(h.warnings.join(' / ') || '없음')}</div>
        </div>
      </div>
    </div>`;
}

function verdictTable(v) {
  if (!v) return '';
  return `
    <div class="verdict ${v.result === '통과' ? 'ok' : 'bad'}">
      <div class="k">판정 · ${esc(v.result)} <span class="muted">(${v.runs.length}판 평균)</span></div>
      <table><tr><th>조건</th><th>평균</th><th></th></tr>
        ${v.checks.map((c) => `<tr><td><code>${esc(c.cond)}</code></td><td>${c.value}</td><td>${c.ok ? '✅' : '❌'}</td></tr>`).join('')}
      </table>
      ${v.warnings?.length ? `<div class="warn">🚩 ${esc(v.warnings.join(' / '))}</div>` : ''}
    </div>`;
}

function runList(p, h) {
  const runs = RUNS.filter((r) => r.prototype_id === p.id).sort((a, b) => a.run_id.localeCompare(b.run_id, 'en', { numeric: true }));
  if (!runs.length) return `<div class="muted">아직 플레이하지 않았다 · 판정까지 ${h?.runs_needed ?? '?'}판</div>`;
  const keys = h ? Object.keys(h.questions) : [...new Set(runs.flatMap((r) => Object.keys(r.scores)))];
  const mkeys = h ? h.metrics : [];
  const need = h?.runs_needed ?? 1;
  return `
    <details ${p.state === '플레이 대기' ? 'open' : ''}>
      <summary>플레이 ${runs.length}판 ${!p.verdict && runs.length < need ? `· 판정까지 ${need - runs.length}판 더` : ''}</summary>
      <div class="scroll"><table class="runs">
        <tr><th>회차</th>${keys.map((k) => `<th>${k}</th>`).join('')}${mkeys.map((m) => `<th class="m">${esc(m)}</th>`).join('')}</tr>
        ${runs.map((r) => `<tr><td>${esc(r.run_id.split('-')[1])}</td>${keys.map((k) => `<td>${r.scores[k] ?? '–'}</td>`).join('')}${mkeys.map((m) => `<td>${r.metrics?.[m] ?? '–'}</td>`).join('')}</tr>
          <tr class="note"><td></td><td colspan="${keys.length + mkeys.length}">${esc(r.notes)}</td></tr>`).join('')}
      </table></div>
    </details>`;
}

function protoCard(p) {
  const h = HYPOS.find((x) => x.id === p.hypothesis);
  const st = p.decision?.to || p.state;
  const play = webIds(p).map((id) => `<a class="btn primary" href="/?p=${id}&from=fate">▶ ${id}</a>`).join('');
  return `
    <article class="pcard st-${STATE_CLASS[st] || 'wip'}">
      <header>
        <div><span class="pid">${esc(p.id)}</span>${p.parent ? `<span class="muted"> ← ${esc(p.parent)} [${esc(p.kind)}]</span>` : ''}<h3>${esc(p.title)}</h3></div>
        <div class="right"><span class="state">${esc(st)}</span>${p.impact ? `<span class="muted impact">${esc(p.impact)}</span>` : ''}</div>
      </header>
      ${p.change ? `<div class="change">${esc(p.change)}</div>` : ''}
      ${p.values ? `<div class="values"><span class="k">수치</span> ${esc(p.values)}</div>` : ''}
      ${hypoCard(h)}
      ${verdictTable(p.verdict)}
      ${p.decision ? `<div class="decision"><div class="k">결정 · ${esc(p.decision.to)}</div>“${esc(p.decision.reason)}”</div>` : ''}
      ${runList(p, h)}
      <footer>${play}<span class="muted">${esc(p.build?.path || '')}${p.build?.commit ? ` · ${esc(p.build.commit)}` : ''}</span></footer>
    </article>`;
}

function render() {
  const c = concept();
  const protos = [...PROTOS].sort(byIdDesc);
  const live = (p) => HYPOS.find((h) => h.id === p.hypothesis)?.state === '사용';
  const open = (p) => !p.verdict && !p.decision;
  const groups = [
    ['지금 해 볼 것', protos.filter((p) => open(p) && live(p))],
    ['판정 · 결정 대기', protos.filter((p) => p.verdict && !p.decision)],
    ['결정함', protos.filter((p) => p.decision)],
    ['멈춘 판 · 가설이 새 버전으로 바뀜', protos.filter((p) => open(p) && !live(p))],
  ];
  const counts = STATE_ORDER.map((s) => [s, PROTOS.filter((p) => (p.decision?.to || p.state) === s).length]).filter(([, n]) => n);
  document.querySelector('#app').innerHTML = `
    <div class="fate">
      <nav><a href="/">← 예전 허브(이전 기획 판)</a></nav>
      <h1>${esc(c.title || 'Afterlife')} · 운명 나무 프로토타입</h1>
      <p class="line">${esc(c.line)}</p>
      <div class="core">${c.core.map(([a, b]) => `<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join('')}</div>
      <div class="summary">${counts.map(([s, n]) => `<span class="chip st-${STATE_CLASS[s]}">${esc(s)} ${n}</span>`).join('')}<span class="chip">가설 ${HYPOS.filter((h) => h.state === '사용').length} · 회차 ${RUNS.length}</span></div>
      ${groups.map(([t, list]) => list.length ? `<h2>${t}</h2><div class="plist">${list.map(protoCard).join('')}</div>` : '').join('')}
      <p class="muted foot">gem/ 기록에서 바로 읽는다(gem.py로 기록하면 새로고침에 반영). 설문 결과는 게임 끝 화면에서 저장한다.</p>
    </div>`;
}

render();
if (import.meta.hot) import.meta.hot.accept(() => location.reload());
