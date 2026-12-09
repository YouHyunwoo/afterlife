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
