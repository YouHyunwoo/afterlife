// GLB 내보내기 — 메시 포함 모델 + 모든 클립(Blender·glTFast 등에서 사용)
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { resetPose } from '../clip.js';

export function toAnimationClip(rig, clip) {
  const tracks = [];
  for (const [name, t] of Object.entries(clip.tracks)) {
    if (!rig.byName[name]) continue;
    if (t.rot?.length) tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, t.rot.map(k => k.f / clip.fps), t.rot.flatMap(k => k.v)));
    if (t.pos?.length) tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`, t.pos.map(k => k.f / clip.fps), t.pos.flatMap(k => k.v)));
  }
  return new THREE.AnimationClip(clip.name, clip.frames / clip.fps, tracks);
}

export async function exportGLB({ rig, clips }) {
  resetPose(rig);
  rig.root.updateMatrixWorld(true);
  const animations = clips.map(c => toAnimationClip(rig, c));
  return new GLTFExporter().parseAsync(rig.root, { binary: true, animations, onlyVisible: false });
}
