// P21(99번): 신호를 주면 시민이 짓는 마을. 나무·돌만 있는 경제, 짓기 큐, 모자란 자원을 알아서 캠, 길드의 모험가.
export { josa } from '../v20/content20.js';

export let DAY = 240; // 하루 4분
export let LIGHT = 180; // 밝은 때 3분 + 어두운 때 1분
export let DUSK = 176; // 시민이 집으로(어둡기 직전)
// 판마다 하루 길이를 정한다(p.dayLen초). 낮:밤 = 3:1을 지키고, 귀가는 어둡기 4초 전
export function setDay(day = 240, lightK = 0.75) {
  DAY = day;
  LIGHT = Math.round(day * lightK);
  DUSK = LIGHT - 4;
}

export const RES = {
  wood: { name: '나무', icon: '🪵', color: '#d9a066' },
  stone: { name: '돌', icon: '🪨', color: '#b7c0cc' },
};

export const JOBS = {
  wood: { name: '나무꾼', icon: '🪓', shirt: 0x7a5a3a, desc: '나무를 베어 영주관 창고로 나른다' },
  stone: { name: '석공', icon: '⛏', shirt: 0x6a6a7a, desc: '돌을 캐 영주관 창고로 나른다' },
  build: { name: '목수', icon: '🔨', shirt: 0xa07a4a, desc: '큐의 건물과 울타리를 짓고 고친다' },
};

// 짓기 메뉴. cost: 창고에서 가져갈 나무·돌, work: 목수 한 명이 드는 초
export const BUILD = {
  manor: { name: '영주관', icon: '🏛', r: 2.6, hp: 600, beds: 6, desc: '창고이자 마을의 중심. 무너지면 끝. 가까운 늑대를 쏜다.' },
  house: { name: '집', icon: '🏠', cost: { wood: 14, stone: 3 }, work: 14, r: 1.4, hp: 160, beds: 2, desc: '🛏 2명이 산다. 빈 잠자리가 있으면 새 시민이 온다.' },
  fence: { name: '울타리', icon: '🚧', cost: { wood: 1 }, work: 2.2, desc: '마을 영역(영주관·집마다 둥근 영역의 합) 둘레를 두른다(한 칸 🪵1). 늑대는 부숴야 들어온다. 집이 늘어 영역이 커진 뒤 다시 누르면 새 둘레로 친다(선 칸은 그대로).' },
  tower: { name: '망루', icon: '🗼', cost: { wood: 18, stone: 14 }, work: 20, r: 1.2, hp: 220, desc: '늑대 굴 쪽 영역 둘레 안쪽에 선다. 가까이 온 늑대를 쏜다.' },
  guild: { name: '길드', icon: '🏰', cost: { wood: 45, stone: 30 }, work: 35, r: 2.1, hp: 320, unique: true, desc: '다 지으면 모험가 2명이 온다. 🪵🪨로 더 모집한다. 다친 모험가가 쉰다.' },
};
export const MENU = ['house', 'fence', 'tower', 'guild'];

export const RECRUIT = { wood: 15, stone: 12 }; // 모험가 한 명 모집
export const ADV_MAX = 6;

// 모험가 직업(P18의 겉모습을 빌림)
export const ADV = {
  warrior: { name: '전사', icon: '⚔', hp: 110, atk: 11, range: 1.7, cd: 1.0, speed: 4.4, look: { shirt: 0x8a5a3a, pants: 0x4a3a2a, weapon: 'sword', hat: 'none' } },
  archer: { name: '궁수', icon: '🏹', hp: 75, atk: 8, range: 9, cd: 1.1, speed: 4.6, look: { shirt: 0x3f7a3a, pants: 0x3a3a2a, weapon: 'bow', hat: 'hood', hatColor: 0x2f5f2a } },
  knight: { name: '기사', icon: '🛡', hp: 160, atk: 8, range: 1.7, cd: 1.1, speed: 4.0, armor: 0.25, look: { shirt: 0x3a5a9a, pants: 0x5a6a7a, weapon: 'shield', hat: 'helm' } },
  priest: { name: '성직자', icon: '✚', hp: 80, atk: 4, range: 7, cd: 1.3, speed: 4.2, heal: 12, look: { shirt: 0xe8e4d8, pants: 0xd8d2c0, weapon: 'staff', hat: 'none' } },
};
export const ADV_ORDER = ['warrior', 'archer', 'knight', 'archer', 'priest', 'warrior'];

export const NAMES = ['하준', '서윤', '도윤', '지우', '민준', '서연', '예준', '하은', '시우', '수아', '주원', '지아', '건우', '윤서', '현우', '채원', '유준', '다은', '은우', '소율', '정우', '예린', '태오', '아린', '이안', '소미', '보람', '다온', '라온', '새봄'];
export const ADV_NAMES = ['엘라', '브란', '토린', '미라', '카엘', '루크', '세라', '단', '이브', '오웬', '레아', '가렛', '니나', '바엘', '하넬', '로이'];

export const WOLF = { hp: 28, bite: 6, bldBite: 3, speed: 4.6 };
export const ELITE = { hp: 110, bite: 14, bldBite: 9, speed: 4.2 };
