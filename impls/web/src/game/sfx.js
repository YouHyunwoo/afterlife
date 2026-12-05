// 합성 효과음. 고갈·처치 때 짧은 '톡' 소리를 내고, 연쇄가 이어질수록 음이 올라간다.
const KEY = 'afterlife-web-mute';
let ctx = null;
let out = null;
let lastAt = 0;
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* 저장 불가 환경 */ }

// 브라우저는 사용자 입력 뒤에만 소리를 허용한다. 클릭·키 입력마다 불러 멈춰 있으면 다시 켠다.
export function unlock() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      out = makeBus(ctx);
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { /* 소리 없이 진행 */ }
}

export function isMuted() { return muted; }

// 소리를 낼 수 있는 상태인가
export function isReady() { return !!ctx && ctx.state === 'running'; }

export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* 무시 */ }
  if (!muted) pop(4); // 켜졌는지 바로 들리게 한다
  return muted;
}

// 연쇄로 소리가 겹쳐도 찢어지지 않게 압축기를 거친다.
export function makeBus(c) {
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 8;
  comp.attack.value = 0.002;
  comp.release.value = 0.12;
  comp.connect(c.destination);
  return comp;
}

export function synth(c, dest, when, step, big) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  const base = (big ? 150 : 420) * Math.pow(2, Math.min(step, 20) / 12);
  osc.type = big ? 'sawtooth' : 'triangle';
  osc.frequency.setValueAtTime(base * 1.7, when);
  osc.frequency.exponentialRampToValueAtTime(base, when + 0.06);
  gain.gain.setValueAtTime(big ? 0.45 : 0.4, when);
  gain.gain.exponentialRampToValueAtTime(0.001, when + (big ? 0.45 : 0.18));
  osc.connect(gain).connect(dest);
  osc.start(when);
  osc.stop(when + 0.5);
}

// step: 연쇄 순번(0부터), big: 공명석·대장처럼 크게 터질 때
export function pop(step = 0, big = false) {
  if (muted || !isReady()) return;
  const now = ctx.currentTime;
  if (!big && now - lastAt < 0.025) return;
  lastAt = now;
  synth(ctx, out, now, step, big);
}

// 손길이 닿는 작은 소리. 1초 안팎으로 반복되므로 터지는 소리보다 훨씬 작게 둔다.
const TOUCH = {
  wood: { type: 'triangle', from: 340, to: 210, len: 0.07, gain: 0.1 },
  stone: { type: 'sine', from: 1050, to: 820, len: 0.05, gain: 0.07 },
  enemy: { type: 'square', from: 190, to: 110, len: 0.06, gain: 0.05 },
};

export function synthTouch(c, dest, when, kind) {
  const k = TOUCH[kind];
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = k.type;
  osc.frequency.setValueAtTime(k.from, when);
  osc.frequency.exponentialRampToValueAtTime(k.to, when + k.len);
  gain.gain.setValueAtTime(k.gain, when);
  gain.gain.exponentialRampToValueAtTime(0.0005, when + k.len * 1.6);
  osc.connect(gain).connect(dest);
  osc.start(when);
  osc.stop(when + k.len * 2);
}

export function touch(kind) {
  if (muted || !isReady() || !TOUCH[kind]) return;
  synthTouch(ctx, out, ctx.currentTime, kind);
}

// ---------- 손맛 소리(juice) ----------
// 잡음 한 조각을 만들어 두고 필터로 나무·돌 소리를 빚는다.
const noises = new WeakMap();
function noise(c) {
  if (noises.has(c)) return noises.get(c);
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * 0.5), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  noises.set(c, buf);
  return buf;
}

function place(c, dest, pan) {
  const p = c.createStereoPanner();
  p.pan.value = pan;
  p.connect(dest);
  return p;
}

function tone(c, dest, when, { type = 'sine', from, to = from, len, gain, attack = 0.002 }) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, when);
  osc.frequency.exponentialRampToValueAtTime(to, when + len);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(gain, when + attack);
  g.gain.exponentialRampToValueAtTime(0.0004, when + len);
  osc.connect(g).connect(dest);
  osc.start(when);
  osc.stop(when + len + 0.02);
}

function burst(c, dest, when, { filter = 'bandpass', freq, q = 1, len, gain }) {
  const src = c.createBufferSource();
  src.buffer = noise(c);
  const f = c.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, when);
  g.gain.exponentialRampToValueAtTime(0.0004, when + len);
  src.connect(f).connect(g).connect(dest);
  src.start(when, Math.random() * 0.3, len + 0.02);
}

// 나무는 낮은 몸통 소리와 탁한 잡음, 돌은 높은 쇳소리와 짧은 잡음
export function synthChop(c, dest, when, kind, vol, pan) {
  const out2 = place(c, dest, pan);
  const r = 0.93 + Math.random() * 0.14;
  if (kind === 'wood') {
    burst(c, out2, when, { freq: 1150 * r, q: 1.1, len: 0.06, gain: 0.8 * vol });
    tone(c, out2, when, { type: 'triangle', from: 250 * r, to: 110 * r, len: 0.1, gain: 0.48 * vol });
  } else {
    burst(c, out2, when, { filter: 'highpass', freq: 3200 * r, q: 0.7, len: 0.035, gain: 0.36 * vol });
    tone(c, out2, when, { type: 'triangle', from: 1750 * r, to: 1500 * r, len: 0.09, gain: 0.17 * vol });
    tone(c, out2, when, { from: 2630 * r, to: 2480 * r, len: 0.07, gain: 0.07 * vol });
  }
}

export function synthFell(c, dest, when, kind, vol, pan) {
  const out2 = place(c, dest, pan);
  if (kind === 'wood') {
    burst(c, out2, when, { freq: 700, q: 0.8, len: 0.16, gain: 0.5 * vol });
    tone(c, out2, when + 0.3, { from: 120, to: 55, len: 0.22, gain: 0.4 * vol });
    burst(c, out2, when + 0.3, { filter: 'lowpass', freq: 500, q: 0.7, len: 0.18, gain: 0.45 * vol });
  } else {
    burst(c, out2, when, { freq: 1900, q: 0.7, len: 0.2, gain: 0.4 * vol });
    tone(c, out2, when, { type: 'triangle', from: 320, to: 120, len: 0.16, gain: 0.25 * vol });
  }
}

// 입금: 마림바처럼 짧은 두 음. 잇달아 들어오면 다섯 음 음계를 타고 올라갔다가 되풀이한다.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
export function synthDeposit(c, dest, when, kind, step, vol, pan) {
  const out2 = place(c, dest, pan);
  const f = (kind === 'wood' ? 523 : 698) * Math.pow(2, SCALE[step % SCALE.length] / 12);
  tone(c, out2, when, { from: f, len: 0.22, gain: 0.3 * vol });
  tone(c, out2, when, { type: 'triangle', from: f * 2, len: 0.1, gain: 0.1 * vol });
  tone(c, out2, when, { from: 150, to: 75, len: 0.08, gain: 0.22 * vol });
}

export function synthBuilt(c, dest, when, vol, pan) {
  const out2 = place(c, dest, pan);
  burst(c, out2, when, { filter: 'lowpass', freq: 600, q: 0.7, len: 0.14, gain: 0.4 * vol });
  [392, 523, 659].forEach((f, i) => tone(c, out2, when + 0.05 + i * 0.07, { type: 'triangle', from: f, len: 0.3, gain: 0.18 * vol }));
}

export function synthGrace(c, dest, when, vol, pan) {
  const out2 = place(c, dest, pan);
  [880, 1318].forEach((f, i) => tone(c, out2, when + i * 0.05, { from: f, len: 0.45, gain: 0.09 * vol, attack: 0.02 }));
}

export function synthLevel(c, dest, when) {
  [523, 659, 784, 1047].forEach((f, i) => tone(c, dest, when + i * 0.06, { type: 'triangle', from: f, len: 0.28, gain: 0.14 }));
}

// 같은 소리가 한꺼번에 몰리지 않게 종류마다 최소 간격을 둔다.
const gate = {};
function pass(key, gap) {
  if (muted || !isReady()) return false;
  const now = ctx.currentTime;
  if (now - (gate[key] ?? -1) < gap) return false;
  gate[key] = now;
  return true;
}

export function chop(kind, vol, pan, hand) {
  // 손의 소리는 여러 개를 한 번에 캐도 조금씩 어긋나 들리고, 시민의 소리는 더 듬성듬성하다.
  if (!pass(hand ? 'handChop' : 'citizenChop', hand ? 0.012 : 0.075)) return false;
  synthChop(ctx, out, ctx.currentTime + (hand ? Math.random() * 0.03 : 0), kind, vol, pan);
  return true;
}

export function fell(kind, vol, pan) {
  if (pass('fell', 0.06)) synthFell(ctx, out, ctx.currentTime, kind, vol, pan);
}

let depStep = 0;
let depAt = 0;
let depBusy = 0;
export function deposit(kind, vol, pan) {
  if (!pass('deposit', 0.09)) return false;
  const now = ctx.currentTime;
  const gap = now - depAt;
  depStep = gap > 1.1 ? 0 : depStep + 1;
  // 쉴 새 없이 들어오면 한 번의 소리를 줄인다.
  depBusy = Math.max(0, depBusy - gap * 2) + 1;
  depAt = now;
  synthDeposit(ctx, out, now, kind, depStep, vol / Math.sqrt(1 + depBusy * 0.25), pan);
  return true;
}

export function built(vol, pan) { if (pass('built', 0.12)) synthBuilt(ctx, out, ctx.currentTime, vol, pan); }
export function grace(vol, pan) { if (pass('grace', 0.18)) synthGrace(ctx, out, ctx.currentTime, vol, pan); }
export function level() { if (pass('level', 0.2)) synthLevel(ctx, out, ctx.currentTime); }

// ---------- 손의 성질(P10) ----------
// 응시: 차오르며 올라가는 소리, 떠나도 되는 종소리, 식는 소리, 폭발
export function synthGazeTick(c, dest, when, step) {
  tone(c, dest, when, { type: 'sine', from: 260 * Math.pow(2, step / 6), len: 0.12, gain: 0.1 });
}

export function synthGazeReady(c, dest, when) {
  [1046, 1568].forEach((f, i) => tone(c, dest, when + i * 0.03, { from: f, len: 0.32, gain: 0.2 }));
}

export function synthGazeCold(c, dest, when) {
  tone(c, dest, when, { type: 'triangle', from: 320, to: 130, len: 0.22, gain: 0.12 });
}

export function synthGazeBoom(c, dest, when, full) {
  const k = full ? 1 : 0.4;
  burst(c, dest, when, { filter: 'lowpass', freq: 900, q: 0.7, len: full ? 0.4 : 0.15, gain: 0.52 * k });
  tone(c, dest, when, { from: 180, to: 42, len: full ? 0.45 : 0.18, gain: 0.45 * k });
  if (full) tone(c, dest, when, { type: 'triangle', from: 784, to: 392, len: 0.25, gain: 0.16 });
}

// 자취: 고리가 닫히며 휘감는 소리. 많이 잡을수록 높다.
export function synthLoop(c, dest, when, hits) {
  const up = Math.pow(2, Math.min(12, hits) / 12);
  burst(c, dest, when, { freq: 1400, q: 0.8, len: 0.16, gain: 0.35 });
  tone(c, dest, when, { type: 'triangle', from: 300 * up, to: 620 * up, len: 0.14, gain: 0.25 });
  if (!hits) return;
  tone(c, dest, when + 0.09, { from: 150, to: 50, len: 0.3, gain: 0.36 });
  tone(c, dest, when + 0.09, { type: 'triangle', from: 660 * up, len: 0.3, gain: 0.2 });
}

export function gazeTick(step) { if (pass('gazeTick', 0.1)) synthGazeTick(ctx, out, ctx.currentTime, step); }
export function gazeReady() { if (pass('gazeReady', 0.2)) synthGazeReady(ctx, out, ctx.currentTime); }
export function gazeCold() { if (pass('gazeCold', 0.2)) synthGazeCold(ctx, out, ctx.currentTime); }
export function gazeBoom(full) { if (pass('gazeBoom', 0.1)) synthGazeBoom(ctx, out, ctx.currentTime, full); }
export function loopClose(hits) { if (pass('loop', 0.08)) synthLoop(ctx, out, ctx.currentTime, hits); }

// ---------- 각성(P11) ----------
export function synthAwaken(c, dest, when) {
  [262, 392, 523, 784, 1047].forEach((f, i) => tone(c, dest, when + i * 0.09, { type: 'triangle', from: f, len: 0.7, gain: 0.16, attack: 0.01 }));
  burst(c, dest, when, { filter: 'highpass', freq: 2500, q: 0.5, len: 0.5, gain: 0.08 });
}

export function synthThunder(c, dest, when) {
  burst(c, dest, when, { filter: 'lowpass', freq: 1600, q: 0.6, len: 0.3, gain: 0.45 });
  tone(c, dest, when, { from: 120, to: 40, len: 0.35, gain: 0.35 });
}

export function synthIce(c, dest, when) {
  [1760, 2349, 2794].forEach((f, i) => tone(c, dest, when + i * 0.03, { from: f, len: 0.22, gain: 0.08 }));
  burst(c, dest, when, { filter: 'highpass', freq: 4000, q: 0.7, len: 0.12, gain: 0.18 });
}

export function synthZap(c, dest, when) {
  burst(c, dest, when, { freq: 2600, q: 2, len: 0.05, gain: 0.16 });
  tone(c, dest, when, { type: 'square', from: 900, to: 240, len: 0.05, gain: 0.04 });
}

// ---------- 큰 각성(P11b) ----------
export function synthSwoop(c, dest, when) {
  burst(c, dest, when, { freq: 700, q: 1.2, len: 0.14, gain: 0.5 });
  tone(c, dest, when, { from: 220, to: 480, len: 0.12, gain: 0.2 });
}

export function synthFling(c, dest, when) {
  burst(c, dest, when, { freq: 1100, q: 0.7, len: 0.3, gain: 0.7 });
  tone(c, dest, when, { type: 'triangle', from: 520, to: 90, len: 0.32, gain: 0.5 });
}

export function synthFreeze(c, dest, when) {
  tone(c, dest, when, { from: 2100, to: 2600, len: 0.12, gain: 0.16 });
  burst(c, dest, when, { filter: 'highpass', freq: 5000, q: 0.7, len: 0.06, gain: 0.3 });
}

// 줄줄이 깨질수록 음이 올라간다.
export function synthShatter(c, dest, when, step) {
  const f = 900 * Math.pow(2, Math.min(step, 16) / 12);
  burst(c, dest, when, { filter: 'highpass', freq: 2600, q: 0.6, len: 0.2, gain: 0.34 });
  tone(c, dest, when, { type: 'triangle', from: f * 1.5, to: f, len: 0.22, gain: 0.16 });
  tone(c, dest, when, { from: 160, to: 60, len: 0.14, gain: 0.22 });
}

export function synthSwing(c, dest, when, k) {
  burst(c, dest, when, { freq: 420 + 380 * k, q: 1.1, len: 0.24, gain: 0.9 * k });
}

export function synthSlash(c, dest, when, k) {
  burst(c, dest, when, { freq: 2200, q: 0.9, len: 0.09, gain: 0.25 + 0.4 * k });
  tone(c, dest, when, { from: 140 + 60 * k, to: 60, len: 0.1, gain: 0.2 + 0.35 * k });
}

// ---------- 큰 각성의 나머지 셋(P11c) ----------
// 표식을 찍을수록 음이 올라간다.
export function synthMark(c, dest, when, n) {
  tone(c, dest, when, { type: 'triangle', from: 520 * Math.pow(2, Math.min(n, 20) / 12), len: 0.09, gain: 0.2 });
}

export function synthDrop(c, dest, when, i) {
  burst(c, dest, when, { filter: 'lowpass', freq: 1900, q: 0.6, len: 0.32, gain: 0.5 });
  burst(c, dest, when, { filter: 'highpass', freq: 3000, q: 0.6, len: 0.07, gain: 0.35 });
  tone(c, dest, when, { from: 150 + Math.min(i, 12) * 8, to: 38, len: 0.4, gain: 0.45 });
}

export function synthBeam(c, dest, when, hits) {
  const up = Math.pow(2, Math.min(12, hits) / 12);
  tone(c, dest, when, { type: 'sawtooth', from: 1400 * up, to: 220, len: 0.28, gain: 0.16 });
  burst(c, dest, when, { freq: 1800, q: 0.8, len: 0.2, gain: 0.45 });
  tone(c, dest, when, { from: 130, to: 50, len: 0.3, gain: 0.35 });
}

export function synthBurn(c, dest, when) {
  burst(c, dest, when, { filter: 'highpass', freq: 2400, q: 0.5, len: 0.16, gain: 0.2 });
}

export function synthLay(c, dest, when) {
  burst(c, dest, when, { filter: 'highpass', freq: 3800, q: 0.8, len: 0.08, gain: 0.24 });
  tone(c, dest, when, { from: 900, to: 1250, len: 0.07, gain: 0.08 });
}

// 이어 무너질수록 낮게
export function synthTopple(c, dest, when, step) {
  burst(c, dest, when, { filter: 'lowpass', freq: 1300, q: 0.6, len: 0.26, gain: 0.4 });
  tone(c, dest, when, { from: 190 - Math.min(step, 16) * 5, to: 45, len: 0.26, gain: 0.34 });
  tone(c, dest, when, { type: 'triangle', from: 1500, to: 800, len: 0.12, gain: 0.1 });
}

// 올가미: 감을수록 높고, 조이면 크게
export function synthWind(c, dest, when, k) {
  burst(c, dest, when, { freq: 600 + k * 250, q: 1.4, len: 0.16, gain: 0.3 });
  tone(c, dest, when, { type: 'triangle', from: 330 * Math.pow(2, k / 6), len: 0.12, gain: 0.12 });
}

export function synthCrush(c, dest, when, n) {
  burst(c, dest, when, { filter: 'lowpass', freq: 1500, q: 0.6, len: 0.35, gain: 0.6 });
  tone(c, dest, when, { from: 170, to: 40, len: 0.4, gain: 0.5 });
  tone(c, dest, when + 0.03, { type: 'sawtooth', from: 900 + Math.min(n, 16) * 40, to: 300, len: 0.18, gain: 0.12 });
}

// 서리 자취: 얼음이 두꺼워질수록 높게
export function synthStoke(c, dest, when, k) {
  burst(c, dest, when, { freq: 500 + k * 300, q: 0.9, len: 0.18, gain: 0.25 + k * 0.08 });
}

export function synthBlast(c, dest, when, n) {
  burst(c, dest, when, { filter: 'lowpass', freq: 1200 + Math.min(n, 20) * 40, q: 0.6, len: 0.28, gain: 0.45 });
  tone(c, dest, when, { from: 140, to: 45, len: 0.3, gain: 0.32 });
}

export function stoke(k) { if (pass('stoke', 0.06)) synthStoke(ctx, out, ctx.currentTime, k); }
export function blast(n) { if (pass('blast', 0.05)) synthBlast(ctx, out, ctx.currentTime, n); }
export function wind(k) { if (pass('wind', 0.2)) synthWind(ctx, out, ctx.currentTime, k); }
export function crush(n) { if (pass('crush', 0.15)) synthCrush(ctx, out, ctx.currentTime, n); }
export function mark(n) { if (pass('mark', 0.04)) synthMark(ctx, out, ctx.currentTime, n); }
export function drop(i) { if (pass('drop', 0.07)) synthDrop(ctx, out, ctx.currentTime, i); }
export function beam(hits) { if (pass('beam', 0.12)) synthBeam(ctx, out, ctx.currentTime, hits); }
export function burn() { if (pass('burn', 0.28)) synthBurn(ctx, out, ctx.currentTime); }
export function lay() { if (pass('lay', 0.08)) synthLay(ctx, out, ctx.currentTime); }
export function topple(step) { if (pass('topple', 0.05)) synthTopple(ctx, out, ctx.currentTime, step); }

export function swoop() { if (pass('swoop', 0.07)) synthSwoop(ctx, out, ctx.currentTime); }
export function fling() { if (pass('fling', 0.2)) synthFling(ctx, out, ctx.currentTime); }
export function freeze() { if (pass('freeze', 0.06)) synthFreeze(ctx, out, ctx.currentTime); }
export function shatter(step) { if (pass('shatter', 0.04)) synthShatter(ctx, out, ctx.currentTime, step); }
export function swing(k) { if (pass('swing', 0.2)) synthSwing(ctx, out, ctx.currentTime, Math.min(1, k)); }
export function slash(k) { if (pass('slash', 0.05)) synthSlash(ctx, out, ctx.currentTime, k); }

export function awaken() { if (pass('awaken', 0.5)) synthAwaken(ctx, out, ctx.currentTime); }
export function thunder() { if (pass('thunder', 0.12)) synthThunder(ctx, out, ctx.currentTime); }
export function ice() { if (pass('ice', 0.15)) synthIce(ctx, out, ctx.currentTime); }
export function zap() { if (pass('zap', 0.07)) synthZap(ctx, out, ctx.currentTime); }

// P24 다이얼: 끄는 동안 작은 틱, 동심원에 닿으면 또렷한 찰칵
function blip(freq, to, len, gain, type) {
  if (muted || !isReady()) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(to, now + len);
  g.gain.setValueAtTime(gain, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + len);
  osc.connect(g).connect(out);
  osc.start(now);
  osc.stop(now + len + 0.02);
}
export function tick() { blip(2400, 1800, 0.018, 0.05, 'square'); }
export function clack() { blip(1300, 520, 0.06, 0.22, 'triangle'); blip(3200, 2600, 0.02, 0.08, 'square'); }
