// Unity 직렬화 YAML(프리팹·재질·메시 에셋)용 최소 파서.
// 문서 머리(--- !u!<class> &<fileID> [stripped])로 나누고, 들여쓰기 블록·목록·흐름 맵({a: b})만 해석한다.
// fileID는 64비트라 문자열로 보관한다.

export function parseUnityYaml(text) {
  const docs = [];
  const parts = text.split(/\r?\n(?=--- !u!)/);
  for (const part of parts) {
    const m = part.match(/^--- !u!(\d+) &(-?\d+)( stripped)?/);
    if (!m) continue;
    const lines = part.split(/\r?\n/).slice(1);
    // 첫 줄은 타입 이름(예: "Transform:")
    const typeLine = lines.shift() || '';
    const type = typeLine.replace(/:\s*$/, '').trim();
    const body = parseBlock(lines, 0, lines.length, 2).value;
    docs.push({ cls: Number(m[1]), id: m[2], stripped: !!m[3], type, data: body || {} });
  }
  return docs;
}

function indentOf(s) { let i = 0; while (i < s.length && s[i] === ' ') i++; return i; }

// lines[start..end) 중 들여쓰기 >= indent 인 블록을 맵 또는 목록으로 해석한다.
function parseBlock(lines, start, end, indent) {
  let i = start;
  while (i < end && lines[i].trim() === '') i++;
  if (i >= end) return { value: null, next: i };
  const first = lines[i];
  const ind = indentOf(first);
  if (first.slice(ind).startsWith('- ') || first.slice(ind) === '-') return parseList(lines, i, end, ind);
  return parseMap(lines, i, end, ind);
}

function parseMap(lines, start, end, ind) {
  const out = {};
  let i = start;
  while (i < end) {
    const line = lines[i];
    if (line.trim() === '') { i++; continue; }
    const li = indentOf(line);
    if (li < ind) break;
    if (li > ind) { i++; continue; }
    const rest = line.slice(li);
    if (rest.startsWith('- ')) break;
    const c = keyColon(rest);
    if (c < 0) { i++; continue; }
    const key = unquote(rest.slice(0, c).trim());
    const val = rest.slice(c + 1).trim();
    i++;
    if (val === '') {
      // 하위 블록: 더 깊은 들여쓰기, 또는 같은 들여쓰기의 목록(- )
      let j = i;
      while (j < end && lines[j].trim() === '') j++;
      if (j < end) {
        const nj = indentOf(lines[j]);
        const isList = lines[j].slice(nj).startsWith('- ') || lines[j].slice(nj) === '-';
        if (nj > ind || (nj === ind && isList)) {
          const r = isList ? parseList(lines, j, end, nj) : parseMap(lines, j, end, nj);
          out[key] = r.value; i = r.next; continue;
        }
      }
      out[key] = '';
    } else {
      // 여러 줄로 이어지는 따옴표 문자열은 이어 붙인다
      let v = val;
      if ((v.startsWith("'") && !endsQuote(v, "'")) || (v.startsWith('"') && !endsQuote(v, '"'))) {
        while (i < end && !endsQuote(v, v[0])) { v += ' ' + lines[i].trim(); i++; }
      }
      out[key] = parseScalarOrFlow(v);
    }
  }
  return { value: out, next: i };
}

function endsQuote(v, q) { return v.length > 1 && v.endsWith(q); }

function parseList(lines, start, end, ind) {
  const out = [];
  let i = start;
  while (i < end) {
    const line = lines[i];
    if (line.trim() === '') { i++; continue; }
    const li = indentOf(line);
    if (li < ind) break;
    const rest = line.slice(li);
    if (li > ind || !(rest.startsWith('- ') || rest === '-')) { if (li === ind) break; i++; continue; }
    const item = rest.slice(2);
    i++;
    if (item.trim() === '') {
      const r = parseBlock(lines, i, end, ind + 2);
      out.push(r.value); i = r.next; continue;
    }
    const c = keyColon(item);
    if (item.startsWith('{') || c < 0) { out.push(parseScalarOrFlow(item.trim())); continue; }
    // "- key: value" 로 시작하는 맵 항목: 같은 항목의 나머지 키는 ind+2 들여쓰기
    const sub = [' '.repeat(ind + 2) + item];
    let j = i;
    while (j < end) {
      const l = lines[j];
      if (l.trim() !== '' && indentOf(l) <= ind) break;
      sub.push(l); j++;
    }
    const r = parseMap(sub, 0, sub.length, ind + 2);
    out.push(r.value);
    i = j;
  }
  return { value: out, next: i };
}

// 'key: value'의 콜론 위치(흐름 맵·따옴표 밖)
function keyColon(s) {
  let q = null;
  for (let k = 0; k < s.length; k++) {
    const ch = s[k];
    if (q) { if (ch === q) q = null; continue; }
    if (ch === "'" || ch === '"') { q = ch; continue; }
    if (ch === '{' || ch === '[') return -1;
    if (ch === ':' && (k + 1 === s.length || s[k + 1] === ' ')) return k;
  }
  return -1;
}

function unquote(s) {
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"') && s.endsWith('"'))) return s.slice(1, -1).replace(/''/g, "'");
  return s;
}

export function parseScalarOrFlow(v) {
  v = v.trim();
  if (v.startsWith('{')) return parseFlow(v, { i: 0 });
  if (v.startsWith('[')) {
    if (v === '[]') return [];
    return parseFlow(v, { i: 0 });
  }
  return unquote(v);
}

function parseFlow(s, st) {
  const skip = () => { while (st.i < s.length && s[st.i] === ' ') st.i++; };
  skip();
  if (s[st.i] === '{') {
    st.i++;
    const out = {};
    for (;;) {
      skip();
      if (s[st.i] === '}') { st.i++; break; }
      let k = '';
      while (st.i < s.length && s[st.i] !== ':') k += s[st.i++];
      st.i++; skip();
      out[k.trim()] = parseFlow(s, st);
      skip();
      if (s[st.i] === ',') st.i++;
    }
    return out;
  }
  if (s[st.i] === '[') {
    st.i++;
    const out = [];
    for (;;) {
      skip();
      if (s[st.i] === ']') { st.i++; break; }
      out.push(parseFlow(s, st));
      skip();
      if (s[st.i] === ',') st.i++;
    }
    return out;
  }
  let v = '';
  if (s[st.i] === "'" || s[st.i] === '"') {
    const q = s[st.i++];
    while (st.i < s.length && s[st.i] !== q) v += s[st.i++];
    st.i++;
    return v;
  }
  while (st.i < s.length && !',}]'.includes(s[st.i])) v += s[st.i++];
  return v.trim();
}

export const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
