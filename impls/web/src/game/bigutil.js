import * as THREE from 'three';

// 큰 각성의 손들이 함께 쓰는 셈과 재질
export const flat = (v) => new THREE.Vector3(v.x, 0, v.z);
export const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function glow(color, opacity, extra = {}) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, ...extra });
}

// 커서의 빠르기. 프레임마다 튀지 않게 짧게 고른다.
export class Speed {
  constructor(g) { this.g = g; this.x = 0; this.z = 0; this.last = null; }

  update(dt) {
    const c = this.g.cursor.pos;
    if (!this.g.world.pointerInside || dt <= 0) { this.last = null; this.x = 0; this.z = 0; return; }
    const from = this.last || flat(c);
    const k = 1 - Math.exp(-dt * 22);
    this.x += ((c.x - from.x) / dt - this.x) * k;
    this.z += ((c.z - from.z) / dt - this.z) * k;
    this.from = from;
    this.last = flat(c);
  }

  get len() { return Math.hypot(this.x, this.z); }
}

export function distToSegment(pos, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const k = Math.max(0, Math.min(1, ((pos.x - a.x) * dx + (pos.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(pos.x - a.x - dx * k, pos.z - a.z - dz * k);
}

export function insidePoly(pos, poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.z > pos.z !== b.z > pos.z && pos.x < ((b.x - a.x) * (pos.z - a.z)) / (b.z - a.z) + a.x) hit = !hit;
  }
  return hit;
}
