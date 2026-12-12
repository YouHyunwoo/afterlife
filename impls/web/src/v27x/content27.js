// P27(108번): 하루 체크포인트. 하루를 버틸 때마다 마을을 기억하고, 밤에 무너지면 베이스캠프를 거쳐 그날 낮부터 이어 한다.
import { BUILD } from '../v21/content21.js';
import { STAGES26, TREE26, MENU26 } from '../v26x/content26.js';

// ---------- 2차(사용자 피드백 2026-12-06): 수치 · 영역 · 집 · 망루 · 바이옴 ----------
export const Z27 = {
  cellsBase: 110, // 칠할 수 있는 영역(P26 240). 강화 🗺 넓은 영역으로 늘린다
  cellsStep: 40,
  towerCost: { wood: 10, stone: 4 }, // 1일째에 하나 지을 만하게(P26 🪵18 🪨14)
  towerGrow: 1.12, // 지을수록 조금씩 비싸짐(수 제한은 없음)
  foeHp: 0.6, // 적 체력 ×(보스 포함)
  startEter: 20, // 처음 한 번: 바이옴을 칠해 볼 에테론
  repairEvery: 2, // 쉴 때 자동 수리 살피기(게임 초)
  // 3차(사용자 피드백 2026-12-06): 울타리가 영주관 사거리 밖 · 자원이 남아돎
  manorPad: 4, // 영주관 사거리 = √(기본 영역 넓이/π) + 4m (110칸 ≈ 15.8m). 예전 9m는 울타리에 못 닿았다
  landCost: { wood: 40, stone: 20 }, landGrow: 1.35, landStep: 20, // 🪵·🪨로 영역 +20칸(살수록 ×1.35)
  fenceLook: { postH: 1.45, postVar: 0.3, picketH: 1.05, picketVar: 0.25, picketGap: 0.7, lean: 0.14, rails: [0.5, 1.0], sag: 0.015 }, // 5차: 절차적 울타리 모양
  fenceStep: 2.0, fenceSnap: 1.6, fenceReach: 3, // 4차: 그은 울타리 칸 길이 · 끝 붙이는 거리 · 영역에서 몇 칸(2m)까지 그을 수 있나
};
// 집은 플레이어가 짓는다(맨 앞)
export const MENU27 = ['house', ...MENU26];

// 바이옴: 에테론으로 칠하고 덧칠하면 단계가 쌓인다. 단계마다 자원이 나오는 횟수 2번
export const BIO27 = {
  max: 5,
  perLevel: 2,
  natural: 1, // 처음 숲·바위밭: 한 번씩만 다시 자라고 사라진다. 4차: 자원은 줄이지 않고 쓸 곳(울타리 그리기 · 영역 사기)을 늘린다
  costPer: 0.5, // 칸-단계마다 ✨(칸 2개를 한 단계 = ✨1)
  rate: 0.006, // 초당 · 단계마다 자원이 나올 확률(5단계 칸 ≈ 33초에 하나)
  amount0: 0.4, amountPer: 0.15, // 자원 하나의 양 = 기본 × (0.4 + 0.15 × 단계)
  lairGap: 12,
  color: [null, [70, 190, 80], [175, 170, 200]],
  types: [null, { icon: '🌲', name: '숲', res: '🪵 나무' }, { icon: '🪨', name: '바위밭', res: '🪨 돌' }],
};

export function installContent27() {
  BUILD.tower = { ...BUILD.tower, cost: { ...Z27.towerCost } };
  BUILD.house = { ...BUILD.house, desc: '🛏 2명이 산다. 빈 잠자리가 있으면 새 시민이 온다. 영역 안 어디든 직접 짓는다.' };
}

// 지역(스테이지) 날 수: 10 · 12 · 15
const DAYS = [10, 12, 15];
const EVENT_DAY = [6, 7, 9]; // 지역 사건(보름달 등)을 늦춘다: 3일째 보름달은 첫 패배 직후라 너무 셌다
export const STAGES27 = STAGES26.map((s, i) => ({ ...s, days: DAYS[i], event: s.event && { ...s.event, day: EVENT_DAY[i] } }));

// 밤 무리 크기(사용자 요청 2026-12-06: "2일째쯤 한 번 지도록").
// 자동 플레이(1일째 망루 1 + 집 1, 2일째 망루 1 + 집 1)로 맞춤: 1일째 밤 영주관 67%로 버팀 · 2일째 밤 무너짐 ·
// 영주관 쇠뇌 1 + 체력 1을 사면 2일째를 넘긴다. 그 뒤는 하루 +4 정도로 완만하게.
export const NIGHT27 = {
  first: 7, second: 26, perDay: 6, sq: 0.4, // 1일째 7 · 2일째 26 · 그 뒤 26 + 6(d−2) + 0.4(d−2)² (3차: 영주관 사거리가 울타리에 닿아 18은 너무 쉬웠다)
  dusk: 0.55, chunk: 0.1125, chunks: 4, // 해 질 녘에 55%가 몰려오고 나머지는 밤 동안 네 번
  eliteFrom: 3, // 이 날부터 해 질 녘에 엘리트
  twoGatesFrom: 3, // 이 날부터 길목 두 곳
};
export function nightBudget(day, k = 1) {
  const N = NIGHT27;
  const d = day - 2;
  const b = day <= 1 ? N.first : N.second + N.perDay * d + N.sq * d * d;
  return b * (0.8 + 0.2 * k);
}

// 소굴: 3일째 새벽부터 이틀마다 하나(최대 3)
export const LAIR27 = { first: 2, every: 2, max: 3 };

// 강화: 이어 하기와 맞지 않는 '시작할 때만' 강화는 뺀다. 1지역에서는 도달한 날마다 가지가 열린다
const START_ONLY = ['startCit', 'startRes', 'tower0', 'barracks0', 'troopStart'];
const DAY_GATE = {
  towerDmg: 2, towerSpd: 2,
  fenceHp: 3, uSaw: 3, uInn: 3,
  soldierHp: 4, soldierAtk: 4, soldierSpd: 4, uChurch: 4,
  uSmithy: 5, trapUp: 5, uYard: 6,
};
export const TREE27 = TREE26.filter((n) => !START_ONLY.includes(n.id)).map((n) => (DAY_GATE[n.id] ? { ...n, day: DAY_GATE[n.id] } : n));
// 지역 번호(0부터) · 그 지역에서 가장 멀리 간 날 → 열린 가지
export const open27 = (n, si, reached) => (!n.stage || n.stage <= si + 1) && (si > 0 || !n.day || n.day <= reached);
export const tree27 = (si, reached) => TREE27.filter((n) => open27(n, si, reached));
