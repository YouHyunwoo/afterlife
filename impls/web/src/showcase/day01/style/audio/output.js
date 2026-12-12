// [A0] 소리 출력(Unity AudioSource 대응). Web Audio 하나에 마스터 볼륨을 두고, 소리 파일을 미리 디코드한다.
//   브라우저는 사용자 입력 전에는 소리를 막으므로, 첫 클릭·키 입력 때 resume한다.
//   Unity의 2D 소스(spatialBlend 0)만 쓰므로 위치 감쇠는 없다.
export class AudioOutput {
  constructor() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.enabled = true;
    const unlock = () => { if (this.ctx.state !== 'running') this.ctx.resume(); };
    for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, unlock, { capture: true });
  }
  get now() { return this.ctx.currentTime; }
  set enabled(on) { this._enabled = on; this.master.gain.value = on ? 1 : 0; }
  get enabled() { return this._enabled; }
  // urls: { 이름: 주소 } 또는 [주소] → 같은 모양의 AudioBuffer
  async load(urls) {
    const one = async (url) => this.ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    if (Array.isArray(urls)) return Promise.all(urls.map(one));
    const out = {};
    await Promise.all(Object.entries(urls).map(async ([k, v]) => { out[k] = Array.isArray(v) ? await Promise.all(v.map(one)) : await one(v); }));
    return out;
  }
  // PlayOneShot: { source, end(끝나는 시각, 초) }를 돌려준다. out은 볼륨·팬을 바꿀 노드(없으면 마스터)
  play(buffer, { volume = 1, rate = 1, out = this.master } = {}) {
    if (!buffer) return { source: null, end: this.now };
    const src = this.ctx.createBufferSource(); src.buffer = buffer; src.playbackRate.value = rate;
    const g = this.ctx.createGain(); g.gain.value = volume;
    src.connect(g).connect(out); src.start();
    return { source: src, end: this.now + buffer.duration / rate };
  }
  // 볼륨을 매 프레임 바꾸는 소스(환경음)용 채널: gain → (pan) → 마스터
  channel(pan = false) {
    const gain = this.ctx.createGain(); gain.gain.value = 0;
    const panner = pan && this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (panner) gain.connect(panner).connect(this.master); else gain.connect(this.master);
    return { gain, panner };
  }
}
