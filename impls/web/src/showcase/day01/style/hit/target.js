// [X9] 칠 수 있는 대상(ShowcaseTarget + ObjectFeedback): 나무·바위 하나에 타격 모듈을 묶는다.
//   반응 [X1] · 피해 마크 [X2] · 눈 덮개·깎임 [E6] · 파괴 [X5] · 사라짐 [X4]
// 대상의 메시·눈 덮개·잎 카드는 같은 uniforms 묶음(makeTargetUniforms)을 함께 쓴다.
import * as THREE from 'three';
import { NetRandom } from '../core/random.js';
import { clamp01 } from '../core/math.js';
import { biomeAtWorld, Biome } from '../world/day01-map.js';
import { surfaceMaterial } from '../material/surface.js';
import { SnowCap, snowInfluence, snowVisible } from '../env/snow-cap.js';
import { HOLD, recoil, flashAt, applyRecoil } from './hit-motion.js';
import { DamageHistory } from './damage-marks.js';
import { Destruction, DESTRUCTION } from './destruction.js';

const UP = new THREE.Vector3(0, 1, 0);
const FALLBACK_MAT = 'Devlog/Youtube/Day01/Materials/AfterModels.mat';

export class Target {
  // def: { index, name, wood, juicy, uniforms, meshes, root }, ctx: { data, groundHeight(p) }
  constructor(def, stage, ctx) {
    Object.assign(this, def);
    this.stage = stage; this.ctx = ctx;
    this.restPos = this.root.position.clone(); this.restRot = this.root.quaternion.clone();
    this.age = 10; this.hover = false; this.broken = false; this.demoHits = 0;
    this.snowHits = []; this.damage = new DamageHistory();
    this.recoilAxis = new THREE.Vector3(1, 0, 0); this.recoilTranslation = new THREE.Vector3();
    this.enableSnow = true; this.removalMode = 'dissolve';
    this.pine = this.meshes.filter((m) => m.name.startsWith('Tree1_Mesh'));
    const wp = this.root.getWorldPosition(new THREE.Vector3());
    this.biome = biomeAtWorld(wp);
    this.uniforms.uDamageWood.value = this.wood ? 1 : 0;
    this.caps = [];
    this.leaves = null;
  }
  get hasSnow() { return this.enableSnow && this.biome === Biome.Snow; }
  get canHit() { return !this.broken && this.age >= 0.24; }
  buildSnowCaps(materials) {
    for (const m of this.meshes) {
      const def = materials[m.userData.node.mats?.[0]] || materials[FALLBACK_MAT];
      const cap = new SnowCap(m, this, this.pine.includes(m), surfaceMaterial(def, { target: this.uniforms, snowShell: true }));
      if (cap.mesh) this.caps.push(cap);
    }
  }
  local(world) { return this.root.worldToLocal(world.clone()); }
  snowRemaining(world) {
    const l = this.local(world); let r = 1;
    for (const h of this.snowHits) r *= 1 - h.w * snowInfluence(l, h);
    return r;
  }
  snowVisible(world) { return snowVisible(this.local(world), this.snowRemaining(world)); }
  // 눈을 깎고, 깎인 자리에서 눈 파편 위치를 최대 20개 고른다(넓이·깎인 양 가중)
  shedSnow(world, time) {
    const particles = [];
    if (!this.hasSnow) return particles;
    const samples = [];
    for (const cap of this.caps) cap.collectSamples(world, samples, time);
    const l = this.local(world);
    let slot = -1, nearest = Infinity;
    this.snowHits.forEach((h, i) => { const d = Math.hypot(l.x - h.x, l.y - h.y, l.z - h.z); if (d < nearest) { nearest = d; slot = i; } });
    if (nearest > 0.12 && this.snowHits.length < 32) { this.snowHits.push({ x: l.x, y: l.y, z: l.z, w: 0 }); slot = this.snowHits.length - 1; }
    if (slot >= 0) this.snowHits[slot].w = Math.min(1, this.snowHits[slot].w + 0.55);
    const cand = []; let total = 0;
    for (const s of samples) { const lost = s.before - this.snowRemaining(s.mask); if (lost <= 0.02) continue; s.weight *= lost; cand.push(s); total += s.weight; }
    const random = new NetRandom(781 + this.snowHits.length * 37);
    while (particles.length < 20 && cand.length && total > 0) {
      let choice = random.nextFloat() * total, sel = cand.length - 1;
      for (let i = 0; i < cand.length; i++) { choice -= cand[i].weight; if (choice <= 0) { sel = i; break; } }
      particles.push(cand[sel].position); total -= cand[sel].weight; cand.splice(sel, 1);
    }
    for (const cap of this.caps) cap.refresh();
    this.apply(0.72);
    return particles;
  }
  recordDamageMark(point, normal, color) {
    if (!this.juicy || !this.canHit || this.marksEnabled === false) return;
    if (this.wood && color[1] > color[0] * 1.08 && color[1] > color[2] * 1.05) return;
    const p = this.local(point);
    const n = normal.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(this.root.matrixWorld).transpose()).normalize();
    this.damage.add(p, n);
  }
  hit(point, incoming) {
    if (!this.canHit) return;
    const center = this.root.parent.localToWorld(this.restPos.clone());
    const away = center.sub(point); away.y = 0;
    if (away.lengthSq() < 0.0025) { away.copy(incoming); away.y = 0; }
    if (away.lengthSq() < 0.0001) away.set(0, 0, 1);
    away.normalize();
    const worldAxis = new THREE.Vector3().crossVectors(UP, away).normalize();
    const parentInv = new THREE.Quaternion(); this.root.parent.getWorldQuaternion(parentInv).invert();
    this.recoilAxis.copy(worldAxis).applyQuaternion(parentInv);
    this.recoilTranslation.copy(away).multiplyScalar(this.wood ? 0.04 : 0.085).applyQuaternion(parentInv);
    this.age = 0;
    this.apply(0.72);
    // ShowcaseTarget.OnHitAccepted: 4번째 타격에 파괴
    if (this.juicy && ++this.demoHits >= DESTRUCTION.hitsToBreak) {
      const dir = this.root.getWorldPosition(new THREE.Vector3()).sub(point); dir.y = 0; dir.normalize();
      this.break(dir);
    }
  }
  break(away) {
    if (this.broken) return;
    this.broken = true; this.hover = false; this.age = 0;
    this.destruction = new Destruction(this, away);
    if (!this.wood) for (const m of this.meshes) m.visible = false;
  }
  reset() {
    this.destruction?.dispose(); this.destruction = null;
    if (this.broken) for (const m of this.meshes) m.visible = !m.userData.hiddenByDefault;
    this.broken = false; this.demoHits = 0;
    this.damage.clear(); this.age = 10; this.hover = false; this.snowHits = [];
    this.root.position.copy(this.restPos); this.root.quaternion.copy(this.restRot);
    this.uniforms.uDissolve.value = 0; this.uniforms.uSinkClip.value = 0;
    this.root.updateMatrixWorld(true);
    for (const c of this.caps) c.refresh();
    this.apply(0);
  }
  tick(dt) {
    if (this.broken) {
      if (this.destruction && this.destruction.completed) return;
      if (this.wood) {
        // 나무 쓰러짐: 반동 축으로 88도(가속)
        this.age += dt;
        const fall = clamp01(Math.max(0, this.age - HOLD) / DESTRUCTION.treeFallSeconds);
        const q = new THREE.Quaternion().setFromAxisAngle(this.recoilAxis, THREE.MathUtils.degToRad(DESTRUCTION.treeFallDegrees * fall * fall));
        this.root.quaternion.copy(q.multiply(this.restRot));
        this.apply(flashAt(this.age));
      }
      this.destruction?.tick(dt);
      return;
    }
    if (this.age >= 1.25) { this.apply(0); return; }
    this.age += dt;
    const pulse = this.juicy && this.age < 1.25 ? recoil(this.age, this.wood) : 0;
    applyRecoil(this.root, this.restPos, this.restRot, this.recoilAxis, this.recoilTranslation, pulse, this.wood);
    this.apply(this.juicy ? flashAt(this.age) : clamp01(1 - this.age / 0.07) * 0.72);
  }
  // 대상 값을 셰이더로 올린다
  apply(flash) {
    const u = this.uniforms;
    this.root.updateMatrixWorld(true);
    u.uFlash.value = flash; u.uHover.value = this.hover ? 1 : 0;
    this.damage.upload(u, this.juicy);
    const inv = this.root.matrixWorld.clone().invert();
    u.uDamageWorldToLocal.value.copy(inv); u.uSnowWorldToLocal.value.copy(inv);
    u.uSnowHitCount.value = this.snowHits.length;
    this.snowHits.forEach((h, i) => u.uSnowHits.value[i].set(h.x, h.y, h.z, h.w));
    u.uLeafSnow.value = this.hasSnow ? 1 : 0;
    u.uLeafSnowPine.value = this.pine.length ? 1 : 0;
  }
}
