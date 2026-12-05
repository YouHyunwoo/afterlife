// P25 지역 외형(103번): 지역마다 나무·바위·안개·빛·떠다니는 것·장식이 다르다.
// 🌲 늑대 숲 = 짙은 침엽수 · 밤 반딧불 / 🍂 고블린 구릉 = 단풍 활엽수 · 사암 · 떨어지는 잎 · 마른 풀
// 🌫 망자의 늪 = 마른 나무 · 이끼 바위 · 짙은 안개 · 초록 도깨비불 · 묘비와 뼈
import * as THREE from 'three';
import { mat } from '../v18/models18.js';

export const LOOK25 = {
  wolf: {
    tree: 'pine', leaf: [0.3, 0.38], leafS: 0.45, leafL: [0.22, 0.3], rock: 0x7f838e,
    fog: [2.2, 5.5], sunDay: 0xffefd2, sunNight: 0x6f86d6, hemiSky: 0xcfe0ff, hemiGround: 0x202018,
    motes: { kind: 'firefly', n: 140, color: 0xd8ff8a, size: 0.32, night: true },
    decor: [{ kind: 'fern', n: 90, where: 'forest' }, { kind: 'log', n: 18, where: 'forest' }],
  },
  goblin: {
    tree: 'autumn', rock: 0xb08a5a,
    fog: [1.6, 4.2], sunDay: 0xffd49a, sunNight: 0x8a6ab0, hemiSky: 0xffe2b8, hemiGround: 0x3a2a14,
    motes: { kind: 'leaf', n: 160, color: 0xe08a3a, size: 0.42, night: false },
    decor: [{ kind: 'grass', n: 140, where: 'any' }, { kind: 'bush', n: 40, where: 'forest' }, { kind: 'stake', n: 16, where: 'rock' }],
  },
  undead: {
    tree: 'dead', rock: 0x4c5a52,
    fog: [1.1, 2.8], sunDay: 0xc8dcd2, sunNight: 0x3a6a5a, hemiSky: 0xa8c8b8, hemiGround: 0x101a14,
    motes: { kind: 'wisp', n: 120, color: 0x7affc0, size: 0.5, night: false },
    decor: [{ kind: 'grave', n: 40, where: 'any' }, { kind: 'bones', n: 40, where: 'any' }, { kind: 'shroom', n: 50, where: 'forest' }],
  },
};

const shadowed = (g) => { g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); return g; };
const mesh = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); return o; };

// ---------- 나무 ----------
export function treeFor(look, rng) {
  const g = new THREE.Group();
  if (look.tree === 'autumn') {
    // 둥근 활엽수: 주황 · 빨강 · 노랑
    g.add(mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.3, 6), mat(0x5a3a22), 0, 0.65, 0));
    const hues = [0.07, 0.03, 0.11, 0.09];
    const c = new THREE.Color().setHSL(hues[Math.floor(rng() * hues.length)] + rng() * 0.02, 0.7, 0.42 + rng() * 0.08);
    const m = mat(c.getHex());
    g.add(mesh(new THREE.IcosahedronGeometry(0.95, 0), m, 0, 1.85, 0));
    g.add(mesh(new THREE.IcosahedronGeometry(0.6, 0), m, 0.45, 1.5, 0.2));
    if (rng() < 0.5) g.add(mesh(new THREE.IcosahedronGeometry(0.55, 0), m, -0.4, 1.6, -0.25));
  } else if (look.tree === 'dead') {
    // 잎 없는 마른 나무: 비틀린 줄기와 가지
    const bark = mat(0x625a50);
    const trunk = mesh(new THREE.CylinderGeometry(0.1, 0.22, 2.4, 5), bark, 0, 1.2, 0);
    trunk.rotation.z = (rng() - 0.5) * 0.3;
    g.add(trunk);
    const nb = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < nb; i++) {
      const b = mesh(new THREE.CylinderGeometry(0.03, 0.07, 0.9 + rng() * 0.6, 4), bark);
      const a = rng() * Math.PI * 2;
      b.position.set(Math.cos(a) * 0.25, 1.5 + rng() * 0.8, Math.sin(a) * 0.25);
      b.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
      g.add(b);
    }
  } else {
    // 침엽수(두 단)
    g.add(mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.9, 6), mat(0x5a3e28), 0, 0.45, 0));
    const c = new THREE.Color().setHSL(look.leaf[0] + rng() * (look.leaf[1] - look.leaf[0]), look.leafS, look.leafL[0] + rng() * (look.leafL[1] - look.leafL[0]));
    const m = mat(c.getHex());
    g.add(mesh(new THREE.ConeGeometry(0.95, 1.5, 7), m, 0, 1.4, 0));
    g.add(mesh(new THREE.ConeGeometry(0.7, 1.3, 7), m, 0, 2.2, 0));
  }
  g.scale.setScalar(0.85 + rng() * 0.4);
  g.rotation.y = rng() * 6;
  return shadowed(g);
}

export function rockFor(look, rng) {
  const g = new THREE.Group();
  const c = new THREE.Color(look.rock).offsetHSL(0, 0, (rng() - 0.5) * 0.06);
  const m = mesh(new THREE.DodecahedronGeometry(0.75, 0), mat(c.getHex()));
  m.scale.set(1 + rng() * 0.4, 0.7 + rng() * 0.3, 1 + rng() * 0.4);
  m.position.y = 0.35;
  m.rotation.set(rng(), rng() * 6, rng());
  g.add(m);
  if (look.tree === 'dead' && rng() < 0.6) { const moss = mesh(new THREE.SphereGeometry(0.42, 6, 4), mat(0x3a5a34)); moss.scale.set(1.2, 0.35, 1.1); moss.position.set(0.1, 0.72, 0); g.add(moss); }
  return shadowed(g);
}

// ---------- 장식(지나갈 수 있음 · 캐지 않음) ----------
export function decorFor(kind, rng) {
  const g = new THREE.Group();
  if (kind === 'fern') {
    const m = mat(new THREE.Color().setHSL(0.3, 0.45, 0.24 + rng() * 0.06).getHex());
    for (let i = 0; i < 4; i++) { const f = mesh(new THREE.ConeGeometry(0.12, 0.6, 4), m, 0, 0.25, 0); f.rotation.set(0.7, (i / 4) * Math.PI * 2, 0); g.add(f); }
  } else if (kind === 'log') {
    const l = mesh(new THREE.CylinderGeometry(0.18, 0.2, 1.6, 6), mat(0x4a3424), 0, 0.18, 0);
    l.rotation.z = Math.PI / 2;
    g.add(l);
  } else if (kind === 'grass') {
    const m = mat(new THREE.Color().setHSL(0.11 + rng() * 0.03, 0.5, 0.45).getHex());
    for (let i = 0; i < 5; i++) { const b = mesh(new THREE.ConeGeometry(0.04, 0.5 + rng() * 0.3, 3), m, (rng() - 0.5) * 0.3, 0.25, (rng() - 0.5) * 0.3); b.rotation.z = (rng() - 0.5) * 0.5; g.add(b); }
  } else if (kind === 'bush') {
    const m = mat(new THREE.Color().setHSL(0.06 + rng() * 0.05, 0.6, 0.35).getHex());
    g.add(mesh(new THREE.IcosahedronGeometry(0.45, 0), m, 0, 0.3, 0));
  } else if (kind === 'stake') {
    const m = mat(0x6a4a2a);
    for (let i = 0; i < 3; i++) { const s = mesh(new THREE.ConeGeometry(0.08, 1.1, 4), m, (i - 1) * 0.3, 0.5, 0); s.rotation.z = (i - 1) * 0.2; g.add(s); }
    g.add(mesh(new THREE.SphereGeometry(0.13, 6, 5), mat(0xe8e0c8), 0, 1.1, 0));
  } else if (kind === 'grave') {
    const s = mesh(new THREE.BoxGeometry(0.5, 0.75, 0.14), mat(0x8a8c90), 0, 0.36, 0);
    s.rotation.z = (rng() - 0.5) * 0.35;
    g.add(s, mesh(new THREE.BoxGeometry(0.6, 0.08, 1.0), mat(0x3a3428), 0, 0.04, 0.55));
  } else if (kind === 'bones') {
    const m = mat(0xe8e0c8);
    for (let i = 0; i < 3; i++) { const b = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 4), m, (rng() - 0.5) * 0.4, 0.05, (rng() - 0.5) * 0.4); b.rotation.set(Math.PI / 2, rng() * 3, 0); g.add(b); }
    if (rng() < 0.4) g.add(mesh(new THREE.SphereGeometry(0.13, 6, 5), m, 0, 0.12, 0));
  } else if (kind === 'shroom') {
    const cap = new THREE.MeshStandardMaterial({ color: 0x205a40, emissive: 0x40ffa0, emissiveIntensity: 0.6 });
    g.add(mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.2, 5), mat(0xd8d0c0), 0, 0.1, 0), mesh(new THREE.SphereGeometry(0.1, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), cap, 0, 0.2, 0));
    g.userData.glow = cap;
  }
  g.rotation.y = rng() * 6;
  g.scale.setScalar(0.8 + rng() * 0.5);
  return g;
}

// ---------- 떠다니는 것(반딧불 · 낙엽 · 도깨비불): 카메라가 보는 곳 둘레 상자 안을 돈다 ----------
export class Motes25 {
  constructor(scene, spec, rng) {
    this.spec = spec;
    this.n = spec.n;
    this.box = 46;
    const pos = new Float32Array(this.n * 3);
    this.v = [];
    for (let i = 0; i < this.n; i++) {
      pos[i * 3] = (rng() - 0.5) * this.box;
      pos[i * 3 + 1] = 0.5 + rng() * 6;
      pos[i * 3 + 2] = (rng() - 0.5) * this.box;
      this.v.push({ ph: rng() * 6.28, sp: 0.4 + rng() * 0.8 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.mat = new THREE.PointsMaterial({ color: spec.color, size: spec.size, transparent: true, opacity: 0.85, depthWrite: false, blending: spec.kind === 'leaf' ? THREE.NormalBlending : THREE.AdditiveBlending });
    this.pts = new THREE.Points(geo, this.mat);
    this.pts.frustumCulled = false;
    scene.add(this.pts);
    this.scene = scene;
    this.t = 0;
  }

  update(dt, center, dayF) {
    this.t += dt;
    const a = this.pts.geometry.attributes.position;
    const P = a.array;
    const h = this.box / 2;
    const k = this.spec.kind;
    for (let i = 0; i < this.n; i++) {
      const v = this.v[i];
      let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (k === 'leaf') { y -= dt * 0.9 * v.sp; x += Math.sin(this.t * 1.3 + v.ph) * dt * 0.8 + dt * 0.4; z += Math.cos(this.t + v.ph) * dt * 0.4; if (y < 0.1) y = 6 + Math.random() * 2; }
      else if (k === 'wisp') { y += Math.sin(this.t * 0.7 + v.ph) * dt * 0.3; x += Math.sin(this.t * 0.3 + v.ph) * dt * 0.5; z += Math.cos(this.t * 0.4 + v.ph) * dt * 0.5; }
      else { y += Math.sin(this.t * 1.7 + v.ph) * dt * 0.5; x += Math.cos(this.t * 0.9 + v.ph) * dt * 0.6 * v.sp; z += Math.sin(this.t * 1.1 + v.ph) * dt * 0.6 * v.sp; }
      // 상자 밖으로 나가면 반대편으로(카메라를 따라온다)
      const dx = x - center.x, dz = z - center.z;
      if (dx > h) x -= this.box; else if (dx < -h) x += this.box;
      if (dz > h) z -= this.box; else if (dz < -h) z += this.box;
      P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    }
    a.needsUpdate = true;
    // 반딧불은 밤에만, 도깨비불은 밤에 더 밝게
    const night = 1 - dayF;
    this.mat.opacity = this.spec.night ? 0.95 * Math.max(0, night * 1.3 - 0.2) : k === 'wisp' ? 0.45 + 0.5 * night : 0.85;
  }

  dispose() { this.scene.remove(this.pts); this.pts.geometry.dispose(); this.mat.dispose(); }
}
