// [H0] 커서 자국 기록(TerrainHoverEffects): 커서가 지나간 자리를 시간과 함께 고리 버퍼에 남기고 셰이더로 올린다.
//   지면 자국 96개: 종류(0 풀, 2 모래, 3 눈), 수명 풀 1.2초 · 모래/눈 2.5초, 무게 = 1 − smooth(나이/수명)
//     0.09 이상 움직일 때만 찍고, 모래·눈은 1 미만 거리면 0.09 간격으로 최대 8개를 채워 끊기지 않게 한다.
//   물결 32개: 물에 들어설 때, 또는 0.15초 넘게 멈췄다가 / 0.45 넘게 움직였을 때 하나 찍는다. 수명 2초.
//   풀 커서: 풀·숲 칸 위에서 세기 1로, 밖에서는 0으로 초당 5씩 옮긴다.
// 이 자국을 [H1] 모래·눈 골, [H2] 풀 흔들림, [H3] 물결이 각자 읽는다.
import * as THREE from 'three';
import { G } from '../core/globals.js';
import { toWorldU } from '../core/space.js';
import { moveTowards, smooth01 } from '../core/math.js';
import { chunk } from '../core/chunk.js';

// 자국 나이를 재는 시계(H1·H2가 함께 쓴다)
export const HOVER_TIME = chunk('HOVER_TIME', [], /* glsl */`uniform float uHoverTime;`);

// 지면 칸 종류: 0 풀/기타, 1 물, 2 모래, 3 눈. kindAt(x,z)는 Unity 스테이지 로컬 정수 칸을 받는다.
export class TerrainHover {
  // map: { kindAt(x,z) → 0~3, grassy(x,z) → 풀 흔들림이 켜지는 칸인가, bounds: {minX,minZ,width,depth} }
  constructor(map) {
    this.map = map;
    this.ground = Array.from({ length: 96 }, () => ({ x: 0, z: 0, t: -100, kind: -1 }));
    this.water = Array.from({ length: 32 }, () => ({ x: 0, z: 0, t: -100 }));
    this.gi = 0; this.wi = 0;
    this.last = null; this.lastWater = null; this.waterActive = false; this.lastMotion = -10;
    this.grassStrength = 0;
    this.onWaterRipple = null; // 물결 자국이 생길 때 부른다(원본 WaterRippleCreated → [A1] 물결 소리)
    G.uGrassStamps.value = G.uTerrainStamps.value; // 같은 배열을 함께 쓴다
    // 칸 종류 텍스처(width×depth), r = kind/3. 물은 0(골이 생기지 않음)
    const { minX, minZ, width, depth } = map.bounds;
    const data = new Uint8Array(width * depth * 4);
    for (let z = 0; z < depth; z++) for (let x = 0; x < width; x++) {
      const k = map.kindAt(x + minX, z + minZ); const kind = k >= 2 ? k : 0;
      data[(z * width + x) * 4] = Math.round(kind / 3 * 255); data[(z * width + x) * 4 + 3] = 255;
    }
    const tex = new THREE.DataTexture(data, width, depth);
    tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
    G.uHoverBiomes.value = tex;
    G.uHoverBounds.value.set(minX, minZ, width, depth);
  }
  addGround(x, z, t, kind) { const s = this.ground[this.gi]; this.gi = (this.gi + 1) % 96; Object.assign(s, { x, z, t, kind }); }
  addWater(x, z, t) { const s = this.water[this.wi]; this.wi = (this.wi + 1) % 32; Object.assign(s, { x, z, t }); this.onWaterRipple?.(t); }
  // point: three 월드 커서 지면점(없으면 null)
  update(point, time, dt, enabled) {
    G.uHoverTime.value = time;
    if (point && enabled) {
      const u = toWorldU(point);
      const cx = Math.floor(-point.x), cz = Math.floor(point.z);
      const kind = this.map.kindAt(cx, cz);
      const onWater = kind === 1;
      const d = this.last ? Math.hypot(u.x - this.last.x, u.z - this.last.z) : Infinity;
      const prevMotion = this.lastMotion, moved = d > 0.09;
      if (moved) {
        if (kind >= 2 && this.last && this.last.kind === kind && d < 1) {
          const steps = Math.min(8, Math.max(1, Math.ceil(d / 0.09)));
          for (let i = 1; i <= steps; i++) { const k = i / steps; this.addGround(this.last.x + (u.x - this.last.x) * k, this.last.z + (u.z - this.last.z) * k, time, kind); }
        } else if (kind !== 1) this.addGround(u.x, u.z, time, kind);
        this.last = { x: u.x, z: u.z, kind };
        this.lastMotion = time;
      }
      if (onWater) {
        const dw = this.lastWater ? Math.hypot(u.x - this.lastWater.x, u.z - this.lastWater.z) : Infinity;
        if (!this.waterActive || (moved && (time - prevMotion > 0.15 || dw > 0.45))) { this.addWater(u.x, u.z, time); this.lastWater = { x: u.x, z: u.z }; }
        this.waterActive = true;
      } else { this.waterActive = false; this.lastWater = null; }
      this.grassStrength = moveTowards(this.grassStrength, this.map.grassy(cx, cz) ? 1 : 0, 5 * dt); // 원본: 풀·숲 바이옴에서만
      G.uGrassCursor.value.set(u.x, u.z, this.grassStrength, 1);
    } else {
      this.last = null; this.waterActive = false; this.lastWater = null;
      this.grassStrength = moveTowards(this.grassStrength, 0, 5 * dt);
      G.uGrassCursor.value.z = this.grassStrength;
    }
    // 업로드
    let n = 0;
    for (const s of this.ground) {
      const life = s.kind >= 2 ? 2.5 : 1.2, age = time - s.t;
      if (s.kind < 0 || age > life || age < 0) continue;
      G.uTerrainStamps.value[n].set(s.x, s.z, s.t, s.kind);
      G.uTerrainWeights.value[n] = 1 - smooth01(age / life);
      n++;
    }
    G.uTerrainStampCount.value = n; G.uGrassStampCount.value = n;
    let w = 0;
    for (const s of this.water) {
      const age = time - s.t;
      if (age > 2 || age < 0) continue;
      const weight = 1 - smooth01(age / 2);
      G.uWaves.value[w].set(s.x, s.z, age * 0.85, 0.035 * smooth01(age / 0.12) * weight);
      G.uRingFades.value[w] = smooth01(age / 0.10) * (1 - smooth01((age - 0.2) / 1.8));
      w++;
    }
    G.uWaveCount.value = w;
  }
  reset() { for (const s of this.ground) s.kind = -1; for (const s of this.water) s.t = -100; }
}
