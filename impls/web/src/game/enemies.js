import * as THREE from 'three';

// 83번 문서: 적의 종류. 한 종류는 언제나 같은 능력치를 가진다(밤마다 세지지 않는다).
// 밤이 어려워지는 것은 수와 섞임으로만. ether·xp는 처치 하나에 주는 것.
export const ENEMY_TYPES = {
  shade:    { name: '그림자',      hp: 4,    speed: 1.9, dmg: 1,   radius: 0.45, scale: 1,    color: 0x7a1c2c, emissive: 0x3a0610, shape: 'blob',  ether: 0.5,  xp: 1,   pack: 6,  tip: '흔함', desc: '가장 흔한 마물' },
  runner:   { name: '날쌘 그림자', hp: 3,    speed: 3.3, dmg: 1,   radius: 0.35, scale: 0.8,  color: 0xd04848, emissive: 0x501010, shape: 'spike', ether: 0.4,  xp: 1,   pack: 4,  tip: '빠름', desc: '빠르다. 손길을 빠져나가 건물로 간다' },
  swarm:    { name: '떼벌레',      hp: 1.5,  speed: 2.5, dmg: 0.5, radius: 0.3,  scale: 0.55, color: 0x9a3a8a, emissive: 0x3a0a30, shape: 'blob',  ether: 0.15, xp: 0.4, pack: 12, tip: '떼로 옴', desc: '약하지만 한꺼번에 많이 온다' },
  shell:    { name: '껍질 마물',   hp: 40,   speed: 1.5, dmg: 2,   radius: 0.55, scale: 1.15, color: 0x6a7c90, emissive: 0x18202a, shape: 'shell', ether: 1.5,  xp: 4,   pack: 3,  armor: 3, tip: '피해 3 막음', desc: '맞을 때마다 피해 3을 막는다. 센 한 방(망루·심판)에 약하다' },
  hammer:   { name: '망치 마물',   hp: 45,   speed: 1.6, dmg: 6,   radius: 0.6,  scale: 1.25, color: 0xa86a2a, emissive: 0x3a1a04, shape: 'box',   ether: 1.5,  xp: 4,   pack: 2,  hunts: true, tip: '방어 건물부터', desc: '병사를 무시하고 방어 건물부터 부순다' },
  spitter:  { name: '가시 뱉기',   hp: 20,   speed: 1.7, dmg: 2,   radius: 0.45, scale: 1,    color: 0x4aa05a, emissive: 0x0a3010, shape: 'spike', ether: 1,    xp: 3,   pack: 3,  range: 5, tip: '멀리서 쏨', desc: '멀리서 건물에 가시를 뱉는다' },
  splitter: { name: '갈라지는 마물', hp: 35, speed: 1.6, dmg: 2,   radius: 0.6,  scale: 1.2,  color: 0xc060a8, emissive: 0x401030, shape: 'blob',  ether: 1.2,  xp: 3,   pack: 2,  split: 3, tip: '쓰러지면 셋', desc: '쓰러지면 떼벌레 셋으로 갈라진다' },
  wing:     { name: '날개 마물',   hp: 14,   speed: 2.6, dmg: 1.5, radius: 0.4,  scale: 0.95, color: 0xb0a0f0, emissive: 0x302060, shape: 'wing',  ether: 0.6,  xp: 2,   pack: 4,  fly: true, tip: '날아서 넘음', desc: '날아서 산과 목책을 넘는다' },
  rock:     { name: '바위 마물',   hp: 160,  speed: 1.1, dmg: 5,   radius: 0.85, scale: 1.7,  color: 0x6a5a52, emissive: 0x1a120e, shape: 'shell', ether: 4,    xp: 10,  pack: 1,  big: true, armor: 2, tip: '아주 단단함', desc: '느리고 아주 단단하다(피해 2를 막음)' },
  // 88번: 시험 중간의 보스. 멀리서 깨어나 천천히 걸어온다
  giant:    { name: '거인',        hp: 700,  speed: 0.8, dmg: 12,  radius: 1.15, scale: 2.3,  color: 0x5e4a72, emissive: 0x24123a, shape: 'human',   ether: 15,   xp: 15,  pack: 1,  big: true, armor: 3, tip: '보스 · 멀리서 걸어옴', desc: '시험 중간의 보스. 멀리서 깨어나 천천히 걸어온다(피해 3을 막음)' },
  boss:     { name: '우두머리',    hp: 1500, speed: 1.0, dmg: 15,  radius: 1.3,  scale: 2.6,  color: 0x3a1018, emissive: 0x500818, shape: 'blob',  ether: 30,   xp: 30,  pack: 1,  big: true, late: true, armor: 4, tip: '우두머리', desc: '마지막 밤에 나온다(피해 4를 막음)' },
};

// 밤마다 나오는 수(P15 기본). 수가 곧 어려움이다. 늦은 밤일수록 단단한 종류가 섞인다.
export const NIGHT_MIX = [
  { shade: 20 },
  { shade: 26, runner: 10, swarm: 12 },
  { shade: 36, runner: 16, swarm: 36, shell: 6, hammer: 4 },
  { shade: 50, runner: 26, swarm: 60, shell: 16, hammer: 12, spitter: 12, splitter: 10, rock: 3 },
  { shade: 60, runner: 36, swarm: 84, shell: 28, hammer: 22, spitter: 18, splitter: 16, wing: 22, rock: 8 },
  { shade: 80, runner: 48, swarm: 120, shell: 44, hammer: 32, spitter: 28, splitter: 26, wing: 36, rock: 14, boss: 1 },
];

export function mixCount(mix) { return Object.values(mix || {}).reduce((a, b) => a + b, 0); }

export function mixText(mix) {
  return Object.entries(mix || {}).map(([k, v]) => `${ENEMY_TYPES[k].name} ${v}`).join(' · ');
}

// 무리 목록. 큰 적(late)은 뒤쪽에 온다.
export function buildPacks(mix, rng) {
  const packs = [];
  for (const [type, n] of Object.entries(mix || {})) {
    const size = ENEMY_TYPES[type].pack;
    for (let left = n; left > 0; left -= size) packs.push({ type, size: Math.min(size, left), w: rng() + (ENEMY_TYPES[type].late ? 2 : ENEMY_TYPES[type].big ? 0.4 : 0) });
  }
  packs.sort((a, b) => a.w - b.w);
  return packs;
}

// 몸통 모양(밑면이 y=0)
function bodyGeo(shape) {
  let g;
  if (shape === 'spike') { g = new THREE.ConeGeometry(0.42, 1.0, 5); g.translate(0, 0.5, 0); }
  else if (shape === 'shell') { g = new THREE.DodecahedronGeometry(0.5, 0); g.scale(1, 0.85, 1); g.translate(0, 0.45, 0); }
  else if (shape === 'box') { g = new THREE.BoxGeometry(0.8, 0.8, 0.8); g.translate(0, 0.4, 0); }
  else if (shape === 'human') {
    // 거인: 사람 모양(다리 둘·몸통·팔 둘·머리). 키는 1.35쯤
    const part = (w, h, d, x, y, z) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); return b.toNonIndexed(); };
    const parts = [
      part(0.2, 0.55, 0.22, -0.14, 0.275, 0), part(0.2, 0.55, 0.22, 0.14, 0.275, 0), // 다리
      part(0.56, 0.5, 0.3, 0, 0.8, 0), // 몸통
      part(0.16, 0.5, 0.18, -0.38, 0.78, 0.02), part(0.16, 0.5, 0.18, 0.38, 0.78, 0.02), // 팔
      part(0.28, 0.28, 0.28, 0, 1.2, 0.02), // 머리
    ];
    g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) {
      const arrs = parts.map((p) => p.attributes[k].array);
      const out = new Float32Array(arrs.reduce((a, x) => a + x.length, 0));
      let o = 0;
      for (const a of arrs) { out.set(a, o); o += a.length; }
      g.setAttribute(k, new THREE.BufferAttribute(out, parts[0].attributes[k].itemSize));
    }
  }
  else if (shape === 'wing') { g = new THREE.OctahedronGeometry(0.5, 0); g.scale(1.5, 0.45, 0.9); g.translate(0, 1.1, 0); }
  else { g = new THREE.IcosahedronGeometry(0.45, 0); g.translate(0, 0.5, 0); }
  return g;
}

const EYE_Y = { blob: 0.62, spike: 0.55, shell: 0.6, box: 0.6, wing: 1.15, human: 1.23 };
const EYE_Z = { blob: 0.38, spike: 0.3, shell: 0.42, box: 0.41, wing: 0.42, human: 0.17 };

// 적을 종류마다 InstancedMesh 하나로 그린다(수백 마리여도 그리는 횟수는 종류 수만큼).
// 적 객체의 mesh·bar는 화면에 넣지 않는 대리 객체라, 다른 코드가 위치·크기·회전을 바꿔도 그대로 따라 그린다.
export class EnemyView {
  constructor(scene) {
    this.scene = scene;
    this.meshes = {};
    this.m = new THREE.Matrix4();
    this.m2 = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.v = new THREE.Vector3();
    this.s = new THREE.Vector3();
    this.c = new THREE.Color();
    this.white = new THREE.Color(0xffffff);
    this.ice = new THREE.Color(0x7fc8ff);
    this.cap = { eyes: 0, bars: 0 };
  }

  proxy() {
    const mesh = new THREE.Object3D();
    mesh.children.push({ material: { emissive: { set() {} } } }); // 예전 코드(얼림 색)와 맞춤
    return { mesh, bar: new THREE.Object3D() };
  }

  typeMesh(type, need) {
    let im = this.meshes[type];
    if (im && im.userData.cap >= need) return im;
    // 처음부터 넉넉히 잡고, 늘릴 때도 모양·재질을 그대로 써서 셰이더를 다시 만들지 않는다(끊김 방지)
    const cap = Math.max(256, im ? im.userData.cap * 2 : 256, need);
    const T = ENEMY_TYPES[type];
    const geo = im ? im.geometry : bodyGeo(T.shape);
    const mat = im ? im.material : new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: T.emissive, emissiveIntensity: 0.8, roughness: 0.75, flatShading: true });
    if (im) this.scene.remove(im);
    im = new THREE.InstancedMesh(geo, mat, cap);
    im.userData.cap = cap;
    im.frustumCulled = false;
    im.castShadow = true;
    im.count = 0;
    im.setColorAt(0, this.c.set(T.color));
    this.scene.add(im);
    this.meshes[type] = im;
    return im;
  }

  shared(key, need, make) {
    let im = this[key];
    if (im && im.userData.cap >= need) return im;
    const cap = Math.max(1024, im ? im.userData.cap * 2 : 1024, need);
    const old = im;
    if (old) this.scene.remove(old);
    im = make(cap);
    if (old) { im.geometry.dispose(); im.material.dispose(); im.geometry = old.geometry; im.material = old.material; }
    im.userData.cap = cap;
    im.frustumCulled = false;
    im.count = 0;
    this.scene.add(im);
    this[key] = im;
    return im;
  }

  warm() {
    for (const type of Object.keys(ENEMY_TYPES)) this.typeMesh(type, 1);
    this.render([], new THREE.Quaternion());
  }

  // extra: { marks: 망치가 노리는 건물들, spits: 날아가는 가시들, t: 시각 }
  render(enemies, camQ, slowOf, extra = {}) {
    const byType = {};
    for (const e of enemies) (byType[e.type] || (byType[e.type] = [])).push(e);
    // 종류마다 몸통
    for (const type of Object.keys(this.meshes)) if (!byType[type]) this.meshes[type].count = 0;
    let eyeN = 0;
    let barN = 0;
    const eyes = this.shared('eyes', enemies.length * 2, (cap) => new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), new THREE.MeshBasicMaterial({ color: 0xffe0e0 }), cap));
    const bg = this.shared('barBg', enemies.length, (cap) => {
      const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.65, depthTest: false }), cap);
      im.renderOrder = 10;
      return im;
    });
    const fill = this.shared('barFill', enemies.length, (cap) => {
      const geo = new THREE.PlaneGeometry(1, 0.1);
      geo.translate(0.5, 0, 0.001);
      const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xff7a7a, depthTest: false }), cap);
      im.renderOrder = 11;
      return im;
    });
    const shadow = this.shared('shadow', 256, (cap) => {
      const geo = new THREE.CircleGeometry(0.55, 14);
      geo.rotateX(-Math.PI / 2);
      return new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }), cap);
    });
    let shN = 0;
    const t = extra.t || 0;
    for (const [type, list] of Object.entries(byType)) {
      const im = this.typeMesh(type, list.length);
      const T = ENEMY_TYPES[type];
      const base = this.c.set(T.color);
      const ey = EYE_Y[T.shape];
      const ez = EYE_Z[T.shape];
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        const o = e.mesh;
        o.position.x = e.pos.x;
        o.position.z = e.pos.z;
        const gh = extra.h ? extra.h(e.pos.x, e.pos.z) : 0;
        o.position.y = gh;
        if (e.fly) {
          // 날개: 높이 떠서 둥실거리고 땅에 그림자
          o.position.y = gh + 1.4 + Math.sin(t * 4 + i) * 0.25;
          if (shN < shadow.userData.cap) { this.m.compose(this.v.set(e.pos.x, gh + 0.04, e.pos.z), this.q.identity(), this.s.setScalar(e.scale)); shadow.setMatrixAt(shN++, this.m); }
        }
        o.scale.setScalar(e.scale * (1 + 0.2 * e.pulse));
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
        const tint = base.clone();
        const sl = slowOf ? slowOf(e) : 0;
        if (sl > 0) tint.lerp(this.ice, Math.min(0.7, sl * 1.4));
        if (e.pulse > 0) tint.lerp(this.white, e.pulse * 0.6);
        im.setColorAt(i, tint);
        // 눈 둘
        for (const sx of [-0.14, 0.14]) {
          this.m2.makeTranslation(sx, ey, ez);
          this.m.multiplyMatrices(o.matrix, this.m2);
          eyes.setMatrixAt(eyeN++, this.m);
        }
        // 체력 막대(다친 적만)
        if (e.hp < e.maxHp) {
          const w = Math.min(2.6, 0.9 * e.scale);
          const y = (T.shape === 'wing' ? 1.7 : 1.3) * e.scale;
          this.v.set(e.pos.x, y + o.position.y, e.pos.z);
          this.m.compose(this.v, camQ, this.s.set(w + 0.06, 1, 1));
          bg.setMatrixAt(barN, this.m);
          this.m.compose(this.v, camQ, this.s.set(1, 1, 1));
          this.m2.makeTranslation(-w / 2, 0, 0).multiply(new THREE.Matrix4().makeScale(Math.max(0.001, w * Math.max(0, e.hp) / e.maxHp), 1, 1));
          this.m.multiply(this.m2);
          fill.setMatrixAt(barN, this.m);
          barN++;
        }
      }
      im.count = list.length;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
    shadow.count = shN;
    shadow.instanceMatrix.needsUpdate = true;
    // 망치가 노리는 건물 위의 붉은 표시
    const marks = extra.marks || [];
    const mk = this.shared('marks', 64, (cap) => {
      const geo = new THREE.ConeGeometry(0.45, 0.9, 4);
      geo.rotateX(Math.PI);
      return new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xff5a3a }), cap);
    });
    let mN = 0;
    for (const b of marks) {
      if (mN >= mk.userData.cap) break;
      const h = (extra.h ? extra.h(b.pos.x, b.pos.z) : 0) + (b.def?.size?.[1] || 2) + 1.2 + Math.sin(t * 6) * 0.25;
      this.m.compose(this.v.set(b.pos.x, h, b.pos.z), this.q.setFromAxisAngle(this.up || (this.up = new THREE.Vector3(0, 1, 0)), t * 2), this.s.setScalar(1));
      mk.setMatrixAt(mN++, this.m);
    }
    mk.count = mN;
    mk.instanceMatrix.needsUpdate = true;
    // 가시 뱉기의 가시
    const spits = extra.spits || [];
    const sp = this.shared('spits', 128, (cap) => new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: 0x8dff7a }), cap));
    let sN = 0;
    for (const s of spits) {
      if (sN >= sp.userData.cap) break;
      this.m.compose(this.v.set(s.x, s.y + (extra.h ? extra.h(s.x, s.z) : 0), s.z), this.q.identity(), this.s.setScalar(1));
      sp.setMatrixAt(sN++, this.m);
    }
    sp.count = sN;
    sp.instanceMatrix.needsUpdate = true;
    eyes.count = eyeN;
    eyes.instanceMatrix.needsUpdate = true;
    bg.count = barN;
    fill.count = barN;
    bg.instanceMatrix.needsUpdate = true;
    fill.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const im of [...Object.values(this.meshes), this.eyes, this.barBg, this.barFill, this.shadow, this.marks, this.spits]) if (im) { this.scene.remove(im); im.dispose(); }
  }
}
