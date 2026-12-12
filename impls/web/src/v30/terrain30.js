import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { REGIONS } from './content30.js';

// 지형: 높이 · 지역 · 강. 모든 함수는 (x, z)만 보고 같은 값을 낸다(시드로 모양을 바꾼다).
export class Terrain {
  constructor(seed, half, p) {
    this.half = half;
    this.p = p;
    const r = mulberry(seed);
    this.ph = Array.from({ length: 12 }, () => r() * 6.28);
    this.riverBase = -half * 0.42;
    // 다리 둘, 여울 하나
    this.crossings = [
      { z: -half * 0.45, kind: 'bridge' },
      { z: half * 0.05, kind: 'ford' },
      { z: half * 0.55, kind: 'bridge' },
    ].map((c) => ({ ...c, x: this.riverX(c.z) }));
  }

  // 부드러운 잡음(사인 합)
  n2(x, z, f = 1) {
    const p = this.ph;
    return (Math.sin(x * 0.071 * f + p[0]) * Math.cos(z * 0.063 * f + p[1])
      + 0.5 * Math.sin(x * 0.137 * f + z * 0.09 * f + p[2])
      + 0.25 * Math.cos(z * 0.21 * f - x * 0.17 * f + p[3])) / 1.75;
  }

  riverX(z) { return this.riverBase + Math.sin(z * 0.06 + this.ph[4]) * 6 + Math.sin(z * 0.13 + this.ph[5]) * 2.5; }
  riverD(x, z) { return x - this.riverX(z); }
  inWater(x, z) { return Math.abs(this.riverD(x, z)) < this.p.riverW / 2; }
  crossingAt(x, z) {
    for (const c of this.crossings) if (Math.abs(z - c.z) < this.p.bridgeW / 2 && Math.abs(this.riverD(x, z)) < this.p.riverW / 2 + 1.5) return c;
    return null;
  }

  // 그 자리의 지역
  region(x, z) {
    const d = Math.hypot(x, z);
    const rd = this.riverD(x, z);
    if (Math.abs(rd) < this.p.riverW / 2 + 1.6) return 'bank';
    if (rd < 0) return 'marsh';
    if (d < 15 + this.n2(x, z, 2) * 3) return 'clearing';
    const w = this.n2(x * 1.3, z * 1.3) * 8;
    if (x + w > 12 && x + w > -z * 0.35) return 'rocks';
    if (z + w * 0.8 < -4) return 'forest';
    return 'meadow';
  }

  height(x, z) {
    const d = Math.hypot(x, z);
    const flat = smooth(Math.min(1, Math.max(0, (d - 11) / 10)));
    let h = this.n2(x, z) * 0.55 + this.n2(x * 2.1, z * 2.1) * 0.18;
    // 바위 언덕은 높다
    const w = this.n2(x * 1.3, z * 1.3) * 8;
    const rk = smooth(Math.min(1, Math.max(0, (x + w - 10) / 14)));
    h += rk * (1.1 + Math.max(0, this.n2(x * 0.9 + 40, z * 0.9)) * 2.4);
    // 강바닥
    const rd = Math.abs(this.riverD(x, z));
    const bed = smooth(Math.min(1, Math.max(0, 1 - (rd - this.p.riverW * 0.3) / (this.p.riverW * 0.9))));
    h = h * (1 - bed) - bed * 0.9;
    // 맵 가장자리는 솟아 막힌다
    const e = Math.max(Math.abs(x), Math.abs(z)) - (this.half - 3);
    if (e > 0) h += e * e * 0.35;
    return h * flat + (1 - flat) * 0.02;
  }

  // 지형 메시: 꼭짓점마다 지역 색
  buildMesh() {
    const size = this.half * 2 + 40;
    const seg = 150;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const c2 = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, this.height(x, z));
      const rg = this.region(x, z);
      c.setHex(REGIONS[rg].ground);
      // 경계를 부드럽게: 주변 지역 색과 섞는다
      const k = 3.2;
      let mix = 0;
      c2.setRGB(0, 0, 0);
      for (const [dx, dz] of [[k, 0], [-k, 0], [0, k], [0, -k]]) {
        const r2 = this.region(x + dx, z + dz);
        const cc = new THREE.Color(REGIONS[r2].ground);
        c2.r += cc.r; c2.g += cc.g; c2.b += cc.b; mix++;
      }
      c2.multiplyScalar(1 / mix);
      c.lerp(c2, 0.5);
      const v = 0.9 + this.n2(x * 3, z * 3) * 0.12;
      c.multiplyScalar(v);
      const h = pos.getY(i);
      if (h < -0.35) c.lerp(new THREE.Color(0x4a4434), 0.6);
      if (rg === 'rocks' && h > 2) c.lerp(new THREE.Color(0x8c877a), Math.min(1, (h - 2) / 2));
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, map: detailTexture() });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    return mesh;
  }

  // 강물: 강을 따라가는 띠
  buildWater() {
    const steps = 140;
    const half = this.half + 20;
    const w = this.p.riverW + 0.6;
    const vtx = [];
    const uv = [];
    const idx = [];
    for (let i = 0; i <= steps; i++) {
      const z = -half + (i / steps) * half * 2;
      const x = this.riverX(z);
      vtx.push(x - w / 2, -0.32, z, x + w / 2, -0.32, z);
      uv.push(0, z / 6, 1, z / 6);
      if (i < steps) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(vtx, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const tex = waterTexture();
    const mat = new THREE.MeshStandardMaterial({ color: 0x3a6a8a, map: tex, transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0.1, emissive: 0x0a2030, emissiveIntensity: 0.6 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.userData.tex = tex;
    return mesh;
  }

  // 다리 · 여울
  buildCrossings() {
    const g = new THREE.Group();
    const plank = new THREE.MeshStandardMaterial({ color: 0x7a5a38, roughness: 0.9 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x4a3622, roughness: 1 });
    const stone = new THREE.MeshStandardMaterial({ color: 0x777670, roughness: 0.85, flatShading: true });
    for (const c of this.crossings) {
      if (c.kind === 'bridge') {
        const len = this.p.riverW + 3.4;
        for (let i = 0; i < 9; i++) {
          const pl = new THREE.Mesh(new THREE.BoxGeometry(len / 9 - 0.06, 0.12, this.p.bridgeW), plank);
          pl.position.set(c.x - len / 2 + (i + 0.5) * (len / 9), 0.12 + Math.sin((i / 8) * Math.PI) * 0.25, c.z);
          pl.rotation.z = (Math.random() - 0.5) * 0.04;
          pl.castShadow = true; pl.receiveShadow = true;
          g.add(pl);
        }
        for (const sz of [-1, 1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.1), dark);
          rail.position.set(c.x, 0.85, c.z + sz * (this.p.bridgeW / 2 - 0.05));
          g.add(rail);
          for (let i = 0; i <= 4; i++) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.9, 6), dark);
            post.position.set(c.x - len / 2 + (i / 4) * len, 0.45, c.z + sz * (this.p.bridgeW / 2 - 0.05));
            post.castShadow = true;
            g.add(post);
          }
        }
      } else {
        for (let i = 0; i < 14; i++) {
          const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.35 + Math.random() * 0.25, 0), stone);
          st.position.set(c.x + (Math.random() - 0.5) * (this.p.riverW + 1), -0.25, c.z + (Math.random() - 0.5) * this.p.bridgeW);
          st.scale.y = 0.5;
          st.castShadow = true;
          g.add(st);
        }
      }
    }
    return g;
  }
}

// ───────── 나무 모양(한 덩어리로 합쳐 그리기 부담을 줄인다) ─────────
function colored(geo, hex) {
  const g = geo.toNonIndexed();
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = 0.88 + Math.random() * 0.2;
    a[i * 3] = c.r * v; a[i * 3 + 1] = c.g * v; a[i * 3 + 2] = c.b * v;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}
const at = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => { geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz); geo.translate(x, y, z); return geo; };

export function treeGeos() {
  const out = {};
  // 전나무: 원뿔 셋
  out.pine = [0x2c4f32, 0x27482d, 0x335a37].map((leaf) => mergeGeometries([
    colored(at(new THREE.CylinderGeometry(0.16, 0.26, 1.4, 6), 0, 0.7, 0), 0x4a3828),
    colored(at(new THREE.ConeGeometry(1.45, 2.2, 8), 0, 1.9, 0), leaf),
    colored(at(new THREE.ConeGeometry(1.1, 1.9, 8), 0, 2.9, 0), leaf),
    colored(at(new THREE.ConeGeometry(0.72, 1.5, 8), 0, 3.8, 0), leaf),
  ]));
  // 넓은잎나무: 구름 같은 잎 덩어리
  out.broad = [0x4f7a3a, 0x5c8a40, 0x6a8f3c].map((leaf) => mergeGeometries([
    colored(at(new THREE.CylinderGeometry(0.17, 0.28, 2.0, 6), 0, 1.0, 0), 0x5a4430),
    colored(at(new THREE.IcosahedronGeometry(1.25, 0), 0, 2.7, 0), leaf),
    colored(at(new THREE.IcosahedronGeometry(0.95, 0), 0.75, 2.35, 0.3), leaf),
    colored(at(new THREE.IcosahedronGeometry(0.9, 0), -0.6, 2.45, -0.4), leaf),
    colored(at(new THREE.IcosahedronGeometry(0.8, 0), 0.1, 3.35, -0.2), leaf),
  ]));
  // 마른 나무(늪)
  out.dead = [mergeGeometries([
    colored(at(new THREE.CylinderGeometry(0.12, 0.24, 2.6, 5), 0, 1.3, 0), 0x4a4038),
    colored(at(new THREE.CylinderGeometry(0.05, 0.09, 1.3, 4), 0.45, 2.2, 0, 0, 0, -0.8), 0x4a4038),
    colored(at(new THREE.CylinderGeometry(0.05, 0.08, 1.1, 4), -0.4, 1.8, 0.1, 0.2, 0, 0.9), 0x4a4038),
    colored(at(new THREE.CylinderGeometry(0.04, 0.06, 0.8, 4), 0.1, 2.75, -0.3, -0.7, 0, 0), 0x4a4038),
  ])];
  out.stump = mergeGeometries([
    colored(at(new THREE.CylinderGeometry(0.26, 0.32, 0.4, 7), 0, 0.2, 0), 0x5a4430),
    colored(at(new THREE.CylinderGeometry(0.24, 0.24, 0.02, 7), 0, 0.41, 0), 0xc8a878),
  ]);
  out.log = mergeGeometries([colored(at(new THREE.CylinderGeometry(0.2, 0.24, 3.2, 6), 0, 0.22, 0, 0, 0, Math.PI / 2), 0x5a4430)]);
  return out;
}

// ───────── 바닥 세부 결 · 물결 ─────────
function detailTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    const v = 200 + Math.random() * 55;
    x.fillStyle = `rgba(${v},${v},${v},${0.25 + Math.random() * 0.3})`;
    const s = 1 + Math.random() * 4;
    x.fillRect(Math.random() * 256, Math.random() * 256, s, s);
  }
  for (let i = 0; i < 260; i++) {
    x.strokeStyle = `rgba(150,160,130,${0.12 + Math.random() * 0.15})`;
    x.lineWidth = 1;
    const px = Math.random() * 256; const py = Math.random() * 256;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + (Math.random() - 0.5) * 4, py - 3 - Math.random() * 5); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(26, 26);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function waterTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#9ec4d8';
  x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 70; i++) {
    x.strokeStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.35})`;
    x.lineWidth = 1 + Math.random() * 1.5;
    const px = Math.random() * 128; const py = Math.random() * 128;
    x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + 6, py + 2, px + 12 + Math.random() * 10, py); x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const smooth = (t) => t * t * (3 - 2 * t);
function mulberry(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
