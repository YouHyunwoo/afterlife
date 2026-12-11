import * as THREE from 'three';
import { Town21 } from '../v21/town21.js';
import { Town25 } from '../v25/town25.js';
import { BUILD, RES } from '../v21/content21.js';
import { useTree, level } from '../v21/rise22.js';
import { SOLDIER25 } from '../v25/content25.js';
import { STAGES26, MENU26, Z26, tree26, installContent26 } from './content26.js';
import { Wild26 } from './wild26.js';
import { Army26 } from './army26.js';
import { People25 } from '../v25/people25.js';
import { Territory } from '../v25/terr25.js';
import { UI26 } from './ui26.js';
import { LIGHT } from '../v21/content21.js';
import { S, Music, unlock, silence, toggleMute, isMuted } from './sound26.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// 가시 덫 모양
function trapModel(ghost = false) {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x8a8a92, metalness: 0.4, roughness: 0.5, transparent: ghost, opacity: ghost ? 0.35 : 1 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.0, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x5a4030, transparent: ghost, opacity: ghost ? 0.35 : 1 }));
  base.position.y = 0.06;
  g.add(base);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = i === 0 ? 0 : 0.55;
    const s = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.55, 5), m);
    s.position.set(Math.cos(a) * r, 0.38, Math.sin(a) * r);
    g.add(s);
  }
  return g;
}

// P26(107번): P25 + 할 일 7개. 울타리 역할 · 강화 깊이 · 신중한 확장(칸마다 🪵) · 병력 나누기(남길 병사) · 보스 균형 · 처음 5분 안내 · 콘텐츠(덫 · 훈련장 · 특수 적 · 지역 사건)
export class Town26 extends Town25 {
  constructor(root, protoId, proto, params, variant) {
    installContent26();
    super(root, protoId, proto, { ...params, fenceHp: params.fenceHp ?? Z26.fenceHp }, variant);
    installContent26();
    useTree(tree26(this.stageI));
    this.stats.p26 ||= { cellWood: 0, cellsBought: 0, woodShort: 0, traps: 0, guide: [] };
    // 소리: 첫 입력에서 켠다(브라우저 규칙)
    this.unlockAudio = () => unlock();
    window.addEventListener('pointerdown', this.unlockAudio);
    window.addEventListener('keydown', this.unlockAudio);
    unlock();
    if (this.rise) {
      const add0 = this.rise.add;
      this.rise.add = (n, why) => { add0(n, why); if (n > 0) S.sparkle(n); };
    }
    const alert0 = this.ui.alert.bind(this.ui);
    this.ui.alert = (...a) => { S.alert(); return alert0(...a); };
  }

  // ---------- 소리 ----------
  // 화면 가운데(카메라가 보는 곳)에서 멀수록 작게, 좌우로 나눠 들린다. far: 너무 먼 잦은 소리는 뺀다
  sp(pos, far = false) {
    const W = this.world;
    const T = W.target;
    if (!pos || !T) return { v: 1, p: 0, ok: true };
    const dx = pos.x - T.x;
    const d = Math.hypot(dx, pos.z - T.z);
    const R = (W.distance || 60) * 1.1;
    return { v: Math.max(0.15, 1 - d / R), p: Math.max(-0.8, Math.min(0.8, dx / (R * 0.6))), ok: !far || d < R * 1.3 };
  }

  shot(from, to, color) {
    super.shot(from, to, color);
    const s = this.sp(from, true);
    if (!s.ok) return;
    if (color === 0xffe0a0) S.bolt(s.v, s.p);
    else S.arrow(s.v * (color === 0xc0ff80 ? 0.8 : 1), s.p);
  }

  shake() { S.slam(); }

  damage(b, dmg) {
    const was = b.ruined;
    super.damage(b, dmg);
    if (b.type === 'trap' && !b.ruined) return;
    const s = this.sp(b.pos);
    if (b.ruined && !was) S.crash(s.p);
    else if (!b.ruined && b.done) S.thud(s.v, s.p);
  }

  dawn() {
    super.dawn();
    if (!this.ended) S.dawn();
  }

  enqueue(type, pos = null) {
    const no = this.canQueue(type);
    const r = super.enqueue(type, pos);
    if (no) S.deny(); else S.place();
    return r;
  }

  bossDown() {
    S.die('boss');
    super.bossDown();
  }

  // 낮/밤 배경음 · 해 질 녘 · 창고에 들어오는 소리
  soundTick(dt) {
    const dark = this.tod >= LIGHT;
    if (this.wasDark === false && dark && !this.ended) S.dusk();
    this.wasDark = dark;
    const raid = this.wild.wolves.filter((w) => w.state === 'raid' && this.manor && Math.hypot(w.pos.x - this.manor.pos.x, w.pos.z - this.manor.pos.z) < 45).length;
    (this.music ||= new Music()).update(dt / (this.tempo || 1), { night: dark, tension: Math.min(1, raid / 15) });
    const st = Math.floor(this.stock.wood) + Math.floor(this.stock.stone);
    if (this.lastStock != null && st > this.lastStock && st - this.lastStock < 10) { this.depStep = (this.depStep || 0) + 1; S.deposit(this.depStep, 0); }
    this.lastStock = st;
  }

  get stage() { return STAGES26[this.stageI]; }

  makePeople() {
    this.terr = new Territory(this);
    this.army = new Army26(this);
    this.fog = { mesh: { visible: false }, t: 0, known: new Uint8Array(1), update() {}, knownAt: () => true, visAt: () => true, dispose() {} };
    return new People25(this);
  }
  makeWild() { return new Wild26(this); }
  makeUI() { return new UI26(this); }

  p26() { return (this.stats.p26 ||= { cellWood: 0, cellsBought: 0, woodShort: 0, traps: 0, guide: [] }); }

  // ---------- 건물 ----------
  refreshModel(b) {
    if (b.type === 'trap') {
      b.group.clear();
      if (b.ruined) { Town21.prototype.refreshModel.call(this, b); return; }
      if (b.planned) { b.group.add(trapModel(true)); return; }
      b.group.add(trapModel(!b.done));
      return;
    }
    super.refreshModel(b);
  }
  ghostModel(type) { return type === 'trap' ? trapModel(true) : super.ghostModel(type); }

  trapCount() { return this.buildings.filter((b) => b.type === 'trap').length + this.queue.filter((q) => q.type === 'trap' && !q.b).length; }
  trapMax() { return Z26.trapBase + Math.floor((this.terr?.count() || 0) / Z26.trapPerCells); }

  canQueue(type) {
    if (type === 'trap' && this.trapCount() >= this.trapMax()) return `🪤 가시 덫은 지금 ${this.trapMax()}개까지 (영역 ${Z26.trapPerCells}칸마다 +1)`;
    return super.canQueue(type);
  }

  completed(b) {
    super.completed(b);
    S.built(this.sp(b.pos).p);
    if (b.type === 'trap') this.p26().traps++;
    if (b.type === 'yard') this.addNews('🎯 훈련장이 섰다: 병사 공격 간격 −20% · 영주관 곁 병사가 두 배 빨리 낫는다.', 'good');
  }

  findSpot(type) {
    if (type !== 'trap') return super.findSpot(type);
    // 덫: 길목·소굴 쪽 영역 가장자리
    const T = this.terrain;
    const tr = this.terr;
    const foes = [...(T.gates || []), ...this.wild.dens.map((d) => d.pos)];
    let best = null;
    let bs = -Infinity;
    for (let k = 0; k < 200; k++) {
      const p = super.findSpot('house');
      if (!p) break;
      if (!tr.covers(p, BUILD.trap.r + 0.3)) continue;
      const s = foes.length ? -Math.min(...foes.map((f) => dist(f, p))) : 0;
      if (s > bs) { bs = s; best = p; }
      if (k > 12) break;
    }
    return best;
  }

  // 울타리: 횃불은 건물을 태우지 울타리를 태우지 않는다(횃불 배수를 뺀다) · 돌 울타리 강화
  damageSeg(q, dmg) {
    const w = this._biter;
    const tr = this.stage.trait;
    if (w?.sapper && tr?.bld) dmg /= tr.bld;
    if (w?.boss) dmg *= 1; // 보스는 그대로
    dmg *= Math.max(0.2, 1 - 0.25 * level('stoneFence'));
    const was = q.hp > 0 && q.built;
    super.damageSeg(q, dmg);
    if (!was) return;
    const s = this.sp(q.pos, true);
    if (q.hp <= 0) S.crack(s.p);
    else if (s.ok) S.thud(s.v * 0.7, s.p);
  }

  update(dt) {
    super.update(dt);
    if (this.started) this.soundTick(dt);
  }

  // ---------- 영역 편집: 새 칸마다 🪵 · 붓 기본 1칸(최대 3) ----------
  newCells(cells = this.terr.edit) {
    const old = this.terr.cells;
    let n = 0;
    for (let k = 0; k < cells.length; k++) if (cells[k] && !old[k]) n++;
    return n;
  }
  editCost() { return this.editing ? Math.ceil(this.newCells() * Z26.cellCost) : 0; }

  enterEdit() {
    this.editBrush ??= Z26.brushStart;
    super.enterEdit();
  }

  brush(d) {
    if (!this.editing) return;
    this.editing.brush = Math.max(1, Math.min(Z26.brushMax, this.editing.brush + d));
    this.editBrush = this.editing.brush;
    this.ui.editGuide();
  }

  editStroke(scrX, scrY, add) {
    if (!add || !this.editing) {
      const tr = this.terr;
      const n0 = this.editing && add === false ? tr.count(tr.edit) : 0;
      super.editStroke(scrX, scrY, add);
      if (this.editing && add === false && tr.count(tr.edit) < n0) S.brush(0);
      return;
    }
    const tr = this.terr;
    const E = this.editing;
    if (!E.last) { E.woodNote = false; E.whyNote = false; } // 새로 누를 때마다 알림을 다시 띄울 수 있게
    const can = Math.floor(this.stock.wood / Z26.cellCost) - this.newCells();
    const q0 = Territory.prototype.quota.call(tr);
    const used = tr.count(tr.edit);
    tr.quota = () => Math.min(q0, used + Math.max(0, can));
    try { super.editStroke(scrX, scrY, add); } finally { delete tr.quota; }
    const changed = tr.count(tr.edit) - used;
    if (changed) S.brush(E.painted);
    if (!changed) {
      if (can <= 0 && used < q0) S.deny();
      if (can <= 0 && used < q0) {
        if (!E.woodNote) {
          E.woodNote = true;
          this.p26().woodShort++;
          this.ui.toast(`🪵 나무가 모자라 더 칠할 수 없다 · 창고 🪵${Math.floor(this.stock.wood)} (새 칸 2개에 🪵1)`);
        }
      } else if (!E.whyNote) {
        const q = this.groundAt(scrX, scrY);
        const [i, j] = q ? this.terrain.toCell(q.x, q.z) : [-1, -1];
        const why = q && !tr.edit[j * tr.n + i] ? tr.why(i, j) : null;
        if (why) { E.whyNote = true; this.ui.toast(`🟥 ${why}: 칠할 수 없는 땅입니다`); }
      }
    }
    this.ui.editGuide();
  }

  exitEdit(apply) {
    const old = this.terr.cells;
    const E = this.editing;
    super.exitEdit(apply);
    if (!apply || !E) { if (E) S.click(); return; }
    const now = this.terr.cells;
    if (now === old) { S.click(); return; }
    let n = 0;
    for (let k = 0; k < now.length; k++) if (now[k] && !old[k]) n++;
    const w = Math.min(Math.floor(this.stock.wood), Math.ceil(n * Z26.cellCost));
    this.stock.wood -= w;
    const P = this.p26();
    P.cellWood += w;
    P.cellsBought += n;
    if (n) { this.addNews(`🗺 영역 ${n}칸을 넓혔다 (🪵${w}).`, ''); this.logEvent('cellsBought', { n, wood: w }); }
    S.stamp(n);
    this.ui.refresh();
  }

  // ---------- 다음 지역의 새 가지 ----------
  openStageClear(bonus) {
    useTree(tree26(this.stageI + 1));
    super.openStageClear(bonus);
  }

  // 덫 위에 있으면 덫을 강조
  updateVisuals(dt) {
    super.updateVisuals(dt);
    for (const b of this.buildings) {
      if (b.type !== 'trap' || !b.done || b.ruined) continue;
      b.group.position.y = this.hAt(b.pos.x, b.pos.z) + (b.spike ? Math.sin(this.t * 30) * 0.03 : 0); // 땅 높이 위(전엔 0이라 땅에 묻혔다)
    }
  }

  // ---------- 입력: 들판 깃발 오른쪽 끌기 = 남길 병사 다이얼 · 7·8 짓기 ----------
  bindInput() {
    super.bindInput();
    const up0 = this.onUp;
    window.removeEventListener('pointerup', up0);
    this.onUp = (e) => {
      const P = this.press;
      if (P?.keep && e.button === P.btn) {
        this.press = null;
        this.dial.close();
        if (P.moved === false) { this.select({ kind: 'flag', ref: P.flag }); return; }
        this.army.setKeep(P.n);
        this.ui.refresh();
        return;
      }
      up0(e);
    };
    window.addEventListener('pointerup', this.onUp);
    this.onKey26 = (e) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      if (e.key.toLowerCase() === 'n') { toggleMute(); this.ui.refresh(); this.ui.toast(isMuted() ? '🔇 소리 끔 (N)' : '🔊 소리 켬 (N)'); return; }
      if (this.ui.modal || this.menu.open || this.editing) return;
      const i = ['7', '8'].indexOf(e.key);
      if (i >= 0 && this.started && !this.ended) this.beginPlace(MENU26[6 + i]);
    };
    window.addEventListener('keydown', this.onKey26);
  }

  beginDrag(P) {
    const f = P.flag;
    const A = this.army;
    if (P.btn === 2 && f && !f.manor && A.opened) {
      P.dragging = true;
      P.kind = 'dial';
      P.keep = true;
      P.moved = undefined;
      const scr = this.flagScreen(f);
      this.dial.show(scr.x, scr.y, { max: A.total(), min: 0, start: A.keep, label: (n) => `🏛 마을에 남길 병사 · 행군 ${Math.max(0, A.total() - n)}` });
      P.n = this.dial.move(P.x, P.y);
      return;
    }
    super.beginDrag(P);
  }

  rightClick(P) {
    if (P.flag && !P.flag.manor && this.army.opened) this.ui.toast('🚩 깃발을 뽑았다 · 오른쪽으로 끌면 마을에 남길 병사 수');
    super.rightClick(P);
  }

  buildMenu(ground, x, y) {
    if (!this.started || this.ended) return;
    const items = MENU26.map((t) => {
      const d = BUILD[t];
      const no = this.canQueue(t);
      const locked = d.lock && !level(d.lock);
      const c = this.costOf(t);
      const cost = Object.entries(c).filter(([, v]) => v).map(([k, v]) => `${RES[k].icon}${v}`).join(' ');
      const cnt = t === 'tower' ? ` · ${this.towerCount()}/${this.towerMax()}` : t === 'trap' ? ` · ${this.trapCount()}/${this.trapMax()}` : '';
      return { icon: locked ? '🔒' : d.icon, label: d.name, sub: locked ? '강화로 열기' : (t === 'tower' || t === 'trap') ? `${no ? '가득' : cost}${cnt}` : no ? '있음' : cost, warn: !!no };
    });
    this.stats.buildMenus = (this.stats.buildMenus || 0) + 1;
    setTimeout(() => this.menu.show(x, y, items, (i) => {
      const t = MENU26[i];
      this.logEvent('menuBuild', { b: t });
      this.beginPlace(t);
    }, null, '🔨 짓기'), 0);
  }

  finish(result) {
    const was = this.ended;
    super.finish(result);
    if (this.ended && !was) {
      this.music?.stopDrone();
      silence();
      if (this.result === 'stageClear' || this.result === 'victory') S.victory(); else S.defeat();
    }
    if (this.ended) this.logEvent('guide', { done: this.ui.guideDone?.() || [] });
  }

  dispose() {
    this.music?.stopDrone();
    window.removeEventListener('pointerdown', this.unlockAudio);
    window.removeEventListener('keydown', this.unlockAudio);
    if (this.onKey26) window.removeEventListener('keydown', this.onKey26);
    SOLDIER25.cd = 1.0;
    super.dispose();
  }
}


