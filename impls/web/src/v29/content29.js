// P29(gem P05 · 가설 H02@2): 스스로 사는 NPC.
// 사람마다 삶의 목표가 있고, 목표를 채우려고 계획을 세워 하나씩 행동한다. 그 사이에 욕구(배고픔·어울림·두려움)가 끼어든다.
// 상황은 미리 놓지 않는다: 사람들의 행동이 서로·마물·나와 부딪혀 생긴다. 수치는 모두 제안.
import { P28 } from '../v28/content28.js';

export const P29 = {
  ...P28,
  dayLen: 150, duskLen: 12, nightLen: 32, days: 3,
  packBase: 4, packPerDay: 3,
  npcCount: 7,
  npcHp: 100, npcSpeed: 3.7, npcDmg: 9, spearDmg: 14, npcCd: 1.1, fleeSpeed: 1.5,
  hungerRate: 0.42, eatAt: 55, starveAt: 86, foodBite: 55,
  socialRate: 0.55, chatAt: 72, chatTime: 3.6,
  fleeHp: 0.4, sightFoe: 8, seeR: 15, talkR: 2.8, bleedOut: 35,
  berryBushes: 14, berryMax: 3, berryRegrow: 35,
  herbs: 10, herbRegrow: 45, chests: 6, deer: 7, deerHp: 18,
  hutWood: 12, buildTime: 10, spearWood: 3, craftTime: 3, goldGoal: 12, homeFood: 8,
  healAmount: 45, chopEvery: 2.2,
  dayPackEvery: 38, dayPackSize: 2, dayMonsterCap: 6,
  alphaHp: 300, alphaDmg: 16, denGuard: 10,
  nightCampRaid: 0.2, // 밤 마물 중 바깥에서 자는 사람을 노리는 몫
  relGift: 10, relNeed: 22, relSteal: -55, relRefuse: -10, relSave: 30, joinRel: 35,
  offerTime: 45,
  bribeGold: 2,
  eatHeal: 35,
};

export const GOALS = {
  settle: { name: '정착', icon: '🏠', text: '화로 곁에 오두막을 짓는다' },
  revenge: { name: '복수', icon: '🐺', text: '가족을 앗아간 늑대왕을 쓰러뜨린다' },
  wealth: { name: '재물', icon: '🪙', text: '금화 12개를 모은다' },
  heal: { name: '돌봄', icon: '🌿', text: '다친 이들을 돌본다' },
  home: { name: '귀향', icon: '🧭', text: '식량을 모아 고향으로 떠난다' },
  gang: { name: '무리', icon: '🗡', text: '자기 무리를 만들어 이 땅을 차지한다' },
};

// 목표마다 어울리는 직업(동료가 되면 갈래가 된다)
export const GOAL_JOBS = {
  settle: ['carpenter', 'mason', 'smith'],
  revenge: ['hunter', 'swordsman', 'shieldbearer'],
  wealth: ['smith', 'hunter', 'carpenter', 'swordsman'],
  heal: ['priest', 'herbalist'],
  home: ['herbalist', 'hunter', 'mason', 'carpenter'],
  gang: ['swordsman', 'shieldbearer', 'hunter'],
};

// 성격: kind 다정함 · brave 용기 · greed 욕심 · pride 자존심
export const TRAITS = {
  warm: { name: '다정한', kind: 0.85, brave: 0.5, greed: 0.15, pride: 0.2, cloak: 0x4a7a5a },
  proud: { name: '거만한', kind: 0.25, brave: 0.85, greed: 0.45, pride: 0.9, cloak: 0x6a3a5a },
  timid: { name: '겁 많은', kind: 0.6, brave: 0.15, greed: 0.3, pride: 0.1, cloak: 0x5a6a8a },
  greedy: { name: '욕심 많은', kind: 0.15, brave: 0.5, greed: 0.9, pride: 0.5, cloak: 0x8a6a2a },
};
export const GOAL_TRAITS = {
  gang: ['proud', 'greedy'],
  heal: ['warm', 'timid', 'warm'],
};

// 상황 종류(열려 있다: 행동에서 생긴 것을 이름 붙여 모은다)
export const SIT = {
  attacked: { name: '습격당함', icon: '🆘', css: '#ff5a5a' },
  starving: { name: '굶주림', icon: '🍂', css: '#d9a066' },
  theft: { name: '도둑질', icon: '🫳', css: '#e0a040' },
  quarrel: { name: '다툼', icon: '💢', css: '#ff7a5a' },
  brawl: { name: '주먹다짐', icon: '🥊', css: '#ff7a5a' },
  trade: { name: '거래', icon: '🤝', css: '#7ad0c0' },
  recruit: { name: '무리로 꾐', icon: '🗡', css: '#e0507a' },
  raid: { name: '약탈', icon: '🔥', css: '#ff4a4a' },
  down: { name: '쓰러짐', icon: '🩸', css: '#ff6a6a' },
  healed: { name: '치료', icon: '🌿', css: '#6fe08a' },
  ask: { name: '부탁', icon: '🙏', css: '#ffd27a' },
  leave: { name: '떠남', icon: '🧭', css: '#aab3c6' },
  goal: { name: '목표를 이룸', icon: '✨', css: '#ffe08a' },
  shelter: { name: '피난 요청', icon: '🏕', css: '#ffb347' },
  hunt: { name: '늑대왕 사냥', icon: '🐺', css: '#ffa040' },
  death: { name: '죽음', icon: '✝', css: '#ff3a3a' },
  chat: { name: '어울림', icon: '💬', css: '#9ad0ff' },
  gift: { name: '답례', icon: '🎁', css: '#ffd27a' },
  hut: { name: '오두막', icon: '🏠', css: '#d9a441' },
  gossip: { name: '소문', icon: '🗣', css: '#c0a0ff' },
  grudge: { name: '앙심', icon: '😠', css: '#ff7a7a' },
};

// 내가 푼 방법
export const HOW = {
  talk: '말 걸기', give: '줌', join: '동료로', refuse: '거절', rob: '빼앗음', save: '구함', revive: '일으킴',
  shelter: '받아줌', trade: '거래', side: '편듦', stop: '말림', subdue: '굴복시킴', spare: '살려 보냄', fightAlong: '함께 싸움', pay: '값 치름',
};

// 성격별 말투
export const LINES = {
  warm: { hi: '"어서 와요. 오늘도 무사하길."', no: '"미안해요, 지금은 안 되겠어요."', thanks: '"정말 고마워요. 잊지 않을게요."', join: '"함께라면 든든하겠어요."', angry: '"…당신이 그럴 줄은 몰랐어요."' },
  proud: { hi: '"뭐냐. 볼일이 있으면 짧게 해라."', no: '"내가 왜?"', thanks: '"…흥. 빚은 갚는다."', join: '"좋다. 네 곁에 서 주지. 실망시키지 마라."', angry: '"감히 나를? 후회하게 해 주마."' },
  timid: { hi: '"아, 안녕하세요… 놀랐어요."', no: '"저, 저는 그럴 용기가…"', thanks: '"고, 고맙습니다…!"', join: '"저… 저도 데려가 주실 거죠?"', angry: '"왜, 왜 이러세요…!"' },
  greedy: { hi: '"오, 손님이군. 거래할 건 있나?"', no: '"공짜는 없어."', thanks: '"좋아, 좋아. 이건 기억해 두지."', join: '"몫만 제대로 챙겨 준다면야."', angry: '"내 걸 건드려? 대가를 치를 거다."' },
};

// 말풍선 대사. {o}=상대 이름, {g}=목표 이야기. 성격마다 다르다(없으면 all).
export const SAY = {
  // 혼잣말: 지금 하는 일에 따라
  mono: {
    chop: { all: ['한 그루만 더…', '나무가 단단하네.', '허리가 끊어지겠다.'], proud: ['이 정도쯤이야.'], timid: ['늑대가 오기 전에 끝내야 해…'] },
    build: { all: ['기둥은 곧게, 지붕은 단단하게.', '조금만 더 하면 내 집이야.'] },
    forage: { all: ['열매라도 있어서 다행이다.', '배가 고파서 손이 떨려.'], greedy: ['이건 다 내 거야.'] },
    hunt: { all: ['거기 서!', '오늘 저녁거리다.'], timid: ['저, 저 사슴 뿔이 무서운데…'] },
    open: { all: ['어디 숨겨 놨지…', '금화 냄새가 난다.'], greedy: ['반짝이는 건 전부 내 거다.'] },
    gather: { all: ['약초가 다시 자라 있네.', '이걸로 한 사람은 살릴 수 있어.'] },
    wander: {
      warm: ['오늘은 다들 무사해야 할 텐데.', '바람이 좋네.'],
      proud: ['이 땅의 주인은 결국 강한 자다.', '하찮은 것들뿐이군.'],
      timid: ['밤이 오는 게 무서워…', '혼자 있으면 불안해.'],
      greedy: ['어디 돈 될 만한 게 없나.', '남의 주머니가 더 두둑해 보인단 말이야.'],
    },
    tend: { all: ['이제야 좀 살 것 같다.', '해낸 거야, 내가.'] },
    rest: { all: ['오늘 밤도 넘길 수 있을까…', '불씨를 꺼뜨리면 안 돼.'] },
    shelter: { all: ['화로 곁이라 다행이야.', '같이 버티자.'] },
    goDen: { all: ['기다려라, 늑대왕.', '오늘 끝을 낸다.'], timid: ['무, 무서워도 가야 해…'] },
    recruit: { all: ['쓸 만한 녀석이 있나…'] },
    steal: { all: ['살금살금…', '눈치채지 마라…'] },
    hungry: { all: ['배고파…', '뭐라도 먹어야 해.'], proud: ['배고픔 따위에 질 수 없지.'], greedy: ['누가 먹을 걸 안 흘리나.'] },
    grief: { all: ['…그 녀석, 좋은 사람이었는데.', '왜 하필 그 사람이…'] },
  },
  // 위급
  flee: { all: ['살려 줘!', '오지 마!'], proud: ['물러나는 게 아니다, 다시 올 뿐!'] },
  fight: { all: ['덤벼라!', '물러서지 않는다!'], timid: ['저리 가! 저리 가!'] },
  down: { all: ['으윽… 누가…', '여기서… 끝인가…'] },
  hurtAlly: { all: ['조금만 참아요.', '괜찮아, 금방 나을 거야.'] },
  // 대화: 인사 → 화제 → 맞장구/대꾸
  hello: { warm: ['{o}! 잘 지냈어?'], proud: ['{o}, 아직 살아 있었나.'], timid: ['{o}, 저기… 잠깐 얘기해도 돼?'], greedy: ['{o}, 거래할 거 없어?'] },
  topic: {
    goal: { all: ['난 요즘 {g}.', '{g}. 그게 내 전부야.'] },
    night: { all: ['어젯밤 마물 소리 들었어?', '밤이 점점 길어지는 것 같아.'] },
    food: { all: ['먹을 게 점점 줄어들어.', '열매 덤불이 다 털렸더라.'] },
    playerGood: { all: ['그 화로지기, 생각보다 괜찮은 사람이야.', '화로지기가 날 도와줬어.'] },
    playerBad: { all: ['그 화로지기는 조심해. 손버릇이 나빠.', '화로지기? 믿을 놈이 못 돼.'] },
  },
  agree: { warm: ['그렇구나, 힘내!', '나도 도울게.'], proud: ['흥, 그런가.', '네 일이지.'], timid: ['그, 그렇구나…', '조심해…'], greedy: ['그래서 나한테 떨어지는 건?', '흠, 돈이 되겠군.'] },
  clash: { all: ['그 말투 뭐야?', '지금 나 무시하는 거야?'] },
  // 사건
  thief: { all: ['흐흐, 잘 받아 가지.', '먼저 줍는 놈이 임자다.'] },
  victim: { all: ['도둑이야!', '내 거 내놔!'] },
  recruitAsk: { all: ['나랑 손잡자. 배곯을 일은 없을 거다.', '내 무리에 들어와. 이 땅을 차지하자.'] },
  recruitYes: { all: ['…좋아, 따르지.', '먹을 것만 준다면야.'] },
  recruitNo: { all: ['누가 너 같은 놈 밑에 들어가?', '꺼져.'] },
  raid: { all: ['털어라!', '전부 쓸어 가!'] },
  allyAsk: { all: ['늑대왕을 치러 갈 거야. 같이 가자.'] },
  allyYes: { all: ['좋아, 함께 가지.'] },
  allyNo: { all: ['미안, 난 못 가.'] },
  trade: { all: ['한 닢이면 이거 주지.', '좋은 거래였어.'] },
  rivalDeer: { all: ['그 사슴은 내가 먼저 봤어!'] },
  greet: {
    good: { all: ['오, 왔구나!', '반가워!'] },
    bad: { all: ['…또 너냐.', '가까이 오지 마.'] },
    hungry: { all: ['혹시… 먹을 거 있어?'] },
  },
};
