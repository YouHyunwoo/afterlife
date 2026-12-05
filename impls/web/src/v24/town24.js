import * as THREE from 'three';
import { Town21 } from '../v21/town21.js';
import { BUILD, RES } from '../v21/content21.js';
import { useTree, level, riseSession } from '../v21/rise22.js';
import { installContent, MENU24, TREE24, Z, TRAITS } from './content24.js';
import { People24, Wild24 } from './people24.js';
import { Army } from './army24.js';
import { Fog } from './fog24.js';
import { PieMenu, Dial } from './menu24.js';
import { UI24 } from './ui24.js';

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// P24(102번): 바깥 정리. P22 마을(되돌림·2D 지도) 위에 병영 · 깃발 · 다이얼 · 원형 선택 메뉴 · 무리 대장 · 안개.
// 모드 없음: 오른쪽 클릭 = 메뉴(땅 = 건설, 깃발 = 명령), 오른쪽 끌기 = 다이얼(새 깃발 · 수 다시 정하기), 왼쪽 끌기 = 깃발 옮기기.
export class Town24 extends Town21 {
  constructor(root, protoId, proto, params, variant) {
    installContent();
    useTree(TREE24);
    super(root, protoId, proto, params, variant);
    if (this.rise) this.rise.updateLabels = () => this.denLabels();
  }

  // Town21 생성자 안에서 불린다(되돌림이면 그 안에서 곧장 chooseStart까지 가므로 병력·안개를 여기서 만든다)
  makePeople() {
    this.army = new Army(this);
    this.fog = new Fog(this);
    this.fog.mesh.visible = false;
    return new People24(this);
  }
  makeWild() { return new Wild24(this); }
  makeUI() { return new UI24(this); }

  chooseStart(pos) {
    const ok = super.chooseStart(pos);
    if (!ok) return ok;
    if (level('barracks0')) {
      const at = this.findSpot('barracks');
      if (at) { const b = this.addBuilding('barracks', at, true); b.planned = false; this.refreshModel(b); this.army.open(); }
    }
    this.fog.mesh.visible = true;
    this.fog.t = 0;
    this.fog.update(0);
    // m 지도: 휠은 막는다(간단히 고정)
    if (this.mapArt && !this.wheelWrapped) {
      const h = this.world.wheelHook;
      this.world.wheelHook = (d) => (this.mMap ? true : h ? h(d) : false);
      this.wheelWrapped = true;
    }
    return ok;
  }

  finish(result) {
    const S = riseSession();
    if (result === 'defeat' && S && this.fog) S.fogKnown = this.fog.known.slice(); // 밝힌 지도는 다음 도전에 남긴다
    super.finish(result);
  }

  // 병영 모양은 초소 모양을 빌린다
  refreshModel(b) {
    if (b.type !== 'barracks') { super.refreshModel(b); return; }
    b.type = 'outpost';
    try { super.refreshModel(b); } finally { b.type = 'barracks'; }
  }
  ghostModel(type) { return super.ghostModel(type === 'barracks' ? 'outpost' : type); }

  completed(b) {
    super.completed(b);
    if (b.type === 'barracks') this.army.open();
  }

  // 놓기: 영주관에서 너무 먼지 대신 마을 영역에서 20m 안. 굴 위협 범위(25m) 안은 안 됨
  placeOk(type, pos) {
    const half = this.world.half - 4;
    if (Math.abs(pos.x) > half || Math.abs(pos.z) > half) return { ok: false, why: '땅 끝입니다' };
    const r = BUILD[type].r;
    const T = this.territory();
    if (!this.inCircles(T, pos, 20)) return { ok: false, why: '마을 영역에서 너무 멉니다' };
    if (this.terrain.blockedCircle(pos, r + 0.4)) return { ok: false, why: '평평한 땅이 아닙니다' };
    if (this.buildings.some((o) => !o.ruined && Math.hypot(o.pos.x - pos.x, o.pos.z - pos.z) < o.r + r + 0.6)) return { ok: false, why: '다른 건물과 겹칩니다' };
    if (type !== 'house' && this.fence.segs.some((q) => Math.hypot(q.pos.x - pos.x, q.pos.z - pos.z) < r + 1)) return { ok: false, why: '울타리 위입니다' };
    const den = this.wild.dens.find((d) => dist(d.pos, pos) < Z.threatR);
    if (den) return { ok: false, why: `늑대 굴이 가깝다(위협 범위 ${Z.threatR}m) — 굴을 무너뜨리면 지을 수 있다` };
    return { ok: true };
  }

  update(dt) {
    super.update(dt);
    if (this.ended) return;
    this.army.update(dt);
    this.fog.update(dt);
    this.stats.maxPop = Math.max(this.stats.maxPop, this.people.list.length + this.army.downed.length);
  }

  updateVisuals(dt) {
    super.updateVisuals(dt);
    if (!this.started) return;
    const F = this.fog;
    const hidden = this.mapArt?.hidden;
    for (const w of this.wild.wolves) w.model.visible = F.visAt(w.pos);
    for (const d of this.wild.dens) d.model.visible = !hidden && F.knownAt(d.pos);
    const A = this.army;
    const box = this.ui.$('bubbles');
    A.updateLabels(box);
    for (const f of A.flags) {
      if (!f.zone) continue;
      const C = f.order && f.leaderNow ? f.leaderNow.pos : f.pos;
      f.zone.position.set(C.x, this.hAt(C.x, C.z) * (1 - (this.mapArt?.k ?? 0)) + 0.25, C.z);
      f.zone.visible = true;
      const strong = this.selected?.ref === f || this.drag?.flag === f;
      const warn = this.wild.dens.some((d) => dist(d.pos, C) <= Z.fight + 2.5 && F.knownAt(d.pos)) ? 'den' : A.downed.some((d) => dist(d.c.pos, C) <= Z.fight) ? 'down' : '';
      A.setZoneLook(f, strong, warn);
      f.model.visible = !hidden;
    }
    for (const d of A.downed) d.c.model.visible = !hidden;
  }

  // 굴 이름표: 밝힌 굴만. 지금 보이면 지금 수, 아니면 마지막으로 본 수
  denLabels() {
    const g = this;
    const R = this.rise;
    if (!g.started || !g.ui) return;
    const box = g.ui.$('bubbles');
    const flat = g.mapArt?.k ?? 0;
    const seen = new Set();
    for (const den of g.wild.dens) {
      seen.add(den);
      let L = R.labels.get(den);
      if (!L) {
        const el = document.createElement('div');
        el.className = 'den22 den24';
        box.appendChild(el);
        L = { el, key: '' };
        R.labels.set(den, L);
      }
      const known = g.fog.knownAt(den.pos);
      if (!known) { L.el.style.display = 'none'; continue; }
      if (g.fog.visAt(den.pos) || !L.info) L.info = { ...this.army.denInfo(den), hp: den.hp, maxHp: den.maxHp, t: g.t };
      const I = L.info;
      const old = !g.fog.visAt(den.pos);
      const key = `${I.n}|${I.e}|${I.need}|${Math.ceil(I.hp)}|${old}`;
      if (L.key !== key) {
        L.key = key;
        L.el.innerHTML = `<i>${den.boss ? '👑' : '🕳'}</i><b>${den.name}</b><span>🐺×${I.n}${I.e ? `+‼${I.e}` : ''} · 필요 약 ${I.need}</span><em style="width:${Math.round((I.hp / I.maxHp) * 100)}%"></em>${old ? '<small>(마지막으로 본 것)</small>' : ''}`;
        L.el.classList.toggle('many', I.n >= 8);
        L.el.classList.toggle('boss', !!den.boss);
      }
      R.v.set(den.pos.x, (g.hAt(den.pos.x, den.pos.z) + 3) * (1 - flat), den.pos.z);
      const p = g.world.project(R.v);
      L.el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      L.el.style.display = p.visible ? '' : 'none';
    }
    for (const [den, L] of R.labels) if (!seen.has(den)) { L.el.remove(); R.labels.delete(den); }
  }

  // ---------- 화면 좌표 → 땅 ----------
  groundAt(cx, cy) {
    const W = this.world;
    const rect = W.canvas.getBoundingClientRect();
    const ray = (this._ray ||= new THREE.Raycaster());
    ray.setFromCamera(new THREE.Vector2(((cx - rect.left) / rect.width) * 2 - 1, -((cy - rect.top) / rect.height) * 2 + 1), W.camera);
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const p = new THREE.Vector3();
    if (!ray.ray.intersectPlane(pl, p)) return null;
    const flat = 1 - (this.mapArt?.k ?? 0);
    for (let k = 0; k < 4; k++) { pl.constant = -this.hAt(p.x, p.z) * flat; ray.ray.intersectPlane(pl, p); }
    return { x: p.x, z: p.z };
  }

  // 화면 위 깃발 찾기(깃대 아래·위 · 이름표 둘레 30px)
  flagAt(cx, cy) {
    const W = this.world;
    const flat = 1 - (this.mapArt?.k ?? 0);
    const v = new THREE.Vector3();
    let best = null;
    let bd = 30;
    for (const f of this.army.flags) {
      for (const hy of [0.3, 2.2, 3.6]) {
        v.set(f.pos.x, (this.hAt(f.pos.x, f.pos.z) + hy) * flat, f.pos.z);
        const p = W.project(v);
        const d = Math.hypot(p.x - cx, p.y - cy);
        if (p.visible && d < bd) { bd = d; best = f; }
      }
    }
    return best;
  }

  // ---------- 입력 ----------
  bindInput() {
    const cv = this.world.canvas;
    this.menu = new PieMenu(this.ui.root);
    this.dial = new Dial(this.ui.root);
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      if (this.ended || this.ui.modal) return;
      const m = this.world.mouseGround;
      if (this.choosing) { if (e.button === 0) this.chooseStart({ x: m.x, z: m.z }); return; }
      if (this.placing) {
        if (e.button === 0) this.placeAt({ x: m.x, z: m.z }, e.shiftKey);
        else if (e.button === 2) this.endPlace();
        return;
      }
      if (e.button !== 0 && e.button !== 2) return;
      this.press = { btn: e.button, x: e.clientX, y: e.clientY, flag: this.flagAt(e.clientX, e.clientY), ground: this.groundAt(e.clientX, e.clientY), dragging: false };
    });
    this.onMove = (e) => {
      const P = this.press;
      if (!P) return;
      if (!P.dragging && Math.hypot(e.clientX - P.x, e.clientY - P.y) > Z.dragPx) this.beginDrag(P);
      if (!P.dragging) return;
      if (P.kind === 'dial') { P.n = this.dial.move(e.clientX, e.clientY); this.army.stat.dialMoves++; }
      if (P.kind === 'move') { const q = this.groundAt(e.clientX, e.clientY); if (q) { this.army.placeFlag(P.flag, this.clampMap(q)); P.to = q; } }
    };
    this.onUp = (e) => {
      const P = this.press;
      if (!P || e.button !== P.btn) return;
      this.press = null;
      this.drag = null;
      if (!P.dragging) {
        if (P.btn === 2) { if (P.flag) this.flagMenu(P.flag, e.clientX, e.clientY); else if (P.ground) this.buildMenu(P.ground, e.clientX, e.clientY); }
        else if (P.flag) this.select({ kind: 'flag', ref: P.flag });
        else if (P.ground) this.pick(P.ground, { x: e.clientX, y: e.clientY });
        return;
      }
      this.endDrag(P);
    };
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    this.onKey = (e) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      const k = e.key.toLowerCase();
      if (this.ui.modal) return;
      if (this.menu.open) return; // 메뉴가 Esc를 받는다
      const i = ['1', '2', '3', '4'].indexOf(k);
      if (i >= 0 && this.started && !this.ended) this.beginPlace(MENU24[i]);
      if (k === 'enter' && this.placing) { this.enqueue(this.placing); this.endPlace(); }
      if (k === 'm' && this.started) this.toggleMap();
      if (k === 'f') this.cycleSpeed();
      if (k === ' ') { e.preventDefault(); this.togglePause(); }
      if (k === 'escape') {
        if (this.press?.dragging) this.cancelDrag();
        else if (this.placing) this.endPlace();
        else if (this.mMap) this.toggleMap();
        else this.select(null);
      }
      if (k === 'p') this.togglePixel();
      if ((k === '[' || k === ']') && this.world.pixelOn) this.pixelSize(k === ']' ? 1 : -1);
    };
    window.addEventListener('keydown', this.onKey);
  }

  clampMap(q) { const h = this.world.half - 3; return { x: Math.max(-h, Math.min(h, q.x)), z: Math.max(-h, Math.min(h, q.z)) }; }

  beginDrag(P) {
    const A = this.army;
    P.dragging = true;
    const f = P.flag;
    if (P.btn === 0) {
      if (!f) { P.kind = 'none'; return; }
      if (f.manor) { P.kind = 'none'; this.ui.toast('🛡 영주관 깃발은 옮길 수 없습니다'); return; }
      P.kind = 'move';
      P.from = { ...f.pos };
      this.drag = { flag: f };
      this.select({ kind: 'flag', ref: f });
      return;
    }
    // 오른쪽 끌기 = 다이얼
    if (!A.opened) { P.kind = 'none'; this.ui.toast('🛡 병영을 먼저 지으세요 (다 지으면 영주관에 깃발이 선다)'); return; }
    const scr = f ? this.flagScreen(f) : { x: P.x, y: P.y };
    if (f?.manor) {
      const out = A.outCount();
      const max = A.maxTotal();
      P.kind = 'dial'; P.mode = 'total'; P.n = A.target;
      this.dial.show(scr.x, scr.y, { max, min: out, label: (n) => `🛡 전체 병력 · 일꾼 ${Math.max(0, A.citizens() - n)}${out ? ` · 🚩 나간 ${out}` : ''}` });
    } else if (f) {
      const mine = A.members(f).length;
      const max = mine + A.poolList().length;
      P.kind = 'dial'; P.mode = 'recount'; P.n = mine;
      this.dial.show(scr.x, scr.y, { max, min: 0, label: (n) => (n === 0 ? '🗑 놓으면 깃발을 지움' : `🚩 ${f.name} · 지금 ${mine}`) });
    } else {
      const pool = A.poolList().length;
      if (!pool) { P.kind = 'none'; this.ui.toast(A.target ? '🛡 남은 병력이 없습니다 (영주관 깃발을 오른쪽으로 끌어 병력을 늘리세요)' : '🛡 병력이 0입니다 — 영주관 깃발을 오른쪽으로 끌어 병력 수를 정하세요'); return; }
      P.kind = 'dial'; P.mode = 'new'; P.n = 1;
      const fog = P.ground && !this.fog.knownAt(P.ground);
      this.dial.show(scr.x, scr.y, { max: pool, min: 0, fresh: true, label: (n) => `🚩 새 깃발 · 남는 병력 ${pool - n}${fog ? ' · 🌫 안개 속' : ''}` });
    }
    this.drag = { flag: f };
    P.n = this.dial.move(P.x, P.y);
  }

  flagScreen(f) {
    const flat = 1 - (this.mapArt?.k ?? 0);
    const p = this.world.project(new THREE.Vector3(f.pos.x, this.hAt(f.pos.x, f.pos.z) * flat, f.pos.z));
    return { x: p.x, y: p.y };
  }

  endDrag(P) {
    const A = this.army;
    if (P.kind === 'dial') {
      this.dial.close();
      const n = P.n;
      if (P.mode === 'total') A.setTotal(n);
      else if (P.mode === 'recount') A.recount(P.flag, n);
      else if (P.mode === 'new' && P.ground && n > 0) {
        const f = A.createFlag(this.clampMap(P.ground), n);
        if (f) this.select({ kind: 'flag', ref: f });
      }
    }
    if (P.kind === 'move' && P.to) A.moveFlag(P.flag, this.clampMap(P.to));
    this.ui.refresh();
  }

  cancelDrag() {
    const P = this.press;
    this.press = null;
    this.drag = null;
    this.dial.close();
    if (P?.kind === 'move' && P.from) this.army.placeFlag(P.flag, P.from);
  }

  // ---------- 원형 선택 메뉴 ----------
  buildMenu(ground, x, y) {
    if (!this.started || this.ended) return;
    const items = MENU24.map((t) => {
      const d = BUILD[t];
      const no = this.canQueue(t);
      const c = this.costOf(t);
      const cost = t === 'fence' ? '🪵1/칸' : Object.entries(c).filter(([, v]) => v).map(([k, v]) => `${RES[k].icon}${v}`).join(' ');
      return { icon: d.icon, label: d.name, sub: no ? '🔒' : cost, warn: !!no };
    });
    this.stats.buildMenus = (this.stats.buildMenus || 0) + 1;
    this.menu.show(x, y, items, (i) => {
      const t = MENU24[i];
      this.logEvent('menuBuild', { b: t });
      this.beginPlace(t);
    }, null, '🔨 짓기');
  }

  flagMenu(f, x, y) {
    if (!this.started || this.ended) return;
    const A = this.army;
    if (f.manor) { this.ui.toast('🛡 영주관 깃발: 오른쪽으로 끌어 전체 병력 수를 정합니다'); this.select({ kind: 'flag', ref: f }); return; }
    const mem = A.members(f).filter((c) => c.job === 'soldier');
    const lead = A.leaderOf(f);
    const items = [{ icon: '🔍', label: '정찰', sub: `둘레 ${Z.scoutR}m`, act: 'scout' }];
    const dens = this.wild.dens.filter((d) => this.fog.knownAt(d.pos)).sort((a, b) => dist(a.pos, f.pos) - dist(b.pos, f.pos));
    for (const d of dens) {
      const I = A.denInfo(d);
      const weak = mem.length < I.need;
      items.push({ icon: d.boss ? '👑' : '🐺', label: d.boss ? '우두머리 굴' : d.name, sub: lead ? `×${I.n} · 필요 ${I.need} · ${Math.round(dist(d.pos, f.pos))}m` : '대장 없음(2명부터)', warn: weak || !lead, act: 'den', den: d });
    }
    items.push({ icon: '🗑', label: '지우기', sub: '병력은 영주관으로', warn: true, act: 'del' });
    const title = lead ? `${TRAITS[lead.trait].icon} ${lead.name}(${TRAITS[lead.trait].name}) · ${f.name}` : `🚩 ${f.name}`;
    this.menu.show(x, y, items, (i) => {
      const it = items[i];
      this.logEvent('menuFlag', { id: f.id, act: it.act });
      if (it.act === 'del') { A.removeFlag(f); this.addNews(`🗑 ${f.name}(을) 지웠다. 병력은 영주관으로.`, ''); return; }
      if (!mem.length) { this.ui.toast('아직 모인 병사가 없습니다'); return; }
      if (it.act === 'scout') A.command(f, 'scout');
      if (it.act === 'den') {
        if (!lead) { this.ui.toast('대장이 없습니다: 병사가 2명 이상이어야 굴을 칠 수 있습니다'); return; }
        A.command(f, 'den', it.den);
      }
      this.select({ kind: 'flag', ref: f });
    }, null, title);
  }

  // ---------- 지도(m): 간단히로 고정 ----------
  toggleMap() {
    const M = this.mapArt;
    if (!M) return;
    this.mMap = !this.mMap;
    if (this.mMap) {
      if (M.stage === 0) M.dist3d = this.world.distance;
      this.mapBack = M.stage;
      M.go(2);
      this.ui.toast('🗺 지도 (m 또는 Esc로 닫기) · 깃발 오른쪽 클릭 → 🗑 지우기');
    } else M.go(this.mapBack && this.mapBack !== 2 ? this.mapBack : 0);
    this.logEvent('map', { on: this.mMap });
  }

  pick(pt, scr) {
    const f = scr && this.flagAt(scr.x, scr.y);
    if (f) { this.select({ kind: 'flag', ref: f }); return; }
    super.pick(pt, scr);
    const s = this.selected;
    if (s?.kind === 'wolf' && !s.ref.model.visible) this.select(null);
    if (s?.kind === 'den' && !this.fog.knownAt(s.ref.pos)) this.select(null);
  }

  dispose() {
    this.menu?.close();
    this.dial?.close();
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.army?.dispose();
    this.fog?.dispose();
    super.dispose();
  }
}
