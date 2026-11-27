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
};

export const BRANCHES = ['손길', '마을', '수호', '연쇄'];

// needs: 해당 기능이 꺼진 프로토타입에서는 노드를 숨긴다.
// gateDay: 연쇄를 하나씩 여는 판에서, 다음 단계를 살 수 있는 가장 이른 밤.
export const TREE = [
  { id: 'radius', branch: 0, tier: 0, name: '넓은 손길', desc: '반경 +12%', max: 5, cost: (l) => 1 + Math.floor(l / 2) },
  { id: 'speed', branch: 0, tier: 1, name: '잦은 손길', desc: '상호작용 주기 -8%', max: 5, cost: (l) => 1 + Math.floor(l / 2), req: 'radius' },
  { id: 'power', branch: 0, tier: 2, name: '깊은 손길', desc: '손길의 힘 +1', max: 4, cost: (l) => 2 + l, req: 'speed' },
  { id: 'multi', branch: 0, tier: 3, name: '여러 갈래', desc: '동시 대상 +1', max: 3, cost: (l) => 2 + l, req: 'power' },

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
