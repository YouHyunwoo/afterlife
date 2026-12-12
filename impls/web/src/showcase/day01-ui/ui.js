// Day01 쇼케이스 위에 얹는 양피지·잉크 UI 시안 묶음(P31 「굶주린 전사의 요리」에 필요한 화면들).
// 장면 코드는 건드리지 않고 window.__showcase(카메라·무대·파이프라인·대상)만 읽는다.
// 모든 화면은 1600×900 판에 그리고, 장면이 그려지는 16:9 영역에 맞춰 키운다.
import './ui.css';
import { ICON_DEFS, ico } from './icons.js';

// ── 시안용 값 ──
const S = {
  day: 3, hp: 7, hpMax: 10, hpLow: 2,
  belly: [
    { id: 'roast', name: '사슴 구이', buff: '공격 +12%', left: '3분 20초', p: 62 },
    { id: 'berry', name: '열매 졸임', buff: '체력 재생 +0.6', left: '1분 10초', p: 30 },
    { empty: true },
    { lock: true, need: '동료 3명' },
  ],
  bag: [
    { id: 'roast', name: '사슴 고기', n: 2 }, { id: 'fish', name: '송어', n: 1 }, { id: 'berry', name: '산딸기', n: 5 },
    { id: 'mush', name: '붉은 버섯', n: 3, warn: '날로 먹으면 배탈' }, { id: 'herb', name: '쑥', n: 4 }, { id: 'log', name: '장작', n: 3 },
    { id: 'stone', name: '돌', n: 2 }, null, null,
  ],
  clues: [
    { got: true, name: '빛나는 돌문', note: '돌문 가운데에 푸른 결정이 박혀 있다. 밤에 더 밝다.' },
    { got: false }, { got: false }, { got: false },
  ],
  recipes: [
    { id: 'roast', name: '사슴 구이', need: '사슴 고기 + 장작', buff: '공격 +12% · 4분', known: true },
    { id: 'berry', name: '열매 졸임', need: '산딸기 3 + 물', buff: '체력 재생 +0.6 · 3분', known: true },
    { id: 'fish', name: '송어 쑥찜', need: '송어 + 쑥 2', buff: '이동 +10% · 5분', known: true },
    { id: 'mush', name: '???', need: '붉은 버섯 + ?', buff: '먹어 보면 안다', known: false },
  ],
  mates: [
    { name: '사냥꾼 미르', role: '고기를 나눠 준다', mood: '배부름' },
    { name: '약초꾼 소은', role: '독버섯을 가려 준다', mood: '배고픔' },
  ],
  goal: { text: '장작 3개 모으기', n: 1, of: 3 },
};

// ── 조각 ──
const paper = (cls, inner, extra = '') => `<div class="pp ${cls}" ${extra}>${inner}</div>`;
const key = (k) => `<span class="kk">${k}</span>`;
const hearts = (n) => `<span class="hearts">${Array.from({ length: S.hpMax }, (_, k) => ico('heart', k < n ? 'on' : 'off')).join('')}</span>`;
const hr = '<i class="hr"></i>';
const digest = (p) => { // 접시 둘레에 잉크로 칠한 소화 호
  const r = 39, c = 2 * Math.PI * r;
  return `<svg class="dg" viewBox="0 0 90 90"><circle cx="45" cy="45" r="${r}" class="t"/><circle cx="45" cy="45" r="${r}" class="f" stroke-dasharray="${(c * p) / 100} ${c}" transform="rotate(-90 45 45)"/></svg>`;
};
const plate = (f) => {
  if (f.lock) return `<div class="plate lock"><span class="pl">${ico('lock')}</span><b>잠김</b><small>${f.need}</small></div>`;
  if (f.empty) return `<div class="plate empty"><span class="pl">${ico('plate', 'ghost')}</span><b>빈 칸</b><small>먹을 수 있다</small></div>`;
  return `<div class="plate"><span class="pl">${digest(f.p)}${ico(f.id)}</span><b>${f.name}</b><small>${f.buff}</small></div>`;
};
const dial = (night) => { // 해·달 반원 시계
  const a = night ? 0.35 : 0.62, x = 40 - 30 * Math.cos(Math.PI * a), y = 38 - 30 * Math.sin(Math.PI * a);
  return `<svg class="dial" viewBox="0 0 80 44"><path d="M10 38a30 30 0 0 1 60 0" class="arc"/><path d="M4 38h72" class="base"/><use href="#ink-${night ? 'moon' : 'sun'}" x="${x - 10}" y="${y - 10}" width="20" height="20"/></svg>`;
};

// ── HUD ──
function hud({ night, low }) {
  const hp = low ? S.hpLow : S.hp;
  return `<div class="hud ${low ? 'low' : ''}">
    ${paper('day', `${dial(night)}<div><b>${S.day}일째 · ${night ? '밤' : '낮'}</b><small>${night ? '해 뜰 때까지 4분 10초' : '해 질 때까지 2분 40초'}</small></div>`)}
    ${paper('hp', `<div class="lab"><b>체력</b><span class="num">${hp} / ${S.hpMax}</span></div>${hearts(hp)}${low ? '<small class="warn">배가 고프다 · 먹을 것을 찾자</small>' : ''}`)}
    ${paper('goal', `<span class="tack"></span><small>오늘 할 일</small><b>${S.goal.text}</b><span class="tally">${'<i class="on"></i>'.repeat(S.goal.n)}${'<i></i>'.repeat(S.goal.of - S.goal.n)}</span>`)}
    ${paper('rail', `<div class="r">${ico('lens')}<span>단서</span><b>1 / 4</b></div><div class="r">${ico('mate')}<span>동료</span><b>2</b></div><div class="r">${ico('compass', 'cmp')}<span>캠프</span><b>120m</b></div>`)}
    ${paper('belly', `<div class="tt"><b>배 칸</b><small>2 / 3 찼다</small></div><div class="row">${S.belly.map(plate).join('')}</div>`)}
    <div class="keys">${key('Tab')} 수첩 ${key('J')} 지도 ${key('Esc')} 멈춤</div>
  </div>`;
}

// ── 화면(창) ──
const close = (label = '닫는다') => `<button class="btn ghost" data-go="hud">${key('Esc')} ${label}</button>`;
const SCREENS = [
  { id: 'hud', name: '평상시 HUD', hud: true, html: () => '' },
  { id: 'low', name: '체력 낮음', hud: 'low', html: () => `<div class="vignette"></div>` },
  { id: 'notice', name: '대상 설명·알림', hud: true, html: () => `
    ${paper('tip static', `<div class="th">${ico('log')}<b>늙은 참나무</b></div><small>도끼로 4번 · 장작 3을 얻는다</small><div class="hits"><i class="on"></i><i class="on"></i><i></i><i></i></div><div class="hint">${key('클릭')} 벤다</div>`, 'style="left:430px;top:250px"')}
    <div class="toasts static">${paper('toast', `${ico('log')}<b>장작 +3</b><small>가방 3 / 20</small>`)}${paper('toast', `${ico('stone')}<b>돌 +2</b><small>가방 5 / 20</small>`)}</div>
    ${paper('banner', `${ico('star')}<div><small>새 단서</small><b>빛나는 돌문</b><span>수첩에 적어 두었다</span></div>`)}` },
  { id: 'talk', name: '대화', hud: true, html: () => `
    ${paper('talk', `<div class="who">${portrait()}<div><b>사냥꾼 미르</b><small>동료 · 배부름</small></div></div>
      <p>"오늘은 사슴을 두 마리나 잡았어. 하나는 네 몫이야. 대신 밤에 불 좀 지켜 줄 수 있겠어? 늑대 소리가 가까워."</p>
      <ol class="choice"><li class="sel">${key('1')} 고기를 받고 불을 지킨다 <small>사슴 고기 +1 · 밤에 못 잔다</small></li><li>${key('2')} 고기만 받는다 <small>신뢰 −1</small></li><li>${key('3')} 늑대 이야기를 더 묻는다 <small>단서가 될지도</small></li></ol>`)}` },
  { id: 'cook', name: '요리', hud: false, dim: true, html: () => `
    ${paper('sheet cook', `<div class="hd">${ico('pot')}<b>모닥불 요리</b><small>재료 두 가지를 냄비에 넣는다</small>${close()}</div>
      <div class="cols3">
        <div><div class="st">가방</div><div class="grid">${S.bag.map((b) => b ? `<div class="cell ${b.id === 'roast' || b.id === 'log' ? 'used' : ''}" title="${b.warn || ''}">${ico(b.id)}<em>${b.n}</em><small>${b.name}</small>${b.warn ? '<i class="bad">!</i>' : ''}</div>` : '<div class="cell none"></div>').join('')}</div></div>
        <div class="potc"><div class="st">냄비</div><div class="bigpot">${ico('pot', 'big')}<div class="ins"><span>${ico('roast')}</span><span class="plus">+</span><span>${ico('log')}</span></div></div><div class="arrow">↓</div>
          <div class="res">${ico('roast', 'mid')}<div><b>사슴 구이</b><small>공격 +12% · 4분 · 배 1칸</small></div></div>
          <button class="btn seal">${key('E')} 불에 올린다</button></div>
        <div><div class="st">아는 요리법</div>${S.recipes.map((r) => `<div class="li ${r.known ? '' : 'unk'} ${r.id === 'roast' ? 'cur' : ''}">${ico(r.known ? r.id : 'quill')}<span><b>${r.name}</b><small>${r.need}</small><small>${r.buff}</small></span></div>`).join('')}</div>
      </div>`)}` },
  { id: 'eat', name: '먹기', hud: false, dim: true, html: () => `
    ${paper('sheet eat', `<div class="hd">${ico('plate')}<b>무엇을 먹을까</b><small>먹은 음식은 배 칸에서 천천히 소화된다</small>${close()}</div>
      <div class="dish">${ico('fish', 'big')}<div><b>송어 쑥찜</b><p>쑥 향이 비린내를 덮는다. 몸이 가벼워진다.</p><div class="buffs"><span class="up">이동 +10%</span><span>5분</span><span>배 1칸</span></div></div></div>
      ${hr}<div class="st">어느 칸에 넣을까</div>
      <div class="row">${S.belly.map((f, k) => `<div class="pick ${k === 2 ? 'sel' : ''}">${plate(f)}${k === 2 ? '<span class="arrowdown">여기</span>' : ''}${k < 2 ? '<small class="swap">바꾸면 효과가 사라진다</small>' : ''}</div>`).join('')}</div>
      <div class="foot"><button class="btn seal">${key('E')} 먹는다</button><button class="btn ghost" data-go="confirm">${ico('bin')} 버린다</button></div>`)}` },
  { id: 'book', name: '수첩', hud: false, dim: true, html: () => book('clue') },
  { id: 'map', name: '지도', hud: false, dim: true, html: () => map() },
  { id: 'camp', name: '캠프', hud: false, dim: true, html: () => `
    ${paper('sheet camp', `<div class="hd">${ico('fire')}<b>모닥불 곁에서</b><small>3일째 밤 · 동료 2명이 함께 있다</small>${close('일어난다')}</div>
      <div class="cols2">
        <div class="acts">
          <button class="act sel">${ico('moonzz')}<span><b>아침까지 잔다</b><small>체력 +4 · 배 칸이 모두 소화된다</small></span>${key('1')}</button>
          <button class="act" data-go="cook">${ico('pot')}<span><b>요리한다</b><small>가방 재료 7가지</small></span>${key('2')}</button>
          <button class="act" data-go="talk">${ico('talk')}<span><b>동료와 이야기한다</b><small>미르가 할 말이 있다</small></span>${key('3')}</button>
          <button class="act" data-go="book">${ico('book')}<span><b>수첩을 정리한다</b><small>새 단서 1</small></span>${key('4')}</button>
        </div>
        <div class="night"><div class="st">오늘 밤</div>
          <div class="li">${ico('moon')}<span><b>달 없는 밤</b><small>늑대가 캠프 가까이 온다</small></span><b class="risk">위험</b></div>
          <div class="li">${ico('log')}<span><b>장작 3</b><small>불이 새벽까지 간다</small></span><b class="ok">충분</b></div>
          <div class="li">${ico('mate')}<span><b>미르가 불을 지킨다</b><small>약속했다</small></span><b class="ok">안심</b></div>
          <p class="diary">"배를 채우고 자면 내일은 돌문까지 갈 수 있을 것이다."</p>
        </div>
      </div>`)}` },
  { id: 'death', name: '죽음', hud: false, dark: true, html: () => `
    ${paper('sheet death', `${ico('skull', 'big')}<h1>3일째 밤, 굶주려 쓰러졌다</h1><p class="ep">"마지막으로 먹은 것은 사흘 전의 산딸기 한 줌이었다."</p>${hr}
      <div class="sum"><div><small>살아남은 날</small><b>3</b></div><div><small>먹은 음식</small><b>7</b></div><div><small>찾은 단서</small><b>1 / 4</b></div><div><small>함께한 동료</small><b>2</b></div></div>
      <div class="st">다음 삶에 남는 것</div><div class="keep"><span>${ico('book')} 요리법 3가지</span><span>${ico('star')} 빛나는 돌문</span><span>${ico('mate')} 미르의 이름</span></div>
      <div class="foot"><button class="btn seal" data-go="loading">${key('E')} 다시 깨어난다</button><button class="btn ghost" data-go="book">수첩을 본다</button></div>`)}` },
  { id: 'pause', name: '멈춤·설정', hud: true, dim: true, html: () => `
    ${paper('menu', `<h2>멈춤</h2><button class="mi sel" data-go="hud">계속한다</button><button class="mi" data-go="book">수첩</button><button class="mi" data-go="map">지도</button><button class="mi cur">설정</button><button class="mi" data-go="title">처음 화면으로</button>`)}
    ${paper('settings', `<div class="hd">${ico('gear')}<b>설정</b></div>
      <div class="set"><span>전체 소리</span>${slider(80)}</div><div class="set"><span>배경음</span>${slider(55)}</div><div class="set"><span>효과음</span>${slider(90)}</div>${hr}
      <div class="set"><span>글자 크기</span><span class="seg"><i>작게</i><i class="on">보통</i><i>크게</i></span></div>
      <div class="set"><span>화면 흔들림</span><span class="chk on"></span></div><div class="set"><span>픽셀 화면</span><span class="chk on"></span></div><div class="set"><span>키 안내 보이기</span><span class="chk"></span></div>`)}` },
  { id: 'confirm', name: '확인 창', hud: true, dim: true, html: () => `
    ${paper('confirm', `${ico('bin', 'mid')}<h3>송어 쑥찜을 버릴까?</h3><p>버린 음식은 되돌릴 수 없다.<br>재료 송어 1, 쑥 2가 사라진다.</p><div class="foot"><button class="btn seal red" data-go="hud">버린다</button><button class="btn ghost" data-go="eat">그만둔다</button></div>`)}` },
  { id: 'title', name: '타이틀', hud: false, dark: 'soft', html: () => `
    <div class="title"><div class="logo"><small>잿더미 땅의 기록</small><h1>굶주린 전사의 요리</h1><i class="hr"></i></div>
      ${paper('tmenu', `<button class="mi sel" data-go="loading">이어 한다 <small>3일째 · 동료 2</small></button><button class="mi" data-go="loading">새로 시작한다</button><button class="mi" data-go="pause">설정</button><button class="mi">끝낸다</button>`)}
      <span class="ver">시안 · Day01 쇼케이스</span></div>` },
  { id: 'loading', name: '불러오는 중', hud: false, dark: true, html: () => `
    <div class="loading">${ico('hourglass', 'big')}${paper('ltip', `<small>알아 두면 좋은 것</small><p>고기는 불에 오래 두면 탄다. 탄 음식은 배 칸만 차지하고 효과가 없다.</p>`)}
      <div class="lbar"><svg viewBox="0 0 600 20" preserveAspectRatio="none"><path d="M4 12 Q150 4 300 11 T596 10" class="t"/><path d="M4 12 Q150 4 300 11 T596 10" class="f" pathLength="100" stroke-dasharray="64 100"/></svg><small>땅을 그리는 중… 64%</small></div></div>` },
];

function portrait() { // 손그림 흉상(잉크 선 + 빗금)
  return `<svg class="face" viewBox="0 0 80 80"><rect x="2" y="2" width="76" height="76" rx="4" fill="#e2cb98" stroke="currentColor" stroke-width="1.6"/>
    <path d="M14 78c2-14 12-20 26-20s24 6 26 20" fill="#9a6a3a" stroke="currentColor" stroke-width="1.6"/>
    <path d="M26 34c0-12 6-18 14-18s14 6 14 18c0 10-6 18-14 18s-14-8-14-18Z" fill="#e8c9a0" stroke="currentColor" stroke-width="1.6"/>
    <path d="M24 30c2-12 10-17 18-16 9 1 14 7 14 15-6-4-10-9-12-12-4 6-12 10-20 13Z" fill="#4a3020" stroke="currentColor" stroke-width="1.4"/>
    <path d="M34 36h3M44 36h3M37 45c2 1.5 5 1.5 7 0M28 50c4 6 20 6 24 0" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M12 70l6-4M60 66l8 4M20 62l3 6M56 60l-2 7" stroke="currentColor" stroke-width="1" opacity=".6"/></svg>`;
}
function slider(p) { return `<span class="sl"><svg viewBox="0 0 200 16" preserveAspectRatio="none"><path d="M2 9 Q50 5 100 8 T198 8" class="t"/><path d="M2 9 Q50 5 100 8 T198 8" class="f" pathLength="100" stroke-dasharray="${p} 100"/></svg><i style="left:${p * 2.4}px"></i><b>${p}</b></span>`; }

const TABS = [['clue', '단서', 'lens'], ['recipe', '요리책', 'book'], ['mate', '동료', 'mate'], ['bag', '짐', 'bag']];
function book(tab) {
  const left = {
    clue: `<div class="st">찾은 단서 1 / 4</div>${S.clues.map((c, k) => c.got ? `<div class="li cur">${ico('star')}<span><b>${c.name}</b><small>3일째 낮 · 숲 서쪽</small></span></div>` : `<div class="li unk">${ico('lens')}<span><b>아직 모른다</b><small>단서 ${k + 1}</small></span></div>`).join('')}<div class="st">메모</div><p class="diary">"밤에 돌문에 다시 가 보자. 결정이 밝아지는 데는 까닭이 있을 것이다."</p><p class="diary">"미르는 늑대가 동쪽 숲에서 온다고 했다."</p>`,
    recipe: `<div class="st">요리법 3 / 12</div>${S.recipes.map((r) => `<div class="li ${r.known ? '' : 'unk'}">${ico(r.known ? r.id : 'quill')}<span><b>${r.name}</b><small>${r.need}</small></span></div>`).join('')}`,
    mate: `<div class="st">동료 2</div>${S.mates.map((m) => `<div class="li">${ico('mate')}<span><b>${m.name}</b><small>${m.role}</small></span><b class="${m.mood === '배고픔' ? 'risk' : 'ok'}">${m.mood}</b></div>`).join('')}<div class="li unk">${ico('mate')}<span><b>아직 못 만났다</b><small>2명 더</small></span></div>`,
    bag: `<div class="st">가방 7 / 20</div><div class="grid">${S.bag.map((b) => b ? `<div class="cell">${ico(b.id)}<em>${b.n}</em><small>${b.name}</small></div>` : '<div class="cell none"></div>').join('')}</div>`,
  }[tab];
  const right = {
    clue: `<div class="sketch">${ico('door', 'huge')}</div><h3>빛나는 돌문</h3><p class="diary">"숲 서쪽 돌 더미 사이에 문이 서 있다. 가운데 박힌 푸른 결정은 밤이 되면 더 밝아진다. 문 너머로는 아무것도 보이지 않는데, 바람이 그쪽에서 분다."</p><small class="dt">3일째 낮에 적음</small>`,
    recipe: `<div class="sketch">${ico('roast', 'huge')}</div><h3>사슴 구이</h3><p class="diary">"장작불에 천천히 굽는다. 겉이 까맣게 되면 너무 오래 둔 것이다."</p><div class="buffs"><span class="up">공격 +12%</span><span>4분</span><span>배 1칸</span></div>`,
    mate: `<div class="sketch">${portrait()}</div><h3>사냥꾼 미르</h3><p class="diary">"말이 적다. 고기를 굽는 냄새를 맡고 처음 다가왔다. 늑대를 무서워한다."</p><div class="buffs"><span class="up">고기 나눔</span><span>신뢰 ●●○</span></div>`,
    bag: `<div class="sketch">${ico('mush', 'huge')}</div><h3>붉은 버섯</h3><p class="diary">"날로 먹으면 배탈이 난다고 소은이 말했다. 익히면 어떨까."</p><div class="buffs"><span class="dn">날것: 체력 −2</span><span>요리 재료</span></div>`,
  }[tab];
  return `<div class="bookw">${paper('sheet book', `<div class="tabs">${TABS.map(([id, n, ic]) => `<button class="tab ${id === tab ? 'on' : ''}" data-tab="${id}">${ico(ic)}${n}</button>`).join('')}</div>
    <div class="pages"><div class="page l">${left}</div><div class="gutter"></div><div class="page r">${right}</div></div>
    <div class="corner">${key('Tab')} 닫는다</div>`)}</div>`;
}

function map() {
  // 손으로 그린 섬 지도(잉크 해안선·나무 낙서·길·핀). 모르는 곳은 빗금으로 덮는다.
  const trees = [[190, 300], [225, 335], [165, 350], [250, 380], [205, 405], [380, 180], [560, 470], [600, 500], [540, 510], [880, 260], [910, 300], [850, 300]]
    .map(([x, y]) => `<path d="M${x} ${y + 14}v8M${x - 10} ${y + 14}c0-14 4-22 10-24 6 2 10 10 10 24Z" class="tree"/>`).join('');
  return `${paper('sheet mapw', `<div class="hd">${ico('map')}<b>지도</b><small>걸어 본 곳만 그려진다</small>${close()}</div>
    <svg class="mapsvg" viewBox="0 0 1200 640">
      <defs><pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 0v10" stroke="#3a2412" stroke-width="1.2" opacity=".35"/></pattern></defs>
      <path class="sea" d="M80 330C70 190 200 90 380 80s330 10 470 60 260 150 250 300-190 170-380 170-420 0-540-60S90 420 80 330Z"/>
      <path class="coast" d="M80 330C70 190 200 90 380 80s330 10 470 60 260 150 250 300-190 170-380 170-420 0-540-60S90 420 80 330Z"/>
      <path class="coast thin" d="M100 330C95 205 215 108 382 100s320 12 460 62 240 140 232 282-180 150-362 150-410 0-524-56S108 415 100 330Z"/>
      <path class="fog" d="M700 120c120 10 330 90 360 230s-60 220-240 240c-40-80-60-200-120-260s-60-160 0-210Z"/>
      <path class="lake" d="M470 420c30-20 90-20 110 10s-10 60-60 60-80-40-50-70Z"/>
      ${trees}
      <path class="route" d="M330 300C380 340 430 360 480 330s90-60 140-60 90 40 120 40"/>
      <g transform="translate(470 300)"><path d="M-18 6h36v22h-36Z" class="hs"/><path d="M-24 8 0-14 24 8Z" class="roof"/><text y="52">오두막</text></g>
      <g transform="translate(300 200)"><path d="M-14 26V0a14 14 0 0 1 28 0v26" class="gate"/><circle r="4" cy="6" fill="#6aa8ff"/><text y="48">빛나는 돌문</text></g>
      <g transform="translate(740 310)"><use href="#ink-fire" x="-16" y="-16" width="32" height="32"/><text y="40">캠프</text></g>
      <g transform="translate(560 270)" class="me"><path d="M-12-12 12 12M12-12-12 12"/><text y="34">여기</text></g>
      <g transform="translate(1040 540)" class="rose"><circle r="34"/><path d="M0-46 8 0 0 46-8 0Z"/><path d="M0-46 8 0h-16Z" fill="#a8301e"/><text y="-54">북</text></g>
      <text x="900" y="200" class="unk">아직 가 보지 않음</text>
    </svg>
    <div class="legend"><span>${ico('pin')} 단서 1</span><span>${ico('fire')} 캠프</span><span>${ico('door')} 돌문</span><span class="hz">모르는 곳</span></div>`)}`;
}

// ── 판 ──
document.body.insertAdjacentHTML('beforeend', ICON_DEFS);
const stage = document.createElement('div');
stage.id = 'ui';
document.body.append(stage);
const live = document.createElement('div'); // 장면을 따라 움직이는 것(문 앞 안내·대상 설명·알림)
live.className = 'live';
const pick = document.createElement('div');
pick.id = 'ui-pick';
document.body.append(pick);

const q = new URLSearchParams(location.search);
let cur = Math.max(0, SCREENS.findIndex((s) => s.id === q.get('ui')));
let night = false, shown = true, bookTab = 'clue';

function render() {
  const s = SCREENS[cur];
  stage.className = `${s.dark ? 'dark' : ''} ${s.dark === 'soft' ? 'soft' : ''} ${s.dim ? 'dim' : ''} ${night ? 'night' : ''}`;
  stage.innerHTML = (s.hud ? hud({ night, low: s.hud === 'low' }) : '') + `<div class="scr scr-${s.id}">${s.id === 'book' ? book(bookTab) : s.html()}</div>`;
  if (s.hud) stage.append(live);
  pick.innerHTML = `<button data-d="-1">◀</button><select>${SCREENS.map((x, k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${k + 1}. ${x.name}</option>`).join('')}</select><button data-d="1">▶</button><small>[ ] 화면 · Esc 멈춤 · Tab 수첩 · J 지도 · U 숨김</small>`;
}
const go = (id) => { const k = SCREENS.findIndex((s) => s.id === id); if (k >= 0) { cur = k; render(); } };
pick.addEventListener('click', (e) => { const d = +e.target.dataset.d; if (d) { cur = (cur + d + SCREENS.length) % SCREENS.length; render(); } });
pick.addEventListener('change', (e) => { cur = +e.target.value; render(); });
stage.addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab]'); if (t) { bookTab = t.dataset.tab; render(); return; }
  const g = e.target.closest('[data-go]'); if (g) go(g.dataset.go);
});
window.addEventListener('keydown', (e) => {
  if (e.target.closest?.('#panel') || e.target.tagName === 'SELECT') return;
  const id = SCREENS[cur].id;
  if (e.key === '[' || e.key === ']') { cur = (cur + (e.key === ']' ? 1 : -1) + SCREENS.length) % SCREENS.length; render(); }
  else if (e.key === 'Escape') go(id === 'hud' ? 'pause' : 'hud');
  else if (e.key === 'Tab') { e.preventDefault(); go(id === 'book' ? 'hud' : 'book'); }
  else if (e.key.toLowerCase() === 'j') go(id === 'map' ? 'hud' : 'map');
  else if (e.key.toLowerCase() === 'u') { shown = !shown; stage.hidden = !shown; }
}, true);

function toast(text, icon, sub) {
  let box = live.querySelector('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; live.append(box); }
  box.insertAdjacentHTML('beforeend', paper('toast in', `${ico(icon)}<b>${text}</b><small>${sub}</small>`));
  const el = box.lastElementChild;
  setTimeout(() => el.classList.add('out'), 2200);
  setTimeout(() => el.remove(), 2800);
}

// ── 장면 좌표 ──
// 판(1600×900)이 장면 16:9 영역과 같으므로 NDC를 그대로 판 좌표로 바꾼다
function makeProjector(sc) {
  const v = new sc.THREE.Vector3();
  return (p) => { v.copy(p).project(sc.camera); return { x: (v.x + 1) / 2 * 1600, y: (1 - v.y) / 2 * 900 }; };
}

render();
const sc = await new Promise((res) => { const t = () => (window.__showcase ? res(window.__showcase) : setTimeout(t, 100)); t(); });
document.getElementById('panel')?.classList.add('hide');
const proj = makeProjector(sc);
const house = new sc.THREE.Box3().setFromObject(sc.stage.byName('House_Pivot'));
const hc = house.getCenter(new sc.THREE.Vector3());
const toCam = new sc.THREE.Vector3().subVectors(sc.camera.position, hc).setY(0).normalize();
const doorPt = new sc.THREE.Vector3(hc.x, house.max.y * 0.55, hc.z).addScaledVector(toCam, 1.0);
live.innerHTML = `<div class="pp prompt">${key('E')} 문을 두드린다</div><div class="pp tip" hidden></div>`;
const promptEl = live.querySelector('.prompt'), tipEl = live.querySelector('.tip');

const prevHit = sc.impact.onHit;
sc.impact.onHit = (target, t) => {
  prevHit?.(target, t);
  if (target.broken) toast(target.wood ? '장작 +3' : '돌 +2', target.wood ? 'log' : 'stone', '가방에 넣었다');
};
const box = new sc.THREE.Box3(), top = new sc.THREE.Vector3();
let tipFor = null;
function tick() {
  // 판을 장면이 그려지는 영역에 맞춘다
  const cv = document.getElementById('c'), vp = sc.pipeline.viewport, dpr = cv.width / cv.clientWidth;
  const w = vp.w / dpr, s = w / 1600, x = vp.x / dpr, y = (cv.height - vp.y - vp.h) / dpr;
  stage.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
  const n = sc.dayNight.nightTarget > 0.5;
  if (n !== night) { night = n; render(); }
  if (live.isConnected) {
    const p = proj(doorPt); promptEl.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    const t = sc.targets.find((o) => o.hover);
    if (t) {
      const m = t.meshes.find((o) => o.visible) || t.meshes[0];
      box.setFromObject(m); box.getCenter(top).setY(box.max.y);
      const q2 = proj(top);
      if (tipFor !== t || tipEl.dataset.h !== String(t.demoHits)) {
        tipFor = t; tipEl.dataset.h = t.demoHits;
        tipEl.innerHTML = `<div class="th">${ico(t.wood ? 'log' : 'stone')}<b>${t.wood ? '늙은 참나무' : '이끼 낀 바위'}</b></div><small>${t.wood ? '도끼로 4번 · 장작 3을 얻는다' : '곡괭이로 4번 · 돌 2를 얻는다'}</small><div class="hits">${[0, 1, 2, 3].map((k) => `<i class="${k < t.demoHits ? 'on' : ''}"></i>`).join('')}</div><div class="hint">${key('클릭')} ${t.wood ? '벤다' : '깬다'}</div>`;
      }
      tipEl.hidden = false;
      tipEl.style.transform = `translate(${q2.x + 30}px, ${q2.y}px) translate(0, -50%)`;
    } else tipEl.hidden = true;
  }
  requestAnimationFrame(tick);
}
tick();
window.__ui = { screens: SCREENS.map((s) => s.id), go, toast, tab: (t) => { bookTab = t; render(); } };
