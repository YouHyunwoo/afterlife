// [A2] 환경음: 풀 스치는 소리 + 새소리(AmbientAudioController + AmbientTimeline, 설정은 AmbientAudioSettings 기본값).
//   전체 페이드  켜지면 2초에 걸쳐 0→1(smoothstep)
//   풀          커서가 움직이며 풀 잎에 닿는 동안(Day01PointerInput.BrushingGrass), 소리가 끝나고
//               길이 + .06~.16초 쉬었다가 다음 소리. 3개 중 직전과 다른 것. 볼륨 .28, 꺼질 때 .12초 페이드
//   새          낮에만. 낮이 되면 3~8초 뒤 첫 소리, 이후 끝날 때마다 9~23초 간격.
//               볼륨 .38 × 페이드(1초) × .8~1, 좌우 팬 ±.55, 피치 .97~1.03. 밤이 되면 1초에 걸쳐 줄고 멈춘다
import g2 from '../../data/audio/grass_rustle_02.wav?url';
import g3 from '../../data/audio/grass_rustle_03.wav?url';
import g4 from '../../data/audio/grass_rustle_04.wav?url';
import bird from '../../data/audio/bird.wav?url';

export const AMBIENCE = { grassVolume: 0.28, birdVolume: 0.38, birdMinimumGap: 9, birdMaximumGap: 23 };
const range = (a, b) => a + (b - a) * Math.random();
const move = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
const smoothStep = (k) => k * k * (3 - 2 * k);

// 페이드와 새소리 간격(씬·소리 API와 무관)
export class AmbientTimeline {
  constructor() { this.reset(); }
  reset() { this.blend = this.birdBlend = 0; this.birdsAllowed = false; this.remaining = range(3, 8); }
  // 새소리를 낼 차례면 true
  tick(dt, active, birdsAllowed, birdBusy, minGap, maxGap) {
    dt = Math.max(0, dt);
    this.blend = move(this.blend, active ? 1 : 0, dt / 2);
    const allowed = active && birdsAllowed;
    this.birdBlend = move(this.birdBlend, allowed ? 1 : 0, dt);
    if (allowed && !this.birdsAllowed) this.remaining = range(3, 8);
    this.birdsAllowed = allowed;
    if (!allowed || birdBusy) return false;
    this.remaining -= dt;
    if (this.remaining > 0) return false;
    minGap = Math.max(1, minGap);
    this.remaining = range(minGap, Math.max(minGap, maxGap));
    return true;
  }
}

export class Ambience {
  // out: AudioOutput([A0])
  constructor(out, settings = AMBIENCE) {
    this.out = out; this.settings = settings;
    this.grassCh = out.channel(); this.birdCh = out.channel(true);
    this.grassClips = []; this.birdClip = null;
    this.timeline = new AmbientTimeline();
    this.grass = null; this.bird = null; // { source, end }
    this.reset();
  }
  async load() { [this.grassClips, [this.birdClip]] = await Promise.all([this.out.load([g2, g3, g4]), this.out.load([bird])]); return this; }
  playing(shot) { return !!shot && shot.end > this.out.now; }
  // active: 환경음을 켤 단계인가, daylight: 낮인가, brushingGrass: 커서가 움직이며 풀에 닿았나
  tick(dt, active, daylight, brushingGrass) {
    const s = this.settings;
    if (this.timeline.tick(dt, active, daylight, this.playing(this.bird), s.birdMinimumGap, s.birdMaximumGap)) this.playBird();
    const blend = smoothStep(this.timeline.blend);
    this.grassCooldown = Math.max(0, this.grassCooldown - Math.max(0, dt));
    if (active && brushingGrass && !this.playing(this.grass) && this.grassCooldown <= 0) this.playGrass();
    this.grassBlend = move(this.grassBlend, active ? 1 : 0, Math.max(0, dt) / 0.12);
    this.grassCh.gain.gain.value = this.grassBlend * s.grassVolume;
    if (!active && this.grassBlend <= 0) this.stop('grass');
    this.birdCh.gain.gain.value = blend * this.timeline.birdBlend * s.birdVolume * this.birdGain;
    if (this.timeline.birdBlend <= 0) this.stop('bird');
  }
  playGrass() {
    const clips = this.grassClips; if (!clips.length) return;
    let index = Math.floor(Math.random() * clips.length);
    if (clips.length > 1 && index === this.lastGrassIndex) index = (index + 1 + Math.floor(Math.random() * (clips.length - 1))) % clips.length;
    this.lastGrassIndex = index;
    this.grass = this.out.play(clips[index], { out: this.grassCh.gain });
    this.grassCooldown = clips[index].duration + range(0.06, 0.16);
  }
  playBird() {
    if (!this.birdClip) return;
    if (this.birdCh.panner) this.birdCh.panner.pan.value = range(-0.55, 0.55);
    this.birdGain = range(0.8, 1);
    this.bird = this.out.play(this.birdClip, { rate: range(0.97, 1.03), out: this.birdCh.gain });
  }
  stop(which) {
    const shot = this[which]; if (!shot?.source) return;
    try { shot.source.stop(); } catch { /* 이미 끝남 */ }
    this[which] = null;
  }
  reset() {
    this.timeline.reset();
    this.stop('grass'); this.stop('bird');
    this.grassCh.gain.gain.value = this.birdCh.gain.gain.value = 0;
    this.grassBlend = 0; this.grassCooldown = 0; this.lastGrassIndex = -1; this.birdGain = 1;
  }
}
