// [W1] Day01 맵 규칙(바이옴·높이장). 그래픽 기법이 아니라 "어느 칸이 무엇인가"를 알려 주는 자리다.
// 다른 맵에 기법을 옮길 때는 이 파일만 그 맵의 규칙으로 바꾼다.
// 좌표는 Unity 스테이지 로컬 정수 셀(x: -6~5, z: -5~4).
import { lerp } from '../core/math.js';
import { fade, tileSeed } from '../core/random.js';

// TerrainHeightField (맵 좌표 gradient Perlin, 1/4m 삼각형 보간)
function hfGradient(x, z, dx, dz) {
  switch (tileSeed(x, z) & 7) {
    case 0: return dx; case 1: return -dx; case 2: return dz; case 3: return -dz;
    case 4: return (dx + dz) * 0.70710678118; case 5: return (dx - dz) * 0.70710678118;
    case 6: return (-dx + dz) * 0.70710678118; default: return (-dx - dz) * 0.70710678118;
  }
}
function hfPerlin(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), u = x - ix, v = z - iz;
  return lerp(lerp(hfGradient(ix, iz, u, v), hfGradient(ix + 1, iz, u - 1, v), fade(u)),
    lerp(hfGradient(ix, iz + 1, u, v - 1), hfGradient(ix + 1, iz + 1, u - 1, v - 1), fade(u)), fade(v));
}
function hfNode(x, z) {
  return 0.08 + hfPerlin(x * 0.43 + 17.31, z * 0.43 + 29.17) * 0.16 + hfPerlin(x * 1.27 + 53.47, z * 1.27 + 11.83) * 0.075 + hfPerlin(x * 2.61 + 7.19, z * 2.61 + 83.61) * 0.025;
}
export function terrainHeight(x, z) {
  const S = 4;
  const ix = Math.floor(x * S), iz = Math.floor(z * S);
  const u = x * S - ix, v = z * S - iz;
  const a = hfNode(ix / S, iz / S), b = hfNode(ix / S, (iz + 1) / S), c = hfNode((ix + 1) / S, iz / S), d = hfNode((ix + 1) / S, (iz + 1) / S);
  if ((tileSeed(ix, iz) & 1) === 0) return u + v <= 1 ? a + (c - a) * u + (b - a) * v : d + (b - d) * (1 - u) + (c - d) * (1 - v);
  return v >= u ? a + (d - b) * u + (b - a) * v : a + (c - a) * u + (d - c) * v;
}

// ShowcaseBiomeMap.At (Unity 스테이지 로컬 정수 셀)
export const Biome = { Grass: 0, Dirt: 1, Sand: 2, Water: 3, Snow: 4, Forest: 5, Rocky: 6 };
export function biomeAt(x, z) {
  const px = x + 0.5, pz = z + 0.5;
  const noise = (Math.sin(px * 0.73 + Math.sin(pz * 0.6)) + Math.sin(pz * 0.91 + px * 0.17)) * 0.5;
  const coast = px - 3.2 + (-pz - 3.2) * 0.85 + noise * 0.3;
  if (pz < -2 && coast > 0.7) return Biome.Water;
  if (pz < -1.8 && coast > -0.5) return Biome.Sand;
  if (pz > 3.3 && px < -0.5) return Biome.Snow;
  if (px < -2 && pz > -0.3 + noise * 0.4) return Biome.Forest;
  const path = (x === -1 && z <= -1) || (x === 0 && z === -1) || (z === 0 && x >= 0 && x <= 2) || (x === 2 && z === 1);
  if (path) return Biome.Dirt;
  if (px > 1.5 && pz < 0.3) return Biome.Rocky;
  return Biome.Grass;
}
export const MAP = { minX: -6, minZ: -5, width: 12, depth: 10 };
export const isWater = (x, z) => x >= -6 && x < 6 && z >= -5 && z < 5 && biomeAt(x, z) === Biome.Water;
// three 월드 점 → 그 칸의 바이옴
export const biomeAtWorld = (w) => biomeAt(Math.floor(-w.x), Math.floor(w.z));
