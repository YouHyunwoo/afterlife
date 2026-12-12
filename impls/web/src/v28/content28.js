// P28(gem P03 · 가설 H02): NPC 만남 상황 첫 판의 정의와 수치. 계획: gem/builds/prototypes/P03-plan.md
import { P26 } from '../v26/content26.js';

export const P28 = {
  ...P26,
  dayLen: 120, duskLen: 10, nightLen: 30, // 하루 160초
  days: 3,
  packBase: 5, packPerDay: 3, goblinFromDay: 2, twoDirsFromDay: 3, spawnSpread: 10,
  // 만남(N11 3.0.0)
  encPerDay: 4,
  encDistMin: 17, encDistMax: 34,
  huntWolves: 3, huntNpcDmg: 6, huntNpcCd: 1.4,
  dangerAt: [20, 55], dangerTime: 40, dangerMobs: 5,
  banditHp: 120, banditDmg: 10, banditSpeed: 5.2, bribeWood: 3,
  rescueChops: 3, followSpeed: 3, ambushWolves: 2, carriedHp: 60,
  tiltHelp: 5,
};

// 상황 네 가지
export const ENC = {
  hunt: { icon: '🏹', name: '사냥 중', color: 0xffa040, css: '#ffa040' },
  danger: { icon: '🆘', name: '위험에 처함', color: 0xff3a3a, css: '#ff5a5a' },
  hostile: { icon: '⚔', name: '적대', color: 0xb02a4a, css: '#e0507a' },
  help: { icon: '🩹', name: '도움 필요', color: 0x5ad07a, css: '#6fe08a' },
};
export const ENC_KINDS = ['hunt', 'danger', 'hostile', 'help'];

export const BANDIT = { name: '도적', hp: 120, speed: 5.2, dmg: 10, cd: 1.0, r: 0.5, color: 0x5a3a4a };

// P28b(gem P04.1): 맞바꿈 장치. 상황마다 손해 없는 정답이 있어 "어떻게 풀지" 고민이 없었다(P04-r1 s2 2).
// 겹침 · 서로 다른 값 · 갈래 · 성격을 더한다. 값은 모두 제안.
export const TRADE = {
  trade: true,
  dangerTime: 30, dangerDelay: 4, // 다른 만남을 시작하면 4초 뒤 먼 곳에서 비명
  huntShareWood: 4, stealWood: 6,
  boarHp: 160, boarDmg: 12, huntNpcHp: 220,
  banditHp: 200, banditDmg: 16, gangGoblins: 2,
  debtNightCut: 0.35,
  dragSpeed: 1.6,
  cureShadows: 3,
};
export const VARIANTS = { hunt: ['wolves', 'boar'], danger: ['surround', 'drag'], hostile: ['alone', 'gang'], help: ['tree', 'sick'] };
export const VARIANT_NAME = { boar: '멧돼지 사냥', drag: '끌려가는 중', gang: '도적 무리', sick: '앓는 중' };
export const PERSONA = [
  { id: 'warm', name: '다정한', join: '"함께라면 든든하겠어요."' },
  { id: 'proud', name: '거만한', join: '"흥, 네 곁에 서 주지. 실망시키지 마라."' },
  { id: 'timid', name: '겁 많은', join: '"저… 저도 데려가 주실 거죠?"' },
  { id: 'greedy', name: '욕심 많은', join: '"좋아. 대신 몫은 제대로 챙겨 줘."' },
];
export const BOAR = { name: '멧돼지', hp: 160, speed: 4.4, dmg: 12, cd: 1.3, r: 0.8, color: 0x5a3a28 };
