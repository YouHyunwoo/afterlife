// [X8] 타격 묶음(ImpactPresentation): 도구([X7]) → 닿는 순간 대상 반응([X1][X2][E6]) + 파편([X3]) + 화면 흔들림.
//   화면 흔들림  .14초, 카메라 오른쪽으로 sin(남은시간·160)·남은시간·.2 (main이 카메라에 적용)
import * as THREE from 'three';
import { ToolSwing } from './tool-swing.js';
import { Debris } from './debris.js';

export class Impact {
  constructor(scene, tools, chipMaterialDef, camera) {
    this.swing = new ToolSwing(camera, tools);
    this.debris = new Debris(scene, chipMaterialDef);
    this.time = 0; this.shake = 0;
    this.onHit = null; // (target, time): 대상이 맞은 직후
  }
  get isSwinging() { return this.swing.isSwinging; }
  // target: Target([X9]), hit: { object, point, normal, color(선형) }
  begin(target, hit) {
    if (!target.canHit || this.isSwinging) return;
    this.swing.begin(target, hit);
    this.animate(0);
  }
  tap(point, normal, color) { this.debris.tap(point, normal, color); }
  animate(dt) {
    this.swing.animate(dt, (p, point) => this.apply(p.target, point, p.normal, p.color, p.approach.clone().negate()));
  }
  apply(target, point, normal, color, incoming = this.swing.camBasis().forward) {
    if (!target.canHit) return;
    const snow = target.shedSnow(point, this.time);
    target.recordDamageMark(point, normal, color);
    target.hit(point, incoming);
    this.onHit?.(target, this.time); // [A1] 타격·파괴 소리
    if (!target.juicy) return;
    this.shake = 0.14;
    const outward = normal.lengthSq() > 0.01 ? normal.clone() : incoming.clone().normalize().negate();
    const floorY = target.root.getWorldPosition(new THREE.Vector3()).y;
    this.debris.burst(point, outward, color, target.broken ? 24 : 9, snow, floorY);
  }
  tick(dt) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt);
    this.debris.tick(dt);
  }
  reset() { this.debris.reset(); this.shake = 0; this.swing.reset(); }
}
