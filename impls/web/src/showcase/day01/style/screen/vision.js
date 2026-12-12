// [S2] 시야 테스트: 커서 원(반경 3.2) + 커서 흔적(최대 32개, 1.4초) + 집 시야.
// 시야 밖의 지면이 아닌 면은 잘라 내고(discard), 시야 안은 가장자리로 갈수록 0.8배까지 어두워진다.
// (Vision.hlsl + EnvironmentLighting의 흔적 기록)
import * as THREE from 'three';
import { chunk } from '../core/chunk.js';
import { G } from '../core/globals.js';
import { STAGE_X, toWorldU } from '../core/space.js';
import { moveTowards, smooth01, inverseLerp } from '../core/math.js';

export const VISION = chunk('VISION', [], /* glsl */`
uniform float uVisionTest, uCursorFade; uniform vec4 uCursorVision, uHouseVision;
uniform vec4 uTrail[32]; uniform int uTrailCount;
float VisionCircle(vec2 p, vec2 c, float r, float s) { return r > 0. ? clamp((r - distance(p, c)) / .65, 0., 1.) * s : 0.; }
float VisionInfluence(vec3 w, vec4 src) { return src.w > 0. ? 1. - smoothstep(max(0., src.w - 1.8), src.w, distance(w, src.xyz)) : 0.; }
float TestVisibility(vec3 w) {
  float v = VisionCircle(w.xz, uCursorVision.xz, uCursorVision.w, uCursorFade);
  for (int i = 0; i < 32; i++) { if (i >= uTrailCount) break; vec4 t = uTrail[i]; v = max(v, VisionCircle(w.xz, t.xy, t.z, t.w)); }
  v = max(v, VisionCircle(w.xz, uHouseVision.xz, uHouseVision.w, 1.));
  return smoothstep(0., 1., v);
}
bool VisionClipped(vec3 w, float ground) { return uVisionTest > .5 && ground < .5 && TestVisibility(w) - .001 < 0.; }
// 시야 안 어둡기: 가장자리 0.8 → 중심 1
vec3 VisionDim(vec3 lit, vec3 w) { return uVisionTest > .5 ? lit * mix(.8, 1., clamp(TestVisibility(w), 0., 1.)) : lit; }
`);

export const VISION_RADIUS = 3.2;

export class VisionTrail {
  constructor(houseRoot) {
    this.cursorFade = 0; this.trail = []; this.sinceTrail = 0; this.cursor = null;
    const hp = houseRoot.getWorldPosition(new THREE.Vector3());
    G.uHouseVision.value.set(STAGE_X - hp.x, 0.8, hp.z, 3);
  }
  set enabled(on) { G.uVisionTest.value = on ? 1 : 0; }
  // point: 스테이지 평면 위 커서(three), 범위 밖이면 null
  update(point, dt) {
    const R = VISION_RADIUS, life = 1.4;
    this.sinceTrail += dt;
    if (point) {
      const u = toWorldU(point);
      if (this.cursor) {
        const d = Math.hypot(u.x - this.cursor.x, u.z - this.cursor.z);
        const lastTrail = this.trail[this.trail.length - 1];
        if (lastTrail && Math.hypot(u.x - lastTrail.x, u.z - lastTrail.z) < 0.12) lastTrail.age = 0;
        else if (!(this.sinceTrail < 0.06 && d < 0.35)) {
          const steps = d < R * 2 ? Math.min(8, Math.max(1, Math.ceil(d / Math.max(0.25, R * 0.35)))) : 1;
          for (let i = 1; i <= steps; i++) { const k = i / steps; this.trail.push({ x: this.cursor.x + (u.x - this.cursor.x) * k, z: this.cursor.z + (u.z - this.cursor.z) * k, age: 0 }); }
          while (this.trail.length > 32) this.trail.shift();
          this.sinceTrail = 0;
        }
      }
      this.cursor = u;
      this.cursorFade = moveTowards(this.cursorFade, 1, dt / 0.15);
      G.uCursorVision.value.set(u.x, u.y + 0.8, u.z, R);
    } else this.cursorFade = moveTowards(this.cursorFade, 0, dt / 0.8);
    G.uCursorFade.value = this.cursorFade;
    for (const t of this.trail) t.age += dt;
    this.trail = this.trail.filter((t) => t.age < life);
    G.uTrailCount.value = this.trail.length;
    this.trail.forEach((t, i) => G.uTrail.value[i].set(t.x, t.z, R, 1 - smooth01(inverseLerp(life * 0.2, life, t.age))));
  }
  reset() { this.trail = []; this.cursor = null; this.cursorFade = 0; }
}
