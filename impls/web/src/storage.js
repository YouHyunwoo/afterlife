// 브라우저 저장. 실패해도 게임은 동작해야 하므로 모두 try/catch로 감싼다.
const RUNS = 'afterlife-web-runs';
const TUNED = 'afterlife-web-tuned-';

function read(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export function loadRuns() { return read(RUNS, []); }

export function saveRun(run) {
  const runs = loadRuns();
  runs.unshift(run);
  // 상세 로그는 최근 12판만 남겨 저장 공간을 아낀다.
  return write(RUNS, runs.slice(0, 50).map((r, i) => (i < 12 ? r : { ...r, log: undefined })));
}

export function clearRuns() { write(RUNS, []); }

// 조정 패널에서 바꾼 수치. 입력 방식·시작 선택값은 저장하지 않는다.
export function loadTuned(id) { return read(TUNED + id, {}); }

export function saveTuned(id, params) {
  const { inputMode, chain, ...rest } = params;
  write(TUNED + id, rest);
}

export function clearTuned(id) {
  try { localStorage.removeItem(TUNED + id); } catch { /* 무시 */ }
}

// 한 번 본 각성은 다음 판부터 이름과 모습이 보인다.
const SEEN = 'afterlife-web-awaken-seen';

export function loadSeen() { return read(SEEN, []); }

export function markSeen(id) {
  const seen = loadSeen();
  if (!seen.includes(id)) write(SEEN, [...seen, id]);
}
