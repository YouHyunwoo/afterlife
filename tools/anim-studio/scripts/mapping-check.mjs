// 검증용: 여러 이름 규칙의 뼈대에서 Humanoid 매핑 확인. 사용법: node scripts/mapping-check.mjs
import * as THREE from 'three';
import { mapHumanoid, missingRequired } from '../src/humanoid.js';
const build = spec => {
  const bones = {};
  const list = [];
  for (const [n, p] of spec) { const b = new THREE.Bone(); b.name = n; if (p) bones[p].add(b); bones[n] = b; list.push(b); }
  return list;
};
const chain = (side, names, parent) => names.map((n, i) => [n.replace('#', side), i ? names[i - 1].replace('#', side) : parent]);
const rigs = {
  SMPL: [['Pelvis', null], ...chain('L', ['#_Hip', '#_Knee', '#_Ankle', '#_Foot'], 'Pelvis'), ...chain('R', ['#_Hip', '#_Knee', '#_Ankle', '#_Foot'], 'Pelvis'),
    ['Spine1', 'Pelvis'], ['Spine2', 'Spine1'], ['Spine3', 'Spine2'], ['Neck', 'Spine3'], ['Head', 'Neck'],
    ...chain('L', ['#_Collar', '#_Shoulder', '#_Elbow', '#_Wrist'], 'Spine3'), ...chain('R', ['#_Collar', '#_Shoulder', '#_Elbow', '#_Wrist'], 'Spine3')],
  VRM: [['J_Bip_C_Hips', null], ['J_Bip_C_Spine', 'J_Bip_C_Hips'], ['J_Bip_C_Chest', 'J_Bip_C_Spine'], ['J_Bip_C_UpperChest', 'J_Bip_C_Chest'], ['J_Bip_C_Neck', 'J_Bip_C_UpperChest'], ['J_Bip_C_Head', 'J_Bip_C_Neck'],
    ...chain('L', ['J_Bip_#_Shoulder', 'J_Bip_#_UpperArm', 'J_Bip_#_LowerArm', 'J_Bip_#_Hand'], 'J_Bip_C_UpperChest'), ...chain('R', ['J_Bip_#_Shoulder', 'J_Bip_#_UpperArm', 'J_Bip_#_LowerArm', 'J_Bip_#_Hand'], 'J_Bip_C_UpperChest'),
    ...chain('L', ['J_Bip_#_UpperLeg', 'J_Bip_#_LowerLeg', 'J_Bip_#_Foot', 'J_Bip_#_ToeBase'], 'J_Bip_C_Hips'), ...chain('R', ['J_Bip_#_UpperLeg', 'J_Bip_#_LowerLeg', 'J_Bip_#_Foot', 'J_Bip_#_ToeBase'], 'J_Bip_C_Hips')],
  Blender: [['pelvis', null], ['spine_01', 'pelvis'], ['spine_02', 'spine_01'], ['neck_01', 'spine_02'], ['head', 'neck_01'],
    ...chain('l', ['clavicle_#', 'upperarm_#', 'lowerarm_#', 'hand_#'], 'spine_02'), ...chain('r', ['clavicle_#', 'upperarm_#', 'lowerarm_#', 'hand_#'], 'spine_02'),
    ...chain('l', ['thigh_#', 'calf_#', 'foot_#', 'ball_#'], 'pelvis'), ...chain('r', ['thigh_#', 'calf_#', 'foot_#', 'ball_#'], 'pelvis')],
  MixamoPrefixed: [['mixamorig:Hips', null], ['mixamorig:Spine', 'mixamorig:Hips'], ['mixamorig:Spine1', 'mixamorig:Spine'], ['mixamorig:Spine2', 'mixamorig:Spine1'], ['mixamorig:Neck', 'mixamorig:Spine2'], ['mixamorig:Head', 'mixamorig:Neck'],
    ...chain('Left', ['mixamorig:#Shoulder', 'mixamorig:#Arm', 'mixamorig:#ForeArm', 'mixamorig:#Hand'], 'mixamorig:Spine2'), ...chain('Right', ['mixamorig:#Shoulder', 'mixamorig:#Arm', 'mixamorig:#ForeArm', 'mixamorig:#Hand'], 'mixamorig:Spine2'),
    ...chain('Left', ['mixamorig:#UpLeg', 'mixamorig:#Leg', 'mixamorig:#Foot', 'mixamorig:#ToeBase'], 'mixamorig:Hips'), ...chain('Right', ['mixamorig:#UpLeg', 'mixamorig:#Leg', 'mixamorig:#Foot', 'mixamorig:#ToeBase'], 'mixamorig:Hips')],
};
for (const [name, spec] of Object.entries(rigs)) {
  const m = mapHumanoid(build(spec));
  const miss = missingRequired(m);
  const show = ['Hips', 'Spine', 'Chest', 'UpperChest', 'LeftShoulder', 'LeftUpperArm', 'LeftLowerArm', 'LeftHand', 'RightUpperLeg', 'RightLowerLeg', 'RightFoot', 'RightToes'].map(r => `${r}=${m[r]?.name ?? '-'}`).join(' ');
  console.log(`${name}: missing=[${miss}]\n   ${show}`);
}
