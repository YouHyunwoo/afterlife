// 리타깃 — 어떤 원본(BVH·FBX·GLB 애니메이션, 영상 포즈 추정)이든
// '공통 관절 위치'로 바꾼 뒤, 대상 모델의 뼈를 방향 맞추기로 회전시켜 클립을 굽는다.
// 휴식 자세가 T포즈/A포즈로 달라도 뼈 방향을 맞추므로 동작한다.
import * as THREE from 'three';
import { mapHumanoid, chestTop } from './humanoid.js';
import { newClip, setKey, resetPose } from './clip.js';

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const _m = new THREE.Matrix4();

export function basisQuat(across, up, out = Q()) {
  const x = across.clone().normalize();
  const z = V().crossVectors(x, up).normalize();
  const y = V().crossVectors(z, x).normalize();
  _m.makeBasis(x, y, z);
  return out.setFromRotationMatrix(_m);
}

const wpos = (o, out = V()) => o.getWorldPosition(out);
const wquat = (o, out = Q()) => o.getWorldQuaternion(out);

function setWorldQuat(bone, q) {
  const pq = bone.parent ? wquat(bone.parent) : Q();
  bone.quaternion.copy(pq.invert().multiply(q));
  bone.updateMatrixWorld(true);
}

function aim(bone, aimPoint, dir) {
  if (!dir || dir.lengthSq() < 1e-10) return;
  const from = wpos(bone);
  const cur = aimPoint().sub(from);
  if (cur.lengthSq() < 1e-12) return;
  const delta = Q().setFromUnitVectors(cur.normalize(), dir.clone().normalize());
  setWorldQuat(bone, delta.multiply(wquat(bone)));
}

function childTip(bone) {
  const kids = bone.children.filter(c => c.isBone);
  if (!kids.length) return null;
  return () => {
    const p = V();
    for (const k of kids) p.add(wpos(k));
    return p.multiplyScalar(1 / kids.length);
  };
}

const SIDES = [['Left', 'l'], ['Right', 'r']];

/** 공통 관절 키 ← 휴머노이드 역할 */
const ROLE_KEYS = {
  Hips: 'hips', Neck: 'neck', Head: 'head',
  LeftUpperLeg: 'lUpLeg', LeftLowerLeg: 'lLeg', LeftFoot: 'lFoot', LeftToes: 'lToe',
  RightUpperLeg: 'rUpLeg', RightLowerLeg: 'rLeg', RightFoot: 'rFoot', RightToes: 'rToe',
  LeftUpperArm: 'lArm', LeftLowerArm: 'lFore', LeftHand: 'lHand',
  RightUpperArm: 'rArm', RightLowerArm: 'rFore', RightHand: 'rHand',
};

const mid = (a, b) => (a && b ? a.clone().add(b).multiplyScalar(0.5) : null);
const sub = (a, b) => (a && b ? a.clone().sub(b) : null);

function hipsBasisFrom(p) {
  const up = sub(p.neck || p.head, p.hips);
  const across = sub(p.lUpLeg, p.rUpLeg);
  return up && across ? basisQuat(across, up) : null;
}
function chestBasisFrom(p) {
  const up = sub(p.neck || p.head, p.hips);
  const across = sub(p.lArm, p.rArm);
  return up && across ? basisQuat(across, up) : null;
}

/** 대상 모델 준비 */
export function prepareTarget(rig) {
  resetPose(rig);
  rig.root.updateMatrixWorld(true);
  const map = mapHumanoid(rig.bones);
  const p = {};
  for (const [role, key] of Object.entries(ROLE_KEYS)) if (map[role]) p[key] = wpos(map[role]);
  const restWorld = new Map();
  for (const b of rig.bones) restWorld.set(b, wquat(b));
  const legLen = p.lUpLeg && p.lLeg && p.lFoot ? p.lUpLeg.distanceTo(p.lLeg) + p.lLeg.distanceTo(p.lFoot) : 1;
  const feet = [p.lFoot, p.rFoot, p.lToe, p.rToe].filter(Boolean).map(v => v.y);
  return {
    rig, map, p, restWorld,
    hipsBasis: hipsBasisFrom(p) || Q(),
    chestBasis: chestBasisFrom(p) || Q(),
    chest: chestTop(map),
    legLen,
    ground: feet.length ? Math.min(...feet) : 0,
    hipsRest: map.Hips ? wpos(map.Hips) : V(),
  };
}

/**
 * 원본 프레임들을 대상 모델 클립으로 굽는다.
 * src = { fps, frames: [{ pos: {key: Vector3}, rot?: {head|lHand|rHand: Quaternion} }], restBasis?: Quaternion, rootMotion: bool }
 */
export function bakeClip(target, src, { name = 'AI 모션', inPlace = false } = {}) {
  const { rig, map } = target;
  const frames = src.frames;
  const clip = newClip(name, src.fps, Math.max(1, frames.length - 1));
  if (!map.Hips) throw new Error('대상 모델에서 골반(Hips) 뼈를 찾지 못했습니다.');

  // 원본 스케일·바닥
  const legs = [];
  let srcGround = Infinity;
  for (const f of frames) {
    const p = f.pos;
    if (p.lUpLeg && p.lLeg && p.lFoot) legs.push(p.lUpLeg.distanceTo(p.lLeg) + p.lLeg.distanceTo(p.lFoot));
    for (const k of ['lFoot', 'rFoot', 'lToe', 'rToe']) if (p[k]) srcGround = Math.min(srcGround, p[k].y);
  }
  legs.sort((a, b) => a - b);
  const srcLeg = legs.length ? legs[legs.length >> 1] : 1;
  const scale = target.legLen / srcLeg;
  const first = frames[0].pos.hips || V();

  const touched = new Set([map.Hips]);
  const prevQ = new Map();
  const tgtRestHead = map.Head ? target.restWorld.get(map.Head) : null;

  frames.forEach((fr, fi) => {
    const p = fr.pos;
    resetPose(rig);
    rig.root.updateMatrixWorld(true);

    // 1) 골반 위치
    if (p.hips && src.rootMotion !== false) {
      const want = target.hipsRest.clone();
      if (isFinite(srcGround)) want.y = target.ground + (p.hips.y - srcGround) * scale;
      if (!inPlace) {
        want.x += (p.hips.x - first.x) * scale;
        want.z += (p.hips.z - first.z) * scale;
      }
      const hips = map.Hips;
      if (hips.parent) hips.parent.worldToLocal(want);
      hips.position.copy(want);
      hips.updateMatrixWorld(true);
    } else if (p.hips && isFinite(srcGround)) {
      const want = target.hipsRest.clone();
      want.y = target.ground + (p.hips.y - srcGround) * scale;
      if (map.Hips.parent) map.Hips.parent.worldToLocal(want);
      map.Hips.position.copy(want);
      map.Hips.updateMatrixWorld(true);
    }

    // 2) 골반 회전
    const hb = hipsBasisFrom(p);
    if (hb) setWorldQuat(map.Hips, hb.multiply(target.hipsBasis.clone().invert()).multiply(target.restWorld.get(map.Hips).clone()));

    // 3) 가슴
    const chest = target.chest;
    if (chest && chest !== map.Hips) {
      const cb = chestBasisFrom(p);
      if (cb) {
        setWorldQuat(chest, cb.multiply(target.chestBasis.clone().invert()).multiply(target.restWorld.get(chest).clone()));
        touched.add(chest);
      }
    }

    // 4) 목·머리
    if (map.Neck && map.Head && p.neck && p.head) {
      aim(map.Neck, () => wpos(map.Head), sub(p.head, p.neck));
      touched.add(map.Neck);
    }
    if (map.Head) {
      let hq = null;
      if (fr.rot?.head) hq = fr.rot.head.clone();
      else if (p.lEar && p.rEar && p.nose) {
        const across = sub(p.lEar, p.rEar);
        const fwd = sub(p.nose, mid(p.lEar, p.rEar));
        hq = basisQuat(across, V().crossVectors(fwd, across));
      }
      if (hq) {
        setWorldQuat(map.Head, hq.multiply(target.hipsBasis.clone().invert()).multiply(tgtRestHead.clone()));
        touched.add(map.Head);
      }
    }

    // 5) 팔·다리
    for (const [S, s] of SIDES) {
      const up = map[S + 'UpperArm'], lo = map[S + 'LowerArm'], hand = map[S + 'Hand'];
      if (up && lo && p[s + 'Arm'] && p[s + 'Fore']) { aim(up, () => wpos(lo), sub(p[s + 'Fore'], p[s + 'Arm'])); touched.add(up); }
      if (lo && hand && p[s + 'Fore'] && p[s + 'Hand']) { aim(lo, () => wpos(hand), sub(p[s + 'Hand'], p[s + 'Fore'])); touched.add(lo); }
      if (hand) {
        const tip = childTip(hand);
        if (tip && p[s + 'HandTip'] && p[s + 'Hand']) { aim(hand, tip, sub(p[s + 'HandTip'], p[s + 'Hand'])); touched.add(hand); }
        else if (fr.rot?.[s + 'Hand']) {
          setWorldQuat(hand, fr.rot[s + 'Hand'].clone().multiply(target.hipsBasis.clone().invert()).multiply(target.restWorld.get(hand).clone()));
          touched.add(hand);
        }
      }
      const ul = map[S + 'UpperLeg'], ll = map[S + 'LowerLeg'], foot = map[S + 'Foot'], toe = map[S + 'Toes'];
      if (ul && ll && p[s + 'UpLeg'] && p[s + 'Leg']) { aim(ul, () => wpos(ll), sub(p[s + 'Leg'], p[s + 'UpLeg'])); touched.add(ul); }
      if (ll && foot && p[s + 'Leg'] && p[s + 'Foot']) { aim(ll, () => wpos(foot), sub(p[s + 'Foot'], p[s + 'Leg'])); touched.add(ll); }
      if (foot && p[s + 'Foot'] && p[s + 'Toe']) {
        const tip = toe ? () => wpos(toe) : childTip(foot);
        if (tip) { aim(foot, tip, sub(p[s + 'Toe'], p[s + 'Foot'])); touched.add(foot); }
      }
    }

    // 6) 기록
    for (const b of touched) {
      const q = b.quaternion.clone();
      const prev = prevQ.get(b);
      if (prev && prev.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      prevQ.set(b, q);
      setKey(clip, b.name, 'rot', fi, q.toArray());
    }
    setKey(clip, map.Hips.name, 'pos', fi, map.Hips.position.toArray());
  });

  resetPose(rig);
  return clip;
}

// ── 원본 만들기 ─────────────────────────────────────────

/** 뼈대+AnimationClip(BVH·FBX·GLB)을 공통 관절 프레임으로 샘플링 */
export function sourceFromAnimation(root, animClip, fps = 30) {
  const bones = [];
  root.traverse(o => { if (o.isBone) bones.push(o); });
  const map = mapHumanoid(bones);
  if (!map.Hips) throw new Error('원본 애니메이션에서 골반(Hips) 뼈를 찾지 못했습니다.');

  root.updateMatrixWorld(true);
  const restWorld = new Map(bones.map(b => [b, wquat(b)]));
  const restPos = {};
  for (const [role, key] of Object.entries(ROLE_KEYS)) if (map[role]) restPos[key] = wpos(map[role]);
  const restBasis = hipsBasisFrom(restPos) || Q();

  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(animClip);
  action.play();
  const count = Math.max(2, Math.round(animClip.duration * fps) + 1);
  const frames = [];
  for (let i = 0; i < count; i++) {
    mixer.setTime(Math.min(i / fps, animClip.duration));
    root.updateMatrixWorld(true);
    const pos = {};
    for (const [role, key] of Object.entries(ROLE_KEYS)) if (map[role]) pos[key] = wpos(map[role]);
    for (const [S, s] of SIDES) {
      const tip = map[S + 'Hand'] && childTip(map[S + 'Hand']);
      if (tip) pos[s + 'HandTip'] = tip();
    }
    const rot = {};
    const rel = b => wquat(b).multiply(restWorld.get(b).clone().invert()).multiply(restBasis);
    if (map.Head) rot.head = rel(map.Head);
    if (map.LeftHand) rot.lHand = rel(map.LeftHand);
    if (map.RightHand) rot.rHand = rel(map.RightHand);
    frames.push({ pos, rot });
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
  return { fps, frames, rootMotion: true };
}

// ── 같은 뼈대 직접 복사 ─────────────────────────────────

/** 원본 뼈대가 대상과 같은 이름·비율이면 리타깃 없이 로컬 회전을 그대로 복사할 수 있다 */
export function canCopyDirect(srcRoot, rig) {
  const src = {};
  srcRoot.traverse(o => { if (o.isBone) src[o.name] = o; });
  const map = mapHumanoid(rig.bones);
  const roles = Object.values(map);
  if (!roles.length || !roles.every(b => src[b.name])) return false;
  const leg = map.LeftLowerLeg;
  if (!leg) return false;
  const a = rig.rest[leg.name].p.length(), b = src[leg.name].position.length();
  return a > 0 && Math.abs(a / b - 1) < 0.05;
}

export function copyAnimation(srcRoot, animClip, rig, { fps = 30, name, inPlace = false } = {}) {
  const src = {};
  srcRoot.traverse(o => { if (o.isBone) src[o.name] = o; });
  const animated = new Set(animClip.tracks.map(t => THREE.PropertyBinding.parseTrackName(t.name).nodeName));
  const names = Object.keys(rig.byName).filter(n => src[n] && animated.has(n));
  const hips = mapHumanoid(rig.bones).Hips?.name;
  const mixer = new THREE.AnimationMixer(srcRoot);
  mixer.clipAction(animClip).play();
  const count = Math.max(2, Math.round(animClip.duration * fps) + 1);
  const clip = newClip(name || animClip.name || '가져온 클립', fps, count - 1);
  const prev = {};
  for (let i = 0; i < count; i++) {
    mixer.setTime(Math.min(i / fps, animClip.duration));
    for (const n of names) {
      const q = src[n].quaternion.clone();
      if (prev[n] && prev[n].dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      prev[n] = q;
      setKey(clip, n, 'rot', i, q.toArray());
    }
    if (hips && src[hips]) {
      const p = src[hips].position.clone();
      if (inPlace) { p.x = rig.rest[hips].p.x; p.z = rig.rest[hips].p.z; }
      setKey(clip, hips, 'pos', i, p.toArray());
    }
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(srcRoot);
  return clip;
}
