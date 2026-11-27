import GUI from 'lil-gui';
import { BUILDINGS, BRANCHES } from './content.js';
import { fmt } from './util.js';
import * as sfx from './sfx.js';
import { saveRun, saveTuned, clearTuned } from '../storage.js';
import { postRun, runId } from '../recorder.js';
import { LINES } from './defense.js';
import { POWERS } from './powers.js';
import { HANDS } from './hands.js';
import { awakenOf } from './awaken.js';
import { EVENTS } from './events.js';

const EVENT_NAME = Object.fromEntries(EVENTS.map((e) => [e.id, e.name]));

const costText = (cost) =>
  Object.entries(cost).map(([k, v]) => `${k === 'wood' ? '나무' : '돌'} ${v}`).join(' · ') || '무료';

const PHASE_NAME = { day: '낮', night: '밤', dawn: '새벽', tree: '정비' };

export class UI {
  constructor(game) {
    this.g = game;
    const root = game.root;
    this.el = document.createElement('div');
    this.el.className = 'hud';
    root.appendChild(this.el);
    const f = game.f;
    this.el.innerHTML = `
      <div class="res">
        <div class="row"><span class="wood">나무</span><b data-k="wood">0</b></div>
        <div class="row"><span class="stone">돌</span><b data-k="stone">0</b></div>
        <div class="row${game.p.noXp ? ' off' : ''}"><span class="ether">에테론</span><b data-k="ether">0</b></div>
        <div class="row sub${game.p.noXp ? ' off' : ''}"><span>레벨 <b data-k="level">0</b></span><span data-k="xp"></span></div>
        <div class="xpbar${game.p.noXp ? ' off' : ''}"><div data-k="xpbar"></div></div>
        <div class="row sub" data-k="rates"></div>
        <div class="row sub" data-k="citizens"></div>
        ${game.p.workSeats ? '<div class="vs"><div data-k="vshand"></div></div><div class="row sub" data-k="seats"></div>' : ''}
        ${game.p.lightning ? '<div class="row sub" data-k="bolt"></div>' : ''}
        ${game.p.awaken ? '<div class="row sub" data-k="awk"></div>' : ''}
      </div>
      <div class="phase"><div class="title" data-k="phase"></div><div class="time" data-k="time"></div></div>
      <div class="topright">
        ${f.tree ? '<button class="btn" data-a="tree">강화 트리 (T)</button>' : ''}
        ${f.night ? '<button class="btn" data-a="night">밤 부르기 (N)</button>' : ''}
        <button class="btn" data-a="mute"></button>
        <button class="btn" data-a="end">결과</button>
        <button class="btn" data-a="restart">다시</button>
        <button class="btn" data-a="hub">허브</button>
      </div>
      <div class="sidebtns" data-k="offerbox" style="display:none">
        <div class="offer-label" data-k="offerlabel"></div>
        <div class="offer-row"><button class="btn" data-offer="1"></button><button class="btn" data-offer="10"></button><button class="btn" data-offer="all">전부</button></div>
      </div>
      <div class="buildbar"></div>
      <div class="info"></div>
      <div class="toasts"></div>
      <div class="combo"></div>
      <div class="banner"></div>
      ${game.p.research ? '<div class="defense"></div>' : ''}
      ${game.p.powers ? '<div class="powers"></div>' : ''}
      <div class="hint">${this.hintText()}</div>
    `;
    this.initDefense();
    this.q = (k) => this.el.querySelector(`[data-k="${k}"]`);
    this.el.querySelector('.topright').addEventListener('click', (e) => this.onTop(e.target.dataset.a));
    this.offerBox = this.q('offerbox');
    this.offerBtns = [...this.el.querySelectorAll('[data-offer]')];
    this.offerBtns.forEach((b) => b.addEventListener('click', () => this.g.offer(b.dataset.offer === 'all' ? Infinity : Number(b.dataset.offer))));
    this.comboEl = this.el.querySelector('.combo');
    this.comboLife = 0;
    this.muteBtn = this.el.querySelector('[data-a="mute"]');
    this.soundLocked = true;
    // 누르는 순간의 잠김 상태를 기억한다(누르면 바로 풀려서 클릭 때는 알 수 없다).
    this.muteBtn.addEventListener('pointerdown', () => { this.lockedAtPress = !sfx.isReady(); });
    this.buildBar = this.el.querySelector('.buildbar');
    this.info = this.el.querySelector('.info');
    this.toasts = this.el.querySelector('.toasts');
    this.floats = [];
    this.hudTimer = 0;
    this.modal = null;
    this.renderBuildBar();
    this.initGui();
  }

  // 방어 연구와 병사 뽑기
  initDefense() {
    const g = this.g;
    const box = this.el.querySelector('.defense');
    if (!box) return;
    box.innerHTML = `<div class="dt">적에게 주는 피해</div>${LINES.filter((l) => l.id !== 'troop' || g.troops.on).map((l) => `
      <button class="btn dline" data-line="${l.id}"><span><b>${l.name}</b> <i data-lv></i></span><span class="muted">${l.desc}</span><span data-c></span></button>`).join('')}
      ${g.troops.on ? '<button class="btn dline" data-train="1"><span><b>병사 뽑기</b> <i data-lv></i></span><span class="muted">뽑을 수 있는 만큼</span><span data-c></span></button>' : ''}`;
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || g.paused || g.ended) return;
      if (b.dataset.line) g.defense.buy(b.dataset.line);
      else this.trainToast(g.troops.trainMax());
    });
    this.defenseBox = box;
  }

  trainToast(n) {
    const g = this.g;
    if (n) this.toast(`병사 ${n}명을 뽑았습니다`);
    else if (!g.troops.cap()) this.toast('병영을 먼저 지어야 합니다');
    else this.toast(g.troops.size() >= g.troops.cap() ? '병사 정원이 찼습니다' : '자원이 부족합니다');
  }

  refreshDefense() {
    const g = this.g;
    if (!this.defenseBox) return;
    for (const l of LINES) {
      const b = this.defenseBox.querySelector(`[data-line="${l.id}"]`);
      if (!b) continue;
      const c = g.defense.cost(l.id);
      b.querySelector('[data-lv]').textContent = `${g.defense.text(l.id)} (${l.key.toUpperCase()})`;
      b.querySelector('[data-c]').textContent = costText(c);
      b.classList.toggle('cant', !g.canAfford(c));
    }
    const t = this.defenseBox.querySelector('[data-train]');
    if (!t) return;
    const c = g.troops.cost();
    t.querySelector('[data-lv]').textContent = `${g.troops.size()}/${g.troops.cap()}명 (V)`;
    t.querySelector('[data-c]').textContent = g.troops.cap() ? `한 명 ${costText(c)}` : '병영 필요';
    t.classList.toggle('cant', !g.canAfford(c) || g.troops.size() >= g.troops.cap());
  }

  hintText() {
    const g = this.g;
    const mode = { sweep: '마우스를 움직이면 반경 안 대상과 자동 상호작용', hold: '좌버튼을 누르고 있으면 상호작용', click: '원이 차면 클릭해 상호작용' }[g.inputMode];
    const lines = [`<b>${g.proto.hypothesis} · ${g.proto.title}</b>${g.variant ? ` · ${g.variant}` : ''}`, mode, '카메라: WASD · 휠'];
    if (g.p.hand) lines.push(`<b>${HANDS[g.p.hand].name}</b>: ${HANDS[g.p.hand].tip}`, g.p.bigPairs > 1 ? '권능은 세 번 고릅니다 · 어울리는 권능 둘이 한 번씩 나옵니다 · 3번째 밤 뒤 각성' : g.p.bigAwaken ? '권능은 세 번 고릅니다 · 어울리는 권능은 한 번만 나옵니다 · 3번째 밤 뒤 각성' : g.p.awaken ? '권능은 세 번 고릅니다 · 손과 어울리는 권능이 있으면 3번째 밤 뒤 각성' : '시민을 쓸면 신의 은총(6초 동안 2배로 일함)');
    else if (g.p.lightning) lines.push('번개는 첫 밤 뒤 강화에서 열리고 날마다 더 튑니다 · 노란 결정은 크게 터짐');
    else if (g.p.chain && g.p.chainGate) lines.push('연쇄는 첫 밤 뒤 강화에서 열리고 날마다 조금씩 커집니다');
    else if (g.p.chain) lines.push('고갈·처치하면 파동이 퍼져 연쇄 · 노란 결정은 크게 터짐');
    if (g.p.prod) lines.push('시민은 벌목장·채석장에서 일하고 집·회관으로 나릅니다 · 노란 막대는 손의 몫');
    else if (g.p.workSeats) lines.push('시민은 작업장 자리에서 일하고 집·회관으로 나릅니다 · 노란 막대는 손의 몫');
    if (g.p.research) lines.push('방어: Z 영혼 · X 망루 · C 병력 강화, V 병사 뽑기');
    if (g.f.buildings.length) lines.push(`건설: 1~${g.f.buildings.length} → 좌클릭 설치, 우클릭 취소, Shift 연속`);
    return lines.join('<br>');
  }

  onTop(a) {
    const g = this.g;
    if (!a) return;
    if (a === 'tree') this.openTree(false);
    if (a === 'night' && g.phase === 'day') g.startNight();
    if (a === 'mute') {
      // 잠긴 상태의 첫 클릭은 끄기가 아니라 켜기로 쓴다.
      if (this.lockedAtPress && !sfx.isMuted()) sfx.unlock();
      else sfx.toggleMute();
    }
    if (a === 'end') g.finish('manual');
    if (a === 'restart') location.reload();
    if (a === 'hub') location.href = location.pathname;
  }

  // ---------- 하단 건설 막대 ----------
  renderBuildBar() {
    const g = this.g;
    this.buildBar.innerHTML = g.f.buildings.map((type, i) => {
      const d = BUILDINGS[type];
      return `<button class="bbtn" data-type="${type}"><span class="k">${i + 1}</span><div class="n">${d.name}</div><div class="c" data-cost>${costText(g.costOf(type))}</div><div class="c" style="color:var(--muted)">${this.descOf(d)}</div><div class="c now" data-now></div></button>`;
    }).join('');
    this.buildBar.querySelectorAll('.bbtn').forEach((b) => b.addEventListener('click', () => {
      if (g.placing?.type === b.dataset.type) g.cancelPlacing();
      else g.startPlacing(b.dataset.type);
    }));
  }

  descOf(def) {
    if (def === BUILDINGS.altar && this.g.p.altarPer) return `하나마다 경험치 +${Math.round(this.g.p.altarPer * 100)}%, 재물 바치기 가능`;
    if (def === BUILDINGS.workshop && this.g.p.workSeats) return `시민 일터 ${this.g.p.workSeats}자리 · 시민 생산 +25%, 손 수입 +${Math.round(this.g.p.handWorkPer * 100)}%`;
    if (def.prod) return `시민 일터 ${this.g.p.workSeats}자리 · ${def.prod === 'wood' ? '나무' : '돌'} 생산 속도·양 +${Math.round(def.per * 100)}%, 손 채집 +${Math.round(this.g.p.handWorkPer * 100)}%`;
    if (def === BUILDINGS.barracks) return `병사 정원 +${this.g.p.barracksCap}`;
    return this.g.p.yieldScale && def.descYield ? def.descYield : def.desc;
  }

  // 중첩되는 건물의 현재 합산 배율
  nowText(type) {
    if (!BUILDINGS[type].per) return '';
    const n = this.g.count(type);
    return n ? `${n}채 · 현재 ${this.g.stackMult(type).toFixed(2).replace(/0$/, '')}배` : '아직 없음';
  }

  refreshBuildBar() {
    const g = this.g;
    this.buildBar.querySelectorAll('.bbtn').forEach((b) => {
      b.classList.toggle('active', g.placing?.type === b.dataset.type);
      const cost = g.costOf(b.dataset.type);
      b.querySelector('[data-cost]').textContent = costText(cost);
      b.querySelector('[data-now]').textContent = this.nowText(b.dataset.type);
      b.classList.toggle('cant', !g.canAfford(cost));
      b.disabled = g.phase === 'night';
    });
  }

  // ---------- 매 프레임 ----------
  frame(dt, hover) {
    this.updateFloats(dt);
    this.updateInfo(hover);
    this.updateCombo(dt);
    this.hudTimer -= dt;
    if (this.hudTimer > 0) return;
    this.hudTimer = 0.1;
    const g = this.g;
    this.q('wood').textContent = fmt(g.res.wood);
    this.q('stone').textContent = fmt(g.res.stone);
    this.q('ether').textContent = g.res.ether;
    this.q('level').textContent = g.level;
    this.q('xp').textContent = `${Math.floor(g.xp)} / ${Math.ceil(g.xpNeed())}`;
    this.q('xpbar').style.width = `${Math.min(100, (g.xp / g.xpNeed()) * 100)}%`;
    const ps = g.metrics.perSec.slice(-15);
    const d = ps.reduce((a, s) => a + s.direct, 0) / Math.max(1, ps.length);
    const c = ps.reduce((a, s) => a + s.citizen, 0) / Math.max(1, ps.length);
    this.q('rates').innerHTML = g.f.citizens
      ? `<span>손길 ${d.toFixed(1)}/초</span><span>시민 ${c.toFixed(1)}/초</span>`
      : `<span>수입 ${d.toFixed(1)}/초</span><span>반경 ${g.s.radius.toFixed(1)} · ${g.s.interval.toFixed(2)}초</span>`;
    this.q('citizens').innerHTML = g.f.citizens ? `<span>시민 ${g.citizens.length}명</span><span>손길의 힘 ${g.s.power} · 대상 ${g.s.maxTargets}</span>` : `<span>손길의 힘 ${g.s.power}</span><span>대상 ${g.s.maxTargets}</span>`;

    if (g.p.workSeats) {
      const ws = (g.p.prod ? g.count('lumber') + g.count('quarry') : g.count('workshop')) * g.p.workSeats;
      const busy = g.citizens.filter((x) => x.task?.target.job || (x.carry > 0 && x.task?.type === 'deposit')).length;
      this.q('seats').innerHTML = `<span>일터 ${Math.min(busy, ws)}/${ws}자리</span><span>${g.frenzy.open ? `신의 은총 ${g.citizens.filter((x) => x.frenzy > g.t).length}명` : g.p.frenzy ? (g.p.graceCitizens ? `신의 은총: 시민 ${g.p.graceCitizens}명부터` : '신의 은총 잠김') : ''}</span>`;
      this.q('vshand').style.width = `${d + c > 0 ? (d / (d + c)) * 100 : 100}%`;
    }
    if (g.p.awaken) {
      const mine = awakenOf(g.awaken.id);
      const have = g.awaken.ready().map((a) => POWERS.find((x) => x.id === a.power).name);
      const text = mine ? mine.name : g.day > g.p.awakenDay ? '없음' : have.length ? `짝 ${have.join('·')} · ${g.p.awakenDay}번째 밤 뒤` : '짝 권능 필요';
      this.q('awk').innerHTML = `<span>각성</span><span${mine || have.length ? ' class="ether"' : ''}>${text}</span>`;
    }
    if (g.p.lightning && !g.awaken.replaces) {
      const on = g.chain.active();
      this.q('bolt').innerHTML = `<span>번개</span><span>${on ? `${g.chain.boltJumps()}번 · ${g.chain.boltBranches()}갈래` : '아직 없음'}</span>`;
    }

    let title = '';
    let time = '';
    if (g.f.night) {
      title = `${g.day}일차 ${PHASE_NAME[g.phase] || ''} / ${g.p.days}일`;
      if (g.phase === 'day') time = `밤까지 ${Math.ceil(g.dayTimer)}초${g.enemies.length ? ` · 습격 ${g.enemies.length}마리` : ''}`;
      else if (g.phase === 'night' && g.night) time = `남은 적 ${g.enemies.length + g.night.spawnLeft}`;
    } else {
      title = g.proto.title;
    }
    if (g.p.timeLimit) time = `${time ? `${time} · ` : ''}남은 시간 ${fmtClock(g.p.timeLimit - g.t)}`;
    this.q('phase').textContent = title;
    this.q('time').textContent = time;

    const hasAltar = g.count('altar') > 0;
    this.offerBox.style.display = hasAltar ? '' : 'none';
    if (hasAltar) {
      this.q('offerlabel').textContent = `재물 바치기 · 나무 ${g.p.offerWood}당 경험치 ${fmt(g.p.offerXp * g.s.xpMult)}`;
      for (const b of this.offerBtns) {
        const n = b.dataset.offer === 'all' ? 1 : Number(b.dataset.offer);
        if (b.dataset.offer !== 'all') b.textContent = `나무 ${g.p.offerWood * n}`;
        b.disabled = g.res.wood < g.p.offerWood * n;
      }
    }
    // 언제든 강화할 수 있는 판에서는 살 수 있는 강화가 생기면 알린다.
    if (g.p.treeNotice && g.p.treeBuyAnytime) {
      const n = g.buyableCount();
      const btn = this.el.querySelector('[data-a="tree"]');
      btn.textContent = n ? `강화 가능 ${n} (T)` : '강화 트리 (T)';
      btn.classList.toggle('glow', n > 0);
    }
    this.soundLocked = !sfx.isReady();
    this.muteBtn.textContent = sfx.isMuted() ? '소리 켜기' : this.soundLocked ? '클릭하면 소리 켜짐' : '소리 끄기';
    const nightBtn = this.el.querySelector('[data-a="night"]');
    if (nightBtn) nightBtn.disabled = g.phase !== 'day';
    this.refreshBuildBar();
    this.refreshDefense();
    const pw = this.el.querySelector('.powers');
    if (pw && pw.dataset.n !== String(g.powers.own.length)) {
      pw.dataset.n = String(g.powers.own.length);
      pw.innerHTML = g.powers.own.map((id) => POWERS.find((x) => x.id === id)).map((x) => `<span title="${x.desc}">${x.name}</span>`).join('');
    }
  }

  // 이어지는 연쇄 수를 화면 위쪽에 크게 보여 준다.
  combo(chain) {
    if (chain.count < 3) return;
    const size = Math.min(64, 22 + chain.count * 1.6);
    this.comboEl.textContent = chain.label ? `${chain.label} ×${chain.count}` : chain.kind === 'frenzy' ? `신의 은총 ×${chain.count}` : chain.kind === 'enemy' ? `연쇄 처치 ×${chain.count}` : `연쇄 ×${chain.count}`;
    this.comboEl.style.fontSize = `${size}px`;
    this.comboEl.style.color = chain.count >= 10 ? 'var(--warn)' : 'var(--good)';
    this.comboLife = 1.2;
  }

  // 화면 가운데에 크게 알린다.
  banner(title, sub) {
    const el = this.el.querySelector('.banner');
    el.innerHTML = `<b>${title}</b><div>${sub}</div>`;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  updateCombo(dt) {
    this.comboLife = Math.max(0, this.comboLife - dt);
    this.comboEl.style.opacity = String(Math.min(1, this.comboLife * 2));
  }

  updateInfo(b) {
    // 손맛 판에서는 마을을 쓸 때 효과를 가리지 않게, 한 건물 위에 머물 때만 보인다.
    if (b !== this.infoFor) { this.infoFor = b; this.infoAt = performance.now(); }
    if (!b || (this.g.juice.on && performance.now() - this.infoAt < 700)) { this.info.style.display = 'none'; return; }
    const p = this.g.world.project(b.pos.clone().setY(b.def.size[1] + 1));
    let state;
    if (!b.built) state = `공사 중 ${Math.floor((b.progress / b.required) * 100)}%`;
    else state = `체력 ${Math.ceil(b.hp)} / ${Math.ceil(b.maxHp)}`;
    const extra = b.citizens.length ? `<br><span class="muted">시민 ${b.citizens.length}명</span>` : '';
    const now = this.nowText(b.type);
    this.info.innerHTML = `<b>${b.def.name}</b><br>${state}<br><span class="muted">${this.descOf(b.def)}</span>${now ? `<br><span class="now">${now}</span>` : ''}${extra}`;
    this.info.style.display = 'block';
    this.info.style.left = `${p.x + 18}px`;
    this.info.style.top = `${p.y - 30}px`;
  }

  toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    this.toasts.appendChild(t);
    while (this.toasts.children.length > 4) this.toasts.firstChild.remove();
    setTimeout(() => t.remove(), 2600);
  }

  float(pos, text, color) {
    if (this.floats.length > 60) return;
    const el = document.createElement('div');
    el.className = 'float';
    el.textContent = text;
    el.style.color = color;
    this.el.appendChild(el);
    this.floats.push({ el, pos: pos.clone().setY(1.6), age: 0 });
  }

  // 손맛 판의 +N. 같은 곳의 수입은 0.4초 동안 한 글자로 합쳐지고, 클수록 크게 튄다.
  gainPop(key, pos, y, amt, type, hand) {
    this.bump(type);
    let f = this.floats.find((x) => x.key === key && x.type === type && x.age < 0.4);
    if (f) {
      f.amt += amt;
      f.age = 0;
    } else {
      if (this.floats.filter((x) => x.key).length >= 36) return;
      const el = document.createElement('div');
      el.className = `float gain ${type}`;
      this.el.appendChild(el);
      f = { el, key, type, amt, age: 0, pos: pos.clone().setY(y), dx: (Math.random() - 0.5) * (hand ? 46 : 18) };
      this.floats.push(f);
    }
    f.el.textContent = `+${f.amt >= 10 ? Math.round(f.amt) : fmt(f.amt)}`;
    f.el.style.fontSize = `${Math.min(34, (hand ? 15 : 14) + Math.log2(1 + f.amt) * 1.7)}px`;
  }

  // 자원 숫자가 톡 튄다.
  bump(type) {
    const el = this.q(type);
    this.bumpAt = this.bumpAt || {};
    if (!el || this.g.t - (this.bumpAt[type] ?? -1) < 0.15) return;
    this.bumpAt[type] = this.g.t;
    el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 180, easing: 'ease-out' });
  }

  popFloat(f) {
    const p = this.g.world.project(f.pos);
    const a = f.age;
    // 튀어나올 때 커졌다가 제 크기로 돌아온다.
    const s = a < 0.09 ? 0.6 + (a / 0.09) * 0.85 : a < 0.22 ? 1.45 - ((a - 0.09) / 0.13) * 0.45 : 1;
    const rise = 34 * (1 - Math.pow(1 - Math.min(1, a), 3));
    f.el.style.left = `${p.x + f.dx * Math.min(1, a / 0.4)}px`;
    f.el.style.top = `${p.y - rise}px`;
    f.el.style.transform = `translate(-50%, -50%) scale(${s.toFixed(3)})`;
    f.el.style.opacity = String(a < 0.55 ? 1 : Math.max(0, 1 - (a - 0.55) / 0.45));
    return a > 1;
  }

  updateFloats(dt) {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.age += dt;
      if (f.key) {
        if (this.popFloat(f)) { f.el.remove(); this.floats.splice(i, 1); }
        continue;
      }
      const p = this.g.world.project(f.pos);
      f.el.style.left = `${p.x}px`;
      f.el.style.top = `${p.y - f.age * 40}px`;
      f.el.style.opacity = String(Math.max(0, 1 - f.age / 0.9));
      if (f.age > 0.9) { f.el.remove(); this.floats.splice(i, 1); }
    }
  }

  // ---------- 모달 ----------
  openModal(html, { closable = true, onClose } = {}) {
    this.closeModal();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal">${html}</div>`;
    this.g.root.appendChild(back);
    this.modal = { back, closable, onClose };
    this.g.paused = true;
    this.gui?.hide(); // 조정 패널이 모달을 가리지 않게 한다
    if (closable) back.addEventListener('pointerdown', (e) => { if (e.target === back) this.closeClosableModal(); });
    return back.querySelector('.modal');
  }

  closeModal() {
    if (!this.modal) return;
    this.modal.back.remove();
    const cb = this.modal.onClose;
    this.modal = null;
    this.g.paused = false;
    this.gui?.show();
    cb?.();
  }

  closeClosableModal() {
    if (this.modal?.closable) this.closeModal();
  }

  openReward(choices, next) {
    const m = this.openModal(`
      <h2>${this.g.p.powers ? '신의 하수인이 권능을 내립니다' : '밤을 넘겼습니다'}</h2>
      <div class="muted">${this.g.p.powers ? `${this.g.day}일차를 끝냈습니다. 하나를 고르면 이번 판 내내 남습니다. 다른 방법으로는 얻을 수 없습니다.` : '보상 하나를 고르세요.'}</div>
      <div class="choices">${choices.map((c, i) => `<button class="choice${c.pair ? ' paired' : ''}" data-i="${i}" data-pid="${c.id}"><div class="n">${c.tag ? `<span class="ptag">${c.tag}</span> ` : ''}${c.name}</div><div class="d">${this.g.p.lightning && c.descBolt ? c.descBolt : c.desc}</div>${c.pair ? `<div class="pair">${c.pair}</div>` : ''}</button>`).join('')}</div>
    `, { closable: false });
    m.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => {
      this.g.pickReward(choices[Number(b.dataset.i)]);
      this.closeModal();
      next();
    }));
  }

  // 각성: 짝이 둘이면 하나를 고른다.
  openAwaken(list, done) {
    const m = this.openModal(`
      <h2>손이 깨어납니다</h2>
      <div class="muted">${this.g.p.bigAwaken ? `쓸기와 지금 손을 <b>내려놓고</b> 새 손으로 갈아 끼웁니다. ${list.length > 1 ? '어울리는 권능이 둘입니다. 하나를 고르세요. ' : ''}남은 밤 내내 이어집니다.` : list.length > 1 ? '어울리는 권능이 둘입니다. 하나를 고르세요. 남은 밤 내내 이어집니다.' : '손과 권능이 하나가 되었습니다. 남은 밤 내내 이어집니다.'}</div>
      <div class="choices">${list.map((a, i) => `<button class="choice paired" data-i="${i}" data-pid="${a.id}"><div class="n">${a.name}</div><div class="pair">${HANDS[a.hand].name} + ${POWERS.find((x) => x.id === a.power).name}</div><div class="d">${a.desc}</div></button>`).join('')}${this.g.p.bigAwaken ? '<button class="choice" data-i="-1" data-pid="none"><div class="n">각성하지 않기</div><div class="d">쓸기와 지금 손을 그대로 씁니다</div></button>' : ''}</div>
    `, { closable: false });
    m.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => {
      this.closeModal();
      done(list[Number(b.dataset.i)]);
    }));
  }

  // 큰 각성의 순간: 시간이 멈추고 온 화면이 바뀐다.
  awakenCut(a, done) {
    const g = this.g;
    g.paused = true;
    const el = document.createElement('div');
    el.className = `awaken-cut ${a.id}`;
    el.innerHTML = `<div class="nm">${a.name}</div><div class="ds">${a.desc}</div><div class="go">움직이면 시작합니다</div>`;
    g.root.appendChild(el);
    g.world.addShake(0.9);
    let over = false;
    const end = () => {
      if (over || g.disposed) return;
      over = true;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerdown', move);
      el.remove();
      g.paused = false;
      done();
    };
    // 글을 읽을 틈을 준 뒤에만 움직임으로 넘어간다.
    const ready = performance.now() + 2200;
    const move = () => { if (performance.now() > ready) end(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerdown', move);
  }

  openTree(isDawn, onDone) {
    const g = this.g;
    g.metrics.treeOpens++;
    const render = () => {
      const nodes = g.treeNodes();
      const branches = BRANCHES.map((name, bi) => ({ name, nodes: nodes.filter((n) => n.branch === bi).sort((a, b) => a.tier - b.tier) }))
        .filter((b) => b.nodes.length);
      const window = g.p.treeBuyAnytime || g.phase === 'tree';
      const note = window ? `에테론 <b style="color:var(--ether)">${g.res.ether}</b> · 노드를 눌러 강화` : '지금은 볼 수만 있습니다. 밤이 지나면 강화할 수 있습니다.';
      m.innerHTML = `
        <h2>강화 트리${isDawn ? ' · 새벽 정비' : ''}</h2>
        <div class="muted">${note}</div>
        <div class="tree" style="grid-template-columns: repeat(${branches.length}, 1fr)">
          ${branches.map((b) => `<div class="branch"><h3>${b.name}</h3>${b.nodes.map((n, i) => {
            const st = g.nodeState(n);
            const cls = [st.maxed ? 'max' : '', !st.reqOk || st.gated ? 'locked' : '', st.canBuy ? 'buyable' : ''].join(' ');
            const pips = Array.from({ length: n.max }, (_, k) => `<span class="pip ${k < st.lvl ? 'on' : ''}"></span>`).join('');
            const costLine = st.maxed ? '최대' : !st.reqOk ? `먼저: ${st.reqName}` : st.gated ? `${st.gate}일차 밤 이후` : `에테론 ${st.cost}`;
            return `<div class="node-wrap">${i > 0 ? `<div class="connector ${st.reqOk ? 'on' : ''}"></div>` : ''}
              <button class="node ${cls}" data-id="${n.id}"><div class="n"><span>${g.nodeName(n)}</span><span>${st.lvl}/${n.max}</span></div>
              <div class="d">${g.nodeDesc(n)}</div><div class="pips">${pips}</div><div class="cost">${costLine}</div></button></div>`;
          }).join('')}</div>`).join('')}
        </div>
        <div class="actions"><button class="btn primary" data-a="close">${isDawn ? `${g.day + 1}일차 시작` : '닫기'}</button></div>
      `;
      m.querySelectorAll('.node').forEach((b) => b.addEventListener('click', () => {
        const n = nodes.find((x) => x.id === b.dataset.id);
        if (g.buyNode(n)) render();
      }));
      m.querySelector('[data-a="close"]').addEventListener('click', () => this.closeModal());
    };
    const m = this.openModal('', { closable: !isDawn, onClose: isDawn ? onDone : undefined });
    if (isDawn) {
      // 새벽 정비는 버튼으로만 닫는다.
      this.modal.onClose = onDone;
    }
    render();
  }

  openSummary(result) {
    const g = this.g;
    const s = g.metrics.summary(g.t, result);
    s.chainOn = !!g.p.chain;
    s.spend = { ...g.defense.spend };
    s.research = { ...g.defense.levels };
    s.trained = g.troops.trained;
    s.powers = [...g.powers.own];
    s.powerUses = { ...g.powers.uses };
    const fs = g.frenzy.stats;
    s.frenzyShare = fs.possible ? fs.boosted / fs.possible : 0;
    s.frenzyTouches = fs.touches;
    s.frenzySpreads = fs.spreads;
    s.frenzyMax = fs.maxSpread;
    if (g.hands.on) s.hand = { id: g.p.hand, ...g.hands.stats };
    if (g.p.awaken) s.awaken = g.awaken.report();
    if (g.p.dayEvents) s.events = g.events.report();
    if (g.p.thieves) s.thieves = g.thieves.report();
    if (g.p.startHold) s.autoHand = g.autoHand.report();
    s.idleShare = fs.citizenSec ? fs.idle / fs.citizenSec : 0;
    this.summary = s;
    const resultName = { victory: '시험 통과', defeat: '시험 실패(회관 붕괴)', time: '시간 종료', manual: '직접 종료' }[result];
    const rows = [
      ['결과', resultName],
      ['변형', g.variant || '-'],
      ['플레이 시간', fmtClock(s.time)],
      ['직접 수집(나무/돌)', `${fmt(s.directWood)} / ${fmt(s.directStone)}`],
      g.f.citizens ? ['시민 수집(나무/돌)', `${fmt(s.citizenWood)} / ${fmt(s.citizenStone)}`] : null,
      g.f.citizens ? ['역전 시각(시민 > 손길)', s.crossover == null ? '없음' : fmtClock(s.crossover)] : null,
      s.awaken ? ['각성', awakenOf(s.awaken.id)?.name || '없음'] : null,
      g.p.bigAwaken ? ['커서 이동(밤, 분당) 각성 전 → 뒤', `${s.awaken.before.perMin} → ${s.awaken.after.perMin}`] : null,
      g.p.bigAwaken ? ['멈춰 있던 시간(밤) 각성 전 → 뒤', `${Math.round(s.awaken.before.still * 100)}% → ${Math.round(s.awaken.after.still * 100)}%`] : null,
      s.hand ? ['얹은 것의 몫: 밤 피해 · 채집', `${share(s.hand.addDmg, s.hand.sweepDmg)} · ${share(s.hand.addGather, s.hand.sweepGather)}`] : null,
      s.hand && !g.p.awaken ? ['낮마다 모은 자원', s.hand.dayGather.join(' / ') || '-'] : null,
      g.p.hand === 'gaze' ? ['응시: 제때 · 일찍 · 늦게', `${s.hand.gazeFull} · ${s.hand.gazeEarly} · ${s.hand.gazeLate}`] : null,
      g.p.hand === 'trail' ? ['고리 · 고리 하나에 맞은 것(평균/최대)', `${s.hand.loops} · ${s.hand.loops ? (s.hand.loopHits / s.hand.loops).toFixed(1) : 0} / ${s.hand.loopBest}`] : null,
      g.p.hand === 'shepherd' ? ['밤에 아군을 쓴 비율 · 은총 받은 비율', `${share(s.hand.blessTicks, s.hand.nightTicks - s.hand.blessTicks)} · ${share(s.hand.blessedTime, s.hand.allyTime - s.hand.blessedTime)}`] : null,
      g.p.workSeats ? ['일차별 초당 수입 손 : 마을', s.handByDay.map((v, i) => `${fmt(v)} : ${fmt(s.villageByDay[i])}`).join(' / ')] : null,
      g.p.frenzy || g.p.overtake ? ['마을이 앞지른 때', s.overtake ? `${s.overtake.day}일차 ${fmtClock(s.overtake.t)}` : '없음'] : null,
      g.p.frenzy ? ['은총 받은 시민 비율 · 최대 번짐 · 노는 시민', `${Math.round(s.frenzyShare * 100)}% · ×${s.frenzyMax} · ${Math.round(s.idleShare * 100)}%`] : null,
      ['수입률 첫 1분 → 마지막 1분', `${s.firstRate.toFixed(2)} → ${s.lastRate.toFixed(2)}/초 (${s.growthX.toFixed(1)}배)`],
      ['구매 횟수 · 평균/최장 간격', `${s.purchases}회 · ${Math.round(s.purchaseMean)}초 / ${Math.round(s.purchaseMax)}초`],
      ['빈 상호작용 비율', `${Math.round(s.emptyRatio * 100)}% (${s.ticks}회 중)`],
      ['커서 이동(분당)', `${Math.round(s.cursorPerMin)}`],
      ['레벨업(에테론 획득)', `${s.levelUps}`],
      g.f.night ? ['처치 · 영혼 비중', `${s.kills} · ${Math.round(s.playerKillShare * 100)}%`] : null,
      g.p.research ? ['처치 손·번개 : 망루 : 병력', `${s.killsBy.player + s.killsBy.chain} : ${s.killsBy.tower} : ${s.killsBy.troop}`] : null,
      g.p.research ? ['방어 연구 영혼·망루·병력', `${g.defense.levels.soul} · ${g.defense.levels.tower} · ${g.defense.levels.troop}단계`] : null,
      g.p.research ? ['방어에 쓴 자원 영혼·망루·병력', `${fmt(s.spend.soul)} · ${fmt(s.spend.tower)} · ${fmt(s.spend.troop)}`] : null,
      g.p.powers ? ['고른 권능(작동 횟수)', s.powers.map((id) => `${POWERS.find((x) => x.id === id).name} ${Math.round(s.powerUses[id] || 0)}`).join(', ') || '-'] : null,
      s.autoHand ? ['저절로 뻗는 손을 산 때 · 그 전 누르고 있던 비율', `${s.autoHand.bought == null ? '안 삼' : `${s.autoHand.bought}초`} · ${Math.round(s.autoHand.downShare * 100)}%`] : null,
      s.thieves ? ['보물 진 적(잡음 ○ / 놓침 ✕, 살아 있던 초)', s.thieves.log.map((x) => `${x.day}일 ${x.caught ? '○' : '✕'} ${x.alive}초`).join(' · ') || '-'] : null,
      s.events ? ['낮 이벤트(받음 ○ / 지나침 ✕)', s.events.log.map((x) => `${x.day}일 ${EVENT_NAME[x.id]} ${x.took ? '○' : '✕'}`).join(' · ') || '-'] : null,
      g.p.raidFromDay ? ['낮 습격 · 피해 · 잃은 건물', `${s.raidCount}회 · ${s.raidDamage} · ${s.raidLost}`] : null,
      g.p.nodeFollow ? ['일차별 지도에 남은 자원', s.fillByDay.map((v) => `${v}%`).join(' / ')] : null,
      g.f.night ? ['밤당 피해 · 건물 손실', `${Math.round(s.damagePerNight)} · ${s.buildingsLost}`] : null,
      g.f.night ? ['밤마다 건물에 닿은 적 · 피해', `${s.nightReached.join(' / ')} · ${s.nightDamage.join(' / ')}`] : null,
      g.f.night ? ['평균 하루 길이', s.avgDay ? `${Math.round(s.avgDay)}초` : '-'] : null,
      g.p.chain ? ['연쇄 횟수 · 최대', `${s.chains}회 · ×${s.maxChain}`] : null,
      g.p.chain ? ['일차별 최대 연쇄', s.maxChainByDay.map((v) => `×${v}`).join(' / ')] : null,
      g.p.chain ? ['연쇄 수입 · 처치 비중', `${Math.round(s.chainShare * 100)}% · ${Math.round(s.chainKillShare * 100)}%`] : null,
      s.lastNightLost != null && g.p.crisis ? [`${g.p.days}일 밤 피해 · 건물 손실`, `${s.lastNightDamage} · ${s.lastNightLost}`] : null,
      ['재물 바치기', `${s.offers}묶음 · 레벨 ${s.offerLevels}`],
      g.p.lightning ? ['일차별 연쇄 수입', s.chainGainByDay.map((v) => fmt(v)).join(' / ')] : null,
      g.p.lightning ? ['쓰지 않은 에테론(평균) · 강화 창 연 횟수', `${s.avgEther.toFixed(1)} · ${s.treeOpens}회`] : null,
      ['강화', Object.entries(g.levels).map(([k, v]) => `${k} ${v}`).join(', ') || '-'],
      g.f.rewards ? ['보상 선택', g.metrics.rewards.join(', ') || '-'] : null,
    ].filter(Boolean);
    const checks = (g.proto.checks || []).map((c) => {
      const [val, ok] = c.eval(s);
      return `<div class="${ok ? 'ok' : 'ng'}">${ok ? '●' : '○'} ${c.label} — ${val}</div>`;
    }).join('');
    const qs = g.questions.map((q, i) => `
      <div class="q">${q}<div class="scale">${[1, 2, 3, 4, 5].map((v) => `<label><input type="radio" name="q${i}" value="${v}"><span>${v}</span></label>`).join('')}</div></div>`).join('');
    const m = this.openModal(`
      <h2>${g.proto.hypothesis} · ${g.proto.title} 결과</h2>
      <div class="muted">${g.proto.statement}</div>
      <div class="grid2">
        <div>
          <table class="stats">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>
          <div class="checks"><b>판정 참고(자동)</b>${checks}</div>
          <div class="muted" style="margin-top:6px">자동 판정은 참고입니다. 체감과 설문으로 최종 판단하세요.</div>
        </div>
        <div>
          <b>설문 (1 전혀 아니다 ~ 5 매우 그렇다)</b>
          ${qs}
          <div class="q">메모<textarea data-k="memo" placeholder="${g.proto.memoHint || '재미있었던 순간, 지루했던 순간, 헷갈린 점'}"></textarea></div>
        </div>
      </div>
      <div class="actions">
        <span class="muted filestate" data-k="filestate"></span>
        <button class="btn" data-a="json">JSON 내려받기</button>
        <button class="btn" data-a="restart">다시 하기</button>
        <button class="btn primary" data-a="save">저장하고 허브로</button>
      </div>
    `, { closable: false });
    const answers = () => ({
      ratings: g.questions.map((_, i) => Number(m.querySelector(`input[name="q${i}"]:checked`)?.value || 0)),
      memo: m.querySelector('[data-k="memo"]').value,
    });
    const endedAt = new Date().toISOString();
    const record = () => ({
      proto: g.protoId, hypothesis: g.proto.hypothesis, variant: g.variant || '', date: endedAt, ...(g.botUsed ? { bot: true } : {}),
      summary: s, answers: answers(), params: g.p,
      state: {
        levels: g.levels, level: g.level, res: g.res, citizens: g.citizens.length,
        buildings: g.buildings.reduce((m, b) => ({ ...m, [b.type]: (m[b.type] || 0) + 1 }), {}),
        rewards: g.metrics.rewards, nights: g.metrics.nights, days: g.metrics.days,
      },
      log: { events: g.metrics.events.filter((e) => e.type !== 'clickEarly'), perSec: g.metrics.perSec, chains: g.metrics.chains },
    });
    // 끝난 순간과 설문을 고칠 때마다 파일에도 남긴다(봇이 돌린 판은 제외).
    const fileState = m.querySelector('[data-k="filestate"]');
    const post = async (status) => {
      if (g.botUsed) { fileState.textContent = '봇 판은 파일로 남기지 않습니다'; return; }
      const r = record();
      const ok = await postRun(r, status);
      fileState.textContent = ok ? `파일에 기록됨: runs/${runId(r)}.json` : '파일 기록 꺼짐(개발 서버를 다시 시작하세요)';
    };
    let timer = 0;
    const later = () => { clearTimeout(timer); timer = setTimeout(() => post('draft'), 600); };
    m.addEventListener('input', later);
    post('draft');
    const trySave = () => saveRun(record()) || confirm('브라우저에 저장하지 못했습니다. 기록을 남기려면 취소하고 JSON을 내려받으세요. 그래도 나갈까요?');
    m.querySelector('[data-a="json"]').addEventListener('click', () => {
      const data = record();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `afterlife-${g.protoId}-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
    const leave = async (go) => {
      if (!trySave()) return;
      clearTimeout(timer);
      await post('saved');
      go();
    };
    m.querySelector('[data-a="restart"]').addEventListener('click', () => leave(() => location.reload()));
    m.querySelector('[data-a="save"]').addEventListener('click', () => leave(() => { location.href = location.pathname; }));
  }

  // ---------- 조정 패널 ----------
  initGui() {
    const g = this.g;
    const p = g.p;
    const gui = (this.gui = new GUI({ title: '수치 조정', width: 280 }));
    gui.domElement.style.top = '58px';
    const live = () => g.recompute();
    const soul = gui.addFolder('영혼의 손길');
    soul.add(p, 'radius', 0.5, 8, 0.1).name('반경').onChange(live);
    soul.add(p, 'interval', 0.2, 3, 0.05).name('주기(초)').onChange(live);
    soul.add(p, 'power', 1, 10, 1).name('손길의 힘').onChange(live);
    soul.add(p, 'maxTargets', 1, 12, 1).name('동시 대상').onChange(live);
    soul.add(g, 'inputMode', { 쓸기: 'sweep', 누르기: 'hold', 클릭: 'click' }).name('입력 방식');
    const res = gui.addFolder('자원·경험치');
    res.add(p, 'treeAmount', 1, 50, 1).name('나무 1그루 양');
    res.add(p, 'rockAmount', 1, 50, 1).name('바위 1개 양');
    res.add(p, 'respawnTime', 1, 120, 1).name('재생성(초)');
    res.add(p, 'xpBase', 1, 100, 1).name('레벨 기본 경험치');
    res.add(p, 'xpGrowth', 1, 2, 0.01).name('레벨 증가 배율');
    if (g.f.buildings.length) {
      const b = gui.addFolder('건설');
      b.add(p, 'autoBuildRate', 0, 3, 0.05).name('자동 공사/초').onChange(live);
    }
    if (g.f.citizens) {
      const c = gui.addFolder('시민');
      c.add(p, 'citizenSpeed', 0.5, 6, 0.1).name('이동 속도');
      c.add(p, 'citizenInterval', 0.3, 5, 0.1).name('작업 주기(초)');
      c.add(p, 'citizenPower', 0.5, 5, 0.5).name('시민의 힘');
      c.add(p, 'citizenCapacity', 1, 20, 1).name('운반량');
      c.add(p, 'citizensRepair').name('자동 수리');
      c.add(p, 'citizensHideAtNight').name('밤에 숨기');
    }
    if (g.f.night) {
      const n = gui.addFolder('밤');
      n.add(p, 'dayLength', 10, 240, 5).name('낮 길이(초)');
      n.add(p, 'enemyBase', 1, 40, 1).name('1일차 적 수');
      n.add(p, 'enemyPerDay', 0, 20, 1).name('일당 적 증가');
      n.add(p, 'enemyHp', 1, 60, 1).name('적 체력');
      n.add(p, 'enemyHpGrowth', 1, 1.6, 0.01).name('일당 체력 배율');
      n.add(p, 'enemyDmg', 1, 30, 1).name('적 공격력');
      n.add(p, 'attackMult', 0.5, 10, 0.5).name('영혼 피해 배율').onChange(live);
      n.add(p, 'towerDamage', 0, 20, 0.5).name('망루 피해').onChange(live);
    }
    if (p.chain) {
      const ch = gui.addFolder('연쇄');
      ch.add(p, 'chainMult', 0.5, 10, 0.5).name('낮 파동 위력');
      ch.add(p, 'chainEnemyMult', 0.1, 5, 0.1).name('밤 파동 위력');
      ch.add(p, 'chainRadius', 1, 6, 0.1).name('파동 반경');
      ch.add(p, 'chainDecay', 0.2, 0.85, 0.05).name('이어질 때 유지율');
      ch.add(p, 'chainMaxDepth', 1, 20, 1).name('최대 단계');
      ch.add(p, 'coresPerDay', 0, 10, 1).name('하루 공명석');
      ch.add(p, 'coreMult', 1, 6, 0.1).name('공명석 위력 배율');
      if (p.lightning) ch.add(p, 'boltRange', 0.5, 10, 0.1).name('번개 거리');
      if (p.lightning) ch.add(p, 'boltCrisisCap', 0, 1, 0.05).name('마지막 밤 번개 상한');
    }
    gui.add({ save: () => { saveTuned(g.protoId, p); location.reload(); } }, 'save').name('저장 후 재시작');
    gui.add({ reset: () => { clearTuned(g.protoId); location.reload(); } }, 'reset').name('기본값으로 재시작');
    gui.close();
  }
}

const share = (a, rest) => `${a + rest > 0 ? Math.round((a / (a + rest)) * 100) : 0}%`;

function fmtClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
