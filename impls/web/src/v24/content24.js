// P24(102번): 바깥 정리. 깃발로 병력을 나누고, 무리 대장이 정찰·근원지 공격을 맡는다.
import { BUILD, JOBS } from '../v21/content21.js';

// 병영: 길드 자리를 대신한다. 다 지으면 영주관에 🛡 깃발이 서고 병력 수를 정할 수 있다
export const BARRACKS = { name: '병영', icon: '🛡', cost: { wood: 12, stone: 8 }, work: 18, r: 1.8, hp: 260, unique: true, desc: '다 지으면 영주관에 🛡 깃발이 선다. 깃발을 오른쪽으로 끌어 병력 수를 정한다(일꾼 중 덜 급한 사람부터 병사가 됨).' };
export const MENU24 = ['house', 'fence', 'tower', 'barracks'];

// 공유 표에 병영·병사를 더한다(P22 판에는 쓰이지 않는다)
export function installContent() {
  BUILD.barracks ||= BARRACKS;
  JOBS.soldier ||= { name: '병사', icon: '🛡', shirt: 0x8a2a2a, desc: '깃발에 모여 지키고, 무리 대장을 따라 정찰하거나 굴을 친다' };
}

export const SOLDIER = { hp: 60, atk: 9, range: 1.8, cd: 1.0, speed: 4.3 };
export const TRAITS = {
  reckless: { name: '무모함', icon: '🔥', retreat: -18, push: 12 },
  coward: { name: '겁쟁이', icon: '🐇', retreat: 18, push: -10 },
  calm: { name: '침착', icon: '🧊', retreat: 0, push: 0 },
};
export const TRAIT_KEYS = Object.keys(TRAITS);

// 수치(102번 4절 제안값)
export const Z = {
  fight: 8, // ⚔ 전투 구역 = 8m 규칙
  leave: 16, // 🩸 체력이 모자라면 떠남 구역의 끝(그 밖 = 🏃 바로 떠남)
  leaveHp: 0.4,
  manorPad: 15, // 영주관 깃발: 마을 영역 + 15m = 🩸
  scoutR: 40,
  downSec: 60,
  restSec: 20,
  newCitSec: 90,
  armorSec: 5,
  healPerSec: 0.02,
  carrySpeed: 0.7,
  threatR: 25, // 굴 위협 범위: 집·건물을 놓을 수 없다
  dialR: 250, // 다이얼 반경(화면 px)
  dragPx: 6,
};

// 강화 트리(길드·모험가 대신 병력 가지)
export const TREE24 = [
  { id: 'manorHp', icon: '🏛', name: '영주관 체력', fx: (l) => `체력 +${60 * l}`, step: '체력 +60', max: 5, cost: [15, 25, 40, 60, 85] },
  { id: 'manorAtk', icon: '🏹', name: '영주관 쇠뇌', fx: (l) => `피해 +${40 * l}% · 사거리 +${2 * l}`, step: '피해 +40% · 사거리 +2', max: 3, cost: [20, 35, 55] },
  { id: 'startRes', icon: '📦', name: '시작 창고', fx: (l) => `🪵+${15 * l} 🪨+${6 * l}`, step: '🪵+15 🪨+6', max: 3, cost: [10, 20, 40] },
  { id: 'startCit', icon: '🛏', name: '영주관 방', fx: (l) => `방 ${1 + l}칸 · 처음 시민 ${1 + l}명`, step: '영주관 방 +1(처음 시민 +1)', max: 4, cost: [10, 20, 35, 55] },
  { id: 'tower0', icon: '🗼', name: '첫 망루', fx: () => '처음부터 망루 1채', step: '처음부터 망루 1채(굴 쪽)', max: 1, cost: [50] },
  { id: 'fenceHp', icon: '🚧', name: '단단한 울타리', fx: (l) => `체력 +${50 * l}%`, step: '울타리 체력 +50%', max: 2, cost: [25, 45] },
  { id: 'gather', icon: '⛏', name: '손 빠른 시민', fx: (l) => `캐기 +${20 * l}%`, step: '캐는 속도 +20%', max: 2, cost: [25, 45] },
  { id: 'barracks0', icon: '🛡', name: '처음부터 병영', fx: () => '병영이 서 있는 채로 시작', step: '병영이 서 있는 채로 시작', max: 1, cost: [35] },
  { id: 'soldierHp', icon: '❤', name: '튼튼한 병사', fx: (l) => `병사 체력 +${25 * l}%`, step: '병사 체력 +25%', max: 3, cost: [20, 35, 55] },
  { id: 'soldierAtk', icon: '⚔', name: '날 선 창', fx: (l) => `병사 공격 +${25 * l}%`, step: '병사 공격 +25%', max: 3, cost: [20, 35, 55] },
  { id: 'armorFast', icon: '🥾', name: '빠른 무장', fx: (l) => `갑옷 입기 ${5 - 2 * l}초`, step: '갑옷 입기 −2초', max: 2, cost: [15, 30] },
];
