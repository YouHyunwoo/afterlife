// P27 합성 효과음. 파일 없이 WebAudio로 만든다.
// 음소거는 허브와 같은 저장 키를 쓰고, 주소에 ?mute=1 이 있으면 늘 음소거로 시작한다.
const KEY = 'afterlife-web-mute';
let ctx = null;
let master = null;
let verb = null;
let noiseBuf = null;
let muted = false;
const last = {};
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* 저장 불가 */ }
if (new URLSearchParams(location.search).get('mute') === '1') muted = true;

export function unlock() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.15;
      comp.connect(ctx.destination);
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.7;
      master.connect(comp);
      // 짧은 잔향(운명 나무·종소리용)
      verb = ctx.createConvolver();
      verb.buffer = impulse(2.2);
      const wet = ctx.createGain();
      wet.gain.value = 0.32;
      verb.connect(wet).connect(master);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { /* 소리 없이 진행 */ }
}

function impulse(sec) {
  const len = Math.floor(ctx.sampleRate * sec);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
  }
  return b;
}

export function isMuted() { return muted; }
export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* 무시 */ }
  if (master) master.gain.setTargetAtTime(muted ? 0 : 0.7, ctx.currentTime, 0.05);
  return muted;
}

const ok = (name, gap = 0.03) => {
  if (muted || !ctx || ctx.state !== 'running') return false;
  const t = ctx.currentTime;
  if (t - (last[name] || -9) < gap) return false;
  last[name] = t;
  return true;
};

// ── 기본 소리 조각 ──
function tone({ f = 440, f2, type = 'sine', at = 0, dur = 0.2, vol = 0.3, attack = 0.005, wet = 0, pan = 0, lp }) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o.connect(g);
  if (lp) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = lp;
    node = node.connect(f);
  }
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  node.connect(p).connect(master);
  if (wet) {
    const w = ctx.createGain();
    w.gain.value = wet;
    p.connect(w).connect(verb);
  }
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise({ at = 0, dur = 0.2, vol = 0.3, type = 'bandpass', f = 1200, f2, q = 1, attack = 0.004, wet = 0, pan = 0 }) {
  const t = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  src.connect(fl).connect(g).connect(p).connect(master);
  if (wet) {
    const w = ctx.createGain();
    w.gain.value = wet;
    p.connect(w).connect(verb);
  }
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

// 갈래마다 화음 뿌리음
const ROOT = { courage: 293.66, guard: 261.63, purify: 349.23 };
const chord = (root, steps, at, dur, vol, type = 'triangle', gap = 0.07) =>
  steps.forEach((s, i) => tone({ f: root * 2 ** (s / 12), type, at: at + i * gap, dur, vol, wet: 0.6 }));

// ── 손맛 ──
export function slash(pan = 0) {
  if (!ok('slash', 0.05)) return;
  noise({ f: 900, f2: 4200, q: 1.4, dur: 0.16, vol: 0.32, pan });
  tone({ f: 520, f2: 180, type: 'triangle', dur: 0.1, vol: 0.07, pan });
}
export function hit(heavy = false, pan = 0) {
  if (!ok('hit', 0.03)) return;
  tone({ f: heavy ? 120 : 170, f2: 60, type: 'sine', dur: 0.16, vol: 0.5, pan });
  noise({ f: 2400, q: 0.8, dur: 0.05, vol: 0.28, type: 'highpass', pan });
}
export function kill(pan = 0) {
  if (!ok('kill', 0.04)) return;
  tone({ f: 300, f2: 90, type: 'square', dur: 0.18, vol: 0.12, lp: 1400, pan });
  noise({ f: 600, f2: 200, q: 0.7, dur: 0.25, vol: 0.25, type: 'lowpass', pan });
  tone({ f: 1320, f2: 1980, type: 'sine', at: 0.03, dur: 0.12, vol: 0.06, pan });
}
export function roll() { if (ok('roll', 0.2)) noise({ f: 500, f2: 1800, q: 0.9, dur: 0.22, vol: 0.18 }); }
export function hurt() {
  if (!ok('hurt', 0.12)) return;
  tone({ f: 95, f2: 45, type: 'sine', dur: 0.28, vol: 0.7 });
  noise({ f: 300, q: 0.6, dur: 0.18, vol: 0.28, type: 'lowpass' });
}
export function hearthHit() {
  if (!ok('hearthHit', 0.25)) return;
  noise({ f: 1800, f2: 400, q: 2, dur: 0.3, vol: 0.18 });
  tone({ f: 70, f2: 40, dur: 0.3, vol: 0.4 });
}
export function chop() {
  if (!ok('chop', 0.08)) return;
  tone({ f: 260, f2: 140, type: 'triangle', dur: 0.09, vol: 0.32 });
  noise({ f: 1500, q: 3, dur: 0.06, vol: 0.2 });
}
export function fence() {
  if (!ok('fence', 0.1)) return;
  tone({ f: 140, f2: 90, type: 'triangle', dur: 0.2, vol: 0.4 });
  noise({ f: 800, q: 2, dur: 0.12, vol: 0.2 });
  tone({ f: 200, f2: 120, type: 'triangle', at: 0.09, dur: 0.15, vol: 0.25 });
}
export function purify() {
  if (!ok('purify', 0.1)) return;
  noise({ f: 3000, f2: 7000, q: 4, dur: 0.6, vol: 0.12, wet: 0.8 });
  chord(ROOT.purify * 2, [0, 7, 12], 0, 0.6, 0.06, 'sine', 0.05);
}
export function talk() {
  if (!ok('talk', 0.1)) return;
  tone({ f: 660, f2: 700, type: 'sine', dur: 0.08, vol: 0.12 });
  tone({ f: 880, type: 'sine', at: 0.07, dur: 0.1, vol: 0.1 });
}
export function wood() { if (ok('wood', 0.05)) tone({ f: 990, f2: 1320, type: 'sine', dur: 0.07, vol: 0.08 }); }

// ── 이야기 ──
export function join(branch) {
  if (!ok('join', 0.2)) return;
  chord(ROOT[branch] || 330, [0, 4, 7], 0, 0.5, 0.13, 'triangle', 0.09);
}
export function farewell() { if (ok('farewell', 0.2)) chord(220, [7, 3, 0], 0, 0.5, 0.1, 'sine', 0.1); }
export function build(branch) {
  if (!ok('build', 0.3)) return;
  const r = ROOT[branch] || 330;
  chord(r, [0, 4, 7, 12, 16], 0, 1.2, 0.13, 'triangle', 0.08);
  tone({ f: r / 2, type: 'sawtooth', dur: 1.4, vol: 0.08, attack: 0.15, lp: 900, wet: 0.5 });
}
export function gem(branch) {
  if (!ok('gem', 0.5)) return;
  const r = ROOT[branch] || 330;
  chord(r * 2, [0, 7, 12, 16, 19, 24], 0, 1.8, 0.11, 'sine', 0.06);
  tone({ f: r / 2, type: 'triangle', dur: 2, vol: 0.18, attack: 0.05, wet: 0.7 });
}
export function dusk() {
  if (!ok('dusk', 1)) return;
  tone({ f: 110, f2: 104, type: 'sawtooth', dur: 2.2, vol: 0.09, attack: 0.4, lp: 600, wet: 0.6 });
  tone({ f: 164.8, f2: 155, type: 'sawtooth', at: 0.2, dur: 2, vol: 0.06, attack: 0.4, lp: 600, wet: 0.6 });
}
export function night() {
  if (!ok('night', 1)) return;
  for (let i = 0; i < 3; i++) {
    tone({ f: 70, f2: 45, at: i * 0.32, dur: 0.4, vol: 0.55 });
    noise({ f: 200, at: i * 0.32, q: 0.6, dur: 0.15, vol: 0.2, type: 'lowpass' });
  }
}
export function dawn() {
  if (!ok('dawn', 1)) return;
  chord(392, [0, 7, 12], 0, 2.2, 0.09, 'sine', 0.18);
  tone({ f: 784, type: 'sine', at: 0.5, dur: 2, vol: 0.05, wet: 0.9 });
}
export function trial() {
  if (!ok('trial', 1)) return;
  tone({ f: 82, f2: 78, type: 'sawtooth', dur: 2.5, vol: 0.14, attack: 0.3, lp: 500, wet: 0.5 });
  tone({ f: 87, f2: 83, type: 'sawtooth', dur: 2.5, vol: 0.12, attack: 0.3, lp: 500, wet: 0.5 });
}
export function brute() {
  if (!ok('brute', 0.4)) return;
  tone({ f: 60, f2: 30, type: 'sawtooth', dur: 0.6, vol: 0.4, lp: 400 });
  noise({ f: 180, q: 0.8, dur: 0.5, vol: 0.3, type: 'lowpass' });
}

// ── 운명 나무 ──
export function treeOpen() {
  if (!ok('treeOpen', 0.4)) return;
  noise({ f: 2500, f2: 6000, q: 6, dur: 1.2, vol: 0.06, wet: 1 });
  chord(ROOT.purify, [0, 5, 10, 15], 0, 1.4, 0.06, 'sine', 0.11);
}
export function hover() { if (ok('hover', 0.05)) tone({ f: 1760, type: 'sine', dur: 0.05, vol: 0.03 }); }
export function click() { if (ok('click', 0.05)) tone({ f: 1100, f2: 900, type: 'triangle', dur: 0.06, vol: 0.08 }); }
// 물속처럼 먹먹하게 빨려 들어가는 소리(N10 표현)
export function rewind(hops = 1) {
  if (!ok('rewind', 0.5)) return;
  const dur = 1.3 + Math.min(1, hops * 0.12);
  noise({ f: 2400, f2: 160, q: 0.9, dur, vol: 0.32, type: 'lowpass', attack: 0.25, wet: 0.9 });
  tone({ f: 523, f2: 130, type: 'sine', dur, vol: 0.12, attack: 0.1, lp: 900, wet: 0.9 });
  tone({ f: 659, f2: 164, type: 'sine', at: 0.08, dur, vol: 0.08, lp: 900, wet: 0.9 });
  tone({ f: 55, type: 'sine', at: dur * 0.75, dur: 0.9, vol: 0.4 });
  chord(ROOT.purify, [0, 7, 12], dur * 0.8, 1, 0.06, 'sine', 0.06);
}
export function deny() { if (ok('deny', 0.15)) { tone({ f: 220, type: 'square', dur: 0.08, vol: 0.06, lp: 1200 }); tone({ f: 180, type: 'square', at: 0.09, dur: 0.1, vol: 0.06, lp: 1200 }); } }
export function win() { if (ok('win', 2)) { chord(392, [0, 4, 7, 12], 0, 2.5, 0.12, 'triangle', 0.14); chord(523.25, [0, 4, 7, 12], 0.6, 2.5, 0.1, 'sine', 0.1); } }

// ── P30 환경 소리: 비 · 바람 · 불 (계속 도는 소리) + 천둥 · 울음 · 으르렁 · 나무 쓰러짐 ──
const loops = {};
function loopNode(name, type, f, q) {
  if (loops[name] || !ctx) return loops[name];
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const fl = ctx.createBiquadFilter();
  fl.type = type;
  fl.frequency.value = f;
  fl.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(fl).connect(g).connect(master);
  src.start();
  loops[name] = { g, fl };
  return loops[name];
}
// level 0~1. 음소거면 master가 0이라 소리가 나지 않는다
export function ambient({ rain = 0, wind = 0, fire = 0 } = {}) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const r = loopNode('rain', 'highpass', 1400, 0.4);
  const w = loopNode('wind', 'bandpass', 380, 0.6);
  const f = loopNode('fire', 'bandpass', 900, 1.8);
  r.g.gain.setTargetAtTime(rain * 0.16, t, 0.6);
  w.g.gain.setTargetAtTime(wind * 0.1, t, 0.8);
  w.fl.frequency.setTargetAtTime(280 + wind * 260 + Math.sin(t * 0.7) * 80, t, 0.5);
  f.g.gain.setTargetAtTime(fire * (0.06 + Math.random() * 0.08), t, 0.05);
}
export function thunder(near = 0.5) {
  if (!ok('thunder', 1.5)) return;
  noise({ type: 'lowpass', f: 900, f2: 120, q: 0.5, dur: 2.6, vol: 0.18 + near * 0.3, attack: 0.02, wet: 0.5 });
  noise({ type: 'lowpass', f: 300, f2: 60, q: 0.7, at: 0.12, dur: 3.2, vol: 0.2 + near * 0.2, attack: 0.3 });
}
export function howl(pan = 0) {
  if (!ok('howl', 3)) return;
  tone({ f: 420, f2: 640, type: 'sine', dur: 0.7, vol: 0.06, attack: 0.25, wet: 0.7, pan });
  tone({ f: 640, f2: 380, type: 'sine', at: 0.65, dur: 1.2, vol: 0.06, attack: 0.05, wet: 0.7, pan });
}
export function growl(pan = 0) {
  if (!ok('growl', 0.6)) return;
  tone({ f: 85, f2: 70, type: 'sawtooth', dur: 0.55, vol: 0.07, attack: 0.05, lp: 420, pan });
  noise({ type: 'lowpass', f: 300, q: 0.8, dur: 0.5, vol: 0.06, attack: 0.05, pan });
}
export function treeFall(pan = 0) {
  if (!ok('treeFall', 0.4)) return;
  noise({ type: 'bandpass', f: 1800, f2: 400, q: 1.2, dur: 0.6, vol: 0.12, pan });
  noise({ type: 'lowpass', f: 220, q: 0.7, at: 0.55, dur: 0.5, vol: 0.25, attack: 0.01, pan });
}
export function ignite(pan = 0) {
  if (ok('ignite', 0.3)) noise({ type: 'bandpass', f: 600, f2: 2400, q: 0.8, dur: 0.5, vol: 0.12, attack: 0.04, pan });
}

// ── P31 굶주린 전사의 요리(덧붙임) ──
// 고기가 지글거리는 소리: 굽는 동안 짧게 여러 번
export function sizzle(pan = 0) {
  if (!ok('sizzle', 0.09)) return;
  noise({ type: 'highpass', f: 2600 + Math.random() * 1800, q: 0.6, dur: 0.12 + Math.random() * 0.1, vol: 0.05 + Math.random() * 0.04, pan });
  if (Math.random() < 0.3) tone({ f: 1800 + Math.random() * 1200, type: 'sine', dur: 0.03, vol: 0.03, pan });
}
// 다 구웠다: 불똥 튀는 소리 + 따뜻한 두 음
export function cooked() {
  if (!ok('cooked', 0.3)) return;
  noise({ type: 'bandpass', f: 3200, q: 1.5, dur: 0.08, vol: 0.08 });
  tone({ f: 523.25, type: 'triangle', at: 0.05, dur: 0.25, vol: 0.08, wet: 0.3 });
  tone({ f: 659.25, type: 'triangle', at: 0.14, dur: 0.35, vol: 0.08, wet: 0.3 });
}
// 먹기: 씹는 소리 세 번
export function chomp() {
  if (!ok('chomp', 0.2)) return;
  for (let i = 0; i < 3; i++) noise({ type: 'lowpass', f: 700 - i * 80, q: 1, at: i * 0.11, dur: 0.07, vol: 0.16 });
  tone({ f: 180, f2: 120, type: 'sine', at: 0.32, dur: 0.12, vol: 0.08 });
}
// 날것의 탈: 꾸르륵
export function sick() {
  if (!ok('sick', 0.5)) return;
  tone({ f: 140, f2: 90, type: 'sawtooth', dur: 0.4, vol: 0.05, lp: 500 });
  tone({ f: 110, f2: 160, type: 'sawtooth', at: 0.35, dur: 0.3, vol: 0.04, lp: 500 });
}
// 레시피 발견 · 단서: 반짝이는 네 음
export function discover() {
  if (!ok('discover', 0.5)) return;
  chord(659.25, [0, 4, 7, 12], 0, 0.9, 0.08, 'triangle', 0.08);
}
export function clue() {
  if (!ok('clue', 0.5)) return;
  chord(392, [0, 7, 10, 14], 0, 1.4, 0.07, 'sine', 0.12);
  noise({ type: 'bandpass', f: 5000, q: 2, dur: 0.6, vol: 0.03, wet: 0.6 });
}
// 잠: 낮게 가라앉는 음 / 깸: 날카로운 경고
export function sleep() { if (ok('sleep', 1)) chord(220, [0, -5, -12], 0, 1.4, 0.05, 'sine', 0.2); }
export function wake() {
  if (!ok('wake', 0.6)) return;
  tone({ f: 880, f2: 1320, type: 'square', dur: 0.12, vol: 0.05, lp: 2400 });
  tone({ f: 880, f2: 1320, type: 'square', at: 0.16, dur: 0.12, vol: 0.05, lp: 2400 });
}
// 길들임: 부드러운 오르는 음
export function tame() { if (ok('tame', 0.5)) chord(349.23, [0, 4, 9, 12], 0, 1.1, 0.07, 'triangle', 0.1); }
// 캠프에 불을 붙임
export function camp() {
  if (!ok('camp', 0.5)) return;
  noise({ type: 'bandpass', f: 600, f2: 2400, q: 0.8, dur: 0.6, vol: 0.1, attack: 0.04 });
  chord(293.66, [0, 4, 7], 0.2, 1.2, 0.06, 'triangle', 0.09);
}
// 죽음: 연보라 사후 장면으로 빨려 드는 소리
export function death() {
  if (!ok('death', 1)) return;
  tone({ f: 440, f2: 110, type: 'sine', dur: 1.6, vol: 0.09, wet: 0.8 });
  noise({ type: 'lowpass', f: 1200, f2: 200, q: 0.6, dur: 1.6, vol: 0.06, wet: 0.7 });
}
export function upgrade() { if (ok('upgrade', 0.15)) chord(523.25, [0, 7, 12], 0, 0.5, 0.07, 'triangle', 0.05); }
// 기술
export function dash() { if (ok('dash', 0.2)) noise({ f: 400, f2: 2600, q: 0.9, dur: 0.3, vol: 0.12 }); }
export function charge() { if (ok('charge', 0.2)) { noise({ type: 'lowpass', f: 400, q: 0.7, dur: 0.4, vol: 0.2 }); tone({ f: 90, f2: 60, type: 'sawtooth', dur: 0.3, vol: 0.06, lp: 400 }); } }
export function bite() { if (ok('bite', 0.1)) { noise({ type: 'bandpass', f: 1400, f2: 500, q: 2, dur: 0.12, vol: 0.2 }); tone({ f: 150, f2: 90, type: 'square', dur: 0.1, vol: 0.06, lp: 900 }); } }
export function shell() { if (ok('shell', 0.3)) { tone({ f: 330, type: 'triangle', dur: 0.6, vol: 0.06, wet: 0.5 }); tone({ f: 495, type: 'sine', at: 0.05, dur: 0.6, vol: 0.05, wet: 0.5 }); } }
export function spit() { if (ok('spit', 0.08)) noise({ type: 'bandpass', f: 1800, f2: 700, q: 3, dur: 0.14, vol: 0.12 }); }
export function roar() {
  if (!ok('roar', 0.8)) return;
  tone({ f: 120, f2: 70, type: 'sawtooth', dur: 1.0, vol: 0.09, attack: 0.08, lp: 700 });
  noise({ type: 'lowpass', f: 600, q: 0.6, dur: 1.0, vol: 0.1, attack: 0.08 });
}
export function slam() {
  if (!ok('slam', 0.4)) return;
  noise({ type: 'lowpass', f: 260, f2: 60, q: 0.6, dur: 0.9, vol: 0.32, attack: 0.005 });
  tone({ f: 70, f2: 40, type: 'sine', dur: 0.6, vol: 0.18 });
}
