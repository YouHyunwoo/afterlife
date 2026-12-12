// P31(gem P07 · 가설 H03@1): 굶주린 전사의 요리.
// 마물을 잡아 요리해 먹으면 그 힘이 배 칸에 담기고, 소화되면 사라진다. 먹는 것이 곧 빌드.
// P30(살아 있는 땅)의 지형·생태·날씨·빛 위에 배 칸 · 요리 · 냄새 · 잠 · 길들이기 · 캠프 · 죽음과 강화 · 단서 · 보스를 얹는다.
// 수치와 콘텐츠 목록은 모두 (제안)이다. 사용자가 "수치는 프로토타입에서" 정하기로 했다.
import { P30, MSTATE, REGIONS } from '../v30/content30.js';
import { MONSTER } from '../v26/content26.js';
import { SIT } from '../v29/content29.js';

export const P31 = {
  ...P30,
  // 하루: 낮 3분 · 해질녘 15초 · 밤 75초 (제안). 판은 보스를 잡을 때까지 이어진다
  dayLen: 180, duskLen: 15, nightLen: 75, days: 999,
  npcCount: 2,
  playerHp: 100, slashDmg: 22, regenInLight: 2.5,
  // 배 칸과 소화(N23): 시작 3칸, 한 칸이 낮 하루 정도 간다
  bellyStart: 3, bellyMax: 6, digestTime: 180, digestFloor: 0.4,
  // 요리(N24): 날것은 세지만 탈이 난다 · 섞으면 두 힘이 한 칸에
  rawMult: 1.3, rawSick: 0.35, sickTime: 16, sickPoison: 1.3, sickSlow: 0.6,
  mixMult: 0.7, cookTime: 2.4,
  // 냄새: 요리마다 쌓이고, 바람을 타고, 시간이 지나면 옅어지고, 비가 오면 덜 퍼진다
  smellPerCook: 30, smellDecay: 110, smellBase: 6, smellPerAmt: 0.55, smellMax: 52, kitchenSmell: 0.4, smellRain: 0.5,
  // 모닥불과 잠(N26)
  fireWood: 2, fireLife: 260, fireRainOut: 0.012, sleepSpeed: 10, wakeR: 24,
  // 길들이기(N25)
  tameNear: 3.2, tameChance: 0.7, tameChanceHot: 0.3, tameGrowEvery: 150, tameLvMax: 3,
  // 동료(N03): 함께 다니는 것은 둘까지
  slots: 2, strayReturn: 0.55,
  // 죽음(N28): 하루가 흐르고 굴마다 마물이 는다
  deathSpread: 1,
  // 생태
  wolfHunger: 0.5, lizardHunger: 0.3, boarHunger: 0.35, toadHunger: 0.3,
  nightRaidHunger: 55, smellHunger: 32,
  packBase: 0, packPerDay: 0, deer: 12, deerCap: 16, deerBreed: 3,
  herbs: 14, berryBushes: 16, chests: 5,
  alphaHp: 260, alphaDmg: 14,
  // 단서(N30): 다음 지역 길은 그 갈래 단서 둘이면 열린다
  gateNeed: 2,
  // 보스
  bossHp: 900, bossDmg: 22,
};

// 지역(이 판은 셋): 한 맵 안에서 잿빛 장막(고개)과 부서진 다리로 막는다
export const ZONES = {
  z1: { name: '잿더미 들판', icon: '🔥', note: '굴 캠프 · 풀밭 · 검은 숲', regions: ['clearing', 'meadow', 'forest', 'bank'] },
  z2: { name: '바위 언덕', icon: '⛰', note: '무너진 망루 · 도마뱀 둥지', regions: ['rocks'], gate: 'A' },
  z3: { name: '안개 늪', icon: '🌫', note: '보스 지역 · 늪가 오두막', regions: ['marsh'], gate: 'B' },
};
export const zoneOf = (rg) => (rg === 'rocks' ? 'z2' : rg === 'marsh' ? 'z3' : 'z1');

// 마물(N16). 먹으면 힘, 길들이면 동료, 우두머리를 먹으면 기억(단서)
// 다른 판과 같이 쓰는 MONSTER에는 새 이름만 더하고(늑대 값은 건드리지 않는다), 이 판의 값은 MON31에서 읽는다
export const MON31 = {
  wolf: { name: '늑대', hp: 45, speed: 5.4, dmg: 7, cd: 1.0, r: 0.45, color: 0x8a8f99 },
  boar: { name: '멧돼지', hp: 90, speed: 4.4, dmg: 12, cd: 1.4, r: 0.75, color: 0x6a4a34 },
  lizard: { name: '바위 도마뱀', hp: 55, speed: 3.6, dmg: 8, cd: 1.1, r: 0.5, color: 0x6a8a5a },
  toad: { name: '늪 두꺼비', hp: 35, speed: 3.0, dmg: 6, cd: 1.2, r: 0.5, color: 0x7a9a3a },
  ashlizard: { name: '잿비늘 도마뱀', hp: 240, speed: 3.8, dmg: 14, cd: 1.3, r: 0.9, color: 0x5a5560 },
  boss: { name: '잿빛 포식자', hp: 900, speed: 3.6, dmg: 22, cd: 1.5, r: 1.5, color: 0x3a3440 },
};
for (const k of ['lizard', 'toad', 'ashlizard', 'boss']) if (!MONSTER[k]) MONSTER[k] = MON31[k];

// 굴(마물의 집)마다 몇 마리까지 사는가: 날이 갈수록 는다 (제안)
export const LAIR_CAP = {
  wolf: [3, 3, 4, 4, 5], lizard: [3, 3, 4], boar: [2, 2, 3], toad: [3, 3, 4], ashlizard: [1], alpha: [1], boss: [1],
};
// 낮에 사는 것과 밤에 사는 것
export const DIURNAL = new Set(['lizard', 'boar', 'ashlizard']);
export const NOCTURNAL = new Set(['wolf']);

// 먹을 것(재료). power: spd 이동 · atk 공격 · def 받는 피해 줄임 · regen 초당 회복 · poison 베면 독(초당) · slow 소화 느리게
// skill: 숫자키 기술(칸 번호). favorite: 길들일 때 좋아하는 먹이
export const FOOD = {
  deer: { name: '사슴 고기', short: '사슴', icon: '🦌', css: '#d8a860', color: 0xc8a060, power: { spd: 0.25 }, skill: 'dash', meat: true, gold: 1, favorite: 'berry' },
  boar: { name: '멧돼지 고기', short: '멧돼지', icon: '🐗', css: '#c08a5a', color: 0xa0704a, power: { def: 0.25 }, skill: 'charge', meat: true, gold: 5, favorite: 'R:boarberry' },
  wolf: { name: '늑대 고기', short: '늑대', icon: '🐺', css: '#a8b4cc', color: 0x9aa4b8, power: { atk: 0.3 }, skill: 'bite', meat: true, gold: 3, favorite: 'C:deer' },
  lizard: { name: '도마뱀 꼬리', short: '도마뱀', icon: '🦎', css: '#7ad08a', color: 0x7ac08a, power: { regen: 1.2 }, skill: 'shell', meat: true, gold: 4, favorite: 'C:toad' },
  toad: { name: '두꺼비 다리', short: '두꺼비', icon: '🐸', css: '#b0e04a', color: 0x9ad04a, power: { poison: 4 }, skill: 'spit', meat: true, gold: 3, favorite: 'herb' },
  alpha: { name: '늑대왕 심장', short: '늑대왕', icon: '👑', css: '#ffa040', color: 0xffa040, power: { atk: 0.25, spd: 0.1 }, skill: 'howl', meat: true, gold: 25, boss: true },
  ashlizard: { name: '잿비늘 심장', short: '잿비늘', icon: '🐉', css: '#c8b8e0', color: 0xb8a8d8, power: { regen: 1.5, def: 0.15 }, skill: 'shell', meat: true, gold: 25, boss: true },
  berry: { name: '열매', short: '열매', icon: '🫐', css: '#e06aa0', color: 0xd04a80, power: { regen: 0.4 } },
  herb: { name: '약초', short: '약초', icon: '🌿', css: '#b59cf0', color: 0xb59cf0, power: { regen: 0.3 }, cure: true },
};
export const MEATS = ['deer', 'boar', 'wolf', 'lizard', 'toad', 'alpha', 'ashlizard'];
export const ING_ORDER = ['deer', 'boar', 'wolf', 'lizard', 'toad', 'alpha', 'ashlizard', 'berry', 'herb'];

// 숫자키 기술 (제안)
export const SKILL = {
  dash: { name: '질주', icon: '💨', cd: 10, text: '3초 동안 빠르게 달린다' },
  charge: { name: '돌진', icon: '🐗', cd: 8, text: '앞으로 들이받아 밀쳐 낸다' },
  bite: { name: '물어뜯기', icon: '🦷', cd: 6, text: '앞의 적을 크게 문다' },
  shell: { name: '껍질', icon: '🛡', cd: 16, text: '2.5초 동안 다치지 않는다' },
  spit: { name: '독침', icon: '🟢', cd: 3.5, text: '조준한 쪽으로 독을 뱉는다' },
  howl: { name: '울부짖음', icon: '📢', cd: 20, text: '둘레 마물이 겁먹고 달아난다' },
};

// 레시피(섞기). 처음 섞어 보면 배운다 · 생존자·쪽지가 알려 주기도 한다. kitchen: 캠프 부엌에서만 (제안)
export const RECIPES = [
  { id: 'deerberry', a: 'deer', b: 'berry', name: '사슴 열매 구이', bonus: { spd: 0.1, slow: 0.4 }, text: '이동 +10% · 오래 간다' },
  { id: 'wolfherb', a: 'wolf', b: 'herb', name: '늑대 약초 스튜', bonus: { atk: 0.1 }, text: '공격 +10% · 탈 없음' },
  { id: 'boarberry', a: 'boar', b: 'berry', name: '멧돼지 열매 찜', bonus: { def: 0.1 }, text: '받는 피해 -10% · 멧돼지가 좋아한다' },
  { id: 'deerherb', a: 'deer', b: 'herb', name: '사슴 약초 탕', bonus: { regen: 0.6 }, text: '회복 +0.6/초' },
  { id: 'toadlizard', a: 'toad', b: 'lizard', name: '독두꺼비 꼬치', bonus: { poison: 2 }, text: '독 +2 · 캠프 부엌에서만', kitchen: true },
  { id: 'alphaherb', a: 'alpha', b: 'herb', name: '늑대왕 육포', bonus: { atk: 0.15 }, text: '공격 +15% · 캠프 부엌에서만', kitchen: true },
];
export const recipeOf = (a, b) => RECIPES.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a)) || null;

// 넓은 강화(죽을 때, 사후 장면) · 좁은 강화(캠프) — 재화 🔸 정수 (제안)
export const WIDE = [
  { id: 'belly', name: '배 칸 +1', icon: '🍽', cost: 30, max: 3, text: '한 번에 담을 수 있는 힘이 는다' },
  { id: 'hp', name: '최대 체력 +20', icon: '❤', cost: 15, max: 3, text: '' },
  { id: 'gut', name: '튼튼한 속', icon: '🫃', cost: 15, max: 2, text: '날것의 탈 확률 -15%' },
  { id: 'clean', name: '냄새 줄이기', icon: '🧼', cost: 20, max: 2, text: '요리 냄새 -25%' },
  { id: 'slowdig', name: '느린 소화', icon: '⏳', cost: 20, max: 2, text: '소화 -20% (힘이 오래 간다)' },
  { id: 'pack', name: '도시락', icon: '🍱', cost: 10, max: 1, text: '되살아날 때 구운 사슴 둘을 들고 있다' },
];
export const NARROW = [
  { id: 'rawB', cat: '빌드', name: '날것 다루기', icon: '🔪', cost: 8, max: 3, text: '날것의 힘 +10%' },
  { id: 'mixB', cat: '빌드', name: '섞는 솜씨', icon: '🥣', cost: 8, max: 3, text: '섞은 요리의 힘 +10%' },
  { id: 'atkS', cat: '능력치', name: '팔 힘', icon: '⚔', cost: 6, max: 4, text: '베기 피해 +10%' },
  { id: 'hpS', cat: '능력치', name: '맷집', icon: '❤', cost: 6, max: 4, text: '최대 체력 +10' },
  { id: 'cdK', cat: '기술', name: '손에 익음', icon: '🔁', cost: 8, max: 3, text: '숫자키 기술 재사용 -15%' },
  { id: 'cookK', cat: '기술', name: '빠른 손', icon: '🔥', cost: 6, max: 2, text: '요리 시간 -30%' },
];

// 단서(N30): 갈래 A면 바위 언덕 고개, B면 늪으로 가는 다리가 열린다. 모두 8개
export const CLUES = {
  alphaMem: { set: 'A', kind: '먹은 기억', icon: '👑', title: '늑대왕의 기억', text: '늑대왕의 심장을 삼키자 눈앞이 번쩍인다 — 강 건너 늪에서 잿빛 무언가가 굴을 빼앗았다. 늑대들은 쫓겨 왔다.' },
  branStory: { set: 'A', kind: '생존자 사정', icon: '🏹', title: '브란의 사정', text: '"마을이 불탄 밤, 하늘에서 잿가루가 비처럼 내렸어. 그 뒤로 짐승들이 미쳐 날뛰었지."' },
  village: { set: 'A', kind: '장소 흔적', icon: '🏚', title: '불탄 마을 터', text: '타다 만 기둥마다 긁힌 자국이 있다. 사람 키의 세 배 높이 — 짐승이라기엔 너무 크다.' },
  ashMist: { set: 'A', kind: '생태 이상', icon: '🌫', title: '밤의 잿빛 안개', text: '밤이 되자 들판의 반딧불이 잿빛으로 변해 강 건너 늪 쪽으로 빨려 간다.' },
  ashMem: { set: 'B', kind: '먹은 기억', icon: '🐉', title: '잿비늘의 기억', text: '잿비늘의 심장에서 쓴 연기 맛이 난다 — 늪 한가운데, 재를 먹고 자란 포식자가 잠들어 있다. 그것은 독을 견디지 못한다.' },
  tower: { set: 'B', kind: '장소 흔적', icon: '📜', title: '망루 일지', text: '"…넷째 날. 늪에서 올라온 것이 땅을 내려찍자 사람들이 날아갔다. 내려찍은 뒤엔 한동안 몸을 일으키지 못했다."' },
  edaStory: { set: 'B', kind: '생존자 사정', icon: '🌿', title: '에다의 사정', text: '"늪의 약초가 잿빛으로 시들어요. 그 포식자는 먹은 것을 재로 바꿔요… 심장만은 아직 붉대요."' },
  ashEgg: { set: 'B', kind: '생태 이상', icon: '🥚', title: '잿빛 알', text: '도마뱀 둥지의 알이 잿빛 돌처럼 굳어 있다. 늪에서 번진 것이 알까지 바꾼다.' },
};
export const CLUE_IDS = Object.keys(CLUES);

// 보스 약점: 단서를 모을수록 더 안다. 숨은 약점은 모두 모아야 열린다
export const WEAK = [
  { need: 3, name: '독에 약하다', text: '독 피해 ×3' },
  { need: 5, name: '내려찍은 뒤 쓰러진다', text: '내려찍기 뒤 2.5초 동안 움직이지 못하고 피해 ×1.5' },
  { need: 8, name: '붉은 심장', text: '숨은 약점 — 받는 피해 ×1.5 · 다른 결말이 열린다', hidden: true },
];

// 생존자 둘(N02): 짧은 말 + 행동
export const SURVIVORS = [
  { id: 'bran', goal: 'revenge', name: '브란', job: 'hunter', persona: 'proud', role: 'hunter', icon: '🏹', css: '#ffa860',
    clue: 'branStory', recipe: 'wolfherb', fav: ['wolf', 'deer'],
    lines: { hi: '"…낯선 얼굴이군. 이 땅에서 살아남은 놈이라니."', food: '"구운 고기라… 고맙다. 답례로 하나 알려 주지."', story: '"마을이 불탄 밤 얘기를 해 주지."', join: '"좋다. 네 뒤를 맡지."' } },
  { id: 'eda', goal: 'heal', name: '에다', job: 'herbalist', persona: 'warm', role: 'healer', icon: '🌿', css: '#9ae0a0',
    clue: 'edaStory', recipe: 'boarberry', fav: ['boar', 'lizard', 'toad'],
    lines: { hi: '"어머, 다치진 않았어요? 이 근처는 위험해요."', food: '"따뜻한 음식이 얼마 만인지… 제가 아는 요리법을 드릴게요."', story: '"늪에서 본 걸 말해 드릴게요."', join: '"함께 갈게요. 다치면 제가 돌볼게요."' } },
];

// 마물 상태 아이콘(냄새를 쫓는 중 · 겁먹음 · 내려찍기)
Object.assign(MSTATE, { smell: '👃', fear: '😱', slam: '💢' });
Object.assign(SIT, {
  smell: { name: '냄새', icon: '👃', css: '#e0a060' },
  clue: { name: '단서', icon: '🔎', css: '#c8a8ff' },
  tame: { name: '길들임', icon: '🤝', css: '#7ad0c0' },
  stray: { name: '동료가 돌아옴', icon: '🏕', css: '#ffb347' },
});
// 이 판의 지역 이름·설명(P30의 REGIONS는 그대로 둔다)
export const REGIONS31 = {
  ...REGIONS,
  meadow: { ...REGIONS.meadow, note: '사슴 떼 · 열매 덤불 · 멧돼지 진흙탕' },
  forest: { ...REGIONS.forest, note: '늑대 굴 · 늑대왕의 굴 · 땔감' },
  rocks: { ...REGIONS.rocks, note: '도마뱀 둥지 · 무너진 망루 · 잿비늘' },
  marsh: { ...REGIONS.marsh, note: '보스 지역 · 잿빛 포식자의 둥지' },
  bank: { ...REGIONS.bank, note: '비 오는 밤엔 두꺼비가 운다' },
  clearing: { ...REGIONS.clearing, name: '굴 앞 들판', note: '첫 캠프 · 굴' },
};

// 날씨: 둘째 날은 비가 잦다(두꺼비) · 그 뒤로는 고루 (제안)
export const WEATHER_BY_DAY31 = [
  ['clear'],
  ['rain', 'rain', 'cloudy'],
  ['storm', 'rain', 'fog', 'cloudy', 'clear', 'clear'],
];
