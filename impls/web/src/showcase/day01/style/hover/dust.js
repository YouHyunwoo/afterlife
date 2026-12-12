// [H4] 흙먼지(TerrainHoverEffects.Tick + HoverDustPass.hlsl).
// 흙 칸 위에서 커서가 움직인 프레임에만, 0.1초마다 같은 자리에 2개를 낸다.
//   속도 (sin(t·31)·.06, .12, cos(t·23)·.06), 수명 .65, 크기 .27~.54, 색 (.43,.34,.25) 알파 .30
//   알파 곡선 0 → .4(12%) → 0, 둥근 가장자리(.1~.5).
// 색: 원본은 (.43,.34,.25)를 선형 변환 없이 써서 흙 위에서 희게 뜬다.
//   쇼케이스는 사용자 요청으로 커서 아래 흙 색(선형) × DUST_GROUND_LIFT로 바꿨다(흙보다 밝은 같은 색 계열, 보이는 정도는 원본과 비슷).
//   update에 groundColor를 주지 않으면 원본 색을 쓴다.
import * as THREE from 'three';
import { chunk } from '../core/chunk.js';
import { SPACE } from '../core/space.js';
import { NetRandom } from '../core/random.js';
import { Particles, particleMaterial } from '../core/particles.js';
import { NIGHT } from '../light/night.js';

const DUST_FRAG = /* glsl */`
${chunk('DUST', [SPACE, NIGHT], '')}
varying vec2 vUv; varying vec3 vW; varying vec4 vColor;
void main() {
  float mask = 1. - smoothstep(.1, .5, length(vUv - .5));
  gl_FragColor = vec4(SurfaceLighting(vColor.rgb, vW, 0.), vColor.a * mask);
}`;

export const DUST_ORIGINAL_COLOR = [0.43, 0.34, 0.25];
export const DUST_GROUND_LIFT = 2.8; // 1.6은 흙에 묻혀 안 보이고, 2.8이 원본만큼 보이면서 흙빛

export class HoverDust {
  // isDusty(x,z): Unity 스테이지 로컬 칸이 흙인가
  constructor(isDusty) {
    this.isDusty = isDusty;
    this.lastDust = -10; this.prevPoint = null;
    const rng = new NetRandom(97); this.random = () => rng.nextDouble();
    this.particles = new Particles(96, particleMaterial(DUST_FRAG));
    this.particles.mesh.name = 'HoverDust';
    this.mesh = this.particles.mesh;
  }
  // point: three 월드 커서 지면점(없으면 null), groundColor(): 커서 아래 지면 색(선형 rgb), 없으면 원본 색
  update(point, time, dt, enabled, groundColor = null) {
    if (point && enabled) {
      const pointerMoved = !this.prevPoint || this.prevPoint.distanceToSquared(point) > 1e-8; // 원본 _pointerMoved
      if (pointerMoved && this.isDusty(Math.floor(-point.x), Math.floor(point.z)) && time - this.lastDust > 0.10) {
        this.lastDust = time;
        const v = new THREE.Vector3(-Math.sin(time * 31) * 0.06, 0.12, Math.cos(time * 23) * 0.06);
        const g = groundColor ? groundColor() : null;
        const color = [...(g ? g.map((c) => Math.min(1, c * DUST_GROUND_LIFT)) : DUST_ORIGINAL_COLOR), 0.30];
        for (let i = 0; i < 2; i++) {
          this.particles.emit({ p: point.clone().add(new THREE.Vector3(0, 0.025, 0)), v: v.clone(),
            life: 0.65, size: 0.27 + this.random() * 0.27, color, rot: 0,
            sizeCurve: () => 1, alphaCurve: (k) => (k < 0.12 ? (k / 0.12) * 0.4 : 0.4 * (1 - (k - 0.12) / 0.88)) });
        }
      }
      this.prevPoint = point.clone();
    } else this.prevPoint = null;
    this.particles.update(dt, null);
  }
  reset() { this.particles.clear(); }
}
