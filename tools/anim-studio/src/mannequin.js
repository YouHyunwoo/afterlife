// 코드로 만드는 기본 마네킹 — Mixamo 이름 규칙의 T포즈 휴머노이드(미터 단위, +Z 정면, +X 왼쪽)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const JOINTS = [
  // name, parent, world position
  ['Hips', null, [0, 1.0, 0]],
  ['Spine', 'Hips', [0, 1.1, 0]],
  ['Spine1', 'Spine', [0, 1.22, 0]],
  ['Spine2', 'Spine1', [0, 1.34, 0]],
  ['Neck', 'Spine2', [0, 1.5, 0]],
  ['Head', 'Neck', [0, 1.6, 0]],
  ['HeadTop_End', 'Head', [0, 1.82, 0]],
  ['LeftShoulder', 'Spine2', [0.05, 1.45, 0]],
  ['LeftArm', 'LeftShoulder', [0.18, 1.45, 0]],
  ['LeftForeArm', 'LeftArm', [0.45, 1.45, 0]],
  ['LeftHand', 'LeftForeArm', [0.7, 1.45, 0]],
  ['LeftHand_End', 'LeftHand', [0.86, 1.45, 0]],
  ['RightShoulder', 'Spine2', [-0.05, 1.45, 0]],
  ['RightArm', 'RightShoulder', [-0.18, 1.45, 0]],
  ['RightForeArm', 'RightArm', [-0.45, 1.45, 0]],
  ['RightHand', 'RightForeArm', [-0.7, 1.45, 0]],
  ['RightHand_End', 'RightHand', [-0.86, 1.45, 0]],
  ['LeftUpLeg', 'Hips', [0.1, 0.95, 0]],
  ['LeftLeg', 'LeftUpLeg', [0.1, 0.53, 0]],
  ['LeftFoot', 'LeftLeg', [0.1, 0.09, 0]],
  ['LeftToeBase', 'LeftFoot', [0.1, 0.02, 0.13]],
  ['LeftToe_End', 'LeftToeBase', [0.1, 0.02, 0.21]],
  ['RightUpLeg', 'Hips', [-0.1, 0.95, 0]],
  ['RightLeg', 'RightUpLeg', [-0.1, 0.53, 0]],
  ['RightFoot', 'RightLeg', [-0.1, 0.09, 0]],
  ['RightToeBase', 'RightFoot', [-0.1, 0.02, 0.13]],
  ['RightToe_End', 'RightToeBase', [-0.1, 0.02, 0.21]],
];

// 뼈 → 다음 관절까지 이어지는 몸통 조각(반지름)
const SEGMENTS = [
  ['Spine', 'Spine1', 0.13], ['Spine1', 'Spine2', 0.14], ['Spine2', 'Neck', 0.15],
  ['Neck', 'Head', 0.05],
  ['LeftArm', 'LeftForeArm', 0.05], ['LeftForeArm', 'LeftHand', 0.042], ['LeftHand', 'LeftHand_End', 0.04],
  ['RightArm', 'RightForeArm', 0.05], ['RightForeArm', 'RightHand', 0.042], ['RightHand', 'RightHand_End', 0.04],
  ['LeftShoulder', 'LeftArm', 0.05], ['RightShoulder', 'RightArm', 0.05],
  ['LeftUpLeg', 'LeftLeg', 0.075], ['LeftLeg', 'LeftFoot', 0.055],
  ['RightUpLeg', 'RightLeg', 0.075], ['RightLeg', 'RightFoot', 0.055],
];

const COLOR = {
  Left: new THREE.Color('#7fa7e6'),
  Right: new THREE.Color('#e6a77f'),
  Center: new THREE.Color('#c9ccd4'),
};

export function createMannequin() {
  const root = new THREE.Group();
  root.name = 'Mannequin';

  const bones = {};
  const world = {};
  for (const [name, parent, pos] of JOINTS) {
    const b = new THREE.Bone();
    b.name = name;
    world[name] = new THREE.Vector3(...pos);
    if (parent) {
      b.position.copy(world[name]).sub(world[parent]);
      bones[parent].add(b);
    } else {
      b.position.copy(world[name]);
    }
    bones[name] = b;
  }
  root.add(bones.Hips);
  root.updateMatrixWorld(true);

  const boneList = JOINTS.map(j => bones[j[0]]);
  const indexOf = name => boneList.indexOf(bones[name]);
  const geoms = [];

  const addPart = (geo, boneName) => {
    const side = boneName.startsWith('Left') ? 'Left' : boneName.startsWith('Right') ? 'Right' : 'Center';
    const count = geo.attributes.position.count;
    const idx = indexOf(boneName);
    const skinIndex = new Uint16Array(count * 4);
    const skinWeight = new Float32Array(count * 4);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      skinIndex[i * 4] = idx;
      skinWeight[i * 4] = 1;
      COLOR[side].toArray(colors, i * 3);
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (geo.index) geo = geo.toNonIndexed();
    geoms.push(geo);
  };

  const up = new THREE.Vector3(0, 1, 0);
  for (const [a, b, r] of SEGMENTS) {
    const from = world[a], to = world[b];
    const len = from.distanceTo(to);
    const geo = new THREE.CapsuleGeometry(r, Math.max(0.001, len - r * 0.6), 4, 12);
    const q = new THREE.Quaternion().setFromUnitVectors(up, to.clone().sub(from).normalize());
    geo.applyQuaternion(q);
    const mid = from.clone().add(to).multiplyScalar(0.5);
    geo.translate(mid.x, mid.y, mid.z);
    addPart(geo, a);
  }
  // 골반
  const pelvis = new THREE.BoxGeometry(0.3, 0.16, 0.18);
  pelvis.translate(0, 0.98, 0);
  addPart(pelvis, 'Hips');
  // 머리
  const head = new THREE.SphereGeometry(0.11, 20, 14);
  head.scale(0.9, 1.05, 1);
  head.translate(0, 1.71, 0.01);
  addPart(head, 'Head');
  // 코(정면 표시)
  const nose = new THREE.ConeGeometry(0.025, 0.06, 8);
  nose.rotateX(Math.PI / 2);
  nose.translate(0, 1.71, 0.12);
  addPart(nose, 'Head');
  // 발
  for (const side of ['Left', 'Right']) {
    const x = side === 'Left' ? 0.1 : -0.1;
    const foot = new THREE.BoxGeometry(0.09, 0.07, 0.17);
    foot.translate(x, 0.045, 0.04);
    addPart(foot, side + 'Foot');
    const toe = new THREE.BoxGeometry(0.09, 0.05, 0.08);
    toe.translate(x, 0.03, 0.16);
    addPart(toe, side + 'ToeBase');
  }

  const merged = mergeGeometries(geoms.map(g => {
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight', 'color'].includes(k)) g.deleteAttribute(k);
    return g;
  }));
  merged.computeBoundingSphere();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 });
  const mesh = new THREE.SkinnedMesh(merged, mat);
  mesh.name = 'Body';
  root.add(mesh);
  mesh.bind(new THREE.Skeleton(boneList));
  return root;
}
