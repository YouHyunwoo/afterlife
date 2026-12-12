import * as THREE from 'three';

// P31 모양: 멧돼지 · 바위 도마뱀 · 늪 두꺼비 · 잿비늘 · 잿빛 포식자, 그리고 캠프·모닥불·흔적.
// 마물은 어떤 고기가 나올지 보이는 읽기 쉬운 실루엣(R11). 움직임은 models30의 animate(quad)를 그대로 쓴다.

function limb(len, rTop, rBot, mat, y) {
  const pivot = new THREE.Group();
  pivot.position.y = y;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 6), mat);
  m.position.y = -len / 2;
  m.castShadow = true;
  pivot.add(m);
  return pivot;
}

function shadowDisc(r) {
  const s = new THREE.Mesh(new THREE.CircleGeometry(r, 18), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
  s.rotation.x = -Math.PI / 2;
  s.position.y = 0.03;
  return s;
}

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...o });

function quadRig(g, mat, legPos, legLen, legY, legR = 0.08) {
  const rig = new THREE.Group();
  g.add(rig);
  const legs = [];
  for (const [lx, lz] of legPos) {
    const l = limb(legLen, legR, legR * 0.75, mat, legY);
    l.position.x = lx; l.position.z = lz;
    rig.add(l);
    legs.push(l);
  }
  return { rig, legs };
}

// 멧돼지: 낮고 두툼한 몸, 등 갈기, 엄니
export function boarModel(color = 0x6a4a34) {
  const g = new THREE.Group();
  const mat = std(color);
  const dark = std(new THREE.Color(color).multiplyScalar(0.55).getHex());
  const { rig, legs } = quadRig(g, dark, [[-0.25, 0.42], [0.25, 0.42], [-0.25, -0.45], [0.25, -0.45]], 0.42, 0.45, 0.1);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.7, 1.3), mat);
  body.position.y = 0.78;
  body.castShadow = true;
  const hump = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.3, 0.6), mat);
  hump.position.set(0, 1.18, 0.25);
  const headG = new THREE.Group();
  headG.position.set(0, 0.8, 0.78);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 0.5), mat);
  head.castShadow = true;
  const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.22, 8), std(0xc89a8a));
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, -0.06, 0.34);
  headG.add(head, snout);
  const tuskM = std(0xf0e6cc, { flatShading: false, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.32, 5), tuskM);
    tusk.position.set(sx * 0.2, -0.12, 0.32);
    tusk.rotation.x = -0.6;
    headG.add(tusk);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.2, 4), dark);
    ear.position.set(sx * 0.2, 0.3, -0.1);
    headG.add(ear);
  }
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xff8040 });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), eyeM);
    eye.position.set(sx * 0.17, 0.08, 0.26);
    headG.add(eye);
  }
  const maneM = std(0x2a1e16);
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 4), maneM);
    sp.position.set(0, 1.32, 0.55 - i * 0.2);
    sp.rotation.x = -0.5;
    rig.add(sp);
  }
  const tail = new THREE.Group();
  tail.position.set(0, 0.95, -0.66);
  const tm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.02, 0.3, 4), dark);
  tm.position.y = -0.12;
  tail.add(tm);
  rig.add(body, hump, headG, tail);
  g.add(shadowDisc(0.85));
  g.userData.mat = mat;
  g.userData.rig = rig;
  g.userData.eyeM = eyeM;
  g.userData.limbs = { kind: 'quad', legs, tail, head: headG, phase: Math.random() * 6 };
  return g;
}

// 바위 도마뱀: 납작하고 긴 몸, 굵은 꼬리, 등에 돌 비늘
export function lizardModel(color = 0x6a8a5a, ash = false) {
  const g = new THREE.Group();
  const mat = std(color);
  const belly = std(new THREE.Color(color).lerp(new THREE.Color(0xe8dcb0), 0.45).getHex());
  const { rig, legs } = quadRig(g, mat, [[-0.38, 0.4], [0.38, 0.4], [-0.38, -0.35], [0.38, -0.35]], 0.32, 0.32, 0.08);
  for (const l of legs) l.rotation.z = l.position.x > 0 ? -0.6 : 0.6;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 1.3), mat);
  body.position.y = 0.42;
  body.castShadow = true;
  const under = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 1.15), belly);
  under.position.y = 0.26;
  const headG = new THREE.Group();
  headG.position.set(0, 0.46, 0.78);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.26, 0.5), mat);
  head.castShadow = true;
  head.position.z = 0.12;
  headG.add(head);
  const eyeM = new THREE.MeshBasicMaterial({ color: ash ? 0xd8b0ff : 0xffe060 });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), eyeM);
    eye.position.set(sx * 0.17, 0.1, 0.2);
    headG.add(eye);
  }
  const tail = new THREE.Group();
  tail.position.set(0, 0.42, -0.62);
  const tm = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.3, 6), mat);
  tm.rotation.x = -Math.PI / 2;
  tm.position.set(0, -0.08, -0.6);
  tm.castShadow = true;
  tail.add(tm);
  const plateM = std(ash ? 0x8a8094 : 0x8a867c);
  for (let i = 0; i < 6; i++) {
    const pl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11 + (i % 2) * 0.03, 0), plateM);
    pl.position.set(0, 0.64, 0.5 - i * 0.22);
    rig.add(pl);
  }
  if (ash) {
    // 잿비늘: 등에 연보라로 빛나는 잿빛 가시
    const glow = new THREE.MeshStandardMaterial({ color: 0x8a6ad0, emissive: 0x6a3ad0, emissiveIntensity: 1.2, flatShading: true });
    for (let i = 0; i < 5; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.45, 4), glow);
      sp.position.set(0, 0.8, 0.45 - i * 0.24);
      rig.add(sp);
    }
  }
  rig.add(body, under, headG, tail);
  g.add(shadowDisc(0.75));
  g.userData.mat = mat;
  g.userData.rig = rig;
  g.userData.eyeM = eyeM;
  g.userData.limbs = { kind: 'quad', legs, tail, head: headG, phase: Math.random() * 6 };
  return g;
}

// 늪 두꺼비: 둥근 몸, 접힌 뒷다리, 부푼 목
export function toadModel(color = 0x7a9a3a) {
  const g = new THREE.Group();
  const mat = std(color);
  const belly = std(0xe0d890);
  const spotM = std(0x3a4a1a);
  const { rig, legs } = quadRig(g, mat, [[-0.3, 0.32], [0.3, 0.32], [-0.36, -0.25], [0.36, -0.25]], 0.3, 0.3, 0.1);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), mat);
  body.scale.set(1, 0.7, 1.1);
  body.position.y = 0.52;
  body.castShadow = true;
  const throat = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), belly);
  throat.position.set(0, 0.38, 0.38);
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), spotM);
    sp.position.set((Math.random() - 0.5) * 0.6, 0.85, (Math.random() - 0.5) * 0.6);
    rig.add(sp);
  }
  const headG = new THREE.Group();
  headG.position.set(0, 0.62, 0.42);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffd040 });
  for (const sx of [-1, 1]) {
    const bump = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mat);
    bump.position.set(sx * 0.2, 0.12, 0);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), eyeM);
    eye.position.set(sx * 0.22, 0.16, 0.08);
    headG.add(bump, eye);
  }
  rig.add(body, throat, headG);
  g.add(shadowDisc(0.6));
  g.userData.mat = mat;
  g.userData.rig = rig;
  g.userData.eyeM = eyeM;
  g.userData.limbs = { kind: 'quad', legs, head: headG, phase: Math.random() * 6 };
  return g;
}

// 잿빛 포식자(보스): 큰 네발 짐승, 등에 재 가시, 가슴에 붉은 심장(숨은 약점)
export function bossModel() {
  const g = new THREE.Group();
  const mat = std(0x3a3440);
  const ashM = new THREE.MeshStandardMaterial({ color: 0x8a8090, emissive: 0x2a1a3a, roughness: 0.9, flatShading: true });
  const { rig, legs } = quadRig(g, mat, [[-0.55, 0.7], [0.55, 0.7], [-0.6, -0.7], [0.6, -0.7]], 1.0, 1.05, 0.2);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 2.4), mat);
  body.position.y = 1.55;
  body.castShadow = true;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.4, 1.0), mat);
  chest.position.set(0, 1.7, 0.95);
  chest.castShadow = true;
  const heartM = new THREE.MeshStandardMaterial({ color: 0xff3020, emissive: 0xff2010, emissiveIntensity: 0.0, roughness: 0.4 });
  const heart = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), heartM);
  heart.position.set(0, 1.35, 1.48);
  const headG = new THREE.Group();
  headG.position.set(0, 2.0, 1.65);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.75, 0.9), mat);
  head.castShadow = true;
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.25, 0.8), ashM);
  jaw.position.set(0, -0.42, 0.2);
  headG.add(head, jaw);
  const toothM = std(0xe8e0d0);
  for (let i = -2; i <= 2; i++) {
    const t = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 4), toothM);
    t.position.set(i * 0.14, -0.3, 0.58);
    t.rotation.x = Math.PI;
    headG.add(t);
  }
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xd8b0ff });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), eyeM);
    eye.position.set(sx * 0.26, 0.12, 0.46);
    headG.add(eye);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.7, 5), ashM);
    horn.position.set(sx * 0.34, 0.5, -0.1);
    horn.rotation.set(-0.6, 0, sx * -0.4);
    headG.add(horn);
  }
  for (let i = 0; i < 9; i++) {
    const sp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.8 + (i % 3) * 0.2, 5), ashM);
    sp.position.set((i % 2 ? 0.25 : -0.25), 2.3, 1.0 - i * 0.28);
    sp.rotation.x = -0.5;
    rig.add(sp);
  }
  const tail = new THREE.Group();
  tail.position.set(0, 1.6, -1.2);
  const tm = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.8, 6), mat);
  tm.rotation.x = -Math.PI / 2 - 0.3;
  tm.position.set(0, -0.3, -0.8);
  tail.add(tm);
  rig.add(body, chest, heart, headG, tail);
  g.add(shadowDisc(1.8));
  g.userData.mat = mat;
  g.userData.rig = rig;
  g.userData.eyeM = eyeM;
  g.userData.heart = heart;
  g.userData.limbs = { kind: 'quad', legs, tail, head: headG, phase: Math.random() * 6 };
  return g;
}

// 모닥불: 돌 고리 · 장작 · 불꽃 두 겹(빛은 엔진이 따로 붙인다)
export function campfireModel() {
  const g = new THREE.Group();
  const stoneM = std(0x6a6560);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), stoneM);
    st.position.set(Math.cos(a) * 0.62, 0.12, Math.sin(a) * 0.62);
    st.rotation.set(a, a * 2, 0);
    st.castShadow = true;
    g.add(st);
  }
  const logM = std(0x3e2a1c);
  for (let i = 0; i < 3; i++) {
    const lg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.9, 6), logM);
    lg.rotation.z = Math.PI / 2;
    lg.rotation.y = (i / 3) * Math.PI;
    lg.position.y = 0.12;
    g.add(lg);
  }
  const fm = new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const fc = new THREE.MeshBasicMaterial({ color: 0xffe3a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.95, 10, 1, true), fm);
  f1.position.y = 0.6;
  const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.6, 8, 1, true), fc);
  f2.position.y = 0.48;
  g.add(f1, f2);
  g.userData.flames = [f1, f2];
  return g;
}

// 고기 꼬치(요리 중 불 위에서 돈다)
export function skewerModel(color = 0xc8704a) {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 5), std(0x8a6a42));
  stick.rotation.z = Math.PI / 2;
  const meatM = new THREE.MeshStandardMaterial({ color, roughness: 0.55, emissive: 0x3a1004, emissiveIntensity: 0.5, flatShading: true });
  const meat = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), meatM);
  const meat2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), meatM);
  meat2.position.x = 0.3;
  g.add(stick, meat, meat2);
  g.userData.meatM = meatM;
  return g;
}

// 첫 캠프: 모험 중 지내던 굴(바위 둔덕 · 어두운 입구 · 짚더미 · 걸어 둔 고기)
export function caveModel() {
  const g = new THREE.Group();
  const rockM = std(0x5a5650);
  for (let i = 0; i < 13; i++) {
    const a = Math.PI * 0.05 + (i / 12) * Math.PI * 0.9;
    const rk = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1 + Math.random() * 0.8, 0), rockM);
    rk.position.set(Math.cos(a) * 3.2, 0.6 + Math.sin(a) * 1.4, -Math.sin(a) * 1.6);
    rk.castShadow = true;
    rk.receiveShadow = true;
    g.add(rk);
  }
  const top = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2, 0), rockM);
  top.position.set(0, 2.4, -1.2);
  top.scale.set(1.5, 0.8, 1);
  top.castShadow = true;
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(1.25, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x0a0808 }));
  mouth.position.set(0, 0.05, -0.15);
  const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.25, 10), std(0xc8a860));
  straw.position.set(1.8, 0.12, 0.8);
  const rack = new THREE.Group();
  const poleM = std(0x5a4030);
  for (const sx of [-0.6, 0.6]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 5), poleM);
    p.position.set(sx, 0.8, 0);
    rack.add(p);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 5), poleM);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 1.5;
  rack.add(bar);
  const hangM = std(0x9a4a3a);
  for (let i = 0; i < 3; i++) {
    const meat = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.1), hangM);
    meat.position.set(-0.4 + i * 0.4, 1.2, 0);
    rack.add(meat);
  }
  rack.position.set(-2.0, 0, 1.0);
  g.add(top, mouth, straw, rack);
  return g;
}

// 무너진 망루(지역 2 캠프): 돌 기둥 · 부서진 벽 · 깃발
export function towerModel() {
  const g = new THREE.Group();
  const stoneM = std(0x8a8478);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 3.2, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0x8a8478, roughness: 0.95, flatShading: true, side: THREE.DoubleSide }));
  base.position.set(0, 1.6, -2.4);
  base.castShadow = true;
  g.add(base);
  for (let i = 0; i < 7; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.6 + Math.random() * 0.5, 0.4, 0.5), stoneM);
    b.position.set(-2.5 + Math.random() * 5, 0.2, -0.8 + Math.random() * 1.6);
    b.rotation.y = Math.random() * 3;
    b.castShadow = true;
    g.add(b);
  }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 5), std(0x5a4030));
  pole.position.set(1.2, 3.8, -2.4);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.5), new THREE.MeshStandardMaterial({ color: 0x8a2a2a, side: THREE.DoubleSide, roughness: 1 }));
  flag.position.set(1.65, 4.6, -2.4);
  g.add(pole, flag);
  g.userData.flag = flag;
  return g;
}

// 늪가 오두막(보스 앞 캠프)
export function hutModel() {
  const g = new THREE.Group();
  const wallM = std(0x6a5038);
  const roofM = std(0x4a5a3a);
  const walls = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.6, 2.2), wallM);
  walls.position.set(0, 0.8 + 0.4, -2.6);
  walls.castShadow = true;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.3, 1.3, 4), roofM);
  roof.position.set(0, 2.65, -2.6);
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  for (const [x, z] of [[-1.2, -1.6], [1.2, -1.6], [-1.2, -3.6], [1.2, -3.6]]) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 5), wallM);
    st.position.set(x, 0.4, z);
    g.add(st);
  }
  g.add(walls, roof);
  return g;
}

// 불탄 마을 터(단서): 그을린 기둥 · 무너진 지붕 · 긁힌 자국
export function ruinsModel() {
  const g = new THREE.Group();
  const charM = std(0x2a2420);
  const wallM = std(0x5a5048);
  for (let i = 0; i < 9; i++) {
    const h = 0.8 + Math.random() * 2.4;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, h, 0.28), charM);
    post.position.set(-4 + (i % 3) * 4 + Math.random(), h / 2, -3 + Math.floor(i / 3) * 3 + Math.random());
    post.rotation.z = (Math.random() - 0.5) * 0.4;
    post.castShadow = true;
    g.add(post);
  }
  for (let i = 0; i < 5; i++) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(2 + Math.random() * 1.5, 0.6 + Math.random() * 0.8, 0.3), wallM);
    w.position.set(-3.5 + Math.random() * 7, 0.4, -3 + Math.random() * 6);
    w.rotation.y = Math.random() * 3;
    w.castShadow = true;
    g.add(w);
  }
  const ash = new THREE.Mesh(new THREE.CircleGeometry(5.5, 24), new THREE.MeshBasicMaterial({ color: 0x1e1a1c, transparent: true, opacity: 0.55, depthWrite: false }));
  ash.rotation.x = -Math.PI / 2;
  ash.position.y = 0.04;
  // 긁힌 자국: 큰 기둥 하나에 깊게 패인 세 줄
  const big = new THREE.Mesh(new THREE.BoxGeometry(0.5, 4.2, 0.5), charM);
  big.position.set(0.4, 2.1, 0.2);
  big.castShadow = true;
  const clawM = new THREE.MeshBasicMaterial({ color: 0xb59cf0 });
  for (let i = -1; i <= 1; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.2, 0.52), clawM);
    c.position.set(0.4 + i * 0.12, 3.2, 0.2);
    c.rotation.z = 0.3;
    g.add(c);
  }
  g.add(ash, big);
  return g;
}

// 잿빛 알(단서)
export function eggsModel() {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x8a8094, emissive: 0x3a2a5a, emissiveIntensity: 0.5, roughness: 0.6 });
  for (let i = 0; i < 4; i++) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), m);
    e.scale.set(1, 1.3, 1);
    e.position.set((i % 2) * 0.4 - 0.2, 0.26, Math.floor(i / 2) * 0.4 - 0.2);
    e.castShadow = true;
    g.add(e);
  }
  const nest = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.14, 6, 14), std(0x6a5a3a));
  nest.rotation.x = Math.PI / 2;
  nest.position.y = 0.1;
  g.add(nest);
  return g;
}

// 부드러운 구름 결(잿빛 장막·냄새)
export function softTexture(inner = 'rgba(255,255,255,0.9)') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, inner);
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
