// [X3] 파편 칩(ImpactPresentation): 맞은 자리 색([X6])으로 작은 정육면체를 튀긴다. 인스턴스 256개를 한 번에 그린다.
//   타격   9개(파괴 때 24), 법선 방향 1.2~1.56 + 위 .85 + 황금각 둘레 퍼짐, 중력 9, 수명 .65
//   지면 탭 4개, 법선 .7~.85 + 위 .5, 중력 3, 수명 .5
//   눈     깎인 눈 덮개 표본([E6])에서 떨어지는 납작한 칩(.045×.018), 중력 7.5, 땅에 닿으면 멈추고 사라진다
//   크기   .075, 마지막 .2초에 줄어든다. 초당 110/160/70도로 돈다.
// 색은 선형 값 그대로 인스턴스 색으로 넣는다(MaterialPropertyBlock _BaseColor).
import * as THREE from 'three';
import { clamp01 } from '../core/math.js';
import { LAYER_OPAQUE, LAYER_CASTER } from '../core/layers.js';
import { surfaceMaterial } from '../material/surface.js';

const UP = new THREE.Vector3(0, 1, 0);

export class Debris {
  constructor(scene, chipMaterialDef, max = 256) {
    const mat = surfaceMaterial(chipMaterialDef, {});
    mat.uniforms.uVertexPalette.value = 0;
    // three는 USE_INSTANCING_COLOR를 정점 셰이더에만 정의하므로 조각 셰이더까지 인스턴스 색을 넘기는 전용 define을 쓴다.
    mat.defines = { ...(mat.defines || {}), INSTANCE_TINT: 1 };
    this.max = max;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, max);
    this.mesh.geometry.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(24 * 4).fill(1), 4));
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.count = 0; this.mesh.frustumCulled = false;
    this.mesh.layers.set(LAYER_OPAQUE); this.mesh.layers.enable(LAYER_CASTER);
    scene.add(this.mesh);
    this.chips = [];
  }
  add(c) {
    if (this.chips.length >= this.max) this.chips.shift();
    c.age = 0; c.rot = new THREE.Euler(); this.chips.push(c);
  }
  // 지면 탭: point·normal(three), color(선형)
  tap(point, normal, color) {
    const tangent = new THREE.Vector3().crossVectors(normal, Math.abs(normal.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
    const bit = new THREE.Vector3().crossVectors(normal, tangent);
    for (let i = 0; i < 4; i++) {
      const a = i * 2.39996;
      this.add({ p: point.clone().addScaledVector(normal, 0.012), tap: true, color,
        v: normal.clone().multiplyScalar(0.7 + i * 0.05).add(new THREE.Vector3(0, 0.5, 0)).add(tangent.clone().multiplyScalar(Math.cos(a)).addScaledVector(bit, Math.sin(a)).multiplyScalar(0.48)) });
    }
  }
  // 대상 타격: count개 칩 + 눈 표본 위치(snow)마다 눈 칩
  burst(point, outward, color, count, snow, floorY) {
    const tangent = new THREE.Vector3().crossVectors(outward, Math.abs(outward.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize();
    const bit = new THREE.Vector3().crossVectors(outward, tangent);
    for (let i = 0; i < count + snow.length; i++) {
      const isSnow = i >= count, a = i * 2.39996;
      this.add(isSnow
        ? { p: snow[i - count].clone(), snow: true, floorY, color: [0.87, 0.94, 1], v: new THREE.Vector3(Math.cos(a) * 0.4, -0.6 - ((i - count) % 7) * 0.12, Math.sin(a) * 0.4) }
        : { p: point.clone().addScaledVector(outward, 0.012), color, v: outward.clone().multiplyScalar(1.2 + (i % 3) * 0.18).add(new THREE.Vector3(0, 0.85, 0)).add(tangent.clone().multiplyScalar(Math.cos(a)).addScaledVector(bit, Math.sin(a)).multiplyScalar(0.5 + (i % 4) * 0.13)) });
    }
  }
  tick(dt) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const c = this.chips[i];
      c.age += dt;
      const life = c.tap ? 0.5 : c.snow ? 1.05 : 0.65;
      if (c.age > life) { this.chips.splice(i, 1); continue; }
      c.v.y -= (c.tap ? 3 : c.snow ? 7.5 : 9) * dt;
      c.p.addScaledVector(c.v, dt);
      if (c.snow && c.p.y < c.floorY + 0.012) { c.p.y = c.floorY + 0.012; c.v.set(0, 0, 0); c.age = Math.max(c.age, life - 0.16); }
      c.rot.x += THREE.MathUtils.degToRad(110) * dt; c.rot.y += THREE.MathUtils.degToRad(160) * dt; c.rot.z += THREE.MathUtils.degToRad(70) * dt;
    }
    this.chips.forEach((c, i) => {
      const life = c.tap ? 0.5 : c.snow ? 1.05 : 0.65;
      const k = clamp01((life - c.age) / 0.2);
      if (c.snow) s.set(0.045, 0.018, 0.045).multiplyScalar(k); else s.setScalar(0.075 * k);
      m.compose(c.p, q.setFromEuler(c.rot), s);
      this.mesh.setMatrixAt(i, m);
      this.mesh.instanceColor.setXYZ(i, c.color[0], c.color[1], c.color[2]);
    });
    this.mesh.count = this.chips.length;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor.needsUpdate = true;
  }
  reset() { this.chips = []; this.mesh.count = 0; }
}
