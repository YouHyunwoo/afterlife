// 결과 화면 설문: 시험한 가설과 통과 기준을 함께 보여 주고, 문항마다 "왜 이 점수인지" 코멘트를 받는다.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function surveyHtml(proto, questions) {
  const st = proto.statement || '';
  const li = (a) => (a || []).map((x) => `<li>${esc(x)}</li>`).join('');
  const hypo = `
    <div class="hypo">
      <div class="hk">시험한 가설</div>
      <div class="hs">${esc(st)}</div>
      <div class="hc">
        ${proto.pass?.length ? `<div><span class="ok">통과 기준</span><ul>${li(proto.pass)}</ul></div>` : ''}
        ${proto.fail?.length ? `<div><span class="bad">경고 신호</span><ul>${li(proto.fail)}</ul></div>` : ''}
      </div>
    </div>`;
  const qs = questions.map((q, i) => `
    <div class="q">${esc(q)}
      <div class="scale">${[1, 2, 3, 4, 5].map((v) => `<label><input type="radio" name="q${i}" value="${v}"><span>${v}</span></label>`).join('')}</div>
      <input class="why" type="text" data-why="${i}" placeholder="왜 이 점수인지 (선택)">
    </div>`).join('');
  return `${hypo}<b>설문 (1 전혀 아니다 ~ 5 매우 그렇다)</b>${qs}
    <div class="q">메모<textarea data-k="memo" placeholder="${esc(proto.memoHint || '')}"></textarea></div>`;
}

export function readSurvey(root, questions) {
  return {
    ratings: questions.map((_, i) => Number(root.querySelector(`input[name="q${i}"]:checked`)?.value || 0)),
    comments: questions.map((_, i) => root.querySelector(`[data-why="${i}"]`)?.value || ''),
    memo: root.querySelector('[data-k="memo"]')?.value || '',
  };
}
