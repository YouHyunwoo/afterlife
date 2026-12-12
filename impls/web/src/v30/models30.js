import * as THREE from 'three';

// 사람 · 짐승 모양과 걷기 움직임. 팔다리는 관절(빈 그룹)에 매달아 흔든다.
const SKIN = 0xe8d0b4;

function limb(len, rTop, rBot, mat, y) {
  const pivot = new THREE.Group();
  pivot.position.y = y;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, 7), mat);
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

// 사람: 몸통 · 머리 · 두건 · 팔 둘 · 다리 둘
export function personModel(color, h = 1.6, cloak = null) {
  const g = new THREE.Group();
  const k = h / 1.6;
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
  const dark = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.5), roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.6 });
  const rig = new THREE.Group();
  g.add(rig);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.3 * k, 0.36 * k, 0.72 * k, 9), mat);
  torso.position.y = 1.06 * k;
  torso.castShadow = true;
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.365 * k, 0.37 * k, 0.09 * k, 9), new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 }));
  belt.position.y = 0.76 * k;
  const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * k, 0.3 * k, 0.24 * k, 9), dark);
  hips.position.y = 0.62 * k;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25 * k, 14, 11), skin);
  head.position.y = 1.66 * k;
  head.castShadow = true;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.265 * k, 12, 9, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: 0.9 }));
  hair.position.y = 1.7 * k;
  hair.rotation.x = -0.25;
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x1a1414 });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035 * k, 6, 5), eyeM);
    eye.position.set(sx * 0.09 * k, 1.68 * k, 0.22 * k);
    rig.add(eye);
  }
  rig.add(torso, belt, hips, head, hair);
  const armL = limb(0.62 * k, 0.085 * k, 0.07 * k, mat, 1.38 * k);
  armL.position.x = -0.38 * k;
  const armR = limb(0.62 * k, 0.085 * k, 0.07 * k, mat, 1.38 * k);
  armR.position.x = 0.38 * k;
  for (const a of [armL, armR]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.075 * k, 8, 6), skin);
    hand.position.y = -0.64 * k;
    a.add(hand);
  }
  const legL = limb(0.6 * k, 0.11 * k, 0.09 * k, dark, 0.62 * k);
  legL.position.x = -0.15 * k;
  const legR = limb(0.6 * k, 0.11 * k, 0.09 * k, dark, 0.62 * k);
  legR.position.x = 0.15 * k;
  for (const l of [legL, legR]) {
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17 * k, 0.12 * k, 0.28 * k), new THREE.MeshStandardMaterial({ color: 0x2a1e16, roughness: 0.9 }));
    boot.position.set(0, -0.6 * k, 0.05 * k);
    l.add(boot);
  }
  rig.add(armL, armR, legL, legR);
  if (cloak != null) {
    const cm = new THREE.MeshStandardMaterial({ color: cloak, roughness: 0.92, side: THREE.DoubleSide });
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.34 * k, 0.56 * k, 1.0 * k, 12, 1, true, Math.PI * 0.62, Math.PI * 0.76), cm);
    c.position.y = 0.98 * k;
    c.rotation.y = Math.PI;
    c.castShadow = true;
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.3 * k, 12, 9, Math.PI * 0.3, Math.PI * 1.4, 0, Math.PI * 0.62), cm);
    hood.position.y = 1.64 * k;
    hood.rotation.y = Math.PI;
    rig.add(c, hood);
    g.userData.cloak = c;
  }
  g.add(shadowDisc(0.5 * k));
  g.userData.body = torso;
  g.userData.mat = mat;
  g.userData.rig = rig;
  g.userData.limbs = { kind: 'biped', armL, armR, legL, legR, phase: Math.random() * 6 };
  return g;
}

// 늑대 · 늑대왕
export function wolfModel(color = 0x8a8f99, alpha = false) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true });
  const belly = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).lerp(new THREE.Color(0xd8d0c0), 0.35), roughness: 0.9, flatShading: true });
  const rig = new THREE.Group();
  g.add(rig);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.55, 1.25), mat);
  body.position.y = 0.78;
  body.castShadow = true;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.66, 0.5), mat);
  chest.position.set(0, 0.84, 0.48);
  chest.castShadow = true;
  const under = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 1.0), belly);
  under.position.set(0, 0.5, 0.05);
  const headG = new THREE.Group();
  headG.position.set(0, 1.05, 0.82);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.42), mat);
  head.castShadow = true;
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.34), belly);
  snout.position.set(0, -0.06, 0.34);
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.06), new THREE.MeshBasicMaterial({ color: 0x111111 }));
  nose.position.set(0, -0.01, 0.52);
  headG.add(head, snout, nose);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 4), mat);
    ear.position.set(sx * 0.13, 0.27, -0.05);
    headG.add(ear);
  }
  const eyeM = new THREE.MeshBasicMaterial({ color: alpha ? 0xffb030 : 0xffd040 });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), eyeM);
    eye.position.set(sx * 0.12, 0.06, 0.21);
    headG.add(eye);
  }
  const tail = new THREE.Group();
  tail.position.set(0, 0.95, -0.62);
  const tm = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.7, 5), mat);
  tm.rotation.x = -Math.PI / 2 - 0.5;
  tm.position.set(0, -0.15, -0.3);
  tail.add(tm);
  rig.add(body, chest, under, headG, tail);
  if (alpha) {
    const maneM = new THREE.MeshStandardMaterial({ color: 0x1e1e26, roughness: 0.9, flatShading: true });
    for (let i = 0; i < 7; i++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 4), maneM);
      sp.position.set(0, 1.12 + Math.sin(i) * 0.04, 0.55 - i * 0.18);
      sp.rotation.x = -0.6;
      rig.add(sp);
    }
    const scar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.02), new THREE.MeshBasicMaterial({ color: 0xaa3030 }));
    scar.position.set(0.12, 0.06, 0.215);
    headG.add(scar);
  }
  const legs = [];
  for (const [lx, lz] of [[-0.22, 0.45], [0.22, 0.45], [-0.22, -0.45], [0.22, -0.45]]) {
    const l = limb(0.55, 0.08, 0.06, mat, 0.58);
    l.position.x = lx; l.position.z = lz;
    rig.add(l);
    legs.push(l);
  }
  g.add(shadowDisc(0.75));
  g.userData.mat = mat;
  g.userData.rig = rig;
  g.userData.eyeM = eyeM;
  g.userData.limbs = { kind: 'quad', legs, tail, head: headG, phase: Math.random() * 6 };
  return g;
}

// 고블린: 작고 굽은 몸, 큰 머리와 귀, 몽둥이
export function goblinModel(color = 0x5d8f3a) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true });
  const rag = new THREE.MeshStandardMaterial({ color: 0x5a4a32, roughness: 1, flatShading: true });
  const rig = new THREE.Group();
  g.add(rig);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.6, 8), rag);
  torso.position.y = 0.8;
  torso.rotation.x = 0.25;
  torso.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), mat);
  head.position.set(0, 1.28, 0.12);
  head.scale.set(1, 0.9, 1);
  head.castShadow = true;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.26, 5), mat);
  nose.position.set(0, 1.24, 0.46);
  nose.rotation.x = Math.PI / 2;
  rig.add(torso, head, nose);
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.5, 4), mat);
    ear.position.set(sx * 0.38, 1.36, 0.05);
    ear.rotation.z = sx * -1.2;
    rig.add(ear);
  }
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffe14a });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), eyeM);
    eye.position.set(sx * 0.13, 1.33, 0.4);
    rig.add(eye);
  }
  const armL = limb(0.55, 0.07, 0.06, mat, 1.0);
  armL.position.x = -0.34;
  const armR = limb(0.55, 0.07, 0.06, mat, 1.0);
  armR.position.x = 0.34;
  const club = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.13, 0.8, 6), new THREE.MeshStandardMaterial({ color: 0x5a3e24, roughness: 1, flatShading: true }));
  club.position.set(0, -0.6, 0.3);
  club.rotation.x = Math.PI / 2 - 0.3;
  armR.add(club);
  const legL = limb(0.48, 0.09, 0.07, mat, 0.52);
  legL.position.x = -0.14;
  const legR = limb(0.48, 0.09, 0.07, mat, 0.52);
  legR.position.x = 0.14;
  rig.add(armL, armR, legL, legR);
  g.add(shadowDisc(0.5));
  g.userData.mat = mat;
  g.userData.rig = rig;
  g.userData.eyeM = eyeM;
  g.userData.limbs = { kind: 'biped', armL, armR, legL, legR, phase: Math.random() * 6, hunch: 0.2 };
  return g;
}

// 사슴
export function deerModel() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x9a6a3a, roughness: 0.9, flatShading: true });
  const pale = new THREE.MeshStandardMaterial({ color: 0xe8dcc0, roughness: 0.9, flatShading: true });
  const rig = new THREE.Group();
  g.add(rig);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 1.15), mat);
  body.position.y = 0.95;
  body.castShadow = true;
  const neck = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.24), mat);
  neck.position.set(0, 1.35, 0.5);
  neck.rotation.x = 0.35;
  const headG = new THREE.Group();
  headG.position.set(0, 1.68, 0.68);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.4), mat);
  head.position.z = 0.08;
  headG.add(head);
  for (const sx of [-1, 1]) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.5, 4), pale);
    ant.position.set(sx * 0.1, 0.32, -0.02);
    ant.rotation.z = sx * -0.45;
    const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.22, 4), pale);
    prong.position.set(sx * 0.2, 0.48, 0.05);
    prong.rotation.set(0.6, 0, sx * -0.2);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 4), mat);
    ear.position.set(sx * 0.13, 0.12, -0.08);
    ear.rotation.z = sx * -1.0;
    headG.add(ant, prong, ear);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.08), pale);
  tail.position.set(0, 1.1, -0.6);
  rig.add(body, neck, headG, tail);
  const legs = [];
  for (const [lx, lz] of [[-0.17, 0.42], [0.17, 0.42], [-0.17, -0.42], [0.17, -0.42]]) {
    const l = limb(0.72, 0.06, 0.045, mat, 0.75);
    l.position.x = lx; l.position.z = lz;
    rig.add(l);
    legs.push(l);
  }
  g.add(shadowDisc(0.6));
  g.userData.mat = mat;
  g.userData.rig = rig;
  g.userData.limbs = { kind: 'quad', legs, head: headG, phase: Math.random() * 6 };
  return g;
}

// 쓰러진 짐승(먹이)
export function carcassModel(color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true });
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 1.1), mat);
  b.position.y = 0.22;
  b.rotation.z = Math.PI / 2;
  const blood = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16), new THREE.MeshBasicMaterial({ color: 0x5a1010, transparent: true, opacity: 0.7, depthWrite: false }));
  blood.rotation.x = -Math.PI / 2;
  blood.position.y = 0.03;
  g.add(b, blood);
  return g;
}

// 걷기 · 뛰기 · 공격 움직임. sp는 이번 프레임 속력(m/s)
export function animate(g, sp, dt, extra = {}) {
  const L = g.userData.limbs;
  if (!L) return;
  const run = Math.min(1.4, sp / 4.5);
  L.phase += dt * (4 + sp * 2.1);
  const sw = Math.sin(L.phase) * 0.75 * run;
  if (L.kind === 'biped') {
    L.legL.rotation.x = sw;
    L.legR.rotation.x = -sw;
    const swing = extra.attack ? 0 : -sw * 0.8;
    L.armL.rotation.x = swing + (extra.carry ? -0.6 : 0);
    L.armR.rotation.x = extra.attack != null ? -2.2 + extra.attack * 3 : -swing + (extra.work ? -0.5 + Math.sin(L.phase * 2.2) * 0.9 : 0);
    if (g.userData.rig) g.userData.rig.rotation.x = (L.hunch || 0) + run * 0.08 + (extra.crouch ? 0.45 : 0);
    if (extra.crouch) { L.armR.rotation.x = -2.4; L.armL.rotation.x = -0.8; }
  } else {
    const [fl, fr, bl, br] = L.legs;
    fl.rotation.x = sw; br.rotation.x = sw;
    fr.rotation.x = -sw; bl.rotation.x = -sw;
    if (L.tail) L.tail.rotation.x = 0.25 + Math.sin(L.phase * 0.5) * 0.15 + (extra.alert ? 0.6 : 0);
    if (L.head) L.head.rotation.x = extra.eat ? 0.9 + Math.sin(L.phase * 3) * 0.12 : extra.alert ? -0.25 : Math.sin(L.phase) * 0.04 * run;
    if (g.userData.rig) {
      g.userData.rig.rotation.x = extra.crouch ? 0.18 : 0;
      g.userData.rig.position.y = extra.crouch ? -0.12 : 0;
      g.userData.rig.rotation.z = extra.sleep ? Math.PI / 2.2 : 0;
      if (extra.sleep) g.userData.rig.position.y = -0.35;
    }
  }
}
