import * as sfx from '../game/sfx.js';
import { Z } from './content24.js';

// P24 화면 위 도구: 원형 선택 메뉴(건설·명령)와 원형 다이얼(깃발 수). 색은 style24.css의 팔레트(--p24-*)를 함께 쓴다.
const NS = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const deg = Math.PI / 180;

// ---------- 원형 선택 메뉴 ----------
// 항목 N개 = 원을 같은 각도로 N조각(가운데는 빈 구멍). 첫 항목 조각의 가운데가 12시, 나머지는 시계 방향.
// (2026-12-04 사용자: 다각형은 어색해서 원형으로.) 1개면 원 하나, 2개면 위·아래 반.
const HOLE = 26;
export class PieMenu {
  constructor(host) {
    this.host = host;
    this.el = null;
  }

  get open() { return !!this.el; }

  // items: [{ icon, label, sub, warn }], onPick(i) / onCancel()
  show(x, y, items, onPick, onCancel, title = '') {
    this.close();
    const N = items.length;
    const R = N > 6 ? 132 : 112;
    const W = innerWidth, H = innerHeight;
    const cx = Math.max(R + 8, Math.min(W - R - 8, x));
    const cy = Math.max(R + 34, Math.min(H - R - 8, y));
    this.c = { x: cx, y: cy, R, N };
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'pm24');
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('transform', `translate(${cx},${cy})`);
    svg.appendChild(g);
    const back = document.createElementNS(NS, 'circle');
    back.setAttribute('r', R + 5);
    back.setAttribute('class', 'rim');
    g.appendChild(back);
    this.paths = items.map((it, i) => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', this.slice(i, N, R));
      p.setAttribute('class', `sl${it.warn ? ' warn' : ''}`);
      g.appendChild(p);
      return p;
    });
    const hole = document.createElementNS(NS, 'circle');
    hole.setAttribute('r', HOLE);
    hole.setAttribute('class', 'hole');
    g.appendChild(hole);
    const box = document.createElement('div');
    box.className = 'pm24-wrap';
    box.appendChild(svg);
    // 글자: 조각 가운데 방향, 구멍과 바깥 사이 조금 바깥쪽
    items.forEach((it, i) => {
      const a = this.mid(i);
      const r = N === 1 ? R * 0.55 : HOLE + (R - HOLE) * 0.55;
      const lx = cx + Math.cos(a) * r, ly = cy + Math.sin(a) * r;
      const d = document.createElement('div');
      d.className = `pm24-l${it.warn ? ' warn' : ''}`;
      d.style.left = `${lx}px`;
      d.style.top = `${ly}px`;
      d.innerHTML = `<b>${it.icon}</b><span>${esc(it.label)}</span>${it.sub ? `<small>${it.sub}</small>` : ''}`;
      box.appendChild(d);
    });
    if (title) {
      const t = document.createElement('div');
      t.className = 'pm24-t';
      t.style.left = `${cx}px`;
      t.style.top = `${cy - R - 20}px`;
      t.textContent = title;
      box.appendChild(t);
    }
    this.host.appendChild(box);
    this.el = box;
    this.items = items;
    this.onPick = onPick;
    this.onCancel = onCancel;
    this.hover = -1;
    this.onMove = (e) => this.setHover(this.hit(e.clientX, e.clientY));
    this.onDown = (e) => {
      e.stopPropagation();
      e.preventDefault();
      const i = this.hit(e.clientX, e.clientY);
      const pick = this.onPick, cancel = this.onCancel;
      this.close();
      if (i >= 0 && e.button === 0) pick?.(i);
      else cancel?.();
    };
    this.onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); const c = this.onCancel; this.close(); c?.(); } };
    // 캔버스보다 먼저 받는다(밖을 누르면 취소, 그 클릭은 땅에 닿지 않음)
    window.addEventListener('pointermove', this.onMove, true);
    window.addEventListener('pointerdown', this.onDown, true);
    window.addEventListener('keydown', this.onKey, true);
    return this;
  }

  // 조각 i의 가운데 방향(화면 각도, 12시 = -90°, 시계 방향으로 커짐)
  mid(i) { return (-90 + (i * 360) / this.c.N) * deg; }

  // 조각 i: 구멍(HOLE)에서 바깥(R)까지의 고리 조각
  slice(i, N, R) {
    const f = (v) => v.toFixed(2);
    if (N === 1) return `M ${-R} 0 A ${R} ${R} 0 1 1 ${R} 0 A ${R} ${R} 0 1 1 ${-R} 0 Z M ${-HOLE} 0 A ${HOLE} ${HOLE} 0 1 0 ${HOLE} 0 A ${HOLE} ${HOLE} 0 1 0 ${-HOLE} 0 Z`;
    const half = 180 / N;
    const c = -90 + (i * 360) / N;
    const a0 = (c - half) * deg, a1 = (c + half) * deg;
    const big = 2 * half > 180 ? 1 : 0;
    const P = (r, a) => `${f(Math.cos(a) * r)} ${f(Math.sin(a) * r)}`;
    return `M ${P(HOLE, a0)} L ${P(R, a0)} A ${R} ${R} 0 ${big} 1 ${P(R, a1)} L ${P(HOLE, a1)} A ${HOLE} ${HOLE} 0 ${big} 0 ${P(HOLE, a0)} Z`;
  }

  hit(x, y) {
    const { x: cx, y: cy, R, N } = this.c;
    const dx = x - cx, dy = y - cy;
    const d = Math.hypot(dx, dy);
    if (d < HOLE || d > R) return -1;
    const a = Math.atan2(dy, dx) / deg; // -180..180, 시계 방향
    const step = 360 / N;
    return Math.floor(((((a + 90 + step / 2) % 360) + 360) % 360) / step) % N;
  }

  setHover(i) {
    if (i === this.hover) return;
    this.hover = i;
    this.paths.forEach((p, k) => p.classList.toggle('on', k === i));
    this.el.querySelectorAll('.pm24-l').forEach((l, k) => l.classList.toggle('on', k === i));
  }

  close() {
    if (!this.el) return;
    window.removeEventListener('pointermove', this.onMove, true);
    window.removeEventListener('pointerdown', this.onDown, true);
    window.removeEventListener('keydown', this.onKey, true);
    this.el.remove();
    this.el = null;
  }
}

// ---------- 원형 다이얼 ----------
// 반경 250px(화면 px). 끈 거리 / 250 × 최대 = 수. 동심원(한 명 또는 5명마다)에 ±8px로 붙고,
// 끄는 동안 12px마다 틱, 동심원에 닿으면 찰칵.
export class Dial {
  constructor(host) {
    this.host = host;
    this.el = null;
  }

  // o: { max, min, start(처음 수, 화면에 보이기만), fresh(새 깃발: 최소 1), label(n) → html 한 줄 }
  show(x, y, o) {
    this.close();
    this.o = o;
    this.c = { x, y };
    const R = Z.dialR;
    const max = Math.max(0, o.max);
    this.rings = [];
    if (max > 0) {
      if (max <= 12) for (let k = 1; k <= max; k++) this.rings.push({ n: k, r: (k / max) * R });
      else { for (let k = 5; k < max; k += 5) this.rings.push({ n: k, r: (k / max) * R }); this.rings.push({ n: max, r: R }); }
    }
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'dial24');
    svg.setAttribute('width', innerWidth);
    svg.setAttribute('height', innerHeight);
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('transform', `translate(${x},${y})`);
    svg.appendChild(g);
    const disc = document.createElementNS(NS, 'circle');
    disc.setAttribute('r', R);
    disc.setAttribute('class', 'disc');
    g.appendChild(disc);
    this.ringEls = this.rings.map((q) => {
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('r', q.r.toFixed(1));
      c.setAttribute('class', `ring${q.n <= (o.min || 0) ? ' lock' : ''}`);
      g.appendChild(c);
      return c;
    });
    this.line = document.createElementNS(NS, 'line');
    this.line.setAttribute('class', 'arm');
    g.appendChild(this.line);
    this.dot = document.createElementNS(NS, 'circle');
    this.dot.setAttribute('r', 7);
    this.dot.setAttribute('class', 'dot');
    g.appendChild(this.dot);
    const box = document.createElement('div');
    box.className = 'dial24-wrap';
    box.appendChild(svg);
    this.num = document.createElement('div');
    this.num.className = 'dial24-n';
    this.num.style.left = `${x}px`;
    this.num.style.top = `${y - 46}px`;
    box.appendChild(this.num);
    this.host.appendChild(box);
    this.el = box;
    this.lastTick = { x, y, t: 0 };
    this.snapRing = -1;
    this.value = -1;
    this.move(x, y);
    // start: 아직 끌지 않았을 때 지금 수를 보여 준다(P25: 마우스 자리에 바로 열 때)
    if (o.start != null && max > 0) {
      const s = Math.max(0, Math.min(max, o.start));
      this.ringEls.forEach((c, i) => c.classList.toggle('on', this.rings[i].n <= s && this.rings[i].n > (o.min || 0)));
      this.num.innerHTML = `<b>${s}/${max}</b><span>지금 · 바깥으로 끌어 바꾸기</span>`;
      this.value = -1;
    }
    return this;
  }

  move(px, py) {
    const { x, y } = this.c;
    const o = this.o;
    const R = Z.dialR;
    const dx = px - x, dy = py - y;
    let d = Math.min(R, Math.hypot(dx, dy));
    const max = Math.max(0, o.max);
    // 스냅: 가장 가까운 동심원이 ±8px 안이면 붙는다
    let snap = -1;
    let bd = 8;
    this.rings.forEach((q, i) => { const k = Math.abs(q.r - d); if (k <= bd) { bd = k; snap = i; } });
    if (snap >= 0) d = this.rings[snap].r;
    let n = max ? Math.round((d / R) * max) : 0;
    if (snap >= 0) n = this.rings[snap].n;
    n = Math.max(o.min || 0, Math.min(max, n));
    if (o.fresh && max > 0) n = Math.max(1, n);
    // 소리
    const now = performance.now();
    if (snap >= 0 && snap !== this.snapRing) sfx.clack();
    else if (Math.hypot(px - this.lastTick.x, py - this.lastTick.y) >= 12 && now - this.lastTick.t >= 40) { sfx.tick(); this.lastTick = { x: px, y: py, t: now }; }
    this.snapRing = snap;
    // 그림
    const a = Math.atan2(dy, dx);
    const showR = max ? (n / max) * R : 0;
    const ex = Math.cos(a) * (Math.hypot(dx, dy) < 1 ? 0 : showR), ey = Math.sin(a) * (Math.hypot(dx, dy) < 1 ? 0 : showR);
    this.dot.setAttribute('cx', ex.toFixed(1));
    this.dot.setAttribute('cy', ey.toFixed(1));
    this.line.setAttribute('x2', ex.toFixed(1));
    this.line.setAttribute('y2', ey.toFixed(1));
    this.ringEls.forEach((c, i) => { c.classList.toggle('on', this.rings[i].n <= n && this.rings[i].n > (o.min || 0)); c.classList.toggle('snap', i === snap); });
    if (n !== this.value) {
      this.value = n;
      this.num.innerHTML = `<b>${n}/${max}</b>${o.label ? `<span>${o.label(n)}</span>` : ''}`;
    }
    return n;
  }

  close() {
    if (!this.el) return;
    this.el.remove();
    this.el = null;
  }
}
