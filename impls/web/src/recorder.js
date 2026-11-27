// 플레이 기록을 개발 서버로 보내 runs 폴더의 파일로 남긴다(vite.config.js).
// 서버가 받지 못하면 조용히 실패하고 브라우저 저장만 남는다.
const URL_RUNS = '/__runs';

// 같은 판은 언제 보내도 같은 파일이 되도록 끝난 시각과 프로토타입으로 이름을 만든다.
export function runId(run) {
  return `${run.date.replace(/[-:.]/g, '')}-${run.proto}`;
}

async function request(options, ms = 3000) {
  try {
    const res = await fetch(URL_RUNS, { ...options, signal: AbortSignal.timeout(ms) });
    const body = await res.json();
    return body.ok ? body : null;
  } catch {
    return null;
  }
}

// status: 'draft'(설문 작성 중) | 'saved'
export function postRun(run, status) {
  return request({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: runId(run), status, ...run }),
  });
}

// 브라우저에만 있는 판을 파일로 올린다. 파일 기록을 쓸 수 없으면 null.
export async function syncRuns(runs) {
  const listed = await request({});
  if (!listed) return null;
  const files = new Map(listed.runs.map((r) => [r.id, r]));
  let uploaded = 0;
  for (const run of runs) {
    if (run.bot) continue; // 봇이 돌린 판은 올리지 않는다
    const f = files.get(runId(run));
    if (f && f.status === 'saved' && (f.hasLog || !run.log)) continue;
    if (await postRun(run, 'saved')) uploaded++;
  }
  return { total: files.size + runs.filter((r) => !r.bot && !files.has(runId(r))).length, uploaded };
}
