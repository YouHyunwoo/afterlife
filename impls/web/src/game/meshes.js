import * as THREE from 'three';

// 기본 도형만으로 만든 오브젝트. 아트가 아니라 읽기 쉬운 구분이 목적이다.

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });

function shadowed(obj) {
  obj.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  return obj;
}

const trunkGeo = new THREE.CylinderGeometry(0.14, 0.2, 0.8, 6);
const crownGeo = new THREE.ConeGeometry(0.7, 1.6, 7);
const trunkMat = std(0x6b4a2f);

export function treeMesh(rng) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.4;
  const hue = 0.3 + rng() * 0.08;
  const crown = new THREE.Mesh(crownGeo, std(new THREE.Color().setHSL(hue, 0.45, 0.28 + rng() * 0.08)));
  crown.position.y = 1.5;
  g.add(trunk, crown);
  const s = 0.85 + rng() * 0.35;
  g.scale.setScalar(s);
  g.rotation.y = rng() * Math.PI * 2;
  return shadowed(g);
}

const rockGeo = new THREE.DodecahedronGeometry(0.6, 0);
export function rockMesh(rng) {
  const m = new THREE.Mesh(rockGeo, std(new THREE.Color().setHSL(0.6, 0.06, 0.45 + rng() * 0.12), { flatShading: true }));
  m.scale.set(0.9 + rng() * 0.4, 0.6 + rng() * 0.3, 0.9 + rng() * 0.4);
  m.position.y = 0.3;
  m.rotation.set(rng(), rng() * 6, rng());
  const g = new THREE.Group();
  g.add(m);
  return shadowed(g);
}

// 건물마다 재질을 따로 만들어 공사 중 반투명 표현을 바꿀 수 있게 한다.
export function buildingMesh(type, def) {
  const g = new THREE.Group();
  const mats = [];
  const mk = (color, extra) => { const m = std(color, extra); mats.push(m); return m; };
  const [w, h, d] = def.size;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mk(def.color));
  body.position.y = h / 2;
  g.add(body);

  if (type === 'house' || type === 'townhall') {
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.8, h * 0.8, 4), mk(0x8a3b2e));
    roof.position.y = h + h * 0.4;
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
  } else if (type === 'tower') {
    const top = new THREE.Mesh(new THREE.BoxGeometry(w * 1.4, 0.4, d * 1.4), mk(0x6e7684));
    top.position.y = h + 0.2;
    g.add(top);
  } else if (type === 'lumber') {
    for (const dz of [-0.35, 0, 0.35]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, w * 1.05, 8), mk(0x9a6a3c));
      log.rotation.z = Math.PI / 2;
      log.position.set(0, h + 0.16, dz);
      g.add(log);
    }
  } else if (type === 'quarry') {
    const pile = new THREE.Mesh(new THREE.DodecahedronGeometry(0.6, 0), mk(0xaab2bb));
    pile.position.y = h + 0.3;
    g.add(pile);
  } else if (type === 'barracks') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.8, 6), mk(0xd0d0d0));
    pole.position.set(w * 0.35, h + 0.9, 0);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.05), mk(0x3f7bff));
    flag.position.set(w * 0.35 - 0.36, h + 1.5, 0);
    g.add(pole, flag);
  } else if (type === 'workshop') {
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.8, 0.3), mk(0x5b4636));
    chimney.position.set(w * 0.3, h + 0.3, 0);
    g.add(chimney);
  } else if (type === 'bolt') {
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 0), mk(0xbfe4ff, { emissive: 0x4f9fff, emissiveIntensity: 1.4 }));
    orb.position.y = h + 0.45;
    g.add(orb);
  } else if (type === 'wall') {
    for (const dx of [-0.45, 0, 0.45]) {
      const post = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.5, 5), mk(0x6a4a2a));
      post.position.set(dx, h + 0.25, 0);
      g.add(post);
    }
  } else if (type === 'ward') {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), mk(0xd8c8ff, { emissive: 0x8a6aff, emissiveIntensity: 1.1 }));
    gem.position.y = h + 0.55;
    const ring = new THREE.Mesh(new THREE.RingGeometry(4.85, 5, 64), new THREE.MeshBasicMaterial({ color: 0xb8a4ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    g.add(gem, ring);
  } else if (type === 'altar') {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.35), mk(0x9fe7ff, { emissive: 0x3fb6d8, emissiveIntensity: 1.2 }));
    gem.position.y = h + 0.7;
    g.add(gem);
    g.userData.gem = gem;
  }
  shadowed(g);
  return { group: g, mats };
}

export function setConstructionLook(mats, ratio) {
  for (const m of mats) {
    m.transparent = true;
    m.opacity = 0.25 + 0.45 * ratio;
    m.depthWrite = false;
  }
}

export function setBuiltLook(mats) {
  for (const m of mats) {
    m.transparent = false;
    m.opacity = 1;
    m.depthWrite = true;
  }
}

const citizenGeo = new THREE.CapsuleGeometry(0.17, 0.36, 4, 8);
const citizenMat = std(0xf2c48d);
const carryGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
const citizenGlowMat = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffa62b, emissiveIntensity: 0.9 });

const gripGeo = new THREE.BoxGeometry(0.06, 0.45, 0.06);
const gripMat = std(0x7a5430);
const headGeo = new THREE.BoxGeometry(0.07, 0.14, 0.26);
const headMat = std(0xcfd8e3);

export function setCitizenGlow(mesh, on) {
  mesh.userData.body.material = on ? citizenGlowMat : citizenMat;
}

export function citizenMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(citizenGeo, citizenMat);
  body.position.y = 0.36;
  const carry = new THREE.Mesh(carryGeo, std(0xd9a066));
  carry.position.y = 0.86;
  carry.visible = false;
  // 손맛 판에서만 보이는 도구와 쌓이는 짐
  const tool = new THREE.Group();
  const grip = new THREE.Mesh(gripGeo, gripMat);
  grip.position.y = 0.2;
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.set(0, 0.4, 0.06);
  tool.add(grip, head);
  tool.position.set(0.22, 0.4, 0.1);
  tool.visible = false;
  const cargo = [0, 1, 2, 3].map((i) => {
    const m = new THREE.Mesh(carryGeo, std(0xd9a066));
    m.position.y = 0.88 + i * 0.2;
    m.visible = false;
    return m;
  });
  const lean = new THREE.Group();
  lean.add(body, carry, tool, ...cargo);
  g.add(lean);
  Object.assign(g.userData, { carry, body, tool, cargo, lean });
  return shadowed(g);
}

const soldierMat = std(0x5f8dff);
const bladeGeo = new THREE.BoxGeometry(0.07, 0.6, 0.07);
const bladeMat = std(0xe6ecf5);
const ghostMat = new THREE.MeshStandardMaterial({ color: 0xbff6ff, emissive: 0x4fd0ff, emissiveIntensity: 0.8, transparent: true, opacity: 0.6 });
const soldierGlowMat = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffa62b, emissiveIntensity: 0.9 });
export function setSoldierGlow(mesh, on) { mesh.userData.body.material = on ? soldierGlowMat : soldierMat; }
export function soldierMesh(ghost = false) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(citizenGeo, ghost ? ghostMat : soldierMat);
  body.position.y = 0.42;
  body.scale.setScalar(1.25);
  const blade = new THREE.Mesh(bladeGeo, bladeMat);
  blade.position.set(0.26, 0.6, 0.12);
  g.add(body, blade);
  g.userData.body = body;
  return shadowed(g);
}

const enemyGeo = new THREE.SphereGeometry(0.45, 12, 10);
const eyeGeo = new THREE.SphereGeometry(0.07, 6, 6);
const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
export function enemyMesh() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(enemyGeo, std(0x5a1420, { emissive: 0x3a0610, emissiveIntensity: 0.8 }));
  body.position.y = 0.5;
  const e1 = new THREE.Mesh(eyeGeo, eyeMat);
  const e2 = e1.clone();
  e1.position.set(-0.14, 0.62, 0.38);
  e2.position.set(0.14, 0.62, 0.38);
  g.add(body, e1, e2);
  return shadowed(g);
}

export function makeBar(width = 1.2) {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.06, 0.18),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.65, depthTest: false }),
  );
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(width, 0.12),
    new THREE.MeshBasicMaterial({ color: 0x6fe08a, depthTest: false }),
  );
  fill.position.z = 0.001;
  bg.renderOrder = 10;
  fill.renderOrder = 11;
  g.add(bg, fill);
  g.userData = { fill, width };
  g.visible = false;
  return g;
}

export function setBar(bar, ratio, color) {
  const { fill, width } = bar.userData;
  const r = Math.max(0.001, Math.min(1, ratio));
  fill.scale.x = r;
  fill.position.x = -(width * (1 - r)) / 2;
  if (color != null) fill.material.color.set(color);
}

// 영혼의 손길: 반경 원, 옅은 원판, 주기마다 퍼지는 고리
export function cursorMeshes(onTop = false) {
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x7fe9ff, transparent: true, opacity: 0.9, depthWrite: false, depthTest: !onTop });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 64), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  const diskMat = new THREE.MeshBasicMaterial({ color: 0x7fe9ff, transparent: true, opacity: 0.08, depthWrite: false, depthTest: !onTop });
  const disk = new THREE.Mesh(new THREE.CircleGeometry(1, 64), diskMat);
  disk.rotation.x = -Math.PI / 2;
  disk.position.y = 0.04;
  // 다음 상호작용까지 충전 표시(원호)
  const chargeMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, depthTest: !onTop });
  const charge = new THREE.Mesh(new THREE.RingGeometry(1.03, 1.09, 64, 1, 0, Math.PI * 2), chargeMat);
  charge.rotation.x = -Math.PI / 2;
  charge.position.y = 0.06;
  ring.renderOrder = 20;
  disk.renderOrder = 19;
  charge.renderOrder = 21;
  return { ring, disk, charge };
}

// 공명석 표시: 자원 위에 떠 있는 빛나는 결정
export function coreGem() {
  return new THREE.Mesh(
    new THREE.OctahedronGeometry(0.4),
    new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xffa928, emissiveIntensity: 1.4 }),
  );
}

export function pulseRing() {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1, 48),
    new THREE.MeshBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.8, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.07;
  return m;
}

// 번개: 꺾인 띠 모양. WebGL 선은 1픽셀이라 얇은 면으로 그린다.
export function bolt(from, to, color = 0xbfe9ff, width = 0.16) {
  const steps = 6;
  const dir = new THREE.Vector3().subVectors(to, from).setY(0);
  const len = dir.length() || 0.001;
  const side = new THREE.Vector3(-dir.z / len, 0, dir.x / len);
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const off = i === 0 || i === steps ? 0 : (Math.random() - 0.5) * Math.min(1.2, len * 0.35);
    pts.push(new THREE.Vector3().lerpVectors(from, to, i / steps).addScaledVector(side, off).setY(1));
  }
  const v = [];
  for (let i = 0; i < steps; i++) {
    const a1 = pts[i].clone().addScaledVector(side, width);
    const a2 = pts[i].clone().addScaledVector(side, -width);
    const b1 = pts[i + 1].clone().addScaledVector(side, width);
    const b2 = pts[i + 1].clone().addScaledVector(side, -width);
    for (const p of [a1, a2, b1, b1, a2, b2]) v.push(p.x, p.y, p.z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false }));
}

export function beam(from, to, color = 0xffd27f) {
  const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
  return new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 }));
}

export function ghostBox(def) {
  const [w, h, d] = def.size;
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshBasicMaterial({ color: 0x7fe9ff, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  m.position.y = h / 2;
  const g = new THREE.Group();
  g.add(m);
  g.userData.mat = m.material;
  return g;
}

// 84번: 바이옴 바닥(땅 높이를 따라 깐 원판). 숲은 초록, 바위밭은 회색
export function biomePatch(type, pos, r, hAt) {
  const rings = 6;
  const segs = 28;
  const P = [];
  const pt = (ri, si) => {
    const rr = (ri / rings) * r;
    const a = (si / segs) * Math.PI * 2;
    const x = pos.x + Math.cos(a) * rr;
    const z = pos.z + Math.sin(a) * rr;
    return [x, hAt(x, z) + 0.09, z];
  };
  for (let ri = 0; ri < rings; ri++) {
    for (let si = 0; si < segs; si++) {
      const a = pt(ri, si); const b = pt(ri + 1, si); const c = pt(ri + 1, si + 1); const d = pt(ri, si + 1);
      P.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  const mat = new THREE.MeshBasicMaterial({ color: type === 'wood' ? 0x3fa040 : 0x9aa2b0, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 1;
  return m;
}
