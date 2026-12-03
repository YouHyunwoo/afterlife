// P20a(97번): 톱니바퀴 지도 판의 내용. 물건·직업·건물·노드·실.

export const DAY = 240; // 하루 4분
export const LIGHT = 180; // 밝은 때 3분 + 어두운 때 1분
export const WORK_END = 166; // 일을 마치고 저녁을 사러 간다(어둡기 14초 전)
export const DUSK = 178; // 집으로(어둡기 직전)

export const GOODS = {
  food: { name: '식량', icon: '🍞', base: 3, color: '#9fd86a', stock0: 6, perHead: 1.5 },
  wood: { name: '나무', icon: '🪵', base: 2, color: '#d9a066', stock0: 10, perHead: 1 },
  stone: { name: '돌', icon: '🪨', base: 3, color: '#b7c0cc', stock0: 6, perHead: 0.5 },
};

export const JOBS = {
  steward: { name: '집사', icon: '🧑‍💼', shirt: 0x2a4a8a, desc: '영주관을 지키고 장터를 본다' },
  wood: { name: '나무꾼', icon: '🪓', shirt: 0x7a5a3a, good: 'wood', desc: '나무를 베어 장터에 판다' },
  stone: { name: '석공', icon: '⛏', shirt: 0x6a6a7a, good: 'stone', desc: '돌을 캐 장터에 판다' },
  farm: { name: '농부', icon: '🌾', shirt: 0x6a8a3a, good: 'food', desc: '밭을 갈아 식량을 판다' },
  hunt: { name: '사냥꾼', icon: '🏹', shirt: 0x4a5a3a, good: 'food', desc: '숲에서 사냥하고, 밤에는 마을 둘레에서 늑대를 쏜다' },
  build: { name: '목수', icon: '🔨', shirt: 0xa07a4a, desc: '공사장에서 품삯을 받고 짓는다' },
  trade: { name: '상인', icon: '⚖', shirt: 0xa03a3a, desc: '상점에서 도매로 사고 소매로 판다' },
  guard: { name: '경비병', icon: '🛡', shirt: 0x3a5aa8, desc: '밤에 마을을 돌며 늑대와 싸운다(봉급: 금고)' },
};
export const WORK_JOBS = ['wood', 'stone', 'farm', 'hunt', 'build', 'trade'];
// 장터 이문: 사는 값 = 시세×(1−m), 파는 값 = 시세×(1+m). 집 짓는 나무·돌은 더 남긴다(장터 돈이 다시 찬다)
export const MARGIN = { food: 0.08, wood: 0.25, stone: 0.25 };
export const FURNISH = { wood: 2, stone: 1, max: 5 }; // 살림살이 한 점에 드는 것
export const RENT = 2; // 세입자가 새벽마다 집주인에게 내는 방값
export const GUARD_PAY = 4; // 경비병 하루 봉급(금고)
export const FENCE_R = [0, 10, 14, 18, 22]; // 울타리 다이얼 → 둘레 반지름

// wood·stone: 재료, labor: 품삯(금화), work: 일(초)
export const BUILD = {
  manor: { name: '영주관', r: 2.6, beds: 6, hp: 500 },
  market: { name: '장터', r: 2.0, hp: 220 },
  // 집은 1인 1채. 집주인이 넓히면(expand) 방이 하나씩 늘고, 그 방에 세입자가 방값을 내고 산다
  house: { name: '집', wood: 12, stone: 4, labor: 8, work: 16, r: 1.4, beds: 1, maxBeds: 3, hp: 160, expand: { wood: 6, stone: 2, labor: 5 } },
  tower: { name: '망루', wood: 14, stone: 8, labor: 10, work: 20, r: 1.2, hp: 200, public: true },
  farm: { name: '농장', wood: 6, stone: 0, labor: 4, work: 10, r: 2.3, slots: 2, hp: 120 },
  church: { name: '교회', wood: 26, stone: 16, labor: 20, work: 36, r: 2.2, hp: 200, public: true },
  shop: { name: '상점', wood: 18, stone: 6, labor: 12, work: 24, r: 1.8, hp: 150, public: true },
};

// 지도의 노드(92번 7절, P20a 범위). cost: 올리는 영력
export const NODES = {
  manor: { name: '영주관', icon: '🏛', kind: '중심', cost: 0, desc: '세금·배급의 끝점. 무너지면 시험이 끝난다.' },
  citizens: { name: '시민', icon: '👥', kind: '집단', cost: 5, desc: '마을 사람 모두. 스스로 일하고 사 먹고 짓는다.', unlock: (g) => g.people.list.length >= 1, unlockText: '처음부터' },
  farms: { name: '농장들', icon: '🌾', kind: '기관(묶음)', cost: 5, desc: '시민이 지은 밭 모두.', unlock: (g) => g.count('farm') >= 1, unlockText: '첫 농장이 지어지면' },
  works: { name: '일터', icon: '🪓', kind: '기관(묶음)', cost: 5, desc: '숲과 바위에서 캐는 일 모두.', unlock: (g) => g.stats.gathered > 0, unlockText: '시민이 처음 캐면' },
  church: { name: '교회', icon: '⛪', kind: '기관', cost: 15, desc: '올리면 영주관 금고로 교회를 짓는다. 기도·구휼.', unlock: (g) => g.people.list.length >= 5, unlockText: '시민 5명', build: 'church' },
  shop: { name: '상점', icon: '🏪', kind: '기관', cost: 15, desc: '올리면 영주관 금고로 상점을 짓고, 시민 상인이 장터를 맡는다(도매·소매).', unlock: (g) => g.people.list.length >= 10, unlockText: '시민 10명', build: 'shop' },
  guards: { name: '경비대', icon: '🛡', kind: '기관', cost: 10, desc: '밤에 마을을 지키는 시민 경비병들.', unlock: (g) => g.people.list.length >= 5, unlockText: '시민 5명' },
  walls: { name: '울타리', icon: '🚧', kind: '기관', cost: 8, desc: '마을 둘레의 나무 울타리. 늑대는 부숴야 들어온다(사람은 문으로 지나간다).', unlock: (g) => g.people.list.length >= 4, unlockText: '시민 4명' },
  tower: { name: '망루', icon: '🗼', kind: '기관', cost: 12, desc: '올리면 영주관 금고로 늑대 굴 쪽에 망루를 짓는다. 다 지으면 다가오는 늑대를 쏜다.', unlock: (g) => g.people.list.length >= 4, unlockText: '시민 4명', build: 'tower' },
  beasts: { name: '들짐승', icon: '🐺', kind: '바깥', cost: 0, desc: '숲의 늑대 굴. 무리가 날마다 커지고 어두우면 마을로 온다.', auto: true },
  vagrants: { name: '유랑자', icon: '🔥', kind: '바깥(결과)', cost: 0, desc: '반감이 커져 떠난 시민. 만질 수 없다. 다스림의 대가.', auto: true, untouchable: true },
};

// 실(92번 8절, P20a 범위). dials: 0~max 칸, def: 처음 값
export const THREADS = [
  {
    id: 'tax', from: 'citizens', to: 'manor', name: '세금', cost: 12, upkeep: 3, flow: '💰', color: '#ffd166',
    fx: ['🏛 금고 +', '😠 반감 + (무거울수록)', '🎒 너무 무거우면 떠남'],
    does: '새벽마다 시민 지갑에서 금화를 걷어 영주관 금고에 넣는다.',
    none: '금화가 시민에게만 남는다(금고가 비어 교회·상점·배급·고치기를 못 한다).',
    dials: [
      { k: 'head', name: '머릿수세', max: 4, def: 1, text: (v) => `한 사람당 ${v}금화 · 가난한 시민이 아프다` },
      { k: 'income', name: '벌이세', max: 4, def: 1, text: (v) => `어제 번 돈의 ${v * 10}% · 잘 버는 시민이 아프다` },
    ],
    button: { k: 'levy', name: '지금 걷기', text: '지금 한 번 더 걷는다. 금고가 바로 차지만 반감이 크게 쌓이고, 자주 할수록 더 커진다.' },
  },
  {
    id: 'ration', from: 'manor', to: 'citizens', name: '배급', cost: 10, upkeep: 3, flow: '🍞', color: '#9fd86a',
    fx: ['🍞 굶는 시민에게 밥', '💰 금고 −밥값', '😊 반감 −'],
    does: '저녁에 밥을 못 사는 시민에게 영주관 금고로 밥을 사 준다.',
    none: '굶는 시민은 이웃·교회 말고는 기댈 데가 없다.',
    dials: [{ k: 'amount', name: '하루 배급', max: 4, def: 2, text: (v) => `하루 ${v * 4}끼까지` }],
  },
  {
    id: 'farmFirst', from: 'citizens', to: 'farms', name: '농사 우선', cost: 6, upkeep: 2, flow: '🌾', color: '#9fd86a',
    fx: ['🌾 농부 ↑', '🍞 식량 ↑ · 값 ↓', '🪵🪨 다른 일 ↓'],
    does: '시민이 직업을 고를 때 농부 쪽에 무게를 더한다.',
    none: '시민이 값(모자람)과 벌이만 보고 스스로 정한다.',
    dials: [{ k: 'w', name: '무게', max: 4, def: 2, text: (v) => `농부 벌이를 ${v * 15}% 더 높게 본다` }],
  },
  {
    id: 'gatherFirst', from: 'citizens', to: 'works', name: '캐기 우선', cost: 6, upkeep: 2, flow: '🪓', color: '#d9a066',
    fx: ['🪓⛏ 나무꾼·석공 ↑', '🪵🪨 값 ↓', '🌾 다른 일 ↓'],
    does: '시민이 직업을 고를 때 나무꾼·석공 쪽에 무게를 더한다.',
    none: '시민이 값(모자람)과 벌이만 보고 스스로 정한다.',
    dials: [
      { k: 'wood', name: '나무', max: 4, def: 2, text: (v) => `나무꾼 벌이를 ${v * 15}% 더 높게` },
      { k: 'stone', name: '돌', max: 4, def: 2, text: (v) => `석공 벌이를 ${v * 15}% 더 높게` },
    ],
  },
  {
    id: 'pray', from: 'citizens', to: 'church', name: '기도', cost: 8, upkeep: 1, flow: '✨', color: '#bfe0ff',
    fx: ['✨ 영력 +', '⛪ 헌금 +', '👥 그동안 일 안 함'],
    does: '낮에 일부 시민이 교회에 가서 기도한다. 영력이 더 오르고 교회에 헌금이 쌓인다(그동안 일은 못 한다).',
    none: '영력은 한 사람당 하루 1뿐.',
    dials: [{ k: 'share', name: '기도하는 사람', max: 4, def: 2, text: (v) => `시민의 ${v * 10}%가 낮에 기도` }],
  },
  {
    id: 'relief', from: 'church', to: 'citizens', name: '구휼', cost: 10, upkeep: 2, flow: '🍞', color: '#9fd86a',
    fx: ['🍞 굶는 시민에게 밥(배급보다 먼저)', '⛪ 헌금 −'],
    does: '교회가 헌금으로 밥을 못 사는 시민에게 밥을 나눈다(배급보다 먼저).',
    none: '교회 헌금은 쌓이기만 한다.',
    dials: [{ k: 'amount', name: '하루 구휼', max: 4, def: 2, text: (v) => `하루 ${v * 3}끼까지` }],
  },
  {
    id: 'tradeTax', from: 'shop', to: 'manor', name: '거래세', cost: 10, upkeep: 2, flow: '💰', color: '#ffd166',
    fx: ['🏛 금고 +', '⚖ 상점 값 ↑'],
    does: '상점에서 물건이 팔릴 때마다 몇 할을 금고에 넣는다(P20a 임시 자리: 모험가가 오면 모험가 → 상점 실로).',
    none: '상인의 이문이 모두 상인에게 간다.',
    dials: [{ k: 'rate', name: '세율', max: 4, def: 1, text: (v) => `판 값의 ${v * 5}% · 상인과 사는 사람이 아프다` }],
  },
  {
    id: 'guard', from: 'manor', to: 'guards', name: '경비', cost: 10, upkeep: 3, flow: '💰', color: '#7fb0ff',
    does: '시민 몇 명이 경비병이 되어 밤에 마을을 지킨다. 봉급은 금고에서.',
    none: '밤에 밖에 남는 건 사냥꾼뿐이다.',
    fx: ['🛡 밤에 늑대와 싸움', '💰 금고 −봉급', '👥 일손 −'],
    dials: [{ k: 'n', name: '경비병', max: 4, def: 2, text: (v) => `${v}명 · 하루 ${v * 4}금화` }],
  },
  {
    id: 'fence', from: 'manor', to: 'walls', name: '울타리 치기', cost: 8, upkeep: 2, flow: '🪵', color: '#d9a066',
    does: '목수가 금고 돈으로 장터 나무를 사서 마을 둘레에 울타리를 친다. 부서진 곳도 고친다.',
    none: '늑대가 곧장 들어온다.',
    fx: ['🚧 늑대가 부숴야 들어옴', '💰 금고 −나무값·품삯', '🪵 장터 나무 −'],
    dials: [{ k: 'size', name: '둘레', max: 4, def: 2, text: (v) => `반지름 ${[0, 10, 14, 18, 22][v]} · 넓을수록 비쌈` }],
  },
  {
    id: 'bounty', from: 'manor', to: 'beasts', name: '늑대 현상금', cost: 10, upkeep: 3, flow: '💰', color: '#ff9a7a',
    fx: ['🏹 사냥꾼 ↑', '🐺 늑대 ↓', '💰 금고 −'],
    does: '늑대를 잡은 사냥꾼에게 금고에서 현상금을 준다. 사냥꾼이 늘고 무리가 준다.',
    none: '사냥꾼은 고기 값만 보고 사냥한다. 무리는 날마다 커진다.',
    dials: [{ k: 'pay', name: '현상금', max: 4, def: 2, text: (v) => `늑대 한 마리에 ${v * 3}금화` }],
  },
];
export const THREAD = Object.fromEntries(THREADS.map((t) => [t.id, t]));

export const NAMES = [
  '한솔', '도윤', '서아', '하린', '지호', '민준', '예린', '시우', '유나', '건우', '다온', '라희', '태오', '소미', '이안', '로하',
  '가람', '나래', '보람', '새봄', '아름', '초롱', '하늘', '누리', '단비', '마루', '바다', '여름', '겨울', '이슬', '한결', '온유',
  '도담', '라온', '미르', '별하', '슬아', '윤슬', '찬솔', '푸름', '해솔', '가온', '다솜', '소담', '아라', '은솔', '재희', '진솔',
];

export const STAGES = [
  { at: 0, name: '평온', icon: '' },
  { at: 25, name: '불평', icon: '💬' },
  { at: 50, name: '느림', icon: '😠' },
  { at: 70, name: '숨김', icon: '🙈' },
  { at: 90, name: '떠남', icon: '🎒' },
];
export const stageOf = (r) => { let s = 0; for (let i = 0; i < STAGES.length; i++) if (r >= STAGES[i].at) s = i; return s; };

export function josa(s) {
  return s.replace(/(\S)\((이|가|을|를|은|는|과|와|으로|로)\)/g, (m, ch, j) => {
    const code = ch.charCodeAt(0) - 0xac00;
    if (code < 0 || code > 11171) return ch + j.replace(/^(이|을|은|과|으로)$/, (x) => ({ 이: '가', 을: '를', 은: '는', 과: '와', 으로: '로' }[x]));
    const jong = code % 28;
    const pairs = { 이: ['이', '가'], 가: ['이', '가'], 을: ['을', '를'], 를: ['을', '를'], 은: ['은', '는'], 는: ['은', '는'], 과: ['과', '와'], 와: ['과', '와'], 으로: ['으로', '로'], 로: ['으로', '로'] };
    const [a, b] = pairs[j];
    if (j === '으로' || j === '로') return ch + (jong === 0 || jong === 8 ? b : a);
    return ch + (jong ? a : b);
  });
}
