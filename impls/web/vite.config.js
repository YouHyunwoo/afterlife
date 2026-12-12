import { defineConfig } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 개발 서버가 플레이 기록을 runs 폴더의 JSON 파일로 받는다(GET: 목록, POST: 저장).
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'runs');
const ID = /^[A-Za-z0-9_-]{1,80}$/;
const MAX = 8 * 1024 * 1024;

function readRun(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function listRuns() {
  if (!fs.existsSync(DIR)) return [];
  return fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => {
    const r = readRun(path.join(DIR, f));
    return r && { id: f.slice(0, -5), status: r.status, hasLog: !!r.log };
  }).filter(Boolean);
}

function saveRun(run) {
  if (!run || typeof run !== 'object' || !ID.test(run.id || '')) return { code: 400, error: 'id' };
  const file = path.join(DIR, `${run.id}.json`);
  const old = fs.existsSync(file) ? readRun(file) : null;
  // 저장을 끝낸 기록을 작성 중 기록으로, 상세 로그가 있는 기록을 없는 기록으로 덮지 않는다.
  if (old && ((old.status === 'saved' && run.status !== 'saved') || (old.log && !run.log))) return { code: 200, kept: true };
  fs.mkdirSync(DIR, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(run));
  fs.renameSync(tmp, file);
  return { code: 200 };
}

function runRecorder() {
  return {
    name: 'afterlife-run-recorder',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__runs', (req, res) => {
        const send = (code, body) => {
          res.statusCode = code;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(body));
        };
        // 다른 사이트가 이 주소로 기록을 쓰지 못하게 한다.
        const origin = req.headers.origin;
        if (origin && origin.replace(/^https?:\/\//, '') !== req.headers.host) return send(403, { ok: false, error: 'origin' });
        if (req.method === 'GET') return send(200, { ok: true, runs: listRuns() });
        if (req.method !== 'POST') return send(405, { ok: false });
        if (!String(req.headers['content-type']).startsWith('application/json')) return send(415, { ok: false });
        const chunks = [];
        let size = 0;
        req.on('data', (c) => {
          size += c.length;
          if (size <= MAX) chunks.push(c);
        });
        req.on('end', () => {
          if (size > MAX) return send(413, { ok: false });
          try {
            const { code, ...rest } = saveRun(JSON.parse(Buffer.concat(chunks).toString('utf8')));
            send(code, { ok: code === 200, ...rest });
          } catch (e) {
            send(500, { ok: false, error: String(e.message) });
          }
        });
      });
    },
  };
}

const HERE = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [runRecorder()],
  server: {
    watch: { ignored: ['**/runs/**'] }, // 기록 파일이 생겨도 페이지를 새로고침하지 않는다
    fs: { allow: [path.resolve(HERE, '../..')] }, // fate.html이 저장소의 gem/ 기록을 읽는다
  },
  build: { rollupOptions: { input: { main: path.join(HERE, 'index.html'), fate: path.join(HERE, 'fate.html'), showcase: path.join(HERE, 'showcase-day01.html'), showcaseWorld: path.join(HERE, 'showcase-day01-world.html'), showcaseHud: path.join(HERE, 'showcase-day01-hud.html') } } },
});
