// [E2] 해안 모양(CoastField + ShorelineGeometry + ShowcaseShorelinePreview).
// 물과 맞닿은 타일의 윗면을 잘게 나누고, 물까지 거리로 윗모서리를 깎는다(폭 .22).
//   0 Square(깎지 않음), 1 Bevel(직선 경사), 2 Rounded(사분원)
// 옆면은 새 윗면 경계에서 바닥까지 다시 만든다. 타일 장식도 같은 높이만큼 내린다.
import * as THREE from 'three';
import { clamp01 } from '../core/math.js';

// CoastField.Offset: 스테이지 로컬 (px,pz)에서 내릴 높이(≤0). water(x,z) = 그 칸이 물인가
export function coastOffset(px, pz, water, shape = 2) {
  if (shape === 0) return 0;
  const W = 0.22;
  let distance = W; const cx = Math.floor(px), cz = Math.floor(pz);
  for (let z = cz - 1; z <= cz + 1; z++) for (let x = cx - 1; x <= cx + 1; x++) {
    if (!water(x, z)) continue;
    const dx = Math.max(0, Math.max(x - px, px - x - 1)), dz = Math.max(0, Math.max(z - pz, pz - z - 1));
    distance = Math.min(distance, Math.sqrt(dx * dx + dz * dz));
  }
  if (shape === 1) return distance - W;
  const h = W - distance;
  return Math.sqrt(Math.max(0, W * W - h * h)) - W;
}

// ShorelineGeometry.Build: 윗면(서브메시 0)만 cuts로 세분해 해안 쪽 윗모서리를 깎고, 옆면은 새 경계에서 다시 만든다.
// [H1] 모래·눈 골도 이 함수로 윗면을 세분한다(mode 0, 물 없음, cuts 4).
export function shorelineBuild(geo, tileMatrix, mode, water, cuts = 8) {
  const P = geo.attributes.position.array, C = geo.attributes.aColor.array, I = geo.index.array;
  const top = geo.groups.find((g) => g.materialIndex === 0) || { start: 0, count: I.length };
  const toStage = tileMatrix, fromStage = tileMatrix.clone().invert();
  const v = new THREE.Vector3();
  const move = (x, y, z) => {
    v.set(x, y, z).applyMatrix4(toStage);
    v.y += coastOffset(-v.x, v.z, water, mode) * clamp01((v.y + 0.8) / 0.8); // Unity 스테이지 로컬 x = -x
    return v.applyMatrix4(fromStage).toArray();
  };
  cuts = Math.max(1, Math.min(8, cuts));
  const verts = [], cols = [], topIdx = [];
  for (let t = top.start; t < top.start + top.count; t += 3) {
    const ia = I[t], ib = I[t + 1], ic = I[t + 2];
    const pt = (u, w) => { const k = u / cuts, l = w / cuts; return [0, 1, 2].map((j) => P[ia * 3 + j] + (P[ib * 3 + j] - P[ia * 3 + j]) * k + (P[ic * 3 + j] - P[ia * 3 + j]) * l); };
    const tint = (u, w) => { const a = 1 - (u + w) / cuts, b = u / cuts, c = w / cuts; return [0, 1, 2, 3].map((j) => C[ia * 4 + j] * a + C[ib * 4 + j] * b + C[ic * 4 + j] * c); };
    const tri = (u0, v0, u1, v1, u2, v2) => {
      for (const [u, w] of [[u0, v0], [u1, v1], [u2, v2]]) { const p = pt(u, w); verts.push(move(p[0], p[1], p[2])); cols.push(tint(u, w)); topIdx.push(verts.length - 1); }
    };
    for (let w = 0; w < cuts; w++) for (let u = 0; u < cuts - w; u++) {
      tri(u, w, u + 1, w, u, w + 1);
      if (u + w < cuts - 1) tri(u + 1, w, u + 1, w + 1, u, w + 1);
    }
  }
  // 위치로 용접하고 한 번만 쓰인 간선(경계)을 찾는다
  const welded = [], lookup = new Map(), edges = new Map();
  const weld = (i) => {
    const p = verts[i]; const key = p.map((x) => Math.round(x * 100000)).join(',');
    let id = lookup.get(key); if (id === undefined) { id = welded.length; welded.push(p); lookup.set(key, id); }
    return id;
  };
  const edge = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; const e = edges.get(k); if (e) e.n++; else edges.set(k, { a, b, n: 1 }); };
  for (let i = 0; i < topIdx.length; i += 3) { const a = weld(topIdx[i]), b = weld(topIdx[i + 1]), c = weld(topIdx[i + 2]); edge(a, b); edge(b, c); edge(c, a); }
  const outP = [], outN = [], outC = [];
  const face = (a, b, c, ca, cb, cc) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), Cc = new THREE.Vector3(...c);
    const n = B.clone().sub(A).cross(Cc.clone().sub(A)).normalize();
    for (const [p, col] of [[a, ca], [b, cb], [c, cc]]) { outP.push(...p); outN.push(n.x, n.y, n.z); outC.push(...col); }
  };
  for (let i = 0; i < topIdx.length; i += 3) face(welded[weld(topIdx[i])], welded[weld(topIdx[i + 1])], welded[weld(topIdx[i + 2])], cols[topIdx[i]], cols[topIdx[i + 1]], cols[topIdx[i + 2]]);
  const topCount = outP.length / 3;
  geo.computeBoundingBox();
  const bottom = geo.boundingBox.min.y, center = [(geo.boundingBox.min.x + geo.boundingBox.max.x) / 2, bottom, (geo.boundingBox.min.z + geo.boundingBox.max.z) / 2];
  const W = [1, 1, 1, 1];
  for (const e of edges.values()) {
    if (e.n !== 1) continue;
    const a = welded[e.a], b = welded[e.b], da = [a[0], bottom, a[2]], db = [b[0], bottom, b[2]];
    face(b, a, da, W, W, W); face(b, da, db, W, W, W); face(center, db, da, W, W, W);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(outP, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(outN, 3));
  g.setAttribute('aColor', new THREE.Float32BufferAttribute(outC, 4));
  g.addGroup(0, topCount, 0); g.addGroup(topCount, outP.length / 3 - topCount, 1);
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

const cellOf = (o) => { const p = new THREE.Vector3(); o.getWorldPosition(p); return [Math.floor(-p.x), Math.floor(p.z)]; };

// ShowcaseShorelinePreview.Select(mode): 물과 맞닿은 타일을 다시 만든다(0 Square, 1 Bevel, 2 Rounded)
// tiles: 타일 메시 목록, isWater(x,z): 스테이지 로컬 칸이 물인가
export function createShoreline(tiles, isWater) {
  const entries = [];
  for (const tile of tiles) {
    if (!tile.name.startsWith('Tile_') || !tile.visible || tile.name.endsWith('_Water')) continue;
    const [x, z] = cellOf(tile);
    let coast = false;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (isWater(x + dx, z + dz)) coast = true;
    if (!coast) continue;
    const decorations = tile.children.filter((c) => c.name.startsWith('TileDecoration_')).map((c) => ({ o: c, p: c.position.clone() }));
    entries.push({ tile, original: tile.geometry, meshes: [], decorations });
  }
  const select = (mode) => {
    for (const e of entries) {
      for (const d of e.decorations) {
        const w = d.p.clone().applyMatrix4(e.tile.matrixWorld);
        const off = coastOffset(-w.x, w.z, isWater, mode);
        w.y += off;
        d.o.position.copy(e.tile.worldToLocal(w));
      }
      if (mode === 0) { e.tile.geometry = e.original; continue; }
      if (!e.meshes[mode]) e.meshes[mode] = shorelineBuild(e.original, e.tile.matrixWorld, mode, isWater, 8);
      e.tile.geometry = e.meshes[mode];
    }
  };
  return { entries, select };
}
