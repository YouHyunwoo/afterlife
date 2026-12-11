// Day01 After 장면 변환기: Unity 프리팹(After_PixelForest) → three.js용 JSON.
// - 프리팹 중첩(PrefabInstance)·수정 사항·stripped 객체를 Unity 규칙(fileID = 인스턴스 XOR 원본)으로 풀어낸다.
// - .asset 메시(연속 지형·바다 블록)는 정점 버퍼를 직접 해독한다.
// - FBX 모델은 three의 FBXLoader로 읽어 같은 JSON에 넣는다.
// - 좌표: Unity(왼손) → three(오른손)는 X축 거울. 위치 (-x,y,z), 회전 (x,-y,-z,w), 삼각형 감김 반전.
//   FBX는 Unity가 임포트하며 X를 뒤집으므로, FBX 원본 좌표가 곧 three 좌표다.
// 실행: node scripts/day01-export.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { parseUnityYaml, num } from './unity-yaml.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.resolve(HERE, '../../unity/Afterlife/Assets');
const OUT = path.resolve(HERE, '../src/showcase/day01/data');
// 6단계 화면은 장면(Devlog_Day01.unity)이 Day01Showcase 프리팹 위에 얹은 수정(추가 나무·제단 V2·접촉 장식·타일 메시 교체)까지 포함한다.
const SCENE = 'Devlog/Youtube/Day01/Scenes/Devlog_Day01.unity';
const STAGE = SCENE + '#DevlogDay01/After_PixelForest';

// ── GUID → 경로 ──
const guidPath = new Map();
(function scan(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) scan(p);
    else if (e.name.endsWith('.meta')) {
      const m = fs.readFileSync(p, 'utf8').match(/^guid: ([0-9a-f]{32})/m);
      if (m) guidPath.set(m[1], p.slice(0, -5));
    }
  }
})(ASSETS);
const rel = (p) => path.relative(ASSETS, p).replace(/\\/g, '/');

const MASK = 0x7fffffffffffffffn;
const xorId = (a, b) => (b === '0' || !b) ? '0' : ((BigInt(a) ^ BigInt(b)) & MASK).toString();
let synth = 1n;
const synthId = () => (0x4000000000000000n + synth++).toString();

const docCache = new Map();
function docsOf(file) {
  if (!docCache.has(file)) docCache.set(file, parseUnityYaml(fs.readFileSync(file, 'utf8')));
  return docCache.get(file);
}

const v3 = (o, d = 0) => [num(o?.x, d), num(o?.y, d), num(o?.z, d)];
const q4 = (o) => [num(o?.x), num(o?.y), num(o?.z), num(o?.w, 1)];
const ref = (o) => (o && o.fileID !== undefined ? { fileID: String(o.fileID), guid: o.guid || null } : null);

// ── FBX (Node에서 파싱) ──
const fbxCache = new Map();
function fbxOf(file) {
  if (fbxCache.has(file)) return fbxCache.get(file);
  const buf = fs.readFileSync(file);
  const root = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const info = { root, meshes, name: path.basename(file, '.fbx') };
  fbxCache.set(file, info);
  return info;
}
// FBX 공간 TRS → Unity 공간 TRS(거울 켤레). 최종 출력에서 다시 거울을 적용하면 원래 FBX 값으로 돌아온다.
const toUnityP = (p) => [-p[0], p[1], p[2]];
const toUnityQ = (q) => [q[0], -q[1], -q[2], q[3]];

// ── 인스턴스화: 파일(프리팹 또는 FBX)을 레코드 맵으로 펼친다(그 파일의 fileID 공간) ──
function instantiate(file) {
  if (file.toLowerCase().endsWith('.fbx')) return instantiateFbx(file, null, []);
  const recs = new Map();
  const docs = docsOf(file);
  for (const d of docs) {
    if (d.stripped || d.cls === 1001) continue;
    const x = d.data;
    switch (d.cls) {
      case 1: recs.set(d.id, { k: 'go', id: d.id, name: x.m_Name || '', active: x.m_IsActive !== '0' }); break;
      case 4: recs.set(d.id, { k: 'tr', id: d.id, go: ref(x.m_GameObject)?.fileID, father: ref(x.m_Father)?.fileID || '0', p: v3(x.m_LocalPosition), q: q4(x.m_LocalRotation), s: v3(x.m_LocalScale, 1) }); break;
      case 33: recs.set(d.id, { k: 'mf', id: d.id, go: ref(x.m_GameObject)?.fileID, mesh: ref(x.m_Mesh) }); break;
      case 23: recs.set(d.id, { k: 'mr', id: d.id, go: ref(x.m_GameObject)?.fileID, enabled: x.m_Enabled !== '0', shadows: x.m_CastShadows !== '0', mats: (x.m_Materials || []).map(ref) }); break;
      case 114: recs.set(d.id, { k: 'mb', id: d.id, go: ref(x.m_GameObject)?.fileID, enabled: x.m_Enabled !== '0', script: ref(x.m_Script)?.guid, fields: scalarFields(x) }); break;
      default: break;
    }
  }
  for (const d of docs) if (d.cls === 1001) applyInstance(file, d, recs);
  // stripped 객체(인스턴스 안 객체의 대리) id → 실제 id(인스턴스 XOR 원본). 장면에서 덧붙인 객체의 부모 참조를 잇는다.
  const strippedMap = new Map();
  for (const d of docs) {
    if (!d.stripped) continue;
    const inst = ref(d.data.m_PrefabInstance)?.fileID, src = ref(d.data.m_CorrespondingSourceObject)?.fileID;
    if (inst && src) strippedMap.set(d.id, xorId(inst, src));
  }
  if (strippedMap.size) for (const r of recs.values()) {
    if (r.k === 'tr' && strippedMap.has(r.father)) r.father = strippedMap.get(r.father);
    if (r.go && strippedMap.has(r.go)) r.go = strippedMap.get(r.go);
  }
  return recs;
}

function scalarFields(x) {
  const out = {};
  for (const [k, v] of Object.entries(x)) {
    if (k.startsWith('m_')) continue;
    if (typeof v === 'string') out[k] = v;
    else if (v && typeof v === 'object' && !Array.isArray(v) && 'fileID' in v) out[k] = { fileID: String(v.fileID), guid: v.guid || null };
    else if (v && typeof v === 'object' && !Array.isArray(v) && 'x' in v) out[k] = v;
  }
  return out;
}

function applyInstance(file, d, recs) {
  const inst = d.id;
  const mod = d.data.m_Modification || {};
  const srcGuid = ref(d.data.m_SourcePrefab)?.guid;
  const src = guidPath.get(srcGuid);
  if (!src) { console.warn('missing prefab source', srcGuid, 'in', rel(file)); return; }
  const mods = mod.m_Modifications || [];
  const parent = ref(mod.m_TransformParent)?.fileID || '0';
  let sub;
  if (src.toLowerCase().endsWith('.fbx')) {
    // FBX 내부 fileID는 meta에 표가 없으므로 수정 대상의 속성·stripped 문서로 역할을 추정한다.
    const stripped = docsOf(file).filter((x) => x.stripped && ref(x.data.m_PrefabInstance)?.fileID === inst);
    sub = instantiateFbx(src, inst, mods, stripped, docsOf(file));
  } else {
    const inner = instantiate(src);
    sub = new Map();
    for (const r of inner.values()) {
      const c = { ...r, id: xorId(inst, r.id) };
      if (c.go) c.go = xorId(inst, c.go);
      if (c.k === 'tr') c.father = c.father === '0' ? '0' : xorId(inst, c.father);
      sub.set(c.id, c);
    }
    for (const m of mods) {
      const tid = xorId(inst, String(m.target?.fileID));
      const r = sub.get(tid);
      if (r) setProp(r, m.propertyPath, m.value, ref(m.objectReference));
    }
  }
  for (const r of (mod.m_RemovedComponents || [])) sub.delete(xorId(inst, ref(r)?.fileID));
  for (const r of (mod.m_RemovedGameObjects || [])) {
    const gid = xorId(inst, ref(r)?.fileID);
    for (const [k, v] of sub) if (k === gid || v.go === gid) sub.delete(k);
  }
  // 원본의 최상위 Transform을 m_TransformParent 아래에 붙인다
  for (const r of sub.values()) if (r.k === 'tr' && r.father === '0' && !r._root) { r.father = parent; r._root = true; }
  for (const [k, v] of sub) recs.set(k, v);
}

function setProp(r, p, value, oref) {
  const m = p.match(/^m_Local(Position|Rotation|Scale)\.([xyzw])$/);
  if (m && r.k === 'tr') {
    const arr = m[1] === 'Position' ? r.p : m[1] === 'Rotation' ? r.q : r.s;
    arr['xyzw'.indexOf(m[2])] = num(value);
    return;
  }
  if (p === 'm_Name' && r.k === 'go') r.name = value;
  else if (p === 'm_IsActive' && r.k === 'go') r.active = value !== '0';
  else if (p === 'm_Enabled' && (r.k === 'mr' || r.k === 'mb')) r.enabled = value !== '0';
  else if (p === 'm_CastShadows' && r.k === 'mr') r.shadows = value !== '0';
  else if (p === 'm_Mesh' && r.k === 'mf') r.mesh = oref;
  else if (r.k === 'mr') {
    const mm = p.match(/^m_Materials\.Array\.data\[(\d+)\]$/);
    if (mm) r.mats[Number(mm[1])] = oref;
    else if (p === 'm_Materials.Array.size') r.mats.length = num(value);
  } else if (r.k === 'mb' && !p.includes('.')) r.fields[p] = oref && oref.fileID !== '0' ? oref : value;
}

// FBX 인스턴스: 루트(GameObject+Transform)와 메시 노드들을 만든다.
function instantiateFbx(file, inst, mods, stripped = [], outerDocs = []) {
  const fbx = fbxOf(file);
  const recs = new Map();
  const roleOf = new Map(); // targetId → 'tr'|'go'|'mr'|'mf'
  for (const s of stripped) {
    const t = ref(s.data.m_CorrespondingSourceObject)?.fileID;
    roleOf.set(t, s.cls === 4 ? 'tr' : s.cls === 1 ? 'go' : s.cls === 23 ? 'mr' : s.cls === 33 ? 'mf' : 'other');
  }
  for (const m of mods) {
    const t = String(m.target?.fileID); const p = m.propertyPath;
    if (roleOf.has(t)) continue;
    if (p.startsWith('m_Local')) roleOf.set(t, 'tr');
    else if (p.startsWith('m_Materials') || p === 'm_CastShadows' || p === 'm_ReceiveShadows') roleOf.set(t, 'mr');
    else if (p === 'm_Name' || p === 'm_IsActive') roleOf.set(t, 'go');
    else if (p === 'm_Mesh') roleOf.set(t, 'mf');
    else if (p === 'm_Enabled') roleOf.set(t, 'mr');
  }
  const id = (t) => (inst && t ? xorId(inst, t) : synthId());
  const trTargets = [...roleOf].filter(([, r]) => r === 'tr').map(([t]) => t);
  const goTargets = [...roleOf].filter(([, r]) => r === 'go').map(([t]) => t);
  // 이름을 바꾸거나 위치를 바꾸는 쪽이 루트. 나머지는 메시 노드에 붙인다.
  const rootTr = trTargets.find((t) => mods.some((m) => String(m.target?.fileID) === t && m.propertyPath.startsWith('m_LocalPosition'))) || trTargets[0];
  const rootGo = goTargets.find((t) => mods.some((m) => String(m.target?.fileID) === t && m.propertyPath === 'm_Name')) || null;
  // stripped GO 중 외부 파일이 컴포넌트를 붙인 GO: 루트 이름 GO와 다르면 메시 GO로 본다
  const meshGoT = goTargets.find((t) => t !== rootGo) || null;
  const meshTrT = trTargets.find((t) => t !== rootTr) || null;

  // Unity는 FBX 최상위 노드가 하나면 그 노드를 프리팹 루트로 쓴다. FBXLoader는 Group일 때만 접으므로 Mesh 하나인 경우도 접는다.
  const r = !fbx.root.name && fbx.root.children.length === 1 ? fbx.root.children[0] : fbx.root;
  const goRoot = { k: 'go', id: rootGo ? id(rootGo) : synthId(), name: fbx.name, active: true };
  const trRoot = { k: 'tr', id: rootTr ? id(rootTr) : synthId(), go: goRoot.id, father: '0', p: toUnityP(r.position.toArray()), q: toUnityQ(r.quaternion.toArray()), s: r.scale.toArray() };
  recs.set(goRoot.id, goRoot); recs.set(trRoot.id, trRoot);
  if (r.isMesh) {
    const mrT0 = [...roleOf].find(([, x]) => x === 'mr')?.[0];
    recs.set(synthId(), { k: 'mf', id: synthId(), go: goRoot.id, mesh: { fbx: rel(file), index: fbx.meshes.indexOf(r) } });
    const mr = { k: 'mr', id: mrT0 ? id(mrT0) : synthId(), go: goRoot.id, enabled: true, shadows: true, mats: [{ fbxDefault: true }] };
    recs.set(mr.id, mr);
  }
  // FBX 계층 전체(빈 노드 포함, 예: 도구의 ImpactPoint)를 내보낸다.
  const single = fbx.meshes.length === 1;
  const mrT = [...roleOf].find(([, x]) => x === 'mr')?.[0];
  (function walk(obj, fatherId) {
    for (const child of obj.children) {
      const isMesh = child.isMesh;
      const go = { k: 'go', id: isMesh && single && meshGoT ? id(meshGoT) : synthId(), name: child.name, active: true };
      const tr = { k: 'tr', id: isMesh && single && meshTrT ? id(meshTrT) : synthId(), go: go.id, father: fatherId,
        p: toUnityP(child.position.toArray()), q: toUnityQ(child.quaternion.toArray()), s: child.scale.toArray() };
      recs.set(go.id, go); recs.set(tr.id, tr);
      if (isMesh) {
        const mf = { k: 'mf', id: synthId(), go: go.id, mesh: { fbx: rel(file), index: fbx.meshes.indexOf(child) } };
        const mr = { k: 'mr', id: single && mrT ? id(mrT) : synthId(), go: go.id, enabled: true, shadows: true, mats: [{ fbxDefault: true }] };
        recs.set(mf.id, mf); recs.set(mr.id, mr);
      }
      walk(child, tr.id);
    }
  })(r, trRoot.id);
  // 수정 사항 적용
  for (const m of mods) {
    const t = String(m.target?.fileID);
    const rec = recs.get(id(t));
    if (rec) setProp(rec, m.propertyPath, m.value, ref(m.objectReference));
  }
  void outerDocs;
  return recs;
}

// ── 실행: 장면 펼치기 ──
function flatten(file) {
  const recs = instantiate(file);
  const byGo = new Map();
  for (const r of recs.values()) {
    if (r.k === 'go') continue;
    if (!byGo.has(r.go)) byGo.set(r.go, []);
    byGo.get(r.go).push(r);
  }
  const trs = [...recs.values()].filter((r) => r.k === 'tr');
  const children = new Map();
  for (const t of trs) { if (!children.has(t.father)) children.set(t.father, []); children.get(t.father).push(t); }
  const byName = (name) => trs.find((t) => recs.get(t.go)?.name === name);
  return { recs, byGo, trs, children, byName };
}
// 메시·재질 수집
const meshes = {}; const materials = {}; const fbxFiles = new Set();
const meshKey = (m) => (m.fbx ? `fbx:${m.fbx}#${m.index}` : `${m.guid}:${m.fileID}`);
function materialKey(m) {
  if (!m) return null;
  if (m.fbxDefault) return 'fbxDefault';
  const p = guidPath.get(m.guid);
  if (!p) return null;
  const k = rel(p);
  if (!materials[k]) materials[k] = readMaterial(p);
  return k;
}
function readMaterial(p) {
  const d = docsOf(p).find((x) => x.cls === 21)?.data || {};
  const sp = d.m_SavedProperties || {};
  const floats = {}; const colors = {}; const tex = {};
  for (const e of sp.m_Floats || []) for (const [k, v] of Object.entries(e)) floats[k] = num(v);
  for (const e of sp.m_Colors || []) for (const [k, v] of Object.entries(e)) colors[k] = [num(v.r), num(v.g), num(v.b), num(v.a, 1)];
  for (const e of sp.m_TexEnvs || []) for (const [k, v] of Object.entries(e)) { const g = v?.m_Texture?.guid; if (g && guidPath.get(g)) tex[k] = rel(guidPath.get(g)); }
  const shaderPath = guidPath.get(ref(d.m_Shader)?.guid);
  let shader = shaderPath ? rel(shaderPath) : `builtin:${ref(d.m_Shader)?.fileID}`;
  if (shaderPath && shaderPath.endsWith('.shader')) {
    const n = fs.readFileSync(shaderPath, 'utf8').match(/^Shader\s+"([^"]+)"/m);
    if (n) shader = n[1];
  }
  return { name: d.m_Name, shader, floats, colors, tex, keywords: d.m_ValidKeywords || d.m_ShaderKeywords || [] };
}

// 한 루트 아래 계층을 노드 배열로 만든다. 루트 자체의 변환은 원점으로 둔다.
function emitTree(scene, rootTr) {
  const { recs, byGo, children } = scene;
  const nodes = [];
  const goIndex = new Map();
  (function emit(tr, parentIndex) {
    const go = recs.get(tr.go) || { name: '?', active: true };
    const comps = byGo.get(tr.go) || [];
    const mf = comps.find((c) => c.k === 'mf');
    const mr = comps.find((c) => c.k === 'mr');
    const mbs = comps.filter((c) => c.k === 'mb');
    const isRoot = tr === rootTr;
    const node = {
      name: go.name, parent: parentIndex, active: go.active,
      p: isRoot ? [0, 0, 0] : [-tr.p[0], tr.p[1], tr.p[2]],
      q: isRoot ? [0, 0, 0, 1] : [tr.q[0], -tr.q[1], -tr.q[2], tr.q[3]],
      s: tr.s,
    };
    if (mf && mf.mesh && (mf.mesh.fbx || (mf.mesh.guid && mf.mesh.fileID !== '0'))) {
      const key = meshKey(mf.mesh);
      if (!meshes[key]) meshes[key] = mf.mesh.fbx ? { fbx: mf.mesh.fbx, index: mf.mesh.index } : { guid: mf.mesh.guid, fileID: mf.mesh.fileID };
      node.mesh = key;
      if (mf.mesh.fbx) fbxFiles.add(mf.mesh.fbx);
      if (mr) { node.mats = mr.mats.map(materialKey); node.render = mr.enabled; node.shadows = mr.shadows; }
    }
    if (mbs.length) node.scripts = mbs.map((b) => ({ script: guidPath.get(b.script) ? path.basename(guidPath.get(b.script), '.cs') : b.script, enabled: b.enabled, fields: { ...b.fields } }));
    const index = nodes.length;
    goIndex.set(tr.go, index);
    nodes.push(node);
    for (const c of (children.get(tr.id) || [])) emit(c, index);
  })(rootTr, -1);
  // 스크립트 필드의 GameObject/컴포넌트 참조를 노드 번호로 바꾼다
  const compGo = new Map(); for (const r of recs.values()) if (r.k !== 'go') compGo.set(r.id, r.go);
  for (const n of nodes) for (const s of n.scripts || []) for (const [k, v] of Object.entries(s.fields)) {
    if (v && typeof v === 'object' && 'fileID' in v && !v.guid) {
      const go = recs.get(v.fileID)?.k === 'go' ? v.fileID : compGo.get(v.fileID);
      s.fields[k] = go && goIndex.has(go) ? { node: goIndex.get(go) } : null;
    }
  }
  return nodes;
}
const showcase = flatten(path.join(ASSETS, SCENE));
const stageNodes = emitTree(showcase, showcase.byName('After_PixelForest'));
const axeNodes = emitTree(showcase, showcase.byName('AxeTool_Pivot'));
const pickNodes = emitTree(showcase, showcase.byName('PickTool_Pivot'));
// 해·카메라 설정(원본 프리팹 값 그대로)
const showDocs = docsOf(path.join(ASSETS, 'Devlog/Youtube/Day01/Prefabs/Composition/Day01Showcase.prefab'));
const sunTr = showcase.byName('WarmSun') || showcase.byName('WarmSun Light');
const light = showDocs.find((d) => d.cls === 108)?.data || {};
const cam = showDocs.find((d) => d.cls === 20)?.data || {};
const env = {
  sun: { q: [sunTr.q[0], -sunTr.q[1], -sunTr.q[2], sunTr.q[3]], color: [num(light.m_Color?.r), num(light.m_Color?.g), num(light.m_Color?.b)], intensity: num(light.m_Intensity),
    shadowStrength: num(light.m_Shadows?.m_Strength), bias: num(light.m_Shadows?.m_Bias), normalBias: num(light.m_Shadows?.m_NormalBias), softShadows: light.m_Shadows?.m_Type === '2' },
  camera: { orthographicSize: num(cam['orthographic size']), near: num(cam['near clip plane']), far: num(cam['far clip plane']),
    background: [num(cam.m_BackGroundColor?.r), num(cam.m_BackGroundColor?.g), num(cam.m_BackGroundColor?.b)], offset: [-10, 13, -16], focusY: .5 },
};
// 칩(타격 파편) 재질
materialKey({ guid: 'e780d8b04c111984483f977b705c3ce2' });
// ── 메시 데이터 ──
const FORMAT_SIZE = { 0: 4, 1: 2, 2: 1, 3: 1, 4: 2, 5: 2, 6: 1, 7: 1, 8: 2, 9: 2, 10: 4, 11: 4 };
function readFormat(buf, off, fmt) {
  switch (fmt) {
    case 0: return buf.readFloatLE(off);
    case 1: return halfToFloat(buf.readUInt16LE(off));
    case 2: return buf.readUInt8(off) / 255;
    default: return buf.readFloatLE(off);
  }
}
function halfToFloat(h) {
  const s = (h & 0x8000) >> 15, e = (h & 0x7c00) >> 10, f = h & 0x03ff;
  if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
  if (e === 31) return f ? NaN : (s ? -1 : 1) * Infinity;
  return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
}
function decodeAssetMesh(guid, fileID) {
  const p = guidPath.get(guid);
  const d = docsOf(p).find((x) => x.cls === 43 && (x.id === fileID || docsOf(p).length === 1)) || docsOf(p).find((x) => x.cls === 43);
  const m = d.data;
  const vd = m.m_VertexData;
  const count = num(vd.m_VertexCount);
  const ch = vd.m_Channels.map((c) => ({ stream: num(c.stream), offset: num(c.offset), format: num(c.format), dim: num(c.dimension) }));
  let stride = 0;
  for (const c of ch) if (c.stream === 0 && c.dim) stride = Math.max(stride, c.offset + c.dim * FORMAT_SIZE[c.format]);
  // 정렬: Unity는 스트림 크기를 4바이트 단위로 맞춘다
  stride = Math.ceil(stride / 4) * 4;
  const data = Buffer.from(vd._typelessdata, 'hex');
  const read = (c) => {
    const out = new Float32Array(count * c.dim);
    for (let v = 0; v < count; v++) for (let k = 0; k < c.dim; k++) out[v * c.dim + k] = readFormat(data, v * stride + c.offset + k * FORMAT_SIZE[c.format], c.format);
    return out;
  };
  const pos = read(ch[0]); const nrm = ch[1].dim ? read(ch[1]) : null;
  const col = ch[3].dim ? read(ch[3]) : null; const uv0 = ch[4].dim ? read(ch[4]) : null; const uv1 = ch[5].dim ? read(ch[5]) : null;
  for (let v = 0; v < count; v++) { pos[v * 3] *= -1; if (nrm) nrm[v * 3] *= -1; }
  const ib = Buffer.from(m.m_IndexBuffer, 'hex');
  const wide = num(m.m_IndexFormat) === 1;
  const idxCount = ib.length / (wide ? 4 : 2);
  const idx = new Uint32Array(idxCount);
  for (let k = 0; k < idxCount; k++) idx[k] = wide ? ib.readUInt32LE(k * 4) : ib.readUInt16LE(k * 2);
  const groups = [];
  for (const [gi, sm] of (m.m_SubMeshes || []).entries()) {
    const start = num(sm.firstByte) / (wide ? 4 : 2), n = num(sm.indexCount), base = num(sm.baseVertex);
    for (let k = start; k < start + n; k += 3) { // 감김 반전 + baseVertex
      const a = idx[k] + base, b = idx[k + 1] + base, c = idx[k + 2] + base;
      idx[k] = a; idx[k + 1] = c; idx[k + 2] = b;
    }
    groups.push({ start, count: n, materialIndex: gi });
  }
  // 정점색은 Unity Color(감마 공간 값). 출력은 sRGB 그대로 두고 브라우저에서 선형화한다.
  return { name: m.m_Name, pos: b64(pos), nrm: nrm && b64(nrm), col: col && b64(col), colDim: ch[3].dim, uv: uv0 && b64(uv0), uvDim: ch[4].dim, uv1: uv1 && b64(uv1), uv1Dim: ch[5].dim, idx: b64(idx), groups, srgbColors: true };
}
function fbxMesh(file, index) {
  const info = fbxOf(path.join(ASSETS, file));
  const g = info.meshes[index].geometry;
  const a = g.attributes;
  const idx = g.index ? new Uint32Array(g.index.array) : Uint32Array.from({ length: a.position.count }, (_, i) => i);
  // FBXLoader는 정점색을 선형으로 바꾼다. Unity mesh.colors와 같은 원값(sRGB)으로 되돌린다.
  let col = null;
  if (a.color) {
    col = new Float32Array(a.color.array);
    const toS = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
    for (let k = 0; k < col.length; k++) if ((k % a.color.itemSize) < 3) col[k] = toS(col[k]);
  }
  return { name: info.meshes[index].name, pos: b64(new Float32Array(a.position.array)), nrm: a.normal && b64(new Float32Array(a.normal.array)), col: col && b64(col), colDim: a.color?.itemSize, uv: a.uv && b64(new Float32Array(a.uv.array)), uvDim: 2, idx: b64(idx), groups: [], srgbColors: true };
}
const b64 = (ta) => Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength).toString('base64');
// Unity 내장 메시(guid 0000…e000…): 큐브·구·원기둥·평면·쿼드
const BUILTIN = { '10202': 'cube', '10206': 'cylinder', '10207': 'sphere', '10208': 'capsule', '10209': 'plane', '10210': 'quad' };
for (const [k, m] of Object.entries(meshes)) {
  if (m.fbx) meshes[k] = fbxMesh(m.fbx, m.index);
  else if (!guidPath.get(m.guid)) { meshes[k] = { builtin: BUILTIN[m.fileID] || 'cube' }; if (!BUILTIN[m.fileID]) console.warn('unknown builtin mesh', m.guid, m.fileID); }
  else meshes[k] = decodeAssetMesh(m.guid, m.fileID);
}

// ── 텍스처: Unity Texture2D(.asset, RGBA32) → PNG, PNG는 복사 ──
fs.mkdirSync(path.join(OUT, 'tex'), { recursive: true });
const textures = {};
function pngEncode(w, h, rgba, flipY) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    const sy = flipY ? h - 1 - y : y;
    rows.push(Buffer.from([0]), rgba.subarray(sy * w * 4, (sy + 1) * w * 4));
  }
  const raw = Buffer.concat(rows);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return crc ^ 0xffffffff;
}
function exportTexture(relPath) {
  if (textures[relPath]) return textures[relPath];
  const src = path.join(ASSETS, relPath);
  const name = path.basename(relPath).replace(/\.(asset|png)$/i, '') + '.png';
  if (relPath.toLowerCase().endsWith('.png')) fs.copyFileSync(src, path.join(OUT, 'tex', name));
  else {
    const d = docsOf(src).find((x) => x.cls === 28).data;
    const w = num(d.m_Width), h = num(d.m_Height);
    if (num(d.m_TextureFormat) !== 4) throw new Error('RGBA32만 지원: ' + relPath);
    // Unity 텍스처 데이터는 아래 줄부터. PNG는 위 줄부터이므로 뒤집는다.
    fs.writeFileSync(path.join(OUT, 'tex', name), pngEncode(w, h, Buffer.from(d['_typelessdata'] || d['image data'], 'hex'), true));
  }
  textures[relPath] = 'tex/' + name;
  return textures[relPath];
}
for (const m of Object.values(materials)) for (const [k, t] of Object.entries(m.tex)) m.tex[k] = exportTexture(t);
for (let i = 0; i < 4; i++) exportTexture(`Modules/Vegetation/Resources/GrassSprites/Grass${i}.png`);

fs.mkdirSync(OUT, { recursive: true });
const out = { source: STAGE, env, nodes: stageNodes, tools: { axe: axeNodes, pick: pickNodes }, chipMaterial: rel(guidPath.get('e780d8b04c111984483f977b705c3ce2')), meshes, materials, textures: Object.values(textures) };
fs.writeFileSync(path.join(OUT, 'day01-after.json'), JSON.stringify(out));
console.log('nodes', stageNodes.length, 'axe', axeNodes.length, 'pick', pickNodes.length, 'meshes', Object.keys(meshes).length, 'materials', Object.keys(materials).length, 'fbx', [...fbxFiles]);
console.log('materials', Object.entries(materials).map(([k, m]) => `${path.basename(k)}=${m.shader}`).join(' | '));
console.log('size', (fs.statSync(path.join(OUT, 'day01-after.json')).size / 1024).toFixed(0), 'KB');
