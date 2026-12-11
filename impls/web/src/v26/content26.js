// P26(107번): P25 위에 104번 3절 할 일 7개를 얹은 판.
// 울타리 역할 · 강화 깊이 · 신중한 확장 · 병력 나누기 · 보스 균형 · 처음 5분 · 콘텐츠 양
import { BUILD } from '../v21/content21.js';
import { STAGES, TREE25, MENU25 } from '../v25/content25.js';

// ---------- 지역: 보스 체력 다시 맞춤 · 특수 적 · 지역 사건 ----------
// 보스(P25: 2500 · 5000 · 9000) → 기본 병사 11명이 22초에 약 1,100을 깎았다. 망루·울타리 망루·강화와 함께 잡을 만하게 낮춘다.
const BOSS_HP = [1600, 3600, 6800];
const SPECIAL = {
  wolf: { kind: 'boar', name: '멧돼지', icon: '🐗', share: 0.15, hpK: 3, speedK: 0.9, bldK: 2, color: 0x6a4a30, text: '🐗 멧돼지: 사람을 지나쳐 건물로 돌진(체력 ×3)' },
  goblin: { kind: 'archer', name: '고블린 궁수', icon: '🏹', share: 0.2, hpK: 0.8, speedK: 1, range: 7, cd: 1.6, text: '🏹 고블린 궁수: 7m 밖에서 사람을 쏜다' },
  undead: { kind: 'wraith', name: '망령', icon: '👻', share: 0.2, hpK: 0.6, speedK: 1.2, text: '👻 망령: 울타리를 지나 들어온다(체력 ×0.6)' },
};
const EVENT = {
  wolf: { day: 3, kind: 'moon', icon: '🌕', name: '보름달', text: '그날 밤 무리 ×1.5 · 처치 에테론 ×2' },
  goblin: { day: 5, kind: 'fire', icon: '🔥', name: '불타는 날', text: '하루 동안 횃불 고블린이 두 배' },
  undead: { day: 7, kind: 'mist', icon: '🌫', name: '짙은 안개', text: '하루 동안 망루가 느려지고(연사 ×0.6) 망령이 두 배' },
};
export const STAGES26 = STAGES.map((s, i) => ({ ...s, boss: { ...s.boss, hp: BOSS_HP[i] }, special: SPECIAL[s.id], event: EVENT[s.id] }));

// ---------- 건물: 가시 덫 · 훈련장 ----------
export const B26 = {
  trap: { name: '가시 덫', icon: '🪤', cost: { wood: 8, stone: 2 }, work: 8, r: 1.0, hp: 90, model: 'trap', desc: '밟은 적에게 초당 피해. 밟히면 닳는다(오른쪽 클릭 🔧 수리). 영역 50칸마다 +1개.' },
  yard: { name: '훈련장', icon: '🎯', cost: { wood: 22, stone: 16 }, work: 22, r: 2.0, hp: 260, unique: true, model: 'guild', lock: 'uYard', desc: '병사 공격 간격 −20% · 영주관 곁 병사가 두 배 빨리 낫는다.' },
};
export const MENU26 = [...MENU25, 'trap', 'yard'];

export function installContent26() {
  for (const [k, v] of Object.entries(B26)) BUILD[k] = { ...(BUILD[k] || {}), ...v };
}

export const Z26 = {
  cellCost: 0.5, // 새로 칠하는 칸마다 🪵(2칸에 🪵1)
  brushStart: 2, // 붓 3×3(P25와 같음). 1칸 붓은 끌어도 가는 선이라 칠이 안 되는 것처럼 보였다
  brushMax: 3,
  fenceHp: 150, // P25 70
  towerNear: 7, // 서 있는 울타리 칸이 이 안이면 '울타리 망루'
  towerFenceK: 1.6, // 울타리 망루 연사
  trapR: 2.4,
  trapDps: 10,
  trapWear: 3, // 밟은 적 하나당 초당 닳음
  trapBase: 2,
  trapPerCells: 50,
  yardCd: 0.8,
  yardHeal: 2,
  mistTower: 0.6,
};

// ---------- 강화 트리: 더 깊게 + 지역마다 새 가지 ----------
const grow = (cost, max) => { const c = [...cost]; while (c.length < max) c.push(Math.round(c[c.length - 1] * 1.45 / 5) * 5); return c; };
const DEEP = { manorHp: 8, manorAtk: 7, gatherSpd: 6, towerDmg: 8, soldierHp: 8, soldierAtk: 8, terrWide: 8, fenceHp: 6 };
const NEW = [
  { id: 'trapUp', stage: 1, icon: '🪤', name: '날카로운 덫', fx: (l) => `덫 피해 +${40 * l}%`, step: '덫 피해 +40%', max: 3, cost: [20, 35, 55] },
  { id: 'uYard', stage: 1, icon: '🎯', name: '훈련장 열기', fx: () => '🎯 훈련장을 지을 수 있다', step: '🎯 훈련장(공격 간격 −20% · 마을 회복 ×2)', max: 1, cost: [35] },
  { id: 'stoneFence', stage: 2, icon: '🧱', name: '돌 울타리', fx: (l) => `울타리가 받는 피해 −${25 * l}%`, step: '울타리가 받는 피해 −25%', max: 2, cost: [40, 70] },
  { id: 'bossBane', stage: 2, icon: '👑', name: '거인 사냥', fx: (l) => `보스에게 주는 피해 +${25 * l}%`, step: '보스에게 주는 피해 +25%', max: 3, cost: [35, 60, 90] },
  { id: 'holyGround', stage: 3, icon: '🕯', name: '성스러운 땅', fx: (l) => `해골이 다시 일어날 확률 −${50 * l}%`, step: '해골이 다시 일어날 확률 −50%', max: 2, cost: [40, 70] },
  { id: 'veteran', stage: 3, icon: '🎖', name: '노련한 병사', fx: (l) => `병사 체력·공격 +${10 * l}%`, step: '병사 체력·공격 +10%', max: 3, cost: [50, 80, 120] },
];
export const TREE26 = [
  ...TREE25.map((n) => (DEEP[n.id] ? { ...n, max: DEEP[n.id], cost: grow(n.cost, DEEP[n.id]) } : n)),
  ...NEW,
];
// 지역 번호(0부터)까지 열린 가지만
export const tree26 = (si) => TREE26.filter((n) => !n.stage || n.stage <= si + 1);

// ---------- 처음 5분 안내 ----------
export const GUIDE26 = [
  { id: 'start', icon: '🏛', text: '영주관 자리를 고른다', hint: '지도에서 왼쪽 클릭' },
  { id: 'edit', icon: '🗺', text: '영역을 넓힌다', hint: '땅을 오른쪽으로 끌기 → 🗺 영역 편집 · 왼쪽 끌기로 칠함(새 칸 2개에 🪵1)' },
  { id: 'barracks', icon: '🛡', text: '병영을 짓는다', hint: '오른쪽 끌기 → 🔨 짓기 → 🛡 병영 (또는 2키)' },
  { id: 'troops', icon: '⚔', text: '병력 수를 정한다', hint: '영주관 위 🛡 깃발을 오른쪽으로 끌기' },
  { id: 'flag', icon: '🚩', text: '깃발을 꽂아 병사를 보낸다', hint: '땅을 오른쪽 클릭 · 깃발을 오른쪽으로 끌면 마을에 남길 수' },
  { id: 'night', icon: '🌙', text: '첫 밤을 버틴다', hint: '해가 지면 길목(🔻)에서 큰 무리가 온다' },
  { id: 'lair', icon: '💥', text: '소굴을 무너뜨린다', hint: '소굴 곁에 깃발을 꽂으면 병사가 친다' },
];
