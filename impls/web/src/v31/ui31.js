import { UI30 } from '../v30/ui30.js';
import { WEATHER, REGIONS } from '../v30/content30.js';
import { FOOD, ING_ORDER, SKILL, RECIPES, recipeOf, WIDE, NARROW, CLUES, CLUE_IDS, WEAK, ZONES, zoneOf, REGIONS31, MON31 } from './content31.js';
import { GOALS } from '../v29/content29.js';
import { saveRun } from '../storage.js';
import { surveyHtml, readSurvey } from '../survey.js';
import { postRun, runId } from '../recorder.js';
import * as sfx from '../v27/sfx27.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const kc = (k) => `<kbd>${k}</kbd>`;
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
const arrowOf = (a) => ARROWS[Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];

// P31 화면: 배 칸(아래 가운데) · 꾸러미 · 바람과 냄새 · 단서와 지역 · 먹기/요리/캠프/죽음 창 · 보스 막대
export class UI31 extends UI30 {
  constructor(g) {
    super(g);
    const root = this.root;
    root.classList.add('u31');
    // 쓰지 않는 칸: 화로 막대 · 기울기 · 빌드
    this.$('hearth').closest('.stat').style.display = 'none';
    const tiltCard = this.$('tilt').parentElement;
    tiltCard.innerHTML = '<div class="h">단서 · 지역 <span class="muted" data-k="clue-n"></span></div><div data-k="clues31"></div>';
    this.$('builds').parentElement.innerHTML = '<div class="h">요리책 <span class="muted" data-k="book-n"></span></div><div data-k="book31" class="book31"></div>';
    this.$('slotn').parentElement.firstChild.textContent = '동료 ';
    this.$('wood').insertAdjacentHTML('beforebegin', '<span class="pill ess31" data-k="ess"></span>');
    this.$('herb').insertAdjacentHTML('afterend', '<span class="pill sick31" data-k="sick"></span>');
    this.$('food').style.display = 'none';
    this.$('herb').style.display = 'none';
    this.$('gold').style.display = 'none';
    root.querySelector('.me').insertAdjacentHTML('beforeend', '<div class="wind31" data-k="wind"><span class="wa" data-k="windA">➜</span><span data-k="windT"></span></div>');
    root.querySelector('.keys').innerHTML = `${kc('WASD')} 이동 ${kc('클릭')} 베기 ${kc('Shift')} 구르기 ${kc('E')} 줍기·말 ${kc('Q')} 먹기 ${kc('F')} 모닥불 ${kc('C')} 요리 ${kc('Z')} 잠 ${kc('T')} 길들이기 ${kc('1')}~${kc('6')} 기술 ${kc('R')} 타기 ${kc('Tab')} 수첩 ${kc('M')} <span data-k="mute"></span>`;
    root.insertAdjacentHTML('beforeend', `
      <div class="belly31"><div class="bag31" data-k="bag"></div><div class="stats31" data-k="stats"></div><div class="slots31" data-k="belly"></div></div>
      <div class="boss31" data-k="boss"><div class="bn">💀 잿빛 포식자</div><div class="bb"><i data-k="bossHp"></i></div><div class="bw" data-k="bossWeak"></div></div>
      <div class="clue31" data-k="clue"></div>
      <div class="sleep31" data-k="sleep"><div class="z">💤</div><div class="t">잠자는 중 · 시간이 ×10으로 흐른다</div><div class="s">${kc('Z')} 또는 ${kc('E')} 깨기 · 무언가 다가오면 깬다</div></div>
      <div class="cook31" data-k="cook"><div class="ct" data-k="cookT"></div><div class="cb"><i data-k="cookBar"></i></div></div>`);
    this.$('stats').innerHTML = '';
    this.lastBelly = '';
    // 창이 열렸을 때의 키: Esc·Q·C·Tab으로 닫는다(게임 키보다 먼저 받는다)
    this.onKey31 = (e) => {
      if (e.type !== 'keydown') return;
      const k = e.key.toLowerCase();
      if (k === 'tab') e.preventDefault();
      if (!this.m || !this.panel) return;
      if (k === 'escape' || k === this.panel || (k === 'tab' && this.panel === 'tab')) {
        e.stopImmediatePropagation();
        this.closePanel();
      }
    };
    window.addEventListener('keydown', this.onKey31, true);
  }

  tiltFlash() {}

  closePanel() { this.closeModal(); this.panel = null; this.g.paused = false; }

  openPanel(key, html, cls) {
    const m = this.modal(html, `p31 ${cls || ''}`);
    this.panel = key;
    this.g.paused = true;
    m.querySelector('[data-a="close"]')?.addEventListener('click', () => this.closePanel());
    return m;
  }

  // ───────── 고정 화면 ─────────
  render() {
    const g = this.g;
    const s = g.s;
    if (!s) return;
    const slots = [];
    for (let i = 0; i < g.p.slots; i++) {
      const c = s.comps[i];
      if (!c) { slots.push('<div class="slot empty" title="생존자와 친해지거나 T로 길들이기">빈 칸</div>'); continue; }
      const role = c.kind === 'person' ? (c.role === 'hunter' ? '활 · 멀리서 쏜다' : '약초꾼 · 다친 이를 돌본다') : `${SKILL[FOOD[c.type].skill].icon} ${SKILL[FOOD[c.type].skill].name} Lv${s.tameLv[c.type] || 1}${c.type === 'boar' ? ' · R 타기 · 짐 +6' : ''}`;
      const belly = c.belly ? `<span class="cbel" style="color:${c.belly.css}">${esc(c.belly.icon)}</span>` : '<span class="muted cbel">배고픔</span>';
      slots.push(`<div class="slot" style="--c:${c.css}"><div class="sn"><span class="dia">${esc(c.icon)}</span>${esc(c.name)} ${belly}</div><div class="muted cr">${esc(role)}</div><div class="mini"><i data-c="${esc(c.id)}"></i></div></div>`);
    }
    if (s.strays.length) slots.push(`<div class="muted stray31">🏕 흩어짐: ${s.strays.map((x) => esc(x.comp.name)).join(' · ')} — 요리 냄새로 부르자</div>`);
    if (s.kept.length) slots.push(`<div class="muted stray31">⛺ 캠프에서 기다림: ${s.kept.map((c) => esc(c.name)).join(' · ')}</div>`);
    this.$('comps').innerHTML = slots.join('');
    this.$('slotn').textContent = `${s.comps.length}/${g.p.slots}`;
    // 단서 · 지역
    const zone = (id, gate) => {
      const Z = ZONES[id];
      const open = !gate || g.gates?.[gate]?.open;
      const have = gate ? s.clues.filter((x) => CLUES[x].set === gate).length : 0;
      return `<div class="zn ${open ? 'open' : ''}"><span>${Z.icon} ${esc(Z.name)}</span><span class="muted">${open ? '열림' : `🔒 갈래 ${gate} ${have}/${g.p.gateNeed}`}</span></div>`;
    };
    const dots = CLUE_IDS.map((id) => { const C = CLUES[id]; const got = s.clues.includes(id); return `<span class="cd ${got ? 'got' : ''}" title="${got ? esc(C.title) : `${C.set} · ${esc(C.kind)}`}">${got ? C.icon : C.set}</span>`; }).join('');
    const weak = WEAK.filter((w) => s.clues.length >= w.need).map((w) => `<div class="wk">✔ ${esc(w.name)}</div>`).join('');
    this.$('clues31').innerHTML = `${zone('z1')}${zone('z2', 'A')}${zone('z3', 'B')}<div class="dots31">${dots}</div>${weak ? `<div class="wks">보스 약점${weak}</div>` : ''}`;
    this.$('clue-n').textContent = `${s.clues.length}/${CLUE_IDS.length}`;
    this.$('book31').innerHTML = RECIPES.map((r) => {
      const k = s.recipes.includes(r.id);
      return `<div class="rc ${k ? 'k' : ''}">${k ? `${FOOD[r.a].icon}${FOOD[r.b].icon} <b>${esc(r.name)}</b>${r.kitchen ? ' <span class="muted">부엌</span>' : ''}` : '<span class="muted">??? · 섞어 보거나 누군가에게 배운다</span>'}</div>`;
    }).join('');
    this.$('book-n').textContent = `${s.recipes.length}/${RECIPES.length}`;
    this.renderEncs();
    this.renderBelly();
    this.$('mute').textContent = sfx.isMuted() ? '소리 꺼짐' : '소리';
  }

  renderEncs() {
    if (!this.g.npcs) return;
    super.renderEncs();
    // 목표 줄 대신 이 판의 한 줄
    this.root.querySelectorAll('.enc.person .pg').forEach((el) => { el.style.display = 'none'; });
  }

  renderBelly() {
    const g = this.g;
    const s = g.s;
    const bag = [];
    for (const d of s.dishes) bag.push(`<span class="chip dish" style="--c:${d.css}">${esc(d.icon)} ${esc(d.name)}</span>`);
    for (const k of ING_ORDER) if (s.ing[k]) bag.push(`<span class="chip ${FOOD[k].meat ? 'raw' : ''}" style="--c:${FOOD[k].css}">${FOOD[k].icon} ${s.ing[k]}</span>`);
    this.$('bag').innerHTML = `<span class="muted bagn">짐 ${g.bagCount()}/${g.bagCap()}</span>${bag.join('') || '<span class="muted">빈 꾸러미 · 쓰러뜨린 마물 곁에서 E</span>'}`;
    const html = [];
    for (let i = 0; i < g.p.bellyMax; i++) {
      const b = s.belly[i];
      if (i >= s.bellyN) { html.push('<div class="bs lock">🔒</div>'); continue; }
      if (!b) { html.push(`<div class="bs empty"><span class="num">${i + 1}</span>빈 칸</div>`); continue; }
      const sk = b.skill ? SKILL[b.skill] : null;
      const pw = Object.entries(b.power).map(([k, v]) => g.powerText(k, v)).join(' ');
      html.push(`<div class="bs ${b.raw ? 'raw' : ''} ${b.srcs.length > 1 ? 'mix' : ''}" style="--c:${b.css}" data-b="${i}">
        <span class="num">${i + 1}</span>
        <div class="bi">${esc(b.icon)}</div>
        <div class="bn">${esc(b.name)}</div>
        <div class="bp">${esc(pw)}</div>
        ${sk ? `<div class="bk"><span>${sk.icon}</span> ${esc(sk.name)}<i class="cdv"></i></div>` : '<div class="bk muted">기술 없음</div>'}
        <div class="dig"><i></i></div></div>`);
    }
    this.$('belly').innerHTML = html.join('');
    this.lastBelly = s.belly.map((b) => b.id).join();
  }

  frame() {
    const g = this.g;
    if (g.subStep) return;
    const s = g.s;
    const p = g.p;
    const len = s.phase === 'day' ? p.dayLen : s.phase === 'dusk' ? p.duskLen : p.nightLen;
    const nm = s.phase === 'day' ? '☀ 낮' : s.phase === 'dusk' ? '🌇 해질녘' : '🌙 밤';
    this.$('dnum').textContent = `${s.day}일`;
    this.$('ph').textContent = nm;
    this.$('clock').textContent = fmt(Math.max(0, len - s.t));
    const tot = p.dayLen + p.duskLen + p.nightLen;
    const at = s.phase === 'day' ? s.t : s.phase === 'dusk' ? p.dayLen + s.t : p.dayLen + p.duskLen + s.t;
    this.$('cursor').style.left = `${(at / tot) * 100}%`;
    const W = WEATHER[g.wx?.id || g.weatherId] || WEATHER.clear;
    const R = REGIONS31[g.regionNow || 'clearing'];
    const Z = ZONES[zoneOf(g.regionNow || 'clearing')];
    const sub = `<span class="wx30">${W.icon} ${W.name}</span> <span class="muted">· ${Z.icon} ${esc(Z.name)} · ${R.icon} ${esc(R.name)}</span>`;
    if (this.$('daysub').innerHTML !== sub) this.$('daysub').innerHTML = sub;
    this.$('hp').style.width = `${(s.player.hp / p.playerHp) * 100}%`;
    this.$('wood').textContent = `🪵 ${s.wood}`;
    this.$('ess').textContent = `🔸 ${s.ess}`;
    const sick = s.sick ? `🤢 탈 ${Math.ceil(s.sick.t)}초` : '';
    if (this.$('sick').textContent !== sick) { this.$('sick').textContent = sick; this.$('sick').style.display = sick ? '' : 'none'; }
    // 바람: 화면에서 +x 오른쪽 · +z 아래
    this.$('windA').style.transform = `rotate(${g.windA}rad)`;
    const wtxt = `바람 ${g.wx.wind > 0.6 ? '세다' : g.wx.wind > 0.25 ? '분다' : '잔잔'} · 냄새 ${g.smells.length ? Math.round(Math.max(...g.smells.map((o) => o.amt))) : 0}`;
    if (this.$('windT').textContent !== wtxt) this.$('windT').textContent = wtxt;
    for (const c of s.comps) {
      const el = this.root.querySelector(`[data-c="${CSS.escape(c.id)}"]`);
      if (el) el.style.width = `${Math.max(0, c.hp / c.maxHp) * 100}%`;
    }
    // 배 칸: 소화 · 재사용
    if (s.belly.map((b) => b.id).join() !== this.lastBelly) this.renderBelly();
    const st = g.stats || g.calcStats();
    const stxt = [st.spd ? `이동 ${st.spd > 0 ? '+' : ''}${Math.round(st.spd * 100)}%` : '', st.atk ? `공격 +${Math.round(st.atk * 100)}%` : '', st.def ? `받는 피해 -${Math.round(st.def * 100)}%` : '', st.regen ? `회복 ${st.regen.toFixed(1)}/초` : '', st.poison ? `독 ${st.poison.toFixed(0)}/초` : ''].filter(Boolean).join(' · ');
    const stHtml = stxt ? `지금 힘: ${stxt}` : '<span class="muted">배가 비었다 — Q로 먹자</span>';
    if (this.$('stats').innerHTML !== stHtml) this.$('stats').innerHTML = stHtml;
    s.belly.forEach((b, i) => {
      const el = this.root.querySelector(`.bs[data-b="${i}"]`);
      if (!el) return;
      el.querySelector('.dig i').style.width = `${Math.max(0, b.amount) * 100}%`;
      el.style.opacity = String(0.55 + 0.45 * g.slotK(b));
      const cd = el.querySelector('.cdv');
      if (cd) { const S = SKILL[b.skill]; cd.style.width = `${b.cd > 0 ? (b.cd / S.cd) * 100 : 0}%`; el.classList.toggle('ready', !(b.cd > 0)); }
    });
    // 굽기 막대
    const ck = g.cooking;
    const cel = this.$('cook');
    cel.classList.toggle('on', !!ck);
    if (ck) {
      this.$('cookBar').style.width = `${(ck.t / ck.T) * 100}%`;
      const t = `🔥 굽는 중 · ${FOOD[ck.a].icon}${ck.b ? FOOD[ck.b].icon : ''} — 불 곁에 있어야 한다`;
      if (this.$('cookT').textContent !== t) this.$('cookT').textContent = t;
    }
    // 보스
    if (this.bossOn && g.bossM) {
      this.$('bossHp').style.width = `${Math.max(0, g.bossM.hp / g.bossM.def.hp) * 100}%`;
      const wk = WEAK.filter((w) => s.clues.length >= w.need).map((w) => w.name).join(' · ') || '약점을 모른다 — 단서를 모으자';
      if (this.$('bossWeak').textContent !== wk) this.$('bossWeak').textContent = wk;
    }
    // 상호작용 안내
    const n = g.nearest();
    const pr = this.$('prompt');
    let txt = '';
    if (n) {
      const o = n.o;
      txt = {
        camp: () => (o.active ? `${kc('E')} ${o.icon} ${esc(o.name)} · 캠프 <span class="muted">맡기기 · 좁은 강화 · 동료 · ${kc('C')} 부엌 · ${kc('Z')} 잠</span>` : `${kc('E')} ${o.icon} ${esc(o.name)}에 불을 붙인다 <span class="muted">새 캠프 · 죽으면 여기서 깬다</span>`),
        trophy: () => (o.src === 'boss' ? `${kc('E')} 재앙의 심장 앞에 선다` : `${kc('E')} ${FOOD[o.src].icon} ${esc(FOOD[o.src].name)} 챙기기 <span class="muted">처음 먹으면 배 칸 +1 · 기억</span>`),
        clue: () => `${kc('E')} 🔎 ${esc(o.verb)}`,
        downComp: () => `${kc('E')} ${esc(o.name)} 일으키기 ${o.lift || 0}/3`,
        myfire: () => `${kc('C')} 요리 ${kc('Z')} 잠 · ${kc('E')} 불 끄기 <span class="muted">🔥 ${Math.ceil(o.life)}초</span>`,
        bush: () => `${kc('E')} 열매 따기 <span class="muted">🫐 · 남은 ${o.n}</span>`,
        herb: () => `${kc('E')} 약초 캐기 <span class="muted">🌿 날것의 탈을 막는다</span>`,
        chest: () => `${kc('E')} 낡은 상자 열기 <span class="muted">🔸 · 쪽지</span>`,
        carcass: () => `${kc('E')} ${FOOD[o.src || 'deer'].icon} ${esc(FOOD[o.src || 'deer'].name)} 떼어 내기 <span class="muted">남은 ${Math.ceil(o.meat)}</span>`,
        npc: () => `${kc('E')} 말 걸기 · <b>${esc(o.name)}</b>${o.offer ? ' <span class="ask">❗</span>' : ''} <span class="muted">${esc(o.thought || '')}</span>`,
        downNpc: () => `${kc('E')} ${esc(o.name)} 일으키기 ${s.ing.herb > 0 ? '<span class="muted">🌿 1을 쓴다</span>' : `${o.flags.lift || 0}/3`}`,
        tree: () => `${kc('E')} 나무 베기 <span class="muted">🪵 모닥불 재료</span>`,
        fire: () => `${kc('E')} 불 두드려 끄기 <span class="muted">${o.beat || 0}/3</span>`,
        shadow: () => '',
      }[n.kind]?.() || '';
    }
    if (!txt) {
      const tm = g.tameTarget();
      if (tm) txt = `${kc('T')} ${esc(g.beastName(tm.kind))} 길들이기 <span class="muted">${g.s.favKnown[tm.kind] ? `좋아하는 것: ${esc(g.favName(tm.kind))}` : '무엇을 좋아할까?'}</span>`;
      else if (g.nearFireSpot()) txt = `${kc('C')} 요리 ${kc('Z')} 잠`;
    }
    if (txt) { if (pr.innerHTML !== txt) pr.innerHTML = txt; pr.classList.add('on'); } else pr.classList.remove('on');
  }

  region(R) {
    const key = Object.keys(REGIONS).find((k) => REGIONS[k] === R);
    super.region(REGIONS31[key] || R);
  }

  labels() {
    const g = this.g;
    if (!g.npcs) return;
    const list = [];
    const pl = g.s.player;
    for (const n of g.npcs) {
      if (!n.alive || n.left || n.joined || n.hostile) continue;
      const near = Math.hypot(n.x - pl.x, n.z - pl.z) < 22;
      const urgent = n.down || ((n.act.type === 'flee' || n.act.type === 'fight') && n.hp < n.maxHp * 0.6);
      const name = n.met ? n.name : '누군가';
      const t = urgent ? `${n.down ? '🩸' : '🆘'} ${name} ❤${Math.round(n.hp)}` : `${n.offer ? '❗ ' : ''}${name}${near && n.met && !n.bubble ? ` · ${n.thought}` : ''}`;
      list.push({ x: n.x, z: n.z, h: 3.5, t, c: urgent ? '#ff6a6a' : n.S?.css || '#cfd3dc', edge: urgent && n.met, small: !near });
    }
    this.bubbles();
    if (g.alpha && !g.alpha.dead && g.monsters.includes(g.alpha)) list.push({ x: g.alpha.x, z: g.alpha.z, h: 3.4, t: `👑 늑대왕 ${Math.round(g.alpha.hp)}`, c: '#ffa040', small: true });
    for (const m of g.monsters) {
      if (m.type === 'ashlizard' && Math.hypot(m.x - pl.x, m.z - pl.z) < 30) list.push({ x: m.x, z: m.z, h: 3, t: `🐉 잿비늘 ${Math.round(m.hp)}`, c: '#c8b8e0', small: true });
      if (m.role === 'boss' && Math.hypot(m.x - pl.x, m.z - pl.z) < 40) list.push({ x: m.x, z: m.z, h: 5.4, t: m.slamT > 0 ? '💢 내려찍는다! 피하라' : m.stunT > 0 ? '💫 쓰러져 있다' : '💀 잿빛 포식자', c: m.slamT > 0 ? '#ff5a4a' : '#ff8a8a' });
    }
    for (const c of g.s.comps) list.push({ x: c.x, z: c.z, h: 2.5, t: c.down ? `${c.name} 쓰러짐` : `${c.icon} ${c.name}${c.riding ? '' : ''}`, c: c.css, small: true });
    for (const st of g.s.strays) list.push({ x: st.comp.x, z: st.comp.z, h: 2.5, t: `🏕 ${st.comp.name}${st.returning ? ' · 돌아오는 중' : ' · 흩어짐'}`, c: '#ffb347', small: true, edge: true });
    for (const c of g.camps) if (c.active && Math.hypot(c.x - pl.x, c.z - pl.z) > 40) list.push({ x: c.x, z: c.z, h: 3, t: `${c.icon} ${c.name}`, c: '#ffb347', small: true, edge: true });
    const box = this.$('labels');
    while (this.labelPool.length < list.length) {
      const el = document.createElement('div');
      el.className = 'lbl';
      box.appendChild(el);
      this.labelPool.push(el);
    }
    this.labelPool.forEach((el, i) => {
      const L = list[i];
      if (!L) { el.style.display = 'none'; return; }
      const p = g.project(L.x, L.h, L.z);
      let { x, y } = p;
      let text = L.t;
      if (!p.ok) {
        if (!L.edge) { el.style.display = 'none'; return; }
        const a = Math.atan2(L.z - pl.z, L.x - pl.x);
        const cx = g.w / 2; const cy = g.h / 2;
        const k = Math.min((g.w / 2 - 80) / Math.abs(Math.cos(a) || 1e-3), (g.h / 2 - 60) / Math.abs(Math.sin(a) || 1e-3));
        x = Math.min(g.w - 330, Math.max(110, cx + Math.cos(a) * k));
        y = Math.min(g.h - 190, Math.max(150, cy + Math.sin(a) * k));
        text = `${arrowOf(a)} ${L.t}`;
      }
      el.style.display = 'block';
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      el.style.color = L.c;
      el.classList.toggle('small', !!L.small);
      el.classList.toggle('edge', !p.ok);
      if (el.textContent !== text) el.textContent = text;
    });
    this.floatList = this.floatList.filter((f) => {
      f.t += 1 / 60;
      if (f.t > 1.1) { f.el.remove(); return false; }
      const p = g.project(f.x, f.y, f.z);
      const e = f.t / 1.1;
      f.el.style.transform = `translate(${p.x + f.dx * e}px, ${p.y - 46 * Math.sqrt(e)}px) translate(-50%, -50%) scale(${1.2 - e * 0.35})`;
      f.el.style.opacity = String(1 - e * e);
      return true;
    });
  }

  // ───────── 알림 ─────────
  boss(on) {
    this.bossOn = on;
    this.$('boss').classList.toggle('on', on);
  }

  clue(C) {
    const el = this.$('clue');
    el.innerHTML = `<div class="ce">🔎 단서 · 갈래 ${C.set} · ${esc(C.kind)}</div><div class="ct">${C.icon} ${esc(C.title)}</div><div class="cx">${esc(C.text)}</div>`;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
    clearTimeout(this.clueTimer);
    this.clueTimer = setTimeout(() => el.classList.remove('on'), 9000);
  }

  sleep(on) { this.$('sleep').classList.toggle('on', on); this.root.classList.toggle('sleeping', on); }

  wake(reason, ang) {
    this.alarm29('⚠', `${arrowOf(ang)} 잠에서 깼다 — ${reason}`);
  }

  bagPop() {
    const el = this.$('bag');
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    this.renderBelly();
  }

  skillFx(i) {
    const el = this.root.querySelector(`.bs[data-b="${i}"]`);
    if (!el) return;
    el.classList.remove('used');
    void el.offsetWidth;
    el.classList.add('used');
  }

  // ───────── 먹기 ─────────
  itemList() {
    const g = this.g;
    const s = g.s;
    const items = [];
    s.dishes.forEach((d, i) => items.push({ key: `d${i}`, item: { dish: i }, icon: d.icon, name: d.name, css: d.css, por: d, tag: d.recipe ? '레시피' : d.srcs.length > 1 ? '섞음' : '구움' }));
    for (const k of ING_ORDER) if (s.ing[k]) items.push({ key: `r${k}`, item: { raw: k }, icon: FOOD[k].icon, name: FOOD[k].meat ? `날 ${FOOD[k].name}` : FOOD[k].name, css: FOOD[k].css, por: g.portion([k], FOOD[k].meat, null), tag: FOOD[k].meat ? '날것' : '', n: s.ing[k] });
    return items;
  }

  porLine(por) {
    const g = this.g;
    const pw = Object.entries(por.power).map(([k, v]) => g.powerText(k, v)).join(' ');
    const sk = por.skill ? ` · ${SKILL[por.skill].icon}${SKILL[por.skill].name}` : '';
    const slow = por.slow ? ' · 오래 간다' : '';
    return `${pw}${sk}${slow}`;
  }

  eatPanel() {
    const g = this.g;
    const s = g.s;
    const items = this.itemList();
    const comps = s.comps.filter((c) => !c.down);
    const rawWarn = `날것: 힘 ×${g.p.rawMult} · 탈 ${Math.round(g.p.rawSick * (1 - 0.15 * (s.wide.gut || 0)) * 100)}%(약초와 함께면 없음)`;
    const rows = items.map((it) => `
      <div class="it31" style="--c:${it.css}">
        <div class="ii">${esc(it.icon)}</div>
        <div class="in"><b>${esc(it.name)}</b>${it.n > 1 ? ` <span class="muted">×${it.n}</span>` : ''} ${it.tag ? `<span class="tag ${it.tag === '날것' ? 'raw' : ''}">${it.tag}</span>` : ''}<div class="muted">${esc(this.porLine(it.por))}</div></div>
        <div class="ia"><button class="btn primary" data-eat="${it.key}">내가 먹는다</button>${comps.map((c) => `<button class="btn" data-feed="${it.key}" data-c="${esc(c.id)}">${esc(c.icon)} ${esc(c.name)}</button>`).join('')}</div>
      </div>`).join('');
    const full = s.belly.length >= s.bellyN;
    const m = this.openPanel('q', `
      <div class="eyebrow">🍖 먹기 ${kc('Q')}</div>
      <h2>무엇을 배에 담을까 <span class="muted">· 배 ${s.belly.length}/${s.bellyN}${full ? ' · 가득 — 먹으면 한 칸을 비운다' : ''}</span></h2>
      <div class="note">${rawWarn} · 섞은 요리: 두 힘이 한 칸에(각 ×${g.p.mixMult}) · 동료에게 주면 그 동료가 세진다</div>
      <div class="list31">${rows || '<div class="muted">먹을 것이 없다 — 쓰러뜨린 마물·덤불·약초에서 E</div>'}</div>
      <div class="actions"><button class="btn" data-a="close">닫기 (Esc)</button></div>`, 'eat31');
    const find = (key) => items.find((x) => x.key === key);
    m.querySelectorAll('[data-eat]').forEach((b) => { b.onclick = () => {
      const it = find(b.dataset.eat);
      if (s.belly.length < s.bellyN) { this.closePanel(); g.eat(it.item); return; }
      this.replacePanel(it);
    }; });
    m.querySelectorAll('[data-feed]').forEach((b) => { b.onclick = () => { const it = find(b.dataset.feed); this.closePanel(); g.eat(it.item, b.dataset.c); }; });
  }

  replacePanel(it) {
    const g = this.g;
    const s = g.s;
    const m = this.openPanel('q', `
      <div class="eyebrow">🍽 배가 가득하다</div>
      <h2>${esc(it.icon)} ${esc(it.name)}를 담으려면 한 칸을 비운다</h2>
      <div class="note">비운 칸의 남은 힘은 사라진다 · 소화가 많이 된 칸일수록 아깝지 않다</div>
      <div class="opts">${s.belly.map((b, i) => `<button class="opt" data-r="${i}" style="--c:${b.css}"><b>${i + 1}. ${esc(b.icon)} ${esc(b.name)} — 남은 ${Math.round(b.amount * 100)}%</b><span>${esc(this.porLine(b))}</span></button>`).join('')}</div>
      <div class="actions"><button class="btn" data-a="close">그만둔다</button></div>`, 'eat31');
    m.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { this.closePanel(); g.eat(it.item, 'me', Number(b.dataset.r)); }; });
  }

  // ───────── 요리 ─────────
  cookPanel(kitchen) {
    const g = this.g;
    const s = g.s;
    const sel = this.cookSel = [];
    const ings = ING_ORDER.filter((k) => s.ing[k]);
    const m = this.openPanel('c', `
      <div class="eyebrow">🔥 요리 ${kc('C')}${kitchen ? ' · ⛺ 캠프 부엌(냄새 ×0.4 · 부엌 레시피)' : ' · 모닥불'}</div>
      <h2>재료를 하나 또는 둘 고른다</h2>
      <div class="note">하나면 구이(힘 그대로·탈 없음) · 둘이면 섞기(두 힘이 한 칸에 각 ×${g.p.mixMult}) · 맞는 짝이면 레시피 보너스 · <b class="smell">굽는 동안 냄새가 쌓여 바람을 탄다</b></div>
      <div class="ings31">${ings.map((k) => `<button class="ing" data-i="${k}" style="--c:${FOOD[k].css}"><span class="ii">${FOOD[k].icon}</span><b>${esc(FOOD[k].short)}</b><span class="muted">×${s.ing[k]}</span></button>`).join('') || '<div class="muted">재료가 없다</div>'}</div>
      <div class="prev31" data-k="prev"></div>
      <div class="actions"><button class="btn" data-a="close">닫기 (Esc)</button><button class="btn primary" data-a="cook" disabled>굽는다</button></div>`, 'cookp31');
    const prev = m.querySelector('[data-k="prev"]');
    const go = m.querySelector('[data-a="cook"]');
    const upd = () => {
      m.querySelectorAll('.ing').forEach((b) => {
        const k = b.dataset.i;
        const n = sel.filter((x) => x === k).length;
        b.classList.toggle('on', n > 0);
        b.dataset.n = n ? String(n) : '';
      });
      go.disabled = !sel.length;
      if (!sel.length) { prev.innerHTML = '<span class="muted">재료를 고르자</span>'; return; }
      const rec = sel.length === 2 ? recipeOf(sel[0], sel[1]) : null;
      const known = rec && s.recipes.includes(rec.id);
      const por = g.portion(sel, false, known ? rec : null);
      const name = rec ? (known ? `📖 ${rec.name}` : '❔ 처음 보는 조합 — 무엇이 될까?') : por.name;
      const kitchenNeed = rec?.kitchen && !kitchen;
      prev.innerHTML = `<div class="pn">${sel.map((k) => FOOD[k].icon).join(' + ')} → <b>${esc(name)}</b></div><div class="muted">${esc(this.porLine(por))}${known ? ` · 보너스 ${esc(rec.text)}` : ''}</div>${kitchenNeed && known ? '<div class="hot">캠프 부엌에서만 만들 수 있다</div>' : ''}`;
      go.disabled = !!(kitchenNeed && known);
    };
    m.querySelectorAll('.ing').forEach((b) => { b.onclick = () => {
      const k = b.dataset.i;
      const have = s.ing[k];
      const used = sel.filter((x) => x === k).length;
      if (used && (used >= have || sel.length >= 2)) sel.splice(sel.lastIndexOf(k), 1);
      else if (sel.length < 2) sel.push(k);
      else { sel.shift(); sel.push(k); }
      upd();
    }; });
    go.onclick = () => { const [a, b] = sel; this.closePanel(); g.startCook(a, b); };
    upd();
  }

  // ───────── 캠프 ─────────
  campPanel(c) {
    const g = this.g;
    const s = g.s;
    const ings = ING_ORDER.filter((k) => s.ing[k] || s.stash[k]);
    const shop = (list, key) => list.map((U) => {
      const { lv, cost, max } = g.upCost(list, U.id);
      const done = lv >= max;
      return `<button class="up31" data-up="${key}:${U.id}" ${done || s.ess < cost ? 'disabled' : ''}><span class="ui">${U.icon}</span><b>${esc(U.name)}</b> <span class="muted">${U.cat ? `${esc(U.cat)} · ` : ''}${esc(U.text)}</span><span class="uc">${done ? '최대' : `🔸${cost}`} · ${lv}/${max}</span></button>`;
    }).join('');
    const m = this.openPanel('e', `
      <div class="eyebrow">${c.icon} ${esc(c.name)} · 캠프 · 죽으면 여기서 깨어난다</div>
      <h2>쉬어 가는 곳 <span class="muted">· 🔸 ${s.ess}</span></h2>
      <div class="grid31">
        <div>
          <div class="h31">📦 맡기기 <span class="muted">죽어도 남는다</span></div>
          <div class="stash31">${ings.map((k) => `<div class="sr"><span>${FOOD[k].icon} ${esc(FOOD[k].short)}</span><span class="muted">짐 ${s.ing[k] || 0} · 맡김 ${s.stash[k] || 0}</span><button class="btn" data-st="${k}:1" ${s.ing[k] ? '' : 'disabled'}>맡기기</button><button class="btn" data-st="${k}:-1" ${s.stash[k] ? '' : 'disabled'}>찾기</button></div>`).join('') || '<div class="muted">맡길 재료가 없다</div>'}</div>
          <div class="h31">⛺ 기다리는 동료</div>
          <div>${s.kept.map((k, i) => `<div class="sr"><span>${esc(k.icon)} ${esc(k.name)}</span><button class="btn" data-kp="${i}">데려간다</button></div>`).join('') || '<div class="muted">없음</div>'}</div>
          <div class="note">${kc('C')} 부엌에서 요리(냄새 ×${g.p.kitchenSmell}) · ${kc('Z')} 잠</div>
        </div>
        <div>
          <div class="h31">🔧 좁은 강화 <span class="muted">이 캠프에서 · 🔸 정수</span></div>
          <div class="shop31">${shop(NARROW, 'n')}</div>
        </div>
      </div>
      <div class="actions"><button class="btn" data-a="close">닫기 (Esc)</button></div>`, 'camp31');
    m.querySelectorAll('[data-st]').forEach((b) => { b.onclick = () => { const [k, n] = b.dataset.st.split(':'); g.stash(k, Number(n)); this.campPanel(c); }; });
    m.querySelectorAll('[data-up]').forEach((b) => { b.onclick = () => { const [, id] = b.dataset.up.split(':'); if (g.buyUp(NARROW, id)) this.campPanel(c); }; });
    m.querySelectorAll('[data-kp]').forEach((b) => { b.onclick = () => {
      const k = s.kept.splice(Number(b.dataset.kp), 1)[0];
      this.closePanel();
      k.x = s.player.x + 1; k.z = s.player.z + 1;
      g.addComp(k);
    }; });
  }

  swap31(comps, nc, onPick, onDecline) {
    const g = this.g;
    g.paused = true;
    const m = this.modal(`
      <div class="eyebrow">동료는 둘까지</div>
      <h2>${esc(nc.icon)} ${esc(nc.name)}를 데려가려면 한 명을 캠프에 남긴다</h2>
      <div class="note">캠프에 남은 동료는 캠프(E)에서 다시 데려갈 수 있다.</div>
      <div class="choices">${comps.map((c) => `<button class="choice" data-id="${esc(c.id)}" style="--c:${c.css}"><div class="n">${esc(c.icon)} ${esc(c.name)}</div><div class="d">캠프에 남긴다</div></button>`).join('')}</div>
      <div class="actions"><button class="btn" data-a="no">${esc(nc.name)}를 캠프로 보낸다</button></div>`);
    m.querySelectorAll('.choice').forEach((b) => { b.onclick = () => { this.closeModal(); g.paused = false; onPick(b.dataset.id); }; });
    m.querySelector('[data-a="no"]').onclick = () => { this.closeModal(); g.paused = false; onDecline?.(); };
  }

  // ───────── 죽음과 넓은 강화 ─────────
  death31(why, lost) {
    const g = this.g;
    const s = g.s;
    const camp = g.camps.find((c) => c.id === s.campAt) || g.camps[0];
    const shop = WIDE.map((U) => {
      const { lv, cost, max } = g.upCost(WIDE, U.id);
      const done = lv >= max;
      return `<button class="up31" data-up="${U.id}" ${done || s.ess < cost ? 'disabled' : ''}><span class="ui">${U.icon}</span><b>${esc(U.name)}</b> <span class="muted">${esc(U.text)}</span><span class="uc">${done ? '최대' : `🔸${cost}`} · ${lv}/${max}</span></button>`;
    }).join('');
    const m = this.modal(`
      <div class="eyebrow">💀 ${s.day}일 · 쓰러졌다</div>
      <h2>${esc(why)}</h2>
      <p>정신이 흐려지는 동안 몸이 기억한다. 무엇을 남길까.</p>
      <div class="note lost31">잃는 것: 배 속 ${lost.belly}칸 · 재료 ${lost.ing} · 요리 ${lost.dishes}${lost.comps.length ? ` · 동료(${lost.comps.join('·')})는 흩어진다` : ''} · 그동안 굴마다 마물이 는다<br>남는 것: 🔸 정수 · 요리책 · 단서 · 캠프 · 맡긴 재료 · 길들인 레벨</div>
      <div class="h31">🌌 넓은 강화 <span class="muted">· 🔸 ${s.ess}</span></div>
      <div class="shop31 wide31">${shop}</div>
      <div class="actions"><button class="btn" data-a="end">여기서 끝내고 설문</button><button class="btn primary glow27" data-a="again">${esc(camp.icon)} ${esc(camp.name)}에서 깨어난다</button></div>`, 'death31');
    m.querySelectorAll('[data-up]').forEach((b) => { b.onclick = () => { if (g.buyUp(WIDE, b.dataset.up)) { this.closeModal(); this.death31(why, lost); } }; });
    m.querySelector('[data-a="again"]').onclick = () => { this.closeModal(); g.respawn(); };
    m.querySelector('[data-a="end"]').onclick = () => { this.closeModal(); g.finish('quit'); };
  }

  endingCard(title, text, done) {
    const g = this.g;
    g.paused = true;
    const m = this.modal(`
      <div class="eyebrow">결말</div>
      <h2>${esc(title)}</h2>
      <p class="ending31">${esc(text)}</p>
      <div class="actions"><button class="btn primary glow27" data-a="go">기록과 설문으로</button></div>`, 'end31');
    m.querySelector('[data-a="go"]').onclick = () => { this.closeModal(); g.paused = false; done(); };
  }

  // ───────── 수첩(Tab) ─────────
  journal() {
    const g = this.g;
    const s = g.s;
    const beasts = ['deer', 'boar', 'wolf', 'lizard', 'toad'];
    const m = this.openPanel('tab', `
      <div class="eyebrow">📓 수첩 ${kc('Tab')}</div>
      <h2>아는 것</h2>
      <div class="grid31">
        <div>
          <div class="h31">📖 요리책 ${s.recipes.length}/${RECIPES.length}</div>
          ${RECIPES.map((r) => (s.recipes.includes(r.id) ? `<div class="sr"><span>${FOOD[r.a].icon}+${FOOD[r.b].icon} <b>${esc(r.name)}</b></span><span class="muted">${esc(r.text)}</span></div>` : '<div class="sr muted">??? </div>')).join('')}
          <div class="h31">🍖 먹어 본 마물 ${g.m31.eaten.size}</div>
          <div>${[...g.m31.eaten].map((k) => `${FOOD[k].icon} ${esc(FOOD[k].short)}`).join(' · ') || '<span class="muted">아직 없다</span>'}</div>
        </div>
        <div>
          <div class="h31">🤝 길들이기 — 좋아하는 먹이</div>
          ${beasts.map((k) => `<div class="sr"><span>${FOOD[k].icon} ${esc(g.beastName(k))}${s.tameLv[k] ? ` <b>Lv${s.tameLv[k]}</b>` : ''}</span><span class="muted">${s.favKnown[k] ? esc(g.favName(k)) : `???${s.dislike[k]?.length ? ` (싫어함: ${esc(s.dislike[k].join(', '))})` : ''}`}</span></div>`).join('')}
          <div class="h31">🔎 단서 ${s.clues.length}/${CLUE_IDS.length}</div>
          ${s.clues.map((id) => `<div class="sr"><span>${CLUES[id].icon} <b>${esc(CLUES[id].title)}</b></span><span class="muted">갈래 ${CLUES[id].set}</span></div>`).join('') || '<div class="muted">아직 없다 — 생존자의 사정 · 장소의 흔적 · 우두머리의 심장 · 밤의 이상한 것</div>'}
        </div>
      </div>
      <div class="actions"><button class="btn" data-a="close">닫기</button></div>`, 'journal31');
    void m;
  }

  // ───────── 결과 ─────────
  result(result, sm) {
    const g = this.g;
    const title = { done: '재앙을 끝냈다', quit: '중간에 끝냄' }[result] || '끝';
    const M = sm.metrics;
    const eaten = sm.eaten.map((k) => FOOD[k]?.icon || k).join(' ');
    const rows = [
      ['결과 · 날', `${title} · ${sm.day}일${sm.ending ? ` · 결말 ${({ eat: '먹음', burn: '태움', heart: '붉은 심장' })[sm.ending]}` : ''}`],
      ['먹은 마물 종류 수', `${M['먹은 마물 종류 수']} ${eaten}`],
      ['칸을 비운 횟수', M['칸을 비운 횟수']],
      ['섞은 요리 수', M['섞은 요리 수']],
      ['날로 먹은 횟수', M['날로 먹은 횟수']],
      ['요리 · 먹은 횟수', `${M['요리 수']} · ${M['먹은 횟수']}`],
      ['발견한 레시피', `${M['발견한 레시피']} (요리책 ${sm.recipes.length}/${RECIPES.length})`],
      ['길들인 마물 · 기술', `${M['길들인 마물']} · ${M['기술 쓴 횟수']}`],
      ['죽음 · 단서 · 지역', `${M['죽은 횟수']} · ${M['모은 단서']}/${CLUE_IDS.length} · ${M['간 지역']}/3`],
      ['처치 · 플레이 시간', `${sm.kills} · ${sm.minutes}분`],
    ];
    const log = (sm.situations || []).slice(-14).map((r) => `<div>${r.day}일 ${this.encIcon(r.kind)} ${esc(r.text)}</div>`).join('') || '<div class="muted">없음</div>';
    const m = this.modal(`
      <div class="eyebrow">굶주린 전사의 기록</div>
      <h2>${title}</h2>
      <div class="grid2">
        <div><table class="stats">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join('')}</table><div class="elog">${log}</div></div>
        <div class="survey">${surveyHtml(g.proto, g.questions)}</div>
      </div>
      <div class="actions">
        <span class="muted filestate" data-k="filestate"></span>
        <button class="btn" data-a="json">JSON 내려받기</button>
        <button class="btn" data-a="restart">새 게임</button>
        <button class="btn primary" data-a="save">저장하고 허브로</button>
      </div>`, 'resm');
    const answers = () => readSurvey(m, g.questions);
    const endedAt = new Date().toISOString();
    const record = () => ({ proto: g.protoId, hypothesis: g.proto.hypothesis, variant: g.variant, date: endedAt, startedAt: g.startedAt, summary: sm, answers: answers(), params: g.p, log: { events: g.log } });
    const fileState = m.querySelector('[data-k="filestate"]');
    const post = async (status) => {
      const r = record();
      const ok = await postRun(r, status);
      fileState.textContent = ok ? `파일에 기록됨: runs/${runId(r)}.json` : '파일 기록 꺼짐(개발 서버를 다시 시작하세요)';
    };
    let timer = 0;
    m.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => post('draft'), 600); });
    post('draft');
    const trySave = () => saveRun(record()) || confirm('브라우저에 저장하지 못했습니다. 그래도 나갈까요?');
    m.querySelector('[data-a="json"]').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(record(), null, 2)], { type: 'application/json' }));
      a.download = `afterlife-${g.protoId}-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    };
    const leave = async (go) => { if (!trySave()) return; clearTimeout(timer); await post('saved'); go(); };
    m.querySelector('[data-a="restart"]').onclick = () => leave(() => location.reload());
    m.querySelector('[data-a="save"]').onclick = () => leave(() => { location.href = location.pathname; });
  }

  dispose() { window.removeEventListener('keydown', this.onKey31, true); }
}

export { GOALS, MON31 };
