// P30: 살아 있는 땅. P29(스스로 사는 사람들) 위에 지형·지역, 생태를 가진 마물, 빛·날씨, 그래픽, 변하는 환경을 얹는다.
// 수치는 모두 제안값이다.
import { P29, SIT } from '../v29/content29.js';

export const P30 = {
  ...P29,
  mapHalf: 62,
  // 지형
  riverW: 4.2, bridgeW: 3.2, fordSlow: 0.45,
  // 나무: 벨 수 있는 양, 쓰러진 뒤 다시 자라는 데 걸리는 시간
  treeWood: 6, saplingAfter: 70, growTime: 110, treeCount: 210,
  // 불
  fireBurn: 18, fireSpread: 0.22, fireSpreadR: 4.6, fireDps: 7, campFireRisk: 0.0025, lightningEvery: 22, lightningFire: 0.55,
  // 생태
  wolfHunger: 0.55, goblinHunger: 0.4, eatTime: 6, carcassLife: 60, retreatHp: 0.35, lairRegen: 6,
  wolfSense: 16, goblinSense: 12, territoryR: 12, warnTime: 1.4, windup: 0.38,
  wolfDenCap: [3, 4, 5], goblinCampCap: [2, 3, 4], deerCap: 16, deerBreed: 4,
  nightRaidHunger: 55,
  // 밤 습격은 굴에서 나온다(가장자리에서 튀어나오지 않는다)
  packBase: 2, packPerDay: 2,
  // 낮 무리는 따로 만들지 않는다(굴에 사는 마물이 낮에도 돌아다닌다)
  dayPackEvery: 1e9,
  deer: 14,
  // 빛
  bloom: true, lantern: 9,
};

// 지역
export const REGIONS = {
  clearing: { name: '화로 들판', icon: '🔥', ground: 0x6f7c55, grass: 0x7a8f52, note: '화로 불빛이 닿는 곳' },
  meadow: { name: '꽃 핀 풀밭', icon: '🌼', ground: 0x7d9a55, grass: 0x8fb05a, note: '사슴 떼와 열매 덤불' },
  forest: { name: '검은 숲', icon: '🌲', ground: 0x3c5236, grass: 0x3f5c37, note: '늑대 굴 · 늑대왕의 굴 · 땔감' },
  rocks: { name: '바위 언덕', icon: '⛰', ground: 0x7a7262, grass: 0x6f6e52, note: '고블린 야영지 · 버려진 상자' },
  marsh: { name: '안개 늪', icon: '🌫', ground: 0x4c5a46, grass: 0x55673f, note: '약초 · 강 건너' },
  bank: { name: '강가', icon: '🌊', ground: 0x9a8f6a, grass: 0x7d8a55, note: '' },
};

// 날씨: 하루마다 하나, 낮 한가운데 바뀔 수 있다
export const WEATHER = {
  clear: { name: '맑음', icon: '☀', rain: 0, fog: 1, light: 1, wind: 0.2, dry: 1 },
  cloudy: { name: '흐림', icon: '☁', rain: 0, fog: 0.85, light: 0.72, wind: 0.45, dry: 0.6 },
  rain: { name: '비', icon: '🌧', rain: 0.7, fog: 0.62, light: 0.55, wind: 0.55, dry: 0 },
  storm: { name: '폭풍', icon: '⛈', rain: 1, fog: 0.5, light: 0.4, wind: 1, dry: 0, lightning: true },
  fog: { name: '안개', icon: '🌫', rain: 0, fog: 0.28, light: 0.7, wind: 0.05, dry: 0.4 },
};
export const WEATHER_BY_DAY = [
  ['clear'],
  ['cloudy', 'rain', 'fog', 'clear'],
  ['storm', 'rain', 'fog', 'cloudy', 'clear'],
];

// 마물 상태 아이콘
export const MSTATE = {
  rest: '💤', patrol: '', hunt: '🎯', eat: '🍖', retreat: '💨', warn: '❗', fight: '', raid: '🔥', flee: '💨', scav: '🫳',
};

// 새 상황 종류(상황 목록은 열려 있다)
Object.assign(SIT, {
  fire: { name: '불', icon: '🔥', css: '#ff8a3a' },
  prey: { name: '사냥터', icon: '🦌', css: '#c8a060' },
  lair: { name: '마물의 땅', icon: '🐺', css: '#b08080' },
  storm: { name: '폭풍', icon: '⛈', css: '#9ab0ff' },
  raidLair: { name: '야습', icon: '🌙', css: '#8a7aff' },
});
