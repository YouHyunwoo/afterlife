// 휴머노이드 뼈 역할 매핑 — 이름 규칙(Mixamo·VRM·Unity·Blender·Bip)과 계층 구조로 추정한다.
// 역할 이름은 Unity Humanoid Avatar의 HumanBodyBones 이름을 그대로 쓴다.

export const HUMAN_ROLES = [
  'Hips', 'Spine', 'Chest', 'UpperChest', 'Neck', 'Head',
  'LeftShoulder', 'LeftUpperArm', 'LeftLowerArm', 'LeftHand',
  'RightShoulder', 'RightUpperArm', 'RightLowerArm', 'RightHand',
  'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'LeftToes',
  'RightUpperLeg', 'RightLowerLeg', 'RightFoot', 'RightToes',
];

// Unity Humanoid 필수 뼈(없으면 Avatar 생성 실패)
export const REQUIRED_ROLES = [
  'Hips', 'Spine', 'Head',
  'LeftUpperArm', 'LeftLowerArm', 'LeftHand', 'RightUpperArm', 'RightLowerArm', 'RightHand',
  'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'RightUpperLeg', 'RightLowerLeg', 'RightFoot',
];

export const ROLE_LABELS = {
  Hips: '골반', Spine: '척추', Chest: '가슴', UpperChest: '윗가슴', Neck: '목', Head: '머리',
  LeftShoulder: '왼쪽 어깨', LeftUpperArm: '왼쪽 위팔', LeftLowerArm: '왼쪽 아래팔', LeftHand: '왼손',
  RightShoulder: '오른쪽 어깨', RightUpperArm: '오른쪽 위팔', RightLowerArm: '오른쪽 아래팔', RightHand: '오른손',
  LeftUpperLeg: '왼쪽 허벅지', LeftLowerLeg: '왼쪽 종아리', LeftFoot: '왼발', LeftToes: '왼발가락',
  RightUpperLeg: '오른쪽 허벅지', RightLowerLeg: '오른쪽 종아리', RightFoot: '오른발', RightToes: '오른발가락',
};

function sideOf(raw) {
  const n = raw.replace(/^mixamorig\d*[:_]?/i, '');
  if (/left/i.test(n) || /(^|[^a-z])l([^a-z]|$)/i.test(n) || /[a-z]L$/.test(n)) return 'Left';
  if (/right/i.test(n) || /(^|[^a-z])r([^a-z]|$)/i.test(n) || /[a-z]R$/.test(n)) return 'Right';
  return '';
}

function coreName(raw) {
  return raw
    .replace(/^mixamorig\d*[:_]?/i, '')
    .replace(/^(bip0?1|biped|def|j_bip_[clr]|armature)[\s_:.-]*/i, '')
    .replace(/left|right/gi, '')
    .replace(/(^|[^a-z])[lr](?=[^a-z]|$)/gi, '$1')
    .replace(/([a-z])[LR]$/, '$1')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const LIMB_PATTERNS = [
  ['Toes', n => /toe/.test(n) && !/end|nub|tip/.test(n)],
  ['Foot', n => /(foot|ankle)$/.test(n) || n === 'foot'],
  ['LowerLeg', n => /^(leg|calf|knee|shin|lowerleg|legLower)$/.test(n) || /calf|shin|lowerleg|knee/.test(n)],
  ['UpperLeg', n => /upleg|thigh|upperleg|legupper/.test(n) || n === 'hip'],
  ['Hand', n => /^(hand|wrist)$/.test(n)],
  ['LowerArm', n => /forearm|lowerarm|elbow|armlower/.test(n)],
  ['UpperArm', n => /^(arm|upperarm|armupper)$/.test(n) || /upperarm/.test(n)],
  ['Shoulder', n => /shoulder|clavicle|collar/.test(n)],
];

function depthOf(bone) {
  let d = 0;
  for (let p = bone.parent; p; p = p.parent) d++;
  return d;
}

/** bones: THREE.Bone[] → { role: Bone } */
export function mapHumanoid(bones) {
  const map = {};
  const pick = (role, bone) => {
    if (!map[role] || depthOf(bone) < depthOf(map[role])) map[role] = bone;
  };

  for (const b of bones) {
    const side = sideOf(b.name);
    const n = coreName(b.name);
    if (side) {
      for (const [suffix, test] of LIMB_PATTERNS) {
        if (test(n)) { pick(side + suffix, b); break; }
      }
    } else {
      if (/^(hips|pelvis|hip|root?pelvis)$/.test(n) || n === 'hips') pick('Hips', b);
      else if (/^neck\d*$/.test(n)) pick('Neck', b);
      else if (/^head$/.test(n)) pick('Head', b);
    }
  }

  // 골반이 이름으로 안 잡히면 다리 두 개의 공통 부모
  if (!map.Hips && map.LeftUpperLeg && map.RightUpperLeg) {
    const anc = new Set();
    for (let p = map.LeftUpperLeg.parent; p; p = p.parent) anc.add(p);
    for (let p = map.RightUpperLeg.parent; p; p = p.parent) if (anc.has(p) && p.isBone) { map.Hips = p; break; }
  }
  // 이름 규칙이 다른 뼈대(SMPL 등) 보정: 사슬 관계로 빈 역할을 채운다
  for (const S of ['Left', 'Right']) {
    const sh = map[S + 'Shoulder'], up = map[S + 'UpperArm'], lo = map[S + 'LowerArm'];
    if (!up && lo && lo.parent?.isBone) {
      map[S + 'UpperArm'] = lo.parent;
      if (sh === lo.parent) map[S + 'Shoulder'] = lo.parent.parent?.isBone ? lo.parent.parent : undefined;
    }
    if (!map[S + 'LowerArm'] && map[S + 'Hand']?.parent?.isBone) map[S + 'LowerArm'] = map[S + 'Hand'].parent;
    if (!map[S + 'LowerLeg'] && map[S + 'Foot']?.parent?.isBone) map[S + 'LowerLeg'] = map[S + 'Foot'].parent;
    if (!map[S + 'UpperLeg'] && map[S + 'LowerLeg']?.parent?.isBone) map[S + 'UpperLeg'] = map[S + 'LowerLeg'].parent;
    const foot = map[S + 'Foot'];
    if (foot && (!map[S + 'Toes'] || map[S + 'Toes'] === foot)) {
      const kid = foot.children.find(c => c.isBone && c.children.length) || foot.children.find(c => c.isBone);
      if (kid) map[S + 'Toes'] = kid; else delete map[S + 'Toes'];
    }
  }
  if (!map.Head && map.Neck) map.Head = map.Neck.children.find(c => c.isBone) || undefined;
  if (!map.Neck && map.Head && map.Head.parent?.isBone && /neck/i.test(map.Head.parent.name)) map.Neck = map.Head.parent;

  // 척추 사슬: 골반과 목(없으면 머리) 사이의 뼈들
  const top = map.Neck || map.Head || map.LeftShoulder || map.LeftUpperArm;
  if (map.Hips && top) {
    const chain = [];
    for (let p = top.parent; p && p !== map.Hips; p = p.parent) chain.unshift(p);
    const spines = chain.filter(b => b.isBone && b.parent);
    if (spines.length >= 1) map.Spine = spines[0];
    if (spines.length >= 2) map.Chest = spines[1];
    if (spines.length >= 3) map.UpperChest = spines[spines.length - 1];
  }
  for (const k of Object.keys(map)) if (!map[k]) delete map[k];
  return map;
}

/** 리타깃·내보내기에서 쓰는 '가슴 꼭대기' 뼈(목의 부모) */
export function chestTop(map) {
  return map.UpperChest || map.Chest || map.Spine || map.Hips;
}

export function missingRequired(map) {
  return REQUIRED_ROLES.filter(r => !map[r]);
}
