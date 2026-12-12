// Unity용 FBX(7.4 ASCII) 내보내기 — 뼈대 + 클립별 애니메이션 테이크.
// Unity에서 Rig를 Humanoid로 두면 다른 휴머노이드에도 리타깃되고, Generic이면 같은 계층 모델에 그대로 재생된다.
import * as THREE from 'three';
import { sample } from '../clip.js';

const KTIME = 46186158000; // FBX 1초
const TIME_MODES = { 120: 1, 100: 2, 60: 3, 50: 4, 48: 5, 30: 6, 25: 10, 24: 11, 96: 15, 72: 16 };

const num = v => {
  if (!isFinite(v)) return '0';
  const s = (Math.abs(v) < 1e-9 ? 0 : v).toFixed(6);
  return s.replace(/\.?0+$/, '') || '0';
};

/** 모델 루트 아래에서 뼈와 뼈의 조상 노드만 고른다(메시 제외) */
function collectNodes(root) {
  const keep = new Set();
  root.traverse(o => {
    if (!o.isBone) return;
    for (let p = o; p && p !== root; p = p.parent) keep.add(p);
  });
  const list = [];
  const walk = o => {
    for (const c of o.children) if (keep.has(c)) { list.push(c); walk(c); }
  };
  walk(root);
  return list;
}

function unwrap(prev, v) {
  if (prev === null) return v;
  while (v - prev > 180) v -= 360;
  while (v - prev < -180) v += 360;
  return v;
}

/**
 * rig: makeRig 결과, unit: 모델 단위 1이 몇 미터인지, clips: 내보낼 클립, fps: 내보내기 샘플링
 */
export function exportFBX({ rig, unit = 1, clips, fps = 30, name = 'Model' }) {
  const cm = unit * 100;
  const nodes = collectNodes(rig.root);
  let nextId = 1000000;
  const id = () => nextId++;
  const nodeId = new Map(nodes.map(n => [n, id()]));
  const attrId = new Map(nodes.map(n => [n, id()]));

  const objects = [];
  const conns = [];
  const euler = new THREE.Euler();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();

  // 휴식 자세(내보내는 시점의 자세가 아니라 원래 바인드 자세)
  const restOf = n => (n.isBone && rig.rest[n.name]) ? rig.rest[n.name] : { p: n.position, q: n.quaternion, s: n.scale };

  for (const n of nodes) {
    const r = restOf(n);
    euler.setFromQuaternion(r.q, 'ZYX');
    const type = n.isBone ? 'LimbNode' : 'Null';
    objects.push(`\tNodeAttribute: ${attrId.get(n)}, "NodeAttribute::${n.name}", "${type}" {
${n.isBone ? '\t\tTypeFlags: "Skeleton"' : '\t\tTypeFlags: "Null"'}
\t}`);
    objects.push(`\tModel: ${nodeId.get(n)}, "Model::${n.name}", "${type}" {
\t\tVersion: 232
\t\tProperties70:  {
\t\t\tP: "RotationActive", "bool", "", "",1
\t\t\tP: "InheritType", "enum", "", "",1
\t\t\tP: "ScalingMax", "Vector3D", "Vector", "",0,0,0
\t\t\tP: "DefaultAttributeIndex", "int", "Integer", "",0
\t\t\tP: "Lcl Translation", "Lcl Translation", "", "A",${num(r.p.x * cm)},${num(r.p.y * cm)},${num(r.p.z * cm)}
\t\t\tP: "Lcl Rotation", "Lcl Rotation", "", "A",${num(THREE.MathUtils.radToDeg(euler.x))},${num(THREE.MathUtils.radToDeg(euler.y))},${num(THREE.MathUtils.radToDeg(euler.z))}
\t\t\tP: "Lcl Scaling", "Lcl Scaling", "", "A",${num(r.s.x)},${num(r.s.y)},${num(r.s.z)}
\t\t}
\t\tShading: Y
\t\tCulling: "CullingOff"
\t}`);
    conns.push(`\tC: "OO",${attrId.get(n)},${nodeId.get(n)}`);
    const parentId = n.parent && nodeId.has(n.parent) ? nodeId.get(n.parent) : 0;
    conns.push(`\tC: "OO",${nodeId.get(n)},${parentId}`);
  }

  let stackCount = 0, layerCount = 0, cnodeCount = 0, curveCount = 0;
  let maxStop = 0;

  const curve = (values, times, parent, channel) => {
    const cid = id();
    curveCount++;
    objects.push(`\tAnimationCurve: ${cid}, "AnimCurve::", "" {
\t\tDefault: ${num(values[0])}
\t\tKeyVer: 4009
\t\tKeyTime: *${times.length} {
\t\t\ta: ${times.join(',')}
\t\t}
\t\tKeyValueFloat: *${values.length} {
\t\t\ta: ${values.map(num).join(',')}
\t\t}
\t\tKeyAttrFlags: *1 {
\t\t\ta: 4
\t\t}
\t\tKeyAttrDataFloat: *4 {
\t\t\ta: 0,0,218434821,0
\t\t}
\t\tKeyAttrRefCount: *1 {
\t\t\ta: ${times.length}
\t\t}
\t}`);
    conns.push(`\tC: "OP",${cid},${parent}, "d|${channel}"`);
  };

  const curveNode = (kind, xyz, model, layer) => {
    const cn = id();
    cnodeCount++;
    objects.push(`\tAnimationCurveNode: ${cn}, "AnimCurveNode::${kind}", "" {
\t\tProperties70:  {
\t\t\tP: "d|X", "Number", "", "A",${num(xyz[0])}
\t\t\tP: "d|Y", "Number", "", "A",${num(xyz[1])}
\t\t\tP: "d|Z", "Number", "", "A",${num(xyz[2])}
\t\t}
\t}`);
    conns.push(`\tC: "OO",${cn},${layer}`);
    conns.push(`\tC: "OP",${cn},${model}, "${kind === 'R' ? 'Lcl Rotation' : 'Lcl Translation'}"`);
    return cn;
  };

  for (const clip of clips) {
    const duration = clip.frames / clip.fps;
    const count = Math.max(2, Math.round(duration * fps) + 1);
    const times = Array.from({ length: count }, (_, i) => Math.round(Math.min(i / fps, duration) * KTIME));
    const stop = times[times.length - 1];
    maxStop = Math.max(maxStop, stop);

    const stack = id(), layer = id();
    stackCount++; layerCount++;
    objects.push(`\tAnimationStack: ${stack}, "AnimStack::${clip.name.replace(/"/g, "'")}", "" {
\t\tProperties70:  {
\t\t\tP: "LocalStop", "KTime", "Time", "",${stop}
\t\t\tP: "ReferenceStop", "KTime", "Time", "",${stop}
\t\t}
\t}`);
    objects.push(`\tAnimationLayer: ${layer}, "AnimLayer::BaseLayer", "" {
\t}`);
    conns.push(`\tC: "OO",${layer},${stack}`);

    for (const [boneName, track] of Object.entries(clip.tracks)) {
      const bone = rig.byName[boneName];
      if (!bone || !nodeId.has(bone)) continue;
      const model = nodeId.get(bone);
      if (track.rot?.length) {
        const xs = [], ys = [], zs = [];
        let px = null, py = null, pz = null;
        for (let i = 0; i < count; i++) {
          sample(track.rot, (i / fps) * clip.fps, 'rot', q);
          euler.setFromQuaternion(q, 'ZYX');
          px = unwrap(px, THREE.MathUtils.radToDeg(euler.x));
          py = unwrap(py, THREE.MathUtils.radToDeg(euler.y));
          pz = unwrap(pz, THREE.MathUtils.radToDeg(euler.z));
          xs.push(px); ys.push(py); zs.push(pz);
        }
        const cn = curveNode('R', [xs[0], ys[0], zs[0]], model, layer);
        curve(xs, times, cn, 'X'); curve(ys, times, cn, 'Y'); curve(zs, times, cn, 'Z');
      }
      if (track.pos?.length) {
        const xs = [], ys = [], zs = [];
        for (let i = 0; i < count; i++) {
          sample(track.pos, (i / fps) * clip.fps, 'pos', v);
          xs.push(v.x * cm); ys.push(v.y * cm); zs.push(v.z * cm);
        }
        const cn = curveNode('T', [xs[0], ys[0], zs[0]], model, layer);
        curve(xs, times, cn, 'X'); curve(ys, times, cn, 'Y'); curve(zs, times, cn, 'Z');
      }
    }
  }

  const modelCount = nodes.length;
  const total = 1 + modelCount * 2 + stackCount + layerCount + cnodeCount + curveCount;
  const timeMode = TIME_MODES[fps] ?? 14;
  const firstStack = clips[0]?.name || 'Take';

  return `; FBX 7.4.0 project file
; Afterlife Anim Studio — ${name}
; ----------------------------------------------------

FBXHeaderExtension:  {
\tFBXHeaderVersion: 1003
\tFBXVersion: 7400
\tCreator: "Afterlife Anim Studio"
}
GlobalSettings:  {
\tVersion: 1000
\tProperties70:  {
\t\tP: "UpAxis", "int", "Integer", "",1
\t\tP: "UpAxisSign", "int", "Integer", "",1
\t\tP: "FrontAxis", "int", "Integer", "",2
\t\tP: "FrontAxisSign", "int", "Integer", "",1
\t\tP: "CoordAxis", "int", "Integer", "",0
\t\tP: "CoordAxisSign", "int", "Integer", "",1
\t\tP: "OriginalUpAxis", "int", "Integer", "",1
\t\tP: "OriginalUpAxisSign", "int", "Integer", "",1
\t\tP: "UnitScaleFactor", "double", "Number", "",1
\t\tP: "OriginalUnitScaleFactor", "double", "Number", "",1
\t\tP: "TimeMode", "enum", "", "",${timeMode}
\t\tP: "TimeSpanStart", "KTime", "Time", "",0
\t\tP: "TimeSpanStop", "KTime", "Time", "",${maxStop}
\t\tP: "CustomFrameRate", "double", "Number", "",${fps}
\t}
}

Documents:  {
\tCount: 1
\tDocument: 999999, "", "Scene" {
\t\tProperties70:  {
\t\t\tP: "SourceObject", "object", "", ""
\t\t\tP: "ActiveAnimStackName", "KString", "", "", "${firstStack.replace(/"/g, "'")}"
\t\t}
\t\tRootNode: 0
\t}
}

References:  {
}

Definitions:  {
\tVersion: 100
\tCount: ${total}
\tObjectType: "GlobalSettings" {
\t\tCount: 1
\t}
\tObjectType: "Model" {
\t\tCount: ${modelCount}
\t}
\tObjectType: "NodeAttribute" {
\t\tCount: ${modelCount}
\t}
\tObjectType: "AnimationStack" {
\t\tCount: ${stackCount}
\t}
\tObjectType: "AnimationLayer" {
\t\tCount: ${layerCount}
\t}
\tObjectType: "AnimationCurveNode" {
\t\tCount: ${cnodeCount}
\t}
\tObjectType: "AnimationCurve" {
\t\tCount: ${curveCount}
\t}
}

Objects:  {
${objects.join('\n')}
}

Connections:  {
${conns.join('\n')}
}
`;
}
