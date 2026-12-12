// [C2] 원본과 같은 수열을 내는 난수·노이즈. 배치(풀·잎·파편)가 원본과 같은 자리에 나오게 한다.
import { lerp } from './math.js';

// .NET System.Random(seed) — Knuth 감산 생성기(원본 Unity Mono와 같은 수열).
export class NetRandom {
  constructor(seed) {
    const MBIG = 2147483647, MSEED = 161803398;
    const a = new Array(56).fill(0);
    const sub = seed === -2147483648 ? 2147483647 : Math.abs(seed);
    let mj = MSEED - sub;
    a[55] = mj;
    let mk = 1;
    for (let i = 1; i < 55; i++) {
      const ii = (21 * i) % 55;
      a[ii] = mk; mk = mj - mk; if (mk < 0) mk += MBIG; mj = a[ii];
    }
    for (let k = 1; k < 5; k++) for (let i = 1; i < 56; i++) {
      a[i] -= a[1 + ((i + 30) % 55)];
      a[i] |= 0; // C# int 오버플로 규칙
      if (a[i] < 0) a[i] += MBIG;
    }
    this.a = a; this.inext = 0; this.inextp = 21;
  }
  sample() {
    let i = this.inext, j = this.inextp;
    if (++i >= 56) i = 1;
    if (++j >= 56) j = 1;
    let r = (this.a[i] - this.a[j]) | 0;
    if (r === 2147483647) r--;
    if (r < 0) r += 2147483647;
    this.a[i] = r; this.inext = i; this.inextp = j;
    return r * (1 / 2147483647);
  }
  nextDouble() { return this.sample(); }
  nextFloat() { return Math.fround(this.sample()); }
  next(max) { return Math.floor(this.sample() * max); }
}

// Unity Mathf.PerlinNoise 근사: Ken Perlin 개선 노이즈(표준 순열, z=0)를 0~1로 옮긴다.
// 원본은 네이티브 구현이라 비트 단위 재현은 불가능하다. 분포(평균 0.5, 대략 0~1)만 맞춘다.
const P = [151, 160, 137, 91, 90, 15, 131, 13, 201, 95, 96, 53, 194, 233, 7, 225, 140, 36, 103, 30, 69, 142, 8, 99, 37, 240, 21, 10, 23, 190, 6, 148, 247, 120, 234, 75, 0, 26, 197, 62, 94, 252, 219, 203, 117, 35, 11, 32, 57, 177, 33, 88, 237, 149, 56, 87, 174, 20, 125, 136, 171, 168, 68, 175, 74, 165, 71, 134, 139, 48, 27, 166, 77, 146, 158, 231, 83, 111, 229, 122, 60, 211, 133, 230, 220, 105, 92, 41, 55, 46, 245, 40, 244, 102, 143, 54, 65, 25, 63, 161, 1, 216, 80, 73, 209, 76, 132, 187, 208, 89, 18, 169, 200, 196, 135, 130, 116, 188, 159, 86, 164, 100, 109, 198, 173, 186, 3, 64, 52, 217, 226, 250, 124, 123, 5, 202, 38, 147, 118, 126, 255, 82, 85, 212, 207, 206, 59, 227, 47, 16, 58, 17, 182, 189, 28, 42, 223, 183, 170, 213, 119, 248, 152, 2, 44, 154, 163, 70, 221, 153, 101, 155, 167, 43, 172, 9, 129, 22, 39, 253, 19, 98, 108, 110, 79, 113, 224, 232, 178, 185, 112, 104, 218, 246, 97, 228, 251, 34, 242, 193, 238, 210, 144, 12, 191, 179, 162, 241, 81, 51, 145, 235, 249, 14, 239, 107, 49, 192, 214, 31, 181, 199, 106, 157, 184, 84, 204, 176, 115, 121, 50, 45, 127, 4, 150, 254, 138, 236, 205, 93, 222, 114, 67, 29, 24, 72, 243, 141, 128, 195, 78, 66, 215, 61, 156, 180];
const PERM = new Uint8Array(512); for (let i = 0; i < 512; i++) PERM[i] = P[i & 255];
export const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h, x, y) => { const u = (h & 15) < 8 ? x : y; const v = (h & 15) < 4 ? y : ((h & 15) === 12 || (h & 15) === 14 ? x : 0); return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); };
export function unityPerlin(x, y) {
  const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
  x -= Math.floor(x); y -= Math.floor(y);
  const u = fade(x), v = fade(y);
  const A = PERM[X] + Y, B = PERM[X + 1] + Y;
  const n = lerp(lerp(grad(PERM[PERM[A]], x, y), grad(PERM[PERM[B]], x - 1, y), u),
    lerp(grad(PERM[PERM[A + 1]], x, y - 1), grad(PERM[PERM[B + 1]], x - 1, y - 1), u), v);
  return (n + 1) * 0.5;
}

// TerrainTileVariants.Seed
export function tileSeed(x, z) {
  let h = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ 37129) >>> 0;
  h = Math.imul((h ^ (h >>> 13)) >>> 0, 1274126177) >>> 0;
  return h & 0x7fffffff;
}
