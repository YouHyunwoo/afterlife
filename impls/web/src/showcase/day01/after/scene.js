// 변환된 After_PixelForest 장면(JSON)을 three 계층으로 조립한다(Day01 쇼케이스 전용 연결부).
// 재질은 style/ 모듈([M1] 표면, [E3] 물)로 만든다.
import * as THREE from 'three';
import sceneUrl from '../data/day01-after.json?url';
import blendUrl from '../data/tex/AfterBiomeBlend.png?url';
import { surfaceMaterial, makeTargetUniforms } from '../style/material/surface.js';
import { waterMaterial } from '../style/env/water.js';
import { terrainHeight } from '../style/world/day01-map.js';
import { LAYER_OPAQUE, LAYER_TRANSPARENT, LAYER_CASTER } from '../style/core/layers.js';

const b64f = (s) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); };
const b64u = (s) => { const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Uint32Array(u.buffer); };

export { LAYER_OPAQUE, LAYER_TRANSPARENT, LAYER_CASTER };

function buildGeometry(m) {
  if (m.builtin) {
    const g = m.builtin === 'plane' ? new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2) : new THREE.BoxGeometry(1, 1, 1);
    const n = g.attributes.position.count;
    g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(n * 4).fill(1), 4));
    return g;
  }
  const g = new THREE.BufferGeometry();
  const pos = b64f(m.pos);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const n = pos.length / 3;
  if (m.nrm) g.setAttribute('normal', new THREE.BufferAttribute(b64f(m.nrm), 3));
  let col = new Float32Array(n * 4).fill(1);
  if (m.col) {
    const c = b64f(m.col), d = m.colDim;
    for (let i = 0; i < n; i++) { col[i * 4] = c[i * d]; col[i * 4 + 1] = c[i * d + 1]; col[i * 4 + 2] = c[i * d + 2]; col[i * 4 + 3] = d > 3 ? c[i * d + 3] : 1; }
  }
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 4));
  if (m.uv) {
    const u = b64f(m.uv), d = m.uvDim, uv = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { uv[i * 2] = u[i * d]; uv[i * 2 + 1] = u[i * d + 1]; }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  if (m.uv1 && m.uv1Dim === 4) g.setAttribute('aShore', new THREE.BufferAttribute(b64f(m.uv1), 4));
  g.setIndex(new THREE.BufferAttribute(b64u(m.idx), 1));
  for (const gr of m.groups || []) g.addGroup(gr.start, gr.count, gr.materialIndex);
  if (!g.attributes.normal) g.computeVertexNormals();
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

export async function loadScene() {
  const [data, blendTex] = await Promise.all([fetch(sceneUrl).then((r) => r.json()), new THREE.TextureLoader().loadAsync(blendUrl)]);
  blendTex.colorSpace = THREE.SRGBColorSpace;
  blendTex.magFilter = THREE.LinearFilter; blendTex.minFilter = THREE.LinearFilter; blendTex.generateMipmaps = false;
  const geoCache = new Map();
  const geometry = (key) => { if (!geoCache.has(key)) geoCache.set(key, buildGeometry(data.meshes[key])); return geoCache.get(key); };
  return { data, blendTex, geometry };
}

// 노드 배열 → Object3D 계층. 반환: objs[i]
export function buildTree(nodes, ctx, parent, makeMaterials) {
  const objs = [];
  nodes.forEach((n, i) => {
    let o;
    if (n.mesh) {
      const geo = ctx.geometry(n.mesh);
      o = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
      o.userData.meshKey = n.mesh;
    } else o = new THREE.Group();
    o.name = n.name;
    o.position.fromArray(n.p); o.quaternion.fromArray(n.q); o.scale.fromArray(n.s);
    o.visible = n.active;
    o.userData.node = n; o.userData.index = i;
    (n.parent >= 0 ? objs[n.parent] : parent).add(o);
    objs.push(o);
  });
  for (const o of objs) if (o.isMesh) makeMaterials(o);
  return objs;
}

// 장면 조립. 대상(ShowcaseTarget)은 targetUniforms를 공유한다.
export function assembleStage(ctx, stageRoot) {
  const { data } = ctx;
  const tiles = [], targets = [], pickables = [], waterMeshes = [], houseMeshes = [], ruinsMeshes = [], allMeshes = [];
  const targetOf = new Map(); // node index → target
  // 대상 루트 찾기
  data.nodes.forEach((n, i) => {
    const s = (n.scripts || []).find((x) => x.script === 'ShowcaseTarget');
    if (s) targetOf.set(i, { index: i, name: n.name, wood: s.fields.Wood === '1', juicy: s.fields.Juicy === '1', uniforms: makeTargetUniforms(), meshes: [] });
  });
  const targetFor = (i) => { for (let k = i; k >= 0; k = data.nodes[k].parent) if (targetOf.has(k)) return targetOf.get(k); return null; };
  const under = (i, name) => { for (let k = i; k >= 0; k = data.nodes[k].parent) if (data.nodes[k].name === name) return true; return false; };
  const objs = buildTree(data.nodes, ctx, stageRoot, (o) => {
    const n = o.userData.node, i = o.userData.index;
    const target = targetFor(i);
    const isTile = n.name.startsWith('Tile_') || n.name === 'OceanBlocks_HalfHeight';
    const mats = (n.mats && n.mats.length ? n.mats : ['Devlog/Youtube/Day01/Materials/AfterModels.mat']).map((key) => {
      const mat = data.materials[key] || data.materials['Devlog/Youtube/Day01/Materials/AfterModels.mat'];
      if (mat.shader.endsWith('WaterSurface')) return waterMaterial(mat, 0);
      return surfaceMaterial(mat, {
        target: target ? target.uniforms : undefined,
        terrainMap: mat.tex._TerrainColorMap ? ctx.blendTex : null,
        houseWindows: n.name.startsWith('House_Mesh') ? 1 : 0,
        crystalGlow: under(i, 'Ruins_Pivot') ? 3.5 : 0,
      });
    });
    o.material = mats.length > 1 ? mats : mats[0];
    if (o.geometry.groups.length === 0 && mats.length > 1) o.geometry.addGroup(0, o.geometry.index.count, 0);
    const water = mats.some((m) => m.transparent);
    o.layers.set(water ? LAYER_TRANSPARENT : LAYER_OPAQUE);
    if (!water && n.shadows !== false) o.layers.enable(LAYER_CASTER);
    if (n.render === false) o.visible = false;
    if (water) waterMeshes.push(o);
    if (n.name.startsWith('House_Mesh')) houseMeshes.push(o);
    if (under(i, 'Ruins_Pivot')) ruinsMeshes.push(o);
    if (target) target.meshes.push(o);
    if (isTile) tiles.push(o);
    allMeshes.push(o);
    o.userData.target = target; o.userData.isTile = isTile;
    pickables.push(o);
  });
  for (const t of targetOf.values()) { t.root = objs[t.index]; targets.push(t); }
  stageRoot.updateMatrixWorld(true);
  // 물 부피 바닥(_BottomY 로컬 → 월드)
  for (const w of waterMeshes) for (const m of [].concat(w.material)) if (m.uniforms?.uBottomWorldY) m.uniforms.uBottomWorldY.value = new THREE.Vector3(0, m.uniforms.uBottomY.value, 0).applyMatrix4(w.matrixWorld).y;
  const byName = (name) => objs.find((o) => o.name === name);
  return { objs, tiles, targets, pickables, waterMeshes, houseMeshes, ruinsMeshes, allMeshes, byName };
}

const cellOf = (o) => { const p = new THREE.Vector3(); o.getWorldPosition(p); return [Math.floor(-p.x), Math.floor(p.z)]; };
export const tileCell = cellOf;

// ShowcaseTarget.GroundHeightQuery
export function groundHeightAt(stage, worldT) {
  const x = Math.floor(-worldT.x), z = Math.floor(worldT.z);
  for (const tile of stage.tiles) {
    const [tx, tz] = cellOf(tile);
    if (tx === x && tz === z) {
      const key = tile.userData.meshKey || '';
      const name = (tile.userData.node && stage.meshNames?.[key]) || '';
      if (name.endsWith('_Flat')) return 0;
      break;
    }
  }
  return terrainHeight(-worldT.x, worldT.z);
}
