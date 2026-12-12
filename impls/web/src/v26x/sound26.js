// P26 소리: 파일 없이 브라우저에서 합성한다(효과음 + 낮/밤 배경음).
// 끄고 켜기는 다른 판과 같은 키(afterlife-web-mute)를 쓴다. N 키 · HUD 🔊 칩.
const KEY = 'afterlife-web-mute';
let ctx = null;
let bus = null; // 효과음
let bgm = null; // 배경음(따로 줄인다)
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* 저장 불가 */ }

export function unlock() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.15;
      const master = ctx.createGain();
      master.gain.value = 0.9;
      comp.connect(master).connect(ctx.destination);
      bus = ctx.createGain(); bus.gain.value = 1; bus.connect(comp);
      bgm = ctx.createGain(); bgm.gain.value = 0.55; bgm.connect(comp);
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { /* 소리 없이 */ }
}
export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch { /* 무시 */ }
  if (!muted) { unlock(); setTimeout(() => S.chime(), 30); }
  return muted;
}
const ready = () => !muted && ctx && ctx.state === 'running';

// ---------- 재료 ----------
let noiseBuf = null;
function noise() {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.0), ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
function out(pan = 0, dest = bus) {
  if (!pan) return dest;
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(dest);
  return p;
}
function tone(at, { type = 'sine', f, to = f, len, gain, attack = 0.004, pan = 0, dest = bus }) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, at);
  if (to !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0003, at + len);
  o.connect(g).connect(out(pan, dest));
  o.start(at);
  o.stop(at + len + 0.05);
}
function hiss(at, { type = 'bandpass', f, to = f, q = 1, len, gain, attack = 0.002, pan = 0, dest = bus }) {
  const s = ctx.createBufferSource();
  s.buffer = noise();
  const fl = ctx.createBiquadFilter();
  fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f, at);
  if (to !== f) fl.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0003, at + len);
  s.connect(fl).connect(g).connect(out(pan, dest));
  s.start(at, Math.random() * 0.5, len + 0.05);
}
const gate = {};
function pass(key, gap) {
  if (!ready()) return false;
  const now = ctx.currentTime;
  if (now - (gate[key] ?? -9) < gap) return false;
  gate[key] = now;
  return true;
}
const NOTE = (n) => 220 * 2 ** (n / 12); // A3 기준 반음

// ---------- 효과음(v: 크기 0~1, p: 좌우 −1~1) ----------
export const S = {
  // 화면 · 마을
  click() { if (pass('click', 0.05)) { const t = ctx.currentTime; tone(t, { type: 'triangle', f: 900, to: 600, len: 0.06, gain: 0.12 }); } },
  place() { if (pass('place', 0.08)) { const t = ctx.currentTime; tone(t, { type: 'triangle', f: 520, to: 780, len: 0.09, gain: 0.16 }); hiss(t, { f: 2400, q: 2, len: 0.05, gain: 0.05 }); } },
  brush(step) { if (pass('brush', 0.045)) { const t = ctx.currentTime; tone(t, { type: 'sine', f: NOTE(12 + (step % 8) * 2), len: 0.07, gain: 0.07 }); hiss(t, { type: 'highpass', f: 3000, len: 0.05, gain: 0.04 }); } },
  stamp(n) { if (pass('stamp', 0.2)) { const t = ctx.currentTime; tone(t, { type: 'sine', f: 140, to: 70, len: 0.18, gain: 0.35 }); hiss(t, { type: 'lowpass', f: 900, len: 0.12, gain: 0.12 }); if (n > 0) [0, 4, 7].forEach((k, i) => tone(t + 0.06 + i * 0.05, { type: 'triangle', f: NOTE(19 + k), len: 0.22, gain: 0.08 })); } },
  deny() { if (pass('deny', 0.25)) { const t = ctx.currentTime; tone(t, { type: 'square', f: 220, to: 180, len: 0.12, gain: 0.07 }); tone(t + 0.1, { type: 'square', f: 180, to: 150, len: 0.14, gain: 0.07 }); } },
  built(p) { if (pass('built', 0.15)) { const t = ctx.currentTime; tone(t, { type: 'sine', f: 110, to: 80, len: 0.15, gain: 0.25, pan: p }); [0, 4, 7, 12].forEach((k, i) => tone(t + 0.05 + i * 0.07, { type: 'triangle', f: NOTE(15 + k), len: 0.35, gain: 0.1, pan: p })); } },
  deposit(step, p) { if (pass('deposit', 0.22)) { const t = ctx.currentTime; const sc = [0, 2, 4, 7, 9, 12]; tone(t, { type: 'triangle', f: NOTE(15 + sc[step % sc.length]), len: 0.12, gain: 0.045, pan: p }); } },
  sparkle(n) { if (pass('sparkle', 0.12)) { const t = ctx.currentTime; const k = Math.min(4, 1 + Math.floor(n / 10)); for (let i = 0; i < k; i++) tone(t + i * 0.045, { type: 'sine', f: NOTE(31 + i * 3 + Math.random() * 2), len: 0.18, gain: 0.05 }); } },
  alert() { if (pass('alert', 0.6)) { const t = ctx.currentTime; tone(t, { type: 'triangle', f: NOTE(19), len: 0.12, gain: 0.1 }); tone(t + 0.12, { type: 'triangle', f: NOTE(24), len: 0.2, gain: 0.1 }); } },
  chime() { if (pass('chime', 0.2)) { const t = ctx.currentTime; [0, 7].forEach((k, i) => tone(t + i * 0.08, { type: 'sine', f: NOTE(24 + k), len: 0.3, gain: 0.12 })); } },

  // 싸움
  arrow(v, p) { if (pass('arrow', 0.07)) { const t = ctx.currentTime; hiss(t, { f: 3200, to: 1400, q: 3, len: 0.12, gain: 0.09 * v, pan: p }); tone(t, { type: 'triangle', f: 380, to: 300, len: 0.08, gain: 0.07 * v, pan: p }); } },
  bolt(v, p) { if (pass('bolt', 0.15)) { const t = ctx.currentTime; tone(t, { type: 'sawtooth', f: 160, to: 90, len: 0.1, gain: 0.1 * v, pan: p }); hiss(t, { f: 1800, to: 700, q: 2, len: 0.16, gain: 0.1 * v, pan: p }); } },
  slash(v, p) { if (pass('slash', 0.06)) { const t = ctx.currentTime; hiss(t, { type: 'highpass', f: 2200, to: 5000, len: 0.07, gain: 0.08 * v, pan: p }); tone(t + 0.02, { type: 'square', f: 1400 + Math.random() * 400, to: 900, len: 0.05, gain: 0.03 * v, pan: p }); } },
  hit(v, p) { if (pass('hit', 0.07)) { const t = ctx.currentTime; tone(t, { type: 'sine', f: 180, to: 90, len: 0.09, gain: 0.18 * v, pan: p }); hiss(t, { type: 'lowpass', f: 1200, len: 0.06, gain: 0.08 * v, pan: p }); } },
  die(kind, v, p) {
    const key = `die${kind}`;
    if (!pass(key, kind === 'boss' ? 0 : 0.06)) return;
    const t = ctx.currentTime;
    if (kind === 'boss') { hiss(t, { type: 'lowpass', f: 600, to: 80, len: 1.6, gain: 0.5 }); tone(t, { type: 'sawtooth', f: 90, to: 30, len: 1.4, gain: 0.3 }); return; }
    const big = kind === 'elite';
    tone(t, { type: 'triangle', f: big ? 300 : 520, to: big ? 90 : 180, len: big ? 0.3 : 0.14, gain: (big ? 0.2 : 0.12) * v, pan: p });
    hiss(t, { f: big ? 700 : 1400, q: 1.5, len: 0.1, gain: 0.06 * v, pan: p });
  },
  hurtSoldier(v, p) { if (pass('hurtS', 0.12)) { const t = ctx.currentTime; tone(t, { type: 'square', f: 260, to: 200, len: 0.06, gain: 0.05 * v, pan: p }); hiss(t, { f: 900, len: 0.06, gain: 0.06 * v, pan: p }); } },
  soldierDie(p) { if (pass('sdie', 0.3)) { const t = ctx.currentTime; [0, -5].forEach((k, i) => tone(t + i * 0.18, { type: 'sine', f: NOTE(7 + k), len: 0.9, gain: 0.14, pan: p })); } },
  thud(v, p) { if (pass('thud', 0.12)) { const t = ctx.currentTime; tone(t, { type: 'sine', f: 95, to: 55, len: 0.14, gain: 0.22 * v, pan: p }); hiss(t, { type: 'lowpass', f: 500, len: 0.1, gain: 0.1 * v, pan: p }); } },
  crack(p) { if (pass('crack', 0.15)) { const t = ctx.currentTime; hiss(t, { f: 1600, to: 400, q: 0.8, len: 0.25, gain: 0.2, pan: p }); tone(t, { type: 'triangle', f: 220, to: 90, len: 0.2, gain: 0.12, pan: p }); } },
  crash(p) { if (pass('crash', 0.3)) { const t = ctx.currentTime; hiss(t, { type: 'lowpass', f: 1500, to: 150, len: 0.9, gain: 0.35, pan: p }); tone(t, { type: 'sine', f: 80, to: 35, len: 0.6, gain: 0.3, pan: p }); for (let i = 0; i < 4; i++) hiss(t + 0.1 + i * 0.09, { f: 900 + Math.random() * 800, q: 3, len: 0.08, gain: 0.08, pan: p }); } },
  spike(v, p) { if (pass('spike', 0.18)) { const t = ctx.currentTime; tone(t, { type: 'square', f: 2200, to: 1500, len: 0.04, gain: 0.05 * v, pan: p }); hiss(t, { f: 3500, q: 4, len: 0.06, gain: 0.07 * v, pan: p }); } },
  slam() { if (pass('slam', 0.4)) { const t = ctx.currentTime; tone(t, { type: 'sine', f: 70, to: 28, len: 0.6, gain: 0.55 }); hiss(t, { type: 'lowpass', f: 400, to: 60, len: 0.5, gain: 0.35 }); } },

  // 깃발 · 병력
  horn(p) { if (pass('horn', 0.4)) { const t = ctx.currentTime; [0, 7].forEach((k, i) => tone(t + i * 0.16, { type: 'sawtooth', f: NOTE(k), len: 0.32, gain: 0.07, attack: 0.04, pan: p })); hiss(t, { type: 'lowpass', f: 700, len: 0.3, gain: 0.04, pan: p }); } },
  pull() { if (pass('pull', 0.2)) { const t = ctx.currentTime; hiss(t, { f: 600, to: 2000, q: 1.2, len: 0.18, gain: 0.08 }); } },
  drum(n = 2) { if (pass('drum', 0.3)) { const t = ctx.currentTime; for (let i = 0; i < n; i++) { tone(t + i * 0.16, { type: 'sine', f: 110, to: 50, len: 0.2, gain: 0.3 }); hiss(t + i * 0.16, { type: 'lowpass', f: 300, len: 0.1, gain: 0.12 }); } } },

  // 낮과 밤 · 큰 사건
  dawn() { if (pass('dawn', 2)) { const t = ctx.currentTime; [0, 4, 7, 12, 16].forEach((k, i) => tone(t + i * 0.12, { type: 'triangle', f: NOTE(12 + k), len: 0.8, gain: 0.08 })); } },
  dusk() { if (pass('dusk', 2)) { const t = ctx.currentTime; tone(t, { type: 'sawtooth', f: NOTE(-12), len: 1.4, gain: 0.08, attack: 0.25 }); tone(t, { type: 'sawtooth', f: NOTE(-5), len: 1.4, gain: 0.05, attack: 0.25 }); S.drum(3); } },
  pack(night, p) { if (pass(night ? 'packN' : 'pack', night ? 1 : 6)) { const t = ctx.currentTime; tone(t, { type: 'sawtooth', f: NOTE(night ? -10 : -3), to: NOTE(night ? -12 : -5), len: night ? 0.9 : 0.5, gain: night ? 0.09 : 0.05, attack: 0.08, pan: p * 0.7 }); } },
  lair(p) { if (pass('lair', 1)) { const t = ctx.currentTime; tone(t, { type: 'sine', f: NOTE(-17), len: 1.2, gain: 0.2, attack: 0.1, pan: p }); tone(t, { type: 'sine', f: NOTE(-16), len: 1.2, gain: 0.12, attack: 0.1, pan: p }); hiss(t, { type: 'lowpass', f: 300, len: 1, gain: 0.08, pan: p }); } },
  lairDown() { if (pass('lairDown', 0.5)) { const t = ctx.currentTime; S.crash(0); [0, 4, 7, 12].forEach((k, i) => tone(t + 0.35 + i * 0.1, { type: 'triangle', f: NOTE(12 + k), len: 0.6, gain: 0.12 })); } },
  boss() { if (pass('boss', 2)) { const t = ctx.currentTime; tone(t, { type: 'sawtooth', f: 55, to: 42, len: 1.8, gain: 0.25, attack: 0.15 }); hiss(t, { type: 'bandpass', f: 400, to: 160, q: 2, len: 1.6, gain: 0.22, attack: 0.1 }); setTimeout(() => S.drum(4), 600); } },
  event() { if (pass('event', 1)) { const t = ctx.currentTime; [0, 3, 6].forEach((k, i) => tone(t + i * 0.14, { type: 'triangle', f: NOTE(5 + k), len: 0.5, gain: 0.09 })); } },
  victory() { if (pass('victory', 2)) { const t = ctx.currentTime; [[0, 0], [4, 0.14], [7, 0.28], [12, 0.42], [7, 0.62], [12, 0.76]].forEach(([k, d]) => tone(t + d, { type: 'triangle', f: NOTE(12 + k), len: k === 12 && d > 0.7 ? 1.2 : 0.3, gain: 0.14 })); S.drum(2); } },
  defeat() { if (pass('defeat', 2)) { const t = ctx.currentTime; [7, 3, 0, -5].forEach((k, i) => tone(t + i * 0.25, { type: 'triangle', f: NOTE(12 + k), len: 0.7, gain: 0.12 })); } },
};

// ---------- 배경음: 낮엔 밝은 오음계 뜯기 + 새소리, 밤엔 낮은 울림 + 귀뚜라미. 적이 몰리면 북이 빨라진다 ----------
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
export class Music {
  constructor() { this.t = 0; this.next = 0; this.bar = 0; this.drone = null; this.night = null; this.dnT = 0; }
  update(dt, { night, tension }) {
    if (!ready()) { this.stopDrone(); return; }
    this.t += dt;
    if (night !== this.night) { this.night = night; this.stopDrone(); }
    if (!this.drone) this.startDrone(night);
    const beat = night ? (tension > 0.3 ? 0.42 : 0.62) : 0.55;
    if (this.t < this.next) return;
    this.next = this.t + beat;
    this.bar++;
    const at = ctx.currentTime + 0.02;
    if (!night) {
      if (this.bar % 2 === 0 || Math.random() < 0.3) {
        const n = PENTA[Math.floor(Math.random() * PENTA.length)];
        tone(at, { type: 'triangle', f: NOTE(12 + n), len: 0.5, gain: 0.05, dest: bgm, pan: Math.random() - 0.5 });
      }
      if (this.bar % 8 === 0) tone(at, { type: 'sine', f: NOTE(n0(this.bar)), len: 1.6, gain: 0.05, attack: 0.1, dest: bgm });
      if (Math.random() < 0.06) { const f = 2600 + Math.random() * 1200; tone(at, { type: 'sine', f, to: f * 1.3, len: 0.07, gain: 0.02, dest: bgm, pan: Math.random() * 2 - 1 }); tone(at + 0.1, { type: 'sine', f: f * 1.1, to: f * 1.4, len: 0.06, gain: 0.018, dest: bgm }); }
    } else {
      if (this.bar % 4 === 0) tone(at, { type: 'sine', f: NOTE(-12 + [0, -2, -4, -5][(this.bar / 4) % 4]), len: 2.2, gain: 0.07, attack: 0.3, dest: bgm });
      if (tension > 0.05) { tone(at, { type: 'sine', f: 90, to: 50, len: 0.18, gain: 0.08 + 0.12 * tension, dest: bgm }); if (tension > 0.5 && this.bar % 2) hiss(at, { type: 'lowpass', f: 300, len: 0.08, gain: 0.05, dest: bgm }); }
      if (Math.random() < 0.25) for (let i = 0; i < 3; i++) tone(at + i * 0.05, { type: 'sine', f: 4300, len: 0.03, gain: 0.008, dest: bgm, pan: 0.6 });
    }
  }
  startDrone(night) {
    const o = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'sawtooth';
    o.frequency.value = night ? NOTE(-24) : NOTE(-12);
    o2.frequency.value = o.frequency.value * 1.498;
    f.type = 'lowpass'; f.frequency.value = night ? 260 : 420;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(night ? 0.05 : 0.025, ctx.currentTime + 2);
    o.connect(f); o2.connect(f); f.connect(g).connect(bgm);
    o.start(); o2.start();
    this.drone = { o, o2, g };
  }
  stopDrone() {
    const d = this.drone;
    if (!d || !ctx) return;
    this.drone = null;
    const t = ctx.currentTime;
    d.g.gain.cancelScheduledValues(t);
    d.g.gain.setValueAtTime(Math.max(0.0001, d.g.gain.value), t);
    d.g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    d.o.stop(t + 1.3); d.o2.stop(t + 1.3);
  }
}
const n0 = (bar) => [0, -3, -5, -7][Math.floor(bar / 8) % 4];

// 끝낼 때
export function silence() { if (ctx) { try { bgm.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2); setTimeout(() => { if (bgm) bgm.gain.value = 0.55; }, 1500); } catch { /* 무시 */ } } }

// 테스트 · 기록용: 지금까지 낸 소리 이름
export const heard = {};
for (const k of Object.keys(S)) { const f = S[k]; S[k] = (...a) => { heard[k] = (heard[k] || 0) + 1; return f(...a); }; }
