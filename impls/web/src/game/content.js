// 건물·강화 트리·보상 정의. 보너스는 의도적으로 단순하게 둔다.

export const BUILDINGS = {
  townhall: { name: '마을 회관', size: [3, 2.2, 3], hp: 200, cost: {}, work: 0, citizens: 1, color: 0xc9b38a,
    desc: '마을의 중심. 시민 +1. 무너지면 시험 실패.' },
  house: { name: '집', size: [1.6, 1.2, 1.6], hp: 60, cost: { wood: 15 }, work: 8, citizens: 1, color: 0xd8c49c,
    desc: '시민 +1' },
  workshop: { name: '작업장', size: [2.0, 1.3, 1.6], hp: 80, cost: { wood: 20, stone: 10 }, work: 12, color: 0x9c7a5b,
    per: 0.25, desc: '하나마다 채집량 +25%', descYield: '하나마다 채집 속도·총량 +25%' },
  lumber: { name: '벌목장', size: [2.0, 1.2, 1.6], hp: 80, cost: { wood: 25, stone: 5 }, work: 12, color: 0x7d6a3f, prod: 'wood', per: 0.25,
    desc: '시민이 나무를 만든다' },
  quarry: { name: '채석장', size: [2.0, 1.0, 1.8], hp: 80, cost: { wood: 30 }, work: 12, color: 0x6f7780, prod: 'stone', per: 0.25,
    desc: '시민이 돌을 만든다' },
  barracks: { name: '병영', size: [2.2, 1.4, 2.0], hp: 110, cost: { wood: 40, stone: 30 }, work: 14, color: 0x4f5f86,
    desc: '병사 정원이 늘어난다' },
  tower: { name: '망루', size: [1.2, 3.0, 1.2], hp: 90, cost: { wood: 15, stone: 20 }, work: 12, color: 0x8d97a6,
    desc: '밤에 가까운 적을 자동 공격' },
  altar: { name: '제단', size: [1.6, 0.8, 1.6], hp: 70, cost: { stone: 25 }, work: 12, color: 0x6c6f8f,
    per: 0.3, desc: '하나마다 경험치 +30%, 재물 바치기 가능' },
  // 83번: 방어 건물 셋. 망루(한 마리 화력)와 역할이 다르다.
  bolt: { name: '벼락탑', size: [1.3, 2.4, 1.3], hp: 80, cost: { wood: 10, stone: 35 }, work: 12, color: 0x5a6fa8,
    desc: '2초마다 가까운 적에게 벼락, 셋까지 튄다(사거리 4.5, 피해 4)' },
  wall: { name: '목책', size: [1.4, 1.1, 1.4], hp: 120, cost: { wood: 8 }, work: 6, color: 0x8a6a42,
    desc: '적이 지나가지 못하고 부수려 든다. 좁은 길을 막아 망루 앞에 묶어 두기' },
  ward: { name: '결계석', size: [1.2, 1.6, 1.2], hp: 70, cost: { stone: 30 }, work: 12, color: 0x7a6ad0,
    desc: '둘레 5 안의 적이 35% 느려진다. 밤이 끝나면 둘레 건물 체력 15% 회복' },
  // P15: 에테론으로 만드는 바이옴(82번 2절). 그 자리에 나무·바위가 돋고 다시 자란다.
  forest: { name: '숲 만들기', size: [5, 0.25, 5], hp: 1, cost: {}, work: 0, color: 0x3f7a3a, biome: 'wood', desc: '이 자리에 나무가 돋는 숲을 만든다' },
  rocks: { name: '바위밭 만들기', size: [5, 0.25, 5], hp: 1, cost: {}, work: 0, color: 0x7d8590, biome: 'stone', desc: '이 자리에 바위가 돋는 바위밭을 만든다' },
};

export const BRANCHES = ['손길', '마을', '수호', '연쇄'];

// needs: 해당 기능이 꺼진 프로토타입에서는 노드를 숨긴다.
// gateDay: 연쇄를 하나씩 여는 판에서, 다음 단계를 살 수 있는 가장 이른 밤.
export const TREE = [
  // P15: 적에게 주는 피해(예전 방어 연구)를 트리 노드로. 에테론, 단계 끝 없음에 가깝게.
  { id: 'dSoul', branch: 0, tier: 8, name: '영혼의 힘', desc: '손길·번개 피해 ×1.25', max: 20, cost: (l) => 6 + l * 3, needs: 'basecamp', flatCost: true },
  { id: 'dTower', branch: 2, tier: 5, name: '망루의 힘', desc: '망루 피해 ×1.25', max: 20, cost: (l) => 6 + l * 3, needs: 'basecamp', flatCost: true },
  { id: 'dTroop', branch: 2, tier: 6, name: '병사의 힘', desc: '병사 공격·체력 ×1.25', max: 20, cost: (l) => 6 + l * 3, needs: 'basecamp', flatCost: true },
  // MVP: 클릭 시작 뒤 사는 쓸기(P14). startClick 판에서만 보인다.
  { id: 'sweep', branch: 0, tier: -1, name: '저절로 뻗는 손', desc: '누르지 않아도 마우스만 움직이면 손길이 닿는다(대신 한 번의 힘이 원래대로)', max: 1, cost: () => 2, needs: 'startClick' },
  { id: 'radius', branch: 0, tier: 0, name: '넓은 손길', desc: '반경 +12%', max: 5, cost: (l) => 1 + Math.floor(l / 2) },
  { id: 'speed', branch: 0, tier: 1, name: '잦은 손길', desc: '상호작용 주기 -8%', max: 5, cost: (l) => 1 + Math.floor(l / 2), req: 'radius' },
  { id: 'power', branch: 0, tier: 2, name: '깊은 손길', desc: '손길의 힘 +1', max: 4, cost: (l) => 2 + l, req: 'speed' },
  { id: 'multi', branch: 0, tier: 3, name: '여러 갈래', desc: '동시 대상 +1', max: 3, cost: (l) => 2 + l, req: 'power' },
  // MVP: 손 갈래의 다섯째 마디. 사면 손과 짝인 권능이 모였을 때 각성할 수 있다.
  { id: 'ready', branch: 0, tier: 4, name: '각성 준비', desc: '손과 짝인 권능이 모이면 각성할 수 있다', max: 1, cost: () => 5, req: 'multi', mvpOnly: true, needs: 'noBasecamp' },

  { id: 'bounty', branch: 1, tier: 0, name: '풍요', desc: '채집량 +15%', descYield: '채집 속도·총량 +15%, 재생성 +10%', max: 5, cost: (l) => 1 + Math.floor(l / 2) },
  { id: 'blessing', branch: 1, tier: 1, name: '공사 축복', desc: '자동 공사 속도 +50%', max: 3, cost: (l) => 1 + l, req: 'bounty', needs: 'buildings' },
  { id: 'diligence', branch: 1, tier: 2, name: '근면한 시민', desc: '시민 이동·작업 속도 +20%', max: 4, cost: (l) => 2 + l, req: 'blessing', needs: 'citizens' },
  { id: 'sturdy', branch: 1, tier: 3, name: '견고한 터', desc: '건물 최대 체력 +20%', max: 3, cost: (l) => 2 + l, req: 'blessing', needs: 'night' },

  { id: 'strike', branch: 2, tier: 0, name: '영력 타격', desc: '적에게 주는 피해 +30%', max: 5, cost: (l) => 1 + Math.floor(l / 2), needs: 'night' },
  { id: 'towerUp', branch: 2, tier: 1, name: '망루 강화', desc: '망루 피해 +30%', max: 3, cost: (l) => 1 + l, req: 'strike', needs: 'night' },
  { id: 'drill', branch: 2, tier: 1.5, name: '병사 훈련', desc: '병사 공격·체력 +30%', max: 3, cost: (l) => 1 + l, req: 'strike', needs: 'troops' },
  { id: 'ward', branch: 2, tier: 2, name: '새벽의 수호', desc: '밤이 끝나면 건물 체력 25% 회복', max: 2, cost: (l) => 2 + l, req: 'towerUp', needs: 'night' },

  // 연쇄: 고갈·처치 때 퍼지는 파동. 연쇄를 켠 변형에서만 보인다.
  { id: 'awaken', branch: 3, tier: -1, name: '파동의 눈뜸', desc: '연쇄를 연다: 고갈·처치하면 주변에 파동', nameBolt: '번개의 눈뜸', descBolt: '연쇄를 연다: 고갈·처치하면 가까운 것으로 번개가 튐', max: 1, cost: () => 1, needs: 'chainGate', gateDay: () => 1 },
  { id: 'ripple', branch: 3, tier: 0, name: '번지는 파동', desc: '파동 반경 +15%', nameBolt: '먼 번개', descBolt: '번개 거리·폭발 반경 +15%', max: 4, cost: (l) => 1 + Math.floor(l / 2), req: 'awaken', needs: 'chain' },
  { id: 'surge', branch: 3, tier: 1, name: '거센 파동', desc: '파동 위력 +25%', nameBolt: '거센 번개', descBolt: '번개·폭발 위력 +25%', max: 4, cost: (l) => 1 + l, req: 'ripple', needs: 'chain' },
  { id: 'echo', branch: 3, tier: 2, name: '긴 메아리', desc: '파동이 이어질 때 덜 약해짐', descGate: '연쇄가 2단계 더 이어지고 덜 약해짐', descBolt: '번개가 한 번 더 튀고 덜 약해짐', max: 3, cost: (l) => 2 + l, req: 'surge', needs: 'chain', gateDay: (l) => l + 2 },
  { id: 'villageEcho', branch: 3, tier: 3, name: '마을의 메아리', desc: '시민과 망루도 연쇄를 시작', max: 1, cost: () => 4, req: 'echo', needs: 'chain', gateDay: () => 4 },
];

// 83번: 강화 트리(P15부터, p.treeV2). 가운데 오브에서 여섯 갈래(손길·에테론·방어·건물·땅·시민과 병사)가 퍼지고,
// 권능 가지는 손길 갈래에서 뻗는다(그 권능을 얻어야 강화). 자리는 갈래 각도·깊이·줄로 셈한다.
const SECTOR = { hand: -90, ether: -30, defense: 30, build: 90, econ: 150, folk: 210 };
const BRANCH_OF = { hand: 0, ether: 1, econ: 1, folk: 1, defense: 2, build: 2 };
const place = (sec, depth, lane) => {
  const r = 200 + 100 * depth;
  const a = (SECTOR[sec] * Math.PI) / 180 + (lane * 90) / r;
  return { x: Math.round(Math.cos(a) * r), y: Math.round(Math.sin(a) * r) };
};
const N = (id, sec, depth, lane, parent, name, desc, max, cost, extra = {}) => ({ id, branch: BRANCH_OF[sec], parent, ...place(sec, depth, lane), name, desc, max, cost, ...extra });
const step = (a, b) => (l) => a + b * l;
const flat = (v) => () => v;
const awAt = (depth, lane) => { const q = place('hand', depth, lane); return [q.x, q.y]; };

export const TREE2 = [
  // 손길
  N('dSoul', 'hand', 0, 0, 'c', '영혼의 힘', '손길·번개 피해 ×1.15', 5, step(6, 3)),
  N('radius', 'hand', 1, -1, 'dSoul', '넓은 손길', '반경 +12%', 5, step(4, 2)),
  N('speed', 'hand', 1, 0, 'dSoul', '잦은 손길', '주기 −8%', 5, step(4, 2)),
  N('ripple', 'hand', 1, 1, 'dSoul', '먼 번개', '번개 거리·폭발 반경 +15%', 4, step(5, 2), { needs: 'chain' }),
  N('power', 'hand', 2, -1, 'radius', '깊은 손길', '손길의 힘 +1', 1, step(10, 5)),
  N('multi', 'hand', 2, 0, 'speed', '여러 갈래', '동시 대상 +1', 2, step(10, 5)),
  N('surge', 'hand', 2, 1, 'ripple', '거센 번개', '번개·폭발 위력 +25%', 4, step(7, 3), { needs: 'chain' }),
  N('echo', 'hand', 3, 1, 'surge', '긴 메아리', '번개가 한 번 더 튀고 덜 약해짐', 3, step(10, 5), { needs: 'chain' }),
  N('villageEcho', 'hand', 4, 1, 'echo', '마을의 메아리', '시민과 망루도 연쇄를 시작', 1, flat(35), { needs: 'chain', end: true }),

  // 에테론
  N('eKill', 'ether', 0, 0, 'c', '영혼 거두기', '처치 에테론 +10%', 5, step(6, 3)),
  N('eXp', 'ether', 1, -1, 'eKill', '깨달음', '경험치 +12%', 4, step(6, 3)),
  N('vAltar', 'ether', 1, 1, 'eKill', '제단 축복', '제단의 에테론 빠르기 +30%', 3, step(8, 4)),
  N('eBiome', 'ether', 2, -1, 'eXp', '싼 바이옴', '바이옴 값 −10%', 3, step(8, 4)),
  N('eNight', 'ether', 2, 1, 'vAltar', '밤의 제단', '밤에는 제단이 두 배로 에테론을 낸다', 1, flat(25)),
  N('eBoss', 'ether', 3, 0, 'eBiome', '큰 사냥', '바위 마물·우두머리 에테론 ×2', 1, flat(30), { end: true }),

  // 방어(망루·벼락탑)
  N('dTower', 'defense', 0, 0, 'c', '망루의 힘', '망루 피해 ×1.25', 8, step(6, 3)),
  N('dRate', 'defense', 1, -1, 'dTower', '빠른 시위', '망루 공격 빠르기 +12%', 5, step(6, 3)),
  N('dRange', 'defense', 1, 0, 'dTower', '먼 망루', '망루 사거리 +15%', 3, step(6, 3)),
  N('zDmg', 'defense', 1, 1, 'dTower', '벼락의 힘', '벼락탑 피해 ×1.2', 8, step(6, 3)),
  N('dTowerHp', 'defense', 2, -1, 'dRate', '단단한 탑', '망루·벼락탑 체력 +40%', 3, step(6, 3)),
  N('dDouble', 'defense', 2, 0, 'dRange', '두 갈래 화살', '망루가 한 번에 둘을 쏜다', 1, flat(30), { end: true }),
  N('zJump', 'defense', 2, 1, 'zDmg', '더 튀는 벼락', '벼락탑이 한 번 더 튄다', 3, step(10, 5)),
  N('zRate', 'defense', 3, 1, 'zJump', '빠른 충전', '벼락탑 빠르기 +12%', 5, step(8, 3)),
  N('zBig', 'defense', 4, 1, 'zRate', '큰 벼락', '벼락탑 사거리·피해 +30%', 1, flat(30), { end: true }),

  // 건물(체력·값·목책·결계석)
  N('bHp', 'build', 0, 0, 'c', '튼튼한 건물', '모든 건물 체력 +20%', 5, step(6, 3)),
  N('vCheap', 'build', 1, -1, 'bHp', '싼 터', '건물 값 −10%', 3, step(8, 4)),
  N('wallHp', 'build', 1, 0, 'bHp', '두꺼운 목책', '목책 체력 +40%', 5, step(5, 2)),
  N('wRad', 'build', 1, 1, 'bHp', '넓은 결계', '결계석 반지름 +15%', 3, step(6, 3)),
  N('bRepair', 'build', 2, -1, 'vCheap', '빠른 수리', '시민의 수리 +50%', 3, step(6, 3)),
  N('wallThorn', 'build', 2, 0, 'wallHp', '가시 목책', '목책을 때린 적이 같은 피해를 받는다', 1, flat(25), { end: true }),
  N('wSlow', 'build', 2, 1, 'wRad', '짙은 결계', '결계석 느려짐 +10%p', 3, step(8, 4)),
  N('ward', 'build', 3, -1, 'bRepair', '새벽의 수호', '밤이 끝나면 건물 체력 25% 회복', 1, flat(25), { end: true }),
  N('wHeal', 'build', 3, 1, 'wSlow', '맑은 결계', '밤에 결계 안 건물이 초당 1% 회복', 1, flat(25), { end: true }),

  // 땅(자원·바이옴·작업장)
  N('vRate', 'econ', 0, 0, 'c', '빨리 자라는 땅', '나무·바위가 다시 자라는 빠르기 +25%', 3, step(6, 3)),
  N('rAmount', 'econ', 1, -1, 'vRate', '알찬 자원', '나무·바위 하나의 양 +20%', 3, step(6, 3)),
  N('bioSize', 'econ', 1, 1, 'vRate', '풍성한 바이옴', '바이옴 하나에 나무·바위 +2', 3, step(6, 3)),
  N('wsBoost', 'econ', 2, -1, 'rAmount', '작업장 솜씨', '작업장 하나 효과 +10%p', 3, step(8, 4)),
  N('fertile', 'econ', 2, 1, 'bioSize', '풍년', '시민 채집 +30%', 1, flat(30), { end: true }),

  // 시민과 병사
  N('vDay', 'folk', 0, 0, 'c', '부지런한 손', '시민 채집량 +15%', 4, step(5, 3)),
  N('diligence', 'folk', 1, -1, 'vDay', '근면한 시민', '시민 이동·작업 속도 +20%', 4, step(5, 3)),
  N('cCarry', 'folk', 1, 0, 'vDay', '큰 짐', '시민 운반량 +4', 3, step(5, 2)),
  N('dTroop', 'folk', 1, 1, 'vDay', '병사의 힘', '병사 공격·체력 ×1.25', 8, step(6, 3)),
  N('cFolk', 'folk', 2, -1, 'diligence', '새 식구', '시민 +2(바로)', 3, step(8, 4)),
  N('vNight', 'folk', 2, 0, 'cCarry', '밤의 일꾼', '시민이 밤에도 숨지 않고 일함', 1, flat(30), { end: true }),
  N('dCap', 'folk', 2, 1, 'dTroop', '병영 정원', '병영 하나의 병사 +1', 3, step(8, 4)),
  N('dTrain', 'folk', 3, 1, 'dCap', '빠른 채움', '병사가 채워지는 빠르기 +30%', 3, step(6, 3)),
  N('dCharge', 'folk', 4, 1, 'dTrain', '돌격', '병사 공격·체력 ×1.5', 1, flat(25), { end: true }),

  // 권능 가지(83번 11절): 손길 갈래의 노드에서 뻗는다. 부모를 사면 보이지만, 그 권능을 얻어야 강화할 수 있다.
  // 손과 짝인 권능이면 다 강화하는 순간 각성한다(각성 자리는 가지 끝 너머).
  N('p1', 'hand', 2, -2, 'radius', '먼 끌림', '끌어당기는 거리 +20%', 2, step(8, 4), { pw: 'pull' }),
  N('p2', 'hand', 3, -2, 'p1', '센 끌림', '끌어당기는 힘 +60%', 1, flat(30), { pw: 'pull', aw: awAt(4, -2) }),
  N('s1', 'hand', 3, -1, 'power', '두 손의 힘', '두 번째 손 힘 +10%p(50% → 70%)', 2, step(8, 4), { pw: 'second' }),
  N('s2', 'hand', 4, -1, 's1', '큰 두 번째 손', '두 번째 손 반경 +30%, 대상 +1', 1, flat(30), { pw: 'second', aw: awAt(5, -1) }),
  N('j1', 'hand', 3, 0, 'multi', '잦은 심판', '벼락 간격 −0.5초(4초 → 3초)', 2, step(8, 4), { pw: 'judge' }),
  N('j2', 'hand', 4, 0, 'j1', '무거운 벼락', '벼락 피해 8배 → 12배', 1, flat(30), { pw: 'judge', aw: awAt(5, 0) }),
  N('f1', 'hand', 2, 2, 'ripple', '깊은 서리', '느려짐 +15%p(50% → 80%)', 2, step(8, 4), { pw: 'frost' }),
  N('f2', 'hand', 3, 2, 'f1', '넓은 서리', '서리 범위 +50%', 1, flat(25), { pw: 'frost', aw: awAt(4, 2) }),
];

export const REWARDS = [
  { id: 'wood', name: '나무 꾸러미', desc: '나무 +40', apply: (g) => g.addRes('wood', 40, 'reward') },
  { id: 'stone', name: '돌 꾸러미', desc: '돌 +30', apply: (g) => g.addRes('stone', 30, 'reward') },
  { id: 'ether', name: '에테론 결정', desc: '에테론 +1', apply: (g) => { g.res.ether += 1; } },
  { id: 'xp', name: '깨달음', desc: '다음 레벨까지 필요한 경험치의 60%를 즉시 얻음', apply: (g) => g.gainXp(g.xpNeed() * 0.6, true) },
  { id: 'rpower', name: '단련된 영혼', desc: '이번 판 손길의 힘 +1', apply: (g) => { g.bonus.power += 1; } },
  { id: 'rradius', name: '넓어진 시야', desc: '이번 판 반경 +10%', apply: (g) => { g.bonus.radius += 0.1; } },
  { id: 'rmulti', name: '갈라진 손길', desc: '이번 판 동시 대상 +1', apply: (g) => { g.bonus.multi += 1; } },
  { id: 'repair', name: '새벽 이슬', desc: '모든 건물 완전 수리', apply: (g) => g.buildings.forEach((b) => { if (b.built) b.hp = b.maxHp; }) },
  { id: 'citizen', name: '떠돌이 시민', desc: '시민 +1', needs: 'citizens', apply: (g) => g.spawnCitizen(g.townhall) },
  { id: 'rwave', name: '울림', desc: '이번 판 파동 위력 +20%', descBolt: '이번 판 번개·폭발 위력 +20%', needs: 'chain', apply: (g) => { g.bonus.wave += 0.2; } },
  { id: 'rcore', name: '공명의 씨앗', desc: '날마다 공명석 +1', needs: 'chain', apply: (g) => { g.bonus.cores += 1; } },
];
