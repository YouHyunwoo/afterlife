import * as THREE from 'three';
import * as sfx from './sfx.js';

// 낮 이벤트(P12): 하루에 많아야 한 번 지도 위에 나타난다. 화면을 멈추지 않고 손길을 올려 두면 받는다.
// 무시해도 손해가 없고, 이득과 손해를 숫자로 보여 준다.
export const EVENTS = [
  { id: 'harvest', kind: 'gift', name: '풍년의 바람', life: 25, hold: 1.2 },
  { id: 'star', kind: 'gift', name: '별똥별', life: 10, hold: 0.3 },
  { id: 'merchant', kind: 'guest', name: '떠돌이 상인', life: 25, hold: 1.2 },
  { id: 'altar', kind: 'trade', name: '피 묻은 제단', life: 25, hold: 1.5 },
  { id: 'festival', kind: 'trade', name: '게으른 축제', life: 25, hold: 1.5 },
];
const KIND = { gift: { name: '선물', color: 0xffd166 }, guest: { name: '손님', color: 0x6fe3c8 }, trade: { name: '거래', color: 0xff5a6a } };
const NAME = { wood: '나무', stone: '돌' };
const fmt = (n) => Math.round(n).toLocaleString();

export class DayEvents {
  constructor(g) {
    this.g = g;
    this.order = [];
    this.cur = null;
    this.plan = null;
    this.buffs = []; // { id, label, until, gather, citizen }
    this.nightMult = 1;
    this.log = [];
  }

  get on() { return !!this.g.p.dayEvents; }

  // 판마다 다섯 이벤트가 한 번씩 무작위 순서로 나온다.
  dayStart(d) {
    const g = this.g;
    if (!this.on) return;
    if (!this.order.length && d === 1) {
      const pool = EVENTS.map((e) => e.id);
      while (pool.length) this.order.push(pool.splice(Math.floor(g.rng() * pool.length), 1)[0]);
    }
    this.buffs = this.buffs.filter((b) => !b.today);
    this.nightMult = 1;
    this.g.recompute();
    // MVP: 날마다 나온다(선택지 셋이라 같은 이벤트가 다시 나와도 된다).
    const id = g.p.eventThree ? EVENTS[Math.floor(g.rng() * EVENTS.length)].id : this.order[d - 1];
    if (!id) { this.plan = null; return; }
    const span = g.p.dayLength - g.p.eventEarly - g.p.eventLate;
    this.plan = { id, at: g.p.dayLength - (g.p.eventEarly + g.rng() * span) };
  }

  nightStart() {
    if (!this.on) return;
    if (this.cur) this.expire('밤이 되어');
    this.plan = null;
    this.buffs = this.buffs.filter((b) => !b.today);
    this.g.recompute();
  }

  gatherMult() { return this.buffs.reduce((m, b) => m * (b.gather || 1), 1); }

  citizenMult() { return this.buffs.reduce((m, b) => m * (b.citizen ?? 1), 1); }

  enemyMult() { return this.nightMult; }

  // 최근 15초의 초당 수입
  rate() {
    const ps = this.g.metrics.perSec.slice(-15);
    return ps.reduce((a, s) => a + s.direct + s.citizen, 0) / Math.max(1, ps.length);
  }

  update(dt) {
    const g = this.g;
    if (!this.on) return;
    let changed = false;
    for (const b of [...this.buffs]) {
      if (b.until != null && b.until <= g.t) {
        this.buffs.splice(this.buffs.indexOf(b), 1);
        if (b.then) { this.buffs.push(b.then); g.ui.toast(b.then.label); }
        changed = true;
      }
    }
    if (changed) g.recompute();
    if (this.plan && g.phase === 'day' && g.dayTimer <= this.plan.at) { this.show(this.plan.id); this.plan = null; }
    if (!this.cur || this.cur.modal) return;
    const e = this.cur;
    e.age += dt;
    const c = g.cursor.pos;
    const near = g.world.pointerInside && Math.hypot(c.x - e.pos.x, c.z - e.pos.z) <= g.p.eventReach;
    if (near && !e.touchedAt) e.touchedAt = g.t;
    e.held = near ? e.held + dt : Math.max(0, e.held - dt * 0.5);
    if (e.held >= e.def.hold) this.accept();
    else if (e.age >= e.def.life) this.expire('지나가');
  }

  // 받으면 얻고 잃는 것. 이 순간의 살림에 맞춘 숫자를 보여 준다.
  offer(id) {
    const g = this.g;
    const r = Math.max(2, this.rate());
    if (id === 'harvest') return { gain: ['40초 동안 채집 2배'], cost: [] };
    if (id === 'star') {
      const n = Math.max(100, r * 45);
      return { gain: [`나무 ${fmt(n * 0.6)} · 돌 ${fmt(n * 0.4)}`], cost: g.p.eventModal ? [] : ['10초 안에 닿아야 함'], wood: n * 0.6, stone: n * 0.4 };
    }
    if (id === 'merchant') {
      const much = g.res.wood >= g.res.stone ? 'wood' : 'stone';
      const few = much === 'wood' ? 'stone' : 'wood';
      const give = Math.max(20, Math.floor(g.res[much] * 0.4));
      const get = Math.floor(give * 0.8);
      return { gain: [`${NAME[few]} +${fmt(get)}`], cost: [`${NAME[much]} −${fmt(give)}`], much, few, give, get };
    }
    if (id === 'altar') {
      const n = g.night ? 0 : g.p.enemyCountByDay?.[g.day - 1] || 0;
      return { gain: ['오늘 남은 낮 동안 채집 3배'], cost: [`오늘 밤 적 +30% (${n} → ${Math.round(n * 1.3)}마리)`] };
    }
    if (id === 'festival') return { gain: ['그 뒤 오늘 내내 시민 2배'], cost: ['먼저 25초 동안 시민이 일하지 않음'] };
    return { gain: [], cost: [] };
  }

  show(id) {
    const g = this.g;
    const def = EVENTS.find((e) => e.id === id);
    const o = this.offer(id);
    if (g.p.eventThree) { this.askThree(id); return; }
    if (g.p.eventModal) { this.ask(def, o); return; }
    const pos = this.spot();
    const color = KIND[def.kind].color;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 9, 12, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    pillar.position.set(pos.x, 4.5, pos.z);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, 0.08, pos.z);
    ring.scale.setScalar(g.p.eventReach);
    const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, depthWrite: false }));
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(pos.x, 0.07, pos.z);
    g.scene.add(pillar, ring, fill);
    const card = document.createElement('div');
    card.className = `event-card ${def.kind}`;
    card.innerHTML = `<div class="k">${KIND[def.kind].name}</div><div class="n">${def.name}</div>${o.gain.map((t) => `<div class="g">+ ${t}</div>`).join('')}${o.cost.map((t) => `<div class="c">− ${t}</div>`).join('')}<div class="bar"><i></i></div><div class="h">손길을 올려 두면 받습니다 · 지나치면 사라질 뿐입니다</div>`;
    g.ui.el.appendChild(card);
    this.cur = { def, pos, offer: o, pillar, ring, fill, card, age: 0, held: 0, shownAt: g.t };
    g.metrics.log(g.t, 'event', { id, day: g.day });
    g.ui.toast(`${KIND[def.kind].name} · ${def.name}이(가) 나타났습니다`);
    sfx.eventShow?.(def.kind);
  }

  // 게임을 멈추고 가운데 창에서 고른다(P12 고친 판).
  ask(def, o) {
    const g = this.g;
    this.cur = { def, offer: o, modal: true, pos: g.cursor.pos.clone(), age: 0, held: 0, shownAt: g.t, real: performance.now() };
    g.metrics.log(g.t, 'event', { id: def.id, day: g.day });
    const m = g.ui.openModal(`
      <div class="event-modal ${def.kind}">
        <div class="k">${KIND[def.kind].name}</div>
        <h2>${def.name}</h2>
        <div class="rows">${o.gain.map((t) => `<div class="g">+ ${t}</div>`).join('')}${o.cost.map((t) => `<div class="c">− ${t}</div>`).join('') || '<div class="none">잃는 것 없음</div>'}</div>
      </div>
      <div class="choices">
        <button class="choice" data-pid="take"><div class="n">받기</div></button>
        <button class="choice" data-pid="pass"><div class="n">지나치기</div><div class="d">아무것도 잃지 않습니다</div></button>
      </div>
    `, { closable: false });
    m.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => {
      this.cur.decideReal = Math.round((performance.now() - this.cur.real) / 100) / 10;
      g.ui.closeModal();
      if (b.dataset.pid === 'take') this.accept();
      else this.expire('지나쳐');
    }));
  }

  // MVP: 선택지 셋(하나는 선물) + 지나치기. 고른 하나만 받는다.
  askThree(first) {
    const g = this.g;
    const ids = [first];
    const pool = EVENTS.map((e) => e.id).filter((x) => x !== first);
    while (ids.length < 3 && pool.length) ids.push(pool.splice(Math.floor(g.rng() * pool.length), 1)[0]);
    if (!ids.some((x) => EVENTS.find((e) => e.id === x).kind === 'gift')) ids[2] = EVENTS.find((e) => e.kind === 'gift' && !ids.includes(e.id)).id;
    const defs = ids.map((x) => EVENTS.find((e) => e.id === x));
    const offers = ids.map((x) => this.offer(x));
    this.cur = { def: defs[0], offer: offers[0], modal: true, pos: g.cursor.pos.clone(), age: 0, held: 0, shownAt: g.t, real: performance.now(), three: ids };
    g.metrics.log(g.t, 'event', { id: ids.join('/'), day: g.day });
    const card = (def, o, i) => `<button class="choice event-modal ${def.kind}" data-pid="${def.id}" data-i="${i}"><div class="k">${KIND[def.kind].name}</div><div class="n">${def.name}</div><div class="rows">${o.gain.map((t) => `<div class="g">+ ${t}</div>`).join('')}${o.cost.map((t) => `<div class="c">− ${t}</div>`).join('') || '<div class="none">잃는 것 없음</div>'}</div></button>`;
    const m = g.ui.openModal(`
      <h2>낮에 찾아온 일</h2>
      <div class="muted">셋 가운데 하나를 받거나 모두 지나칩니다. 지나쳐도 잃는 것은 없습니다.</div>
      <div class="choices">${defs.map((d, i) => card(d, offers[i], i)).join('')}
        <button class="choice" data-pid="pass"><div class="n">모두 지나치기</div><div class="d">아무것도 잃지 않습니다</div></button>
      </div>
    `, { closable: false });
    m.querySelectorAll('.choice').forEach((b) => b.addEventListener('click', () => {
      this.cur.decideReal = Math.round((performance.now() - this.cur.real) / 100) / 10;
      g.ui.closeModal();
      if (b.dataset.pid === 'pass') { this.expire('지나쳐'); return; }
      const i = Number(b.dataset.i);
      this.cur.def = defs[i];
      this.cur.offer = offers[i];
      this.accept();
    }));
  }

  // 마을에서 조금 떨어진 빈자리
  spot() {
    const g = this.g;
    for (let i = 0; i < 80; i++) {
      const a = g.rng() * Math.PI * 2;
      const d = g.p.eventNear + g.rng() * (g.p.eventFar - g.p.eventNear);
      const pos = new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d);
      if (g.isFree(pos, 1.5)) return pos;
    }
    return new THREE.Vector3(g.p.eventNear, 0, 0);
  }

  accept() {
    const g = this.g;
    const e = this.cur;
    const o = e.offer;
    const id = e.def.id;
    if (id === 'harvest') this.buffs.push({ id, label: '풍년의 바람 · 채집 2배', until: g.t + 40, gather: 2 });
    if (id === 'star') {
      g.addRes('wood', o.wood, 'event');
      g.addRes('stone', o.stone, 'event');
      g.ui.float(e.pos, `+${fmt(o.wood)} / +${fmt(o.stone)}`, 'var(--good)');
    }
    if (id === 'merchant') {
      // 받는 순간의 살림으로 다시 셈한다(카드가 뜬 뒤 쓴 만큼 줄어든다).
      const give = Math.min(o.give, Math.floor(g.res[o.much]));
      const get = Math.floor(give * 0.8);
      g.res[o.much] -= give;
      g.addRes(o.few, get, 'event');
      o.paid = give;
      o.got = get;
    }
    if (id === 'altar') {
      this.buffs.push({ id, label: '피 묻은 제단 · 오늘 채집 3배', today: true, gather: 3 });
      this.nightMult = 1.3;
    }
    if (id === 'festival') {
      this.buffs.push({ id, label: '게으른 축제 · 시민이 쉼', until: g.t + 25, citizen: 0, then: { id, label: '게으른 축제 · 오늘 시민 2배', today: true, citizen: 2 } });
    }
    g.recompute();
    g.juice.ring(e.pos, 4, KIND[e.def.kind].color, 0.5);
    g.juice.burstAt(e.pos, 3, 24, KIND[e.def.kind].color);
    g.ui.toast(`${e.def.name}을(를) 받았습니다`);
    sfx.level();
    this.close(true);
  }

  expire(why) {
    this.g.ui.toast(`${this.cur.def.name}이(가) ${why} 사라졌습니다`);
    this.close(false);
  }

  close(took) {
    const g = this.g;
    const e = this.cur;
    if (!e.modal) {
      g.scene.remove(e.pillar, e.ring, e.fill);
      for (const m of [e.pillar, e.ring, e.fill]) { m.geometry.dispose(); m.material.dispose(); }
      e.card.remove();
    }
    this.log.push({
      id: e.def.id, day: g.day, shown: Math.round(e.shownAt), took, touched: e.touchedAt ? Math.round((e.touchedAt - e.shownAt) * 10) / 10 : null,
      decide: e.modal ? e.decideReal : took ? Math.round(e.age * 10) / 10 : null, modal: e.modal || undefined, paid: e.offer.paid, got: e.offer.got,
    });
    g.metrics.log(g.t, took ? 'eventTake' : 'eventPass', { id: e.def.id });
    this.cur = null;
  }

  visuals() {
    const g = this.g;
    const e = this.cur;
    if (e && !e.modal) {
      const k = Math.min(1, e.held / e.def.hold);
      e.fill.scale.setScalar(Math.max(0.01, g.p.eventReach * k));
      e.pillar.material.opacity = 0.25 + 0.15 * Math.sin(g.t * 4) + 0.3 * k;
      const left = e.def.life - e.age;
      e.ring.material.opacity = left < 4 ? 0.4 + 0.4 * Math.sin(g.t * 14) : 0.8;
      const p = g.world.project(e.pos.clone().setY(3.5));
      e.card.style.display = p.visible ? '' : 'none';
      e.card.style.left = `${p.x}px`;
      e.card.style.top = `${p.y}px`;
      e.card.querySelector('.bar i').style.width = `${k * 100}%`;
      e.card.classList.toggle('fading', left < 4);
    }
    this.showBuffs();
  }

  showBuffs() {
    const g = this.g;
    if (!this.buffEl) {
      this.buffEl = document.createElement('div');
      this.buffEl.className = 'event-buffs';
      g.ui.el.appendChild(this.buffEl);
    }
    const text = this.buffs.map((b) => `<div>${b.label}${b.until != null ? ` · ${Math.ceil(b.until - g.t)}초` : ''}</div>`).join('') + (this.nightMult > 1 ? '<div class="c">오늘 밤 적 +30%</div>' : '');
    if (text !== this.buffText) { this.buffText = text; this.buffEl.innerHTML = text; }
  }

  report() { return { order: this.order, log: this.log }; }
}
