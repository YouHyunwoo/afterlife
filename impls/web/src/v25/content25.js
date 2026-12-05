// P25(103번): 마을 영역 칠하기 · 깃발 하나로 행군 · 부피 · 가장자리 무리와 소굴 · 3스테이지.
import { BUILD, JOBS } from '../v21/content21.js';

// ---------- 스테이지 ----------
export const STAGES = [
  {
    id: 'wolf', name: '늑대 숲', icon: '🌲', days: 5, gates: 3, k: 1,
    pal: { low: 0x4f6a3e, hill: 0x7d8a52, ramp: 0xc29a5c, road: 0x9a8a6a, rock: 0x3d3850, peak: 0x6a6480, snow: 0xd8dcea },
    sky: { day: 0x1d2b33, night: 0x04060a, ground: 0x3f4c36 },
    mtn: 1, mesa: 0.8,
    foe: { name: '늑대', icon: '🐺', kind: 'wolf', color: 0x6a6a72 },
    elite: { name: '우두머리 늑대', icon: '🐺‼', kind: 'wolf', color: 0x3a2a2a },
    lair: { name: '늑대 굴', icon: '🕳', model: 'den' },
    where: '숲',
    // 지역 특성: 늑대는 빠르다(걸음 ×1.25)
    trait: { kind: 'fast', speed: 1.25, text: '🐺 빠르다: 걸음 ×1.25 · 밖에 나온 시민을 먼저 노린다' },
    boss: { name: '달그림자 늑대왕', icon: '🐺👑', kind: 'wolf', color: 0x2a2a3a, scale: 5.5, hp: 2500, slam: 35, bld: 40, speed: 3.2, body: 2.8 },
  },
  {
    id: 'goblin', name: '고블린 구릉', icon: '🍂', days: 10, gates: 4, k: 1.4,
    pal: { low: 0x7a7440, hill: 0xa08f52, ramp: 0xc8a060, road: 0xa08860, rock: 0x5a4838, peak: 0x8a7258, snow: 0xe0d0a8 },
    sky: { day: 0x30281c, night: 0x0a0704, ground: 0x5a5430 },
    mtn: 0.8, mesa: 1.5,
    foe: { name: '고블린', icon: '👺', kind: 'gob', skin: 0x6a9a3a, shirt: 0x6a4a2a, pants: 0x3a2a1a, weapon: 'club', scale: 0.62 },
    elite: { name: '홉고블린', icon: '👹', kind: 'gob', skin: 0x8a5a3a, shirt: 0x4a2a1a, pants: 0x2a1a10, weapon: 'axe', scale: 0.95, fenceK: 2 },
    lair: { name: '고블린 촌락', icon: '🏚', model: 'village' },
    where: '구릉',
    // 지역 특성: 횃불 고블린(10마리에 3)은 사람을 지나쳐 건물·울타리를 먼저 태운다(건물 피해 ×2.5)
    trait: { kind: 'sapper', share: 0.3, bld: 2.5, text: '🔥 횃불 고블린: 사람을 지나쳐 건물·울타리를 먼저 태운다(건물 피해 ×2.5)' },
    boss: { name: '바위 트롤 대족장', icon: '🧌👑', kind: 'gob', skin: 0x6a7a5a, shirt: 0x5a3a20, pants: 0x3a2a1a, weapon: 'axe', scale: 4.8, hp: 5000, slam: 50, bld: 60, speed: 2.6, body: 3.0 },
  },
  {
    id: 'undead', name: '망자의 늪', icon: '🌫', days: 15, gates: 4, k: 1.9,
    pal: { low: 0x42605a, hill: 0x58746c, ramp: 0x7a7a60, road: 0x6a6a58, rock: 0x2a2838, peak: 0x4a4658, snow: 0x9aa0b0 },
    sky: { day: 0x55666a, night: 0x0c1412, ground: 0x4a5e52 },
    mtn: 0.6, mesa: 0.6,
    foe: { name: '해골 병사', icon: '💀', kind: 'bone', skin: 0xe8e0c8, shirt: 0xb8b0a0, pants: 0x9a9488, weapon: 'sword', scale: 0.8 },
    elite: { name: '구울', icon: '🧟', kind: 'bone', skin: 0x7a9a8a, shirt: 0x3a4a44, pants: 0x2a3430, weapon: 'none', scale: 1.05, slow: 0.75 },
    lair: { name: '버려진 묘지', icon: '🪦', model: 'grave' },
    where: '늪',
    // 지역 특성: 해골은 절반 확률로 4초 뒤 다시 일어난다(체력 절반 · 한 번만)
    trait: { kind: 'revive', chance: 0.5, delay: 4, text: '💀 다시 일어남: 쓰러진 해골의 절반이 4초 뒤 다시 선다(한 번)' },
    boss: { name: '무덤 거인', icon: '💀👑', kind: 'bone', skin: 0xd8d0b8, shirt: 0x6a6458, pants: 0x4a463e, weapon: 'sword', scale: 5.2, hp: 9000, slam: 70, bld: 80, speed: 2.2, body: 3.2 },
  },
];

// ---------- 건물(중세 판타지) ----------
// model: models18의 건물 모양 이름. lock: 강화 노드 id(사야 열림)
export const B25 = {
  barracks: { name: '병영', icon: '🛡', cost: { wood: 12, stone: 8 }, work: 18, r: 1.8, hp: 260, unique: true, model: 'outpost', desc: '다 지으면 영주관에 🛡 깃발이 선다. 깃발을 오른쪽으로 끌어 병력 수를 정한다.' },
  church: { name: '교회', icon: '⛪', cost: { wood: 20, stone: 24 }, work: 28, r: 2.0, hp: 300, unique: true, model: 'church', lock: 'uChurch', desc: '영역 안 병사·시민이 세 배 빨리 낫는다. 새벽마다 영주관 체력 +25%.' },
  smithy: { name: '대장간', icon: '⚒', cost: { wood: 18, stone: 20 }, work: 24, r: 1.8, hp: 260, unique: true, model: 'shop', lock: 'uSmithy', desc: '병사 공격 +30% · 체력 +20%.' },
  inn: { name: '여관', icon: '🍺', cost: { wood: 26, stone: 10 }, work: 24, r: 2.0, hp: 240, unique: true, model: 'inn', lock: 'uInn', desc: '새 시민이 두 배 빨리 온다 · 잠자리 +2.' },
  sawmill: { name: '제재소', icon: '🪚', cost: { wood: 16, stone: 12 }, work: 20, r: 1.8, hp: 220, unique: true, model: 'lumber', lock: 'uSaw', desc: '나무·돌 캐기 +30%.' },
};
export const MENU25 = ['tower', 'barracks', 'church', 'smithy', 'inn', 'sawmill'];
export const AUTO = ['house', 'fence']; // 마을이 알아서 짓는다

export function installContent25() {
  for (const [k, v] of Object.entries(B25)) BUILD[k] = { ...(BUILD[k] || {}), ...v };
  BUILD.inn.beds = 2;
  JOBS.soldier ||= { name: '병사', icon: '🛡', shirt: 0x8a2a2a, desc: '깃발로 행군하고, 가는 길의 적과 싸운다' };
}

export const SOLDIER25 = { hp: 60, atk: 9, range: 1.8, cd: 1.0, speed: 4.3, sight: 10 };

// 부피(반지름 m)
export const BODY = { cit: 0.35, soldier: 0.45, foe: 0.5, elite: 0.75 };

export const Z25 = {
  cellsBase: 240, // 칠할 수 있는 영역 칸(2m 칸)
  cellsStep: 60,
  cellsPerHouse: 40,
  lairThreat: 25,
  regen: 0.02, // 가만히 있으면 초당
  churchRegen: 3,
  healAt: 0.35, // 마을 병사가 치료하러 가는 체력
  healDone: 0.95,
  healK: 4, // 치료 자리에서는 4배 빨리
  flagReach: 6, // 깃발이 소굴 곁이면 친다
  dialR: 250,
  dragPx: 6,
};

// 강화 트리(P25): 영주관 · 살림(캐기·짓기) · 망루 · 병력 · 영역 · 건물 열기
const C5 = [20, 35, 55, 80, 110];
export const TREE25 = [
  // 영주관
  { id: 'manorHp', icon: '🏛', name: '영주관 체력', fx: (l) => `체력 +${60 * l}`, step: '체력 +60', max: 5, cost: [15, 25, 40, 60, 85] },
  { id: 'manorAtk', icon: '🏹', name: '영주관 쇠뇌', fx: (l) => `피해 +${40 * l}% · 사거리 +${2 * l}`, step: '피해 +40% · 사거리 +2', max: 5, cost: C5 },
  { id: 'startCit', icon: '🛏', name: '영주관 방', fx: (l) => `방 ${3 + l}칸 · 처음 시민 ${3 + l}명`, step: '영주관 방 +1(처음 시민 +1)', max: 6, cost: [10, 20, 35, 55, 80, 110] },
  { id: 'startRes', icon: '📦', name: '시작 창고', fx: (l) => `🪵+${15 * l} 🪨+${6 * l}`, step: '🪵+15 🪨+6', max: 5, cost: [10, 20, 40, 60, 85] },
  // 살림
  { id: 'gatherSpd', icon: '⛏', name: '캐는 속도', fx: (l) => `나무·돌 캐기 +${10 * l}%`, step: '캐기 +10%', max: 5, cost: [15, 25, 40, 60, 85] },
  { id: 'carryUp', icon: '🧺', name: '캐는 양', fx: (l) => `한 번에 ${3 + l}개씩 나른다`, step: '한 번에 나르는 양 +1', max: 3, cost: [20, 40, 65] },
  { id: 'buildSpd', icon: '🔨', name: '짓는 속도', fx: (l) => `짓기·고치기 +${15 * l}%`, step: '짓기·고치기 +15%', max: 3, cost: [20, 35, 55] },
  { id: 'walkSpd', icon: '👟', name: '시민 걸음', fx: (l) => `시민 걸음 +${8 * l}%`, step: '시민 걸음 +8%', max: 3, cost: [10, 20, 35] },
  // 망루
  { id: 'tower0', icon: '🗼', name: '첫 망루', fx: () => '처음부터 망루 1채', step: '처음부터 망루 1채', max: 1, cost: [40] },
  { id: 'towerDmg', icon: '🎯', name: '망루 화살', fx: (l) => `망루 피해 +${30 * l}%`, step: '망루 피해 +30%', max: 5, cost: C5 },
  { id: 'towerSpd', icon: '⏱', name: '망루 연사', fx: (l) => `망루 공격 간격 −${10 * l}%`, step: '망루 공격 간격 −10%', max: 4, cost: [25, 40, 60, 85] },
  // 병력
  { id: 'barracks0', icon: '🛡', name: '처음부터 병영', fx: () => '병영이 서 있는 채로 시작', step: '병영이 서 있는 채로 시작', max: 1, cost: [30] },
  { id: 'troopStart', icon: '🪖', name: '훈련된 신병', fx: (l) => `처음 시민 +${l} · 병영이 있으면 병사 ${l}명으로 시작`, step: '처음 시민 +1(병영이 있으면 병사로 시작)', max: 3, cost: [30, 50, 75] },
  { id: 'soldierHp', icon: '❤', name: '튼튼한 병사', fx: (l) => `병사 체력 +${25 * l}%`, step: '병사 체력 +25%', max: 5, cost: C5 },
  { id: 'soldierAtk', icon: '⚔', name: '날 선 창', fx: (l) => `병사 공격 +${25 * l}%`, step: '병사 공격 +25%', max: 5, cost: C5 },
  { id: 'soldierSpd', icon: '🐎', name: '빠른 행군', fx: (l) => `병사 걸음 +${10 * l}%`, step: '병사 걸음 +10%', max: 3, cost: [15, 30, 50] },
  // 영역 · 울타리
  { id: 'terrWide', icon: '🗺', name: '넓은 영역', fx: (l) => `영역 +${60 * l}칸`, step: '칠할 수 있는 영역 +60칸', max: 6, cost: [15, 30, 50, 75, 105, 140] },
  { id: 'fenceHp', icon: '🚧', name: '단단한 울타리', fx: (l) => `체력 +${50 * l}%`, step: '울타리 체력 +50%', max: 4, cost: [25, 45, 70, 100] },
  // 건물 열기
  { id: 'uChurch', icon: '⛪', name: '교회 열기', fx: () => '⛪ 교회를 지을 수 있다', step: '⛪ 교회(회복 ×3 · 새벽 영주관 +25%)', max: 1, cost: [30] },
  { id: 'uSmithy', icon: '⚒', name: '대장간 열기', fx: () => '⚒ 대장간을 지을 수 있다', step: '⚒ 대장간(병사 공격 +30% · 체력 +20%)', max: 1, cost: [35] },
  { id: 'uInn', icon: '🍺', name: '여관 열기', fx: () => '🍺 여관을 지을 수 있다', step: '🍺 여관(새 시민 ×2 · 잠자리 +2)', max: 1, cost: [25] },
  { id: 'uSaw', icon: '🪚', name: '제재소 열기', fx: () => '🪚 제재소를 지을 수 있다', step: '🪚 제재소(캐기 +30%)', max: 1, cost: [25] },
];

// 에테론(P25): 처치는 적게, 소굴·새벽·클리어로 크게. (전: 일반 ✨1 · 엘리트 ✨5 · 새벽 ✨15 · 게임 10초마다 ✨1 · 소굴 ✨10×지역 · 클리어 ✨30×지역)
export const ETER25 = {
  kill: 0.25, // 일반 적 4마리에 ✨1
  elite: 2,
  dawn: 10,
  lair: 40, // ×지역 번호
  clear: 50, // ×지역 번호
};

// 망루: 지을수록 비싸지고, 영역 넓이에 따라 수가 막힌다
export const TOWER25 = { costGrow: 1.18, base: 3, perCells: 40 };

// 무리 리듬(게임 초): 날마다 커지고 잦아진다. 새벽 뒤 정비 시간 · 4일마다 고요한 낮(그날 밤은 ×1.4)
export const WAVE25 = { dawnCalm: 12, quietEvery: 4, quietNight: 1.4, dayMin: 4, dayShrink: 0.5, darkMin: 3, darkShrink: 0.3 };
