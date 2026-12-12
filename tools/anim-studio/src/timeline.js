// 캔버스 타임라인 — 눈금자·재생 헤드·뼈별 키 트랙
import { moveKey, removeKey } from './clip.js';

const LABEL_W = 210, RULER_H = 26, ROW_H = 24, PAD = 12;
const C = {
  bg: '#1b1e25', alt: '#1f232b', line: '#2d323d', text: '#c9ceda', muted: '#7d8596',
  ruler: '#171a20', key: '#ffc857', keySel: '#ff7a59', keyAll: '#9aa2b1', head: '#ff5a5a', selRow: 'rgba(91,156,255,.13)',
  range: 'rgba(91,156,255,.06)',
};

export class Timeline {
  constructor(wrap, ed) {
    this.ed = ed;
    this.canvas = document.createElement('canvas');
    wrap.append(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.scrollY = 0;
    this.sel = null; // { bone|null(전체), f }
    this.drag = null;
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(wrap);
    this.wrap = wrap;
    const c = this.canvas;
    c.addEventListener('pointerdown', e => this.onDown(e));
    c.addEventListener('pointermove', e => this.onMove(e));
    c.addEventListener('pointerup', e => this.onUp(e));
    c.addEventListener('dblclick', e => this.onDbl(e));
    c.addEventListener('wheel', e => {
      e.preventDefault();
      const max = Math.max(0, (this.rows().length) * ROW_H - (this.h - RULER_H));
      this.scrollY = Math.min(max, Math.max(0, this.scrollY + e.deltaY * 0.5));
      this.draw();
    }, { passive: false });
    this.resize();
  }

  dispose() { this.ro.disconnect(); }

  resize() {
    const r = this.wrap.getBoundingClientRect();
    const dpr = devicePixelRatio || 1;
    this.w = r.width; this.h = r.height;
    this.canvas.width = Math.max(1, r.width * dpr);
    this.canvas.height = Math.max(1, r.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  get clip() { return this.ed.clip; }

  rows() {
    const clip = this.clip;
    if (!clip) return [];
    const sel = this.ed.selected?.name;
    const names = this.ed.rig.bones.map(b => b.name).filter((n, i, a) => a.indexOf(n) === i && (clip.tracks[n] || n === sel));
    return [null, ...names];
  }

  frames(bone) {
    const clip = this.clip;
    if (bone === null) {
      const s = new Set();
      for (const t of Object.values(clip.tracks)) for (const ks of Object.values(t)) for (const k of ks) s.add(k.f);
      return [...s];
    }
    const t = clip.tracks[bone];
    if (!t) return [];
    const s = new Set();
    for (const ks of Object.values(t)) for (const k of ks) s.add(k.f);
    return [...s];
  }

  ppf() { return (this.w - LABEL_W - PAD * 2) / Math.max(1, this.clip.frames); }
  xOf(f) { return LABEL_W + PAD + f * this.ppf(); }
  fOf(x) { return Math.round(Math.min(this.clip.frames, Math.max(0, (x - LABEL_W - PAD) / this.ppf()))); }

  hit(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const rows = this.rows();
    const ri = y < RULER_H ? -1 : Math.floor((y - RULER_H + this.scrollY) / ROW_H);
    const row = ri >= 0 && ri < rows.length ? rows[ri] : undefined;
    let key = null;
    if (row !== undefined && x > LABEL_W) {
      let best = 7;
      for (const f of this.frames(row)) {
        const d = Math.abs(this.xOf(f) - x);
        if (d < best) { best = d; key = f; }
      }
    }
    return { x, y, ri, row, key };
  }

  onDown(e) {
    if (!this.clip) return;
    const t = this.hit(e);
    this.canvas.setPointerCapture(e.pointerId);
    if (t.x < LABEL_W) {
      if (t.row) this.ed.selectBone(t.row);
      return;
    }
    if (t.key !== null && t.row !== undefined) {
      this.sel = { bone: t.row, f: t.key };
      if (t.row) this.ed.selectBone(t.row, { keepKey: true });
      this.drag = { type: 'key', bone: t.row, from: t.key, to: t.key };
      this.ed.setFrame(t.key);
    } else {
      this.sel = null;
      this.drag = { type: 'scrub' };
      this.ed.setFrame(this.fOf(t.x));
    }
    this.draw();
  }

  onMove(e) {
    if (!this.drag) {
      const t = this.hit(e);
      this.canvas.style.cursor = t.x < LABEL_W ? (t.row ? 'pointer' : 'default') : t.key !== null ? 'ew-resize' : 'text';
      return;
    }
    const t = this.hit(e);
    if (this.drag.type === 'scrub') this.ed.setFrame(this.fOf(t.x));
    else {
      this.drag.to = this.fOf(t.x);
      this.draw();
    }
  }

  onUp() {
    const d = this.drag;
    this.drag = null;
    if (d?.type === 'key' && d.to !== d.from) {
      this.ed.pushUndo();
      const bones = d.bone === null ? Object.keys(this.clip.tracks) : [d.bone];
      for (const b of bones) for (const kind of ['rot', 'pos']) moveKey(this.clip, b, kind, d.from, d.to);
      this.sel = { bone: d.bone, f: d.to };
      this.ed.setFrame(d.to);
      this.ed.changed();
    }
    this.draw();
  }

  onDbl(e) {
    const t = this.hit(e);
    if (t.x < LABEL_W || t.row === undefined || t.key !== null) return;
    const f = this.fOf(t.x);
    this.ed.setFrame(f);
    if (t.row === null) this.ed.keyAll();
    else { this.ed.selectBone(t.row); this.ed.keySelected(); }
  }

  deleteSelected() {
    if (!this.sel || !this.clip) return false;
    this.ed.pushUndo();
    const bones = this.sel.bone === null ? Object.keys(this.clip.tracks) : [this.sel.bone];
    for (const b of bones) for (const kind of ['rot', 'pos']) removeKey(this.clip, b, kind, this.sel.f);
    this.sel = null;
    this.ed.changed();
    return true;
  }

  draw() {
    const { ctx, w, h } = this;
    if (!w) return;
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, w, h);
    const clip = this.clip;
    if (!clip) {
      ctx.fillStyle = C.muted;
      ctx.font = '13px sans-serif';
      ctx.fillText('클립이 없습니다. 위에서 ＋빈 클립 또는 애니메이션 추가를 누르세요.', 20, 40);
      return;
    }
    const rows = this.rows();
    const ppf = this.ppf();
    const selName = this.ed.selected?.name;

    // 행
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, RULER_H, w, h - RULER_H);
    ctx.clip();
    rows.forEach((row, i) => {
      const y = RULER_H + i * ROW_H - this.scrollY;
      if (y + ROW_H < RULER_H || y > h) return;
      ctx.fillStyle = row !== null && row === selName ? C.selRow : i % 2 ? C.alt : C.bg;
      ctx.fillRect(0, y, w, ROW_H);
      // 라벨
      ctx.fillStyle = row === null ? C.text : C.text;
      ctx.font = row === null ? '600 12px sans-serif' : '12px sans-serif';
      const label = row === null ? '모든 키' : this.ed.boneLabel(row);
      ctx.fillText(fit(ctx, label, LABEL_W - 20), 12, y + 16);
      // 키
      const frames = this.frames(row);
      for (const f of frames) {
        let ff = f;
        if (this.drag?.type === 'key' && this.drag.from === f && (this.drag.bone === row || this.drag.bone === null)) ff = this.drag.to;
        const isSel = this.sel && this.sel.f === f && (this.sel.bone === row || this.sel.bone === null);
        diamond(ctx, this.xOf(ff), y + ROW_H / 2, frames.length > 120 && !isSel ? 3.2 : 5, isSel ? C.keySel : row === null ? C.keyAll : C.key);
      }
    });
    ctx.restore();

    // 라벨 구분선
    ctx.fillStyle = C.line;
    ctx.fillRect(LABEL_W, RULER_H, 1, h - RULER_H);

    // 눈금자
    ctx.fillStyle = C.ruler;
    ctx.fillRect(0, 0, w, RULER_H);
    ctx.fillStyle = C.line;
    ctx.fillRect(0, RULER_H - 1, w, 1);
    const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300];
    const step = steps.find(s => s * ppf >= 46) || 600;
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'center';
    for (let f = 0; f <= clip.frames; f++) {
      const x = this.xOf(f);
      if (f % step === 0) {
        ctx.fillStyle = C.muted;
        ctx.fillText(String(f), x, 15);
        ctx.fillStyle = C.line;
        ctx.fillRect(x, 19, 1, RULER_H - 19);
        ctx.fillStyle = 'rgba(255,255,255,.035)';
        ctx.fillRect(x, RULER_H, 1, h - RULER_H);
      } else if (ppf * (step / 5) >= 6 && f % Math.max(1, step / 5) === 0) {
        ctx.fillStyle = C.line;
        ctx.fillRect(x, 22, 1, RULER_H - 22);
      }
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = C.muted;
    ctx.fillText(`${clip.fps} fps`, 12, 16);

    // 재생 헤드
    const hx = this.xOf(this.ed.frame);
    ctx.fillStyle = C.head;
    ctx.fillRect(hx - 0.5, 0, 1.5, h);
    ctx.beginPath();
    ctx.moveTo(hx - 6, 0); ctx.lineTo(hx + 6, 0); ctx.lineTo(hx + 6, 8); ctx.lineTo(hx, 14); ctx.lineTo(hx - 6, 8);
    ctx.fill();
  }
}

function diamond(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fill();
}

function fit(ctx, s, max) {
  if (ctx.measureText(s).width <= max) return s;
  while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
  return s + '…';
}
