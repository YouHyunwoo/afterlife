// [X7] 도구 휘두르기(ImpactPresentation): 나무엔 도끼, 바위엔 곡괭이가 화면 오른쪽 위에서 내려친다.
//   0~.12초   카메라 기준 (오른쪽 .45, 위 .55, 뒤 .25)에서 맞는 점까지 가속(제곱)해 오고 −65→25도로 돈다
//   .12초     닿는 순간 onContact(대상 반응·파편·흔들림)
//   HOLD 뒤   .285초까지 .65만큼 물러나며 35도 되감는다(smooth)
// 도구의 ImpactPoint 자식이 맞는 점에 오도록 위치를 맞춘다.
import * as THREE from 'three';
import { clamp01, smooth01, inverseLerp } from '../core/math.js';
import { HOLD } from './hit-motion.js';

export class ToolSwing {
  // tools: { axe: { root, impact }, pick: { root, impact } }
  constructor(camera, tools) {
    this.camera = camera; this.tools = tools;
    this.impactTime = 0.12; this.swingDuration = 0.285;
    this.pending = null; this.age = 10;
  }
  get isSwinging() { return !!this.pending; }
  camBasis() {
    const m = this.camera.matrixWorld.elements;
    return { right: new THREE.Vector3(m[0], m[1], m[2]), up: new THREE.Vector3(m[4], m[5], m[6]), forward: new THREE.Vector3(-m[8], -m[9], -m[10]) };
  }
  // hit: { object, point, normal, color }
  begin(target, hit) {
    const tool = target.wood ? this.tools.axe : this.tools.pick;
    const b = this.camBasis();
    this.pending = { target, tool, mesh: hit.object, local: hit.object.worldToLocal(hit.point.clone()), normal: hit.normal.clone(), color: hit.color,
      approach: b.right.clone().multiplyScalar(0.45).addScaledVector(b.up, 0.55).addScaledVector(b.forward, -0.25), basis: this.camera.quaternion.clone(), contacted: false };
    this.age = 0;
    tool.root.visible = true;
  }
  // onContact(pending, point): 맞는 순간 한 번
  animate(dt, onContact) {
    const p = this.pending;
    if (!p) return;
    const prev = this.age;
    this.age += dt;
    if (this.age >= this.swingDuration) { p.tool.root.visible = false; this.pending = null; return; }
    const point = p.mesh.localToWorld(p.local.clone());
    let approach = clamp01(this.age / this.impactTime); approach *= approach;
    const recovery = smooth01(inverseLerp(this.impactTime + HOLD, this.swingDuration, this.age));
    const contact = point.clone().addScaledVector(p.approach, 1 - approach + recovery * 0.65);
    const angle = THREE.MathUtils.lerp(-65, 25, approach) - recovery * 35;
    // Unity: rotation = 카메라 회전 * Euler(0,0,angle).
    // X 거울 M에서 M·Ru·M = q3cam·Ry(π)(three 카메라는 -Z, Unity 카메라는 +Z를 본다), M·Rz(a)·M = Rz(-a).
    // 따라서 three 회전 = q3cam · Ry(π) · Rz(-angle).
    const q = p.basis.clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI))
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(-angle)));
    p.tool.root.quaternion.copy(q);
    p.tool.root.updateMatrixWorld(true);
    const ip = p.tool.impact.getWorldPosition(new THREE.Vector3());
    p.tool.root.position.add(contact.sub(ip));
    if (!p.contacted && prev < this.impactTime && this.age >= this.impactTime) { p.contacted = true; onContact(p, point); }
  }
  reset() { if (this.pending) this.pending.tool.root.visible = false; this.pending = null; }
}
