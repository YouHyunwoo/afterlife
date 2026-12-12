// [X1] 타격 반응(ImpactTiming + ObjectFeedback): 멈춤 → 반동 → 번쩍임, 그리고 커서 강조.
//   멈춤     맞은 뒤 0.045초(HOLD) 동안 움직이지 않는다(타격감).
//   반동     exp(−t·감쇠)·sin(t·진동), 나무 12/29(9도 기울기·.04 밀림), 바위 19/39(4도·.085)
//   번쩍임   .72 → 0 (HOLD 뒤 .075초), 색은 (1,.9,.65)로 섞는다
//   강조     커서가 올라간 대상은 색 × 1.18 + (.025,.018,.004)
import * as THREE from 'three';
import { chunk } from '../core/chunk.js';
import { clamp01, smooth01 } from '../core/math.js';

export const HOLD = 0.045;
export const recoil = (age, wood) => { const t = Math.max(0, age - HOLD); return Math.exp(-t * (wood ? 12 : 19)) * Math.sin(t * (wood ? 29 : 39)); };
export const flashAt = (age) => 0.72 * (1 - smooth01(clamp01((age - HOLD) / 0.075)));

export const HIT_TINT = chunk('HIT_TINT', [], /* glsl */`
uniform float uHover, uFlash;
vec3 HoverHighlight(vec3 color) { return mix(color, color * 1.18 + vec3(.025, .018, .004), uHover); }
vec3 HitFlash(vec3 color) { return mix(color, vec3(1, .9, .65), uFlash); }
`);

export const hitUniforms = () => ({ uFlash: { value: 0 }, uHover: { value: 0 } });

// 반동을 대상 루트에 적용한다. axis: 부모 공간 회전축, translation: 부모 공간 밀림 벡터
const q = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0);
export function applyRecoil(root, restPos, restRot, axis, translation, pulse, wood) {
  root.position.copy(restPos).addScaledVector(translation, pulse);
  q.setFromAxisAngle(axis.lengthSq() > 0.001 ? axis : X, THREE.MathUtils.degToRad(pulse * (wood ? 9 : 4)));
  root.quaternion.copy(q).multiply(restRot);
}
