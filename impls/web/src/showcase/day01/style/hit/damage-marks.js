// [X2] 피해 마크(DamageMarks.hlsl + DamageMarkHistory): 맞은 자리에 텍스처 없이 셰이더로 상처를 그린다.
//   기록   대상 로컬 (점, 법선, 세기). .13 안 + 법선이 비슷하면 같은 자리로 보고 세기 +.34(최대 1), 최대 8개
//   나무   결 방향으로 기운 홈(폭 .085+.105·세기), 속은 나무색(.57,.34,.13). 잎(초록 정점색)에는 남기지 않는다.
//   바위   마름모 패임(반경 .075+.14·세기), 속은 밝은 회색, 세기 .34 넘으면 금 3갈래가 뻗는다.
//   공통   면에서 .075 안쪽만, 가장자리 .55배 어둡게, 95칸 해시로 거칠게
import * as THREE from 'three';
import { chunk } from '../core/chunk.js';

export const DAMAGE = chunk('DAMAGE', [], /* glsl */`
uniform vec4 uDamageMarks[8], uDamageNormals[8]; uniform int uDamageCount; uniform float uDamageWood;
float DamageGrain(vec2 p) { return fract(sin(dot(floor(p * 95.), vec2(127.1, 311.7))) * 43758.5453); }
vec3 DamageSurface(vec3 color, vec3 local) {
  if (uDamageWood > .5 && color.g > color.r * 1.08 && color.g > color.b * 1.05) return color;
  for (int k = 0; k < 8; k++) {
    if (k >= uDamageCount) break;
    vec3 delta = local - uDamageMarks[k].xyz;
    vec3 normal = uDamageNormals[k].xyz;
    float depth = abs(dot(delta, normal));
    if (depth > .075) continue;
    vec3 side = normalize(cross(abs(normal.y) > .9 ? vec3(0, 0, 1) : vec3(0, 1, 0), normal));
    vec3 vertical = cross(normal, side);
    vec2 q = vec2(dot(delta, side), dot(delta, vertical));
    float strength = uDamageMarks[k].w;
    float noise = DamageGrain(q);
    float planeFade = 1. - smoothstep(.025, .075, depth);
    float shape; vec3 inside;
    if (uDamageWood > .5) {
      q.y += q.x * .23;
      float width = .085 + .105 * strength;
      float groove = abs(q.y + abs(q.x) * .17) / (.018 + .028 * strength);
      shape = max(abs(q.x) / width, groove) + noise * .24;
      inside = vec3(.57, .34, .13) * (.90 + .10 * noise);
    } else {
      float radius = .075 + .14 * strength;
      shape = max(abs(q.x) * .94 + abs(q.y) * .42, abs(q.y) * .95 + abs(q.x) * .29) / radius + noise * .23;
      inside = min(vec3(.72, .77, .78), color * 1.20 + vec3(.035, .04, .04));
      float crack = 0.;
      for (int b = 0; b < 3; b++) {
        float angle = float(b) * 2.19 + .37;
        vec2 axis = vec2(cos(angle), sin(angle));
        float along = dot(q, axis), across = dot(q, vec2(-axis.y, axis.x));
        float bend = sin(along * 71. + float(b)) * .007;
        float thin = 1. - smoothstep(.002, .006, abs(across - bend));
        crack = max(crack, thin * smoothstep(radius * .5, radius * .8, along) * (1. - smoothstep(radius, radius * (1. + strength), along)));
      }
      color = mix(color, color * .38, crack * planeFade * clamp((strength - .34) * 1.5, 0., 1.));
    }
    float edge = (1. - smoothstep(.95, 1.10, shape)) * planeFade;
    float core = (1. - smoothstep(.72, .96, shape)) * planeFade;
    color = mix(color, color * .55, edge * .65);
    color = mix(color, inside, core);
  }
  return color;
}
`);

export const damageUniforms = () => ({
  uDamageMarks: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) }, uDamageNormals: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  uDamageCount: { value: 0 }, uDamageWood: { value: 0 }, uDamageWorldToLocal: { value: new THREE.Matrix4() },
});

// DamageMarkHistory
export class DamageHistory {
  constructor() { this.marks = []; this.replace = 0; }
  add(p, n) {
    let slot = -1, best = 0.13 * 0.13;
    this.marks.forEach((m, i) => { const d = m.p.distanceToSquared(p); if (d < best && m.n.dot(n) > 0.7) { best = d; slot = i; } });
    if (slot < 0) {
      if (this.marks.length < 8) { slot = this.marks.length; this.marks.push(null); } else slot = this.replace++ % 8;
      this.marks[slot] = { p: p.clone(), n: n.clone(), s: 0 };
    }
    this.marks[slot].s = Math.min(1, this.marks[slot].s + 0.34);
  }
  clear() { this.marks = []; this.replace = 0; }
  upload(u, enabled) {
    const marks = this.marks;
    u.uDamageCount.value = enabled ? marks.length : 0;
    marks.forEach((m, i) => { u.uDamageMarks.value[i].set(m.p.x, m.p.y, m.p.z, m.s); u.uDamageNormals.value[i].set(m.n.x, m.n.y, m.n.z, 0); });
  }
}
