// Day01 쇼케이스 위에 얹는 HUD·UI 시안 10종(픽셀이 아닌 일반 해상도).
// 장면 코드는 건드리지 않고, main.js가 내놓는 window.__showcase(카메라·무대·파이프라인)만 읽는다.
// 키: [ ] 스타일 바꾸기, 1~0 바로 고르기, U HUD 숨기기, Tab 수첩 창 열고 닫기.
import './hud.css';

const STYLES = [
  { id: 'parch', name: '양피지·잉크' },
  { id: 'mono', name: '단색 아이콘 원형' },
  { id: 'dieg', name: '디제틱(세계 안 정보)' },
  { id: 'iron', name: '철 프레임' },
  { id: 'wood', name: '나무 창' },
  { id: 'ember', name: '모닥불 빛' },
  { id: 'bare', name: '글자만 외곽선' },
  { id: 'band', name: '어두운 띠와 금선' },
  { id: 'cook', name: '요리 도구' },
  { id: 'ash', name: '잿빛 단색과 불씨' },
];

// ── 아이콘(직접 그린 SVG) ──
const SYM = `
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <filter id="hud-rough"><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="4"/></filter>
  <symbol id="hi-heart" viewBox="0 0 24 24"><path d="M12 21 3.5 12.6A5.2 5.2 0 0 1 12 6a5.2 5.2 0 0 1 8.5 6.6Z"/></symbol>
  <symbol id="hi-roast" viewBox="0 0 24 24"><path d="M2.5 21.5 21.5 2.5" stroke="#8a5a2a" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="8" cy="16" rx="3.4" ry="2.8" transform="rotate(-45 8 16)"/><ellipse cx="12" cy="12" rx="3.4" ry="2.8" transform="rotate(-45 12 12)"/><ellipse cx="16" cy="8" rx="3.4" ry="2.8" transform="rotate(-45 16 8)"/></symbol>
  <symbol id="hi-berry" viewBox="0 0 24 24"><circle cx="8" cy="14" r="4"/><circle cx="16" cy="14" r="4"/><circle cx="12" cy="18.5" r="4"/><path d="M12 10c0-4 2-6 5-7-1 3-2 5-5 7Z" fill="#5e9a34"/></symbol>
  <symbol id="hi-plate" viewBox="0 0 24 24"><ellipse cx="12" cy="14" rx="10" ry="5" fill="none" stroke="currentColor" stroke-width="2"/><ellipse cx="12" cy="13.4" rx="5.5" ry="2.4" fill="none" stroke="currentColor" stroke-width="1.3" opacity=".55"/></symbol>
  <symbol id="hi-lock" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.4"/></symbol>
  <symbol id="hi-clue" viewBox="0 0 24 24"><circle cx="10" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="m14.5 14.5 6 6" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></symbol>
  <symbol id="hi-mate" viewBox="0 0 24 24"><circle cx="12" cy="7" r="4"/><path d="M4 21c0-5 4-8 8-8s8 3 8 8Z"/></symbol>
  <symbol id="hi-fire" viewBox="0 0 24 24"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4-1-6 1-9Z"/></symbol>
  <symbol id="hi-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></g></symbol>
  <symbol id="hi-moon" viewBox="0 0 24 24"><path d="M15 3a9 9 0 1 0 6 15A8 8 0 0 1 15 3Z"/></symbol>
  <symbol id="hi-star" viewBox="0 0 24 24"><path d="m12 2 2.9 6.6 7.1.6-5.4 4.7 1.6 7.1L12 17.3 5.8 21l1.6-7.1L2 9.2l7.1-.6Z"/></symbol>
  <symbol id="hi-log" viewBox="0 0 24 24"><rect x="3" y="8" width="16" height="8" rx="4" fill="#8a5a2a"/><ellipse cx="19" cy="12" rx="3" ry="4" fill="#e8c48a"/><ellipse cx="19" cy="12" rx="1.4" ry="2" fill="none" stroke="#8a5a2a"/></symbol>
  <symbol id="hi-stone" viewBox="0 0 24 24"><path d="M4 17 7 8l6-3 6 4 2 8-7 3Z" fill="#9aa0a6"/><path d="M7 8l6-3 6 4-5 2Z" fill="#c4c8cc"/></symbol>
  <symbol id="hi-pot" viewBox="0 0 32 28"><path d="M2 9h28" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><path d="M5 9h22v8a9 9 0 0 1-9 9h-4a9 9 0 0 1-9-9Z"/><path d="M0 11h4M28 11h4" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></symbol>
</defs></svg>`;
const ico = (id, cls = '') => `<svg class="hi ${cls}"><use href="#hi-${id}"/></svg>`;

// ── 보여 줄 값(시안용 고정값) ──
const S = {
  day: 3, hp: 7, hpMax: 10,
  foods: [
    { id: 'roast', name: '사슴 구이', p: 62, buff: '공격 +12%' },
    { id: 'berry', name: '열매 요리', p: 30, buff: '재생 +0.6' },
    { id: 'plate', name: '빈 접시', p: 0, empty: true },
    { id: 'lock', name: '잠김', p: 0, lock: true },
  ],
  clue: [1, 4], mates: 2, camp: '120m',
};

// ── 조각 ──
const hearts = () => `<span class="hearts">${Array.from({ length: S.hpMax }, (_, k) => ico('heart', k < S.hp ? 'on' : 'off')).join('')}</span>`;
const bar = (p, cls = '') => `<span class="bar ${cls}"><i style="width:${p}%"></i></span>`;
const ring = (p, r = 22, w = 4, inner = '', cls = '') => {
  const c = 2 * Math.PI * r, d = (r + w) * 2;
  return `<span class="ring ${cls}" style="width:${d}px;height:${d}px"><svg width="${d}" height="${d}"><circle class="tr" cx="${d / 2}" cy="${d / 2}" r="${r}" stroke-width="${w}"/><circle class="fg" cx="${d / 2}" cy="${d / 2}" r="${r}" stroke-width="${w}" stroke-dasharray="${(c * p) / 100} ${c}" transform="rotate(-90 ${d / 2} ${d / 2})"/></svg><span class="in">${inner}</span></span>`;
};
const timeLabel = (night) => `${S.day}일째 · ${night ? '밤' : '낮'}`;
const clock = (night) => `<div class="clock pn">${ico(night ? 'moon' : 'sun', 'sun')}<span><b>${timeLabel(night)}</b><small>${night ? '해 뜰 때까지 04:10' : '해 질 때까지 02:40'}</small></span></div>`;
const hpBlock = (kind = 'hearts') => `<div class="hp pn"><div class="lab"><span>체력</span><span class="num">${S.hp} / ${S.hpMax}</span></div>${kind === 'bar' ? bar(S.hp * 10, 'hpb') : hearts()}</div>`;
const plates = (kind = 'slot') => S.foods.map((f) => {
  const cls = `plate ${f.empty ? 'empty' : ''} ${f.lock ? 'lock' : ''}`;
  if (kind === 'ring') return `<div class="${cls}">${ring(f.p, 24, 4, ico(f.id))}<b>${f.name}</b>${f.p ? `<small>${f.p}%</small>` : ''}</div>`;
  if (kind === 'pot') return `<div class="${cls}"><span class="pot">${ico('pot', 'potI')}<span class="soup" style="height:${f.p * 0.42}%"></span><span class="pin">${ico(f.id)}</span></span><b>${f.name}</b>${f.p ? `<small>${f.p}% · ${f.buff}</small>` : '<small>&nbsp;</small>'}</div>`;
  return `<div class="${cls}"><span class="slot">${ico(f.id)}${f.p ? `<span class="g"><i style="width:${f.p}%"></i></span>` : ''}</span><b>${f.name}</b>${f.p ? `<small>${f.buff}</small>` : '<small>&nbsp;</small>'}</div>`;
}).join('');
const belly = (kind) => `<div class="belly pn"><div class="tt">배 칸 <small>2 / 3</small></div><div class="row">${plates(kind)}</div></div>`;
const rail = () => `<div class="rail pn"><div class="r">${ico('clue')}<span>단서</span><b>${S.clue[0]} / ${S.clue[1]}</b></div><div class="r">${ico('mate')}<span>동료</span><b>${S.mates}</b></div><div class="r">${ico('fire')}<span>캠프</span><b>${S.camp}</b></div></div>`;
const prompt = () => `<div class="prompt pn anchor" data-anchor="door"><span class="k">E</span>문을 두드린다</div>`;
const alert = () => `<div class="alert pn">${ico('star')}<span><b>새 단서를 찾았다</b><small>빛나는 돌문 · 푸른 결정</small></span></div>`;
const toastBox = () => `<div class="toasts"></div>`;

// 스타일마다 조립 방법만 다르다. 정보는 같다.
const BUILD = {
  parch: (n) => clock(n) + hpBlock() + belly('slot') + rail() + prompt() + alert(),
  mono: (n) => `<div class="cluster pn">${[{ id: 'heart', p: 70, t: `${S.hp}/${S.hpMax}`, warn: 1 }, ...S.foods.slice(0, 3).map((f) => ({ id: f.id, p: f.p, t: f.p ? f.p + '%' : '-' }))].map((x) => `<div class="c ${x.warn ? 'warn' : ''}">${ring(x.p, 22, 3, ico(x.id))}<b>${x.t}</b></div>`).join('')}</div>`
    + `<div class="clock pn"><b>${timeLabel(n)}</b><small>${n ? '해 뜰 때까지 04:10' : '해 질 때까지 02:40'}</small></div>` + prompt() + alert(),
  dieg: (n) => `<div class="feet anchor" data-anchor="player" data-al="-50%, -50%"><svg viewBox="0 0 120 44"><ellipse class="tr" cx="60" cy="22" rx="54" ry="17"/><ellipse class="fg" cx="60" cy="22" rx="54" ry="17" pathLength="100" stroke-dasharray="70 100"/></svg><b>${S.hp} / ${S.hpMax}</b></div>`
    + S.foods.slice(0, 3).map((f, k) => `<div class="fp anchor" data-anchor="dish${k}" data-al="-50%, -50%">${ring(f.p, 16, 3, ico(f.id))}<b>${f.empty ? '빈 접시' : `${f.name} ${f.p}%`}</b></div>`).join('')
    + `<div class="tag anchor" data-anchor="ruins">${ico('star')}<span><b>새 단서</b><small>빛나는 돌문</small></span></div>`
    + `<div class="clock pn"><b>${timeLabel(n)}</b></div>` + prompt(),
  iron: (n) => clock(n) + hpBlock('bar') + belly('slot') + rail() + prompt() + alert(),
  wood: (n) => clock(n) + hpBlock() + belly('slot') + rail() + prompt() + alert(),
  ember: (n) => clock(n) + hpBlock() + belly('slot') + rail() + prompt() + alert() + `<div class="embers">${Array.from({ length: 18 }, (_, k) => `<i style="left:${(k * 53) % 100}%;animation-delay:${(k * 0.37) % 3}s;animation-duration:${2.6 + (k % 4) * 0.5}s"></i>`).join('')}</div>`,
  bare: (n) => clock(n) + `<div class="hp pn"><span class="num">${S.hp}/${S.hpMax}</span>${hearts()}</div>` + belly('slot') + rail() + prompt() + alert(),
  band: (n) => `<div class="hp pn"><span>체력</span>${bar(S.hp * 10, 'hpb')}<span class="num">${S.hp} / ${S.hpMax}</span></div>` + clock(n) + belly('slot') + rail() + prompt() + alert(),
  cook: (n) => clock(n) + hpBlock() + belly('pot') + rail() + prompt() + alert(),
  ash: (n) => clock(n) + hpBlock('bar') + belly('slot') + rail() + prompt() + alert(),
};

// ── 수첩 창(Tab): 스타일 재질을 그대로 쓰는 큰 창 ──
const book = () => `<div class="book pn" hidden>
  <div class="bh"><b>수첩</b><small>Tab 닫기</small></div>
  <div class="cols">
    <div><div class="st">먹은 음식</div>${S.foods.slice(0, 2).map((f) => `<div class="li">${ico(f.id)}<span><b>${f.name}</b><small>${f.buff} · 소화 ${100 - f.p}%</small></span>${bar(f.p)}</div>`).join('')}
      <div class="st">짐</div><div class="li">${ico('log')}<span><b>장작</b><small>오두막 수리에 쓴다</small></span><b class="q">3</b></div><div class="li">${ico('stone')}<span><b>돌</b><small>화덕을 쌓는다</small></span><b class="q">2</b></div></div>
    <div><div class="st">단서 ${S.clue[0]} / ${S.clue[1]}</div><div class="li">${ico('star')}<span><b>빛나는 돌문</b><small>푸른 결정이 박혀 있다</small></span></div>
      <div class="li unk">${ico('clue')}<span><b>아직 모름</b><small>3개 남음</small></span></div>
      <div class="st">동료 ${S.mates}</div><div class="li">${ico('mate')}<span><b>사냥꾼</b><small>고기를 나눠 준다</small></span></div></div>
  </div></div>`;

// ── 장면 좌표 → 화면 좌표 ──
function makeProjector(sc) {
  const { THREE, camera, pipeline, stage } = sc;
  const canvas = document.getElementById('c');
  const box = new THREE.Box3();
  const house = box.setFromObject(stage.byName('House_Pivot')).clone();
  const ruins = new THREE.Box3(); for (const m of stage.ruinsMeshes) ruins.expandByObject(m);
  const hc = house.getCenter(new THREE.Vector3());
  // 카메라 쪽(문 앞) 방향
  const toCam = new THREE.Vector3().subVectors(camera.position, hc).setY(0).normalize();
  const side = new THREE.Vector3(-toCam.z, 0, toCam.x);
  const pts = {
    door: new THREE.Vector3(hc.x, house.max.y * 0.55, hc.z).addScaledVector(toCam, 1.0),
    // 흙길 가운데(화면 아래쪽 빈 땅)를 '캐릭터 자리'로 본다
    player: (() => { const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(-0.1, -0.22), camera); const p = new THREE.Vector3(); r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05), p); return p; })(),
    ruins: new THREE.Vector3(...ruins.getCenter(new THREE.Vector3()).toArray()).setY(ruins.max.y),
  };
  const v = new THREE.Vector3();
  const project = (name) => {
    const m = /^dish(\d)$/.exec(name);
    if (m) { const b = project('player'); const k = +m[1] - 1; return b && { x: b.x + k * 120, y: b.y - 120 + Math.abs(k) * 34, ok: b.ok }; }
    const p = pts[name]; if (!p) return null;
    v.copy(p).project(camera);
    const dpr = canvas.width / canvas.clientWidth, vp = pipeline.viewport;
    return { x: (vp.x + (v.x + 1) / 2 * vp.w) / dpr, y: (canvas.height - vp.y - vp.h + (1 - v.y) / 2 * vp.h) / dpr, ok: v.z < 1 };
  };
  return project;
}

// ── 시작 ──
function waitShowcase() {
  return new Promise((res) => { const t = () => (window.__showcase ? res(window.__showcase) : setTimeout(t, 100)); t(); });
}
const root = document.createElement('div');
root.id = 'hud';
document.body.append(root);
document.body.insertAdjacentHTML('beforeend', SYM);
const pick = document.createElement('div');
pick.id = 'hud-pick';
document.body.append(pick);

const q = new URLSearchParams(location.search);
let cur = Math.max(0, STYLES.findIndex((s) => s.id === q.get('hud')));
let night = false, shown = true;

function render() {
  const s = STYLES[cur];
  root.dataset.s = s.id;
  root.innerHTML = BUILD[s.id](night) + book() + toastBox();
  pick.innerHTML = `<button data-d="-1">◀</button><span><b>${cur + 1}</b> / ${STYLES.length} · ${s.name}</span><button data-d="1">▶</button><small>[ ] 또는 1~9 · Tab 수첩 · U 숨김</small>`;
}
pick.addEventListener('click', (e) => { const d = +e.target.dataset.d; if (d) { cur = (cur + d + STYLES.length) % STYLES.length; render(); } });
window.addEventListener('keydown', (e) => {
  if (e.target.closest?.('#panel')) return;
  if (e.key === '[' || e.key === ']') { cur = (cur + (e.key === ']' ? 1 : -1) + STYLES.length) % STYLES.length; render(); }
  else if (/^[1-9]$/.test(e.key)) { cur = +e.key - 1; render(); }
  else if (e.key === 'Tab') { e.preventDefault(); const b = root.querySelector('.book'); b.hidden = !b.hidden; }
  else if (e.key.toLowerCase() === 'u') { shown = !shown; root.hidden = !shown; }
});

function toast(text, icon) {
  const box = root.querySelector('.toasts'); if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast pn';
  el.innerHTML = `${ico(icon)}<b>${text}</b>`;
  box.append(el);
  setTimeout(() => el.classList.add('out'), 1800);
  setTimeout(() => el.remove(), 2400);
}

render();
const sc = await waitShowcase();
// 쇼케이스 패널은 처음엔 접어 둔다(H로 다시 연다). HUD가 왼쪽 위를 쓴다.
document.getElementById('panel')?.classList.add('hide');
const project = makeProjector(sc);
// 나무·바위를 부수면 얻은 재료를 HUD 알림으로 보여 준다
const prevHit = sc.impact.onHit;
sc.impact.onHit = (target, t) => {
  prevHit?.(target, t);
  if (target.broken) toast(target.wood ? '장작 +3' : '돌 +2', target.wood ? 'log' : 'stone');
};
function tick() {
  const n = sc.dayNight.nightTarget > 0.5;
  if (n !== night) { night = n; render(); }
  root.classList.toggle('night', night);
  for (const el of root.querySelectorAll('.anchor')) {
    const p = project(el.dataset.anchor);
    if (!p || !p.ok) { el.style.visibility = 'hidden'; continue; }
    el.style.visibility = '';
    el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(${el.dataset.al || '-50%, -100%'})`;
  }
  requestAnimationFrame(tick);
}
tick();
window.__hud = { styles: STYLES, set: (i) => { cur = i; render(); }, toast };
