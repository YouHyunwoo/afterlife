import { NODES, THREADS, THREAD, GOODS, JOBS, FENCE_R } from './content20.js';

const W = 1000;
const H = 660;
const R = 44; // 노드 반지름(지도 좌표)
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// 효과 한 줄 → 좋은 일(초록)·나쁜 일(빨강) 칩. '−' '😠' '↓'가 들어가면 대가로 본다
const fxChip = (t) => `<span class="fx ${!/^😊/.test(t) && /[−😠🎒]|일손|다른 일|그동안/.test(t) ? 'neg' : 'pos'}">${esc(t)}</span>`;

// 톱니바퀴 지도(M): 화면 가득 따로 연다. 여는 동안 시간이 느려진다(멈추지 않음).
//  - 왼쪽 목록의 노드를 지도로 끌어다 놓거나 [올리기]를 누르면 영력을 내고 올린다.
//  - 왼쪽 버튼으로 노드를 끌면 자리를 옮긴다.
//  - 오른쪽 버튼으로 노드를 끌어 다른 노드에 놓으면 둘 사이에 이을 수 있는 실 카드가 뜬다.
//  - 실 위로는 실이 나르는 것(💰·🍞·🌾…)이 흐른다. 다이얼이 클수록 많이, 빨리.
export class MapUI {
  constructor(g, ui) {
    this.g = g;
    this.ui = ui;
    const el = (this.el = document.createElement('div'));
    el.className = 'map20';
    el.innerHTML = `
      <div class="mtop">
        <div class="mtitle">🕸 톱니바퀴 지도</div>
        <div class="mchips" data-k="faith"></div>
        <span class="muted small">⏳ 여는 동안 ×0.25</span>
        <button class="btn" data-a="close">마을로 (M)</button>
      </div>
      <div class="mbody">
        <div class="mlist" data-k="list"></div>
        <div class="mcanvas" data-k="canvas">
          <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" data-k="svg">
            <defs>
              <marker id="arr20" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ffd98a"/></marker>
              <marker id="arr20r" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#ff8a7a"/></marker>
            </defs>
            <g data-k="links"></g><g data-k="drag"></g><g data-k="nodes"></g>
          </svg>
          <div class="mhint"><span>🖱 왼쪽 끌기 <b>옮기기</b></span><span class="key">🖱 오른쪽 끌기 <b>실 잇기</b></span><span>👆 실 누르기 <b>다이얼</b></span><span>빈 곳 끌기 <b>판 옮기기</b> · 휠 <b>확대</b></span></div>
        </div>
        <div class="mside" data-k="side"></div>
      </div>`;
    ui.root.appendChild(el);
    this.$ = (k) => el.querySelector(`[data-k="${k}"]`);
    this.svg = this.$('svg');
    el.querySelector('[data-a="close"]').addEventListener('click', () => this.close());
    this.sel = null; // { kind: 'thread'|'node'|'pick', id, a, b }
    this.view = { x: 0, y: 0, w: W, h: H };
    this.graphKey = '';
    this.bindDrag();
    el.addEventListener('click', (e) => this.onClick(e));
  }

  get isOpen() { return this.el.classList.contains('open'); }
  toggle() { if (this.isOpen) this.close(); else this.open(); }

  open() {
    const g = this.g;
    this.el.classList.add('open');
    g.mapOpen = true;
    g.slow = 0.25;
    g.stats.mapOpens++;
    g.logEvent('mapOpen', {});
    this.graphKey = '';
    this.render();
    this.ui.refresh();
  }

  close() {
    this.el.classList.remove('open');
    this.g.mapOpen = false;
    this.g.slow = 1;
    this.drag = null;
    this.ui.refresh();
  }

  // 지도 좌표
  pt(e) {
    const v = this.view;
    const r = this.svg.getBoundingClientRect();
    const s = Math.min(r.width / v.w, r.height / v.h);
    const ox = r.left + (r.width - v.w * s) / 2;
    const oy = r.top + (r.height - v.h * s) / 2;
    return { x: v.x + (e.clientX - ox) / s, y: v.y + (e.clientY - oy) / s, s };
  }

  setView() {
    const v = this.view;
    this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
  }

  nodeAt(p, skip) {
    for (const [id, q] of Object.entries(this.g.threads.placed)) if (id !== skip && Math.hypot(q.x - p.x, q.y - p.y) < R + 18) return id;
    return null;
  }

  // ---------- 손 ----------
  bindDrag() {
    const svg = this.svg;
    svg.addEventListener('contextmenu', (e) => e.preventDefault());
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const p = this.pt(e);
      const v = this.view;
      const k = e.deltaY > 0 ? 1.12 : 1 / 1.12;
      const w = Math.max(W * 0.4, Math.min(W * 1.6, v.w * k));
      const f = w / v.w;
      v.x = p.x - (p.x - v.x) * f;
      v.y = p.y - (p.y - v.y) * f;
      v.w = w;
      v.h = H * (w / W);
      this.setView();
    }, { passive: false });
    svg.addEventListener('pointerdown', (e) => {
      const t = e.target.closest('[data-node]');
      if (!t) {
        if (e.target.closest('[data-thread]') || e.button !== 0) return;
        this.drag = { kind: 'pan', cx: e.clientX, cy: e.clientY, v0: { ...this.view }, s: this.pt(e).s };
        svg.setPointerCapture(e.pointerId);
        svg.classList.add('panning');
        return;
      }
      const id = t.dataset.node;
      const p = this.pt(e);
      const q = this.g.threads.placed[id];
      // 오른쪽 버튼: 실 잇기 / 왼쪽 버튼: 옮기기(누르기만 하면 고르기)
      const kind = e.button === 2 ? 'link' : 'move';
      if (kind === 'link' && NODES[id].untouchable) { this.ui.toast('유랑자는 만질 수 없는 노드입니다(다스림의 결과).'); return; }
      this.drag = { kind, id, p0: p, moved: false, home: q ? { x: q.x, y: q.y } : null };
      svg.setPointerCapture(e.pointerId);
      e.preventDefault();
      if (kind === 'link') this.showTargets(id);
    });
    svg.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      const d = this.drag;
      if (d.kind === 'pan') {
        this.view.x = d.v0.x - (e.clientX - d.cx) / d.s;
        this.view.y = d.v0.y - (e.clientY - d.cy) / d.s;
        this.setView();
        return;
      }
      const p = this.pt(e);
      if (Math.hypot(p.x - d.p0.x, p.y - d.p0.y) > 4) d.moved = true;
      if (d.kind === 'move' && d.moved) {
        this.g.threads.move(d.id, p.x, p.y);
        this.renderGraph(true);
      }
      if (d.kind === 'link') {
        const a = this.g.threads.placed[d.id];
        const over = this.nodeAt(p, d.id);
        const opts = over ? this.g.threads.between(d.id, over) : [];
        const q = over && this.g.threads.placed[over];
        this.$('drag').innerHTML = `${this.targetsSvg || ''}<line x1="${a.x}" y1="${a.y}" x2="${q ? q.x : p.x}" y2="${q ? q.y : p.y}" class="dragline ${opts.length ? 'ok' : ''}"/>
          ${q ? `<text x="${q.x}" y="${q.y - R - 24}" class="droptext">${opts.length ? `놓으면 ${opts.map((o) => o.name).join(' · ')}` : '이을 실 없음'}</text>` : ''}`;
      }
    });
    svg.addEventListener('pointerup', (e) => {
      const d = this.drag;
      this.drag = null;
      this.$('drag').innerHTML = '';
      this.targetsSvg = '';
      svg.classList.remove('panning');
      if (!d || d.kind === 'pan') return;
      const p = this.pt(e);
      if (d.kind === 'link') {
        const over = this.nodeAt(p, d.id);
        if (over) this.pick(d.id, over);
        else if (!d.moved) { this.sel = { kind: 'node', id: d.id }; this.renderSide(); this.renderGraph(true); }
        return;
      }
      if (!d.moved) { this.sel = { kind: 'node', id: d.id }; this.renderSide(); this.renderGraph(true); return; }
      // 왼쪽으로 다른 노드 위에 놓으면: 겹치지 않게 되돌리고 오른쪽 끌기를 알려 준다(실 카드도 띄운다)
      const over = this.nodeAt(p, d.id);
      if (over && d.home) {
        this.g.threads.move(d.id, d.home.x, d.home.y);
        this.ui.toast('🖱 실은 오른쪽 버튼으로 끌어 잇습니다. 이번엔 실 카드를 띄웠어요.', 3500);
        this.pick(d.id, over);
      }
    });
    // 목록에서 지도로 끌어다 놓기
    const canvas = this.$('canvas');
    canvas.addEventListener('dragover', (e) => e.preventDefault());
    canvas.addEventListener('drop', (e) => {
      e.preventDefault();
      const id = e.dataTransfer.getData('text/node');
      if (id) this.placeNode(id, this.pt(e));
    });
  }

  // 오른쪽으로 끄는 동안: 이을 수 있는 노드에 고리를 띄운다
  showTargets(id) {
    const T = this.g.threads;
    this.targetsSvg = Object.entries(T.placed).filter(([o]) => o !== id && T.between(id, o).length)
      .map(([, q]) => `<circle cx="${q.x}" cy="${q.y}" r="${R + 14}" class="droptarget ok"/>`).join('');
    this.$('drag').innerHTML = this.targetsSvg;
  }

  pick(a, b) {
    this.sel = { kind: 'pick', a, b };
    this.renderSide();
    this.renderGraph(true);
  }

  placeNode(id, p) {
    const r = this.g.threads.place(id, p.x, p.y);
    if (!r.ok) { this.ui.toast(r.why); return; }
    this.sel = { kind: 'node', id };
    this.render();
  }

  onClick(e) {
    const a = e.target.closest('[data-a]');
    if (!a) {
      const th = e.target.closest('[data-thread]');
      if (th) { this.sel = { kind: 'thread', id: th.dataset.thread }; this.renderSide(); this.renderGraph(true); }
      return;
    }
    const g = this.g;
    const T = g.threads;
    const act = a.dataset.a;
    if (act === 'connect') {
      const d = THREAD[a.dataset.id];
      // 노드가 아직 없으면 같이 올린다(영력이 되면)
      for (const n of [d.from, d.to]) if (!T.isPlaced(n)) { const r = T.canPlace(n); if (!r.ok) { this.ui.toast(`${NODES[n].name}: ${r.why}`); return; } T.place(n, this.freeSpot().x, this.freeSpot().y); }
      const r = T.connect(a.dataset.id);
      if (!r.ok) { this.ui.toast(r.why); return; }
      this.sel = { kind: 'thread', id: a.dataset.id };
      this.pulse = { id: a.dataset.id, until: performance.now() + 1500 };
      this.render();
      this.ui.toast(`🧵 ${NODES[d.from].icon}→${NODES[d.to].icon} ${d.name} 이음 · ${d.fx?.[0] || ''}`, 3000);
    }
    if (act === 'cut') { T.cut(a.dataset.id); this.sel = null; this.render(); }
    if (act === 'dial') { T.setDial(a.dataset.id, a.dataset.k, Number(a.dataset.v)); this.pulse = { id: a.dataset.id, until: performance.now() + 1500 }; this.render(); }
    if (act === 'press') { T.press(a.dataset.id, a.dataset.k); this.render(); }
    if (act === 'place') this.placeNode(a.dataset.id, this.freeSpot());
    if (act === 'look') {
      const b = g.buildings.find((x) => x.type === a.dataset.b && !x.ruined) || null;
      if (b) { this.close(); g.focus(b.pos); g.select({ kind: 'building', ref: b }); }
    }
  }

  freeSpot() {
    const P = Object.values(this.g.threads.placed);
    for (let k = 0; k < 200; k++) {
      const p = { x: 120 + Math.random() * (W - 240), y: 90 + Math.random() * (H - 180) };
      if (P.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > R * 3)) return p;
    }
    return { x: W / 2, y: H / 2 };
  }

  render() {
    if (!this.isOpen) return;
    this.renderTop();
    this.renderList();
    this.renderGraph(true);
    this.renderSide();
  }

  // 시간이 흐르니 숫자는 자주 다시 그린다(끄는 중에는 건드리지 않음)
  tick() {
    if (!this.isOpen || this.drag) return;
    this.renderTop();
    this.renderNodesText();
    this.renderGraph(false);
    this.tickT = (this.tickT || 0) + 1;
    if (this.tickT % 4 === 0) { this.renderList(); if (this.sel?.kind !== 'pick') this.renderSide(); }
  }

  renderTop() {
    const g = this.g;
    const T = g.threads;
    const up = T.upkeep();
    const pop = g.people.list.length;
    const left = Math.max(0, g.people.dayLen - g.tod);
    const gain = pop + 2;
    this.$('faith').innerHTML = `<span class="chip big faithc" title="영력: 노드를 올리고 실을 잇는 데 씀">✨ <b>${Math.floor(g.faith)}</b></span>
      <span class="chip" title="새벽마다 사람 1명당 1 + 기도">🌅 +${gain}${T.prayToday ? ` ✨+${T.prayToday.toFixed(1)}` : ''}</span>
      <span class="chip ${up > g.faith + gain ? 'bad' : ''}" title="실 유지비(새벽마다). 모자라면 나중에 이은 실부터 끊어짐">🧵 −${up}/일</span>
      <span class="chip" title="새벽까지">⏱ ${Math.ceil(left)}초</span>
      ${up > g.faith + gain ? '<span class="chip bad">⚠ 새벽에 실이 끊어짐</span>' : ''}`;
  }

  renderList() {
    const g = this.g;
    const T = g.threads;
    const rows = Object.entries(NODES).filter(([id, n]) => !T.placed[id] && !n.auto).map(([id, n]) => {
      const open = g.nodeUnlocked(id);
      const afford = g.faith >= n.cost;
      return `<div class="mitem ${open ? '' : 'locked'}" ${open ? 'draggable="true"' : ''} data-drag="${id}" title="${esc(n.desc)}">
        <div class="mi">${n.icon}</div>
        <div><b>${n.name}</b><div class="small">${open ? `<span class="chip faithc">✨${n.cost}</span>` : `<span class="chip">🔒 ${esc(n.unlockText)}</span>`}</div></div>
        ${open ? `<button class="btn small ${afford ? 'primary' : ''}" data-a="place" data-id="${id}" ${afford ? '' : 'disabled'}>올리기</button>` : ''}
      </div>`;
    }).join('');
    const L = this.$('list');
    L.innerHTML = `<div class="mlt">📥 노드 <span class="muted small">끌어다 놓기</span></div>${rows || '<div class="muted pad">모두 올렸습니다.</div>'}
      <div class="mlt">🧵 실</div>${THREADS.map((t) => {
      const on = T.has(t.id);
      const ready = T.placed[t.from] && T.placed[t.to];
      return `<div class="mtl ${on ? 'on' : ready ? '' : 'locked'}" data-thread="${t.id}"><span class="ti">${NODES[t.from].icon}<i>➜</i>${NODES[t.to].icon}</span> <b>${t.name}</b> <span class="tr">${on ? '✔' : `✨${t.cost}`}</span></div>`;
    }).join('')}`;
    L.querySelectorAll('[data-drag]').forEach((d) => d.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/node', d.dataset.drag)));
  }

  // 실은 굽은 화살표 + 실이 나르는 것이 흐른다. 구조가 바뀔 때만 다시 그린다(흐름이 끊기지 않게).
  renderGraph(force) {
    const g = this.g;
    const T = g.threads;
    const P = T.placed;
    const key = `${JSON.stringify(P)}|${T.list.map((t) => t.id + JSON.stringify(t.dials)).join(',')}|${JSON.stringify(this.sel)}|${this.pulse && this.pulse.until > performance.now() ? this.pulse.id : ''}`;
    if (!force && key === this.graphKey) return;
    this.graphKey = key;
    const links = [];
    const pairN = {};
    for (const t of T.list) {
      const d = THREAD[t.id];
      const a = P[d.from];
      const b = P[d.to];
      if (!a || !b) continue;
      const pk = [d.from, d.to].sort().join('|');
      const i = (pairN[pk] = (pairN[pk] || 0) + 1) - 1;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L;
      const ny = dx / L;
      const bend = (i % 2 ? -1 : 1) * (28 + Math.floor(i / 2) * 30) * (d.from < d.to ? 1 : -1);
      const mx = (a.x + b.x) / 2 + nx * bend;
      const my = (a.y + b.y) / 2 + ny * bend;
      const sa = this.edge(a, mx, my);
      const sb = this.edge(b, mx, my);
      const heavy = this.heat(t);
      const sel = this.sel?.kind === 'thread' && this.sel.id === t.id;
      const pulse = this.pulse && this.pulse.id === t.id && this.pulse.until > performance.now();
      const lx = 0.25 * sa.x + 0.5 * mx + 0.25 * sb.x;
      const ly = 0.25 * sa.y + 0.5 * my + 0.25 * sb.y;
      const path = `M${sa.x},${sa.y} Q${mx},${my} ${sb.x},${sb.y}`;
      const col = heavy ? '#ff8a7a' : d.color || '#ffd98a';
      // 흐름: 다이얼 합이 클수록 많이·빨리
      const sum = (d.dials || []).reduce((s, x) => s + t.dials[x.k], 0);
      const n = Math.max(1, Math.min(6, 1 + sum));
      const dur = Math.max(1.6, 4 - sum * 0.35);
      const flows = Array.from({ length: n }, (_, k) => `<text class="flow" font-size="18">${d.flow || '•'}<animateMotion dur="${dur}s" begin="${(-k * dur) / n}s" repeatCount="indefinite" path="${path}"/></text>`).join('');
      const pips = (d.dials || []).map((x) => `${'●'.repeat(t.dials[x.k])}${'○'.repeat(x.max - t.dials[x.k])}`).join(' ');
      links.push(`<g class="link ${sel ? 'sel' : ''} ${pulse ? 'pulse' : ''}" data-thread="${t.id}">
        <path d="${path}" class="hit"/>
        <path d="${path}" class="ln" style="stroke:${col};stroke-width:${3 + (heavy ? 1.5 : 0) + (sel ? 1 : 0)}" marker-end="url(#${heavy ? 'arr20r' : 'arr20'})"/>
        <g class="flows" transform="translate(-9,6)">${flows}</g>
        <text x="${lx}" y="${ly - 10}" class="lt">${esc(d.name)}</text>
        ${pips ? `<text x="${lx}" y="${ly + 8}" class="lp" style="fill:${col}">${pips}</text>` : ''}
      </g>`);
    }
    // 결과 연결(만질 수 없음): 시민 → 유랑자
    if (P.citizens && P.vagrants) {
      const a = P.citizens;
      const b = P.vagrants;
      const sa = this.edge(a, b.x, b.y);
      const sb = this.edge(b, a.x, a.y);
      links.push(`<g class="link result"><path d="M${sa.x},${sa.y} L${sb.x},${sb.y}" class="ln res"/><text x="${(sa.x + sb.x) / 2}" y="${(sa.y + sb.y) / 2 - 6}" class="lt res">😠 → 🎒</text></g>`);
    }
    this.$('links').innerHTML = links.join('');
    this.$('nodes').innerHTML = Object.entries(P).map(([id, q]) => {
      const nd = NODES[id];
      const sel = (this.sel?.kind === 'node' && this.sel.id === id) || (this.sel?.kind === 'pick' && (this.sel.a === id || this.sel.b === id));
      return `<g class="node ${nd.untouchable ? 'untouch' : ''} ${sel ? 'sel' : ''}" data-node="${id}" transform="translate(${q.x},${q.y})">
        <circle r="${R + 8}" class="halo"/>
        <circle r="${R}" class="body"/>
        <text y="-6" class="ic">${nd.icon}</text>
        <text y="16" class="nm">${esc(nd.name)}</text>
        <text y="${R + 20}" class="st" data-st="${id}">${esc(this.nodeStat(id))}</text>
      </g>`;
    }).join('');
  }

  renderNodesText() {
    for (const id of Object.keys(this.g.threads.placed)) {
      const t = this.svg.querySelector(`[data-st="${id}"]`);
      if (t) t.textContent = this.nodeStat(id);
    }
  }

  edge(a, tx, ty) {
    const dx = tx - a.x;
    const dy = ty - a.y;
    const L = Math.hypot(dx, dy) || 1;
    return { x: a.x + (dx / L) * (R + 9), y: a.y + (dy / L) * (R + 9) };
  }

  // 반감을 크게 부르는 실은 붉게
  heat(t) {
    if (t.id === 'tax') return t.dials.head + t.dials.income >= 5 || this.g.threads.levyRecent > 0;
    if (t.id === 'tradeTax') return t.dials.rate >= 3;
    return false;
  }

  // 노드 아래 한 줄(아이콘 + 숫자)
  nodeStat(id) {
    const g = this.g;
    const s = g.people.summary();
    const m = g.manor;
    const M = g.market;
    switch (id) {
      case 'manor': return `💰${Math.floor(g.treasury)}  ❤${m ? Math.ceil(m.hp) : 0}`;
      case 'citizens': return `👥${s.pop}  😠${Math.round(s.resent)}  🍞✕${s.hungry}`;
      case 'farms': return `🌾${g.count('farm')}  🍞${Math.floor(M.stock.food)}·${M.price.food.toFixed(1)}`;
      case 'works': return `🪵${Math.floor(M.stock.wood)}·${M.price.wood.toFixed(1)}  🪨${Math.floor(M.stock.stone)}·${M.price.stone.toFixed(1)}`;
      case 'church': return g.get('church') ? `⛪💰${Math.floor(g.churchPurse)}` : '🏗 공사 중';
      case 'shop': return g.get('shop') ? (M.merchant ? `⚖ ${M.merchant.name}` : '⚖ 상인 없음') : '🏗 공사 중';
      case 'guards': return `🛡${s.jobs.guard || 0}명`;
      case 'walls': { const F = g.fence; return F.segs.length ? `🚧${F.segs.filter((q) => q.built && q.hp > 0).length}/${F.segs.length}` : '🚧 없음'; }
      case 'tower': { const t = g.buildings.find((b) => b.type === 'tower'); return t ? (t.done ? `🗼❤${Math.ceil(t.hp)}` : `🏗${Math.round(t.progress * 100)}%`) : ''; }
      case 'beasts': return `🐺${g.wild.wolves.length}  🕳${g.wild.dens.length}`;
      case 'vagrants': return `🎒${g.wild.vagrantCount()}  🗡${g.wild.banditCount()}`;
      default: return '';
    }
  }

  // ---------- 오른쪽 판 ----------
  costChips(d) {
    return `<span class="chip faithc" title="잇는 값(영력)">✨${d.cost}</span><span class="chip" title="새벽마다 유지비(영력)">🧵${this.g.threads.upkeepOf(d.id)}/일</span>`;
  }

  threadHead(d) {
    return `<div class="thead"><span class="big">${NODES[d.from].icon}</span><span class="arrow" style="color:${d.color}">─${d.flow}➜</span><span class="big">${NODES[d.to].icon}</span><b>${d.name}</b></div>`;
  }

  renderSide() {
    const g = this.g;
    const T = g.threads;
    const S = this.$('side');
    const sel = this.sel;
    if (!sel) {
      S.innerHTML = `<div class="mlt">이렇게 씁니다</div>
        <div class="steps">
          <div class="step"><span class="n">1</span><span class="big">📥</span><div><b>노드 올리기</b><div class="muted small">왼쪽 목록에서 끌어 놓기 · ✨영력</div></div></div>
          <div class="step"><span class="n">2</span><span class="big">🖱</span><div><b>오른쪽 버튼으로 끌어 잇기</b><div class="muted small">노드 → 노드 · ✨영력 + 🧵새벽 유지비</div></div></div>
          <div class="step"><span class="n">3</span><span class="big">🎛</span><div><b>다이얼 돌리기</b><div class="muted small">실을 눌러서 · 공짜 · 바로 반영</div></div></div>
        </div>
        <div class="note">🚫 잇지 않으면 그 관계는 없습니다<br><span class="muted small">예: 세금 실이 없으면 💰 금고가 비어 있음</span></div>`;
      return;
    }
    if (sel.kind === 'pick') {
      const opts = T.between(sel.a, sel.b);
      if (!opts.length) { S.innerHTML = `<div class="mlt">${NODES[sel.a].icon} ${NODES[sel.a].name} ─ ${NODES[sel.b].icon} ${NODES[sel.b].name}</div><div class="note">🚫 이 둘 사이에는 이을 실이 없습니다</div>`; return; }
      S.innerHTML = `<div class="mlt">이을 수 있는 실</div>${opts.map((d) => {
        const can = T.canConnect(d.id);
        const on = T.has(d.id);
        return `<div class="card">${this.threadHead(d)}
          <div class="fxs">${(d.fx || []).map(fxChip).join('')}</div>
          <div class="row">${this.costChips(d)}${on ? '<span class="chip ok">✔ 이어짐</span>' : `<button class="btn small ${can.ok ? 'primary' : ''}" data-a="connect" data-id="${d.id}" ${can.ok ? '' : 'disabled'}>🧵 잇기</button>`}</div>
          ${!on && !can.ok ? `<div class="muted small">⚠ ${esc(can.why)}</div>` : ''}
          <details><summary class="muted small">자세히</summary><div class="small">${esc(d.does)}</div><div class="muted small">🚫 안 이으면: ${esc(d.none)}</div></details></div>`;
      }).join('')}`;
      return;
    }
    if (sel.kind === 'thread') {
      const d = THREAD[sel.id];
      const t = T.get(sel.id);
      if (!t) {
        const can = T.canConnect(sel.id);
        const missing = [d.from, d.to].filter((n) => !T.isPlaced(n));
        S.innerHTML = `<div class="card">${this.threadHead(d)}<div class="fxs">${(d.fx || []).map(fxChip).join('')}</div>
          <div class="row">${this.costChips(d)}<button class="btn small ${can.ok || missing.length ? 'primary' : ''}" data-a="connect" data-id="${d.id}">🧵 잇기${missing.length ? `(${missing.map((n) => NODES[n].icon).join('')} 같이 올림)` : ''}</button></div>
          ${!can.ok && !missing.length ? `<div class="muted small">⚠ ${esc(can.why)}</div>` : ''}
          <details><summary class="muted small">자세히</summary><div class="small">${esc(d.does)}</div><div class="muted small">🚫 안 이으면: ${esc(d.none)}</div></details></div>`;
        return;
      }
      S.innerHTML = `<div class="card on">${this.threadHead(d)}
        <div class="fxs">${(d.fx || []).map(fxChip).join('')}</div>
        ${(d.dials || []).map((x) => `<div class="dial"><div class="dn">🎛 <b>${x.name}</b></div>
          <div class="seg">${Array.from({ length: x.max + 1 }, (_, v) => `<button class="${t.dials[x.k] === v ? 'on' : ''}" data-a="dial" data-id="${d.id}" data-k="${x.k}" data-v="${v}">${v}</button>`).join('')}</div>
          <div class="dtx">${esc(x.text(t.dials[x.k]))}</div></div>`).join('')}
        ${d.button ? `<div class="dial"><button class="btn small warnb" data-a="press" data-id="${d.id}" data-k="${d.button.k}">⚡ ${d.button.name}</button><div class="muted small">💰 금고 바로 + · 😠 반감 +${12 + 6 * T.levyRecent}</div></div>` : ''}
        <div class="live">${this.threadEffect(d.id)}</div>
        <div class="row"><span class="chip">🧵${T.upkeepOf(d.id)}/일</span><button class="btn small" data-a="cut" data-id="${d.id}">✂ 끊기</button></div></div>`;
      return;
    }
    if (sel.kind === 'node') {
      const n = NODES[sel.id];
      const tiles = this.nodeTiles(sel.id);
      const linked = T.list.filter((t) => THREAD[t.id].from === sel.id || THREAD[t.id].to === sel.id);
      const could = THREADS.filter((d) => (d.from === sel.id || d.to === sel.id) && !T.has(d.id));
      S.innerHTML = `<div class="mlt"><span class="big">${n.icon}</span> ${n.name} <span class="muted small">${n.kind}</span></div>
        <div class="muted small">${esc(n.desc)}</div>
        ${tiles ? `<div class="tiles">${tiles}</div>` : ''}
        ${n.build && g.buildings.find((x) => x.type === n.build) ? `<button class="btn small" data-a="look" data-b="${n.build}">🔍 마을에서 보기</button>` : ''}
        <div class="mlt">🧵 이어진 실</div>${linked.map((t) => { const d = THREAD[t.id]; return `<div class="mtl on" data-thread="${t.id}"><span class="ti">${NODES[d.from].icon}<i>➜</i>${NODES[d.to].icon}</span> <b>${d.name}</b> <span class="tr">${(d.dials || []).map((x) => t.dials[x.k]).join('·')}</span></div>`; }).join('') || '<div class="muted small">없음</div>'}
        ${could.length ? `<div class="mlt">➕ 이을 수 있는 실</div>${could.map((d) => `<div class="mtl ${T.isPlaced(d.from) && T.isPlaced(d.to) ? '' : 'locked'}" data-thread="${d.id}"><span class="ti">${NODES[d.from].icon}<i>➜</i>${NODES[d.to].icon}</span> <b>${d.name}</b> <span class="tr">✨${d.cost}</span></div>`).join('')}` : ''}`;
    }
  }

  // 노드 숫자 타일
  nodeTiles(id) {
    const g = this.g;
    const s = g.people.summary();
    const M = g.market;
    const tile = (icon, v, label, cls = '') => `<div class="tile ${cls}"><span class="ti">${icon}</span><b>${v}</b><span class="tl">${label}</span></div>`;
    if (id === 'citizens') {
      return tile('👥', s.pop, '사람') + tile('💰', s.wallet.toFixed(0), '평균 지갑') + tile('😠', Math.round(s.resent), '반감', s.resent >= 50 ? 'bad' : '')
        + tile('🍞', s.hungry, '어제 굶음', s.hungry ? 'bad' : '') + tile('🏠', s.homeless, '집 없음', s.homeless ? 'bad' : '') + tile('🛏', g.people.beds(), '빈 잠자리')
        + `<div class="jobs">${Object.entries(s.jobs).map(([k, v]) => `<span class="chip">${JOBS[k]?.icon || ''}${v}</span>`).join('')}</div>`;
    }
    if (id === 'manor') return tile('💰', Math.floor(g.treasury), '금고') + tile('❤', Math.ceil(g.manor.hp), '체력') + tile('📥', Math.round(g.people.taxToday || 0), '어제 세금');
    if (id === 'farms') return tile('🌾', g.count('farm'), '밭') + tile('🧑‍🌾', s.jobs.farm || 0, '농부') + tile('🍞', Math.floor(M.stock.food), '장터') + tile('💲', M.price.food.toFixed(1), '값');
    if (id === 'works') return tile('🪓', s.jobs.wood || 0, '나무꾼') + tile('⛏', s.jobs.stone || 0, '석공') + tile('🪵', Math.floor(M.stock.wood), `값 ${M.price.wood.toFixed(1)}`) + tile('🪨', Math.floor(M.stock.stone), `값 ${M.price.stone.toFixed(1)}`);
    if (id === 'beasts') return tile('🐺', g.wild.wolves.length, '늑대') + tile('🕳', g.wild.dens.length, '굴') + tile('✕', g.stats.wolvesKilled, '잡음');
    if (id === 'vagrants') return tile('🎒', g.wild.vagrantCount(), '유랑자') + tile('🗡', g.wild.banditCount(), '산적') + tile('🏕', g.wild.settlers, '바깥 정착') + tile('↩', g.stats.returned, '돌아옴');
    if (id === 'guards') return tile('🛡', s.jobs.guard || 0, '경비병') + tile('💰', (s.jobs.guard || 0) * 4, '하루 봉급');
    if (id === 'walls') { const F = g.fence; return tile('🚧', F.segs.filter((q) => q.built && q.hp > 0).length, '선 칸') + tile('🧱', F.segs.length, '전체') + tile('💥', F.segs.filter((q) => q.built && q.hp <= 0).length, '부서짐', 'bad') + tile('⭕', F.r || 0, '반지름'); }
    if (id === 'church') return tile('⛪', g.get('church') ? '✔' : '🏗', '교회') + tile('💰', Math.floor(g.churchPurse), '헌금');
    if (id === 'shop') return tile('⚖', M.merchant ? M.merchant.name : '-', '상인');
    if (id === 'tower') { const t = g.buildings.find((b) => b.type === 'tower'); return t ? tile('🗼', t.done ? '✔' : `${Math.round(t.progress * 100)}%`, '망루') : ''; }
    return '';
  }

  // 실이 지금 하고 있는 일(아이콘 + 숫자)
  threadEffect(id) {
    const g = this.g;
    const P = g.people;
    const j = P.summary().jobs;
    switch (id) {
      case 'tax': return `📥 어제 💰${Math.round(P.taxToday || 0)} · 금고 💰${Math.floor(g.treasury)}`;
      case 'ration': return `🍞 오늘 ${P.mealUse.ration}끼 · 모두 ${g.stats.rations}끼`;
      case 'relief': return `🍞 오늘 ${P.mealUse.relief}끼 · ⛪💰${Math.floor(g.churchPurse)}`;
      case 'pray': return `✨ 오늘 +${(g.threads.prayToday || 0).toFixed(1)}`;
      case 'tradeTax': return `💰 모두 ${Math.round(g.stats.tradeTax)}`;
      case 'bounty': return `🐺✕${g.stats.wolvesKilled} · 🏹${j.hunt || 0}명`;
      case 'farmFirst': case 'gatherFirst': return `🌾${j.farm || 0} · 🪓${j.wood || 0} · ⛏${j.stone || 0}`;
      case 'guard': return `🛡${j.guard || 0}명 · 💰−${(j.guard || 0) * 4}/일`;
      case 'fence': { const F = g.fence; return `🚧 ${F.segs.filter((q) => q.built && q.hp > 0).length}/${F.segs.length}칸 · ⭕${FENCE_R[T_dial(g)] || 0}`; }
      default: return '';
    }
  }
}

function T_dial(g) { return g.threads.dial('fence', 'size'); }
void GOODS;
