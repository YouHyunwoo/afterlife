import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// MediaPipe WASM은 설치된 패키지와 같은 버전을 CDN에서 받는다
const mp = JSON.parse(readFileSync(new URL('./node_modules/@mediapipe/tasks-vision/package.json', import.meta.url)));

export default defineConfig({
  server: { port: 5180, open: false },
  define: { __MEDIAPIPE_VERSION__: JSON.stringify(mp.version) },
});
