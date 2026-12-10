import { BRANCH } from '../v26/content26.js';
import { UI28 } from '../v28/ui28.js';
import { GOALS, SIT } from './content29.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const kc = (k) => `<kbd>${k}</kbd>`;
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// P29 화면: '오늘 만남' 대신 '사람들'(목표·지금 하는 일·관계)과 '소식'(눈앞에서 생긴 상황)을 보여 준다
export class UI29 extends UI28 {
  constructor(g) {
    super(g);
    this.root.classList.add('u29');
    const encCard = this.$('encs').parentElement;
    encCard.querySelector('.h').innerHTML = '사람들 <span class="muted" data-k="encn"></span>';
    const news = document.createElement('div');
    news.className = 'card newsc';
    news.innerHTML = '<div class="h">소식 <span class="muted">눈앞에서 생긴 일</span></div><div class="news" data-k="news"></div>';
    encCard.after(news);
    // 꾸러미
    this.$('wood').insertAdjacentHTML('afterend', '<span class="pill" data-k="food"></span><span class="pill" data-k="herb"></span><span class="pill" data-k="gold"></span>');
    this.root.querySelector('.keys').innerHTML = `${kc('WASD')} 이동 ${kc('클릭')} 베기 ${kc('Shift')} 구르기 ${kc('E')} 말 걸기·줍기 ${kc('Q')} 먹기 ${kc('F')} 울타리 ${kc('N')} 낮 건너뛰기 ${kc('M')} <span data-k="mute"></span> ${kc('Esc')} 메뉴`;
    this.newsItems = [];
    this.bubbleBox = document.createElement('div');
    this.bubbleBox.className = 'bubbles';
    this.root.appendChild(this.bubbleBox);
    this.bubblePool = [];
  }

  // 결과 화면의 만남 기록 아이콘
  encIcon(kind) { return SIT[kind]?.icon ?? ({ join: '◆', talk: '💬' }[kind] ?? '•'); }

  // 말풍선: 가까이 있는 사람의 혼잣말·대화
  bubbles() {
    const g = this.g;
    const pl = g.s.player;
    const list = [];
    for (const n of g.npcs) {
      if (!n.bubble || !n.alive || n.left || n.joined || n.hostile) continue;
      if (Math.hypot(n.x - pl.x, n.z - pl.z) > 28) continue;
      const p = g.project(n.x, 4.3, n.z);
      if (!p.ok) continue;
      list.push({ n, p });
    }
    // 겹치면 위로 쌓는다
    list.sort((a, b) => b.p.y - a.p.y);
    const placed = [];
    for (const L of list) {
      let y = L.p.y;
      for (let k = 0; k < 4; k++) {
        const hit = placed.find((q) => Math.abs(q.x - L.p.x) < 150 && Math.abs(q.y - y) < 44);
        if (!hit) break;
        y = hit.y - 46;
      }
      L.p = { ...L.p, y };
      placed.push({ x: L.p.x, y });
    }
    while (this.bubblePool.length < list.length) {
      const el = document.createElement('div');
      el.className = 'bub';
      this.bubbleBox.appendChild(el);
      this.bubblePool.push(el);
    }
    this.bubblePool.forEach((el, i) => {
      const L = list[i];
      if (!L) { el.style.display = 'none'; el.dataset.txt = ''; return; }
      const b = L.n.bubble;
      const life = b.max - b.t;
      const pop = Math.min(1, life / 0.18);
      const fade = Math.min(1, b.t / 0.35);
      el.style.display = 'block';
      el.style.opacity = String(fade);
      el.style.transform = `translate(${L.p.x}px, ${L.p.y}px) translate(-50%, -100%) scale(${0.7 + 0.3 * pop})`;
      el.style.setProperty('--c', L.n.met ? BRANCH[L.n.branch].css : '#cfd3dc');
      const key = `${L.n.id}:${b.text}`;
      if (el.dataset.txt !== key) {
        el.dataset.txt = key;
        el.innerHTML = `<span class="bn">${esc(L.n.met ? L.n.name : '누군가')}</span>${esc(b.text)}`;
      }
    });
  }

  alarm29(icon, text) {
    const el = this.$('alarm');
    el.innerHTML = `${icon} ${esc(text)}`;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  news(item, far) {
    this.newsItems.unshift({ ...item, far });
    this.newsItems = this.newsItems.slice(0, 7);
    const box = this.$('news');
    if (!box) return;
    box.innerHTML = this.newsItems.map((x, i) => {
      const d = SIT[x.kind] || { icon: '•', css: '#ccc', name: x.kind };
      return `<div class="nw ${i === 0 ? 'fresh' : ''} ${x.far ? 'far' : ''}" style="--c:${d.css}"><span class="ni">${d.icon}</span><div><b>${esc(d.name)}</b>${x.far ? ' <span class="muted">· 멀리서</span>' : ''}<div class="nt">${esc(x.text)}</div></div></div>`;
    }).join('');
  }

  relBar(v) {
    const w = Math.abs(v) / 2;
    const c = v >= 0 ? '#6fe08a' : '#ff6a6a';
    return `<span class="relb"><i style="${v >= 0 ? 'left:50%' : `left:${50 - w}%`};width:${w}%;background:${c}"></i></span>`;
  }

  personState(n) {
    if (!n.alive) return '<span class="dead">✝ 죽음</span>';
    if (n.joined) return `<span style="color:${BRANCH[n.branch].css}">◆ 동료</span>`;
    if (n.left) return '<span class="muted">🧭 떠남</span>';
    if (n.hostile) return '<span class="hot">⚔ 적대</span>';
    if (n.down) return `<span class="hot">🩸 쓰러짐 ${Math.ceil(this.g.p.bleedOut - n.downT)}초</span>`;
    return `${n.offer ? '<span class="ask">❗</span> ' : ''}<span class="th">${esc(n.thought || '')}</span>`;
  }

  renderEncs() {
    const g = this.g;
    if (!g.npcs) return;
    this.$('encs').innerHTML = g.npcs.map((n) => {
      const G = GOALS[n.goal];
      const who = n.met ? `<span class="persona">${esc(n.trait.name)}</span> ${esc(n.name)} · ${esc(n.job.name)}` : '<span class="muted">아직 못 만난 사람</span>';
      const goal = n.known ? `${G.icon} ${esc(G.text)}${n.flags.goalDone ? ' <b class="okg">✨</b>' : ''}` : '';
      const gone = !n.alive || n.left || n.joined;
      return `<div class="enc person ${gone ? 'done' : ''}" style="--c:${n.met ? BRANCH[n.branch].css : '#667'}"><span class="ei">${n.met ? (n.icon || G.icon) : '❔'}</span><div class="pw"><div class="en">${who}${n.met && !gone ? `<span class="rl">${this.relBar(n.rel.player)}</span>` : ''}</div>${goal && !gone ? `<div class="pg">${goal}</div>` : ''}<div class="es" data-e="${n.id}">${n.met ? this.personState(n) : ''}</div></div></div>`;
    }).join('');
    const alive = g.npcs.filter((n) => n.alive && !n.left && !n.joined).length;
    this.$('encn').textContent = `${alive}명 · 만남 ${g.seen.size}`;
  }

  frame() {
    const g = this.g;
    const s = g.s;
    const p = g.p;
    const len = s.phase === 'day' ? p.dayLen : s.phase === 'dusk' ? p.duskLen : p.nightLen;
    const nm = s.phase === 'day' ? '☀ 낮' : s.phase === 'dusk' ? '🌇 해질녘' : '🌙 밤';
    this.$('dnum').textContent = `${s.day}일`;
    this.$('ph').textContent = `${nm} · ${p.days}일 중`;
    this.$('clock').textContent = fmt(Math.max(0, len - s.t));
    const tot = p.dayLen + p.duskLen + p.nightLen;
    const at = s.phase === 'day' ? s.t : s.phase === 'dusk' ? p.dayLen + s.t : p.dayLen + p.duskLen + s.t;
    this.$('cursor').style.left = `${(at / tot) * 100}%`;
    this.$('daysub').innerHTML = '<span class="muted">사람들은 저마다의 목표대로 산다</span>';
    this.$('hp').style.width = `${(s.player.hp / p.playerHp) * 100}%`;
    this.$('hearth').style.width = `${(s.hearthHp / p.hearthHp) * 100}%`;
    this.$('wood').textContent = `🪵 ${s.wood}`;
    this.$('food').textContent = `🍖 ${s.food}`;
    this.$('herb').textContent = `🌿 ${s.herb}`;
    this.$('gold').textContent = `🪙 ${s.gold}`;
    for (const c of s.comps) {
      const el = this.root.querySelector(`[data-c="${CSS.escape(c.id)}"]`);
      if (el) el.style.width = `${Math.max(0, c.hp / ({ courage: 60, guard: 95, purify: 55 })[c.branch]) * 100}%`;
    }
    // 사람들 줄은 0.25초마다
    this.tick = (this.tick || 0) + 1;
    if (this.tick % 15 === 0) for (const n of g.npcs || []) {
      const el = this.root.querySelector(`[data-e="${n.id}"]`);
      if (el && n.met) { const h = this.personState(n); if (el.innerHTML !== h) el.innerHTML = h; }
      const ic = el?.parentElement?.parentElement?.querySelector('.ei');
      if (ic && n.met && !(!n.alive || n.left || n.joined) && ic.textContent !== n.icon) ic.textContent = n.icon;
    }
    const n = g.nearest();
    const pr = this.$('prompt');
    if (n) {
      const o = n.o;
      const txt = {
        npc: () => `${kc('E')} 말 걸기 · <b>${esc(o.trait.name)} ${esc(o.name)}</b>${o.offer ? ' <span class="ask">❗ 부탁이 있다</span>' : ''} <span class="muted">${esc(o.thought || '')}</span>`,
        downNpc: () => `${kc('E')} ${esc(o.name)} 일으키기 ${g.s.herb > 0 ? '<span class="muted">🌿 1을 쓴다</span>' : `${o.flags.lift || 0}/3`}`,
        bush: () => `${kc('E')} 열매 따기 <span class="muted">🍖+1 · 남은 ${o.n}</span>`,
        herb: () => `${kc('E')} 약초 캐기 <span class="muted">🌿+1</span>`,
        chest: () => `${kc('E')} 상자 열기 <span class="muted">🪙</span>`,
        shadow: () => `${kc('E')} 그림자 정화 <span class="muted">정화 쪽으로 기움</span>`,
        tree: () => `${kc('E')} 나무 베기`,
      }[n.kind]?.() || '';
      if (pr.innerHTML !== txt) pr.innerHTML = txt;
      pr.classList.add('on');
    } else pr.classList.remove('on');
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
      const t = urgent ? `${n.down ? '🩸' : '🆘'} ${name} ❤${Math.round(n.hp)}${n.down ? ` · ${Math.ceil(g.p.bleedOut - n.downT)}초` : ''}`
        : `${n.offer ? '❗ ' : ''}${name}${near && n.met && !n.bubble && n.act.type !== 'chat' ? ` · ${n.thought}` : ''}`;
      list.push({ x: n.x, z: n.z, h: 3.5, t, c: urgent ? '#ff6a6a' : n.offer ? '#ffd27a' : n.met ? BRANCH[n.branch].css : '#cfd3dc', edge: urgent && n.met, small: !near });
    }
    this.bubbles();
    if (g.alpha && !g.alpha.dead) list.push({ x: g.alpha.x, z: g.alpha.z, h: 3.4, t: `🐺 늑대왕 ${Math.round(g.alpha.hp)}`, c: '#ffa040', small: true });
    for (const m of g.monsters) if (m.banditOf?.id) list.push({ x: m.x, z: m.z, h: 2.9, t: `⚔ ${m.banditOf.name} ${Math.round(m.hp)}`, c: '#ff7a9a', small: true });
    for (const c of g.s.comps) list.push({ x: c.x, z: c.z, h: 2.5, t: c.down ? `${c.jobName} 쓰러짐` : c.jobName, c: BRANCH[c.branch].css, small: true });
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
        y = Math.min(g.h - 70, Math.max(150, cy + Math.sin(a) * k));
        const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
        text = `${arrows[Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8]} ${L.t}`;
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
      if (f.t > 0.8) { f.el.remove(); return false; }
      const p = g.project(f.x, f.y, f.z);
      const e = f.t / 0.8;
      f.el.style.transform = `translate(${p.x + f.dx * e}px, ${p.y - 40 * Math.sqrt(e)}px) translate(-50%, -50%) scale(${1.25 - e * 0.4})`;
      f.el.style.opacity = String(1 - e * e);
      return true;
    });
  }

  // 말 걸기 창
  talk29(n, { eyebrow, goal, rel, relW, line, opts }, h) {
    const g = this.g;
    g.paused = true;
    const inv = `🪵${n.inv.wood} 🍖${n.inv.food} 🌿${n.inv.herb} 🪙${n.inv.gold}`;
    const hunger = n.needs.hunger > g.p.starveAt ? '굶주림' : n.needs.hunger > g.p.eatAt ? '배고픔' : '배부름';
    const m = this.modal(`
      <div class="eyebrow">${esc(eyebrow)}</div>
      <h2>${esc(goal)}</h2>
      <p class="line">${esc(line)}</p>
      <div class="note"><span>관계 ${this.relBar(rel)} ${Math.round(rel)} · ${esc(relW)}</span><span class="muted">지금: ${esc(n.thought)} · ${hunger} · ${inv}</span></div>
      <div class="opts">${opts.map((o) => `<button class="opt" data-a="${o.k}" style="--c:${o.c}" ${o.disabled ? 'disabled' : ''}><b>${esc(o.label)}</b>${o.desc ? `<span>${esc(o.desc)}</span>` : ''}</button>`).join('')}</div>`, 'meetm talk29');
    m.querySelector('.modal').style.setProperty('--c', BRANCH[n.branch].css);
    for (const o of opts) {
      const b = m.querySelector(`[data-a="${o.k}"]`);
      if (b) b.onclick = () => { this.closeModal(); g.paused = false; h[o.k]?.(); };
    }
  }
}
