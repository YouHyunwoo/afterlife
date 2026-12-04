import { W, H, idx } from './gen23.js';
import { CLS, TRAIT, POLICY, PRICE, CARRY, ROLE } from './delve23.js';
const TAG = { warrior: '⚔ 화력', knight: '🛡 마물 끌기', archer: '🔍 함정 찾기 · 멀리 봄', priest: '✚ 치유 · 저주 알아봄' };
import { saveRun } from '../storage.js';
import { postRun, runId } from '../recorder.js';

// P23 화면: 위에서 본 칸 지도(따라가기 · 층 전체), 왼쪽 공략대, 오른쪽 대장 생각, 아래 소식, 길드(원정 준비) 판.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KIND_COLOR = { explore: '#7fe9ff', chest: '#ffd36a', shrine: '#d8a8ff', rest: '#8affa0', stairs: '#ffffff', fight: '#ff7b5a', boss: '#ff5050', retreat: '#c0c8d8' };
const TP = 8; // 바닥 그림 한 칸 = 8px(키울 때 픽셀 그대로)

export class UI23 {
  constructor(g) {
    this.g = g;
    this.root = g.root;
    this.root.innerHTML = `
      <div class="d23">
        <canvas class="d23cv"></canvas>
        <div class="d23top"></div>
        <div class="d23party"></div>
        <div class="d23think"></div>
        <div class="d23news"></div>
        <div class="d23hint">Tab 층 전체 · 1·2 층 바꿔 보기 · Space 멈춤 · 소식을 누르면 그 자리로</div>
      </div>`;
    this.el = (c) => this.root.querySelector(c);
    this.cv = this.el('.d23cv');
    this.x = this.cv.getContext('2d');
    this.cam = { x: W / 2, y: H / 2, s: 14 };
    this.overview = false;
    this.viewF = 0;
    this.base = g.floors.map((F) => this.paintBase(F));
    this.fog = document.createElement('canvas');
    this.fog.width = W; this.fog.height = H;
    this.fx = this.fog.getContext('2d');
    this.fogImg = this.fx.createImageData(W, H);
    this.uiT = 0;
    this.bind();
    this.refresh();
  }

  // ---------- 바닥 그림(층마다 한 번) ----------
  paintBase(F) {
    const c = document.createElement('canvas');
    c.width = W * TP; c.height = H * TP;
    const x = c.getContext('2d');
    let s = 99 + F.f * 31;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const pal = F.f === 0 ? { room: [58, 52, 72], corr: [48, 43, 58], wall: [22, 19, 30], edge: [88, 78, 104] } : { room: [52, 60, 74], corr: [42, 48, 60], wall: [17, 20, 28], edge: [76, 90, 112] };
    const rgb = (a, k) => `rgb(${Math.round(a[0] * k)},${Math.round(a[1] * k)},${Math.round(a[2] * k)})`;
    for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
      const t = F.tiles[idx(tx, ty)];
      if (t) {
        const p = t === 1 ? pal.room : pal.corr;
        x.fillStyle = rgb(p, 1); x.fillRect(tx * TP, ty * TP, TP, TP);
        // 돌바닥 무늬
        for (let k = 0; k < 3; k++) { x.fillStyle = rgb(p, 0.82 + rnd() * 0.3); x.fillRect(tx * TP + Math.floor(rnd() * 7), ty * TP + Math.floor(rnd() * 7), 2, 1); }
        x.fillStyle = rgb(p, 0.86); x.fillRect(tx * TP, ty * TP + TP - 1, TP, 1); x.fillRect(tx * TP + TP - 1, ty * TP, 1, TP);
      } else {
        // 바닥과 닿은 벽만 그린다(나머지는 어둠)
        let near = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = tx + dx, ny = ty + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < H && F.tiles[idx(nx, ny)]) near = true; }
        x.fillStyle = near ? rgb(pal.wall, 1.6) : rgb(pal.wall, 1);
        x.fillRect(tx * TP, ty * TP, TP, TP);
        if (near && ty + 1 < H && F.tiles[idx(tx, ty + 1)]) { x.fillStyle = rgb(pal.edge, 1); x.fillRect(tx * TP, ty * TP + TP - 2, TP, 2); }
      }
    }
    return c;
  }

  bind() {
    this.onKey = (e) => {
      const g = this.g;
      if (e.target.closest?.('input,textarea')) return;
      if (e.key === 'Tab') { e.preventDefault(); this.overview = !this.overview; this.refresh(); }
      else if (e.key === ' ') { e.preventDefault(); if (g.state === 'delve') { g.paused = !g.paused; this.refresh(); } }
      else if (e.key >= '1' && e.key <= String(g.floors.length)) { this.viewF = Number(e.key) - 1; this.peek = this.viewF !== g.fi; this.refresh(); }
    };
    window.addEventListener('keydown', this.onKey);
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.resize();
    this.el('.d23top').addEventListener('click', (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      const g = this.g;
      const a = b.dataset.a;
      if (a === 'pause') g.paused = !g.paused;
      if (a.startsWith('sp')) g.speed = Number(a.slice(2));
      if (a === 'ov') this.overview = !this.overview;
      if (a.startsWith('f')) { this.viewF = Number(a.slice(1)); this.peek = this.viewF !== g.fi; }
      if (a === 'quit' && confirm('여기서 끝내고 설문으로 갈까요?')) g.finish('quit');
      this.refresh();
    });
    this.el('.d23news').addEventListener('click', (e) => {
      const r = e.target.closest('[data-n]');
      if (!r) return;
      const n = this.g.news[Number(r.dataset.n)];
      if (!n?.at) return;
      this.viewF = n.at.f; this.peek = n.at.f !== this.g.fi; this.overview = false;
      this.holdX = n.at.x + 0.5; this.holdY = n.at.y + 0.5; this.hold = 3;
      this.refresh();
    });
  }

  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.vw = this.root.clientWidth || window.innerWidth;
    this.vh = this.root.clientHeight || window.innerHeight;
    this.cv.width = Math.round(this.vw * dpr); this.cv.height = Math.round(this.vh * dpr);
    this.cv.style.width = `${this.vw}px`; this.cv.style.height = `${this.vh}px`;
  }

  // ---------- 그리기 ----------
  draw(dt) {
    const g = this.g;
    if (!this.peek) this.viewF = g.fi;
    const F = g.floors[this.viewF];
    const cur = this.viewF === g.fi && g.state === 'delve';
    // 카메라
    const guild = g.state !== 'delve';
    const sideL = 250, sideR = guild ? 470 : 330;
    const fitS = Math.min((this.vw - sideL - sideR - 20) / W, (this.vh - 110) / H);
    let tx, ty, ts;
    if (this.overview || guild || !cur) { ts = fitS; tx = W / 2; ty = H / 2; }
    else {
      ts = Math.max(fitS * 2.4, 32);
      const al = g.alive.length ? g.alive : g.party;
      tx = al.reduce((a, m) => a + m.x, 0) / al.length; ty = al.reduce((a, m) => a + m.y, 0) / al.length;
    }
    if (this.hold > 0) { this.hold -= dt; tx = this.holdX; ty = this.holdY; ts = Math.max(fitS * 2.4, 32); }
    tx -= (sideL - sideR) / 2 / ts; // 양옆 판 사이 가운데에 오게
    const k = this.snapCam ? 1 : 1 - Math.exp(-dt * 6);
    this.snapCam = false;
    this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k; this.cam.s += (ts - this.cam.s) * k;
    const x = this.x;
    const s = this.cam.s * this.dpr;
    let ox = this.cv.width / 2 - this.cam.x * s, oy = this.cv.height / 2 - this.cam.y * s;
    if (this.shake > 0) { this.shake -= dt; ox += (Math.random() - 0.5) * 12 * this.shake; oy += (Math.random() - 0.5) * 12 * this.shake; }
    this.ox = ox; this.oy = oy; this.s = s;
    const P = (px, py) => [ox + px * s, oy + py * s];
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = '#05040a'; x.fillRect(0, 0, this.cv.width, this.cv.height);
    x.imageSmoothingEnabled = false;
    x.drawImage(this.base[this.viewF], ox, oy, W * s, H * s);
    // 구조물
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const fs = Math.max(10, s * 0.8);
    for (const ft of F.feats) {
      const known = F.known[idx(ft.x, ft.y)];
      if (!known) continue;
      let ic = { exit: '🚪', up: '🔼', stairs: '🔽', chest: '📦', shrine: '⛩', rest: '🛏', altar: '' }[ft.type] ?? '';
      if (ft.type === 'trap') { if (!ft.found && !ft.hit) continue; ic = ft.hit ? '💥' : '⚠'; }
      if (!ic) continue;
      const [px, py] = P(ft.x + 0.5, ft.y + 0.5);
      x.globalAlpha = ft.used && ft.type !== 'trap' ? 0.3 : 1;
      x.font = `${fs}px sans-serif`;
      x.fillText(ic, px, py);
      if (ft.curseKnown && !ft.used) { x.font = `${fs * 0.6}px sans-serif`; x.fillText('☠', px + s * 0.4, py - s * 0.4); }
      x.globalAlpha = 1;
    }
    // 계획한 길
    if (cur && g.plan?.path?.length) {
      const L = g.leader;
      const col = KIND_COLOR[g.plan.kind] || '#fff';
      x.strokeStyle = col; x.globalAlpha = 0.75; x.lineWidth = Math.max(2, s * 0.09); x.setLineDash([s * 0.25, s * 0.2]);
      x.beginPath(); x.moveTo(...P(L.x, L.y));
      for (const j of g.plan.path) x.lineTo(...P((j % W) + 0.5, ((j / W) | 0) + 0.5));
      x.stroke(); x.setLineDash([]);
      const j = g.plan.path[g.plan.path.length - 1];
      const [px, py] = P((j % W) + 0.5, ((j / W) | 0) + 0.5);
      x.lineWidth = Math.max(2, s * 0.08);
      x.beginPath(); x.arc(px, py, s * (0.55 + 0.08 * Math.sin(g.t * 5)), 0, Math.PI * 2); x.stroke();
      x.globalAlpha = 1;
    }
    // 안개: 모름 = 검정, 밝혔음 = 어둡게, 지금 보임 = 그대로
    const D = this.fogImg.data;
    for (let i = 0; i < W * H; i++) {
      const kn = F.known[i], v = cur && F.vis[i];
      D[i * 4] = 4; D[i * 4 + 1] = 3; D[i * 4 + 2] = 10;
      D[i * 4 + 3] = !kn ? 255 : v ? 0 : g.state === 'delve' ? 150 : 95; // 길드 지도는 덜 어둡게
    }
    this.fx.putImageData(this.fogImg, 0, 0);
    x.drawImage(this.fog, ox, oy, W * s, H * s);
    // 마물(지금 보이는 것만)
    if (cur) {
      for (const m of F.mons) {
        if (!m.alive || !F.vis[idx(Math.floor(m.x), Math.floor(m.y))]) continue;
        const big = m.d.guard ? 1.5 : 1;
        const [px, py] = P(m.x, m.y);
        x.fillStyle = m.aggro ? 'rgba(200,40,40,0.55)' : 'rgba(120,30,30,0.45)';
        x.beginPath(); x.arc(px, py, s * 0.42 * big, 0, Math.PI * 2); x.fill();
        x.font = `${s * 0.7 * big}px sans-serif`; x.fillText(m.d.icon, px, py + s * 0.03);
        if (m.hp < m.max || m.aggro) this.bar(px, py - s * 0.62 * big, s * 0.9 * big, m.hp / m.max, '#ff5a4a');
      }
    } else if (g.state !== 'delve' || this.overview) {
      // 길드 지도: 본 적 있는 보스만 표시
      for (const m of F.mons) {
        if (!m.alive || !m.d.guard || !m.spotted) continue;
        const [px, py] = P(m.x, m.y);
        x.font = `${s * 1.2}px sans-serif`; x.globalAlpha = 0.8; x.fillText(m.d.icon, px, py); x.globalAlpha = 1;
      }
    }
    // 공략대
    if (cur) {
      const L = g.leader;
      for (const m of g.party) {
        const c = CLS[m.cls];
        const [px, py] = P(m.x, m.y);
        x.fillStyle = m.down ? '#555a66' : c.color;
        x.strokeStyle = m === L ? '#ffd36a' : '#0b0b12';
        x.lineWidth = m === L ? Math.max(2, s * 0.1) : Math.max(1, s * 0.06);
        x.beginPath(); x.arc(px, py, s * 0.36, 0, Math.PI * 2); x.fill(); x.stroke();
        x.font = `${s * 0.42}px sans-serif`; x.fillStyle = '#10131c';
        x.fillText(m.down ? '💤' : c.icon, px, py + s * 0.02);
        if (m === L) { x.font = `${s * 0.42}px sans-serif`; x.fillText('👑', px, py - s * 0.6); }
        if (!m.down) this.bar(px, py + s * 0.55, s * 0.8, m.hp / m.maxHp, '#5ad06a');
        if (s > 30) { x.font = `${Math.max(10, s * 0.3)}px sans-serif`; x.fillStyle = '#e8ecf4'; x.fillText(m.name, px, py + s * 0.85); }
      }
      // 효과
      for (const f of g.fx) {
        const a = Math.max(0, f.t / f.dur);
        if (f.type === 'shot') {
          x.strokeStyle = f.color; x.globalAlpha = a; x.lineWidth = Math.max(1.5, s * 0.06);
          x.beginPath(); x.moveTo(...P(f.x0, f.y0)); x.lineTo(...P(f.x1, f.y1)); x.stroke(); x.globalAlpha = 1;
        } else if (f.type === 'text') {
          const [px, py] = P(f.x, f.y - (1 - a) * 0.8);
          x.globalAlpha = Math.min(1, a * 2); x.font = `bold ${Math.max(11, s * 0.36)}px sans-serif`; x.fillStyle = f.color;
          x.fillText(f.text, px, py); x.globalAlpha = 1;
        }
      }
      // 말풍선
      this.bubs = [];
      for (const m of g.party) if (m.bub) this.bubble(m, P);
    }
    if (g.state === 'delve' && g.act && cur) {
      const L = g.leader;
      const [px, py] = P(L.x, L.y);
      const lab = { think: '🤔', open: '📦…', pray: '🙏', rest: '💤', disarm: '🔧', scroll: '📜' }[g.act.type];
      const a = g.act.t / g.act.dur;
      x.font = `${Math.max(12, s * 0.5)}px sans-serif`; x.fillText(lab, px + s * 0.7, py - s * 0.7);
      x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(px + s * 0.7, py - s * 0.7, s * 0.4, -Math.PI / 2, -Math.PI / 2 + a * Math.PI * 2); x.stroke();
    }
    this.uiT -= dt;
    if (this.uiT <= 0) { this.uiT = 0.2; this.renderParty(); this.renderThink(); this.renderTop(); }
  }

  bar(px, py, w, f, col) {
    const x = this.x; const h = Math.max(3, this.s * 0.08);
    x.fillStyle = 'rgba(0,0,0,0.7)'; x.fillRect(px - w / 2 - 1, py - 1, w + 2, h + 2);
    x.fillStyle = col; x.fillRect(px - w / 2, py, w * Math.max(0, Math.min(1, f)), h);
  }

  bubble(m, P) {
    const x = this.x; const s = this.s;
    const [px, py] = P(m.x, m.y);
    const a = Math.min(1, m.bub.t / 0.3);
    x.globalAlpha = a;
    const fz = Math.max(12, Math.min(15, s * 0.38)) * this.dpr;
    x.font = `${fz}px sans-serif`;
    const tw = x.measureText(m.bub.text).width;
    const bx = px - tw / 2 - 8;
    let by = py - s * 0.95 - fz - 10;
    // 겹치면 위로 올린다
    const bw = tw + 16, bh = fz + 10;
    for (let k = 0; k < 6; k++) {
      const hit = this.bubs.find((b) => bx < b.x + b.w && b.x < bx + bw && by < b.y + b.h + 3 && b.y < by + bh + 3);
      if (!hit) break;
      by = hit.y - bh - 4;
    }
    this.bubs.push({ x: bx, y: by, w: bw, h: bh });
    x.fillStyle = 'rgba(250,248,240,0.95)'; x.strokeStyle = 'rgba(0,0,0,0.6)'; x.lineWidth = 1;
    x.beginPath(); x.roundRect(bx, by, tw + 16, fz + 10, 6); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(px - 5, by + fz + 10); x.lineTo(px, Math.max(by + fz + 16, py - s * 0.45)); x.lineTo(px + 5, by + fz + 10); x.fill();
    x.fillStyle = '#1a1a22'; x.fillText(m.bub.text, px, by + (fz + 10) / 2 + 1);
    x.globalAlpha = 1;
  }

  // ---------- 판 ----------
  refresh() { this.renderTop(); this.renderParty(); this.renderThink(); this.renderNews(); }

  renderTop() {
    const g = this.g;
    const t = Math.round(g.exp ? g.t - g.exp.start : 0);
    const fl = g.floors.map((_, i) => `<button class="btn sm ${this.viewF === i ? 'on' : ''}" data-a="f${i}">${i + 1}층${g.state === 'delve' && g.fi === i ? ' ●' : ''}</button>`).join('');
    this.el('.d23top').innerHTML = `
      <b>🌀 고블린 굴</b>
      <span>${g.state === 'delve' ? `${g.exp.n}번째 원정 · ${g.fi + 1}/${g.floors.length}층 · ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : `🏰 길드 · 원정 ${g.expeds.length}번 다녀옴`}</span>
      ${fl}
      ${g.state === 'delve' ? `<button class="btn sm" data-a="pause">${g.paused ? '▶ 계속' : '⏸ 멈춤'}</button>
      ${[1, 2, 4].map((v) => `<button class="btn sm ${g.speed === v ? 'on' : ''}" data-a="sp${v}">×${v}</button>`).join('')}
      <button class="btn sm ${this.overview ? 'on' : ''}" data-a="ov">🗺 층 전체(Tab)</button>` : ''}
      <button class="btn sm" data-a="quit">끝내고 설문</button>`;
  }

  renderParty() {
    const g = this.g;
    const el = this.el('.d23party');
    if (g.state !== 'delve') { el.style.display = 'none'; return; }
    el.style.display = '';
    const e = g.exp;
    const L = g.leader;
    const rows = g.party.map((m) => {
      const c = CLS[m.cls];
      const f = m.hp / m.maxHp;
      return `<div class="pm ${m.down ? 'down' : ''}">
        <div class="pn"><span class="ci" style="background:${c.color}">${c.icon}</span><b>${m.name}</b>${m === L ? ' 👑' : ''} <span class="muted">${c.name} · ${TRAIT[m.trait].name}</span></div>
        <div class="role" title="${ROLE[m.cls]}">${TAG[m.cls]}${m.backing ? ' · ↩ 뒤로 빠지는 중' : ''}</div>
        <div class="hp"><i style="width:${Math.round(f * 100)}%;background:${f < 0.35 ? '#e05a4a' : '#5ad06a'}"></i><span>${m.down ? '💤 쓰러짐(업혀 감)' : `${Math.ceil(m.hp)}/${m.maxHp}`}</span></div>
        ${m.gear.atk || m.gear.hp ? `<div class="muted small">${m.gear.atk ? `🗡+${m.gear.atk} ` : ''}${m.gear.hp ? `🥋+${m.gear.hp}` : ''}</div>` : ''}
      </div>`;
    }).join('');
    const b = e.buff;
    const buffs = [b.atk > 1 ? `💪 공격 ×${b.atk.toFixed(2)}` : '', b.def < 1 ? '🛡 피해 −25%' : '', b.curse ? '☠ 저주' : ''].filter(Boolean).join(' · ');
    el.innerHTML = `<div class="h">공략대 · 방침 ${POLICY[e.policy].icon} ${POLICY[e.policy].name}</div>${rows}
      <div class="items">🧪 ${e.potion} · 📜 ${e.scroll} · 💰 ${e.gold}</div>${buffs ? `<div class="items">${buffs}</div>` : ''}`;
  }

  renderThink() {
    const g = this.g;
    const el = this.el('.d23think');
    if (g.state !== 'delve') { el.style.display = 'none'; return; }
    el.style.display = '';
    const th = g.think;
    if (!th) { el.innerHTML = '<div class="h">🧭 대장 생각</div><div class="muted">입구에서 둘러보는 중…</div>'; this.thinkRef = null; return; }
    const age = Math.round(g.t - th.t);
    if (this.thinkRef === th) { const a = el.querySelector('.age'); if (a) a.textContent = age ? `${age}초 전` : '방금'; return; }
    this.thinkRef = th;
    const L = th.leader;
    const max = Math.max(...th.cands.map((c) => Math.abs(c.score)), 1);
    const rows = th.cands.map((c, i) => {
      const chips = [...c.parts].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([t, v]) => `<span class="chip ${v > 0 ? 'p' : v < 0 ? 'n' : ''}">${v > 0 ? '+' : ''}${v} ${esc(t)}</span>`).join('');
      const w = Math.round((Math.max(0, c.score) / max) * 100);
      return `<div class="cand ${i === th.chosen ? 'pick' : ''}">
        <div class="cl"><span>${i === th.chosen ? '✔ ' : ''}${esc(c.label)}</span><b>${Math.round(c.score)}</b></div>
        <div class="sb"><i style="width:${w}%;background:${KIND_COLOR[c.kind] || '#aaa'}"></i></div>
        <div class="chips">${chips}</div></div>`;
    }).join('');
    el.innerHTML = `<div class="h">🧭 대장 생각 <span class="age muted">${age ? `${age}초 전` : '방금'}</span></div>
      <div class="who">${L.name} · ${CLS[L.cls].name} · <b>${TRAIT[L.trait].name}</b> <span class="muted">(${TRAIT[L.trait].desc})</span></div>
      ${th.flee ? '<div class="flee">⚠ 싸움 중 물러남</div>' : ''}${rows}${th.all > th.cands.length ? `<div class="muted small">그 밖의 후보 ${th.all - th.cands.length}개</div>` : ''}`;
  }

  renderNews() {
    const g = this.g;
    const el = this.el('.d23news');
    el.innerHTML = g.news.slice(0, 7).map((n, i) => `<div class="nw ${n.kind} ${n.at ? 'go' : ''}" data-n="${i}">${esc(n.text)}</div>`).join('');
  }

  // ---------- 길드(원정 준비) ----------
  openGuild(first, rec) {
    const g = this.g;
    this.overview = true; this.peek = false;
    const pct = (F) => { let a = 0, b = 0; for (let i = 0; i < W * H; i++) if (F.tiles[i]) { b++; if (F.known[i]) a++; } return Math.round((a / b) * 100); };
    const mid = g.floors[0].mons.find((m) => m.d.mid);
    const res = rec && { retreat: '🚶 걸어서 물러남', scroll: '📜 두루마리로 돌아옴', wipe: '💀 전멸(주운 것을 잃음)' }[rec.result];
    const card = (m) => {
      const c = CLS[m.cls];
      const on = g.pick.includes(m.id);
      return `<div class="rc ${on ? 'on' : ''}" data-id="${m.id}">
        <div class="pn"><span class="ci" style="background:${c.color}">${c.icon}</span><b>${m.name}</b> ${'★'.repeat(m.rank)}
          <button class="crown ${g.leaderId === m.id ? 'on' : ''}" data-lead="${m.id}" title="대장으로">👑</button></div>
        <div class="muted small">${c.name}: 체력 ${c.hp + m.gear.hp} · 공격 ${c.atk + m.gear.atk} · 시야 ${c.vision}칸${c.spot ? ' · 함정 잘 찾음' : ''}${c.heal ? ' · 치유' : ''}${c.taunt ? ' · 마물을 끎' : ''}</div>
        <div class="small role">있으면: ${ROLE[m.cls]}</div>
        <div class="small"><b>${TRAIT[m.trait].name}</b> <span class="muted">${TRAIT[m.trait].desc}</span></div>
      </div>`;
    };
    const html = `
      <h2>🏰 길드 · ${g.expeds.length + 1}번째 원정 준비</h2>
      ${first ? `<div class="intro23">
        <div>🌀 <b>고블린 굴</b>(2층). 가장 깊은 방의 👑 고블린 왕을 쓰러뜨리면 던전이 무너진다(클리어).</div>
        <div>👀 그대는 안에서 <b>지켜본다</b>. 공략대장이 방마다 갈 곳을 고르고, 오른쪽 <b>🧭 대장 생각</b>에 후보·점수·이유가 보인다.</div>
        <div>🌫 안개 3단계: 지금 보임 · 밝혔음(어둡게) · 모름(검정). 1층 🔽 계단은 🧌 중간 보스가 지킨다.</div>
        <div>🗺 물러나도 밝힌 지도는 길드에 남는다(아는 길은 빨리 지나감). 마물 절반과 중간 보스는 다시 찬다.</div>
        <div>🎛 여기서 고르는 것: 누구(2~4명) · 👑 대장(성격이 판단을 정함) · 방침 · 물약/두루마리.</div>
      </div>` : ''}
      ${rec ? `<div class="rep"><b>${rec.n}번째 원정 결과: ${res}</b> · ${rec.floorMax}층까지 · 새로 밝힌 칸 ${rec.newTiles} · 잡은 마물 ${rec.kills} · 상자 ${rec.chests} · 💰${rec.goldKept}${rec.result === 'wipe' ? `(잃음 ${rec.gold})` : ''} · 판단 ${rec.decisions}번</div>` : ''}
      <div class="gl">
        <div class="sec"><div class="h">공략대 (${g.pick.length}/4) · 카드를 눌러 넣고 빼기 · 👑 대장</div><div class="roster">${g.roster.map(card).join('')}</div></div>
        <div class="sec"><div class="h">방침</div><div class="pol">${Object.entries(POLICY).map(([k, v]) => `<button class="pb ${g.policy === k ? 'on' : ''}" data-pol="${k}">${v.icon} ${v.name}<div class="muted small">${v.desc}</div></button>`).join('')}</div></div>
        <div class="sec"><div class="h">물건 · 💰 ${g.gold}</div>
          <div class="shop">
            <div>🧪 물약 <b>${g.stock.potion}</b> <span class="muted small">(${PRICE.potion}금, 체력 35% 아래에서 +50 · 싸움 뒤 쓰러진 대원 일으킴 · 한 번에 ${CARRY.potion}개까지 · 원정마다 길드가 ${g.p.freePotions ?? 2}개 지급)</span> <button class="btn sm" data-buy="potion,-1">−</button><button class="btn sm" data-buy="potion,1">+</button></div>
            <div>📜 귀환 두루마리 <b>${g.stock.scroll}</b> <span class="muted small">(${PRICE.scroll}금, 물러날 때 바로 길드로 · 한 번에 ${CARRY.scroll}개까지)</span> <button class="btn sm" data-buy="scroll,-1">−</button><button class="btn sm" data-buy="scroll,1">+</button></div>
          </div></div>
        <div class="sec"><div class="h">🗺 길드 지도</div><div class="small">${g.floors.map((F, i) => `${i + 1}층 ${pct(F)}% 밝힘`).join(' · ')} · 🧌 중간 보스 ${mid.spotted ? (rec ? '다시 참' : '있음') : '못 봄'}</div></div>
      </div>
      <div class="actions"><button class="btn" data-a="quit">끝내고 설문</button><button class="btn primary" data-a="go" ${g.pick.length < 2 ? 'disabled' : ''}>🌀 들어가기</button></div>`;
    const m = this.openPanel(html);
    m.addEventListener('click', (e) => {
      const lead = e.target.closest('[data-lead]');
      if (lead) {
        const id = Number(lead.dataset.lead);
        g.leaderId = id;
        if (!g.pick.includes(id)) { if (g.pick.length >= 4) g.pick.pop(); g.pick.push(id); }
        this.openGuild(first, rec); return;
      }
      const rc = e.target.closest('.rc');
      if (rc) {
        const id = Number(rc.dataset.id);
        if (g.pick.includes(id)) g.pick = g.pick.filter((v) => v !== id);
        else if (g.pick.length < 4) g.pick.push(id);
        if (!g.pick.includes(g.leaderId) && g.pick.length) g.leaderId = [...g.pick].sort((a, b) => g.roster[b].rank - g.roster[a].rank)[0];
        this.openGuild(first, rec); return;
      }
      const pb = e.target.closest('[data-pol]');
      if (pb) { g.policy = pb.dataset.pol; this.openGuild(first, rec); return; }
      const by = e.target.closest('[data-buy]');
      if (by) { const [k, n] = by.dataset.buy.split(','); g.buy(k, Number(n)); this.openGuild(first, rec); return; }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'go') g.startExpedition();
      if (a === 'quit' && confirm('여기서 끝내고 설문으로 갈까요?')) g.finish('quit');
    });
    this.refresh();
  }

  openPanel(html) {
    this.closeModal();
    const p = document.createElement('div');
    p.className = 'd23guild';
    p.innerHTML = html;
    this.root.querySelector('.d23').appendChild(p);
    this.modal = p;
    return p;
  }

  closeModal() { this.modal?.remove(); this.modal = null; }

  // ---------- 끝 ----------
  summary() {
    const g = this.g;
    const st = g.stats;
    const pct = (F) => { let a = 0, b = 0; for (let i = 0; i < W * H; i++) if (F.tiles[i]) { b++; if (F.known[i]) a++; } return Math.round((a / b) * 100); };
    return {
      result: g.result, time: Math.round(g.t), expeditions: g.expeds.length, expeds: g.expeds,
      decisions: st.decisions, kinds: st.kinds, thinks: st.think, traps: st.traps, chests: st.chests, shrines: st.shrines, rests: st.rests,
      kills: st.kills, midKills: st.midKills, known: g.floors.map(pct), gold: g.gold,
      policies: [...new Set(g.expeds.map((e) => e.policy))], leaders: [...new Set(g.expeds.map((e) => e.leader))],
      bossKilled: g.result === 'victory',
    };
  }

  openSummary(result) {
    const g = this.g;
    const s = this.summary();
    const win = result === 'victory';
    const kn = { explore: '안 밝힌 길', chest: '상자', shrine: '성소', rest: '쉼터', stairs: '계단', fight: '중간 보스', boss: '보스', retreat: '물러나기' };
    const rows = [
      ['결과', win ? `👑 보스 처치 · 던전 무너짐(${s.expeditions}번째 원정)` : '중간에 끝냄'],
      ['걸린 시간 · 원정', `${Math.floor(s.time / 60)}분 ${s.time % 60}초 · ${s.expeditions}번`],
      ['원정마다', g.expeds.map((e) => `${e.n}: ${{ retreat: '물러남', scroll: '두루마리', wipe: '전멸', boss: '보스 처치' }[e.result]}(${e.floorMax}층, ${POLICY[e.policy].name}, 대장 ${e.leader})`).join(' · ') || '-'],
      ['대장 판단 · 고른 것', `${s.decisions}번 · ${Object.entries(s.kinds).map(([k, v]) => `${kn[k] || k} ${v}`).join(', ') || '-'}`],
      ['밝힌 곳(층마다)', s.known.map((v, i) => `${i + 1}층 ${v}%`).join(' · ')],
      ['상자 · 성소 · 쉼터', `${s.chests} · ${s.shrines} · ${s.rests}`],
      ['함정: 먼저 찾음 · 밟음', `${s.traps.found} · ${s.traps.hit}`],
      ['잡은 마물 · 중간 보스', `${s.kills} · ${s.midKills}`],
    ];
    const checks = (g.proto.checks || []).map((c) => { const [v, ok] = c.eval(s); return `<div class="${ok ? 'ok' : 'ng'}">${ok ? '●' : '○'} ${c.label} — ${v}</div>`; }).join('');
    const qs = g.questions.map((q, i) => `<div class="q">${q}<div class="scale">${[1, 2, 3, 4, 5].map((v) => `<label><input type="radio" name="q${i}" value="${v}"><span>${v}</span></label>`).join('')}</div></div>`).join('');
    this.closeModal();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal wide">
      <h2>${win ? '👑 던전 클리어' : '중간에 끝냄'}</h2>
      <div class="muted">${win ? `고블린 왕이 쓰러지고 차원의 틈이 닫혔다. ${s.expeditions}번의 원정.` : '설문을 남겨 주세요.'}</div>
      <div class="grid2">
        <div><table class="stats">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${esc(v)}</td></tr>`).join('')}</table><div class="checks"><b>판정 참고(자동)</b>${checks}</div></div>
        <div><b>설문 (1 전혀 아니다 ~ 5 매우 그렇다)</b>${qs}<div class="q">메모<textarea data-k="memo" placeholder="${g.proto.memoHint || ''}"></textarea></div></div>
      </div>
      <div class="actions">
        <span class="muted filestate" data-k="filestate"></span>
        <button class="btn" data-a="restart">새 게임</button>
        <button class="btn primary" data-a="save">저장하고 허브로</button>
      </div></div>`;
    this.root.appendChild(back);
    const m = back;
    const answers = () => ({ ratings: g.questions.map((_, i) => Number(m.querySelector(`input[name="q${i}"]:checked`)?.value || 0)), memo: m.querySelector('[data-k="memo"]').value });
    const endedAt = new Date().toISOString();
    const record = () => ({
      proto: g.protoId, hypothesis: g.proto.hypothesis, variant: g.variant || '', date: endedAt, ...(g.botUsed ? { bot: true } : {}),
      summary: s, answers: answers(), params: g.p, log: { events: g.log },
    });
    const fileState = m.querySelector('[data-k="filestate"]');
    const post = async (status) => {
      if (g.botUsed) { fileState.textContent = '봇 판은 파일로 남기지 않습니다'; return; }
      const r = record();
      const ok = await postRun(r, status);
      fileState.textContent = ok ? `파일에 기록됨: runs/${runId(r)}.json` : '파일 기록 꺼짐(개발 서버를 다시 시작하세요)';
    };
    let timer = 0;
    m.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => post('draft'), 600); });
    post('draft');
    const trySave = () => g.botUsed || saveRun(record()) || confirm('브라우저에 저장하지 못했습니다. 그래도 나갈까요?');
    const leave = async (go) => { if (!trySave()) return; clearTimeout(timer); await post('saved'); go(); };
    m.querySelector('[data-a="restart"]').addEventListener('click', () => leave(() => location.reload()));
    m.querySelector('[data-a="save"]').addEventListener('click', () => leave(() => { location.href = location.pathname; }));
  }

  dispose() {
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('resize', this.onResize);
  }
}
