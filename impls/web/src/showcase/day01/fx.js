// Day01 After 기법의 three.js 이식 모음. 각 기법은 켜고 끌 수 있게 만든다.
import * as THREE from 'three';
import { PAL, WORLD } from './world.js';
import { NONE } from './hydro.js';

// ── 절차적 텍스처(남의 에셋을 쓰지 않는다): 풀잎 묶음, 잎 카드 ──
export function bladeTexture() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 32;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const cols = ['#3f7a2e', '#5f9a3a', '#7fb34a'];
  for (let i = 0; i < 9; i++) {
    g.fillStyle = cols[i % 3];
    const x = 3 + i * 2.6, h = 14 + ((i * 37) % 13);
    g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 1.5, 32 - h); g.lineTo(x + 2.5, 32); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  return t;
}

export function leafTexture() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 32;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#4f9a36';
  // 거친 원형 잎 덩어리(픽셀 가장자리)
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const d = Math.hypot(x - 15.5, y - 15.5) + ((x * 7 + y * 13) % 5) * 0.6;
    if (d < 14) {
      const k = (x * 3 + y * 5) % 7;
      g.fillStyle = k < 2 ? '#6fb34a' : k < 5 ? '#4f9a36' : '#3a7a2b';
      g.fillRect(x, y, 1, 1);
    }
  }
  // 눈 묻은 잎 끝(위쪽 픽셀)
  g.fillStyle = '#e8f1f5';
  for (let y = 4; y < 9; y++) for (let x = 8; x < 24; x++) if (((x + y) % 4 === 0) && Math.hypot(x - 15.5, y - 6) < 7) g.fillRect(x, y, 1, 1);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  return t;
}

// ── 바람 흔들림 + 3단 명도 풀(교차 카드, 인스턴싱) ──
export function grassMaterial(uniforms) {
  const m = new THREE.MeshLambertMaterial({ map: bladeTexture(), alphaTest: 0.5, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime; sh.uniforms.uWind = uniforms.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float gust = sin(uTime * 1.7 + instanceMatrix[3].x * 0.45 + instanceMatrix[3].z * 0.31) + 0.35 * sin(uTime * 3.9 + instanceMatrix[3].z);
        transformed.x += gust * position.y * uWind * 0.22;
        transformed.z += gust * 0.4 * position.y * uWind * 0.12;`);
  };
  return m;
}

export function buildGrass(w, uniforms, count = 9000) {
  const geo = new THREE.BufferGeometry();
  const q = (rot) => {
    const p = new THREE.PlaneGeometry(0.9, 0.9); p.translate(0, 0.45, 0); p.rotateY(rot); return p;
  };
  const a = q(0), b = q(Math.PI / 2);
  const merged = mergeSimple([a, b]);
  geo.copy(merged);
  const mesh = new THREE.InstancedMesh(geo, grassMaterial(uniforms), count);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  let k = 0, tries = 0;
  const tiers = [0.78, 0.92, 1.08];
  while (k < count && tries < count * 12) {
    tries++;
    const i = Math.floor(w.rnd() * w.n * w.n);
    const cell = i;
    if (w.water[cell] > NONE || w.bed[cell] < 0.2 || w.bed[cell] > 2.0) continue;
    const x = (i % w.n) / (w.n - 1) * w.size - w.size / 2;
    const z = Math.floor(i / w.n) / (w.n - 1) * w.size - w.size / 2;
    const s = 0.55 + w.rnd() * 0.6;
    m.makeRotationY(w.rnd() * 6.28).scale(new THREE.Vector3(s, s, s));
    m.setPosition(x + (w.rnd() - 0.5) * 0.6, w.bed[cell], z + (w.rnd() - 0.5) * 0.6);
    mesh.setMatrixAt(k, m);
    const t = tiers[Math.floor(w.rnd() * 3)];
    c.setRGB(0.42 * t, 0.7 * t, 0.26 * t);
    mesh.setColorAt(k, c);
    k++;
  }
  mesh.count = k;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

// 같은 속성 구조의 지오메트리를 하나로 합친다(BufferGeometryUtils 없이).
function mergeSimple(list) {
  const pos = [], uv = [], nor = [], idx = [];
  let off = 0;
  for (const g of list) {
    const gi = g.toNonIndexed();
    pos.push(...gi.attributes.position.array);
    uv.push(...gi.attributes.uv.array);
    nor.push(...gi.attributes.normal.array);
    for (let i = 0; i < gi.attributes.position.count; i++) idx.push(off + i);
    off += gi.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(idx);
  return out;
}

// ── 나무: 잎 스프라이트 카드 여러 장, 카드마다 랜덤 회전(G로 고정 0도 비교) ──
// 나무 한 그루의 로컬 구성(카드 위치·랜덤 회전). 실제 그리기는 main.js의 인스턴싱 하나가 맡는다.
export function treeLayout(rnd, cards = 9) {
  const list = [];
  for (let i = 0; i < cards; i++) {
    const a = (i / cards) * Math.PI * 2 + rnd() * 0.5;
    const r = 0.5 + rnd() * 0.5;
    list.push({
      pos: [Math.cos(a) * r, 1.9 + rnd() * 0.9, Math.sin(a) * r],
      rot: rnd() * Math.PI * 2, // 랜덤 회전(Day01 After 기본)
      fixed: 0,                  // G 키: 고정 0도 비교
    });
  }
  return list;
}

// ── 바위: 여러 조각(축소 조각). 파괴 방식 Sink 또는 Perlin Dissolve ──
export function rockFragments(x, y, z, rnd, mat, n = 5) {
  const g = new THREE.Group();
  const frags = [];
  for (let i = 0; i < n; i++) {
    const s = 0.35 + rnd() * 0.45;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 0), mat.clone());
    m.position.set((rnd() - 0.5) * 1.4, s * 0.5, (rnd() - 0.5) * 1.4);
    m.scale.y = 0.7;
    m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    m.userData.v = new THREE.Vector3((rnd() - 0.5), rnd() * 0.7, (rnd() - 0.5));
    frags.push(m); g.add(m);
  }
  g.position.set(x, y, z);
  g.userData.frags = frags;
  g.userData.prog = 0;
  g.userData.state = 'idle';
  return g;
}

// Dissolve: 프로그레스 uniform과 노이즈 임계값으로 자른다, 가장자리는 불씨색(Day01 파괴 연출의 발광 테두리 근사)
export function dissolveMaterial(base) {
  const m = new THREE.MeshLambertMaterial({ color: base });
  m.userData.prog = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uProg = m.userData.prog;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDissolveP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDissolveP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uProg; varying vec3 vDissolveP;
      float h31(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719))) * 43758.5453); }
      float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <opaque_fragment>', `float dn = vnoise(vDissolveP * 5.0) * 0.7 + vnoise(vDissolveP * 13.0) * 0.3;
        if (dn < uProg) discard;
        float edge = 1.0 - smoothstep(0.0, 0.07, dn - uProg);
        outgoingLight += vec3(1.0, 0.45, 0.12) * edge * 1.5 * step(0.001, uProg);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'dissolve';
  return m;
}

// ── 피해 마크: 맞은 자리에 남는 어두운 자국 ──
export function damageMark(x, y, z, rnd) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0x1b140e, transparent: true, opacity: 0.75, depthWrite: false });
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.12 + rnd() * 0.12, 6), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((rnd() - 0.5) * 0.5, 0.03, (rnd() - 0.5) * 0.5);
    g.add(m);
  }
  g.position.set(x, y, z);
  return g;
}

// ── 굴뚝 연기 · 흙먼지 · 물 동심원 (Points / Mesh) ──
export function smokeSystem(count = 60) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) seeds[i] = Math.random();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  const mat = new THREE.PointsMaterial({ color: 0xbfc4c9, size: 1.2, sizeAttenuation: true, transparent: true, opacity: 0.55, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  pts.userData.origin = new THREE.Vector3();
  pts.userData.time = 0;
  return pts;
}

export function updateSmoke(pts, t, origin) {
  const p = pts.geometry.attributes.position;
  const s = pts.geometry.attributes.seed;
  for (let i = 0; i < p.count; i++) {
    const k = (s.getX(i) + t * 0.18) % 1;
    p.setXYZ(i, origin.x + Math.sin(k * 6.28 + i) * (0.2 + k * 1.4), origin.y + k * 4.2, origin.z + Math.cos(k * 4 + i) * 0.4 * k);
  }
  p.needsUpdate = true;
}

export function dustSystem(count = 140) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const vel = new Float32Array(count * 3);
  const life = new Float32Array(count);
  geo.setAttribute('velocity', new THREE.BufferAttribute(vel, 3));
  geo.setAttribute('life', new THREE.BufferAttribute(life, 1));
  const mat = new THREE.PointsMaterial({ color: 0xb98a4f, size: 0.45, transparent: true, opacity: 0.8, depthWrite: false });
  const pts = new THREE.Points(geo, mat);
  pts.userData.next = 0;
  return pts;
}

export function spawnDust(sys, x, y, z) {
  const i = sys.userData.next % sys.geometry.attributes.life.count;
  sys.userData.next++;
  const p = sys.geometry.attributes.position, v = sys.geometry.attributes.velocity, l = sys.geometry.attributes.life;
  p.setXYZ(i, x, y + 0.2, z);
  v.setXYZ(i, (Math.random() - 0.5) * 0.6, 0.6 + Math.random() * 0.6, (Math.random() - 0.5) * 0.6);
  l.setX(i, 1);
}

export function stepDust(sys, dt) {
  const p = sys.geometry.attributes.position, v = sys.geometry.attributes.velocity, l = sys.geometry.attributes.life;
  for (let i = 0; i < l.count; i++) {
    let life = l.getX(i);
    if (life <= 0) { p.setY(i, -999); continue; }
    life = Math.max(0, life - dt * 0.9);
    l.setX(i, life);
    p.setXYZ(i, p.getX(i) + v.getX(i) * dt, p.getY(i) + v.getY(i) * dt, p.getZ(i) + v.getZ(i) * dt);
    v.setY(i, v.getY(i) - dt * 0.8);
  }
  p.needsUpdate = true;
  l.needsUpdate = true;
  sys.material.opacity = 0.8;
}

// 물 동심원: 링 메시를 확대하며 페이드
export function ringPool(scene) {
  const geo = new THREE.RingGeometry(0.2, 0.28, 20);
  geo.rotateX(-Math.PI / 2);
  const rings = [];
  for (let i = 0; i < 24; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xe8f4ff, transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false;
    scene.add(m);
    rings.push({ m, t: 1 });
  }
  return rings;
}

export function spawnRing(rings, x, y, z) {
  const r = rings.find((q) => q.t >= 1) || rings[0];
  r.t = 0;
  r.m.position.set(x, y + 0.05, z);
  r.m.visible = true;
}

export function stepRings(rings, dt) {
  for (const r of rings) {
    if (r.t >= 1) continue;
    r.t = Math.min(1, r.t + dt / 1.2);
    const s = 1 + r.t * 3.5;
    r.m.scale.set(s, 1, s);
    r.m.material.opacity = (1 - r.t) * 0.7;
    if (r.t >= 1) r.m.visible = false;
  }
}

// 물 셰이더: 깊이 반투명, 두 노이즈 거품, 접촉 하이라이트, 정점 파도, 빛 무늬(카우스틱 근사)
export function waterMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float wl; attribute float bed;
      uniform float uTime; uniform float uWave;
      varying float vWl; varying float vBed; varying vec3 vW;
      void main(){
        vWl = wl; vBed = bed;
        vec3 p = position;
        p.y += uWave * (sin(p.x * 0.6 + uTime * 1.4) * 0.5 + sin(p.z * 0.45 - uTime * 1.1) * 0.5) * step(0.0, wl - bed);
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam; uniform float uNight; uniform float uFoamOn;
      varying float vWl; varying float vBed; varying vec3 vW;
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      void main(){
        float depth = vWl - vBed;
        if (depth < 0.02) discard;
        vec3 col = mix(uShallow, uDeep, clamp(depth / 2.2, 0.0, 1.0));
        vec2 q = vW.xz;
        // 거품 1: 얕은 가장자리 / 거품 2: 다른 축척의 노이즈(두 노이즈가 겹쳐 흰 띠가 된다)
        float n1 = vn(q * 1.6 + vec2(uTime * 0.3, -uTime * 0.2));
        float n2 = vn(q * 3.7 - vec2(uTime * 0.5, uTime * 0.1));
        float edge = 1.0 - smoothstep(0.0, 0.45, depth);
        float foam = uFoamOn * edge * smoothstep(0.55, 0.8, n1 * 0.6 + n2 * 0.5);
        // 빛 무늬: 얕은 곳의 가는 선(카우스틱 근사)
        float caus = pow(abs(sin((vn(q * 2.3 + uTime * 0.25) + vn(q * 4.1 - uTime * 0.2)) * 6.28)), 14.0);
        col += uFoam * (caus * 0.35 * (1.0 - smoothstep(0.0, 1.5, depth)));
        col = mix(col, uFoam, foam * 0.9);
        col *= mix(1.0, 0.55, uNight);
        float a = smoothstep(0.02, 0.2, depth) * 0.92;
        gl_FragColor = vec4(col, a);
      }`,
  });
}

// 눈 덮개: 지형 쉐이더에 uSnow 적용(눈 마스크는 정점 속성)
export function terrainMaterial(uniforms) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = uniforms.uSnow;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float snowMask;\nvarying float vSnow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSnow = snowMask;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow;\nvarying float vSnow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95,0.97,0.99), vSnow * uSnow);');
  };
  return m;
}

export const WORLD_SIZE = WORLD.size;
export { PAL };
