import * as THREE from 'three';

// P18 로우폴리 모델: 사람 모양(모험가·시민·마물), 늑대, 중세 건물, 던전 입구, 던전 안.

const matCache = new Map();
export function mat(color, extra) {
  const key = extra ? null : color;
  if (key != null && matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...(extra || {}) });
  if (key != null) matCache.set(key, m);
  return m;
}

// 밤에 빛나는 창(여관·교회·회관). 밤 정도에 따라 한꺼번에 밝기를 바꾼다.
export const windowMat = new THREE.MeshStandardMaterial({ color: 0x302010, emissive: 0xffc070, emissiveIntensity: 0.1 });
export const holyMat = new THREE.MeshStandardMaterial({ color: 0x404050, emissive: 0xbfe0ff, emissiveIntensity: 0.1 });

function shadow(o) {
  o.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return o;
}

function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  return b;
}

function roof(w, d, h, m, y) {
  // 맞배지붕: 삼각기둥
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(0, h); shape.lineTo(-w / 2, 0);
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  g.translate(0, 0, -d / 2);
  const r = new THREE.Mesh(g, m);
  r.position.y = y;
  return r;
}

// ---------- 사람 모양 ----------
// 다리·팔은 엉덩이·어깨를 축으로 돌려 걷기와 휘두르기를 절차적으로 만든다.
export function humanoid(o) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const skin = mat(o.skin ?? 0xe0b090);
  const shirt = mat(o.shirt ?? 0x777777);
  const pants = mat(o.pants ?? 0x444444);
  const legGeo = [0.22, 0.6, 0.24];
  const mkLimb = (x, y, w, h, d, m) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    pivot.add(box(w, h, d, m, 0, -h / 2, 0));
    body.add(pivot);
    return pivot;
  };
  const lLeg = mkLimb(-0.13, 0.6, ...legGeo, pants);
  const rLeg = mkLimb(0.13, 0.6, ...legGeo, pants);
  body.add(box(0.56, 0.6, 0.32, shirt, 0, 0.9, 0));
  const lArm = mkLimb(-0.36, 1.15, 0.16, 0.55, 0.18, shirt);
  const rArm = mkLimb(0.36, 1.15, 0.16, 0.55, 0.18, shirt);
  const head = box(0.36, 0.36, 0.34, skin, 0, 1.4, 0);
  body.add(head);
  // 얼굴 방향 표시(눈)
  const eyeM = mat(0x111111);
  head.add(box(0.06, 0.06, 0.02, eyeM, -0.08, 0.03, 0.18), box(0.06, 0.06, 0.02, eyeM, 0.08, 0.03, 0.18));
  if (o.hat === 'hood') body.add(box(0.42, 0.24, 0.4, mat(o.hatColor ?? 0x2f5f2a), 0, 1.6, -0.02));
  if (o.hat === 'helm') body.add(box(0.42, 0.22, 0.4, mat(0x9aa2ae), 0, 1.6, 0));
  if (o.hat === 'crown') {
    const c = box(0.44, 0.14, 0.42, mat(0xffc840, { emissive: 0x553300, emissiveIntensity: 0.5 }), 0, 1.64, 0);
    body.add(c);
  }
  // 무기: 오른팔 끝에 붙인다
  const hand = new THREE.Group();
  hand.position.y = -0.55;
  rArm.add(hand);
  const wpnMat = mat(o.weaponColor ?? 0x9aa2ae);
  const wood = mat(0x7a5432);
  let weapon = null;
  if (o.weapon === 'sword') { weapon = box(0.08, 0.8, 0.06, wpnMat, 0, -0.3, 0.12); weapon.rotation.x = Math.PI / 2.4; }
  if (o.weapon === 'club') { weapon = box(0.16, 0.7, 0.16, wood, 0, -0.25, 0.12); weapon.rotation.x = Math.PI / 2.4; }
  if (o.weapon === 'axe') {
    weapon = new THREE.Group();
    weapon.add(box(0.08, 1.0, 0.08, wood, 0, -0.35, 0), box(0.4, 0.3, 0.06, wpnMat, 0.15, -0.75, 0));
    weapon.rotation.x = Math.PI / 2.4; weapon.position.z = 0.12;
  }
  if (o.weapon === 'staff') weapon = box(0.07, 1.4, 0.07, wood, 0, 0.1, 0.1);
  if (o.weapon === 'bow') {
    weapon = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.035, 4, 10, Math.PI), wood);
    weapon.rotation.z = Math.PI / 2; weapon.position.set(0, 0, 0.14);
  }
  if (weapon) hand.add(weapon);
  if (o.weapon === 'shield') {
    hand.add(box(0.08, 0.7, 0.06, wpnMat, 0, -0.25, 0.12));
    hand.children[hand.children.length - 1].rotation.x = Math.PI / 2.4;
    const sh = box(0.08, 0.55, 0.45, mat(o.shieldColor ?? 0x6a4a2a), -0.08, -0.35, 0);
    lArm.add(sh);
  }
  if (o.weapon === 'staff') {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), mat(0xfff0b0, { emissive: 0xffe080, emissiveIntensity: 0.8 }));
    orb.position.y = 0.8;
    weapon.add(orb);
  }
  const s = o.scale ?? 1;
  g.scale.setScalar(s);
  shadow(g);
  g.userData = { kind: 'human', body, lLeg, rLeg, lArm, rArm, weapon, hand, phase: Math.random() * 6 };
  return g;
}

export function wolfModel(o) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const m = mat(o.color ?? 0x6a6a72);
  body.add(box(0.45, 0.4, 1.0, m, 0, 0.6, 0));
  const head = box(0.34, 0.32, 0.4, m, 0, 0.78, 0.6);
  head.add(box(0.06, 0.06, 0.02, mat(0xffd050, { emissive: 0xffa000, emissiveIntensity: 0.8 }), -0.08, 0.04, 0.2));
  head.add(box(0.06, 0.06, 0.02, mat(0xffd050, { emissive: 0xffa000, emissiveIntensity: 0.8 }), 0.08, 0.04, 0.2));
  body.add(head);
  body.add(box(0.1, 0.1, 0.4, m, 0, 0.7, -0.6));
  const legs = [];
  for (const [x, z] of [[-0.15, 0.35], [0.15, 0.35], [-0.15, -0.35], [0.15, -0.35]]) {
    const p = new THREE.Group();
    p.position.set(x, 0.45, z);
    p.add(box(0.12, 0.45, 0.12, m, 0, -0.22, 0));
    body.add(p);
    legs.push(p);
  }
  g.scale.setScalar(o.scale ?? 1);
  shadow(g);
  g.userData = { kind: 'wolf', body, legs, phase: Math.random() * 6 };
  return g;
}

export function creatureModel(look) {
  return look.kind === 'wolf' ? wolfModel(look) : humanoid(look);
}

// 걷기·공격 자세. moving: 0~1, attack: 0~1(휘두르는 중)
export function animate(model, dt, moving, attack) {
  const u = model.userData;
  u.phase += dt * (6 + moving * 6) * moving;
  const sw = Math.sin(u.phase) * 0.7 * moving;
  if (u.kind === 'wolf') {
    u.legs.forEach((l, i) => { l.rotation.x = (i % 2 ? sw : -sw) * (i < 2 ? 1 : -1); });
    u.body.position.y = Math.abs(Math.sin(u.phase)) * 0.06 * moving;
    if (attack > 0) u.body.rotation.x = -Math.sin(attack * Math.PI) * 0.3;
    else u.body.rotation.x = 0;
    return;
  }
  u.lLeg.rotation.x = sw;
  u.rLeg.rotation.x = -sw;
  u.lArm.rotation.x = -sw * 0.8;
  u.body.position.y = Math.abs(Math.sin(u.phase)) * 0.05 * moving;
  if (attack > 0) u.rArm.rotation.x = -2.2 * Math.sin(attack * Math.PI);
  else u.rArm.rotation.x = sw * 0.8;
}

// 장비 등급에 따라 무기 빛깔을 바꾼다.
export function setGearColor(model, color) {
  const w = model.userData.weapon;
  if (!w) return;
  w.traverse((c) => { if (c.isMesh && c.material !== mat(0x7a5432)) c.material = mat(color); });
}

// ---------- 건물 ----------
const WOOD = 0x7a5432;
const PLASTER = 0xd8ccb0;
const STONE = 0x8a8a90;
const ROOF_RED = 0x8a3b2e;
const ROOF_DARK = 0x4a3a36;

// 등급(lv)이 오를수록 부품이 붙는다: 2 = 깃발·높이, 3 = 돌 기단·금 장식
export function buildingModel(type, lv) {
  const g = new THREE.Group();
  const add = (...o) => o.forEach((x) => g.add(x));
  const wood = mat(WOOD);
  const plaster = mat(PLASTER);
  const stone = mat(STONE);
  const h2 = lv >= 2 ? 1.25 : 1;
  if (lv >= 3 && type !== 'farm' && type !== 'tower') add(box(type === 'townhall' ? 5.2 : 3.2, 0.3, type === 'townhall' ? 5.2 : 3.2, stone, 0, 0.15, 0));
  const flag = (x, y, z, color) => {
    const p = box(0.06, 1.4, 0.06, wood, x, y + 0.7, z);
    const f = box(0.02, 0.4, 0.6, mat(color), x, y + 1.2, z + 0.32);
    add(p, f);
  };
  switch (type) {
    case 'townhall': {
      add(box(4, 2.2 * h2, 3.2, plaster, 0, 1.1 * h2, 0));
      // 기둥 바깥면이 옆벽(x=±2)과 같은 면에 있으면 깊이가 겨뤄 옆벽이 갈색으로 번쩍였다 → 조금 안쪽으로
      for (const x of [-1.88, 0, 1.88]) add(box(0.2, 2.2 * h2, 3.3, wood, x, 1.1 * h2, 0));
      const r = roof(4.6, 3.6, 1.8, mat(ROOF_RED), 2.2 * h2); add(r);
      add(box(0.9, 1.3, 0.1, mat(0x3a2414), 0, 0.65, 1.62));
      add(box(0.5, 0.4, 0.05, windowMat, -1.2, 1.4 * h2, 1.62), box(0.5, 0.4, 0.05, windowMat, 1.2, 1.4 * h2, 1.62));
      add(box(1.0, 2.6, 1.0, plaster, 1.6, 3.2 * h2, -0.8));
      add(roof(1.3, 1.3, 1.0, mat(ROOF_RED), 4.5 * h2), );
      g.children[g.children.length - 1].position.set(1.6, 4.5 * h2, -0.8);
      flag(-1.8, 2.2 * h2 + 0.8, 1.2, lv >= 3 ? 0xffc840 : 0x2a5aa0);
      break;
    }
    case 'house': {
      add(box(2, 1.4 * h2, 1.6, plaster, 0, 0.7 * h2, 0));
      add(box(2.05, 0.15, 1.65, wood, 0, 1.4 * h2 - 0.05, 0));
      add(roof(2.4, 1.9, 1.1, mat(ROOF_RED), 1.4 * h2));
      add(box(0.5, 0.9, 0.06, mat(0x3a2414), 0.4, 0.45, 0.82));
      add(box(0.36, 0.32, 0.05, windowMat, -0.5, 0.9 * h2, 0.82));
      if (lv >= 2) add(box(0.3, 0.8, 0.3, stone, -0.6, 2.2 * h2, -0.4));
      break;
    }
    case 'lumber': {
      add(box(2.2, 1.2, 1.4, wood, 0, 0.6, -0.4));
      add(roof(2.6, 1.8, 0.8, mat(ROOF_DARK), 1.2)); g.children[g.children.length - 1].position.z = -0.4;
      const logM = mat(0x8a5a32);
      for (let i = 0; i < 2 + lv; i++) {
        const l = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.6, 6), logM);
        l.rotation.z = Math.PI / 2; l.position.set(0, 0.2 + (i % 3) * 0.34, 0.8 + Math.floor(i / 3) * 0.36);
        add(l);
      }
      break;
    }
    case 'quarry': {
      add(box(1.8, 1.0, 1.4, stone, -0.3, 0.5, -0.3));
      add(roof(2.2, 1.8, 0.7, mat(ROOF_DARK), 1.0)); g.children[g.children.length - 1].position.set(-0.3, 1.0, -0.3);
      const bm = mat(0xa0a0a8);
      for (let i = 0; i < 2 + lv; i++) add(box(0.5, 0.4, 0.5, bm, 0.7 + (i % 2) * 0.55, 0.2 + Math.floor(i / 2) * 0.4, 0.7));
      break;
    }
    case 'farm': {
      const soil = mat(0x6a4a2a);
      const crop = mat(lv >= 2 ? 0xd8c050 : 0x8ab04a);
      add(box(4, 0.1, 3.4, soil, 0, 0.05, 0));
      for (let i = -1.5; i <= 1.5; i += 0.75) add(box(3.6, 0.35, 0.3, crop, 0, 0.25, i * 0.95));
      add(box(1.0, 0.9, 0.9, wood, -1.6, 0.45, -1.5));
      add(roof(1.2, 1.1, 0.6, mat(ROOF_RED), 0.9)); g.children[g.children.length - 1].position.set(-1.6, 0.9, -1.5);
      break;
    }
    case 'tower': {
      const t = 3.6 + (lv - 1) * 0.8;
      for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) add(box(0.18, t, 0.18, wood, x, t / 2, z));
      add(box(1.6, 0.2, 1.6, wood, 0, t, 0));
      add(box(1.6, 0.5, 0.1, wood, 0, t + 0.35, 0.78), box(1.6, 0.5, 0.1, wood, 0, t + 0.35, -0.78), box(0.1, 0.5, 1.6, wood, 0.78, t + 0.35, 0), box(0.1, 0.5, 1.6, wood, -0.78, t + 0.35, 0));
      const c = new THREE.Mesh(new THREE.ConeGeometry(1.2, 1.0, 4), mat(lv >= 3 ? 0x2a4a8a : ROOF_RED));
      c.rotation.y = Math.PI / 4; c.position.y = t + 1.3; add(c);
      if (lv >= 2) add(box(1.0, 0.15, 1.0, stone, 0, 0.08, 0));
      break;
    }
    case 'guild': {
      add(box(3.2, 1.6, 2.6, stone, 0, 0.8, 0));
      add(box(3.2, 1.4 * h2, 2.6, plaster, 0, 1.6 + 0.7 * h2, 0));
      add(roof(3.6, 3.0, 1.4, mat(0x3a4a6a), 1.6 + 1.4 * h2));
      add(box(1.0, 1.2, 0.08, mat(0x3a2414), 0, 0.6, 1.32));
      // 방패 간판
      const sign = box(0.9, 1.0, 0.1, mat(0xb03030), 1.2, 1.9, 1.38); add(sign);
      add(box(0.1, 0.8, 0.12, mat(0xffd060), 1.2, 1.9, 1.44), box(0.6, 0.1, 0.12, mat(0xffd060), 1.2, 2.05, 1.44));
      flag(-1.4, 1.6 + 1.4 * h2 + 0.6, 0.9, 0xb03030);
      if (lv >= 2) flag(1.4, 1.6 + 1.4 * h2 + 0.6, -0.9, 0xb03030);
      break;
    }
    case 'inn': {
      add(box(3, 1.5, 2.4, plaster, 0, 0.75, 0));
      add(box(3.2, 1.3 * h2, 2.6, plaster, 0, 1.5 + 0.65 * h2, 0));
      add(box(3.25, 0.15, 2.65, wood, 0, 1.5, 0));
      add(roof(3.6, 3.0, 1.3, mat(ROOF_RED), 1.5 + 1.3 * h2));
      for (const x of [-0.9, 0, 0.9]) add(box(0.4, 0.4, 0.05, windowMat, x, 1.5 + 0.65 * h2, 1.32));
      add(box(0.4, 0.4, 0.05, windowMat, -0.9, 0.8, 1.22), box(0.4, 0.4, 0.05, windowMat, 0.9, 0.8, 1.22));
      add(box(0.7, 1.0, 0.06, mat(0x3a2414), 0, 0.5, 1.22));
      // 등불
      const lamp = box(0.2, 0.28, 0.2, windowMat, 0.55, 1.3, 1.35); add(lamp);
      add(box(0.6, 0.3, 0.05, mat(0x6a4a2a), -0.9, 1.3, 1.3));
      break;
    }
    case 'shop': {
      add(box(2.4, 1.5 * h2, 1.8, wood, 0, 0.75 * h2, -0.3));
      add(roof(2.8, 2.2, 0.9, mat(ROOF_DARK), 1.5 * h2)); g.children[g.children.length - 1].position.z = -0.3;
      // 줄무늬 천막
      for (let i = 0; i < 6; i++) {
        const s = box(0.42, 0.06, 1.1, mat(i % 2 ? 0xe8e0d0 : (lv >= 3 ? 0x2a6ab0 : 0xc03a3a)), -1.05 + i * 0.42, 1.25 * h2, 0.95);
        s.rotation.x = -0.35; add(s);
      }
      add(box(2.2, 0.7, 0.6, wood, 0, 0.35, 0.95));
      for (let i = 0; i < lv + 1; i++) add(box(0.35, 0.3, 0.35, mat([0xb08040, 0x8a6a40, 0xc0a060][i % 3]), -0.7 + i * 0.5, 0.85, 0.95));
      break;
    }
    case 'outpost': {
      const t = 4.4 + (lv - 1) * 0.8;
      add(box(1.4, 1.2, 1.4, stone, 0, 0.6, 0));
      for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) add(box(0.2, t, 0.2, wood, x, t / 2, z));
      add(box(1.8, 0.2, 1.8, wood, 0, t, 0));
      add(box(1.8, 0.5, 0.1, wood, 0, t + 0.35, 0.88), box(1.8, 0.5, 0.1, wood, 0, t + 0.35, -0.88), box(0.1, 0.5, 1.8, wood, 0.88, t + 0.35, 0), box(0.1, 0.5, 1.8, wood, -0.88, t + 0.35, 0));
      const c = new THREE.Mesh(new THREE.ConeGeometry(1.3, 1.1, 4), mat(0x2a5aa0));
      c.rotation.y = Math.PI / 4; c.position.y = t + 1.4; add(c);
      flag(0, t + 1.9, 0, 0x2a5aa0);
      add(box(0.4, 0.3, 0.05, windowMat, 0, 0.7, 0.72));
      break;
    }
    case 'wall': {
      add(box(2.2, 1.6 + (lv - 1) * 0.4, 0.8, stone, 0, 0.8 + (lv - 1) * 0.2, 0));
      for (const x of [-0.8, 0, 0.8]) add(box(0.45, 0.35, 0.85, stone, x, 1.75 + (lv - 1) * 0.4, 0));
      break;
    }
    case 'church': {
      add(box(2.4, 2.2 * h2, 3.6, mat(0xe0dccc), 0, 1.1 * h2, 0.2));
      add(roof(2.8, 4.0, 1.4, mat(0x4a5a7a), 2.2 * h2)); g.children[g.children.length - 1].position.z = 0.2;
      const th = 3.8 * h2 + (lv - 1) * 0.6;
      add(box(1.2, th, 1.2, mat(0xe0dccc), 0, th / 2, -1.9));
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.6, 4), mat(0x4a5a7a));
      sp.rotation.y = Math.PI / 4; sp.position.set(0, th + 0.8, -1.9); add(sp);
      add(box(0.08, 0.7, 0.08, mat(0xffd060), 0, th + 1.95, -1.9), box(0.4, 0.08, 0.08, mat(0xffd060), 0, th + 2.05, -1.9));
      for (const z of [-0.6, 0.4, 1.4]) add(box(0.05, 0.8, 0.4, holyMat, 1.22, 1.3 * h2, z), box(0.05, 0.8, 0.4, holyMat, -1.22, 1.3 * h2, z));
      add(box(0.8, 1.2, 0.06, mat(0x3a2414), 0, 0.6, 2.02));
      add(new THREE.Mesh(new THREE.CircleGeometry(0.35, 8), holyMat)); g.children[g.children.length - 1].position.set(0, 1.75 * h2, 2.03);
      break;
    }
    default:
      add(box(1.5, 1.5, 1.5, plaster, 0, 0.75, 0));
  }
  return shadow(g);
}

// 공사 중: 비계와 반투명
export function scaffold(r) {
  const g = new THREE.Group();
  const w = mat(0x9a7a52);
  const s = r * 1.5;
  for (const [x, z] of [[-s, -s], [s, -s], [-s, s], [s, s]].map(([a, b]) => [a * 0.7, b * 0.7])) g.add(box(0.1, 2.2, 0.1, w, x, 1.1, z));
  g.add(box(s * 1.5, 0.08, 0.1, w, 0, 1.6, s * 0.7), box(s * 1.5, 0.08, 0.1, w, 0, 1.6, -s * 0.7));
  g.add(box(s * 1.4, 0.3, s * 1.4, mat(0xa08a6a), 0, 0.15, 0));
  return shadow(g);
}

export function rubble(r) {
  const g = new THREE.Group();
  const m = mat(0x5a5048);
  for (let i = 0; i < 6; i++) {
    const b = box(0.4 + Math.random() * 0.5, 0.25, 0.4 + Math.random() * 0.5, m, (Math.random() - 0.5) * r * 1.4, 0.12, (Math.random() - 0.5) * r * 1.4);
    b.rotation.y = Math.random() * 3;
    g.add(b);
  }
  return shadow(g);
}

// ---------- 무덤(쓰러진 모험가) ----------
export function graveModel() {
  const g = new THREE.Group();
  const m = mat(0x8a8a96);
  g.add(box(0.5, 0.7, 0.15, m, 0, 0.35, 0));
  g.add(box(0.12, 0.4, 0.04, mat(0xffffff, { emissive: 0xbfe0ff, emissiveIntensity: 0.9 }), 0, 0.45, 0.09));
  g.add(box(0.3, 0.04, 0.04, mat(0xffffff, { emissive: 0xbfe0ff, emissiveIntensity: 0.9 }), 0, 0.52, 0.09));
  return shadow(g);
}

// ---------- 던전 입구 ----------
// 잠김: 희생자들이 남긴 것(꽂힌 칼·방패, 이름 새긴 비석)과 빛나는 쇠사슬. 열릴 날이 가까울수록 사슬이 흔들리고 어두워진다.
export function dungeonModel(def) {
  const g = new THREE.Group();
  const rock = mat(0x4a4450);
  const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(3.2, 0), rock);
  mound.scale.set(1.4, 0.8, 1.1); mound.position.y = 0.8; g.add(mound);
  const r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.8, 0), rock);
  r2.position.set(2.4, 0.6, -0.8); g.add(r2);
  const mouth = box(2.0, 2.0, 0.6, mat(0x050407), 0, 1.0, 2.7);
  g.add(mouth);
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: def.light, emissiveIntensity: 0 });
  const glow = box(1.8, 1.8, 0.05, glowMat, 0, 1.0, 3.02);
  g.add(glow);
  // 잠금
  const lock = new THREE.Group();
  const chainMat = new THREE.MeshStandardMaterial({ color: 0x8090a0, emissive: 0x9fd0ff, emissiveIntensity: 0.9 });
  const link = new THREE.TorusGeometry(0.12, 0.03, 4, 8);
  for (const k of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const l = new THREE.Mesh(link, chainMat);
      const t = i / 8;
      l.position.set(-0.95 + t * 1.9, 1.9 - t * 1.7, 3.08);
      if (k > 0) l.position.y = 0.2 + t * 1.7;
      l.rotation.y = i % 2 ? Math.PI / 2 : 0;
      lock.add(l);
    }
  }
  const sword = mat(0xa0a8b4);
  for (const [x, a] of [[-1.6, 0.2], [-0.9, -0.15], [1.2, 0.1], [1.9, -0.25]]) {
    const s = new THREE.Group();
    s.add(box(0.08, 1.1, 0.04, sword, 0, 0.45, 0), box(0.36, 0.06, 0.06, mat(0x6a4a2a), 0, 0.85, 0));
    s.position.set(x, 0, 3.9); s.rotation.z = a; lock.add(s);
  }
  const sh = box(0.08, 0.7, 0.6, mat(0x6a3a2a), 2.4, 0.4, 3.5); sh.rotation.set(0.3, 0.4, 0.5); lock.add(sh);
  const stoneM = mat(0x9a9aa4);
  for (const [x, z] of [[-2.6, 4.4], [-1.5, 5.0], [0, 5.3], [1.5, 5.0], [2.6, 4.4]]) {
    const st = box(0.55, 0.8, 0.18, stoneM, x, 0.4, z); st.rotation.y = Math.atan2(x, 4); lock.add(st);
  }
  g.add(lock);
  shadow(g);
  g.userData = { lock, chainMat, glowMat, mound };
  return g;
}

// ---------- 던전 안 ----------
// 방이 한 줄로 이어진 굴. 방은 x축으로 roomGap씩 떨어져 있다.
export const ROOM_GAP = 16;
export const ROOM_W = 11;
export function interiorScene(def, roomCount) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050407);
  scene.fog = new THREE.Fog(0x050407, 30, 70);
  scene.add(new THREE.HemisphereLight(0x8a7a6a, 0x101010, 0.55));
  const sun = new THREE.DirectionalLight(0xffe0c0, 0.5);
  sun.position.set(10, 30, 10);
  scene.add(sun);
  const floor = mat(def.floor);
  const wall = mat(def.wall);
  const torchMat = new THREE.MeshStandardMaterial({ color: 0x302010, emissive: def.light, emissiveIntensity: 1.6 });
  const total = (roomCount - 1) * ROOM_GAP;
  // 바닥과 통로
  scene.add(box(total + ROOM_W + 12, 0.4, 5, floor, total / 2 - 3, -0.2, 0));
  for (let i = 0; i < roomCount; i++) {
    const x = i * ROOM_GAP;
    const f = box(ROOM_W, 0.4, ROOM_W, floor, x, -0.18, 0); f.receiveShadow = true; scene.add(f);
    // 벽(뒤·앞 낮은 벽, 위에서 내려다보므로 앞 벽은 낮다)
    scene.add(box(ROOM_W + 1, 3, 0.8, wall, x, 1.5, -ROOM_W / 2 - 0.4));
    scene.add(box(ROOM_W + 1, 0.8, 0.8, wall, x, 0.4, ROOM_W / 2 + 0.4));
    for (const z of [-ROOM_W / 2, ROOM_W / 2]) {
      const t = box(0.25, 0.35, 0.25, torchMat, x - 3, z < 0 ? 2.4 : 1.0, z * 0.96);
      scene.add(t);
    }
    const pl = new THREE.PointLight(def.light, 18, 14, 1.6);
    pl.position.set(x, 3, 0);
    scene.add(pl);
    // 바닥 돌
    for (let k = 0; k < 5; k++) {
      const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3 + Math.random() * 0.4, 0), wall);
      s.position.set(x + (Math.random() - 0.5) * ROOM_W * 0.9, 0.1, (Math.random() - 0.5) * ROOM_W * 0.9);
      scene.add(s);
    }
  }
  // 통로 양옆 벽
  scene.add(box(total + ROOM_W + 12, 2, 0.6, wall, total / 2 - 3, 1, -2.8));
  // 입구 빛
  const ent = box(0.2, 3, 4, new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xbfd8ff, emissiveIntensity: 1.2 }), -9, 1.5, 0);
  scene.add(ent);
  return scene;
}

// ---------- 효과 ----------
export function ringMesh(r, color, opacity = 0.5) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r * 0.92, r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

export function discMesh(r, color, opacity = 0.25) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

export function pillar(color, r = 1, h = 14) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
  m.position.y = h / 2;
  return m;
}

export function lineMesh(color) {
  const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  return new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 }));
}

export function treeModel(rng) {
  const g = new THREE.Group();
  g.add(box(0.28, 0.9, 0.28, mat(0x6b4a2f), 0, 0.45, 0));
  const hue = 0.3 + rng() * 0.08;
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.0, 6), mat(new THREE.Color().setHSL(hue, 0.45, 0.27 + rng() * 0.07).getHex()));
  c.position.y = 1.8;
  g.add(c);
  g.scale.setScalar(0.85 + rng() * 0.4);
  g.rotation.y = rng() * 6;
  return shadow(g);
}

export function rockModel(rng) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.75, 0), mat(0x8a8c94));
  m.scale.set(1 + rng() * 0.4, 0.7 + rng() * 0.3, 1 + rng() * 0.4);
  m.position.y = 0.35;
  m.rotation.set(rng(), rng() * 6, rng());
  g.add(m);
  return shadow(g);
}

// ---------- P19 마물 거점(90번 5절) ----------
// 늑대 굴 = 바위 틈과 뼈, 고블린 촌락 = 가죽 천막·말뚝 울타리·모닥불, 오크 요새 = 나무 성벽과 망대·해골 깃발.
// userData.fire: 밤에 밝아지는 불빛 재질.
export function settlementModel(type) {
  const g = new THREE.Group();
  const add = (...o) => o.forEach((x) => g.add(x));
  const fire = new THREE.MeshStandardMaterial({ color: 0x401000, emissive: 0xff7a30, emissiveIntensity: 0.6 });
  const bone = mat(0xe8e0c8);
  const wood = mat(0x5a3a22);
  if (type === 'den') {
    const rock = mat(0x55505a);
    const a = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2, 0), rock); a.scale.set(1.3, 0.9, 1); a.position.set(-1.2, 0.8, 0); add(a);
    const b = new THREE.Mesh(new THREE.DodecahedronGeometry(2.0, 0), rock); b.scale.set(1, 1.1, 1.2); b.position.set(1.5, 0.9, -0.4); add(b);
    add(box(1.2, 1.4, 0.5, mat(0x08060a), 0.2, 0.7, 1.6));
    add(box(1.0, 1.1, 0.05, fire, 0.2, 0.7, 1.86));
    for (let i = 0; i < 7; i++) { const bn = box(0.12, 0.08, 0.7, bone, (Math.random() - 0.5) * 4, 0.06, 2.2 + Math.random() * 1.6); bn.rotation.y = Math.random() * 3; add(bn); }
    add(box(0.35, 0.3, 0.35, bone, -1.4, 0.15, 2.6));
  } else if (type === 'village') {
    const hide = mat(0x8a6a48);
    const hide2 = mat(0x6a5038);
    for (const [x, z, s, m] of [[-2, -1, 1.3, hide], [1.8, -1.6, 1.1, hide2], [0.4, 1.4, 1.0, hide], [-2.4, 2.0, 0.9, hide2]]) {
      const t = new THREE.Mesh(new THREE.ConeGeometry(1.3 * s, 2.2 * s, 6), m); t.position.set(x, 1.1 * s, z); add(t);
      add(box(0.06, 0.6, 0.06, wood, x, 2.2 * s + 0.2, z));
    }
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      if (Math.abs(Math.sin(a - 0.8)) < 0.15) continue;
      const st = box(0.16, 1.3 + Math.random() * 0.4, 0.16, wood, Math.cos(a) * 4.6, 0.65, Math.sin(a) * 4.6); st.rotation.z = Math.cos(a) * 0.15; st.rotation.x = -Math.sin(a) * 0.15; add(st);
    }
    add(box(0.9, 0.2, 0.9, mat(0x3a3030), 0.2, 0.1, -0.1));
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.9, 5), fire); fl.position.set(0.2, 0.55, -0.1); add(fl);
  } else {
    const W = 5.2;
    const pal = mat(0x4a3422);
    for (let i = -W; i <= W; i += 0.55) {
      for (const [x, z] of [[i, -W], [i, W], [-W, i], [W, i]]) {
        if (z === W && Math.abs(x) < 1.2) continue;
        add(box(0.5, 2.6, 0.5, pal, x, 1.3, z));
      }
    }
    for (const [x, z] of [[-W, -W], [W, -W], [-W, W], [W, W]]) {
      add(box(1.4, 4.2, 1.4, pal, x, 2.1, z));
      add(box(1.7, 0.3, 1.7, wood, x, 4.3, z));
      add(box(0.3, 0.3, 0.05, fire, x, 3.4, z + 0.72));
    }
    add(box(2.4, 2.2, 0.4, mat(0x2a1a12), 0, 1.1, W));
    add(box(3.4, 2.6, 3.0, mat(0x3a2c22), 0, 1.3, -1));
    add(box(0.08, 3.0, 0.08, wood, 2.2, 3.8, -1));
    add(box(0.05, 0.9, 1.2, mat(0x2a2a2a), 2.2, 4.8, -0.4));
    add(box(0.4, 0.4, 0.4, bone, 2.2, 4.8, 0.3));
  }
  shadow(g);
  g.userData = { fire, kind: 'static' };
  return g;
}

// 거점이 무너진 자리: 그을린 흔적
export function scorchModel(r) {
  const g = new THREE.Group();
  g.add(discMesh(r, 0x2a2420, 0.55));
  const m = mat(0x3a3230);
  for (let i = 0; i < 8; i++) { const b = box(0.5, 0.2, 0.3, m, (Math.random() - 0.5) * r * 1.4, 0.1, (Math.random() - 0.5) * r * 1.4); b.rotation.y = Math.random() * 3; g.add(b); }
  return g;
}

// 옛 마을의 폐허: 무너진 벽과 이끼. 누르면 되살릴 수 있다.
export function ruinModel(type) {
  const g = new THREE.Group();
  const st = mat(0x7a7468);
  const moss = mat(0x4a6a3a);
  const w = type === 'farm' ? 3.2 : type === 'tower' ? 1.4 : 2.0;
  g.add(box(w, 0.9, 0.25, st, 0, 0.45, -w / 2.6));
  g.add(box(0.25, 0.6, w * 0.8, st, -w / 2, 0.3, 0));
  g.add(box(w * 0.5, 0.35, 0.25, st, w / 4, 0.18, w / 2.6));
  g.add(box(w * 0.6, 0.06, w * 0.5, moss, 0.1, 0.03, 0.1));
  const beam = box(0.15, 0.15, w * 1.1, mat(0x4a3424), 0.2, 0.4, 0); beam.rotation.set(0.3, 0.5, 0.2); g.add(beam);
  return shadow(g);
}
