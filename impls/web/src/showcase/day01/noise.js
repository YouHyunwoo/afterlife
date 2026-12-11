// 지형 노이즈: 시드 고정 Perlin 그래디언트 노이즈, fBm, ridged, domain warping.
// 모든 함수는 (x, y)만 보고 같은 값을 낸다.

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Perlin {
  constructor(seed = 1) {
    const rnd = mulberry32(seed);
    const perm = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [perm[i], perm[j]] = [perm[j], perm[i]];
    }
    this.p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.p[i] = perm[i & 255];
    this.g = Array.from({ length: 256 }, () => {
      const a = rnd() * Math.PI * 2;
      return [Math.cos(a), Math.sin(a)];
    });
  }

  // 2D Perlin, 대략 [-1, 1]
  noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const X = xi & 255, Y = yi & 255;
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const grad = (h, dx, dy) => { const g = this.g[h & 255]; return g[0] * dx + g[1] * dy; };
    const aa = this.p[this.p[X] + Y], ab = this.p[this.p[X] + Y + 1];
    const ba = this.p[this.p[X + 1] + Y], bb = this.p[this.p[X + 1] + Y + 1];
    const u = fade(xf), v = fade(yf);
    const x1 = grad(aa, xf, yf) + u * (grad(ba, xf - 1, yf) - grad(aa, xf, yf));
    const x2 = grad(ab, xf, yf - 1) + u * (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1));
    return (x1 + v * (x2 - x1)) * 1.414;
  }

  // fBm: 옥타브마다 주파수 2배, 진폭 gain배
  fbm(x, y, oct = 5, lac = 2, gain = 0.5) {
    let sum = 0, amp = 1, freq = 1, norm = 0;
    for (let i = 0; i < oct; i++) {
      sum += amp * this.noise(x * freq, y * freq);
      norm += amp;
      amp *= gain; freq *= lac;
    }
    return sum / norm;
  }

  // ridged multifractal: 산등성이 모양(0 근처 골, 1 근처 능선)
  ridged(x, y, oct = 5) {
    let sum = 0, amp = 0.5, freq = 1, w = 1;
    for (let i = 0; i < oct; i++) {
      let n = 1 - Math.abs(this.noise(x * freq, y * freq));
      n *= n * w;
      w = Math.min(1, Math.max(0, n * 2));
      sum += n * amp;
      amp *= 0.5; freq *= 2.02;
    }
    return sum;
  }

  // domain warping: 좌표를 노이즈로 비틀고 그 값으로 다시 샘플링한다(Inigo Quilez 방식)
  warped(x, y, strength = 1.6, oct = 5) {
    const qx = this.fbm(x, y, 3);
    const qy = this.fbm(x + 5.2, y + 1.3, 3);
    return this.fbm(x + strength * qx, y + strength * qy, oct);
  }
}

export const clamp01 = (t) => Math.min(1, Math.max(0, t));
export const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export { mulberry32 };
