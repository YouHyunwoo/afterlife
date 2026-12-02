// P18 모험가 마을(89번)의 데이터: 건물·모험가 직업·성격·마물·던전·기적.

// cost: 지을 때 값. up: 등급을 올릴 때 값(등급마다 곱해짐). tier: 회관 몇 단계부터 지을 수 있나.
export const BUILDINGS = {
  townhall: { name: '회관', tier: 1, r: 2.6, hp: 900, cost: {}, unique: true, build: 0,
    desc: '마을의 중심. 무너지면 시험이 끝난다. 등급을 올리면 새 건물이 열린다. 가까이 온 마물을 쏜다.' },
  house: { name: '집', tier: 1, r: 1.3, hp: 160, cost: { wood: 20 }, build: 8,
    desc: '시민 둘이 산다(등급마다 +1). 둘레가 마을 영역이 된다.' },
  lumber: { name: '벌목소', tier: 1, r: 1.5, hp: 180, cost: { wood: 25 }, build: 10, slots: [2, 3, 4],
    desc: '시민이 가까운 나무를 베어 온다. 둘레에 나무가 다시 자란다. 등급을 올리면 일손·나르는 양·다시 자라는 나무가 는다.' },
  quarry: { name: '채석장', tier: 1, r: 1.5, hp: 200, cost: { wood: 30 }, build: 10, slots: [2, 3, 4],
    desc: '시민이 가까운 바위에서 돌을 캐 온다. 둘레에 바위가 다시 드러난다. 등급을 올리면 더 많이.' },
  farm: { name: '농장', tier: 1, r: 2.2, hp: 140, cost: { wood: 30, stone: 5 }, build: 10, slots: [2, 3, 4],
    desc: '식량. 새벽마다 시민과 모험가가 먹는다.' },
  tower: { name: '망루', tier: 1, r: 1.0, hp: 260, cost: { wood: 35, stone: 30 }, build: 12,
    desc: '가까운 마물을 쏜다. 모험가가 오기 전 마을을 지킨다.' },
  guild: { name: '길드', tier: 2, r: 2.0, hp: 320, cost: { wood: 70, stone: 40, gold: 20 }, build: 16, unique: true,
    desc: '모험가가 찾아온다(여관 방이 있어야). 던전 공략 의뢰를 낸다. 새벽마다 모험가 한 명당 일당 3금화.' },
  inn: { name: '여관', tier: 2, r: 1.8, hp: 240, cost: { wood: 60, stone: 20 }, build: 14, unique: true,
    desc: '모험가가 묵고 쉰다. 방 수가 곧 모험가 한도(4 / 7 / 10). 모험가가 밥값을 낸다.' },
  shop: { name: '상점', tier: 2, r: 1.6, hp: 220, cost: { wood: 50, stone: 30, gold: 20 }, build: 14, unique: true,
    desc: '모험가가 전리품을 팔고 장비·물약을 산다. 판매의 25%가 세금. 모험가가 더 자주 찾아온다. 등급 = 파는 장비 등급.' },
  church: { name: '교회', tier: 2, r: 2.0, hp: 300, cost: { wood: 60, stone: 50 }, build: 16, unique: true, slots: [2, 3, 4],
    desc: '시민이 기도해 영력이 모인다(밤의 기적). 다친 모험가를 고치고, 쓰러진 모험가를 금화로 되살린다. 등급마다 기적이 열린다.' },
  // P19(90번): 영역을 넓히는 전초 망루와 성벽
  outpost: { name: '전초 망루', tier: 1, r: 1.1, hp: 320, cost: { wood: 40, stone: 25 }, build: 12, expand: true,
    desc: '둘레 12가 마을 영역이 된다. 가까운 마물을 쏜다. 영역 끝에 세워 발판으로 쓴다. 마을 중심에서 멀수록 비싸다.' },
  wall: { name: '성벽', tier: 1, r: 0.9, hp: 500, cost: { stone: 18 }, build: 5, wall: true,
    desc: '단단한 돌담 한 조각. 마물이 돌아가거나 부수느라 시간을 쓴다. 영역 안 아무 데나.' },
};
export const P19_DESC = {
  house: '시민 둘이 산다(등급마다 +1). 둘레 8이 마을 영역이 된다. 마을 중심에서 멀수록 비싸다.',
  church: '시민이 기도해 영력이 모인다. 새벽마다 영력으로 오늘의 축복을 고른다. 다친 모험가를 고치고, 쓰러진 모험가를 금화나 영력으로 되살린다.',
  shop: '모험가가 전리품을 팔고 장비·물약을 산다. 세율을 고른다(높으면 금화가 늘지만 모험가가 덜 오고 불만이 쌓인다). 등급 = 파는 장비 등급.',
  guild: '모험가가 찾아온다(여관 방이 있어야). 거점마다 현상금을 걸고, 모집 공고로 받고 싶은 직업을 고른다. 새벽마다 모험가 한 명당 일당 3금화.',
};

export const BUILD_ORDER = ['house', 'lumber', 'quarry', 'farm', 'tower', 'guild', 'inn', 'shop', 'church'];
// 건설 단축키: 짓기 막대 순서대로 1~9, 0, -
export const BUILD_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-'];
export const BUILD_ORDER19 = ['house', 'outpost', 'lumber', 'quarry', 'farm', 'tower', 'wall', 'guild', 'inn', 'shop', 'church'];

export const TOWNHALL_UP = [
  null,
  { cost: { wood: 80, stone: 50 }, need: { house: 3 }, text: '집 3채' },
  { cost: { wood: 180, stone: 140, gold: 80 }, need: { guild: 1, church: 1 }, text: '길드와 교회' },
];

export function upgradeCost(type, lv) {
  const base = BUILDINGS[type].cost;
  const k = 2.2 * lv;
  const out = {};
  for (const [r, v] of Object.entries(base)) out[r] = Math.round(v * k);
  if (!out.wood) out.wood = 40 * lv;
  if (!out.stone) out.stone = 25 * lv;
  if (['guild', 'shop', 'church', 'inn'].includes(type)) out.gold = (out.gold || 0) + 40 * lv;
  return out;
}

// ---------- 모험가 ----------
export const CLASSES = {
  warrior: { name: '전사', hp: 120, atk: 12, range: 1.7, speed: 4.2, cd: 1.0, armor: 0.05, look: { shirt: 0x8a5a3a, pants: 0x4a3a2a, weapon: 'sword', hat: 'none' } },
  archer: { name: '궁수', hp: 80, atk: 9, range: 9, speed: 4.4, cd: 1.15, armor: 0, look: { shirt: 0x3f7a3a, pants: 0x3a3a2a, weapon: 'bow', hat: 'hood', hatColor: 0x2f5f2a } },
  priest: { name: '성직자', hp: 90, atk: 5, range: 7, speed: 4.0, cd: 1.3, armor: 0, heal: 14, look: { shirt: 0xe8e4d8, pants: 0xd8d2c0, weapon: 'staff', hat: 'none' } },
  knight: { name: '기사', hp: 170, atk: 9, range: 1.7, speed: 3.8, cd: 1.1, armor: 0.25, look: { shirt: 0x3a5a9a, pants: 0x5a6a7a, weapon: 'shield', hat: 'helm' } },
};

export const TRAITS = {
  greedy: { name: '욕심쟁이', desc: '전리품을 쫓고, 돈이 되면 더 깊이 간다' },
  coward: { name: '겁쟁이', desc: '체력이 반쯤 되면 물러난다' },
  loyal: { name: '의리파', desc: '다친 동료를 먼저 돕는다' },
  reckless: { name: '무모함', desc: '가장 센 마물에 먼저 달려든다. 잘 물러나지 않는다' },
  drinker: { name: '술꾼', desc: '여관에서 자주 쉬고 돈을 쓴다' },
  pious: { name: '신앙심', desc: '교회에 기부하고, 기적을 더 크게 받는다' },
};
export const TRAIT_PAIRS_BAN = [['coward', 'reckless']];

export const NAMES = ['엘라', '브란', '토린', '미라', '카엘', '루크', '세라', '단', '이브', '오웬', '레아', '가렛', '니나', '바엘', '하넬', '로이', '시엔', '베른', '아샤', '케인', '유나', '덱스', '마렌', '펠릭스', '테사', '홀트', '리안', '보른'];

// 장비: 등급 1~3. 무기는 공격력, 갑옷은 받는 피해를 줄인다.
export const GEAR = [
  null,
  { name: '쇠', price: 25, atk: 0.35, armor: 0.12, color: 0x9aa2ae },
  { name: '강철', price: 70, atk: 0.75, armor: 0.24, color: 0xd8dde6 },
  { name: '룬', price: 160, atk: 1.2, armor: 0.36, color: 0xffd36a },
];
export const POTION_PRICE = 8;

// ---------- 마물 ----------
export const MONSTERS = {
  goblin: { name: '고블린', hp: 30, atk: 5, speed: 3.4, range: 1.3, cd: 1.0, armor: 0, value: 3, look: { kind: 'human', skin: 0x5f9a3c, shirt: 0x6a4a2a, pants: 0x4a3a2a, scale: 0.72, weapon: 'club' } },
  wolf: { name: '늑대', hp: 28, atk: 6, speed: 5.4, range: 1.3, cd: 0.8, armor: 0, value: 4, look: { kind: 'wolf', color: 0x6a6a72, scale: 1 } },
  gArcher: { name: '고블린 궁수', hp: 24, atk: 6, speed: 3.2, range: 8, cd: 1.4, armor: 0, value: 5, look: { kind: 'human', skin: 0x5f9a3c, shirt: 0x3a5a2a, pants: 0x3a3a2a, scale: 0.7, weapon: 'bow' } },
  orc: { name: '오크 방패병', hp: 90, atk: 10, speed: 2.9, range: 1.5, cd: 1.2, armor: 0.3, value: 8, look: { kind: 'human', skin: 0x3f6a3a, shirt: 0x4a3a30, pants: 0x2a2a2a, scale: 1.05, weapon: 'shield' } },
  troll: { name: '트롤', hp: 240, atk: 18, speed: 2.5, range: 1.9, cd: 1.6, armor: 0.1, regen: 3, value: 15, look: { kind: 'human', skin: 0x6a7f8a, shirt: 0x4a5a52, pants: 0x3a4048, scale: 1.5, weapon: 'club' } },
  goblinKing: { name: '고블린 왕', hp: 1400, atk: 26, speed: 2.6, range: 1.9, cd: 1.3, armor: 0.1, value: 80, boss: true, look: { kind: 'human', skin: 0x6fae44, shirt: 0x7a2a2a, pants: 0x4a2a2a, scale: 1.4, weapon: 'club', hat: 'crown' } },
  // 거점의 중심 건물(움직이지 않는 과녁). 지키는 무리가 있는 동안에는 단단하다.
  denCore: { name: '늑대 굴', hp: 400, atk: 0, speed: 0, range: 0, cd: 9, armor: 0, value: 20, core: true, look: null },
  villageCore: { name: '고블린 촌락 천막', hp: 650, atk: 0, speed: 0, range: 0, cd: 9, armor: 0.1, value: 30, core: true, look: null },
  fortCore: { name: '오크 요새 성문', hp: 1100, atk: 0, speed: 0, range: 0, cd: 9, armor: 0.25, value: 60, core: true, look: null },
  orcChief: { name: '오크 대장', hp: 2800, atk: 34, speed: 2.4, range: 2.1, cd: 1.4, armor: 0.3, value: 150, boss: true, look: { kind: 'human', skin: 0x3a5f34, shirt: 0x5a1f1f, pants: 0x2a2020, scale: 1.8, weapon: 'axe', hat: 'crown' } },
};

// 전리품 이름(마물마다)
export const LOOT = {
  goblin: ['녹슨 단검', '고블린 귀걸이', '찌그러진 동전'],
  wolf: ['늑대 가죽', '늑대 송곳니'],
  gArcher: ['고블린 활', '깃털 화살 묶음'],
  orc: ['오크 방패 조각', '쇠 팔찌'],
  troll: ['트롤 피', '트롤 발톱'],
  goblinKing: ['고블린 왕관'],
  orcChief: ['오크 대장의 도끼'],
  denCore: ['늑대 굴의 뼈 무더기'],
  villageCore: ['고블린 족장의 상자'],
  fortCore: ['오크 요새의 전리품 궤짝'],
};

// ---------- P19 마물 거점(90번 5절) ----------
// guard: 지키는 무리(세력 0일 때 수, 세력 100이면 ×2). raid: 밤 공격대의 섞임(세력에 따라 늘어남). grow: 하루에 오르는 세력.
export const SETTLEMENTS = {
  den: { name: '늑대 굴', icon: '🐺', core: 'denCore', recLv: 1, bounty: 50, grow: 9, guard: { wolf: 4 }, raid: { wolf: 3 }, raidK: 0.6, mult: 0.95, ruins: ['house', 'lumber'] },
  village: { name: '고블린 촌락', icon: '⛺', core: 'villageCore', recLv: 2, bounty: 75, grow: 12, guard: { goblin: 4, gArcher: 2 }, raid: { goblin: 3, gArcher: 1 }, raidK: 0.8, mult: 1.05, ruins: ['house', 'farm', 'house'], spread: true },
  fort: { name: '오크 요새', icon: '🏯', core: 'fortCore', recLv: 4, bounty: 160, grow: 5, guard: { orc: 3, gArcher: 2, troll: 0.5 }, raid: { orc: 2, goblin: 2, gArcher: 1, troll: 0.3 }, raidK: 0.7, mult: 1.1, ruins: ['house', 'quarry', 'tower', 'house'] },
};

// 폐허에서 나오는 옛 사람의 기록(차례대로). 하나 나올 때마다 던전 잠금이 조금 약해진다.
export const LORE = [
  '"던전의 문을 잠근 날, 우리는 열한 명이었다. 돌아온 사람은 없다." — 무너진 집 문설주에 새긴 글',
  '"사슬은 이름으로 묶었다. 우리 이름이 잊히면 사슬도 약해진다." — 우물가 돌판',
  '"밖에 남은 마물이 굴과 촌락을 세웠다. 우리에겐 그들을 몰아낼 사람이 남지 않았다." — 창고 장부의 마지막 장',
  '"누군가 이 마을을 다시 세운다면, 동쪽 망루 아래 묻은 칼을 쓰라." — 망루 기둥의 칼자국',
  '"신의 대리인이 왔다. 몸이 없는 이가 마을을 세울 수 있겠느냐고 우리는 웃었다." — 찢어진 일기',
];

// 교회의 오늘의 축복(새벽마다 하나, 영력을 쓴다)
export const BLESSINGS = [
  { id: 'courage', name: '용기', cost: 25, desc: '모험가의 두려움이 절반만 찬다' },
  { id: 'mend', name: '회복', cost: 25, desc: '교회·여관 치료가 1.7배 빠르다' },
  { id: 'harvest', name: '풍요', cost: 25, desc: '시민이 1.4배 캐고 거둔다' },
];
export const TAX_RATES = [{ id: 0.1, name: '낮음 10%' }, { id: 0.25, name: '보통 25%' }, { id: 0.4, name: '높음 40%' }];

// ---------- 던전 ----------
// rooms: 방마다 마물 무리. 마지막 방에 우두머리. night: 밤에 나오는 마물 섞임.
export const DUNGEONS = [
  {
    id: 'goblin', name: '고블린 굴', recLv: 2, floor: 0x4a3a2a, wall: 0x5a4632, light: 0xffa050,
    night: { goblin: 9, wolf: 4, gArcher: 4 }, field: ['goblin', 'wolf'],
    rooms: [{ goblin: 3 }, { goblin: 3, wolf: 1 }, { gArcher: 2, goblin: 2 }, { wolf: 3, goblin: 2 }, { goblinKing: 1, goblin: 2 }],
    reward: 90,
  },
  {
    id: 'orc', name: '오크 요새', recLv: 4, floor: 0x2e2c30, wall: 0x3a3438, light: 0xff5a40,
    night: { orc: 5, gArcher: 5, goblin: 5, troll: 1 }, field: ['orc', 'gArcher', 'wolf'],
    rooms: [{ orc: 2, gArcher: 2 }, { orc: 3 }, { troll: 1, goblin: 3 }, { orc: 2, troll: 1 }, { orcChief: 1, orc: 2 }],
    reward: 160,
  },
];

// ---------- 기적 ----------
// cost: 영력. cd: 다시 쓸 때까지(초). perNight: 한 밤에 쓸 수 있는 횟수(없으면 제한 없음). perGame: 시험 전체 횟수.
export const MIRACLES = [
  { id: 'light', key: '1', name: '성광', church: 1, cost: 20, cd: 8, r: 4, target: 'ground', desc: '빛 기둥. 범위의 마물에 큰 피해를 주고 2초 멈춘다' },
  { id: 'rain', key: '2', name: '치유의 비', church: 1, cost: 25, cd: 12, r: 6, target: 'ground', desc: '범위 안 모험가의 체력을 3초에 걸쳐 절반 채우고, 건물도 조금 고친다' },
  { id: 'bless', key: '3', name: '축복', church: 1, cost: 15, cd: 6, r: 2.5, target: 'adv', desc: '모험가 한 명. 20초 동안 공격 ×1.6, 빠르기 ×1.3, 두려움 없음' },
  { id: 'ward', key: '4', name: '수호의 결계', church: 2, cost: 40, cd: 4, perNight: 1, r: 6, target: 'ground', desc: '20초 결계. 안의 아군은 피해 절반, 마물은 절반 속도' },
  { id: 'bell', key: '5', name: '용기의 종', church: 2, cost: 30, cd: 4, perNight: 1, target: 'none', desc: '모든 모험가의 두려움이 사라지고 체력 +20%. 물러나던 모험가가 돌아선다' },
  { id: 'revive', key: '6', name: '부활', church: 3, cost: 50, cd: 4, perGame: 3, r: 3, target: 'grave', desc: '쓰러진 모험가를 그 자리에서 바로 되살린다(시험에 3번)' },
];

export const FAITH_MAX = [0, 60, 100, 160];

// 받침에 따라 조사를 고른다: "엘라이(가)" → "엘라가"
export function josa(text) {
  return String(text).replace(/([가-힣0-9A-Za-z])(이\(가\)|을\(를\)|와\(과\)|은\(는\)|\(으\)로)/g, (m, ch, j) => {
    const code = ch.charCodeAt(0);
    let bat = false;
    let rieul = false;
    if (code >= 0xac00 && code <= 0xd7a3) { const f = (code - 0xac00) % 28; bat = f !== 0; rieul = f === 8; }
    else if (/[0-9]/.test(ch)) { bat = '013678'.includes(ch); rieul = '178'.includes(ch); }
    const pick = { '이(가)': bat ? '이' : '가', '을(를)': bat ? '을' : '를', '와(과)': bat ? '과' : '와', '은(는)': bat ? '은' : '는', '(으)로': bat && !rieul ? '으로' : '로' }[j];
    return ch + pick;
  });
}
