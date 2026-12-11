// 클립 데이터 모델 — 프레임 단위 키(회전은 로컬 쿼터니언, 위치는 로컬 좌표)
import * as THREE from 'three';

let seq = 0;
export const uid = () => Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);

export function newClip(name = '새 클립', fps = 30, frames = 60) {
  return { id: uid(), name, fps, frames, loop: true, tracks: {} };
}

export function cloneClip(clip, name) {
  const c = JSON.parse(JSON.stringify(clip));
  c.id = uid();
  c.name = name || clip.name + ' 복사';
  return c;
}

function keysOf(clip, bone, kind, create) {
  let t = clip.tracks[bone];
  if (!t) {
    if (!create) return null;
    t = clip.tracks[bone] = {};
  }
  if (!t[kind]) {
    if (!create) return null;
    t[kind] = [];
  }
  return t[kind];
}

export function setKey(clip, bone, kind, f, value) {
  const keys = keysOf(clip, bone, kind, true);
  const v = Array.from(value);
  const i = keys.findIndex(k => k.f >= f);
  if (i >= 0 && keys[i].f === f) keys[i].v = v;
  else if (i < 0) keys.push({ f, v });
  else keys.splice(i, 0, { f, v });
}

export function hasKey(clip, bone, kind, f) {
  const keys = keysOf(clip, bone, kind, false);
  return !!keys && keys.some(k => k.f === f);
}

export function removeKey(clip, bone, kind, f) {
  const keys = keysOf(clip, bone, kind, false);
  if (!keys) return;
  const i = keys.findIndex(k => k.f === f);
  if (i >= 0) keys.splice(i, 1);
  cleanup(clip, bone);
}

export function moveKey(clip, bone, kind, from, to) {
  const keys = keysOf(clip, bone, kind, false);
  if (!keys || from === to) return;
  const k = keys.find(k => k.f === from);
  if (!k) return;
  removeKey(clip, bone, kind, from);
  setKey(clip, bone, kind, to, k.v);
}

function cleanup(clip, bone) {
  const t = clip.tracks[bone];
  if (!t) return;
  for (const kind of Object.keys(t)) if (!t[kind].length) delete t[kind];
  if (!Object.keys(t).length) delete clip.tracks[bone];
}

export function allKeyFrames(clip) {
  const s = new Set();
  for (const t of Object.values(clip.tracks)) for (const keys of Object.values(t)) for (const k of keys) s.add(k.f);
  return [...s].sort((a, b) => a - b);
}

const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();

export function sample(keys, f, kind, out) {
  if (!keys.length) return null;
  if (f <= keys[0].f) return out.fromArray(keys[0].v);
  const last = keys[keys.length - 1];
  if (f >= last.f) return out.fromArray(last.v);
  let lo = 0, hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].f <= f) lo = mid; else hi = mid;
  }
  const a = keys[lo], b = keys[hi];
  const t = (f - a.f) / (b.f - a.f);
  if (kind === 'rot') {
    _qa.fromArray(a.v);
    _qb.fromArray(b.v);
    return out.slerpQuaternions(_qa, _qb, t);
  }
  return out.set(
    a.v[0] + (b.v[0] - a.v[0]) * t,
    a.v[1] + (b.v[1] - a.v[1]) * t,
    a.v[2] + (b.v[2] - a.v[2]) * t,
  );
}

/** 리그 — 모델 루트와 뼈, 휴식 자세 */
export function makeRig(root) {
  const bones = [];
  root.traverse(o => { if (o.isBone) bones.push(o); });
  const byName = {};
  const rest = {};
  for (const b of bones) {
    if (!byName[b.name]) byName[b.name] = b;
    rest[b.name] = { p: b.position.clone(), q: b.quaternion.clone(), s: b.scale.clone() };
  }
  return { root, bones, byName, rest };
}

export function resetPose(rig) {
  for (const b of rig.bones) {
    const r = rig.rest[b.name];
    b.position.copy(r.p);
    b.quaternion.copy(r.q);
    b.scale.copy(r.s);
  }
}

export function applyClip(rig, clip, f) {
  resetPose(rig);
  if (!clip) return;
  for (const [name, t] of Object.entries(clip.tracks)) {
    const b = rig.byName[name];
    if (!b) continue;
    if (t.rot) sample(t.rot, f, 'rot', b.quaternion);
    if (t.pos) sample(t.pos, f, 'pos', b.position);
  }
}

/** 키 줄이기 — 앞뒤 키 사이 보간으로 충분히 재현되는 키를 지운다(첫·끝 키는 유지) */
export function reduceKeys(clip, angleTolDeg = 1.0, posTol = 0.005) {
  const angTol = THREE.MathUtils.degToRad(angleTolDeg);
  let removed = 0;
  const qi = new THREE.Quaternion(), qa = new THREE.Quaternion();
  const vi = new THREE.Vector3(), va = new THREE.Vector3();
  for (const t of Object.values(clip.tracks)) {
    for (const kind of Object.keys(t)) {
      const keys = t[kind];
      if (keys.length < 3) continue;
      const kept = [keys[0]];
      let anchor = 0;
      for (let i = 1; i < keys.length - 1; i++) {
        // anchor~i+1 구간을 직선 보간했을 때 사이 키들이 오차 안에 드는지 검사
        const seg = [keys[anchor], keys[i + 1]];
        let ok = true;
        for (let j = anchor + 1; j <= i; j++) {
          const f = keys[j].f;
          if (kind === 'rot') {
            sample(seg, f, 'rot', qi);
            qa.fromArray(keys[j].v);
            if (qi.angleTo(qa) > angTol) { ok = false; break; }
          } else {
            sample(seg, f, 'pos', vi);
            va.fromArray(keys[j].v);
            if (vi.distanceTo(va) > posTol) { ok = false; break; }
          }
        }
        if (!ok) {
          kept.push(keys[i]);
          anchor = i;
        }
      }
      kept.push(keys[keys.length - 1]);
      removed += keys.length - kept.length;
      t[kind] = kept;
    }
  }
  return removed;
}

/** 클립 길이에 맞게 범위 밖 키를 정리 */
export function clampClip(clip) {
  for (const [bone, t] of Object.entries(clip.tracks)) {
    for (const kind of Object.keys(t)) t[kind] = t[kind].filter(k => k.f >= 0 && k.f <= clip.frames);
    cleanup(clip, bone);
  }
}
