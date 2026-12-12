// [X5] 파괴(DestructionEffect, ShowcaseTarget 4번째 타격).
//   나무   맞은 반대쪽으로 1.1초 동안 88도 쓰러지고(가속), .55초 멈춘 뒤 [X4]로 사라진다.
//   바위   본체를 숨기고 같은 메시를 .30~.42배로 줄인 조각 6개를 황금각으로 튕긴다.
//          중력 7, 땅에 닿으면 .26배로 튀고 마찰 exp(−4t)로 구르다 1.5초 뒤 [X4]로 사라진다.
//   사라짐 1.15초(smoothstep), Dissolve 크기 = 3.5 / 메시 크기.
import * as THREE from 'three';
import { clamp01 } from '../core/math.js';
import { LAYER_OPAQUE, LAYER_CASTER } from '../core/layers.js';
import { surfaceMaterial, makeTargetUniforms } from '../material/surface.js';
import { applyRemoval } from './dissolve.js';

const UP = new THREE.Vector3(0, 1, 0);
export const DESTRUCTION = { hitsToBreak: 4, treeFallSeconds: 1.1, treeFallDegrees: 88, treeHoldSeconds: 0.55, rockFragmentCount: 6, rockRollSeconds: 1.5, removalSeconds: 1.15 };

// target: { wood, meshes, root, restPos, uniforms, removalMode, stage.root, ctx: { data, groundHeight(p) } }
export class Destruction {
  constructor(target, away) {
    this.t = target; this.age = 0; this.fragments = []; this.completed = false; this.removing = false;
    this.start = target.root.getWorldPosition(new THREE.Vector3());
    if (!target.wood) this.spawnFragments(away);
  }
  ground(p) { return this.t.ctx.groundHeight(p); }
  spawnFragments(away) {
    let source = null, best = -1;
    for (const m of this.t.meshes) { m.geometry.computeBoundingBox(); const s = m.geometry.boundingBox.getSize(new THREE.Vector3()).lengthSq(); if (s > best) { best = s; source = m; } }
    if (!source) return;
    source.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(source);
    const center = bounds.getCenter(new THREE.Vector3()), ext = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const meshSize = source.geometry.boundingBox.getSize(new THREE.Vector3());
    const dissolveScale = 3.5 / Math.max(0.001, meshSize.x, meshSize.y, meshSize.z);
    const meshCenter = source.geometry.boundingBox.getCenter(new THREE.Vector3());
    const wq = source.getWorldQuaternion(new THREE.Quaternion()), ws = source.getWorldScale(new THREE.Vector3());
    const def = this.t.ctx.data.materials[source.userData.node.mats?.[0]];
    for (let i = 0; i < DESTRUCTION.rockFragmentCount; i++) {
      const angle = i * 2.39996, dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
      const uniforms = makeTargetUniforms();
      const mat = surfaceMaterial(def, { target: uniforms, dissolveScale });
      const mesh = new THREE.Mesh(source.geometry, mat);
      mesh.quaternion.copy(wq); mesh.scale.copy(ws).multiplyScalar(0.30 + i * 0.023);
      mesh.position.copy(meshCenter).multiply(mesh.scale).applyQuaternion(wq).negate();
      const root = new THREE.Group(); root.add(mesh);
      root.position.copy(center).addScaledVector(dir, ext.length() * 0.22);
      mesh.layers.set(LAYER_OPAQUE); mesh.layers.enable(LAYER_CASTER);
      this.t.stage.root.add(root);
      root.updateMatrixWorld(true);
      const radius = Math.max(0.06, new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3()).y * 0.5);
      root.position.y = Math.max(root.position.y, this.ground(root.position) + radius);
      this.fragments.push({ root, mesh, uniforms, radius, rest: root.position.clone(),
        velocity: dir.clone().multiplyScalar(0.65 + i * 0.10).addScaledVector(away, 0.4).add(new THREE.Vector3(0, 1.1 + i * 0.12, 0)),
        axis: new THREE.Vector3().crossVectors(UP, dir).normalize(), spin: 120 + i * 23 });
    }
  }
  tick(dt) {
    if (this.completed) return;
    this.age += dt;
    const D = DESTRUCTION;
    const delay = this.t.wood ? D.treeFallSeconds + D.treeHoldSeconds : D.rockRollSeconds;
    const progress = clamp01((this.age - delay) / D.removalSeconds);
    const eased = progress * progress * (3 - 2 * progress);
    const mode = this.t.removalMode;
    if (this.t.wood) {
      if (this.age < delay) return;
      if (!this.removing) {
        this.removing = true;
        const g = this.ground(this.start);
        let highest = g;
        for (const m of this.t.meshes) if (m.visible) highest = Math.max(highest, new THREE.Box3().setFromObject(m).max.y);
        this.sink = Math.max(0.5, highest - g + 0.25);
      }
      if (mode === 'sink') this.t.root.position.y = this.t.restPos.y - this.sink * eased;
      applyRemoval(this.t.uniforms, mode, progress, this.ground(this.start));
      if (progress >= 1) for (const m of this.t.meshes) m.visible = false;
    } else {
      for (const f of this.fragments) {
        if (this.age < delay) {
          f.velocity.y -= 7 * dt;
          f.root.position.addScaledVector(f.velocity, dt);
          const floor = this.ground(f.root.position) + f.radius;
          if (f.root.position.y < floor) {
            f.root.position.y = floor;
            f.velocity.y = Math.abs(f.velocity.y) > 0.5 ? Math.abs(f.velocity.y) * 0.26 : 0;
            const fr = Math.exp(-4 * dt); f.velocity.x *= fr; f.velocity.z *= fr; f.spin *= fr;
          }
          f.root.rotateOnWorldAxis(f.axis, THREE.MathUtils.degToRad(f.spin * dt));
          f.rest.copy(f.root.position);
        } else {
          if (mode === 'sink') f.root.position.copy(f.rest).add(new THREE.Vector3(0, -(f.radius * 2 + 0.3) * eased, 0));
          applyRemoval(f.uniforms, mode, progress, this.ground(f.rest));
          if (progress >= 1) f.root.visible = false;
        }
      }
    }
    this.completed = progress >= 1;
  }
  dispose() { for (const f of this.fragments) f.root.removeFromParent(); this.fragments = []; }
}
