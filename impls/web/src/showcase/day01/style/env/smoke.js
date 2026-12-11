// [E7] 굴뚝 연기(SmokeEffect + SmokePass.hlsl).
//   발생   집 메시 가장 높은 정점들의 평균 + .012에서 초당 8개, 원뿔 9도로 .38~.55 속도로 오른다. 수명 3.2~4.4초.
//   크기   .5 → 1.8(45%) → 3.2배, 알파 0 → .9(12%) → .55(55%) → 0. 색 (.72,.75,.79) 알파 .35(선형 변환 없음).
//   바람   [E1] 굴뚝 위치의 바람 × .18로 수평 속도를 덮어쓰고, 높이·시간 사인 노이즈(.045)를 더한다.
//   모양   셰이더에서 값 노이즈 세 겹 + 도메인 비틀기로 뭉게뭉게한 밀도를 만들고, 굴뚝 위 1.1~2.2에서 사라진다.
import * as THREE from 'three';
import { SPACE, STAGE_X } from '../core/space.js';
import { NetRandom } from '../core/random.js';
import { Particles, particleMaterial, curve } from '../core/particles.js';
import { NIGHT } from '../light/night.js';
import { windSampleU } from './wind.js';

const SMOKE_FRAG = /* glsl */`
${SPACE}
${NIGHT}
uniform float uEmitterY;
varying vec2 vUv; varying vec3 vW; varying vec4 vColor;
float Hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float Noise(vec2 p) { vec2 cell = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(Hash(cell), Hash(cell + vec2(1, 0)), f.x), mix(Hash(cell + vec2(0, 1)), Hash(cell + 1.), f.x), f.y); }
void main() {
  vec2 p = vUv * 3.8 + vec2(uTime * .09, -uTime * .16) + vW.xz * .17;
  vec2 warp = vec2(Noise(p + 17.1), Noise(p - 23.7)) - .5;
  float density = Noise(p + warp * .9) * .6 + Noise(p * 2.1 + warp) * .28 + Noise(p * 4.3) * .12;
  float radial = 1. - smoothstep(.15, .5, length(vUv - .5));
  float heightFade = 1. - smoothstep(1.1, 2.2, vW.y - uEmitterY);
  float alpha = smoothstep(.24, .70, density) * radial * heightFade * vColor.a;
  gl_FragColor = vec4(SurfaceLighting(vColor.rgb, vW, 0.), alpha);
}`;

export class Smoke {
  constructor(houseMeshes) {
    // 굴뚝: 집 메시의 가장 높은 정점들 평균 + .012
    let top = -Infinity; const pts = [];
    const v = new THREE.Vector3();
    for (const m of houseMeshes) { const P = m.geometry.attributes.position; m.updateMatrixWorld(true); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld); if (v.y > top + 0.001) { top = v.y; pts.length = 0; } if (Math.abs(v.y - top) <= 0.001) pts.push(v.clone()); } }
    this.origin = pts.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / Math.max(1, pts.length));
    this.origin.y += 0.012;
    this.particles = new Particles(64, particleMaterial(SMOKE_FRAG, { uEmitterY: { value: this.origin.y } }));
    this.particles.mesh.name = 'ChimneySmoke';
    this.random = new NetRandom(4242); this.acc = 0;
    this.sizeCurve = curve([[0, 0.5], [0.45, 1.8], [1, 3.2]]);
    this.alphaCurve = curve([[0, 0], [0.12, 0.9], [0.55, 0.55], [1, 0]]);
    // Unity 파티클 정점색은 선형 변환을 거치지 않는다(startColor 값 그대로 셰이더 입력)
    this.color = [0.72, 0.75, 0.79, 0.35];
  }
  update(dt, time, wind, enabled) {
    if (enabled) {
      this.acc += dt * 8;
      while (this.acc >= 1) {
        this.acc -= 1;
        const r = this.random;
        const ang = r.nextFloat() * Math.PI * 2, rad = Math.sqrt(r.nextFloat()) * 0.045;
        const cone = Math.tan(THREE.MathUtils.degToRad(9)) * Math.sqrt(r.nextFloat());
        const dir = new THREE.Vector3(Math.cos(ang) * cone, 1, Math.sin(ang) * cone).normalize();
        this.particles.emit({ p: this.origin.clone().add(new THREE.Vector3(Math.cos(ang) * rad, 0, Math.sin(ang) * rad)), v: dir.multiplyScalar(0.38 + r.nextFloat() * 0.17),
          life: 3.2 + r.nextFloat() * 1.2, size: 0.20 + r.nextFloat() * 0.12, rot: r.nextFloat() * Math.PI * 2, seed: r.nextFloat() * 100,
          color: this.color, sizeCurve: this.sizeCurve, alphaCurve: this.alphaCurve });
      }
    }
    // SmokeEffect.TickWind: 수명 중 속도 x/z를 WindField.Sample(굴뚝)*.18로 덮어쓰고, 노이즈(.045/.55/.18)를 더한다
    const [sx, sz] = windSampleU(STAGE_X - this.origin.x, this.origin.z, time, wind);
    const wx = -sx * 0.18, wz = sz * 0.18;
    this.particles.update(dt, (p) => {
      const n = wind > 0 ? 0.045 : 0;
      const s = p.seed + time * 0.18;
      return new THREE.Vector3(wx + Math.sin(p.p.y * 0.55 * 6.28 + s) * n, p.v.y, wz + Math.cos(p.p.x * 0.55 * 6.28 + s * 1.3) * n);
    });
  }
}
