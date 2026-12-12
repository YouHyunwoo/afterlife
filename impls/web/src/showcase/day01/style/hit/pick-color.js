// [X6] 맞은 자리 색 읽기(PickSurface.SampleColor 이식, 선형 색). 파편([X3])과 피해 마크 판정이 이 색을 쓴다.
//   지형 색 맵 재질(uTerrainBlend)이면 맵 크기로 펼친 픽셀(sRGB → 선형)
//   아니면 기본색(물은 얕은색) × lerp(흰색, 무게중심 보간한 선형 정점 팔레트, _VertexPalette)
import { STAGE_X } from '../core/space.js';
import { srgbToLinear } from '../core/math.js';

// blendPixels: readPixels(지형 색 맵) 결과. 반환 함수는 three Raycaster 교차 결과를 받는다.
export function createHitColorSampler(blendPixels) {
  return function sampleHitColor(hit) {
    const o = hit.object, f = hit.face;
    const mat = Array.isArray(o.material) ? o.material[f.materialIndex ?? 0] : o.material;
    const u = mat?.uniforms || {};
    if (u.uTerrainBlend && u.uTerrainBlend.value > 0.5) {
      const a = u.uMapBounds.value, b = blendPixels; // _TerrainMapBounds (x0, z0, 폭, 깊이), Unity 월드 기준
      const ux = (STAGE_X - hit.point.x - a.x) / a.z, uz = (hit.point.z - a.y) / a.w;
      const c = b.get(Math.min(b.w - 1, Math.max(0, Math.floor(ux * b.w))), Math.min(b.h - 1, Math.max(0, Math.floor(uz * b.h))));
      return c.map(srgbToLinear);
    }
    const tint = u.uBaseColor ? u.uBaseColor.value.toArray() : u.uShallowColor ? u.uShallowColor.value.toArray() : [1, 1, 1];
    const C = o.geometry.attributes.aColor;
    let palette = [1, 1, 1];
    if (C) {
      const w = hit.barycoord ? hit.barycoord.toArray() : [1 / 3, 1 / 3, 1 / 3];
      const idx = [f.a, f.b, f.c];
      palette = [0, 1, 2].map((k) => idx.reduce((sum, vi, j) => sum + srgbToLinear(C.array[vi * C.itemSize + k]) * w[j], 0));
    }
    const usePalette = Math.min(1, Math.max(0, u.uVertexPalette ? u.uVertexPalette.value : 0));
    return tint.map((t, k) => t * (1 + (palette[k] - 1) * usePalette));
  };
}
