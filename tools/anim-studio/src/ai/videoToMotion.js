// 영상 → 모션: MediaPipe Pose Landmarker(Apache-2.0)를 브라우저(WASM/GPU)에서 실행한다.
// 3D 월드 랜드마크(미터, 골반 중심)를 공통 관절 위치로 바꿔 리타깃 원본을 만든다.
import * as THREE from 'three';
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
/* global __MEDIAPIPE_VERSION__ */

const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${__MEDIAPIPE_VERSION__}/wasm`;
const MODELS = {
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
  heavy: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task',
};

let cache = { key: null, lm: null };

export async function getLandmarker(quality) {
  if (cache.key === quality) return cache.lm;
  cache.lm?.close();
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  const make = delegate => PoseLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODELS[quality], delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
  });
  let lm;
  try { lm = await make('GPU'); } catch { lm = await make('CPU'); }
  cache = { key: quality, lm };
  return lm;
}

const seek = (video, t) => new Promise(resolve => {
  video.addEventListener('seeked', resolve, { once: true });
  video.currentTime = t;
});

// MediaPipe(x 오른쪽, y 아래, z 카메라 쪽이 음수) → three(+Y 위, 캐릭터가 카메라(+Z)를 봄)
const toV = l => new THREE.Vector3(l.x, -l.y, -l.z);
const avg = (a, b) => a.clone().add(b).multiplyScalar(0.5);

export function toPose(w) {
  const P = i => toV(w[i]);
  return {
    hips: avg(P(23), P(24)),
    lUpLeg: P(23), rUpLeg: P(24), lLeg: P(25), rLeg: P(26), lFoot: P(27), rFoot: P(28), lToe: P(31), rToe: P(32),
    neck: avg(P(11), P(12)), head: avg(P(7), P(8)),
    lArm: P(11), rArm: P(12), lFore: P(13), rFore: P(14), lHand: P(15), rHand: P(16),
    lHandTip: avg(P(17), P(19)), rHandTip: avg(P(18), P(20)),
    lEar: P(7), rEar: P(8), nose: P(0),
  };
}

// MediaPipe가 앞모습/뒷모습을 헷갈리면 좌우 라벨과 깊이(z)가 함께 뒤집힌다 → 둘 다 되돌린다
const PAIRS = [['lUpLeg', 'rUpLeg'], ['lLeg', 'rLeg'], ['lFoot', 'rFoot'], ['lToe', 'rToe'], ['lArm', 'rArm'], ['lFore', 'rFore'], ['lHand', 'rHand'], ['lHandTip', 'rHandTip'], ['lEar', 'rEar']];
function flipPose(p) {
  for (const [a, b] of PAIRS) [p[a], p[b]] = [p[b], p[a]];
  for (const v of Object.values(p)) v.z = -v.z;
  return p;
}
const acrossOf = p => p.lUpLeg.clone().sub(p.rUpLeg).add(p.lArm.clone().sub(p.rArm)).setY(0);

/** 앞 프레임과 좌우 방향이 갑자기 반대면 뒤집힌 인식으로 보고 되돌린다. 되돌렸으면 true */
export function keepOrientation(pose, prev) {
  if (!pose || !prev || acrossOf(pose).dot(acrossOf(prev)) >= 0) return false;
  flipPose(pose);
  return true;
}

/**
 * video: 메타데이터가 로드된 HTMLVideoElement
 * onProgress(0~1, 미리보기용 2D 랜드마크)
 */
export async function videoToSource(video, { fps = 30, quality = 'full', smoothing = 0.5, onProgress, isCancelled } = {}) {
  const lm = await getLandmarker(quality);
  const duration = video.duration;
  const count = Math.max(2, Math.floor(duration * fps));
  const frames = [];
  let prev = null, missing = 0, flipped = 0;
  for (let i = 0; i < count; i++) {
    if (isCancelled?.()) throw new Error('취소했습니다.');
    const t = i / fps;
    await seek(video, Math.min(t, duration - 0.001));
    const r = lm.detectForVideo(video, Math.round(t * 1000) + 1);
    const w = r.worldLandmarks?.[0];
    let pose = w ? toPose(w) : null;
    if (keepOrientation(pose, prev)) flipped++;
    if (!pose) { missing++; pose = prev; }
    if (pose && prev && smoothing > 0) {
      for (const k of Object.keys(pose)) pose[k] = prev[k].clone().lerp(pose[k], 1 - smoothing);
    }
    if (pose) {
      frames.push({ pos: pose });
      prev = pose;
    }
    onProgress?.((i + 1) / count, r.landmarks?.[0]);
  }
  if (frames.length < 2) throw new Error('영상에서 사람을 찾지 못했습니다. 전신이 보이는 영상을 사용하세요.');
  return { fps, frames, rootMotion: false, missing, flipped };
}
