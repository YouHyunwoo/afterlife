// P26(gem P01): 운명 나무 되돌림 첫 판의 정의와 수치.
// 기획 항목: N01 화로 · N03 동료 · N10 운명 나무 · N11 만남과 빌드 · N12 밤 · N05 보석 시험(단순판)

export const BRANCHES = ['courage', 'guard', 'purify'];

export const BRANCH = {
  courage: { name: '용기', color: 0xe8664a, css: '#e8664a', gem: '용기의 보석' },
  guard: { name: '수호', color: 0xd9a441, css: '#d9a441', gem: '수호의 보석' },
  purify: { name: '정화', color: 0xb59cf0, css: '#b59cf0', gem: '정화의 보석' },
};

// 직업 9개(N03). 동작은 갈래별로 단순하게: 용기 공격 · 수호 벽 수리와 버팀 · 정화 빛 도트와 회복
export const JOBS = [
  { id: 'swordsman', name: '검사', branch: 'courage' },
  { id: 'hunter', name: '사냥꾼', branch: 'courage' },
  { id: 'shieldbearer', name: '방패병', branch: 'courage' },
  { id: 'carpenter', name: '목수', branch: 'guard' },
  { id: 'smith', name: '대장장이', branch: 'guard' },
  { id: 'mason', name: '석공', branch: 'guard' },
  { id: 'priest', name: '사제', branch: 'purify' },
  { id: 'herbalist', name: '약초꾼', branch: 'purify' },
  { id: 'lampkeeper', name: '등불지기', branch: 'purify' },
];

// 동료가 될 수 없는 마을 사람 직업(N02: 동료 직업을 가진 사람만 합류 권유)
export const VILLAGE_ONLY = [
  { id: 'farmer', name: '농부' },
  { id: 'merchant', name: '상인' },
];

export const NAMES = ['오렌', '미라', '한스', '세아', '토빈', '엘라', '부르', '니나', '카엘', '루드', '아샤', '벤', '이소', '마르타', '고든', '리엔', '도라', '페일', '유난', '키르'];

// 수치 묶음(P01-plan.md). 하루 2분으로 줄인 것만 기획 값(N12, 5분)과 다르다.
export const P26 = {
  dayLen: 70, duskLen: 15, nightLen: 35, // 하루 120초
  daysToWin: 10, gemsToWin: 2,
  mapHalf: 46,
  lightR: 9, // 화로 불빛 반경
  hearthHp: 150,
  playerHp: 100, playerSpeed: 7.2, regenInLight: 3,
  slashDmg: 30, slashRange: 2.8, slashArc: 1.25, slashCd: 0.42,
  rollSpeed: 20, rollTime: 0.22, rollCd: 0.9,
  // 만남(N11)
  tiltStep: 5, tiltDayCap: 10, shareMin: 0.25, shareMax: 0.5, noBuildDays: 3, noBuildBonus: 10, beforeBuildBonus: 10,
  wanderersPerDay: [1, 2], secondWanderer: 0.3, // 하루 1~2명(둘째는 30%)
  slots: 4,
  villageTalksToJoin: 2,
  // 운명 나무(N10)
  rewindPerDay: 10, repeatMult: 1.5,
  eteronPerNight: 10, eteronPerGem: 50,
  // 밤(N12 · N16)
  packBase: 6, packPerDay: 3, goblinFromDay: 3, twoDirsFromDay: 4, spawnSpread: 14,
  trialDelay: 2, trialMult: 1.8,
  fenceCost: 2, fenceHp: 60,
};

export const MONSTER = {
  wolf: { name: '늑대', hp: 28, speed: 5.4, dmg: 5, cd: 1.0, r: 0.45, color: 0x8a8f99 },
  goblin: { name: '고블린', hp: 60, speed: 3.7, dmg: 8, cd: 1.1, r: 0.45, color: 0x5d8f3a },
  brute: { name: '시험의 거대 마물', hp: 800, speed: 2.7, dmg: 26, cd: 1.4, r: 1.2, color: 0x9a2f2f },
};

export const COMPANION = {
  courage: { hp: 60, dmg: 14, cd: 0.7, range: 1.6, chase: 13, speed: 6.2 },
  guard: { hp: 95, dmg: 8, cd: 1.0, range: 1.5, chase: 6, speed: 5.2, repair: 10 },
  purify: { hp: 55, dot: 4, heal: 2, speed: 5.2 },
};

// 0..1 결정적 난수(mulberry32)
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
