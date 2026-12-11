// [A1] 타격·파괴·물결 효과음(WorldAudioPlayer + WorldAudioBank.asset).
//   타격  나무: 01B.wav, 피치 1 + sin(t·7)·.07 · 돌: 돌 타격 2개를 번갈아, 피치 1
//   파괴  나무: tree_fall.mp3 · 돌: rocks_debris_03.wav (파괴 채널 따로, 피치 1)
//   볼륨  타격·파괴 .65
//   물결  물결 자국([H0])이 새로 생길 때. 5개 중 직전과 다른 것, 음성 3개(모두 재생 중이면 건너뜀),
//         다음 소리까지 .25~.40초, 피치 .98~1.02, 볼륨 .525 × (.6초 만의 첫 소리 1 / 이어지면 .55) × .92~1.08
// 원본과 다른 점: Unity는 소스 피치가 그 소스에서 재생 중인 소리 전체에 걸리지만, 웹은 소리마다 따로 건다.
import woodImpact from '../../data/audio/wood_impact_01B.wav?url';
import woodFall from '../../data/audio/gongu_13220749_tree_fall.mp3?url';
import stone1 from '../../data/audio/10_dropping_rocks_impact_17.wav?url';
import stone2 from '../../data/audio/11_dropping_rocks_impact_15.wav?url';
import stoneBreak from '../../data/audio/dropping_rocks_debris_03.wav?url';
import w1 from '../../data/audio/freesori_water_ripple_01.wav?url';
import w2 from '../../data/audio/freesori_water_ripple_02.wav?url';
import w3 from '../../data/audio/freesori_water_ripple_03.wav?url';
import w4 from '../../data/audio/freesori_water_ripple_04.wav?url';
import w5 from '../../data/audio/freesori_water_ripple_05.wav?url';

export const WORLD_AUDIO = { volume: 0.65, woodPitchVariation: 0.07, waterRippleVolume: 0.525 };
export const WORLD_AUDIO_FILES = { woodImpact, woodFall, stoneImpacts: [stone1, stone2], stoneBreak, waterRipples: [w1, w2, w3, w4, w5] };

export class WorldAudio {
  // out: AudioOutput([A0])
  constructor(out) {
    this.out = out; this.bank = null;
    this.playing = []; this.water = [0, 0, 0]; // 물결 음성 3개가 끝나는 시각
    this.reset();
  }
  async load() { this.bank = await this.out.load(WORLD_AUDIO_FILES); return this; }
  // 대상이 맞은 직후 부른다(broken = 이번 타격으로 부서졌나)
  play(wood, broken, time) {
    const b = this.bank; if (!b) return;
    let clip;
    if (broken) clip = wood ? b.woodFall : b.stoneBreak;
    else if (wood) clip = b.woodImpact;
    else { clip = b.stoneImpacts[this.stoneIndex % b.stoneImpacts.length]; this.stoneIndex = (this.stoneIndex + 1) % b.stoneImpacts.length; }
    const rate = wood && !broken ? 1 + Math.sin(time * 7) * WORLD_AUDIO.woodPitchVariation : 1;
    this.track(this.out.play(clip, { volume: WORLD_AUDIO.volume, rate }));
  }
  playWaterRipple(time) {
    const clips = this.bank?.waterRipples;
    const first = time - this.lastWaterRequest > 0.6;
    this.lastWaterRequest = time;
    if (!clips?.length || time < this.nextWaterTime) return;
    const now = this.out.now;
    const voice = this.water.findIndex((end) => end <= now);
    if (voice < 0) return;
    let index = Math.floor(Math.random() * clips.length);
    if (clips.length > 1 && index === this.lastWaterIndex) index = (index + 1 + Math.floor(Math.random() * (clips.length - 1))) % clips.length;
    this.lastWaterIndex = index;
    this.nextWaterTime = time + 0.25 + Math.random() * 0.15;
    const rate = 0.98 + Math.random() * 0.04;
    const volume = WORLD_AUDIO.waterRippleVolume * (first ? 1 : 0.55) * (0.92 + Math.random() * 0.16);
    const shot = this.out.play(clips[index], { volume, rate });
    this.water[voice] = shot.end; this.track(shot);
  }
  track(shot) {
    if (!shot.source) return;
    this.playing.push(shot.source);
    shot.source.onended = () => { const i = this.playing.indexOf(shot.source); if (i >= 0) this.playing.splice(i, 1); };
  }
  reset() {
    this.stoneIndex = 0; this.lastWaterIndex = -1;
    this.lastWaterRequest = -Infinity; this.nextWaterTime = -Infinity;
    for (const s of this.playing.splice(0)) { try { s.stop(); } catch { /* 이미 끝남 */ } }
    this.water.fill(0);
  }
}
